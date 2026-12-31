import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { request as httpRequest, type IncomingHttpHeaders, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";

import { startServer, type RunningServer } from "../src/server/server";
import {
  SessionAuth,
  assertValidTrustedHost,
  isTrustedBrowserRequest,
  validatePublicUrl,
} from "../src/server/remote-access";

const token = "test-token";
const publicAuthority = "public.example:8443";

interface RawResponse {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

interface RawRequestOptions {
  path: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  tls?: boolean;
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
      response.on("end", () =>
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        }),
      );
    };
    const request = options.tls
      ? httpsRequest({ ...params, rejectUnauthorized: false }, handler)
      : httpRequest(params, handler);
    request.on("error", reject);
    if (options.body !== undefined) request.write(options.body);
    request.end();
  });
}

function portOf(server: RunningServer): number {
  return Number(new URL(server.localUrl).port);
}

function cookieHeader(response: RawResponse): string {
  const setCookie = response.headers["set-cookie"];
  const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  expect(first).toBeTruthy();
  return (first ?? "").split(";")[0] ?? "";
}

function waitForWs(
  url: string,
  options: WebSocket.ClientOptions,
): Promise<{ ok: boolean; message?: string; code?: number }> {
  return new Promise((resolve) => {
    const socket = new WebSocket(url, options);
    let settled = false;
    const finish = (result: { ok: boolean; message?: string; code?: number }) => {
      if (settled) return;
      settled = true;
      socket.terminate();
      resolve(result);
    };
    socket.on("message", (data) => finish({ ok: true, message: String(data) }));
    socket.on("close", (code) => finish({ ok: false, code }));
    socket.on("error", () => finish({ ok: false }));
  });
}

let dataDir: string;
let server: RunningServer;

beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "aacpc-remote-test-"));
  server = await startServer({
    port: 0,
    host: "127.0.0.1",
    dataDir,
    token,
    noOpen: true,
    publicUrl: "https://public.example:8443/",
    trustedHosts: [publicAuthority, "portless.example"],
  });
});

afterAll(async () => {
  await server.close();
  await rm(dataDir, { recursive: true, force: true });
});

describe("remote access helpers", () => {
  it("validates public URLs and normalizes the root", () => {
    expect(validatePublicUrl("https://app.example:8443")).toBe("https://app.example:8443/");
    expect(validatePublicUrl("http://app.example/")).toBe("http://app.example/");
    expect(() => validatePublicUrl("https://app.example/ui/")).toThrow(/根路径/);
    expect(() => validatePublicUrl("https://app.example/?x=1")).toThrow(/根路径/);
    expect(() => validatePublicUrl("https://user:pass@app.example/")).toThrow(/凭据/);
    expect(() => validatePublicUrl("ftp://app.example/")).toThrow(/http/);
    expect(() => validatePublicUrl("not a url")).toThrow(/无效/);
  });

  it("validates trusted host entries as bare authorities", () => {
    for (const entry of [
      "app.example",
      "app.example:8443",
      "[::1]",
      "[::1]:8443",
      "127.0.0.1:7317",
      "APP.EXAMPLE:8443",
    ]) {
      expect(() => assertValidTrustedHost(entry)).not.toThrow();
    }
    for (const entry of [
      "",
      "https://app.example",
      "app.example/path",
      "user@app.example",
      "app.example:08443",
      "app.example:",
      "app.example ",
      "*.app.example",
    ]) {
      expect(() => assertValidTrustedHost(entry)).toThrow(/--trusted-host/);
    }
  });

  it("persists the session signing secret and verifies signed cookies", async () => {
    const dir = await mkdtemp(join(tmpdir(), "aacpc-secret-test-"));
    try {
      const first = SessionAuth.fromDataDir(dir);
      const issued = first.issueCookie("127.0.0.1:7317", false, "session-1");
      const cookie = issued.cookie;
      const header = cookie.split(";")[0] ?? "";
      const second = SessionAuth.fromDataDir(dir);
      expect(second.verifyCookie(header, "127.0.0.1:7317", false)?.sessionId).toBe("session-1");
      expect(second.verifyCookie(header, "127.0.0.1:7318", false)).toBeUndefined();
      expect(second.verifyCookie(header, "127.0.0.1:7317", true)).toBeUndefined();
      expect(
        second.verifyCookie(header.slice(0, -1) + "x", "127.0.0.1:7317", false),
      ).toBeUndefined();
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("SameSite=Strict");
      expect(cookie).toContain("Max-Age=2592000");
      expect(cookie).not.toContain("Secure");

      const corruptDir = await mkdtemp(join(tmpdir(), "aacpc-secret-bad-"));
      await writeFile(join(corruptDir, "auth-secret"), "bad-secret\n", { mode: 0o600 });
      expect(() => SessionAuth.fromDataDir(corruptDir)).toThrow(/会话签名密钥/);
      await rm(corruptDir, { recursive: true, force: true });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("checks Host, Origin and cross-site markers", () => {
    const options = { trustedHosts: ["app.example:8443", "anyport.example"], bindHost: "127.0.0.1", secure: false };
    expect(
      isTrustedBrowserRequest(
        { host: "app.example:8443", origin: "https://app.example:8443" },
        options,
      ),
    ).toBe(true);
    expect(isTrustedBrowserRequest({ host: "app.example:9000" }, options)).toBe(false);
    expect(isTrustedBrowserRequest({ host: "anyport.example:9000" }, options)).toBe(true);
    expect(isTrustedBrowserRequest({ host: "localhost:7317" }, options)).toBe(true);
    expect(isTrustedBrowserRequest({ host: "127.0.0.1:7317" }, options)).toBe(true);
    expect(isTrustedBrowserRequest({ host: "evil.example" }, options)).toBe(false);
    expect(
      isTrustedBrowserRequest(
        { host: "app.example:8443", origin: "https://evil.example" },
        options,
      ),
    ).toBe(false);
    expect(
      isTrustedBrowserRequest(
        { host: "app.example:8443", origin: "null" },
        options,
      ),
    ).toBe(false);
    expect(
      isTrustedBrowserRequest(
        { host: "app.example:8443", secFetchSite: "cross-site" },
        options,
      ),
    ).toBe(false);
  });
});

describe("remote access server", () => {
  it("advertises the public URL and keeps the local URL", () => {
    expect(server.url).toBe("https://public.example:8443/?token=" + token);
    expect(server.localUrl).toBe(`http://127.0.0.1:${portOf(server)}/?token=${token}`);
    expect(server.publicUrl).toBe("https://public.example:8443/");
    expect(server.secure).toBe(false);
  });

  it("requires authentication for pages and protects against untrusted hosts", async () => {
    const port = portOf(server);
    const root = await rawRequest(port, { path: "/", headers: { Host: publicAuthority } });
    expect(root.status).toBe(401);
    expect(root.body).toContain("AACPC authentication required");
    expect(root.headers["cache-control"]).toBe("no-store");

    const spa = await rawRequest(port, { path: "/settings", headers: { Host: publicAuthority } });
    expect(spa.status).toBe(401);

    const health = await rawRequest(port, {
      path: "/api/health",
      headers: { Host: publicAuthority },
    });
    expect(health.status).toBe(200);

    const untrusted = await rawRequest(port, {
      path: "/api/health",
      headers: { Host: "evil.example:8443" },
    });
    expect(untrusted.status).toBe(403);

    const asset = await rawRequest(port, {
      path: "/assets/missing.js",
      headers: { Host: publicAuthority },
    });
    expect(asset.status).toBe(404);
  });

  it("exchanges the launch token for a signed session cookie", async () => {
    const port = portOf(server);
    const bad = await rawRequest(port, {
      path: "/?token=wrong",
      headers: { Host: publicAuthority },
    });
    expect(bad.status).toBe(401);
    expect(bad.headers["set-cookie"]).toBeUndefined();

    const login = await rawRequest(port, {
      path: "/?token=" + token,
      headers: { Host: publicAuthority },
    });
    expect(login.status).toBe(303);
    expect(login.headers.location).toBe("./");
    expect(login.headers["cache-control"]).toBe("no-store");
    expect(login.headers["referrer-policy"]).toBe("no-referrer");
    const setCookie = String(
      Array.isArray(login.headers["set-cookie"])
        ? login.headers["set-cookie"][0]
        : login.headers["set-cookie"],
    );
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("Max-Age=2592000");
    expect(setCookie).not.toContain("Secure");

    const cookie = cookieHeader(login);
    const page = await rawRequest(port, { path: "/", headers: { Host: publicAuthority, Cookie: cookie } });
    expect(page.status).toBe(200);
    expect(page.body).toContain("AACPC");
    const route = await rawRequest(port, {
      path: "/settings",
      headers: { Host: publicAuthority, Cookie: cookie },
    });
    expect(route.status).toBe(200);
    expect(route.body).toContain("<!doctype html>");

    const otherHost = await rawRequest(port, {
      path: "/api/bootstrap",
      headers: { Host: "portless.example:1234", Cookie: cookie },
    });
    expect(otherHost.status).toBe(401);

    const clean = await rawRequest(port, {
      path: "/?token=wrong",
      headers: { Host: publicAuthority, Cookie: cookie },
    });
    expect(clean.status).toBe(303);
    expect(clean.headers.location).toBe("./");
  });

  it("supports cookie and header API authentication behind the trust fence", async () => {
    const port = portOf(server);
    const login = await rawRequest(port, {
      path: "/?token=" + token,
      headers: { Host: publicAuthority },
    });
    const cookie = cookieHeader(login);

    const withCookie = await rawRequest(port, {
      path: "/api/bootstrap",
      headers: {
        Host: publicAuthority,
        Cookie: cookie,
        Origin: "https://public.example:8443",
      },
    });
    expect(withCookie.status).toBe(200);

    const wrongOrigin = await rawRequest(port, {
      path: "/api/bootstrap",
      headers: {
        Host: publicAuthority,
        Cookie: cookie,
        Origin: "https://evil.example",
      },
    });
    expect(wrongOrigin.status).toBe(403);

    const crossSite = await rawRequest(port, {
      path: "/api/bootstrap",
      headers: { Host: publicAuthority, Cookie: cookie, "Sec-Fetch-Site": "cross-site" },
    });
    expect(crossSite.status).toBe(403);

    const unauthenticated = await rawRequest(port, {
      path: "/api/bootstrap",
      headers: { Host: publicAuthority },
    });
    expect(unauthenticated.status).toBe(401);
    expect(JSON.parse(unauthenticated.body).code).toBe("unauthorized");

    const headerToken = await rawRequest(port, {
      path: "/api/bootstrap",
      headers: { Host: publicAuthority, "X-AACPC-Token": token },
    });
    expect(headerToken.status).toBe(200);

    const portless = await rawRequest(port, {
      path: "/api/bootstrap",
      headers: { Host: "portless.example:1234", "X-AACPC-Token": token },
    });
    expect(portless.status).toBe(200);

    const untrustedWithToken = await rawRequest(port, {
      path: "/api/bootstrap",
      headers: { Host: "evil.example:8443", "X-AACPC-Token": token },
    });
    expect(untrustedWithToken.status).toBe(403);
  });

  it("accepts session cookies and query tokens on WebSocket upgrades", async () => {
    const port = portOf(server);
    const login = await rawRequest(port, {
      path: "/?token=" + token,
      headers: { Host: publicAuthority },
    });
    const cookie = cookieHeader(login);
    const url = `ws://127.0.0.1:${port}/ws`;

    const withCookie = await waitForWs(url, {
      headers: { Host: publicAuthority, Origin: "https://public.example:8443", Cookie: cookie },
    });
    expect(withCookie.ok).toBe(true);
    expect(JSON.parse(withCookie.message ?? "{}").type).toBe("hello");

    const withQuery = await waitForWs(`${url}?token=${token}`, {
      headers: { Host: publicAuthority, Origin: "https://public.example:8443" },
    });
    expect(withQuery.ok).toBe(true);

    const wrongOrigin = await waitForWs(`${url}?token=${token}`, {
      headers: { Host: publicAuthority, Origin: "https://evil.example" },
    });
    expect(wrongOrigin.ok).toBe(false);

    const noCredential = await waitForWs(url, {
      headers: { Host: publicAuthority, Origin: "https://public.example:8443" },
    });
    expect(noCredential.ok).toBe(false);
  });

  it("rejects invalid remote access configuration", async () => {
    const dir = await mkdtemp(join(tmpdir(), "aacpc-invalid-test-"));
    try {
      await expect(
        startServer({ port: 0, host: "127.0.0.1", dataDir: dir, token, trustedHosts: ["bad/host"] }),
      ).rejects.toThrow(/--trusted-host/);
      await expect(
        startServer({ port: 0, host: "127.0.0.1", dataDir: dir, token, publicUrl: "https://a.example/ui/" }),
      ).rejects.toThrow(/根路径/);
      await expect(
        startServer({ port: 0, host: "127.0.0.1", dataDir: dir, token, tlsCert: "/tmp/cert.pem" }),
      ).rejects.toThrow(/--tls-key/);
      const corrupt = await mkdtemp(join(tmpdir(), "aacpc-invalid-secret-"));
      await writeFile(join(corrupt, "auth-secret"), "not-a-secret\n", { mode: 0o600 });
      await expect(
        startServer({ port: 0, host: "127.0.0.1", dataDir: corrupt, token }),
      ).rejects.toThrow(/会话签名密钥/);
      await rm(corrupt, { recursive: true, force: true });

      const corruptSessions = await mkdtemp(join(tmpdir(), "aacpc-invalid-sessions-"));
      await writeFile(join(corruptSessions, "remote-access.json"), "not-json\n", {
        mode: 0o600,
      });
      await expect(
        startServer({ port: 0, host: "127.0.0.1", dataDir: corruptSessions, token }),
      ).rejects.toThrow(/远程访问会话文件/);
      await rm(corruptSessions, { recursive: true, force: true });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("serves HTTPS with Secure cookies when TLS is configured", async () => {
    const dir = await mkdtemp(join(tmpdir(), "aacpc-tls-test-"));
    const certFile = join(dir, "cert.pem");
    const keyFile = join(dir, "key.pem");
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-keyout",
        keyFile,
        "-out",
        certFile,
        "-days",
        "1",
        "-nodes",
        "-subj",
        "/CN=127.0.0.1",
        "-addext",
        "subjectAltName=IP:127.0.0.1",
      ],
      { stdio: "ignore" },
    );
    const tlsServer = await startServer({
      port: 0,
      host: "127.0.0.1",
      dataDir: dir,
      token,
      noOpen: true,
      tlsCert: certFile,
      tlsKey: keyFile,
    });
    try {
      expect(tlsServer.secure).toBe(true);
      expect(tlsServer.localUrl.startsWith("https://127.0.0.1:")).toBe(true);
      const port = portOf(tlsServer);
      const host = `127.0.0.1:${port}`;
      const login = await rawRequest(port, {
        path: "/?token=" + token,
        headers: { Host: host },
        tls: true,
      });
      expect(login.status).toBe(303);
      const setCookie = String(
        Array.isArray(login.headers["set-cookie"])
          ? login.headers["set-cookie"][0]
          : login.headers["set-cookie"],
      );
      expect(setCookie).toContain("Secure");
      const cookie = cookieHeader(login);
      const page = await rawRequest(port, {
        path: "/",
        headers: { Host: host, Cookie: cookie },
        tls: true,
      });
      expect(page.status).toBe(200);
      expect(page.body).toContain("AACPC");
    } finally {
      await tlsServer.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
