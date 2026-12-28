## ADDED Requirements

### Requirement: Prisma schema 与迁移执行

AACPC SHALL 在 `packages/core/prisma/schema.prisma` 定义 SQLite 数据模型，并在 `packages/core/prisma/migrations` 下保存按时间顺序排列的 Prisma 迁移 SQL。构建 SHALL 生成 Prisma Client 并把迁移 SQL 内嵌到 core 产物。运行时 SHALL 在打开数据库后以事务逐条执行未应用的迁移，并在 `_prisma_migrations` 表中记录名称与校验和；对已由旧版迁移创建的数据库 SHALL 按已存在的表将对应迁移标记为已应用（baseline），不得重建或清空既有数据。

#### Scenario: 新数据库初始化

- **WHEN** 用户首次启动且数据目录不存在 aacpc.db
- **THEN** 运行时创建数据库并依次执行全部迁移，写入 `_prisma_migrations` 记录
- **AND** `session`、`session_event`、`workspace`、`kv`、`schedule_task` 表可用于读写

#### Scenario: 旧版数据库升级

- **WHEN** 已存在由旧版 MikroORM 迁移创建的 aacpc.db 启动新版本
- **THEN** 运行时不重建已有表，保留会话、事件、工作区与定时任务数据
- **AND** 若缺少 `schedule_task` 表则执行对应迁移补建，并补充迁移记录

#### Scenario: 迁移幂等

- **WHEN** 同一数据库再次启动
- **THEN** 已记录的迁移不重复执行，数据保持不变
