# AGENTS.md — AACPC

本仓库是 AACPC（Alternative Agent Client Protocol Client）。人类交流与代码注释使用中文；技术术语/代码保持英文。

官网：https://aacpc.agentxis.com （`site/`，GitHub/NPM 元信息均指向该地址）。

## 结构

- `packages/core`：包名 `@aacpc/core`，纯 Node ACP 内核（连接、注册表、会话/工作区/配置存储、权限策略）。agent 功能只在这里开发。
- `packages/protocol`：包名 `@aacpc/protocol`（private），服务端与浏览器共享的 REST/WS/配置类型。
- `packages/aacpc`：包名 `aacpc`，bin `aacpc`。Node 侧是 core 的 REST/WS 适配层、CLI 与 Web 静态资源打包；二进制构建脚本在 `scripts/build-binary.mjs`。
- `packages/web`：包名 `@aacpc/web`（private），独立的浏览器前端（Vite + React），通过 `@aacpc/protocol` 与后端通信，开发时通过 Vite 代理 `/api`、`/ws`。
- `packages/components`：包名 `@aacpc/components`。所有 UI 组件都在这里。
- `packages/components/src/components/ui`：shadcn CLI 生成，**不要手改**；需要变体时在 `components/acp` 包一层。
- `packages/components/src/components/acp`：ACP 业务组合件（聊天、工具、权限、计划、Composer、Agent 表单、内联 Elicitation 等）。
- 下游 ACP 面板可通过已发布的 `@aacpc/core` 复用 agent 内核；改 core 后需要发版并升级下游。

## 命令

```bash
node common/scripts/install-run-rush.js update
node common/scripts/install-run-rush.js build --to aacpc
cd packages/aacpc && npm run dev        # tsx server + Vite（@aacpc/web）
bash scripts/ci.sh                      # build + typecheck/lint + 全部单测/集成测试
bash scripts/e2e.sh                     # Playwright e2e（需先安装 Chromium）
cd packages/core && npm test            # ACP 连接/管理器单元测试
cd packages/components && npm test      # 组件测试
cd packages/web && npm test             # 前端时间线测试
cd packages/aacpc && npm run build:binary  # 构建独立可执行文件（Node 26 --build-sea）
```

## 约定

- UI 基础件必须用 shadcn CLI 添加（`npx shadcn@4.24.0 add ... -c packages/components`）；只有 shadcn 没有的才自研。
- 主题与 token 在 `packages/components/src/styles/globals.css`；不要写死颜色。
- 前后端契约只在 `packages/protocol/src/index.ts` 定义；不要让 `packages/web` 直接依赖 `packages/aacpc` 的服务端源码。
- 会话操作语义（关闭/归档/删除）见 `docs/sessions.md`；权限默认策略与内联交互见 `docs/acp.md`。
- 公共 npm 发布走 GitHub Actions 的 `Release to npm`（见 `RELEASING.md`）；本地分发可用 `npm pack`；二进制发布走 `.github/workflows/binary.yml`。下游可通过 `@aacpc/core` 复用 agent 内核。
- 仓库唯一事实源是 GitHub `agentxis/aacpc`；开发分支、PR、CI 与 npm 发布都在 GitHub 完成，见 `docs/repository.md`。
- 所有检查集中在 `scripts/ci.sh`，GitHub 流水线调用它；e2e 由 `scripts/e2e.sh` 在 CI 的 e2e job 中运行。
- 所有改动完成构建/类型检查后再提交；提交前确认 `rush build --to aacpc` 与 `bash scripts/ci.sh` 通过。

## OpenSpec

- 行为或接口变更先写 OpenSpec change：`openspec new change <name>`，按 `proposal → specs → design → tasks` 补齐产物，用 `openspec status --change <name>` 查看缺失项，`openspec validate <name> --strict` 验证。
- 实现并验证后用 `openspec archive <name> -y` 归档；主规格位于 `openspec/specs/`，不要手改已归档 change 的历史规格。
- OpenSpec 共享技能生成在 `.agents/skills/openspec-*`；当前能力基线见 `openspec/specs/`。
