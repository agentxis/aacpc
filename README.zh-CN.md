# AACPC

**Alternative Agent Client Protocol Client** —— 本地优先的 ACP 浏览器客户端。

[English](README.md) · [简体中文](README.zh-CN.md) · [官网](https://aacpc.agentxis.com)

[![Website](https://img.shields.io/badge/website-aacpc.agentxis.com-6d5dfc.svg)](https://aacpc.agentxis.com)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![ACP v1](https://img.shields.io/badge/ACP-v1-6f42c1.svg)](https://agentclientprotocol.com/)
[![CI](https://github.com/agentxis/aacpc/actions/workflows/ci.yml/badge.svg)](https://github.com/agentxis/aacpc/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D22.20-339933.svg)](https://nodejs.org/)

AACPC 是 [Agent Client Protocol](https://agentclientprotocol.com/) 的本地优先 Web 客户端。它把 ACP agent 作为本机
子进程启动，通过 stdio JSON-RPC 通信，把消息、思考过程、工具调用、计划、权限确认与 Elicitation 表单流式呈现
在 React UI 中。提示词、凭据与会话数据都留在你的机器上。

官网：**https://aacpc.agentxis.com**

## 为什么做 AACPC

ACP 让 agent 可以在不同编辑器之间复用；AACPC 给这套协议一个独立、本地优先的落点：

- **默认只在本机**：服务只监听 `127.0.0.1`，所有请求都要启动 token；除非 agent 自己访问外部服务，否则数据不出本机。
- **多 Agent**：同时配置多个 ACP agent，按会话切换。
- **会话连续**：会话与事件落盘，断线重连后可 replay；支持 `session/load` 或 `session/resume` 的 agent 可重新打开，支持 `session/list` 的
  agent 可以导入已有会话。
- **完整 ACP 面**：权限、Elicitation、计划、模式、模型/配置项、终端、文件读写与进程清理都由客户端处理。
- **前后端分离**：浏览器 UI（`@aacpc/web`）与 Fastify 服务端/CLI（`aacpc`）分属独立包，通过类型化 REST/WebSocket
  协议（`@aacpc/protocol`）通信。

## 功能

- 内置 36 个 agent 预设，包括 OpenCode、Claude Agent、Codex CLI、Gemini CLI、Qwen Code、DeepSeek Harness。
- 流式 Markdown、打字机效果、思考过程、工具调用、计划与终端输出。
- 权限确认与结构化 Elicitation 直接显示在对话流中，不弹全屏对话框，不阻塞切换会话，刷新后也能恢复待处理请求。
- ACP 认证：agent 要求登录时，AACPC 展示其 `authMethods`、转发 agent 的登录链接，并在登录完成后自动重试新建会话。
- 导入 agent 已有会话（基于 ACP `session/list` 与 `session/load` / `session/resume`）。
- 工作区：按目录聚合会话、收藏、归档、重命名、搜索与过滤。
- 由 ACP `configOptions` 驱动的模型 / 推理强度 / 模式选择器。
- 在设置中配置默认 agent、默认模型与默认权限策略。
- 支持联合国六种官方语言（阿拉伯语、中文、英语、法语、俄语、西班牙语）的界面，含阿拉伯语 RTL 布局；可在设置中选择语言（默认跟随浏览器）。
- 明确区分会话的**关闭**、**归档**与**删除**语义（见 [docs/sessions.md](docs/sessions.md)）。
- 定时任务：按 `at` / `after` / `every` / `daily` / `weekly` / `cron` / `rrule` 向已有会话或新会话自动发送 prompt，支持暂停、恢复、立即执行与重启恢复（见 [docs/schedule.md](docs/schedule.md)）。
- 配置、agent 环境变量、会话历史与日志都在 `~/.aacpc`（可用 `AACPC_HOME` 覆盖）。

## 快速开始

### 环境要求

- npm / 源码安装需要 Node.js **>= 22.20**（见 `rush.json`）；独立二进制自带运行时。
- Rush 5（仅从源码构建时需要；仓库会自动引导 pnpm）。

### 使用 npm 安装

推荐使用 npm 全局安装：

```bash
npm i -g aacpc
aacpc
```

也可以不全局安装，直接运行：

```bash
npx aacpc
```

如果所用 registry / 镜像尚未同步最新版本，可以安装固定版本，或从本地 tarball 安装：

```bash
npm i -g aacpc@0.1.1
# 或者
cd packages/aacpc
npm pack
npm i -g ./aacpc-*.tgz
```

### 二进制安装

Linux、macOS 与 Windows 的独立可执行文件发布在
[GitHub Releases](https://github.com/agentxis/aacpc/releases)：

```bash
curl -fsSL https://aacpc.agentxis.com/install.sh | sh
aacpc
```

安装脚本会自动识别系统与 CPU 架构，把 `aacpc` 安装到 `~/.local/bin`（可用 `AACPC_INSTALL_DIR` 覆盖）。
需要指定版本时设置 `AACPC_VERSION=0.1.1`。也可以从 Releases 页面手动下载 `aacpc-<os>-<arch>`。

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

## 使用

```bash
aacpc [--port 7317] [--host 127.0.0.1] [--data-dir ~/.aacpc] [--token <token>]
      [--public-url <url>] [--trusted-host <authority>] [--tls-cert <file> --tls-key <file>]
      [--no-open] [--verbose]
aacpc --version
```

| 选项 | 说明 |
| --- | --- |
| `--port` | HTTP 端口（默认 `7317`；`0` 为随机端口） |
| `--host` | 监听地址（默认 `127.0.0.1`） |
| `--data-dir` | 数据目录（默认 `~/.aacpc`） |
| `--token` | 访问 token（默认每次启动随机生成） |
| `--public-url` | 对外公告的 HTTP(S) 根地址，用于打印/打开的 URL；只做公告不授予信任；仅支持根路径 |
| `--trusted-host` | 允许的浏览器 `Host`/`Origin` authority（`host` 或 `host:port`，可重复） |
| `--tls-cert` / `--tls-key` | 直接以 HTTPS 监听所需的 PEM 证书链与无口令私钥（必须同时提供） |
| `--no-open` | 不自动打开浏览器 |
| `--verbose` | 调试日志 |

数据目录：

```text
~/.aacpc/
├── config.json     # 语言、主题、默认工作目录/agent/模型/权限、UI 偏好
├── agents.json     # agent 命令、参数、环境变量与默认值
├── aacpc.db        # SQLite：会话、事件历史、工作区、kv
├── auth-secret     # 浏览器会话 Cookie 签名密钥（0600）
├── remote-access.json  # 已登录浏览器会话/设备列表（0600）
└── logs/
```

### 远程访问

打开启动时打印的 `/?token=...` URL 后，服务端把启动令牌换取为 30 天有效的签名 `HttpOnly; SameSite=Strict`
会话 Cookie 并 303 跳转到 `./`；签名密钥持久化在 `auth-secret`，重启后 Cookie 仍有效。页面请求需要该 Cookie，
`/api/*` 接受 Cookie 或 `X-AACPC-Token` 请求头，`/ws` 接受 Cookie 或 `?token=` 查询参数。

通过反向代理或原生 TLS 暴露服务时：

```bash
aacpc --host 127.0.0.1 --port 7318 --no-open \
  --public-url https://app.example:8443/ \
  --trusted-host app.example:8443
```

所有请求先经过浏览器信任栅栏：`Host` 必须是回环地址、监听绑定地址或 `--trusted-host` 声明的 authority；跨站请求
或与 `Host` 不同源的 `Origin` 会返回 403。反向代理必须保留浏览器可见的 `Host`（含端口）并转发 WebSocket 升级。
`--public-url` 只用于公告地址、不授予信任，也不支持路径前缀。完整说明（Cookie 模型、nginx 示例、TLS 参数与排查）
见 [docs/remote-access.md](docs/remote-access.md)。

登录后侧边栏的「远程访问」页面（`/remote-access`）提供类似 `dsh web` 远程连接设置的管理入口：复制带令牌的登录
链接、生成/重新生成/取消 120 秒一次性二维码登录（匿名 `/login` 页兑换），以及查看已登录设备的在线状态并退出其他
设备。只有地址受信任时才在链接与二维码中包含凭据；回环地址显示链接但不提供二维码，未受信任地址只显示干净地址。

旧版 `sessions.json` / `workspaces.json` 会在首次启动时自动迁移，并保留为 `.bak-<时间戳>` 备份。

首次启动只预置 **OpenCode** 一个 agent；更多 agent 可在 UI 的「Agent 仓库」中添加。AACPC 不会自动安装二进制。

### 界面语言

AACPC Web 界面支持联合国六种官方语言：阿拉伯语、中文、英语、法语、俄语、西班牙语。在「设置 → 外观 → 语言」中
选择：`auto`（默认，跟随浏览器）、`ar`、`zh`、`en`、`fr`、`ru` 或 `es`。选择保存在 `config.json`，切换后无需
刷新页面；阿拉伯语界面自动切换为从右到左（RTL）布局；不受支持的浏览器语言回退英文。agent 提供的内容（会话标题、
工具名、权限选项名称、回复等）按原样展示。

### 默认配置

在「设置 → 默认 Agent、模型与权限」中可以配置：

- `defaultAgentId`：新建会话时默认选中的 agent。
- `defaultModel`：全局默认模型；新建会话未指定模型时使用（优先于 agent 自身的 `defaultModel`）。
- `defaultPermission`：`ask`（默认，每次询问）、`allow`（自动选择 `allow_once`，不存在时选择其他 `allow_*`）、
  `deny`（自动选择 `reject_once` / `reject_*`，不可用时取消）。

### 会话操作：关闭、归档与删除

三种操作都只影响 AACPC 本地状态，都不会删除 agent 自己保存的会话历史。

- **关闭会话**：释放 ACP 会话并停止 agent 处理，保留本地历史，会话仍在列表中；之后可恢复会话或继续发送消息。
- **归档会话**：先关闭再从默认列表隐藏，本地记录仍保留；可在归档视图中取消归档恢复。
- **删除会话**：永久移除 AACPC 本地会话记录与事件历史，不可撤销；agent 侧会话保留，之后可重新导入。

详见 [docs/sessions.md](docs/sessions.md)。

## 架构

```text
浏览器（React 19 + shadcn/ui + TanStack）— packages/web（@aacpc/web）
        │  HTTP / WebSocket（token 或会话 Cookie，类型协议在 @aacpc/protocol）
        ▼
AACPC 服务端 + CLI — packages/aacpc（aacpc）
        │
        ├── @aacpc/core：ACP 连接、注册表、会话、工作区、权限
        └── 子进程：ACP agent（stdio JSON-RPC）
```

| 包 | 角色 |
| --- | --- |
| `packages/core` | `@aacpc/core`：与框架无关的 ACP client、注册表、存储与进程管理 |
| `packages/protocol` | `@aacpc/protocol`：服务端/前端共享的 REST/WebSocket 类型（private） |
| `packages/components` | `@aacpc/components`：shadcn/ui（React Aria）组件与 ACP 聊天组合件 |
| `packages/web` | `@aacpc/web`：浏览器前端（Vite/React SPA，private） |
| `packages/aacpc` | `aacpc`：CLI、Fastify API/WS 服务端与内嵌 Web 资源 |

前后端可以分别开发：`@aacpc/web` 使用 Vite（5271 端口）并把 `/api`、`/ws` 代理到服务端（默认
`http://127.0.0.1:7317`，可用 `AACPC_API_URL` 覆盖）。`aacpc` 发布包内嵌构建后的 Web 资源，方便单命令本地安装。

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
- 服务端测试在 `packages/aacpc/test`，core ACP 单元测试在 `packages/core/test`，组件测试在
  `packages/components/test`，前端时间线测试在 `packages/web/test`，浏览器 e2e 测试在 `packages/web/e2e`。
- 运行 e2e：`cd packages/web && npx playwright install chromium && npm run test:e2e`（或 `bash scripts/e2e.sh`）。
- UI 基础件由 shadcn CLI 生成，位于 `packages/components/src/components/ui`；ACP 业务组合件在
  `packages/components/src/components/acp`。
- 服务端与浏览器共享类型只通过 `@aacpc/protocol`。

## 发布

npm 与二进制发布流程见 [RELEASING.md](RELEASING.md)。

## 交流群

使用微信或企业微信扫码加入 **AACPC 交流学习 1 群**：

<img src="docs/assets/wechat-group.jpg" alt="AACPC 交流学习 1 群二维码" width="320" />

> 二维码有效期至 2027-01-04。

## 贡献

欢迎 Issue 与 PR。提交前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，并遵守
[Code of Conduct](CODE_OF_CONDUCT.md)。安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。

## 许可证

[MIT](LICENSE) © 2026 AACPC contributors
