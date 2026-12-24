import { build } from "esbuild";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

await build({
  entryPoints: [resolve(packageDir, "src/server/cli.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: resolve(packageDir, "dist/server/cli.js"),
  external: [
    "@agentclientprotocol/sdk",
    "@mikro-orm/core",
    "@mikro-orm/migrations",
    "@mikro-orm/sqlite",
    "better-sqlite3",
    "fastify",
    "@fastify/compress",
    "@fastify/static",
    "@fastify/websocket",
    "ws",
    "zod",
    "open",
  ],
  banner: { js: "#!/usr/bin/env node" },
  logLevel: "error",
});
