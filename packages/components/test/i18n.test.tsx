import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AcpAgentCard } from "../src/components/acp/agent-card";
import { I18nProvider, resolveLocale, useI18n, type Locale } from "../src/i18n";

const agent = {
  id: "demo",
  name: "Demo",
  description: "",
  command: "demo",
  args: [],
  detected: true,
  sessions: 2,
};

function renderCard(locale: Locale | null) {
  const handlers = {
    onNewSession: vi.fn(),
    onTest: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onKill: vi.fn(),
  };
  const card = (
    <AcpAgentCard agent={agent} testing={false} killing={false} {...handlers} />
  );
  return render(
    locale ? <I18nProvider locale={locale}>{card}</I18nProvider> : card,
  );
}

function DirectionProbe() {
  const { locale, direction } = useI18n();
  return <span>{locale + ":" + direction}</span>;
}

describe("i18n", () => {
  it("resolves explicit and browser language preferences for six locales", () => {
    expect(resolveLocale("en", ["zh-CN"])).toBe("en");
    expect(resolveLocale("zh", ["en-US"])).toBe("zh");
    expect(resolveLocale("auto", ["zh-CN", "en-US"])).toBe("zh");
    expect(resolveLocale("auto", ["en-US", "zh-CN"])).toBe("en");
    expect(resolveLocale("auto", ["ar-EG"])).toBe("ar");
    expect(resolveLocale("auto", ["fr-CA", "en"])).toBe("fr");
    expect(resolveLocale("auto", ["ru-RU"])).toBe("ru");
    expect(resolveLocale("auto", ["es-419"])).toBe("es");
    expect(resolveLocale("auto", ["de-DE"])).toBe("en");
    expect(resolveLocale("auto", [])).toBe("en");
  });

  it("exposes rtl direction for Arabic and ltr for other locales", () => {
    const { unmount } = render(
      <I18nProvider locale="ar">
        <DirectionProbe />
      </I18nProvider>,
    );
    expect(screen.getByText("ar:rtl")).toBeInTheDocument();
    unmount();
    render(
      <I18nProvider locale="fr">
        <DirectionProbe />
      </I18nProvider>,
    );
    expect(screen.getByText("fr:ltr")).toBeInTheDocument();
  });

  it("keeps Chinese as the default without a provider", () => {
    renderCard(null);
    expect(screen.getByRole("button", { name: /新建会话/ })).toBeInTheDocument();
    expect(screen.getByText("已安装")).toBeInTheDocument();
    expect(screen.getByText("2 个会话")).toBeInTheDocument();
  });

  it("renders English under an en provider", () => {
    renderCard("en");
    expect(screen.getByRole("button", { name: /New session/ })).toBeInTheDocument();
    expect(screen.getByText("Installed")).toBeInTheDocument();
    expect(screen.getByText("Sessions: 2")).toBeInTheDocument();
    expect(screen.getByText("Custom agent")).toBeInTheDocument();
  });

  it("renders Arabic under an ar provider", () => {
    renderCard("ar");
    expect(screen.getByRole("button", { name: /جلسة جديدة/ })).toBeInTheDocument();
    expect(screen.getByText("مثبّت")).toBeInTheDocument();
    expect(screen.getByText("الجلسات: 2")).toBeInTheDocument();
    expect(screen.getByText("وكيل مخصص")).toBeInTheDocument();
  });
});
