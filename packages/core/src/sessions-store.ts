import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type {
  EventQuery,
  SessionEvent,
  SessionEventInput,
  SessionEventPage,
  SessionRecord,
  SessionState,
  SessionUpsertInput,
} from "./types.js";
import { corePaths } from "./paths.js";
import {
  backupJsonFile,
  openDatabase,
  readKv,
  writeKv,
  type DatabaseHandle,
} from "./db/database.js";
import type {
  Prisma,
  Session as SessionRow,
  SessionEvent as SessionEventRow,
} from "./generated/prisma/client.js";

const DEFAULT_PAGE_LIMIT = 200;
const MAX_PAGE_LIMIT = 1000;
const DEFAULT_PAGE_BYTES = 1024 * 1024;
const MIGRATION_KEY = "migrated_from_json";
const EVENT_BATCH_SIZE = 200;

export type SessionStoreLog = (level: "debug" | "info" | "warn" | "error", message: string) => void;

export interface SessionStoreOptions {
  log?: SessionStoreLog;
}

/** SQLite 持久化的会话与事件存储。构造后需 `await store.ready`（各方法内部已自动等待）。 */
export class SessionStore {
  readonly ready: Promise<void>;
  private handle!: DatabaseHandle;
  private db!: DatabaseHandle["prisma"];
  private closed = false;

  constructor(
    private readonly dataDir: string,
    private readonly options: SessionStoreOptions = {},
  ) {
    this.ready = this.init();
  }

  private log(level: "debug" | "info" | "warn" | "error", message: string): void {
    this.options.log?.(level, message);
  }

  private async init(): Promise<void> {
    this.handle = await openDatabase(this.dataDir, this.options.log);
    this.db = this.handle.prisma;
    await this.migrateFromJson();
  }

  async database(): Promise<DatabaseHandle["prisma"]> {
    await this.ready;
    return this.db;
  }

  /** 迁移旧版 sessions.json 与 legacy sessions/ 目录；幂等，失败整体回滚。 */
  private async migrateFromJson(): Promise<void> {
    if ((await readKv(this.db, MIGRATION_KEY)) !== undefined) return;
    const sessionsFile = corePaths(this.dataDir).sessions;
    if (existsSync(sessionsFile)) {
      try {
        const parsed = JSON.parse(readFileSync(sessionsFile, "utf8")) as unknown;
        const rawList = Array.isArray(parsed) ? parsed : [];
        const imported = await this.importStates(rawList, "sessions.json");
        await writeKv(this.db, MIGRATION_KEY, {
          at: new Date().toISOString(),
          source: "sessions.json",
          sessions: imported.sessions,
          events: imported.events,
        });
        backupJsonFile(sessionsFile);
        this.log(
          "info",
          `已迁移 sessions.json：${imported.sessions} 个会话，${imported.events} 条事件`,
        );
      } catch (error) {
        this.log(
          "warn",
          "sessions.json 解析失败，跳过导入：" + (error instanceof Error ? error.message : String(error)),
        );
        await writeKv(this.db, MIGRATION_KEY, {
          at: new Date().toISOString(),
          source: "sessions.json",
          error: "invalid_json",
        });
      }
      return;
    }
    const legacy = this.migrateLegacy();
    if (legacy.length > 0) {
      const imported = await this.importStates(legacy, "sessions/");
      await writeKv(this.db, MIGRATION_KEY, {
        at: new Date().toISOString(),
        source: "sessions/",
        sessions: imported.sessions,
        events: imported.events,
      });
      this.log("info", `已迁移 legacy sessions/：${imported.sessions} 个会话，${imported.events} 条事件`);
      return;
    }
    await writeKv(this.db, MIGRATION_KEY, { at: new Date().toISOString(), source: "empty" });
  }

  private migrateLegacy(): SessionState[] {
    const indexPath = join(this.dataDir, "sessions", "index.json");
    if (!existsSync(indexPath)) return [];
    let index: unknown;
    try {
      index = JSON.parse(readFileSync(indexPath, "utf8"));
    } catch {
      return [];
    }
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
        configOptions: Array.isArray(record.configOptions)
          ? (record.configOptions as SessionState["configOptions"])
          : undefined,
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
            // 跳过损坏行
          }
        }
      }
      out.push(session);
    }
    return out;
  }

  private async importStates(
    rawList: unknown[],
    source: string,
  ): Promise<{ sessions: number; events: number }> {
    const normalized = rawList
      .map((raw) => normalizeImportedSession(raw))
      .filter((item): item is { record: SessionUpsertInput; events: SessionEvent[] } => Boolean(item));
    let eventTotal = 0;
    await this.db.$transaction(
      async (tx) => {
        for (const { record, events } of normalized) {
          const lastSeq = events.length > 0 ? events[events.length - 1]!.seq : 0;
          const data = {
            name: record.name,
            agentName: record.agentName,
            cwd: record.cwd,
            status: record.status,
            mode: record.mode ?? null,
            model: record.model ?? null,
            modesJson: record.modes ? JSON.stringify(record.modes) : null,
            configOptionsJson: record.configOptions ? JSON.stringify(record.configOptions) : null,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt,
            stopReason: record.stopReason ?? null,
            lastError: record.lastError ?? null,
            archivedAt: record.archivedAt ?? null,
            pinned: Boolean(record.pinned),
            eventCount: events.length,
            lastSeq,
          };
          await tx.session.upsert({
            where: { id: record.id },
            create: { id: record.id, ...data },
            update: data,
          });
          for (let index = 0; index < events.length; index += EVENT_BATCH_SIZE) {
            const batch = events.slice(index, index + EVENT_BATCH_SIZE);
            const placeholders = batch.map(() => "(?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
            const params: unknown[] = [];
            for (const event of batch) {
              params.push(
                event.id,
                record.id,
                event.seq,
                event.at,
                event.kind,
                event.text ?? null,
                event.data === undefined ? null : JSON.stringify(event.data),
                event.messageId ?? null,
              );
            }
            await tx.$executeRawUnsafe(
              `insert or ignore into "session_event" ("id", "session_id", "seq", "at", "kind", "text", "data_json", "message_id") values ${placeholders}`,
              ...params,
            );
            eventTotal += batch.length;
          }
        }
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
    this.log("debug", `从 ${source} 导入 ${normalized.length} 个会话 / ${eventTotal} 条事件`);
    return { sessions: normalized.length, events: eventTotal };
  }

  private async ensureReady(): Promise<void> {
    await this.ready;
  }

  async list(): Promise<SessionRecord[]> {
    await this.ensureReady();
    const rows = await this.db.session.findMany({ orderBy: { updatedAt: "desc" } });
    return rows.map(rowToRecord);
  }

  async get(id: string): Promise<SessionRecord | undefined> {
    await this.ensureReady();
    const row = await this.db.session.findUnique({ where: { id } });
    return row ? rowToRecord(row) : undefined;
  }

  async upsert(session: SessionUpsertInput): Promise<SessionRecord> {
    await this.ensureReady();
    const existing = await this.db.session.findUnique({
      where: { id: session.id },
      select: { eventCount: true, lastSeq: true },
    });
    const eventCount = session.eventCount ?? existing?.eventCount ?? 0;
    const lastSeq = session.lastSeq ?? existing?.lastSeq ?? 0;
    const data = {
      name: session.name,
      agentName: session.agentName,
      cwd: session.cwd,
      status: session.status,
      mode: session.mode ?? null,
      model: session.model ?? null,
      modesJson: session.modes ? JSON.stringify(session.modes) : null,
      configOptionsJson: session.configOptions ? JSON.stringify(session.configOptions) : null,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      stopReason: session.stopReason ?? null,
      lastError: session.lastError ?? null,
      archivedAt: session.archivedAt ?? null,
      pinned: Boolean(session.pinned),
      eventCount,
      lastSeq,
    };
    await this.db.session.upsert({
      where: { id: session.id },
      create: { id: session.id, ...data },
      update: data,
    });
    return (await this.get(session.id))!;
  }

  async update(
    id: string,
    patch: Partial<Omit<SessionRecord, "id" | "createdAt">>,
  ): Promise<SessionRecord | undefined> {
    await this.ensureReady();
    const existing = await this.get(id);
    if (!existing) return undefined;
    const data: Prisma.SessionUpdateInput = {};
    if ("name" in patch && patch.name !== undefined) data.name = patch.name;
    if ("agentName" in patch && patch.agentName !== undefined) data.agentName = patch.agentName;
    if ("cwd" in patch && patch.cwd !== undefined) data.cwd = patch.cwd;
    if ("status" in patch && patch.status !== undefined) data.status = patch.status;
    if ("mode" in patch) data.mode = patch.mode ?? null;
    if ("model" in patch) data.model = patch.model ?? null;
    if ("modes" in patch) data.modesJson = patch.modes ? JSON.stringify(patch.modes) : null;
    if ("configOptions" in patch) {
      data.configOptionsJson = patch.configOptions
        ? JSON.stringify(patch.configOptions)
        : null;
    }
    if ("stopReason" in patch) data.stopReason = patch.stopReason ?? null;
    if ("lastError" in patch) data.lastError = patch.lastError ?? null;
    if ("archivedAt" in patch) data.archivedAt = patch.archivedAt ?? null;
    if ("pinned" in patch) data.pinned = Boolean(patch.pinned);
    if ("eventCount" in patch) data.eventCount = patch.eventCount ?? existing.eventCount;
    if ("lastSeq" in patch) data.lastSeq = patch.lastSeq ?? existing.lastSeq;
    data.updatedAt = new Date().toISOString();
    await this.db.session.update({ where: { id }, data });
    return this.get(id);
  }

  async appendEvent(id: string, input: SessionEventInput): Promise<SessionEvent | undefined> {
    await this.ensureReady();
    return this.db.$transaction(async (tx) => {
      const at = new Date().toISOString();
      const updated = await tx.session.updateMany({
        where: { id },
        data: {
          lastSeq: { increment: 1 },
          eventCount: { increment: 1 },
          updatedAt: at,
        },
      });
      if (updated.count === 0) return undefined;
      const row = await tx.session.findUnique({ where: { id }, select: { lastSeq: true } });
      if (!row) return undefined;
      const event: SessionEvent = {
        ...input,
        id: randomUUID(),
        at,
        seq: row.lastSeq,
      };
      await tx.sessionEvent.create({
        data: {
          id: event.id,
          sessionId: id,
          seq: event.seq,
          at: event.at,
          kind: event.kind,
          text: event.text ?? null,
          dataJson: event.data === undefined ? null : JSON.stringify(event.data),
          messageId: event.messageId ?? null,
        },
      });
      return event;
    });
  }

  async getEvents(id: string, query: EventQuery = {}): Promise<SessionEventPage> {
    await this.ensureReady();
    const limit = Math.min(
      MAX_PAGE_LIMIT,
      Math.max(1, Math.trunc(query.limit ?? DEFAULT_PAGE_LIMIT)),
    );
    const maxBytes = Math.max(1, Math.trunc(query.maxBytes ?? DEFAULT_PAGE_BYTES));
    const session = await this.db.session.findUnique({ where: { id }, select: { id: true } });
    if (!session) return { events: [], hasMore: false, oldestSeq: null, newestSeq: null };

    let rows: SessionEventRow[];
    let direction: "asc" | "desc";
    let where: Prisma.SessionEventWhereInput;
    if (query.since !== undefined) {
      direction = "asc";
      where = { sessionId: id, seq: { gt: query.since } };
    } else if (query.before !== undefined) {
      direction = "desc";
      where = { sessionId: id, seq: { lt: query.before } };
    } else {
      direction = "desc";
      where = { sessionId: id };
    }
    rows = await this.db.sessionEvent.findMany({
      where,
      orderBy: { seq: direction },
      take: limit + 1,
    });
    let hasMore = rows.length > limit;
    if (hasMore) rows = rows.slice(0, limit);
    // desc 查询拿的是最新 N 条，先反转成升序。
    if (direction === "desc") rows.reverse();

    let bytes = 0;
    const kept: SessionEventRow[] = [];
    if (direction === "asc") {
      for (const row of rows) {
        const size = rowBytes(row);
        if (kept.length > 0 && bytes + size > maxBytes) {
          hasMore = true;
          break;
        }
        kept.push(row);
        bytes += size;
      }
    } else {
      for (let index = rows.length - 1; index >= 0; index -= 1) {
        const row = rows[index]!;
        const size = rowBytes(row);
        if (kept.length > 0 && bytes + size > maxBytes) {
          hasMore = true;
          break;
        }
        kept.unshift(row);
        bytes += size;
      }
    }
    const events = kept.map(rowToEvent);
    return {
      events,
      hasMore,
      oldestSeq: events[0]?.seq ?? null,
      newestSeq: events[events.length - 1]?.seq ?? null,
    };
  }

  async delete(id: string): Promise<boolean> {
    await this.ensureReady();
    const result = await this.db.session.deleteMany({ where: { id } });
    return result.count > 0;
  }

  async flush(): Promise<void> {
    await this.ensureReady();
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.ready;
    await this.handle.close();
  }
}

function rowToRecord(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    name: row.name,
    agentName: row.agentName,
    cwd: row.cwd,
    status: row.status as SessionRecord["status"],
    mode: row.mode ?? undefined,
    model: row.model ?? undefined,
    modes: parseJson<SessionRecord["modes"]>(row.modesJson),
    configOptions: parseJson<SessionRecord["configOptions"]>(row.configOptionsJson),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    stopReason: row.stopReason ?? undefined,
    lastError: row.lastError ?? undefined,
    archivedAt: row.archivedAt ?? undefined,
    pinned: Boolean(row.pinned),
    eventCount: Number(row.eventCount ?? 0),
    lastSeq: Number(row.lastSeq ?? 0),
  };
}

function rowToEvent(row: SessionEventRow): SessionEvent {
  return {
    id: row.id,
    at: row.at,
    seq: Number(row.seq),
    kind: row.kind as SessionEvent["kind"],
    text: row.text ?? undefined,
    data: row.dataJson === null ? undefined : parseJson<unknown>(row.dataJson),
    messageId: row.messageId ?? undefined,
  };
}

function rowBytes(row: SessionEventRow): number {
  return (
    (row.dataJson ? Buffer.byteLength(row.dataJson) : 0) +
    (row.text ? Buffer.byteLength(row.text) : 0) +
    120
  );
}

function parseJson<T = unknown>(value: string | null): T | undefined {
  if (value === null) return undefined;
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}

function normalizeImportedSession(
  raw: unknown,
): { record: SessionUpsertInput; events: SessionEvent[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id : "";
  if (!id) return null;
  const now = new Date().toISOString();
  const rawEvents = Array.isArray(record.events) ? record.events : [];
  const events = normalizeImportedEvents(rawEvents, now);
  const session: SessionUpsertInput = {
    id,
    name: typeof record.name === "string" && record.name.trim() ? record.name : "新会话",
    agentName: typeof record.agentName === "string" ? record.agentName : "",
    cwd: typeof record.cwd === "string" ? record.cwd : process.cwd(),
    status: record.status
      ? mapStatus(String(record.status))
      : "CLOSED",
    mode: typeof record.mode === "string" ? record.mode : undefined,
    model: typeof record.model === "string" ? record.model : undefined,
    modes: (record.modes ?? undefined) as SessionUpsertInput["modes"],
    configOptions: Array.isArray(record.configOptions)
      ? (record.configOptions as SessionUpsertInput["configOptions"])
      : undefined,
    createdAt: typeof record.createdAt === "string" ? record.createdAt : now,
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : now,
    stopReason: typeof record.stopReason === "string" ? record.stopReason : undefined,
    lastError:
      typeof record.lastError === "string"
        ? record.lastError
        : typeof record.error === "string"
          ? record.error
          : undefined,
    archivedAt: typeof record.archivedAt === "string" ? record.archivedAt : undefined,
    pinned: Boolean(record.pinned),
  };
  return { record: session, events };
}

function normalizeImportedEvents(rawEvents: unknown[], now: string): SessionEvent[] {
  let lastSeq = 0;
  const out: SessionEvent[] = [];
  for (const raw of rawEvents) {
    if (!raw || typeof raw !== "object") continue;
    const event = raw as Record<string, unknown>;
    const rawSeq = Number(event.seq);
    const original = Number.isFinite(rawSeq) && rawSeq > 0 ? rawSeq : 0;
    const seq = original > lastSeq ? original : lastSeq + 1;
    lastSeq = seq;
    const kind = typeof event.kind === "string" && event.kind ? event.kind : "notice";
    out.push({
      id: typeof event.id === "string" && event.id ? event.id : randomUUID(),
      at: typeof event.at === "string" ? event.at : now,
      seq,
      kind: kind as SessionEvent["kind"],
      text: typeof event.text === "string" ? event.text : undefined,
      data: event.data,
      messageId: typeof event.messageId === "string" ? event.messageId : undefined,
    });
  }
  return out;
}

function mapStatus(value: string): SessionRecord["status"] {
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
      return {
        id: randomUUID(),
        at,
        seq,
        kind: "done",
        text: typeof raw.stopReason === "string" ? raw.stopReason : undefined,
      };
    }
    return null;
  }
  if (type === "session.error") {
    return {
      id: randomUUID(),
      at,
      seq,
      kind: "error",
      text: String(raw.message ?? "未知错误"),
      data: raw,
    };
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
  if (
    kind === "plan_update" ||
    kind === "plan_removed" ||
    kind === "notice" ||
    kind === "usage_update"
  ) {
    return {
      id: randomUUID(),
      at,
      seq,
      kind: kind === "usage_update" ? "usage" : kind,
      data: update,
    };
  }
  if (kind === "current_mode_update") {
    return {
      id: randomUUID(),
      at,
      seq,
      kind: "current_mode",
      text: String(update.currentModeId ?? ""),
      data: update,
    };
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
