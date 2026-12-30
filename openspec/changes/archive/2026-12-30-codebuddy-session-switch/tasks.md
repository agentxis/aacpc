## 1. 核心实现

- [x] 1.1 在 `AcpConnection` 增加当前会话跟踪与 `silent` 加载抑制，`packages/core` 单测验证加载期间不投递回放更新
- [x] 1.2 在 `AgentManager.prompt` 调用休眠加载切换逻辑，mock agent 增加 `--single-active-session` 模式并验证跨会话 prompt 成功
- [x] 1.3 验证声明 `session/resume` 或无 `loadSession` 的 agent 行为不变

## 2. 验证与归档

- [x] 2.1 运行 `bash scripts/ci.sh` 与 `bash scripts/e2e.sh` 通过
- [x] 2.2 用真实 `codebuddy-code --acp` 复现脚本验证创建两个会话后切换 prompt 成功
- [x] 2.3 归档 OpenSpec change `codebuddy-session-switch`
