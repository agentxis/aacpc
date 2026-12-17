# AACPC official website

Static product page for <https://aacpc.agentxis.com>.

## Contents

- `index.html` / `styles.css` / `favicon.svg` — bilingual (zh/en) landing page with a language switch (no build step).
- `install.sh` — POSIX binary installer (mirrored from `scripts/install.sh`).
- `Dockerfile` — minimal nginx image for serving these files.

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
