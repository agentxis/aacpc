import { randomUUID } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";

import type {
  CreateElicitationRequest,
  CreateElicitationResponse,
  RequestPermissionRequest,
  SessionNotification,
} from "@agentclientprotocol/sdk";

import { AcpConnection, isAuthRequiredError } from "./acp-connection.js";
import { AgentConfigStore } from "./agents-store.js";
import { SessionStore } from "./sessions-store.js";
import { WorkspaceStore } from "./workspace-store.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import {
  checkAgentAvailable,
  getAllRegistryAgents,
  getRegistryAgent,
  type RegistryAgentEntry,
} from "./registry.js";
import type {
  AgentInfo,
  AgentManagerOptions,
  AgentSessionInfo,
  AgentServerConfig,
  AgentStartResult,
  AgentStats,
  AuthMethodInfo,
  ElicitationRequest,
  ImportSessionInput,
  NewSessionInput,
  EventQuery,
  PermissionPolicy,
  PermissionRequest,
  PromptParams,
  SessionEvent,
  SessionEventInput,
  SessionEventPage,
  SessionRecord,
  WorkspaceSummary,
} from "./types.js";

const PERMISSION_TIMEOUT_MS = 5 * 60_000;
const ELICITATION_TIMEOUT_MS = 5 * 60_000;
const MAX_AUTO_SESSION_NAME_LENGTH = 80;

/** 未指定标题的新会话在首条消息前使用的自动占位名称。 */
function formatAutoSessionName(agentName: string, createdAt: Date): string {
  return agentName + " · " + createdAt.toLocaleString("zh-CN");
}

/** 判断会话名称是否仍是创建时的自动占位名称，避免覆盖用户显式指定或重命名的标题。 */
function isAutoSessionName(session: SessionRecord): boolean {
  const created = new Date(session.createdAt);
  if (Number.isNaN(created.getTime())) return false;
  return session.name === formatAutoSessionName(session.agentName, created);
}

/** 由首条用户消息生成会话标题：压缩空白并截断到固定字符数。 */
function sessionNameFromPrompt(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(normalized);
  if (chars.length <= MAX_AUTO_SESSION_NAME_LENGTH) return normalized;
  return chars.slice(0, MAX_AUTO_SESSION_NAME_LENGTH - 1).join("") + "…";
}

/** ACP agent 要求先完成认证才能继续时会抛出该错误。 */
export class AgentAuthRequiredError extends Error {
  readonly code = "auth_required";

  constructor(
    readonly agentName: string,
    readonly methods: AuthMethodInfo[],
    message = "Authentication required",
  ) {
    super(message);
    this.name = "AgentAuthRequiredError";
  }
}

function expandHome(input: string): string {
  if (input === "~") return homedir();
  if (input.startsWith("~/")) return homedir() + "/" + input.slice(2);
  return input;
}

function splitCommand(raw: string, extra: string[] = []): { command: string; args: string[] } {
  const [command = "", ...inline] = raw.trim().split(/\s+/).filter(Boolean);
  return { command, args: [...inline, ...extra] };
}

export class AgentManager {
  private readonly agentsStore: AgentConfigStore;
  private readonly sessions: SessionStore;
  private readonly workspaces: WorkspaceStore;
  private readonly connections = new Map<string, AcpConnection>();
  private readonly pendingPermissions = new Map<string, (optionId: string | null) => void>();
  private readonly pendingPermissionData = new Map<string, PermissionRequest>();
  private readonly pendingElicitations = new Map<
    string,
    (response: { action: "accept" | "decline" | "cancel"; content?: Record<string, unknown> }) => void
  >();
  private readonly pendingElicitationData = new Map<string, ElicitationRequest>();
  /** 每个 ACP 连接当前已创建或已加载的 session 集合。 */
  private readonly attachedSessions = new Map<string, Set<string>>();
  /** 仅本次 prompt 生效的权限策略覆盖。 */
  private readonly permissionOverrides = new Map<string, PermissionPolicy>();
  /** 无人值守 prompt 进行中的会话：elicitation 直接取消。 */
  private readonly unattendedSessions = new Set<string>();
  /** 串行处理 agent 发来的 session/update，保证事件按到达顺序写入。 */
  private updateChain: Promise<void> = Promise.resolve();

  constructor(private readonly options: AgentManagerOptions) {
    this.agentsStore = new AgentConfigStore(options.dataDir);
    this.sessions = new SessionStore(options.dataDir, { log: options.log });
    this.workspaces = new WorkspaceStore(options.dataDir, this.sessions, options.log);
    this.seedDefaults();
  }

  /** 等待 SQLite 初始化与旧数据迁移完成。 */
  async ready(): Promise<void> {
    await this.sessions.ready;
    await this.workspaces.ready;
  }

  /** 服务重启后把上次进程遗留的 RUNNING 会话收敛为 OPEN。 */
  async prepareAfterRestart(): Promise<void> {
    const sessions = await this.sessions.list();
    for (const session of sessions) {
      if (session.status === "RUNNING") {
        await this.updateStatus(session.id, { status: "OPEN" });
      }
    }
  }

  /** 共享的 Prisma 客户端，供 ScheduleStore 复用。 */
  async database(): Promise<PrismaClient> {
    return this.sessions.database();
  }

  defaultCwd(): string {
    return this.options.defaultCwd;
  }

  private seedDefaults(): void {
    if (this.agentsStore.list().length > 0) return;
    for (const id of this.options.seedDefaults ?? []) {
      const entry = getRegistryAgent(id);
      if (!entry) continue;
      this.agentsStore.save(id, {
        type: "registry",
        command: id,
        args: [],
        env: {},
        description: entry.description,
        installHint: entry.installHint,
        displayName: entry.name,
      });
    }
  }

  listAgents(): AgentInfo[] {
    return this.agentsStore.list().map((entry) => this.agentsStore.describe(entry.name, entry.config));
  }

  registry(): (RegistryAgentEntry & { installed: boolean })[] {
    return getAllRegistryAgents().map((entry) => ({
      ...entry,
      installed: checkAgentAvailable(entry.command),
    }));
  }

  saveConfig(name: string, config: AgentServerConfig): AgentInfo {
    const entry = this.agentsStore.save(name, config);
    return this.agentsStore.describe(entry.name, entry.config);
  }

  async removeConfig(name: string): Promise<boolean> {
    await this.kill(name);
    return this.agentsStore.remove(name);
  }

  async start(name: string): Promise<AgentStartResult> {
    const connection = await this.connect(name);
    const auth = connection.authInfo;
    return {
      name,
      authMethods: auth.methods.map((method) => method.id),
      authMethodDetails: auth.methods,
      authUrl: auth.url,
      running: connection.alive,
    };
  }

  async authenticate(name: string, methodId: string): Promise<{ name: string; authMethods: string[] }> {
    const connection = await this.connect(name);
    try {
      await connection.authenticate(methodId);
    } catch (error) {
      if (isAuthRequiredError(error)) {
        this.options.emit("agent.auth", {
          agent: name,
          methods: connection.authInfo.methods,
          required: true,
        });
      }
      throw error;
    }
    this.options.emit("agent.auth", {
      agent: name,
      methods: connection.authInfo.methods,
      required: false,
    });
    return { name, authMethods: connection.authInfo.methods.map((method) => method.id) };
  }

  private async connect(name: string): Promise<AcpConnection> {
    const live = this.connections.get(name);
    if (live?.alive) return live;
    if (live) {
      this.connections.delete(name);
      this.attachedSessions.delete(name);
    }

    const config = this.agentsStore.get(name);
    if (!config) throw new Error("未配置 agent：" + name);

    let command: string;
    let args: string[];
    if (config.type === "registry") {
      const entry = getRegistryAgent(config.command || "");
      if (!entry) throw new Error("未知 registry agent：" + config.command);
      command = entry.command;
      args = ["acp"];
    } else {
      const custom = splitCommand(config.command || "", config.args || []);
      command = custom.command;
      args = custom.args;
    }
    if (!command) throw new Error("agent 缺少命令");
    if (!isAbsolute(command) && !checkAgentAvailable(command)) {
      throw new Error("命令不可用：" + command + "，请先安装");
    }

    const env: Record<string, string> = { ...config.env };
    const defaultModel = this.options.getDefaultModel?.() || config.defaultModel;
    if (defaultModel) env.AGENTX_MODEL = defaultModel;

    const connection = await AcpConnection.create({
      command,
      args,
      env,
      cwd: this.options.defaultCwd,
      clientName: this.options.clientName || "AACPC",
      onUpdate: (notification) => {
        this.updateChain = this.updateChain
          .then(() => this.handleUpdate(notification))
          .catch((error: unknown) => {
            this.options.log?.(
              "error",
              "处理 session/update 失败：" + (error instanceof Error ? error.message : String(error)),
            );
          });
      },
      onPermission: (request) => this.requestPermission(request),
      onElicitation: (request) => this.requestElicitation(request),
      onAuthUrl: (info) => {
        this.options.emit("agent.auth", {
          agent: name,
          methods: this.connections.get(name)?.authInfo.methods ?? [],
          authUrl: info.authUrl,
          provider: info.provider,
          required: true,
        });
      },
      onStderr: (line) => this.options.log?.("debug", "[" + name + "] " + line),
      onExit: (code, signal) => {
        if (this.connections.get(name) === connection) {
          this.connections.delete(name);
          this.attachedSessions.delete(name);
        }
        void this.handleAgentExit(name, code, signal);
      },
      log: this.options.log,
    });

    this.connections.set(name, connection);
    this.attachedSessions.set(name, new Set());
    return connection;
  }

  private async handleAgentExit(name: string, code: number | null, signal: string | null): Promise<void> {
    const sessions = await this.sessions.list();
    for (const session of sessions) {
      if (session.agentName === name && session.status !== "CLOSED") {
        await this.updateStatus(session.id, {
          status: "CLOSED",
          lastError: "agent 进程已退出（" + String(code ?? "?") + " / " + String(signal ?? "?") + "）",
        });
      }
    }
  }

  private async handleUpdate(notification: SessionNotification): Promise<void> {
    const session = await this.sessions.get(notification.sessionId);
    if (!session) return;
    const update = notification.update as unknown as Record<string, unknown>;
    this.options.onRawUpdate?.(notification.sessionId, update);

    if (update.sessionUpdate === "config_option_update") {
      await this.updateStatus(notification.sessionId, {
        configOptions: (update.configOptions ?? undefined) as SessionRecord["configOptions"],
      });
      return;
    }

    const event = eventFromUpdate(update);
    if (!event) return;
    if (event.kind === "current_mode" && event.text) {
      await this.updateStatus(notification.sessionId, { mode: event.text });
    }
    const appended = await this.sessions.appendEvent(notification.sessionId, event);
    if (appended) {
      this.options.emit("session.update", { sessionId: notification.sessionId, event: appended });
    }
  }

  private async requestPermission(request: RequestPermissionRequest): Promise<string | null> {
    const policy =
      this.permissionOverrides.get(request.sessionId) ??
      this.options.getPermissionPolicy?.() ??
      "ask";
    if (policy !== "ask") {
      const optionId = selectPolicyOption(request.options, policy);
      await this.appendNotice(
        request.sessionId,
        policy === "allow"
          ? "已按默认权限策略自动允许：" + String(request.toolCall.title ?? "工具调用")
          : "已按默认权限策略自动拒绝：" + String(request.toolCall.title ?? "工具调用"),
        { source: "permission_policy", policy, optionId },
      );
      return optionId;
    }
    const requestId = randomUUID();
    const payload: PermissionRequest = {
      requestId,
      sessionId: request.sessionId,
      toolCall: request.toolCall,
      options: request.options.map((option) => ({
        optionId: option.optionId,
        name: option.name,
        kind: option.kind,
      })),
    };
    this.pendingPermissionData.set(requestId, payload);
    this.options.emit("permission.request", payload);
    return new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingPermissions.delete(requestId)) {
          this.pendingPermissionData.delete(requestId);
          resolve(null);
        }
      }, PERMISSION_TIMEOUT_MS);
      timer.unref?.();
      this.pendingPermissions.set(requestId, (optionId) => {
        clearTimeout(timer);
        resolve(optionId);
      });
    });
  }

  private async requestElicitation(
    request: CreateElicitationRequest,
  ): Promise<CreateElicitationResponse> {
    const requestId = randomUUID();
    const record = request as unknown as Record<string, unknown>;
    const sessionId = typeof record.sessionId === "string" ? record.sessionId : "";
    if (this.unattendedSessions.has(sessionId)) {
      await this.appendNotice(sessionId, "定时任务无人值守，已自动取消提问");
      return { action: "cancel" } as CreateElicitationResponse;
    }
    const payload: ElicitationRequest = {
      requestId,
      sessionId,
      message: String(record.message ?? ""),
      mode: record.mode,
      requestedSchema: record.requestedSchema,
      url: typeof record.url === "string" ? record.url : undefined,
    };
    this.pendingElicitationData.set(requestId, payload);
    this.options.emit("elicitation.request", payload);
    return new Promise<CreateElicitationResponse>((resolve) => {
      const timer = setTimeout(() => {
        if (this.pendingElicitations.delete(requestId)) {
          this.pendingElicitationData.delete(requestId);
          resolve({ action: "cancel" });
        }
      }, ELICITATION_TIMEOUT_MS);
      timer.unref?.();
      this.pendingElicitations.set(requestId, (response) => {
        clearTimeout(timer);
        resolve(response as CreateElicitationResponse);
      });
    });
  }

  permissionReply(params: { requestId: string; optionId?: string | null }): { ok: boolean } {
    const pending = this.pendingPermissions.get(params.requestId);
    if (!pending) throw new Error("权限请求已失效");
    this.pendingPermissions.delete(params.requestId);
    this.pendingPermissionData.delete(params.requestId);
    pending(params.optionId || null);
    return { ok: true };
  }

  elicitationReply(params: {
    requestId: string;
    action?: "accept" | "decline" | "cancel";
    content?: Record<string, unknown>;
  }): { ok: boolean } {
    const pending = this.pendingElicitations.get(params.requestId);
    if (!pending) throw new Error("提问请求已失效");
    this.pendingElicitations.delete(params.requestId);
    this.pendingElicitationData.delete(params.requestId);
    pending({ action: params.action || "accept", content: params.content });
    return { ok: true };
  }

  pendingPermissionRequests(sessionId?: string): PermissionRequest[] {
    return [...this.pendingPermissionData.values()].filter(
      (item) => !sessionId || item.sessionId === sessionId,
    );
  }

  pendingElicitationRequests(sessionId?: string): ElicitationRequest[] {
    return [...this.pendingElicitationData.values()].filter(
      (item) => !sessionId || item.sessionId === sessionId,
    );
  }

  async newSession(input: NewSessionInput): Promise<SessionRecord> {
    const cwd = this.normalizeCwd(input.cwd);
    const connection = await this.connect(input.agentName);
    let created: Awaited<ReturnType<AcpConnection["newSession"]>>;
    try {
      created = await connection.newSession(cwd);
    } catch (error) {
      if (isAuthRequiredError(error)) {
        const methods = connection.authInfo.methods;
        this.options.emit("agent.auth", {
          agent: input.agentName,
          methods,
          required: true,
        });
        throw new AgentAuthRequiredError(input.agentName, methods);
      }
      throw error;
    }
    const sessionId = created.sessionId;
    const config = this.agentsStore.get(input.agentName);
    let configOptions = created.configOptions ?? undefined;

    const mode = input.mode || config?.defaultMode;
    if (mode) await connection.setMode(sessionId, mode).catch(() => undefined);
    const model = input.model || this.options.getDefaultModel?.() || config?.defaultModel;
    if (model) {
      const updatedOptions = await connection.setModel(sessionId, model).catch(() => undefined);
      if (updatedOptions !== undefined) configOptions = updatedOptions;
    }

    const createdAtDate = new Date();
    const now = createdAtDate.toISOString();
    const session: SessionRecord = {
      id: sessionId,
      name: input.name?.trim() || formatAutoSessionName(input.agentName, createdAtDate),
      agentName: input.agentName,
      cwd,
      status: "OPEN",
      mode,
      model,
      modes: created.modes ?? undefined,
      configOptions,
      createdAt: now,
      updatedAt: now,
      eventCount: 0,
      lastSeq: 0,
    };
    const saved = await this.sessions.upsert(session);
    this.markAttached(input.agentName, sessionId);
    this.options.emit("session.status", { session: saved });
    return saved;
  }

  async prompt(params: PromptParams): Promise<SessionRecord> {
    const text = params.text?.trim();
    if (!text) throw new Error("消息不能为空");
    const session = await this.sessions.get(params.sessionId);
    if (!session) throw new Error("会话不存在");
    if (session.status === "RUNNING") throw new Error("该会话正在运行中");

    const connection = await this.connect(session.agentName);
    try {
      await this.ensureSessionAttached(session, connection);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await this.updateStatus(session.id, {
        status: "ERROR",
        lastError: "会话无法恢复，请新建会话",
      });
      throw new Error("会话无法恢复：" + reason + "，请新建会话");
    }

    const previousPermission = this.permissionOverrides.get(session.id);
    if (params.permissionPolicy !== undefined) {
      this.permissionOverrides.set(session.id, params.permissionPolicy);
    }
    if (params.unattended) this.unattendedSessions.add(session.id);
    const autoName =
      session.eventCount === 0 && isAutoSessionName(session)
        ? sessionNameFromPrompt(text)
        : undefined;

    try {
      await this.updateChain;
      const eventInput: SessionEventInput = { kind: "user", text };
      if (params.source) {
        eventInput.data = {
          source: params.source.kind,
          scheduleId: params.source.scheduleId,
          occurrenceAt: params.source.occurrenceAt,
        };
      }
      const userEvent = await this.sessions.appendEvent(session.id, eventInput);
      if (userEvent) {
        this.options.emit("session.update", { sessionId: session.id, event: userEvent });
      }
      await this.updateStatus(session.id, {
        status: "RUNNING",
        lastError: undefined,
        ...(autoName ? { name: autoName } : {}),
      });

      try {
        if (params.onStart) await params.onStart();
        const response = await connection.prompt(session.id, text);
        await this.updateChain;
        const done = await this.sessions.appendEvent(session.id, {
          kind: "done",
          text: String(response.stopReason),
          data: response,
        });
        if (done) {
          this.options.emit("session.update", { sessionId: session.id, event: done });
        }
        await this.updateStatus(session.id, {
          status: "OPEN",
          stopReason: String(response.stopReason),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (isAuthRequiredError(error)) {
          this.options.emit("session.auth", {
            sessionId: session.id,
            methods: connection.authInfo.methods,
            required: true,
          });
        }
        await this.updateChain;
        const failed = await this.sessions.appendEvent(session.id, { kind: "error", text: message });
        if (failed) {
          this.options.emit("session.update", { sessionId: session.id, event: failed });
        }
        await this.updateStatus(session.id, { status: "ERROR", lastError: message });
      }
    } finally {
      if (params.permissionPolicy !== undefined) {
        if (previousPermission === undefined) this.permissionOverrides.delete(session.id);
        else this.permissionOverrides.set(session.id, previousPermission);
      }
      if (params.unattended) this.unattendedSessions.delete(session.id);
    }

    return (await this.sessions.get(session.id))!;
  }

  private markAttached(agentName: string, sessionId: string): void {
    let sessions = this.attachedSessions.get(agentName);
    if (!sessions) {
      sessions = new Set();
      this.attachedSessions.set(agentName, sessions);
    }
    sessions.add(sessionId);
  }

  private detachSession(session: SessionRecord): void {
    this.attachedSessions.get(session.agentName)?.delete(session.id);
  }

  /** 确保当前 ACP 连接上存在该 session；重启后首次 prompt 会按需恢复会话。 */
  private async ensureSessionAttached(
    session: SessionRecord,
    connection: AcpConnection,
  ): Promise<void> {
    if (this.attachedSessions.get(session.agentName)?.has(session.id)) return;
    const loaded = await connection.restoreSession(session.id, session.cwd, {
      silent: session.eventCount > 0,
    });
    if (!loaded) throw new Error("agent 不支持 session/load 或 session/resume，无法恢复会话");
    if (loaded.configOptions) {
      await this.updateStatus(session.id, { configOptions: loaded.configOptions });
    }
    this.markAttached(session.agentName, session.id);
  }

  async cancel(sessionId: string): Promise<SessionRecord> {
    const session = await this.sessions.get(sessionId);
    if (!session) throw new Error("会话不存在");
    const connection = this.connections.get(session.agentName);
    if (connection?.alive) await connection.cancel(sessionId).catch(() => undefined);
    return (await this.updateStatus(sessionId, { status: "OPEN" }))!;
  }

  async close(sessionId: string): Promise<SessionRecord> {
    const session = await this.sessions.get(sessionId);
    if (!session) throw new Error("会话不存在");
    const connection = this.connections.get(session.agentName);
    if (connection?.alive) await connection.closeSession(sessionId).catch(() => undefined);
    this.detachSession(session);
    return (await this.updateStatus(sessionId, { status: "CLOSED" }))!;
  }

  async reopen(sessionId: string): Promise<SessionRecord> {
    const session = await this.sessions.get(sessionId);
    if (!session) throw new Error("会话不存在");
    const connection = await this.connect(session.agentName);
    const loaded = await connection.restoreSession(session.id, session.cwd, {
      silent: session.eventCount > 0,
    });
    if (!loaded) throw new Error("agent 不支持 session/load 或 session/resume，无法恢复会话");
    if (loaded.configOptions) {
      await this.updateStatus(session.id, { configOptions: loaded.configOptions });
    }
    this.markAttached(session.agentName, session.id);
    return (await this.updateStatus(session.id, { status: "OPEN", lastError: undefined }))!;
  }

  async listAgentSessions(agentName: string, cwd?: string): Promise<AgentSessionInfo[]> {
    const connection = await this.connect(agentName);
    const listed = await connection.listSessions(cwd);
    if (!listed) {
      throw new Error("该 agent 不支持 session/list，无法列出已有会话");
    }
    const listedSessions = await Promise.all(
      listed.map(async (item) => ({
        sessionId: item.sessionId,
        title: item.title ?? undefined,
        cwd: item.cwd,
        updatedAt: item.updatedAt ?? undefined,
        imported: Boolean(await this.sessions.get(item.sessionId)),
      })),
    );
    return listedSessions.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
  }

  async importSession(input: ImportSessionInput): Promise<SessionRecord> {
    const existing = await this.sessions.get(input.sessionId);
    if (existing) return existing;
    const connection = await this.connect(input.agentName);
    if (!connection.canRestoreSession) {
      throw new Error("该 agent 不支持 session/load 或 session/resume，无法导入已有会话");
    }
    const cwd = this.normalizeCwd(input.cwd);
    const now = new Date().toISOString();
    const session: SessionRecord = {
      id: input.sessionId,
      name: input.name?.trim() || input.agentName + " · 导入会话",
      agentName: input.agentName,
      cwd,
      status: "OPEN",
      createdAt: input.createdAt || now,
      updatedAt: input.updatedAt || now,
      eventCount: 0,
      lastSeq: 0,
    };
    const saved = await this.sessions.upsert(session);
    try {
      const loaded = await connection.restoreSession(input.sessionId, cwd);
      if (!loaded) {
        throw new Error("该 agent 不支持 session/load 或 session/resume，无法导入已有会话");
      }
      const updated = await this.sessions.update(input.sessionId, {
        status: "OPEN",
        modes: loaded.modes ?? saved.modes,
        configOptions: loaded.configOptions ?? saved.configOptions,
        lastError: undefined,
      });
      this.markAttached(input.agentName, input.sessionId);
      const result = updated ?? saved;
      this.options.emit("session.status", { session: result });
      return result;
    } catch (error) {
      await this.sessions.delete(input.sessionId);
      throw error;
    }
  }

  async deleteSession(sessionId: string): Promise<{ ok: boolean }> {
    const session = await this.sessions.get(sessionId);
    if (!session) return { ok: false };
    if (session.status === "RUNNING") await this.cancel(sessionId).catch(() => undefined);
    const connection = this.connections.get(session.agentName);
    if (connection?.alive) await connection.closeSession(sessionId).catch(() => undefined);
    this.detachSession(session);
    return { ok: await this.sessions.delete(sessionId) };
  }

  async archive(sessionId: string): Promise<SessionRecord> {
    const session = await this.sessions.get(sessionId);
    if (!session) throw new Error("会话不存在");
    if (session.archivedAt) return session;
    if (session.status === "RUNNING") await this.cancel(sessionId);
    const afterCancel = (await this.sessions.get(sessionId))!;
    if (afterCancel.status !== "CLOSED") await this.close(sessionId);
    return (await this.updateStatus(sessionId, {
      archivedAt: new Date().toISOString(),
      pinned: false,
    }))!;
  }

  async unarchive(sessionId: string): Promise<SessionRecord> {
    const session = await this.sessions.get(sessionId);
    if (!session) throw new Error("会话不存在");
    if (!session.archivedAt) return session;
    await this.sessions.update(sessionId, { archivedAt: undefined });
    try {
      return await this.reopen(sessionId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return (await this.updateStatus(sessionId, { status: "CLOSED", lastError: message })) ?? session;
    }
  }

  async setPinned(sessionId: string, pinned: boolean): Promise<SessionRecord> {
    const session = await this.sessions.get(sessionId);
    if (!session) throw new Error("会话不存在");
    if (session.archivedAt && pinned) throw new Error("归档会话不能置顶");
    return (await this.updateStatus(sessionId, { pinned }))!;
  }

  async renameSession(sessionId: string, name: string): Promise<SessionRecord> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("会话名称不能为空");
    return (await this.updateStatus(sessionId, { name: trimmed }))!;
  }

  async setMode(sessionId: string, modeId: string): Promise<SessionRecord> {
    const session = await this.sessions.get(sessionId);
    if (!session) throw new Error("会话不存在");
    const connection = await this.connect(session.agentName);
    await connection.setMode(sessionId, modeId);
    return (await this.updateStatus(sessionId, { mode: modeId }))!;
  }

  async setModel(sessionId: string, modelId: string): Promise<SessionRecord> {
    const session = await this.sessions.get(sessionId);
    if (!session) throw new Error("会话不存在");
    const connection = await this.connect(session.agentName);
    const configOptions = await connection.setModel(sessionId, modelId);
    const patch: Partial<SessionRecord> = { model: modelId };
    if (configOptions !== undefined) patch.configOptions = configOptions;
    return (await this.updateStatus(sessionId, patch))!;
  }

  async setConfigOption(
    sessionId: string,
    configId: string,
    value: string | boolean,
  ): Promise<SessionRecord> {
    const session = await this.sessions.get(sessionId);
    if (!session) throw new Error("会话不存在");
    const connection = await this.connect(session.agentName);
    const returned = await connection.setConfigOption(sessionId, configId, value);
    const latest = await this.sessions.get(sessionId);
    if (!latest) throw new Error("会话不存在");
    const configOptions =
      returned ??
      (latest.configOptions || []).map((option) =>
        option.id === configId ? ({ ...option, currentValue: value } as typeof option) : option,
      );
    return (await this.updateStatus(sessionId, { configOptions }))!;
  }

  async kill(name: string): Promise<{ ok: boolean }> {
    const connection = this.connections.get(name);
    if (connection) {
      connection.close();
      this.connections.delete(name);
    }
    this.attachedSessions.delete(name);
    const sessions = await this.sessions.list();
    for (const session of sessions) {
      if (session.agentName === name && session.status !== "CLOSED") {
        await this.updateStatus(session.id, { status: "CLOSED", lastError: "agent 已被终止" });
      }
    }
    return { ok: true };
  }

  listSessions(): Promise<SessionRecord[]> {
    return this.sessions.list();
  }

  getSession(sessionId: string): Promise<SessionRecord | undefined> {
    return this.sessions.get(sessionId);
  }

  getEvents(sessionId: string, query?: EventQuery): Promise<SessionEventPage> {
    return this.sessions.getEvents(sessionId, query);
  }

  async listWorkspaces(): Promise<WorkspaceSummary[]> {
    return this.workspaces.list();
  }

  createWorkspace(path: string, name?: string): Promise<WorkspaceSummary> {
    return this.workspaces.create(path, name);
  }

  renameWorkspace(path: string, name: string): Promise<WorkspaceSummary> {
    return this.workspaces.rename(path, name);
  }

  removeWorkspace(path: string): Promise<{ ok: boolean }> {
    return this.workspaces.remove(path);
  }

  async stats(): Promise<AgentStats[]> {
    const map = new Map<string, AgentStats>();
    for (const session of await this.sessions.list()) {
      const entry = map.get(session.agentName) || {
        agentName: session.agentName,
        sessions: 0,
        running: 0,
      };
      entry.sessions += 1;
      if (session.status === "RUNNING") entry.running += 1;
      map.set(session.agentName, entry);
    }
    return [...map.values()].sort((a, b) => b.sessions - a.sessions);
  }

  async disposeAll(): Promise<void> {
    for (const connection of this.connections.values()) connection.close();
    this.connections.clear();
    for (const resolve of this.pendingPermissions.values()) resolve(null);
    this.pendingPermissions.clear();
    this.pendingPermissionData.clear();
    for (const resolve of this.pendingElicitations.values()) resolve({ action: "cancel" });
    this.pendingElicitations.clear();
    this.pendingElicitationData.clear();
    await this.updateChain.catch(() => undefined);
    await this.sessions.close();
  }

  private async appendNotice(sessionId: string, text: string, data?: unknown): Promise<void> {
    const appended = await this.sessions.appendEvent(sessionId, { kind: "notice", text, data });
    if (!appended) return;
    this.options.emit("session.update", { sessionId, event: appended });
  }

  private async updateStatus(
    sessionId: string,
    patch: Partial<SessionRecord>,
  ): Promise<SessionRecord | undefined> {
    const session = await this.sessions.update(sessionId, patch);
    if (session) this.options.emit("session.status", { session });
    return session;
  }

  private normalizeCwd(input?: string): string {
    const raw = (input || "").trim();
    const candidate = raw ? resolve(expandHome(raw)) : resolve(this.options.defaultCwd || homedir());
    const target = existsSync(candidate) ? candidate : homedir();
    if (!statSync(target).isDirectory()) throw new Error("工作目录不是文件夹：" + target);
    return target;
  }
}

function eventFromUpdate(update: Record<string, unknown>): SessionEventInput | null {
  const kind = update.sessionUpdate as string;
  switch (kind) {
    case "user_message_chunk":
      return null;
    case "agent_message_chunk":
      return {
        kind: "agent_message",
        text: contentText(update.content),
        data: update,
        messageId: typeof update.messageId === "string" ? update.messageId : undefined,
      };
    case "agent_thought_chunk":
      return {
        kind: "agent_thought",
        text: contentText(update.content),
        data: update,
        messageId: typeof update.messageId === "string" ? update.messageId : undefined,
      };
    case "tool_call":
      return { kind: "tool_call", text: String(update.title ?? ""), data: update };
    case "tool_call_update":
      return { kind: "tool_call_update", text: String(update.title ?? ""), data: update };
    case "plan":
      return { kind: "plan", data: update.entries };
    case "plan_update":
      return { kind: "plan_update", data: update };
    case "plan_removed":
      return { kind: "plan_removed", data: update };
    case "current_mode_update":
      return { kind: "current_mode", text: String(update.currentModeId ?? ""), data: update };
    case "available_commands_update":
      return { kind: "available_commands", data: update };
    case "notice":
      return {
        kind: "notice",
        text: String(update.title ?? update.description ?? "提示"),
        data: update,
      };
    case "usage_update":
      return { kind: "usage", data: update };
    default:
      return null;
  }
}

function contentText(content: unknown): string {
  if (!content) return "";
  if (Array.isArray(content)) return content.map(contentText).join("");
  if (typeof content === "object") {
    const record = content as Record<string, unknown>;
    if (record.type === "text" && typeof record.text === "string") return record.text;
    if (typeof record.text === "string") return record.text;
  }
  return "";
}

function selectPolicyOption(
  options: RequestPermissionRequest["options"],
  policy: Exclude<PermissionPolicy, "ask">,
): string | null {
  const prefix = policy === "allow" ? "allow" : "reject";
  const preferred = policy === "allow" ? "allow_once" : "reject_once";
  const matching = options.filter((option) => option.kind.startsWith(prefix));
  const chosen = matching.find((option) => option.kind === preferred) ?? matching[0];
  return chosen?.optionId ?? null;
}

export type { SessionEvent };
