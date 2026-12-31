# acp-runtime Specification

## Purpose
AACPC 把本机 ACP agent 作为子进程启动，通过 ACP v1 的 stdio JSON-RPC 与会话交互，并把协议更新、权限、Elicitation、文件与终端能力接入客户端。本能力定义这些交互中外部可观察的行为和失败语义。

## Requirements

### Requirement: ACP v1 初始化与能力声明

AACPC SHALL 以 stdio JSON-RPC 启动配置的 agent，并在初始化时声明 ACP 协议版本 1。若 agent 返回的协议版本不是 1，系统 SHALL 关闭该连接并报告启动失败。客户端 SHALL 仅声明已经实现的 ACP 能力，包括文件读写、终端、计划、会话配置/通知与 Elicitation 的 form 与 url 模式。

#### Scenario: 正常初始化

- **WHEN** 配置的 agent 命令可执行且以协议版本 1 完成 initialize
- **THEN** 系统建立连接并记录其 authMethods
- **AND** 用户可以基于该连接创建会话

#### Scenario: 协议版本不兼容

- **WHEN** agent 在 initialize 响应中返回非 1 的协议版本
- **THEN** 系统关闭该 agent 连接并返回启动失败

#### Scenario: 客户端能力声明

- **WHEN** 客户端向 agent 发送 initialize 请求
- **THEN** clientCapabilities 中的 fs、terminal、plan、session 与 elicitation 字段与已实现能力一致
- **AND** 未实现的能力不会被声明

### Requirement: Agent 进程与会话生命周期

AACPC SHALL 为每个已配置的 agent 至多维护一个活的 ACP 连接；同一 agent 的多个会话 SHALL 复用该连接。新建会话 SHALL 把用户选择的 cwd 传给 session/new。系统 SHALL 拒绝空消息，并 SHALL NOT 在状态为 RUNNING 的会话上接受新的 prompt。取消运行中的 prompt SHALL 发送 session/cancel 且不终止 agent 进程。关闭会话 SHALL 释放对应 ACP 会话。agent 进程退出时，其名下所有未关闭会话 SHALL 变为 CLOSED 并记录退出原因。

#### Scenario: 新建会话使用工作目录

- **WHEN** 用户以有效目录 cwd 为某个已配置 agent 创建会话
- **THEN** 系统向该 agent 发送 session/new 并传入 cwd
- **AND** 会话以 OPEN 状态保存到本地存储

#### Scenario: 拒绝空消息

- **WHEN** 用户发送空或仅空白的 prompt
- **THEN** 系统返回错误且不向 agent 发送 prompt

#### Scenario: 运行中不接受新 prompt

- **WHEN** 某会话正在处理 prompt 且再次收到 prompt
- **THEN** 系统返回错误且不发送第二个 prompt

#### Scenario: 取消不结束进程

- **WHEN** 用户在会话运行中点击取消
- **THEN** 系统发送 session/cancel
- **AND** agent 进程保持运行

#### Scenario: agent 意外退出

- **WHEN** 某个 agent 的子进程退出
- **THEN** 该 agent 名下所有未关闭会话变为 CLOSED 并带有退出原因

### Requirement: 会话恢复

AACPC SHALL 在用户对 CLOSED 会话继续发送消息或显式重开时，先恢复 ACP 会话及其 configOptions：agent 支持 `loadSession` 时 SHALL 优先调用 `session/load`；否则若 agent 声明 `sessionCapabilities.resume`，SHALL 调用 `session/resume`。若 agent 两者均不支持或恢复失败，系统 SHALL 将会话置为 ERROR 并返回可理解的错误，且 SHALL NOT 静默覆盖本地历史。

#### Scenario: 支持会话加载

- **WHEN** 会话处于 CLOSED 且其 agent 支持 `session/load`
- **THEN** 用户在会话中发送消息时系统先加载旧 ACP 会话并更新 configOptions
- **AND** 消息随后被发送给 agent

#### Scenario: 支持会话恢复

- **WHEN** 会话处于 CLOSED 且其 agent 仅声明 `sessionCapabilities.resume`
- **THEN** 用户在会话中发送消息时系统调用 `session/resume` 恢复 ACP 会话并更新 configOptions
- **AND** 本地历史事件仍然保留
- **AND** 消息随后被发送给 agent

#### Scenario: 不支持会话加载

- **WHEN** 用户尝试恢复 CLOSED 会话但其 agent 不支持 `session/load` 或 `session/resume`
- **THEN** 系统将会话状态置为 ERROR 并提示新建会话
- **AND** 本地历史事件仍然保留

#### Scenario: 显式重开

- **WHEN** 用户对 CLOSED 会话执行重开且 agent 支持 `session/load` 或 `session/resume`
- **THEN** 会话恢复为 OPEN 且清空上一次错误

### Requirement: 权限请求与 Elicitation

AACPC SHALL 默认在每次 ACP 权限请求时等待用户选择（`ask` 策略），并 SHALL 支持用户配置 `allow` 或 `deny` 默认权限策略。`allow` SHALL 优先选择 `allow_once`，否则选择其他 `allow_*` 选项；`deny` SHALL 优先选择 `reject_once`，否则选择其他 `reject_*`，不可用时以取消结束。自动处理 SHALL 在会话时间线追加 notice。权限请求 5 分钟未回应 SHALL 以 cancelled 完成。Agent 发起的 Elicitation SHALL 支持 form 与 url 模式、`accept` / `decline` / `cancel`，支持 `enum`、`enumNames` 与 ACP `oneOf` 枚举字段；5 分钟未回应 SHALL 按 cancel 处理。

#### Scenario: 用户批准权限请求

- **WHEN** agent 请求权限且策略为 `ask`、用户选择某个 option
- **THEN** 系统向 agent 返回 selected 结果和该 optionId

#### Scenario: 默认权限策略自动允许

- **WHEN** 默认权限策略为 `allow` 且 agent 请求权限
- **THEN** 系统自动选择 `allow_once`（不存在时选择其他 `allow_*`）并返回 selected 结果
- **AND** 会话时间线追加自动处理 notice

#### Scenario: 默认权限策略自动拒绝

- **WHEN** 默认权限策略为 `deny` 且 agent 请求权限
- **THEN** 系统自动选择 `reject_once` 或其他 `reject_*` 选项，不存在时以 cancelled 结束

#### Scenario: 权限请求超时

- **WHEN** 权限请求在 5 分钟内没有收到用户回应
- **THEN** 系统以 cancelled 结果完成该请求
- **AND** 该请求不再出现在待处理列表中

#### Scenario: 用户取消权限请求

- **WHEN** 用户没有选择任何 option 并取消权限请求
- **THEN** 系统向 agent 返回 cancelled 结果

#### Scenario: Elicitation 超时

- **WHEN** Elicitation 请求在 5 分钟内没有收到用户回应
- **THEN** 系统以 cancel 动作完成该请求

#### Scenario: Elicitation 表单提交

- **WHEN** agent 发起带 `oneOf` 枚举或文本字段的 form Elicitation，用户填写并提交
- **THEN** 系统以 accept 动作及用户填写内容回应 agent

### Requirement: 文件与终端辅助

AACPC SHALL 实现 ACP 文件读写：读取 SHALL 支持可选的行号与行数范围，写入 SHALL 在父目录不存在时创建目录。终端创建 SHALL 应用请求中的环境变量；终端输出 SHALL 限制在配置的输出字节上限内，超出时保留较新的输出并标记 truncated；终止与释放终端 SHALL 终止其子进程树。agent 连接关闭、进程退出或服务关闭时，相关终端进程 SHALL 被清理。

#### Scenario: 读取指定行范围

- **WHEN** agent 请求读取文件并传入 line 与 limit
- **THEN** 系统只返回对应行范围的内容

#### Scenario: 写入时创建父目录

- **WHEN** agent 请求写入的路径所在目录不存在
- **THEN** 系统创建父目录并写入文件内容

#### Scenario: 终端输出超过上限

- **WHEN** 终端输出超过配置的字节上限
- **THEN** 系统只保留较新的输出并将 truncated 标记为 true

#### Scenario: 终止终端

- **WHEN** agent 请求终止或释放终端
- **THEN** 系统终止该终端的子进程树

### Requirement: 会话更新归一化

AACPC SHALL 将 agent 发来的 session/update 归一化到会话时间线：同一 messageId 的 agent 消息与思考分片 SHALL 合并，tool_call_update SHALL 按 toolCallId 合并到已有工具调用，计划更新 SHALL 按 planId 维护。无法识别的更新类型 SHALL 被忽略。用户输入 SHALL 以本地 user.prompt 记录，系统 SHALL 忽略 agent 回显的 user_message_chunk。

#### Scenario: 流式消息分片合并

- **WHEN** 同一 messageId 的 agent_message_chunk 分多次到达
- **THEN** 时间线中该消息只出现一次并累积文本
- **AND** 后续分片追加到同一条目

#### Scenario: 工具调用更新合并

- **WHEN** 先收到 tool_call 再收到同一 toolCallId 的 tool_call_update
- **THEN** 时间线更新既有工具调用而不新增独立条目

#### Scenario: 忽略未知更新

- **WHEN** agent 发送时间线未识别的 sessionUpdate 类型
- **THEN** 系统忽略该更新且不报错

#### Scenario: 不重复显示用户消息

- **WHEN** agent 回显 user_message_chunk
- **THEN** 时间线不新增用户消息
- **AND** 用户消息仍以本地 user.prompt 显示一次

### Requirement: 导入 Agent 已有会话

AACPC SHALL 在 agent 声明 `sessionCapabilities.list` 时通过 `session/list` 分页列出其已有会话并标记本地是否已导入。导入已有会话 SHALL 要求 agent 支持 `session/load` 或 `session/resume`；系统 SHALL 先建立本地会话记录，再优先调用 `session/load` 恢复上下文并记录加载期间的历史更新，或在仅支持 `session/resume` 时调用 `session/resume` 恢复会话状态（不重放历史更新）。加载失败时 SHALL 删除刚建立的本地记录并返回错误。对已存在的本地会话再次导入 SHALL 直接返回已有本地会话。

#### Scenario: 列出已有会话

- **WHEN** 用户请求某个支持 `session/list` 的 agent 的已有会话
- **THEN** 系统返回会话 ID、标题、cwd、更新时间与 `imported` 标记

#### Scenario: 导入已有会话

- **WHEN** 用户选择某个尚未导入的会话且 agent 支持 `session/load`
- **THEN** 系统创建本地会话并调用 `session/load`
- **AND** 加载期间产生的 agent 历史更新被记录到该会话事件中

#### Scenario: 通过 session/resume 导入已有会话

- **WHEN** 用户选择某个尚未导入的会话且 agent 仅声明 `sessionCapabilities.resume`
- **THEN** 系统创建本地会话并调用 `session/resume`
- **AND** 会话恢复为 OPEN 并标记为已导入
- **AND** 本地事件在 agent 不重放历史更新时保持为空，直到产生新的 prompt

#### Scenario: agent 不支持 session/load

- **WHEN** 用户尝试导入会话但 agent 不支持 `session/load` 与 `session/resume`
- **THEN** 系统返回明确错误且不保留本地会话记录

### Requirement: 会话配置项响应同步

AACPC SHALL 在调用 `session/set_config_option` 后优先使用 agent 响应中返回的完整 `configOptions` 更新会话状态；当响应未返回合法 `configOptions` 时 SHALL 回退到本地更新目标配置项的 `currentValue`。`setConfigOption`、`setModel` 与新建会话指定模型 SHALL 立即应用响应返回的 `configOptions`，且 SHALL NOT 依赖后续 `session/update` 通知或其他配置项操作才生效。

#### Scenario: 切换模型立即显示新增配置项

- **WHEN** 用户切换模型且 agent 在 `session/set_config_option` 响应中返回包含 `reasoning_effort` 与 `context_window` 的完整 `configOptions`
- **THEN** 会话状态立即包含这些配置项
- **AND** 无需后续切换权限或其他操作

#### Scenario: 响应缺少配置项时本地回退

- **WHEN** agent 的 `session/set_config_option` 响应未包含 `configOptions`
- **THEN** 系统保留既有配置项并更新被切换配置项的 `currentValue`

#### Scenario: 新建会话指定模型

- **WHEN** 用户新建会话并指定模型，agent 在设置模型的响应中返回新的 `configOptions`
- **THEN** 新建会话的 `configOptions` 立即包含响应返回的配置项

#### Scenario: setModel 同步配置项

- **WHEN** 用户通过 `setModel` 切换模型且 agent 返回新的 `configOptions`
- **THEN** 会话状态立即应用这些配置项

### Requirement: ACP 错误详情透传

AACPC SHALL 在恢复或导入已有会话的 ACP 请求失败时，将 agent 错误负载中的可读详情（字符串形式的 `data`，或 `data.details` / `data.detail` / `data.message`）附加到返回给用户的错误消息中，且 SHALL NOT 仅返回 JSON-RPC 的通用错误标题（如 `Internal error`）。当错误负载没有可读详情时，SHALL 保持原错误消息不变。

#### Scenario: 导入被占用的会话

- **WHEN** agent 对 `session/resume` 返回 `-32603` 错误，消息为 `Internal error`，`data.details` 为 `session "..." is already owned by an active write handle`
- **THEN** 导入接口返回的错误消息包含该 `data.details` 文本
- **AND** AACPC 删除刚建立的本地会话记录

#### Scenario: 详情缺失时保持原错误

- **WHEN** agent 返回的错误没有可读的 `data` 详情
- **THEN** AACPC 保持原错误消息不变

### Requirement: 已有会话恢复不回放历史

当 AACPC 需要恢复一个已有本地事件历史的会话（例如服务重启后的首次 prompt 或重开 CLOSED 会话）时，系统 SHALL 在 `session/load` 期间抑制 agent 回放的历史更新，避免本地时间线重复追加。对于本地尚无事件的新导入会话，系统 SHALL 保持接收 `session/load` 回放以填充时间线。加载返回的 modes/configOptions 仍 SHALL 正常合并到会话元数据。

#### Scenario: 重启后继续已有会话
- **WHEN** 服务重启后用户向已有事件历史的会话发送 prompt
- **THEN** 系统以静默方式执行 `session/load` 并丢弃回放更新
- **AND** 本地会话事件不出现重复历史

#### Scenario: 重开已关闭会话
- **WHEN** 用户重开一个已有事件历史的 CLOSED 会话
- **THEN** 系统静默加载该会话且不追加历史回放

#### Scenario: 导入无本地事件会话
- **WHEN** 用户导入一个本地尚无事件的 agent 已有会话
- **THEN** 系统正常加载并接收历史回放以填充本地时间线

### Requirement: ACP 认证要求与认证 URL

AACPC SHALL 在 ACP 请求返回认证要求错误（JSON-RPC 错误码 `-32000` 或 `data.category` 为 `auth`）时，识别为需要认证而不是普通执行错误。此时系统 SHALL 保留该连接已声明的 `authMethods` 供客户端完成认证。当 agent 通过通知发送认证 URL（参数包含 `authUrl` 或 `url`）时，系统 SHALL 记录该 URL 与可选的 `provider`，并 SHALL 将认证方式、认证 URL 与来源推送给上层客户端。认证完成后，系统 SHALL 允许客户端重试原先失败的 `session/new` 或 `session/prompt`。

#### Scenario: session/new 返回认证要求
- **WHEN** agent 在 `session/new` 响应中返回认证要求错误且 initialize 声明了 `authMethods`
- **THEN** 系统向客户端报告一个可识别的认证要求，并携带该 agent 的认证方式
- **AND** 系统不把该错误当作普通会话创建失败

#### Scenario: 接收认证 URL 通知
- **WHEN** agent 在认证过程中发送包含 HTTP(S) `authUrl` 或 `url` 的通知
- **THEN** 系统记录该 URL 与可选的 provider
- **AND** 系统向客户端推送包含该 URL 的认证事件

#### Scenario: 认证后重试
- **WHEN** 用户按某个 authMethods 调用 `authenticate` 且 agent 返回成功
- **THEN** 系统清除待处理的认证 URL
- **AND** 之后调用 `session/new` 或 `session/prompt` 使用同一连接正常执行

#### Scenario: session/prompt 返回认证要求
- **WHEN** 已存在会话的 prompt 返回认证要求错误
- **THEN** 系统发送该会话的认证事件并保留 agent 的认证方式
- **AND** 会话仍记录错误信息直到用户完成认证

### Requirement: 默认会话标题取首条用户消息

AACPC 在创建会话时未显式指定标题的情况下，SHALL 在收到该会话的第一条用户 prompt 后，把会话标题更新为由该条消息生成的摘要。摘要 SHALL 取首条用户消息文本，压缩连续空白与换行并以单个空格连接，截断到 80 个字符（超出时以 `…` 结尾）。标题更新 SHALL 仅在该会话尚无本地事件且标题仍为自动生成的默认占位名称时发生；之后的消息、显式指定的标题、用户重命名、导入会话与定时任务会话的标题 SHALL NOT 被自动覆盖。

#### Scenario: 未指定标题的新会话发送首条消息

- **WHEN** 用户创建未指定标题的会话并发送第一条用户 prompt
- **THEN** 会话标题更新为该条消息生成的摘要
- **AND** 客户端收到更新后的会话元数据

#### Scenario: 长消息与多行消息

- **WHEN** 首条用户 prompt 含多行或超过 80 个字符
- **THEN** 标题压缩空白并截断到 80 个字符，超出部分以 `…` 结尾

#### Scenario: 后续消息不覆盖标题

- **WHEN** 用户在同一会话发送第二条及之后的 prompt
- **THEN** 会话标题保持不变

#### Scenario: 显式标题与重命名不被覆盖

- **WHEN** 会话创建时已指定标题，或用户在发送首条消息前重命名了自动命名的空会话
- **THEN** 发送首条 prompt 后会话标题保持用户指定或重命名的名称

#### Scenario: 导入与定时任务会话标题不受影响

- **WHEN** 会话通过导入或定时任务创建并带有名称
- **THEN** 其首条 prompt 不会改写已有名称
