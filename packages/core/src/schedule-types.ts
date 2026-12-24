import type { PermissionPolicy } from "./types.js";

/** 定时任务状态。 */
export type ScheduleStatus = "active" | "paused" | "ended";

/** 任务权限：default 继承全局策略，其余与 AACPC PermissionPolicy 一致。 */
export type SchedulePermission = "default" | PermissionPolicy;

/** 时间规则（不含下一次触发时刻，后者单独存储为 scheduledAt）。 */
export type ScheduleTiming =
  | { kind: "at" }
  | { kind: "after"; afterSeconds: number }
  | { kind: "every"; everySeconds: number }
  | { kind: "daily"; time: string; timeZone: string }
  | { kind: "weekly"; time: string; timeZone: string; weekdays: number[] }
  | { kind: "cron"; expression: string; timeZone: string }
  | { kind: "rrule"; rrule: string };

/** 创建/更新时间规则时的输入。 */
export type ScheduleTimingInput =
  | { kind: "at"; at: string }
  | { kind: "after"; afterSeconds: number }
  | { kind: "every"; everySeconds: number }
  | { kind: "daily"; time: string; timeZone: string }
  | { kind: "weekly"; time: string; timeZone: string; weekdays: number[] }
  | { kind: "cron"; expression: string; timeZone: string }
  | { kind: "rrule"; rrule: string };

/** 新会话目标参数。 */
export interface ScheduleTargetCreate {
  agentId: string;
  cwd: string;
  name?: string;
  mode?: string;
  model?: string;
}

/** 任务投递目标。 */
export type ScheduleTarget =
  | { kind: "session"; sessionId: string }
  | ({ kind: "new_once" } & ScheduleTargetCreate)
  | ({ kind: "new" } & ScheduleTargetCreate);

/** 创建任务时的新会话目标输入（cwd 缺省使用服务默认目录）。 */
export interface ScheduleTargetCreateInput {
  agentId: string;
  cwd?: string;
  name?: string;
  mode?: string;
  model?: string;
}

export type ScheduleTargetInput =
  | { kind: "session"; sessionId: string }
  | ({ kind: "new_once" } & ScheduleTargetCreateInput)
  | ({ kind: "new" } & ScheduleTargetCreateInput);

export interface ScheduleDelivery {
  scheduledAt: string;
  deliveredAt: string;
  targetSessionId: string;
}

export interface ScheduleTask {
  id: string;
  title: string;
  prompt: string;
  timing: ScheduleTiming;
  /** 下一次触发的 canonical UTC 时刻。 */
  scheduledAt: string;
  target: ScheduleTarget;
  status: ScheduleStatus;
  permission: SchedulePermission;
  createdAt: string;
  updatedAt: string;
  /** new / new_once 已创建但尚未完成投递的目标会话。 */
  pendingDelivery?: { targetSessionId: string };
  lastDelivery?: ScheduleDelivery;
  lastError?: string;
}

export interface ScheduleTaskInput {
  title: string;
  prompt: string;
  timing: ScheduleTimingInput;
  target: ScheduleTargetInput;
  permission?: SchedulePermission;
}

export interface ScheduleTaskPatch {
  title?: string;
  prompt?: string;
  timing?: ScheduleTimingInput;
  target?: ScheduleTargetInput;
  permission?: SchedulePermission;
  active?: boolean;
  expectedUpdatedAt?: string;
}

export interface ScheduleListQuery {
  active?: boolean;
}

export interface ScheduleRunResult {
  admitted: boolean;
  task?: ScheduleTask;
}

/** 稳定的任务输入/冲突错误码，服务端映射为 HTTP 400/404/409。 */
export type ScheduleErrorCode =
  | "invalid_prompt"
  | "invalid_rule"
  | "invalid_time_zone"
  | "invalid_target"
  | "not_future"
  | "schedule_not_found"
  | "schedule_conflict";

export class ScheduleError extends Error {
  constructor(
    readonly code: ScheduleErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ScheduleError";
  }
}

export interface ScheduleOccurrence {
  occurrenceAt: string;
  nextScheduledAt?: string;
}
