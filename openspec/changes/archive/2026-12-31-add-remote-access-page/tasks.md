## 1. 协议与服务端

- [x] 1.1 新增远程访问状态、设备与邀请协议类型
- [x] 1.2 重构 `remote-access.ts`：Cookie 携带会话 ID、`RemoteSessionStore` 持久化、UA 设备名、邀请管理与部署可用性
- [x] 1.3 新增管理 API（状态、创建/查询/取消邀请、退出会话）、匿名兑换接口与 `/login` 页面，接入认证 hook 与 WebSocket 在线状态

## 2. Web 管理页面

- [x] 2.1 添加 `qrcode.react` 依赖并导出 `copyText`
- [x] 2.2 新增 `/remote-access` 页面与侧边栏入口：访问地址卡片、二维码登录卡片、设备管理卡片与确认对话框
- [x] 2.3 补齐六语言文案

## 3. 测试与文档

- [x] 3.1 服务端测试覆盖会话持久化/吊销、邀请生命周期与兑换、匿名登录页、设备排序/在线状态与管理 API 鉴权
- [x] 3.2 Web/E2E 覆盖远程访问页面（复制链接、生成/取消二维码、退出设备/当前设备标记）与二维码扫码登录流程
- [x] 3.3 更新文档（README、docs/remote-access.md、data layout）与 OpenSpec 规格，运行 ci/e2e 并归档
