import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";

import type { AppConfig } from "@aacpc/protocol";
import { dataPaths } from "./paths.js";

export function defaultAppConfig(): AppConfig {
  return {
    version: 1,
    language: "auto",
    theme: "system",
    defaultCwd: homedir(),
    defaultAgentId: "",
    defaultModel: "",
    defaultPermission: "ask",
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
      this.cache = normalizeAppConfig(parsed);
    } catch {
      this.cache = defaultAppConfig();
    }
    return this.cache;
  }

  save(next: AppConfig): AppConfig {
    this.cache = normalizeAppConfig(next);
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    const tmp = this.file + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.cache, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, this.file);
    return this.cache;
  }
}

function normalizeAppConfig(value: Partial<AppConfig>): AppConfig {
  const merged = { ...defaultAppConfig(), ...value, version: 1 as const };
  if (!["ask", "allow", "deny"].includes(merged.defaultPermission)) {
    merged.defaultPermission = "ask";
  }
  if (!["system", "light", "dark"].includes(merged.theme)) merged.theme = "system";
  if (!["auto", "ar", "zh", "en", "fr", "ru", "es"].includes(merged.language)) {
    merged.language = "auto";
  }
  if (typeof merged.defaultAgentId !== "string") merged.defaultAgentId = "";
  if (typeof merged.defaultModel !== "string") merged.defaultModel = "";
  if (typeof merged.defaultCwd !== "string" || !merged.defaultCwd.trim()) {
    merged.defaultCwd = defaultAppConfig().defaultCwd;
  }
  if (typeof merged.showThoughts !== "boolean") merged.showThoughts = true;
  if (typeof merged.showToolOutput !== "boolean") merged.showToolOutput = true;
  return merged;
}