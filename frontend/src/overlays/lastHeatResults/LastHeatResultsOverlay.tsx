import { useEffect, useRef, useState } from "preact/hooks";
import { DroxEmpty, DroxPage } from "../../components/drox/DroxPage";
import { t } from "../../core/i18n";
import type { OverlayRuntimeConfig } from "../../core/overlayRuntime";
import { useRaceState } from "../../core/raceStore";
import { formatConsecutive, toSecondsMs } from "../../themes/drox/format";
import {
  buildSnapshot,
  loadSnapshot,
  saveSnapshot,
  snapshotSignature,
  type ResultRow,
  type ResultSnapshot,
  type RoundType,
} from "./snapshot";

/** RotorHazard race_status 2: the race has finished but isn't saved yet. */
const RACE_DONE = 2;

const ROUND_TYPE_LABELS: Record<RoundType, string> = {
  consecutives: "Fastest Consecutive",
  fastest_lap: "Fastest Lap",
  race_time: "Race Time",
};

function LapTimes({ row }: { row: ResultRow }) {
  if (row.laps.length === 0) return <span class="drox-muted">-</span>;
  const highlighted = new Set(row.highlightedLaps);
  return (
    <div class="lap-times">
      {row.laps.map((lap) => (
        <span class={`lap-item${highlighted.has(lap.lapNumber) ? " in-window" : ""}`} key={lap.lapNumber}>
          {`L${lap.lapNumber} ${toSecondsMs(lap.ms)}`}
        </span>
      ))}
    </div>
  );
}

function ResultsTable({ snapshot }: { snapshot: ResultSnapshot }) {
  const consecutives = snapshot.roundType === "consecutives";
  return (
    <table class={`drox-table results-table${consecutives ? " mode-consecutives" : ""}`}>
      <colgroup>
        {consecutives ? (
          <>
            <col style={{ width: "5%" }} />
            <col style={{ width: "18%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "16%" }} />
            <col style={{ width: "52%" }} />
          </>
        ) : (
          <>
            <col style={{ width: "6%" }} />
            <col style={{ width: "26%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "56%" }} />
          </>
        )}
      </colgroup>
      <thead>
        <tr>
          <th class="col-pos">{t("Pos")}</th>
          <th class="col-pilot">{t("Pilot")}</th>
          <th class="col-time">HS</th>
          {consecutives && <th class="col-time">{t("Fastest Consecutive")}</th>}
          <th class="col-laps">{t("Lap Times")}</th>
        </tr>
      </thead>
      <tbody>
        {snapshot.rows.map((row, index) => (
          <tr key={`${row.callsign}-${index}`}>
            <td class="col-pos drox-pos">{row.position ?? "—"}</td>
            <td class="col-pilot">{row.callsign}</td>
            <td class="col-time">{toSecondsMs(row.holeshotMs, "-")}</td>
            {consecutives && (
              <td class="col-time">{formatConsecutive(row.consecutivesBase, row.consecutivesMs, "-")}</td>
            )}
            <td class="col-laps">
              <LapTimes row={row} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function LastHeatResultsOverlay({ runtime }: { runtime: OverlayRuntimeConfig }) {
  const { connection, leaderboard, currentLaps, raceStatus } = useRaceState();
  const [snapshot, setSnapshot] = useState<ResultSnapshot | null>(() => loadSnapshot());
  const signatureRef = useRef(snapshotSignature(snapshot));

  // Only a finished race (status DONE) updates the snapshot: never a running
  // race, and never the empty data after the race is saved or cleared.
  const isDone = raceStatus?.status === RACE_DONE;
  useEffect(() => {
    if (!isDone) return;
    const next = buildSnapshot(leaderboard, currentLaps, runtime.consecutivesCount);
    const signature = snapshotSignature(next);
    if (!next || signature === signatureRef.current) return;
    signatureRef.current = signature;
    setSnapshot(next);
    saveSnapshot(next);
  }, [isDone, leaderboard, currentLaps, runtime.consecutivesCount]);

  const title = snapshot?.heatName
    ? `${t("Last Heat Results")} – ${snapshot.heatName}`
    : t("Last Heat Results");

  return (
    <DroxPage
      theme={runtime.theme}
      connection={connection}
      pageClass="page-last-heat-results"
      lead={t("Results")}
      title={title}
    >
      {snapshot ? (
        <>
          <p class="round-type">
            {t("Round Type")}: {t(ROUND_TYPE_LABELS[snapshot.roundType])}
          </p>
          <ResultsTable snapshot={snapshot} />
        </>
      ) : (
        <DroxEmpty text={t("There is no saved race data available to view.")} />
      )}
    </DroxPage>
  );
}
