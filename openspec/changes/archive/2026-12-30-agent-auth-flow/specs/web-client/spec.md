## ADDED Requirements

### Requirement: Agent 认证与登录界面

Web 界面 SHALL 在新建会话或 Agent 操作因 `auth_required` 失败时展示 agent 提供的认证方式，并 SHALL 允许用户逐个选择并调用 ACP 认证。认证进行期间界面 SHALL 展示等待状态；当服务端推送认证 URL 时，界面 SHALL 展示可打开的登录链接。认证成功后界面 SHALL 清除认证提示并自动重试原先的新建会话操作。已存在会话在 prompt 收到认证要求时 SHALL 同样展示认证方式与登录链接，认证成功后提示用户重试。新增文案 SHALL 覆盖 zh、en、ar、fr、ru、es 六种语言。

#### Scenario: 新建会话触发认证
- **WHEN** 用户新建会话时服务端返回 `auth_required` 与认证方式
- **THEN** 界面展示认证方式按钮而不是只显示通用错误
- **AND** 用户点击某个方式后调用认证接口

#### Scenario: 展示登录链接
- **WHEN** 认证过程中服务端推送包含 `authUrl` 的认证事件
- **THEN** 界面展示可点击的登录链接
- **AND** 认证未完成时显示等待状态

#### Scenario: 认证成功后重试
- **WHEN** 认证接口成功返回
- **THEN** 界面清除认证提示并自动重试创建会话
- **AND** 若创建成功则进入新会话

#### Scenario: 会话内需要认证
- **WHEN** 已存在会话收到 `session.auth` 事件
- **THEN** 界面展示认证方式与登录链接
- **AND** 认证成功后该认证提示消失
