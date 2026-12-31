import { mkdtemp, rm } from "node:fs/promises";
import { request as httpRequest, type IncomingHttpHeaders, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";

import { startServer, type RunningServer } from "../src/server/server";
import {
  REMOTE_INVITE_TTL_MS,
  RemoteAccessError,
  RemoteAccessService,
  describeDeviceName,
} from "../src/server/remote-access";

const token = "test-token";
const publicAuthority = "public.example:8443";
const publicOrigin = "https://public.example:8443";

interface RawResponse {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
  json<T = unknown>(): T;
}

interface RawRequestOptions {
  path: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

function rawRequest(port: number, options: RawRequestOptions): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const params = {
      hostname: "127.0.0.1",
      port,
      path: options.path,
      method: options.method ?? "GET",
      headers: options.headers ?? {},
    };
    const handler = (response: IncomingMessage) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body,
          json<T = unknown>() {
            return JSON.parse(body) as T;
          },
        });
      });
    };
    const request = httpRequest(params, handler);
    request.on("error", reject);
    if (options.body !== undefined) request.write(options.body);
    request.end();
  });
}

function portOf(server: RunningServer): number {
  return Number(new URL(server.localUrl).port);
}

function cookieOf(response: RawResponse): string {
  const setCookie = response.headers["set-cookie"];
  const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  expect(first).toBeTruthy();
  return (first ?? "").split(";")[0] ?? "";
}

function codeFromInviteUrl(url: string): string {
  const hash = new URL(url).hash;
  expect(hash.startsWith("#code=")).toBe(true);
  return decodeURIComponent(hash.slice("#code=".length));
}

function webHeaders(cookie: string): Record<string, string> {
  return { Host: publicAuthority, Origin: publicOrigin, Cookie: cookie };
}

async function waitFor<T>(fn: () => Promise<T | undefined>, timeout = 5000): Promise<T> {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await fn();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw new Error("waitFor timeout");
}

describe("remote access service helpers", () => {
  it("describes devices from user agents", () => {
    expect(
      describeDeviceName(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      ),
    ).toBe("Chrome · macOS");
    expect(
      describeDeviceName(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari · iOS");
    expect(describeDeviceName("curl/8.5.0")).toBe("curl");
    expect(describeDeviceName("")).toBe("");
  });

  it("persists sessions and supports renewal and revocation", async () => {
    const dir = await mkdtemp(join(tmpdir(), "aacpc-session-store-"));
    try {
      const create = () =>
        new RemoteAccessService({
          dataDir: dir,
          token,
          publicUrl: "https://public.example:8443/",
          trustedHosts: [publicAuthority],
          bindHost: "127.0.0.1",
          secure: false,
        });
      const first = create();
      const exchanged = first.exchangeRootToken(publicAuthority, "Firefox/120", undefined, true);
      expect(exchanged?.cookie).toBeTruthy();
      const cookieHeader = (exchanged?.cookie ?? "").split(";")[0] ?? "";
      const session = first.authenticateCookie(cookieHeader, publicAuthority);
      expect(session?.name).toBe("Firefox");
      expect(session?.kind).toBe("link");
      first.flush();

      const second = create();
      const restored = second.authenticateCookie(cookieHeader, publicAuthority);
      expect(restored?.id).toBe(session?.id);
      const sessions = second.listSessions(restored?.id, () => false);
      expect(sessions).toHaveLength(1);
      expect(sessions[0]).toMatchObject({ current: true, online: false, kind: "link" });

      expect(second.revokeSession(session?.id ?? "")).toBe(true);
      expect(second.authenticateCookie(cookieHeader, publicAuthority)).toBeUndefined();
      expect(second.listSessions(undefined, () => false)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("manages invite lifecycle and expiry with explicit timestamps", async () => {
    const dir = await mkdtemp(join(tmpdir(), "aacpc-invite-store-"));
    try {
      const service = new RemoteAccessService({
        dataDir: dir,
        token,
        publicUrl: "https://public.example:8443/",
        trustedHosts: [publicAuthority],
        bindHost: "127.0.0.1",
        secure: false,
      });
      const created = service.createInvite(1000);
      expect(created.url).toMatch(/^https:\/\/public\.example:8443\/login#code=/);
      expect(created.lifetimeMs).toBe(REMOTE_INVITE_TTL_MS);
      expect(service.inviteStatus(created.id, 1000).status).toBe("pending");
      expect(service.inviteStatus(created.id, 1000 + REMOTE_INVITE_TTL_MS).status).toBe(
        "expired",
      );
      const code = codeFromInviteUrl(created.url);
      expect(() =>
        service.exchangeInvite(code, { host: publicAuthority, userAgent: "UA" }, 1001 + REMOTE_INVITE_TTL_MS),
      ).toThrow(RemoteAccessError);

      const fresh = service.createInvite(2000);
      const exchanged = service.exchangeInvite(
        codeFromInviteUrl(fresh.url),
        { host: publicAuthority, userAgent: "Phone Safari/17 Version/17" },
        2001,
      );
      expect(exchanged.sessionId).toBeTruthy();
      expect(service.inviteStatus(fresh.id, 2002).status).toBe("used");
      expect(() =>
        service.exchangeInvite(codeFromInviteUrl(fresh.url), { host: publicAuthority, userAgent: "UA" }, 2003),
      ).toThrow(/已使用/);

      const cancelled = service.createInvite(3000);
      expect(service.cancelInvite(cancelled.id, 3001).status).toBe("cancelled");
      expect(() =>
        service.exchangeInvite(
          codeFromInviteUrl(cancelled.url),
          { host: publicAuthority, userAgent: "UA" },
          3002,
        ),
      ).toThrow(/已取消/);

      const first = service.createInvite(4000);
      const second = service.createInvite(4001);
      expect(service.inviteStatus(first.id, 4002).status).toBe("replaced");
      expect(() =>
        service.exchangeInvite(codeFromInviteUrl(first.url), { host: publicAuthority, userAgent: "UA" }, 4003),
      ).toThrow(/已被替换/);
      expect(service.inviteStatus(second.id, 4004).status).toBe("pending");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("reports availability for loopback and untrusted addresses", async () => {
    const dir = await mkdtemp(join(tmpdir(), "aacpc-deployment-"));
    try {
      const loopback = new RemoteAccessService({
        dataDir: dir,
        token,
        localUrl: "http://127.0.0.1:7317/",
        trustedHosts: [],
        bindHost: "127.0.0.1",
        secure: false,
      });
      expect(loopback.describeDeployment()).toMatchObject({
        url: "http://127.0.0.1:7317/",
        availability: "unreachable-host",
        loginUrlAllowed: true,
        http: true,
      });
      expect(loopback.loginUrl()).toBe("http://127.0.0.1:7317/?token=" + token);
      expect(() => loopback.createInvite()).toThrow(RemoteAccessError);

      const untrusted = new RemoteAccessService({
        dataDir: dir,
        token,
        publicUrl: "https://app.example/",
        trustedHosts: [],
        bindHost: "127.0.0.1",
        secure: false,
      });
      expect(untrusted.describeDeployment()).toMatchObject({
        availability: "untrusted-host",
        loginUrlAllowed: false,
      });
      expect(untrusted.loginUrl()).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("remote access management server", () => {
  let dataDir: string;
  let server: RunningServer;
  let loginCookie: string;
  let loginSessionId: string;

  beforeAll(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "aacpc-management-test-"));
    server = await startServer({
      port: 0,
      host: "127.0.0.1",
      dataDir,
      token,
      noOpen: true,
      publicUrl: "https://public.example:8443/",
      trustedHosts: [publicAuthority],
    });
    const port = portOf(server);
    const login = await rawRequest(port, {
      path: "/?token=" + token,
      headers: { Host: publicAuthority },
    });
    expect(login.status).toBe(303);
    loginCookie = cookieOf(login);
    const status = await rawRequest(port, {
      path: "/api/remote-access",
      headers: webHeaders(loginCookie),
    });
    loginSessionId = status.json<{ currentSessionId: string }>().currentSessionId;
  });

  afterAll(async () => {
    await server.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  it("serves the anonymous login page behind the trust fence", async () => {
    const port = portOf(server);
    const page = await rawRequest(port, {
      path: "/login",
      headers: { Host: publicAuthority },
    });
    expect(page.status).toBe(200);
    expect(page.headers["cache-control"]).toBe("no-store");
    expect(page.body).toContain("AACPC");
    expect(page.body).toContain("/api/remote-access/exchange");
    expect(page.body).toContain("token=");

    const untrusted = await rawRequest(port, {
      path: "/login",
      headers: { Host: "evil.example:8443" },
    });
    expect(untrusted.status).toBe(403);

    const badExchange = await rawRequest(port, {
      path: "/api/remote-access/exchange",
      method: "POST",
      headers: {
        Host: publicAuthority,
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code: "x" }),
    });
    expect(badExchange.status).toBe(403);
  });

  it("returns deployment info, login URL and current device", async () => {
    const port = portOf(server);
    const unauthorized = await rawRequest(port, {
      path: "/api/remote-access",
      headers: { Host: publicAuthority },
    });
    expect(unauthorized.status).toBe(401);

    const status = await rawRequest(port, {
      path: "/api/remote-access",
      headers: webHeaders(loginCookie),
    });
    expect(status.status).toBe(200);
    const body = status.json<{
      deployment: {
        url: string;
        availability: string;
        loginUrlAllowed: boolean;
        http: boolean;
      };
      loginUrl?: string;
      currentSessionId?: string;
      sessions: Array<{
        id: string;
        name: string;
        kind: string;
        online: boolean;
        current: boolean;
      }>;
    }>();
    expect(body.deployment).toEqual({
      url: "https://public.example:8443/",
      availability: "available",
      loginUrlAllowed: true,
      http: false,
    });
    expect(body.loginUrl).toBe("https://public.example:8443/?token=" + token);
    expect(body.currentSessionId).toBe(loginSessionId);
    expect(body.sessions).toHaveLength(1);
    expect(body.sessions[0]).toMatchObject({
      id: loginSessionId,
      kind: "link",
      current: true,
      online: false,
    });
  });

  it("creates, polls, cancels and exchanges QR invites", async () => {
    const port = portOf(server);
    const unauthorized = await rawRequest(port, {
      path: "/api/remote-access/invites",
      method: "POST",
      headers: { Host: publicAuthority, Origin: publicOrigin },
    });
    expect(unauthorized.status).toBe(401);

    const created = await rawRequest(port, {
      path: "/api/remote-access/invites",
      method: "POST",
      headers: webHeaders(loginCookie),
    });
    expect(created.status).toBe(201);
    const invite = created.json<{
      id: string;
      url: string;
      lifetimeMs: number;
      expiresAt: string;
    }>();
    expect(invite.lifetimeMs).toBe(REMOTE_INVITE_TTL_MS);
    expect(invite.url).toMatch(/^https:\/\/public\.example:8443\/login#code=/);
    const code = codeFromInviteUrl(invite.url);

    const pending = await rawRequest(port, {
      path: "/api/remote-access/invites/" + invite.id,
      headers: { Host: publicAuthority, Cookie: loginCookie },
    });
    expect(pending.status).toBe(200);
    expect(pending.json<{ status: string }>().status).toBe("pending");

    const exchanged = await rawRequest(port, {
      path: "/api/remote-access/exchange",
      method: "POST",
      headers: {
        Host: publicAuthority,
        Origin: publicOrigin,
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1",
      },
      body: JSON.stringify({ code }),
    });
    expect(exchanged.status).toBe(200);
    const qrCookie = cookieOf(exchanged);
    const qrSessionId = exchanged.json<{ sessionId: string }>().sessionId;

    const used = await rawRequest(port, {
      path: "/api/remote-access/invites/" + invite.id,
      headers: { Host: publicAuthority, Cookie: loginCookie },
    });
    expect(used.json<{ status: string }>().status).toBe("used");

    const replay = await rawRequest(port, {
      path: "/api/remote-access/exchange",
      method: "POST",
      headers: { Host: publicAuthority, "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    expect(replay.status).toBe(410);
    expect(replay.json<{ code: string }>().code).toBe("used_invite");
    expect(replay.headers["set-cookie"]).toBeUndefined();

    const qrStatus = await rawRequest(port, {
      path: "/api/remote-access",
      headers: { Host: publicAuthority, Cookie: qrCookie },
    });
    const qrBody = qrStatus.json<{
      currentSessionId: string;
      sessions: Array<{ id: string; name: string; kind: string; current: boolean }>;
    }>();
    expect(qrBody.currentSessionId).toBe(qrSessionId);
    const qrSession = qrBody.sessions.find((session) => session.id === qrSessionId);
    expect(qrSession).toMatchObject({ kind: "qr", current: true });
    expect(qrSession?.name).toContain("Safari");

    const toCancel = await rawRequest(port, {
      path: "/api/remote-access/invites",
      method: "POST",
      headers: webHeaders(loginCookie),
    });
    const cancelId = toCancel.json<{ id: string }>().id;
    const cancelled = await rawRequest(port, {
      path: "/api/remote-access/invites/" + cancelId,
      method: "DELETE",
      headers: webHeaders(loginCookie),
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.json<{ status: string }>().status).toBe("cancelled");

    const replacedFirst = await rawRequest(port, {
      path: "/api/remote-access/invites",
      method: "POST",
      headers: webHeaders(loginCookie),
    });
    const replacedSecond = await rawRequest(port, {
      path: "/api/remote-access/invites",
      method: "POST",
      headers: webHeaders(loginCookie),
    });
    const firstInvite = replacedFirst.json<{ id: string; url: string }>();
    const secondInvite = replacedSecond.json<{ id: string; url: string }>();
    const replacedStatus = await rawRequest(port, {
      path: "/api/remote-access/invites/" + firstInvite.id,
      headers: { Host: publicAuthority, Cookie: loginCookie },
    });
    expect(replacedStatus.json<{ status: string }>().status).toBe("replaced");
    const replacedExchange = await rawRequest(port, {
      path: "/api/remote-access/exchange",
      method: "POST",
      headers: { Host: publicAuthority, "Content-Type": "application/json" },
      body: JSON.stringify({ code: codeFromInviteUrl(firstInvite.url) }),
    });
    expect(replacedExchange.status).toBe(410);
    expect(replacedExchange.json<{ code: string }>().code).toBe("replaced_invite");

    const secondExchange = await rawRequest(port, {
      path: "/api/remote-access/exchange",
      method: "POST",
      headers: { Host: publicAuthority, "Content-Type": "application/json" },
      body: JSON.stringify({ code: codeFromInviteUrl(secondInvite.url) }),
    });
    expect(secondExchange.status).toBe(200);

    const invalid = await rawRequest(port, {
      path: "/api/remote-access/exchange",
      method: "POST",
      headers: { Host: publicAuthority, "Content-Type": "application/json" },
      body: JSON.stringify({ code: "not-a-valid-code" }),
    });
    expect(invalid.status).toBe(401);
    expect(invalid.json<{ code: string }>().code).toBe("invalid_invite");

    const missingBody = await rawRequest(port, {
      path: "/api/remote-access/exchange",
      method: "POST",
      headers: { Host: publicAuthority, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(missingBody.status).toBe(400);
    expect(missingBody.json<{ code: string }>().code).toBe("invalid_request");
  });

  it("tracks websocket presence and revokes sessions", async () => {
    const port = portOf(server);
    const created = await rawRequest(port, {
      path: "/api/remote-access/invites",
      method: "POST",
      headers: webHeaders(loginCookie),
    });
    const invite = created.json<{ url: string }>();
    const exchanged = await rawRequest(port, {
      path: "/api/remote-access/exchange",
      method: "POST",
      headers: { Host: publicAuthority, "Content-Type": "application/json" },
      body: JSON.stringify({ code: codeFromInviteUrl(invite.url) }),
    });
    const qrCookie = cookieOf(exchanged);
    const qrSessionId = exchanged.json<{ sessionId: string }>().sessionId;
    const url = `ws://127.0.0.1:${port}/ws`;
    const socket = new WebSocket(url, {
      headers: { Host: publicAuthority, Origin: publicOrigin, Cookie: qrCookie },
    });
    await new Promise<void>((resolve, reject) => {
      socket.once("open", () => resolve());
      socket.once("error", reject);
    });

    const online = await waitFor(async () => {
      const response = await rawRequest(port, {
        path: "/api/remote-access",
        headers: webHeaders(loginCookie),
      });
      const body = response.json<{
        sessions: Array<{ id: string; online: boolean }>;
      }>();
      return body.sessions.find((session) => session.id === qrSessionId)?.online === true
        ? true
        : undefined;
    });
    expect(online).toBe(true);

    const closed = new Promise<number>((resolve) => {
      socket.once("close", (code) => resolve(code));
    });
    const revoked = await rawRequest(port, {
      path: "/api/remote-access/sessions/" + qrSessionId,
      method: "DELETE",
      headers: webHeaders(loginCookie),
    });
    expect(revoked.status).toBe(200);
    expect(revoked.json<{ ok: boolean; closed: number }>().closed).toBe(1);
    expect(await closed).toBe(1008);

    const denied = await rawRequest(port, {
      path: "/api/remote-access",
      headers: { Host: publicAuthority, Cookie: qrCookie },
    });
    expect(denied.status).toBe(401);

    const listed = await rawRequest(port, {
      path: "/api/remote-access",
      headers: webHeaders(loginCookie),
    });
    const body = listed.json<{ sessions: Array<{ id: string }> }>();
    expect(body.sessions.some((session) => session.id === qrSessionId)).toBe(false);

    const missing = await rawRequest(port, {
      path: "/api/remote-access/sessions/does-not-exist",
      method: "DELETE",
      headers: webHeaders(loginCookie),
    });
    expect(missing.status).toBe(404);
  });

  it("rejects QR invites when the deployment address is unavailable", async () => {
    const dir = await mkdtemp(join(tmpdir(), "aacpc-no-qr-test-"));
    const localServer = await startServer({
      port: 0,
      host: "127.0.0.1",
      dataDir: dir,
      token,
      noOpen: true,
    });
    try {
      const port = portOf(localServer);
      const login = await rawRequest(port, { path: "/?token=" + token });
      expect(login.status).toBe(303);
      const cookie = cookieOf(login);
      const status = await rawRequest(port, {
        path: "/api/remote-access",
        headers: { Cookie: cookie },
      });
      const body = status.json<{ deployment: { availability: string } }>();
      expect(body.deployment.availability).toBe("unreachable-host");
      const create = await rawRequest(port, {
        path: "/api/remote-access/invites",
        method: "POST",
        headers: { Cookie: cookie },
      });
      expect(create.status).toBe(409);
      expect(create.json<{ code: string }>().code).toBe("unavailable");
    } finally {
      await localServer.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
