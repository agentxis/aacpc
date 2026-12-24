import { Migration } from "@mikro-orm/migrations";

/** 初始 schema：会话、事件、工作区与 kv。 */
export class Migration20261224000000InitialSchema extends Migration {
  override name = "Migration20261224000000InitialSchema";

  override async up(): Promise<void> {
    this.addSql(`
      create table if not exists "session" (
        "id" text not null primary key,
        "name" text not null,
        "agent_name" text not null,
        "cwd" text not null,
        "status" text not null,
        "mode" text null,
        "model" text null,
        "modes_json" text null,
        "config_options_json" text null,
        "created_at" text not null,
        "updated_at" text not null,
        "stop_reason" text null,
        "last_error" text null,
        "archived_at" text null,
        "pinned" integer not null default 0,
        "event_count" integer not null default 0,
        "last_seq" integer not null default 0
      );
    `);
    this.addSql(`create index if not exists "idx_session_updated_at" on "session" ("updated_at" desc);`);
    this.addSql(`create index if not exists "idx_session_cwd" on "session" ("cwd");`);
    this.addSql(
      `create index if not exists "idx_session_agent_status" on "session" ("agent_name", "status");`,
    );

    this.addSql(`
      create table if not exists "session_event" (
        "id" text not null primary key,
        "session_id" text not null,
        "seq" integer not null,
        "at" text not null,
        "kind" text not null,
        "text" text null,
        "data_json" text null,
        "message_id" text null,
        constraint "session_event_session_id_foreign" foreign key ("session_id") references "session" ("id") on delete cascade
      );
    `);
    this.addSql(
      `create unique index if not exists "session_event_session_id_seq_unique" on "session_event" ("session_id", "seq");`,
    );

    this.addSql(`
      create table if not exists "workspace" (
        "path" text not null primary key,
        "name" text not null,
        "created_at" text not null
      );
    `);

    this.addSql(`
      create table if not exists "kv" (
        "key" text not null primary key,
        "value_json" text not null,
        "updated_at" text not null
      );
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "session_event";`);
    this.addSql(`drop table if exists "session";`);
    this.addSql(`drop table if exists "workspace";`);
    this.addSql(`drop table if exists "kv";`);
  }
}

/** 定时任务表：Host 级持久化调度。 */
export class Migration20261225000000ScheduleTasks extends Migration {
  override name = "Migration20261225000000ScheduleTasks";

  override async up(): Promise<void> {
    this.addSql(`
      create table if not exists "schedule_task" (
        "id" text not null primary key,
        "title" text not null,
        "status" text not null,
        "scheduled_at" text not null,
        "target_kind" text not null,
        "target_session_id" text null,
        "task_json" text not null,
        "created_at" text not null,
        "updated_at" text not null
      );
    `);
    this.addSql(
      `create index if not exists "idx_schedule_task_status_scheduled" on "schedule_task" ("status", "scheduled_at");`,
    );
    this.addSql(
      `create index if not exists "idx_schedule_task_target_session" on "schedule_task" ("target_session_id");`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "schedule_task";`);
  }
}
