## Context

`AcpMarkdown` 使用 Streamdown 渲染 Markdown。Streamdown 的代码块操作栏外层为 `pointer-events-none`，内层按钮依赖 `pointer-events-auto` 恢复点击，但 Tailwind 只扫描 AACPC 源码，不扫描 Streamdown 产物；复制按钮只调用 `navigator.clipboard.writeText`；下载工具同步 `URL.revokeObjectURL`；且 AACPC 未传入 `translations` 与错误回调。

## Goals / Non-Goals

**Goals:**
- 代码块复制/下载按钮在真实鼠标点击下生效（包括局域网 HTTP 非安全上下文）。
- 复制失败自动回退；下载延迟回收 Blob URL；成功/失败反馈可见。
- 代码块复制/下载标签与反馈文案支持六种语言。

**Non-Goals:**
- 不 fork 或修改 `node_modules` 中的 Streamdown。
- 不改变表格、图片或 Mermaid 控件的行为（本次仅保证代码块与操作栏可点击）。

## Decisions

- **生成缺失的实用类**：在 `globals.css` 使用 Tailwind v4 的 `@source inline("pointer-events-auto")`，构建产物中已确认生成 `.pointer-events-auto{pointer-events:auto}`。
- **接管操作按钮**：通过 `components.code` 包装 `defaultComponents.code`，在包裹层监听 `onClickCapture` 并在捕获阶段拦截 `[data-streamdown="code-block-copy-button"]` 与 `[data-streamdown="code-block-download-button"]` 的点击；代码文本从 hast `node` 提取，避免依赖渲染后的 DOM 文本。
- **复制**：复用 `copyText()`，安全上下文优先 Clipboard API，不可用/拒绝时回退 `document.execCommand("copy")`。
- **下载**：新增 `downloadTextFile()`，创建 Blob URL、触发隐藏 `<a download>` 后延迟 `OBJECT_URL_REVOKE_DELAY_MS`（1000ms）再 `URL.revokeObjectURL`。
- **反馈**：包装层在代码块内渲染 `role="status"` 的内联提示，成功显示已复制/已下载，失败显示复制失败/下载失败，2 秒后自动消失。
- **i18n**：向 Streamdown 传 `translations`（`copyCode`、`downloadFile`、`copied`），并在六语言词典新增 `acp.code.copy/download/copied/downloaded/copyFailed/downloadFailed`。

## Risks / Trade-offs

- 通过 `onClickCapture` 拦截会绕过 Streamdown 内部的已复制图标状态，改由 AACPC 内联状态提示呈现；按钮标签与功能保持一致。
- 下载文件名由 AACPC 依据代码块语言生成（如 `file.ts`），与 Streamdown 内置映射在少数冷门语言上可能不同；未识别语言回退为 `file.txt`。
- Streamdown 升级后若调整按钮的 `data-streamdown` 属性或内部结构，需要同步检查该包装层。
