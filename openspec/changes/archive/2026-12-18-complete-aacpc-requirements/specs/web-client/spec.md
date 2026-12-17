## MODIFIED Requirements

### Requirement: 权限与 Elicitation 交互

界面 SHALL 将 ACP 权限请求与 Elicitation 直接渲染在对话流中，不得使用阻塞切换会话的全屏模态弹窗。权限卡片 SHALL 包含工具调用信息与可用选项；用户选择选项或取消后，界面 SHALL 通过 API 提交对应 optionId 或 null。Elicitation 卡片 SHALL 支持文本、数字、布尔与枚举字段（`enum`/`enumNames`/`oneOf`）、必填校验以及 accept、decline、cancel；界面 SHALL 在加载会话时恢复服务端仍待处理的权限与 Elicitation 请求，并在收到 resolved 事件后移除。

#### Scenario: 用户批准权限请求

- **WHEN** 界面收到 permission.request 且用户点击某个选项
- **THEN** 界面调用权限响应 API 并提交该选项的 optionId
- **AND** 对应的待处理权限请求被移除

#### Scenario: 用户取消权限请求

- **WHEN** 用户关闭或取消权限请求
- **THEN** 界面提交 null 作为权限响应

#### Scenario: 提交 Elicitation

- **WHEN** 界面收到 elicitation.request 且用户提交表单或取消
- **THEN** 界面调用 Elicitation 响应 API 并提交 accept、decline 或 cancel 结果

#### Scenario: 切换会话不被阻塞

- **WHEN** 对话存在待处理的权限或 Elicitation 请求
- **THEN** 界面仍允许切换到其他会话或新建会话页面
- **AND** 返回原会话时仍能看到待处理请求

#### Scenario: 刷新后恢复待处理请求

- **WHEN** 页面刷新或重新进入存在待处理请求的会话
- **THEN** 界面从会话详情恢复权限与 Elicitation 卡片

### Requirement: 会话与工作区界面

Web 界面 SHALL 按目录展示工作区与会话，并支持注册、重命名与移除工作区，以及会话的置顶、重命名、归档、取消归档、关闭、重开与删除。界面 SHALL 区分关闭、归档与删除的含义，并通过说明对话框与确认对话框告知用户对本地与 agent 侧数据的影响。界面 SHALL 提供会话搜索与过滤、按最近活动排序工作区，并展示工作区内的会话数量。

#### Scenario: 按目录查看会话

- **WHEN** 用户打开主界面
- **THEN** 界面按工作区展示其会话并显示会话计数

#### Scenario: 管理工作区

- **WHEN** 用户注册、重命名或移除工作区
- **THEN** 界面通过 API 更新工作区列表并刷新展示

#### Scenario: 管理会话

- **WHEN** 用户置顶、重命名、归档或删除会话
- **THEN** 界面调用对应 API 并更新会话列表与归档视图

#### Scenario: 查看操作说明

- **WHEN** 用户打开会话操作说明
- **THEN** 界面分别解释关闭、归档与删除的效果及数据保留方式

### Requirement: Agent 管理与设置界面

Agent 页面 SHALL 列出内置预设与已配置 agent，显示预设的安装状态与安装提示，并支持新增、编辑和删除 agent 配置、测试启动、终止进程与执行认证。设置页面 SHALL 允许用户修改主题、默认工作目录、默认 Agent、默认模型、默认权限策略、是否显示思考过程与是否显示工具输出，并将配置保存到服务端。界面 SHALL 提供导入 agent 已有会话的入口。

#### Scenario: 浏览 agent 预设

- **WHEN** 用户打开 Agent 页面
- **THEN** 界面展示预设目录、安装状态与安装提示

#### Scenario: 编辑自定义 agent

- **WHEN** 用户新增或编辑一个自定义 agent
- **THEN** 界面通过 API 保存命令、参数、环境变量与显示名称
- **AND** 刷新后仍显示已保存配置

#### Scenario: 保存设置

- **WHEN** 用户修改主题、默认工作目录、默认 Agent、默认模型或默认权限
- **THEN** 界面通过 API 保存配置并在后续启动中保持生效

#### Scenario: 导入已有会话

- **WHEN** 用户在新建会话页打开导入对话框并选择 agent 的已有会话
- **THEN** 界面调用导入 API 并跳转到导入后的会话
