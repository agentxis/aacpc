## ADDED Requirements

### Requirement: ACP 错误详情透传

AACPC SHALL 在恢复或导入已有会话的 ACP 请求失败时，将 agent 错误负载中的可读详情（字符串形式的 `data`，或 `data.details` / `data.detail` / `data.message`）附加到返回给用户的错误消息中，且 SHALL NOT 仅返回 JSON-RPC 的通用错误标题（如 `Internal error`）。当错误负载没有可读详情时，SHALL 保持原错误消息不变。

#### Scenario: 导入被占用的会话

- **WHEN** agent 对 `session/resume` 返回 `-32603` 错误，消息为 `Internal error`，`data.details` 为 `session "..." is already owned by an active write handle`
- **THEN** 导入接口返回的错误消息包含该 `data.details` 文本
- **AND** AACPC 删除刚建立的本地会话记录

#### Scenario: 详情缺失时保持原错误

- **WHEN** agent 返回的错误没有可读的 `data` 详情
- **THEN** AACPC 保持原错误消息不变
