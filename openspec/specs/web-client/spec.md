# web-client Specification

## Purpose
AACPC 浏览器界面通过带启动令牌的 REST 与 WebSocket 连接本地服务，提供会话与工作区管理、ACP 聊天时间线、权限与 Elicitation 交互，以及 agent 与设置界面。本能力定义这些界面行为的可观察契约，不规定 React 组件层级。

## Requirements

### Requirement: 浏览器令牌处理

浏览器客户端 SHALL 在页面加载时从 URL 查询参数 ?token= 读取访问令牌，将其保存到本地存储，并从地址栏 URL 中移除该参数。后续 API 请求 SHALL 在 X-AACPC-Token 请求头中携带该令牌，WebSocket 连接 SHALL 使用该令牌；本地存储中没有令牌时，API 请求 SHALL 失败并提示通过带令牌的本地地址访问。

#### Scenario: 首次带令牌访问

- **WHEN** 浏览器打开服务打印的带 ?token= 的 URL
- **THEN** 客户端保存令牌并从地址栏移除 token 参数
- **AND** 后续请求携带该令牌

#### Scenario: 刷新页面后保留令牌

- **WHEN** 用户刷新已保存令牌的页面
- **THEN** 客户端从本地存储读取令牌并继续访问 API

#### Scenario: 缺少令牌

- **WHEN** 本地存储没有令牌且用户发起 API 请求
- **THEN** 客户端显示缺少访问令牌的错误提示

### Requirement: Agent 消息复制按钮

AACPC Web 界面 SHALL 在每条 agent 回复消息下方提供复制按钮，且 SHALL NOT 在用户消息、思考、工具调用等其他时间线项上显示。复制按钮 SHALL 复制该条回复的原始 Markdown 文本 `item.text`，保留 Markdown 标记、代码块等内容且不截断；复制成功后按钮 SHALL 短暂显示已复制状态。复制 SHALL 优先使用 `navigator.clipboard.writeText`；当 Clipboard API 不可用或 `writeText` 被拒绝时，SHALL 自动回退到临时 textarea 与 `document.execCommand("copy")`，并恢复原焦点、清理临时节点。复制按钮文案 SHALL 提供 zh/en/ar/fr/ru/es 六种语言。

#### Scenario: 仅 agent 回复显示复制按钮

- **WHEN** 时间线同时包含用户消息、思考、工具调用与 agent 回复
- **THEN** 只有 agent 回复显示复制按钮

#### Scenario: 复制原始 Markdown

- **WHEN** 用户点击 agent 回复的复制按钮
- **THEN** 复制内容为该消息完整的原始文本 `item.text`
- **AND** Markdown 标记与代码块内容保持原样且不被截断
- **AND** 按钮短暂显示已复制状态

#### Scenario: 非安全上下文回退

- **WHEN** 页面处于局域网 HTTP 等非安全上下文，`navigator.clipboard` 不可用或其 `writeText` 被拒绝
- **THEN** 复制自动回退到 `document.execCommand("copy")`
- **AND** 临时 textarea 被清理且原焦点恢复

#### Scenario: 全部复制方式失败

- **WHEN** Clipboard API 不可用或拒绝且 `document.execCommand("copy")` 也失败
- **THEN** 复制操作返回失败且不显示已复制状态

### Requirement: 会话与工作区界面

Web 界面 SHALL 按目录展示工作区与会话，并支持注册、重命名与移除工作区，以及会话的置顶、重命名、归档、取消归档、关闭、重开与删除。界面 SHALL 区分关闭、归档与删除的含义，并通过说明对话框与确认对话框告知用户对本地与 agent 侧数据的影响。界面 SHALL 提供会话搜索与过滤、按最近活动排序工作区，并展示工作区内的会话数量。

#### Scenario: 按目录查看会话

- **WHEN** 用户打开主界面
- **THEN** 界面按工作区展示其会话并显示会话计数

#### Scenario: 管理工作区

- **WHEN** 用户注册、重命名或移除工作区
- **THEN** 界面通过 API 更新工作区列表并刷新展示

#### Scenario: 管理会话

- **WHEN** 用户置顶、重命名、归档或删除会话
- **THEN** 界面调用对应 API 并更新会话列表与归档视图

#### Scenario: 查看操作说明

- **WHEN** 用户打开会话操作说明
- **THEN** 界面分别解释关闭、归档与删除的效果及数据保留方式

### Requirement: 聊天时间线与流式更新

聊天界面 SHALL 呈现用户消息、agent 消息与思考、工具调用、计划、终端输出与错误，并在消息和思考生成时流式追加文本。进入会话时，界面 SHALL 首屏只请求最新一页事件（默认 200 条）并与会话详情并行加载；按会话提供最近 10 个会话的 LRU 缓存，切回已访问会话时 SHALL 直接命中缓存并仅用 since 补齐期间新增的事件。向上滚动时 SHALL 使用 before 加载更早历史；WebSocket 重连后 SHALL 使用 since 补齐断线期间的事件。加载完成前收到的实时事件 SHALL 按 seq 合并去重，同一事件不得重复显示。同一 messageId 的文本分片 SHALL 合并到同一条目，tool_call_update SHALL 更新对应工具调用，重复的用户消息回显 SHALL 被忽略。事件归一化 SHALL 使用按业务键索引的线性复杂度实现；折叠的 trace/tool 详情 SHALL 不挂载其子内容。

#### Scenario: 流式显示 agent 回复

- **WHEN** agent 通过多个分片持续返回同一 messageId 的文本
- **THEN** 界面在单个消息条目中追加文本并保持流式状态直到回合结束

#### Scenario: 加载历史与实时事件合并

- **WHEN** 用户进入会话时历史事件尚未加载完成但 WebSocket 已收到新事件
- **THEN** 界面在历史加载完成后合并两部分事件
- **AND** 相同 seq 的事件只出现一次

#### Scenario: 会话缓存命中

- **WHEN** 用户切回最近访问过的会话
- **THEN** 界面立即使用缓存的事件与元数据渲染
- **AND** 随后只请求 seq 大于缓存最大 seq 的事件补齐

#### Scenario: 向上加载更早历史

- **WHEN** 用户向上滚动到已加载事件顶部且 hasMore 为 true
- **THEN** 界面请求 before=oldestSeq 的事件并追加到时间线顶部

#### Scenario: 重连补齐

- **WHEN** WebSocket 断开后重新连接
- **THEN** 界面按 since=已加载最大持久 seq 获取缺失事件并合并去重

#### Scenario: 工具调用状态更新

- **WHEN** 同一 toolCallId 收到新的 tool_call_update
- **THEN** 界面更新该工具调用的状态与内容，不新增重复卡片

#### Scenario: 折叠内容不挂载

- **WHEN** 思考或工具详情处于折叠状态
- **THEN** 其内部的 Markdown/代码块组件不挂载，展开后才渲染

#### Scenario: 错误展示

- **WHEN** 会话收到错误事件或 agent 进程异常
- **THEN** 界面显示错误信息并结束当前流式状态

### Requirement: 权限与 Elicitation 交互

界面 SHALL 将 ACP 权限请求与 Elicitation 直接渲染在对话流中，不得使用阻塞切换会话的全屏模态弹窗。权限卡片 SHALL 包含工具调用信息与可用选项；用户选择选项或取消后，界面 SHALL 通过 API 提交对应 optionId 或 null。Elicitation 卡片 SHALL 支持文本、数字、布尔与枚举字段（`enum`/`enumNames`/`oneOf`）、必填校验以及 accept、decline、cancel；界面 SHALL 在加载会话时恢复服务端仍待处理的权限与 Elicitation 请求，并在收到 resolved 事件后移除。

#### Scenario: 用户批准权限请求

- **WHEN** 界面收到 permission.request 且用户点击某个选项
- **THEN** 界面调用权限响应 API 并提交该选项的 optionId
- **AND** 对应的待处理权限请求被移除

#### Scenario: 用户取消权限请求

- **WHEN** 用户关闭或取消权限请求
- **THEN** 界面提交 null 作为权限响应

#### Scenario: 提交 Elicitation

- **WHEN** 界面收到 elicitation.request 且用户提交表单或取消
- **THEN** 界面调用 Elicitation 响应 API 并提交 accept、decline 或 cancel 结果

#### Scenario: 切换会话不被阻塞

- **WHEN** 对话存在待处理的权限或 Elicitation 请求
- **THEN** 界面仍允许切换到其他会话或新建会话页面
- **AND** 返回原会话时仍能看到待处理请求

#### Scenario: 刷新后恢复待处理请求

- **WHEN** 页面刷新或重新进入存在待处理请求的会话
- **THEN** 界面从会话详情恢复权限与 Elicitation 卡片

### Requirement: Elicitation 多选字段

AACPC Web 界面的 Elicitation 卡片 SHALL 支持 `type: "array"` 的多选枚举字段：选项来自 `items.anyOf`（带 `title` 的 `{ const, title }` 列表）或 `items.enum` 与可选 `items.enumNames`。该类字段 SHALL 渲染为复选框组并显示字段 `title` 与 `description`，支持 `default` 值，字段值 SHALL 为 `string[]`。提交时 SHALL 将选中的 const 值数组写入 `content[field]`。空数组 SHALL 视为缺失：必填字段为空数组时 SHALL NOT 允许提交，且提交内容 SHALL NOT 包含空数组。独立的 `question_N_custom` 等字符串字段与现有单选、布尔、数字、整数字段渲染 SHALL 保持不变。

#### Scenario: 多选 anyOf 选项并提交数组

- **WHEN** Elicitation schema 包含 `type: "array"` 且 `items.anyOf` 提供「选项 A」「选项 B」「选项 C」
- **THEN** 界面渲染可勾选的选项组
- **AND** 用户选中「选项 A」与「选项 C」并提交时，`content` 中对应字段为 `["A", "C"]`

#### Scenario: items.enum 与 enumNames 多选

- **WHEN** Elicitation schema 的数组字段使用 `items.enum` 与 `items.enumNames`
- **THEN** 界面按 `enumNames` 显示选项标签并按 `enum` 值提交数组

#### Scenario: 空数组视为缺失

- **WHEN** 必填数组字段没有任何选项被选中
- **THEN** 表单不提交
- **AND** 可选数组字段为空数组时，提交内容不包含该字段

#### Scenario: 保留自定义字符串字段

- **WHEN** schema 同时包含 `question_0` 数组字段与 `question_0_custom` 字符串字段
- **THEN** 用户填写的 `question_0_custom` 值仍按字符串提交

### Requirement: Agent 管理与设置界面

Agent 页面 SHALL 列出内置预设与已配置 agent，显示预设的安装状态与安装提示，并支持新增、编辑和删除 agent 配置、测试启动、终止进程与执行认证。设置页面 SHALL 允许用户修改主题、默认工作目录、默认 Agent、默认模型、默认权限策略、是否显示思考过程与是否显示工具输出，并将配置保存到服务端。界面 SHALL 提供导入 agent 已有会话的入口。

#### Scenario: 浏览 agent 预设

- **WHEN** 用户打开 Agent 页面
- **THEN** 界面展示预设目录、安装状态与安装提示

#### Scenario: 编辑自定义 agent

- **WHEN** 用户新增或编辑一个自定义 agent
- **THEN** 界面通过 API 保存命令、参数、环境变量与显示名称
- **AND** 刷新后仍显示已保存配置

#### Scenario: 保存设置

- **WHEN** 用户修改主题、默认工作目录、默认 Agent、默认模型或默认权限
- **THEN** 界面通过 API 保存配置并在后续启动中保持生效

#### Scenario: 导入已有会话

- **WHEN** 用户在新建会话页打开导入对话框并选择 agent 的已有会话
- **THEN** 界面调用导入 API 并跳转到导入后的会话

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

### Requirement: 界面语言与本地化

AACPC Web 界面 SHALL 为 AACPC 自有文案提供联合国六种官方语言：阿拉伯语（`ar`）、中文（`zh`）、英语（`en`）、法语（`fr`）、俄语（`ru`）与西班牙语（`es`）。设置页 SHALL 提供语言选择：`auto`（跟随浏览器）与上述六种语言，选择结果 SHALL 保存到服务端配置并在刷新后生效。选择 `auto` 时 SHALL 按浏览器首选语言匹配支持的语言（如 `zh-CN` → `zh`、`fr-CA` → `fr`、`ar-EG` → `ar`）；浏览器语言不受支持时 SHALL 回退英语。切换语言后界面文案、`<html lang>` 与 `<html dir>` SHALL 无需刷新页面即可更新。阿拉伯语界面 SHALL 使用 `dir="rtl"`，其余语言使用 `dir="ltr"`，布局 SHALL 按逻辑方向适配 RTL。由 ACP SDK 或 agent 返回的内容（会话标题、工具名、权限选项名称、agent 回复等）不要求翻译。

#### Scenario: 默认跟随浏览器语言

- **WHEN** 用户首次打开界面且配置为 `auto`
- **THEN** 浏览器首选语言为中文时界面显示中文
- **AND** 浏览器首选语言为英语、法语、俄语、西班牙语或阿拉伯语时界面显示对应语言
- **AND** 浏览器语言不受支持时界面显示英文

#### Scenario: 在设置中选择语言

- **WHEN** 用户在设置页选择 English 并保存设置
- **THEN** 界面文案与 `<html lang>` 切换为英文
- **AND** 刷新页面后仍保持英文

#### Scenario: 阿拉伯语从右到左

- **WHEN** 用户将界面语言切换为阿拉伯语
- **THEN** `<html dir>` 为 `rtl`，`<html lang>` 为 `ar`
- **AND** 侧边栏、弹出层与方向性图标按 RTL 方向呈现

#### Scenario: 共享组件支持多语言

- **WHEN** 共享组件在传入任一支持语言 `Locale` 的本地化 Provider 中渲染
- **THEN** 组件中的 AACPC 文案显示对应语言
- **AND** Provider 暴露与语言一致的 `direction`
- **AND** 未提供 Provider 时默认保持中文

#### Scenario: 不翻译 agent 内容

- **WHEN** 界面处于非中文语言且 agent 返回中文回复、工具名或权限选项名称
- **THEN** 这些由 agent 提供的内容按原样展示

### Requirement: 会话配置来源优先级

AACPC Web 会话头部 SHALL 以 `configOptions` 字段作为会话配置的权威来源：当会话元数据存在 `configOptions` 字段时，SHALL 仅渲染 `configOptions` 对应的选择器，且 SHALL NOT 同时渲染 legacy `modes` 下拉框；仅当 `configOptions` 字段不存在且 `modes` 含可用模式时，SHALL 回退渲染 legacy 模式选择框；两者都不存在时 SHALL NOT 渲染模式/配置选择器。配置选择器 SHALL 使用受控值渲染，并在 `session/set_config_option` 响应同步或 `config_option_update` 更新会话状态后显示最新值。

#### Scenario: configOptions 与 legacy modes 同时存在

- **WHEN** 会话元数据同时包含 `configOptions`（含 `category: "mode"` 的模式项）与 legacy `modes`
- **THEN** 会话头部只渲染一个来自 `configOptions` 的选择器
- **AND** 不渲染 legacy `modes` 下拉框

#### Scenario: 仅 legacy modes 存在

- **WHEN** 会话元数据只有 legacy `modes` 而没有 `configOptions`
- **THEN** 界面继续渲染 legacy 模式选择框
- **AND** 选择模式触发原有的设置模式回调

#### Scenario: 仅 configOptions 存在

- **WHEN** 会话元数据只有 `configOptions` 而没有 legacy `modes`
- **THEN** 界面正常渲染 `configOptions` 选择器

#### Scenario: 两者都不存在

- **WHEN** 会话元数据既没有 `configOptions` 也没有可用的 legacy `modes`
- **THEN** 界面不渲染模式/配置选择器

#### Scenario: 配置值同步

- **WHEN** 用户切换配置项且会话元数据中的 `configOptions` 选中值随之更新
- **THEN** 选择器显示新的当前值
- **AND** legacy 模式选择框更新时同样显示新的当前模式

### Requirement: 定时任务管理界面

Web SHALL 提供定时任务视图，展示任务标题、状态、下一次触发时间、目标会话或 agent/cwd、权限策略以及最近一次投递结果或错误；SHALL 支持创建、编辑、暂停/恢复、删除与立即执行。创建/编辑表单 SHALL 包含标题、prompt、时间规则（at/after/every/daily/weekly/cron/rrule）、时区、目标类型与目标会话/agent 选择。会话时间线 SHALL 对带 scheduleId 的 user prompt 展示定时任务标记。

#### Scenario: 查看任务列表

- **WHEN** 用户打开定时任务视图
- **THEN** 页面列出全部任务及其状态、下一次触发与最近投递信息

#### Scenario: 新建任务

- **WHEN** 用户在表单填写合法字段并提交
- **THEN** 任务创建成功并出现在列表中

#### Scenario: 暂停恢复与删除

- **WHEN** 用户对任务执行暂停、恢复或删除
- **THEN** 列表与状态随服务端结果更新

#### Scenario: 定时消息标记

- **WHEN** 会话时间线渲染带定时来源的用户消息
- **THEN** 消息旁展示定时任务标识

### Requirement: Agent 认证与登录界面

Web 界面 SHALL 在新建会话或 Agent 操作因 `auth_required` 失败时展示 agent 提供的认证方式，并 SHALL 允许用户逐个选择并调用 ACP 认证。认证进行期间界面 SHALL 展示等待状态；当服务端推送认证 URL 时，界面 SHALL 展示可打开的登录链接。认证成功后界面 SHALL 清除认证提示并自动重试原先的新建会话操作。已存在会话在 prompt 收到认证要求时 SHALL 同样展示认证方式与登录链接，认证成功后提示用户重试。新增文案 SHALL 覆盖 zh、en、ar、fr、ru、es 六种语言。

#### Scenario: 新建会话触发认证
- **WHEN** 用户新建会话时服务端返回 `auth_required` 与认证方式
- **THEN** 界面展示认证方式按钮而不是只显示通用错误
- **AND** 用户点击某个方式后调用认证接口

#### Scenario: 展示登录链接
- **WHEN** 认证过程中服务端推送包含 `authUrl` 的认证事件
- **THEN** 界面展示可点击的登录链接
- **AND** 认证未完成时显示等待状态

#### Scenario: 认证成功后重试
- **WHEN** 认证接口成功返回
- **THEN** 界面清除认证提示并自动重试创建会话
- **AND** 若创建成功则进入新会话

#### Scenario: 会话内需要认证
- **WHEN** 已存在会话收到 `session.auth` 事件
- **THEN** 界面展示认证方式与登录链接
- **AND** 认证成功后该认证提示消失

### Requirement: 会话列表快捷操作

AACPC Web 界面 SHALL 在侧边栏会话列表的每个会话行提供会话相关快捷操作。鼠标悬停或键盘聚焦会话行时，界面 SHALL 显示置顶/取消置顶与归档/取消归档快捷按钮；每行 SHALL 始终显示可打开行菜单的「更多」按钮。行菜单 SHALL 提供置顶/取消置顶、重命名、关闭/恢复会话、复制 Session ID、归档/取消归档与删除会话（永久）。归档会话 SHALL 不显示置顶与关闭/恢复项，仅提供重命名、复制 Session ID、取消归档与删除。快捷操作按钮与菜单项被点击时 SHALL NOT 触发会话导航。归档与删除 SHALL 先展示确认对话框；操作成功后界面 SHALL 刷新会话列表与工作区列表；对当前打开的会话执行归档或删除后 SHALL 返回首页。操作失败时界面 SHALL 通过 toast 展示错误信息。行操作按钮 SHALL 提供包含会话标题的无障碍名称，新增文案 SHALL 提供 zh/en/ar/fr/ru/es 六种语言。

#### Scenario: 悬停显示快捷按钮

- **WHEN** 用户将鼠标悬停在侧边栏的某个会话行上或通过键盘聚焦该行
- **THEN** 该行显示置顶/取消置顶与归档/取消归档快捷按钮
- **AND** 每行的「更多」按钮始终可见
- **AND** 点击快捷按钮不会跳转到该会话

#### Scenario: 行菜单管理会话

- **WHEN** 用户打开会话行的「更多」菜单
- **THEN** 菜单提供置顶/取消置顶、重命名、关闭/恢复会话、复制 Session ID、归档/取消归档与删除会话
- **AND** 选择重命名会打开预填当前标题的重命名对话框并保存新标题
- **AND** 选择置顶、关闭或恢复会调用对应 API 并刷新列表

#### Scenario: 复制 Session ID

- **WHEN** 用户点击行菜单中的「复制 Session ID」
- **THEN** 界面复制该会话的完整 ID 并显示成功提示
- **AND** 复制失败时显示失败提示

#### Scenario: 归档与取消归档

- **WHEN** 用户点击归档快捷按钮或行菜单中的归档项
- **THEN** 界面展示归档确认对话框并在确认后归档该会话
- **AND** 归档成功后该会话从默认列表隐藏
- **WHEN** 用户在归档视图中点击取消归档
- **THEN** 界面取消归档该会话并刷新列表

#### Scenario: 删除会话

- **WHEN** 用户点击行菜单中的删除会话项
- **THEN** 界面展示永久删除确认对话框
- **AND** 确认后删除该会话并刷新列表
- **AND** 若删除的是当前打开会话则返回首页

#### Scenario: 归档会话的行菜单

- **WHEN** 用户打开已归档会话行的「更多」菜单
- **THEN** 菜单不提供置顶与关闭/恢复项
- **AND** 提供重命名、复制 Session ID、取消归档与删除会话

#### Scenario: 快捷操作失败提示

- **WHEN** 快捷操作被服务端拒绝（例如会话被活动定时任务引用）
- **THEN** 界面保留当前列表状态并通过 toast 展示服务端错误信息
