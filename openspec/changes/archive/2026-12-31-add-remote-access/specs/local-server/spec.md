## MODIFIED Requirements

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

## ADDED Requirements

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
