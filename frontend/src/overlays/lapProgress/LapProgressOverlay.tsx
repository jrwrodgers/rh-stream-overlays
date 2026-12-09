import { useEffect, useRef } from "preact/hooks";
import { ConnectionWarning } from "../../components/ConnectionWarning";
import { formatPosition } from "../../core/formatting";
import type { OverlayRuntimeConfig } from "../../core/overlayRuntime";
import { asNumber, asRecord, asString } from "../../core/primitives";
import { useRaceState } from "../../core/raceStore";
import { themePageClasses } from "../../themes/index";
import { getConfiguredMinLapMs } from "../trackdraw/trackCore/pilotState";
import {
  HOLESHOT_UNITS,
  applyLaps,
  averagePaceMs,
  createPilotProgress,
  currentUnits,
  readLaps,
  targetLapsFor,
  type PilotProgress,
} from "./progressModel";

type ColorValGlobals = typeof globalThis & { colorvalToHex?: (val: unknown) => string };

function resolveColor(value: unknown): string {
  const fn = (globalThis as ColorValGlobals).colorvalToHex;
  if (value === null || value === undefined || value === "") return "#ffffff";
  if (typeof value === "number") return fn ? fn(value) : `#${value.toString(16).padStart(6, "0")}`;
  return String(value);
}

type Seat = { nodeIndex: number; callsign: string; color: string };

function readSeats(heatNodes: unknown): Seat[] {
  return Object.entries(asRecord(heatNodes))
    .map(([key, value]) => {
      const node = asRecord(value);
      const callsign = asString(node.callsign);
      return callsign
        ? { nodeIndex: Number(key), callsign, color: resolveColor(node.activeColor) }
        : null;
    })
    .filter((seat): seat is Seat => seat !== null && Number.isFinite(seat.nodeIndex))
    .sort((a, b) => a.nodeIndex - b.nodeIndex);
}

function Markers({ targetLaps, totalUnits, showLabels }: { targetLaps: number; totalUnits: number; showLabels: boolean }) {
  const marks = [{ label: "HS", units: HOLESHOT_UNITS }];
  for (let lap = 1; lap <= targetLaps; lap += 1) {
    marks.push({ label: `L${lap}`, units: HOLESHOT_UNITS + lap });
  }
  return (
    <div class="lp-markers">
      {marks.map((mark, index) => {
        const left = `${(mark.units / totalUnits) * 100}%`;
        const finish = index === marks.length - 1;
        return (
          <div key={mark.label}>
            <span class={`lp-marker${finish ? " finish" : ""}`} style={{ left }} />
            {showLabels && (
              <span class="lp-marker-label" style={{ left }}>
                {mark.label}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function LapProgressOverlay({ runtime }: { runtime: OverlayRuntimeConfig }) {
  const { connection, currentHeat, currentLaps, formatData, leaderboard, raceStatus } = useRaceState();
  const raceRunning = raceStatus?.label === "running";
  const raceActive = raceRunning || raceStatus?.label === "staging";
  const seats = readSeats(currentHeat?.heatNodes);

  const modelsRef = useRef(new Map<number, PilotProgress>());
  const moverRefs = useRef(new Map<number, HTMLDivElement>());
  const lockedTargetRef = useRef<number | null>(null);
  const wasActiveRef = useRef(false);
  const wasRunningRef = useRef(false);

  useEffect(() => {
    const classes = themePageClasses(runtime.theme);
    document.documentElement.classList.add(...classes);
    return () => document.documentElement.classList.remove(...classes);
  }, [runtime.theme]);

  // Lap target from the current format; fixed from staging until the race ends.
  const format = asRecord(formatData?.byId[String(currentHeat?.heatFormatId ?? "")]);
  const lapsToWin = asNumber(format.number_laps_win);
  const models = modelsRef.current;
  if (raceActive && !wasActiveRef.current) {
    lockedTargetRef.current = targetLapsFor(lapsToWin, averagePaceMs(models.values()));
    models.forEach((model) => {
      model.crossings = 0;
      model.segmentStartedAt = null;
    });
  }
  if (!raceActive) lockedTargetRef.current = null;
  wasActiveRef.current = raceActive;
  const targetLaps = lockedTargetRef.current ?? targetLapsFor(lapsToWin, averagePaceMs(models.values()));
  const totalUnits = HOLESHOT_UNITS + targetLaps;

  // Race start: the holeshot segment starts now.
  useEffect(() => {
    if (raceRunning && !wasRunningRef.current) {
      const now = window.performance.now();
      models.forEach((model) => {
        if (model.crossings === 0) model.segmentStartedAt = now;
      });
    }
    wasRunningRef.current = raceRunning;
  }, [raceRunning, models]);

  // New laps snap each dot to its marker and update the pace.
  useEffect(() => {
    const now = window.performance.now();
    const minLapMs = runtime.minLapMs ?? getConfiguredMinLapMs();
    seats.forEach((seat) => {
      let model = models.get(seat.nodeIndex);
      if (!model) {
        model = createPilotProgress(seat.nodeIndex);
        if (raceRunning) model.segmentStartedAt = now;
        models.set(seat.nodeIndex, model);
      }
      applyLaps(model, readLaps(currentLaps?.nodeIndex?.[String(seat.nodeIndex)]), now, minLapMs);
    });
  }, [currentLaps, seats.map((seat) => seat.nodeIndex).join(","), raceRunning]);

  // Animation: only the dots' transforms change per frame.
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const now = window.performance.now();
      moverRefs.current.forEach((mover, nodeIndex) => {
        const model = models.get(nodeIndex);
        const units = model ? currentUnits(model, totalUnits, raceRunning, now) : 0;
        mover.style.transform = `translateX(${((units / totalUnits) * 100).toFixed(3)}%)`;
      });
      if (raceRunning) frame = window.requestAnimationFrame(tick);
    };
    tick();
    return () => window.cancelAnimationFrame(frame);
  }, [raceRunning, totalUnits, currentLaps, seats.length]);

  const positions = new Map<number, number | null>();
  leaderboard?.entries.forEach((entry) => {
    if (entry.node !== null) positions.set(entry.node, entry.position);
  });

  return (
    <>
      <ConnectionWarning connection={connection} />
      <main class="page-lap-progress theme-drox">
        <div class="lp-shell" style={{ "--pilot-count": String(Math.max(seats.length, 1)) }}>
          {seats.length === 0 ? (
            <p class="drox-empty">No pilots in the current heat.</p>
          ) : (
            <div class="lp-rows">
              {seats.map((seat, index) => {
                const model = models.get(seat.nodeIndex);
                const finished = model ? model.crossings - 1 >= targetLaps : false;
                const position = positions.get(seat.nodeIndex) ?? null;
                return (
                  <div
                    class={`lp-row${index === 0 ? " top-label-row" : ""}${finished ? " finished" : ""}`}
                    key={seat.nodeIndex}
                    style={{ "--pilot_color": seat.color }}
                  >
                    <div class="lp-label">{seat.callsign}</div>
                    <div class="lp-track">
                      <div class="lp-rail">
                        <div class="lp-line" />
                        <Markers targetLaps={targetLaps} totalUnits={totalUnits} showLabels={index === 0} />
                        <div
                          class="lp-mover"
                          ref={(element) => {
                            if (element) moverRefs.current.set(seat.nodeIndex, element);
                            else moverRefs.current.delete(seat.nodeIndex);
                          }}
                        >
                          <span class="lp-dot" />
                        </div>
                      </div>
                    </div>
                    <div class="lp-position">{position !== null ? formatPosition(position) : ""}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
