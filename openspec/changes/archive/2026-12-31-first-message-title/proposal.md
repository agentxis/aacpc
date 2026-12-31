## Why

当前新建会话未填写名称时，标题默认是「agent 名称 · 创建时间」，对用户没有语义，多个会话也难以区分。用户通常希望会话标题直接取自自己发出的第一条消息，便于在侧边栏识别会话内容。

## What Changes

- 未指定标题的新会话在发送第一条用户消息（prompt）后，自动以该消息生成的摘要作为会话标题。
- 标题摘要取首条用户消息，压缩连续空白/换行并截断到 80 个字符（超出加 `…`）。
- 后续消息不再自动修改标题；用户显式指定标题或在首条消息前/后重命名的标题不会被覆盖。
- 显式传入名称的会话（导入会话、定时任务会话）保持原有名称来源。
- 补充 core 单元测试与文档说明。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `acp-runtime`: 新建会话未指定标题时，默认标题改为首条用户消息摘要。

## Impact

- `packages/core/src/agent-manager.ts`、core 单元测试与 `docs/sessions.md`。
- 不改变 ACP 协议交互、数据库 schema 与 API 契约。
