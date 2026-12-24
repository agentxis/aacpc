import { describe, expect, it } from "vitest";

import {
  createScheduleTiming,
  renderSchedulePrompt,
  resolveScheduleTiming,
} from "../src/schedule-timing";
import { ScheduleError } from "../src/schedule-types";

const T = (value: string) => Date.parse(value);

function expectScheduleError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ScheduleError);
    expect((error as ScheduleError).code).toBe(code);
    return;
  }
  throw new Error("expected a ScheduleError");
}

describe("schedule timing", () => {
  it("parses at with an explicit offset and rejects the past", () => {
    const now = T("2026-01-01T00:00:00.000Z");
    const created = createScheduleTiming({ kind: "at", at: "2026-01-01T10:00:00+08:00" }, now);
    expect(created).toEqual({
      timing: { kind: "at" },
      scheduledAt: "2026-01-01T02:00:00.000Z",
    });
    expectScheduleError(
      () => createScheduleTiming({ kind: "at", at: "2025-12-31T23:59:59Z" }, now),
      "not_future",
    );
  });

  it("normalizes after and every with a 60 second minimum", () => {
    const now = T("2026-01-01T00:00:00.000Z");
    expect(createScheduleTiming({ kind: "after", afterSeconds: 5 }, now).scheduledAt).toBe(
      "2026-01-01T00:00:05.000Z",
    );
    expect(createScheduleTiming({ kind: "every", everySeconds: 60 }, now)).toEqual({
      timing: { kind: "every", everySeconds: 60 },
      scheduledAt: "2026-01-01T00:01:00.000Z",
    });
    expect(() => createScheduleTiming({ kind: "every", everySeconds: 59 }, now)).toThrow(
      ScheduleError,
    );
  });

  it("resolves every occurrences without replaying the backlog", () => {
    const created = createScheduleTiming(
      { kind: "every", everySeconds: 60 },
      T("2026-01-01T00:00:00.000Z"),
    );
    const occurrence = resolveScheduleTiming(
      created.timing,
      created.scheduledAt,
      T("2026-01-01T00:02:30.000Z"),
    );
    expect(occurrence).toEqual({
      occurrenceAt: "2026-01-01T00:02:00.000Z",
      nextScheduledAt: "2026-01-01T00:03:00.000Z",
    });
  });

  it("computes daily and weekly wall-clock occurrences", () => {
    const daily = createScheduleTiming(
      { kind: "daily", time: "09:00", timeZone: "Asia/Shanghai" },
      T("2026-01-01T00:00:00.000Z"),
    );
    expect(daily.scheduledAt).toBe("2026-01-01T01:00:00.000Z");

    const weekly = createScheduleTiming(
      { kind: "weekly", time: "09:00:00", timeZone: "UTC", weekdays: [1] },
      T("2026-01-01T00:00:00.000Z"),
    );
    expect(weekly.scheduledAt).toBe("2026-01-05T09:00:00.000Z");
    expect(() =>
      createScheduleTiming(
        { kind: "weekly", time: "09:00", timeZone: "UTC", weekdays: [0] },
        T("2026-01-01T00:00:00.000Z"),
      ),
    ).toThrow(ScheduleError);
  });

  it("skips a DST gap and uses the next valid local date", () => {
    const created = createScheduleTiming(
      { kind: "daily", time: "02:30", timeZone: "America/New_York" },
      T("2026-03-07T00:00:00.000Z"),
    );
    expect(created.scheduledAt).toBe("2026-03-07T07:30:00.000Z");
    const occurrence = resolveScheduleTiming(
      created.timing,
      created.scheduledAt,
      T("2026-03-08T07:00:00.000Z"),
    );
    expect(occurrence).toEqual({
      occurrenceAt: "2026-03-07T07:30:00.000Z",
      nextScheduledAt: "2026-03-09T06:30:00.000Z",
    });
  });

  it("validates and resolves cron and rrule", () => {
    const now = T("2026-01-01T00:00:00.000Z");
    const cron = createScheduleTiming(
      { kind: "cron", expression: "*/5 * * * *", timeZone: "UTC" },
      now,
    );
    expect(cron.scheduledAt).toBe("2026-01-01T00:05:00.000Z");
    expect(
      resolveScheduleTiming(cron.timing, cron.scheduledAt, T("2026-01-01T00:12:00.000Z")),
    ).toEqual({
      occurrenceAt: "2026-01-01T00:10:00.000Z",
      nextScheduledAt: "2026-01-01T00:15:00.000Z",
    });

    const rrule = createScheduleTiming(
      { kind: "rrule", rrule: "DTSTART:20260101T090000Z\nRRULE:FREQ=DAILY" },
      T("2025-12-31T00:00:00.000Z"),
    );
    expect(rrule.scheduledAt).toBe("2026-01-01T09:00:00.000Z");
    expect(() =>
      createScheduleTiming({ kind: "cron", expression: "bad", timeZone: "UTC" }, now),
    ).toThrow(ScheduleError);
    expectScheduleError(
      () => createScheduleTiming({ kind: "daily", time: "09:00", timeZone: "Not/AZone" }, now),
      "invalid_time_zone",
    );
  });

  it("renders the DSH-compatible reminder framing", () => {
    const text = renderSchedulePrompt(
      { id: "schedule-1", prompt: "check status" },
      "2026-01-01T09:00:00.000Z",
    );
    expect(text).toContain("[SCHEDULE REMINDER]");
    expect(text).toContain("This is a scheduled message from the user");
    expect(text).toContain('schedule_id_json: "schedule-1"');
    expect(text).toContain('reminder_prompt_json: "check status"');
  });
});
