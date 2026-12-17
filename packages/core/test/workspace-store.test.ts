import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { SessionStore } from "../src/sessions-store";
import { WorkspaceStore, normalizeWorkspacePath } from "../src/workspace-store";

const dirs: string[] = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "aacpc-workspaces-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("WorkspaceStore", () => {
  it("normalizes paths and expands home", () => {
    expect(normalizeWorkspacePath("~/foo")).toContain("/foo");
    expect(normalizeWorkspacePath("   ")).not.toBe("");
    expect(normalizeWorkspacePath("/tmp/../tmp")).toBe("/tmp");
  });

  it("registers workspaces, merges session-derived paths and counts archives", () => {
    const dataDir = tempDir();
    const project = join(tempDir(), "project");
    const other = join(tempDir(), "other");
    mkdirSync(project);
    mkdirSync(other);
    const sessions = new SessionStore(dataDir);
    const now = new Date().toISOString();
    sessions.upsert({
      id: "a",
      name: "a",
      agentName: "mock",
      cwd: project,
      status: "OPEN",
      createdAt: now,
      updatedAt: now,
      events: [],
    });
    sessions.upsert({
      id: "b",
      name: "b",
      agentName: "mock",
      cwd: project,
      status: "CLOSED",
      archivedAt: now,
      createdAt: now,
      updatedAt: now,
      events: [],
    });
    sessions.upsert({
      id: "c",
      name: "c",
      agentName: "mock",
      cwd: other,
      status: "OPEN",
      createdAt: now,
      updatedAt: now,
      events: [],
    });
    const workspaces = new WorkspaceStore(dataDir, sessions);
    const created = workspaces.create(project, "我的项目");
    expect(created.registered).toBe(true);
    expect(created.name).toBe("我的项目");
    expect(created.sessionCount).toBe(1);
    expect(created.archivedCount).toBe(1);
    const derived = workspaces.list().find((item) => item.path === other)!;
    expect(derived.registered).toBe(false);
    expect(workspaces.remove(project)).toEqual({ ok: true });
    expect(workspaces.list().find((item) => item.path === project)?.registered).toBe(false);
  });

  it("rejects non-directory workspaces", () => {
    const dataDir = tempDir();
    const workspaces = new WorkspaceStore(dataDir, new SessionStore(dataDir));
    const missing = join(dataDir, "missing");
    expect(() => workspaces.create(missing)).toThrow("路径不存在");
    expect(() => workspaces.create(join(dataDir, "not-a-dir"))).toThrow();
  });
});
