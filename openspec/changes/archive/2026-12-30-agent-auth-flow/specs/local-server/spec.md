## ADDED Requirements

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
