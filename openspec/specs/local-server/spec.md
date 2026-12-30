# local-server Specification

## Purpose
AACPC CLI 启动一个仅服务本机浏览器和本地客户端的 HTTP/WebSocket 服务，对外提供 REST API、实时事件流与静态 Web 应用，并通过每次启动生成的访问令牌保护非健康检查请求。本能力定义 CLI 启动参数、本地认证边界、核心 API 和静态资源回退的行为。

## Requirements

### Requirement: CLI 启动参数与生命周期

AACPC CLI SHALL 支持 --port（默认 7317，0 表示随机端口）、--host（默认 127.0.0.1）、--data-dir、--token、--no-open、--verbose、--version 与 --help。传入非法端口时 CLI SHALL 以非零状态退出并输出错误；启动后 SHALL 打印包含访问 token 的本地 URL 与数据目录。除非指定 --no-open、设置 AACPC_NO_OPEN 或 NODE_ENV 为 test，CLI SHALL 尝试打开默认浏览器。收到 SIGINT 或 SIGTERM 时 CLI SHALL 优雅关闭服务并退出。

#### Scenario: 查看版本与帮助

- **WHEN** 用户运行 aacpc --version 或 aacpc --help
- **THEN** CLI 输出对应版本或帮助文本并以成功状态退出

#### Scenario: 默认监听地址

- **WHEN** 用户不带参数启动 aacpc
- **THEN** 服务监听 127.0.0.1 的 7317 端口
- **AND** 终端输出的本地 URL 包含访问 token

#### Scenario: 随机端口

- **WHEN** 用户传入 --port 0
- **THEN** 系统选择当前可用的随机端口并在启动后输出实际端口

#### Scenario: 禁止自动打开浏览器

- **WHEN** 用户传入 --no-open 或设置 AACPC_NO_OPEN
- **THEN** CLI 不尝试打开浏览器且服务仍正常启动

#### Scenario: 优雅关闭

- **WHEN** 进程收到 SIGINT 或 SIGTERM
- **THEN** 系统关闭服务、清理子进程并退出

### Requirement: 本地认证与 WebSocket 校验

AACPC SHALL 默认只监听 loopback 地址；当用户显式指定其他 host 时按该地址监听。除 /api/health 外，所有 /api/ 请求 SHALL 要求 X-AACPC-Token 请求头与本次启动 token 一致，否则返回 401。WebSocket 连接 /ws SHALL 要求查询参数 token 一致，并在请求带有 Origin 头时要求 Origin 的 host 与 Host 头一致；校验失败 SHALL 以 1008 关闭连接。

#### Scenario: 健康检查无需令牌

- **WHEN** 未携带访问令牌请求 /api/health
- **THEN** 服务返回成功响应

#### Scenario: API 缺少或使用错误令牌

- **WHEN** 请求 /api/bootstrap 时没有访问令牌或令牌不匹配
- **THEN** 服务返回 401

#### Scenario: WebSocket 认证成功

- **WHEN** 客户端使用正确 token 连接 /ws 且 Origin 与 Host 相同
- **THEN** 服务建立 WebSocket 连接并发送 hello 事件

#### Scenario: WebSocket Origin 不匹配

- **WHEN** 客户端连接 /ws 时 Origin 的 host 与 Host 不同
- **THEN** 服务以状态码 1008 关闭连接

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

### Requirement: 静态资源与 SPA 回退

AACPC 服务 SHALL 在根路径提供构建后的 Web 静态资源。对不是 /api/ 且不是 /ws 的 GET 请求，服务 SHALL 优先返回对应静态文件，找不到时回退到 index.html 以支持前端路由。对未知 /api/ 或 /ws 路径，服务 SHALL 返回 JSON 格式的 404；Web 资源尚未构建时，非 API 的 GET 请求 SHALL 返回 404 并说明需要先构建 Web 应用。

#### Scenario: 前端路由回退

- **WHEN** 浏览器直接访问 /settings 等前端路由
- **THEN** 服务返回 index.html

#### Scenario: 未知 API 路径

- **WHEN** 客户端请求不存在的 /api/ 路径
- **THEN** 服务返回 404 且响应体为 JSON

#### Scenario: Web 尚未构建

- **WHEN** 构建产物不存在且浏览器请求非 API 页面
- **THEN** 服务返回 404 并提示先运行构建命令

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

### Requirement: 定时任务 REST 与事件接口

AACPC 服务 SHALL 提供 GET /api/schedules、POST /api/schedules、GET /api/schedules/:id、PATCH /api/schedules/:id、DELETE /api/schedules/:id 与 POST /api/schedules/:id/run 接口。列表 SHALL 返回任务视图（含下一次触发、状态、目标、权限、上次投递与错误）；创建与更新输入非法时 SHALL 返回 400 与稳定错误码；任务不存在 SHALL 返回 404；expectedUpdatedAt 冲突 SHALL 返回 409 schedule_conflict。任务变化 SHALL 通过 WebSocket 广播 schedule.changed 事件。归档或删除被 active 任务引用的会话 SHALL 返回 409 schedule_conflict 与任务列表。

#### Scenario: 创建与列出任务

- **WHEN** 已认证客户端提交合法任务
- **THEN** 服务返回任务视图并广播 schedule.changed
- **AND** GET /api/schedules 返回该任务

#### Scenario: 更新与冲突

- **WHEN** 客户端以过期 expectedUpdatedAt 更新任务
- **THEN** 服务返回 409 schedule_conflict 且任务保持不变

#### Scenario: 立即执行

- **WHEN** 客户端对任务调用 run 且任务可执行
- **THEN** 服务立即投递并返回更新后的任务视图
- **WHEN** 任务正在执行
- **THEN** 服务返回 admitted=false

#### Scenario: 保护的会话

- **WHEN** 客户端归档或删除被 active 任务引用的会话
- **THEN** 服务返回 409 schedule_conflict 与引用任务列表
- **AND** 会话保持不变

#### Scenario: 事件广播

- **WHEN** 任务被创建、更新、删除或投递推进
- **THEN** 服务向所有 WebSocket 客户端广播 schedule.changed

### Requirement: Agent 认证 API 与事件

AACPC 服务端 SHALL 在 `POST /api/sessions` 因 agent 需要认证而失败时返回 HTTP 401，响应体包含 `code` 为 `auth_required`、`agentId`、`message` 与 `authMethods`。服务端 SHALL 在 WebSocket 上广播 `agent.auth` 事件（包含 `agentId`、`methods`、可选 `authUrl`、`provider` 与 `required`）以及会话级 `session.auth` 事件（包含 `sessionId`、`methods` 与可选 `authUrl`、`provider`）。`POST /api/agents/:id/authenticate` SHALL 调用 agent 的 ACP authenticate 并在失败时返回可读错误。

#### Scenario: 新建会话返回认证要求
- **WHEN** 客户端向需要认证的 agent 发送 `POST /api/sessions`
- **THEN** 服务端返回 401 且响应体 `code` 为 `auth_required` 并携带 `authMethods`
- **AND** WebSocket 客户端收到对应 `agent.auth` 事件

#### Scenario: 转发认证 URL
- **WHEN** agent 在认证过程中发送认证 URL 通知
- **THEN** 服务端通过 WebSocket 广播包含 `authUrl` 的事件

#### Scenario: 认证接口
- **WHEN** 客户端向 `/api/agents/:id/authenticate` 提交有效的 `methodId` 且 agent 认证成功
- **THEN** 服务端返回成功结果并包含该 agent 最新的 `authMethods`
- **AND** 认证失败时返回非 2xx 与可读的 `message`

#### Scenario: 会话认证接口
- **WHEN** 客户端向 `/api/sessions/:id/auth` 提交有效的 `methodId` 且 agent 认证成功
- **THEN** 服务端返回更新后的会话元数据
- **AND** 服务端发送清空该会话认证方式的 `session.auth` 事件
