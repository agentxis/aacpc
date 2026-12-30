## ADDED Requirements

### Requirement: ACP 认证要求与认证 URL

AACPC SHALL 在 ACP 请求返回认证要求错误（JSON-RPC 错误码 `-32000` 或 `data.category` 为 `auth`）时，识别为需要认证而不是普通执行错误。此时系统 SHALL 保留该连接已声明的 `authMethods` 供客户端完成认证。当 agent 通过通知发送认证 URL（参数包含 `authUrl` 或 `url`）时，系统 SHALL 记录该 URL 与可选的 `provider`，并 SHALL 将认证方式、认证 URL 与来源推送给上层客户端。认证完成后，系统 SHALL 允许客户端重试原先失败的 `session/new` 或 `session/prompt`。

#### Scenario: session/new 返回认证要求
- **WHEN** agent 在 `session/new` 响应中返回认证要求错误且 initialize 声明了 `authMethods`
- **THEN** 系统向客户端报告一个可识别的认证要求，并携带该 agent 的认证方式
- **AND** 系统不把该错误当作普通会话创建失败

#### Scenario: 接收认证 URL 通知
- **WHEN** agent 在认证过程中发送包含 HTTP(S) `authUrl` 或 `url` 的通知
- **THEN** 系统记录该 URL 与可选的 provider
- **AND** 系统向客户端推送包含该 URL 的认证事件

#### Scenario: 认证后重试
- **WHEN** 用户按某个 authMethods 调用 `authenticate` 且 agent 返回成功
- **THEN** 系统清除待处理的认证 URL
- **AND** 之后调用 `session/new` 或 `session/prompt` 使用同一连接正常执行

#### Scenario: session/prompt 返回认证要求
- **WHEN** 已存在会话的 prompt 返回认证要求错误
- **THEN** 系统发送该会话的认证事件并保留 agent 的认证方式
- **AND** 会话仍记录错误信息直到用户完成认证
