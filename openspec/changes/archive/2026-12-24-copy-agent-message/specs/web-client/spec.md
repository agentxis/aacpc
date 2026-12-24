## ADDED Requirements

### Requirement: Agent 消息复制按钮

AACPC Web 界面 SHALL 在每条 agent 回复消息下方提供复制按钮，且 SHALL NOT 在用户消息、思考、工具调用等其他时间线项上显示。复制按钮 SHALL 复制该条回复的原始 Markdown 文本 `item.text`，保留 Markdown 标记、代码块等内容且不截断；复制成功后按钮 SHALL 短暂显示已复制状态。复制 SHALL 优先使用 `navigator.clipboard.writeText`；当 Clipboard API 不可用或 `writeText` 被拒绝时，SHALL 自动回退到临时 textarea 与 `document.execCommand("copy")`，并恢复原焦点、清理临时节点。复制按钮文案 SHALL 提供 zh/en/ar/fr/ru/es 六种语言。

#### Scenario: 仅 agent 回复显示复制按钮

- **WHEN** 时间线同时包含用户消息、思考、工具调用与 agent 回复
- **THEN** 只有 agent 回复显示复制按钮

#### Scenario: 复制原始 Markdown

- **WHEN** 用户点击 agent 回复的复制按钮
- **THEN** 复制内容为该消息完整的原始文本 `item.text`
- **AND** Markdown 标记与代码块内容保持原样且不被截断
- **AND** 按钮短暂显示已复制状态

#### Scenario: 非安全上下文回退

- **WHEN** 页面处于局域网 HTTP 等非安全上下文，`navigator.clipboard` 不可用或其 `writeText` 被拒绝
- **THEN** 复制自动回退到 `document.execCommand("copy")`
- **AND** 临时 textarea 被清理且原焦点恢复

#### Scenario: 全部复制方式失败

- **WHEN** Clipboard API 不可用或拒绝且 `document.execCommand("copy")` 也失败
- **THEN** 复制操作返回失败且不显示已复制状态
