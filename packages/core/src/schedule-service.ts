import { randomUUID } from "node:crypto";

import type { ScheduleStore } from "./schedule-store.js";
import {
  createScheduleTiming,
  MIN_SCHEDULE_INTERVAL_SECONDS,
  nextAfterNow,
  renderSchedulePrompt,
  resolveScheduleTiming,
} from "./schedule-timing.js";
import {
  ScheduleError,
  type ScheduleListQuery,
  type ScheduleOccurrence,
  type SchedulePermission,
  type ScheduleRunResult,
  type ScheduleTarget,
  type ScheduleTargetInput,
  type ScheduleTask,
  type ScheduleTaskInput,
  type ScheduleTaskPatch,
  type ScheduleTimingInput,
} from "./schedule-types.js";
import type {
  AgentInfo,
  NewSessionInput,
  PermissionPolicy,
  PromptParams,
  SessionRecord,
} from "./types.js";

/** ScheduleService 对 AgentManager 的最小依赖，便于测试替换。 */
export interface ScheduleManager {
  getSession(sessionId: string): Promise<SessionRecord | undefined>;
  newSession(input: NewSessionInput): Promise<SessionRecord>;
  prompt(params: PromptParams): Promise<SessionRecord>;
  listAgents(): AgentInfo[];
  defaultCwd(): string;
}

export interface ScheduleServiceOptions {
  manager: ScheduleManager;
  store: ScheduleStore;
  emit: (method: string, data: unknown) => void;
  log?: (level: "debug" | "info" | "warn" | "error", message: string) => void;
  now?: () => number;
  /** new 目标两次投递的最小间隔，默认 60 秒。 */
  newSessionIntervalMs?: number;
}

const BUSY_RETRY_MS = 15_000;
const FAILURE_RETRY_BASE_MS = 60_000;
const FAILURE_RETRY_MAX_MS = 30 * 60_000;
const MAX_TIMER_DELAY_MS = 60_000;
const MAX_TITLE_LENGTH = 120;
const MAX_PROMPT_LENGTH = 200_000;

type DeliveryOutcome = "admitted" | "busy" | "skipped" | "failed";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function revisedAt(task: ScheduleTask, now: number): string {
  return new Date(Math.max(now, Date.parse(task.updatedAt) + 1)).toISOString();
}

/** Host 级定时任务服务：持久化管理、到期扫描与向会话投递。 */
export class ScheduleService {
  private readonly tasks = new Map<string, ScheduleTask>();
  private readonly executing = new Set<string>();
  private readonly retryAt = new Map<string, number>();
  private readonly failures = new Map<string, number>();
  private readonly now: () => number;
  private chain: Promise<void> = Promise.resolve();
  private timer: NodeJS.Timeout | undefined;
  private started = false;
  private stopped = false;

  constructor(private readonly options: ScheduleServiceOptions) {
    this.now = options.now ?? Date.now;
  }

  private log(level: "debug" | "info" | "warn" | "error", message: string): void {
    this.options.log?.(level, message);
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.chain.then(work, work);
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private publish(task?: ScheduleTask, deletedId?: string): void {
    this.options.emit("schedule.changed", { task, deletedId });
  }

  private async ensureStarted(): Promise<void> {
    if (!this.started) await this.start();
  }

  /** 加载持久化任务并立即处理一次到期任务。 */
  async start(): Promise<void> {
    if (this.started) return;
    await this.enqueue(async () => {
      if (this.started) return;
      const tasks = await this.options.store.list();
      this.tasks.clear();
      for (const task of tasks) this.tasks.set(task.id, task);
      this.started = true;
      await this.scanLocked();
      this.armLocked();
    });
  }

  /** 处理一轮到期任务（测试或运维手动触发）。 */
  async tick(): Promise<void> {
    await this.ensureStarted();
    await this.enqueue(async () => {
      await this.scanLocked();
      this.armLocked();
    });
  }

  async dispose(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    await this.chain;
  }

  async list(query: ScheduleListQuery = {}): Promise<ScheduleTask[]> {
    await this.ensureStarted();
    const items = [...this.tasks.values()].filter(
      (task) => query.active === undefined || (task.status === "active") === query.active,
    );
    return items.sort((left, right) => {
      const active = Number(right.status === "active") - Number(left.status === "active");
      if (active !== 0) return active;
      if (left.status === "active" && right.status === "active") {
        return left.scheduledAt.localeCompare(right.scheduledAt) || left.id.localeCompare(right.id);
      }
      return right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id);
    });
  }

  async get(id: string): Promise<ScheduleTask | undefined> {
    await this.ensureStarted();
    return this.tasks.get(id);
  }

  /** active 任务引用该会话（含已预留的待投递会话）。 */
  async tasksForSession(sessionId: string): Promise<ScheduleTask[]> {
    await this.ensureStarted();
    return [...this.tasks.values()].filter(
      (task) =>
        task.status === "active" &&
        ((task.target.kind === "session" && task.target.sessionId === sessionId) ||
          task.pendingDelivery?.targetSessionId === sessionId),
    );
  }

  async create(input: ScheduleTaskInput): Promise<ScheduleTask> {
    await this.ensureStarted();
    return this.enqueue(async () => {
      const now = this.now();
      const title = this.validateTitle(input.title);
      const prompt = this.validatePrompt(input.prompt);
      const permission = this.validatePermission(input.permission);
      const timing = createScheduleTiming(input.timing, now);
      const target = await this.normalizeTarget(input.target);
      const createdAt = new Date(now).toISOString();
      const task: ScheduleTask = {
        id: "schedule-" + randomUUID(),
        title,
        prompt,
        timing: timing.timing,
        scheduledAt: timing.scheduledAt,
        target,
        status: "active",
        permission,
        createdAt,
        updatedAt: createdAt,
      };
      await this.options.store.put(task);
      this.tasks.set(task.id, task);
      this.publish(task);
      this.armLocked();
      return task;
    });
  }

  async update(id: string, patch: ScheduleTaskPatch): Promise<ScheduleTask> {
    await this.ensureStarted();
    return this.enqueue(async () => {
      const current = this.tasks.get(id);
      if (!current) throw new ScheduleError("schedule_not_found", "定时任务不存在");
      if (
        patch.expectedUpdatedAt !== undefined &&
        patch.expectedUpdatedAt !== current.updatedAt
      ) {
        throw new ScheduleError("schedule_conflict", "定时任务已被修改");
      }
      const now = this.now();
      const title = patch.title === undefined ? current.title : this.validateTitle(patch.title);
      const prompt = patch.prompt === undefined ? current.prompt : this.validatePrompt(patch.prompt);
      const permission =
        patch.permission === undefined
          ? current.permission
          : this.validatePermission(patch.permission);

      let timing = current.timing;
      let scheduledAt = current.scheduledAt;
      let timingChanged = false;
      if (patch.timing !== undefined) {
        const created = createScheduleTiming(patch.timing, now);
        timing = created.timing;
        scheduledAt = created.scheduledAt;
        timingChanged = true;
      }

      let target = current.target;
      let targetChanged = false;
      if (patch.target !== undefined) {
        target = await this.normalizeTarget(patch.target);
        targetChanged = true;
      }

      let status = current.status;
      if (patch.active === false) status = "paused";
      else if (patch.active === true) status = "active";
      else if (timingChanged && current.status === "ended") status = "active";

      const resuming = patch.active === true && current.status !== "active";
      if (status === "active" && resuming && !timingChanged) {
        const next = nextAfterNow(timing, scheduledAt, now);
        if (next === undefined) {
          throw new ScheduleError("not_future", "时间规则没有未来的触发时间");
        }
        scheduledAt = next;
      }

      const updated: ScheduleTask = {
        ...current,
        title,
        prompt,
        timing,
        scheduledAt,
        target,
        status,
        permission,
        updatedAt: revisedAt(current, now),
      };
      if (timingChanged || targetChanged) delete updated.pendingDelivery;
      await this.options.store.put(updated);
      this.tasks.set(id, updated);
      this.publish(updated);
      this.armLocked();
      return updated;
    });
  }

  async delete(id: string): Promise<boolean> {
    await this.ensureStarted();
    return this.enqueue(async () => {
      if (!this.tasks.has(id)) return false;
      const removed = await this.options.store.delete(id);
      this.tasks.delete(id);
      this.retryAt.delete(id);
      this.failures.delete(id);
      this.publish(undefined, id);
      this.armLocked();
      return removed;
    });
  }

  /** 立即投递一次，不消耗当前 scheduledAt。 */
  async runNow(id: string): Promise<ScheduleRunResult> {
    await this.ensureStarted();
    return this.enqueue(async () => {
      const task = this.tasks.get(id);
      if (!task) throw new ScheduleError("schedule_not_found", "定时任务不存在");
      if (task.status !== "active") {
        throw new ScheduleError("schedule_conflict", "只有 active 任务可以立即执行");
      }
      if (this.executing.has(id)) return { admitted: false, task };
      const outcome = await this.beginDelivery(task, true);
      return { admitted: outcome === "admitted", task: this.tasks.get(id) ?? task };
    });
  }

  private validateTitle(raw: string): string {
    const value = raw.trim();
    if (!value) throw new ScheduleError("invalid_prompt", "任务标题不能为空");
    if (value.length > MAX_TITLE_LENGTH) {
      throw new ScheduleError("invalid_prompt", "任务标题不能超过 " + MAX_TITLE_LENGTH + " 个字符");
    }
    return value;
  }

  private validatePrompt(raw: string): string {
    const value = raw?.trim() ?? "";
    if (!value) throw new ScheduleError("invalid_prompt", "prompt 不能为空");
    if (value.length > MAX_PROMPT_LENGTH) {
      throw new ScheduleError("invalid_prompt", "prompt 过长");
    }
    return value;
  }

  private validatePermission(value: SchedulePermission | undefined): SchedulePermission {
    const permission = value ?? "default";
    if (!["default", "ask", "allow", "deny"].includes(permission)) {
      throw new ScheduleError("invalid_rule", "权限策略无效");
    }
    return permission;
  }

  private async normalizeTarget(input: ScheduleTargetInput): Promise<ScheduleTarget> {
    if (input.kind === "session") {
      const session = await this.options.manager.getSession(input.sessionId);
      if (!session || session.archivedAt) {
        throw new ScheduleError("invalid_target", "目标会话不存在或已归档");
      }
      return { kind: "session", sessionId: session.id };
    }
    const agent = this.options.manager.listAgents().find((item) => item.name === input.agentId);
    if (!agent) throw new ScheduleError("invalid_target", "目标 agent 不存在");
    const cwd = input.cwd?.trim() || this.options.manager.defaultCwd();
    return {
      kind: input.kind,
      agentId: input.agentId,
      cwd,
      ...(input.name?.trim() ? { name: input.name.trim() } : {}),
      ...(input.mode ? { mode: input.mode } : {}),
      ...(input.model ? { model: input.model } : {}),
    };
  }

  /** 在管理事务外调用；内部可能创建新会话并写入 pendingDelivery。 */
  private async resolveTarget(task: ScheduleTask): Promise<string> {
    const current = this.tasks.get(task.id) ?? task;
    if (current.target.kind === "session") return current.target.sessionId;
    const reserved = current.pendingDelivery?.targetSessionId;
    if (reserved) {
      if (await this.options.manager.getSession(reserved)) return reserved;
      throw new Error("预留的目标会话不存在");
    }
    const target = current.target;
    const name =
      target.kind === "new_once"
        ? target.name ?? current.title
        : (target.name ?? current.title) +
          " · " +
          new Date(this.now()).toISOString().slice(0, 16).replace("T", " ");
    const created = await this.options.manager.newSession({
      agentName: target.agentId,
      cwd: target.cwd,
      name,
      ...(target.mode ? { mode: target.mode } : {}),
      ...(target.model ? { model: target.model } : {}),
    });
    const updated: ScheduleTask = {
      ...current,
      pendingDelivery: { targetSessionId: created.id },
      updatedAt: revisedAt(current, this.now()),
    };
    await this.options.store.put(updated);
    this.tasks.set(updated.id, updated);
    this.publish(updated);
    return created.id;
  }

  private deliveryFloor(task: ScheduleTask): number {
    const receipt = task.lastDelivery;
    if (!receipt) return Number.NEGATIVE_INFINITY;
    const interval =
      task.target.kind === "new"
        ? (this.options.newSessionIntervalMs ?? MIN_SCHEDULE_INTERVAL_SECONDS * 1000)
        : MIN_SCHEDULE_INTERVAL_SECONDS * 1000;
    const occurrence = Date.parse(receipt.scheduledAt);
    const next = Date.parse(task.scheduledAt);
    const anchor = next - occurrence >= interval ? occurrence : Date.parse(receipt.deliveredAt);
    return anchor + interval;
  }

  private async scanLocked(): Promise<void> {
    const now = this.now();
    const due = [...this.tasks.values()]
      .filter(
        (task) =>
          task.status === "active" &&
          Date.parse(task.scheduledAt) <= now &&
          !this.executing.has(task.id) &&
          (this.retryAt.get(task.id) ?? 0) <= now,
      )
      .sort((left, right) => left.scheduledAt.localeCompare(right.scheduledAt));

    for (const candidate of due) {
      if (this.stopped) return;
      const task = this.tasks.get(candidate.id);
      if (!task || task.status !== "active") continue;
      const floor = this.deliveryFloor(task);
      if (floor > now) {
        this.retryAt.set(task.id, floor);
        continue;
      }
      const outcome = await this.beginDelivery(task, false);
      if (outcome === "busy") this.retryAt.set(task.id, this.now() + BUSY_RETRY_MS);
    }
  }

  private async beginDelivery(task: ScheduleTask, manual: boolean): Promise<DeliveryOutcome> {
    if (this.executing.has(task.id)) return "skipped";
    if (this.deliveryFloor(task) > this.now()) return "skipped";
    this.executing.add(task.id);
    try {
      const now = this.now();
      const occurrence: ScheduleOccurrence = manual
        ? { occurrenceAt: new Date(now).toISOString() }
        : resolveScheduleTiming(task.timing, task.scheduledAt, now);
      const targetSessionId = await this.resolveTarget(task);
      const session = await this.options.manager.getSession(targetSessionId);
      if (!session) throw new Error("目标会话不存在");
      if (session.archivedAt) throw new Error("目标会话已归档");
      if (session.status === "RUNNING") {
        this.executing.delete(task.id);
        this.retryAt.set(task.id, this.now() + BUSY_RETRY_MS);
        return "busy";
      }
      const current = this.tasks.get(task.id);
      if (!current) throw new Error("定时任务已被删除");
      const text = renderSchedulePrompt(current, occurrence.occurrenceAt);
      const start = deferred<void>();
      let startSettled = false;

      const promptRun = this.options.manager.prompt({
        sessionId: targetSessionId,
        text,
        source: {
          kind: "schedule",
          scheduleId: task.id,
          occurrenceAt: occurrence.occurrenceAt,
        },
        ...(current.permission === "default"
          ? {}
          : { permissionPolicy: current.permission as PermissionPolicy }),
        unattended: current.permission === "allow" || current.permission === "deny",
        onStart: async () => {
          try {
            const latest = this.tasks.get(task.id);
            if (!latest) throw new Error("定时任务已被删除");
            await this.persistDelivery(latest, targetSessionId, occurrence, manual);
            if (!startSettled) {
              startSettled = true;
              start.resolve();
            }
          } catch (error) {
            if (!startSettled) {
              startSettled = true;
              start.reject(error);
            }
            throw error;
          }
        },
      });

      void promptRun.then(
        (result) => {
          const alreadyStarted = startSettled;
          if (!startSettled) {
            startSettled = true;
            start.reject(new Error("prompt 在确认前结束"));
          }
          if (alreadyStarted) this.afterPrompt(task.id, result, undefined);
        },
        (error: unknown) => {
          const alreadyStarted = startSettled;
          if (!startSettled) {
            startSettled = true;
            start.reject(error);
          }
          if (alreadyStarted) this.afterPrompt(task.id, undefined, error);
        },
      );

      try {
        await start.promise;
        this.retryAt.delete(task.id);
        this.failures.delete(task.id);
        return "admitted";
      } catch (error) {
        this.executing.delete(task.id);
        if (messageOf(error).includes("正在运行中")) {
          this.retryAt.set(task.id, this.now() + BUSY_RETRY_MS);
          return "busy";
        }
        await this.recordFailureLocked(task.id, error);
        return "failed";
      }
    } catch (error) {
      this.executing.delete(task.id);
      if (messageOf(error).includes("正在运行中")) {
        this.retryAt.set(task.id, this.now() + BUSY_RETRY_MS);
        return "busy";
      }
      await this.recordFailureLocked(task.id, error);
      return "failed";
    }
  }

  /** 在发送 ACP prompt 前确认 occurrence 已消费并推进下一次触发。 */
  private async persistDelivery(
    latest: ScheduleTask,
    targetSessionId: string,
    occurrence: ScheduleOccurrence,
    manual: boolean,
  ): Promise<void> {
    let target = latest.target;
    let pending = latest.pendingDelivery;
    if (target.kind === "new_once") {
      target = { kind: "session", sessionId: targetSessionId };
      pending = undefined;
    } else if (target.kind === "new") {
      pending = undefined;
    }
    const deliveredAt = new Date(this.now()).toISOString();
    let scheduledAt = latest.scheduledAt;
    let status = latest.status;
    if (!manual) {
      const next = occurrence.nextScheduledAt;
      scheduledAt = next ?? occurrence.occurrenceAt;
      if (latest.status !== "paused") status = next ? "active" : "ended";
    }
    const updated: ScheduleTask = {
      ...latest,
      target,
      scheduledAt,
      status,
      lastDelivery: {
        scheduledAt: manual ? deliveredAt : occurrence.occurrenceAt,
        deliveredAt,
        targetSessionId,
      },
      updatedAt: revisedAt(latest, this.now()),
    };
    if (pending === undefined) delete updated.pendingDelivery;
    else updated.pendingDelivery = pending;
    if (latest.lastError !== undefined) delete updated.lastError;
    await this.options.store.put(updated);
    this.tasks.set(updated.id, updated);
    this.publish(updated);
  }

  private afterPrompt(id: string, result: SessionRecord | undefined, error: unknown): void {
    if (this.stopped) {
      this.executing.delete(id);
      return;
    }
    const failed = error !== undefined || result?.status === "ERROR";
    const failure = error ?? new Error(result?.lastError ?? "定时任务执行失败");
    void this.enqueue(async () => {
      this.executing.delete(id);
      if (failed) {
        await this.recordFailureLocked(id, failure);
      } else {
        this.failures.delete(id);
      }
      await this.scanLocked();
      this.armLocked();
    }).catch((reason: unknown) => {
      this.log("warn", "处理定时任务执行结果失败：" + messageOf(reason));
    });
  }

  private async recordFailureLocked(id: string, error: unknown): Promise<void> {
    const task = this.tasks.get(id);
    if (!task) return;
    const failures = (this.failures.get(id) ?? 0) + 1;
    this.failures.set(id, failures);
    const delay = Math.min(
      FAILURE_RETRY_BASE_MS * 2 ** Math.min(failures - 1, 5),
      FAILURE_RETRY_MAX_MS,
    );
    this.retryAt.set(id, this.now() + delay);
    const updated: ScheduleTask = {
      ...task,
      lastError: messageOf(error),
      updatedAt: revisedAt(task, this.now()),
    };
    await this.options.store.put(updated);
    this.tasks.set(id, updated);
    this.publish(updated);
  }

  private armLocked(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    if (!this.started || this.stopped) return;
    let next = Number.POSITIVE_INFINITY;
    for (const task of this.tasks.values()) {
      if (task.status !== "active" || this.executing.has(task.id)) continue;
      const scheduled = Date.parse(task.scheduledAt);
      if (!Number.isFinite(scheduled)) continue;
      next = Math.min(next, Math.max(scheduled, this.retryAt.get(task.id) ?? 0));
    }
    if (!Number.isFinite(next)) return;
    const delay = Math.max(0, Math.min(next - this.now(), MAX_TIMER_DELAY_MS));
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.stopped) return;
      void this.enqueue(async () => {
        await this.scanLocked();
        this.armLocked();
      }).catch((reason: unknown) => {
        this.log("warn", "定时任务扫描失败：" + messageOf(reason));
      });
    }, delay);
    this.timer.unref?.();
  }
}
