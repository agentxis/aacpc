# 定时任务

AACPC 在本地服务进程内维护 Host 级定时任务：任务独立于会话，按时间规则到期后通过 ACP `session/prompt` 向目标会话注入一条 user message。定时任务由服务进程调度，浏览器关闭后仍执行；AACPC 未运行时不会触发，重启后只补最近一次错过的触发。

## 数据与时间规则

- 任务保存在 SQLite 的 `schedule_task` 表（与 `session`、`session_event` 同一 `aacpc.db`）。
- 时间规则支持 `at`、`after`、`every`、`daily`、`weekly`、`cron`、`rrule`。
- `scheduledAt` 始终以 UTC 保存；`daily` / `weekly` / `cron` 必须提供显式时区。DST 缺口跳过该次，重叠取较早时刻。
- `every` 最小 60 秒。重复规则到期时只投递最近一次 occurrence，下一次严格推进到未来。
- `cron` 与 `rrule` 复用 `@deepseek-ai/dsh-util-time` 的有界规则引擎，与 DSH 的 DST、COUNT/UNTIL 与密度限制语义一致。

## 投递

- 目标类型：
  - **已有会话（session）**：向指定会话发送定时消息；
  - **固定新会话（new_once）**：首次投递创建会话并固定为后续目标；
  - **每次新建会话（new）**：每次投递都创建新会话。
- 投递消息以 `[SCHEDULE REMINDER]` 开头，包含 `This is a scheduled message from the user`、`schedule_id_json`、`occurrence_at` 与 `reminder_prompt_json`。
- 目标会话正在运行时任务延后重试，不消耗 occurrence；同一任务同时只允许一次投递。
- `new` 目标连续投递有最小间隔，避免创建会话风暴。
- 投递前先把目标会话写入任务的 `pendingDelivery`，服务重启后会复用它，不会为同一次投递重复新建会话。
- 服务重启后，既有会话目标首次 prompt 时会按需调用 ACP `session/load` 或 `session/resume`；agent 两者都不支持时任务会记录错误。

## 权限与无人值守

任务的权限策略：

- `default`（默认）：继承 AACPC 全局权限策略；
- `ask`：权限请求推送到浏览器，等待人工确认；
- `allow` / `deny`：自动允许或拒绝工具调用。

显式指定 `allow` / `deny` 时，agent 发起的 Elicitation 会被立即取消，避免无人值守时等待超时。全局策略为 `ask` 且浏览器未连接时，权限请求仍按现有 5 分钟超时取消。

## 管理接口

- Web：侧边栏「定时任务」，支持创建、编辑、暂停/恢复、立即执行与删除。
- REST：`GET /api/schedules`、`POST /api/schedules`、`GET /api/schedules/:id`、`PATCH /api/schedules/:id`、`DELETE /api/schedules/:id`、`POST /api/schedules/:id/run`。
- 更新支持 `expectedUpdatedAt` 乐观并发检查；冲突返回 409 `schedule_conflict`。
- 被 active 任务引用的会话不允许归档或删除，接口返回 409 `schedule_conflict` 与引用任务列表；请先暂停或删除任务。
- 任务变化通过 WebSocket 广播 `schedule.changed`。

## 边界

- `session/prompt` 没有服务端队列；目标会话忙碌时只能等它空闲后重试，不能像 DSH inbox 那样排队。
- 一次性任务 `at` / `after` 成功后状态变为 `ended`；重复任务在规则耗尽后也变为 `ended`。
- 本期未提供 MCP `schedule_*` 工具（模型自行创建任务）；后续可通过 ACP `session/new` 的 `mcpServers` 注入。
