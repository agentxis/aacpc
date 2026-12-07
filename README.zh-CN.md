# AACPC

**Alternative Agent Client Protocol Client** —— 本地优先的 ACP 浏览器客户端。

[English](README.md) · [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![ACP v1](https://img.shields.io/badge/ACP-v1-6f42c1.svg)](https://agentclientprotocol.com/)
[![CI](https://github.com/agentxis/aacpc/actions/workflows/ci.yml/badge.svg)](https://github.com/agentxis/aacpc/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D22.20-339933.svg)](https://nodejs.org/)

AACPC 是 [Agent Client Protocol](https://agentclientprotocol.com/) 的本地优先 Web 客户端。它把 ACP agent 作为本机
子进程启动，通过 stdio JSON-RPC 通信，把消息、思考过程、工具调用、计划、权限、终端输出与文件操作流式呈现在
React UI 中。提示词、凭据与会话数据都留在你的机器上。

## 为什么做 AACPC

ACP 让 agent 可以在不同编辑器之间复用；AACPC 给这套协议一个独立、本地优先的落点：

- **默认只在本机**：服务只监听 `127.0.0.1`，所有请求都要启动 token；除非 agent 自己访问外部服务，否则数据不出本机。
- **多 Agent**：同时配置多个 ACP agent，按会话切换。
- **会话连续**：会话与事件落盘，断线重连后可 replay；支持 `session/load` 的 agent 可重新打开。
- **完整 ACP 面**：权限、Elicitation、计划、模式、模型/配置项、终端、文件读写与进程清理都由客户端处理。

## 功能

- 内置 36 个 agent 预设，包括 OpenCode、Claude Agent、Codex CLI、Gemini CLI、Qwen Code、DeepSeek Harness。
- 流式 Markdown、打字机效果、思考过程、工具调用、计划与终端输出。
- 权限确认与结构化 Elicitation 表单。
- 工作区：按目录聚合会话、收藏、归档、重命名、搜索与过滤。
- 由 ACP `configOptions` 驱动的模型 / 推理强度 / 模式选择器。
- 会话关闭/恢复、归档/取消归档、置顶/重命名/删除。
- 配置、agent 环境变量、会话历史与日志都在 `~/.aacpc`（可用 `AACPC_HOME` 覆盖）。

## 快速开始

### 环境要求

- Node.js **>= 22.20**（见 `rush.json`）
- Rush 5（仓库会自动引导 pnpm）

### 从源码运行

```bash
git clone https://github.com/agentxis/aacpc.git
cd aacpc
node common/scripts/install-run-rush.js update
node common/scripts/install-run-rush.js build --to aacpc
cd packages/aacpc
npm start
```

启动后终端会打印带访问 token 的本地地址。必须通过该地址访问，不要直接暴露端口。

### 全局安装

```bash
npm i -g aacpc
aacpc
```

如果所用 registry / 镜像尚未同步最新版本，可以安装固定版本，或从本地 tarball 安装：

```bash
cd packages/aacpc
npm pack
npm i -g ./aacpc-*.tgz
```

## 使用

```bash
aacpc [--port 7317] [--host 127.0.0.1] [--data-dir ~/.aacpc] [--token <token>] [--no-open] [--verbose]
aacpc --version
```

| 选项 | 说明 |
| --- | --- |
| `--port` | HTTP 端口（默认 `7317`；`0` 为随机端口） |
| `--host` | 监听地址（默认 `127.0.0.1`） |
| `--data-dir` | 数据目录（默认 `~/.aacpc`） |
| `--token` | 访问 token（默认每次启动随机生成） |
| `--no-open` | 不自动打开浏览器 |
| `--verbose` | 调试日志 |

数据目录：

```text
~/.aacpc/
├── config.json     # 主题、默认工作目录、UI 偏好
├── agents.json     # agent 命令、参数、环境变量与默认值
├── sessions.json   # 会话元数据与事件历史
├── workspaces.json # 已登记工作区
└── logs/
```

首次启动只预置 **OpenCode** 一个 agent；更多 agent 可在 UI 的「Agent 仓库」中添加。AACPC 不会自动安装二进制。

## 架构

```text
浏览器（React 19 + shadcn/ui + TanStack）
        │  HTTP / WebSocket（token 保护）
        ▼
AACPC server（Fastify）
        │
        ├── @aacpc/core：ACP 连接、注册表、会话、工作区、权限
        └── 子进程：ACP agent（stdio JSON-RPC）
```

| 包 | 角色 |
| --- | --- |
| `packages/core` | `@aacpc/core`：与框架无关的 ACP client、注册表、存储与进程管理 |
| `packages/components` | `@aacpc/components`：shadcn/ui（React Aria）组件与 ACP 聊天组合件 |
| `packages/aacpc` | `aacpc`：CLI、Fastify API/WS 适配层与 Web 应用 |

## 开发

```bash
node common/scripts/install-run-rush.js update
node common/scripts/install-run-rush.js build --to aacpc

cd packages/aacpc
npm run dev        # server + Vite
npm run typecheck
npm test
```

- 全仓库 TypeScript。
- UI 基础件由 shadcn CLI 生成，位于 `packages/components/src/components/ui`；ACP 业务组合件在
  `packages/components/src/components/acp`。
- 服务端与浏览器共享类型只在 `packages/aacpc/src/shared/protocol.ts` 中定义。

## 发布

npm / GitHub Actions 发布流程见 [RELEASING.md](RELEASING.md)。

## 贡献

欢迎 Issue 与 PR。提交前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，并遵守
[Code of Conduct](CODE_OF_CONDUCT.md)。安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。

## 许可证

[MIT](LICENSE) © 2026 AACPC contributors