import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, resolve } from "node:path";

import type { WorkspaceSummary } from "./types.js";
import { corePaths } from "./paths.js";
import type { SessionStore, SessionStoreLog } from "./sessions-store.js";
import { backupJsonFile, readKv, writeKv } from "./db/database.js";
import type { PrismaClient } from "./generated/prisma/client.js";

interface WorkspaceRecord {
  path: string;
  name: string;
  createdAt: string;
}

const MIGRATION_KEY = "migrated_workspaces_json";

export function normalizeWorkspacePath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return homedir();
  if (trimmed === "~") return homedir();
  if (trimmed.startsWith("~/")) return resolve(homedir(), trimmed.slice(2));
  return resolve(trimmed);
}

export function defaultWorkspaceName(path: string): string {
  const name = basename(path);
  return name && name !== "/" ? name : path;
}

function requireDirectory(path: string): void {
  const info = statSync(path, { throwIfNoEntry: false });
  if (!info) throw new Error("路径不存在：" + path);
  if (!info.isDirectory()) throw new Error("不是目录：" + path);
}

export class WorkspaceStore {
  readonly ready: Promise<void>;
  private db!: PrismaClient;

  constructor(
    private readonly dataDir: string,
    private readonly sessions: SessionStore,
    private readonly log?: SessionStoreLog,
  ) {
    this.ready = this.init();
  }

  private async init(): Promise<void> {
    this.db = await this.sessions.database();
    await this.migrateFromJson();
  }

  private async migrateFromJson(): Promise<void> {
    if ((await readKv(this.db, MIGRATION_KEY)) !== undefined) return;
    const file = corePaths(this.dataDir).workspaces;
    if (existsSync(file)) {
      try {
        const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
        const records = Array.isArray(parsed)
          ? parsed.filter(
              (item): item is WorkspaceRecord =>
                Boolean(item) && typeof (item as WorkspaceRecord).path === "string",
            )
          : [];
        await this.db.$transaction(
          async (tx) => {
            for (const record of records) {
              const name = record.name || defaultWorkspaceName(record.path);
              const createdAt = record.createdAt || new Date().toISOString();
              await tx.workspace.upsert({
                where: { path: record.path },
                create: { path: record.path, name, createdAt },
                update: { name, createdAt },
              });
            }
          },
          { timeout: 60_000, maxWait: 30_000 },
        );
        await writeKv(this.db, MIGRATION_KEY, {
          at: new Date().toISOString(),
          source: "workspaces.json",
          count: records.length,
        });
        backupJsonFile(file);
      } catch (error) {
        this.log?.(
          "warn",
          "workspaces.json 解析失败，跳过导入：" +
            (error instanceof Error ? error.message : String(error)),
        );
        await writeKv(this.db, MIGRATION_KEY, {
          at: new Date().toISOString(),
          source: "workspaces.json",
          error: "invalid_json",
        });
      }
      return;
    }
    await writeKv(this.db, MIGRATION_KEY, { at: new Date().toISOString(), source: "empty" });
  }

  private async readRegistered(): Promise<WorkspaceRecord[]> {
    await this.ready;
    const rows = await this.db.workspace.findMany({ orderBy: { createdAt: "asc" } });
    return rows.map((row) => ({ path: row.path, name: row.name, createdAt: row.createdAt }));
  }

  async list(): Promise<WorkspaceSummary[]> {
    const byPath = new Map<string, WorkspaceSummary>();

    for (const record of await this.readRegistered()) {
      byPath.set(record.path, {
        path: record.path,
        name: record.name || defaultWorkspaceName(record.path),
        createdAt: record.createdAt,
        sessionCount: 0,
        archivedCount: 0,
        lastActiveAt: undefined,
        registered: true,
      });
    }

    for (const session of await this.sessions.list()) {
      const path = session.cwd ? normalizeWorkspacePath(session.cwd) : homedir();
      let summary = byPath.get(path);
      if (!summary) {
        summary = {
          path,
          name: defaultWorkspaceName(path),
          createdAt: session.createdAt,
          sessionCount: 0,
          archivedCount: 0,
          lastActiveAt: undefined,
          registered: false,
        };
        byPath.set(path, summary);
      }
      if (session.archivedAt) summary.archivedCount += 1;
      else summary.sessionCount += 1;
      if (!summary.lastActiveAt || session.updatedAt > summary.lastActiveAt) {
        summary.lastActiveAt = session.updatedAt;
      }
    }

    return [...byPath.values()].sort((a, b) => {
      if (Boolean(a.lastActiveAt) !== Boolean(b.lastActiveAt)) return a.lastActiveAt ? -1 : 1;
      if (a.lastActiveAt && b.lastActiveAt && a.lastActiveAt !== b.lastActiveAt) {
        return b.lastActiveAt.localeCompare(a.lastActiveAt);
      }
      if (a.createdAt !== b.createdAt) return b.createdAt.localeCompare(a.createdAt);
      return a.name.localeCompare(b.name);
    });
  }

  async create(rawPath: string, rawName?: string): Promise<WorkspaceSummary> {
    await this.ready;
    const path = normalizeWorkspacePath(rawPath);
    requireDirectory(path);
    const name = (rawName || "").trim() || defaultWorkspaceName(path);
    await this.db.workspace.upsert({
      where: { path },
      create: { path, name, createdAt: new Date().toISOString() },
      update: { name },
    });
    const summary = (await this.list()).find((item) => item.path === path);
    if (!summary) throw new Error("创建工作区失败");
    return summary;
  }

  async rename(rawPath: string, rawName: string): Promise<WorkspaceSummary> {
    await this.ready;
    const path = normalizeWorkspacePath(rawPath);
    const name = rawName.trim();
    if (!name) throw new Error("工作区名称不能为空");
    const existing = await this.db.workspace.findUnique({ where: { path }, select: { path: true } });
    if (existing) {
      await this.db.workspace.update({ where: { path }, data: { name } });
    } else {
      requireDirectory(path);
      await this.db.workspace.create({
        data: { path, name, createdAt: new Date().toISOString() },
      });
    }
    const summary = (await this.list()).find((item) => item.path === path);
    if (!summary) throw new Error("工作区不存在");
    return summary;
  }

  async remove(rawPath: string): Promise<{ ok: boolean }> {
    await this.ready;
    const path = normalizeWorkspacePath(rawPath);
    const result = await this.db.workspace.deleteMany({ where: { path } });
    return { ok: result.count > 0 };
  }
}
