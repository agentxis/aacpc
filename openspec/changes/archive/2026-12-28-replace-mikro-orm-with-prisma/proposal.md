# Proposal

## Why

AACPC 的持久化层使用 MikroORM 7，但实际查询几乎全部是手写 SQL：MikroORM 只承担数据库连接与迁移管理，实体定义与 SQL 表结构需要手工保持一致，迁移与 Prisma schema 也容易漂移。改为 Prisma（schema 优先、类型化客户端、Prisma Migrations）可以统一 schema 与访问层，并继续兼容现有 SQLite 数据库与 SEA 单文件二进制分发。

## What Changes

- 在 `packages/core/prisma/schema.prisma` 定义 `session`、`session_event`、`workspace`、`kv`、`schedule_task` 模型与索引；新增两段 Prisma 迁移（初始 schema、定时任务表），与旧版 MikroORM 迁移历史对应。
- 运行时使用 `@prisma/client` + `@prisma/adapter-better-sqlite3`（复用 better-sqlite3 原生绑定）；`SessionStore`、`WorkspaceStore`、`ScheduleStore` 改为 Prisma Client 查询，保留原有语义、分页、事务与旧 JSON 数据迁移。
- 构建时生成 Prisma Client，并把 `prisma/migrations` 的 SQL 编译为静态 TS 数据；运行时通过 `_prisma_migrations` 记录执行状态，遇到旧版 MikroORM 数据库时按已存在的表做 baseline，不重建也不丢数据。
- 分发：npm 构建外置 `@prisma/client`、`@prisma/adapter-better-sqlite3` 与 `better-sqlite3`；SEA 二进制继续内嵌 better-sqlite3 原生模块并通过 `nativeBinding` 传给适配器。
- 移除 `@mikro-orm/*` 依赖与手写实体定义。

## Capabilities

### Modified Capabilities

- `distribution`: npm 外置依赖由 `@mikro-orm/*` 改为 Prisma 运行时依赖，SEA 原生模块加载路径保持不变。
- `local-data`: 数据库 schema、迁移与访问层切换为 Prisma，旧数据库与旧 JSON 迁移保持兼容。

## Impact

- 依赖变化：`@aacpc/core` 与 `aacpc` 新增 `@prisma/client`、`@prisma/adapter-better-sqlite3`，移除 `@mikro-orm/*`；`@aacpc/core` 开发依赖新增 `prisma` CLI。
- 内部 API 变化：`SessionStore.database()` / `AgentManager.database()` 返回的句柄由 `SqliteDatabase` 变为 `PrismaClient`；不改变 REST/WS 协议与用户可见行为。
- 数据库文件仍为 `<dataDir>/aacpc.db`，表结构与数据兼容；旧版数据库首次启动后补充 `_prisma_migrations` 记录。
