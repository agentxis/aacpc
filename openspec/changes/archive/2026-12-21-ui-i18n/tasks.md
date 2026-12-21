# Tasks

## 1. i18n 基础设施

- [x] 1.1 在 `@aacpc/components` 新增六语言元数据（`SUPPORTED_LOCALES`、`LOCALE_META`、`resolveLocale`、方向/`Intl` locale）与内建六语言词典
- [x] 1.2 `I18nProvider` / `useI18n` 暴露 `direction`，全局 `translate` 与 `currentLocale` 支持六语言
- [x] 1.3 将 `AppConfig.language` 扩展为 `auto` + 六种语言并更新 protocol、config-store 归一化与单元测试

## 2. 组件与界面文案

- [x] 2.1 将 `@aacpc/components` 的 ACP 组合件文案全部改为词典 key 并补齐 ar/fr/ru/es 翻译
- [x] 2.2 将 `@aacpc/web` 全部界面文案改为词典 key 并补齐 ar/fr/ru/es 翻译
- [x] 2.3 设置页提供「跟随浏览器」+ 六种语言原生名称选择，持久化到配置
- [x] 2.4 Web 根部接入 `WebI18nProvider`，同步 `<html lang>` 与 `<html dir>`，并适配 RTL 布局（侧边栏、弹出层、图标、逻辑间距、字体回退）
- [x] 2.5 相对时间与日期按六种语言的 `Intl` locale 格式化

## 3. 验证与交付

- [x] 3.1 增加 i18n、配置、相对时间测试，并更新 e2e 覆盖六种语言与阿拉伯语 RTL
- [x] 3.2 运行 `rush build --to aacpc`、`bash scripts/ci.sh` 与 e2e
- [x] 3.3 更新 README、CHANGELOG，归档 OpenSpec change
- [x] 3.4 提交、推送分支并创建英文 PR
