import { asNumber } from "../../core/primitives";

/**
 * Parse a RotorHazard time value into milliseconds. Accepts raw milliseconds
 * (number or numeric string) and formatted strings such as "1:15.120",
 * "00:38.912" or "12.345".
 */
export function parseTimeMs(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text === "" || text === "-" || text === "—") return null;
  if (/^\d+$/.test(text)) {
    const ms = Number(text);
    return ms > 0 ? ms : null;
  }
  const parts = text.split(":");
  if (parts.length > 3) return null;
  let seconds = 0;
  for (const part of parts) {
    const n = Number(part);
    if (!Number.isFinite(n)) return null;
    seconds = seconds * 60 + n;
  }
  return seconds > 0 ? Math.round(seconds * 1000) : null;
}

/** Format milliseconds as total seconds with milliseconds: 75120 → "75.120". */
export function toSecondsMs(value: unknown, fallback = "—"): string {
  const ms = parseTimeMs(value);
  return ms === null ? fallback : (ms / 1000).toFixed(3);
}

/** Prefer a raw millisecond value, falling back to a formatted string. */
export function secondsFrom(raw: unknown, formatted: unknown, fallback = "—"): string {
  const ms = asNumber(raw);
  if (ms !== null && ms > 0) return (ms / 1000).toFixed(3);
  return toSecondsMs(formatted, fallback);
}

/** Format a consecutive result: (3, 38912) → "3/38.912". */
export function formatConsecutive(base: unknown, time: unknown, fallback = "—"): string {
  const laps = asNumber(base);
  const formatted = toSecondsMs(time, "");
  if (laps === null || laps <= 0 || formatted === "") return fallback;
  return `${laps}/${formatted}`;
}

/**
 * Best window of `count` consecutive laps. Returns the start index into
 * `lapsMs` and the summed time, or null when there aren't enough laps.
 */
export function bestConsecutiveWindow(
  lapsMs: number[],
  count: number
): { start: number; totalMs: number } | null {
  if (count <= 0 || lapsMs.length < count) return null;
  let best: { start: number; totalMs: number } | null = null;
  let sum = 0;
  for (let i = 0; i < lapsMs.length; i += 1) {
    sum += lapsMs[i];
    if (i >= count) sum -= lapsMs[i - count];
    if (i >= count - 1 && (best === null || sum < best.totalMs)) {
      best = { start: i - count + 1, totalMs: sum };
    }
  }
  return best;
}
