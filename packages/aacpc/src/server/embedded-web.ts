declare const __AACPC_EMBEDDED_WEB__: Record<string, string> | null | undefined;

export function embeddedWebAssets(): Map<string, Buffer> | null {
  const raw = typeof __AACPC_EMBEDDED_WEB__ === "undefined" ? null : __AACPC_EMBEDDED_WEB__;
  if (!raw) return null;
  const assets = new Map<string, Buffer>();
  for (const [name, encoded] of Object.entries(raw)) {
    assets.set(name, Buffer.from(encoded, "base64"));
  }
  return assets;
}

export function contentTypeFor(file: string): string {
  const lower = file.toLowerCase();
  if (lower.endsWith(".html")) return "text/html; charset=utf-8";
  if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript; charset=utf-8";
  if (lower.endsWith(".css")) return "text/css; charset=utf-8";
  if (lower.endsWith(".json")) return "application/json; charset=utf-8";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".ico")) return "image/x-icon";
  if (lower.endsWith(".woff2")) return "font/woff2";
  if (lower.endsWith(".woff")) return "font/woff";
  if (lower.endsWith(".map")) return "application/json; charset=utf-8";
  if (lower.endsWith(".txt")) return "text/plain; charset=utf-8";
  return "application/octet-stream";
}
