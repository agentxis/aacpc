## Context

`packages/core` 提供 ACP 客户端、agent 配置与会话/工作区存储，`packages/aacpc` 提供 CLI、Fastify API/WebSocket 与 React Web UI。现有 `README.md`、`docs/architecture.md`、`docs/acp.md` 已描述大部分行为，但仓库没有 OpenSpec 规格。当前没有历史 change 可供合并，因此需要一次性建立初始基线。

## Goals / Non-Goals

**Goals:**

- 使用 repo-local OpenSpec（不注册独立 store），沿用默认 `spec-driven` schema。
- 用 5 个能力规格固化现有可观察行为，作为后续 change 的比较基线。
- 使用 `.agents/skills` 共享技能作为 AI agent 的统一入口。

**Non-Goals:**

- 不把 README、CONTRIBUTING、RELEASING 等用户文档迁入 OpenSpec。
- 不在规格中规定 TypeScript 类、函数名、文件布局等实现细节。
- 不逐条列出全部 agent 预设；只规定预设目录、安装状态与配置行为。
- 不修改或修复当前实现；本次只记录基线。

## Decisions

- **通过归档 change 建立基线**：`openspec/specs/` 的初始内容由 change 的 ADDED Requirements 合并而来，因此先建立 `adopt-openspec`，验证后归档。直接手写主规格会绕过验证与归档流程。
- **按可观察能力划分规格**：分为 `acp-runtime`、`agent-registry`、`local-data`、`local-server`、`web-client`；这些边界描述行为，不直接映射包目录。
- **中文说明、英文结构**：正文使用中文，章节标题、SHALL/MUST 与 Scenario 结构保持英文，与仓库 `AGENTS.md` 的语言约定和现有 OpenSpec 用法一致。
- **不引入独立 OpenSpec store**：所有规格和 change 都在 AACPC 仓库内，便于公开协作与检出；后续若与其他仓库共享规格再引入 store。

## Risks / Trade-offs

- [基线可能落后于代码] → 规格基于当前 `main` 的标签与行为；后续行为变更必须同步更新 spec。
- [细节过多导致维护成本高] → 规格只描述外部可观察行为，避免类、函数和依赖选择。
- [在公开仓库增加规划文档] → 规格仅包含产品行为与接口约束，不含内部基础设施信息。

## Migration Plan

1. 初始化 OpenSpec 并提交配置与共享技能。
2. 创建 `adopt-openspec` change，写入 5 个能力的 delta 规格、proposal、design、tasks。
3. 运行 `openspec validate adopt-openspec --strict`，归档 change 并检查主规格。
4. 回滚：删除 `.agents/skills/openspec-*` 与 `openspec/` 目录即可恢复初始化前状态。
