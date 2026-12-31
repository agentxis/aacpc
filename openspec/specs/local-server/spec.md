# local-server Specification

## Purpose
AACPC CLI 启动一个仅服务本机浏览器和本地客户端的 HTTP/WebSocket 服务，对外提供 REST API、实时事件流与静态 Web 应用，并通过每次启动生成的访问令牌保护非健康检查请求。本能力定义 CLI 启动参数、本地认证边界、核心 API 和静态资源回退的行为。

## Requirements

### Requirement: CLI 启动参数与生命周期

AACPC CLI SHALL 支持 --port（默认 7317，0 表示随机端口）、--host（默认 127.0.0.1）、--data-dir、--token、--public-url、--trusted-host、--tls-cert、--tls-key、--no-open、--verbose、--version 与 --help。--trusted-host SHALL 可重复指定；--tls-cert 与 --tls-key SHALL 必须同时提供，缺失或证书/私钥无效时 SHALL 以非零状态退出且不回退到 HTTP。传入非法端口、非法 --public-url（非 http/https、带路径前缀或凭据）或非法 --trusted-host 条目时 CLI SHALL 以非零状态退出并输出错误。启动后 SHALL 打印包含访问 token 的本地 URL（默认 http，启用 TLS 时为 https）与数据目录；配置 --public-url 时 SHALL 额外打印带 token 的公告 URL，并优先用它作为 --public-url 拼出的自动打开地址。除非指定 --no-open、设置 AACPC_NO_OPEN 或 NODE_ENV 为 test，CLI SHALL 尝试打开默认浏览器。收到 SIGINT 或 SIGTERM 时 CLI SHALL 优雅关闭服务并退出。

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

#### Scenario: 公告公开地址

- **WHEN** 用户传入 --public-url https://app.example:8443/
- **THEN** 启动输出包含带 token 的本地 URL 与带 token 的 https://app.example:8443/?token=... 公告地址
- **AND** 公告地址不改变 Host 信任范围

#### Scenario: 拒绝非法远程访问参数

- **WHEN** 用户传入带路径前缀的 --public-url、非法 --trusted-host 条目或只提供 --tls-cert 与 --tls-key 之一
- **THEN** CLI 输出错误并以非零状态退出

#### Scenario: 禁止自动打开浏览器

- **WHEN** 用户传入 --no-open 或设置 AACPC_NO_OPEN
- **THEN** CLI 不尝试打开浏览器且服务仍正常启动

#### Scenario: 优雅关闭

- **WHEN** 进程收到 SIGINT 或 SIGTERM
- **THEN** 系统关闭服务、清理子进程并退出

### Requirement: 本地认证与 WebSocket 校验

AACPC SHALL 默认只监听 loopback 地址；当用户显式指定其他 host 时按该地址监听。除 /api/health 外，所有 /api/ 请求 SHALL 接受有效会话 Cookie 或与本次启动 token 一致的 X-AACPC-Token 请求头，否则返回 401。WebSocket 连接 /ws SHALL 接受有效会话 Cookie 或与本次启动 token 一致的查询参数 token，否则以 1008 关闭连接；请求带有 Origin 头时 SHALL 满足浏览器信任栅栏的同源要求。页面 GET/HEAD 请求（除 /assets/ 静态资源）SHALL 要求有效会话 Cookie，否则返回 401 文本提示重新打开启动 URL。所有请求 SHALL 先通过浏览器信任栅栏。

#### Scenario: 健康检查无需令牌

- **WHEN** 未携带访问令牌请求 /api/health 且 Host 受信任
- **THEN** 服务返回成功响应

#### Scenario: API 缺少或使用错误令牌

- **WHEN** 请求 /api/bootstrap 时既没有有效会话 Cookie 也没有匹配的访问令牌
- **THEN** 服务返回 401

#### Scenario: API 使用会话 Cookie

- **WHEN** 请求 /api/bootstrap 时携带有效会话 Cookie
- **THEN** 服务返回成功响应

#### Scenario: API 使用请求头令牌

- **WHEN** 请求 /api/bootstrap 时携带与启动 token 一致的 X-AACPC-Token 请求头
- **THEN** 服务返回成功响应

#### Scenario: WebSocket 认证成功

- **WHEN** 客户端携带正确 token 查询参数或有效会话 Cookie 连接 /ws 且 Origin 与 Host 相同
- **THEN** 服务建立 WebSocket 连接并发送 hello 事件

#### Scenario: WebSocket Origin 不匹配

- **WHEN** 客户端连接 /ws 时 Origin 的 authority 与 Host 不同
- **THEN** 服务拒绝连接（WebSocket 状态码 1008 或 HTTP 403）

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

### Requirement: 远程访问会话 Cookie 与浏览器信任栅栏

AACPC SHALL 在数据目录持久化会话 Cookie 签名密钥；通过 GET /?token=... 校验启动 token 后 SHALL 返回 303、Set-Cookie 与 Location ./，签发绑定当前 authority 与监听协议、有效期 30 天的 HttpOnly / SameSite=Strict / Path=/ 签名会话 Cookie（监听器启用 TLS 时附加 Secure）。签名密钥跨重启复用，未过期 Cookie 在重启后仍 SHALL 有效。浏览器信任栅栏 SHALL 对所有 HTTP 与 WebSocket 请求校验 Host 为回环地址、监听绑定地址或 --trusted-host 声明的 authority；请求带 Origin 时 SHALL 要求其为同一 http(s) authority；`sec-fetch-site: cross-site` SHALL 一律拒绝。栅栏拒绝 SHALL 返回 403。带路径前缀的 --public-url SHALL 被拒绝。

#### Scenario: 启动令牌换取 Cookie

- **WHEN** 客户端以 GET 请求 /?token=<正确启动 token>
- **THEN** 服务返回 303、Location 为 ./，并设置绑定当前 authority 的签名会话 Cookie
- **AND** 后续携带该 Cookie 的页面与 API 请求成功

#### Scenario: 无效启动令牌

- **WHEN** 客户端以错误的 token 请求 /?token=bad 且没有有效会话 Cookie
- **THEN** 服务返回 401 文本且不设置 Cookie

#### Scenario: 未认证访问页面

- **WHEN** 未携带会话 Cookie 请求 / 或 /settings
- **THEN** 服务返回 401 文本并提示重新打开启动 URL

#### Scenario: Cookie 绑定 authority

- **WHEN** 将某个 authority 签发的 Cookie 用于不同 Host 或不同监听协议
- **THEN** 服务拒绝认证

#### Scenario: 重启后 Cookie 仍有效

- **WHEN** 使用同一数据目录重启服务且 Host 不变
- **THEN** 旧的有效会话 Cookie 仍可认证

#### Scenario: 受信任 Host 与 Origin

- **WHEN** 请求的 Host 为 --trusted-host 声明的 authority 且 Origin 与其同源
- **THEN** 服务通过信任栅栏并进入认证检查

#### Scenario: 拒绝不受信任 Host

- **WHEN** 请求的 Host 为回环、绑定地址与 --trusted-host 之外的 authority
- **THEN** 服务返回 403 且不处理认证

#### Scenario: 拒绝跨站请求

- **WHEN** 请求携带 sec-fetch-site: cross-site 或 Origin 与 Host 不同源
- **THEN** 服务返回 403

### Requirement: 原生 TLS 监听

AACPC CLI SHALL 支持同时传入 --tls-cert 与 --tls-key 时以 HTTPS 监听，使用给定证书链与私钥；缺一、文件不可读或证书私钥不匹配时 SHALL 启动失败且不回退 HTTP。TLS 监听下打印的本地 URL、Cookie Secure 属性、Cookie audience 与信任栅栏协议 SHALL 使用 https。

#### Scenario: 启用 TLS

- **WHEN** 用户同时传入有效的 --tls-cert 与 --tls-key
- **THEN** 服务以 HTTPS 监听并打印 https 本地 URL

#### Scenario: 无效 TLS 配置

- **WHEN** TLS 证书缺失、不可读或与私钥不匹配
- **THEN** 服务启动失败且不监听明文 HTTP

### Requirement: 远程访问管理 API 与设备会话

AACPC 服务端 SHALL 在 `<data-dir>/remote-access.json` 持久化浏览器登录会话并让签名 Cookie 携带会话 ID；Cookie 校验 SHALL 拒绝已过期、已吊销或不存在的会话。`GET /api/remote-access`（需认证）SHALL 返回公告访问地址的 `url`、`availability`（`available` / `unreachable-host` / `untrusted-host`）、`loginUrlAllowed`、`http`，在地址受信任时返回带启动令牌的 `loginUrl`，并返回设备列表（每项含 `id`、`name`、`kind`、`createdAt`、`lastSeenAt`、`expiresAt`、`online`、`current`）与 `currentSessionId`。设备列表 SHALL 将当前会话置顶，其余按创建时间从新到旧排序；`online` 表示该会话有活跃 WebSocket 连接。`DELETE /api/remote-access/sessions/:id` SHALL 吊销指定会话并关闭其全部 WebSocket 连接，会话不存在时返回 404。根路径令牌交换在已有有效 Cookie 会话时 SHALL 续期同一会话，否则创建 `kind` 为 `link` 的新会话。

#### Scenario: 查看远程访问状态
- **WHEN** 已认证客户端请求 `GET /api/remote-access`
- **THEN** 响应包含部署信息、当前会话 ID 与按当前优先排序的设备列表

#### Scenario: 可信地址返回登录链接
- **WHEN** 公告地址为受信任的非回环地址
- **THEN** `availability` 为 `available` 且响应包含带启动令牌的 `loginUrl`

#### Scenario: 回环地址标记为不可达
- **WHEN** 公告地址主机为回环地址
- **THEN** `availability` 为 `unreachable-host`，`loginUrlAllowed` 为 true，响应仍包含登录链接

#### Scenario: 未受信任地址不返回凭据
- **WHEN** 公告地址主机不在信任栅栏允许范围
- **THEN** `availability` 为 `untrusted-host`，`loginUrlAllowed` 为 false 且不返回带令牌的链接

#### Scenario: 新会话排次
- **WHEN** 一个浏览器通过链接登录后设备列表被读取
- **THEN** 该会话出现在列表中且标记为 `current`，`kind` 为 `link`

#### Scenario: 退出其他设备
- **WHEN** 已认证客户端对非当前会话调用 `DELETE /api/remote-access/sessions/:id`
- **THEN** 该会话被移除、其 WebSocket 被关闭且后续使用该 Cookie 的请求返回 401

### Requirement: 一次性二维码登录邀请

AACPC 服务端 SHALL 提供 `POST /api/remote-access/invites`、`GET /api/remote-access/invites/:id` 与 `DELETE /api/remote-access/invites/:id`（均需认证）。创建邀请 SHALL 仅在部署地址 `availability` 为 `available` 时成功，否则返回 409 `unavailable`；成功时返回 `id`、`url`（形如 `<base>/login#code=<一次性凭据>`）、`lifetimeMs`（默认 120000）与 `expiresAt`。邀请 SHALL 仅保存在内存中，凭据只保存摘要；同一时间只有最新邀请有效，创建新邀请 SHALL 把旧的待处理邀请标记为 `replaced`。状态查询 SHALL 返回 `pending` / `used` / `expired` / `cancelled` / `replaced` 与剩余秒数；取消待处理邀请 SHALL 使其变为 `cancelled`。

#### Scenario: 生成二维码邀请
- **WHEN** 已认证客户端在可用部署地址下调用 `POST /api/remote-access/invites`
- **THEN** 返回包含 `#code=` 的一次性登录 URL 与 120 秒有效期
- **AND** 状态查询返回 `pending`

#### Scenario: 新邀请替换旧邀请
- **WHEN** 在已有待处理邀请时再次创建邀请
- **THEN** 新邀请为 `pending`，旧邀请状态变为 `replaced` 且其凭据不能兑换

#### Scenario: 取消邀请
- **WHEN** 已认证客户端对 `pending` 邀请调用 `DELETE /api/remote-access/invites/:id`
- **THEN** 邀请状态变为 `cancelled` 且其凭据不能兑换

#### Scenario: 邀请过期
- **WHEN** 邀请超过 `lifetimeMs` 后查询或兑换
- **THEN** 状态为 `expired` 且兑换失败

#### Scenario: 地址不可用时不生成二维码
- **WHEN** 部署地址为 `unreachable-host` 或 `untrusted-host` 时调用创建邀请
- **THEN** 服务端返回 409 且 `code` 为 `unavailable`

### Requirement: 匿名登录页与二维码兑换

AACPC 服务端 SHALL 在 `GET /login` 提供匿名自包含登录页（中英双语），页面 SHALL 读取 URL 片段 `code` 并使用 `POST /api/remote-access/exchange` 兑换会话 Cookie，成功后跳转 `/`；页面 SHALL 也提供令牌或完整登录链接输入框并导航到 `/?token=`。`POST /api/remote-access/exchange` SHALL 在信任栅栏之后匿名可用，请求体包含一次性 `code`；兑换成功 SHALL 标记邀请为 `used`、创建 `kind` 为 `qr` 的设备会话并返回设置 Cookie 的 200 响应；非法、过期、已使用、已取消或被替换的邀请 SHALL 返回 401 或 410 与稳定错误码，且不得签发 Cookie。`/login` 与兑换接口 SHALL 仍校验 Host、Origin 与 `sec-fetch-site`。

#### Scenario: 二维码兑换成功
- **WHEN** 匿名客户端向 `POST /api/remote-access/exchange` 提交有效的待处理 `code`
- **THEN** 响应为 200 并设置绑定当前 authority 的签名会话 Cookie
- **AND** 邀请状态变为 `used`，设备列表出现一个 `kind` 为 `qr` 的会话

#### Scenario: 一次性凭据不可重放
- **WHEN** 再次提交已兑换的 `code`
- **THEN** 服务端拒绝并返回 `used_invite`，不设置 Cookie

#### Scenario: 登录页访问
- **WHEN** 匿名客户端以受信任 Host 请求 `GET /login`
- **THEN** 服务端返回 200 HTML 登录页
- **AND** 未受信任 Host 仍返回 403

#### Scenario: 手动粘贴令牌
- **WHEN** 用户粘贴令牌或带 `?token=` 的完整链接提交登录页表单
- **THEN** 浏览器跳转到带提取令牌的 `/?token=...` URL 完成现有登录交换
