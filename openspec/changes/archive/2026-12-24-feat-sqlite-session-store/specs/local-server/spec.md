## MODIFIED Requirements

### Requirement: REST API 与会话事件回放

AACPC 服务 SHALL 提供 bootstrap、config、agents、sessions、workspaces、stats 与文件目录查询等 REST 接口，其中 /api/bootstrap SHALL 返回版本、配置、agent 列表、轻量会话列表与数据目录。会话事件接口 GET /api/sessions/:id/events SHALL 支持 since、before、limit 与 maxBytes 查询参数并返回 { events, hasMore, oldestSeq, newestSeq } 分页对象，events 始终按 seq 升序：无 since/before 时返回最新 limit 条（默认 200，最大 1000），since 返回 seq 大于指定值的升序事件，before 返回 seq 小于指定值的最近 limit 条升序事件；单页事件 SHALL 同时受约 1MB 的字节软上限约束且至少返回一条事件；参数不是数字时 SHALL 返回 400；会话不存在时 SHALL 返回空分页对象。响应 SHALL 启用 gzip/br 压缩（满足客户端 Accept-Encoding 时）。写入类接口对不合法输入 SHALL 返回 400，对不存在的会话或 agent 相关资源 SHALL 返回 404 或明确的错误结果。

#### Scenario: 获取启动数据

- **WHEN** 已认证客户端请求 /api/bootstrap
- **THEN** 响应包含 version、config、agents、sessions 与 dataDir
- **AND** sessions 中不包含 modes 与 configOptions

#### Scenario: 切换到大会话首屏分页

- **WHEN** 客户端请求 /api/sessions/:id/events 且未传 since/before
- **THEN** 服务返回最新 limit 条事件及 hasMore、oldestSeq、newestSeq
- **AND** hasMore 表示是否还有更早事件

#### Scenario: 增量回放事件

- **WHEN** 客户端请求 /api/sessions/:id/events?since=10
- **THEN** 响应的 events 只包含 seq 大于 10 的事件且按 seq 升序

#### Scenario: 向上加载更早历史

- **WHEN** 客户端请求 /api/sessions/:id/events?before=100&limit=50
- **THEN** 响应返回 seq 小于 100 的最近 50 条事件并按 seq 升序
- **AND** hasMore 表示是否还有更早事件

#### Scenario: 字节上限截断

- **WHEN** 单页事件总大小超过 maxBytes 或默认软上限
- **THEN** 服务减少返回条数使页面落在上限内（至少 1 条）
- **AND** hasMore 为 true 以便客户端继续加载

#### Scenario: 非法 since

- **WHEN** 客户端请求 /api/sessions/:id/events?since=abc
- **THEN** 服务返回 400

#### Scenario: 非法分页参数

- **WHEN** 客户端请求 /api/sessions/:id/events?before=abc 或 limit 不是数字
- **THEN** 服务返回 400

#### Scenario: 不存在的会话事件

- **WHEN** 客户端请求不存在会话的事件列表
- **THEN** 服务返回 events 为空、hasMore 为 false 的分页对象而不是 404

#### Scenario: 响应压缩

- **WHEN** 客户端请求较大的 API 响应并声明支持 gzip 或 br
- **THEN** 服务返回压缩后的响应并设置对应的 Content-Encoding

### Requirement: 会话列表与导入 API

AACPC 服务 SHALL 提供 `GET /api/agents/:id/sessions` 返回 agent 已有会话列表（支持可选 `cwd` 过滤），并提供 `POST /api/sessions/import` 导入已有会话。创建会话接口 SHALL 接受可选 `model` 与 `mode`。`GET /api/sessions` 与 `/api/bootstrap` 中的会话条目 SHALL 只包含轻量元数据（含 eventCount 与 lastSeq），`GET /api/sessions/:id` 的会话详情 SHALL 包含 modes 与 configOptions。导入失败或输入不合法时 SHALL 返回 400 与可读错误信息。

#### Scenario: 查询 agent 已有会话

- **WHEN** 客户端请求 `GET /api/agents/:id/sessions`
- **THEN** 服务返回 agent 的会话列表或明确的不可用错误

#### Scenario: 导入会话

- **WHEN** 客户端向 `POST /api/sessions/import` 提交合法的 agentId 与 sessionId
- **THEN** 服务返回导入后的会话元数据

#### Scenario: 轻量列表与完整详情

- **WHEN** 客户端请求会话列表与会话详情
- **THEN** 列表条目省略 modes/configOptions 并携带事件计数与最大 seq
- **AND** 详情返回完整的 modes/configOptions

#### Scenario: 非法导入请求

- **WHEN** 客户端提交缺少 sessionId 的导入请求
- **THEN** 服务返回 400
