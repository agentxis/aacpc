## MODIFIED Requirements

### Requirement: 聊天时间线与流式更新

聊天界面 SHALL 呈现用户消息、agent 消息与思考、工具调用、计划、终端输出与错误，并在消息和思考生成时流式追加文本。进入会话时，界面 SHALL 首屏只请求最新一页事件（默认 200 条）并与会话详情并行加载；按会话提供最近 10 个会话的 LRU 缓存，切回已访问会话时 SHALL 直接命中缓存并仅用 since 补齐期间新增的事件。向上滚动时 SHALL 使用 before 加载更早历史；WebSocket 重连后 SHALL 使用 since 补齐断线期间的事件。加载完成前收到的实时事件 SHALL 按 seq 合并去重，同一事件不得重复显示。同一 messageId 的文本分片 SHALL 合并到同一条目，tool_call_update SHALL 更新对应工具调用，重复的用户消息回显 SHALL 被忽略。事件归一化 SHALL 使用按业务键索引的线性复杂度实现；折叠的 trace/tool 详情 SHALL 不挂载其子内容。

#### Scenario: 流式显示 agent 回复

- **WHEN** agent 通过多个分片持续返回同一 messageId 的文本
- **THEN** 界面在单个消息条目中追加文本并保持流式状态直到回合结束

#### Scenario: 加载历史与实时事件合并

- **WHEN** 用户进入会话时历史事件尚未加载完成但 WebSocket 已收到新事件
- **THEN** 界面在历史加载完成后合并两部分事件
- **AND** 相同 seq 的事件只出现一次

#### Scenario: 会话缓存命中

- **WHEN** 用户切回最近访问过的会话
- **THEN** 界面立即使用缓存的事件与元数据渲染
- **AND** 随后只请求 seq 大于缓存最大 seq 的事件补齐

#### Scenario: 向上加载更早历史

- **WHEN** 用户向上滚动到已加载事件顶部且 hasMore 为 true
- **THEN** 界面请求 before=oldestSeq 的事件并追加到时间线顶部

#### Scenario: 重连补齐

- **WHEN** WebSocket 断开后重新连接
- **THEN** 界面按 since=已加载最大持久 seq 获取缺失事件并合并去重

#### Scenario: 工具调用状态更新

- **WHEN** 同一 toolCallId 收到新的 tool_call_update
- **THEN** 界面更新该工具调用的状态与内容，不新增重复卡片

#### Scenario: 折叠内容不挂载

- **WHEN** 思考或工具详情处于折叠状态
- **THEN** 其内部的 Markdown/代码块组件不挂载，展开后才渲染

#### Scenario: 错误展示

- **WHEN** 会话收到错误事件或 agent 进程异常
- **THEN** 界面显示错误信息并结束当前流式状态
