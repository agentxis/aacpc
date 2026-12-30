# Proposal

## Why

导入 dsh（DeepSeek Harness）的已有会话时，如果该会话正在被其他进程占用（例如当前在 dsh web 中打开），dsh 的 `session/resume` 会返回 JSON-RPC `-32603`，消息为通用的 `Internal error`，而真正的原因放在 `data.details`（`session "..." is already owned by an active write handle`）。AACPC 目前只展示 `error.message`，用户只能看到一句无法定位问题的 `Internal error`。

## What Changes

- `AcpConnection.restoreSession` 在恢复/导入失败时读取 agent 错误负载中的可读详情（字符串 `data` 或 `data.details` / `data.detail` / `data.message`），拼接到错误消息中。
- 为 mock agent 增加「被占用会话」错误场景，补充连接层与 AgentManager 测试。
- 文档说明：导入正在被原 agent 占用的会话会失败，需要先在原 agent 中关闭或改选其他会话。

## Capabilities

### Modified Capabilities

- `acp-runtime`: 恢复/导入会话失败时 SHALL 透传 agent 错误负载中的可读详情，而不是只返回通用错误标题。

## Impact

- 修改 `packages/core/src/acp-connection.ts`、`packages/core/test/` 下的 mock agent 与测试、`docs/sessions.md`、`docs/acp.md`。
- 不改变 ACP 协议、REST/WS 接口与本地数据模型。
