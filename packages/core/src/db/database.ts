import { chmodSync, existsSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { PrismaClient } from "../generated/prisma/client.js";
import { runMigrations } from "./migrations.js";
import { ensureCoreDirs } from "../paths.js";

const NATIVE_ASSET = "better_sqlite3.node";
const BETTER_SQLITE3_VERSION = "13.2.0";

export interface DatabaseHandle {
  prisma: PrismaClient;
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

async function applyPragmas(prisma: PrismaClient): Promise<void> {
  await prisma.$queryRawUnsafe("pragma journal_mode = WAL");
  await prisma.$queryRawUnsafe("pragma synchronous = NORMAL");
  await prisma.$queryRawUnsafe("pragma busy_timeout = 5000");
  await prisma.$queryRawUnsafe("pragma foreign_keys = ON");
}

export async function openDatabase(
  dataDir: string,
  log?: (level: "debug" | "info" | "warn" | "error", message: string) => void,
): Promise<DatabaseHandle> {
  ensureCoreDirs(dataDir);
  const dbPath = join(dataDir, "aacpc.db");
  const nativeBinding = await resolveNativeBinding(dataDir);
  const adapter = new PrismaBetterSqlite3({
    url: dbPath,
    timeout: 5000,
    ...(nativeBinding ? { nativeBinding } : {}),
  });
  const prisma = new PrismaClient({ adapter });
  try {
    await applyPragmas(prisma);
    await runMigrations(prisma);
  } catch (error) {
    await prisma.$disconnect().catch(() => undefined);
    throw error;
  }
  try {
    chmodSync(dbPath, 0o600);
  } catch {
    log?.("warn", "无法设置数据库文件权限：" + dbPath);
  }
  return {
    prisma,
    close: async () => {
      try {
        await prisma.$queryRawUnsafe("pragma wal_checkpoint(TRUNCATE)");
      } catch {
        // WAL checkpoint 失败不阻塞关闭
      }
      await prisma.$disconnect();
    },
  };
}

export async function readKv(prisma: PrismaClient, key: string): Promise<unknown> {
  const row = await prisma.kv.findUnique({ where: { key }, select: { valueJson: true } });
  if (!row) return undefined;
  try {
    return JSON.parse(row.valueJson) as unknown;
  } catch {
    return undefined;
  }
}

export async function writeKv(prisma: PrismaClient, key: string, value: unknown): Promise<void> {
  const valueJson = JSON.stringify(value);
  const updatedAt = new Date().toISOString();
  await prisma.kv.upsert({
    where: { key },
    create: { key, valueJson, updatedAt },
    update: { valueJson, updatedAt },
  });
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
