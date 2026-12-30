## Context

dsh 的 ACP server（`@deepseek-ai/dsh-acp`，`dsh --profile acp`）在 `initialize` 返回 `sessionCapabilities: { close, list, resume }`，不声明 `loadSession`，请求处理器也不注册 `session/load`；其 README 将 `session/load` 列为不支持能力，已有会话通过 `session/list` + `session/resume` 恢复。当前 AACPC `AcpConnection` 只实现 `session/load`，`AgentManager` 的导入/重开/懒加载都依赖它，因此对 dsh 报错。

`@agentclientprotocol/sdk@2.16.1` 的稳定 ACP v1 入口已经包含 `session/resume` 的方法常量、请求/响应类型与 `sessionCapabilities.resume`。升级后无需引入 unstable 入口。

## Goals / Non-Goals

**Goals:**
- agent 支持 `session/load` 时保持现有恢复行为（含加载期间的历史更新回放）。
- agent 仅支持 `session/resume` 时，导入、重开与重启后首次 prompt 均能恢复会话并更新 configOptions/modes。
- 依赖升级到最新 `@agentclientprotocol/sdk`。

**Non-Goals:**
- 不实现 ACP v2、会话 fork/delete 等其它新能力。
- 不在 `session/resume` 中伪造历史回放；该能力本身不重放历史更新，导入后的本地时间线可能为空直到新的 prompt。
- 不改变 REST/WS 接口与本地会话数据结构。

## Decisions

- 在 `AcpConnection` 中新增 `resumeSession()`（检查 `capabilities?.sessionCapabilities?.resume`，调用 `session/resume`）、`canRestoreSession` 与 `restoreSession()`。`restoreSession()` 先判断 `capabilities?.loadSession`，支持则调用 `session/load`；否则检查 `sessionCapabilities.resume` 并调用 `session/resume`；都不支持返回 `null`。
- `AgentManager` 的 `importSession` 用 `canRestoreSession` 做前置校验，并复用 `restoreSession`；`reopen` 与 `ensureSessionAttached` 也改为 `restoreSession`，避免三处逻辑分叉。错误文案统一为「该 agent 不支持 session/load 或 session/resume」。
- 导入时仍先建立本地会话记录再恢复；恢复失败删除刚建立的本地记录。`session/resume` 不产生历史更新时，本地事件保持为空，`eventCount` 为 0。
- 升级 SDK 到 `2.16.1`，继续从包默认入口导入稳定 ACP v1；若编译发现 stable/unstable 入口拆分引起的类型变化，仅修正导入/类型，不切换协议版本。

## Risks / Trade-offs

- 同时支持 `session/load` 与 `session/resume` 的 agent 仍走 `session/load`，保留历史回放；不优先新方法的代价只是多一次能力判断。
- 仅 `session/resume` 的 agent 导入后历史为空：这是 agent 协议语义（resume 不重放历史），不是 AACPC 丢失本地数据；文档需明确说明。
- 升级 SDK 可能带来 stable/unstable 入口拆分后的编译差异，需要以 `rush build --to aacpc` 与 `scripts/ci.sh` 验证。
