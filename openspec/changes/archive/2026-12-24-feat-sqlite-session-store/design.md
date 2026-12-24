# Design

## 数据库与初始化

- 文件：`<dataDir>/aacpc.db`，`0700` 目录、`0600` 文件。
- PRAGMA：`journal_mode=WAL`、`synchronous=NORMAL`、`busy_timeout=5000`、`foreign_keys=ON`。
- 迁移通过 `@mikro-orm/migrations` 的静态 `migrationsList` 注册（打包后不依赖文件系统扫描），显式注册 `Migrator` extension 以便 SEA 打包后可运行。
- 表：`session`（含 `event_count`、`last_seq` 与列表/统计索引）、`session_event`（`UNIQUE(session_id, seq)`、`ON DELETE CASCADE`）、`workspace`、`kv`。

## 写入与分页

- `appendEvent` 在 better-sqlite3 同步事务内执行 `UPDATE session SET last_seq = last_seq + 1, event_count = event_count + 1, updated_at = ? WHERE id = ? RETURNING last_seq`，再插入事件行。
- `AgentManager` 用 Promise 链串行处理 `session/update`，保证到达顺序；prompt 结束前等待更新链收敛再写 `done`。
- `getEvents`：无 `since`/`before` 返回最新 `limit` 条（默认 200，最大 1000）；`since=N` 返回 `seq > N` 升序；`before=S` 返回 `seq < S` 的最近 `limit` 条升序；每页按约 1MB 软上限减少条数且至少返回 1 条。

## 迁移

- `kv.migrated_from_json` 记录迁移完成；缺失时按 `sessions.json` → legacy `sessions/index.json` + `<id>.jsonl` → 空库 顺序导入，全部在一个事务内。
- 同一会话重复或缺失 seq 时按文件顺序重排（保留原 seq 递增，冲突/缺失取 `last+1`）；缺失事件 id 生成 UUID；损坏条目跳过。
- 成功后写 `kv` 标记并把原文件改名为 `<file>.bak-<timestamp>`；失败回滚且不写标记，下次启动重试。`workspaces.json` 使用独立标记迁移到 `workspace` 表。

## SEA 二进制原生模块

- `build-binary.mjs` 按当前平台/架构选择 `better-sqlite3/prebuilds/<platform>-<arch>.node`，复制为 SEA asset `better_sqlite3.node` 并写入 sea-config。
- 运行时若非 SEA 直接使用 better-sqlite3 默认 prebuild；SEA 中用 `sea.getRawAsset("better_sqlite3.node")` 原子解压到 `<dataDir>/native/better_sqlite3-13.2.0-<platform>-<arch>.node`，用 `process.dlopen` 加载 addon 对象并作为 `driverOptions.nativeBinding` 传入。
- npm 构建通过 esbuild `external` 外置 `@mikro-orm/*` 与 `better-sqlite3`；SEA 构建将 JS 层打包进单文件，原生 `.node` 由 asset 提供。

## 前端

- 模块级 `sessionCache` 以 LRU 10 个会话保存 events/meta/oldestSeq/newestSeq/hasMore；进入会话优先命中缓存，再增量补齐。
- 首屏 `GET /events?limit=200` 与 `GET /sessions/:id` 并行；实时事件在加载完成前缓冲并按 seq 合并去重。
- `loadOlder` 使用 `before=oldestSeq` 追加更早事件；WebSocket 重连后按 `since=newestSeq` 循环补齐。
- `normalizeEvents` 使用 `Map<toolCallId / kind:id / planId, item>`，复杂度 O(n)。`TraceCollapsibleContent` 仅在展开时挂载子内容。

## 风险与边界

- 事件接口响应结构变化需同步更新 server/web 调用方并在 CHANGELOG 说明。
- 单实例假设；SQLite 文件需与旧 JSON 备份共同保留。
- 大 tool payload 拆表懒加载、`agents.json`/`config.json` 迁库为后续 Phase 3，不在本 change。
