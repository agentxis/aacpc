## ADDED Requirements

### Requirement: 会话配置来源优先级

AACPC Web 会话头部 SHALL 以 `configOptions` 字段作为会话配置的权威来源：当会话元数据存在 `configOptions` 字段时，SHALL 仅渲染 `configOptions` 对应的选择器，且 SHALL NOT 同时渲染 legacy `modes` 下拉框；仅当 `configOptions` 字段不存在且 `modes` 含可用模式时，SHALL 回退渲染 legacy 模式选择框；两者都不存在时 SHALL NOT 渲染模式/配置选择器。配置选择器 SHALL 使用受控值渲染，并在 `session/set_config_option` 响应同步或 `config_option_update` 更新会话状态后显示最新值。

#### Scenario: configOptions 与 legacy modes 同时存在

- **WHEN** 会话元数据同时包含 `configOptions`（含 `category: "mode"` 的模式项）与 legacy `modes`
- **THEN** 会话头部只渲染一个来自 `configOptions` 的选择器
- **AND** 不渲染 legacy `modes` 下拉框

#### Scenario: 仅 legacy modes 存在

- **WHEN** 会话元数据只有 legacy `modes` 而没有 `configOptions`
- **THEN** 界面继续渲染 legacy 模式选择框
- **AND** 选择模式触发原有的设置模式回调

#### Scenario: 仅 configOptions 存在

- **WHEN** 会话元数据只有 `configOptions` 而没有 legacy `modes`
- **THEN** 界面正常渲染 `configOptions` 选择器

#### Scenario: 两者都不存在

- **WHEN** 会话元数据既没有 `configOptions` 也没有可用的 legacy `modes`
- **THEN** 界面不渲染模式/配置选择器

#### Scenario: 配置值同步

- **WHEN** 用户切换配置项且会话元数据中的 `configOptions` 选中值随之更新
- **THEN** 选择器显示新的当前值
- **AND** legacy 模式选择框更新时同样显示新的当前模式
