## Context

AACPC 服务默认监听 `127.0.0.1:7317`，启动时打印带 `?token=` 的 URL。当前实现由前端把 token 存入 localStorage，API 用 `X-AACPC-Token` 请求头、WebSocket 用 `?token=` 查询参数认证；静态资源与 index 页面匿名可取。`dsh web` 的远程访问形态则是：启动令牌只用于根路径交换，换取绑定 authority 的长期签名 HttpOnly Cookie；`--public-url` 只公告公开地址，`--trusted-host` 控制浏览器 Host/Origin 栅栏；另有原生 TLS 监听选项。

## Goals / Non-Goals

**Goals:**
- 远程访问时浏览器只需打开一次带 token 的 URL，之后 30 天内凭签名 Cookie 访问，重启 AACPC 不失效。
- 防护 DNS rebinding 与跨站请求：Host 必须受信任，Origin 同源，拒绝 `sec-fetch-site: cross-site`。
- 通过 `--public-url` 公告反代后的对外地址，通过 `--trusted-host` 接纳公网 authority。
- 可选原生 TLS 监听（`--tls-cert` / `--tls-key`）。
- 保持本地 token URL、API 脚本与开发流程兼容。

**Non-Goals:**
- 不支持 `--public-url` 挂载非根路径前缀（前端资源与路由仍以站点根为基准）。
- 不实现浏览器设备列表、远程退登、API `/connect` 等 dsh 的账号/设备管理能力。
- 不自动为反向代理改写 Cookie Path / Secure；反代部署时保持根路径并保留 Host。
- 不改变 ACP agent 认证（`auth_required`）机制。

## Decisions

### 决策 1：启动令牌换签名会话 Cookie，密钥持久化在数据目录

新增 `auth-secret`（32 字节随机数 base64url，0600）存放在数据目录，缺失时生成。Cookie 名由 authority 的 SHA-256 派生（`aacpc-auth-<base64url>`），Cookie 值 `v1.<base64url(payload)>.<hmac>`，payload 包含 version、authority、issuedAt、expiresAt；有效期固定 30 天，使用 HMAC-SHA256 签名并常量时间校验。Cookie 使用 `HttpOnly; SameSite=Strict; Path=/`，仅当监听器本身启用 TLS 时加 `Secure`。`authority` 在 HTTP 监听下为 `host:port`，HTTPS 监听下为 `https://host:port`（与 dsh 一致），从而 cookie 绑定浏览器 authority 与监听协议。持久密钥使重启后旧 Cookie 仍有效（与 dsh 行为一致），启动令牌仍按进程随机/由 `--token` 固定。

### 决策 2：根路径 token 交换与页面 Cookie 门槛

`GET /?token=<launch token>` 校验成功则写入新 Cookie 并 303 跳转 `./`（带 `Cache-Control: no-store` 与 `Referrer-Policy: no-referrer`）；令牌无效或非 GET 返回 401 文本；若已有有效 Cookie 且 URL 带 token（无论有效与否）则 303 跳转到干净 `./`。`GET/HEAD` 页面路径（除 `/assets/*` 静态资源与 API/WS）要求有效会话 Cookie，否则返回 401 文本 `AACPC authentication required; reopen the URL printed by aacpc.`。静态资源 `/assets/*` 匿名可取，与 dsh 的 index 认证 + 资源匿名模型一致。未认证页面不再返回 SPA HTML，避免裸端口暴露应用壳。

### 决策 3：API 与 WebSocket 同时接受 Cookie 与原有凭据

`/api/*`（除 `/api/health`）接受有效会话 Cookie 或 `X-AACPC-Token` 请求头匹配启动令牌；`/ws` 接受有效会话 Cookie 或 `?token=` 查询参数匹配。请求头/查询参数继续支持本地开发（Vite 代理场景）与脚本客户端，且 Cookie 有效时忽略陈旧请求头/查询参数。认证失败仍返回 401 JSON（API）或以 1008 关闭 WebSocket。

### 决策 4：浏览器 Host/Origin 信任栅栏对所有请求生效

仿照 `dsh-client-connection` 的请求信任：解析 `Host`，仅接受 loopback hostname（`localhost`、`[::1]`、`127.0.0.0/8`）、监听绑定 IP 字面量（端口不限），或 `--trusted-host` 声明的 authority；`--trusted-host` 条目为裸 `host[:port]`，带端口精确匹配，不带端口匹配任意端口，可重复指定并在启动时校验规范格式，非法条目直接启动失败。`sec-fetch-site: cross-site` 一律拒绝；`Origin` 头若存在，必须与 Host 在同一 authority（按 Origin 的 scheme 解析 Host）否则拒绝；`Origin` 为 `null` 或非 http(s) 同样拒绝。拒绝返回 403。该栅栏在凭据校验之前执行，覆盖 API、WebSocket 升级与匿名资源，用于抵御 DNS rebinding 和跨站请求；它不建立身份。反向代理必须保留浏览器的 Host（含端口），并用 `--trusted-host` 点名浏览器可见 authority。

### 决策 5：`--public-url` 只公告，`--trusted-host` 才授予信任

`--public-url` 接受 `http://` 或 `https://` 根地址，规范化为以 `/` 结尾，用于拼接带 token 的打印/自动打开 URL；仅支持根路径（拒绝带路径前缀的地址并给出明确错误），且绝不参与 Host 信任判定。`--tls-cert` 与 `--tls-key` 必须成对提供，启动前读取并通过 `tls.createSecureContext` 校验，任一失败直接启动失败，不回退 HTTP；启用 TLS 时打印 `https://` 本地地址，Cookie 加 `Secure`。

### 决策 6：Web 客户端去 localStorage 强制依赖

前端初始化仍捕获 URL 中的 `?token=`（以防某些开发/旧场景），但 API 请求不再在缺少 token 时直接失败：有本地 token 时附带 `X-AACPC-Token`，否则使用浏览器自动携带的同源 Cookie；WebSocket 始终尝试连接，有 token 时附带查询参数，否则凭 Cookie；收到 1008 未授权关闭后停止自动重连。去掉 AppShell 的“本地存储无 token 即拦截”分支，由 `/api/bootstrap` 的 401 驱动重连提示。

## Risks / Trade-offs

- [明文 HTTP 监听下 Cookie 无 Secure，远程暴露可被窃听] → 文档强调监听保持 loopback 并由 HTTPS 反代/TLS 监听保护；非 loopback 明文监听时日志警告。
- [cookie 固定 30 天且无退登接口] → 与 dsh 默认一致；可通过更换数据目录 secret 或清除浏览器 Cookie 失效；暂不实现设备退登。
- [旧版部署升级后外部 Host 若无 --trusted-host 会 403] → 文档与 WDC 部署同步追加 `--trusted-host`/`--public-url`，并在启动日志打印受信任 authority 提示。
- [`--public-url` 不支持路径前缀] → 明确校验报错，避免公告出无法加载资源的地址。
- [未知静态路径回退可能泄露 index] → 未认证页面请求在路由前即被 401 拦截；仅 `/assets/*` 匿名。
