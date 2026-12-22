# Proposal

## Why

ACP v1 的 `session/set_config_option` 响应会返回完整的 `configOptions`。traecli 在切换模型后通过该响应新增 `reasoning_effort` 与 `context_window` 配置项，但 AACPC 丢弃了响应并只本地修改被切换的配置项，导致 UI 必须等到后续 `session/set_mode` 触发 `config_option_update` 通知时才能看到新增配置项。

## What Changes

- `AcpConnection.setConfigOption()` 返回响应中的 `configOptions`（兼容响应缺少该字段的情况），`setModel()` 返回相同结果。
- `AgentManager.setConfigOption()` 优先使用响应返回的完整 `configOptions`，仅在 agent 未返回时回退到本地 patch，并基于 await 后的最新会话状态更新，避免覆盖并发变更。
- `AgentManager.setModel()` 与 `newSession()` 应用响应返回的 `configOptions`，使新建会话指定模型时也立即显示对应配置项。
- 补充单元测试覆盖 `setConfigOption`、`setModel` 与 `newSession` 立即获得新增配置项的行为。

## Capabilities

### Modified Capabilities

- `acp-runtime`: 会话配置项更新 SHALL 优先采用 `session/set_config_option` 响应返回的完整 `configOptions`，并在模型切换与新建会话指定模型时立即生效。

## Impact

- 修改 `packages/core` 的 ACP 连接与 agent 管理器及其单元测试。
- 不改变 ACP 协议版本、前端组件接口与会话持久化格式。
