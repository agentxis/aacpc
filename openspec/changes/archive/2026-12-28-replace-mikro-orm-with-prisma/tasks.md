# Tasks

## 1. Prisma 接入

- [x] 1.1 定义 `packages/core/prisma/schema.prisma`、`prisma.config.ts` 与两段迁移 SQL
- [x] 1.2 新增构建期迁移生成脚本，把迁移 SQL 编译为静态 TS
- [x] 1.3 重写 `db/database.ts` 使用 `@prisma/adapter-better-sqlite3` 与 `PrismaClient`
- [x] 1.4 重写 `SessionStore` / `WorkspaceStore` / `ScheduleStore` 为 Prisma 查询
- [x] 1.5 运行时迁移执行与旧版 MikroORM 数据库 baseline

## 2. 依赖与分发

- [x] 2.1 更新 core / aacpc 的 package.json 与 Rush pnpm 配置（移除 MikroORM、添加 Prisma、override better-sqlite3）
- [x] 2.2 更新 `build-server.mjs` 外置依赖并验证 SEA 二进制打包与启动

## 3. 验证

- [x] 3.1 更新相关测试并通过 `rush build --to aacpc` 与 `bash scripts/ci.sh`
- [x] 3.2 验证旧库升级（无 `schedule_task` 与已有 `schedule_task` 两种场景）及新库初始化
