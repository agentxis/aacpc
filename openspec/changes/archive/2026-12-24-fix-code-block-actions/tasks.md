# Tasks

## 1. 交互修复

- [x] 1.1 在 `globals.css` 增加 `@source inline("pointer-events-auto")` 并确认构建 CSS 包含 `.pointer-events-auto`
- [x] 1.2 新增 `downloadTextFile()`，延迟释放 Blob URL
- [x] 1.3 在 `AcpMarkdown` 包装 `defaultComponents.code`，接管代码块复制与下载按钮，复用 `copyText` 回退
- [x] 1.4 增加复制/下载成功与失败的内联状态反馈
- [x] 1.5 六种语言词典补充 `acp.code.*`，并通过 Streamdown `translations` 本地化操作标签

## 2. 测试与验证

- [x] 2.1 新增 markdown 组件测试覆盖非安全上下文复制回退、下载延迟释放与失败反馈
- [x] 2.2 运行 `rush build --to aacpc`、`bash scripts/ci.sh` 并归档 OpenSpec change
