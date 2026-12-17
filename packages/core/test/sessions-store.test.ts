import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { SessionStore } from "../src/sessions-store";
import type { SessionState } from "../src/types";

const dirs: string[] = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "aacpc-sessions-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function session(id: string): SessionState {
  const now = new Date().toISOString();
  return {
    id,
    name: "s-" + id,
    agentName: "mock",
    cwd: process.cwd(),
    status: "OPEN",
    createdAt: now,
    updatedAt: now,
    events: [],
  };
}

describe("SessionStore", () => {
  it("assigns increasing event seq and persists across reloads", () => {
    const dir = tempDir();
    const store = new SessionStore(dir);
    store.upsert(session("s1"));
    store.appendEvent("s1", { kind: "user", text: "hi" });
    store.appendEvent("s1", { kind: "agent_message", text: "hello" });
    store.update("s1", { status: "RUNNING", model: "m1" });
    store.flush();

    const reloaded = new SessionStore(dir);
    const loaded = reloaded.get("s1")!;
    expect(loaded.status).toBe("RUNNING");
    expect(loaded.model).toBe("m1");
    expect(loaded.events.map((event) => event.seq)).toEqual([1, 2]);
    expect(loaded.events.map((event) => event.kind)).toEqual(["user", "agent_message"]);
    expect(reloaded.appendEvent("s1", { kind: "done" })!.events.at(-1)!.seq).toBe(3);
  });

  it("deletes sessions and handles missing ids", () => {
    const store = new SessionStore(tempDir());
    store.upsert(session("s2"));
    expect(store.delete("missing")).toBe(false);
    expect(store.delete("s2")).toBe(true);
    expect(store.get("s2")).toBeUndefined();
  });

  it("migrates legacy sessions/index.json and jsonl events", () => {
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
    const loaded = store.get("legacy")!;
    expect(loaded.name).toBe("Old");
    expect(loaded.events).toHaveLength(2);
    expect(loaded.events[0]).toMatchObject({ kind: "user", text: "hi" });
    expect(loaded.events[1]).toMatchObject({ kind: "done", text: "end_turn" });
  });
});
