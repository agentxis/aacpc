# local-data Specification

## Purpose
AACPC 将应用配置、agent 配置、会话事件与工作区注册信息保存在本机数据目录中，使服务重启后仍能恢复历史并在断线重连时回放事件。本能力定义数据目录、文件布局、原子写入权限、配置合并、会话事件存储和工作区汇总的行为。

## Requirements

### Requirement: 数据目录与文件布局

AACPC SHALL 默认使用 ~/.aacpc 作为数据目录；当传入 --data-dir 时使用该路径，否则当 AACPC_HOME 已设置时使用它。数据目录 SHALL 包含 aacpc.db（SQLite，WAL 模式）、config.json、agents.json、auth-secret（会话 Cookie 签名密钥）、remote-access.json（远程访问设备会话记录）、legacy 迁移后的 sessions.json/workspaces.json 备份与 logs/aacpc.log。数据目录权限 SHALL 为 0700，新建或写入的配置 JSON、数据库文件、auth-secret 与 remote-access.json 权限 SHALL 为 0600。auth-secret SHALL 为 32 字节随机数的 base64url 表示，缺失时自动生成，损坏或长度不符时启动失败。remote-access.json SHALL 通过临时文件加改名原子写入，记录版本与设备会话数组（含 id、name、kind、userAgent、authority、createdAt、lastSeenAt、expiresAt）；缺失时视为空列表，内容损坏或结构不合法时启动失败。配置类 JSON 文件 SHALL 继续通过临时文件加改名的方式原子写入；SQLite 采用事务写入并启用 WAL、synchronous=NORMAL、busy_timeout 与 foreign_keys。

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

- **WHEN** 系统保存 agent 配置或写入数据库
- **THEN** 配置 JSON 先写入临时文件再改名到目标文件，数据库文件权限为 0600
- **AND** 新建目录权限为 0700，新建文件权限为 0600

#### Scenario: 持久化会话签名密钥

- **WHEN** 服务首次启动时数据目录没有 auth-secret
- **THEN** 系统生成 32 字节随机密钥并以 0600 写入 auth-secret
- **AND** 后续启动复用同一密钥

#### Scenario: 签名密钥损坏

- **WHEN** auth-secret 内容不是合法的 32 字节 base64url
- **THEN** 服务启动失败并报告错误

#### Scenario: 持久化远程访问会话

- **WHEN** 浏览器通过登录链接或二维码登录成功
- **THEN** 服务端把设备会话以 0600 原子写入 remote-access.json
- **AND** 重启后有效会话仍出现在设备列表中

#### Scenario: 会话文件损坏

- **WHEN** remote-access.json 不是合法 JSON 或结构不合法
- **THEN** 服务启动失败并报告错误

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

AACPC SHALL 使用 SQLite 的 session 表保存每个会话的 id、名称、agent 名称、cwd、状态、mode、model、modes、configOptions、时间戳、stopReason、lastError、归档/置顶状态、事件数与最大 seq，并使用 session_event 表保存事件。事件表 SHALL 为 append-only，包含唯一 id、会话内单调递增的 seq、ISO 时间戳、kind、text、data 与 messageId，并具有 UNIQUE(session_id, seq) 约束与 ON DELETE CASCADE；同一会话内新事件的 seq SHALL 在事务内原子分配且大于此前所有事件的 seq。会话元数据与事件 SHALL 分离读取，列表与详情 SHALL NOT 加载事件。用户 prompt、agent 消息/思考、工具调用、计划、完成与错误事件 SHALL 按发生顺序持久化，服务重启后 SHALL 能恢复会话与事件。

#### Scenario: 追加事件

- **WHEN** 会话收到新的用户 prompt 或 agent 更新
- **THEN** 系统在事务内为该事件分配比现有最大 seq 大 1 的序号并插入事件行
- **AND** 会话的 eventCount 与 lastSeq 同步递增

#### Scenario: 重启恢复

- **WHEN** 服务停止后重新启动
- **THEN** 系统从 aacpc.db 恢复已有会话与事件
- **AND** 恢复后继续追加事件时 seq 仍保持递增

#### Scenario: 会话状态与元数据

- **WHEN** 会话被创建、运行、关闭、归档、置顶或重命名
- **THEN** 对应的状态或元数据只更新 session 表，不重写事件

#### Scenario: 删除会话级联清理事件

- **WHEN** 用户删除一个会话
- **THEN** 系统删除 session 行并级联删除其 session_event 行

### Requirement: 工作区汇总

AACPC SHALL 在 SQLite 的 workspace 表保存已注册工作区的路径、名称与创建时间，并把已注册路径与由会话 cwd 推导出的未注册路径合并为工作区列表。工作区路径 SHALL 规范化展开 ~ 并解析为绝对路径；注册工作区 SHALL 要求路径存在且为目录；未提供名称时 SHALL 使用路径的 basename。工作区列表 SHALL 包含 registered 标记、非归档会话数、归档会话数与最近活动时间。

#### Scenario: 注册工作区

- **WHEN** 用户注册一个存在的目录
- **THEN** 系统将其写入 workspace 表并返回 registered 为 true 的工作区

#### Scenario: 拒绝不存在的目录

- **WHEN** 用户注册的路径不存在或不是目录
- **THEN** 系统返回错误且不写入 workspace 表

#### Scenario: 从会话推导工作区

- **WHEN** 某会话的 cwd 不属于任何已注册路径
- **THEN** 工作区列表包含该路径且 registered 为 false

#### Scenario: 归档会话计数

- **WHEN** 一个工作区存在归档和非归档会话
- **THEN** 非归档会话计入 sessionCount，归档会话计入 archivedCount

#### Scenario: 移除注册不删除目录

- **WHEN** 用户从工作区列表移除一个已注册路径
- **THEN** 系统只从 workspace 表移除注册记录
- **AND** 磁盘上的目录保持不变

### Requirement: 旧版 JSON 数据迁移

AACPC SHALL 在首次打开数据库时幂等迁移旧版 sessions.json、legacy sessions/index.json 与 <id>.jsonl、以及 workspaces.json。迁移 SHALL 在单个 SQLite 事务内完成；导入前 SHALL 补齐缺失的事件 id 与时间戳、跳过损坏条目、按文件顺序重排重复或缺失的 seq；成功后 SHALL 在 kv 表写入迁移标记并把原文件重命名为 <file>.bak-<timestamp> 保留回滚能力；失败时 SHALL 整体回滚且不写标记，以便下次启动重试。只存在空库时 SHALL 记录迁移标记避免重复扫描。

#### Scenario: 首次迁移 sessions.json

- **WHEN** 数据目录存在 sessions.json 且数据库尚未记录迁移标记
- **THEN** 系统在单事务内导入会话元数据与全部事件
- **AND** 原 sessions.json 被重命名为 sessions.json.bak-<timestamp>
- **AND** kv 表记录 migrated_from_json 标记

#### Scenario: 重复 seq 与缺失字段归一化

- **WHEN** sessions.json 中同一会话存在重复 seq、缺失 seq、缺失事件 id 或损坏条目
- **THEN** 系统保留事件原始顺序并为缺失/冲突 seq 分配 lastSeq+1
- **AND** 缺失 id 生成 UUID，损坏条目被跳过

#### Scenario: 迁移幂等

- **WHEN** 已迁移的服务再次启动
- **THEN** 系统根据 kv 标记跳过导入
- **AND** 会话与事件数量不重复增加

#### Scenario: 迁移失败可重试

- **WHEN** JSON 解析失败或导入事务失败
- **THEN** 数据库不留下半成品且不写迁移标记
- **AND** 原文件保持不变

### Requirement: 定时任务存储

AACPC SHALL 使用 SQLite 的 schedule_task 表持久化定时任务，并在数据库迁移中创建该表与 status、scheduled_at 索引。任务 SHALL 与会话事件使用同一 SQLite 数据库与连接，写入 SHALL 使用参数化 SQL 与事务。任务记录 SHALL 保存完整任务 JSON 以及用于列表和冲突检查的冗余列。服务启动时 SHALL 从该表恢复任务；损坏行 SHALL 记录日志并跳过，不阻塞其他任务。

#### Scenario: 创建任务落库

- **WHEN** 创建定时任务
- **THEN** 系统在 schedule_task 表中插入一行
- **AND** 服务重启后能够恢复该任务

#### Scenario: 更新与删除

- **WHEN** 更新或删除定时任务
- **THEN** 对应的 schedule_task 行被更新或删除
- **AND** 其他任务不受影响

#### Scenario: 损坏任务行

- **WHEN** schedule_task 中存在无法解析的任务 JSON
- **THEN** 系统记录 warn 日志并跳过该行
- **AND** 其余任务仍正常加载

### Requirement: Prisma schema 与迁移执行

AACPC SHALL 在 `packages/core/prisma/schema.prisma` 定义 SQLite 数据模型，并在 `packages/core/prisma/migrations` 下保存按时间顺序排列的 Prisma 迁移 SQL。构建 SHALL 生成 Prisma Client 并把迁移 SQL 内嵌到 core 产物。运行时 SHALL 在打开数据库后以事务逐条执行未应用的迁移，并在 `_prisma_migrations` 表中记录名称与校验和；对已由旧版迁移创建的数据库 SHALL 按已存在的表将对应迁移标记为已应用（baseline），不得重建或清空既有数据。

#### Scenario: 新数据库初始化

- **WHEN** 用户首次启动且数据目录不存在 aacpc.db
- **THEN** 运行时创建数据库并依次执行全部迁移，写入 `_prisma_migrations` 记录
- **AND** `session`、`session_event`、`workspace`、`kv`、`schedule_task` 表可用于读写

#### Scenario: 旧版数据库升级

- **WHEN** 已存在由旧版 MikroORM 迁移创建的 aacpc.db 启动新版本
- **THEN** 运行时不重建已有表，保留会话、事件、工作区与定时任务数据
- **AND** 若缺少 `schedule_task` 表则执行对应迁移补建，并补充迁移记录

#### Scenario: 迁移幂等

- **WHEN** 同一数据库再次启动
- **THEN** 已记录的迁移不重复执行，数据保持不变
