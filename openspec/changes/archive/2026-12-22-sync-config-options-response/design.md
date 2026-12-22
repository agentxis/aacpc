## Context

ACP v1 的 `session/set_config_option` 响应包含完整的 `configOptions`。部分 agent（如 traecli）会随模型切换在响应中增删配置项，而不是只修改被设置项的 `currentValue`。AACPC 此前丢弃响应，只在 `session/update` 的 `config_option_update` 通知到达时整体替换配置项。

## Goals / Non-Goals

**Goals:**
- 使用 `session/set_config_option` 响应中的完整 `configOptions` 更新会话状态。
- 保持对响应缺少 `configOptions` 的 agent 的本地 patch 回退。
- 让 `setConfigOption`、`setModel` 与指定模型的 `newSession` 行为一致。
- 避免配置项更新覆盖等待响应期间发生的并发会话更新。

**Non-Goals:**
- 不改变 `session/set_mode` 及其 `config_option_update` 通知的处理方式。
- 不修改前端 UI 或协议数据结构。

## Decisions

- `AcpConnection.setConfigOption()` 返回 `SetSessionConfigOptionResponse["configOptions"] | undefined`，通过 `Array.isArray(response?.configOptions)` 判断字段是否存在且为数组；`setModel()` 直接返回其结果。
- `AgentManager.setConfigOption()` 在 `await` 之后重新读取最新会话状态：响应返回了配置项时整体采用；否则基于最新状态对目标配置项做本地 patch。
- `AgentManager.setModel()` 在响应返回配置项时一并写入；`newSession()` 先取 `session/new` 的 `configOptions`，若设置默认/指定模型时响应返回新的配置项则覆盖后再保存会话。

## Risks / Trade-offs

- 若 agent 返回不完整或空的 `configOptions`，客户端会以响应为准；这符合 ACP v1 的完整集合语义。若个别 agent 违反协议只返回部分项，需要后续按 agent 兼容处理。
