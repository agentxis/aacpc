import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const webPackage = resolve(here, "..");
const repoRoot = resolve(webPackage, "../..");
const cliPath = resolve(repoRoot, "packages/aacpc/dist/server/cli.js");
const mockAgent = resolve(repoRoot, "packages/core/test/fixtures/mock-agent.mjs");
const token = "e2e-token";

let child: ChildProcess;
let url = "";
let dataDir = "";
let workDir = "";

function waitForUrl(proc: ChildProcess): Promise<string> {
  return new Promise((resolveUrl, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error("AACPC 启动超时：\n" + output)), 20_000);
    const onData = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      const match = output.match(/Local:\s+(http:\/\/\S+)/);
      if (match) {
        clearTimeout(timer);
        resolveUrl(match[1]);
      }
    };
    proc.stdout?.on("data", onData);
    proc.stderr?.on("data", onData);
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("AACPC 提前退出（" + code + "）：\n" + output));
    });
  });
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-AACPC-Token", token);
  if (init.body) headers.set("Content-Type", "application/json");
  const response = await fetch(url.replace(/\/\?.*$/, "") + path, { ...init, headers });
  if (!response.ok) throw new Error(response.status + " " + (await response.text()));
  return (await response.json()) as T;
}

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "aacpc-e2e-data-"));
  workDir = await mkdtemp(join(tmpdir(), "aacpc-e2e-work-"));
  child = spawn(
    process.execPath,
    [cliPath, "--port", "0", "--host", "127.0.0.1", "--token", token, "--data-dir", dataDir, "--no-open"],
    { env: { ...process.env, AACPC_NO_OPEN: "1", NODE_ENV: "test" }, stdio: ["ignore", "pipe", "pipe"] },
  );
  url = await waitForUrl(child);
  await api("/api/agents", {
    method: "POST",
    body: JSON.stringify({ name: "mock", command: process.execPath, args: [mockAgent] }),
  });
  await api("/api/config", {
    method: "PATCH",
    body: JSON.stringify({ defaultAgentId: "mock", defaultCwd: workDir, defaultPermission: "ask" }),
  });
});

test.afterAll(async () => {
  if (child && !child.killed) {
    child.kill("SIGTERM");
    await new Promise((resolveExit) => {
      const timer = setTimeout(() => resolveExit(undefined), 3000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolveExit(undefined);
      });
    });
  }
  await rm(dataDir, { recursive: true, force: true });
  await rm(workDir, { recursive: true, force: true });
});

test("agent 与工具配合的工作流：内联权限确认并在对话流中完成工具调用", async ({ page }) => {
  await page.goto(url);
  await expect(page.getByText("新建会话").first()).toBeVisible();
  await page.getByRole("button", { name: /创建会话/ }).click();
  await expect(page).toHaveURL(/\/sessions\//);

  await page.getByPlaceholder(/输入任务/).fill("use a tool");
  await page.getByRole("button", { name: "发送" }).click();
  await expect(page.getByText(/需要确认：写入文件/)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "允许", exact: true }).click();
  await expect(page.getByText(/tool finished: allow/)).toBeVisible();
  await expect(page.getByText("写入文件").first()).toBeVisible();
  await expect(page.getByText("完成").first()).toBeVisible();
});

test("新建会话遇到认证要求时展示登录链接，并在认证后自动重试", async ({ page }) => {
  await api("/api/agents", {
    method: "POST",
    body: JSON.stringify({
      name: "authmock",
      command: process.execPath,
      args: [mockAgent, "--auth"],
      env: { MOCK_AUTH_HOLD_MS: "1200" },
    }),
  });
  await page.goto(url);
  await page.locator('[data-slot="select-trigger"]').first().click();
  await page.getByRole("option", { name: "authmock" }).click();
  await page.getByRole("button", { name: /创建会话/ }).click();
  const panel = page.getByTestId("agent-auth-panel");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Mock Login" }).click();
  const link = panel.getByRole("link", { name: /打开登录页面/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute(
    "href",
    "https://example.com/mock-login?provider=mock",
  );
  await expect(page).toHaveURL(/\/sessions\//);
});

test("Elicitation 选择在对话流中完成，且不阻塞切换会话", async ({ page }) => {
  await page.goto(url);
  await page.getByRole("button", { name: /创建会话/ }).click();
  await expect(page).toHaveURL(/\/sessions\//);
  await page.getByPlaceholder(/输入任务/).fill("need elicitation");
  await page.getByRole("button", { name: "发送" }).click();
  await expect(page.getByTestId("acp-elicitation")).toBeVisible();
  await expect(page.getByText("需要你的选择")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // 打开提问时仍可切换到「新建会话」页面。
  await page.getByRole("button", { name: "新建会话" }).first().click();
  await expect(page.getByText("新建会话").first()).toBeVisible();
  await expect(page.getByPlaceholder(/输入任务/)).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId("acp-elicitation")).toBeVisible();

  await page.getByRole("button", { name: "选项 *", exact: true }).click();
  await page.getByRole("option", { name: "选项 B" }).click();
  await page.getByRole("button", { name: "提交" }).click();
  await expect(page.getByText(/choice: B/)).toBeVisible();
});

test("小屏导航只打开一个非空的抽屉", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole("button", { name: "打开导航" }).click();
  const dialogs = page.getByRole("dialog");
  await expect(dialogs).toHaveCount(1);
  await expect(dialogs.getByRole("link", { name: "设置" })).toBeVisible();
  await expect(
    dialogs.getByRole("button", { name: "新建会话", exact: true }),
  ).toBeVisible();
});

test("会话头部在桌面中等宽度下不被配置下拉挤压", async ({ page }) => {
  await api("/api/agents", {
    method: "POST",
    body: JSON.stringify({
      name: "wide",
      command: process.execPath,
      args: [mockAgent, "--wide-config"],
    }),
  });
  await api("/api/config", {
    method: "PATCH",
    body: JSON.stringify({ defaultAgentId: "wide" }),
  });
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url);
    await page.getByRole("button", { name: /创建会话/ }).click();
    await expect(page).toHaveURL(/\/sessions\//);
    await expect(page.locator("header h1")).toHaveText(
      /^wide · \d{4}\/\d{1,2}\/\d{1,2} \d{2}:\d{2}:\d{2}$/,
    );
    await expect(
      page.locator('header [data-slot="acp-session-config"] [data-slot="select-trigger"]'),
    ).toHaveCount(5);

    async function headerMetrics() {
      return page.evaluate(() => {
        const rect = (element: Element | null, name = "unknown") => {
          if (!element) throw new Error("header 子元素缺失：" + name);
          const box = element.getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
        };
        const header =
          [...document.querySelectorAll("header")].find((candidate) => candidate.querySelector("h1")) ??
          null;
        const title = header?.querySelector("h1") ?? null;
        const titleArea = title?.parentElement?.parentElement ?? null;
        const badge = title?.nextElementSibling ?? null;
        const config = header?.querySelector('[data-slot="acp-session-config"]') ?? null;
        const action = header?.querySelector('button[aria-label="会话操作"]') ?? null;
        return {
          header: rect(header, "header"),
          title: rect(title, "title"),
          titleArea: rect(titleArea, "titleArea"),
          badge: rect(badge, "badge"),
          config: rect(config, "config"),
          action: rect(action, "action"),
          titleTruncated: title ? title.scrollWidth > title.clientWidth + 1 : true,
          triggers: [...(config?.querySelectorAll('[data-slot="select-trigger"]') ?? [])].map(
            (element) => rect(element, "trigger"),
          ),
          documentScrollWidth: document.documentElement.scrollWidth,
          viewportWidth: window.innerWidth,
        };
      });
    }

    function overlaps(
      a: { left: number; right: number; top: number; bottom: number },
      b: typeof a,
    ) {
      return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    }

    // 1156–1200 为配置组整组换行的临界区；1280–1440 为桌面常见宽度。
    for (const width of [1156, 1200, 1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const metrics = await headerMetrics();
      expect(metrics.titleTruncated, `标题在 ${width}px 被截断`).toBe(false);
      expect(
        metrics.titleArea.right - metrics.titleArea.left,
        `标题区在 ${width}px 被压扁`,
      ).toBeGreaterThanOrEqual(192);
      expect(
        overlaps(metrics.titleArea, metrics.config),
        `标题区与配置组在 ${width}px 重叠`,
      ).toBe(false);
      expect(
        overlaps(metrics.badge, metrics.config),
        `状态 badge 与配置组在 ${width}px 重叠`,
      ).toBe(false);
      expect(metrics.badge.right, `状态 badge 在 ${width}px 溢出`).toBeLessThanOrEqual(
        metrics.header.right,
      );
      expect(metrics.action.right, `操作按钮在 ${width}px 溢出`).toBeLessThanOrEqual(
        metrics.header.right,
      );
      expect(metrics.action.top, `操作按钮在 ${width}px 单独换行`).toBeLessThan(
        metrics.config.bottom,
      );
      expect(metrics.action.bottom, `操作按钮在 ${width}px 单独换行`).toBeGreaterThan(
        metrics.config.top,
      );
      for (const trigger of metrics.triggers) {
        expect(trigger.left, `下拉在 ${width}px 溢出左侧`).toBeGreaterThanOrEqual(
          metrics.header.left,
        );
        expect(trigger.right, `下拉在 ${width}px 溢出右侧`).toBeLessThanOrEqual(
          metrics.header.right,
        );
      }
      expect(
        metrics.documentScrollWidth,
        `${width}px 出现横向滚动`,
      ).toBeLessThanOrEqual(metrics.viewportWidth);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    const mobile = await headerMetrics();
    expect(mobile.titleTruncated, "手机宽度标题被截断").toBe(false);
    expect(
      mobile.titleArea.right - mobile.titleArea.left,
      "手机宽度标题区被压扁",
    ).toBeGreaterThanOrEqual(192);
    expect(overlaps(mobile.titleArea, mobile.config), "手机宽度标题区与配置组重叠").toBe(false);
    expect(mobile.action.top, "手机宽度操作按钮单独换行").toBeLessThan(mobile.config.bottom);
    expect(mobile.action.bottom, "手机宽度操作按钮单独换行").toBeGreaterThan(mobile.config.top);
    expect(mobile.config.bottom - mobile.config.top, "手机宽度配置组未换行").toBeGreaterThan(
      mobile.triggers[0]!.bottom - mobile.triggers[0]!.top,
    );
    expect(mobile.documentScrollWidth, "手机宽度出现横向滚动").toBeLessThanOrEqual(
      mobile.viewportWidth,
    );
  } finally {
    await api("/api/config", {
      method: "PATCH",
      body: JSON.stringify({ defaultAgentId: "mock" }),
    });
  }
});

test("导入 agent 已有会话并展示对话框布局", async ({ page }) => {
  await page.goto(url);
  await page.getByRole("button", { name: "导入 agent 已有会话" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize();
  expect(box).toBeTruthy();
  if (box && viewport) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  }
  await expect(dialog.getByText("已有的 Agent 会话")).toBeVisible();
  await dialog
    .getByTestId("agent-session-existing-session")
    .getByRole("button", { name: "导入" })
    .click();
  await expect(page).toHaveURL(/\/sessions\/existing-session/);
  await expect(page.getByText(/loaded history from agent/)).toBeVisible();
});

test("会话操作说明区分关闭、归档与删除", async ({ page }) => {
  await page.goto(url);
  await page.getByRole("button", { name: /创建会话/ }).click();
  await expect(page).toHaveURL(/\/sessions\//);
  await page.getByRole("button", { name: "会话操作" }).click();
  await page.getByRole("menuitem", { name: "会话操作说明" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("关闭、归档与删除的区别")).toBeVisible();
  await expect(dialog.getByText(/释放当前 ACP 会话/)).toBeVisible();
  await expect(dialog.getByText(/先关闭再隐藏/)).toBeVisible();
  await expect(dialog.getByText(/永久移除 AACPC 本地会话/)).toBeVisible();
});

test("设置页保存默认 Agent、模型与权限", async ({ page }) => {
  await page.goto(url);
  await page.getByRole("link", { name: "设置" }).click();
  await expect(page.getByText("默认 Agent、模型与权限")).toBeVisible();
  const model = page.getByLabel("默认模型");
  await model.fill("e2e-model");
  await page.getByRole("button", { name: "保存设置" }).click();
  await expect(page.getByText("设置已保存").first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("默认模型")).toHaveValue("e2e-model");
  await page.getByLabel("默认模型").fill("");
  await page.getByRole("button", { name: "保存设置" }).click();
  await expect(page.getByText("设置已保存").first()).toBeVisible();
});

test("定时任务页面可以创建并删除任务", async ({ page }) => {
  await page.goto(url);
  await page.getByRole("link", { name: "定时任务" }).click();
  await expect(page.getByRole("heading", { name: "定时任务" })).toBeVisible();
  await page.getByRole("button", { name: "新建任务" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("标题").fill("e2e 定时任务");
  await dialog.getByLabel("Prompt").fill("e2e scheduled prompt");
  await dialog.getByRole("button", { name: "保存" }).click();
  await expect(page.getByText("e2e 定时任务")).toBeVisible();
  await page.getByRole("button", { name: "删除" }).click();
  await expect(page.getByText("e2e 定时任务")).toHaveCount(0);
});

test("设置页切换界面语言为英文并持久化", async ({ page }) => {
  await page.goto(url);
  await page.getByRole("link", { name: "设置" }).click();
  await page.getByRole("button", { name: "语言" }).click();
  await page.getByRole("option", { name: "English" }).click();
  await page.getByRole("button", { name: "保存设置" }).click();
  await expect(page.getByText("设置已保存").first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("link", { name: "About" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

  await page.getByRole("button", { name: "Language" }).click();
  await page.getByRole("option", { name: "Follow browser" }).click();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved").first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByRole("heading", { name: "设置" })).toBeVisible();
});

test("支持联合国六种官方语言并同步 lang 与 RTL", async ({ page }) => {
  const cases = [
    { code: "ar", lang: "ar", dir: "rtl", nav: "الإعدادات", heading: "الإعدادات" },
    { code: "zh", lang: "zh-CN", dir: "ltr", nav: "设置", heading: "设置" },
    { code: "en", lang: "en", dir: "ltr", nav: "Settings", heading: "Settings" },
    { code: "fr", lang: "fr", dir: "ltr", nav: "Paramètres", heading: "Paramètres" },
    { code: "ru", lang: "ru", dir: "ltr", nav: "Настройки", heading: "Настройки" },
    { code: "es", lang: "es", dir: "ltr", nav: "Ajustes", heading: "Ajustes" },
  ];
  try {
    for (const item of cases) {
      await api("/api/config", {
        method: "PATCH",
        body: JSON.stringify({ language: item.code }),
      });
      await page.goto(url);
      await expect(page.locator("html")).toHaveAttribute("lang", item.lang);
      await expect(page.locator("html")).toHaveAttribute("dir", item.dir);
      await page.getByRole("link", { name: item.nav }).click();
      await expect(page.getByRole("heading", { name: item.heading })).toBeVisible();
    }
  } finally {
    await api("/api/config", {
      method: "PATCH",
      body: JSON.stringify({ language: "auto" }),
    });
  }
});

test("远程访问页面展示访问地址、当前设备与不可达提示", async ({ page }) => {
  await page.goto(url);
  await page.getByRole("link", { name: "远程访问" }).click();
  await expect(page.getByRole("heading", { name: "远程访问" })).toBeVisible();
  await expect(page.getByText("当前地址无法用于跨设备登录")).toBeVisible();
  await expect(page.getByText("访问地址", { exact: true })).toBeVisible();
  const linkText = await page.locator("code").filter({ hasText: "token=" }).first().textContent();
  expect(linkText).toContain("token=" + token);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "复制链接" }).click();
  await expect(page.getByText("链接已复制").first()).toBeVisible();
  await expect(page.getByText("请勿公开分享登录链接")).toBeVisible();
  await expect(page.getByText("包含登录凭据")).toBeVisible();
  await expect(page.getByText("设备管理")).toBeVisible();
  await expect(page.getByText("当前设备")).toBeVisible();
  await expect(page.getByText("二维码登录", { exact: true })).toHaveCount(0);
  await expect(
    page.getByTestId("current-remote-device").getByRole("button", { name: "退出登录" }),
  ).toHaveCount(0);
});

test("远程访问页面支持二维码登录、设备在线与退出登录", async ({ page }) => {
  const ownData = await mkdtemp(join(tmpdir(), "aacpc-e2e-remote-data-"));
  const ownWork = await mkdtemp(join(tmpdir(), "aacpc-e2e-remote-work-"));
  const remoteChild = spawn(
    process.execPath,
    [
      cliPath,
      "--port",
      "0",
      "--host",
      "127.0.0.1",
      "--token",
      token,
      "--data-dir",
      ownData,
      "--no-open",
      "--public-url",
      "https://public.example:8443/",
      "--trusted-host",
      "public.example:8443",
    ],
    { env: { ...process.env, AACPC_NO_OPEN: "1", NODE_ENV: "test" }, stdio: ["ignore", "pipe", "pipe"] },
  );
  try {
    const localUrl = await waitForUrl(remoteChild);
    const port = Number(new URL(localUrl).port);
    await page.goto(localUrl);
    await page.getByRole("link", { name: "远程访问" }).click();
    await expect(page.getByRole("heading", { name: "远程访问" })).toBeVisible();
    await expect(page.getByText("通过以下方式，在其他设备上登录并使用 AACPC。")).toBeVisible();
    await expect(page.getByText("二维码登录", { exact: true })).toBeVisible();

    const invitePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/remote-access/invites") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "生成二维码" }).click();
    const invite = (await (await invitePromise).json()) as { id: string; url: string };
    const code = decodeURIComponent(new URL(invite.url).hash.replace(/^#code=/, ""));
    await expect(page.getByRole("img", { name: "一次性登录二维码" })).toBeVisible();
    await expect(page.getByText(/秒后过期/)).toBeVisible();
    await expect(page.getByRole("button", { name: "取消" })).toBeVisible();

    const otherContext = await page.context().browser()!.newContext({
      locale: "zh-CN",
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1",
    });
    const otherPage = await otherContext.newPage();
    try {
      await otherPage.goto(`http://127.0.0.1:${port}/login#code=${encodeURIComponent(code)}`);
      await expect(otherPage).toHaveURL(`http://127.0.0.1:${port}/`);
      await expect(otherPage.getByRole("button", { name: /新建会话/ })).toBeVisible();
    } finally {
      await otherContext.close();
    }

    await expect(page.getByText("二维码已使用，请在手机上确认是否已登录")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("Safari · iOS")).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "退出登录" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("退出 Safari · iOS 的登录？")).toBeVisible();
    await dialog.getByRole("button", { name: "退出登录" }).click();
    await expect(page.getByText("已退出该设备的登录").first()).toBeVisible();
    await expect(page.getByText("Safari · iOS")).toHaveCount(0, { timeout: 10_000 });
  } finally {
    if (!remoteChild.killed) {
      remoteChild.kill("SIGTERM");
      await new Promise((resolveExit) => {
        const timer = setTimeout(() => resolveExit(undefined), 3000);
        remoteChild.once("exit", () => {
          clearTimeout(timer);
          resolveExit(undefined);
        });
      });
    }
    await rm(ownData, { recursive: true, force: true });
    await rm(ownWork, { recursive: true, force: true });
  }
});

test("移动端抽屉的关闭按钮不与连接状态重叠", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByRole("button", { name: "打开导航" }).click();
  const sheet = page.locator('[data-slot="sheet"]');
  await expect(sheet).toBeVisible();
  await page.evaluate(async () => {
    const animations = document.getAnimations().filter((animation) => {
      const timing = animation.effect?.getTiming();
      return timing?.iterations !== Infinity;
    });
    await Promise.all(
      animations.map((animation) => animation.finished.catch(() => undefined)),
    );
  });
  const closeButton = sheet.getByRole("button", { name: "关闭导航" });
  const status = sheet.getByText("已连接");
  await expect(closeButton).toBeVisible();
  await expect(status).toBeVisible();
  const closeBox = await closeButton.boundingBox();
  const statusBox = await status.boundingBox();
  expect(closeBox).not.toBeNull();
  expect(statusBox).not.toBeNull();
  const overlapping =
    closeBox!.x < statusBox!.x + statusBox!.width &&
    statusBox!.x < closeBox!.x + closeBox!.width &&
    closeBox!.y < statusBox!.y + statusBox!.height &&
    statusBox!.y < closeBox!.y + closeBox!.height;
  expect(overlapping, "抽屉关闭按钮与连接状态重叠").toBe(false);
  await closeButton.click();
  await expect(sheet).toBeHidden();
});

test("会话列表提供会话快捷操作与行菜单", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(url);
  await page.getByRole("button", { name: /创建会话/ }).click();
  await expect(page).toHaveURL(/\/sessions\//);
  const sessionId = page.url().split("/sessions/")[1]!.split(/[?#]/)[0]!;
  const rows = page.locator(`[data-session-id="${sessionId}"]`);
  await expect(rows).toHaveCount(1);

  const openMenu = async () => {
    await rows.first().hover();
    await rows.first().getByRole("button", { name: /会话「/ }).click();
  };

  const row = rows.first();
  await row.hover();
  await expect(row.getByRole("button", { name: "置顶", exact: true })).toBeVisible();
  await expect(row.getByRole("button", { name: "归档", exact: true })).toBeVisible();

  await row.getByRole("button", { name: "置顶", exact: true }).click();
  await expect(page.getByText("已置顶").first()).toBeVisible();
  await expect(rows).toHaveCount(2);
  const pinnedRow = rows.first();
  await pinnedRow.hover();
  await pinnedRow.getByRole("button", { name: "取消置顶", exact: true }).click();
  await expect(page.getByText("已取消置顶").first()).toBeVisible();
  await expect(rows).toHaveCount(1);

  await openMenu();
  await page.getByRole("menuitem", { name: "重命名", exact: true }).click();
  const renameDialog = page.getByRole("dialog");
  await expect(renameDialog.getByText("重命名会话")).toBeVisible();
  await renameDialog.locator("input").fill("e2e 快捷操作会话");
  await renameDialog.getByRole("button", { name: "保存" }).click();
  await expect(rows.first().getByText("e2e 快捷操作会话")).toBeVisible();

  await openMenu();
  await page.getByRole("menuitem", { name: "复制 Session ID", exact: true }).click();
  await expect(page.getByText("Session ID 已复制").first()).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(sessionId);

  await openMenu();
  await page.getByRole("menuitem", { name: "关闭会话", exact: true }).click();
  await expect(page.getByText("已关闭会话，历史记录与 agent 会话仍保留").first()).toBeVisible();
  await expect
    .poll(async () => (await api<{ session: { status: string } }>(`/api/sessions/${sessionId}`)).session.status)
    .toBe("closed");
  await openMenu();
  await expect(page.getByRole("menuitem", { name: "恢复会话", exact: true })).toBeVisible();
  await page.getByRole("menuitem", { name: "恢复会话", exact: true }).click();
  await expect(page.getByText("已恢复 agent 会话").first()).toBeVisible();

  const activeRow = rows.first();
  await activeRow.hover();
  await activeRow.getByRole("button", { name: "归档", exact: true }).click();
  const archiveDialog = page.getByRole("dialog");
  await expect(archiveDialog.getByText("归档这个会话？")).toBeVisible();
  await archiveDialog.getByRole("button", { name: "归档", exact: true }).click();
  await expect(page.getByText("已归档").first()).toBeVisible();
  await expect(page).not.toHaveURL(new RegExp(sessionId));
  await expect(rows).toHaveCount(0);

  await page.getByRole("button", { name: "视图", exact: true }).click();
  await page.getByRole("menuitem", { name: "仅归档", exact: true }).click();
  await expect(rows).toHaveCount(1);
  const archivedRow = rows.first();
  await archivedRow.hover();
  await expect(archivedRow.getByRole("button", { name: "置顶", exact: true })).toHaveCount(0);
  await archivedRow.getByRole("button", { name: /会话「/ }).click();
  await expect(page.getByRole("menuitem", { name: "置顶", exact: true })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "关闭会话", exact: true })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "取消归档", exact: true }).click();
  await expect(page.getByText("已取消归档").first()).toBeVisible();
  await expect(rows).toHaveCount(0);

  await page.getByRole("button", { name: "视图", exact: true }).click();
  await page.getByRole("menuitem", { name: "隐藏归档", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await openMenu();
  await page.getByRole("menuitem", { name: "删除会话（永久）", exact: true }).click();
  const deleteDialog = page.getByRole("dialog");
  await expect(deleteDialog.getByText("永久删除这个会话？")).toBeVisible();
  await deleteDialog.getByRole("button", { name: "删除", exact: true }).click();
  await expect(page.getByText("会话已删除").first()).toBeVisible();
  await expect(rows).toHaveCount(0);
});
