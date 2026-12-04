import { mkdirSync } from "node:fs";
import { join } from "node:path";

export interface CorePaths {
  dir: string;
  agents: string;
  sessions: string;
  workspaces: string;
}

export function corePaths(dataDir: string): CorePaths {
  return {
    dir: dataDir,
    agents: join(dataDir, "agents.json"),
    sessions: join(dataDir, "sessions.json"),
    workspaces: join(dataDir, "workspaces.json"),
  };
}

export function ensureCoreDirs(dataDir: string): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
}
