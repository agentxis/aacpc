## Why

前一版实现已经具备 ACP 基础能力，但对外分发（npm/二进制/官网）、前后端包边界、默认配置、会话导入、
测试覆盖与对话流交互仍有缺口：权限与 Elicitation 的选择曾以全屏模态框呈现，刷新后无法恢复；会话关闭、归档、
删除语义不清晰；对话框样式与文案存在异常。

## What Changes

- 拆分前端 `@aacpc/web` 与共享协议 `@aacpc/protocol`，`aacpc` 仅保留 CLI/服务端并内嵌 Web 构建产物。
- 新增官网 `https://aacpc.agentxis.com`（`site/`），更新 GitHub 与 npm 元信息；文档补充 npm 与二进制安装方式。
- 新增 `build-binary` 脚本与 `Build binaries` workflow，提供 `install.sh` 一键安装独立可执行文件。
- 权限与 Elicitation 全部内联到对话流，移除全屏弹窗；Elicitation 支持 ACP `oneOf` 枚举与必填校验，刷新可恢复待处理请求。
- 设置支持默认 Agent、默认模型与默认权限策略（`ask` / `allow` / `deny`）。
- 支持通过 ACP `session/list` + `session/load` 导入 agent 已有会话。
- 明确并说明关闭、归档、删除三种会话操作的区别；修复对话框尺寸/滚动与多余的 ACP 文案。
- 补充 core ACP 单测、组件测试、服务端集成测试、前端测试与 Playwright e2e（含 agent 与工具配合工作流）。

## Capabilities

### New Capabilities

- `distribution`: npm/二进制/官网分发与安装方式。

### Modified Capabilities

- `acp-runtime`: 权限默认策略、Elicitation 内联与 `oneOf`、导入已有会话。
- `local-data`: 默认 agent/模型/权限配置字段。
- `local-server`: 会话列表/导入 API。
- `web-client`: 内联权限/Elicitation、默认配置、会话导入与操作说明。

## Impact

- 新增私有包 `packages/web`、`packages/protocol`；`aacpc` 构建时复制 Web 产物或内嵌到独立二进制。
- 新增测试目录与 Playwright 依赖，CI 增加 e2e job 与二进制发布 workflow。
- 不引入凭据或内部基础设施信息。
