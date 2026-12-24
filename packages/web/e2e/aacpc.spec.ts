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
