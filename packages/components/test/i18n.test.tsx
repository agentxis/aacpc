import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AcpAgentCard } from "../src/components/acp/agent-card";
import { I18nProvider, resolveLocale } from "../src/i18n";

const agent = {
  id: "demo",
  name: "Demo",
  description: "",
  command: "demo",
  args: [],
  detected: true,
  sessions: 2,
};

function renderCard(english: boolean) {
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
    english ? (
      <I18nProvider locale="en">{card}</I18nProvider>
    ) : (
      card
    ),
  );
}

describe("i18n", () => {
  it("resolves explicit and browser language preferences", () => {
    expect(resolveLocale("en", ["zh-CN"])).toBe("en");
    expect(resolveLocale("zh", ["en-US"])).toBe("zh");
    expect(resolveLocale("auto", ["zh-CN", "en-US"])).toBe("zh");
    expect(resolveLocale("auto", ["en-US", "zh-CN"])).toBe("en");
    expect(resolveLocale("auto", [])).toBe("zh");
  });

  it("keeps Chinese as the default without a provider", () => {
    renderCard(false);
    expect(screen.getByRole("button", { name: /新建会话/ })).toBeInTheDocument();
    expect(screen.getByText("已安装")).toBeInTheDocument();
    expect(screen.getByText("2 个会话")).toBeInTheDocument();
  });

  it("renders English under an en provider", () => {
    renderCard(true);
    expect(screen.getByRole("button", { name: /New session/ })).toBeInTheDocument();
    expect(screen.getByText("Installed")).toBeInTheDocument();
    expect(screen.getByText("Sessions: 2")).toBeInTheDocument();
    expect(screen.getByText("Custom agent")).toBeInTheDocument();
  });
});
