# local-data Specification

## Purpose
AACPC 将应用配置、agent 配置、会话事件与工作区注册信息保存在本机数据目录中，使服务重启后仍能恢复历史并在断线重连时回放事件。本能力定义数据目录、文件布局、原子写入权限、配置合并、会话事件存储和工作区汇总的行为。

## Requirements

### Requirement: 数据目录与文件布局

AACPC SHALL 默认使用 ~/.aacpc 作为数据目录；当传入 --data-dir 时使用该路径，否则当 AACPC_HOME 已设置时使用它。数据目录 SHALL 包含 config.json、agents.json、sessions.json、workspaces.json 与 logs/aacpc.log。配置类 JSON 文件 SHALL 通过临时文件加改名的方式原子写入，数据目录权限 SHALL 为 0700，写入的配置文件权限 SHALL 为 0600。

#### Scenario: 默认数据目录

- **WHEN** 启动时既未传 --data-dir 也未设置 AACPC_HOME
- **THEN** 数据目录为当前用户的 ~/.aacpc

#### Scenario: 环境变量覆盖

- **WHEN** 设置 AACPC_HOME 且未传 --data-dir
- **THEN** 数据目录为 AACPC_HOME 指向的路径

#### Scenario: 命令行覆盖

- **WHEN** 同时存在 AACPC_HOME 与 --data-dir
- **THEN** 系统使用 --data-dir 指定的路径

#### Scenario: 文件权限与原子写入

- **WHEN** 系统保存配置、agent、会话或工作区 JSON
- **THEN** 先写入临时文件再改名到目标文件
- **AND** 新建目录权限为 0700，新建文件权限为 0600

### Requirement: 应用配置

AACPC SHALL 在 config.json 中保存版本、language、theme、defaultCwd、defaultAgentId、defaultModel、defaultPermission、showThoughts 与 showToolOutput。language 仅接受 auto、ar、zh、en、fr、ru、es，缺省为 auto；theme 仅接受 system、light、dark，缺省为 system；defaultCwd 缺省为用户主目录；defaultPermission 仅接受 ask、allow、deny，缺省为 ask；defaultAgentId 与 defaultModel 缺省为空字符串；showThoughts 与 showToolOutput 缺省为 true。读取到缺失字段或损坏的 JSON 时，系统 SHALL 回退到默认值；通过 API 更新时 SHALL 将局部字段合并到现有配置。

#### Scenario: 首次读取配置

- **WHEN** config.json 不存在
- **THEN** 系统返回默认配置且 language 为 auto、theme 为 system、defaultPermission 为 ask

#### Scenario: 损坏配置回退

- **WHEN** config.json 内容不是合法 JSON
- **THEN** 系统使用默认配置且不中断启动

#### Scenario: 非法语言回退

- **WHEN** config.json 中的 language 不是 auto、ar、zh、en、fr、ru、es 之一
- **THEN** 系统使用默认值 auto

#### Scenario: 局部更新保留其他字段

- **WHEN** 用户通过 API 只提交 theme 字段
- **THEN** 系统只更新 theme，其他配置字段保持原值

#### Scenario: 保存默认 Agent、模型与权限

- **WHEN** 用户通过 API 更新 defaultAgentId、defaultModel 或 defaultPermission
- **THEN** 配置写入 config.json，后续新建会话与权限请求使用新值

### Requirement: 会话与事件存储

AACPC SHALL 将每个会话的 id、名称、agent 名称、cwd、状态、mode、model、modes、configOptions、时间戳、归档/置顶状态和事件列表持久化到 sessions.json。事件 SHALL 包含唯一 id、单调递增的 seq 与 ISO 时间戳；同一会话内新事件的 seq SHALL 大于此前所有事件的 seq。用户 prompt、agent 消息/思考、工具调用、计划、完成与错误事件 SHALL 按发生顺序持久化，服务重启后 SHALL 能从 sessions.json 恢复会话与事件。

#### Scenario: 追加事件

- **WHEN** 会话收到新的用户 prompt 或 agent 更新
- **THEN** 系统为该事件分配比现有最大 seq 大 1 的序号并持久化

#### Scenario: 重启恢复

- **WHEN** 服务停止后重新启动
- **THEN** 系统从 sessions.json 恢复已有会话与事件
- **AND** 恢复后继续追加事件时 seq 仍保持递增

#### Scenario: 会话状态与元数据

- **WHEN** 会话被创建、运行、关闭、归档、置顶或重命名
- **THEN** 对应的状态或元数据写入 sessions.json

### Requirement: 工作区汇总

AACPC SHALL 在 workspaces.json 中保存已注册工作区的路径、名称与创建时间，并把已注册路径与由会话 cwd 推导出的未注册路径合并为工作区列表。工作区路径 SHALL 规范化展开 ~ 并解析为绝对路径；注册工作区 SHALL 要求路径存在且为目录；未提供名称时 SHALL 使用路径的 basename。工作区列表 SHALL 包含 registered 标记、非归档会话数、归档会话数与最近活动时间。

#### Scenario: 注册工作区

- **WHEN** 用户注册一个存在的目录
- **THEN** 系统将其写入 workspaces.json 并返回 registered 为 true 的工作区

#### Scenario: 拒绝不存在的目录

- **WHEN** 用户注册的路径不存在或不是目录
- **THEN** 系统返回错误且不写入 workspaces.json

#### Scenario: 从会话推导工作区

- **WHEN** 某会话的 cwd 不属于任何已注册路径
- **THEN** 工作区列表包含该路径且 registered 为 false

#### Scenario: 归档会话计数

- **WHEN** 一个工作区存在归档和非归档会话
- **THEN** 非归档会话计入 sessionCount，归档会话计入 archivedCount

#### Scenario: 移除注册不删除目录

- **WHEN** 用户从工作区列表移除一个已注册路径
- **THEN** 系统只从 workspaces.json 移除注册记录
- **AND** 磁盘上的目录保持不变
