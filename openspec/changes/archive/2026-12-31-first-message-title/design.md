## Context

见 proposal.md。会话名称由 `AgentManager.newSession` 写入 SQLite，`prompt` 在发送用户事件前已通过 `updateStatus` 更新会话状态。当前未指定标题时名称为 `agentName · 创建时间`。

## Decisions

- 不新增数据库字段：自动默认名称由 `createdAt` 与 `agentName` 确定性生成（`agentName · toLocaleString("zh-CN")`），首条 prompt 时通过 `eventCount === 0` 且名称等于该默认值判定「仍为自动标题」。
- 新建会话时用同一个 `Date` 同时生成 `createdAt` 与默认名称，避免跨秒导致判定不一致。
- 标题摘要函数放在 core：压缩空白、按 Unicode 码点截断到 80 字符并加 `…`。
- 在 `prompt` 更新 `RUNNING` 状态的同一次 `updateStatus` 中写入新标题，一次持久化并广播 `session.status`，前端侧边栏与标题栏随之刷新。

## Risks / Trade-offs

- [用户显式把空会话命名为恰好与自动默认格式相同的字符串] → 极罕见；接受该差异。
- [历史版本中在跨秒边界创建的自动名称可能与按 `createdAt` 计算的结果差 1 秒] → 仅影响升级前尚未发送消息的旧会话，可手动重命名；接受该差异。
