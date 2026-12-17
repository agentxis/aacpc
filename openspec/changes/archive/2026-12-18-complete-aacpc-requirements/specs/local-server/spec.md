## ADDED Requirements

### Requirement: 会话列表与导入 API

AACPC 服务 SHALL 提供 `GET /api/agents/:id/sessions` 返回 agent 已有会话列表（支持可选 `cwd` 过滤），并提供 `POST /api/sessions/import` 导入已有会话。创建会话接口 SHALL 接受可选 `model` 与 `mode`。导入失败或输入不合法时 SHALL 返回 400 与可读错误信息。

#### Scenario: 查询 agent 已有会话

- **WHEN** 客户端请求 `GET /api/agents/:id/sessions`
- **THEN** 服务返回 agent 的会话列表或明确的不可用错误

#### Scenario: 导入会话

- **WHEN** 客户端向 `POST /api/sessions/import` 提交合法的 agentId 与 sessionId
- **THEN** 服务返回导入后的会话元数据

#### Scenario: 非法导入请求

- **WHEN** 客户端提交缺少 sessionId 的导入请求
- **THEN** 服务返回 400
