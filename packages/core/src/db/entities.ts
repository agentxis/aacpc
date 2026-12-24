import { defineEntity, p } from "@mikro-orm/core";

/** 会话元数据表：列表/详情只查这张表，不加载事件。 */
export const SessionSchema = defineEntity({
  name: "Session",
  tableName: "session",
  properties: {
    id: p.string().primary(),
    name: p.string(),
    agentName: p.string().fieldName("agent_name"),
    cwd: p.string(),
    status: p.string(),
    mode: p.string().nullable(),
    model: p.string().nullable(),
    modesJson: p.text().nullable().fieldName("modes_json"),
    configOptionsJson: p.text().nullable().fieldName("config_options_json"),
    createdAt: p.string().fieldName("created_at"),
    updatedAt: p.string().fieldName("updated_at"),
    stopReason: p.string().nullable().fieldName("stop_reason"),
    lastError: p.string().nullable().fieldName("last_error"),
    archivedAt: p.string().nullable().fieldName("archived_at"),
    pinned: p.boolean().default(false),
    eventCount: p.integer().default(0).fieldName("event_count"),
    lastSeq: p.integer().default(0).fieldName("last_seq"),
  },
});

/** 会话事件表：append-only，按 (session_id, seq) 查询。 */
export const SessionEventSchema = defineEntity({
  name: "SessionEvent",
  tableName: "session_event",
  properties: {
    id: p.string().primary(),
    sessionId: p.string().fieldName("session_id"),
    seq: p.integer(),
    at: p.string(),
    kind: p.string(),
    text: p.text().nullable(),
    dataJson: p.text().nullable().fieldName("data_json"),
    messageId: p.string().nullable().fieldName("message_id"),
  },
});

/** 已注册工作区。 */
export const WorkspaceSchema = defineEntity({
  name: "Workspace",
  tableName: "workspace",
  properties: {
    path: p.string().primary(),
    name: p.string(),
    createdAt: p.string().fieldName("created_at"),
  },
});

/** 键值元数据表（迁移标记等）。 */
export const KvSchema = defineEntity({
  name: "Kv",
  tableName: "kv",
  properties: {
    key: p.string().primary(),
    valueJson: p.text().fieldName("value_json"),
    updatedAt: p.string().fieldName("updated_at"),
  },
});

/** 定时任务表：完整任务 JSON 与列表/冲突检查用冗余列。 */
export const ScheduleTaskSchema = defineEntity({
  name: "ScheduleTask",
  tableName: "schedule_task",
  properties: {
    id: p.string().primary(),
    title: p.string(),
    status: p.string(),
    scheduledAt: p.string().fieldName("scheduled_at"),
    targetKind: p.string().fieldName("target_kind"),
    targetSessionId: p.string().nullable().fieldName("target_session_id"),
    taskJson: p.text().fieldName("task_json"),
    createdAt: p.string().fieldName("created_at"),
    updatedAt: p.string().fieldName("updated_at"),
  },
});

export const allSchemas = [
  SessionSchema,
  SessionEventSchema,
  WorkspaceSchema,
  KvSchema,
  ScheduleTaskSchema,
];
