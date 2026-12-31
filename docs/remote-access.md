# 远程访问

AACPC 默认只监听 `127.0.0.1`。需要从其他设备访问时，推荐把 AACPC 放在本机回环地址，由反向代理终止 TLS 并对外提供入口；也可以直接使用 AACPC 的 TLS 监听选项。远程访问形态与 `dsh web` 对齐：启动 URL 中的一次性 token 用于换取长期签名 Cookie，`--public-url` 负责公告对外地址，`--trusted-host` 负责接纳浏览器使用的 authority。

## 鉴权模型

- **启动令牌**：每次启动随机生成（或用 `--token` 固定）。启动 URL 形如 `https://app.example:8443/?token=<token>`。
- **登录交换**：`GET /?token=<启动令牌>` 校验成功返回 `303`、`Location: ./` 与 `Set-Cookie`。Cookie 为 `HttpOnly; SameSite=Strict; Path=/`，有效期 30 天；签名密钥持久化在数据目录的 `auth-secret`（0600），重启后未过期 Cookie 仍然有效。监听器自身启用 TLS 时 Cookie 附加 `Secure`。
- **页面**：除 `/assets/*` 静态资源外，页面 `GET/HEAD` 请求要求有效会话 Cookie，否则返回 401 文本 `AACPC authentication required; reopen the URL printed by aacpc.`。
- **API**：`/api/*`（除 `/api/health`）接受有效会话 Cookie 或 `X-AACPC-Token` 请求头（等于启动令牌）。
- **WebSocket**：`/ws` 接受有效会话 Cookie 或 `?token=<启动令牌>` 查询参数。
- **浏览器信任栅栏**：所有 HTTP/WebSocket 请求都校验 `Host` 必须是回环地址、监听绑定地址或 `--trusted-host` 声明的 authority；`sec-fetch-site: cross-site` 一律拒绝；带 `Origin` 时必须与 `Host` 同一 authority。拒绝返回 403。该栅栏防御 DNS rebinding 与跨站请求，不建立身份。

## 参数

| 参数 | 说明 |
| --- | --- |
| `--public-url <url>` | 公告对外访问的 HTTP(S) 根地址，用于拼接带 token 的打印/自动打开 URL；只做公告，不授予 Host 信任；仅支持站点根路径（不支持路径前缀） |
| `--trusted-host <authority>` | 允许的浏览器 authority（裸 `host` 或 `host:port`，不带协议/路径/凭据）；可重复。不写端口的条目匹配任意端口 |
| `--tls-cert <file>` | HTTPS 监听所需的 PEM 证书链；必须与 `--tls-key` 同时提供 |
| `--tls-key <file>` | HTTPS 监听所需的 PEM 私钥（无口令）；必须与 `--tls-cert` 同时提供 |

## 反向代理示例（推荐）

后端保持回环监听：

```bash
aacpc --host 127.0.0.1 --port 7318 --no-open \
  --public-url https://app.example:8443/ \
  --trusted-host app.example:8443
```

nginx 需要保留浏览器可见的 `Host`（含端口）、转发 WebSocket 升级请求，并把站点根路径交给 AACPC：

```nginx
server {
    listen 8443 ssl;
    server_name app.example;

    ssl_certificate     /etc/nginx/tls/tls.crt;
    ssl_certificate_key /etc/nginx/tls/tls.key;

    location / {
        proxy_pass http://127.0.0.1:7318;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;          # 必须保留端口
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_buffering off;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
}
```

要点：

- 浏览器可见 authority 必须出现在 `--trusted-host` 中，否则所有请求返回 403。
- `Host` 必须用 `$http_host` 之类保留端口（`wdc.egeeke.com:8738`），改成 `$host` 会丢失端口导致栅栏或 Cookie audience 不匹配。
- AACPC 只按站点根路径提供前端资源与 API，反向代理不支持挂载到 `/ui/` 之类路径前缀；`--public-url` 带路径会被拒绝。
- TLS 在代理终止时，AACPC 监听器是 HTTP，签发的 Cookie 不带 `Secure`（与 `dsh web` 一致）；浏览器经 HTTPS 访问仍会回传该 Cookie。请确保后端端口只对可信代理/本机开放，并在 HTTPS 链路上访问。若希望 Cookie 带 `Secure`，可直接用 `--tls-cert/--tls-key` 让 AACPC 自己监听 HTTPS。
- `--public-url` 声明 `http://` 地址会在浏览器到入口之间明文传输启动 token；远程访问应始终使用 HTTPS。

## 原生 TLS 监听

```bash
aacpc --host 127.0.0.1 --port 7318 --no-open \
  --tls-cert ./server-chain.pem --tls-key ./server-key.pem
```

- 证书链文件包含完整链（叶证书在前），私钥为无口令 PEM。
- 两个文件在启动时读取一次并校验证书/私钥有效性；缺失、不可读、为空或不匹配时启动失败，绝不回退到 HTTP。
- 换证书需要重启进程。
- 启用 TLS 时打印的本地地址为 `https://`，Cookie 带 `Secure`，Cookie audience 与信任栅栏使用 `https` 协议。

## 数据与安全

- `~/.aacpc/auth-secret` 保存 Cookie 签名密钥（32 字节随机数，base64url，权限 0600）；损坏或长度不符时启动失败。删除或替换该文件会使所有既有浏览器 Cookie 失效。
- 启动令牌、带 token 的 URL 与浏览器 Cookie 等同本机访问权限；AACPC 持有 agent 凭据与 shell 能力，请勿外泄。
- 非回环监听且未启用 TLS 时，启动日志会警告明文传输风险。
- 多设备各自持有独立会话 Cookie（携带会话 ID），共享同一签名密钥；可在「远程访问」页面查看并退出其他设备。Cookie 为 30 天绝对有效期，再次打开启动 URL 会续期当前会话。

## 排查

| 现象 | 原因与处理 |
| --- | --- |
| 页面返回 401 文本 | 浏览器没有有效 Cookie：从 AACPC 日志/启动输出取最新带 `?token=` 的 URL 打开一次 |
| 所有请求返回 403 | `Host` 不在受信任范围：为浏览器可见的 `host:port` 添加 `--trusted-host`，或检查反代是否保留了端口 |
| 反代下 `/api` 返回 403 | `Origin` 与 `Host` 不一致：确认反代保留 `Host $http_host`，且不要改写浏览器可见端口 |
| 启动失败提示 `--trusted-host`/`--public-url`/TLS 无效 | 检查参数格式：trusted-host 为裸 authority，public-url 为根路径，TLS 证书与私钥必须成对且匹配 |

## 远程访问管理页面

登录后侧边栏的「远程访问」（`/remote-access`）页面集中管理远程登录方式与已登录设备，行为与 `dsh web` 的远程连接设置对应：

- **访问地址**：显示公告地址或带启动令牌的登录链接，支持一键复制并提示凭据泄露风险（HTTP 部署额外提示明文传输）。部署地址为回环地址时标记为 `unreachable-host`（可复制链接供本机另一浏览器使用，但不提供二维码）；地址未被 Host 信任栅栏接纳时标记为 `untrusted-host`，只显示/复制不带令牌的干净地址，并提示添加 `--trusted-host`。
- **二维码登录**：仅在部署地址可用（`available`）时显示。点击「生成二维码」创建 120 秒有效的一次性登录邀请，页面展示二维码、倒计时与安全提示，支持重新生成与取消；其他设备扫码后打开 `/login` 匿名登录页，登录页读取 URL 片段中的 `#code=` 并调用匿名兑换接口换取该设备的会话 Cookie，然后跳转应用。页面轮询邀请状态，在二维码被使用、过期、取消或被替换时显示对应提示。
- **匿名登录页 `/login`**：自包含页面（中英双语），除接受二维码片段外，也可手动粘贴访问令牌或完整登录链接（等价于打开 `/?token=...`）。`/login` 与兑换接口同样经过 Host/Origin/`sec-fetch-site` 信任栅栏。
- **设备管理**：列出当前与已登录浏览器会话，当前设备置顶、其余按登录时间从新到旧排列；显示设备名称（由 User-Agent 推导，如 `Chrome · macOS`、`Safari · iOS`）、在线/离线状态与最近登录时间。在线表示该会话存在活跃 WebSocket 连接。对非当前设备提供带二次确认的「退出登录」，吊销会话并立即关闭其全部 WebSocket；当前设备不提供退出按钮。页面打开期间每 2 秒刷新一次状态。

### 相关接口

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/remote-access` | 返回部署地址与可用性、受信任时的 `loginUrl`、当前会话 ID 与设备列表（均需认证） |
| `POST /api/remote-access/invites` | 创建一次性二维码邀请；地址不可用返回 409 `unavailable` |
| `GET /api/remote-access/invites/:id` | 查询邀请状态：`pending` / `used` / `expired` / `cancelled` / `replaced` 与剩余秒数 |
| `DELETE /api/remote-access/invites/:id` | 取消待处理邀请 |
| `POST /api/remote-access/exchange` | 匿名兑换一次性 `code` 为会话 Cookie（仍受信任栅栏约束） |
| `DELETE /api/remote-access/sessions/:id` | 退出指定设备会话并关闭其 WebSocket |

设备会话持久化在 `<data-dir>/remote-access.json`（0600，原子写入），只保存会话 ID、设备名称、登录方式（`link` / `qr`）、User-Agent、authority 与时间戳；重启后有效会话仍保留，已过期或已退出的会话会被清理。二维码邀请只存在于进程内存中，重启后自动失效。Cookie 仍携带会话 ID 并由 `auth-secret` 签名，校验时会确认对应会话未被吊销。
