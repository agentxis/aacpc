# distribution Specification

## Purpose
AACPC 的分发与官网能力：通过 npm、独立二进制与官网提供一致的安装入口，并在 README、npm 包元信息与 GitHub 仓库信息中展示官网地址。

## Requirements

### Requirement: npm 安装与元信息

项目 README（中英文）SHALL 说明使用 npm 安装 AACPC 的方式（`npm i -g aacpc` 与 `npx aacpc`）。`aacpc`、`@aacpc/core` 与 `@aacpc/components` 的 package.json `homepage` SHALL 指向 `https://aacpc.agentxis.com`，GitHub 仓库信息 SHALL 展示同一官网地址。

#### Scenario: 文档展示 npm 安装

- **WHEN** 用户阅读 README
- **THEN** 能找到 `npm i -g aacpc` 安装方式

#### Scenario: 包元信息展示官网

- **WHEN** 用户查看 npm 包或 GitHub 仓库信息
- **THEN** 展示官网 `https://aacpc.agentxis.com`

### Requirement: 二进制安装与官网静态页

项目 SHALL 在 `site/` 提供官网静态页面，并提供 `install.sh` 与 GitHub Actions 二进制工作流，为 Linux/macOS/Windows 生成独立可执行文件并附带 `aacpc-<os>-<arch>` 资产。安装脚本 SHALL 根据系统与架构下载对应 release 资产并安装到 `~/.local/bin/aacpc`（可被 `AACPC_INSTALL_DIR` 覆盖）。官网静态页 SHALL 提供中文与英文文案、语言切换控件，并同步更新 `<html lang>` 与页面 meta 信息。项目 SHALL 通过 GitHub Actions Pages 工作流在 `main` 分支变化时自动发布 `site/`，并保留自定义域名 `aacpc.agentxis.com`；DNS 与 GitHub Pages 仓库设置由运维在仓库外配置。

#### Scenario: 一键安装二进制

- **WHEN** 用户执行 `curl -fsSL https://aacpc.agentxis.com/install.sh | sh`
- **THEN** 脚本下载匹配的 release 资产并安装可执行 `aacpc`

#### Scenario: 构建二进制

- **WHEN** 维护者推送 `aacpc-v*` tag 或手动触发 Build binaries workflow
- **THEN** 工作流为各平台构建独立可执行文件并上传到 GitHub Release

#### Scenario: 官网静态页随仓库提供

- **WHEN** 维护者查看 `site/` 或触发官网部署工作流
- **THEN** 可得到包含产品介绍、安装方式、GitHub/npm 链接与中英文切换的静态官网页面，并由 GitHub Pages 发布

#### Scenario: 官网自动发布

- **WHEN** 推送到 `main` 的提交修改了 `site/` 或 `.github/workflows/pages.yml`
- **THEN** 官网工作流把 `site/` 发布到 GitHub Pages，并可经自定义域名 `aacpc.agentxis.com` 访问
- **AND** 手动触发该工作流时同样发布

#### Scenario: 切换官网语言

- **WHEN** 用户点击官网语言按钮或访问带 `?lang=en` / `?lang=zh` 的地址
- **THEN** 页面文案、`<html lang>` 与 meta 信息切换为对应语言
- **AND** 选择被保存到本地存储，后续访问保持该语言
