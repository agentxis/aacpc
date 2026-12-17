# Security Policy

## Supported versions

AACPC is currently in the 0.1.x series. Security fixes are made on `main` and, when practical, backported to the
latest 0.1.x release.

## Reporting a vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

Use GitHub's private vulnerability reporting:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Include the affected version, a minimal reproduction, and the impact you observed.

If private reporting is unavailable, contact the maintainers through GitHub and ask for a private channel. Do not
attach access tokens, API keys or personal session data to a public issue.

## What to include

- AACPC version (`aacpc --version`), OS and Node.js version.
- The agent involved and whether it was configured by you.
- Steps to reproduce, expected vs. actual behavior.
- Logs with tokens, agent env values and personal data removed.

## Scope

Examples of in-scope issues:

- Authentication bypass of the HTTP API or WebSocket.
- Cross-site scripting in rendered agent output.
- Path traversal or unintended file access outside the ACP client's intended behavior.
- Command injection through AACPC-controlled inputs.
- Session data exposure across origins or users.

Out of scope:

- An agent executing commands you asked it to execute. ACP agents are arbitrary local code; only run agents you trust.
- Vulnerabilities in third-party agents, models or model providers.
- Issues that require an already-compromised local machine.

## Response

The maintainers will acknowledge reports as soon as possible, investigate, and coordinate a fix and disclosure
timeline with the reporter. Please give us a reasonable opportunity to ship a fix before public disclosure.
