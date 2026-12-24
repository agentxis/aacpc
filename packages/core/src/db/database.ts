import { chmodSync, existsSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { Migrator } from "@mikro-orm/migrations";
import { MikroORM } from "@mikro-orm/sqlite";

import { allSchemas } from "./entities.js";
import {
  Migration20261224000000InitialSchema,
  Migration20261225000000ScheduleTasks,
} from "./migrations.js";
import { ensureCoreDirs } from "../paths.js";

const NATIVE_ASSET = "better_sqlite3.node";
const BETTER_SQLITE3_VERSION = "13.2.0";

/** better-sqlite3 原生连接的最小同步接口。 */
export interface SqliteStatement {
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
}

export interface SqliteDatabase {
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
  pragma(source: string): unknown;
  transaction<T extends (...args: any[]) => any>(fn: T): T;
  close(): void;
}

export interface DatabaseHandle {
  db: SqliteDatabase;
  orm: MikroORM;
  close(): Promise<void>;
}

/**
 * 在 Node SEA 单文件二进制中，原生 .node 不能直接 require，
 * 需要从 SEA asset 解压到数据目录后通过 nativeBinding 加载。
 */
type NativeBinding = string | object;

function loadNativeAddon(file: string): object {
  const mod: { exports: unknown } = { exports: {} };
  process.dlopen(mod, file);
  return mod.exports as object;
}

async function resolveNativeBinding(dataDir: string): Promise<NativeBinding | undefined> {
  const override = process.env.AACPC_SQLITE_NATIVE_BINDING;
  if (override) return override;
  try {
    const sea = (await import("node:sea")) as unknown as {
      isSea?: () => boolean;
      getAssetKeys?: () => string[];
      getRawAsset?: (key: string) => ArrayBuffer;
    };
    if (!sea.isSea?.() || !sea.getRawAsset) return undefined;
    if (!sea.getAssetKeys?.().includes(NATIVE_ASSET)) return undefined;
    const buffer = Buffer.from(sea.getRawAsset(NATIVE_ASSET));
    const targetDir = join(dataDir, "native");
    mkdirSync(targetDir, { recursive: true, mode: 0o700 });
    const target = join(
      targetDir,
      `better_sqlite3-${BETTER_SQLITE3_VERSION}-${process.platform}-${process.arch}.node`,
    );
    const existing = statSync(target, { throwIfNoEntry: false });
    if (!existing || existing.size !== buffer.byteLength) {
      const tmp = target + ".tmp-" + process.pid;
      writeFileSync(tmp, buffer, { mode: 0o600 });
      renameSync(tmp, target);
    }
    chmodSync(target, 0o600);
    // Node SEA 的 require 只允许内置模块，无法直接 require 磁盘上的 .node；
    // 用 process.dlopen 手工加载后把 addon 对象作为 nativeBinding 传给 better-sqlite3。
    return loadNativeAddon(target);
  } catch {
    return undefined;
  }
}

export async function openDatabase(
  dataDir: string,
  log?: (level: "debug" | "info" | "warn" | "error", message: string) => void,
): Promise<DatabaseHandle> {
  ensureCoreDirs(dataDir);
  const dbPath = join(dataDir, "aacpc.db");
  const nativeBinding = await resolveNativeBinding(dataDir);
  const orm = await MikroORM.init({
    entities: allSchemas,
    extensions: [Migrator],
    dbName: dbPath,
    driverOptions: nativeBinding ? ({ nativeBinding } as never) : undefined,
    migrations: {
      migrationsList: [Migration20261224000000InitialSchema, Migration20261225000000ScheduleTasks],
      snapshot: false,
      snapshotOnMigrate: false,
    },
    logger: () => undefined,
  });
  const connection = orm.em.getConnection();
  const db = (await connection.getNativeClient()) as unknown as SqliteDatabase;
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");
  await orm.migrator.up();
  try {
    chmodSync(dbPath, 0o600);
  } catch {
    log?.("warn", "无法设置数据库文件权限：" + dbPath);
  }
  return {
    db,
    orm,
    close: async () => {
      try {
        db.pragma("wal_checkpoint(TRUNCATE)");
      } catch {
        // WAL checkpoint 失败不阻塞关闭
      }
      await orm.close(true);
    },
  };
}

export function readKv(db: SqliteDatabase, key: string): unknown {
  const row = db.prepare("select value_json from kv where key = ?").get(key);
  if (!row || typeof row.value_json !== "string") return undefined;
  try {
    return JSON.parse(row.value_json) as unknown;
  } catch {
    return undefined;
  }
}

export function writeKv(db: SqliteDatabase, key: string, value: unknown): void {
  db.prepare(
    "insert into kv (key, value_json, updated_at) values (?, ?, ?) on conflict(key) do update set value_json = excluded.value_json, updated_at = excluded.updated_at",
  ).run(key, JSON.stringify(value), new Date().toISOString());
}

/** 备份旧 JSON 文件：改名为 <file>.bak-<timestamp>，保留回滚能力。 */
export function backupJsonFile(file: string): string | undefined {
  if (!existsSync(file)) return undefined;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = file + ".bak-" + stamp;
  try {
    renameSync(file, backup);
    return backup;
  } catch {
    return undefined;
  }
}
