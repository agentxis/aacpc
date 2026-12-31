## Context

当前远程访问只签发无状态签名 Cookie 并支持 `--public-url` / `--trusted-host` / TLS。`dsh web` 的设置中提供「远程连接」页面：显示访问地址与可复制登录链接、生成一次性二维码登录、列出设备并允许退出其他设备（以及配对申请）。AACPC 需要提供对应的远程访问管理页面与后端能力，同时保持单用户、本机回环架构的简洁性。

## Goals / Non-Goals

**Goals:**
- 在 AACPC Web 中提供「远程访问」页面：复制登录链接、二维码登录、设备列表与远程退出。
- 二维码使用一次性邀请码与 `#code=` 片段，不把凭据放进服务器访问日志；扫码后匿名登录页兑换会话 Cookie。
- 会话可列出、追踪最近活跃与在线状态，并可吊销（退出登录）。
- 访问地址可用性提示与 `dsh web` 对齐：回环地址可复制链接但不提供二维码；未受信任地址不返回凭据。
- 六语言 UI、完整测试与文档。

**Non-Goals:**
- 不实现 `dsh web` 的设备配对申请/审批流（anonymous pairing request + owner approve），AACPC 使用启动令牌链接、二维码一次性邀请与 Cookie 会话完成登录。
- 不实现设备指纹/浏览器配置识别（Device Hub 的 IndexedDB 识别），设备以 UA 推导的浏览器与平台名称标识。
- 不实现远程退登的离线设备队列：会话记录即凭据本身，吊销后立即失效并移除。
- 不改变 ACP agent 认证、定时任务等其他能力。

## Decisions

### 决策 1：签名 Cookie 携带会话 ID，会话持久化在 `remote-access.json`

`SessionAuth` 升级为签发 `v1` 载荷 `{ version, sessionId, authority, issuedAt, expiresAt }` 的 Cookie；`RemoteSessionStore` 以 0600 原子写入 `<data-dir>/remote-access.json`，记录 `{ id, name, kind: "link"|"qr", userAgent, authority, createdAt, lastSeenAt, expiresAt }`。Cookie 校验通过后必须能在 store 中找到未过期、未吊销的会话。每次通过 Cookie 认证触达 `lastSeenAt`（内存实时更新，最多每 30 秒落盘一次；关闭时 flush）。根路径令牌交换若已有有效 Cookie 会话则续期同一会话，否则创建新的 `link` 会话；二维码兑换创建新的 `qr` 会话。设备名称由 User-Agent 简单解析为「浏览器 · 平台」（如 `Chrome · macOS`），解析失败显示本地化「未知设备」。

### 决策 2：一次性二维码邀请保存在内存，120 秒有效，新旧替换

`RemoteAccessService` 在内存维护邀请表（不落盘，重启即失效）：`POST /api/remote-access/invites` 生成 256 位随机 `code`，仅保存 SHA-256 摘要与展示元数据；同一时刻只有最新邀请有效，创建新邀请会把之前的 `pending` 邀请标记为 `replaced`。邀请 URL 为 `<advertised-base>/login#code=<code>`，片段不发送到服务器。`GET /api/remote-access/invites/:id` 返回 `pending|used|expired|cancelled|replaced` 与剩余秒数；`DELETE` 取消当前邀请。只有访问地址可用性为 `available` 时允许创建邀请，否则返回 409 `unavailable`。

### 决策 3：匿名登录页与一次性兑换接口

`GET /login` 返回自包含 HTML（无外部资源，中英双语），允许匿名访问。页面读取 `location.hash` 中的 `code`，立即用 `history.replaceState` 清除片段，然后 `POST /api/remote-access/exchange`。服务端在信任栅栏之后处理该匿名接口：按 SHA-256 查找邀请，校验仍为 `pending` 且未过期，标记 `used`，创建 `qr` 会话并写入 Cookie；成功返回 200，失败返回 401/410 与稳定错误码（`invalid_invite` / `expired_invite` / `used_invite` / `cancelled_invite` / `replaced_invite`）。页面同时提供令牌/登录链接输入框，提交后跳转 `/?token=...` 复用现有根路径交换。`/login` 与兑换接口仍通过 Host/Origin/`sec-fetch-site` 栅栏。

### 决策 4：部署可用性决定链接凭据与二维码入口

`GET /api/remote-access` 基于公告地址（`--public-url` 或本地监听 URL，不含 token）计算 `deployment`：
- `url`：规范化根地址；`http` 标记是否明文。
- `availability`：地址主机为回环 → `unreachable-host`；否则若不被 Host 信任栅栏接受 → `untrusted-host`；否则 `available`。
- `loginUrlAllowed`：地址被信任（非 `untrusted-host`）时为 true，响应可包含带启动令牌的 `loginUrl`；否则只返回干净地址。
前端在 `untrusted-host` 时提示加入 `--trusted-host`；`unreachable-host` 时提示改用局域网/VPN/公网地址；二维码卡片仅在 `available` 时显示。

### 决策 5：WebSocket 在线状态与退出登录

服务端为每个 WebSocket 连接记录其 Cookie 会话 ID，按会话统计在线连接数，`GET /api/remote-access` 的 `sessions[].online` 由此得出，`current` 由当前请求 Cookie 会话 ID 得出。`DELETE /api/remote-access/sessions/:id` 删除会话记录并关闭该会话的所有 WebSocket（1008），返回关闭数量；列表按当前设备优先、其余按创建时间倒序排列。管理页每 2 秒轮询状态（二维码 pending 时 1 秒轮询状态），退出其他设备前弹出确认对话框。

### 决策 6：二维码渲染使用 `qrcode.react`

前端添加 `qrcode.react` 依赖生成 SVG 二维码（与 `dsh web` 一致）；二维码包裹白底以保证暗色主题可扫描。复制链接复用 `@aacpc/components` 的 `copyText`（Clipboard API + execCommand 回退），从 components 入口导出。

## Risks / Trade-offs

- [会话文件保存设备名称与 UA，属于本地元数据] → 文件权限 0600、仅保存在本机且不返回原始 UA；文档说明。
- [邀请码在内存中，重启后二维码失效] → 与 `dsh web` 一致；页面提示重新生成。
- [Cookie 格式升级使旧 Cookie 失效] → 功能尚未发布（PR #40 未合并），无需兼容；启动后旧 Cookie 会返回 401 并显示重新登录提示。
- [二维码 URL 在扫码浏览器历史/预览器可能被提前访问] → 一次性、120 秒有效、仅管理员可生成；文档提示不要分享。
- [未实现配对审批] → 管理页覆盖链接、二维码与设备退出；配对申请作为后续需求，不在本次假装实现。
- [轮询增加少量本地请求] → 仅页面打开时每 2 秒一次；退出页面即停止。
