import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, resolve } from "node:path";

import type { WorkspaceSummary } from "./types.js";
import { corePaths } from "./paths.js";
import type { SessionStore } from "./sessions-store.js";

interface WorkspaceRecord {
  path: string;
  name: string;
  createdAt: string;
}

function atomicWrite(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file);
}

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
  private readonly file: string;
  private cache: WorkspaceRecord[] | null = null;

  constructor(
    dataDir: string,
    private readonly sessions: SessionStore,
  ) {
    this.file = corePaths(dataDir).workspaces;
  }

  private read(): WorkspaceRecord[] {
    if (this.cache) return this.cache;
    if (!existsSync(this.file)) {
      this.cache = [];
      return this.cache;
    }
    try {
      const parsed = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
      this.cache = Array.isArray(parsed)
        ? parsed.filter((item): item is WorkspaceRecord => Boolean(item) && typeof (item as WorkspaceRecord).path === "string")
        : [];
    } catch {
      this.cache = [];
    }
    return this.cache;
  }

  private persist(): void {
    if (!this.cache) return;
    atomicWrite(this.file, this.cache);
  }

  list(): WorkspaceSummary[] {
    const byPath = new Map<string, WorkspaceSummary>();

    for (const record of this.read()) {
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

    for (const session of this.sessions.list()) {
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

  create(rawPath: string, rawName?: string): WorkspaceSummary {
    const path = normalizeWorkspacePath(rawPath);
    requireDirectory(path);
    const name = (rawName || "").trim() || defaultWorkspaceName(path);
    const records = this.read();
    const existing = records.find((record) => record.path === path);
    if (existing) {
      existing.name = name;
    } else {
      records.push({ path, name, createdAt: new Date().toISOString() });
    }
    this.persist();
    const summary = this.list().find((item) => item.path === path);
    if (!summary) throw new Error("创建工作区失败");
    return summary;
  }

  rename(rawPath: string, rawName: string): WorkspaceSummary {
    const path = normalizeWorkspacePath(rawPath);
    const name = rawName.trim();
    if (!name) throw new Error("工作区名称不能为空");
    const records = this.read();
    const existing = records.find((record) => record.path === path);
    if (existing) {
      existing.name = name;
    } else {
      requireDirectory(path);
      records.push({ path, name, createdAt: new Date().toISOString() });
    }
    this.persist();
    const summary = this.list().find((item) => item.path === path);
    if (!summary) throw new Error("工作区不存在");
    return summary;
  }

  remove(rawPath: string): { ok: boolean } {
    const path = normalizeWorkspacePath(rawPath);
    const records = this.read();
    const index = records.findIndex((record) => record.path === path);
    if (index < 0) return { ok: false };
    records.splice(index, 1);
    this.persist();
    return { ok: true };
  }
}
