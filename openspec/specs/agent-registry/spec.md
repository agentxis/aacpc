# agent-registry Specification

## Purpose
AACPC 维护一份内置 ACP agent 预设目录与用户自己的 agent 配置，并负责以正确的命令、参数和环境启动 agent、执行认证以及终止进程。本能力定义预设目录、首次运行、配置 CRUD 和进程生命周期的可观察行为。

## Requirements

### Requirement: 内置 Agent 预设目录

AACPC SHALL 提供内置 ACP agent 预设目录，每一项 SHALL 包含标识、名称、描述、命令、安装提示和版本信息，至少覆盖 README 列出的 OpenCode、Claude Agent、Codex CLI、Gemini CLI、Qwen Code 与 DeepSeek Harness。系统 SHALL 检测并报告预设命令在当前机器上是否可用，且 SHALL NOT 自动安装或修改 agent 二进制文件。

#### Scenario: 查询预设目录

- **WHEN** 客户端请求 agent 预设目录
- **THEN** 系统返回所有内置预设及其 installed 状态
- **AND** 每项包含命令与 installHint

#### Scenario: 预设未安装

- **WHEN** 某个预设的命令在本机不可用
- **THEN** 系统将该项标记为未安装并展示安装提示
- **AND** 尝试启动该 agent 时返回明确的命令不可用错误

#### Scenario: 不自动安装

- **WHEN** 用户首次运行或选择任意预设
- **THEN** 系统不会下载或安装任何 agent 二进制文件

### Requirement: 首次运行种子

当没有任何已配置 agent 时，AACPC SHALL 仅预置 OpenCode 一个默认 agent；当 agents.json 已存在且非空时，系统 SHALL 保留现有配置，不覆盖或追加默认 agent。

#### Scenario: 首次启动

- **WHEN** 数据目录中不存在 agents.json 或其中没有已配置 agent
- **THEN** 系统在 agents.json 中写入 OpenCode 的 registry 配置
- **AND** agent 列表只包含该默认项

#### Scenario: 已有配置

- **WHEN** agents.json 中已配置至少一个 agent
- **THEN** 启动时不会再次写入 OpenCode 默认项
- **AND** 用户已有配置保持不变

### Requirement: Agent 配置管理

AACPC SHALL 支持通过 API 与界面新增、修改和删除 agent 配置，并将配置持久化到数据目录的 agents.json。Agent 名称 SHALL 只允许字母、数字、点、下划线和中划线，长度为 1 到 64；保存时 SHALL 要求非空的 command。配置 SHALL 支持 registry 预置类型与 custom 自定义类型，并保存 args、env、defaultMode、defaultModel、description、installHint 和 displayName。

#### Scenario: 新增自定义 agent

- **WHEN** 用户提交合法的名称、command 与参数
- **THEN** 系统保存原子写入 agents.json 并返回 agent 视图
- **AND** 该 agent 出现在后续的 agent 列表中

#### Scenario: 非法名称

- **WHEN** 用户提交包含不允许字符或长度超过 64 的名称
- **THEN** 系统拒绝保存并返回输入无效错误

#### Scenario: 缺少命令

- **WHEN** 用户提交的配置没有 command
- **THEN** 系统拒绝保存并返回缺少 command 的错误

#### Scenario: 删除 agent

- **WHEN** 用户删除一个已配置的 agent
- **THEN** 系统先终止该 agent 的存活连接并关闭其未关闭会话
- **AND** 从 agents.json 中移除该配置

### Requirement: Agent 启动与认证

AACPC SHALL 在启动 agent 时解析其 registry 预设或 custom 命令，使用可用的命令启动子进程，并合并配置的 env。配置了 defaultModel 时，系统 SHALL 在启动环境中设置 AGENTX_MODEL。启动结果 SHALL 返回 agent 提供的 authMethods 与 authUrl；当用户选择某个认证方式时，系统 SHALL 调用 ACP authenticate 并返回更新后的 authMethods。

#### Scenario: 启动 registry agent

- **WHEN** 用户启动一个已安装的 registry agent
- **THEN** 系统使用预设命令启动子进程并建立 ACP 连接
- **AND** 返回该 agent 的 authMethods

#### Scenario: 自定义 agent 参数

- **WHEN** 用户启动一个 custom agent 并配置了 args 与 env
- **THEN** 系统以配置的 command、args 与合并后的环境变量启动子进程

#### Scenario: 配置默认模型

- **WHEN** agent 配置包含 defaultModel
- **THEN** 启动子进程的环境变量中包含 AGENTX_MODEL 且值等于该默认模型

#### Scenario: 执行认证

- **WHEN** 用户选择 agent 提供的某个 auth method
- **THEN** 系统调用 ACP authenticate 并返回新的 authMethods

### Requirement: Agent 进程终止

AACPC SHALL 支持显式终止指定 agent，并在终止时结束其子进程树、移除连接，并将该 agent 名下所有未关闭会话标记为 CLOSED 且记录终止原因。删除 agent 配置 SHALL 先执行终止语义。

#### Scenario: 显式终止 agent

- **WHEN** 用户终止某个正在运行的 agent
- **THEN** 系统结束其子进程树并移除连接
- **AND** 该 agent 名下未关闭会话变为 CLOSED 并带有终止原因

#### Scenario: 终止不存在的 agent

- **WHEN** 用户请求终止一个没有存活连接的 agent
- **THEN** 系统返回成功结果且不抛出错误

### Requirement: Agent 认证事件与认证要求错误

当 ACP agent 要求认证时，AACPC SHALL 通过 Agent 级事件向客户端提供认证方式，并在 Agent 未登录导致 `session/new` 失败时抛出携带认证方式的结构化错误。Agent 认证事件 SHALL 包含 `agentId`、`authMethods`，并在可用时包含 `authUrl`、`provider` 与 `required` 标志。系统 SHALL 在调用 ACP `authenticate` 期间转发 agent 发出的认证 URL，并在认证成功后通知客户端认证要求已解除。

#### Scenario: 新建会话需要认证
- **WHEN** 用户为需要认证的 agent 新建会话且 agent 返回认证要求错误
- **THEN** 系统发出该 agent 的认证要求事件并包含 `authMethods`
- **AND** 返回的错误中携带该 agent 的认证方式

#### Scenario: 认证过程推送登录链接
- **WHEN** 用户选择认证方式并等待 agent 完成登录
- **THEN** 系统转发 agent 发送的认证 URL 与 provider
- **AND** 认证请求在登录完成后返回成功

#### Scenario: 认证成功后解除要求
- **WHEN** agent 认证成功
- **THEN** 系统发出该 agent 的认证事件且 `required` 为 false
- **AND** 后续同一 agent 的会话创建可以成功
