# aacpc

CLI, Fastify server and bundled web app for **AACPC — Alternative Agent Client Protocol Client**.

- Website: [https://aacpc.agentxis.com](https://aacpc.agentxis.com)
- Repository: [https://github.com/agentxis/aacpc](https://github.com/agentxis/aacpc)
- Documentation: [docs](https://github.com/agentxis/aacpc/tree/main/docs)

## Install

```bash
npm i -g aacpc
aacpc
```

Or without global install:

```bash
npx aacpc
```

Standalone binary (Linux/macOS):

```bash
curl -fsSL https://aacpc.agentxis.com/install.sh | sh
aacpc
```

`aacpc` serves the browser UI at the tokenized local URL it prints and exchanges the launch token for a signed session
cookie. Remote deployments can add `--public-url`, `--trusted-host` and `--tls-cert`/`--tls-key`; see the repository
README and `docs/remote-access.md` for details, including the in-app Remote access page (login link, one-time QR code
login, device list and sign-out). See the repository README for configuration, the official website, session actions
(close / archive / delete) and architecture.
