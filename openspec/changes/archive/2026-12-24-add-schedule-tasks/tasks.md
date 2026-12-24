# Tasks

## 1. 数据与时间规则

- [x] 1.1 新增 schedule 类型、错误码与请求/视图定义
- [x] 1.2 新增 schedule_task 迁移与 ScheduleStore
- [x] 1.3 实现 at/after/every/daily/weekly/cron/rrule 的创建、校验、occurrence 解析与 DST 语义
- [x] 1.4 引入 @deepseek-ai/dsh-util-time 并在 core 导出 schedule 模块

## 2. 调度服务与投递

- [x] 2.1 实现 ScheduleService：串行管理、timer、到期扫描、错过后只补最近一次
- [x] 2.2 实现目标解析：session / new_once / new、pendingDelivery 幂等、最小投递间隔
- [x] 2.3 实现投递 framing、权限策略、失败退避与 lastDelivery/lastError
- [x] 2.4 集成 AgentManager：attached session 恢复、重启 RUNNING 收敛、onStart/source/permission/unattended
- [x] 2.5 会话归档/删除时检查 active 任务引用

## 3. 接口与前端

- [x] 3.1 协议新增 schedule 类型与 ServerEvent
- [x] 3.2 服务端新增 /api/schedules CRUD、run、错误映射与 WS 广播
- [x] 3.3 Web 新增定时任务路由、列表与表单、暂停/恢复/立即执行/删除
- [x] 3.4 Web 时间线展示定时消息标记并刷新任务状态

## 4. 验证

- [x] 4.1 时间规则单测（时区、DST、cron、rrule、every、after）
- [x] 4.2 调度服务单测（到期投递、忙碌延后、new/new_once、暂停恢复、失败重试、错过后只补一次）
- [x] 4.3 HTTP 集成测试（CRUD、run、权限策略、归档/删除冲突、WS 事件）
- [x] 4.4 运行 rush build、typecheck/lint、全部测试与 ci.sh
- [x] 4.5 更新文档（docs/schedule.md、architecture、CHANGELOG）并创建 PR
