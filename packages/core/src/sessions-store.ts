import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

import type { SessionEvent, SessionEventInput, SessionState } from "./types.js";
import { corePaths } from "./paths.js";

function atomicWrite(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file);
}

function safeRead<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export class SessionStore {
  private readonly file: string;
  private readonly dataDir: string;
  private cache: SessionState[] | null = null;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.file = corePaths(dataDir).sessions;
  }

  private read(): SessionState[] {
    if (this.cache) return this.cache;
    if (existsSync(this.file)) {
      const parsed = safeRead<unknown>(this.file, []);
      this.cache = Array.isArray(parsed) ? parsed.map(normalizeSession).filter(Boolean) as SessionState[] : [];
      return this.cache;
    }
    this.cache = this.migrateLegacy();
    if (this.cache.length > 0 || existsSync(this.file)) atomicWrite(this.file, this.cache);
    return this.cache;
  }

  private migrateLegacy(): SessionState[] {
    const indexPath = join(this.dataDir, "sessions", "index.json");
    if (!existsSync(indexPath)) return [];
    const index = safeRead<unknown>(indexPath, []);
    if (!Array.isArray(index)) return [];
    const out: SessionState[] = [];
    for (const raw of index) {
      if (!raw || typeof raw !== "object") continue;
      const record = raw as Record<string, unknown>;
      const id = typeof record.id === "string" ? record.id : "";
      if (!id) continue;
      const session: SessionState = {
        id,
        name: typeof record.title === "string" && record.title.trim() ? record.title : "新会话",
        agentName: typeof record.agentId === "string" ? record.agentId : "",
        cwd: typeof record.cwd === "string" ? record.cwd : process.cwd(),
        status: mapStatus(String(record.status ?? "idle")),
        mode: undefined,
        model: undefined,
        modes: record.modes as SessionState["modes"],
        configOptions: Array.isArray(record.configOptions) ? record.configOptions as SessionState["configOptions"] : undefined,
        createdAt: typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString(),
        updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : new Date().toISOString(),
        events: [],
        lastError: typeof record.error === "string" ? record.error : undefined,
      };
      const eventsFile = join(this.dataDir, "sessions", id + ".jsonl");
      if (existsSync(eventsFile)) {
        const lines = readFileSync(eventsFile, "utf8").split("\n").filter(Boolean);
        for (const line of lines) {
          try {
            const event = JSON.parse(line) as Record<string, unknown>;
            const mapped = mapLegacyEvent(event);
            if (mapped) session.events.push(mapped);
          } catch {
            // skip corrupt line
          }
        }
      }
      session.events.sort((a, b) => a.seq - b.seq);
      out.push(session);
    }
    return out;
  }

  private persist(): void {
    if (!this.cache) return;
    atomicWrite(this.file, this.cache);
  }

  schedulePersist(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persist();
    }, 200);
  }

  list(): SessionState[] {
    return [...this.read()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  get(id: string): SessionState | undefined {
    return this.read().find((session) => session.id === id);
  }

  upsert(session: SessionState): SessionState {
    const list = this.read();
    const index = list.findIndex((item) => item.id === session.id);
    if (index >= 0) list[index] = session;
    else list.unshift(session);
    this.schedulePersist();
    return session;
  }

  update(id: string, patch: Partial<SessionState>): SessionState | undefined {
    const session = this.get(id);
    if (!session) return undefined;
    Object.assign(session, patch, { updatedAt: new Date().toISOString() });
    this.schedulePersist();
    return session;
  }

  appendEvent(id: string, input: SessionEventInput): SessionState | undefined {
    const session = this.get(id);
    if (!session) return undefined;
    const seq = session.events.reduce((max, event) => Math.max(max, event.seq || 0), 0) + 1;
    const event: SessionEvent = {
      ...input,
      id: randomUUID(),
      at: new Date().toISOString(),
      seq,
    };
    session.events.push(event);
    session.updatedAt = event.at;
    this.schedulePersist();
    return session;
  }

  delete(id: string): boolean {
    const list = this.read();
    const index = list.findIndex((item) => item.id === id);
    if (index < 0) return false;
    list.splice(index, 1);
    this.schedulePersist();
    return true;
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.persist();
  }
}

function normalizeSession(raw: SessionState): SessionState {
  const session: SessionState = {
    ...raw,
    events: Array.isArray(raw.events) ? raw.events : [],
    status: raw.status || "CLOSED",
  };
  let seq = 0;
  session.events = session.events.map((event) => {
    seq = Math.max(seq, event.seq || 0) + 1;
    return { ...event, seq: event.seq || seq };
  });
  return session;
}

function mapStatus(value: string): SessionState["status"] {
  if (value === "RUNNING" || value === "prompting" || value === "starting") return "RUNNING";
  if (value === "ERROR" || value === "error") return "ERROR";
  if (value === "CLOSED" || value === "closed") return "CLOSED";
  return "OPEN";
}

function mapLegacyEvent(raw: Record<string, unknown>): SessionEvent | null {
  const at = typeof raw.at === "string" ? raw.at : new Date().toISOString();
  const seq = typeof raw.seq === "number" ? raw.seq : 0;
  const type = String(raw.type ?? "");
  if (type === "user.prompt") {
    const blocks = Array.isArray(raw.blocks) ? raw.blocks : [];
    const text = blocks.map((block) => contentText(block)).join("");
    return { id: randomUUID(), at, seq, kind: "user", text };
  }
  if (type === "session.turn") {
    if (raw.phase === "end") {
      return { id: randomUUID(), at, seq, kind: "done", text: typeof raw.stopReason === "string" ? raw.stopReason : undefined };
    }
    return null;
  }
  if (type === "session.error") {
    return { id: randomUUID(), at, seq, kind: "error", text: String(raw.message ?? "未知错误"), data: raw };
  }
  if (type !== "session.update") return null;
  const update = (raw.update ?? {}) as Record<string, unknown>;
  const kind = String(update.sessionUpdate ?? "");
  if (kind === "user_message_chunk") return null;
  if (kind === "agent_message_chunk" || kind === "agent_thought_chunk") {
    return {
      id: randomUUID(),
      at,
      seq,
      kind: kind === "agent_message_chunk" ? "agent_message" : "agent_thought",
      text: contentText(update.content),
      data: update,
      messageId: typeof update.messageId === "string" ? update.messageId : undefined,
    };
  }
  if (kind === "tool_call" || kind === "tool_call_update") {
    return { id: randomUUID(), at, seq, kind, text: String(update.title ?? ""), data: update };
  }
  if (kind === "plan") {
    return { id: randomUUID(), at, seq, kind: "plan", data: update.entries };
  }
  if (kind === "plan_update" || kind === "plan_removed" || kind === "notice" || kind === "usage_update") {
    return { id: randomUUID(), at, seq, kind: kind === "usage_update" ? "usage" : kind, data: update };
  }
  if (kind === "current_mode_update") {
    return { id: randomUUID(), at, seq, kind: "current_mode", text: String(update.currentModeId ?? ""), data: update };
  }
  if (kind === "config_option_update") {
    return { id: randomUUID(), at, seq, kind: "config_option", data: update };
  }
  if (kind === "available_commands_update") {
    return { id: randomUUID(), at, seq, kind: "available_commands", data: update };
  }
  return null;
}

function contentText(content: unknown): string {
  if (!content) return "";
  if (Array.isArray(content)) return content.map(contentText).join("");
  if (typeof content === "object") {
    const record = content as Record<string, unknown>;
    if (record.type === "text" && typeof record.text === "string") return record.text;
    if (typeof record.text === "string") return record.text;
  }
  return "";
}
