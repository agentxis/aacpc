## ADDED Requirements

### Requirement: Agent 认证事件与认证要求错误

当 ACP agent 要求认证时，AACPC SHALL 通过 Agent 级事件向客户端提供认证方式，并在 Agent 未登录导致 `session/new` 失败时抛出携带认证方式的结构化错误。Agent 认证事件 SHALL 包含 `agentId`、`authMethods`，并在可用时包含 `authUrl`、`provider` 与 `required` 标志。系统 SHALL 在调用 ACP `authenticate` 期间转发 agent 发出的认证 URL，并在认证成功后通知客户端认证要求已解除。

#### Scenario: 新建会话需要认证
- **WHEN** 用户为需要认证的 agent 新建会话且 agent 返回认证要求错误
- **THEN** 系统发出该 agent 的认证要求事件并包含 `authMethods`
- **AND** 返回的错误中携带该 agent 的认证方式

#### Scenario: 认证过程推送登录链接
- **WHEN** 用户选择认证方式并等待 agent 完成登录
- **THEN** 系统转发 agent 发送的认证 URL 与 provider
- **AND** 认证请求在登录完成后返回成功

#### Scenario: 认证成功后解除要求
- **WHEN** agent 认证成功
- **THEN** 系统发出该 agent 的认证事件且 `required` 为 false
- **AND** 后续同一 agent 的会话创建可以成功
