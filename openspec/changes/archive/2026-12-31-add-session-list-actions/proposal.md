# Proposal

## Why

AACPC 的会话操作目前只集中在会话页头部菜单中，侧边栏会话列表的每一行仅是一个跳转链接。用户要重命名、置顶、归档或删除某个会话时，必须先打开该会话再操作，列表里缺少类似 `dsh web` 的行内快捷入口。

## What Changes

- 侧边栏会话行在鼠标悬停或键盘聚焦时显示快捷按钮：置顶/取消置顶、归档/取消归档；每行始终显示「更多」菜单。
- 行菜单提供与 `dsh web` 对齐的会话操作：置顶/取消置顶、重命名、关闭/恢复会话、复制 Session ID、归档/取消归档、删除会话（永久）。
- 归档会话不提供置顶与关闭/恢复，仅保留重命名、复制 Session ID、取消归档与删除；所有快捷操作都不触发会话跳转。
- 归档与删除复用现有确认对话框；操作成功后刷新会话/工作区列表，对当前打开的会话执行归档或删除后返回首页；失败通过 toast 展示服务端错误（如定时任务引用冲突）。
- 复制 Session ID 复用 `copyText`（安全上下文 Clipboard API + `execCommand` 回退）并给出成功/失败提示。
- 更新 `docs/sessions.md`、六种语言文案与浏览器 e2e 测试。

## Capabilities

### Modified Capabilities

- `web-client`: 侧边栏会话列表 SHALL 为每个会话行提供与 `dsh web` 对齐的会话快捷操作与行菜单。

## Impact

- 修改 `packages/components/src/index.ts`（导出 `copyText`）、`packages/web/src/components/app-shell.tsx`、`packages/web/src/i18n/messages.ts`、`docs/sessions.md`、`packages/web/e2e/aacpc.spec.ts`。
- 仅前端 UI 与文案变化，不改变 REST/WS 协议、本地数据模型与 ACP 交互。
