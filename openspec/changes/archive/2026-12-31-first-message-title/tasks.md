## 1. 实现

- [x] 1.1 在 core 中实现默认标题摘要生成与自动标题判定
- [x] 1.2 在 `prompt` 首条用户消息路径自动更新会话标题并广播元数据
- [x] 1.3 更新 `docs/sessions.md` 说明默认标题行为
- [x] 1.4 补充 core 单元测试覆盖首条消息、长/多行消息、后续消息、显式标题/重命名、导入/定时任务场景

## 2. 验证

- [x] 2.1 运行 `rush build --to aacpc` 与 `bash scripts/ci.sh` 通过

## 3. 归档

- [x] 3.1 校验并归档 OpenSpec change `2026-12-31-first-message-title`
