## ADDED Requirements

### Requirement: Elicitation 多选字段

AACPC Web 界面的 Elicitation 卡片 SHALL 支持 `type: "array"` 的多选枚举字段：选项来自 `items.anyOf`（带 `title` 的 `{ const, title }` 列表）或 `items.enum` 与可选 `items.enumNames`。该类字段 SHALL 渲染为复选框组并显示字段 `title` 与 `description`，支持 `default` 值，字段值 SHALL 为 `string[]`。提交时 SHALL 将选中的 const 值数组写入 `content[field]`。空数组 SHALL 视为缺失：必填字段为空数组时 SHALL NOT 允许提交，且提交内容 SHALL NOT 包含空数组。独立的 `question_N_custom` 等字符串字段与现有单选、布尔、数字、整数字段渲染 SHALL 保持不变。

#### Scenario: 多选 anyOf 选项并提交数组

- **WHEN** Elicitation schema 包含 `type: "array"` 且 `items.anyOf` 提供「选项 A」「选项 B」「选项 C」
- **THEN** 界面渲染可勾选的选项组
- **AND** 用户选中「选项 A」与「选项 C」并提交时，`content` 中对应字段为 `["A", "C"]`

#### Scenario: items.enum 与 enumNames 多选

- **WHEN** Elicitation schema 的数组字段使用 `items.enum` 与 `items.enumNames`
- **THEN** 界面按 `enumNames` 显示选项标签并按 `enum` 值提交数组

#### Scenario: 空数组视为缺失

- **WHEN** 必填数组字段没有任何选项被选中
- **THEN** 表单不提交
- **AND** 可选数组字段为空数组时，提交内容不包含该字段

#### Scenario: 保留自定义字符串字段

- **WHEN** schema 同时包含 `question_0` 数组字段与 `question_0_custom` 字符串字段
- **THEN** 用户填写的 `question_0_custom` 值仍按字符串提交
