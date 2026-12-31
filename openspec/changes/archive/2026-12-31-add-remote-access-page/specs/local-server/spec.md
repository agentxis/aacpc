## ADDED Requirements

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
