# AACPC official website

Static product page for <https://aacpc.agentxis.com>.

## Contents

- `index.html` / `styles.css` / `favicon.svg` — landing page (no build step).
- `install.sh` — POSIX binary installer (mirrored from `scripts/install.sh`).
- `Dockerfile` — minimal nginx image for serving these files.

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
