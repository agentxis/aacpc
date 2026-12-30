import { Readable, Writable } from "node:stream";
import { join } from "node:path";
import { agent, methods, ndJsonStream, RequestError } from "@agentclientprotocol/sdk";

const sessions = new Map();
sessions.set("existing-session", {
  sessionId: "existing-session",
  cwd: process.cwd(),
  title: "已有的 Agent 会话",
  updatedAt: "2026-01-01T00:00:00.000Z",
  cancelled: false,
});
let counter = 0;
const wideConfig = process.argv.includes("--wide-config");
const resumeOnly = process.argv.includes("--resume-only");
const authBeforeSession = process.argv.includes("--auth");
const authBeforePrompt = process.argv.includes("--auth-prompt");
const authHoldMs = Number(process.env.MOCK_AUTH_HOLD_MS ?? 0);
const authMethods =
  authBeforeSession || authBeforePrompt
    ? [
        {
          id: "mock-login",
          name: "Mock Login",
          description: "Mock browser login",
        },
      ]
    : [];
let authenticated = authMethods.length === 0;

const DEFAULT_MODES = {
  currentModeId: "default",
  availableModes: [
    { id: "default", name: "默认" },
    { id: "plan", name: "计划" },
  ],
};

function configOptions(currentValue = "mock-model") {
  if (wideConfig) {
    return [
      {
        id: "mode",
        name: "Mode",
        type: "select",
        currentValue: "auto",
        options: [
          { value: "default", name: "Default" },
          { value: "auto", name: "Auto" },
        ],
      },
      {
        id: "collaboration_mode",
        name: "Collaboration mode",
        type: "select",
        currentValue: "default",
        options: [
          { value: "default", name: "Default" },
          { value: "pair", name: "Pair" },
        ],
      },
      {
        id: "model",
        name: "Model",
        type: "select",
        currentValue,
        options: [
          { value: "mock-model", name: "DeepSeek-V4.1-Flash-1214" },
          { value: "other-model", name: "Other Model" },
        ],
      },
      {
        id: "reasoning_effort",
        name: "Reasoning effort",
        type: "select",
        currentValue: "medium",
        options: [
          { value: "low", name: "Low" },
          { value: "medium", name: "Medium" },
          { value: "high", name: "High" },
        ],
      },
      {
        id: "context_window",
        name: "Context Window",
        type: "select",
        currentValue: "200k",
        options: [
          { value: "200k", name: "200K" },
          { value: "1m", name: "1M" },
        ],
      },
    ];
  }
  const options = [
    {
      id: "model",
      name: "Model",
      type: "select",
      currentValue,
      options: [
        { value: "mock-model", name: "Mock Model" },
        { value: "other-model", name: "Other Model" },
      ],
    },
  ];
  if (currentValue === "other-model") {
    options.push(
      {
        id: "reasoning_effort",
        name: "Reasoning Effort",
        type: "select",
        currentValue: "medium",
        options: [
          { value: "low", name: "Low" },
          { value: "medium", name: "Medium" },
          { value: "high", name: "High" },
        ],
      },
      {
        id: "context_window",
        name: "Context Window",
        type: "select",
        currentValue: "200k",
        options: [
          { value: "200k", name: "200K" },
          { value: "1m", name: "1M" },
        ],
      },
    );
  }
  return options;
}

function textOfPrompt(params) {
  return (params.prompt ?? [])
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

async function sendText(client, sessionId, messageId, text) {
  await client.notify(methods.client.session.update, {
    sessionId,
    update: {
      sessionUpdate: "agent_message_chunk",
      messageId,
      content: { type: "text", text },
    },
  });
}

const app = agent({ name: "mock-agent" })
  .onRequest(methods.agent.initialize, async () => ({
    protocolVersion: 1,
    agentCapabilities: {
      loadSession: !resumeOnly,
      promptCapabilities: { image: false, audio: false, embeddedContext: false },
      mcpCapabilities: { http: false, sse: false },
      sessionCapabilities: resumeOnly
        ? { list: {}, close: {}, resume: {} }
        : { list: {}, close: {} },
    },
    authMethods,
  }))
  .onRequest(methods.agent.authenticate, async ({ params, client }) => {
    if (authMethods.length > 0) {
      if (params.methodId !== "mock-login") {
        throw RequestError.invalidParams({ methodId: params.methodId });
      }
      await client.notify("_codebuddy.ai/authUrl", {
        authUrl: "https://example.com/mock-login?provider=mock",
        provider: "mock",
      });
      if (Number.isFinite(authHoldMs) && authHoldMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, authHoldMs));
      }
      authenticated = true;
    }
    return {};
  })
  .onRequest(methods.agent.session.new, async ({ params }) => {
    if (authBeforeSession && !authenticated) {
      throw RequestError.authRequired({ category: "auth" });
    }
    counter += 1;
    const sessionId = "mock-session-" + counter;
    const cwd = params.cwd || process.cwd();
    const title = wideConfig
      ? "TRAE · 2026/12/29 14:08:52"
      : "Mock 会话 " + counter;
    sessions.set(sessionId, { sessionId, cwd, title, cancelled: false });
    return { sessionId, modes: DEFAULT_MODES, configOptions: configOptions() };
  })
  .onRequest(methods.agent.session.load, async ({ params, client }) => {
    let existing = sessions.get(params.sessionId);
    if (!existing) {
      existing = { sessionId: params.sessionId, cwd: params.cwd, title: params.sessionId, cancelled: false };
      sessions.set(params.sessionId, existing);
    }
    await sendText(client, params.sessionId, "loaded-history", "loaded history from agent");
    return { modes: DEFAULT_MODES, configOptions: configOptions() };
  })
  .onRequest(methods.agent.session.resume, async ({ params }) => {
    if (params.sessionId === "locked-session") {
      throw new RequestError(-32603, "Internal error", {
        details: `session "${params.sessionId}" is already owned by an active write handle`,
      });
    }
    let existing = sessions.get(params.sessionId);
    if (!existing) {
      existing = { sessionId: params.sessionId, cwd: params.cwd, title: params.sessionId, cancelled: false };
      sessions.set(params.sessionId, existing);
    }
    return { modes: DEFAULT_MODES, configOptions: configOptions() };
  })
  .onRequest(methods.agent.session.list, async ({ params }) => {
    const all = [...sessions.values()]
      .filter((item) => !params.cwd || item.cwd === params.cwd)
      .map((item) => ({
        sessionId: item.sessionId,
        title: item.title,
        cwd: item.cwd,
        updatedAt: item.updatedAt,
      }));
    if (!params.cursor && all.length > 1) {
      return { sessions: all.slice(0, 1), nextCursor: "page-2" };
    }
    if (params.cursor === "page-2") {
      return { sessions: all.slice(1), nextCursor: null };
    }
    return { sessions: params.cursor ? [] : all, nextCursor: null };
  })
  .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
    if (authBeforePrompt && !authenticated) {
      throw RequestError.authRequired({ category: "auth" });
    }
    const text = textOfPrompt(params);
    const session = sessions.get(params.sessionId) ?? {
      sessionId: params.sessionId,
      cwd: process.cwd(),
      cancelled: false,
    };
    sessions.set(params.sessionId, session);
    session.cancelled = false;

    if (text.includes("cancel")) {
      await sendText(client, params.sessionId, "cancel-wait", "waiting for cancel");
      const started = Date.now();
      while (!session.cancelled && Date.now() - started < 3000) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return { stopReason: session.cancelled ? "cancelled" : "end_turn" };
    }

    if (text.includes("fs")) {
      const target = join(session.cwd, "mock-agent-written.txt");
      await client.request(methods.client.fs.writeTextFile, {
        sessionId: params.sessionId,
        path: target,
        content: "line1\nline2\nline3\n",
      });
      const read = await client.request(methods.client.fs.readTextFile, {
        sessionId: params.sessionId,
        path: target,
        line: 2,
        limit: 1,
      });
      await sendText(client, params.sessionId, "fs-result", "fs read: " + read.content.trim());
      return { stopReason: "end_turn" };
    }

    if (text.includes("tool")) {
      await client.notify(methods.client.session.update, {
        sessionId: params.sessionId,
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "tool-1",
          title: "写入文件",
          kind: "edit",
          status: "pending",
        },
      });
      const permission = await client.request(methods.client.session.requestPermission, {
        sessionId: params.sessionId,
        toolCall: { toolCallId: "tool-1", title: "写入文件", kind: "edit", status: "pending" },
        options: [
          { optionId: "allow", name: "允许", kind: "allow_once" },
          { optionId: "reject", name: "拒绝", kind: "reject_once" },
        ],
      });
      const selected =
        permission.outcome.outcome === "selected" ? permission.outcome.optionId : "cancelled";
      await client.notify(methods.client.session.update, {
        sessionId: params.sessionId,
        update: {
          sessionUpdate: "tool_call_update",
          toolCallId: "tool-1",
          status: selected === "allow" ? "completed" : "failed",
          content: [{ type: "content", content: { type: "text", text: "permission: " + selected } }],
        },
      });
      await sendText(client, params.sessionId, "tool-result", "tool finished: " + selected);
      return { stopReason: "end_turn" };
    }

    if (text.includes("elicitation")) {
      const response = await client.request(methods.client.elicitation.create, {
        sessionId: params.sessionId,
        message: "请选择一个选项",
        mode: "form",
        requestedSchema: {
          type: "object",
          properties: {
            choice: {
              type: "string",
              title: "选项",
              oneOf: [
                { const: "A", title: "选项 A" },
                { const: "B", title: "选项 B" },
              ],
            },
          },
          required: ["choice"],
        },
      });
      const value =
        response.action === "accept" ? String(response.content?.choice ?? "") : response.action;
      await sendText(client, params.sessionId, "elicitation-result", "choice: " + value);
      return { stopReason: "end_turn" };
    }

    await sendText(client, params.sessionId, "mock-message", "hello from mock: " + text);
    return { stopReason: "end_turn" };
  })
  .onRequest(methods.agent.session.close, async () => ({}))
  .onRequest(methods.agent.session.setMode, async ({ params }) => {
    const session = sessions.get(params.sessionId);
    if (session) session.mode = params.modeId;
    return {};
  })
  .onRequest(methods.agent.session.setConfigOption, async ({ params }) => {
    const session = sessions.get(params.sessionId);
    if (session) session.configValue = params.value;
    if (params.configId === "model") {
      return { configOptions: configOptions(String(params.value)) };
    }
    return { configOptions: configOptions() };
  })
  .onNotification(methods.agent.session.cancel, async ({ params }) => {
    const session = sessions.get(params.sessionId);
    if (session) session.cancelled = true;
  });

const connection = app.connect(
  ndJsonStream(Writable.toWeb(process.stdout), Readable.toWeb(process.stdin)),
);
connection.closed.catch(() => {});
