#!/usr/bin/env node
// 把 Prisma 的 SQL 迁移文件转成可内嵌进 core 的静态数据，
// 供 npm 包与 SEA 二进制在运行时无需访问文件系统即可执行迁移。
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = join(packageDir, "prisma", "migrations");
const outputFile = join(packageDir, "src", "db", "migrations.generated.ts");

/** 拆分多语句 SQL；跳过 -- 与 /* *\/ 注释，保留字符串与标识符内的分号。 */
function splitStatements(sql) {
  const statements = [];
  let current = "";
  let quote = null;
  let index = 0;
  const pushCurrent = () => {
    const statement = current.trim();
    if (statement) statements.push(statement);
    current = "";
  };
  while (index < sql.length) {
    const char = sql[index];
    const next = sql[index + 1];
    if (quote) {
      current += char;
      if (char === quote) {
        if (next === quote) {
          current += next;
          index += 2;
          continue;
        }
        quote = null;
      }
      index += 1;
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      quote = char;
      current += char;
      index += 1;
      continue;
    }
    if (char === "-" && next === "-") {
      while (index < sql.length && sql[index] !== "\n") index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      index += 2;
      while (index < sql.length && !(sql[index] === "*" && sql[index + 1] === "/")) index += 1;
      index += 2;
      continue;
    }
    if (char === ";") {
      pushCurrent();
      index += 1;
      continue;
    }
    current += char;
    index += 1;
  }
  pushCurrent();
  return statements;
}

const migrations = [];
for (const entry of readdirSync(migrationsDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const sqlFile = join(migrationsDir, entry.name, "migration.sql");
  if (!existsSync(sqlFile)) continue;
  const sql = readFileSync(sqlFile, "utf8");
  migrations.push({
    name: entry.name,
    checksum: createHash("sha256").update(sql).digest("hex"),
    statements: splitStatements(sql),
  });
}
migrations.sort((left, right) => left.name.localeCompare(right.name));

const lines = [
  "// 由 scripts/generate-migrations.mjs 根据 prisma/migrations 自动生成，请勿手改。",
  "export interface CoreMigration {",
  "  name: string;",
  "  checksum: string;",
  "  statements: string[];",
  "}",
  "",
  "export const coreMigrations: CoreMigration[] = " + JSON.stringify(migrations, null, 2) + ";",
  "",
];
const content = lines.join("\n");
const previous = existsSync(outputFile) ? readFileSync(outputFile, "utf8") : "";
if (previous !== content) {
  writeFileSync(outputFile, content);
  console.log(`Generated ${outputFile} (${migrations.length} migrations)`);
}
