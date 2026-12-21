## MODIFIED Requirements

### Requirement: 应用配置

AACPC SHALL 在 config.json 中保存版本、language、theme、defaultCwd、defaultAgentId、defaultModel、defaultPermission、showThoughts 与 showToolOutput。language 仅接受 auto、ar、zh、en、fr、ru、es，缺省为 auto；theme 仅接受 system、light、dark，缺省为 system；defaultCwd 缺省为用户主目录；defaultPermission 仅接受 ask、allow、deny，缺省为 ask；defaultAgentId 与 defaultModel 缺省为空字符串；showThoughts 与 showToolOutput 缺省为 true。读取到缺失字段或损坏的 JSON 时，系统 SHALL 回退到默认值；通过 API 更新时 SHALL 将局部字段合并到现有配置。

#### Scenario: 首次读取配置

- **WHEN** config.json 不存在
- **THEN** 系统返回默认配置且 language 为 auto、theme 为 system、defaultPermission 为 ask

#### Scenario: 损坏配置回退

- **WHEN** config.json 内容不是合法 JSON
- **THEN** 系统使用默认配置且不中断启动

#### Scenario: 非法语言回退

- **WHEN** config.json 中的 language 不是 auto、ar、zh、en、fr、ru、es 之一
- **THEN** 系统使用默认值 auto

#### Scenario: 局部更新保留其他字段

- **WHEN** 用户通过 API 只提交 theme 字段
- **THEN** 系统只更新 theme，其他配置字段保持原值

#### Scenario: 保存默认 Agent、模型与权限

- **WHEN** 用户通过 API 更新 defaultAgentId、defaultModel 或 defaultPermission
- **THEN** 配置写入 config.json，后续新建会话与权限请求使用新值
