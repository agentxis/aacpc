## ADDED Requirements

### Requirement: 代码块操作按钮可用性与降级

AACPC Web 界面的代码块复制与下载按钮 SHALL 在真实鼠标点击下可被命中并触发操作；构建产物 SHALL 包含 Streamdown 操作栏依赖的 `pointer-events-auto` 工具类。代码块复制 SHALL 优先使用 `navigator.clipboard.writeText`，在 Clipboard API 不可用或 `writeText` 被拒绝时 SHALL 回退到 `document.execCommand("copy")`。代码块下载 SHALL 在触发下载后延迟释放其 Blob URL，不得在点击后同步回收。复制与下载的成功和失败 SHALL 通过可见的内联反馈或 toast 告知用户；代码块操作按钮标签与反馈文案 SHALL 提供 zh/en/ar/fr/ru/es 六种语言。

#### Scenario: 操作按钮可被点击

- **WHEN** 用户在局域网 HTTP 等非安全上下文打开包含代码块的回复
- **THEN** 代码块复制与下载按钮接收真实鼠标点击并触发操作
- **AND** 构建后的 CSS 包含 `.pointer-events-auto`

#### Scenario: 非安全上下文复制回退

- **WHEN** `navigator.clipboard` 不可用或其 `writeText` 拒绝复制
- **THEN** 回退到 `document.execCommand("copy")` 完成复制
- **AND** 成功后显示已复制反馈

#### Scenario: 下载延迟释放 Blob URL

- **WHEN** 用户点击代码块下载按钮
- **THEN** 先触发文件下载
- **AND** Blob URL 在延迟后才被 `URL.revokeObjectURL` 释放

#### Scenario: 失败可见

- **WHEN** 代码块复制或下载失败
- **THEN** 界面显示复制失败或下载失败的内联反馈

#### Scenario: 操作标签本地化

- **WHEN** 界面语言切换为任一支持语言
- **THEN** 代码块复制、下载与已复制标签显示对应语言文案
