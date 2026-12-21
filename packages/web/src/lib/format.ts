import { currentLocale, intlLocaleFor, translate, type Locale } from "@aacpc/components";

export function relativeTime(iso: string, locale: Locale = currentLocale()): string {
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return "";
  const diff = Date.now() - time;
  if (diff < 60_000) return translate("common.justNow");
  const intlLocale = intlLocaleFor(locale);
  const relative = new Intl.RelativeTimeFormat(intlLocale, { numeric: "auto" });
  if (diff < 3_600_000) return relative.format(-Math.floor(diff / 60_000), "minute");
  if (diff < 86_400_000) return relative.format(-Math.floor(diff / 3_600_000), "hour");
  if (diff < 7 * 86_400_000) return relative.format(-Math.floor(diff / 86_400_000), "day");
  return new Date(time).toLocaleDateString(intlLocale);
}

export function truncate(text: string, max = 80): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max)}…` : oneLine;
}

export function basename(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}