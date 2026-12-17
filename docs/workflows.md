# Agent 与工具配合的工作流

AACPC 把一次 ACP 对话视为「用户消息 → agent 思考 → 工具调用 → 用户确认 → 工具结果 → agent 回复」的完整工作流。

## 流程

1. 用户在 Composer 中发送任务。
2. agent 通过 `session/update` 返回思考与文本，AACPC 实时追加到对话时间线。
3. agent 发起 `tool_call`（例如写文件、执行命令）时，工具卡片出现在对话流中，状态从「等待中」变为「运行中」。
4. 若 agent 需要授权，它发送 `session/request_permission`；AACPC 在对话流内渲染权限卡片（不弹全屏对话框），
   用户选择后把对应 `optionId` 返回给 agent。默认权限策略为 `ask`，也可在设置中改为 `allow` / `deny`。
5. agent 通过 `tool_call_update` 返回工具结果（diff、终端输出、文本等），时间线更新同一张工具卡片。
6. 若 agent 需要补充信息，它发送 `elicitation/create`；AACPC 在对话流内渲染表单，用户提交后继续当前回合。
7. agent 返回最终消息并以 `stopReason` 结束回合。

## 内置演示与测试

仓库中的 mock ACP agent（`packages/core/test/fixtures/mock-agent.mjs`）提供以下确定性场景：

| 输入文本 | 行为 |
| --- | --- |
| 普通文本 | 返回 `hello from mock: <text>` |
| 包含 `tool` | 发送 `tool_call`，请求权限，用户允许后发送 `tool_call_update` 完成事件 |
| 包含 `elicitation` | 发送带 `oneOf` 枚举的表单 Elicitation，提交后返回所选值 |
| 包含 `fs` | 通过 `fs/write_text_file` 与 `fs/read_text_file` 读写会话工作目录中的文件 |
| 包含 `cancel` | 持续运行直到收到 `session/cancel` |

## 自动化验证

- ACP 连接单测：`packages/core/test/acp-connection.test.ts`（初始化、prompt、权限、Elicitation、文件、会话列表与取消）。
- AgentManager 单测：`packages/core/test/agent-manager.test.ts`（默认配置、权限策略、导入、归档/关闭/删除）。
- 服务端集成测试：`packages/aacpc/test/integration.test.ts`（REST、权限与 Elicitation 回复、WebSocket 鉴权）。
- 浏览器 e2e：`packages/web/e2e/aacpc.spec.ts`（agent 与工具工作流、内联 Elicitation 与切换会话、导入会话、会话操作说明）。
