import type {
  AuthMethod,
  SessionConfigOption,
  SessionModeState,
  SessionUpdate,
  ToolCallUpdate,
} from "@agentclientprotocol/sdk";

export interface AgentConfig {
  id: string;
  name: string;
  description: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  cwd?: string;
  installHint?: string;
  presetId?: string;
  createdAt?: string;
  updatedAt?: string;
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

export interface AgentStatsView {
  agentName: string;
  sessions: number;
  running: number;
}

export interface RegistryAgentView {
  id: string;
  name: string;
  description: string;
  command: string;
  installHint: string;
  version: string;
  installed: boolean;
  distribution?: { type: string; package?: string; url?: string };
}

export interface AgentView extends AgentConfig {
  detected: boolean;
  resolvedPath?: string;
  type?: "registry" | "custom";
  version?: string;
  defaultMode?: string;
  defaultModel?: string;
}

export type DefaultPermissionPolicy = "ask" | "allow" | "deny";

export type ScheduleStatus = "active" | "paused" | "ended";

export type SchedulePermission = "default" | DefaultPermissionPolicy;

export type ScheduleTiming =
  | { kind: "at" }
  | { kind: "after"; afterSeconds: number }
  | { kind: "every"; everySeconds: number }
  | { kind: "daily"; time: string; timeZone: string }
  | { kind: "weekly"; time: string; timeZone: string; weekdays: number[] }
  | { kind: "cron"; expression: string; timeZone: string }
  | { kind: "rrule"; rrule: string };

export type ScheduleTimingInput =
  | { kind: "at"; at: string }
  | { kind: "after"; afterSeconds: number }
  | { kind: "every"; everySeconds: number }
  | { kind: "daily"; time: string; timeZone: string }
  | { kind: "weekly"; time: string; timeZone: string; weekdays: number[] }
  | { kind: "cron"; expression: string; timeZone: string }
  | { kind: "rrule"; rrule: string };

export interface ScheduleTargetCreateInput {
  agentId: string;
  cwd?: string;
  name?: string;
  mode?: string;
  model?: string;
}

export type ScheduleTarget =
  | { kind: "session"; sessionId: string }
  | { kind: "new_once"; agentId: string; cwd: string; name?: string; mode?: string; model?: string }
  | { kind: "new"; agentId: string; cwd: string; name?: string; mode?: string; model?: string };

export type ScheduleTargetInput =
  | { kind: "session"; sessionId: string }
  | ({ kind: "new_once" } & ScheduleTargetCreateInput)
  | ({ kind: "new" } & ScheduleTargetCreateInput);

export interface ScheduleDeliveryView {
  scheduledAt: string;
  deliveredAt: string;
  targetSessionId: string;
}

export interface ScheduleTaskView {
  id: string;
  title: string;
  prompt: string;
  timing: ScheduleTiming;
  scheduledAt: string;
  target: ScheduleTarget;
  status: ScheduleStatus;
  permission: SchedulePermission;
  createdAt: string;
  updatedAt: string;
  pendingDelivery?: { targetSessionId: string };
  lastDelivery?: ScheduleDeliveryView;
  lastError?: string;
}

export interface CreateScheduleRequest {
  title: string;
  prompt: string;
  timing: ScheduleTimingInput;
  target: ScheduleTargetInput;
  permission?: SchedulePermission;
}

export interface UpdateScheduleRequest {
  title?: string;
  prompt?: string;
  timing?: ScheduleTimingInput;
  target?: ScheduleTargetInput;
  permission?: SchedulePermission;
  active?: boolean;
  expectedUpdatedAt?: string;
}

export interface ScheduleRunResponse {
  admitted: boolean;
  task?: ScheduleTaskView;
}

export type AppLanguage = "auto" | "ar" | "zh" | "en" | "fr" | "ru" | "es";

export interface AppConfig {
  version: 1;
  language: AppLanguage;
  theme: "system" | "light" | "dark";
  defaultCwd: string;
  defaultAgentId: string;
  defaultModel: string;
  defaultPermission: DefaultPermissionPolicy;
  showThoughts: boolean;
  showToolOutput: boolean;
}

export type SessionStatus =
  | "starting"
  | "idle"
  | "prompting"
  | "error"
  | "closed";

export interface SessionModeView {
  currentModeId: string;
  availableModes: { id: string; name: string; description?: string }[];
}

export interface SessionMeta {
  id: string;
  title: string;
  agentId: string;
  cwd: string;
  createdAt: string;
  updatedAt: string;
  status: SessionStatus;
  acpSessionId?: string;
  modes?: SessionModeView;
  configOptions?: SessionConfigOption[];
  mode?: string;
  model?: string;
  archivedAt?: string;
  pinned?: boolean;
  error?: string;
  eventCount?: number;
  lastSeq?: number;
}

export interface AuthMethodView {
  id: string;
  name: string;
  description?: string;
}

export interface PendingPermission {
  id: string;
  sessionId: string;
  toolCall: ToolCallUpdate;
  options: { optionId: string; name: string; kind: string }[];
  createdAt: string;
}

export interface PendingElicitation {
  id: string;
  sessionId: string;
  message: string;
  mode: unknown;
  requestedSchema?: ElicitationSchemaView;
  url?: string;
  createdAt: string;
}

export interface ElicitationSchemaProperty {
  type?: string;
  title?: string;
  description?: string;
  enum?: string[];
  enumNames?: string[];
  oneOf?: { const: string; title: string }[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
}

export interface ElicitationSchemaView {
  properties?: Record<string, ElicitationSchemaProperty>;
  required?: string[];
}

/** 会话事件分页响应；events 始终按 seq 升序。 */
export interface SessionEventPage {
  events: ServerEvent[];
  /** 是否还有更多事件（方向取决于请求参数）。 */
  hasMore: boolean;
  oldestSeq: number | null;
  newestSeq: number | null;
}

export interface AgentSessionView {
  sessionId: string;
  title?: string;
  cwd: string;
  updatedAt?: string;
  imported: boolean;
}

export type ServerEvent =
  | {
      type: "session.update";
      sessionId: string;
      seq: number;
      at: string;
      update: SessionUpdate;
    }
  | {
      type: "user.prompt";
      sessionId: string;
      seq: number;
      at: string;
      promptId: string;
      blocks: { type: "text"; text: string }[];
      source?: "schedule";
      scheduleId?: string;
    }
  | {
      type: "session.turn";
      sessionId: string;
      seq: number;
      at: string;
      phase: "start" | "end";
      stopReason?: string;
      error?: string;
    }
  | {
      type: "session.meta";
      sessionId: string;
      seq: number;
      at: string;
      meta: SessionMeta;
    }
  | {
      type: "permission.request";
      sessionId: string;
      seq: number;
      at: string;
      request: PendingPermission;
    }
  | {
      type: "permission.resolved";
      sessionId: string;
      seq: number;
      at: string;
      requestId: string;
      optionId: string | null;
    }
  | {
      type: "session.auth";
      sessionId: string;
      seq: number;
      at: string;
      methods: AuthMethodView[];
      authUrl?: string;
      provider?: string;
      required?: boolean;
    }
  | {
      type: "agent.auth";
      agentId: string;
      seq: number;
      at: string;
      methods: AuthMethodView[];
      authUrl?: string;
      provider?: string;
      required?: boolean;
    }
  | {
      type: "session.error";
      sessionId: string;
      seq: number;
      at: string;
      message: string;
      detail?: string;
    }
  | {
      type: "terminal.output";
      sessionId: string;
      seq: number;
      at: string;
      terminalId: string;
      chunk: string;
      truncated: boolean;
    }
  | {
      type: "elicitation.request";
      sessionId: string;
      seq: number;
      at: string;
      request: {
        id: string;
        sessionId: string;
        message: string;
        mode: unknown;
        requestedSchema?: ElicitationSchemaView;
        url?: string;
      };
    }
  | {
      type: "elicitation.resolved";
      sessionId: string;
      seq: number;
      at: string;
      requestId: string;
      action: "accept" | "decline" | "cancel";
    }
  | {
      type: "agent.log";
      sessionId: string;
      seq: number;
      at: string;
      stream: "stdout" | "stderr";
      line: string;
    }
  | {
      type: "schedule.changed";
      seq: number;
      at: string;
      task?: ScheduleTaskView;
      deletedId?: string;
    };

type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;
export type ServerEventInput = DistributiveOmit<ServerEvent, "seq" | "at">;

export interface BootstrapResponse {
  version: string;
  config: AppConfig;
  agents: AgentView[];
  sessions: SessionMeta[];
  dataDir: string;
}

export interface CreateSessionRequest {
  agentId: string;
  cwd?: string;
  title?: string;
  model?: string;
  mode?: string;
}

export interface ImportSessionRequest {
  agentId: string;
  sessionId: string;
  cwd?: string;
  title?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PromptRequest {
  blocks: { type: "text"; text: string }[];
}

export interface PermissionAnswer {
  optionId: string | null;
}

export interface TestAgentResult {
  ok: boolean;
  name?: string;
  version?: string;
  protocolVersion?: number;
  authMethods?: AuthMethodView[];
  error?: string;
}

/** `POST /api/sessions` 因 agent 需要认证而失败时的响应体。 */
export interface AuthRequiredResponse {
  code: "auth_required";
  message: string;
  agentId: string;
  authMethods: AuthMethodView[];
}


export type RemoteAccessAvailability = "available" | "unreachable-host" | "untrusted-host";

export interface RemoteAccessDeploymentView {
  url: string;
  availability: RemoteAccessAvailability;
  loginUrlAllowed: boolean;
  http: boolean;
}

export interface RemoteAccessSessionView {
  id: string;
  name: string;
  kind: "link" | "qr";
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  online: boolean;
  current: boolean;
}

export interface RemoteAccessStatusResponse {
  deployment: RemoteAccessDeploymentView;
  loginUrl?: string;
  sessions: RemoteAccessSessionView[];
  currentSessionId?: string;
}

export interface RemoteAccessInviteView {
  id: string;
  url: string;
  lifetimeMs: number;
  expiresAt: string;
}

export type RemoteAccessInviteState =
  | "pending"
  | "used"
  | "expired"
  | "cancelled"
  | "replaced";

export interface RemoteAccessInviteStatusView {
  id: string;
  status: RemoteAccessInviteState;
  remainingSeconds: number;
}

export type AuthMethodLike = Pick<AuthMethod, "id" | "name" | "description">;
export type SessionModeStateLike = SessionModeState;
