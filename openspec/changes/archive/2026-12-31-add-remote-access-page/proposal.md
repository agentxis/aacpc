## Why

AACPC 已经支持类似 `dsh web` 的远程访问（启动令牌换签名 Cookie、Host/Origin 信任栅栏、公开地址与 TLS），但缺少与 `dsh web` 对应的远程访问管理页面：用户无法在界面中复制登录链接、生成一次性二维码在其他设备登录，也无法查看已登录设备并远程退出。新增这些能力需要持久化浏览器会话记录，并提供相应的管理与匿名交换 API。

## What Changes

- 持久化浏览器登录会话：签名 Cookie 携带会话 ID，数据目录新增 `remote-access.json` 保存设备名称、登录方式（链接/二维码）、创建与最近活跃时间、过期时间；Cookie 校验会检查会话仍有效且未退出。
- 新增管理 API：`GET /api/remote-access` 返回访问地址可用性、登录链接（在受信任时含令牌）、当前会话与设备列表（含在线状态）；`DELETE /api/remote-access/sessions/:id` 退出指定设备并关闭其 WebSocket；`POST/GET/DELETE /api/remote-access/invites*` 创建、查询、取消一次性二维码登录邀请。
- 新增匿名登录页 `/login` 与匿名兑换接口 `POST /api/remote-access/exchange`：二维码登录 URL 使用 `#code=` 片段（不进入服务器日志），登录页读取片段后 POST 兑换一次性会话 Cookie，或支持手动粘贴令牌/登录链接；`/login` 与兑换接口仍经过 Host/Origin 信任栅栏。
- Web 新增侧边栏「远程访问」页面（`/remote-access`）：访问地址卡片（复制登录链接、凭据与 HTTP 提示）、二维码登录卡片（生成/重新生成/取消、倒计时与状态、凭据提示）、设备管理卡片（当前设备置顶、在线/离线、最近登录、退出其他设备并二次确认、重新加载），支持六种界面语言。
- 登录链接与二维码仅在访问地址可信时包含凭据；回环地址可用链接但不提供二维码，未受信任地址只显示不带凭据的地址。
- 补充单元/集成/E2E 测试、文档与 OpenSpec 规格。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `local-server`: 增加远程访问管理 API、二维码邀请与匿名兑换、匿名登录页、会话校验与吊销、WebSocket 在线状态。
- `local-data`: 数据目录增加 `remote-access.json` 会话记录文件及其原子写入/损坏处理。
- `web-client`: 增加远程访问管理页面、二维码登录交互与设备管理 UI。

## Impact

- `packages/aacpc`：`remote-access.ts` 重构为会话存储/邀请/部署状态服务；`server.ts` 增加 API、`/login` 页面与认证校验调整。
- `packages/protocol`：新增远程访问状态、设备与邀请类型。
- `packages/web`：新增 `qrcode.react` 依赖、`/remote-access` 路由与页面、侧边栏入口、六语言文案。
- 现有 Cookie 格式升级为携带会话 ID（功能尚未发布，不保留旧 Cookie 兼容）；API/WS Token 认证与本地流程不变。
