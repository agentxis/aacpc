import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import type { AgentEntry, AgentInfo, AgentServerConfig } from "./types.js";
import { corePaths } from "./paths.js";
import { checkAgentAvailable, getRegistryAgent, type RegistryAgentEntry } from "./registry.js";

type AgentMap = Record<string, AgentServerConfig>;

function atomicWrite(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file);
}

export class AgentConfigStore {
  private readonly file: string;
  private cache: AgentMap | null = null;

  constructor(dataDir: string) {
    this.file = corePaths(dataDir).agents;
  }

  private read(): AgentMap {
    if (this.cache) return this.cache;
    if (!existsSync(this.file)) {
      this.cache = {};
      return this.cache;
    }
    try {
      const parsed = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
      this.cache = normalizeAgents(parsed);
    } catch {
      this.cache = {};
    }
    return this.cache;
  }

  list(): AgentEntry[] {
    return Object.entries(this.read())
      .map(([name, config]) => ({ name, config }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  get(name: string): AgentServerConfig | undefined {
    return this.read()[name];
  }

  save(name: string, config: AgentServerConfig): AgentEntry {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("agent 名称不能为空");
    if (!/^[a-zA-Z0-9._-]{1,64}$/.test(trimmed)) {
      throw new Error("agent 名称只允许字母、数字、点、下划线、中划线（最长 64）");
    }
    const command = (config.command || "").trim();
    if (!command) throw new Error("缺少 command");
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(config.env || {})) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) env[key] = String(value);
    }
    const next = { ...this.read() };
    next[trimmed] = {
      type: config.type === "custom" ? "custom" : "registry",
      command,
      args: (config.args || []).map(String).filter(Boolean),
      env,
      defaultMode: config.defaultMode?.trim() || undefined,
      defaultModel: config.defaultModel?.trim() || undefined,
      description: config.description?.trim() || undefined,
      installHint: config.installHint?.trim() || undefined,
      displayName: config.displayName?.trim() || undefined,
    };
    this.cache = next;
    atomicWrite(this.file, next);
    return { name: trimmed, config: next[trimmed] };
  }

  remove(name: string): boolean {
    const next = { ...this.read() };
    if (!(name in next)) return false;
    delete next[name];
    this.cache = next;
    atomicWrite(this.file, next);
    return true;
  }

  describe(name: string, config: AgentServerConfig): AgentInfo {
    const registryEntry =
      config.type === "registry" ? getRegistryAgent(config.command || "") : undefined;
    const command =
      registryEntry?.command ||
      (config.type === "custom" ? splitCommand(config.command || "").command : config.command || "");
    const args =
      config.type === "registry"
        ? ["acp"]
        : config.type === "custom"
          ? splitCommand(config.command || "", config.args || []).args
          : config.args || [];
    return {
      name,
      type: config.type,
      command,
      args,
      available: checkAgentAvailable(command),
      version: registryEntry?.version,
      description: registryEntry?.description || config.description,
      displayName: config.displayName || registryEntry?.name || name,
      defaultMode: config.defaultMode,
      defaultModel: config.defaultModel,
      configured: true,
      resolvedPath: resolveCommandPath(command),
      env: config.env,
      installHint: registryEntry?.installHint || config.installHint,
      presetId: config.type === "registry" ? config.command : undefined,
    };
  }
}

function splitCommand(raw: string, extra: string[] = []): { command: string; args: string[] } {
  const [command = "", ...inline] = raw.trim().split(/\s+/).filter(Boolean);
  return { command, args: [...inline, ...extra] };
}

function resolveCommandPath(command: string): string | undefined {
  const registryEntry = getRegistryAgent(command);
  void registryEntry;
  return checkAgentAvailable(command) ? command : undefined;
}

function normalizeAgents(value: unknown): AgentMap {
  if (Array.isArray(value)) {
    const map: AgentMap = {};
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      const key =
        typeof record.id === "string"
          ? record.id
          : typeof record.presetId === "string"
            ? record.presetId
            : typeof record.name === "string"
              ? record.name
              : "";
      if (!key) continue;
      map[key] = {
        type: record.presetId ? "registry" : "custom",
        command: String(record.command ?? ""),
        args: Array.isArray(record.args) ? record.args.map(String) : [],
        env: isRecord(record.env) ? toStringRecord(record.env) : {},
        defaultMode: typeof record.defaultMode === "string" ? record.defaultMode : undefined,
        defaultModel: typeof record.defaultModel === "string" ? record.defaultModel : undefined,
        description: typeof record.description === "string" ? record.description : undefined,
        installHint: typeof record.installHint === "string" ? record.installHint : undefined,
        displayName: typeof record.name === "string" ? record.name : undefined,
      };
    }
    return map;
  }
  if (value && typeof value === "object") {
    const map: AgentMap = {};
    for (const [name, config] of Object.entries(value as Record<string, unknown>)) {
      if (!config || typeof config !== "object") continue;
      const record = config as Record<string, unknown>;
      map[name] = {
        type: record.type === "custom" ? "custom" : "registry",
        command: typeof record.command === "string" ? record.command : "",
        args: Array.isArray(record.args) ? record.args.map(String) : [],
        env: isRecord(record.env) ? toStringRecord(record.env) : {},
        defaultMode: typeof record.defaultMode === "string" ? record.defaultMode : undefined,
        defaultModel: typeof record.defaultModel === "string" ? record.defaultModel : undefined,
        description: typeof record.description === "string" ? record.description : undefined,
        installHint: typeof record.installHint === "string" ? record.installHint : undefined,
        displayName: typeof record.displayName === "string" ? record.displayName : undefined,
      };
    }
    return map;
  }
  return {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toStringRecord(value: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) out[key] = String(item);
  return out;
}

export type { RegistryAgentEntry };