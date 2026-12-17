## Context

官网为无构建步骤的静态 HTML 页面，由 `site/index.html`、`site/styles.css` 与 `install.sh` 组成。

## Goals / Non-Goals

**Goals:**
- 中文（`zh`）与英文（`en`）完整双语，不引入运行时依赖。
- 默认语言按 `?lang=` > `localStorage` > 浏览器语言选择，用户可一键切换。
- 更新 `<html lang>`、`document.title`、description 与 OG 元数据。

**Non-Goals:**
- 不引入构建工具、i18n 框架或额外语言。
- 不改变部署方式与现有 URL。

## Decisions

- 在 `index.html` 内联一个 `translations` 字典，使用 `data-i18n` 与 `data-i18n-html` 标记文案；URL 查询参数 `lang` 与 `localStorage` 记忆选择。

## Risks / Trade-offs

- 双语词典内联会增加少量 HTML 体积；换取零构建与零依赖。
