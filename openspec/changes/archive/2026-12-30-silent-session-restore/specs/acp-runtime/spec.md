## ADDED Requirements

### Requirement: 已有会话恢复不回放历史

当 AACPC 需要恢复一个已有本地事件历史的会话（例如服务重启后的首次 prompt 或重开 CLOSED 会话）时，系统 SHALL 在 `session/load` 期间抑制 agent 回放的历史更新，避免本地时间线重复追加。对于本地尚无事件的新导入会话，系统 SHALL 保持接收 `session/load` 回放以填充时间线。加载返回的 modes/configOptions 仍 SHALL 正常合并到会话元数据。

#### Scenario: 重启后继续已有会话
- **WHEN** 服务重启后用户向已有事件历史的会话发送 prompt
- **THEN** 系统以静默方式执行 `session/load` 并丢弃回放更新
- **AND** 本地会话事件不出现重复历史

#### Scenario: 重开已关闭会话
- **WHEN** 用户重开一个已有事件历史的 CLOSED 会话
- **THEN** 系统静默加载该会话且不追加历史回放

#### Scenario: 导入无本地事件会话
- **WHEN** 用户导入一个本地尚无事件的 agent 已有会话
- **THEN** 系统正常加载并接收历史回放以填充本地时间线
