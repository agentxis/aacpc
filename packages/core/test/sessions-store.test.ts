import { existsSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { SessionStore } from "../src/sessions-store";
import type { SessionUpsertInput } from "../src/types";

const dirs: string[] = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "aacpc-sessions-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function session(id: string): SessionUpsertInput {
  const now = new Date().toISOString();
  return {
    id,
    name: "s-" + id,
    agentName: "mock",
    cwd: process.cwd(),
    status: "OPEN",
    createdAt: now,
    updatedAt: now,
  };
}

describe("SessionStore", () => {
  it("assigns increasing event seq and persists across reloads", async () => {
    const dir = tempDir();
    const store = new SessionStore(dir);
    await store.upsert(session("s1"));
    await store.appendEvent("s1", { kind: "user", text: "hi" });
    await store.appendEvent("s1", { kind: "agent_message", text: "hello" });
    await store.update("s1", { status: "RUNNING", model: "m1" });
    await store.flush();
    await store.close();

    const reloaded = new SessionStore(dir);
    const loaded = (await reloaded.get("s1"))!;
    expect(loaded.status).toBe("RUNNING");
    expect(loaded.model).toBe("m1");
    expect(loaded.eventCount).toBe(2);
    expect(loaded.lastSeq).toBe(2);
    const page = await reloaded.getEvents("s1");
    expect(page.events.map((event) => event.seq)).toEqual([1, 2]);
    expect(page.events.map((event) => event.kind)).toEqual(["user", "agent_message"]);
    expect((await reloaded.appendEvent("s1", { kind: "done" }))!.seq).toBe(3);
    await reloaded.close();
  });

  it("deletes sessions and cascades events", async () => {
    const store = new SessionStore(tempDir());
    await store.upsert(session("s2"));
    await store.appendEvent("s2", { kind: "user", text: "hi" });
    expect(await store.delete("missing")).toBe(false);
    expect(await store.delete("s2")).toBe(true);
    expect(await store.get("s2")).toBeUndefined();
    expect((await store.getEvents("s2")).events).toEqual([]);
    await store.close();
  });

  it("migrates legacy sessions/index.json and jsonl events", async () => {
    const dir = tempDir();
    mkdirSync(join(dir, "sessions"), { recursive: true });
    writeFileSync(
      join(dir, "sessions", "index.json"),
      JSON.stringify([{ id: "legacy", title: "Old", agentId: "mock", cwd: "/tmp", status: "idle" }]),
    );
    writeFileSync(
      join(dir, "sessions", "legacy.jsonl"),
      [
        JSON.stringify({ seq: 1, at: "2026-01-01T00:00:00.000Z", type: "user.prompt", blocks: [{ type: "text", text: "hi" }] }),
        JSON.stringify({ seq: 2, at: "2026-01-01T00:00:01.000Z", type: "session.turn", phase: "end", stopReason: "end_turn" }),
      ].join("\n") + "\n",
    );
    const store = new SessionStore(dir);
    const loaded = (await store.get("legacy"))!;
    expect(loaded.name).toBe("Old");
    const { events } = await store.getEvents("legacy");
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ kind: "user", text: "hi" });
    expect(events[1]).toMatchObject({ kind: "done", text: "end_turn" });
    await store.close();
  });

  it("paginates events by limit, before and since with byte cap", async () => {
    const store = new SessionStore(tempDir());
    await store.upsert(session("p1"));
    for (let index = 1; index <= 20; index += 1) {
      await store.appendEvent("p1", {
        kind: "agent_message",
        text: "x".repeat(200),
        data: { index, payload: "y".repeat(200) },
      });
    }

    const latest = await store.getEvents("p1", { limit: 5 });
    expect(latest.events.map((event) => event.seq)).toEqual([16, 17, 18, 19, 20]);
    expect(latest.hasMore).toBe(true);
    expect(latest.oldestSeq).toBe(16);
    expect(latest.newestSeq).toBe(20);

    const older = await store.getEvents("p1", { before: 16, limit: 5 });
    expect(older.events.map((event) => event.seq)).toEqual([11, 12, 13, 14, 15]);
    expect(older.hasMore).toBe(true);

    const incremental = await store.getEvents("p1", { since: 17, limit: 5 });
    expect(incremental.events.map((event) => event.seq)).toEqual([18, 19, 20]);
    expect(incremental.hasMore).toBe(false);

    const capped = await store.getEvents("p1", { before: 21, limit: 20, maxBytes: 700 });
    expect(capped.events.length).toBeGreaterThan(0);
    expect(capped.events.length).toBeLessThan(7);
    expect(capped.hasMore).toBe(true);
    expect(capped.events.at(-1)!.seq).toBeLessThanOrEqual(20);
    await store.close();
  });

  it("migrates sessions.json once with duplicate seq normalized and backup kept", async () => {
    const dir = tempDir();
    const now = "2026-01-01T00:00:00.000Z";
    writeFileSync(
      join(dir, "sessions.json"),
      JSON.stringify([
        {
          id: "j1",
          name: "JSON",
          agentName: "mock",
          cwd: "/tmp",
          status: "RUNNING",
          createdAt: now,
          updatedAt: now,
          events: [
            { seq: 1, at: now, kind: "user", text: "a" },
            { seq: 1, at: now, kind: "agent_message", text: "b" },
            { at: now, kind: "agent_message", text: "c" },
          ],
        },
        { broken: true },
      ]),
    );
    const store = new SessionStore(dir);
    const record = (await store.get("j1"))!;
    expect(record.name).toBe("JSON");
    expect(record.status).toBe("RUNNING");
    expect(record.eventCount).toBe(3);
    expect(record.lastSeq).toBe(3);
    const { events } = await store.getEvents("j1");
    expect(events.map((event) => event.seq)).toEqual([1, 2, 3]);
    expect(events.map((event) => event.text)).toEqual(["a", "b", "c"]);
    expect(existsSync(join(dir, "sessions.json"))).toBe(false);
    expect(readdirSync(dir).some((name) => name.startsWith("sessions.json.bak-"))).toBe(true);
    await store.close();

    const reopened = new SessionStore(dir);
    expect(await reopened.list()).toHaveLength(1);
    expect((await reopened.get("j1"))!.eventCount).toBe(3);
    await reopened.close();
  });
});
