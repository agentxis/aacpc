import { useEffect, useMemo, useRef, useState } from "react";

import type {
  AuthMethodView,
  PendingPermission,
  ServerEvent,
  SessionMeta,
} from "@shared/protocol";

import { api } from "./api";
import { normalizeEvents, type TimelineItem } from "./timeline";
import { onServerEvent } from "./ws";

export interface SessionStream {
  events: ServerEvent[];
  items: TimelineItem[];
  permissions: PendingPermission[];
  authMethods: AuthMethodView[];
  meta: SessionMeta | null;
  prompting: boolean;
  loaded: boolean;
  error: string | null;
}

export function useSessionStream(sessionId: string | undefined): SessionStream {
  const [events, setEvents] = useState<ServerEvent[]>([]);
  const [meta, setMeta] = useState<SessionMeta | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompting, setPrompting] = useState(false);
  const loadedRef = useRef(false);
  const pendingRef = useRef<ServerEvent[]>([]);
  const liveAfterSeqRef = useRef(0);

  useEffect(() => {
    if (!sessionId) {
      setEvents([]);
      setMeta(null);
      setLoaded(false);
      setError(null);
      setPrompting(false);
      return;
    }

    let cancelled = false;
    loadedRef.current = false;
    pendingRef.current = [];
    liveAfterSeqRef.current = 0;
    setEvents([]);
    setMeta(null);
    setLoaded(false);
    setError(null);
    setPrompting(false);

    const append = (event: ServerEvent) => {
      setEvents((previous) => {
        if (previous.some((item) => item.seq === event.seq)) return previous;
        const next = [...previous, event];
        next.sort((a, b) => a.seq - b.seq);
        return next;
      });
      if (event.type === "session.meta") setMeta(event.meta);
      if (event.type === "session.turn") setPrompting(event.phase === "start");
      if (event.type === "session.error") setError(event.message);
      if (event.type === "session.auth") setError("需要认证");
    };

    const unsubscribe = onServerEvent((event) => {
      if (event.sessionId !== sessionId) return;
      if (!loadedRef.current) {
        pendingRef.current.push(event);
        return;
      }
      append(event);
    });

    void api
      .events(sessionId)
      .then((initial) => {
        if (cancelled) return;
        const merged = [...initial, ...pendingRef.current];
        merged.sort((a, b) => a.seq - b.seq);
        const deduped: ServerEvent[] = [];
        for (const event of merged) {
          if (deduped.length === 0 || deduped[deduped.length - 1]!.seq !== event.seq) {
            deduped.push(event);
          }
        }
        liveAfterSeqRef.current = deduped.at(-1)?.seq ?? 0;
        setEvents(deduped);
        for (const event of deduped) {
          if (event.type === "session.meta") setMeta(event.meta);
          if (event.type === "session.turn") setPrompting(event.phase === "start");
          if (event.type === "session.error") setError(event.message);
        }
        pendingRef.current = [];
        loadedRef.current = true;
        setLoaded(true);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(reason instanceof Error ? reason.message : String(reason));
        loadedRef.current = true;
        setLoaded(true);
      });

    void api
      .session(sessionId)
      .then((detail) => {
        if (!cancelled) setMeta(detail.session);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [sessionId]);

  const permissions = useMemo(() => {
    const pending = new Map<string, PendingPermission>();
    for (const event of events) {
      if (event.type === "permission.request") pending.set(event.request.id, event.request);
      if (event.type === "permission.resolved") pending.delete(event.requestId);
    }
    return [...pending.values()];
  }, [events]);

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
    authMethods,
    meta,
    prompting,
    loaded,
    error,
  };
}