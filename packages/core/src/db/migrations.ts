import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.js";
import { coreMigrations, type CoreMigration } from "./migrations.generated.js";

const MIGRATIONS_TABLE = "_prisma_migrations";

/** 旧版 MikroORM 迁移创建过的表；存在时把这些迁移标记为已应用（baseline）。 */
const LEGACY_BASELINE_TABLES: Record<string, string[]> = {
  "20261224000000_initial_schema": ["session", "session_event", "workspace", "kv"],
  "20261225000000_schedule_tasks": ["schedule_task"],
};

const CREATE_MIGRATIONS_TABLE_SQL = `
  create table if not exists "_prisma_migrations" (
    "id" text primary key not null,
    "checksum" text not null,
    "finished_at" datetime,
    "migration_name" text not null,
    "logs" text,
    "rolled_back_at" datetime,
    "started_at" datetime not null default current_timestamp,
    "applied_steps_count" integer not null default 0
  )
`;

const SELECT_APPLIED_SQL = `
  select "migration_name" from "_prisma_migrations"
  where "finished_at" is not null and "rolled_back_at" is null
`;

const INSERT_MIGRATION_SQL = `
  insert into "_prisma_migrations"
    ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
  values (?, ?, ?, ?, null, null, ?, 1)
`;

async function tableExists(prisma: PrismaClient, table: string): Promise<boolean> {
  const rows = await prisma.$queryRawUnsafe<{ name: string }[]>(
    `select "name" from "sqlite_master" where "type" = 'table' and "name" = ?`,
    table,
  );
  return rows.length > 0;
}

async function matchesLegacyBaseline(prisma: PrismaClient, migration: CoreMigration): Promise<boolean> {
  const tables = LEGACY_BASELINE_TABLES[migration.name];
  if (!tables) return false;
  for (const table of tables) {
    if (!(await tableExists(prisma, table))) return false;
  }
  return true;
}

async function recordMigration(prisma: PrismaClient, migration: CoreMigration): Promise<void> {
  const now = Date.now();
  await prisma.$executeRawUnsafe(
    INSERT_MIGRATION_SQL,
    randomUUID(),
    migration.checksum,
    now,
    migration.name,
    now,
  );
}

async function applyMigration(prisma: PrismaClient, migration: CoreMigration): Promise<void> {
  const startedAt = Date.now();
  await prisma.$transaction(async (tx) => {
    for (const statement of migration.statements) {
      await tx.$executeRawUnsafe(statement);
    }
    await tx.$executeRawUnsafe(
      INSERT_MIGRATION_SQL,
      randomUUID(),
      migration.checksum,
      Date.now(),
      migration.name,
      startedAt,
    );
  });
}

/** 执行未应用的 schema 迁移；兼容旧版 MikroORM 已创建的数据库。 */
export async function runMigrations(prisma: PrismaClient): Promise<void> {
  const hadMigrationsTable = await tableExists(prisma, MIGRATIONS_TABLE);
  if (!hadMigrationsTable) {
    await prisma.$executeRawUnsafe(CREATE_MIGRATIONS_TABLE_SQL);
  }
  const appliedRows = await prisma.$queryRawUnsafe<{ migration_name: string }[]>(SELECT_APPLIED_SQL);
  const applied = new Set(appliedRows.map((row) => row.migration_name));
  const legacyDatabase = await tableExists(prisma, "session");
  for (const migration of coreMigrations) {
    if (applied.has(migration.name)) continue;
    if (legacyDatabase && (await matchesLegacyBaseline(prisma, migration))) {
      await recordMigration(prisma, migration);
      continue;
    }
    await applyMigration(prisma, migration);
  }
}
