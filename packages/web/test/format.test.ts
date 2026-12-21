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
    expect(relativeTime("2026-01-01T00:05:00Z", "ar")).toBe("قبل 5 دقائق");
    expect(relativeTime("2026-01-01T00:05:00Z", "fr")).toBe("il y a 5 minutes");
    expect(relativeTime("2026-01-01T00:05:00Z", "ru")).toBe("5 минут назад");
    expect(relativeTime("2026-01-01T00:05:00Z", "es")).toBe("hace 5 minutos");
    expect(relativeTime("2026-01-01T00:09:50Z", "zh")).toBe("刚刚");
    expect(relativeTime("2025-12-20T00:00:00Z", "en")).toBe("12/20/2025");
  });
});
