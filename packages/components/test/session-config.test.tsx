import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  AcpSessionConfigHeader,
  type SessionConfigOptionView,
  type SessionModeView,
} from "../src/components/acp/session-config";

const modeConfig: SessionConfigOptionView = {
  id: "mode",
  name: "Mode",
  type: "select",
  currentValue: "auto",
  options: [
    { value: "default", name: "Workspace Edit" },
    { value: "plan", name: "Plan" },
    { value: "auto", name: "Auto" },
  ],
};

const legacyModes: SessionModeView = {
  currentModeId: "plan",
  availableModes: [
    { id: "default", name: "Legacy Default" },
    { id: "plan", name: "Legacy Plan" },
  ],
};

const handlers = {
  onConfigChange: vi.fn(),
  onModeChange: vi.fn(),
};

function triggers(container: HTMLElement) {
  return container.querySelectorAll('[data-slot="select-trigger"]');
}

describe("AcpSessionConfigHeader", () => {
  it("renders only configOptions when both configOptions and modes exist", () => {
    const { container } = render(
      <AcpSessionConfigHeader
        configOptions={[modeConfig]}
        modes={legacyModes}
        {...handlers}
      />,
    );
    const items = triggers(container);
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Auto");
    expect(
      container.querySelector('[data-slot="acp-session-config"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-slot="acp-session-mode"]'),
    ).toBeNull();
  });

  it("renders the legacy mode selector when only modes exist", () => {
    const { container } = render(
      <AcpSessionConfigHeader
        configOptions={undefined}
        modes={legacyModes}
        {...handlers}
      />,
    );
    const items = triggers(container);
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Legacy Plan");
    expect(
      container.querySelector('[data-slot="acp-session-mode"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-slot="acp-session-config"]'),
    ).toBeNull();
  });

  it("renders configOptions when only configOptions exist", () => {
    const { container } = render(
      <AcpSessionConfigHeader
        configOptions={[modeConfig]}
        modes={undefined}
        {...handlers}
      />,
    );
    const items = triggers(container);
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Auto");
    expect(
      container.querySelector('[data-slot="acp-session-config"]'),
    ).not.toBeNull();
  });

  it("renders nothing when neither configOptions nor modes exist", () => {
    const { container } = render(
      <AcpSessionConfigHeader
        configOptions={undefined}
        modes={undefined}
        {...handlers}
      />,
    );
    expect(triggers(container)).toHaveLength(0);
  });

  it("syncs the displayed value when configOptions change", () => {
    const { container, rerender } = render(
      <AcpSessionConfigHeader
        configOptions={[modeConfig]}
        modes={legacyModes}
        {...handlers}
      />,
    );
    expect(triggers(container)[0]).toHaveTextContent("Auto");

    rerender(
      <AcpSessionConfigHeader
        configOptions={[{ ...modeConfig, currentValue: "plan" }]}
        modes={legacyModes}
        {...handlers}
      />,
    );
    expect(triggers(container)[0]).toHaveTextContent("Plan");
  });

  it("syncs the displayed value when legacy modes change", () => {
    const { container, rerender } = render(
      <AcpSessionConfigHeader
        configOptions={undefined}
        modes={legacyModes}
        {...handlers}
      />,
    );
    expect(triggers(container)[0]).toHaveTextContent("Legacy Plan");

    rerender(
      <AcpSessionConfigHeader
        configOptions={undefined}
        modes={{ ...legacyModes, currentModeId: "default" }}
        {...handlers}
      />,
    );
    expect(triggers(container)[0]).toHaveTextContent("Legacy Default");
  });

  it("invokes callbacks when selecting legacy modes and config options", async () => {
    const onModeChange = vi.fn();
    const onConfigChange = vi.fn();
    const { container, unmount } = render(
      <AcpSessionConfigHeader
        configOptions={undefined}
        modes={legacyModes}
        onConfigChange={onConfigChange}
        onModeChange={onModeChange}
      />,
    );
    fireEvent.click(triggers(container)[0]!);
    const legacyOption = await screen.findByRole("option", { name: "Legacy Default" });
    fireEvent.click(legacyOption);
    expect(onModeChange).toHaveBeenCalledWith("default");
    unmount();

    const second = render(
      <AcpSessionConfigHeader
        configOptions={[modeConfig]}
        modes={legacyModes}
        onConfigChange={onConfigChange}
        onModeChange={onModeChange}
      />,
    );
    fireEvent.click(triggers(second.container)[0]!);
    const configOption = await screen.findByRole("option", { name: "Plan" });
    fireEvent.click(configOption);
    expect(onConfigChange).toHaveBeenCalledWith("mode", "plan");
  });
});
