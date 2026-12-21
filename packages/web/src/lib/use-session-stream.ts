import { useEffect, useMemo, useRef, useState } from "react";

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
import { onServerEvent } from "./ws";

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
}

export function useSessionStream(sessionId: string | undefined): SessionStream {
  const [events, setEvents] = useState<ServerEvent[]>([]);
  const [meta, setMeta] = useState<SessionMeta | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompting, setPrompting] = useState(false);
  const [pendingSeed, setPendingSeed] = useState<{
    permissions: PendingPermission[];
    elicitations: PendingElicitation[];
  }>({ permissions: [], elicitations: [] });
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
      setPendingSeed({ permissions: [], elicitations: [] });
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
    setPendingSeed({ permissions: [], elicitations: [] });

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
      if (event.type === "session.auth") setError(translate("common.authRequired"));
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
  };
}
