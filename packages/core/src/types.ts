import type { SessionConfigOption, SessionModeState } from "@agentclientprotocol/sdk";

export type SessionStatus = "OPEN" | "RUNNING" | "CLOSED" | "ERROR";

/** 默认权限策略：ask 询问用户，allow 自动选择允许项，deny 自动拒绝。 */
export type PermissionPolicy = "ask" | "allow" | "deny";

export interface AgentServerConfig {
  type: "registry" | "custom";
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  defaultMode?: string;
  defaultModel?: string;
  description?: string;
  installHint?: string;
  displayName?: string;
}

export interface AgentEntry {
  name: string;
  config: AgentServerConfig;
}

export interface AgentInfo {
  name: string;
  type: "registry" | "custom";
  command: string;
  args: string[];
  available: boolean;
  version?: string;
  description?: string;
  displayName?: string;
  defaultMode?: string;
  defaultModel?: string;
  configured: boolean;
  resolvedPath?: string;
  env?: Record<string, string>;
  installHint?: string;
  presetId?: string;
}

export type SessionEventKind =
  | "user"
  | "agent_message"
  | "agent_thought"
  | "tool_call"
  | "tool_call_update"
  | "plan"
  | "plan_update"
  | "plan_removed"
  | "current_mode"
  | "current_model"
  | "config_option"
  | "available_commands"
  | "notice"
  | "usage"
  | "done"
  | "error";

export interface SessionEvent {
  id: string;
  at: string;
  seq: number;
  kind: SessionEventKind;
  text?: string;
  /** Raw ACP update / tool call / plan payload, depending on kind. */
  data?: unknown;
  /** ACP message id, when the update carries one. */
  messageId?: string;
}

export type SessionEventInput = Omit<SessionEvent, "id" | "at" | "seq">;

/** 会话元数据（不含事件），从 SQLite 的 session 表读取。 */
export interface SessionRecord {
  id: string;
  name: string;
  agentName: string;
  cwd: string;
  status: SessionStatus;
  mode?: string;
  model?: string;
  modes?: SessionModeState;
  configOptions?: SessionConfigOption[];
  createdAt: string;
  updatedAt: string;
  stopReason?: string;
  lastError?: string;
  archivedAt?: string;
  pinned?: boolean;
  eventCount: number;
  lastSeq: number;
}

/** 旧版全量会话结构，仅用于迁移/导入等一次性场景。 */
export interface SessionState extends Omit<SessionRecord, "eventCount" | "lastSeq"> {
  events: SessionEvent[];
}

/** 写入会话时允许省略派生计数，由 store 负责补全。 */
export interface SessionUpsertInput extends Omit<SessionRecord, "eventCount" | "lastSeq"> {
  eventCount?: number;
  lastSeq?: number;
}

export interface EventQuery {
  /** 只返回 seq 大于该值的事件（增量补齐）。 */
  since?: number;
  /** 只返回 seq 小于该值的事件（向上加载更早历史）。 */
  before?: number;
  /** 最多返回条数，默认 200，最大 1000。 */
  limit?: number;
  /** 单页字节软上限，默认 1MB。 */
  maxBytes?: number;
}

export interface SessionEventPage {
  events: SessionEvent[];
  hasMore: boolean;
  oldestSeq: number | null;
  newestSeq: number | null;
}

export interface PermissionOption {
  optionId: string;
  name: string;
  kind: string;
}

export interface PermissionRequest {
  requestId: string;
  sessionId: string;
  toolCall: unknown;
  options: PermissionOption[];
}

export interface ElicitationRequest {
  requestId: string;
  sessionId: string;
  message: string;
  mode: unknown;
  requestedSchema?: unknown;
  url?: string;
}

export interface WorkspaceSummary {
  path: string;
  name: string;
  createdAt: string;
  sessionCount: number;
  archivedCount: number;
  lastActiveAt?: string;
  registered: boolean;
}

export interface AgentStats {
  agentName: string;
  sessions: number;
  running: number;
}

export interface AuthMethodInfo {
  id: string;
  name: string;
  description?: string;
}

export interface AgentStartResult {
  name: string;
  authMethods: string[];
  authMethodDetails: AuthMethodInfo[];
  authUrl: string | null;
  running: boolean;
}

export interface AgentSessionInfo {
  sessionId: string;
  title?: string;
  cwd: string;
  updatedAt?: string;
  imported: boolean;
}

export interface ImportSessionInput {
  agentName: string;
  sessionId: string;
  cwd?: string;
  name?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface NewSessionInput {
  agentName: string;
  cwd?: string;
  name?: string;
  mode?: string;
  model?: string;
}

/** 定时任务投递到会话时记录在 user 事件上的来源。 */
export interface SchedulePromptSource {
  kind: "schedule";
  scheduleId: string;
  occurrenceAt?: string;
}

/** AgentManager.prompt 参数。 */
export interface PromptParams {
  sessionId: string;
  text: string;
  /** 写入 user 事件 data 的来源信息。 */
  source?: SchedulePromptSource;
  /** 仅本次 prompt 生效的权限策略，结束后恢复。 */
  permissionPolicy?: PermissionPolicy;
  /** 无人值守时 elicitation 直接取消，不等待浏览器。 */
  unattended?: boolean;
  /** 在发送 ACP session/prompt 之前 await 的持久化确认回调。 */
  onStart?: () => void | Promise<void>;
}

export interface AgentManagerOptions {
  dataDir: string;
  defaultCwd: string;
  clientName?: string;
  emit: (method: string, data: unknown) => void;
  onRawUpdate?: (sessionId: string, update: unknown) => void;
  seedDefaults?: string[];
  getDefaultModel?: () => string | undefined;
  getPermissionPolicy?: () => PermissionPolicy;
  log?: (level: "debug" | "info" | "warn" | "error", message: string) => void;
}
