## MODIFIED Requirements

### Requirement: 会话恢复

AACPC SHALL 在用户对 CLOSED 会话继续发送消息或显式重开时，先恢复 ACP 会话及其 configOptions：agent 支持 `loadSession` 时 SHALL 优先调用 `session/load`；否则若 agent 声明 `sessionCapabilities.resume`，SHALL 调用 `session/resume`。若 agent 两者均不支持或恢复失败，系统 SHALL 将会话置为 ERROR 并返回可理解的错误，且 SHALL NOT 静默覆盖本地历史。

#### Scenario: 支持会话加载

- **WHEN** 会话处于 CLOSED 且其 agent 支持 `session/load`
- **THEN** 用户在会话中发送消息时系统先加载旧 ACP 会话并更新 configOptions
- **AND** 消息随后被发送给 agent

#### Scenario: 支持会话恢复

- **WHEN** 会话处于 CLOSED 且其 agent 仅声明 `sessionCapabilities.resume`
- **THEN** 用户在会话中发送消息时系统调用 `session/resume` 恢复 ACP 会话并更新 configOptions
- **AND** 本地历史事件仍然保留
- **AND** 消息随后被发送给 agent

#### Scenario: 不支持会话加载

- **WHEN** 用户尝试恢复 CLOSED 会话但其 agent 不支持 `session/load` 或 `session/resume`
- **THEN** 系统将会话状态置为 ERROR 并提示新建会话
- **AND** 本地历史事件仍然保留

#### Scenario: 显式重开

- **WHEN** 用户对 CLOSED 会话执行重开且 agent 支持 `session/load` 或 `session/resume`
- **THEN** 会话恢复为 OPEN 且清空上一次错误

### Requirement: 导入 Agent 已有会话

AACPC SHALL 在 agent 声明 `sessionCapabilities.list` 时通过 `session/list` 分页列出其已有会话并标记本地是否已导入。导入已有会话 SHALL 要求 agent 支持 `session/load` 或 `session/resume`；系统 SHALL 先建立本地会话记录，再优先调用 `session/load` 恢复上下文并记录加载期间的历史更新，或在仅支持 `session/resume` 时调用 `session/resume` 恢复会话状态（不重放历史更新）。加载失败时 SHALL 删除刚建立的本地记录并返回错误。对已存在的本地会话再次导入 SHALL 直接返回已有本地会话。

#### Scenario: 列出已有会话

- **WHEN** 用户请求某个支持 `session/list` 的 agent 的已有会话
- **THEN** 系统返回会话 ID、标题、cwd、更新时间与 `imported` 标记

#### Scenario: 导入已有会话

- **WHEN** 用户选择某个尚未导入的会话且 agent 支持 `session/load`
- **THEN** 系统创建本地会话并调用 `session/load`
- **AND** 加载期间产生的 agent 历史更新被记录到该会话事件中

#### Scenario: 通过 session/resume 导入已有会话

- **WHEN** 用户选择某个尚未导入的会话且 agent 仅声明 `sessionCapabilities.resume`
- **THEN** 系统创建本地会话并调用 `session/resume`
- **AND** 会话恢复为 OPEN 并标记为已导入
- **AND** 本地事件在 agent 不重放历史更新时保持为空，直到产生新的 prompt

#### Scenario: agent 不支持 session/load

- **WHEN** 用户尝试导入会话但 agent 不支持 `session/load` 与 `session/resume`
- **THEN** 系统返回明确错误且不保留本地会话记录
