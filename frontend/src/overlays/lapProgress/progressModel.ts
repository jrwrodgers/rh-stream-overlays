import { asNumber, asRecord, objectValues } from "../../core/primitives";
import { createPilot, updateExpectedLapMs } from "../trackdraw/trackCore/pilotState";
import type { AnchorModel, PilotState } from "../trackdraw/trackCore/types";

/** Track units: the holeshot is 0.32 of a lap, then one unit per lap. */
export const HOLESHOT_UNITS = 0.32;
/** Pace used before a pilot has completed a lap. */
export const BASELINE_LAP_MS = 12_000;
/** How long a dot may run past a marker before it is pulled back to wait. */
export const OVERSHOOT_GRACE_MS = 2_000;
/** Track length for formats without a lap target: a 2-minute race (Q7). */
export const TIMED_RACE_MS = 120_000;
export const DEFAULT_TIMED_TARGET_LAPS = 10;

// The lap progress track is linear, so TrackDraw's anchor model is only used
// to create pilots for its pace learning (expectedLapMs with EMA smoothing).
const LINEAR_ANCHORS: AnchorModel = { startFinishProgress: 0, startFinishKey: "sf", orderedSplits: [] };

export type PilotProgress = {
  pace: PilotState;
  /** Gate crossings: 1 = holeshot, 2 = lap 1 complete, … */
  crossings: number;
  /** performance.now() of the last crossing, or race start before the holeshot. */
  segmentStartedAt: number | null;
};

export function createPilotProgress(nodeIndex: number): PilotProgress {
  return {
    pace: createPilot(nodeIndex, "", "#fff", LINEAR_ANCHORS, BASELINE_LAP_MS),
    crossings: 0,
    segmentStartedAt: null,
  };
}

type LapSample = { lapNumber: number; ms: number };

/** Non-deleted laps for a node, in order. */
export function readLaps(nodeData: unknown): LapSample[] {
  return objectValues(asRecord(nodeData).laps)
    .map(asRecord)
    .filter((lap) => lap.deleted !== true)
    .map((lap) => ({ lapNumber: asNumber(lap.lap_number) ?? 0, ms: asNumber(lap.lap_raw) ?? 0 }));
}

/**
 * Apply new laps: snap to the latest crossing and learn the pace from every
 * new lap after the holeshot.
 */
export function applyLaps(
  progress: PilotProgress,
  laps: LapSample[],
  now: number,
  minLapMs: number | null
): void {
  if (laps.length === progress.crossings) return;
  if (laps.length > progress.crossings) {
    laps.slice(progress.crossings).forEach((lap) => {
      if (lap.lapNumber > 0) updateExpectedLapMs(progress.pace, lap.ms, minLapMs);
    });
    progress.segmentStartedAt = now;
  }
  // Fewer laps than before means a lap was deleted: show the confirmed position.
  progress.crossings = laps.length;
}

/** Track position of the last confirmed crossing. */
export function anchorUnits(crossings: number): number {
  if (crossings <= 0) return 0;
  return HOLESHOT_UNITS + (crossings - 1);
}

/** Current dot position in track units. */
export function currentUnits(
  progress: PilotProgress,
  totalUnits: number,
  raceRunning: boolean,
  now: number
): number {
  const anchor = anchorUnits(progress.crossings);
  if (!raceRunning || progress.segmentStartedAt === null || anchor >= totalUnits) {
    return Math.min(anchor, totalUnits);
  }
  const segmentUnits = progress.crossings === 0 ? HOLESHOT_UNITS : 1;
  const lapMs = progress.pace.hasLearnedPace ? progress.pace.expectedLapMs : BASELINE_LAP_MS;
  const segmentMs = Math.max(lapMs * segmentUnits, 1);
  const elapsed = now - progress.segmentStartedAt;
  // Past the next marker with no lap for 2s: wait at the marker.
  const ratio = elapsed > segmentMs + OVERSHOOT_GRACE_MS ? 1 : elapsed / segmentMs;
  return Math.min(anchor + segmentUnits * Math.max(ratio, 0), totalUnits);
}

/** Lap target: the format's laps to win, or enough laps for a 2-minute race. */
export function targetLapsFor(lapsToWin: number | null, heatPaceMs: number | null): number {
  if (lapsToWin !== null && lapsToWin > 0) return lapsToWin;
  if (heatPaceMs === null || heatPaceMs <= 0) return DEFAULT_TIMED_TARGET_LAPS;
  return Math.min(Math.max(Math.ceil(TIMED_RACE_MS / heatPaceMs), 1), 30);
}

/** Average learned lap time across pilots, or null if nobody has a pace yet. */
export function averagePaceMs(pilots: Iterable<PilotProgress>): number | null {
  const paces = [...pilots].filter((p) => p.pace.hasLearnedPace).map((p) => p.pace.expectedLapMs);
  return paces.length > 0 ? paces.reduce((a, b) => a + b, 0) / paces.length : null;
}
