# Proposal

## Why

当 agent（如 traecli 0.225.0）在 `session/new` / `session/load` 响应中同时返回 legacy `modes` 与 `configOptions`（含 `category: "mode"` 的 `id: "mode"` 选择项）时，会话头部同时渲染 `AcpSessionConfig` 与 legacy modes 的 `Select`，出现两个重复的权限/模式选择框。traecli 切换 `configOptions` 中的 mode 后只在 `session/update` 更新 `modes.currentModeId`，两个选择框显示不一致。

## What Changes

- 在 `@aacpc/components` 的会话配置模块新增 `AcpSessionConfigHeader`，封装「`configOptions` 优先、legacy `modes` 仅作为回退」的渲染规则，并保留 `AcpSessionConfig` 供下游单独使用。
- Web 会话头部改用 `AcpSessionConfigHeader`：`configOptions` 字段存在时不再渲染 legacy modes 下拉框；仅存在 legacy `modes` 时继续渲染；两者都不存在时不渲染。
- 为 legacy modes 选择框补充 `acp.chat.mode` 六语言标签，避免无标签控件。
- 补充组件测试覆盖四种组合与配置值同步。

## Capabilities

### Modified Capabilities

- `web-client`: 会话头部的模式/配置选择器 SHALL 以 `configOptions` 为权威来源，仅在缺少 `configOptions` 时回退 legacy `modes`，且同一时刻 SHALL NOT 同时渲染两套选择器。

## Impact

- 修改 `packages/components/src/components/acp/session-config.tsx`、`packages/web/src/routes/chat.tsx`、i18n 词典与组件测试。
- 不修改 `packages/core` 的 `setConfigOption` 同步逻辑（0.1.5 已使用 `session/set_config_option` 响应的完整 `configOptions` 更新状态，并保留缺省回退）；不改变 ACP 协议与协议数据结构。
