## 1. 分发与元信息

- [x] 1.1 README 中英文补充 npm 安装方式与 `npx aacpc`
- [x] 1.2 新增 `site/` 官网静态页与 `scripts/install.sh`（同步到 `site/install.sh`）
- [x] 1.3 更新 `package.json` 的 `homepage` 为 `https://aacpc.agentxis.com`，更新 GitHub 仓库元信息
- [x] 1.4 新增 `build:binary` 与 `.github/workflows/binary.yml`，生成独立可执行文件

## 2. 前后端分离

- [x] 2.1 前端迁至 `packages/web`（`@aacpc/web`），Vite 代理 `/api`、`/ws`
- [x] 2.2 共享类型迁至 `packages/protocol`（`@aacpc/protocol`）
- [x] 2.3 `aacpc` 构建复制 Web 产物，独立二进制内嵌 Web 资源

## 3. 交互与配置

- [x] 3.1 Elicitation 改为对话流内联卡片，支持 `oneOf` 枚举与必填校验
- [x] 3.2 待处理权限/Elicitation 刷新后可恢复，移除全屏弹窗
- [x] 3.3 移除对话与输入区的 ACP 标签，修复对话框尺寸/滚动
- [x] 3.4 设置支持默认 Agent、默认模型、默认权限策略并应用到新会话/权限请求
- [x] 3.5 支持通过 `session/list` 与 `session/load` 导入已有会话
- [x] 3.6 明确关闭/归档/删除语义并在 UI 与 `docs/sessions.md` 说明

## 4. 测试与验证

- [x] 4.1 core ACP 连接/AgentManager/存储单元测试
- [x] 4.2 组件测试（内联 Elicitation、聊天视图无 ACP 标签、Composer）
- [x] 4.3 服务端 REST/WS 集成测试（权限、Elicitation、导入、默认策略、WebSocket 鉴权）
- [x] 4.4 Playwright e2e（agent 与工具工作流、内联选择与切换会话、导入、会话操作说明）
- [x] 4.5 更新 `scripts/ci.sh`、`scripts/e2e.sh` 与 GitHub CI
- [x] 4.6 运行 `rush build --to aacpc`、`bash scripts/ci.sh`、`bash scripts/e2e.sh` 与二进制 smoke test

## 5. 规格归档

- [x] 5.1 更新 OpenSpec 主规格并归档 change
