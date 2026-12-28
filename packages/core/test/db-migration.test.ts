import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";

import { SessionStore } from "../src/sessions-store";
import { ScheduleStore } from "../src/schedule-store";
import { coreMigrations } from "../src/db/migrations.generated";

const dirs: string[] = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "aacpc-db-migration-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function createLegacyDb(dir: string, withSchedule: boolean): void {
  const db = new Database(join(dir, "aacpc.db"));
  for (const statement of coreMigrations[0]!.statements) db.exec(statement);
  if (withSchedule) {
    for (const statement of coreMigrations[1]!.statements) db.exec(statement);
  }
  db.exec(
    'create table "_mikro_orm_migrations" ("id" integer primary key autoincrement, "name" text, "executed_at" datetime default current_timestamp)',
  );
  db.prepare(
    `insert into "session" ("id", "name", "agent_name", "cwd", "status", "created_at", "updated_at")
     values ('legacy-session', 'Legacy', 'mock', '/tmp', 'OPEN', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
  ).run();
  db.prepare(
    `insert into "session_event" ("id", "session_id", "seq", "at", "kind", "text")
     values ('legacy-event', 'legacy-session', 1, '2026-01-01T00:00:00.000Z', 'user', 'hi')`,
  ).run();
  if (withSchedule) {
    const task = {
      id: "legacy-task",
      title: "Legacy task",
      prompt: "hello",
      scheduledAt: "2026-01-02T00:00:00.000Z",
      status: "active",
      target: { kind: "session", sessionId: "legacy-session" },
      timing: { kind: "after", afterSeconds: 1 },
      permissionPolicy: "ask",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    db.prepare(
      `insert into "schedule_task" ("id", "title", "status", "scheduled_at", "target_kind", "target_session_id", "task_json", "created_at", "updated_at")
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      task.id,
      task.title,
      task.status,
      task.scheduledAt,
      task.target.kind,
      task.target.sessionId,
      JSON.stringify(task),
      task.createdAt,
      task.updatedAt,
    );
  }
  db.close();
}

async function appliedMigrations(store: SessionStore): Promise<string[]> {
  const prisma = await store.database();
  const rows = await prisma.$queryRawUnsafe<{ migration_name: string }[]>(
    `select "migration_name" from "_prisma_migrations" order by "migration_name"`,
  );
  return rows.map((row) => row.migration_name);
}

describe("Prisma migrations", () => {
  it("initializes a fresh database and records all migrations", async () => {
    const store = new SessionStore(tempDir());
    expect(await appliedMigrations(store)).toEqual(coreMigrations.map((item) => item.name));
    await store.close();
  });

  it("baselines an old MikroORM database without schedule_task and preserves data", async () => {
    const dir = tempDir();
    createLegacyDb(dir, false);
    const store = new SessionStore(dir);
    expect(await appliedMigrations(store)).toEqual(coreMigrations.map((item) => item.name));
    expect((await store.get("legacy-session"))?.name).toBe("Legacy");
    expect((await store.getEvents("legacy-session")).events).toHaveLength(1);
    const schedule = new ScheduleStore(store);
    await expect(schedule.list()).resolves.toEqual([]);
    await store.close();
  });

  it("baselines an old database that already has schedule tasks", async () => {
    const dir = tempDir();
    createLegacyDb(dir, true);
    const store = new SessionStore(dir);
    expect(await appliedMigrations(store)).toEqual(coreMigrations.map((item) => item.name));
    const schedule = new ScheduleStore(store);
    expect((await schedule.get("legacy-task"))?.title).toBe("Legacy task");
    await store.close();
  });
});
