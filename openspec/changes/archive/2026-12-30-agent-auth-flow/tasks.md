## 1. Core ACP 认证能力

- [x] 1.1 在 `AcpConnection` 增加认证 URL 回调并识别 ACP 认证要求错误，用 mock agent 认证模式单测验证
- [x] 1.2 在 `AgentManager` 增加 `AgentAuthRequiredError`、`agent.auth`/`session.auth` 事件与认证后状态事件，用 manager 单测验证
- [x] 1.3 扩展 mock agent fixture 支持 `--auth` 与 `--auth-prompt`，验证现有 core 测试不回归

## 2. 协议与服务端

- [x] 2.1 在 `@aacpc/protocol` 增加 `agent.auth` 事件、扩展 `session.auth` 与认证错误响应类型，`npm run typecheck` 通过
- [x] 2.2 服务端广播认证事件、`POST /api/sessions` 返回 401 `auth_required`、认证接口失败返回可读错误，集成测试验证

## 3. Web 客户端认证 UI

- [x] 3.1 扩展 Web API 客户端保留错误 body 并增加 Agent 认证接口，单测验证 auth_required 解析
- [x] 3.2 新建会话页与 Agent 页展示认证方式、等待态与登录链接，认证成功后自动重试
- [x] 3.3 会话页认证卡片展示登录链接并在认证成功后清除，补齐六语言文案

## 4. 文档与验证

- [x] 4.1 更新 `docs/acp.md` 与 README 说明 Agent 级认证流程
- [x] 4.2 运行 `rush build --to aacpc` 与 `bash scripts/ci.sh` 并通过，归档 OpenSpec change
