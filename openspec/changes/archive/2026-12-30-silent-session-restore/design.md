## Context

见 proposal.md。`AcpConnection.loadSession` 已支持 `silent` 选项；本次将该能力用于已有本地历史的会话恢复路径。

## Decisions

- 以 `session.eventCount > 0` 判断是否需要静默加载；新会话/新导入的会话 eventCount 为 0，继续接收回放。
- 在 `ensureSessionAttached` 与 `reopen` 两处传入 `silent`，导入路径保持不变。
- 静默期间通过更新时间线状态的方式保留加载返回的 configOptions/modes，不影响状态元数据。

## Risks / Trade-offs

- [agent 在加载期间只通过通知更新配置项而不在响应中返回] → 当前实现未在加载阶段持久化通知更新，配置项可在下一次 prompt 后刷新；接受该差异。
