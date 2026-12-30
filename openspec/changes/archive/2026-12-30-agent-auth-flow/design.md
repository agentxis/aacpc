## Context

当前 ACP 连接在 initialize 时记录 `authMethods`，但该信息只存在于连接实例中；`AgentManager.start/authenticate` 虽已暴露，Web 只在测试 Agent 的 toast 中展示认证方式。ACP 的 `session/new` 在未认证时返回 `-32000`（data.category=auth），aacpc 直接把它当成普通创建失败，且会话内认证卡片依赖从未发出的 `session.auth` 事件。认证 URL 由 agent 以自定义通知（例如 `_codebuddy.ai/authUrl`）发送，连接实例只是把它存进字段。

## Goals / Non-Goals

**Goals:**
- 把 ACP 认证要求变成 Agent 级可观察状态：认证方式、认证 URL、是否仍被要求。
- 让 Web 能在新建会话失败后直接完成登录并自动重试。
- 保持对已有会话 prompt 认证要求与会话级认证卡片的兼容。

**Non-Goals:**
- 不改内置 registry agent 的启动参数（如 codebuddy-code 需要 `--acp`）。
- 不为每种 ACP 登录方式实现专门 UI（例如微信二维码渲染），只展示 agent 提供的 URL 与认证方式。
- 不持久化登录凭据；凭据由 agent 自己管理。

## Decisions

### 决策 1：认证要求通过 ACP 请求错误识别

使用 `@agentclientprotocol/sdk` 的 `RequestError` 判断：错误码 `-32000` 且 data.category 为 `auth`，或消息明确为 Authentication required。识别逻辑放在 core 的连接/管理器层，服务端与前端只消费结构化结果。这样对各 agent 的 ACP 错误表现兼容，也避免把普通会话失败误报成认证问题。

### 决策 2：Agent 级 `agent.auth` 事件承载认证方式与 URL

`session/new` 失败时尚未创建本地会话，无法挂在 session 事件上。因此在 core 发出 `agent.auth` 事件（包含 agent、methods、可选 authUrl/provider、required），服务端映射为 WebSocket `agent.auth` 事件；`session/prompt` 的认证要求仍发出 `session.auth` 与 `session.auth` WS 事件。认证 URL 通知通过 `AcpConnectionOptions.onAuthUrl` 回调上报，避免只有实例字段。

选择事件推送而不是 HTTP 轮询：认证 URL 是在阻塞的 `authenticate` 请求期间异步到达的，WebSocket 事件可以立即展示链接；HTTP 轮询会引入额外接口与延迟。

### 决策 3：`POST /api/sessions` 以 401 `auth_required` 返回认证方式

`AgentManager.newSession` 在捕获 ACP 认证错误时抛出携带 methods 的 `AgentAuthRequiredError`。服务端捕获该错误并返回 401 与 JSON body（code/authMethods/agentId/message），前端通过 `ApiError.body` 识别。这样普通 API 客户端也能准确区分认证失败与内部错误；同时 core 已发出 `agent.auth` 事件，其他已打开页面也能同步到认证要求。

### 决策 4：认证请求保持一次性调用，前端负责展示等待与失败

`authenticate` 仍按 ACP 语义等待 agent 登录完成。前端在 mutation pending 期间展示等待态；认证 URL 通过 WS 事件展示为可点击链接。认证成功后前端自动重试原先的新建会话（或提示用户重试 prompt），不在服务端缓存待重试操作。这样避免服务端保存用户意图，前端状态简单。

### 决策 5：会话级认证成功后清空认证卡片

`POST /api/sessions/:id/auth` 成功后在 WS 广播 `session.auth` 且 methods 为空，使会话页认证卡片消失；agent 级认证完成后由前端清除本地提示并重试。

## Risks / Trade-offs

- [认证请求可能长时间挂起] → 前端保持等待态并允许用户关闭/重载页面；认证 URL 已通过事件给出。未实现服务器端取消认证，接受该限制。
- [部分 agent 的登录方式不发送 URL 或自行打开浏览器] → 事件缺失时 UI 仍显示等待态，登录完成后按成功处理；只展示 agent 提供的 URL。
- [自定义通知方法名不统一] → 使用通配通知并按 `authUrl`/`url` 参数识别，兼容多个 agent 的命名。
- [测试依赖新增 mock 行为] → 在 core mock agent fixture 增加可选 `--auth` / `--auth-prompt` 模式，不影响现有测试。
