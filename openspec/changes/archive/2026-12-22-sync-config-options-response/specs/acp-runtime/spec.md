## ADDED Requirements

### Requirement: 会话配置项响应同步

AACPC SHALL 在调用 `session/set_config_option` 后优先使用 agent 响应中返回的完整 `configOptions` 更新会话状态；当响应未返回合法 `configOptions` 时 SHALL 回退到本地更新目标配置项的 `currentValue`。`setConfigOption`、`setModel` 与新建会话指定模型 SHALL 立即应用响应返回的 `configOptions`，且 SHALL NOT 依赖后续 `session/update` 通知或其他配置项操作才生效。

#### Scenario: 切换模型立即显示新增配置项

- **WHEN** 用户切换模型且 agent 在 `session/set_config_option` 响应中返回包含 `reasoning_effort` 与 `context_window` 的完整 `configOptions`
- **THEN** 会话状态立即包含这些配置项
- **AND** 无需后续切换权限或其他操作

#### Scenario: 响应缺少配置项时本地回退

- **WHEN** agent 的 `session/set_config_option` 响应未包含 `configOptions`
- **THEN** 系统保留既有配置项并更新被切换配置项的 `currentValue`

#### Scenario: 新建会话指定模型

- **WHEN** 用户新建会话并指定模型，agent 在设置模型的响应中返回新的 `configOptions`
- **THEN** 新建会话的 `configOptions` 立即包含响应返回的配置项

#### Scenario: setModel 同步配置项

- **WHEN** 用户通过 `setModel` 切换模型且 agent 返回新的 `configOptions`
- **THEN** 会话状态立即应用这些配置项
