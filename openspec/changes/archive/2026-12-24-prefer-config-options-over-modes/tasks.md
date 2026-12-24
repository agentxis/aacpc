# Tasks

## 1. 会话配置选择器

- [x] 1.1 在 `session-config.tsx` 新增 `AcpSessionConfigHeader`，实现 `configOptions` 优先、legacy `modes` 回退与两者都无时不渲染
- [x] 1.2 Web 会话头部改用 `AcpSessionConfigHeader`，移除无条件并排渲染
- [x] 1.3 为 legacy modes Select 补充六语言 `acp.chat.mode` 标签
- [x] 1.4 确认 core `setConfigOption` 全路径使用响应 `configOptions` 并保持现有测试通过

## 2. 测试与验证

- [x] 2.1 新增 session-config 组件测试覆盖四种组合与受控值同步
- [x] 2.2 运行 `rush build --to aacpc`、`bash scripts/ci.sh` 并归档 OpenSpec change
