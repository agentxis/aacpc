## 1. 服务端认证与信任栅栏

- [x] 1.1 新增会话 Cookie 签名/校验与持久化 `auth-secret` 加载模块，处理根路径 token 交换与 401 响应
- [x] 1.2 实现 Host/Origin/sec-fetch-site 信任栅栏与 `--trusted-host` 校验/匹配逻辑
- [x] 1.3 调整 API/WS 认证为 Cookie + 原有 Token 双通道，页面路由要求会话 Cookie
- [x] 1.4 增加 `--public-url`、`--trusted-host`、`--tls-cert`、`--tls-key` CLI 选项与 TLS 监听校验

## 2. Web 客户端

- [x] 2.1 API 客户端在无本地 token 时仍发起同源 Cookie 请求；WebSocket 同时支持 Cookie 与 token 查询参数
- [x] 2.2 移除 AppShell 对 localStorage token 的硬拦截，未认证时由 bootstrap 401 显示重连提示

## 3. 测试与文档

- [x] 3.1 集成测试覆盖 token 交换、Cookie 认证、重启后 Cookie 有效、Host/Origin/跨站栅栏、API/WS 双认证与 401/403 行为
- [x] 3.2 补充 `--public-url`、`--trusted-host`、TLS 参数校验测试
- [x] 3.3 更新 README（中英文）、docs/remote-access.md 与 OpenSpec 规格
- [x] 3.4 运行 `rush build --to aacpc`、`bash scripts/ci.sh` 与 e2e，归档 OpenSpec change
