import { afterEach, describe, expect, it, vi } from "vitest";

import { copyText } from "../src/lib/clipboard";

const originalClipboard = Object.getOwnPropertyDescriptor(
  navigator,
  "clipboard",
);
const originalExecCommand = Object.getOwnPropertyDescriptor(
  document,
  "execCommand",
);

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value });
}

function setExecCommand(value: unknown) {
  Object.defineProperty(document, "execCommand", { configurable: true, value });
}

afterEach(() => {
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
});

describe("copyText", () => {
  it("uses the Clipboard API when available", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    const execCommand = vi.fn().mockReturnValue(true);
    setExecCommand(execCommand);

    await expect(copyText("hello")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("hello");
    expect(execCommand).not.toHaveBeenCalled();
  });

  it("falls back to execCommand when the Clipboard API is unavailable", async () => {
    setClipboard(undefined);
    const execCommand = vi.fn(() => {
      const textarea = document.querySelector("textarea");
      expect(textarea?.value).toBe("hello");
      return true;
    });
    setExecCommand(execCommand);
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();

    await expect(copyText("hello")).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  it("falls back to execCommand when writeText rejects", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    setClipboard({ writeText });
    const execCommand = vi.fn().mockReturnValue(true);
    setExecCommand(execCommand);

    await expect(copyText("fallback")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("fallback");
    expect(execCommand).toHaveBeenCalledWith("copy");
  });

  it("returns false when every copy strategy fails", async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("denied")) });
    setExecCommand(vi.fn().mockReturnValue(false));

    await expect(copyText("nope")).resolves.toBe(false);
  });

  it("returns false when execCommand throws or is missing", async () => {
    setClipboard(undefined);
    setExecCommand(
      vi.fn(() => {
        throw new Error("unsupported");
      }),
    );
    await expect(copyText("nope")).resolves.toBe(false);

    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: undefined,
    });
    await expect(copyText("nope")).resolves.toBe(false);
  });
});
