import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, type ReactNode } from "react";

import { I18nProvider, resolveLocale } from "@aacpc/components";

import { api } from "@/lib/api";
import { webMessages } from "./messages";

/**
 * 读取服务端配置中的语言偏好并解析为具体 Locale；bootstrap 失效后自动更新，
 * 同时同步 <html lang>。
 */
export function WebI18nProvider({ children }: { children: ReactNode }) {
  const bootstrap = useQuery({
    queryKey: ["bootstrap"],
    queryFn: api.bootstrap,
    retry: false,
  });
  const language = bootstrap.data?.config.language ?? "auto";
  const locale = useMemo(() => resolveLocale(language), [language]);

  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  }, [locale]);

  return (
    <I18nProvider locale={locale} messages={webMessages}>
      {children}
    </I18nProvider>
  );
}
