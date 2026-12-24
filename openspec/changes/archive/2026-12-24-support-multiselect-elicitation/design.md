## Context

`AcpElicitationCard` 接收 `ElicitationRequestView`，按 `requestedSchema.properties` 渲染字段，并在用户提交时构造 `content`。当前 `ElicitationField` 仅从顶层 `oneOf` / `enum` 生成选项；`type: "array"` 的多选 schema 因而没有选项，落入默认文本 `<Input>`。

## Goals / Non-Goals

**Goals:**
- 支持 `type: "array"` 与 `items.anyOf`（带 `title`）以及 `items.enum` + `items.enumNames` 的多选字段。
- 字段值为 `string[]`，提交内容为选中 const 值数组；支持 `title`、`description` 与 `default`。
- 空数组按缺失处理并从不提交。
- 保留现有字段类型与独立的 `question_N_custom` 字段行为。

**Non-Goals:**
- 不修改 ACP/MCP 协议类型或服务端 Elicitation 处理。
- 不改变单选框、原生布尔输入框、数字与文本输入框的现有外观与提交语义。

## Decisions

- 在组件本地扩展 `ElicitationSchemaProperty.items` 类型，新增 `multiChoicesFor(property)` 统一从 `items.anyOf` / `items.oneOf` / `items.enum` + `enumNames` 提取 `{ value, label }`。
- 与现有单选分支相同，优先使用带标题的 `anyOf`/`oneOf`，否则使用 `enum` 与 `enumNames`。
- 使用 `packages/components/src/components/ui/checkbox.tsx`（shadcn 生成件）渲染复选框组；外层使用 `Field`（`role="group"`）与 `FieldTitle`，每个复选框以选项标题作为可见标签。
- 复选框切换时以 `selected.includes(value)` 构造下一状态，避免受控值丢失；`default` 为数组时初始选中对应项。
- 抽出 `isEmptyValue`：`undefined`、`""`、`null` 与空数组均视为缺失；必填校验使用它，提交时跳过它，从而空数组既不阻止必填（错误地放行）也不进入 `content`。

## Risks / Trade-offs

- 选项 const 值按字符串处理（与现有 `oneOf`/`enum` 选择一致）；若后续协议支持数字 const，需要扩展类型。
- 复选框组使用 `Field` 的 `role="group"`，不依赖单选 Select 的 `htmlFor` 关联；可访问名称通过 `aria-labelledby` 指向标题。
