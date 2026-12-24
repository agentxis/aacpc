# Proposal

## Why

`AgentManager` 目前把全部会话与事件常驻内存，并通过 `sessions.json` 全量 JSON 重写持久化。实测数据目录中 `sessions.json` 达 62~65MB，每次 200ms debounce 后的同步 `writeFileSync` 会阻塞事件循环 600~950ms，`/api/health` 从 1~2ms 涨到 595~946ms；单个大会话（7000+ 事件、15.9MB）切换时 `GET /api/sessions/:id/events` 返回全部事件，前端 `normalizeEvents` 为 O(n²) 且全量渲染，切会话需要秒级等待。

## What Changes

- 新增 `packages/core/src/db/`：MikroORM 7 + `@mikro-orm/sqlite` + `better-sqlite3`（WAL、busy_timeout、foreign_keys），定义 `session`、`session_event`、`workspace`、`kv` 表及初始迁移。
- `SessionStore` 改为异步 SQLite 实现：元数据与事件分离存储；`appendEvent` 通过 `UPDATE ... RETURNING` 在事务内原子分配 seq；`getEvents` 支持 `since` / `before` / `limit` / 字节上限分页。
- 启动时幂等迁移旧版 `sessions.json`、legacy `sessions/` 目录与 `workspaces.json`：单事务导入、重复 seq 重排、缺失 id/字段补全、成功后保留 `.bak-<timestamp>` 备份并写入 kv 迁移标记。
- `AgentManager` 不再为每个会话常驻事件数组：会话列表/详情只查元数据；更新处理串行写入并按 seq 广播；`listSessions`、`getSession`、`listWorkspaces`、`stats` 等接口异步化。
- `server.ts`：启动时初始化数据库；`GET /api/sessions/:id/events` 返回 `{ events, hasMore, oldestSeq, newestSeq }` 分页对象；会话列表返回轻量字段；启用 gzip/br 压缩；关闭时执行 `wal_checkpoint(TRUNCATE)` 并关闭 ORM。
- Web 前端：按会话 LRU 缓存最近 10 个会话；首屏只拉最新一页（200 条）；WebSocket 重连后使用 `since` 补齐；向上滚动加载更早历史；`normalizeEvents` 改为 Map 索引 O(n)；折叠的 trace 内容不再挂载。
- 分发：npm 构建外置 `@mikro-orm/*` 与 `better-sqlite3`；Node SEA 二进制内嵌当前平台的 `better_sqlite3.node` 作为 SEA asset，运行时解压到数据目录并通过 `process.dlopen` 作为 `nativeBinding` 加载。
- 补齐存储迁移、分页、HTTP 路由与二进制启动验证。

## Capabilities

### Modified Capabilities

- `local-data`: 会话与事件改为 SQLite 持久化，工作区迁入数据库，支持旧 JSON 数据幂等迁移与备份。
- `local-server`: 事件接口改为分页对象并启用压缩；会话列表返回轻量字段，详情返回配置项。
- `web-client`: 会话切换使用缓存与增量加载，事件归一化改为线性复杂度，折叠内容延迟挂载。
- `distribution`: SEA 单文件二进制内嵌并加载 SQLite 原生模块。

## Impact

- 破坏性接口变更：`GET /api/sessions/:id/events` 响应从数组改为 `SessionEventPage`；`@aacpc/core` 的 `SessionStore` / `AgentManager` 持久化相关接口改为异步，会话运行时对象改为不含 `events` 的 `SessionRecord`。server 与 web 同包发布，同步更新。
- 数据目录新增 `aacpc.db`（及 WAL 文件）；旧 `sessions.json` / `workspaces.json` 首次启动后改名备份；`agents.json`、`config.json` 仍在后续 Phase 3 迁移，不在本 change 范围。
- 单进程单实例假设不变（SQLite 多写者会锁库，与旧 JSON 同样不适合双开）。
- 未改 ACP 协议、agent 进程管理与会话关闭/重开/归档/置顶/删除语义。
