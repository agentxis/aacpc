## Context

参考 `dsh web` 的侧边栏会话行交互：在支持悬停的设备上，悬停会话行会显示快捷操作按钮，行尾「更多」按钮打开与右键共享的行菜单；菜单按组提供置顶、重命名、复制 Session ID、归档等操作。AACPC 现有侧边栏 `SessionRow` 只是指向 `/sessions/$sessionId` 的 `Link`，会话删除、重命名、置顶、归档、关闭/恢复目前只存在于 `packages/web/src/routes/chat.tsx` 的会话头部菜单。

AACPC 后端已经提供全部对应 API：`/api/sessions/:id/{close,reopen,archive,unarchive,pin,rename}` 与 `DELETE /api/sessions/:id`，服务器还会在会话被活动定时任务引用时返回 409 `schedule_conflict`。因此本变更只需要前端 UI 与交互，不新增协议。

## Goals / Non-Goals

**Goals:**
- 在侧边栏会话列表中补齐会话快捷操作与行菜单，语义与现有会话头部菜单和 `dsh web` 对齐。
- 复用确认对话框与 toast 反馈，覆盖置顶、重命名、关闭/恢复、复制 ID、归档/取消归档、删除。
- 保持现有布局（分组/树/平铺/收藏）与移动端抽屉行为，不引入嵌套交互元素。

**Non-Goals:**
- 不实现会话分叉、标为已读/未读、原生目录打开等 AACPC 尚无后端能力的功能。
- 不实现列表右键菜单与拖拽排序。
- 不改变会话头部菜单、协议或数据模型。

## Decisions

- **行结构**：将 `SessionRow` 拆成外层 `div`，内部为 `Link`（标题、agent、时间）与操作区兄弟节点，操作区使用 24px 图标按钮与「更多」菜单，避免把按钮嵌套在 `Link` 中导致无效 HTML 与点击冒泡导航。操作区始终保留「更多」按钮，快捷置顶/归档按钮通过 `group-hover/session` 与 `group-focus-within/session` 在悬停或键盘聚焦时显示；菜单打开时通过 `DropdownMenuTrigger.onOpenChange` 保持显示。
- **归档/删除确认**：复用 `chat.archiveTitle`、`chat.archiveDescription`、`chat.deleteTitle`、`chat.deleteDescription` 等既有文案和 `Dialog` 组件；归档快捷按钮与菜单项都走确认对话框，符合 `docs/sessions.md` 的既有约定。
- **状态与刷新**：在 `SidebarContent` 中用单个 mutation 统一处理会话操作，成功后失效 `["sessions"]`、`["workspaces"]` 与对应的 `["session", id]` 查询；归档或删除当前打开会话时沿用头部菜单行为返回首页。错误通过 `toast.error` 展示 `ApiError.message`。
- **复制 ID**：从 `@aacpc/components` 导出既有 `copyText` 工具函数（Clipboard API 优先，失败回退 `execCommand`），在菜单点击时复制完整 `session.id` 并给出 toast。
- **归档行语义**：归档行只显示取消归档快捷按钮与菜单项，不显示置顶（服务端拒绝归档会话置顶）和关闭/恢复；重命名、复制 ID、删除仍可用。
- **测试**：为会话行外层添加稳定的 `data-session-id`，通过 Playwright e2e 覆盖悬停快捷按钮、行菜单重命名、复制、归档/取消归档与删除确认。

## Risks / Trade-offs

- 操作区占据约一个图标按钮宽度，会话标题宽度略减；标题仍使用 `truncate` 并在 `title` 属性保留完整文本。
- 在窄屏抽屉中打开行菜单或确认对话框依赖 react-aria 的浮层 portal；与现有工作区菜单/对话框采用同一套组件与层级。
