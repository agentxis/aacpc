# Tasks

## 1. 复制能力

- [x] 1.1 新增 `packages/components/src/lib/clipboard.ts`，实现 `copyText` 与 execCommand 回退（恢复焦点、清理 textarea）
- [x] 1.2 新增 `packages/components/src/components/acp/copy-button.tsx`，复制成功后短暂显示已复制状态
- [x] 1.3 在 `chat-view.tsx` 的 agent 回复下方渲染复制按钮，其他时间线项不渲染
- [x] 1.4 六种语言词典补充 `acp.chat.copy` 与 `acp.chat.copied`

## 2. 测试与验证

- [x] 2.1 新增 clipboard 单元测试覆盖 API 成功、API 不可用回退、API reject 回退与全部失败
- [x] 2.2 扩展 chat-view 测试覆盖仅 agent 显示复制按钮、复制完整 Markdown 与已复制状态
- [x] 2.3 运行 `rush build --to aacpc`、`bash scripts/ci.sh` 并归档 OpenSpec change
