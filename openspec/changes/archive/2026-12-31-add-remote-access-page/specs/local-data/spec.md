## MODIFIED Requirements

### Requirement: 数据目录与文件布局

AACPC SHALL 默认使用 ~/.aacpc 作为数据目录；当传入 --data-dir 时使用该路径，否则当 AACPC_HOME 已设置时使用它。数据目录 SHALL 包含 aacpc.db（SQLite，WAL 模式）、config.json、agents.json、auth-secret（会话 Cookie 签名密钥）、remote-access.json（远程访问设备会话记录）、legacy 迁移后的 sessions.json/workspaces.json 备份与 logs/aacpc.log。数据目录权限 SHALL 为 0700，新建或写入的配置 JSON、数据库文件、auth-secret 与 remote-access.json 权限 SHALL 为 0600。auth-secret SHALL 为 32 字节随机数的 base64url 表示，缺失时自动生成，损坏或长度不符时启动失败。remote-access.json SHALL 通过临时文件加改名原子写入，记录版本与设备会话数组（含 id、name、kind、userAgent、authority、createdAt、lastSeenAt、expiresAt）；缺失时视为空列表，内容损坏或结构不合法时启动失败。配置类 JSON 文件 SHALL 继续通过临时文件加改名的方式原子写入；SQLite 采用事务写入并启用 WAL、synchronous=NORMAL、busy_timeout 与 foreign_keys。

#### Scenario: 默认数据目录

- **WHEN** 启动时既未传 --data-dir 也未设置 AACPC_HOME
- **THEN** 数据目录为当前用户的 ~/.aacpc

#### Scenario: 环境变量覆盖

- **WHEN** 设置 AACPC_HOME 且未传 --data-dir
- **THEN** 数据目录为 AACPC_HOME 指向的路径

#### Scenario: 命令行覆盖

- **WHEN** 同时存在 AACPC_HOME 与 --data-dir
- **THEN** 系统使用 --data-dir 指定的路径

#### Scenario: 文件权限与原子写入

- **WHEN** 系统保存 agent 配置或写入数据库
- **THEN** 配置 JSON 先写入临时文件再改名到目标文件，数据库文件权限为 0600
- **AND** 新建目录权限为 0700，新建文件权限为 0600

#### Scenario: 持久化会话签名密钥

- **WHEN** 服务首次启动时数据目录没有 auth-secret
- **THEN** 系统生成 32 字节随机密钥并以 0600 写入 auth-secret
- **AND** 后续启动复用同一密钥

#### Scenario: 签名密钥损坏

- **WHEN** auth-secret 内容不是合法的 32 字节 base64url
- **THEN** 服务启动失败并报告错误

#### Scenario: 持久化远程访问会话

- **WHEN** 浏览器通过登录链接或二维码登录成功
- **THEN** 服务端把设备会话以 0600 原子写入 remote-access.json
- **AND** 重启后有效会话仍出现在设备列表中

#### Scenario: 会话文件损坏

- **WHEN** remote-access.json 不是合法 JSON 或结构不合法
- **THEN** 服务启动失败并报告错误
