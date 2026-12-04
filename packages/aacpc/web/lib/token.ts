const KEY = "aacpc.token";

/** Capture ?token= from the URL once, then keep it out of the address bar. */
export function initToken(): string | null {
  const url = new URL(window.location.href);
  const fromUrl = url.searchParams.get("token");
  if (fromUrl) {
    window.localStorage.setItem(KEY, fromUrl);
    url.searchParams.delete("token");
    window.history.replaceState({}, "", url.toString());
  }
  return window.localStorage.getItem(KEY);
}

export function getToken(): string | null {
  return window.localStorage.getItem(KEY);
}

export function clearToken(): void {
  window.localStorage.removeItem(KEY);
}
