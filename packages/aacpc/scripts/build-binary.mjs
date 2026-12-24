import { build } from "esbuild";
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webDist = resolve(packageDir, "../web/dist");
const outDir = resolve(packageDir, "dist/binary");

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(join(webDist, "index.html"))) {
  run("npm", ["--prefix", resolve(packageDir, "../web"), "run", "build"], packageDir);
}

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

const assets = {};
for (const file of walk(webDist)) {
  assets[relative(webDist, file).split("\\").join("/")] = readFileSync(file).toString("base64");
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const bundlePath = join(outDir, "aacpc.cjs");

function sqlitePrebuildPath() {
  let platform = process.platform;
  if (platform === "linux") {
    const report = typeof process.report?.getReport === "function" ? process.report.getReport() : undefined;
    const header = /** @type {{ glibcVersionRuntime?: string } | undefined} */ (report?.header);
    if (!header?.glibcVersionRuntime) platform = "linuxmusl";
  }
  const name = platform + "-" + process.arch + ".node";
  const candidate = join(packageDir, "node_modules", "better-sqlite3", "prebuilds", name);
  if (!existsSync(candidate)) {
    throw new Error("缺少 better-sqlite3 预编译二进制：" + candidate);
  }
  return candidate;
}

const sqliteAsset = join(outDir, "better_sqlite3.node");
cpSync(sqlitePrebuildPath(), sqliteAsset);

await build({
  entryPoints: [resolve(packageDir, "src/server/cli.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  outfile: bundlePath,
  define: {
    __AACPC_EMBEDDED_WEB__: JSON.stringify(assets),
    "import.meta.url": JSON.stringify("file:///aacpc-sea.js"),
  },
  logLevel: "warning",
});

const binaryName = process.platform === "win32" ? "aacpc.exe" : "aacpc";
const binaryPath = join(outDir, binaryName);
const seaConfigPath = join(outDir, "sea-config.json");
writeFileSync(
  seaConfigPath,
  JSON.stringify({
    main: bundlePath,
    output: binaryPath,
    disableExperimentalSEAWarning: true,
    assets: {
      "better_sqlite3.node": sqliteAsset,
    },
  }),
);

const buildResult = spawnSync(process.execPath, ["--build-sea=" + seaConfigPath], {
  stdio: "inherit",
});
if (buildResult.status !== 0) {
  console.error("当前 Node 不支持 --build-sea，请使用 Node 26+ 构建二进制（运行需 Node 22.20+）");
  process.exit(buildResult.status ?? 1);
}
chmodSync(binaryPath, 0o755);
rmSync(bundlePath, { force: true });
rmSync(seaConfigPath, { force: true });
rmSync(sqliteAsset, { force: true });
// --build-sea 会复制 Node 并注入 SEA blob，破坏原有签名；macOS 必须重新 ad-hoc 签名
if (process.platform === "darwin") {
  run("codesign", ["--force", "--sign", "-", binaryPath]);
}
if (process.env.AACPC_BINARY_COPY) {
  cpSync(binaryPath, process.env.AACPC_BINARY_COPY);
  console.log("Copied binary to " + process.env.AACPC_BINARY_COPY);
}
console.log("Built " + binaryPath);
