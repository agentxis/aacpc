# Tasks

## 1. 实现

- [x] 1.1 从 `@aacpc/components` 导出 `copyText`，在 `SidebarContent` 增加会话快捷操作 mutation 与确认对话框状态
- [x] 1.2 重构 `SessionRow`：悬停/聚焦快捷置顶与归档按钮、始终可见的「更多」菜单（重命名、置顶、关闭/恢复、复制 ID、归档/取消归档、删除）与归档行菜单收敛
- [x] 1.3 同步归档/删除当前会话返回首页、操作成功刷新列表与失败 toast
- [x] 1.4 在 `packages/web/src/i18n/messages.ts` 补齐六种语言文案

## 2. 文档与测试

- [x] 2.1 更新 `docs/sessions.md` 的界面说明
- [x] 2.2 在 `packages/web/e2e/aacpc.spec.ts` 增加会话列表快捷操作 e2e 用例（悬停按钮、行菜单重命名、复制、归档/取消归档、删除）
- [x] 2.3 运行 `rush build --to aacpc` 与 `bash scripts/ci.sh`
- [x] 2.4 运行 `bash scripts/e2e.sh`

## 3. 交付

- [x] 3.1 校验并归档 OpenSpec change，提交、推送并创建英文 PR
