import {
  Cron,
  RRule,
  canonicalizeTimeZone,
  formatFourDigitYearInstant,
  parseLocalCalendar,
  parseOffsetInstant,
  resolveLocalInstant,
} from "@deepseek-ai/dsh-util-time";

import type { RecurrenceRejection } from "@deepseek-ai/dsh-util-time";

import {
  ScheduleError,
  type ScheduleOccurrence,
  type ScheduleTask,
  type ScheduleTiming,
  type ScheduleTimingInput,
} from "./schedule-types.js";

/** every 与任务投递的最小间隔。 */
export const MIN_SCHEDULE_INTERVAL_SECONDS = 60;

const TIME_FORMAT = /^\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/;

function formatInstant(epoch: number): string {
  const formatted = formatFourDigitYearInstant(epoch);
  if (formatted === undefined) {
    throw new ScheduleError("invalid_rule", "时间超出可表示范围");
  }
  return formatted;
}

function rejectionError(reason: RecurrenceRejection, detail: string): ScheduleError {
  return new ScheduleError(
    reason === "time_zone" ? "invalid_time_zone" : "invalid_rule",
    detail,
  );
}

function canonicalZone(value: string): string {
  const result = canonicalizeTimeZone(value);
  if (result.kind === "rejected") {
    throw new ScheduleError("invalid_time_zone", "无效的时区：" + value);
  }
  return result.timeZone;
}

function normalizeTime(value: string): string {
  const raw = value.trim();
  if (!TIME_FORMAT.test(raw)) {
    throw new ScheduleError("invalid_rule", "time 必须为 HH:mm 或 HH:mm:ss，可带 1-3 位毫秒");
  }
  const withSeconds = /^\d{2}:\d{2}$/.test(raw) ? raw + ":00" : raw;
  const parsed = parseLocalCalendar("2000-01-01", withSeconds);
  if (parsed.kind === "rejected") {
    throw new ScheduleError("invalid_rule", "time 不是有效的本地时间");
  }
  const { hour, minute, second, millisecond } = parsed.time;
  const pad = (value: number, width = 2) => String(value).padStart(width, "0");
  return pad(hour) + ":" + pad(minute) + ":" + pad(second) + "." + pad(millisecond, 3);
}

function normalizeWeekdays(value: number[]): number[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ScheduleError("invalid_rule", "weekdays 不能为空");
  }
  const unique = new Set<number>();
  for (const day of value) {
    if (!Number.isInteger(day) || day < 1 || day > 7) {
      throw new ScheduleError("invalid_rule", "weekdays 必须是 1-7（周一至周日）");
    }
    unique.add(day);
  }
  return [...unique].sort((a, b) => a - b);
}

function positiveInteger(value: number, min: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new ScheduleError("invalid_rule", label + " 必须是不小于 " + min + " 的整数");
  }
  return value;
}

function zonedDate(epoch: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(epoch));
  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  return values.year + "-" + values.month + "-" + values.day;
}

function addDateDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10);
}

function weekdayOf(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

function localInstant(date: string, time: string, timeZone: string): number | undefined {
  const parsed = parseLocalCalendar(date, time);
  if (parsed.kind === "rejected") {
    throw new ScheduleError("invalid_rule", "本地时间无效：" + date + " " + time);
  }
  return resolveLocalInstant(parsed.time, timeZone);
}

function matcher(timing: Extract<ScheduleTiming, { kind: "daily" | "weekly" }>) {
  return (date: string): boolean =>
    timing.kind === "daily" ? true : timing.weekdays.includes(weekdayOf(date));
}

function nextLocalOccurrence(
  timing: Extract<ScheduleTiming, { kind: "daily" | "weekly" }>,
  after: number,
): number | undefined {
  const matches = matcher(timing);
  const start = zonedDate(after, timing.timeZone);
  for (let offset = 0; offset < 400; offset += 1) {
    const date = addDateDays(start, offset);
    if (!matches(date)) continue;
    const epoch = localInstant(date, timing.time, timing.timeZone);
    if (epoch !== undefined && epoch > after) return epoch;
  }
  return undefined;
}

function resolveLocalOccurrence(
  timing: Extract<ScheduleTiming, { kind: "daily" | "weekly" }>,
  scheduledAt: string,
  acceptedAt: number,
): ScheduleOccurrence {
  const floor = Date.parse(scheduledAt);
  if (!Number.isFinite(floor) || acceptedAt < floor) {
    throw new RangeError("occurrence decision precedes its committed target");
  }
  const matches = matcher(timing);
  const latestDate = addDateDays(zonedDate(acceptedAt, timing.timeZone), 1);
  let latest: number | undefined;
  for (let offset = 0; offset < 400; offset += 1) {
    const date = addDateDays(latestDate, -offset);
    if (!matches(date)) continue;
    const epoch = localInstant(date, timing.time, timing.timeZone);
    if (epoch === undefined || epoch > acceptedAt) continue;
    if (epoch < floor) break;
    latest = epoch;
    break;
  }
  const occurrence = Math.max(latest ?? floor, floor);
  const next = nextLocalOccurrence(timing, acceptedAt);
  return {
    occurrenceAt: formatInstant(occurrence),
    ...(next === undefined ? {} : { nextScheduledAt: formatInstant(next) }),
  };
}

/** 校验时间规则并计算首个严格晚于 now 的触发时刻。 */
export function createScheduleTiming(
  input: ScheduleTimingInput,
  now: number,
): { timing: ScheduleTiming; scheduledAt: string } {
  if (!Number.isFinite(now)) throw new ScheduleError("invalid_rule", "当前时间无效");
  switch (input.kind) {
    case "at": {
      const parsed = parseOffsetInstant(input.at.trim());
      if (parsed.kind === "rejected") {
        throw new ScheduleError("invalid_rule", "at 必须是带时区偏移的 RFC 3339 时刻");
      }
      if (parsed.epoch <= now) throw new ScheduleError("not_future", "触发时间必须晚于当前时间");
      return { timing: { kind: "at" }, scheduledAt: formatInstant(parsed.epoch) };
    }
    case "after": {
      const seconds = positiveInteger(input.afterSeconds, 1, "afterSeconds");
      const scheduledAt = now + seconds * 1000;
      if (scheduledAt <= now) throw new ScheduleError("not_future", "延迟时间必须为正");
      return {
        timing: { kind: "after", afterSeconds: seconds },
        scheduledAt: formatInstant(scheduledAt),
      };
    }
    case "every": {
      const seconds = positiveInteger(
        input.everySeconds,
        MIN_SCHEDULE_INTERVAL_SECONDS,
        "everySeconds",
      );
      const scheduledAt = now + seconds * 1000;
      return {
        timing: { kind: "every", everySeconds: seconds },
        scheduledAt: formatInstant(scheduledAt),
      };
    }
    case "daily": {
      const time = normalizeTime(input.time);
      const timeZone = canonicalZone(input.timeZone);
      const timing: ScheduleTiming = { kind: "daily", time, timeZone };
      const next = nextLocalOccurrence(timing, now);
      if (next === undefined) {
        throw new ScheduleError("invalid_rule", "无法计算下一次触发时间");
      }
      return { timing, scheduledAt: formatInstant(next) };
    }
    case "weekly": {
      const time = normalizeTime(input.time);
      const timeZone = canonicalZone(input.timeZone);
      const weekdays = normalizeWeekdays(input.weekdays);
      const timing: ScheduleTiming = { kind: "weekly", time, timeZone, weekdays };
      const next = nextLocalOccurrence(timing, now);
      if (next === undefined) {
        throw new ScheduleError("invalid_rule", "无法计算下一次触发时间");
      }
      return { timing, scheduledAt: formatInstant(next) };
    }
    case "cron": {
      const timeZone = canonicalZone(input.timeZone);
      const parsed = Cron.parse(input.expression, timeZone);
      if (parsed.kind === "rejected") {
        throw rejectionError(parsed.reason, parsed.detail);
      }
      const timing: ScheduleTiming = {
        kind: "cron",
        expression: parsed.rule.expression,
        timeZone: parsed.rule.timeZone,
      };
      const next = parsed.rule.next(now);
      if (next === undefined) throw new ScheduleError("not_future", "cron 没有未来的触发时间");
      return { timing, scheduledAt: formatInstant(Date.parse(next)) };
    }
    case "rrule": {
      const parsed = RRule.parse(input.rrule);
      if (parsed.kind === "rejected") {
        throw rejectionError(parsed.reason, parsed.detail);
      }
      const timing: ScheduleTiming = { kind: "rrule", rrule: parsed.rule.expression };
      const next = parsed.rule.next(now);
      if (next === undefined) throw new ScheduleError("not_future", "rrule 没有未来的触发时间");
      return { timing, scheduledAt: formatInstant(Date.parse(next)) };
    }
  }
}

/**
 * 根据已提交的 scheduledAt 与决策时刻计算最近一次到期 occurrence 与下一次触发。
 * 调用方保证 acceptedAt >= scheduledAt。
 */
export function resolveScheduleTiming(
  timing: ScheduleTiming,
  scheduledAt: string,
  acceptedAt: number,
): ScheduleOccurrence {
  const floor = Date.parse(scheduledAt);
  if (!Number.isFinite(floor) || acceptedAt < floor) {
    throw new RangeError("occurrence decision precedes its committed target");
  }
  switch (timing.kind) {
    case "at":
    case "after":
      return { occurrenceAt: formatInstant(floor) };
    case "every": {
      const interval = timing.everySeconds * 1000;
      const steps = Math.floor((acceptedAt - floor) / interval);
      const occurrence = floor + steps * interval;
      return {
        occurrenceAt: formatInstant(occurrence),
        nextScheduledAt: formatInstant(occurrence + interval),
      };
    }
    case "daily":
    case "weekly":
      return resolveLocalOccurrence(timing, scheduledAt, acceptedAt);
    case "cron": {
      const parsed = Cron.parse(timing.expression, timing.timeZone);
      if (parsed.kind === "rejected") {
        throw rejectionError(parsed.reason, parsed.detail);
      }
      const occurrence = parsed.rule.resolve(scheduledAt, acceptedAt);
      return {
        occurrenceAt: formatInstant(Date.parse(occurrence.occurrenceAt)),
        ...(occurrence.nextScheduledAt === undefined
          ? {}
          : { nextScheduledAt: formatInstant(Date.parse(occurrence.nextScheduledAt)) }),
      };
    }
    case "rrule": {
      const parsed = RRule.parse(timing.rrule);
      if (parsed.kind === "rejected") {
        throw rejectionError(parsed.reason, parsed.detail);
      }
      const occurrence = parsed.rule.resolve(scheduledAt, acceptedAt);
      return {
        occurrenceAt: formatInstant(Date.parse(occurrence.occurrenceAt)),
        ...(occurrence.nextScheduledAt === undefined
          ? {}
          : { nextScheduledAt: formatInstant(Date.parse(occurrence.nextScheduledAt)) }),
      };
    }
  }
}

/** 计算暂停任务恢复后的下一次严格未来触发；无法继续时返回 undefined。 */
export function nextAfterNow(timing: ScheduleTiming, scheduledAt: string, now: number): string | undefined {
  const floor = Date.parse(scheduledAt);
  if (!Number.isFinite(floor)) return undefined;
  if (floor > now) return scheduledAt;
  if (timing.kind === "at" || timing.kind === "after") return undefined;
  const occurrence = resolveScheduleTiming(timing, scheduledAt, now);
  return occurrence.nextScheduledAt;
}

/** schedule prompt 的固定 framing。 */
export function renderSchedulePrompt(
  task: Pick<ScheduleTask, "id" | "prompt">,
  occurrenceAt: string,
): string {
  return [
    "[SCHEDULE REMINDER]",
    "This is a scheduled message from the user",
    "schedule_id_json: " + JSON.stringify(task.id),
    "occurrence_at: " + occurrenceAt,
    "reminder_prompt_json: " + JSON.stringify(task.prompt),
  ].join("\n");
}
