# ACP 实现

SDK：`@agentclientprotocol/sdk@2.16.1`，使用默认入口（稳定 ACP v1）。
ACP v2 仍是 Preview，本版不实现。

## 方法映射

| 方法 | 方向 | AACPC |
|---|---|---|
| `initialize` | C→A | 声明 fs/terminal/plan/session.notices/elicitation 能力，记录 agentCapabilities/authMethods |
| `authenticate` | C→A | Agent 级/会话级认证卡片，按 methodId 调用；同时转发 agent 的 authUrl 通知 |
| `session/new` | C→A | cwd + mcpServers: [] |
| `session/load` | C→A | 恢复 CLOSED 会话或导入 agent 已有会话，更新 configOptions/modes；agent 支持时优先使用 |
| `session/resume` | C→A | 仅当 agent 声明 `sessionCapabilities.resume` 且不支持 `session/load` 时恢复/导入已有会话（不重放历史更新） |
| `session/list` | C→A | 列出 agent 已有会话，支持 cursor 分页；仅当 agent 声明 `sessionCapabilities.list` 时可用 |
| `session/close` | C→A | 关闭会话时释放 ACP 会话（失败不阻塞本地关闭） |
| `session/prompt` | C→A | 文本 blocks；等待 stopReason |
| `session/cancel` | C→A 通知 | 停止按钮 |
| `session/update` | A→C 通知 | 时间线 + aacpc.db（session_event） + WS |
| `session/request_permission` | A→C | 对话流内联权限卡片；返回 selected/cancelled；默认权限策略可自动处理 |
| `fs/read_text_file` | A→C | 读取，支持 line/limit |
| `fs/write_text_file` | A→C | 写文件 + mkdir |
| `terminal/create/output/wait_for_exit/kill/release` | A→C | 进程、环形缓冲、进程树清理 |
| `elicitation/create` | A→C | 对话流内联表单，支持 form/url、enum/oneOf 枚举；返回 accept/decline/cancel |
| `session/set_mode` / `set_config_option` | C→A | 顶部模式选择 / 配置项 |

## 能力声明

```ts
clientCapabilities: {
  fs: { readTextFile: true, writeTextFile: true },
  terminal: true,
  plan: {},
  session: { configOptions: { boolean: {} }, notices: {} },
  elicitation: { form: {}, url: {} },
}
```

只声明已实现能力；UI 按 `agentCapabilities` 隐藏不支持的功能。

## 权限与 Elicitation

- 权限请求与 Elicitation 都通过 WebSocket 推送给浏览器，并持久记录在当前会话的待处理请求中；刷新或重新进入会话时从
  `GET /api/sessions/:id` 恢复，直接渲染在对话流内，不阻塞切换会话。
- 权限请求 5 分钟未回应自动取消；Elicitation 5 分钟未回应按 `cancel` 处理。
- 默认权限策略为 `ask`；设置中可显式选择 `allow`（优先 `allow_once`，否则其他 `allow_*`）或 `deny`（优先
  `reject_once`，否则其他 `reject_*`，不可用时取消）。自动处理会向会话时间线追加一条 notice。
- 表单 Elicitation 支持字符串 / 数字 / 布尔 / 枚举字段；枚举支持 `enum` + `enumNames` 与 ACP 规范中的
  `oneOf: [{ const, title }]`；`type: "array"` + `items.anyOf` / `items.oneOf` / `items.enum` 渲染为多选复选框组并以
  `string[]` 提交。必填字段未填写（多选为空数组也视为缺少）时不会提交，可选的空数组不会出现在提交内容中。

## ACP 认证

- `initialize` 返回的 `authMethods` 保存在连接上；agent 未登录导致 `session/new` 返回认证要求（`-32000` /
  `data.category=auth`）时，服务端返回 `401` 与 `code: "auth_required"`、`agentId`、`authMethods`，并广播
  `agent.auth` 事件。
- Web 的新建会话页、Agent 页与会话页按认证方式渲染按钮；点击后调用 ACP `authenticate`。认证期间 agent 发送的
  登录链接（任意通知参数里的 `authUrl` 或 `url`，以及可选 `provider`）会通过 `agent.auth` 事件推送到前端展示。
- 新建会话认证成功后前端自动重试创建会话；会话内 prompt 遇到认证要求时发出 `session.auth` 事件，认证成功后服务端
  发送空 `methods` 的 `session.auth` 清除认证卡片。

## 导入已有会话

- `GET /api/agents/:id/sessions` 调用 `session/list` 并返回当前 agent 的会话列表（含 `imported` 标记）。
- `POST /api/sessions/import` 用 `session/load` 或 `session/resume` 恢复会话并写入本地会话：agent 支持 `session/load` 时优先使用（回放历史），仅支持 `session/resume` 时使用 resume（不重放历史更新）；两者都不支持时返回错误。
- 恢复/导入失败时错误消息会保留 agent 返回的可读详情（如 `data.details`）；若 agent 报告会话被其他进程占用（例如 dsh 的 `is already owned by an active write handle`），需先在原 agent 中关闭该会话或改选其他会话。
- 同一 ACP sessionId 已存在时直接返回本地会话，不重复创建。
- 服务重启后恢复已有本地事件的会话，或重开 CLOSED 会话时，系统以静默方式调用 `session/load` 并丢弃历史回放更新，避免本地时间线重复；新导入会话仍正常接收回放。

## 时间线

- `agent_message_chunk` / `agent_thought_chunk` 按 `messageId` 合并；
- `tool_call` / `tool_call_update` 按 `toolCallId` 合并状态与内容；
- `plan` / `plan_update` / `plan_removed` 按 `planId` 维护；
- `notice` 统一映射为 `message` 字段，支持默认权限策略等本地 notice；
- 未知 `sessionUpdate` 忽略，保证向前兼容；
- 用户消息由本地 `user.prompt` 事件渲染，忽略 agent 的 `user_message_chunk` 回显，避免重复。
