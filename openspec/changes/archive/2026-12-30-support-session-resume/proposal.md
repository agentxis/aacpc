# Proposal

## Why

dsh（DeepSeek Harness）等 ACP agent 在 `initialize` 中只声明 `sessionCapabilities.list` 与 `sessionCapabilities.resume`，不声明 `loadSession`，也不实现 `session/load`。AACPC 的导入、重开与重启后懒加载当前只调用 `session/load`，导致这类 agent 的已有会话无法导入或恢复，并提示「该 agent 不支持 session/load，无法导入已有会话」。同时，当前依赖的 `@agentclientprotocol/sdk@2.12.0` 早于稳定 ACP v1 对 `session/resume` 的完整支持。

## What Changes

- 将 `@agentclientprotocol/sdk` 从 `2.12.0` 升级到最新稳定版 `2.16.1`（`packages/core`、`packages/protocol`、`packages/aacpc`、`packages/web`），继续使用默认的稳定 ACP v1 入口。
- `AcpConnection` 新增 `resumeSession`、`canRestoreSession` 与 `restoreSession`：agent 同时支持 `session/load` 与 `session/resume` 时优先 `session/load`（保留历史回放行为）；仅声明 `sessionCapabilities.resume` 时调用 `session/resume`（不重放历史更新）。
- `AgentManager.importSession`、`reopen` 与 `ensureSessionAttached` 统一改用 `restoreSession`；两者都不支持或恢复失败时返回明确错误文案。
- 更新文档、导入对话框说明与 i18n 文案；扩展 mock agent 支持仅 `session/resume` 模式，并补充连接层与管理器测试。

## Capabilities

### Modified Capabilities

- `acp-runtime`: 会话恢复与导入已有会话 SHALL 支持 `session/load` 或 `session/resume`，兼容仅声明 `session/resume` 的 agent。

## Impact

- 修改 `packages/core/src/acp-connection.ts`、`packages/core/src/agent-manager.ts`、`packages/core/test/fixtures/mock-agent.mjs`、相关单测、`docs/acp.md`、`docs/sessions.md` 与 `packages/web/src/i18n/messages.ts`。
- 依赖升级涉及四个 package.json 与 `common/config/rush/pnpm-lock.yaml`；不改变 REST/WS 接口与本地数据模型。
