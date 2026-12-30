# Tasks

## 1. SDK 与恢复路径

- [x] 1.1 将 `@agentclientprotocol/sdk` 升级到 `2.16.1` 并更新 Rush lockfile
- [x] 1.2 在 `AcpConnection` 增加 `resumeSession`、`canRestoreSession`、`restoreSession`
- [x] 1.3 在 `AgentManager` 的导入、重开与懒加载路径统一使用 `restoreSession` 并更新错误文案
- [x] 1.4 更新 `docs/acp.md`、`docs/sessions.md`、导入对话框 i18n 文案

## 2. 测试与验证

- [x] 2.1 扩展 mock agent 支持仅 `session/resume` 模式，补充连接层与管理器测试
- [x] 2.2 运行 `rush build --to aacpc` 与 `scripts/ci.sh`
- [x] 2.3 归档 OpenSpec change 并提交、推送、创建 PR
