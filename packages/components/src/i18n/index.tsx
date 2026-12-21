import { createContext, useContext, useMemo, type ReactNode } from "react";

import { LOCALE_META, type Direction, type Locale } from "./locales";
import { acpMessages } from "./messages";

export {
  LOCALE_META,
  SUPPORTED_LOCALES,
  directionForLocale,
  intlLocaleFor,
  isLocale,
  resolveLocale,
  type Direction,
  type LanguagePreference,
  type Locale,
  type LocaleMeta,
} from "./locales";

export type MessageCatalog = Record<string, string>;
export type Translate = (key: string, vars?: Record<string, string | number>) => string;

export interface I18nValue {
  locale: Locale;
  direction: Direction;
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
  direction: "ltr",
  t: makeTranslator(acpMessages.zh, acpMessages.zh),
});

export interface I18nProviderProps {
  locale: Locale;
  messages?: Partial<Record<Locale, MessageCatalog>>;
  children: ReactNode;
}

/** 合并组件内建词典与业务词典；业务词典优先，缺少的 key 回退中文。 */
export function I18nProvider({ locale, messages, children }: I18nProviderProps) {
  const value = useMemo<I18nValue>(() => {
    const catalog = { ...acpMessages[locale], ...messages?.[locale] };
    const fallback = { ...acpMessages.zh, ...messages?.zh };
    const t = makeTranslator(catalog, fallback);
    activeLocale = locale;
    activeTranslator = t;
    return { locale, direction: LOCALE_META[locale].direction, t };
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