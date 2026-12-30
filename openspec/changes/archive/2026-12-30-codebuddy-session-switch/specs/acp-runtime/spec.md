## ADDED Requirements

### Requirement: 会话切换前的静默恢复

当 ACP agent 在一条连接上创建多个会话后不能可靠地直接切换 prompt 目标时，AACPC SHALL 在发送 `session/prompt` 前确保目标会话处于激活状态。若目标会话不是该连接当前激活的会话，且 agent 声明支持 `session/load` 但未声明 `session/resume`，系统 SHALL 先以静默方式调用 `session/load`（传入会话 cwd），并 SHALL NOT 把该次加载产生的历史回放更新投递给客户端。静默加载 SHALL 在发送 prompt 前完成；若加载失败，系统 SHALL 回退为直接发送 prompt，不阻断原有 prompt 流程。目标会话已是当前激活会话时系统 SHALL NOT 发送额外的加载请求；agent 声明支持 `session/resume` 时系统 SHALL 保持现有 prompt 行为。

#### Scenario: 切换到较早会话时静默加载
- **WHEN** 同一连接上存在多个会话，用户向非当前激活会话发送 prompt，且 agent 支持 `session/load` 但不支持 `session/resume`
- **THEN** 系统先静默发送 `session/load` 并等待其完成
- **AND** 随后向目标会话发送 `session/prompt` 并获得响应

#### Scenario: 抑制加载产生的历史回放
- **WHEN** 系统为切换会话执行静默 `session/load`，agent 在加载期间回放该会话历史更新
- **THEN** 客户端不会收到该次加载产生的历史回放更新
- **AND** 目标会话已有时间线不出现重复历史

#### Scenario: 加载失败回退
- **WHEN** 静默 `session/load` 失败
- **THEN** 系统仍直接向目标会话发送 prompt，不因加载失败中断 prompt

#### Scenario: 已是当前会话
- **WHEN** 目标会话已是该连接当前激活会话
- **THEN** 系统不发送额外的 `session/load`，直接发送 prompt
