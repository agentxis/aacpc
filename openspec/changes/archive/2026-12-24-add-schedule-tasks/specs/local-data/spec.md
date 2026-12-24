## ADDED Requirements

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
