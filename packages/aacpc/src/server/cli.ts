import { parseArgs } from "node:util";

import { AACPC_VERSION } from "../shared/version";
import { startServer } from "./server";

const HELP = `AACPC ${AACPC_VERSION} — Alternative Agent Client Protocol Client

用法:
  aacpc [options]

选项:
  --port <number>             监听端口（默认 7317；0 表示随机）
  --host <host>               监听地址（默认 127.0.0.1）
  --data-dir <path>           数据目录（默认 ~/.aacpc）
  --token <token>             访问令牌（默认随机生成）
  --public-url <url>          对外公告的 HTTP(S) 根地址（用于打印/打开的访问 URL）
  --trusted-host <authority>  允许的浏览器 Host/Origin authority（host 或 host:port，可重复）
  --tls-cert <file>           HTTPS 证书链 PEM（需与 --tls-key 同时提供）
  --tls-key <file>            HTTPS 私钥 PEM（需与 --tls-cert 同时提供）
  --no-open                   启动后不自动打开浏览器
  --verbose                   输出调试日志
  --version                   显示版本
  --help                      显示帮助
`;

async function main(): Promise<void> {
  let values: Record<string, unknown>;
  try {
    ({ values } = parseArgs({
      options: {
        port: { type: "string" },
        host: { type: "string" },
        "data-dir": { type: "string" },
        token: { type: "string" },
        "public-url": { type: "string" },
        "trusted-host": { type: "string", multiple: true },
        "tls-cert": { type: "string" },
        "tls-key": { type: "string" },
        "no-open": { type: "boolean" },
        verbose: { type: "boolean" },
        version: { type: "boolean" },
        help: { type: "boolean" },
      },
      allowPositionals: false,
    }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(HELP);
    process.exit(2);
  }

  if (values.help) {
    console.log(HELP);
    return;
  }
  if (values.version) {
    console.log(AACPC_VERSION);
    return;
  }

  const port = values.port === undefined ? 7317 : Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error("无效端口:", values.port);
    process.exit(2);
  }

  const server = await startServer({
    port,
    host: (values.host as string | undefined) ?? "127.0.0.1",
    dataDir: values["data-dir"] as string | undefined,
    token: values.token as string | undefined,
    publicUrl: values["public-url"] as string | undefined,
    trustedHosts: (values["trusted-host"] as string[] | undefined) ?? [],
    tlsCert: values["tls-cert"] as string | undefined,
    tlsKey: values["tls-key"] as string | undefined,
    verbose: Boolean(values.verbose),
    noOpen: Boolean(values["no-open"]),
  });

  console.log("");
  console.log(`  AACPC ${AACPC_VERSION}`);
  console.log(`  Local:  ${server.localUrl}`);
  if (server.publicUrl) console.log(`  Public: ${server.url}`);
  console.log(`  Data:   ${server.dataDir}`);
  console.log("  Ctrl+C to stop");
  console.log("");

  const shouldOpen =
    !values["no-open"] &&
    !process.env.AACPC_NO_OPEN &&
    process.env.NODE_ENV !== "test";

  if (shouldOpen) {
    try {
      const { default: open } = await import("open");
      await open(server.url);
    } catch {
      console.log("  （无法自动打开浏览器，请手动访问上面的地址）");
    }
  }

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    console.log(`\n收到 ${signal}，正在停止…`);
    try {
      await server.close();
    } finally {
      process.exit(0);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("AACPC 启动失败:", error instanceof Error ? error.message : error);
  process.exit(1);
});