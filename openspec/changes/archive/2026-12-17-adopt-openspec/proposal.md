## Why

AACPC 已有 README、架构文档与协议文档，但 OpenSpec 目录和可验证的行为规格尚未建立。当前没有可检索的 spec，后续变更也无法以统一格式声明行为差异。本次先初始化 OpenSpec，并把已实现的核心行为沉淀为基线规格。

## What Changes

- 初始化 OpenSpec：`openspec/config.yaml`、`openspec/specs/`、`openspec/changes/` 与 `.agents/skills/openspec-*` 共享技能。
- 新增 5 个能力的基线规格：`acp-runtime`、`agent-registry`、`local-data`、`local-server`、`web-client`。
- 在 `AGENTS.md` 增加 OpenSpec 工作约定：行为变更先写 change，验证后归档。
- 本次不修改运行时行为、构建脚本、依赖和公开 API。

## Capabilities

### New Capabilities

- `acp-runtime`: ACP v1 初始化与能力声明、agent 会话生命周期、会话恢复、权限/Elicitation、文件/终端辅助与更新归一化。
- `agent-registry`: 内置 agent 预设、首次运行种子、agent 配置、启动/认证与进程终止。
- `local-data`: 本机数据目录、配置与会话事件持久化、工作区汇总和文件权限。
- `local-server`: CLI 参数、本地 HTTP/WebSocket 服务、token/Origin 校验、REST API 与静态资源回退。
- `web-client`: 浏览器 token 处理、时间线渲染、会话/工作区界面、权限/Elicitation 交互和 agent/设置界面。

### Modified Capabilities

- 无。

## Impact

- 仅新增文档、OpenSpec 配置和 `.agents/skills/openspec-*` 生成技能。
- 不改变运行时行为、依赖、构建产物或 npm 发布内容；现有测试与构建命令保持不变。
- 所有新增文件均不包含凭据或内部基础设施信息。
