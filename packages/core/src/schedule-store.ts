import type { PrismaClient } from "./generated/prisma/client.js";
import type { ScheduleTask } from "./schedule-types.js";

export type ScheduleStoreLog = (
  level: "debug" | "info" | "warn" | "error",
  message: string,
) => void;

export interface ScheduleDatabaseProvider {
  database(): Promise<PrismaClient>;
}

/**
 * 定时任务存储。复用 SessionStore 已打开的数据库连接，
 * 因此不需要第二次 PrismaClient 初始化。
 */
export class ScheduleStore {
  constructor(
    private readonly sessions: ScheduleDatabaseProvider,
    private readonly log?: ScheduleStoreLog,
  ) {}

  private async database(): Promise<PrismaClient> {
    return this.sessions.database();
  }

  async list(): Promise<ScheduleTask[]> {
    const db = await this.database();
    const rows = await db.scheduleTask.findMany({
      orderBy: { createdAt: "asc" },
      select: { taskJson: true },
    });
    const tasks: ScheduleTask[] = [];
    for (const row of rows) {
      const parsed = parseTask(row.taskJson);
      if (parsed) tasks.push(parsed);
      else this.log?.("warn", "跳过损坏的定时任务记录");
    }
    return tasks;
  }

  async get(id: string): Promise<ScheduleTask | undefined> {
    const db = await this.database();
    const row = await db.scheduleTask.findUnique({
      where: { id },
      select: { taskJson: true },
    });
    if (!row) return undefined;
    const parsed = parseTask(row.taskJson);
    if (!parsed) this.log?.("warn", "跳过损坏的定时任务记录：" + id);
    return parsed;
  }

  async put(task: ScheduleTask): Promise<void> {
    const db = await this.database();
    const targetSessionId =
      task.target.kind === "session"
        ? task.target.sessionId
        : (task.pendingDelivery?.targetSessionId ?? null);
    const data = {
      title: task.title,
      status: task.status,
      scheduledAt: task.scheduledAt,
      targetKind: task.target.kind,
      targetSessionId,
      taskJson: JSON.stringify(task),
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    };
    await db.scheduleTask.upsert({
      where: { id: task.id },
      create: { id: task.id, ...data },
      update: data,
    });
  }

  async delete(id: string): Promise<boolean> {
    const db = await this.database();
    const result = await db.scheduleTask.deleteMany({ where: { id } });
    return result.count > 0;
  }
}

function parseTask(raw: string): ScheduleTask | undefined {
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object") return undefined;
    const task = value as Partial<ScheduleTask>;
    if (
      typeof task.id !== "string" ||
      typeof task.title !== "string" ||
      typeof task.prompt !== "string" ||
      typeof task.scheduledAt !== "string" ||
      typeof task.status !== "string" ||
      typeof task.target !== "object" ||
      !task.target ||
      typeof task.timing !== "object" ||
      !task.timing
    ) {
      return undefined;
    }
    return task as ScheduleTask;
  } catch {
    return undefined;
  }
}
