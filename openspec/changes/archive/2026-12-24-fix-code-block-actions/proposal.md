# Proposal

## Why

在 0.1.5 的局域网 HTTP 部署中，代码块操作按钮可见但点击无反应：Streamdown 操作栏依赖的 `pointer-events-auto` 未被 Tailwind 生成；非安全上下文下复制按钮直接报错且无回退；下载在触发后同步回收 Blob URL，部分浏览器会取消下载；同时缺少可见的成功/失败反馈与中文等界面语言标签。

## What Changes

- 在 `packages/components/src/styles/globals.css` 增加 `@source inline("pointer-events-auto")`，让 Streamdown 代码块与 Mermaid 操作栏按钮可被点击。
- 接管 Streamdown 代码块操作按钮：复制使用 `copyText`（Clipboard API 优先，失败或不可用时回退 `document.execCommand("copy")`）；下载改为创建 Blob URL 后延迟释放，避免下载被取消。
- 为复制与下载提供内联 `role="status"` 可见反馈，成功与失败均有提示。
- 通过 Streamdown `translations` 将代码块复制/下载标签与已复制文案接入 AACPC 六语言 i18n，并新增 `acp.code.*` 文案。
- 补充 markdown 代码块操作测试。

## Capabilities

### Modified Capabilities

- `web-client`: 代码块操作按钮 SHALL 可被点击；复制 SHALL 在非安全上下文回退；下载 SHALL 延迟释放 Blob URL；成功与失败 SHALL 有可见反馈；标签 SHALL 提供六种语言。

## Impact

- 修改 `packages/components` 的 Markdown 组合件、样式、i18n 词典、下载/剪贴板工具与测试。
- 不改变 ACP 协议、服务端接口与 Streamdown 依赖版本。
