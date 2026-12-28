import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { ScheduleService, type ScheduleManager } from "../src/schedule-service";
import { ScheduleStore } from "../src/schedule-store";
import { ScheduleError, type ScheduleTask } from "../src/schedule-types";
import { SessionStore } from "../src/sessions-store";
import type { AgentInfo, NewSessionInput, PromptParams, SessionRecord } from "../src/types";

const BASE = Date.parse("2026-01-01T00:00:00.000Z");
const dirs: string[] = [];
const openStores: SessionStore[] = [];
const services: ScheduleService[] = [];

class FakeManager implements ScheduleManager {
  readonly sessions = new Map<string, SessionRecord>();
  readonly prompts: PromptParams[] = [];
  readonly newSessions: NewSessionInput[] = [];
  failBeforeStart = false;
  private counter = 0;

  addSession(id: string, status: SessionRecord["status"] = "OPEN"): SessionRecord {
    const session: SessionRecord = {
      id,
      name: id,
      agentName: "mock",
      cwd: "/tmp",
      status,
      createdAt: new Date(BASE).toISOString(),
      updatedAt: new Date(BASE).toISOString(),
      eventCount: 0,
      lastSeq: 0,
    };
    this.sessions.set(id, session);
    return session;
  }

  listAgents(): AgentInfo[] {
    return [
      {
        name: "mock",
        type: "custom",
        command: "mock",
        args: [],
        available: true,
        configured: true,
      },
    ];
  }

  defaultCwd(): string {
    return "/tmp";
  }

  async getSession(sessionId: string): Promise<SessionRecord | undefined> {
    return this.sessions.get(sessionId);
  }

  async newSession(input: NewSessionInput): Promise<SessionRecord> {
    this.counter += 1;
    const id = "new-session-" + this.counter;
    const session: SessionRecord = {
      id,
      name: input.name ?? id,
      agentName: input.agentName,
      cwd: input.cwd ?? "/tmp",
      status: "OPEN",
      createdAt: new Date(BASE).toISOString(),
      updatedAt: new Date(BASE).toISOString(),
      eventCount: 0,
      lastSeq: 0,
    };
    this.sessions.set(id, session);
    this.newSessions.push(input);
    return session;
  }

  async prompt(params: PromptParams): Promise<SessionRecord> {
    this.prompts.push(params);
    const session = this.sessions.get(params.sessionId);
    if (!session) throw new Error("会话不存在");
    if (session.status === "RUNNING") throw new Error("该会话正在运行中");
    if (this.failBeforeStart) throw new Error("boom");
    await params.onStart?.();
    return session;
  }
}

interface Harness {
  manager: FakeManager;
  store: ScheduleStore;
  sessionStore: SessionStore;
  service: ScheduleService;
  events: { method: string; data: unknown }[];
  dataDir: string;
  nowMs: () => number;
  setNow: (value: number) => void;
  advance: (ms: number) => void;
  tick: () => Promise<void>;
}

async function setup(now = BASE): Promise<Harness> {
  const dataDir = mkdtempSync(join(tmpdir(), "aacpc-schedule-"));
  dirs.push(dataDir);
  const sessionStore = new SessionStore(dataDir);
  openStores.push(sessionStore);
  await sessionStore.ready;
  const store = new ScheduleStore(sessionStore);
  const manager = new FakeManager();
  let currentNow = now;
  const events: { method: string; data: unknown }[] = [];
  const service = new ScheduleService({
    manager,
    store,
    emit: (method, data) => events.push({ method, data }),
    now: () => currentNow,
    newSessionIntervalMs: 60_000,
  });
  services.push(service);
  await service.start();
  return {
    manager,
    store,
    sessionStore,
    service,
    events,
    dataDir,
    nowMs: () => currentNow,
    setNow: (value) => {
      currentNow = value;
    },
    advance: (ms) => {
      currentNow += ms;
    },
    tick: () => service.tick(),
  };
}

async function cleanup(): Promise<void> {
  for (const service of services.splice(0)) await service.dispose();
  for (const store of openStores.splice(0)) await store.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

afterEach(cleanup);

async function expectScheduleError(promise: Promise<unknown>, code: string): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ScheduleError);
    expect((error as ScheduleError).code).toBe(code);
    return;
  }
  throw new Error("expected a ScheduleError");
}

describe("ScheduleService", () => {
  it("delivers a one-shot session task and ends it", async () => {
    const h = await setup();
    h.manager.addSession("s1");
    const task = await h.service.create({
      title: "check",
      prompt: "check status",
      timing: { kind: "after", afterSeconds: 1 },
      target: { kind: "session", sessionId: "s1" },
    });
    expect(task.scheduledAt).toBe("2026-01-01T00:00:01.000Z");
    expect(task.status).toBe("active");

    h.advance(1000);
    await h.tick();
    expect(h.manager.prompts).toHaveLength(1);
    const prompt = h.manager.prompts[0]!;
    expect(prompt.sessionId).toBe("s1");
    expect(prompt.text).toContain("[SCHEDULE REMINDER]");
    expect(prompt.text).toContain("check status");
    expect(prompt.source).toEqual({
      kind: "schedule",
      scheduleId: task.id,
      occurrenceAt: "2026-01-01T00:00:01.000Z",
    });
    const current = (await h.service.get(task.id))!;
    expect(current.status).toBe("ended");
    expect(current.lastDelivery?.targetSessionId).toBe("s1");
    expect(current.scheduledAt).toBe("2026-01-01T00:00:01.000Z");
  });

  it("defers while the target session is running and retries when idle", async () => {
    const h = await setup();
    h.manager.addSession("s1", "RUNNING");
    const task = await h.service.create({
      title: "busy",
      prompt: "hello",
      timing: { kind: "after", afterSeconds: 1 },
      target: { kind: "session", sessionId: "s1" },
    });
    h.advance(1000);
    await h.tick();
    expect(h.manager.prompts).toHaveLength(0);
    expect((await h.service.get(task.id))?.scheduledAt).toBe("2026-01-01T00:00:01.000Z");

    h.manager.sessions.get("s1")!.status = "OPEN";
    h.advance(16_000);
    await h.tick();
    expect(h.manager.prompts).toHaveLength(1);
    expect((await h.service.get(task.id))?.status).toBe("ended");
  });

  it("delivers only the latest missed occurrence of a recurring task", async () => {
    const h = await setup();
    h.manager.addSession("s1");
    const task = await h.service.create({
      title: "recurring",
      prompt: "tick",
      timing: { kind: "every", everySeconds: 60 },
      target: { kind: "session", sessionId: "s1" },
    });
    expect(task.scheduledAt).toBe("2026-01-01T00:01:00.000Z");
    h.advance(150_000);
    await h.tick();
    expect(h.manager.prompts).toHaveLength(1);
    const current = (await h.service.get(task.id))!;
    expect(current.lastDelivery?.scheduledAt).toBe("2026-01-01T00:02:00.000Z");
    expect(current.scheduledAt).toBe("2026-01-01T00:03:00.000Z");
    expect(current.status).toBe("active");
  });

  it("creates a new_once session once and reuses it", async () => {
    const h = await setup();
    const task = await h.service.create({
      title: "fixed",
      prompt: "hello",
      timing: { kind: "every", everySeconds: 60 },
      target: { kind: "new_once", agentId: "mock" },
    });
    h.advance(60_000);
    await h.tick();
    expect(h.manager.newSessions).toHaveLength(1);
    const first = (await h.service.get(task.id))!;
    expect(first.target).toMatchObject({ kind: "session", sessionId: "new-session-1" });
    expect(first.lastDelivery?.targetSessionId).toBe("new-session-1");
    await new Promise((resolve) => setTimeout(resolve, 20));

    h.advance(60_000);
    await h.tick();
    expect(h.manager.prompts).toHaveLength(2);
    expect(h.manager.newSessions).toHaveLength(1);
    expect(h.manager.prompts[1]!.sessionId).toBe("new-session-1");
  });

  it("creates a fresh session for every delivery of a new target", async () => {
    const h = await setup();
    const task = await h.service.create({
      title: "fresh",
      prompt: "hello",
      timing: { kind: "every", everySeconds: 60 },
      target: { kind: "new", agentId: "mock" },
    });
    h.advance(60_000);
    await h.tick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    h.advance(60_000);
    await h.tick();
    expect(h.manager.newSessions).toHaveLength(2);
    expect(h.manager.prompts.map((prompt) => prompt.sessionId)).toEqual([
      "new-session-1",
      "new-session-2",
    ]);
    expect((await h.service.get(task.id))?.target.kind).toBe("new");
  });

  it("pauses, resumes with a future occurrence, and detects conflicts", async () => {
    const h = await setup();
    h.manager.addSession("s1");
    const task = await h.service.create({
      title: "daily",
      prompt: "daily",
      timing: { kind: "daily", time: "09:00", timeZone: "UTC" },
      target: { kind: "session", sessionId: "s1" },
    });
    expect(task.scheduledAt).toBe("2026-01-01T09:00:00.000Z");
    const paused = await h.service.update(task.id, { active: false });
    expect(paused.status).toBe("paused");

    h.setNow(Date.parse("2026-01-02T10:00:00.000Z"));
    await h.tick();
    expect(h.manager.prompts).toHaveLength(0);

    const resumed = await h.service.update(task.id, { active: true });
    expect(resumed.status).toBe("active");
    expect(resumed.scheduledAt).toBe("2026-01-03T09:00:00.000Z");

    await expectScheduleError(
      h.service.update(task.id, { title: "conflict", expectedUpdatedAt: "wrong" }),
      "schedule_conflict",
    );
    expect((await h.service.get(task.id))?.title).toBe("daily");
  });

  it("runs now without consuming the current occurrence", async () => {
    const h = await setup();
    h.manager.addSession("s1");
    const task = await h.service.create({
      title: "manual",
      prompt: "hello",
      timing: { kind: "after", afterSeconds: 10 },
      target: { kind: "session", sessionId: "s1" },
    });
    const result = await h.service.runNow(task.id);
    expect(result.admitted).toBe(true);
    expect(h.manager.prompts).toHaveLength(1);
    const current = (await h.service.get(task.id))!;
    expect(current.status).toBe("active");
    expect(current.scheduledAt).toBe(task.scheduledAt);
    expect(current.lastDelivery?.targetSessionId).toBe("s1");
  });

  it("records failures, retries after backoff, and deletes tasks", async () => {
    const h = await setup();
    h.manager.addSession("s1");
    h.manager.failBeforeStart = true;
    const task = await h.service.create({
      title: "fail",
      prompt: "hello",
      timing: { kind: "after", afterSeconds: 1 },
      target: { kind: "session", sessionId: "s1" },
    });
    h.advance(1000);
    await h.tick();
    expect(h.manager.prompts).toHaveLength(1);
    const failed = (await h.service.get(task.id))!;
    expect(failed.status).toBe("active");
    expect(failed.lastError).toContain("boom");

    h.manager.failBeforeStart = false;
    h.advance(61_000);
    await h.tick();
    expect(h.manager.prompts).toHaveLength(2);
    expect((await h.service.get(task.id))?.status).toBe("ended");

    expect(await h.service.delete(task.id)).toBe(true);
    expect(await h.service.get(task.id)).toBeUndefined();
  });

  it("persists tasks across a service restart and skips corrupt rows", async () => {
    const h = await setup();
    h.manager.addSession("s1");
    const task = await h.service.create({
      title: "persisted",
      prompt: "hello",
      timing: { kind: "after", afterSeconds: 1 },
      target: { kind: "session", sessionId: "s1" },
    });
    await h.service.dispose();
    services.splice(services.indexOf(h.service), 1);
    await h.sessionStore.close();
    openStores.splice(openStores.indexOf(h.sessionStore), 1);

    const reopenedStore = new SessionStore(h.dataDir);
    openStores.push(reopenedStore);
    await reopenedStore.ready;
    const db = await reopenedStore.database();
    await db.scheduleTask.create({
      data: {
        id: "broken",
        title: "broken",
        status: "active",
        scheduledAt: task.scheduledAt,
        targetKind: "session",
        targetSessionId: "s1",
        taskJson: "{bad",
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
      },
    });
    const store = new ScheduleStore(reopenedStore);
    const manager = new FakeManager();
    manager.addSession("s1");
    let now = Date.parse("2026-01-01T00:00:02.000Z");
    const service = new ScheduleService({
      manager,
      store,
      emit: () => undefined,
      now: () => now,
    });
    services.push(service);
    await service.start();
    await service.tick();
    expect(manager.prompts).toHaveLength(1);
    expect((await service.get(task.id))?.status).toBe("ended");
    expect(await service.get("broken")).toBeUndefined();
    now += 0;
  });

  it("validates titles, prompts, targets and permissions", async () => {
    const h = await setup();
    await expectScheduleError(
      h.service.create({
        title: "  ",
        prompt: "x",
        timing: { kind: "after", afterSeconds: 1 },
        target: { kind: "session", sessionId: "missing" },
      }),
      "invalid_prompt",
    );
    await expectScheduleError(
      h.service.create({
        title: "target",
        prompt: "x",
        timing: { kind: "after", afterSeconds: 1 },
        target: { kind: "session", sessionId: "missing" },
      }),
      "invalid_target",
    );
    await expectScheduleError(
      h.service.create({
        title: "agent",
        prompt: "x",
        timing: { kind: "after", afterSeconds: 1 },
        target: { kind: "new", agentId: "missing" },
      }),
      "invalid_target",
    );
  });
});
