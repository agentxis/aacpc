## Context

聊天时间线由 `@aacpc/components` 的 `AcpChatView` 渲染，`@aacpc/components` 也会被下游面板复用。agent 回复以 `TimelineItem` 的 `agent` 项表示，`item.text` 保存原始 Markdown 文本。

## Goals / Non-Goals

**Goals:**
- 每条 agent 回复提供整体复制能力，复制原始 Markdown 而非渲染后的 DOM 文本。
- 复制在安全上下文与非安全上下文（局域网 HTTP）都可用，并恢复焦点、清理临时节点。
- 复制成功有短暂状态反馈，六种语言文案完整。

**Non-Goals:**
- 不为用户消息、思考、工具调用等其他时间线项添加复制按钮。
- 不改变 Markdown 渲染或代码块内操作按钮的语义（代码块操作在独立 change 中处理）。

## Decisions

- `copyText(text)` 优先调用 `navigator.clipboard.writeText`；不可用或 reject 时回退到隐藏 textarea + `document.execCommand("copy")`。
- 回退路径记录当前焦点与选区，复制结束后移除 textarea、恢复焦点与选区。
- `AcpCopyButton` 使用 `Button`（`ghost` / `xs`）、`CopyIcon` / `CheckIcon`，复制成功后 2 秒恢复初始文案；组件卸载时清理定时器。
- `AcpChatView` 将 agent 分支拆为 `AgentMessage`，在气泡下方使用 `MessageFooter` 放置复制按钮。
- `acp.chat.copy` / `acp.chat.copied` 补齐 zh/en/ar/fr/ru/es。

## Risks / Trade-offs

- `document.execCommand("copy")` 已标记为过时，但在非安全上下文仍是可用的回退手段；后续可随浏览器能力演进移除。
- 复制失败时按钮不显示成功状态；界面已有其他错误反馈渠道，本次不额外弹窗。
