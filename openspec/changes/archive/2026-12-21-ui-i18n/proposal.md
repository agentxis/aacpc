# Proposal

## Why

AACPC 的 Web 界面与共享 UI 组件此前只有中文文案（官网已支持中英文），公开仓库的英文及其他语言用户无法使用母语界面。本次重新实现 i18n，并一次性支持联合国六种官方语言，同时正确处理阿拉伯语的从右到左（RTL）排版。

## What Changes

- `@aacpc/components` 提供零依赖 i18n 基础设施（`Locale`、`SUPPORTED_LOCALES`、`LOCALE_META`、`I18nProvider`、`useI18n`、`translate`、`resolveLocale`）与六种语言的内建词典；Provider 暴露 `locale`、`direction` 与 `t`。
- 支持联合国六种官方语言：阿拉伯语（`ar`）、中文（`zh`）、英语（`en`）、法语（`fr`）、俄语（`ru`）、西班牙语（`es`），其中阿拉伯语为 RTL。
- `@aacpc/web` 覆盖全部界面文案（导航、会话、工作区、聊天、Agent、设置、关于、导入对话框），新增对应六语言词典。
- `AppConfig` 的 `language` 扩展为 `auto` 与上述六种语言（默认 `auto`）；设置页提供「跟随浏览器」与六种语言的原生名称选择，持久化到 `config.json`。
- Web 根部 Provider 同步 `<html lang>` 与 `<html dir>`；布局和交互按逻辑方向适配 RTL（侧边栏、弹出位置、图标方向、内边距/外边距等），字体栈补充阿拉伯语回退字体。
- 相对时间与日期使用各语言对应的 `Intl` locale 格式化。
- 更新 README、CHANGELOG 与 OpenSpec 规格。

## Capabilities

### Modified Capabilities

- `web-client`: Web 界面 SHALL 支持联合国六种官方语言、语言偏好设置、即时切换与阿拉伯语 RTL 布局。
- `local-data`: `config.json` 的 `language` SHALL 接受 `auto` 与六种语言，缺省或非法时回退 `auto`。

## Impact

- 修改 `packages/components`、`packages/web`、`packages/protocol`、`packages/aacpc`（config-store 与测试）。
- 不改变 ACP 协议、会话数据格式、CLI 参数与部署方式。
- agent 提供的文本（会话标题、工具名、权限选项、回复内容等）保持原样，不翻译。
