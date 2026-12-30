import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { AcpConnection, isAuthRequiredError } from "../src/acp-connection";
import type { CreateElicitationRequest, RequestPermissionRequest, SessionNotification } from "@agentclientprotocol/sdk";

const fixture = fileURLToPath(new URL("./fixtures/mock-agent.mjs", import.meta.url));
const connections: AcpConnection[] = [];
const tempDirs: string[] = [];

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "aacpc-acp-"));
  tempDirs.push(dir);
  return dir;
}

async function connect(options: {
  onPermission?: (request: RequestPermissionRequest) => Promise<string | null>;
  onElicitation?: (request: CreateElicitationRequest) => Promise<{ action: "accept"; content?: Record<string, unknown> }>;
  args?: string[];
} = {}) {
  const updates: SessionNotification[] = [];
  const connection = await AcpConnection.create({
    command: process.execPath,
    args: [fixture, ...(options.args ?? [])],
    env: {},
    cwd: tempDir(),
    onUpdate: (notification) => updates.push(notification),
    onPermission: options.onPermission ?? (async () => "allow"),
    onElicitation: options.onElicitation ?? (async () => ({ action: "accept", content: {} })),
  });
  connections.push(connection);
  return { connection, updates };
}

async function waitFor<T>(fn: () => T | undefined, timeout = 5000): Promise<T> {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = fn();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("waitFor timeout");
}

afterEach(() => {
  for (const connection of connections.splice(0)) connection.close();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("AcpConnection", () => {
  it("initializes ACP v1 and exposes capabilities", async () => {
    const { connection } = await connect();
    expect(connection.alive).toBe(true);
    expect(connection.capabilities?.loadSession).toBe(true);
    expect(connection.capabilities?.sessionCapabilities?.list).toBeTruthy();
    expect(connection.authInfo).toEqual({ methods: [], url: null });
  });

  it("creates, prompts, configures and closes a session", async () => {
    const { connection, updates } = await connect();
    const created = await connection.newSession(tempDir());
    expect(created.sessionId).toBeTruthy();
    expect(created.modes?.currentModeId).toBe("default");
    expect(created.configOptions?.[0]?.id).toBe("model");

    const response = await connection.prompt(created.sessionId, "hello");
    expect(response.stopReason).toBe("end_turn");
    expect(updates.some((item) => item.update.sessionUpdate === "agent_message_chunk")).toBe(true);

    await connection.setMode(created.sessionId, "plan");
    const configOptions = await connection.setConfigOption(
      created.sessionId,
      "model",
      "other-model",
    );
    expect(configOptions?.map((option) => option.id)).toEqual([
      "model",
      "reasoning_effort",
      "context_window",
    ]);
    const modelOptions = await connection.setModel(created.sessionId, "other-model");
    expect(modelOptions?.map((option) => option.id)).toEqual([
      "model",
      "reasoning_effort",
      "context_window",
    ]);
    await connection.authenticate("noop");
    await connection.closeSession(created.sessionId);
  });

  it("surfaces ACP authentication requirements and auth URL notifications", async () => {
    const authUrls: { authUrl: string; provider?: string }[] = [];
    const connection = await AcpConnection.create({
      command: process.execPath,
      args: [fixture, "--auth"],
      env: {},
      cwd: tempDir(),
      onUpdate: () => undefined,
      onPermission: async () => "allow",
      onElicitation: async () => ({ action: "accept", content: {} }),
      onAuthUrl: (info) => authUrls.push(info),
    });
    connections.push(connection);
    expect(connection.authInfo.methods.map((method) => method.id)).toEqual(["mock-login"]);
    let failed: unknown;
    try {
      await connection.newSession(tempDir());
    } catch (error) {
      failed = error;
    }
    expect(isAuthRequiredError(failed)).toBe(true);
    await connection.authenticate("mock-login");
    expect(authUrls).toEqual([
      { authUrl: "https://example.com/mock-login?provider=mock", provider: "mock" },
    ]);
    expect(connection.authInfo.url).toBeNull();
    const created = await connection.newSession(tempDir());
    expect(created.sessionId).toBeTruthy();
  });

  it("bridges permission requests and tool updates", async () => {
    const permissions: RequestPermissionRequest[] = [];
    const { connection, updates } = await connect({
      onPermission: async (request) => {
        permissions.push(request);
        return "allow";
      },
    });
    const created = await connection.newSession(tempDir());
    const response = await connection.prompt(created.sessionId, "use a tool");
    expect(response.stopReason).toBe("end_turn");
    expect(permissions).toHaveLength(1);
    expect(permissions[0]?.options.map((option) => option.kind)).toContain("allow_once");
    const toolUpdate = updates.find(
      (item) =>
        item.update.sessionUpdate === "tool_call_update" && item.update.status === "completed",
    );
    expect(toolUpdate).toBeTruthy();
  });

  it("bridges elicitation forms", async () => {
    const requests: CreateElicitationRequest[] = [];
    const { connection, updates } = await connect({
      onElicitation: async (request) => {
        requests.push(request);
        return { action: "accept", content: { choice: "B" } };
      },
    });
    const created = await connection.newSession(tempDir());
    await connection.prompt(created.sessionId, "need elicitation");
    expect(requests).toHaveLength(1);
    const message = updates.find(
      (item) =>
        item.update.sessionUpdate === "agent_message_chunk" &&
        item.update.messageId === "elicitation-result",
    );
    expect(message).toBeTruthy();
    if (message?.update.sessionUpdate === "agent_message_chunk") {
      expect(JSON.stringify(message.update.content)).toContain("choice: B");
    }
  });

  it("handles client filesystem read and write requests", async () => {
    const { connection, updates } = await connect();
    const cwd = tempDir();
    const created = await connection.newSession(cwd);
    await connection.prompt(created.sessionId, "check fs");
    expect(readFileSync(join(cwd, "mock-agent-written.txt"), "utf8")).toContain("line2");
    const message = updates.find(
      (item) =>
        item.update.sessionUpdate === "agent_message_chunk" &&
        item.update.messageId === "fs-result",
    );
    expect(message).toBeTruthy();
    if (message?.update.sessionUpdate === "agent_message_chunk") {
      expect(JSON.stringify(message.update.content)).toContain("fs read: line2");
    }
  });

  it("loads legacy sessions and lists sessions with pagination", async () => {
    const { connection, updates } = await connect();
    const loaded = await connection.loadSession("existing-session", process.cwd());
    expect(loaded).not.toBeNull();
    expect(updates.some((item) => item.update.sessionUpdate === "agent_message_chunk")).toBe(true);

    const created = await connection.newSession(tempDir());
    const sessions = await connection.listSessions();
    expect(sessions?.map((item) => item.sessionId)).toEqual(
      expect.arrayContaining(["existing-session", created.sessionId]),
    );
  });

  it("resumes sessions when the agent only supports session/resume", async () => {
    const { connection, updates } = await connect({ args: ["--resume-only"] });
    expect(connection.capabilities?.loadSession).toBeFalsy();
    expect(connection.capabilities?.sessionCapabilities?.resume).toBeTruthy();
    expect(connection.canRestoreSession).toBe(true);
    expect(await connection.loadSession("existing-session", process.cwd())).toBeNull();

    const resumed = await connection.restoreSession("existing-session", process.cwd());
    expect(resumed).not.toBeNull();
    expect(resumed?.configOptions?.[0]?.id).toBe("model");
    expect(updates.some((item) => item.update.sessionUpdate === "agent_message_chunk")).toBe(false);
  });

  it("surfaces ACP error details when restoring a session fails", async () => {
    const { connection } = await connect({ args: ["--resume-only"] });
    await expect(connection.restoreSession("locked-session", process.cwd())).rejects.toThrow(
      /already owned by an active write handle/,
    );
  });

  it("suppresses replay updates during silent session load", async () => {
    const { connection, updates } = await connect();
    const loaded = await connection.loadSession("existing-session", process.cwd(), {
      silent: true,
    });
    expect(loaded).not.toBeNull();
    expect(updates).toEqual([]);
  });

  it("forwards silent to session/load from restoreSession", async () => {
    const { connection, updates } = await connect();
    const restored = await connection.restoreSession("existing-session", process.cwd(), {
      silent: true,
    });
    expect(restored).not.toBeNull();
    expect(updates).toEqual([]);
  });

  it("sends session/cancel and keeps the connection alive", async () => {
    const { connection, updates } = await connect();
    const created = await connection.newSession(tempDir());
    const prompt = connection.prompt(created.sessionId, "please cancel");
    await waitFor(() =>
      updates.find((item) => item.update.sessionUpdate === "agent_message_chunk") ? true : undefined,
    );
    await connection.cancel(created.sessionId);
    const response = await prompt;
    expect(response.stopReason).toBe("cancelled");
    expect(connection.alive).toBe(true);
  });
});
