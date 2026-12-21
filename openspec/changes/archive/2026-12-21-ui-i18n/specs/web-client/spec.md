## ADDED Requirements

### Requirement: 界面语言与本地化

AACPC Web 界面 SHALL 为 AACPC 自有文案提供中文（`zh`）与英文（`en`）两种语言。设置页 SHALL 提供语言选择：`auto`（跟随浏览器）、`zh`、`en`，选择结果 SHALL 保存到服务端配置并在刷新后生效。选择 `auto` 时 SHALL 根据浏览器首选语言解析：以 `zh` 开头使用中文，其余使用英文；无法判断时使用中文。切换语言后界面文案与 `<html lang>` 属性 SHALL 无需刷新页面即可更新。类型为 `@agentclientprotocol/sdk` 或 agent 返回的内容（会话标题、工具名、权限选项名称、agent 回复等）不要求翻译。

#### Scenario: 默认跟随浏览器语言

- **WHEN** 用户首次打开界面且配置为 `auto`
- **THEN** 浏览器首选语言为中文时界面显示中文
- **AND** 浏览器首选语言为英文时界面显示英文

#### Scenario: 在设置中选择语言

- **WHEN** 用户在设置页选择 English 并保存设置
- **THEN** 界面文案与 `<html lang>` 切换为英文
- **AND** 刷新页面后仍保持英文

#### Scenario: 共享组件支持英文

- **WHEN** 共享组件在传入 `en` 的本地化 Provider 中渲染
- **THEN** 组件中的 AACPC 文案显示英文
- **AND** 未提供 Provider 时默认保持中文

#### Scenario: 不翻译 agent 内容

- **WHEN** 界面处于英文模式且 agent 返回中文回复、工具名或权限选项名称
- **THEN** 这些由 agent 提供的内容按原样展示
