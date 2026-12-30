## Context

见 proposal.md。复现显示 `codebuddy-code --acp` 在创建会话 A、B 后，先 prompt B 再 prompt A 会使 A 的 prompt 永久不返回并阻塞后续 prompt；`session/load` A 后再 prompt A 可恢复。`loadSession` 会回放历史更新，因此不能直接透传给客户端。

## Goals / Non-Goals

**Goals:**
- 在不修改 agent 的前提下，让切换 Codebuddy 会话可靠工作且不重复历史。
- 不影响已能正常切换的 agent（尤其声明 `session/resume` 的 agent）。

**Non-Goals:**
- 不实现新的 ACP 方法或 UI；不改会话存储格式。
- 不修复 codebuddy agent 自身行为。

## Decisions

### 决策 1：在 `AcpConnection` 跟踪当前激活会话

`newSession` / `loadSession` / `resumeSession`（若存在）成功后更新 `currentSessionId`，`closeSession` 关闭当前会话时清空。`prompt` 前由管理器调用新的 `activateSession(sessionId, cwd)`。这样连接层掌握 agent 当前激活会话，不需要持久化或暴露到协议。

### 决策 2：静默加载使用抑制集合而不是丢弃事件

`loadSession` 增加可选 `silent` 参数：请求期间把 sessionId 加入抑制集合，`session/update` 通知回调遇到被抑制会话时直接返回；请求完成/失败后移除。抑制仅覆盖加载请求期间，不影响该会话后续 prompt 更新，也不影响其他会话。

### 决策 3：只在 loadSession 且无 session/resume 时启用

对声明 `session/resume` 的 agent 保持原行为（避免与 `session/resume` 路径冲突并减少不必要加载）。对不支持 `loadSession` 的 agent 不进行切换处理。静默加载失败时捕获并回退到直接 prompt，避免新逻辑引入新的失败模式。

## Risks / Trade-offs

- [agent 在 load 响应之后仍异步发送回放事件] → 当前观察到的 codebuddy 回放均在 load 响应前；如未来出现延迟回放，可能漏出重复事件。
- [静默加载有额外耗时] → 只在切换到非当前会话时发生；同一会话连续 prompt 不触发。
- [加载失败被吞掉] → 记录 debug 日志并回退 prompt，保持可用性。
