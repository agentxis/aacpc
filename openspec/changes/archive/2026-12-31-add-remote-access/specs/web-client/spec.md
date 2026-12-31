## MODIFIED Requirements

### Requirement: 浏览器令牌处理

浏览器客户端 SHALL 在页面加载时兼容读取 URL 查询参数 ?token=（若存在则保存到本地存储并从地址栏移除）。后续 API 请求 SHALL 在本地存储存在令牌时于 X-AACPC-Token 请求头中携带令牌，并始终使用同源 Cookie；本地存储没有令牌但存在有效会话 Cookie 时 API 请求 SHALL 成功。WebSocket 连接 SHALL 在本地存在令牌时使用 token 查询参数，否则依赖同源 Cookie；服务端以未授权状态（1008）关闭连接后客户端 SHALL 停止自动重连。API 返回 401 且无法认证时，界面 SHALL 显示重新打开启动 URL 的提示，而不是要求必须存在 localStorage 令牌。

#### Scenario: 首次带令牌访问

- **WHEN** 浏览器打开服务打印的带 ?token= 的 URL
- **THEN** 服务端换取会话 Cookie 后浏览器可继续访问 API 与 WebSocket
- **AND** 若页面仍从 URL 读取到 token，则保存到本地存储并移除地址栏 token 参数

#### Scenario: 刷新页面后保留令牌

- **WHEN** 用户刷新已获得会话 Cookie 的页面且本地存储没有令牌
- **THEN** 客户端凭同源 Cookie 继续访问 API 与 WebSocket

#### Scenario: 缺少令牌

- **WHEN** 浏览器既没有本地令牌也没有有效会话 Cookie
- **THEN** 服务端返回 401，界面显示重新打开启动 URL 的提示

#### Scenario: 未授权 WebSocket 停止重连

- **WHEN** WebSocket 收到 1008 未授权关闭
- **THEN** 客户端停止自动重连直到页面重新加载
