# Design

## schema 与访问层

- `packages/core/prisma/schema.prisma` 使用 `prisma-client` 生成器（ESM，输出 `packages/core/src/generated/prisma`），字段名通过 `@map` / `@@map` 对齐现有表与列；索引名通过 `map` 与旧库保持一致。
- `SessionStore`、`WorkspaceStore`、`ScheduleStore` 使用类型化 Prisma 查询；`appendEvent` 在交互事务内原子递增 `last_seq`/`event_count` 并插入事件；导入旧 JSON 时在事务内 upsert 会话并用 `insert or ignore` 写事件。
- `DatabaseHandle` 暴露 `prisma`；打开连接后先执行 PRAGMA（WAL、NORMAL、busy_timeout、foreign_keys），关闭时 checkpoint 再 `$disconnect()`。
- `@prisma/adapter-better-sqlite3` 依赖 `better-sqlite3@^12`，而 AACPC 传参使用 13.2.0 的 addon 对象；通过 Rush `pnpmOverrides` 将适配器的 better-sqlite3 统一到 13.2.0，避免两套原生模块。

## 迁移与兼容

- 迁移 SQL 保存在 `packages/core/prisma/migrations/<时间戳_name>/migration.sql`；`scripts/generate-migrations.mjs` 在构建时把名称、SHA-256 与拆分后的语句写入 `src/db/migrations.generated.ts`，供 npm 包与 SEA 二进制内嵌执行。
- 运行时逐条执行未记录的迁移并写入 `_prisma_migrations`（格式与 Prisma CLI 兼容）；若迁移表不存在但已存在旧版表结构，则按 `LEGACY_BASELINE_TABLES` 把对应迁移标记为已应用，新的迁移继续执行。
- 构建前通过 `prisma generate` 生成客户端；生成客户端与迁移 TS 均加入 `.gitignore`，不进入版本库。

## SEA 二进制

- 生成的 Prisma Client 使用 WASM 查询编译器（base64 内嵌在 `@prisma/client` 运行时），esbuild 可将其一并打进 CJS 单文件；better-sqlite3 原生模块仍作为 SEA asset 内嵌，运行时 `process.dlopen` 后作为 `nativeBinding` 传给 `PrismaBetterSqlite3`。
- npm 构建继续外置 Prisma 运行时依赖与 better-sqlite3，由 `aacpc` 的 dependencies 提供。
