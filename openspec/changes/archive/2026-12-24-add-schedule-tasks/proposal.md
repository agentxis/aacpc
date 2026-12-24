# Proposal

## Why

AACPC 只能由用户或外部调用实时发送 prompt，无法像 DSH 那样创建持久化定时任务并在指定时间向会话注入消息。用户需要让 agent 在稍后或按固定节奏自动继续工作（提醒、日报、巡检、后续跟进），同时能在 AACPC 重启后恢复任务，并在无浏览器连接时可靠执行。

DSH 把定时任务建模为 Host 级持久化任务：独立于 Session，按时间规则驱动，向已有会话或新建会话投递一条带固定 framing 的 user message。AACPC 是 ACP client，可以直接调用 session/prompt，因此可以在 core 内实现等价的 Host 级调度器，不需要 ACP agent 支持定时能力。

## What Changes

- 新增 core 调度能力：ScheduleService、ScheduleStore、schedule-timing 与 schedule 类型/错误码。任务持久化到 SQLite 的 schedule_task 表（迁移 2），服务启动时恢复并补最近一次错过的触发。
- 支持时间规则 at、after、every、daily、weekly、cron、rrule；统一以 UTC scheduledAt 存储并显式保存 IANA 时区；cron/rrule 复用 MIT 许可的 @deepseek-ai/dsh-util-time 保持 DSH 语义。
- 支持目标 session、new_once、new：已有会话、首次投递固定会话、每次投递新建会话；new 目标带最小投递间隔。
- 投递通过 AgentManager.prompt 扩展点完成：支持 source=schedule 事件、onStart 确认、任务级权限策略与无人值守 elicitation 取消；消息使用 [SCHEDULE REMINDER] framing，先持久化 pending 目标会话再发送。
- 任务管理：创建、查询、更新、删除、立即执行与乐观并发检查；状态 active/paused/ended；重复任务只补最近一次 occurrence。
- AgentManager 修复重启后的 session attach：按 ACP 连接维护已加载 session 集合，prompt 前按需 session/load；启动时把遗留 RUNNING 会话收敛为 OPEN。
- 本地服务新增 /api/schedules REST 与 schedule.changed WebSocket 事件；归档或删除被 active 任务引用的会话返回冲突。
- Web 新增定时任务视图，并展示时间线定时消息标记。
- 本期不实现 MCP 工具暴露（模型自行创建任务），设计上保留后续通过 session/new 的 mcpServers 注入 schedule_* 工具的路径。

## Capabilities

### New Capabilities

- schedule：Host 级定时任务的数据模型、时间规则、投递语义与管理接口。

### Modified Capabilities

- local-data：新增 schedule_task 表与迁移。
- local-server：新增 schedule REST/WS 接口与会话归档/删除冲突检查。
- web-client：新增定时任务管理与时间线定时消息展示。

## Impact

- 新增 core 依赖 @deepseek-ai/dsh-util-time（MIT；内部依赖 rrule 与 @js-temporal/polyfill）。
- 新增 SQLite 表 schedule_task；不迁移旧数据，不影响已有 session/event 数据。
- 新增 REST 接口、Web 路由与协议类型。
- 投递依赖 AACPC 服务进程运行；停机期间不投递，重启只补最近一次。agent 不支持 session/load 时，重启后的既有会话目标无法恢复，任务会记录错误。
- 任务 permission=default 继承全局权限策略；无浏览器且全局为 ask 时按现有超时取消。
