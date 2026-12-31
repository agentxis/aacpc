import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createSecureContext } from "node:tls";

import type {
  RemoteAccessAvailability,
  RemoteAccessDeploymentView,
  RemoteAccessInviteStatusView,
  RemoteAccessInviteView,
  RemoteAccessSessionView,
} from "@aacpc/protocol";

const AUTH_COOKIE_PREFIX = "aacpc-auth-";
const COOKIE_VERSION = 1;
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;
const SECRET_BYTES = 32;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;
const SESSION_FILE_NAME = "remote-access.json";
const SESSION_TOUCH_PERSIST_MS = 30_000;
const INVITE_RETAIN_MS = 10 * 60 * 1000;

export const REMOTE_SESSION_MAX_AGE_DAYS = 30;
export const REMOTE_INVITE_TTL_MS = 120_000;

export interface SessionCookiePayload {
  version: typeof COOKIE_VERSION;
  sessionId: string;
  authority: string;
  issuedAt: number;
  expiresAt: number;
}

export type RemoteSessionKind = "link" | "qr";

export interface RemoteSessionRecord {
  id: string;
  name: string;
  kind: RemoteSessionKind;
  userAgent: string;
  authority: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
}

export interface BrowserTrustOptions {
  trustedHosts: string[];
  bindHost: string;
  secure: boolean;
}

export interface BrowserTrustRequest {
  host?: string;
  origin?: string;
  secFetchSite?: string;
}

export interface TlsMaterial {
  cert: Buffer;
  key: Buffer;
}

export interface RemoteAccessOptions {
  dataDir: string;
  token: string;
  publicUrl?: string;
  localUrl?: string;
  trustedHosts: string[];
  bindHost: string;
  secure: boolean;
  maxAgeDays?: number;
}

export class RemoteAccessError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface InviteRecord {
  id: string;
  codeHash: string;
  createdAt: number;
  expiresAt: number;
  status: "pending" | "used" | "expired" | "cancelled" | "replaced";
}

interface SessionFile {
  version: 1;
  sessions: RemoteSessionRecord[];
}

function encodeBase64Url(value: Uint8Array): string {
  return Buffer.from(value)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");
}

function decodeBase64Url(value: string): Buffer | undefined {
  if (!BASE64URL_PATTERN.test(value) || value.length % 4 === 1) return undefined;
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const decoded = Buffer.from(value.replaceAll("-", "+").replaceAll("_", "/") + padding, "base64");
  return encodeBase64Url(decoded) === value ? decoded : undefined;
}

function signature(secret: Buffer, body: string): Buffer {
  return createHmac("sha256", secret).update(body).digest();
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cookiePairs(headerValue: string): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (const segment of headerValue.split(";")) {
    const at = segment.indexOf("=");
    if (at !== -1) pairs.push([segment.slice(0, at).trim(), segment.slice(at + 1).trim()]);
  }
  return pairs;
}

function cookieValue(headerValue: string, name: string): string | undefined {
  return cookiePairs(headerValue).find(([candidate]) => candidate === name)?.[1];
}

function requestAuthority(host: string | undefined, secure: boolean): string | undefined {
  if (!host || /[\s/\\?#@]/u.test(host)) return undefined;
  try {
    const url = new URL(`${secure ? "https:" : "http:"}//${host}`);
    return secure ? url.origin : url.host;
  } catch {
    return undefined;
  }
}

function cookieName(authority: string): string {
  return AUTH_COOKIE_PREFIX + encodeBase64Url(createHash("sha256").update(authority).digest());
}

function encodeCookie(payload: SessionCookiePayload, secret: Buffer): string {
  const body = encodeBase64Url(Buffer.from(JSON.stringify(payload), "utf8"));
  return `v${payload.version}.${body}.${encodeBase64Url(signature(secret, body))}`;
}

function decodeCookie(value: string, secret: Buffer): SessionCookiePayload | undefined {
  const parts = value.split(".");
  const [version, body, encodedSignature] = parts;
  if (
    parts.length !== 3 ||
    version !== `v${COOKIE_VERSION}` ||
    body === undefined ||
    encodedSignature === undefined
  ) {
    return undefined;
  }
  const actualSignature = decodeBase64Url(encodedSignature);
  if (actualSignature === undefined) return undefined;
  const expectedSignature = signature(secret, body);
  if (
    actualSignature.byteLength !== expectedSignature.byteLength ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return undefined;
  }
  const bodyBytes = decodeBase64Url(body);
  if (bodyBytes === undefined) return undefined;
  let decoded: unknown;
  try {
    decoded = JSON.parse(bodyBytes.toString("utf8"));
  } catch {
    return undefined;
  }
  if (
    !isRecord(decoded) ||
    decoded.version !== COOKIE_VERSION ||
    typeof decoded.sessionId !== "string" ||
    decoded.sessionId.length === 0 ||
    typeof decoded.authority !== "string" ||
    typeof decoded.issuedAt !== "number" ||
    !Number.isSafeInteger(decoded.issuedAt) ||
    typeof decoded.expiresAt !== "number" ||
    !Number.isSafeInteger(decoded.expiresAt)
  ) {
    return undefined;
  }
  return {
    version: COOKIE_VERSION,
    sessionId: decoded.sessionId,
    authority: decoded.authority,
    issuedAt: decoded.issuedAt,
    expiresAt: decoded.expiresAt,
  };
}

export function loadSessionSecret(dataDir: string): Buffer {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = join(dataDir, "auth-secret");
  const readSecret = (): Buffer => {
    const raw = readFileSync(file, "utf8").trim();
    const decoded = decodeBase64Url(raw);
    if (decoded === undefined || decoded.byteLength !== SECRET_BYTES) {
      throw new Error(`会话签名密钥 ${file} 无效：应为 32 字节随机数的 base64url 表示`);
    }
    return decoded;
  };
  try {
    return readSecret();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw error;
  }
  const generated = encodeBase64Url(randomBytes(SECRET_BYTES));
  try {
    writeFileSync(file, generated + "\n", { mode: 0o600, flag: "wx" });
    return readSecret();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return readSecret();
    throw error;
  }
}

export class SessionAuth {
  readonly maxAgeMilliseconds: number;
  private readonly secret: Buffer;

  constructor(secret: Buffer, maxAgeDays = REMOTE_SESSION_MAX_AGE_DAYS) {
    this.secret = secret;
    this.maxAgeMilliseconds = maxAgeDays * DAY_MILLISECONDS;
    if (
      !Number.isSafeInteger(this.maxAgeMilliseconds) ||
      !Number.isSafeInteger(Date.now() + this.maxAgeMilliseconds)
    ) {
      throw new Error("会话 Cookie 有效期超出安全时间范围");
    }
  }

  static fromDataDir(dataDir: string, maxAgeDays = REMOTE_SESSION_MAX_AGE_DAYS): SessionAuth {
    return new SessionAuth(loadSessionSecret(dataDir), maxAgeDays);
  }

  authorityForRequest(host: string | undefined, secure: boolean): string | undefined {
    return requestAuthority(host, secure);
  }

  issueCookie(
    authority: string,
    secure: boolean,
    sessionId: string,
    issuedAt = Date.now(),
  ): { cookie: string; issuedAt: number; expiresAt: number } {
    const expiresAt = issuedAt + this.maxAgeMilliseconds;
    const payload: SessionCookiePayload = {
      version: COOKIE_VERSION,
      sessionId,
      authority,
      issuedAt,
      expiresAt,
    };
    const value = encodeCookie(payload, this.secret);
    const maxAgeSeconds = Math.floor(this.maxAgeMilliseconds / 1000);
    const attributes =
      `${cookieName(authority)}=${value}; Max-Age=${String(maxAgeSeconds)}; Path=/; ` +
      `Expires=${new Date(expiresAt).toUTCString()}; HttpOnly; SameSite=Strict`;
    return {
      cookie: secure ? `${attributes}; Secure` : attributes,
      issuedAt,
      expiresAt,
    };
  }

  verifyCookie(
    cookieHeader: string | undefined,
    host: string | undefined,
    secure: boolean,
  ): SessionCookiePayload | undefined {
    const authority = requestAuthority(host, secure);
    if (authority === undefined || cookieHeader === undefined) return undefined;
    const value = cookieValue(cookieHeader, cookieName(authority));
    if (value === undefined) return undefined;
    const payload = decodeCookie(value, this.secret);
    if (payload === undefined || payload.authority !== authority) return undefined;
    const now = Date.now();
    if (
      payload.issuedAt > now ||
      payload.expiresAt <= now ||
      payload.expiresAt <= payload.issuedAt ||
      payload.expiresAt - payload.issuedAt > this.maxAgeMilliseconds
    ) {
      return undefined;
    }
    return payload;
  }
}

export function describeDeviceName(userAgent: string | undefined): string {
  const ua = userAgent ?? "";
  let browser = "";
  if (/Edg\//u.test(ua)) browser = "Edge";
  else if (/OPR\//u.test(ua)) browser = "Opera";
  else if (/(?:Chrome|CriOS)\//u.test(ua)) browser = "Chrome";
  else if (/(?:Firefox|FxiOS)\//u.test(ua)) browser = "Firefox";
  else if (/Safari\//u.test(ua) && /Version\//u.test(ua)) browser = "Safari";
  else if (ua.startsWith("curl/")) browser = "curl";
  else if (/\b(?:node|undici)\b/iu.test(ua)) browser = "Node.js";
  let platform = "";
  if (/Windows NT/u.test(ua)) platform = "Windows";
  else if (/iPhone|iPad|iPod/u.test(ua)) platform = "iOS";
  else if (/Android/u.test(ua)) platform = "Android";
  else if (/Mac OS X|Macintosh/u.test(ua)) platform = "macOS";
  else if (/Linux/u.test(ua)) platform = "Linux";
  if (browser && platform) return `${browser} · ${platform}`;
  return browser || platform;
}

export class RemoteSessionStore {
  private readonly file: string;
  private sessions: RemoteSessionRecord[] = [];
  private lastPersistedAt = 0;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.file = join(dataDir, SESSION_FILE_NAME);
    if (existsSync(this.file)) {
      try {
        const parsed: unknown = JSON.parse(readFileSync(this.file, "utf8"));
        if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.sessions)) {
          throw new Error("格式无效");
        }
        this.sessions = parsed.sessions.map((item) => parseStoredSession(item));
      } catch (error) {
        throw new Error(
          `远程访问会话文件 ${this.file} 无效: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    this.prune(Date.now(), true);
  }

  private persist(): void {
    const tmp = this.file + ".tmp";
    const content: SessionFile = { version: 1, sessions: this.sessions };
    writeFileSync(tmp, JSON.stringify(content, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, this.file);
    this.lastPersistedAt = Date.now();
  }

  private prune(now: number, persist: boolean): void {
    const before = this.sessions.length;
    this.sessions = this.sessions.filter((session) => session.expiresAt > now);
    if (persist && before !== this.sessions.length) this.persist();
  }

  listActive(now = Date.now()): RemoteSessionRecord[] {
    this.prune(now, true);
    return [...this.sessions];
  }

  getActive(id: string, now = Date.now()): RemoteSessionRecord | undefined {
    const session = this.sessions.find((item) => item.id === id);
    if (!session || session.expiresAt <= now) return undefined;
    return session;
  }

  create(record: RemoteSessionRecord): RemoteSessionRecord {
    this.prune(Date.now(), false);
    this.sessions.push(record);
    this.persist();
    return record;
  }

  touch(id: string, now = Date.now()): void {
    const session = this.getActive(id, now);
    if (!session) return;
    session.lastSeenAt = now;
    if (now - this.lastPersistedAt >= SESSION_TOUCH_PERSIST_MS) this.persist();
  }

  renew(id: string, expiresAt: number, now = Date.now()): RemoteSessionRecord | undefined {
    const session = this.getActive(id, now);
    if (!session) return undefined;
    session.expiresAt = expiresAt;
    session.lastSeenAt = now;
    this.persist();
    return session;
  }

  revoke(id: string, now = Date.now()): boolean {
    const session = this.getActive(id, now);
    if (!session) return false;
    this.sessions = this.sessions.filter((item) => item.id !== id);
    this.persist();
    return true;
  }

  flush(): void {
    this.persist();
  }
}

function parseStoredSession(item: unknown): RemoteSessionRecord {
  if (
    !isRecord(item) ||
    typeof item.id !== "string" ||
    item.id.length === 0 ||
    typeof item.name !== "string" ||
    (item.kind !== "link" && item.kind !== "qr") ||
    typeof item.userAgent !== "string" ||
    typeof item.authority !== "string" ||
    typeof item.createdAt !== "number" ||
    !Number.isSafeInteger(item.createdAt) ||
    typeof item.lastSeenAt !== "number" ||
    !Number.isSafeInteger(item.lastSeenAt) ||
    typeof item.expiresAt !== "number" ||
    !Number.isSafeInteger(item.expiresAt)
  ) {
    throw new Error("会话条目无效");
  }
  return {
    id: item.id,
    name: item.name,
    kind: item.kind,
    userAgent: item.userAgent,
    authority: item.authority,
    createdAt: item.createdAt,
    lastSeenAt: item.lastSeenAt,
    expiresAt: item.expiresAt,
  };
}

export function tokenMatches(actual: string, expected: string): boolean {
  const actualBytes = Buffer.from(actual, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  return (
    actualBytes.byteLength === expectedBytes.byteLength &&
    timingSafeEqual(actualBytes, expectedBytes)
  );
}

function isValidAuthorityHostname(hostname: string): boolean {
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    return /^\[[0-9a-f:.]+\]$/u.test(hostname);
  }
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/u.test(hostname);
}

function parseAuthority(authority: string, scheme: "http:" | "https:" = "http:"): URL | undefined {
  if (!authority || /[\s/\\?#@]/u.test(authority)) return undefined;
  try {
    const url = new URL(`${scheme}//${authority}`);
    if (
      url.pathname !== "/" ||
      url.search !== "" ||
      url.hash !== "" ||
      url.username !== "" ||
      url.password !== "" ||
      !isValidAuthorityHostname(url.hostname)
    ) {
      return undefined;
    }
    return url;
  } catch {
    return undefined;
  }
}

function canonicalAuthority(entry: string, entryUrl: URL): string {
  const port =
    entryUrl.port !== ""
      ? entryUrl.port
      : new URL(`${entryUrl.protocol === "http:" ? "https:" : "http:"}//${entry}`).port;
  return port === "" ? entryUrl.hostname : `${entryUrl.hostname}:${port}`;
}

export function assertValidTrustedHost(entry: string): void {
  const entryUrl = parseAuthority(entry, "http:");
  let canonical: string | undefined;
  if (entryUrl !== undefined) {
    try {
      canonical = canonicalAuthority(entry, entryUrl);
    } catch {
      canonical = undefined;
    }
  }
  if (entryUrl !== undefined && canonical === entry.toLowerCase()) return;
  throw new Error(
    `--trusted-host 条目 ${JSON.stringify(entry)} 无效：应为裸 host 或 host:port（不要带路径、协议或凭据）`,
  );
}

export function validateTrustedHosts(entries: string[]): void {
  for (const entry of entries) assertValidTrustedHost(entry);
}

export function isLoopbackHostname(hostname: string): boolean {
  if (hostname === "localhost" || hostname === "[::1]") return true;
  const parts = hostname.split(".");
  return (
    parts.length === 4 &&
    parts[0] === "127" &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
  );
}

function isBindAddressAuthority(hostUrl: URL, bindHost: string | undefined): boolean {
  if (bindHost === undefined) return false;
  const zoneAt = bindHost.indexOf("%");
  const address = zoneAt === -1 ? bindHost : bindHost.slice(0, zoneAt);
  const bindUrl = parseAuthority(address.includes(":") ? `[${address}]` : address);
  return bindUrl !== undefined && bindUrl.hostname === hostUrl.hostname;
}

function isTrustedAuthority(
  hostUrl: URL,
  trustedHosts: string[],
  protocol: "http:" | "https:",
): boolean {
  return trustedHosts.some((entry) => {
    const entryUrl = parseAuthority(entry, protocol);
    if (entryUrl === undefined) return false;
    const explicitPort = canonicalAuthority(entry, entryUrl) !== entryUrl.hostname;
    return explicitPort
      ? entryUrl.host === hostUrl.host
      : entryUrl.hostname === hostUrl.hostname;
  });
}

export function isTrustedBrowserRequest(
  request: BrowserTrustRequest,
  options: BrowserTrustOptions,
): boolean {
  const protocol = options.secure ? "https:" : "http:";
  if (request.host === undefined) return false;
  const hostUrl = parseAuthority(request.host, protocol);
  if (hostUrl === undefined) return false;
  if (
    !isLoopbackHostname(hostUrl.hostname) &&
    !isTrustedAuthority(hostUrl, options.trustedHosts, protocol) &&
    !isBindAddressAuthority(hostUrl, options.bindHost)
  ) {
    return false;
  }
  if (request.secFetchSite === "cross-site") return false;
  if (request.origin === undefined) return true;
  let originUrl: URL;
  try {
    originUrl = new URL(request.origin);
  } catch {
    return false;
  }
  if (
    (originUrl.protocol !== "https:" && originUrl.protocol !== "http:") ||
    originUrl.pathname !== "/" ||
    originUrl.search !== "" ||
    originUrl.hash !== "" ||
    originUrl.username !== "" ||
    originUrl.password !== ""
  ) {
    return false;
  }
  const hostForOrigin = parseAuthority(request.host, originUrl.protocol);
  return hostForOrigin !== undefined && originUrl.host === hostForOrigin.host;
}

export function validatePublicUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`无效的 --public-url: ${raw}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("--public-url 必须是 http:// 或 https:// 地址");
  }
  if (url.username !== "" || url.password !== "") {
    throw new Error("--public-url 不能包含凭据");
  }
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") {
    throw new Error("--public-url 仅支持站点根路径（不支持路径前缀、查询参数或片段）");
  }
  url.pathname = "/";
  return url.href;
}

export function loadTlsMaterial(certFile?: string, keyFile?: string): TlsMaterial | undefined {
  if (!certFile && !keyFile) return undefined;
  if (!certFile || !keyFile) {
    throw new Error("--tls-cert 与 --tls-key 必须同时提供");
  }
  const read = (label: string, file: string): Buffer => {
    try {
      const contents = readFileSync(file);
      if (contents.byteLength === 0) throw new Error("文件为空");
      return contents;
    } catch (error) {
      throw new Error(
        `无法读取 ${label} 文件 ${file}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  const cert = read("--tls-cert", certFile);
  const key = read("--tls-key", keyFile);
  try {
    createSecureContext({ cert, key });
  } catch (error) {
    throw new Error(
      `TLS 证书或私钥无效: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return { cert, key };
}

export class RemoteAccessService {
  private readonly auth: SessionAuth;
  private readonly store: RemoteSessionStore;
  private readonly token: string;
  private readonly publicUrl?: string;
  private readonly trustedHosts: string[];
  private readonly bindHost: string;
  private readonly secure: boolean;
  private localUrl: string;
  private readonly invites = new Map<string, InviteRecord>();

  constructor(options: RemoteAccessOptions) {
    this.auth = SessionAuth.fromDataDir(options.dataDir, options.maxAgeDays);
    this.store = new RemoteSessionStore(options.dataDir);
    this.token = options.token;
    this.publicUrl = options.publicUrl;
    this.localUrl = options.localUrl ?? "";
    this.trustedHosts = options.trustedHosts;
    this.bindHost = options.bindHost;
    this.secure = options.secure;
  }

  setLocalUrl(url: string): void {
    this.localUrl = url.endsWith("/") ? url : url + "/";
  }

  authenticateCookie(
    cookieHeader: string | undefined,
    host: string | undefined,
  ): RemoteSessionRecord | undefined {
    const payload = this.auth.verifyCookie(cookieHeader, host, this.secure);
    if (payload === undefined) return undefined;
    const session = this.store.getActive(payload.sessionId);
    if (session === undefined || session.authority !== payload.authority) return undefined;
    this.store.touch(session.id);
    return session;
  }

  exchangeRootToken(
    host: string | undefined,
    userAgent: string | undefined,
    cookieHeader: string | undefined,
    tokenValid: boolean,
    now = Date.now(),
  ): { cookie?: string } | undefined {
    const authority = this.auth.authorityForRequest(host, this.secure);
    if (authority === undefined) return undefined;
    const existing = this.authenticateCookie(cookieHeader, host);
    if (!tokenValid) return existing ? {} : undefined;
    if (existing !== undefined) {
      const issued = this.auth.issueCookie(authority, this.secure, existing.id, now);
      const renewed = this.store.renew(existing.id, issued.expiresAt, now);
      if (renewed !== undefined) return { cookie: issued.cookie };
    }
    const id = randomBytes(16).toString("hex");
    const issued = this.auth.issueCookie(authority, this.secure, id, now);
    this.store.create({
      id,
      name: describeDeviceName(userAgent),
      kind: "link",
      userAgent: userAgent ?? "",
      authority,
      createdAt: issued.issuedAt,
      lastSeenAt: issued.issuedAt,
      expiresAt: issued.expiresAt,
    });
    return { cookie: issued.cookie };
  }

  describeDeployment(): RemoteAccessDeploymentView {
    const url = this.publicUrl ?? this.localUrl;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return {
        url: url || "/",
        availability: "untrusted-host",
        loginUrlAllowed: false,
        http: !this.secure,
      };
    }
    const trusted = isTrustedBrowserRequest(
      { host: parsed.host },
      { trustedHosts: this.trustedHosts, bindHost: this.bindHost, secure: this.secure },
    );
    const availability: RemoteAccessAvailability = !trusted
      ? "untrusted-host"
      : isLoopbackHostname(parsed.hostname)
        ? "unreachable-host"
        : "available";
    return {
      url: parsed.href.endsWith("/") ? parsed.href : parsed.href + "/",
      availability,
      loginUrlAllowed: trusted,
      http: parsed.protocol === "http:",
    };
  }

  loginUrl(): string | undefined {
    const deployment = this.describeDeployment();
    if (!deployment.loginUrlAllowed) return undefined;
    const url = new URL(deployment.url);
    url.searchParams.set("token", this.token);
    return url.href;
  }

  listSessions(
    currentSessionId: string | undefined,
    isOnline: (sessionId: string) => boolean,
    now = Date.now(),
  ): RemoteAccessSessionView[] {
    const sessions = this.store.listActive(now);
    sessions.sort(
      (left, right) =>
        Number(right.id === currentSessionId) - Number(left.id === currentSessionId) ||
        right.createdAt - left.createdAt,
    );
    return sessions.map((session) => ({
      id: session.id,
      name: session.name,
      kind: session.kind,
      createdAt: new Date(session.createdAt).toISOString(),
      lastSeenAt: new Date(session.lastSeenAt).toISOString(),
      expiresAt: new Date(session.expiresAt).toISOString(),
      online: isOnline(session.id),
      current: session.id === currentSessionId,
    }));
  }

  revokeSession(id: string, now = Date.now()): boolean {
    return this.store.revoke(id, now);
  }

  createInvite(now = Date.now()): RemoteAccessInviteView {
    const deployment = this.describeDeployment();
    if (deployment.availability !== "available") {
      throw new RemoteAccessError("unavailable", 409, "当前访问地址不可用于跨设备登录");
    }
    for (const invite of this.invites.values()) {
      if (invite.status === "pending") invite.status = "replaced";
    }
    const code = randomBytes(32).toString("base64url");
    const id = randomBytes(12).toString("hex");
    const expiresAt = now + REMOTE_INVITE_TTL_MS;
    this.invites.set(id, {
      id,
      codeHash: sha256Hex(code),
      createdAt: now,
      expiresAt,
      status: "pending",
    });
    this.pruneInvites(now);
    return {
      id,
      url: `${deployment.url}login#code=${encodeURIComponent(code)}`,
      lifetimeMs: REMOTE_INVITE_TTL_MS,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  inviteStatus(id: string, now = Date.now()): RemoteAccessInviteStatusView {
    const invite = this.invites.get(id);
    if (invite === undefined) throw new RemoteAccessError("not_found", 404, "邀请不存在");
    this.refreshInvite(invite, now);
    return this.inviteStatusView(invite, now);
  }

  cancelInvite(id: string, now = Date.now()): RemoteAccessInviteStatusView {
    const invite = this.invites.get(id);
    if (invite === undefined) throw new RemoteAccessError("not_found", 404, "邀请不存在");
    this.refreshInvite(invite, now);
    if (invite.status === "pending") invite.status = "cancelled";
    return this.inviteStatusView(invite, now);
  }

  exchangeInvite(
    code: string,
    request: { host: string | undefined; userAgent: string | undefined },
    now = Date.now(),
  ): { cookie: string; sessionId: string } {
    const codeHash = sha256Hex(code);
    let invite: InviteRecord | undefined;
    for (const candidate of this.invites.values()) {
      if (candidate.codeHash === codeHash) {
        invite = candidate;
        break;
      }
    }
    if (invite === undefined) throw new RemoteAccessError("invalid_invite", 401, "登录链接无效");
    this.refreshInvite(invite, now);
    if (invite.status !== "pending") {
      throw inviteStatusError(invite.status);
    }
    const authority = this.auth.authorityForRequest(request.host, this.secure);
    if (authority === undefined) {
      throw new RemoteAccessError("invalid_invite", 401, "登录链接无效");
    }
    invite.status = "used";
    const id = randomBytes(16).toString("hex");
    const issued = this.auth.issueCookie(authority, this.secure, id, now);
    this.store.create({
      id,
      name: describeDeviceName(request.userAgent),
      kind: "qr",
      userAgent: request.userAgent ?? "",
      authority,
      createdAt: issued.issuedAt,
      lastSeenAt: issued.issuedAt,
      expiresAt: issued.expiresAt,
    });
    return { cookie: issued.cookie, sessionId: id };
  }

  flush(): void {
    this.store.flush();
  }

  private refreshInvite(invite: InviteRecord, now: number): void {
    if (invite.status === "pending" && invite.expiresAt <= now) {
      invite.status = "expired";
    }
  }

  private inviteStatusView(invite: InviteRecord, now: number): RemoteAccessInviteStatusView {
    const remainingSeconds =
      invite.status === "pending"
        ? Math.max(0, Math.ceil((invite.expiresAt - now) / 1000))
        : 0;
    return { id: invite.id, status: invite.status, remainingSeconds };
  }

  private pruneInvites(now: number): void {
    for (const [id, invite] of this.invites) {
      if (invite.status !== "pending" && now - invite.createdAt > INVITE_RETAIN_MS) {
        this.invites.delete(id);
      }
    }
  }
}

function inviteStatusError(
  status: "used" | "expired" | "cancelled" | "replaced",
): RemoteAccessError {
  switch (status) {
    case "expired":
      return new RemoteAccessError("expired_invite", 410, "登录链接已过期");
    case "used":
      return new RemoteAccessError("used_invite", 410, "登录链接已使用");
    case "cancelled":
      return new RemoteAccessError("cancelled_invite", 410, "登录链接已取消");
    case "replaced":
      return new RemoteAccessError("replaced_invite", 410, "登录链接已被替换");
  }
}
