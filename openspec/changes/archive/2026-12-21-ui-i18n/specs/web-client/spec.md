## ADDED Requirements

### Requirement: 界面语言与本地化

AACPC Web 界面 SHALL 为 AACPC 自有文案提供联合国六种官方语言：阿拉伯语（`ar`）、中文（`zh`）、英语（`en`）、法语（`fr`）、俄语（`ru`）与西班牙语（`es`）。设置页 SHALL 提供语言选择：`auto`（跟随浏览器）与上述六种语言，选择结果 SHALL 保存到服务端配置并在刷新后生效。选择 `auto` 时 SHALL 按浏览器首选语言匹配支持的语言（如 `zh-CN` → `zh`、`fr-CA` → `fr`、`ar-EG` → `ar`）；浏览器语言不受支持时 SHALL 回退英语。切换语言后界面文案、`<html lang>` 与 `<html dir>` SHALL 无需刷新页面即可更新。阿拉伯语界面 SHALL 使用 `dir="rtl"`，其余语言使用 `dir="ltr"`，布局 SHALL 按逻辑方向适配 RTL。由 ACP SDK 或 agent 返回的内容（会话标题、工具名、权限选项名称、agent 回复等）不要求翻译。

#### Scenario: 默认跟随浏览器语言

- **WHEN** 用户首次打开界面且配置为 `auto`
- **THEN** 浏览器首选语言为中文时界面显示中文
- **AND** 浏览器首选语言为英语、法语、俄语、西班牙语或阿拉伯语时界面显示对应语言
- **AND** 浏览器语言不受支持时界面显示英文

#### Scenario: 在设置中选择语言

- **WHEN** 用户在设置页选择 English 并保存设置
- **THEN** 界面文案与 `<html lang>` 切换为英文
- **AND** 刷新页面后仍保持英文

#### Scenario: 阿拉伯语从右到左

- **WHEN** 用户将界面语言切换为阿拉伯语
- **THEN** `<html dir>` 为 `rtl`，`<html lang>` 为 `ar`
- **AND** 侧边栏、弹出层与方向性图标按 RTL 方向呈现

#### Scenario: 共享组件支持多语言

- **WHEN** 共享组件在传入任一支持语言 `Locale` 的本地化 Provider 中渲染
- **THEN** 组件中的 AACPC 文案显示对应语言
- **AND** Provider 暴露与语言一致的 `direction`
- **AND** 未提供 Provider 时默认保持中文

#### Scenario: 不翻译 agent 内容

- **WHEN** 界面处于非中文语言且 agent 返回中文回复、工具名或权限选项名称
- **THEN** 这些由 agent 提供的内容按原样展示
