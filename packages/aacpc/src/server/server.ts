import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

import fastifyCompress from "@fastify/compress";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { WebSocket } from "ws";
import { z } from "zod";

import {
  AgentAuthRequiredError,
  AgentManager,
  ScheduleError,
  ScheduleService,
  ScheduleStore,
  type AuthMethodInfo as CoreAuthMethodInfo,
  type AgentInfo as CoreAgentInfo,
  type PermissionRequest as CorePermissionRequest,
  type ScheduleTask as CoreScheduleTask,
  type SessionEvent as CoreSessionEvent,
  type SessionRecord as CoreSessionRecord,
} from "@aacpc/core";

import type {
  AgentSessionView,
  AgentView,
  AppConfig,
  BootstrapResponse,
  CreateSessionRequest,
  ElicitationSchemaView,
  ImportSessionRequest,
  PromptRequest,
  ScheduleRunResponse,
  ScheduleTaskView,
  ServerEvent,
  SessionMeta,
} from "@aacpc/protocol";
import { AACPC_VERSION } from "../shared/version.js";
import { AppConfigStore } from "./config-store.js";
import { contentTypeFor, embeddedWebAssets } from "./embedded-web.js";
import { Logger } from "./logger.js";
import { resolveDataDir } from "./paths.js";

const agentInput = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  command: z.string().min(1).max(500),
  args: z.array(z.string().max(500)).optional(),
  env: z.record(z.string(), z.string()).optional(),
  installHint: z.string().max(500).optional(),
  type: z.enum(["registry", "custom"]).optional(),
  presetId: z.string().optional(),
});

const schedulePermissionInput = z.enum(["default", "ask", "allow", "deny"]);
const scheduleNewTargetInput = z.object({
  agentId: z.string().min(1).max(200),
  cwd: z.string().max(2000).optional(),
  name: z.string().max(200).optional(),
  mode: z.string().max(200).optional(),
  model: z.string().max(200).optional(),
});
const scheduleTargetInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("session"), sessionId: z.string().min(1) }),
  scheduleNewTargetInput.extend({ kind: z.literal("new_once") }),
  scheduleNewTargetInput.extend({ kind: z.literal("new") }),
]);
const scheduleTimingInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("at"), at: z.string().min(1) }),
  z.object({ kind: z.literal("after"), afterSeconds: z.number() }),
  z.object({ kind: z.literal("every"), everySeconds: z.number() }),
  z.object({ kind: z.literal("daily"), time: z.string(), timeZone: z.string().min(1) }),
  z.object({
    kind: z.literal("weekly"),
    time: z.string(),
    timeZone: z.string().min(1),
    weekdays: z.array(z.number()),
  }),
  z.object({ kind: z.literal("cron"), expression: z.string().min(1), timeZone: z.string().min(1) }),
  z.object({ kind: z.literal("rrule"), rrule: z.string().min(1) }),
]);
const createScheduleInput = z.object({
  title: z.string(),
  prompt: z.string(),
  timing: scheduleTimingInput,
  target: scheduleTargetInput,
  permission: schedulePermissionInput.optional(),
});
const updateScheduleInput = z.object({
  title: z.string().optional(),
  prompt: z.string().optional(),
  timing: scheduleTimingInput.optional(),
  target: scheduleTargetInput.optional(),
  permission: schedulePermissionInput.optional(),
  active: z.boolean().optional(),
  expectedUpdatedAt: z.string().optional(),
});

export interface ServerOptions {
  port: number;
  host: string;
  dataDir?: string;
  token?: string;
  verbose?: boolean;
  noOpen?: boolean;
}

export interface RunningServer {
  app: FastifyInstance;
  url: string;
  token: string;
  dataDir: string;
  close: () => Promise<void>;
}

function webRoot(): string {
  if (process.env.AACPC_WEB_DIR) {
    const configured = resolve(process.env.AACPC_WEB_DIR);
    if (existsSync(join(configured, "index.html"))) return configured;
  }
  const bundled = resolve(dirname(fileURLToPath(import.meta.url)), "../web");
  if (existsSync(join(bundled, "index.html"))) return bundled;
  const cwd = resolve(process.cwd(), "dist/web");
  if (existsSync(join(cwd, "index.html"))) return cwd;
  const monorepo = resolve(process.cwd(), "../web/dist");
  if (existsSync(join(monorepo, "index.html"))) return monorepo;
  return bundled;
}

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const dataDir = resolveDataDir(options.dataDir);
  const logger = new Logger(join(dataDir, "logs", "aacpc.log"), options.verbose);
  const configStore = new AppConfigStore(dataDir);
  const token = options.token ?? randomBytes(24).toString("hex");
  const clients = new Set<WebSocket>();
  let notifySeq = Date.now() * 1000;

  const broadcast = (event: ServerEvent): void => {
    const payload = JSON.stringify(event);
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) client.send(payload);
    }
  };

  const nextSeq = (): number => ++notifySeq;

  const emit = (method: string, data: unknown): void => {
    if (method === "session.update") {
      const payload = data as { sessionId: string; event: CoreSessionEvent };
      const mapped = toServerEvent(payload.event, payload.sessionId);
      if (mapped) broadcast(mapped);
      return;
    }
    if (method === "agent.auth") {
      const payload = data as {
        agent: string;
        methods: CoreAuthMethodInfo[];
        authUrl?: string;
        provider?: string;
        required?: boolean;
      };
      broadcast({
        type: "agent.auth",
        agentId: payload.agent,
        seq: nextSeq(),
        at: new Date().toISOString(),
        methods: payload.methods,
        ...(payload.authUrl ? { authUrl: payload.authUrl } : {}),
        ...(payload.provider ? { provider: payload.provider } : {}),
        ...(payload.required !== undefined ? { required: payload.required } : {}),
      });
      return;
    }
    if (method === "session.auth") {
      const payload = data as {
        sessionId: string;
        methods: CoreAuthMethodInfo[];
        authUrl?: string;
        provider?: string;
        required?: boolean;
      };
      broadcast({
        type: "session.auth",
        sessionId: payload.sessionId,
        seq: nextSeq(),
        at: new Date().toISOString(),
        methods: payload.methods,
        ...(payload.authUrl ? { authUrl: payload.authUrl } : {}),
        ...(payload.provider ? { provider: payload.provider } : {}),
        ...(payload.required !== undefined ? { required: payload.required } : {}),
      });
      return;
    }
    if (method === "session.status") {
      const payload = data as { session: CoreSessionRecord };
      broadcast({
        type: "session.meta",
        sessionId: payload.session.id,
        seq: nextSeq(),
        at: new Date().toISOString(),
        meta: toSessionMeta(payload.session),
      });
      return;
    }
    if (method === "permission.request") {
      const request = data as CorePermissionRequest;
      broadcast({
        type: "permission.request",
        sessionId: request.sessionId,
        seq: nextSeq(),
        at: new Date().toISOString(),
        request: {
          id: request.requestId,
          sessionId: request.sessionId,
          toolCall: request.toolCall as never,
          options: request.options,
          createdAt: new Date().toISOString(),
        },
      });
      return;
    }
    if (method === "elicitation.request") {
      const request = data as {
        requestId: string;
        sessionId: string;
        message: string;
        mode: unknown;
        requestedSchema?: ElicitationSchemaView;
        url?: string;
      };
      broadcast({
        type: "elicitation.request",
        sessionId: request.sessionId,
        seq: nextSeq(),
        at: new Date().toISOString(),
        request: {
          id: request.requestId,
          sessionId: request.sessionId,
          message: request.message,
          mode: request.mode,
          requestedSchema: request.requestedSchema,
          url: request.url,
        },
      });
    }
    if (method === "schedule.changed") {
      const payload = data as { task?: CoreScheduleTask; deletedId?: string };
      broadcast({
        type: "schedule.changed",
        seq: nextSeq(),
        at: new Date().toISOString(),
        ...(payload.task ? { task: toScheduleView(payload.task) } : {}),
        ...(payload.deletedId ? { deletedId: payload.deletedId } : {}),
      });
    }
  };

  const log = (
    level: "debug" | "info" | "warn" | "error",
    message: string,
  ): void => {
    if (level === "error") logger.error(message);
    else if (level === "warn") logger.warn(message);
    else if (level === "info") logger.info(message);
    else logger.debug(message);
  };

  const manager = new AgentManager({
    dataDir,
    defaultCwd: configStore.read().defaultCwd,
    clientName: "AACPC",
    seedDefaults: ["opencode"],
    getDefaultModel: () => {
      const value = configStore.read().defaultModel;
      return value.trim() || undefined;
    },
    getPermissionPolicy: () => configStore.read().defaultPermission,
    emit,
    log,
  });

  await manager.ready();
  await manager.prepareAfterRestart();

  const schedules = new ScheduleService({
    manager,
    store: new ScheduleStore(manager, log),
    emit,
    log,
  });
  await schedules.start();

  const app = Fastify({
    logger: false,
    bodyLimit: 20 * 1024 * 1024,
    trustProxy: false,
  });

  await app.register(fastifyCompress, { global: true, threshold: 1024 });
  await app.register(fastifyWebsocket);
  const embedded = embeddedWebAssets();
  if (!embedded) {
    await app.register(fastifyStatic, {
      root: webRoot(),
      prefix: "/",
      cacheControl: false,
    });
  }

  app.addHook("onRequest", async (request, reply) => {
    const url = request.url.split("?")[0] ?? "";
    if (!url.startsWith("/api/")) return;
    if (url === "/api/health") return;
    if (request.headers["x-aacpc-token"] !== token) {
      await reply.code(401).send({ code: "unauthorized", message: "token 无效" });
    }
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/") || request.url.startsWith("/ws")) {
      return reply.code(404).send({ code: "not_found", message: "接口不存在" });
    }
    if (request.method === "GET" && embedded) {
      const urlPath = decodeURIComponent(request.url.split("?")[0] ?? "/");
      const name = urlPath.replace(/^\/+/, "");
      const asset = embedded.get(name) ?? (name === "" ? embedded.get("index.html") : undefined);
      if (asset) return reply.type(contentTypeFor(name || "index.html")).send(asset);
      const index = embedded.get("index.html");
      if (index) return reply.type("text/html; charset=utf-8").send(index);
    }
    const index = join(webRoot(), "index.html");
    if (request.method === "GET" && existsSync(index)) {
      return reply.type("text/html; charset=utf-8").send(readFileSync(index));
    }
    return reply
      .code(404)
      .type("text/plain; charset=utf-8")
      .send("AACPC web 尚未构建：请运行 rush build --to aacpc");
  });

  app.get("/api/health", async () => ({ ok: true, version: AACPC_VERSION, dataDir }));

  app.get("/api/bootstrap", async (): Promise<BootstrapResponse> => ({
    version: AACPC_VERSION,
    config: configStore.read(),
    agents: manager.listAgents().map(toAgentView),
    sessions: (await manager.listSessions()).map(toSessionListItem),
    dataDir,
  }));

  app.get("/api/config", async () => configStore.read());
  app.patch("/api/config", async (request, reply) => {
    const patch = (request.body ?? {}) as Partial<AppConfig>;
    return reply.send(configStore.save({ ...configStore.read(), ...patch }));
  });

  app.get("/api/agents", async () => manager.listAgents().map(toAgentView));
  app.get("/api/agents/registry", async () => manager.registry());

  app.post("/api/agents", async (request, reply) => {
    const parsed = agentInput.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "agent 配置无效" });
    }
    const key = parsed.data.presetId || parsed.data.name;
    try {
      const agent = manager.saveConfig(key, toAgentConfig(parsed.data));
      return reply.send(toAgentView(agent));
    } catch (error) {
      return reply.code(400).send({
        code: "invalid_agent_config",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  app.patch("/api/agents/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = agentInput.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "agent 配置无效" });
    }
    const existing = manager.listAgents().find((item) => item.name === id);
    if (!existing) return reply.code(404).send({ code: "not_found", message: "agent 不存在" });
    const merged = {
      name: parsed.data.name ?? existing.name,
      description: parsed.data.description ?? existing.description ?? "",
      command: parsed.data.command ?? existing.command,
      args: parsed.data.args ?? existing.args,
      env: parsed.data.env ?? existing.env ?? {},
      installHint: parsed.data.installHint ?? existing.installHint,
      type: parsed.data.type ?? existing.type,
      presetId: parsed.data.presetId ?? existing.presetId,
    };
    const key =
      existing.type === "registry" || existing.presetId ? existing.name : merged.name;
    try {
      const agent = manager.saveConfig(
        key,
        toAgentConfig({ ...merged, name: merged.name }),
      );
      if (key !== id) await manager.removeConfig(id);
      return reply.send(toAgentView(agent));
    } catch (error) {
      return reply.code(400).send({
        code: "invalid_agent_config",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  app.delete("/api/agents/:id", async (request) => {
    const { id } = request.params as { id: string };
    return { ok: await manager.removeConfig(id) };
  });

  app.get("/api/agents/:id/test", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const result = await manager.start(id);
      return reply.send({ ok: true, ...result });
    } catch (error) {
      return reply.send({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.post("/api/agents/:id/kill", async (request) => {
    const { id } = request.params as { id: string };
    return manager.kill(id);
  });

  app.get("/api/agents/:id/sessions", async (request, reply) => {
    const { id } = request.params as { id: string };
    const query = request.query as { cwd?: string };
    try {
      const sessions = await manager.listAgentSessions(id, query.cwd);
      const views: AgentSessionView[] = sessions;
      return reply.send(views);
    } catch (error) {
      return reply.code(400).send({
        code: "agent_sessions_unavailable",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  app.post("/api/agents/:id/authenticate", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = z.object({ methodId: z.string().min(1) }).safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "认证方式无效" });
    }
    try {
      return await manager.authenticate(id, parsed.data.methodId);
    } catch (error) {
      return reply.code(401).send({
        code: "auth_failed",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  app.get("/api/sessions", async () => (await manager.listSessions()).map(toSessionListItem));

  app.post("/api/sessions", async (request, reply) => {
    const parsed = z
      .object({
        agentId: z.string().min(1),
        cwd: z.string().optional(),
        title: z.string().max(200).optional(),
        model: z.string().max(200).optional(),
        mode: z.string().max(200).optional(),
      })
      .safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "会话参数无效" });
    }
    const input = parsed.data as CreateSessionRequest;
    try {
      const session = await manager.newSession({
        agentName: input.agentId,
        cwd: input.cwd,
        name: input.title,
        model: input.model,
        mode: input.mode,
      });
      return reply.send(toSessionMeta(session));
    } catch (error) {
      if (error instanceof AgentAuthRequiredError) {
        return reply.code(401).send({
          code: "auth_required",
          message: error.message,
          agentId: error.agentName,
          authMethods: error.methods,
        });
      }
      throw error;
    }
  });

  app.post("/api/sessions/import", async (request, reply) => {
    const parsed = z
      .object({
        agentId: z.string().min(1),
        sessionId: z.string().min(1),
        cwd: z.string().optional(),
        title: z.string().max(200).optional(),
        createdAt: z.string().optional(),
        updatedAt: z.string().optional(),
      })
      .safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "导入参数无效" });
    }
    const input = parsed.data as ImportSessionRequest;
    try {
      const session = await manager.importSession({
        agentName: input.agentId,
        sessionId: input.sessionId,
        cwd: input.cwd,
        name: input.title,
        createdAt: input.createdAt,
        updatedAt: input.updatedAt,
      });
      return reply.send(toSessionMeta(session));
    } catch (error) {
      return reply.code(400).send({
        code: "import_failed",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  app.get("/api/sessions/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const session = await manager.getSession(id);
    if (!session) return reply.code(404).send({ code: "not_found", message: "会话不存在" });
    return reply.send({
      session: toSessionMeta(session),
      pendingPermissions: manager.pendingPermissionRequests(id).map((item) => ({
        id: item.requestId,
        sessionId: item.sessionId,
        toolCall: item.toolCall,
        options: item.options,
        createdAt: new Date().toISOString(),
      })),
      pendingElicitations: manager.pendingElicitationRequests(id).map((item) => ({
        id: item.requestId,
        sessionId: item.sessionId,
        message: item.message,
        mode: item.mode,
        requestedSchema: item.requestedSchema,
        url: item.url,
        createdAt: new Date().toISOString(),
      })),
    });
  });

  app.delete("/api/sessions/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const blocking = await schedules.tasksForSession(id);
    if (blocking.length > 0) {
      return reply.code(409).send({
        code: "schedule_conflict",
        message: "该会话被定时任务引用，请先暂停或删除相关任务",
        tasks: blocking.map(toScheduleView),
      });
    }
    return manager.deleteSession(id);
  });

  app.get("/api/sessions/:id/events", async (request, reply) => {
    const { id } = request.params as { id: string };
    const query = request.query as {
      since?: string;
      before?: string;
      limit?: string;
      maxBytes?: string;
    };
    const parseOptionalNumber = (raw: string | undefined, name: string): number | undefined | null => {
      if (raw === undefined || raw === "") return undefined;
      const value = Number(raw);
      if (!Number.isFinite(value)) return null;
      void name;
      return value;
    };
    const since = parseOptionalNumber(query.since, "since");
    if (since === null) {
      return reply.code(400).send({ code: "invalid_input", message: "since 无效" });
    }
    const before = parseOptionalNumber(query.before, "before");
    if (before === null || before === undefined && query.before !== undefined) {
      return reply.code(400).send({ code: "invalid_input", message: "before 无效" });
    }
    const limit = parseOptionalNumber(query.limit, "limit");
    if (limit === null) {
      return reply.code(400).send({ code: "invalid_input", message: "limit 无效" });
    }
    const maxBytes = parseOptionalNumber(query.maxBytes, "maxBytes");
    if (maxBytes === null) {
      return reply.code(400).send({ code: "invalid_input", message: "maxBytes 无效" });
    }
    const page = await manager.getEvents(id, { since, before, limit, maxBytes });
    return reply.send({
      events: page.events
        .map((event) => toServerEvent(event, id))
        .filter((event): event is ServerEvent => Boolean(event)),
      hasMore: page.hasMore,
      oldestSeq: page.oldestSeq,
      newestSeq: page.newestSeq,
    });
  });

  app.post("/api/sessions/:id/prompt", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = z
      .object({
        blocks: z.array(z.object({ type: z.literal("text"), text: z.string() })).min(1),
      })
      .safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "prompt 无效" });
    }
    const text = (parsed.data as PromptRequest).blocks.map((block) => block.text).join("\n");
    const session = await manager.prompt({ sessionId: id, text });
    return reply.send({ stopReason: session.stopReason, error: session.lastError });
  });

  app.post("/api/sessions/:id/cancel", async (request) => {
    const { id } = request.params as { id: string };
    await manager.cancel(id);
    return { ok: true };
  });

  app.post("/api/sessions/:id/permissions/:requestId", async (request, reply) => {
    const { id, requestId } = request.params as { id: string; requestId: string };
    const parsed = z.object({ optionId: z.string().nullable() }).safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "选项无效" });
    }
    const result = manager.permissionReply({ requestId, optionId: parsed.data.optionId });
    broadcast({
      type: "permission.resolved",
      sessionId: id,
      seq: nextSeq(),
      at: new Date().toISOString(),
      requestId,
      optionId: parsed.data.optionId,
    });
    return result;
  });

  app.post("/api/elicitations/:requestId", async (request, reply) => {
    const { requestId } = request.params as { requestId: string };
    const parsed = z
      .object({
        action: z.enum(["accept", "decline", "cancel"]).default("accept"),
        content: z.record(z.string(), z.unknown()).optional(),
        sessionId: z.string().optional(),
      })
      .safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "elicitation 参数无效" });
    }
    const result = manager.elicitationReply({
      requestId,
      action: parsed.data.action,
      content: parsed.data.content,
    });
    broadcast({
      type: "elicitation.resolved",
      sessionId: parsed.data.sessionId ?? "",
      seq: nextSeq(),
      at: new Date().toISOString(),
      requestId,
      action: parsed.data.action,
    });
    return result;
  });

  app.post("/api/sessions/:id/auth", async (request, reply) => {
    const { id } = request.params as { id: string };
    const session = await manager.getSession(id);
    if (!session) return reply.code(404).send({ code: "not_found", message: "会话不存在" });
    const parsed = z.object({ methodId: z.string().min(1) }).safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "认证方式无效" });
    }
    try {
      await manager.authenticate(session.agentName, parsed.data.methodId);
    } catch (error) {
      return reply.code(401).send({
        code: "auth_failed",
        message: error instanceof Error ? error.message : String(error),
      });
    }
    broadcast({
      type: "session.auth",
      sessionId: id,
      seq: nextSeq(),
      at: new Date().toISOString(),
      methods: [],
      required: false,
    });
    return reply.send(toSessionMeta((await manager.getSession(id)) ?? session));
  });

  app.post("/api/sessions/:id/mode", async (request) => {
    const { id } = request.params as { id: string };
    const body = request.body as { modeId: string };
    return toSessionMeta(await manager.setMode(id, body.modeId));
  });

  app.post("/api/sessions/:id/config", async (request) => {
    const { id } = request.params as { id: string };
    const body = request.body as { configId: string; value: string | boolean };
    return toSessionMeta(await manager.setConfigOption(id, body.configId, body.value));
  });

  app.post("/api/sessions/:id/close", async (request) => {
    const { id } = request.params as { id: string };
    return toSessionMeta(await manager.close(id));
  });

  app.post("/api/sessions/:id/reopen", async (request) => {
    const { id } = request.params as { id: string };
    return toSessionMeta(await manager.reopen(id));
  });

  app.post("/api/sessions/:id/archive", async (request, reply) => {
    const { id } = request.params as { id: string };
    const blocking = await schedules.tasksForSession(id);
    if (blocking.length > 0) {
      return reply.code(409).send({
        code: "schedule_conflict",
        message: "该会话被定时任务引用，请先暂停或删除相关任务",
        tasks: blocking.map(toScheduleView),
      });
    }
    return toSessionMeta(await manager.archive(id));
  });

  app.post("/api/sessions/:id/unarchive", async (request) => {
    const { id } = request.params as { id: string };
    return toSessionMeta(await manager.unarchive(id));
  });

  app.post("/api/sessions/:id/pin", async (request) => {
    const { id } = request.params as { id: string };
    const body = request.body as { pinned: boolean };
    return toSessionMeta(await manager.setPinned(id, Boolean(body.pinned)));
  });

  app.post("/api/sessions/:id/rename", async (request) => {
    const { id } = request.params as { id: string };
    const body = request.body as { name: string };
    return toSessionMeta(await manager.renameSession(id, body.name));
  });

  app.get("/api/schedules", async (request, reply) => {
    const query = request.query as { active?: string };
    let active: boolean | undefined;
    if (query.active === "true") active = true;
    else if (query.active === "false") active = false;
    else if (query.active !== undefined && query.active !== "") {
      return reply.code(400).send({ code: "invalid_input", message: "active 无效" });
    }
    return (await schedules.list(active === undefined ? {} : { active })).map(toScheduleView);
  });

  app.get("/api/schedules/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const task = await schedules.get(id);
    if (!task) return reply.code(404).send({ code: "schedule_not_found", message: "定时任务不存在" });
    return toScheduleView(task);
  });

  app.post("/api/schedules", async (request, reply) => {
    const parsed = createScheduleInput.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "定时任务参数无效" });
    }
    try {
      return toScheduleView(await schedules.create(parsed.data));
    } catch (error) {
      const failure = scheduleErrorPayload(error);
      if (failure) return reply.code(failure.status).send(failure.body);
      throw error;
    }
  });

  app.patch("/api/schedules/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateScheduleInput.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "invalid_input", message: "定时任务参数无效" });
    }
    try {
      return toScheduleView(await schedules.update(id, parsed.data));
    } catch (error) {
      const failure = scheduleErrorPayload(error);
      if (failure) return reply.code(failure.status).send(failure.body);
      throw error;
    }
  });

  app.delete("/api/schedules/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const removed = await schedules.delete(id);
    if (!removed) {
      return reply.code(404).send({ code: "schedule_not_found", message: "定时任务不存在" });
    }
    return { ok: true };
  });

  app.post("/api/schedules/:id/run", async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const result = await schedules.runNow(id);
      const response: ScheduleRunResponse = {
        admitted: result.admitted,
        ...(result.task ? { task: toScheduleView(result.task) } : {}),
      };
      return response;
    } catch (error) {
      const failure = scheduleErrorPayload(error);
      if (failure) return reply.code(failure.status).send(failure.body);
      throw error;
    }
  });

  app.get("/api/workspaces", async () => manager.listWorkspaces());
  app.post("/api/workspaces", async (request) => {
    const body = request.body as { path: string; name?: string };
    return manager.createWorkspace(body.path, body.name);
  });
  app.patch("/api/workspaces", async (request) => {
    const body = request.body as { path: string; name: string };
    return manager.renameWorkspace(body.path, body.name);
  });
  app.delete("/api/workspaces", async (request) => {
    const body = request.body as { path: string };
    return manager.removeWorkspace(body.path);
  });

  app.get("/api/stats", async () => manager.stats());

  app.get("/api/fs/dirs", async (request, reply) => {
    const query = request.query as { path?: string };
    const target = resolve(query.path === "~" ? homedir() : (query.path ?? homedir()));
    try {
      if (!statSync(target).isDirectory()) {
        return reply.code(400).send({ code: "not_directory", message: "不是目录" });
      }
      const entries = readdirSync(target, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
        .map((entry) => ({ name: entry.name, path: join(target, entry.name) }))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, 500);
      return reply.send({ path: target, parent: dirname(target), entries });
    } catch (error) {
      return reply.code(400).send({
        code: "not_found",
        message: error instanceof Error ? error.message : "目录不可读",
      });
    }
  });

  app.get("/ws", { websocket: true }, (socket, request) => {
    const url = new URL(request.url, "http://" + (request.headers.host ?? "127.0.0.1"));
    if (
      url.searchParams.get("token") !== token ||
      !originAllowed(request.headers.origin, request.headers.host)
    ) {
      socket.close(1008, "unauthorized");
      return;
    }
    clients.add(socket);
    socket.send(
      JSON.stringify({ type: "hello", version: AACPC_VERSION, at: new Date().toISOString() }),
    );
    socket.on("close", () => clients.delete(socket));
    socket.on("error", () => clients.delete(socket));
  });

  const port = await listenWithFallback(app, options.port, options.host);
  const url =
    "http://" +
    (options.host === "0.0.0.0" ? "127.0.0.1" : options.host) +
    ":" +
    port +
    "/?token=" +
    token;
  logger.info("AACPC listening on " + url);
  logger.info("data dir: " + dataDir);

  return {
    app,
    url,
    token,
    dataDir,
    close: async () => {
      await schedules.dispose();
      await manager.disposeAll();
      for (const client of clients) client.close();
      clients.clear();
      await app.close();
    },
  };
}

async function listenWithFallback(app: FastifyInstance, port: number, host: string): Promise<number> {
  let lastError: unknown = null;
  for (let offset = 0; offset < 10; offset += 1) {
    const candidate = port === 0 ? 0 : port + offset;
    try {
      await app.listen({ port: candidate, host });
      const address = app.server.address();
      return typeof address === "object" && address ? address.port : candidate;
    } catch (error) {
      lastError = error;
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EADDRINUSE") throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("无法监听端口");
}

function toScheduleView(task: CoreScheduleTask): ScheduleTaskView {
  return { ...task };
}

function scheduleErrorPayload(
  error: unknown,
): { status: number; body: { code: string; message: string } } | undefined {
  if (!(error instanceof ScheduleError)) return undefined;
  const status =
    error.code === "schedule_not_found" ? 404 : error.code === "schedule_conflict" ? 409 : 400;
  return { status, body: { code: error.code, message: error.message } };
}

function toAgentView(agent: CoreAgentInfo): AgentView {
  return {
    id: agent.name,
    name: agent.displayName ?? agent.name,
    description: agent.description ?? "",
    command: agent.command,
    args: agent.args,
    env: agent.env ?? {},
    installHint: agent.installHint,
    presetId: agent.presetId,
    detected: agent.available,
    resolvedPath: agent.resolvedPath,
    type: agent.type,
    version: agent.version,
    defaultMode: agent.defaultMode,
    defaultModel: agent.defaultModel,
  };
}

function toAgentConfig(input: {
  name: string;
  description?: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
  installHint?: string;
  type?: "registry" | "custom";
  presetId?: string;
  defaultMode?: string;
  defaultModel?: string;
}) {
  const type = input.type ?? (input.presetId ? "registry" : "custom");
  if (type === "registry") {
    return {
      type: "registry" as const,
      command: input.presetId || input.command,
      args: [] as string[],
      env: input.env ?? {},
      description: input.description,
      installHint: input.installHint,
      defaultMode: input.defaultMode,
      defaultModel: input.defaultModel,
      displayName: input.name,
    };
  }
  return {
    type: "custom" as const,
    command: input.command,
    args: input.args ?? [],
    env: input.env ?? {},
    description: input.description,
    installHint: input.installHint,
    defaultMode: input.defaultMode,
    defaultModel: input.defaultModel,
    displayName: input.name,
  };
}

function toSessionMeta(session: CoreSessionRecord): SessionMeta {
  return {
    id: session.id,
    title: session.name,
    agentId: session.agentName,
    cwd: session.cwd,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    status:
      session.status === "RUNNING"
        ? "prompting"
        : session.status === "OPEN"
          ? "idle"
          : session.status === "ERROR"
            ? "error"
            : "closed",
    acpSessionId: session.id,
    modes: session.modes
      ? {
          currentModeId: session.modes.currentModeId,
          availableModes: session.modes.availableModes.map((mode) => ({
            id: mode.id,
            name: mode.name,
            description: mode.description ?? undefined,
          })),
        }
      : undefined,
    configOptions: session.configOptions,
    mode: session.mode,
    model: session.model,
    archivedAt: session.archivedAt,
    pinned: session.pinned,
    error: session.lastError,
    eventCount: session.eventCount,
    lastSeq: session.lastSeq,
  };
}

/** 会话列表接口只返回轻量字段，modes/configOptions 仅在会话详情返回。 */
function toSessionListItem(session: CoreSessionRecord): SessionMeta {
  const meta = toSessionMeta(session);
  delete meta.modes;
  delete meta.configOptions;
  return meta;
}

function toServerEvent(event: CoreSessionEvent, sessionId: string): ServerEvent | null {
  const base = { sessionId, seq: event.seq, at: event.at };
  switch (event.kind) {
    case "user":
      {
        const data =
          event.data && typeof event.data === "object"
            ? (event.data as Record<string, unknown>)
            : undefined;
        const scheduled = data?.source === "schedule";
        return {
          type: "user.prompt",
          ...base,
          promptId: event.id,
          blocks: [{ type: "text", text: event.text ?? "" }],
          ...(scheduled ? { source: "schedule" as const } : {}),
          ...(scheduled && typeof data?.scheduleId === "string"
            ? { scheduleId: data.scheduleId }
            : {}),
        };
      }
    case "agent_message":
      return {
        type: "session.update",
        ...base,
        update: {
          sessionUpdate: "agent_message_chunk",
          messageId: event.messageId ?? event.id,
          content: { type: "text", text: event.text ?? "" },
        },
      };
    case "agent_thought":
      return {
        type: "session.update",
        ...base,
        update: {
          sessionUpdate: "agent_thought_chunk",
          messageId: event.messageId ?? event.id,
          content: { type: "text", text: event.text ?? "" },
        },
      };
    case "tool_call":
    case "tool_call_update":
    case "plan_update":
    case "plan_removed":
    case "usage":
    case "available_commands": {
      const raw = (event.data ?? {}) as Record<string, unknown>;
      return {
        type: "session.update",
        ...base,
        update: { ...raw, sessionUpdate: String(raw.sessionUpdate ?? event.kind) } as never,
      };
    }
    case "notice": {
      const raw = (event.data ?? {}) as Record<string, unknown>;
      return {
        type: "session.update",
        ...base,
        update: {
          ...raw,
          sessionUpdate: "notice",
          message:
            typeof raw.message === "string"
              ? raw.message
              : event.text ?? (typeof raw.text === "string" ? raw.text : "提示"),
        } as never,
      };
    }
    case "plan":
      return {
        type: "session.update",
        ...base,
        update: { sessionUpdate: "plan", entries: event.data } as never,
      };
    case "current_mode":
      return {
        type: "session.update",
        ...base,
        update: { sessionUpdate: "current_mode_update", currentModeId: event.text ?? "" } as never,
      };
    case "config_option": {
      const raw = (event.data ?? {}) as Record<string, unknown>;
      return {
        type: "session.update",
        ...base,
        update: {
          sessionUpdate: "config_option_update",
          configOptions: raw.configOptions,
        } as never,
      };
    }
    case "done":
      return {
        type: "session.turn",
        ...base,
        phase: "end",
        stopReason: event.text,
      };
    case "error":
      return {
        type: "session.error",
        ...base,
        message: event.text ?? "未知错误",
      };
    default:
      return null;
  }
}

function originAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
