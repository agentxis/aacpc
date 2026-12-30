## Context

ACP 的 JSON-RPC 错误是 `{ code, message, data? }`。部分 agent 使用通用 `message`（如 `Internal error`）并把可诊断信息放在 `data` 里。dsh 的 `session/resume` 在会话被其他进程持有时抛出的错误正是这种结构。`AcpConnection` 目前直接向 `AgentManager` 抛 SDK 的 `RequestError`，后者和 HTTP 层只读取 `error.message`。

## Goals / Non-Goals

**Goals:**
- 恢复/导入会话失败时，用户能看到 agent 提供的具体原因。
- 没有 `data` 详情时保持现有错误行为不变。

**Non-Goals:**
- 不针对特定 agent 的错误文案做硬编码翻译。
- 不改变其它 ACP 方法（prompt、config 等）的错误处理。
- 不尝试自动关闭或抢占原 agent 中正在使用的会话。

## Decisions

- 在 `acp-connection.ts` 增加 `acpErrorDetail()` 与 `withAcpErrorDetail()`：按 `data` 字符串 → `data.details` → `data.detail` → `data.message` 顺序提取非空文本，并在原错误消息不含该文本时以中文冒号拼接。
- 在 `restoreSession()` 的 `try/catch` 中调用 `withAcpErrorDetail()`，统一覆盖 `session/load` 与 `session/resume`，从而覆盖导入、重开和懒加载三条路径。
- 保留原 `Error` 对象（包括 `code`/`data`/堆栈），只补充 `message`，不额外包装错误类。

## Risks / Trade-offs

- 不同 agent 的 `data` 形状可能不同；按常见字段提取，无法识别时回退到原消息。
- 错误文本会变长；对用户而言比通用的 `Internal error` 更有用。
- 被其它进程占用的会话无法通过 ACP 恢复；该方案只改善提示，不绕过 agent 的互斥锁。
