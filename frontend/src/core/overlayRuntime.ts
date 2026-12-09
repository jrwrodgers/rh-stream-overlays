export type OverlayThemeName = "apex" | "dds" | "lcdr" | string;

export type OverlayRuntimeConfig = {
  classId: number | null;
  /** RotorHazard's consecutive-laps window size (option `consecutivesCount`). */
  consecutivesCount: number;
  eventName: string | null;
  /** Minimum lap time in ms (option `MinLapSec`), or null when unknown. */
  minLapMs: number | null;
  numNodes: number | null;
  root: HTMLElement;
  theme: OverlayThemeName;
  node: number | null;
  page: string | null;
};

const DEFAULT_ROOT_ID = "overlay-root";

function parseOptionalNumber(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function positiveOr(value: number | null, fallback: number): number {
  return value !== null && value > 0 ? value : fallback;
}

function secondsToMs(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 1000) : null;
}

export function readOverlayRuntime(
  rootId: string = DEFAULT_ROOT_ID
): OverlayRuntimeConfig {
  const root = document.getElementById(rootId);
  if (!root) throw new Error(`Overlay root element #${rootId} was not found.`);
  return {
    classId: parseOptionalNumber(root.dataset.classId),
    consecutivesCount: positiveOr(parseOptionalNumber(root.dataset.consecutivesCount), 3),
    eventName: root.dataset.eventName ?? null,
    minLapMs: secondsToMs(root.dataset.minLapSec),
    numNodes: parseOptionalNumber(root.dataset.numNodes),
    root,
    theme: root.dataset.theme ?? "dds",
    node: parseOptionalNumber(root.dataset.node),
    page: root.dataset.page ?? null,
  };
}
