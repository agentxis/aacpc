## Why

服务重启后首次 prompt 或重开已关闭会话时，AACPC 会调用 `session/load` 恢复 ACP 会话。对于已有本地事件历史的会话，agent 回放的历史更新若被照单全收，会再次追加到本地时间线，导致用户看到重复消息。

## What Changes

- 已有本地事件的会话在恢复或重开时，以静默方式调用 `session/load`，丢弃该次加载的历史回放更新。
- 新导入的会话仍正常接收 `session/load` 回放以填充本地时间线。
- 补充回归测试与文档说明。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `acp-runtime`: 已有历史的会话恢复时不再重复写入回放事件。

## Impact

- `packages/core/src/agent-manager.ts` 与 core 测试、`docs/acp.md`。
- 不影响 ACP 协议调用与非 loadSession agent。
