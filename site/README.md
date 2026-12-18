# AACPC official website

Static product page for <https://aacpc.agentxis.com>.

## Contents

- `index.html` / `styles.css` / `favicon.svg` — bilingual (zh/en) landing page with a language switch (no build step).
- `install.sh` — POSIX binary installer (mirrored from `scripts/install.sh`).
 - `Dockerfile` — legacy nginx image for serving these files; retained for rollback from the beidou deployment.

## Deployment

The site is published to GitHub Pages by [`.github/workflows/pages.yml`](../.github/workflows/pages.yml) when a
push to `main` changes `site/` (or when the workflow is dispatched manually). Repository settings under
**Settings → Pages**:

- **Source**: GitHub Actions
- **Custom domain**: `aacpc.agentxis.com`
- **Enforce HTTPS**: on

DNS for `agentxis.com` is managed outside this repository. The record for the site is:

| Type | Name | Target |
| --- | --- | --- |
| CNAME | `aacpc` | `agentxis.github.io` |

### Cloudflare CDN

- Cloudflare can only proxy this record when `agentxis.com` is an active zone in Cloudflare, which means changing
  the registrar (Aliyun) name servers to Cloudflare's. Recreate the whole zone first, including the existing
  wildcard and other subdomain records, so other services are not cut off.
- Keep the `aacpc` record **DNS only** (grey cloud) until GitHub Pages has provisioned the certificate for
  `aacpc.agentxis.com` (the **Enforce HTTPS** option becomes available in Pages settings). Then enable the proxy
  and set **SSL/TLS → Full (strict)**. Enabling Full (strict) before GitHub issues the host certificate causes
  Cloudflare 526 errors.
- With the proxy enabled, keep **Always Use HTTPS** on in Cloudflare.

## Languages

The page detects `?lang=zh|en`, then the saved preference in `localStorage`, then the browser language. The nav button switches between 中文 and English and updates `<html lang>` plus meta/OG fields.

## Preview locally

```bash
cd site
python3 -m http.server 8080
```

## Build image

```bash
docker build -t aacpc-website site
docker run --rm -p 8080:80 aacpc-website
```

Deployment to production is an infrastructure operation and is not automated by this repository.
