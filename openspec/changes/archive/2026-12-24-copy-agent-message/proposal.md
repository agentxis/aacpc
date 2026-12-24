# Proposal

## Why

Web UI 中 agent 回复消息不支持整体直接复制，只能手动选中文本；包含 Markdown 标记与代码块的长回复很容易复制不全。

## What Changes

- 在 agent 回复消息的气泡下方增加复制按钮，仅 agent 回复显示；复制内容为消息原始 Markdown 文本 `item.text`，成功后按钮短暂显示已复制状态。
- 在 `@aacpc/components` 新增 `copyText()`：安全上下文优先使用 `navigator.clipboard.writeText`，不可用或被拒绝时回退到临时 textarea 与 `document.execCommand("copy")`，并恢复原焦点、清理临时节点。
- 新增 `AcpCopyButton`，并在六种语言词典补充 `acp.chat.copy` / `acp.chat.copied`。
- 补充 `copyText` 与聊天视图的组件测试。

## Capabilities

### Modified Capabilities

- `web-client`: agent 回复消息 SHALL 提供复制按钮并复制原始 Markdown 文本；复制能力 SHALL 在 Clipboard API 不可用或被拒绝时回退。

## Impact

- 修改 `packages/components` 的复制工具、ACP 组合件、i18n 词典与测试。
- 不改变 ACP 协议、会话数据结构与后端接口。
