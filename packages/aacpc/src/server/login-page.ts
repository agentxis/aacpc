/** Self-contained anonymous login page for token links and one-time QR codes. */
export function loginPageHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>AACPC · 登录</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f6f7f9;
    --card: #ffffff;
    --text: #18181b;
    --muted: #71717a;
    --border: #e4e4e7;
    --input: #ffffff;
    --accent: #6d5dfc;
    --accent-text: #ffffff;
    --danger: #dc2626;
    --danger-bg: #fef2f2;
    --danger-border: #fecaca;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #09090b;
      --card: #111113;
      --text: #fafafa;
      --muted: #a1a1aa;
      --border: #27272a;
      --input: #18181b;
      --danger: #f87171;
      --danger-bg: #2a1215;
      --danger-border: #7f1d1d;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: var(--bg);
    color: var(--text);
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    line-height: 1.5;
  }
  .card {
    width: 100%;
    max-width: 420px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 28px;
    box-shadow: 0 12px 32px rgb(0 0 0 / 0.06);
  }
  .brand { font-size: 13px; font-weight: 600; letter-spacing: 0.14em; color: var(--muted); }
  h1 { margin: 8px 0 6px; font-size: 22px; font-weight: 650; }
  p.lead { margin: 0 0 20px; color: var(--muted); font-size: 14px; }
  .status {
    display: flex; align-items: center; gap: 10px;
    margin-bottom: 16px; padding: 12px 14px;
    border: 1px solid var(--border); border-radius: 10px; font-size: 14px;
  }
  .spinner {
    width: 16px; height: 16px; border-radius: 50%;
    border: 2px solid var(--border); border-top-color: var(--accent);
    animation: spin 0.8s linear infinite; flex: none;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  .error {
    margin-bottom: 16px; padding: 12px 14px; border-radius: 10px;
    border: 1px solid var(--danger-border); background: var(--danger-bg);
    color: var(--danger); font-size: 14px;
  }
  label { display: block; font-size: 13px; font-weight: 550; margin-bottom: 6px; }
  .row { display: flex; flex-direction: column; gap: 10px; }
  input {
    width: 100%; height: 40px; padding: 0 12px;
    border: 1px solid var(--border); border-radius: 10px;
    background: var(--input); color: var(--text); font-size: 14px;
    outline: none;
  }
  input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
  input[aria-invalid="true"] { border-color: var(--danger); }
  button {
    height: 40px; border: 0; border-radius: 10px; cursor: pointer;
    background: var(--accent); color: var(--accent-text);
    font-size: 14px; font-weight: 600;
  }
  button:disabled { opacity: 0.6; cursor: default; }
  .hint { margin: 12px 0 0; color: var(--muted); font-size: 12px; }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<main class="card">
  <div class="brand">AACPC</div>
  <h1 id="title">登录</h1>
  <p class="lead" id="lead">扫描二维码或输入访问令牌以登录 AACPC。</p>
  <div id="status" class="status" role="status" hidden>
    <span class="spinner" aria-hidden="true"></span>
    <span id="status-text"></span>
  </div>
  <div id="error" class="error" role="alert" hidden></div>
  <form id="token-form" class="row" novalidate>
    <div>
      <label for="token" id="token-label">访问令牌或登录链接</label>
      <input id="token" name="token" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" />
    </div>
    <button id="submit" type="submit">登录</button>
  </form>
  <p class="hint" id="hint">可以在已登录设备的「远程访问」页面复制登录链接或生成二维码。</p>
</main>
<script>
(function () {
  var zh = (navigator.language || "en").toLowerCase().indexOf("zh") === 0;
  var strings = zh ? {
    title: "登录",
    lead: "扫描二维码或输入访问令牌以登录 AACPC。",
    tokenLabel: "访问令牌或登录链接",
    placeholder: "粘贴令牌或带 ?token= 的完整登录链接",
    submit: "登录",
    hint: "可以在已登录设备的「远程访问」页面复制登录链接或生成二维码。",
    exchanging: "正在登录…",
    invalid: "登录链接无效或已失效，请让已登录设备重新生成二维码或复制登录链接。",
    expired: "登录链接已过期，请让已登录设备重新生成二维码或复制登录链接。",
    used: "该登录链接已被使用，请让已登录设备重新生成二维码或复制登录链接。",
    failed: "登录失败，请重试或重新打开登录链接。",
    network: "无法连接到 AACPC，请确认服务正在运行后重试。",
    invalidToken: "请输入访问令牌或登录链接"
  } : {
    title: "Sign in",
    lead: "Scan the QR code or enter the access token to sign in to AACPC.",
    tokenLabel: "Access token or login link",
    placeholder: "Paste a token or a full login link with ?token=",
    submit: "Sign in",
    hint: "Copy the login link or create a QR code from the Remote access page on a signed-in device.",
    exchanging: "Signing in…",
    invalid: "This login link is invalid or no longer valid. Create a new QR code or copy the login link from a signed-in device.",
    expired: "This login link has expired. Create a new QR code or copy the login link from a signed-in device.",
    used: "This login link has already been used. Create a new QR code or copy the login link from a signed-in device.",
    failed: "Sign-in failed. Try again or reopen the login link.",
    network: "Could not reach AACPC. Make sure the server is running and try again.",
    invalidToken: "Enter an access token or login link"
  };
  document.documentElement.lang = zh ? "zh-CN" : "en";
  document.title = "AACPC · " + strings.title;
  document.getElementById("title").textContent = strings.title;
  document.getElementById("lead").textContent = strings.lead;
  document.getElementById("token-label").textContent = strings.tokenLabel;
  document.getElementById("hint").textContent = strings.hint;
  document.getElementById("submit").textContent = strings.submit;
  var input = document.getElementById("token");
  input.placeholder = strings.placeholder;
  var form = document.getElementById("token-form");
  var status = document.getElementById("status");
  var statusText = document.getElementById("status-text");
  var errorBox = document.getElementById("error");

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }
  function clearError() {
    errorBox.hidden = true;
    errorBox.textContent = "";
    input.setAttribute("aria-invalid", "false");
  }
  function extractToken(value) {
    var text = (value || "").trim();
    if (!text) return "";
    try {
      var url = new URL(text);
      var fromUrl = url.searchParams.get("token");
      if (fromUrl) return fromUrl;
    } catch (_) {}
    var match = text.match(/[?&]token=([^&#]+)/);
    if (match) {
      try { return decodeURIComponent(match[1]); } catch (_) { return match[1]; }
    }
    return text;
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    clearError();
    var token = extractToken(input.value);
    if (!token) {
      input.setAttribute("aria-invalid", "true");
      showError(strings.invalidToken);
      return;
    }
    window.location.assign("/?token=" + encodeURIComponent(token));
  });

  async function exchange(code) {
    form.hidden = true;
    status.hidden = false;
    statusText.textContent = strings.exchanging;
    var message = strings.failed;
    try {
      var response = await fetch("/api/remote-access/exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ code: code })
      });
      if (response.ok) {
        window.location.replace("/");
        return;
      }
      var body = null;
      try { body = await response.json(); } catch (_) {}
      var codeName = body && typeof body.code === "string" ? body.code : "";
      if (codeName === "expired_invite") message = strings.expired;
      else if (codeName === "used_invite") message = strings.used;
      else if (codeName === "invalid_invite" || codeName === "cancelled_invite" || codeName === "replaced_invite") message = strings.invalid;
    } catch (_) {
      message = strings.network;
    }
    status.hidden = true;
    form.hidden = false;
    showError(message);
  }

  var hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  var code = hash.get("code");
  if (code) {
    try { window.history.replaceState(null, "", window.location.pathname); } catch (_) {}
    exchange(code);
  }
})();
</script>
</body>
</html>
`;
}
