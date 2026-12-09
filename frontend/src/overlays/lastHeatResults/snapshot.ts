import { asNumber, asRecord, objectValues } from "../../core/primitives";
import type { NormalizedCurrentLaps, NormalizedLeaderboard } from "../../core/rotorhazardTypes";
import { bestConsecutiveWindow, parseTimeMs } from "../../themes/drox/format";

export type RoundType = "race_time" | "fastest_lap" | "consecutives";

export type ResultRow = {
  position: number | null;
  callsign: string;
  holeshotMs: number | null;
  /** Lap times after the holeshot, in order, with their lap numbers. */
  laps: { lapNumber: number; ms: number }[];
  consecutivesBase: number | null;
  consecutivesMs: number | null;
  /** Lap numbers that make up the best consecutive window. */
  highlightedLaps: number[];
};

export type ResultSnapshot = {
  heatName: string;
  roundType: RoundType;
  rows: ResultRow[];
  takenAt: number;
};

const STORAGE_KEY = "stream_overlays.drox.last_heat_results.v1";
const WINDOW_MATCH_TOLERANCE_MS = 8;

function roundTypeOf(primary: string | null): RoundType {
  if (primary === "by_fastest_lap") return "fastest_lap";
  if (primary === "by_consecutives") return "consecutives";
  return "race_time";
}

/**
 * The laps in the best consecutive window: the window of `count` laps whose
 * sum matches RotorHazard's consecutive time, or else the fastest window.
 */
function highlightWindow(
  laps: { lapNumber: number; ms: number }[],
  count: number,
  targetMs: number | null
): number[] {
  if (count <= 0 || laps.length < count) return [];
  if (targetMs !== null) {
    for (let start = 0; start + count <= laps.length; start += 1) {
      const sum = laps.slice(start, start + count).reduce((acc, lap) => acc + lap.ms, 0);
      if (Math.abs(sum - targetMs) <= WINDOW_MATCH_TOLERANCE_MS) {
        return laps.slice(start, start + count).map((lap) => lap.lapNumber);
      }
    }
  }
  const best = bestConsecutiveWindow(laps.map((lap) => lap.ms), count);
  return best ? laps.slice(best.start, best.start + count).map((lap) => lap.lapNumber) : [];
}

/** Build a snapshot from the live leaderboard and laps of a finished race. */
export function buildSnapshot(
  leaderboard: NormalizedLeaderboard | null,
  currentLaps: NormalizedCurrentLaps | null,
  fallbackConsecutivesCount: number
): ResultSnapshot | null {
  if (!leaderboard || leaderboard.entries.length === 0) return null;
  const race = asRecord(asRecord(asRecord(leaderboard.raw).current).leaderboard);
  const meta = asRecord(race.meta);
  const roundType = roundTypeOf(leaderboard.primary);
  const windowSize = asNumber(meta.consecutives_count) ?? fallbackConsecutivesCount;

  const rows: ResultRow[] = leaderboard.entries.map((entry) => {
    const nodeData = asRecord(currentLaps?.nodeIndex?.[String(entry.node ?? -1)]);
    const allLaps = objectValues(nodeData.laps).map(asRecord);
    const holeshot = allLaps.find((lap) => asNumber(lap.lap_number) === 0);
    const laps = allLaps
      .map((lap) => ({ lapNumber: asNumber(lap.lap_number) ?? 0, ms: parseTimeMs(lap.lap_raw) ?? 0 }))
      .filter((lap) => lap.lapNumber > 0 && lap.ms > 0);
    const consecutivesBase = asNumber(entry.raw.consecutives_base);
    const consecutivesMs = parseTimeMs(entry.raw.consecutives_raw ?? entry.raw.consecutives);
    return {
      position: entry.position,
      callsign: entry.callsign ?? "—",
      holeshotMs: holeshot ? parseTimeMs(holeshot.lap_raw) : null,
      laps,
      consecutivesBase,
      consecutivesMs,
      highlightedLaps:
        roundType === "consecutives"
          ? highlightWindow(laps, consecutivesBase ?? windowSize, consecutivesMs)
          : [],
    };
  });

  if (!rows.some((row) => row.laps.length > 0 || row.holeshotMs !== null)) return null;
  rows.sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));

  return {
    heatName: leaderboard.displayName ?? "",
    roundType,
    rows,
    takenAt: Date.now(),
  };
}

/** Content key: ignores takenAt so an unchanged race isn't saved again. */
export function snapshotSignature(snapshot: ResultSnapshot | null): string {
  if (!snapshot) return "";
  return JSON.stringify([snapshot.heatName, snapshot.roundType, snapshot.rows]);
}

export function loadSnapshot(): ResultSnapshot | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ResultSnapshot;
    return Array.isArray(parsed?.rows) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSnapshot(snapshot: ResultSnapshot): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Storage can be unavailable in some browser sources; the overlay still works.
  }
}
