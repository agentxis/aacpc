import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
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

  it("registers workspaces, merges session-derived paths and counts archives", async () => {
    const dataDir = tempDir();
    const project = join(tempDir(), "project");
    const other = join(tempDir(), "other");
    mkdirSync(project);
    mkdirSync(other);
    const sessions = new SessionStore(dataDir);
    const now = new Date().toISOString();
    await sessions.upsert({
      id: "a",
      name: "a",
      agentName: "mock",
      cwd: project,
      status: "OPEN",
      createdAt: now,
      updatedAt: now,
    });
    await sessions.upsert({
      id: "b",
      name: "b",
      agentName: "mock",
      cwd: project,
      status: "CLOSED",
      archivedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await sessions.upsert({
      id: "c",
      name: "c",
      agentName: "mock",
      cwd: other,
      status: "OPEN",
      createdAt: now,
      updatedAt: now,
    });
    const workspaces = new WorkspaceStore(dataDir, sessions);
    const created = await workspaces.create(project, "我的项目");
    expect(created.registered).toBe(true);
    expect(created.name).toBe("我的项目");
    expect(created.sessionCount).toBe(1);
    expect(created.archivedCount).toBe(1);
    const derived = (await workspaces.list()).find((item) => item.path === other)!;
    expect(derived.registered).toBe(false);
    expect(await workspaces.remove(project)).toEqual({ ok: true });
    expect((await workspaces.list()).find((item) => item.path === project)?.registered).toBe(false);
    await sessions.close();
  });

  it("rejects non-directory workspaces", async () => {
    const dataDir = tempDir();
    const sessions = new SessionStore(dataDir);
    const workspaces = new WorkspaceStore(dataDir, sessions);
    await sessions.ready;
    const missing = join(dataDir, "missing");
    await expect(workspaces.create(missing)).rejects.toThrow("路径不存在");
    writeFileSync(join(dataDir, "not-a-dir"), "x");
    await expect(workspaces.create(join(dataDir, "not-a-dir"))).rejects.toThrow();
    await sessions.close();
  });

  it("migrates workspaces.json once", async () => {
    const dataDir = tempDir();
    const project = join(tempDir(), "project");
    mkdirSync(project);
    writeFileSync(
      join(dataDir, "workspaces.json"),
      JSON.stringify([{ path: project, name: "Legacy", createdAt: "2026-01-01T00:00:00.000Z" }]),
    );
    const sessions = new SessionStore(dataDir);
    const workspaces = new WorkspaceStore(dataDir, sessions);
    const list = await workspaces.list();
    expect(list.find((item) => item.path === project)?.name).toBe("Legacy");
    expect(list.find((item) => item.path === project)?.registered).toBe(true);
    await sessions.close();
    const reopenedSessions = new SessionStore(dataDir);
    const reopened = new WorkspaceStore(dataDir, reopenedSessions);
    expect((await reopened.list()).find((item) => item.path === project)?.name).toBe("Legacy");
    await reopenedSessions.close();
  });
});
