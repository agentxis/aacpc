## Why

`codebuddy-code --acp` 在一条 ACP 连接上创建多个会话后，只能稳定地对最后激活的会话执行 `session/prompt`；切回较早的会话时 prompt 会永久挂起并阻塞后续所有 prompt（复现：创建会话 A、B，先 prompt B，再 prompt A，A 与后续 prompt 都不返回）。AACPC 目前复用同一连接并在切换会话时直接发送 prompt，导致用户在 Codebuddy 中只能成功对话一次。

## What Changes

- 在 `AcpConnection` 记录当前激活会话，并支持静默 `session/load`：加载期间抑制该会话的历史回放更新。
- 在 `AgentManager.prompt` 发送 prompt 前，当目标会话不是当前激活会话且 agent 未声明 `session/resume`、但支持 `loadSession` 时，先静默加载目标会话；加载失败回退为直接发送 prompt。
- 保持对支持 `session/resume`（如 OpenCode/DeepSeek Harness）的 agent 与其他 agent 的现有行为不变。
- 扩展 mock agent 以模拟单活跃会话行为，并补充 core 单元测试。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `acp-runtime`: 增加会话切换前的静默加载与历史回放抑制语义。

## Impact

- `packages/core/src/acp-connection.ts`、`packages/core/src/agent-manager.ts` 与 core 测试。
- 仅影响在 prompt 前切换到非当前会话的 ACP agent；不新增对外 API 事件或存储结构。
