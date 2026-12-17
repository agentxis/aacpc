## Why

官网 `site/` 目前只有中文文案。作为公开项目的官网，需要中英文双语支持，并在英文与中文环境都能正确展示。

## What Changes

- 官网静态页所有可见文案、标题、meta/OG 信息支持中文与英文。
- 导航栏增加语言切换按钮，默认根据浏览器语言、`localStorage` 与 `?lang=zh|en` 参数决定语言。
- 更新 `site/README.md` 与 `CHANGELOG.md`，补充双语说明。

## Capabilities

### Modified Capabilities

- `distribution`: 官网静态页 SHALL 提供中文与英文文案与语言切换。

## Impact

- 仅修改 `site/index.html`、`site/styles.css` 与相关文档；不影响 AACPC 运行时与 npm 包。
