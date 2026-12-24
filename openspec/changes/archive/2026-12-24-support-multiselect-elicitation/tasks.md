# Tasks

## 1. 组件实现

- [x] 1.1 扩展 `ElicitationSchemaProperty` 的 `items` 类型声明
- [x] 1.2 为 `type: "array"` 的 `items.anyOf` / `items.enum` + `enumNames` 渲染复选框组并维护 `string[]` 值
- [x] 1.3 空数组按缺失处理：必填校验不通过且提交内容省略空数组
- [x] 1.4 保持 `question_N_custom`、单选、布尔、数字与字符串字段行为不变

## 2. 测试与验证

- [x] 2.1 扩展 elicitation 组件测试覆盖 `type: "array"` + `items.anyOf` 选项选择与数组提交、`items.enum` + `enumNames`、自定义字符串字段、空数组缺失与省略
- [x] 2.2 运行 `rush build --to aacpc`、`bash scripts/ci.sh` 并归档 OpenSpec change
