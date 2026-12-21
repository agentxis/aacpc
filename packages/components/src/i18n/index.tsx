import { createContext, useContext, useMemo, type ReactNode } from "react";

import { acpMessages, type Locale } from "./messages";

export type { Locale } from "./messages";
export type LanguagePreference = "auto" | Locale;
export type MessageCatalog = Record<string, string>;
export type Translate = (key: string, vars?: Record<string, string | number>) => string;

export interface I18nValue {
  locale: Locale;
  t: Translate;
}

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

function makeTranslator(catalog: MessageCatalog, fallback: MessageCatalog): Translate {
  return (key, vars) => interpolate(catalog[key] ?? fallback[key] ?? key, vars);
}

let activeLocale: Locale = "zh";
let activeTranslator = makeTranslator(acpMessages.zh, acpMessages.zh);

const I18nContext = createContext<I18nValue>({
  locale: "zh",
  t: makeTranslator(acpMessages.zh, acpMessages.zh),
});

export interface I18nProviderProps {
  locale: Locale;
  messages?: Partial<Record<Locale, MessageCatalog>>;
  children: ReactNode;
}

/**
 * 解析界面语言：显式的 zh/en 优先；auto 按浏览器首选语言判断（zh* → zh，其余 → en），
 * 无法判断时回退中文。
 */
export function resolveLocale(
  preference?: string,
  languages?: readonly string[],
): Locale {
  if (preference === "zh" || preference === "en") return preference;
  const candidates =
    languages ??
    (typeof navigator !== "undefined"
      ? (navigator.languages?.length ? navigator.languages : [navigator.language])
      : []);
  const first = candidates.find((item) => Boolean(item));
  if (!first) return "zh";
  return first.toLowerCase().startsWith("zh") ? "zh" : "en";
}

/** 合并组件内建词典与业务词典；业务词典优先，缺少的 key 回退中文。 */
export function I18nProvider({ locale, messages, children }: I18nProviderProps) {
  const value = useMemo<I18nValue>(() => {
    const catalog = { ...acpMessages[locale], ...messages?.[locale] };
    const fallback = { ...acpMessages.zh, ...messages?.zh };
    const t = makeTranslator(catalog, fallback);
    activeLocale = locale;
    activeTranslator = t;
    return { locale, t };
  }, [locale, messages]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}

/** 给非 React 模块（API 错误、时间线归一化等）使用的当前语言翻译。 */
export function translate(key: string, vars?: Record<string, string | number>): string {
  return activeTranslator(key, vars);
}

export function currentLocale(): Locale {
  return activeLocale;
}
