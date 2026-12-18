## Context

AACPC 官网 `site/` 是无构建步骤的静态站点（`index.html` / `styles.css` / `favicon.svg` / `install.sh`）。
仓库已有 CI、npm 发布与二进制发布工作流；官网此前由 beidou 集群的 nginx 镜像托管。

## Goals / Non-Goals

**Goals:**

- 推送到 `main` 时自动把 `site/` 发布到 GitHub Pages。
- 保持官网地址 `https://aacpc.agentxis.com` 与 `/install.sh` 路径不变。
- 支持手动触发发布。

**Non-Goals:**

- 不自动修改 DNS、Cloudflare 或 GitHub Pages 仓库设置。
- 不在仓库内迁移或删除 beidou 集群的现有部署。

## Decisions

- 使用 GitHub 官方 Pages Actions（`configure-pages`、`upload-pages-artifact`、`deploy-pages`）以 `site/` 作为 artifact，
  不引入构建步骤与 Jekyll。
- 通过 `paths` 过滤只让 `site/**` 与工作流自身的变更触发部署，减少无意义发布。
- 使用 `concurrency: pages` 且不取消进行中的部署，避免并发部署冲突。

## Risks / Trade-offs

- GitHub Pages 的自定义域名由仓库设置维护，仓库内的 `CNAME` 文件在 Actions 发布方式下不生效，因此不提交该文件。
- 使用 Cloudflare 代理时，需等 GitHub Pages 为自定义域名签发证书后再开启代理并把 SSL/TLS 设为 Full (strict)，
  否则可能出现 526。
