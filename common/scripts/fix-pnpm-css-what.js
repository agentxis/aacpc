// 修复 pnpm hoisting 导致的 css-what 版本错配（幂等，零外部依赖）。
//
// 背景：pnpm 默认 hoist-pattern=['*'] 会把包提升到 common/temp/node_modules/.pnpm/node_modules
// （虚拟 store 根）。同名包只提升一个版本：本仓库提升的是 css-what@2.1.3
// （@hap-toolkit/compiler 的私有依赖的冗余提升副本），而 css-select@4.3.0 / 5.2.2
// 声明依赖 css-what@^6.0.1。被提升到虚拟根的 css-select 没有私有 node_modules，
// require("css-what") 命中虚拟根的 2.1.3，其 SelectorType.Descendant 不存在，
// 导致模块加载即抛 "Cannot read properties of undefined (reading 'Descendant')"。
// 典型症状：miniprogram-ci 编译 wxss（summer-wxss optimize）时随机崩溃（app.wxss / index.wxss）。
//
// 所有真正依赖 css-what@2.1.3 / 3.4.2 的包（@hap-toolkit/compiler、css-select@2.1.0）均有
// 私有副本，虚拟根的 css-what 无真实消费者；唯一消费者是被提升的 css-select（需要 6.2.2）。
// 因此把虚拟根 css-what 符号链接指向 css-what@6.2.2 是安全的。
//
// 通过 rush.json eventHooks.postRushInstall 在每次 rush install / rush update 后执行本脚本。
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
// 启用 subspaces 后安装目录为 common/temp/default/（单一 default 子空间）
const TOP = path.join(ROOT, "common", "temp", "default", "node_modules", ".pnpm", "node_modules");
const LINK_PATH = path.join(TOP, "css-what");
const WANTED_VERSION = "6.2.2";
const WANTED_RELATIVE = `../css-what@${WANTED_VERSION}/node_modules/css-what`;
const WANTED_ABS = path.join(TOP, WANTED_RELATIVE);

if (!fs.existsSync(path.dirname(WANTED_ABS))) {
  // 目标版本尚未安装（依赖未就绪），跳过，不破坏现有状态
  process.exit(0);
}

const isSymlink = () => {
  try {
    return fs.lstatSync(LINK_PATH).isSymbolicLink();
  } catch {
    return false;
  }
};

// 已指向目标版本则无需处理
if (isSymlink()) {
  const target = fs.readlinkSync(LINK_PATH);

  if (
    target === WANTED_RELATIVE ||
    target.endsWith(`/css-what@${WANTED_VERSION}/node_modules/css-what`)
  ) {
    process.exit(0);
  }
}

// 若虚拟根 css-what 是普通文件/目录（非 pnpm 生成的符号链接），不干预
if (fs.existsSync(LINK_PATH) && !isSymlink()) {
  console.error(`[fix-css-what] 跳过：${LINK_PATH} 不是符号链接（可能是用户文件）`);
  process.exit(0);
}

try {
  if (fs.existsSync(LINK_PATH)) {
    fs.unlinkSync(LINK_PATH);
  }

  fs.symlinkSync(WANTED_RELATIVE, LINK_PATH, "junction");
  console.log(
    `[fix-css-what] 已将虚拟根 css-what 指向 css-what@${WANTED_VERSION}（修复 css-select hoisting 版本错配）`,
  );
} catch (error) {
  console.error(`[fix-css-what] 修复失败：${error.message}`);
  process.exit(1);
}
