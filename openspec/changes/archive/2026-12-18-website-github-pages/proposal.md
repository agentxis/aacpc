## Why

官网目前由 beidou 集群的 nginx 镜像托管。改为 GitHub Pages 自动发布后，官网随仓库变更自动上线，不再依赖集群
运维，并继续使用域名 `aacpc.agentxis.com`。

## What Changes

- 新增 `.github/workflows/pages.yml`，在 `site/` 或工作流变更推送到 `main` 时（以及手动触发时）把 `site/` 发布到 GitHub Pages。
- 官网自定义域名仍为 `aacpc.agentxis.com`；DNS 指向 GitHub Pages，可由 Cloudflare 代理（仓库内只记录配置约定，不改动 DNS）。
- 更新 `site/README.md`、`docs/repository.md` 与 `CHANGELOG.md` 的部署说明。
- 保留 `site/Dockerfile` 作为迁移回滚用途，待 beidou 部署下线后另行删除。

## Capabilities

### Modified Capabilities

- `distribution`: 官网静态页 SHALL 通过 GitHub Pages 自动发布到自定义域名 `aacpc.agentxis.com`。

## Impact

- 新增 GitHub Pages 部署工作流和文档；不影响 AACPC 运行时、npm 包与二进制发布。
- GitHub 仓库 Settings → Pages 需启用 GitHub Actions 作为源并设置自定义域名（运维配置，不在仓库内）。
