# Tasks

## 1. 服务端持久化

- [x] 1.1 新增数据库实体、初始迁移、PRAGMA 与 `openDatabase` 初始化/关闭
- [x] 1.2 重写 `SessionStore`：元数据/事件分离、原子 seq 分配、`getEvents` 分页与字节上限
- [x] 1.3 重写 `WorkspaceStore` 使用 SQLite，并迁移 `workspaces.json`
- [x] 1.4 迁移 `sessions.json` 与 legacy `sessions/`：单事务、重复 seq 重排、幂等标记、备份
- [x] 1.5 `AgentManager` 异步化、更新串行化、运行时不再常驻事件数组
- [x] 1.6 `server.ts` 事件分页 API、轻量会话列表、gzip/br 压缩、关闭时 checkpoint

## 2. 前端

- [x] 2.1 `api.events` 分页参数与 `SessionEventPage` 协议类型
- [x] 2.2 `useSessionStream` 会话 LRU 缓存、首屏最新一页、重连 `since` 补齐、`loadOlder`
- [x] 2.3 `normalizeEvents` O(n) 化与折叠内容懒挂载

## 3. 分发与验证

- [x] 3.1 `build-server.mjs` 外置 SQLite/MikroORM 依赖，`build-binary.mjs` 内嵌并运行时加载原生模块
- [x] 3.2 单元测试：存储迁移、分页、原子 seq、工作区、AgentManager 适配
- [x] 3.3 HTTP 集成测试：事件分页对象、轻量列表、不存在会话分页响应
- [x] 3.4 运行 `rush build --to aacpc`、`bash scripts/ci.sh` 并验证 SEA 二进制启动
