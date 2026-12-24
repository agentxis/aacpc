## Context

`packages/web/src/routes/chat.tsx` 原先无条件渲染 `<AcpSessionConfig options={meta.configOptions} />`，并在 `meta.modes.availableModes.length > 0` 时额外渲染 legacy modes Select。Zed 的 ACP v1 实现将 `configOptions`（`Some`）视为优先来源并丢弃 legacy `modes`，只在没有 `configOptions` 时使用 legacy `modes`。AACPC core 的 `AgentManager.setConfigOption()` 已优先采用响应返回的完整 `configOptions`，`handleUpdate` 也会处理 `config_option_update`；`server.status` 事件会把更新后的会话元数据广播给 Web，值同步链路已存在。

## Goals / Non-Goals

**Goals:**
- `configOptions` 字段存在时只渲染 `configOptions` 选择器，不再渲染 legacy modes。
- 仅 legacy `modes` 时保持原有回退行为；两者都无时不渲染选择器。
- 配置值变化（包括 `setConfigOption` 更新后广播的会话元数据）能正确反映在受控选择框上。

**Non-Goals:**
- 不按 `category` 重排或合并 `configOptions` 中不同类型的选项；当前每个 `configOptions` 项只渲染一次。
- 不修改 core 的 `setConfigOption` / `config_option_update` 处理逻辑与协议类型。

## Decisions

- 新增 `AcpSessionConfigHeader` 组合 `AcpSessionConfig` 与 legacy modes Select：判断条件使用 `configOptions !== undefined`（字段存在即权威），而非仅判断数组非空。
- 保留 `AcpSessionConfig` 与 `AcpSessionConfigHeaderProps` 导出，Web 路由只消费新组合件。
- 分别传递 `disabled`（configOptions）与 `modeDisabled`（legacy modes），保持原有禁用语义。
- legacy modes Select 增加 `aria-label={t("acp.chat.mode")}` 与 `data-slot="acp-session-mode"`；`AcpSessionConfig` 外层增加 `data-slot="acp-session-config"` 便于测试与样式定位。
- 测试直接渲染 `AcpSessionConfigHeader`，覆盖 both / only modes / only configOptions / neither 四种组合，以及 `configOptions` 与 legacy modes 的受控值在重渲染后同步。

## Risks / Trade-offs

- 若 agent 返回空 `configOptions` 数组同时返回 legacy `modes`，界面将不再显示 legacy modes（字段存在即优先）；这与 Zed 语义一致，并避免两套选择器并存。
- 若未来 `configOptions` 中存在多个 `category: "mode"` 项，本次不额外去重；当前 agent 只返回一个 `id: "mode"` 项。
