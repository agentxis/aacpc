import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { AgentAuthRequiredError, AgentManager } from "../src/agent-manager";
import type { PermissionPolicy } from "../src/types";

const fixture = fileURLToPath(new URL("./fixtures/mock-agent.mjs", import.meta.url));
const dataDirs: string[] = [];
const workDirs: string[] = [];

function tempDir(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  if (prefix.includes("cwd")) workDirs.push(dir);
  else dataDirs.push(dir);
  return dir;
}

async function waitFor<T>(
  fn: () => T | undefined | Promise<T | undefined>,
  timeout = 5000,
): Promise<T> {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await fn();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("waitFor timeout");
}

function createManager(options: {
  policy?: () => PermissionPolicy;
  defaultModel?: () => string | undefined;
  fixtureArgs?: string[];
  events?: { method: string; data: unknown }[];
  args?: string[];
} = {}) {
  const events = options.events ?? [];
  const dataDir = tempDir("aacpc-data-");
  const cwd = tempDir("aacpc-cwd-");
  const manager = new AgentManager({
    dataDir,
    defaultCwd: cwd,
    emit: (method, data) => events.push({ method, data }),
    getDefaultModel: options.defaultModel,
    getPermissionPolicy: options.policy,
  });
  manager.saveConfig("mock", {
    type: "custom",
    command: process.execPath,
    args: options.args ?? [fixture, ...(options.fixtureArgs ?? [])],
  });
  return { manager, events, cwd };
}

afterEach(() => {
  for (const dir of [...dataDirs, ...workDirs].splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("AgentManager", () => {
  it("creates sessions with defaults and streams prompt events", async () => {
    const { manager, events, cwd } = createManager({ defaultModel: () => "global-model" });
    const session = await manager.newSession({ agentName: "mock", cwd });
    expect(session.status).toBe("OPEN");
    expect(session.name.startsWith("mock · ")).toBe(true);
    expect(session.model).toBe("global-model");
    expect(session.cwd).toBe(cwd);

    const result = await manager.prompt({ sessionId: session.id, text: "hi" });
    expect(result.name).toBe("hi");
    expect(result.stopReason).toBe("end_turn");
    const { events: recorded } = await manager.getEvents(session.id);
    expect(recorded.some((event) => event.kind === "user")).toBe(true);
    expect(recorded.some((event) => event.kind === "agent_message")).toBe(true);
    expect(recorded.some((event) => event.kind === "done")).toBe(true);
    expect(events.some((item) => item.method === "session.update")).toBe(true);
    expect(await manager.stats()).toEqual([{ agentName: "mock", sessions: 1, running: 0 }]);
  });

  it("names an untitled session from its first prompt and keeps it afterwards", async () => {
    const { manager, events, cwd } = createManager();
    const session = await manager.newSession({ agentName: "mock", cwd });
    const first = await manager.prompt({ sessionId: session.id, text: "修复登录页面的问题" });
    expect(first.name).toBe("修复登录页面的问题");
    expect(
      events.some(
        (event) =>
          event.method === "session.status" &&
          (event.data as { session?: { name?: string } }).session?.name ===
            "修复登录页面的问题",
      ),
    ).toBe(true);

    const second = await manager.prompt({ sessionId: session.id, text: "顺便补充测试" });
    expect(second.name).toBe("修复登录页面的问题");
    expect((await manager.getSession(session.id))?.name).toBe("修复登录页面的问题");
  });

  it("normalizes and truncates long first prompts for the session title", async () => {
    const { manager, cwd } = createManager();
    const session = await manager.newSession({ agentName: "mock", cwd });
    const text = "  第一行\n\n第二行  " + "长".repeat(100);
    const result = await manager.prompt({ sessionId: session.id, text });
    expect(Array.from(result.name)).toHaveLength(80);
    expect(result.name.startsWith("第一行 第二行 长")).toBe(true);
    expect(result.name.endsWith("…")).toBe(true);
    expect(result.name).not.toContain("\n");
  });

  it("keeps explicit titles and renames instead of using the first prompt", async () => {
    const { manager, cwd } = createManager();
    const titled = await manager.newSession({
      agentName: "mock",
      cwd,
      name: "自定义标题",
    });
    expect((await manager.prompt({ sessionId: titled.id, text: "第一条消息" })).name).toBe(
      "自定义标题",
    );

    const renamed = await manager.newSession({ agentName: "mock", cwd });
    await manager.renameSession(renamed.id, "先改名再发消息");
    expect((await manager.prompt({ sessionId: renamed.id, text: "第一条消息" })).name).toBe(
      "先改名再发消息",
    );
  });

  it("applies configOptions returned by session/set_config_option", async () => {
    const { manager, cwd } = createManager();
    const session = await manager.newSession({ agentName: "mock", cwd });
    expect(session.configOptions?.map((option) => option.id)).toEqual(["model"]);

    const updated = await manager.setConfigOption(session.id, "model", "other-model");
    expect(updated.configOptions?.map((option) => option.id)).toEqual([
      "model",
      "reasoning_effort",
      "context_window",
    ]);
    expect((await manager.getSession(session.id))?.configOptions?.map((option) => option.id)).toEqual([
      "model",
      "reasoning_effort",
      "context_window",
    ]);
  });

  it("surfaces agent auth requirements, auth URLs and recovery after login", async () => {
    const { manager, events, cwd } = createManager({ args: [fixture, "--auth"] });
    let failed: unknown;
    try {
      await manager.newSession({ agentName: "mock", cwd });
    } catch (error) {
      failed = error;
    }
    expect(failed).toBeInstanceOf(AgentAuthRequiredError);
    expect((failed as AgentAuthRequiredError).agentName).toBe("mock");
    expect((failed as AgentAuthRequiredError).methods.map((method) => method.id)).toEqual([
      "mock-login",
    ]);
    expect(
      events.some(
        (event) =>
          event.method === "agent.auth" &&
          (event.data as { required?: boolean }).required === true,
      ),
    ).toBe(true);

    await manager.authenticate("mock", "mock-login");
    expect(
      events.some(
        (event) =>
          event.method === "agent.auth" &&
          (event.data as { authUrl?: string; provider?: string }).authUrl ===
            "https://example.com/mock-login?provider=mock" &&
          (event.data as { provider?: string }).provider === "mock",
      ),
    ).toBe(true);
    expect(
      events.some(
        (event) =>
          event.method === "agent.auth" &&
          (event.data as { required?: boolean }).required === false,
      ),
    ).toBe(true);
    const session = await manager.newSession({ agentName: "mock", cwd });
    expect(session.id).toBeTruthy();
  });

  it("emits session auth events when a prompt requires authentication", async () => {
    const { manager, events, cwd } = createManager({ args: [fixture, "--auth-prompt"] });
    const session = await manager.newSession({ agentName: "mock", cwd });
    const failed = await manager.prompt({ sessionId: session.id, text: "hi" });
    expect(failed.status).toBe("ERROR");
    expect(
      events.some(
        (event) =>
          event.method === "session.auth" &&
          (event.data as { sessionId?: string }).sessionId === session.id &&
          (event.data as { methods?: { id: string }[] }).methods?.[0]?.id === "mock-login",
      ),
    ).toBe(true);
    await manager.authenticate("mock", "mock-login");
    const retried = await manager.prompt({ sessionId: session.id, text: "hi again" });
    expect(retried.status).toBe("OPEN");
  });

  it("applies configOptions returned when setModel switches model", async () => {
    const { manager, cwd } = createManager();
    const session = await manager.newSession({ agentName: "mock", cwd });

    const updated = await manager.setModel(session.id, "other-model");
    expect(updated.model).toBe("other-model");
    expect(updated.configOptions?.map((option) => option.id)).toEqual([
      "model",
      "reasoning_effort",
      "context_window",
    ]);
  });

  it("applies configOptions returned when newSession specifies a model", async () => {
    const { manager, cwd } = createManager();
    const session = await manager.newSession({
      agentName: "mock",
      cwd,
      model: "other-model",
    });
    expect(session.model).toBe("other-model");
    expect(session.configOptions?.map((option) => option.id)).toEqual([
      "model",
      "reasoning_effort",
      "context_window",
    ]);
  });

  it("rejects empty prompts and concurrent prompts", async () => {
    const { manager, cwd } = createManager();
    const session = await manager.newSession({ agentName: "mock", cwd });
    await expect(manager.prompt({ sessionId: session.id, text: "   " })).rejects.toThrow("消息不能为空");
    const running = manager.prompt({ sessionId: session.id, text: "cancel quickly" });
    await waitFor(async () =>
      (await manager.getSession(session.id))?.status === "RUNNING" ? true : undefined,
    );
    await expect(manager.prompt({ sessionId: session.id, text: "second" })).rejects.toThrow(
      "该会话正在运行中",
    );
    await manager.cancel(session.id);
    await running;
  });

  it("asks for permission and applies the selected option", async () => {
    const { manager, cwd } = createManager();
    const session = await manager.newSession({ agentName: "mock", cwd });
    const pending = manager.prompt({ sessionId: session.id, text: "use a tool" });
    const request = await waitFor(() => manager.pendingPermissionRequests(session.id)[0]);
    expect(request.options.map((option) => option.optionId)).toEqual(["allow", "reject"]);
    manager.permissionReply({ requestId: request.requestId, optionId: "allow" });
    const result = await pending;
    const { events: recorded } = await manager.getEvents(result.id);
    expect(recorded.some((event) => event.kind === "tool_call_update")).toBe(true);
    expect(manager.pendingPermissionRequests(session.id)).toEqual([]);
  });

  it("auto-allows and auto-denies according to the configured policy", async () => {
    let policy: PermissionPolicy = "allow";
    const { manager, cwd } = createManager({ policy: () => policy });
    const session = await manager.newSession({ agentName: "mock", cwd });
    const allowResult = await manager.prompt({ sessionId: session.id, text: "tool allow" });
    expect(manager.pendingPermissionRequests(session.id)).toEqual([]);
    const allowEvents = (await manager.getEvents(allowResult.id)).events;
    expect(allowEvents.some((event) => event.kind === "notice" && event.text?.includes("自动允许"))).toBe(true);
    const completed = allowEvents.find((event) => event.kind === "tool_call_update");
    expect((completed?.data as { status?: string } | undefined)?.status).toBe("completed");

    policy = "deny";
    const denyResult = await manager.prompt({ sessionId: session.id, text: "tool deny" });
    const denyEvents = (await manager.getEvents(denyResult.id)).events;
    expect(denyEvents.some((event) => event.kind === "notice" && event.text?.includes("自动拒绝"))).toBe(true);
    const failed = [...denyEvents].reverse().find((event) => event.kind === "tool_call_update");
    expect((failed?.data as { status?: string } | undefined)?.status).toBe("failed");
  });

  it("tracks pending elicitations and replies with structured content", async () => {
    const { manager, cwd } = createManager();
    const session = await manager.newSession({ agentName: "mock", cwd });
    const pending = manager.prompt({ sessionId: session.id, text: "need elicitation" });
    const request = await waitFor(() => manager.pendingElicitationRequests(session.id)[0]);
    expect(request.message).toBe("请选择一个选项");
    expect(request.requestedSchema).toBeTruthy();
    manager.elicitationReply({ requestId: request.requestId, action: "accept", content: { choice: "A" } });
    const result = await pending;
    expect(manager.pendingElicitationRequests(session.id)).toEqual([]);
    const { events: recorded } = await manager.getEvents(result.id);
    expect(
      recorded.some(
        (event) => event.kind === "agent_message" && event.text?.includes("choice: A"),
      ),
    ).toBe(true);
  });

  it("distinguishes close, archive and delete semantics", async () => {
    const { manager, cwd } = createManager();
    const session = await manager.newSession({ agentName: "mock", cwd });
    await manager.prompt({ sessionId: session.id, text: "hi" });
    const eventCount = (await manager.getEvents(session.id)).events.length;

    const closed = await manager.close(session.id);
    expect(closed.status).toBe("CLOSED");
    expect((await manager.getEvents(session.id)).events).toHaveLength(eventCount);
    const reopened = await manager.reopen(session.id);
    expect(reopened.status).toBe("OPEN");

    const archived = await manager.archive(session.id);
    expect(archived.archivedAt).toBeTruthy();
    expect(archived.status).toBe("CLOSED");
    expect(await manager.getSession(session.id)).toBeDefined();
    const unarchived = await manager.unarchive(session.id);
    expect(unarchived.archivedAt).toBeUndefined();
    expect(unarchived.status).toBe("OPEN");

    expect(await manager.deleteSession(session.id)).toEqual({ ok: true });
    expect(await manager.getSession(session.id)).toBeUndefined();
    expect(await manager.deleteSession(session.id)).toEqual({ ok: false });
  });

  it("lists and imports existing agent sessions", async () => {
    const { manager, cwd } = createManager();
    const available = await manager.listAgentSessions("mock");
    expect(available.map((item) => item.sessionId)).toContain("existing-session");
    expect(available.find((item) => item.sessionId === "existing-session")?.imported).toBe(false);

    const imported = await manager.importSession({
      agentName: "mock",
      sessionId: "existing-session",
      cwd: process.cwd(),
      name: "导入的会话",
    });
    expect(imported.id).toBe("existing-session");
    expect(imported.name).toBe("导入的会话");
    expect(
      (await manager.getEvents(imported.id)).events.some((event) => event.kind === "agent_message"),
    ).toBe(true);
    const after = await manager.listAgentSessions("mock");
    expect(after.find((item) => item.sessionId === "existing-session")?.imported).toBe(true);
    const again = await manager.importSession({ agentName: "mock", sessionId: "existing-session", cwd });
    expect(again.id).toBe("existing-session");
  });

  it("imports and reopens existing sessions via session/resume", async () => {
    const { manager, cwd } = createManager({ fixtureArgs: ["--resume-only"] });
    const available = await manager.listAgentSessions("mock");
    expect(available.map((item) => item.sessionId)).toContain("existing-session");

    const imported = await manager.importSession({
      agentName: "mock",
      sessionId: "existing-session",
      cwd,
    });
    expect(imported.id).toBe("existing-session");
    // session/resume 不重放历史更新，导入后本地事件为空是预期行为。
    expect((await manager.getEvents(imported.id)).events).toEqual([]);

    await manager.close(imported.id);
    const reopened = await manager.reopen(imported.id);
    expect(reopened.status).toBe("OPEN");

    const prompted = await manager.prompt({ sessionId: imported.id, text: "hi" });
    expect(prompted.stopReason).toBe("end_turn");
    expect(prompted.name).toBe("mock · 导入会话");
  });

  it("surfaces ACP error details and drops the local record when import fails", async () => {
    const { manager, cwd } = createManager({ fixtureArgs: ["--resume-only"] });
    await expect(
      manager.importSession({ agentName: "mock", sessionId: "locked-session", cwd }),
    ).rejects.toThrow(/already owned by an active write handle/);
    expect(await manager.getSession("locked-session")).toBeUndefined();
  });

  it("supports scheduled prompt source, onStart, and a per-prompt permission policy", async () => {
    const { manager, cwd } = createManager();
    const session = await manager.newSession({ agentName: "mock", cwd });
    let started = false;
    const result = await manager.prompt({
      sessionId: session.id,
      text: "use a tool",
      source: {
        kind: "schedule",
        scheduleId: "schedule-1",
        occurrenceAt: "2026-01-01T00:00:00.000Z",
      },
      permissionPolicy: "allow",
      onStart: () => {
        started = true;
      },
    });
    expect(started).toBe(true);
    expect(result.status).toBe("OPEN");
    expect(manager.pendingPermissionRequests(session.id)).toEqual([]);
    const events = (await manager.getEvents(session.id)).events;
    const user = events.find((event) => event.kind === "user");
    expect(user?.data).toMatchObject({
      source: "schedule",
      scheduleId: "schedule-1",
      occurrenceAt: "2026-01-01T00:00:00.000Z",
    });
    expect(events.some((event) => event.kind === "notice" && event.text?.includes("自动允许"))).toBe(
      true,
    );
  });

  it("cancels elicitation for unattended scheduled prompts", async () => {
    const { manager, cwd } = createManager();
    const session = await manager.newSession({ agentName: "mock", cwd });
    const result = await manager.prompt({
      sessionId: session.id,
      text: "elicitation",
      unattended: true,
    });
    expect(result.status).toBe("OPEN");
    expect(manager.pendingElicitationRequests(session.id)).toEqual([]);
    const events = (await manager.getEvents(session.id)).events;
    expect(
      events.some((event) => event.kind === "notice" && event.text?.includes("无人值守")),
    ).toBe(true);
    expect(
      events.some(
        (event) => event.kind === "agent_message" && event.text?.includes("choice: cancel"),
      ),
    ).toBe(true);
  });

  it("reloads an existing session after the manager restarts", async () => {
    const events: { method: string; data: unknown }[] = [];
    const dataDir = tempDir("aacpc-data-");
    const cwd = tempDir("aacpc-cwd-");
    const first = new AgentManager({
      dataDir,
      defaultCwd: cwd,
      emit: (method, data) => events.push({ method, data }),
    });
    first.saveConfig("mock", { type: "custom", command: process.execPath, args: [fixture] });
    await first.ready();
    const session = await first.newSession({ agentName: "mock", cwd });
    await first.prompt({ sessionId: session.id, text: "before restart" });
    await first.disposeAll();

    const second = new AgentManager({
      dataDir,
      defaultCwd: cwd,
      emit: (method, data) => events.push({ method, data }),
    });
    await second.ready();
    await second.prepareAfterRestart();
    const restored = await second.prompt({ sessionId: session.id, text: "after restart" });
    expect(restored.status).toBe("OPEN");
    expect(restored.lastError).toBeUndefined();
    const recorded = (await second.getEvents(session.id)).events;
    expect(
      recorded.some(
        (event) =>
          event.kind === "agent_message" && event.text === "loaded history from agent",
      ),
    ).toBe(false);
    expect(
      recorded.some(
        (event) => event.kind === "agent_message" && event.text?.includes("after restart"),
      ),
    ).toBe(true);
    await second.disposeAll();
  });
});
