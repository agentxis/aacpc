# schedule Specification

## Purpose
TBD - created by archiving change add-schedule-tasks. Update Purpose after archive.

## Requirements

### Requirement: Host 级定时任务

AACPC SHALL 在 core 中维护独立于 Session 的持久化定时任务。任务 SHALL 包含 id、title、prompt、时间规则、目标、状态、权限策略、下一次 UTC 触发时刻、创建/更新时间，以及最近一次投递记录与错误信息。任务 SHALL 存储于 SQLite 的 schedule_task 表并在服务启动时恢复。任务状态 SHALL 仅为 active、paused、ended；一次性任务成功触发后 SHALL 变为 ended。

#### Scenario: 创建任务

- **WHEN** 用户创建一个标题非空、prompt 非空、时间规则合法且目标存在的任务
- **THEN** 系统持久化任务并返回下一次 UTC 触发时刻
- **AND** 任务初始状态为 active

#### Scenario: 重启恢复

- **WHEN** AACPC 服务重启
- **THEN** 系统从数据库恢复全部任务
- **AND** 到期 active 任务只补投最近一次错过的 occurrence

#### Scenario: 校验失败不落库

- **WHEN** title 为空或超长、prompt 为空、时间规则非法、时间为过去或目标不存在
- **THEN** 系统返回明确的输入错误且不写入任务

#### Scenario: 一次性任务结束

- **WHEN** at 或 after 任务成功投递
- **THEN** 任务状态变为 ended 且不再安排下一次触发

### Requirement: 时间规则

AACPC SHALL 支持 at、after、every、daily、weekly、cron、rrule 七种时间规则。at SHALL 接受带时区偏移的 RFC 3339 时刻；after SHALL 接受正秒数并归一化为一次性触发；every SHALL 接受不小于 60 秒的固定间隔；daily/weekly/cron 与 rrule SHALL 显式保存 IANA 时区或 UTC。墙上时间遇到 DST 缺口 SHALL 跳过该日，遇到重叠 SHALL 取较早时刻。重复规则发起投递时 SHALL 计算最近一次到期 occurrence，并把下一次触发严格推进到未来。

#### Scenario: 固定间隔

- **WHEN** 创建 every=300 的任务
- **THEN** 首次触发在创建后 300 秒，此后每 300 秒触发

#### Scenario: 每日墙上时间

- **WHEN** 创建 daily 09:00 Asia/Shanghai 的任务
- **THEN** 下一次触发为下一个本地 09:00 对应的 UTC 时刻

#### Scenario: DST 缺口

- **WHEN** 每日任务设定的本地时间在某日因夏令时跳变而不存在
- **THEN** 该日不触发并在下一个存在的本地日期触发

#### Scenario: Cron 与 RRULE

- **WHEN** 创建合法五段 cron 或 DTSTART+RRULE 规则的任务
- **THEN** 系统使用有界规则引擎计算下一次与最近一次到期 occurrence
- **AND** 超出支持范围、密度过高或无效时区被拒绝

### Requirement: 投递目标与语义

任务目标 SHALL 支持 session、new_once 与 new。session 向已有会话投递；new_once 在首次投递时创建 ACP 会话并固定为后续目标；new 每次投递创建新会话。投递前 SHALL 持久化预留目标会话，重启重试 SHALL 复用同一预留会话。目标会话正在运行（RUNNING）时任务 SHALL 延后且不消耗 occurrence；目标会话已删除或归档时投递失败并记录错误。同一任务 SHALL 同时最多有一次投递在执行。new 目标的连续投递 SHALL 有最小间隔。

#### Scenario: 向已有会话投递

- **WHEN** active 任务到期且目标 session 空闲
- **THEN** 系统向该会话发送带 [SCHEDULE REMINDER] framing 的 user message
- **AND** occurrence 被消耗且 scheduledAt 推进

#### Scenario: 目标忙碌

- **WHEN** 任务到期但目标会话状态为 RUNNING
- **THEN** 系统暂不发送且保留当前 occurrence
- **AND** 会话空闲后重试

#### Scenario: new_once 固定会话

- **WHEN** new_once 任务首次投递
- **THEN** 系统创建新会话、记录其 id，并让后续投递复用该会话

#### Scenario: new 每次新建

- **WHEN** new 任务到期
- **THEN** 系统为该 occurrence 创建新会话并投递
- **AND** 下一次 occurrence 再创建新会话

#### Scenario: 无并发投递

- **WHEN** 同一任务的上一轮投递仍在执行
- **THEN** 下一次扫描跳过该任务

### Requirement: 权限与无人值守

任务 SHALL 支持权限策略 default、ask、allow、deny；default 继承 AACPC 全局权限策略。定时 prompt 执行期间 SHALL 按任务策略处理 ACP 权限请求；unattended 模式（任务策略显式指定且非 ask）下 SHALL 自动取消待处理 elicitation。定时 prompt 的用户事件 SHALL 记录 source=schedule 与 scheduleId，供时间线展示。

#### Scenario: 自动允许

- **WHEN** 任务 permission 为 allow 且 agent 发起权限请求
- **THEN** 系统自动选择允许项，不等待浏览器

#### Scenario: 无人值守提问

- **WHEN** 任务 permission 为 allow 或 deny 且 agent 发起 elicitation
- **THEN** 系统立即返回 cancel 而不是等待超时

#### Scenario: 时间线来源

- **WHEN** 定时消息写入会话事件
- **THEN** 事件携带 schedule source 与 scheduleId
- **AND** 浏览器展示为定时任务消息

### Requirement: 任务管理与会话保护

AACPC SHALL 提供任务列表、查看、更新、删除与立即执行能力。更新 SHALL 支持修改标题、prompt、时间规则、目标、权限与 active 状态，并可用 expectedUpdatedAt 做乐观并发检查；时间规则变化或从 paused 恢复时 SHALL 重新计算下一次触发且必须严格在未来。active 任务引用的会话 SHALL 不允许归档或删除，相关接口 SHALL 返回 schedule_conflict 与引用任务列表。变更任务 SHALL 通过 WebSocket 广播 schedule.changed。

#### Scenario: 暂停与恢复

- **WHEN** 用户将 active 任务改为 paused
- **THEN** 任务不再到期投递并持久化 paused 状态
- **WHEN** 用户随后恢复且规则存在未来触发点
- **THEN** 系统重新计算下一次触发并恢复 active

#### Scenario: 乐观并发冲突

- **WHEN** 更新请求携带的 expectedUpdatedAt 与当前值不一致
- **THEN** 系统返回 schedule_conflict 且不写入修改

#### Scenario: 立即执行

- **WHEN** 用户对 active 且不忙碌的任务执行 run
- **THEN** 系统立即投递一次但不消耗当前 scheduledAt
- **AND** 同任务执行中时返回 admission=false

#### Scenario: 保护会话

- **WHEN** 用户归档或删除被 active 任务引用的会话
- **THEN** 系统拒绝操作并返回 schedule_conflict 与任务列表

#### Scenario: 删除任务

- **WHEN** 用户删除任务
- **THEN** 任务从存储移除且不再触发
- **AND** 删除不撤回已进入会话的消息
