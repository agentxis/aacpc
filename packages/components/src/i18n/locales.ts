export type Locale = "ar" | "zh" | "en" | "fr" | "ru" | "es";
export type Direction = "ltr" | "rtl";
export type LanguagePreference = "auto" | Locale;

export interface LocaleMeta {
  code: Locale;
  nativeName: string;
  intlLocale: string;
  direction: Direction;
}

/** 联合国官方六种语言：阿拉伯语、中文、英语、法语、俄语、西班牙语。 */
export const SUPPORTED_LOCALES: readonly Locale[] = ["ar", "zh", "en", "fr", "ru", "es"];

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  ar: { code: "ar", nativeName: "العربية", intlLocale: "ar", direction: "rtl" },
  zh: { code: "zh", nativeName: "简体中文", intlLocale: "zh-CN", direction: "ltr" },
  en: { code: "en", nativeName: "English", intlLocale: "en", direction: "ltr" },
  fr: { code: "fr", nativeName: "Français", intlLocale: "fr", direction: "ltr" },
  ru: { code: "ru", nativeName: "Русский", intlLocale: "ru", direction: "ltr" },
  es: { code: "es", nativeName: "Español", intlLocale: "es", direction: "ltr" },
};

export function isLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function directionForLocale(locale: Locale): Direction {
  return LOCALE_META[locale].direction;
}

export function intlLocaleFor(locale: Locale): string {
  return LOCALE_META[locale].intlLocale;
}

/**
 * 解析界面语言：显式支持的语言优先；auto 按浏览器首选语言匹配（如 zh-CN → zh、fr-CA → fr），
 * 不支持的语言回退英文。
 */
export function resolveLocale(
  preference?: string,
  languages?: readonly string[],
): Locale {
  if (preference && isLocale(preference)) return preference;
  const candidates =
    languages ??
    (typeof navigator !== "undefined"
      ? (navigator.languages?.length ? navigator.languages : [navigator.language])
      : []);
  for (const candidate of candidates) {
    if (!candidate) continue;
    const base = candidate.toLowerCase().replace(/_/g, "-").split("-")[0];
    if (base && isLocale(base)) return base;
  }
  return "en";
}
