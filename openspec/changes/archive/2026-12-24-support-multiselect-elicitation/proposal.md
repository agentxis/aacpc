# Proposal

## Why

部分 ACP agent（如 traecli）使用 MCP 多选枚举 schema 发送 Elicitation：字段 `type` 为 `array`，选项位于 `items.anyOf`（或 `items.enum` + `items.enumNames`）。当前组件只识别顶层 `oneOf`/`enum`，数组字段会退化成文本输入框，无法选择选项，提交的内容也不是 `string[]`。

## What Changes

- `ElicitationSchemaProperty` 增加 `items` 类型声明，支持 `items.anyOf`、`items.oneOf`、`items.enum` 与 `items.enumNames`。
- 对 `type: "array"` 且存在选项的字段渲染复选框组，支持标题、描述与 `default` 值，字段值为 `string[]`。
- 提交时把选中的选项值作为数组写入 `content[key]`；空数组按缺失处理，必填校验不通过，且不会提交空数组。
- 保留 `question_N_custom` 等字符串字段以及现有单选、布尔、数字与字符串字段渲染。
- 不修改协议侧数据结构，仅修复组件渲染与提交整形。

## Capabilities

### Modified Capabilities

- `web-client`: Elicitation 卡片 SHALL 支持数组型多选枚举字段并以 `string[]` 提交；空数组 SHALL 视为缺失且不提交。

## Impact

- 修改 `packages/components/src/components/acp/elicitation.tsx` 与组件测试。
- 不改变 `packages/protocol`、`packages/core` 与 `packages/aacpc` 的服务端行为。
