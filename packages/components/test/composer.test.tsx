import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AcpComposer } from "../src/components/acp/composer";

describe("AcpComposer", () => {
  it("sends on Enter and exposes stop while prompting", () => {
    const onSend = vi.fn();
    const { rerender, container } = render(
      <AcpComposer value="hello" onChange={() => undefined} onSend={onSend} onStop={() => undefined} prompting={false} />,
    );
    expect(container.textContent).not.toMatch(/\bACP\b/);
    const textarea = screen.getByPlaceholderText(/输入任务/);
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(onSend).toHaveBeenCalled();

    const onStop = vi.fn();
    rerender(
      <AcpComposer value="hello" onChange={() => undefined} onSend={onSend} onStop={onStop} prompting />,
    );
    fireEvent.click(screen.getByRole("button", { name: "停止" }));
    expect(onStop).toHaveBeenCalled();
  });
});
