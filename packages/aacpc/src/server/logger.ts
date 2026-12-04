import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type LogLevel = "debug" | "info" | "warn" | "error";

export class Logger {
  private readonly file: string;
  constructor(file: string, private readonly verbose = false) {
    this.file = file;
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  }

  private write(level: LogLevel, message: string, detail?: unknown): void {
    const line = `${new Date().toISOString()} [${level}] ${message}${detail === undefined ? "" : ` ${safeJson(detail)}`}`;
    try {
      appendFileSync(this.file, line + "\n");
    } catch {
      // logging must never break the server
    }
    if (level === "debug" && !this.verbose) return;
    const prefix =
      level === "error" ? "✖" : level === "warn" ? "!" : level === "debug" ? "·" : "›";
    console[level === "debug" ? "log" : level](`${prefix} ${message}`, detail ?? "");
  }

  debug(message: string, detail?: unknown): void {
    this.write("debug", message, detail);
  }
  info(message: string, detail?: unknown): void {
    this.write("info", message, detail);
  }
  warn(message: string, detail?: unknown): void {
    this.write("warn", message, detail);
  }
  error(message: string, detail?: unknown): void {
    this.write("error", message, detail);
  }
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
