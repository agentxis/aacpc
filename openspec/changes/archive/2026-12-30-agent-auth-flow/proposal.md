## Why

部分 ACP agent（例如 `codebuddy-code --acp`）要求先完成登录才能执行 `session/new` 或 `session/prompt`。ACP 已经定义 `initialize.authMethods` 与 `authenticate`，但 AACPC 目前只保存认证方式，从未把它们送达界面；认证 URL 通知也只留在内存，且未登录时新建会话直接失败，用户只能绕过 ACP 在终端手动登录。

## What Changes

- 在 core 中识别 ACP 认证要求错误（`-32000` / `data.category=auth`），并以 Agent 级认证事件暴露 `authMethods`。
- 将 ACP agent 发出的认证 URL 通知（如 `_codebuddy.ai/authUrl`）以事件形式推送到 Web 客户端，而不是只保存在连接实例中。
- 为 Agent 级认证增加结构化 API 错误与 WebSocket 事件；新建会话遇到认证要求时返回 401 `auth_required` 与认证方式。
- 在 Web 的新建会话页、Agent 页和会话页展示认证方式与登录链接；调用 ACP `authenticate`，登录完成后自动重试原先的新建会话或提示重试 prompt。
- 补充认证流程的单元/集成测试与文档。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `acp-runtime`: 增加 ACP 认证要求错误识别、认证 URL 捕获与转发、认证后会话重试语义。
- `agent-registry`: 扩展 Agent 启动与认证契约，增加 Agent 级认证事件与认证要求错误。
- `local-server`: 增加 `auth_required` API 错误体、Agent 认证事件广播与认证接口行为。
- `web-client`: 增加 Agent/会话级认证卡片、登录链接展示与认证后自动重试。

## Impact

- `@aacpc/core`: `AcpConnection` 通知回调、`AgentManager` 认证状态与错误类型。
- `@aacpc/protocol`: 新增 `agent.auth` 事件、扩展 `session.auth` 与认证错误响应类型。
- `aacpc` 服务端: `/api/sessions`、`/api/agents/:id/authenticate`、`/api/sessions/:id/auth` 与 WebSocket 事件。
- `@aacpc/web`: 新建会话页、Agent 页、会话页认证 UI。
- 公开 API 无破坏性变更；仅新增事件与错误码。
