# 会话操作：关闭、归档与删除

AACPC 中的会话操作只改变本地状态，**都不会删除 agent 自己保存的会话历史**。

| 操作 | 效果 | 数据是否保留 | 如何恢复 |
| --- | --- | --- | --- |
| 关闭（Close） | 释放 ACP 会话，停止 agent 处理 | AACPC 本地事件保留，会话仍在列表 | 点击「恢复会话」，或直接继续发送消息（agent 支持 `session/load` 或 `session/resume` 时） |
| 归档（Archive） | 先关闭，再从默认会话列表隐藏 | AACPC 本地事件保留，`archivedAt` 被记录 | 在「视图 → 归档」中查看并取消归档 |
| 删除（Delete） | 终止运行中的请求、释放 ACP 会话并移除本地记录 | 删除 AACPC 本地 `aacpc.db` 中该会话及其事件，不可撤销 | 不会删除 agent 侧会话；之后可通过「导入 agent 已有会话」重新导入 |

被 active 定时任务引用的会话不能归档或删除：服务端返回 409 `schedule_conflict` 与引用任务列表，需先暂停或删除任务。见 [schedule.md](schedule.md)。

## 状态变化

- 新建会话：`OPEN`（界面显示「就绪」）。
- 发送消息：`RUNNING`（界面显示「运行中」），完成后回到 `OPEN`；出错为 `ERROR`。
- 关闭/归档/agent 进程退出：`CLOSED`（界面显示「已关闭」）。
- 归档在关闭基础上增加 `archivedAt`；取消归档会清除 `archivedAt` 并尝试重新打开（不支持 `session/load` 或 `session/resume` 时保持关闭并记录错误）。
- 删除会先取消运行中的 prompt，并尽力调用 ACP `session/close`，再从本地存储删除。

## 默认会话标题

新建会话未指定标题时，创建后先显示 `agent 名称 · 创建时间` 作为占位标题；发送第一条用户消息后，标题自动更新为该消息生成的摘要（压缩连续空白与换行，超过 80 个字符截断并以 `…` 结尾）。后续消息不会修改标题；显式指定的标题、用户重命名、导入会话与定时任务会话的名称也不会被覆盖。

## 导入 agent 已有会话

通过 `session/list` 读取 agent 侧会话，再通过 `session/load` 或 `session/resume` 恢复：agent 支持 `session/load` 时优先使用（会回放历史更新），仅声明 `sessionCapabilities.resume` 时使用 `session/resume`。导入后会话的 ID 就是 ACP sessionId；
如果本地已存在同一会话则直接复用。该功能要求 agent 声明 `sessionCapabilities.list`，并支持 `session/load` 或 `session/resume`。`session/resume` 不重放历史更新，导入后的本地时间线在产生新消息前为空。

导入正在被原 agent 或其他进程使用的会话会失败（例如 dsh 的 `session "..." is already owned by an active write handle`）；错误消息会保留 agent 返回的详情，此时需先在原 agent 中关闭该会话，或改选其他未打开的会话。

## 界面说明

- 会话标题栏菜单中的「会话操作说明」会解释三种操作。
- 归档与会话删除前都会展示确认对话框，说明对本地与 agent 侧数据的影响。
- 侧边栏「视图 → 归档」可切换隐藏归档、显示全部或仅归档。
- 侧边栏会话行悬停或键盘聚焦时显示置顶/取消置顶与归档/取消归档快捷按钮，行尾「更多」菜单提供置顶/取消置顶、重命名、关闭/恢复会话、复制 Session ID、归档/取消归档与删除会话；归档行仅保留重命名、复制 Session ID、取消归档与删除。快捷操作不会打开会话；归档与删除仍先展示确认对话框，对当前打开会话执行归档或删除后会返回首页。
