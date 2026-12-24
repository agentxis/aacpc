import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AcpMarkdown } from "../src/components/acp/markdown";

const originalClipboard = Object.getOwnPropertyDescriptor(
  navigator,
  "clipboard",
);
const originalExecCommand = Object.getOwnPropertyDescriptor(
  document,
  "execCommand",
);
const originalCreateObjectURL = Object.getOwnPropertyDescriptor(
  URL,
  "createObjectURL",
);
const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(
  URL,
  "revokeObjectURL",
);

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value });
}

function setExecCommand(value: unknown) {
  Object.defineProperty(document, "execCommand", { configurable: true, value });
}

function setUrlMethod(
  name: "createObjectURL" | "revokeObjectURL",
  value: unknown,
) {
  Object.defineProperty(URL, name, { configurable: true, value });
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (originalClipboard) {
    Object.defineProperty(navigator, "clipboard", originalClipboard);
  } else {
    delete (navigator as unknown as { clipboard?: unknown }).clipboard;
  }
  if (originalExecCommand) {
    Object.defineProperty(document, "execCommand", originalExecCommand);
  } else {
    delete (document as unknown as { execCommand?: unknown }).execCommand;
  }
  if (originalCreateObjectURL) {
    Object.defineProperty(URL, "createObjectURL", originalCreateObjectURL);
  } else {
    delete (URL as unknown as { createObjectURL?: unknown }).createObjectURL;
  }
  if (originalRevokeObjectURL) {
    Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectURL);
  } else {
    delete (URL as unknown as { revokeObjectURL?: unknown }).revokeObjectURL;
  }
});

const markdown = "```ts\nconst value = 1;\n```";

describe("AcpMarkdown code block actions", () => {
  it("falls back to execCommand when copying without the Clipboard API", async () => {
    setClipboard(undefined);
    const execCommand = vi.fn().mockReturnValue(true);
    setExecCommand(execCommand);
    const { container } = render(<AcpMarkdown>{markdown}</AcpMarkdown>);

    const copyButton = container.querySelector(
      '[data-streamdown="code-block-copy-button"]',
    );
    expect(copyButton).not.toBeNull();
    expect(copyButton).toHaveAttribute("aria-label", "复制代码");
    fireEvent.click(copyButton!);

    await waitFor(() => expect(execCommand).toHaveBeenCalledWith("copy"));
    expect(await screen.findByRole("status")).toHaveTextContent("已复制");
  });

  it("delays revoking the download object URL", () => {
    const createObjectURL = vi.fn().mockReturnValue("blob:test");
    const revokeObjectURL = vi.fn();
    setUrlMethod("createObjectURL", createObjectURL);
    setUrlMethod("revokeObjectURL", revokeObjectURL);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    const { container } = render(<AcpMarkdown>{markdown}</AcpMarkdown>);
    vi.useFakeTimers();

    const downloadButton = container.querySelector(
      '[data-streamdown="code-block-download-button"]',
    );
    expect(downloadButton).not.toBeNull();
    expect(downloadButton).toHaveAttribute("aria-label", "下载代码");
    fireEvent.click(downloadButton!);

    expect(createObjectURL).toHaveBeenCalled();
    expect(clickSpy).toHaveBeenCalled();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });

  it("shows copy and download failures", async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("denied")) });
    setExecCommand(vi.fn().mockReturnValue(false));
    setUrlMethod(
      "createObjectURL",
      vi.fn(() => {
        throw new Error("blob failed");
      }),
    );
    setUrlMethod("revokeObjectURL", vi.fn());
    const { container } = render(<AcpMarkdown>{markdown}</AcpMarkdown>);

    fireEvent.click(
      container.querySelector('[data-streamdown="code-block-copy-button"]')!,
    );
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("复制失败"),
    );

    fireEvent.click(
      container.querySelector(
        '[data-streamdown="code-block-download-button"]',
      )!,
    );
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("下载失败"),
    );
  });
});
