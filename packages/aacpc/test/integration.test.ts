import { mkdtemp, readFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";

import { startServer, type RunningServer } from "../src/server/server";

const mockAgent = fileURLToPath(new URL("../../core/test/fixtures/mock-agent.mjs", import.meta.url));
const token = "test-token";

let server: RunningServer;
let dataDir: string;
let agentId: string;

function baseUrl(): string {
  return server.url.replace(/\/\?.*$/, "");
}

async function raw(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("X-AACPC-Token", token);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(baseUrl() + path, { ...init, headers });
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await raw(path, init);
  if (!response.ok) throw new Error(response.status + " " + (await response.text()));
  return (await response.json()) as T;
}

async function waitFor<T>(fn: () => Promise<T | undefined>, timeout = 5000): Promise<T> {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await fn();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("waitFor timeout");
}

async function createSession(title = "test"): Promise<{ id: string; status: string }> {
  return call("/api/sessions", {
    method: "POST",
    body: JSON.stringify({ agentId, cwd: dataDir, title }),
  });
}

beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "aacpc-test-"));
  await mkdir(join(dataDir, "project"), { recursive: true });
  server = await startServer({
    port: 0,
    host: "127.0.0.1",
    dataDir,
    token,
    noOpen: true,
  });
  const agent = await call<{ id: string }>("/api/agents", {
    method: "POST",
    body: JSON.stringify({ name: "mock", command: process.execPath, args: [mockAgent] }),
  });
  agentId = agent.id;
});

afterAll(async () => {
  await server.close();
  await rm(dataDir, { recursive: true, force: true });
});

describe("aacpc server", () => {
  it("protects API routes and exposes health/bootstrap", async () => {
    const health = await fetch(baseUrl() + "/api/health");
    expect(health.status).toBe(200);
    const unauthorized = await fetch(baseUrl() + "/api/bootstrap");
    expect(unauthorized.status).toBe(401);

    const bootstrap = await call<{
      version: string;
      config: { defaultAgentId: string; defaultModel: string; defaultPermission: string };
      agents: { id: string }[];
      sessions: unknown[];
      dataDir: string;
    }>("/api/bootstrap");
    expect(bootstrap.version).toBeTruthy();
    expect(bootstrap.config.defaultPermission).toBe("ask");
    expect(bootstrap.agents.some((agent) => agent.id === "mock")).toBe(true);
    expect(bootstrap.dataDir).toBe(dataDir);
  });

  it("lists registry agents and validates agent input", async () => {
    const registry = await call<Array<{ id: string; installed: boolean }>>("/api/agents/registry");
    expect(registry.length).toBeGreaterThan(10);
    expect(registry.some((item) => item.id === "opencode")).toBe(true);

    const invalid = await raw("/api/agents", {
      method: "POST",
      body: JSON.stringify({ name: "bad name", command: "x" }),
    });
    expect(invalid.status).toBe(400);

    const updated = await call<{ name: string; description: string }>("/api/agents/mock", {
      method: "PATCH",
      body: JSON.stringify({ description: "updated" }),
    });
    expect(updated.description).toBe("updated");
    expect(updated.name).toBe("mock");
  });

  it("updates default config and applies default model to new sessions", async () => {
    const updated = await call<{ defaultAgentId: string; defaultModel: string; defaultPermission: string }>(
      "/api/config",
      {
        method: "PATCH",
        body: JSON.stringify({
          defaultAgentId: "mock",
          defaultModel: "configured-model",
          defaultPermission: "ask",
        }),
      },
    );
    expect(updated).toMatchObject({
      defaultAgentId: "mock",
      defaultModel: "configured-model",
      defaultPermission: "ask",
    });
    const session = await createSession("default-model");
    const detail = await call<{ session: { model?: string } }>("/api/sessions/" + session.id);
    expect(detail.session.model).toBe("configured-model");
    await call("/api/sessions/" + session.id, { method: "DELETE" });
  });

  it("creates a session, streams a prompt and replays events", async () => {
    const session = await createSession();
    expect(session.status).toBe("idle");

    const result = await call<{ stopReason: string }>("/api/sessions/" + session.id + "/prompt", {
      method: "POST",
      body: JSON.stringify({ blocks: [{ type: "text", text: "hi" }] }),
    });
    expect(result.stopReason).toBe("end_turn");

    const page = await call<{
      events: Array<{ type: string; seq: number }>;
      hasMore: boolean;
      oldestSeq: number | null;
      newestSeq: number | null;
    }>("/api/sessions/" + session.id + "/events");
    const events = page.events;
    expect(events.some((event) => event.type === "user.prompt")).toBe(true);
    expect(events.some((event) => event.type === "session.update")).toBe(true);
    expect(events.some((event) => event.type === "session.turn")).toBe(true);
    expect(events.map((event) => event.seq)).toEqual([...events.map((event) => event.seq)].sort((a, b) => a - b));
    expect(page.newestSeq).toBe(events.at(-1)?.seq);
    expect(page.oldestSeq).toBe(events[0]?.seq);

    const detail = await call<{ session: { eventCount?: number; lastSeq?: number } }>(
      "/api/sessions/" + session.id,
    );
    expect(detail.session.eventCount).toBe(events.length);
    expect(detail.session.lastSeq).toBe(events.at(-1)?.seq);
    const list = await call<Array<{ id: string; modes?: unknown; configOptions?: unknown }>>(
      "/api/sessions",
    );
    const listed = list.find((item) => item.id === session.id)!;
    expect(listed.modes).toBeUndefined();
    expect(listed.configOptions).toBeUndefined();

    const sinceFirst = await call<{ events: Array<{ seq: number }> }>(
      "/api/sessions/" + session.id + "/events?since=1",
    );
    expect(sinceFirst.events.every((event) => event.seq > 1)).toBe(true);
    expect(sinceFirst.events.length).toBe(events.length - 1);
    const limited = await call<{ events: Array<{ seq: number }>; hasMore: boolean }>(
      "/api/sessions/" + session.id + "/events?limit=1",
    );
    expect(limited.events).toHaveLength(1);
    expect(limited.hasMore).toBe(true);
    const badSince = await raw("/api/sessions/" + session.id + "/events?since=abc");
    expect(badSince.status).toBe(400);
    const missing = await call<{ events: unknown[]; hasMore: boolean }>(
      "/api/sessions/missing/events",
    );
    expect(missing.events).toEqual([]);
    expect(missing.hasMore).toBe(false);
  });

  it("answers inline permission requests over HTTP", async () => {
    const session = await createSession("permission");
    const prompt = call<{ stopReason: string }>("/api/sessions/" + session.id + "/prompt", {
      method: "POST",
      body: JSON.stringify({ blocks: [{ type: "text", text: "use a tool" }] }),
    });
    const pending = await waitFor(async () => {
      const detail = await call<{ pendingPermissions: Array<{ id: string; options: unknown[] }> }>(
        "/api/sessions/" + session.id,
      );
      return detail.pendingPermissions[0];
    });
    expect(pending.options).toHaveLength(2);
    await call("/api/sessions/" + session.id + "/permissions/" + pending.id, {
      method: "POST",
      body: JSON.stringify({ optionId: "allow" }),
    });
    expect((await prompt).stopReason).toBe("end_turn");
    const events = (
      await call<{ events: Array<{ type: string; update?: { status?: string } }> }>(
        "/api/sessions/" + session.id + "/events",
      )
    ).events;
    expect(
      events.some((event) => event.type === "session.update" && event.update?.status === "completed"),
    ).toBe(true);
    await call("/api/sessions/" + session.id, { method: "DELETE" });
  });

  it("answers elicitation requests and supports default permission policy", async () => {
    const session = await createSession("elicitation");
    const prompt = call<{ stopReason: string }>("/api/sessions/" + session.id + "/prompt", {
      method: "POST",
      body: JSON.stringify({ blocks: [{ type: "text", text: "need elicitation" }] }),
    });
    const pending = await waitFor(async () => {
      const detail = await call<{ pendingElicitations: Array<{ id: string; message: string }> }>(
        "/api/sessions/" + session.id,
      );
      return detail.pendingElicitations[0];
    });
    expect(pending.message).toBe("请选择一个选项");
    await call("/api/elicitations/" + pending.id, {
      method: "POST",
      body: JSON.stringify({ sessionId: session.id, action: "accept", content: { choice: "A" } }),
    });
    await prompt;
    const events = (
      await call<{ events: Array<{ type: string; update?: { content?: { text?: string } } }> }>(
        "/api/sessions/" + session.id + "/events",
      )
    ).events;
    expect(events.some((event) => event.update?.content?.text?.includes("choice: A"))).toBe(true);

    await call("/api/config", {
      method: "PATCH",
      body: JSON.stringify({ defaultPermission: "allow" }),
    });
    const auto = await call<{ stopReason: string }>("/api/sessions/" + session.id + "/prompt", {
      method: "POST",
      body: JSON.stringify({ blocks: [{ type: "text", text: "tool auto" }] }),
    });
    expect(auto.stopReason).toBe("end_turn");
    const after = (
      await call<{ events: Array<{ type: string; update?: { text?: string; sessionUpdate?: string } }> }>(
        "/api/sessions/" + session.id + "/events",
      )
    ).events;
    expect(
      after.some(
        (event) =>
          event.update?.text?.includes("自动允许") ||
          (event.update as { message?: string } | undefined)?.message?.includes("自动允许"),
      ),
    ).toBe(true);
    await call("/api/config", {
      method: "PATCH",
      body: JSON.stringify({ defaultPermission: "ask" }),
    });
    await call("/api/sessions/" + session.id, { method: "DELETE" });
  });

  it("closes, reopens, archives, pins, renames and deletes sessions", async () => {
    const session = await createSession("lifecycle");
    const closed = await call<{ status: string }>("/api/sessions/" + session.id + "/close", { method: "POST" });
    expect(closed.status).toBe("closed");
    const reopened = await call<{ status: string }>("/api/sessions/" + session.id + "/reopen", { method: "POST" });
    expect(reopened.status).toBe("idle");
    const archived = await call<{ archivedAt?: string; status: string }>(
      "/api/sessions/" + session.id + "/archive",
      { method: "POST" },
    );
    expect(archived.archivedAt).toBeTruthy();
    expect(archived.status).toBe("closed");
    const unarchived = await call<{ archivedAt?: string }>("/api/sessions/" + session.id + "/unarchive", {
      method: "POST",
    });
    expect(unarchived.archivedAt).toBeUndefined();
    const pinned = await call<{ pinned?: boolean }>("/api/sessions/" + session.id + "/pin", {
      method: "POST",
      body: JSON.stringify({ pinned: true }),
    });
    expect(pinned.pinned).toBe(true);
    const renamed = await call<{ title: string }>("/api/sessions/" + session.id + "/rename", {
      method: "POST",
      body: JSON.stringify({ name: "renamed" }),
    });
    expect(renamed.title).toBe("renamed");
    const deleted = await call<{ ok: boolean }>("/api/sessions/" + session.id, { method: "DELETE" });
    expect(deleted.ok).toBe(true);
    const missing = await raw("/api/sessions/" + session.id);
    expect(missing.status).toBe(404);
  });

  it("lists agent sessions and imports an existing session", async () => {
    const available = await call<Array<{ sessionId: string; imported: boolean }>>(
      "/api/agents/" + agentId + "/sessions",
    );
    const existing = available.find((item) => item.sessionId === "existing-session");
    expect(existing).toBeTruthy();
    expect(existing?.imported).toBe(false);
    const imported = await call<{ id: string; title: string }>("/api/sessions/import", {
      method: "POST",
      body: JSON.stringify({
        agentId,
        sessionId: "existing-session",
        cwd: dataDir,
        title: "导入会话",
      }),
    });
    expect(imported.id).toBe("existing-session");
    expect(imported.title).toBe("导入会话");
    const events = (
      await call<{ events: Array<{ update?: { content?: { text?: string } } }> }>(
        "/api/sessions/existing-session/events",
      )
    ).events;
    expect(events.some((event) => event.update?.content?.text?.includes("loaded history"))).toBe(true);
    const invalid = await raw("/api/sessions/import", {
      method: "POST",
      body: JSON.stringify({ agentId, sessionId: "" }),
    });
    expect(invalid.status).toBe(400);
    await call("/api/sessions/existing-session", { method: "DELETE" });
  });

  it("imports sessions from an agent that only supports session/resume", async () => {
    const agent = await call<{ id: string }>("/api/agents", {
      method: "POST",
      body: JSON.stringify({
        name: "mock-resume",
        command: process.execPath,
        args: [mockAgent, "--resume-only"],
      }),
    });
    const available = await call<Array<{ sessionId: string }>>(
      "/api/agents/" + agent.id + "/sessions",
    );
    expect(available.some((item) => item.sessionId === "existing-session")).toBe(true);
    const imported = await call<{ id: string; title: string }>("/api/sessions/import", {
      method: "POST",
      body: JSON.stringify({
        agentId: agent.id,
        sessionId: "existing-session",
        cwd: dataDir,
        title: "resume 导入",
      }),
    });
    expect(imported.id).toBe("existing-session");
    await call("/api/sessions/" + imported.id + "/close", { method: "POST" });
    const reopened = await call<{ status: string }>(
      "/api/sessions/" + imported.id + "/reopen",
      { method: "POST" },
    );
    expect(reopened.status).toBe("idle");
    await call("/api/sessions/" + imported.id, { method: "DELETE" });
  });

  it("manages workspaces and rejects unknown API paths", async () => {
    const project = join(dataDir, "project");
    const created = await call<{ path: string; registered: boolean }>("/api/workspaces", {
      method: "POST",
      body: JSON.stringify({ path: project, name: "Project" }),
    });
    expect(created.registered).toBe(true);
    const renamed = await call<{ name: string }>("/api/workspaces", {
      method: "PATCH",
      body: JSON.stringify({ path: project, name: "Renamed" }),
    });
    expect(renamed.name).toBe("Renamed");
    const dirs = await call<{ entries: unknown[] }>("/api/fs/dirs?path=" + encodeURIComponent(dataDir));
    expect(dirs.entries.length).toBeGreaterThan(0);
    const removed = await call<{ ok: boolean }>("/api/workspaces", {
      method: "DELETE",
      body: JSON.stringify({ path: project }),
    });
    expect(removed.ok).toBe(true);
    const notFound = await raw("/api/does-not-exist");
    expect(notFound.status).toBe(404);
    expect((await notFound.json()).code).toBe("not_found");
  });

  it("handles agent authentication requirements end to end", async () => {
    const authAgent = await call<{ id: string }>("/api/agents", {
      method: "POST",
      body: JSON.stringify({
        name: "authmock",
        command: process.execPath,
        args: [mockAgent, "--auth"],
      }),
    });
    const denied = await raw("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ agentId: authAgent.id, cwd: dataDir, title: "auth" }),
    });
    expect(denied.status).toBe(401);
    const body = (await denied.json()) as {
      code: string;
      agentId: string;
      authMethods: Array<{ id: string; name: string }>;
    };
    expect(body.code).toBe("auth_required");
    expect(body.agentId).toBe("authmock");
    expect(body.authMethods[0]?.id).toBe("mock-login");

    const wsUrl = baseUrl().replace(/^http/, "ws") + "/ws?token=" + token;
    const ws = new WebSocket(wsUrl);
    const events: Array<{ type: string; agentId?: string; authUrl?: string; provider?: string }> = [];
    ws.on("message", (data) => {
      try {
        events.push(JSON.parse(String(data)));
      } catch {
        // ignore malformed frames
      }
    });
    await new Promise<void>((resolve, reject) => {
      ws.on("open", () => resolve());
      ws.on("error", reject);
    });

    const authenticated = await call<{ name: string; authMethods: string[] }>(
      "/api/agents/" + authAgent.id + "/authenticate",
      { method: "POST", body: JSON.stringify({ methodId: "mock-login" }) },
    );
    expect(authenticated.name).toBe("authmock");
    expect(authenticated.authMethods).toContain("mock-login");

    const created = await call<{ id: string; status: string }>("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ agentId: authAgent.id, cwd: dataDir, title: "auth ok" }),
    });
    expect(created.status).toBe("idle");
    await waitFor(async () =>
      events.some((event) => event.type === "agent.auth" && event.authUrl) ? true : undefined,
    );
    expect(
      events.some(
        (event) =>
          event.type === "agent.auth" && event.agentId === "authmock" && event.provider === "mock",
      ),
    ).toBe(true);
    ws.close();
    await call("/api/sessions/" + created.id, { method: "DELETE" });
  });

  it("serves the built web app with SPA fallback", async () => {
    const login = await fetch(baseUrl() + "/?token=" + token, { redirect: "manual" });
    expect(login.status).toBe(303);
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    expect(cookie).toContain("aacpc-auth-");
    const index = await fetch(baseUrl() + "/", { headers: { Cookie: cookie } });
    expect(index.status).toBe(200);
    expect(await index.text()).toContain("AACPC");
    const route = await fetch(baseUrl() + "/settings", { headers: { Cookie: cookie } });
    expect(route.status).toBe(200);
    expect(await route.text()).toContain("<!doctype html>");
  });

  it("validates WebSocket token and Origin", async () => {
    const url = baseUrl().replace(/^http/, "ws") + "/ws?token=" + token;
    const hello = await new Promise<string>((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.on("message", (data) => {
        resolve(String(data));
        ws.close();
      });
      ws.on("error", reject);
    });
    expect(JSON.parse(hello).type).toBe("hello");

    const rejected = await new Promise<number>((resolve) => {
      const ws = new WebSocket(url, { headers: { Origin: "http://evil.example" } });
      ws.on("close", (code) => resolve(code));
      ws.on("error", () => undefined);
    });
    expect([1006, 1008]).toContain(rejected);
  });

  it("creates, updates, runs and deletes scheduled tasks with validation", async () => {
    const session = await createSession("schedule-target");
    const created = await call<{
      id: string;
      status: string;
      scheduledAt: string;
      updatedAt: string;
      target: { kind: string; sessionId: string };
    }>("/api/schedules", {
      method: "POST",
      body: JSON.stringify({
        title: "schedule api",
        prompt: "scheduled run",
        timing: { kind: "at", at: new Date(Date.now() + 3_600_000).toISOString() },
        target: { kind: "session", sessionId: session.id },
        permission: "allow",
      }),
    });
    expect(created.status).toBe("active");
    expect(created.target).toEqual({ kind: "session", sessionId: session.id });

    const listed = await call<Array<{ id: string }>>("/api/schedules");
    expect(listed.some((task) => task.id === created.id)).toBe(true);

    const updated = await call<{ title: string; updatedAt: string }>(
      "/api/schedules/" + created.id,
      {
        method: "PATCH",
        body: JSON.stringify({
          title: "schedule api updated",
          expectedUpdatedAt: created.updatedAt,
        }),
      },
    );
    expect(updated.title).toBe("schedule api updated");
    const conflict = await raw("/api/schedules/" + created.id, {
      method: "PATCH",
      body: JSON.stringify({ title: "conflict", expectedUpdatedAt: "stale" }),
    });
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).code).toBe("schedule_conflict");

    const run = await call<{ admitted: boolean }>("/api/schedules/" + created.id + "/run", {
      method: "POST",
    });
    expect(run.admitted).toBe(true);
    const events = (
      await call<{
        events: Array<{ type: string; source?: string; scheduleId?: string }>;
      }>("/api/sessions/" + session.id + "/events")
    ).events;
    expect(
      events.some(
        (event) =>
          event.type === "user.prompt" &&
          event.source === "schedule" &&
          event.scheduleId === created.id,
      ),
    ).toBe(true);

    const invalid = await raw("/api/schedules", {
      method: "POST",
      body: JSON.stringify({
        title: "bad",
        prompt: "bad",
        timing: { kind: "every", everySeconds: 1 },
        target: { kind: "session", sessionId: session.id },
      }),
    });
    expect(invalid.status).toBe(400);

    await call("/api/schedules/" + created.id, { method: "DELETE" });
    await call("/api/sessions/" + session.id, { method: "DELETE" });
  });

  it("delivers scheduled tasks in the background and protects referenced sessions", async () => {
    const session = await createSession("schedule-auto");
    const task = await call<{ id: string }>("/api/schedules", {
      method: "POST",
      body: JSON.stringify({
        title: "auto",
        prompt: "scheduled auto",
        timing: { kind: "after", afterSeconds: 1 },
        target: { kind: "session", sessionId: session.id },
        permission: "allow",
      }),
    });
    const ended = await waitFor(async () => {
      const current = await call<{ status: string }>("/api/schedules/" + task.id);
      return current.status === "ended" ? current : undefined;
    }, 8000);
    expect(ended.status).toBe("ended");
    const events = (
      await call<{
        events: Array<{ type: string; source?: string; scheduleId?: string; update?: { content?: { text?: string } } }>;
      }>("/api/sessions/" + session.id + "/events")
    ).events;
    expect(
      events.some(
        (event) =>
          event.type === "user.prompt" &&
          event.source === "schedule" &&
          event.scheduleId === task.id,
      ),
    ).toBe(true);
    expect(
      events.some((event) => event.update?.content?.text?.includes("scheduled auto")),
    ).toBe(true);
    await call("/api/schedules/" + task.id, { method: "DELETE" });
    await call("/api/sessions/" + session.id, { method: "DELETE" });

    const protectedSession = await createSession("schedule-protected");
    const active = await call<{ id: string }>("/api/schedules", {
      method: "POST",
      body: JSON.stringify({
        title: "protect",
        prompt: "protect",
        timing: { kind: "every", everySeconds: 3600 },
        target: { kind: "session", sessionId: protectedSession.id },
      }),
    });
    const blockedDelete = await raw("/api/sessions/" + protectedSession.id, {
      method: "DELETE",
    });
    expect(blockedDelete.status).toBe(409);
    const deleteBody = await blockedDelete.json();
    expect(deleteBody.code).toBe("schedule_conflict");
    expect(deleteBody.tasks.some((item: { id: string }) => item.id === active.id)).toBe(true);
    const blockedArchive = await raw(
      "/api/sessions/" + protectedSession.id + "/archive",
      { method: "POST" },
    );
    expect(blockedArchive.status).toBe(409);
    await call("/api/schedules/" + active.id, {
      method: "PATCH",
      body: JSON.stringify({ active: false }),
    });
    await call("/api/sessions/" + protectedSession.id, { method: "DELETE" });
    await call("/api/schedules/" + active.id, { method: "DELETE" });
  });

  it("broadcasts schedule.changed over websocket", async () => {
    const url = baseUrl().replace(/^http/, "ws") + "/ws?token=" + token;
    const messages: Array<{ type: string; task?: { id: string } }> = [];
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      ws.on("open", () => resolve());
      ws.on("error", reject);
    });
    ws.on("message", (data) => {
      try {
        messages.push(JSON.parse(String(data)));
      } catch {
        // ignore malformed frames
      }
    });
    const session = await createSession("schedule-ws");
    const created = await call<{ id: string }>("/api/schedules", {
      method: "POST",
      body: JSON.stringify({
        title: "ws",
        prompt: "ws",
        timing: { kind: "at", at: new Date(Date.now() + 3_600_000).toISOString() },
        target: { kind: "session", sessionId: session.id },
      }),
    });
    const changed = await waitFor(async () =>
      messages.find(
        (message) => message.type === "schedule.changed" && message.task?.id === created.id,
      ),
    );
    expect(changed?.type).toBe("schedule.changed");
    await call("/api/schedules/" + created.id, { method: "DELETE" });
    await call("/api/sessions/" + session.id, { method: "DELETE" });
    ws.close();
  });

  it("reads and writes files for agent fs requests", async () => {
    const session = await createSession("fs");
    await call("/api/sessions/" + session.id + "/prompt", {
      method: "POST",
      body: JSON.stringify({ blocks: [{ type: "text", text: "check fs" }] }),
    });
    const content = await readFile(join(dataDir, "mock-agent-written.txt"), "utf8");
    expect(content).toContain("line2");
    await call("/api/sessions/" + session.id, { method: "DELETE" });
  });
});
