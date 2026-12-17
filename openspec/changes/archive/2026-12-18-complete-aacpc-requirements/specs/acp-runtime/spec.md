## MODIFIED Requirements

### Requirement: 权限请求与 Elicitation

AACPC SHALL 默认在每次 ACP 权限请求时等待用户选择（`ask` 策略），并 SHALL 支持用户配置 `allow` 或 `deny` 默认权限策略。`allow` SHALL 优先选择 `allow_once`，否则选择其他 `allow_*` 选项；`deny` SHALL 优先选择 `reject_once`，否则选择其他 `reject_*`，不可用时以取消结束。自动处理 SHALL 在会话时间线追加 notice。权限请求 5 分钟未回应 SHALL 以 cancelled 完成。Agent 发起的 Elicitation SHALL 支持 form 与 url 模式、`accept` / `decline` / `cancel`，支持 `enum`、`enumNames` 与 ACP `oneOf` 枚举字段；5 分钟未回应 SHALL 按 cancel 处理。

#### Scenario: 用户批准权限请求

- **WHEN** agent 请求权限且策略为 `ask`、用户选择某个 option
- **THEN** 系统向 agent 返回 selected 结果和该 optionId

#### Scenario: 默认权限策略自动允许

- **WHEN** 默认权限策略为 `allow` 且 agent 请求权限
- **THEN** 系统自动选择 `allow_once`（不存在时选择其他 `allow_*`）并返回 selected 结果
- **AND** 会话时间线追加自动处理 notice

#### Scenario: 默认权限策略自动拒绝

- **WHEN** 默认权限策略为 `deny` 且 agent 请求权限
- **THEN** 系统自动选择 `reject_once` 或其他 `reject_*` 选项，不存在时以 cancelled 结束

#### Scenario: 权限请求超时

- **WHEN** 权限请求在 5 分钟内没有收到用户回应
- **THEN** 系统以 cancelled 结果完成该请求
- **AND** 该请求不再出现在待处理列表中

#### Scenario: 用户取消权限请求

- **WHEN** 用户没有选择任何 option 并取消权限请求
- **THEN** 系统向 agent 返回 cancelled 结果

#### Scenario: Elicitation 超时

- **WHEN** Elicitation 请求在 5 分钟内没有收到用户回应
- **THEN** 系统以 cancel 动作完成该请求

#### Scenario: Elicitation 表单提交

- **WHEN** agent 发起带 `oneOf` 枚举或文本字段的 form Elicitation，用户填写并提交
- **THEN** 系统以 accept 动作及用户填写内容回应 agent

## ADDED Requirements

### Requirement: 导入 Agent 已有会话

AACPC SHALL 在 agent 声明 `sessionCapabilities.list` 时通过 `session/list` 分页列出其已有会话并标记本地是否已导入。导入已有会话 SHALL 要求 agent 支持 `session/load`；系统 SHALL 先建立本地会话记录，再调用 `session/load` 恢复上下文并记录加载期间的历史更新。加载失败时 SHALL 删除刚建立的本地记录并返回错误。对已存在的本地会话再次导入 SHALL 直接返回已有本地会话。

#### Scenario: 列出已有会话

- **WHEN** 用户请求某个支持 `session/list` 的 agent 的已有会话
- **THEN** 系统返回会话 ID、标题、cwd、更新时间与 `imported` 标记

#### Scenario: 导入已有会话

- **WHEN** 用户选择某个尚未导入的会话且 agent 支持 `session/load`
- **THEN** 系统创建本地会话并调用 `session/load`
- **AND** 加载期间产生的 agent 历史更新被记录到该会话事件中

#### Scenario: agent 不支持 session/load

- **WHEN** 用户尝试导入会话但 agent 不支持 `session/load`
- **THEN** 系统返回明确错误且不保留本地会话记录
