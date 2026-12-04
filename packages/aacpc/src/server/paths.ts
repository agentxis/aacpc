import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export function resolveDataDir(explicit?: string): string {
  return resolve(explicit ?? process.env.AACPC_HOME ?? join(homedir(), ".aacpc"));
}

export function ensureDataDirs(dataDir: string): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  mkdirSync(join(dataDir, "sessions"), { recursive: true, mode: 0o700 });
  mkdirSync(join(dataDir, "logs"), { recursive: true, mode: 0o700 });
}

export function dataPaths(dataDir: string) {
  return {
    dir: dataDir,
    config: join(dataDir, "config.json"),
    agents: join(dataDir, "agents.json"),
    sessionsIndex: join(dataDir, "sessions", "index.json"),
    sessionsDir: join(dataDir, "sessions"),
    runtime: join(dataDir, "runtime.json"),
    logsDir: join(dataDir, "logs"),
  };
}

export function sessionFile(dataDir: string, sessionId: string): string {
  return join(dataDir, "sessions", `${sessionId}.jsonl`);
}
