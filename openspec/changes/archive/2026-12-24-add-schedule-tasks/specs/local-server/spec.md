## ADDED Requirements

### Requirement: 定时任务 REST 与事件接口

AACPC 服务 SHALL 提供 GET /api/schedules、POST /api/schedules、GET /api/schedules/:id、PATCH /api/schedules/:id、DELETE /api/schedules/:id 与 POST /api/schedules/:id/run 接口。列表 SHALL 返回任务视图（含下一次触发、状态、目标、权限、上次投递与错误）；创建与更新输入非法时 SHALL 返回 400 与稳定错误码；任务不存在 SHALL 返回 404；expectedUpdatedAt 冲突 SHALL 返回 409 schedule_conflict。任务变化 SHALL 通过 WebSocket 广播 schedule.changed 事件。归档或删除被 active 任务引用的会话 SHALL 返回 409 schedule_conflict 与任务列表。

#### Scenario: 创建与列出任务

- **WHEN** 已认证客户端提交合法任务
- **THEN** 服务返回任务视图并广播 schedule.changed
- **AND** GET /api/schedules 返回该任务

#### Scenario: 更新与冲突

- **WHEN** 客户端以过期 expectedUpdatedAt 更新任务
- **THEN** 服务返回 409 schedule_conflict 且任务保持不变

#### Scenario: 立即执行

- **WHEN** 客户端对任务调用 run 且任务可执行
- **THEN** 服务立即投递并返回更新后的任务视图
- **WHEN** 任务正在执行
- **THEN** 服务返回 admitted=false

#### Scenario: 保护的会话

- **WHEN** 客户端归档或删除被 active 任务引用的会话
- **THEN** 服务返回 409 schedule_conflict 与引用任务列表
- **AND** 会话保持不变

#### Scenario: 事件广播

- **WHEN** 任务被创建、更新、删除或投递推进
- **THEN** 服务向所有 WebSocket 客户端广播 schedule.changed
