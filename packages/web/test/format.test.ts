import { afterEach, describe, expect, it, vi } from "vitest";

import { relativeTime } from "../src/lib/format";

describe("relativeTime", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("formats relative times per locale", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:10:00Z"));
    expect(relativeTime("2026-01-01T00:05:00Z", "en")).toBe("5 minutes ago");
    expect(relativeTime("2026-01-01T00:05:00Z", "zh")).toBe("5分钟前");
    expect(relativeTime("2026-01-01T00:09:50Z", "zh")).toBe("刚刚");
    expect(relativeTime("2025-12-20T00:00:00Z", "en")).toBe("12/20/2025");
  });
});
