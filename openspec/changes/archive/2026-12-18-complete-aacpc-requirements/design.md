## Context

AACPC 的浏览器 UI 目前与 server 同包，server 通过 `@fastify/static` 提供静态资源；权限请求已经内联，但 Elicitation
仍由 `AppShell` 的全局 Dialog 渲染，且 `useSessionStream` 不跟踪待处理 Elicitation。分发方式只有 npm 与源码，
官网和二进制安装缺失。

## Goals / Non-Goals

**Goals:**

- 前后端源码与依赖分离，共享类型进入独立私有包。
- 所有需要用户选择/输入的交互都在对话时间线内完成并可刷新恢复。
- 默认 agent/模型/权限可由用户配置并在新建会话/权限请求时生效。
- 提供 npm、二进制与官网三种入口，并在 README/package metadata 中一致展示。
- 用分层测试覆盖 ACP、服务端、组件与浏览器工作流。

**Non-Goals:**

- 不实现 ACP v2。
- 不自动安装 ACP agent 二进制。
- 不改变 ACP agent 侧会话存储；删除只影响 AACPC 本地记录。
- 不把官网做成复杂 CMS，仅提供静态产品页与安装脚本。

## Decisions

- **前端/后端包分离**：前端迁至 `packages/web`（private），协议迁至 `packages/protocol`（private），`aacpc` 仍作为
  唯一 npm CLI 入口并在构建时复制 `packages/web/dist`；独立二进制把 Web 资源以 base64 内嵌进 esbuild bundle，
  由 Node `--build-sea` 打包。
- **内联交互与恢复**：Elicitation 改为 `AcpElicitationCard` 渲染在 `AcpChatView`；`GET /api/sessions/:id` 返回
  `pendingPermissions` 与 `pendingElicitations`，前端合并历史与实时事件。
- **权限策略**：`AgentManager` 每次请求时读取 `getPermissionPolicy`；默认 `ask`，`allow` 优先 `allow_once`，`deny`
  优先 `reject_once`；自动处理会写入时间线 notice。
- **导入会话**：`AcpConnection.listSessions` 分页调用 `session/list`，`AgentManager.importSession` 先落本地会话再调用
  `session/load`，使加载过程中的历史更新能被记录。
- **二进制分发**：使用 Node 26 的 `--build-sea` 生成平台相关可执行文件，GitHub Actions 矩阵构建并上传 Release；
  `scripts/install.sh` 按 `uname` 选择资产。

## Risks / Trade-offs

- [Node SEA 二进制体积较大] → 作为 npm 之外的替代安装方式，不替代 npm 包。
- [自动权限策略可能放大风险] → 默认 `ask`，设置页对 `allow` 给出明确警告。
- [跨版本 Elicitation schema 差异] → 同时兼容 `enum`/`enumNames` 与 ACP `oneOf`。

## Migration Plan

- 现有 `packages/aacpc` 的 npm 安装方式与数据目录保持兼容；新增 `config.json` 字段有默认值，旧配置自动回退。
- 旧会话继续可读；关闭/归档/删除语义与旧实现兼容并补充 UI 说明。
- 回滚：恢复原包结构、移除新 CI job 与二进制工作流即可。
