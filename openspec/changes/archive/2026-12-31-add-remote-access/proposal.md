## Why

AACPC 默认只监听 127.0.0.1，访问令牌写在启动 URL 中并由前端存进 localStorage。把服务放到反向代理后对外提供远程访问时，缺少类似 `dsh web` 的部署能力：无法声明对外公网地址，无法按 Host/Origin 校验浏览器来源，浏览器每次都要依赖地址栏里的 token，且没有由启动令牌换取的长期会话 Cookie 或原生 TLS 监听。直接暴露端口时也缺少 DNS rebinding 与跨站请求防护。

## What Changes

- 启动令牌换取持久签名会话 Cookie：访问 `GET /?token=...` 校验启动令牌后写入 30 天 HttpOnly / SameSite=Strict Cookie 并 303 跳转到干净 URL；签名密钥持久化在数据目录，重启后有效 Cookie 仍可使用。页面与静态 HTML 路由需要会话 Cookie，未认证返回 401。
- API 与 WebSocket 支持 Cookie 认证，同时保留现有 `X-AACPC-Token` 请求头（API）与 `?token=` 查询参数（WebSocket）以兼容脚本与本地开发。
- 浏览器信任栅栏：所有请求校验 Host 必须为 loopback、监听绑定地址或 `--trusted-host` 声明的 authority；Origin 若存在必须同源；拒绝 `sec-fetch-site: cross-site`。
- 新增 CLI 选项：`--public-url <url>`（声明打印/打开的对外地址，只用于公告）、`--trusted-host <authority>`（可重复，声明受信任浏览器 authority）、`--tls-cert <file>` / `--tls-key <file>`（原生 HTTPS 监听）。
- Web 客户端不再强依赖 localStorage 中的 token：存在 token 时继续携带头部/查询参数，否则依赖同源 Cookie；未认证时显示重新登录提示。
- 更新文档与测试；为 WDC 部署准备 `--public-url` / `--trusted-host` 参数。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `local-server`: 增加启动令牌换取会话 Cookie、Cookie/Token 双认证、Host/Origin 信任栅栏、`--public-url`、`--trusted-host` 与 TLS 监听参数。
- `web-client`: 浏览器令牌处理改为同时支持会话 Cookie，不再要求本地存储必须有令牌。
- `local-data`: 数据目录增加持久化会话 Cookie 签名密钥 `auth-secret`。

## Impact

- `packages/aacpc` 服务端与 CLI：新增远程访问认证与信任栅栏模块，调整 onRequest 认证流程与 WebSocket 校验。
- `packages/web`：token/api/ws/app-shell 适配 Cookie 会话认证。
- 现有本地流程与 `X-AACPC-Token` API 客户端保持兼容；未认证页面从返回应用 HTML 改为返回 401 文本（与 `dsh web` 一致）。
- 远程访问必须显式传入 `--trusted-host`，WDC 部署需要同步追加 `--public-url` 与 `--trusted-host`。
