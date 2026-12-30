import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Readable, Writable } from "node:stream";

import {
  client,
  methods,
  ndJsonStream,
  type ClientConnection,
  type CreateElicitationRequest,
  type CreateElicitationResponse,
  type CreateTerminalRequest,
  type InitializeResponse,
  type KillTerminalRequest,
  type ListSessionsResponse,
  type LoadSessionResponse,
  type NewSessionResponse,
  type PromptResponse,
  type ReadTextFileRequest,
  type ReleaseTerminalRequest,
  type RequestPermissionRequest,
  type SessionNotification,
  type SetSessionConfigOptionResponse,
  type TerminalOutputRequest,
  type WaitForTerminalExitRequest,
  type WriteTextFileRequest,
} from "@agentclientprotocol/sdk";

import { killTreeHard, spawnDetached } from "./process.js";
import { TerminalManager } from "./terminal.js";
import type { AuthMethodInfo } from "./types.js";

const INIT_TIMEOUT_MS = 20_000;
const SESSION_TIMEOUT_MS = 30_000;
const VERSION = "0.1.0";

export interface AcpConnectionOptions {
  command: string;
  args: string[];
  env: Record<string, string>;
  cwd?: string;
  clientName?: string;
  onUpdate: (notification: SessionNotification) => void;
  onPermission: (request: RequestPermissionRequest) => Promise<string | null>;
  onElicitation: (request: CreateElicitationRequest) => Promise<CreateElicitationResponse>;
  onStderr?: (line: string) => void;
  onExit?: (code: number | null, signal: NodeJS.Signals | null) => void;
  log?: (level: "debug" | "info" | "warn" | "error", message: string) => void;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export class AcpConnection {
  private readonly terminals = new TerminalManager();
  private authMethods: AuthMethodInfo[] = [];
  private authUrl: string | null = null;
  private initResult: InitializeResponse | null = null;
  private closed = false;
  /** 当前连接上最近激活的 ACP 会话。 */
  private currentSessionId: string | null = null;
  /** 静默加载期间需要丢弃历史回放更新的会话。 */
  private readonly suppressedUpdateSessions = new Set<string>();

  private constructor(
    private readonly child: ChildProcess,
    private readonly conn: ClientConnection,
    private readonly options: AcpConnectionOptions,
  ) {}

  static async create(options: AcpConnectionOptions): Promise<AcpConnection> {
    const child = spawnDetached(options.command, options.args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      stdio: ["pipe", "pipe", "pipe"],
    });

    if (!child.stdin || !child.stdout) {
      killTreeHard(child);
      throw new Error("无法连接 agent 的 stdio");
    }

    const input = Writable.toWeb(child.stdin) as WritableStream<Uint8Array>;
    const output = Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>;
    const stream = ndJsonStream(input, output);

    let instance: AcpConnection | null = null;

    const app = client({ name: options.clientName || "AACPC" })
      .onRequest(
        methods.client.session.requestPermission,
        async ({ params }: { params: RequestPermissionRequest }) => {
          const optionId = await options.onPermission(params);
          return optionId
            ? { outcome: { outcome: "selected" as const, optionId } }
            : { outcome: { outcome: "cancelled" as const } };
        },
      )
      .onRequest(
        methods.client.fs.readTextFile,
        async ({ params }: { params: ReadTextFileRequest }) => readTextFile(params),
      )
      .onRequest(
        methods.client.fs.writeTextFile,
        async ({ params }: { params: WriteTextFileRequest }) => {
          await mkdir(dirname(params.path), { recursive: true });
          await writeFile(params.path, params.content, "utf8");
          return {};
        },
      )
      .onRequest(
        methods.client.terminal.create,
        async ({ params }: { params: CreateTerminalRequest }) =>
          instance!.terminals.create(params),
      )
      .onRequest(
        methods.client.terminal.output,
        async ({ params }: { params: TerminalOutputRequest }) =>
          instance!.terminals.output(params),
      )
      .onRequest(
        methods.client.terminal.waitForExit,
        async ({ params }: { params: WaitForTerminalExitRequest }) =>
          instance!.terminals.waitForExit(params),
      )
      .onRequest(
        methods.client.terminal.kill,
        async ({ params }: { params: KillTerminalRequest }) =>
          instance!.terminals.kill(params),
      )
      .onRequest(
        methods.client.terminal.release,
        async ({ params }: { params: ReleaseTerminalRequest }) =>
          instance!.terminals.release(params),
      )
      .onRequest(
        methods.client.elicitation.create,
        async ({ params }: { params: CreateElicitationRequest }) =>
          options.onElicitation(params),
      )
      .onNotification(
        methods.client.session.update,
        async ({ params }: { params: SessionNotification }) => {
          if (instance?.suppressedUpdateSessions.has(params.sessionId)) return;
          options.onUpdate(params);
        },
      )
      .onNotification("*", ({ params }: { params: unknown }) => {
        const record = params && typeof params === "object" ? (params as Record<string, unknown>) : null;
        const url = record?.authUrl ?? record?.url;
        if (typeof url === "string" && url.startsWith("http") && instance) {
          instance.authUrl = url;
        }
      });

    child.stderr?.on("data", (chunk: Buffer) => {
      for (const line of chunk.toString("utf8").split(/\r?\n/)) {
        const text = line.trim();
        if (text) options.onStderr?.(text);
      }
    });

    const conn = app.connect(stream);
    instance = new AcpConnection(child, conn, options);

    child.on("exit", (code, signal) => {
      if (!instance || instance.closed) return;
      instance.closed = true;
      instance.terminals.releaseAll();
      options.onExit?.(code, signal);
    });

    try {
      const init = await withTimeout(
        conn.agent.request(methods.agent.initialize, {
          protocolVersion: 1,
          clientCapabilities: {
            fs: { readTextFile: true, writeTextFile: true },
            terminal: true,
            plan: {},
            session: { configOptions: { boolean: {} }, notices: {} },
            elicitation: { form: {}, url: {} },
          },
          clientInfo: {
            name: options.clientName || "AACPC",
            title: options.clientName || "AACPC",
            version: VERSION,
          },
        }),
        INIT_TIMEOUT_MS,
        "agent 初始化超时（" + INIT_TIMEOUT_MS / 1000 + "s）",
      );
      if (init.protocolVersion !== 1) {
        throw new Error("agent 返回不支持的 ACP 协议版本 " + init.protocolVersion);
      }
      instance.initResult = init;
      instance.authMethods = (init.authMethods ?? []).map((method) => ({
        id: method.id,
        name: method.name,
        description: method.description ?? undefined,
      }));
    } catch (error) {
      instance.close();
      throw error;
    }

    return instance;
  }

  get capabilities(): InitializeResponse["agentCapabilities"] | null {
    return this.initResult?.agentCapabilities ?? null;
  }

  get authInfo(): { methods: AuthMethodInfo[]; url: string | null } {
    return { methods: this.authMethods, url: this.authUrl };
  }

  get alive(): boolean {
    return !this.closed && this.child.exitCode === null;
  }

  async authenticate(methodId: string): Promise<void> {
    await this.conn.agent.request(methods.agent.authenticate, { methodId });
    this.authUrl = null;
  }

  async newSession(cwd: string): Promise<NewSessionResponse> {
    const response = await withTimeout(
      this.conn.agent.request(methods.agent.session.new, { cwd, mcpServers: [] }),
      SESSION_TIMEOUT_MS,
      "创建会话超时（" + SESSION_TIMEOUT_MS / 1000 + "s）",
    );
    this.currentSessionId = response.sessionId;
    return response;
  }

  async loadSession(
    sessionId: string,
    cwd: string,
    options: { silent?: boolean } = {},
  ): Promise<LoadSessionResponse | null> {
    if (!this.capabilities?.loadSession) return null;
    if (options.silent) this.suppressedUpdateSessions.add(sessionId);
    try {
      const response = await this.conn.agent.request(methods.agent.session.load, {
        sessionId,
        cwd,
        mcpServers: [],
      });
      this.currentSessionId = sessionId;
      return response;
    } finally {
      if (options.silent) this.suppressedUpdateSessions.delete(sessionId);
    }
  }

  /**
   * 在发送 prompt 前激活目标会话。
   * 部分 agent（如 codebuddy-code）不能在已有连接上直接切换 prompt 目标，
   * 需要重新 load 目标会话；声明 session/resume 的 agent 保持现有行为。
   */
  async activateSession(sessionId: string, cwd: string): Promise<void> {
    if (this.currentSessionId === sessionId) return;
    if (!this.capabilities?.loadSession || this.capabilities?.sessionCapabilities?.resume) return;
    try {
      await this.loadSession(sessionId, cwd, { silent: true });
    } catch (error) {
      this.options.log?.(
        "debug",
        "静默加载会话失败，直接发送 prompt：" +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }

  async prompt(sessionId: string, text: string): Promise<PromptResponse> {
    const response = await this.conn.agent.request(methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: "text" as const, text }],
    });
    this.currentSessionId = sessionId;
    return response;
  }

  async cancel(sessionId: string): Promise<void> {
    await this.conn.agent.notify(methods.agent.session.cancel, { sessionId });
  }

  async setMode(sessionId: string, modeId: string): Promise<void> {
    await this.conn.agent.request(methods.agent.session.setMode, { sessionId, modeId });
  }

  async setConfigOption(
    sessionId: string,
    configId: string,
    value: string | boolean,
  ): Promise<SetSessionConfigOptionResponse["configOptions"] | undefined> {
    const response = await this.conn.agent.request<SetSessionConfigOptionResponse>(
      methods.agent.session.setConfigOption,
      {
        sessionId,
        configId,
        value,
      },
    );
    return Array.isArray(response?.configOptions) ? response.configOptions : undefined;
  }

  async setModel(
    sessionId: string,
    modelId: string,
  ): Promise<SetSessionConfigOptionResponse["configOptions"] | undefined> {
    return this.setConfigOption(sessionId, "model", modelId);
  }

  async closeSession(sessionId: string): Promise<void> {
    await this.conn.agent.request(methods.agent.session.close, { sessionId });
    if (this.currentSessionId === sessionId) this.currentSessionId = null;
  }

  async listSessions(cwd?: string): Promise<ListSessionsResponse["sessions"] | null> {
    if (!this.capabilities?.sessionCapabilities?.list) return null;
    const sessions: ListSessionsResponse["sessions"] = [];
    let cursor: string | null | undefined;
    for (let page = 0; page < 20; page += 1) {
      const params: { cwd?: string; cursor?: string | null } = {};
      if (cwd) params.cwd = cwd;
      if (cursor) params.cursor = cursor;
      const response = await this.conn.agent.request<ListSessionsResponse>(
        methods.agent.session.list,
        params,
      );
      sessions.push(...response.sessions);
      if (!response.nextCursor || response.nextCursor === cursor) break;
      cursor = response.nextCursor;
    }
    return sessions;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.terminals.releaseAll();
    try {
      this.conn.close();
    } catch {
      // ignore
    }
    killTreeHard(this.child);
  }
}

async function readTextFile(params: ReadTextFileRequest): Promise<{ content: string }> {
  const content = await readFile(params.path, "utf8");
  if (params.line == null && params.limit == null) return { content };
  const lines = content.split("\n");
  const start = Math.max(0, (params.line ?? 1) - 1);
  const end = params.limit == null ? lines.length : start + params.limit;
  return { content: lines.slice(start, end).join("\n") };
}
