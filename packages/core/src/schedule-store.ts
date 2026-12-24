import type { SqliteDatabase } from "./db/database.js";
import type { ScheduleTask } from "./schedule-types.js";

interface ScheduleRow {
  task_json: string;
}

export type ScheduleStoreLog = (
  level: "debug" | "info" | "warn" | "error",
  message: string,
) => void;

export interface ScheduleDatabaseProvider {
  database(): Promise<SqliteDatabase>;
}

/**
 * 定时任务存储。复用 SessionStore 已打开的 SQLite 连接，
 * 因此不需要第二次 MikroORM 初始化。
 */
export class ScheduleStore {
  constructor(
    private readonly sessions: ScheduleDatabaseProvider,
    private readonly log?: ScheduleStoreLog,
  ) {}

  private async database(): Promise<SqliteDatabase> {
    return this.sessions.database();
  }

  async list(): Promise<ScheduleTask[]> {
    const db = await this.database();
    const rows = db
      .prepare(`select "task_json" from "schedule_task" order by "created_at" asc`)
      .all() as unknown as ScheduleRow[];
    const tasks: ScheduleTask[] = [];
    for (const row of rows) {
      const parsed = parseTask(row.task_json);
      if (parsed) tasks.push(parsed);
      else this.log?.("warn", "跳过损坏的定时任务记录");
    }
    return tasks;
  }

  async get(id: string): Promise<ScheduleTask | undefined> {
    const db = await this.database();
    const row = db
      .prepare(`select "task_json" from "schedule_task" where "id" = ?`)
      .get(id) as ScheduleRow | undefined;
    if (!row) return undefined;
    const parsed = parseTask(row.task_json);
    if (!parsed) this.log?.("warn", "跳过损坏的定时任务记录：" + id);
    return parsed;
  }

  async put(task: ScheduleTask): Promise<void> {
    const db = await this.database();
    const targetSessionId =
      task.target.kind === "session"
        ? task.target.sessionId
        : (task.pendingDelivery?.targetSessionId ?? null);
    db.prepare(
      `insert into "schedule_task" ("id", "title", "status", "scheduled_at", "target_kind", "target_session_id", "task_json", "created_at", "updated_at")
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict("id") do update set
         "title" = excluded."title",
         "status" = excluded."status",
         "scheduled_at" = excluded."scheduled_at",
         "target_kind" = excluded."target_kind",
         "target_session_id" = excluded."target_session_id",
         "task_json" = excluded."task_json",
         "updated_at" = excluded."updated_at"`,
    ).run(
      task.id,
      task.title,
      task.status,
      task.scheduledAt,
      task.target.kind,
      targetSessionId,
      JSON.stringify(task),
      task.createdAt,
      task.updatedAt,
    );
  }

  async delete(id: string): Promise<boolean> {
    const db = await this.database();
    return db.prepare(`delete from "schedule_task" where "id" = ?`).run(id).changes > 0;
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
