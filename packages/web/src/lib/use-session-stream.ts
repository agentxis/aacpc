import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { translate } from "@aacpc/components";

import type {
  AuthMethodView,
  PendingElicitation,
  PendingPermission,
  ServerEvent,
  SessionMeta,
} from "@aacpc/protocol";

import { api } from "./api";
import { normalizeEvents, type TimelineItem } from "./timeline";
import { onServerEvent, wsStatusAtom, type WsStatus } from "./ws";

const CACHE_LIMIT = 10;
const PAGE_LIMIT = 200;
const PERSISTED_TYPES = new Set([
  "user.prompt",
  "session.update",
  "session.turn",
  "session.error",
]);

interface CachedSession {
  events: ServerEvent[];
  meta: SessionMeta | null;
  oldestSeq: number | null;
  newestSeq: number | null;
  hasMore: boolean;
}

const sessionCache = new Map<string, CachedSession>();

function readCache(sessionId: string): CachedSession | undefined {
  const cached = sessionCache.get(sessionId);
  if (cached) {
    sessionCache.delete(sessionId);
    sessionCache.set(sessionId, cached);
  }
  return cached;
}

function peekCache(sessionId: string | undefined): CachedSession | undefined {
  return sessionId ? sessionCache.get(sessionId) : undefined;
}

function writeCache(sessionId: string, value: CachedSession): void {
  sessionCache.delete(sessionId);
  sessionCache.set(sessionId, value);
  while (sessionCache.size > CACHE_LIMIT) {
    const oldest = sessionCache.keys().next().value;
    if (oldest === undefined) break;
    sessionCache.delete(oldest);
  }
}

function isPersisted(event: ServerEvent): boolean {
  return PERSISTED_TYPES.has(event.type);
}

function mergeEvents(...groups: ServerEvent[][]): ServerEvent[] {
  const bySeq = new Map<number, ServerEvent>();
  for (const group of groups) {
    for (const event of group) {
      if (!bySeq.has(event.seq)) bySeq.set(event.seq, event);
    }
  }
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

export interface SessionStream {
  events: ServerEvent[];
  items: TimelineItem[];
  permissions: PendingPermission[];
  elicitations: PendingElicitation[];
  authMethods: AuthMethodView[];
  meta: SessionMeta | null;
  prompting: boolean;
  loaded: boolean;
  error: string | null;
  /** 是否还有更早的历史事件可加载。 */
  hasMore: boolean;
  loadingOlder: boolean;
  /** 向上滚动时加载更早的一页历史。 */
  loadOlder: () => Promise<void>;
}

export function useSessionStream(sessionId: string | undefined): SessionStream {
  const cachedInitial = peekCache(sessionId);
  const [events, setEvents] = useState<ServerEvent[]>(() => cachedInitial?.events ?? []);
  const [meta, setMeta] = useState<SessionMeta | null>(() => cachedInitial?.meta ?? null);
  const [loaded, setLoaded] = useState(() => Boolean(cachedInitial));
  const [error, setError] = useState<string | null>(null);
  const [prompting, setPrompting] = useState(false);
  const [hasMore, setHasMore] = useState(() => cachedInitial?.hasMore ?? false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [pendingSeed, setPendingSeed] = useState<{
    permissions: PendingPermission[];
    elicitations: PendingElicitation[];
  }>({ permissions: [], elicitations: [] });
  const loadedRef = useRef(Boolean(cachedInitial));
  const pendingRef = useRef<ServerEvent[]>([]);
  const liveAfterSeqRef = useRef(cachedInitial?.newestSeq ?? 0);
  const newestPersistedRef = useRef<number | null>(cachedInitial?.newestSeq ?? null);
  const oldestSeqRef = useRef<number | null>(cachedInitial?.oldestSeq ?? null);
  const hasMoreRef = useRef(cachedInitial?.hasMore ?? false);
  const loadingOlderRef = useRef(false);
  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;
  const wsStatus = useAtomValue(wsStatusAtom);
  const previousWsStatusRef = useRef<WsStatus>(wsStatus);

  useEffect(() => {
    if (!sessionId) {
      setEvents([]);
      setMeta(null);
      setLoaded(false);
      setError(null);
      setPrompting(false);
      setHasMore(false);
      setPendingSeed({ permissions: [], elicitations: [] });
      return;
    }

    let cancelled = false;
    const cached = readCache(sessionId);
    pendingRef.current = [];
    loadedRef.current = Boolean(cached);
    setError(null);
    setPrompting(false);
    setPendingSeed({ permissions: [], elicitations: [] });
    setLoadingOlder(false);
    loadingOlderRef.current = false;

    if (cached) {
      setEvents(cached.events);
      setMeta(cached.meta);
      setHasMore(cached.hasMore);
      setLoaded(true);
      oldestSeqRef.current = cached.oldestSeq;
      newestPersistedRef.current = cached.newestSeq;
      liveAfterSeqRef.current = cached.newestSeq ?? 0;
      hasMoreRef.current = cached.hasMore;
    } else {
      setEvents([]);
      setMeta(null);
      setHasMore(false);
      setLoaded(false);
      oldestSeqRef.current = null;
      newestPersistedRef.current = null;
      liveAfterSeqRef.current = 0;
      hasMoreRef.current = false;
    }

    const applySideEffects = (list: ServerEvent[]) => {
      for (const event of list) {
        if (event.type === "session.meta") setMeta(event.meta);
        if (event.type === "session.turn") setPrompting(event.phase === "start");
        if (event.type === "session.error") setError(event.message);
        if (event.type === "session.auth") {
          const authMessage = translate("common.authRequired");
          if (event.methods.length > 0) setError(authMessage);
          else setError((current) => (current === authMessage ? null : current));
        }
      }
    };

    const append = (event: ServerEvent) => {
      if (isPersisted(event) && event.seq > (newestPersistedRef.current ?? 0)) {
        newestPersistedRef.current = event.seq;
      }
      setEvents((previous) => mergeEvents(previous, [event]));
      applySideEffects([event]);
    };

    const unsubscribe = onServerEvent((event) => {
      if (!("sessionId" in event) || event.sessionId !== sessionId) return;
      if (!loadedRef.current) {
        pendingRef.current.push(event);
        return;
      }
      append(event);
    });

    const finishLoad = (pageEvents: ServerEvent[], pageMeta: {
      hasMore: boolean;
      oldestSeq: number | null;
      newestSeq: number | null;
    }) => {
      if (cancelled) return;
      const merged = mergeEvents(pageEvents, pendingRef.current);
      pendingRef.current = [];
      setEvents(merged);
      oldestSeqRef.current = pageMeta.oldestSeq;
      let newest = pageMeta.newestSeq ?? 0;
      for (const event of merged) {
        if (isPersisted(event) && event.seq > newest) newest = event.seq;
      }
      newestPersistedRef.current = newest > 0 ? newest : null;
      liveAfterSeqRef.current = newest;
      hasMoreRef.current = pageMeta.hasMore;
      setHasMore(pageMeta.hasMore);
      applySideEffects(merged);
      loadedRef.current = true;
      setLoaded(true);
    };

    if (cached) {
      // 已有缓存的会话先直接命中，再增量补齐断线期间的事件。
      const since = cached.newestSeq;
      if (since === null) {
        void api
          .events(sessionId, { limit: PAGE_LIMIT })
          .then((page) => finishLoad(page.events, page))
          .catch((reason: unknown) => {
            if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
          });
      } else {
        void (async () => {
          try {
            let cursor = since;
            for (let round = 0; round < 20; round += 1) {
              const page = await api.events(sessionId, { since: cursor, limit: PAGE_LIMIT });
              if (cancelled) return;
              if (page.events.length > 0) {
                setEvents((previous) => mergeEvents(previous, page.events));
                applySideEffects(page.events);
              }
              if (page.newestSeq !== null) cursor = Math.max(cursor, page.newestSeq);
              if (page.newestSeq !== null) {
                newestPersistedRef.current = Math.max(newestPersistedRef.current ?? 0, page.newestSeq);
              }
              if (!page.hasMore || page.events.length === 0) break;
            }
            liveAfterSeqRef.current = newestPersistedRef.current ?? 0;
          } catch (reason) {
            if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
          }
        })();
      }
    } else {
      void api
        .events(sessionId, { limit: PAGE_LIMIT })
        .then((page) => finishLoad(page.events, page))
        .catch((reason: unknown) => {
          if (cancelled) return;
          setError(reason instanceof Error ? reason.message : String(reason));
          loadedRef.current = true;
          setLoaded(true);
        });
    }

    void api
      .session(sessionId)
      .then((detail) => {
        if (cancelled) return;
        setMeta(detail.session);
        setPendingSeed({
          permissions: detail.pendingPermissions,
          elicitations: detail.pendingElicitations ?? [],
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [sessionId]);

  // 持久化会话缓存，切换回已访问会话时免去首屏等待。
  useEffect(() => {
    if (!sessionId || !loaded) return;
    writeCache(sessionId, {
      events,
      meta,
      oldestSeq: oldestSeqRef.current,
      newestSeq: newestPersistedRef.current,
      hasMore: hasMoreRef.current,
    });
  }, [sessionId, events, meta, hasMore, loaded]);

  // WebSocket 重连后用 since 补齐断线期间的事件。
  useEffect(() => {
    const previous = previousWsStatusRef.current;
    previousWsStatusRef.current = wsStatus;
    if (wsStatus !== "open" || previous === "open") return;
    const id = sessionId;
    const since = newestPersistedRef.current;
    if (!id || !loadedRef.current || since === null) return;
    let cancelled = false;
    void (async () => {
      try {
        let cursor = since;
        for (let round = 0; round < 20; round += 1) {
          const page = await api.events(id, { since: cursor, limit: PAGE_LIMIT });
          if (cancelled) return;
          if (page.events.length > 0) {
            setEvents((previousEvents) => mergeEvents(previousEvents, page.events));
          }
          if (page.newestSeq !== null) cursor = Math.max(cursor, page.newestSeq);
          if (page.newestSeq !== null) {
            newestPersistedRef.current = Math.max(newestPersistedRef.current ?? 0, page.newestSeq);
          }
          if (!page.hasMore || page.events.length === 0) break;
        }
        liveAfterSeqRef.current = newestPersistedRef.current ?? 0;
      } catch {
        // 重连补齐失败时保持现有内容，等待下一次重连或刷新
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wsStatus, sessionId]);

  const loadOlder = useCallback(async () => {
    const id = sessionIdRef.current;
    const before = oldestSeqRef.current;
    if (!id || before === null || !hasMoreRef.current || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const page = await api.events(id, { before, limit: 100 });
      if (sessionIdRef.current !== id) return;
      if (page.events.length > 0) {
        setEvents((previous) => mergeEvents(page.events, previous));
      }
      if (page.oldestSeq !== null) {
        oldestSeqRef.current =
          oldestSeqRef.current === null
            ? page.oldestSeq
            : Math.min(oldestSeqRef.current, page.oldestSeq);
      }
      hasMoreRef.current = page.hasMore;
      setHasMore(page.hasMore);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, []);

  const permissions = useMemo(() => {
    const pending = new Map<string, PendingPermission>();
    for (const item of pendingSeed.permissions) pending.set(item.id, item);
    for (const event of events) {
      if (event.type === "permission.request") pending.set(event.request.id, event.request);
      if (event.type === "permission.resolved") pending.delete(event.requestId);
    }
    return [...pending.values()];
  }, [events, pendingSeed.permissions]);

  const elicitations = useMemo(() => {
    const pending = new Map<string, PendingElicitation>();
    for (const item of pendingSeed.elicitations) pending.set(item.id, item);
    for (const event of events) {
      if (event.type === "elicitation.request") {
        pending.set(event.request.id, { ...event.request, createdAt: event.at });
      }
      if (event.type === "elicitation.resolved") pending.delete(event.requestId);
    }
    return [...pending.values()];
  }, [events, pendingSeed.elicitations]);

  const authMethods = useMemo(() => {
    let methods: AuthMethodView[] = [];
    for (const event of events) {
      if (event.type === "session.auth") methods = event.methods;
    }
    return methods;
  }, [events]);

  const normalized = useMemo(
    () => normalizeEvents(events, liveAfterSeqRef.current),
    [events],
  );

  return {
    events,
    items: normalized.items,
    permissions,
    elicitations,
    authMethods,
    meta,
    prompting,
    loaded,
    error,
    hasMore,
    loadingOlder,
    loadOlder,
  };
}
