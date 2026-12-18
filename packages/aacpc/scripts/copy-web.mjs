import { cpSync, existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webDist = resolve(packageDir, "../web/dist");
const target = resolve(packageDir, "dist/web");

if (!existsSync(resolve(webDist, "index.html"))) {
  const result = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["--prefix", resolve(packageDir, "../web"), "run", "build"], {
    stdio: "inherit",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(resolve(webDist, "index.html"))) {
  console.error("Web 构建产物不存在：" + webDist);
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(webDist, target, { recursive: true });
console.log("Copied web assets to " + target);
