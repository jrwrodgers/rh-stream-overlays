import { useEffect, useRef, useState } from "preact/hooks";
import { ConnectionWarning } from "../../components/ConnectionWarning";
import { contrastHex, formatCallsign } from "../../core/formatting";
import type { OverlayRuntimeConfig } from "../../core/overlayRuntime";
import { asNumber, asRecord, asString, objectValues } from "../../core/primitives";
import { useRaceState } from "../../core/raceStore";
import { bestConsecutiveWindow, formatConsecutive, secondsFrom } from "../../themes/drox/format";
import { getThemeConfig, themePageClasses } from "../../themes/index";
import type { OverlayThemeConfig } from "../../themes/types";
import type { LeaderboardEntry, NormalizedLeaderboard } from "../../core/rotorhazardTypes";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type LapItem = {
  lapNumber: number;
  lapIndex: number;
  lapTimeFormatted: string;
  lapRaw: number;
  isFastest: boolean;
  isFromStart: boolean;
  isMinLapWarning: boolean;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type ColorValGlobals = typeof globalThis & {
  colorvalToHex?: (val: unknown) => string;
};

function resolveColor(value: unknown): string | null {
  if (value == null) return null;
  const fn = (globalThis as ColorValGlobals).colorvalToHex;
  if (fn) return fn(value);
  if (typeof value === "string" && value !== "") return value;
  if (typeof value === "number") return `#${value.toString(16).padStart(6, "0")}`;
  return null;
}

function ordinal(pos: number): string {
  const suffixes = ["th", "st", "nd", "rd"];
  const mod = pos % 100;
  return mod >= 11 && mod <= 13 ? "th" : (suffixes[pos % 10] ?? "th");
}

// ---------------------------------------------------------------------------
// Lap list helpers
// ---------------------------------------------------------------------------

type LapItemOptions = {
  limit: number;
  /** Minimum lap time in ms; laps below it get a warning. */
  minLapMs: number;
  /** Skip the warning on the holeshot (lap 0). */
  ignoreHoleshot: boolean;
  /** Show S.mmm from lap_raw instead of RotorHazard's formatted time. */
  seconds: boolean;
};

function buildLapItems(
  nodeData: Record<string, unknown>,
  { limit, minLapMs, ignoreHoleshot, seconds }: LapItemOptions
): LapItem[] {
  const lapsRaw = objectValues(nodeData.laps);
  const fastestIndex = asNumber(nodeData.fastest_lap_index);

  const items: LapItem[] = lapsRaw.map((lap) => {
    const l = asRecord(lap);
    const lapNumber = asNumber(l.lap_number) ?? 0;
    const lapIndex = asNumber(l.lap_index) ?? 0;
    const lapRaw = asNumber(l.lap_raw) ?? 0;
    const lapTimeFormatted = seconds
      ? secondsFrom(l.lap_raw, l.lap_time_formatted ?? l.lap_time)
      : asString(l.lap_time_formatted) ?? asString(l.lap_time) ?? "—";
    return {
      lapNumber,
      lapIndex,
      lapRaw,
      lapTimeFormatted,
      isFastest: fastestIndex !== null && lapIndex === fastestIndex,
      isFromStart: lapNumber === 0,
      isMinLapWarning:
        lapRaw > 0 && lapRaw < minLapMs && !(ignoreHoleshot && lapNumber === 0),
    };
  });

  return Number.isFinite(limit) ? items.slice(-limit) : items;
}

/** Lap times in ms for every lap after the holeshot. */
function lapTimesMs(nodeData: Record<string, unknown>): number[] {
  return objectValues(nodeData.laps)
    .map(asRecord)
    .filter((lap) => (asNumber(lap.lap_number) ?? 0) > 0)
    .map((lap) => asNumber(lap.lap_raw) ?? 0)
    .filter((ms) => ms > 0);
}

/**
 * The big time on the node card in seconds format, chosen by the primary
 * leaderboard: total time, fastest lap, or N/S.mmm for consecutives.
 */
function secondsTimeDisplay(
  entry: LeaderboardEntry | null,
  leaderboard: NormalizedLeaderboard | null,
  nodeData: Record<string, unknown>,
  fallbackConsecutivesCount: number
): string {
  const raw = entry?.raw ?? {};
  const race = asRecord(asRecord(asRecord(leaderboard?.raw).current).leaderboard);
  const meta = asRecord(race.meta);
  const primary = leaderboard?.primary ?? null;
  const isConsecutives =
    primary === "by_consecutives" || asNumber(meta.win_condition) === 4;

  if (isConsecutives) {
    const fromLeaderboard = formatConsecutive(
      raw.consecutives_base,
      raw.consecutives_raw ?? raw.consecutives,
      ""
    );
    if (fromLeaderboard) return fromLeaderboard;
    const count = asNumber(meta.consecutives_count) ?? fallbackConsecutivesCount;
    const window = bestConsecutiveWindow(lapTimesMs(nodeData), count);
    return window ? formatConsecutive(count, window.totalMs) : "—";
  }
  if (primary === "by_fastest_lap") {
    return secondsFrom(raw.fastest_lap_raw, raw.fastest_lap);
  }
  return secondsFrom(raw.total_time_raw, raw.total_time);
}

// ---------------------------------------------------------------------------
// DDS / LCDR lap items
// ---------------------------------------------------------------------------

function LapItemDDS({ item }: { item: LapItem }) {
  const classes = [
    item.isFromStart ? "from_start" : "",
    item.isFastest ? "fastest_lap" : "",
    item.isMinLapWarning ? "min-lap-warning" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const label = item.isFromStart ? "S" : String(item.lapNumber);

  return (
    <li class={classes || undefined}>
      {label}| {item.lapTimeFormatted}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Apex lap items
// ---------------------------------------------------------------------------

function LapItemApex({
  item,
  isNew,
  holeshotLabel,
}: {
  item: LapItem;
  isNew: boolean;
  holeshotLabel: string;
}) {
  const [showNew, setShowNew] = useState(isNew);

  useEffect(() => {
    if (!isNew) return;
    setShowNew(true);
    const t = setTimeout(() => setShowNew(false), 400);
    return () => clearTimeout(t);
  }, [isNew]);

  const classes = [
    item.isFromStart ? "from_start" : "",
    item.isFastest ? "fastest-lap" : "",
    item.isMinLapWarning ? "min-lap-warning" : "",
    showNew ? "new-lap" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const label = item.isFromStart ? holeshotLabel : String(item.lapNumber);

  return (
    <li class={classes || undefined}>
      <div class="lap-num-box">{label}</div>
      <div class="lap-time-box">{item.lapTimeFormatted}</div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// DDS layout
// ---------------------------------------------------------------------------

function DdsLayout({
  position,
  posOrdinal,
  callsign,
  lapCount,
  lastLap,
  totalTime,
  lapItems,
  popupTop,
}: {
  position: string;
  posOrdinal: string;
  callsign: string;
  lapCount: number;
  lastLap: string;
  totalTime: string;
  lapItems: LapItem[];
  popupTop: string;
}) {
  return (
    <main class="page-streamnode">
      <div
        id="popup-container"
        style={{ top: popupTop, transition: "top 0.5s ease" }}
      >
        <div class="box laps">
          <p>
            LAP <span class="lap_number">{lapCount}</span>
          </p>
        </div>
        <div class="box time">
          <p id="last_laptime">{lastLap}</p>
        </div>
      </div>
      <div id="overlay-top">
        <div class="position-container">
          <span id="pilot_position">{position}</span>
          <sup id="pos_ordinal">{posOrdinal}</sup>
        </div>
      </div>
      <div class="overlay-bottom">
        <div class="row first-bar">
          <div id="pilot_callsign">{callsign}</div>
          <div class="align-right" id="laps_label">
            LAPS: <span class="lap_number">{lapCount}</span>
          </div>
        </div>
        <div class="row second-bar">
          <div class="laps-container">
            <ul id="pilot_lap-times">
              {lapItems.map((item) => (
                <LapItemDDS key={item.lapIndex} item={item} />
              ))}
            </ul>
          </div>
          <div class="align-right" id="total_time">
            {totalTime}
          </div>
        </div>
        <div class="triangle bottom"></div>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// LCDR layout
// ---------------------------------------------------------------------------

function LcdrLayout({
  position,
  posOrdinal,
  callsign,
  lapCount,
  lastLap,
  totalTime,
  lapItems,
  popupTop,
}: {
  position: string;
  posOrdinal: string;
  callsign: string;
  lapCount: number;
  lastLap: string;
  totalTime: string;
  lapItems: LapItem[];
  popupTop: string;
}) {
  return (
    <main class="page-streamnode">
      <div
        id="popup-container"
        style={{ top: popupTop, transition: "top 0.5s ease" }}
      >
        <div class="box laps">
          <p>
            LAP <span class="lap_number">{lapCount}</span>
          </p>
        </div>
        <div class="box time">
          <p id="last_laptime">{lastLap}</p>
        </div>
      </div>
      <div id="top-bar">
        <div class="position-container">
          <span id="pilot_position">{position}</span>
          <sup id="pos_ordinal">{posOrdinal}</sup>
        </div>
      </div>
      <div class="bottom-bar">
        <div class="left-bar">
          <div id="pilot_callsign" class="nested-left">
            {callsign}
          </div>
          <div class="nested-right" id="laps_label">
            LAPS: <span class="lap_number">{lapCount}</span>
          </div>
        </div>
        <div class="right-bar">
          <div id="total_time">{totalTime}</div>
          <div class="laps-container">
            <ul id="pilot_lap-times">
              {lapItems.map((item) => (
                <LapItemDDS key={item.lapIndex} item={item} />
              ))}
            </ul>
          </div>
        </div>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Apex layout
// ---------------------------------------------------------------------------

function ApexLayout({
  position,
  posOrdinal,
  callsign,
  lapCount,
  lastLap,
  totalTime,
  lapItems,
  showPopup,
  prevLapCount,
  showAllLaps,
  holeshotLabel,
}: {
  position: string;
  posOrdinal: string;
  callsign: string;
  lapCount: number;
  lastLap: string;
  totalTime: string;
  lapItems: LapItem[];
  showPopup: boolean;
  prevLapCount: number;
  showAllLaps: boolean;
  holeshotLabel: string;
}) {
  return (
    <main class="page-streamnode apex-theme">
      <div id="popup-container" class={showPopup ? "show" : ""}>
        <div class="popup-content">
          <div class="popup-lap">
            LAP <span class="lap_number">{lapCount}</span>
          </div>
          <div class="popup-time" id="last_laptime">
            {lastLap}
          </div>
        </div>
      </div>
      <div class="position-badge">
        <span class="position-number" id="pilot_position">
          {position}
        </span>
        <sup class="position-ordinal" id="pos_ordinal">
          {posOrdinal}
        </sup>
      </div>
      <div class="apex-overlay-container">
        <div class="info-card">
          <div class="pilot-header">
            <div class="pilot-callsign" id="pilot_callsign">
              {callsign}
            </div>
            <div class="pilot-laps">
              <span class="lap-label">LAP</span>
              <span class="lap_number">{lapCount}</span>
            </div>
          </div>
          <div class="time-display">
            <div class="total-time" id="total_time">
              {totalTime}
            </div>
          </div>
          <div class="laps-section">
            <ul class={`laps-list${showAllLaps ? " show-all-laps" : ""}`} id="pilot_lap-times">
              {lapItems.map((item) => (
                <LapItemApex
                  key={item.lapIndex}
                  item={item}
                  isNew={item.lapIndex === lapCount - 1 && lapCount > prevLapCount}
                  holeshotLabel={holeshotLabel}
                />
              ))}
            </ul>
          </div>
        </div>
        <div class="accent-bar"></div>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function NodeOverlay({ runtime }: { runtime: OverlayRuntimeConfig }) {
  const state = useRaceState();
  const nodeIndex = runtime.node ?? 0;
  const theme: OverlayThemeConfig = getThemeConfig(runtime.theme);
  const seconds = theme.timeFormat === "seconds";
  const raceRunning = state.raceStatus?.label === "running";
  const showAllLaps = Boolean(theme.showAllLapsWhenNotRunning) && !raceRunning;

  // --- extract leaderboard entry ---
  const entry = state.leaderboard?.entries.find((e) => e.node === nodeIndex) ?? null;
  const position = entry?.position ?? null;
  const callsign = formatCallsign(entry?.callsign ?? null, "—");
  const lapCount = entry?.laps ?? 0;
  const nodeData = asRecord(state.currentLaps?.nodeIndex?.[String(nodeIndex)]);
  const lastLap = seconds
    ? secondsFrom(entry?.raw.last_lap_raw, entry?.lastLap)
    : entry?.lastLap ?? "—";
  const totalTime = seconds
    ? secondsTimeDisplay(entry, state.leaderboard, nodeData, runtime.consecutivesCount)
    : entry?.totalTime ?? "—";
  const posStr = position !== null ? String(position) : "—";
  const posOrdinal = position !== null ? ordinal(position) : "";

  // --- extract node laps ---
  const lapItems = buildLapItems(nodeData, {
    limit: showAllLaps ? Number.POSITIVE_INFINITY : theme.lapDisplayLimit,
    // Other themes keep their fixed 1.5s warning; DROx uses the RotorHazard option.
    minLapMs: theme.name === "drox" ? (runtime.minLapMs ?? 0) : 1500,
    ignoreHoleshot: theme.name === "drox",
    seconds,
  });

  // --- pilot color ---
  const heatNodes = asRecord(state.currentHeat?.heatNodes);
  const nodeInfo = asRecord(heatNodes[String(nodeIndex)]);
  const rawColor = nodeInfo.activeColor ?? null;
  const pilotColor = resolveColor(rawColor) ?? "#ffffff";

  useEffect(() => {
    const root = document.documentElement;
    const contrast = contrastHex(pilotColor);
    root.style.setProperty("--pilot_color", pilotColor);
    root.style.setProperty("--contrast_pilot_color", contrast);
    root.style.setProperty("--position_foreground_color", pilotColor);
    root.style.setProperty("--position_background_color", contrast);
    root.style.setProperty("--fast_lap_color", pilotColor);
    root.style.setProperty("--contrast_fast_lap_color", contrast);
  }, [pilotColor]);

  // --- theme class on <html> ---
  useEffect(() => {
    const classes = themePageClasses(runtime.theme);
    document.documentElement.classList.add(...classes);
    return () => document.documentElement.classList.remove(...classes);
  }, [runtime.theme]);

  // --- popup animation ---
  const prevLapCountRef = useRef(lapCount);
  const [popupTop, setPopupTop] = useState("-50%");
  const [showPopup, setShowPopup] = useState(false);
  const [prevLapCount, setPrevLapCount] = useState(lapCount);

  useEffect(() => {
    const prev = prevLapCountRef.current;
    if (lapCount > prev && prev >= 0) {
      if (theme.nodeAnimation === "zoom" || theme.nodeAnimation === "drop") {
        setShowPopup(true);
        const t = setTimeout(() => setShowPopup(false), 2900);
        return () => clearTimeout(t);
      } else {
        setPopupTop("45%");
        const t = setTimeout(() => setPopupTop("-50%"), 3000);
        return () => clearTimeout(t);
      }
    }
  }, [lapCount, theme.nodeAnimation]);

  useEffect(() => {
    setPrevLapCount(prevLapCountRef.current);
    prevLapCountRef.current = lapCount;
  }, [lapCount]);

  const layoutProps = {
    position: posStr,
    posOrdinal,
    callsign,
    lapCount,
    lastLap,
    totalTime,
    lapItems,
  };

  return (
    <>
      <ConnectionWarning connection={state.connection} />
      {theme.layout === "apex" ? (
        <ApexLayout
          {...layoutProps}
          showPopup={showPopup}
          prevLapCount={prevLapCount}
          showAllLaps={showAllLaps}
          holeshotLabel={theme.name === "drox" ? "HS" : "S"}
        />
      ) : theme.layout === "lcdr" ? (
        <LcdrLayout {...layoutProps} popupTop={popupTop} />
      ) : (
        <DdsLayout {...layoutProps} popupTop={popupTop} />
      )}
    </>
  );
}
