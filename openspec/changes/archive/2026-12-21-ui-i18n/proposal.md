# Proposal

## Why

AACPC 官网已支持中英文（见已归档的 `website-i18n`），但应用 Web 界面与共享 UI 组件仍只有中文文案。作为公开仓库，英文用户无法使用母语界面，设置中也不能选择语言。

## What Changes

- `@aacpc/components` 新增零依赖 i18n 基础设施（`Locale`、`I18nProvider`、`useI18n`、`translate` 与内建词典），并覆盖所有 ACP 组合件中的 AACPC 文案。
- `@aacpc/web` 覆盖全部界面文案（导航、会话、工作区、聊天、Agent、设置、关于、导入对话框），新增中英文词典。
- `AppConfig` 增加 `language`（`auto` / `zh` / `en`，默认 `auto`）；设置页提供语言选择并持久化到 `config.json`，`auto` 跟随浏览器语言。
- 语言切换后界面文案与 `<html lang>` 无需刷新即可更新。
- 更新 README、CHANGELOG 与 OpenSpec 规格。

## Capabilities

### Modified Capabilities

- `web-client`: Web 界面 SHALL 提供中文与英文文案、语言偏好设置与即时切换。
- `local-data`: `config.json` SHALL 保存 `language` 字段并在缺省或非法时回退为 `auto`。

## Impact

- 修改 `packages/components`、`packages/web`、`packages/protocol`、`packages/aacpc`（config-store 与测试）。
- 不改变 ACP 协议、会话数据格式、CLI 参数与部署方式。
- agent 提供的文本（会话标题、工具名、权限选项、回复内容等）保持原样，不翻译。
