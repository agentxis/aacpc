# Tasks

## 1. 核心修复

- [x] 1.1 `AcpConnection.setConfigOption()` 返回响应中的 `configOptions`，`setModel()` 透传结果
- [x] 1.2 `AgentManager.setConfigOption()` 优先应用响应配置项，并保留本地回退与最新状态合并
- [x] 1.3 `AgentManager.setModel()` 与 `newSession()` 应用响应返回的 `configOptions`

## 2. 测试与交付

- [x] 2.1 扩展 mock agent，在切换模型时返回新增 `reasoning_effort` / `context_window`
- [x] 2.2 补充 `setConfigOption`、`setModel`、`newSession` 的单元测试
- [x] 2.3 运行 `bash scripts/ci.sh` 并归档 OpenSpec change
