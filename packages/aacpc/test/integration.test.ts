import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { startServer, type RunningServer } from "../src/server/server";

const here = fileURLToPath(new URL(".", import.meta.url));
const mockAgent = join(here, "fixtures", "mock-agent.mjs");
const token = "test-token";

let server: RunningServer;
let dataDir: string;
let agentId: string;

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(server.url.replace(/\/\?.*$/, "") + path, {
    ...init,
    headers: {
      "X-AACPC-Token": token,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return (await response.json()) as T;
}

beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "aacpc-test-"));
  server = await startServer({
    port: 0,
    host: "127.0.0.1",
    dataDir,
    token,
    noOpen: true,
  });

  const agent = await call<{ id: string }>("/api/agents", {
    method: "POST",
    body: JSON.stringify({
      name: "mock",
      command: process.execPath,
      args: [mockAgent],
    }),
  });
  agentId = agent.id;
});

afterAll(async () => {
  await server.close();
  await rm(dataDir, { recursive: true, force: true });
});

describe("aacpc server", () => {
  it("creates a session and streams a prompt", async () => {
    const session = await call<{ id: string; status: string }>("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ agentId, cwd: dataDir, title: "test" }),
    });

    expect(session.status).toBe("idle");

    const result = await call<{ stopReason: string }>(`/api/sessions/${session.id}/prompt`, {
      method: "POST",
      body: JSON.stringify({ blocks: [{ type: "text", text: "hi" }] }),
    });
    expect(result.stopReason).toBe("end_turn");

    const events = await call<Array<{ type: string }>>(
      `/api/sessions/${session.id}/events`,
    );
    expect(events.some((event) => event.type === "user.prompt")).toBe(true);
    expect(events.some((event) => event.type === "session.update")).toBe(true);
    expect(events.some((event) => event.type === "session.turn")).toBe(true);
  });
});
