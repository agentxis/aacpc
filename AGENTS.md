# AGENTS.md — AACPC

本仓库是 AACPC（Alternative Agent Client Protocol Client）。人类交流与代码注释使用中文；技术术语/代码保持英文。

## 结构

- `packages/core`：包名 `@aacpc/core`，纯 Node ACP 内核（连接、注册表、会话/工作区/配置存储）。agent 功能只在这里开发。
- `packages/aacpc`：包名 `aacpc`，bin `aacpc`。Node 侧是 core 的 REST/WS 适配层，`web/` 是浏览器 UI。
- `packages/components`：包名 `@aacpc/components`。所有 UI 组件都在这里。
- `packages/components/src/components/ui`：shadcn CLI 生成，**不要手改**；需要变体时在 `components/acp` 包一层。
- `packages/components/src/components/acp`：ACP 业务组合件（聊天、工具、权限、计划、Composer、Agent 表单、Elicitation 等）。
- 下游 ACP 面板可通过已发布的 `@aacpc/core` 复用 agent 内核；改 core 后需要发版并升级下游。

## 命令

```bash
rush update
rush build --to aacpc
cd packages/aacpc && rushx dev        # tsx server + vite
cd packages/aacpc && rushx typecheck
cd packages/aacpc && rushx test
cd packages/components && rushx typecheck
```

## 约定

- UI 基础件必须用 shadcn CLI 添加（`npx shadcn@4.24.0 add ... -c packages/components`）；只有 shadcn 没有的才自研。
- 主题与 token 在 `packages/components/src/styles/globals.css`；不要写死颜色。
- 服务端只通过 `src/shared/protocol.ts` 与服务端/浏览器共享类型。
- 公共 npm 发布走 GitHub Actions 的 `Release to npm`（见 `RELEASING.md`）；本地分发可用 `npm pack`。下游可通过 `@aacpc/core` 复用 agent 内核。
- 公开仓库 `agentxis/aacpc` 是 CNB 主仓的内容快照，发布流程见 `docs/repository.md`；不要在 GitHub 上直接开发。
- 所有检查集中在 `scripts/ci.sh`，CNB 与 GitHub 两条流水线都调用它；不要只改其中一条。
- 所有改动完成构建/类型检查后再提交；提交前确认 `rush build --to aacpc` 通过。