import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";

import type { AppConfig } from "../shared/protocol.js";
import { dataPaths } from "./paths.js";

export function defaultAppConfig(): AppConfig {
  return {
    version: 1,
    theme: "system",
    defaultCwd: homedir(),
    showThoughts: true,
    showToolOutput: true,
  };
}

export class AppConfigStore {
  private readonly file: string;
  private cache: AppConfig | null = null;

  constructor(dataDir: string) {
    this.file = dataPaths(dataDir).config;
  }

  read(): AppConfig {
    if (this.cache) return this.cache;
    if (!existsSync(this.file)) {
      this.cache = defaultAppConfig();
      return this.cache;
    }
    try {
      const parsed = JSON.parse(readFileSync(this.file, "utf8")) as Partial<AppConfig>;
      this.cache = { ...defaultAppConfig(), ...parsed, version: 1 };
    } catch {
      this.cache = defaultAppConfig();
    }
    return this.cache;
  }

  save(next: AppConfig): AppConfig {
    this.cache = { ...defaultAppConfig(), ...next, version: 1 };
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    const tmp = this.file + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.cache, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, this.file);
    return this.cache;
  }
}
