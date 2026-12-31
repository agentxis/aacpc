import { atom, getDefaultStore } from "jotai";

import type { ServerEvent } from "@aacpc/protocol";

import { getToken } from "./token";

export type WsStatus = "connecting" | "open" | "closed";

export const wsStatusAtom = atom<WsStatus>("connecting");

type Listener = (event: ServerEvent) => void;

const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let started = false;
let retry = 0;
let timer: number | null = null;

export function onServerEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function startWs(): void {
  if (started) return;
  started = true;
  connect();
}

function connect(): void {
  const token = getToken();
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  const url = `${protocol}//${window.location.host}/ws${query}`;
  socket = new WebSocket(url);

  socket.addEventListener("open", () => {
    retry = 0;
    setStatus("open");
  });

  socket.addEventListener("message", (message) => {
    try {
      const data = JSON.parse(String(message.data)) as ServerEvent | { type: "hello" };
      if (data.type === "hello") {
        setStatus("open");
        return;
      }
      for (const listener of listeners) listener(data as ServerEvent);
    } catch {
      // ignore malformed frames
    }
  });

  socket.addEventListener("close", (event) => {
    setStatus("closed");
    if (event.code === 1008) {
      started = false;
      return;
    }
    scheduleReconnect();
  });

  socket.addEventListener("error", () => {
    socket?.close();
  });
}

function scheduleReconnect(): void {
  if (timer !== null) return;
  const delay = Math.min(10_000, 500 * 2 ** retry);
  retry += 1;
  timer = window.setTimeout(() => {
    timer = null;
    connect();
  }, delay);
}

const store = getDefaultStore();

function setStatus(status: WsStatus): void {
  store.set(wsStatusAtom, status);
}
