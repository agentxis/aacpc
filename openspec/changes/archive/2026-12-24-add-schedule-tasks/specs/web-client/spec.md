## ADDED Requirements

### Requirement: 定时任务管理界面

Web SHALL 提供定时任务视图，展示任务标题、状态、下一次触发时间、目标会话或 agent/cwd、权限策略以及最近一次投递结果或错误；SHALL 支持创建、编辑、暂停/恢复、删除与立即执行。创建/编辑表单 SHALL 包含标题、prompt、时间规则（at/after/every/daily/weekly/cron/rrule）、时区、目标类型与目标会话/agent 选择。会话时间线 SHALL 对带 scheduleId 的 user prompt 展示定时任务标记。

#### Scenario: 查看任务列表

- **WHEN** 用户打开定时任务视图
- **THEN** 页面列出全部任务及其状态、下一次触发与最近投递信息

#### Scenario: 新建任务

- **WHEN** 用户在表单填写合法字段并提交
- **THEN** 任务创建成功并出现在列表中

#### Scenario: 暂停恢复与删除

- **WHEN** 用户对任务执行暂停、恢复或删除
- **THEN** 列表与状态随服务端结果更新

#### Scenario: 定时消息标记

- **WHEN** 会话时间线渲染带定时来源的用户消息
- **THEN** 消息旁展示定时任务标识
