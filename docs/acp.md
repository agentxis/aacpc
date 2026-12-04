# ACP 实现

SDK：`@agentclientprotocol/sdk@2.12.0`，使用默认入口（稳定 ACP v1）。
ACP v2 仍是 Preview，本版不实现。

## 方法映射

| 方法 | 方向 | AACPC |
|---|---|---|
| `initialize` | C→A | 声明 fs/terminal/plan/session.notices 能力，记录 agentCapabilities/authMethods |
| `authenticate` | C→A | 认证卡片，按 methodId 调用 |
| `session/new` | C→A | cwd + mcpServers: [] |
| `session/prompt` | C→A | 文本 blocks；等待 stopReason |
| `session/cancel` | C→A 通知 | 停止按钮 |
| `session/update` | A→C 通知 | 时间线 + sessions.json + WS |
| `session/request_permission` | A→C | UI 等待，返回 selected/cancelled |
| `fs/read_text_file` | A→C | 读取，支持 line/limit |
| `fs/write_text_file` | A→C | 写文件 + mkdir |
| `terminal/create/output/wait_for_exit/kill/release` | A→C | 进程、环形缓冲、进程树清理 |
| `session/set_mode` / `set_config_option` | C→A | 顶部模式选择 / v0.2 配置 |

## 能力声明

```ts
clientCapabilities: {
  fs: { readTextFile: true, writeTextFile: true },
  terminal: true,
  plan: {},
  session: { notices: {} },
}
```

只声明已实现能力；UI 按 `agentCapabilities` 隐藏不支持的功能。

## 时间线

- `agent_message_chunk` / `agent_thought_chunk` 按 `messageId` 合并；
- `tool_call` / `tool_call_update` 按 `toolCallId` 合并状态与内容；
- `plan` / `plan_update` / `plan_removed` 按 `planId` 维护；
- 未知 `sessionUpdate` 忽略，保证向前兼容；
- 用户消息由本地 `user.prompt` 事件渲染，忽略 agent 的 `user_message_chunk` 回显，避免重复。