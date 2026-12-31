import { translate } from "@aacpc/components";
import type {
  AgentSessionView,
  AgentStatsView,
  AgentView,
  AppConfig,
  AuthMethodView,
  BootstrapResponse,
  CreateScheduleRequest,
  ImportSessionRequest,
  PendingElicitation,
  PendingPermission,
  RemoteAccessInviteStatusView,
  RemoteAccessInviteView,
  RemoteAccessStatusResponse,
  ScheduleRunResponse,
  ScheduleTaskView,
  SessionEventPage,
  SessionMeta,
  UpdateScheduleRequest,
  WorkspaceSummary,
} from "@aacpc/protocol";

import { getToken } from "./token";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: unknown,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("X-AACPC-Token", token);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  const text = await response.text();
  let body: unknown;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!response.ok) {
    let message = translate("common.requestFailed", { status: response.status });
    if (body && typeof body === "object" && "message" in body) {
      const value = (body as { message?: unknown }).message;
      if (typeof value === "string" && value) message = value;
    }
    throw new ApiError(message, response.status, body);
  }
  return body as T;
}

/** 从 API 错误中提取 `auth_required` 认证方式；不是认证要求时返回 null。 */
export function authRequiredFromError(
  error: unknown,
): { agentId: string; methods: AuthMethodView[] } | null {
  if (!(error instanceof ApiError) || error.status !== 401) return null;
  const body = error.body;
  if (!body || typeof body !== "object") return null;
  const record = body as { code?: unknown; agentId?: unknown; authMethods?: unknown };
  if (record.code !== "auth_required" || !Array.isArray(record.authMethods)) return null;
  const methods = record.authMethods.filter(
    (item): item is AuthMethodView =>
      Boolean(
        item &&
          typeof item === "object" &&
          typeof (item as { id?: unknown }).id === "string" &&
          typeof (item as { name?: unknown }).name === "string",
      ),
  );
  if (methods.length === 0) return null;
  return {
    agentId: typeof record.agentId === "string" ? record.agentId : "",
    methods,
  };
}

export const api = {
  bootstrap: () => request<BootstrapResponse>("/api/bootstrap"),
  config: () => request<AppConfig>("/api/config"),
  updateConfig: (patch: Partial<AppConfig>) =>
    request<AppConfig>("/api/config", { method: "PATCH", body: JSON.stringify(patch) }),
  agents: () => request<AgentView[]>("/api/agents"),
  registry: () => request<import("@aacpc/protocol").RegistryAgentView[]>("/api/agents/registry"),
  killAgent: (id: string) =>
    request<{ ok: boolean }>(`/api/agents/${id}/kill`, { method: "POST" }),
  createAgent: (input: Partial<AgentView>) =>
    request<AgentView>("/api/agents", { method: "POST", body: JSON.stringify(input) }),
  updateAgent: (id: string, patch: Partial<AgentView>) =>
    request<AgentView>(`/api/agents/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteAgent: (id: string) =>
    request<{ ok: boolean }>(`/api/agents/${id}`, { method: "DELETE" }),
  testAgent: (id: string) =>
    request<{
      ok: boolean;
      path?: string;
      error?: string;
      authMethods?: string[];
      authMethodDetails?: AuthMethodView[];
      authUrl?: string | null;
      running?: boolean;
    }>(`/api/agents/${id}/test`),
  authenticateAgent: (id: string, methodId: string) =>
    request<{ name?: string; authMethods?: string[] }>(`/api/agents/${id}/authenticate`, {
      method: "POST",
      body: JSON.stringify({ methodId }),
    }),
  sessions: () => request<SessionMeta[]>("/api/sessions"),
  stats: () => request<AgentStatsView[]>("/api/stats"),
  workspaces: () => request<WorkspaceSummary[]>("/api/workspaces"),
  createWorkspace: (path: string, name?: string) =>
    request<WorkspaceSummary>("/api/workspaces", {
      method: "POST",
      body: JSON.stringify({ path, name }),
    }),
  renameWorkspace: (path: string, name: string) =>
    request<WorkspaceSummary>("/api/workspaces", {
      method: "PATCH",
      body: JSON.stringify({ path, name }),
    }),
  removeWorkspace: (path: string) =>
    request<{ ok: boolean }>("/api/workspaces", {
      method: "DELETE",
      body: JSON.stringify({ path }),
    }),
  session: (id: string) =>
    request<{
      session: SessionMeta;
      pendingPermissions: PendingPermission[];
      pendingElicitations: PendingElicitation[];
    }>(
      `/api/sessions/${id}`,
    ),
  createSession: (input: {
    agentId: string;
    cwd?: string;
    title?: string;
    model?: string;
    mode?: string;
  }) =>
    request<SessionMeta>("/api/sessions", { method: "POST", body: JSON.stringify(input) }),
  importSession: (input: ImportSessionRequest) =>
    request<SessionMeta>("/api/sessions/import", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  listAgentSessions: (agentId: string, cwd?: string) =>
    request<AgentSessionView[]>(
      `/api/agents/${agentId}/sessions${cwd ? `?cwd=${encodeURIComponent(cwd)}` : ""}`,
    ),
  deleteSession: (id: string) =>
    request<{ ok: boolean }>(`/api/sessions/${id}`, { method: "DELETE" }),
  events: (
    id: string,
    query: { since?: number; before?: number; limit?: number; maxBytes?: number } = {},
  ) => {
    const params = new URLSearchParams();
    if (query.since !== undefined) params.set("since", String(query.since));
    if (query.before !== undefined) params.set("before", String(query.before));
    if (query.limit !== undefined) params.set("limit", String(query.limit));
    if (query.maxBytes !== undefined) params.set("maxBytes", String(query.maxBytes));
    const suffix = params.size > 0 ? `?${params.toString()}` : "";
    return request<SessionEventPage>(`/api/sessions/${id}/events${suffix}`);
  },
  prompt: (id: string, text: string) =>
    request<{ stopReason?: string; error?: string }>(`/api/sessions/${id}/prompt`, {
      method: "POST",
      body: JSON.stringify({ blocks: [{ type: "text", text }] }),
    }),
  cancel: (id: string) =>
    request<{ ok: boolean }>(`/api/sessions/${id}/cancel`, { method: "POST" }),
  answerPermission: (sessionId: string, requestId: string, optionId: string | null) =>
    request<{ ok: boolean }>(
      `/api/sessions/${sessionId}/permissions/${requestId}`,
      { method: "POST", body: JSON.stringify({ optionId }) },
    ),
  replyElicitation: (
    sessionId: string,
    requestId: string,
    action: "accept" | "decline" | "cancel",
    content?: Record<string, unknown>,
  ) =>
    request<{ ok: boolean }>(`/api/elicitations/${requestId}`, {
      method: "POST",
      body: JSON.stringify({ action, content, sessionId }),
    }),
  authenticate: (sessionId: string, methodId: string) =>
    request<SessionMeta>(`/api/sessions/${sessionId}/auth`, {
      method: "POST",
      body: JSON.stringify({ methodId }),
    }),
  setMode: (sessionId: string, modeId: string) =>
    request<SessionMeta>(`/api/sessions/${sessionId}/mode`, {
      method: "POST",
      body: JSON.stringify({ modeId }),
    }),
  setConfigOption: (sessionId: string, configId: string, value: string | boolean) =>
    request<SessionMeta>(`/api/sessions/${sessionId}/config`, {
      method: "POST",
      body: JSON.stringify({ configId, value }),
    }),
  closeSession: (sessionId: string) =>
    request<SessionMeta>(`/api/sessions/${sessionId}/close`, { method: "POST" }),
  reopenSession: (sessionId: string) =>
    request<SessionMeta>(`/api/sessions/${sessionId}/reopen`, { method: "POST" }),
  archiveSession: (sessionId: string) =>
    request<SessionMeta>(`/api/sessions/${sessionId}/archive`, { method: "POST" }),
  unarchiveSession: (sessionId: string) =>
    request<SessionMeta>(`/api/sessions/${sessionId}/unarchive`, { method: "POST" }),
  pinSession: (sessionId: string, pinned: boolean) =>
    request<SessionMeta>(`/api/sessions/${sessionId}/pin`, {
      method: "POST",
      body: JSON.stringify({ pinned }),
    }),
  renameSession: (sessionId: string, name: string) =>
    request<SessionMeta>(`/api/sessions/${sessionId}/rename`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  remoteAccess: () => request<RemoteAccessStatusResponse>("/api/remote-access"),
  createRemoteInvite: () =>
    request<RemoteAccessInviteView>("/api/remote-access/invites", { method: "POST" }),
  remoteInvite: (id: string) =>
    request<RemoteAccessInviteStatusView>(`/api/remote-access/invites/${id}`),
  cancelRemoteInvite: (id: string) =>
    request<RemoteAccessInviteStatusView>(`/api/remote-access/invites/${id}`, {
      method: "DELETE",
    }),
  revokeRemoteSession: (id: string) =>
    request<{ ok: boolean; closed?: number }>(`/api/remote-access/sessions/${id}`, {
      method: "DELETE",
    }),
  schedules: () => request<ScheduleTaskView[]>("/api/schedules"),
  createSchedule: (input: CreateScheduleRequest) =>
    request<ScheduleTaskView>("/api/schedules", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateSchedule: (id: string, patch: UpdateScheduleRequest) =>
    request<ScheduleTaskView>(`/api/schedules/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  deleteSchedule: (id: string) =>
    request<{ ok: boolean }>(`/api/schedules/${id}`, { method: "DELETE" }),
  runSchedule: (id: string) =>
    request<ScheduleRunResponse>(`/api/schedules/${id}/run`, { method: "POST" }),
  dirs: (path?: string) =>
    request<{
      path: string;
      parent: string;
      entries: { name: string; path: string }[];
    }>(`/api/fs/dirs${path ? `?path=${encodeURIComponent(path)}` : ""}`),
};
