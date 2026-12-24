# Design

## 数据模型

ScheduleTask 持久化完整任务 JSON，并在 SQLite schedule_task 表冗余 id、status、scheduled_at、target_kind、target_session_id、created_at、updated_at 以支持列表和冲突检查。

- id：schedule-<uuid>
- title：1..120 字符；prompt：非空文本
- timing：at/after/every/daily/weekly/cron/rrule 的规则字段
- scheduledAt：下一次触发的 UTC 时刻（canonical RFC 3339 毫秒）
- target：session / new_once / new；新会话目标保存 agentId、cwd、可选 name/mode/model
- status：active / paused / ended
- permission：default / ask / allow / deny
- pendingDelivery：投递前预留的目标 sessionId（new/new_once），成功后按目标类型清除或转成 session
- lastDelivery 与 lastError

after 在创建时归一化为一次性 at；every 最小 60 秒；墙上时间规则必须携带显式 IANA 时区或 UTC。

## 时间规则

- 统一以 UTC epoch 毫秒计算，再格式化为 canonical 字符串。
- cron 与 rrule 使用 @deepseek-ai/dsh-util-time 的 Cron/RRule 的 next() 与 resolve(scheduledAt, acceptedAt)，保持 DST 跳过/重叠、COUNT/UNTIL 与密度限制语义。
- daily/weekly 用 Intl 取目标时区的本地日期，再用 resolveLocalInstant 解析墙上时间；DST 缺口跳过、重叠取较早时刻。
- every 保持锚点，resolve 计算 scheduledAt + floor((accepted-scheduledAt)/interval)*interval。
- 创建/更新时间规则要求首个触发严格晚于当前时间；重复触发只产生最近一次 due occurrence 与严格未来的下一次。
- 投递时先计算 occurrence 与下一次 scheduledAt，先持久化任务推进（onStart 回调）再发送 prompt；若进程在持久化后、prompt 开始前崩溃，任务视为已消费，符合 DSH 的至少一次投递语义。

## 调度器

ScheduleService 是单进程串行调度器：

- 管理写操作、到期扫描与投递开始通过 Promise 链串行；真正的 prompt 执行不持有锁。
- 启动时加载全部任务，对 active 到期任务立即扫描；timer 计算最近 scheduledAt（最长 60 秒唤醒一次以应对休眠与时钟变化），无 active 任务时不保留 timer。
- 每个任务用 executing 集合保证同时仅一次投递；目标会话 RUNNING 时释放执行标记并延后重试，不推进 scheduledAt。
- 投递前解析目标：session 目标必须存在且未归档；new_once/new 目标首次投递创建会话并把 sessionId 写入 pendingDelivery，成功后 new_once 转为 session、new 清除 pendingDelivery。
- prompt 使用固定 framing：[SCHEDULE REMINDER]、This is a scheduled message from the user、schedule_id_json、occurrence_at、reminder_prompt_json。
- 投递完成后按规则推进 scheduledAt；一次性任务置为 ended。失败时记录 lastError 并按退避重试，不自动删除任务。
- 服务层禁止归档/删除仍被 active 任务引用的会话。

## AgentManager 集成

- 新增 per-connection attached session 集合：newSession 成功后记录；prompt 前若未 attach 则调用 session/load（agent 不支持时明确报错），修复服务重启后磁盘 OPEN 但 agent 进程无该会话的问题。
- 启动时把遗留 RUNNING 会话收敛为 OPEN（prepareAfterRestart）。
- prompt 增加可选参数：source（写入 user 事件 data）、permissionPolicy（prompt 期间权限覆盖）、unattended（elicitation 自动 cancel）、onStart（在发送 ACP session/prompt 前 await 的持久化确认回调）。
- 权限覆盖按 sessionId 在 prompt 生命周期内生效并在结束/异常时清理；不改变全局权限策略。

## 存储

- SQLite 迁移 2 创建 schedule_task 表与 status/scheduled_at 索引。
- ScheduleStore 复用 SessionStore 已打开的 aacpc.db 连接（SessionStore.database()），不做第二次 MikroORM 初始化；任务写入使用事务与参数化 SQL。
- 启动时解析损坏行：记录 warn 并跳过，不阻塞其他任务。

## 服务端与 Web

- 协议新增 Schedule 视图/请求/错误类型与 schedule.changed 事件；服务端新增 CRUD、run、以及会话归档/删除的 409 schedule_conflict 检查。
- Web 增加定时任务路由与导航入口；支持标题、prompt、时间规则、时区、目标（已有会话/新会话）的表单，以及暂停/恢复/立即执行/删除。
- 时间线 user.prompt 携带 scheduleId 时展示定时任务标记。
- 不引入 MCP；后续 change 通过 mcpServers 注入 schedule_* 工具。

## 风险与边界

- ACP session/prompt 无队列且阻塞；目标会话忙时只能延后，无法像 DSH inbox 那样排队。
- agent 不支持 session/load 时，服务重启后既有会话目标无法恢复；建议此类场景使用 new 目标。
- 全局权限为 ask 且无浏览器时会等待现有 5 分钟超时后取消，用户可显式设置 allow/deny。
- timer 只保证进程运行期间投递；AACPC 未启动时不执行。
