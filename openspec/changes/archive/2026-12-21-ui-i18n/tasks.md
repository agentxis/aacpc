# Tasks

## 1. i18n 基础设施

- [x] 1.1 在 `@aacpc/components` 新增零依赖 i18n 模块（`Locale`、`resolveLocale`、`I18nProvider`、`useI18n`、全局 `translate`）与内建中英文词典
- [x] 1.2 新增 `AppConfig.language`（`auto`/`zh`/`en`，默认 `auto`）并更新 protocol、config-store 归一化与单元测试

## 2. 组件与界面文案

- [x] 2.1 将 `@aacpc/components` 的 ACP 组合件文案全部改为词典 key（agent 卡片/表单、Composer、目录选择、Elicitation、聊天时间线）
- [x] 2.2 将 `@aacpc/web` 全部界面文案改为词典 key（侧边栏、会话、工作区、聊天、Agent、设置、关于、导入对话框、非 React 工具）
- [x] 2.3 在 Web 根部接入 `WebI18nProvider`，按配置解析语言、同步 `<html lang>` 并在设置页新增语言选择
- [x] 2.4 相对时间与日期按当前语言格式化

## 3. 验证与交付

- [x] 3.1 增加 i18n 与配置相关测试，更新 e2e 覆盖英文切换
- [x] 3.2 运行 `rush build --to aacpc`、`bash scripts/ci.sh` 与 e2e
- [x] 3.3 更新 README、CHANGELOG，归档 OpenSpec change
- [x] 3.4 提交、推送分支并创建英文 PR
