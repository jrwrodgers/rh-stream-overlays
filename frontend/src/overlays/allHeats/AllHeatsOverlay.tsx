import { useEffect, useRef, useState } from "preact/hooks";
import { DroxEmpty, DroxPage } from "../../components/drox/DroxPage";
import { t } from "../../core/i18n";
import type { OverlayRuntimeConfig } from "../../core/overlayRuntime";
import { asNumber, asRecord, asString, objectValues } from "../../core/primitives";
import { useRaceState } from "../../core/raceStore";
import { formatConsecutive } from "../../themes/drox/format";

const ROUNDS_PER_PAGE = 10;
const PAGE_INTERVAL_MS = 8_000;

type RoundResult = { laps: number; ms: number } | null;

type PilotRow = {
  callsign: string;
  /** Round number → result; null means flew without a valid consecutive (DNF). */
  rounds: Record<string, RoundResult>;
  best: RoundResult;
  bestRound: number | null;
};

type AllHeatsData = { className: string; maxRounds: number; rows: PilotRow[] };

function parseResult(value: unknown): RoundResult {
  const record = asRecord(value);
  const laps = asNumber(record.laps);
  const ms = asNumber(record.ms);
  return laps !== null && ms !== null ? { laps, ms } : null;
}

function parsePayload(payload: unknown): AllHeatsData {
  const raw = asRecord(payload);
  const rows = objectValues(raw.rows).map((value) => {
    const row = asRecord(value);
    const rounds: Record<string, RoundResult> = {};
    Object.entries(asRecord(row.rounds)).forEach(([round, result]) => {
      rounds[round] = parseResult(result);
    });
    return {
      callsign: asString(row.callsign) ?? "—",
      rounds,
      best: parseResult(row.best),
      bestRound: asNumber(row.best_round),
    };
  });
  return {
    className: asString(raw.class_name) ?? "",
    maxRounds: asNumber(raw.max_rounds) ?? 0,
    rows,
  };
}

function dataUrl(theme: string, classId: number): string {
  return `/stream/overlay/${encodeURIComponent(theme)}/leaderboard/${classId}/all_heats/data`;
}

/** "3/38.912" with a line-break opportunity after the slash for narrow columns. */
function Consecutive({ result }: { result: { laps: number; ms: number } }) {
  const [laps, time] = formatConsecutive(result.laps, result.ms).split("/");
  return time === undefined ? <>{laps}</> : <>{laps}/<wbr />{time}</>;
}

function RoundCell({ row, round }: { row: PilotRow; round: number }) {
  const key = String(round);
  if (!(key in row.rounds)) return <td class="col-round drox-muted">-</td>;
  const result = row.rounds[key];
  if (result === null) return <td class="col-round drox-muted">DNF</td>;
  const isBest = row.bestRound === round;
  return (
    <td class={`col-round${isBest ? " best-round" : ""}`}>
      <Consecutive result={result} />
    </td>
  );
}

export function AllHeatsOverlay({ runtime }: { runtime: OverlayRuntimeConfig }) {
  const { connection, currentHeat, resultData } = useRaceState();
  const classId =
    runtime.classId && runtime.classId > 0 ? runtime.classId : currentHeat?.heatClassId ?? null;
  const [data, setData] = useState<AllHeatsData | null>(null);
  const [failed, setFailed] = useState(false);
  const requestRef = useRef(0);

  // Refetch whenever saved results change (result_data) or the class changes.
  useEffect(() => {
    if (classId === null) return;
    const request = ++requestRef.current;
    const controller = new AbortController();
    fetch(dataUrl(runtime.theme, classId), { cache: "no-store", signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((payload: unknown) => {
        // Ignore responses that arrive after a newer request.
        if (request !== requestRef.current) return;
        if (asNumber(asRecord(payload).class_id) !== classId) return;
        setData(parsePayload(payload));
        setFailed(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || request !== requestRef.current) return;
        console.warn("[stream_overlays] all heats data failed", error);
        setFailed(true);
      });
    return () => controller.abort();
  }, [runtime.theme, classId, resultData]);

  // Clear rows from a previous class while the new class loads.
  useEffect(() => setData(null), [classId]);

  const roundCount = data?.maxRounds ?? 0;
  const pageCount = Math.max(1, Math.ceil(roundCount / ROUNDS_PER_PAGE));
  const [pageIndex, setPageIndex] = useState(0);

  // Page timer depends only on the page count, so new data keeps the page and timer.
  useEffect(() => {
    if (pageCount <= 1) {
      setPageIndex(0);
      return;
    }
    const interval = setInterval(() => setPageIndex((index) => (index + 1) % pageCount), PAGE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [pageCount]);

  const page = Math.min(pageIndex, pageCount - 1);
  const firstRound = page * ROUNDS_PER_PAGE + 1;
  const rounds = Array.from({ length: ROUNDS_PER_PAGE }, (_, index) => firstRound + index);

  let body;
  if (!data) {
    body = <DroxEmpty text={failed ? t("Results are unavailable.") : t("Loading…")} />;
  } else if (data.rows.length === 0) {
    body = <DroxEmpty text={t("There is no saved race data available to view.")} />;
  } else {
    body = (
      <table class="drox-table all-heats-table">
        <colgroup>
          <col style={{ width: "20%" }} />
          <col style={{ width: "14%" }} />
          {rounds.map((round) => (
            <col key={round} style={{ width: "6.6%" }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th class="col-pilot">{t("Pilot")}</th>
            <th>{t("Best Time")}</th>
            {rounds.map((round) => (
              <th class="col-round" key={round}>{`R${round}`}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, index) => (
            <tr key={`${row.callsign}-${index}`}>
              <td class="col-pilot">{row.callsign}</td>
              <td class="col-best">{row.best ? <Consecutive result={row.best} /> : "-"}</td>
              {rounds.map((round) => (
                <RoundCell key={round} row={row} round={round} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <DroxPage
      theme={runtime.theme}
      connection={connection}
      pageClass="page-all-heats"
      lead={t("Leaderboard")}
      title={t("Fastest Consecutive Laps")}
      chips={[data?.className, pageCount > 1 ? `R${firstRound}–R${Math.min(firstRound + ROUNDS_PER_PAGE - 1, roundCount)}` : null]}
    >
      <p class="drox-section-label">{t("Pilot consecutive results by round")}</p>
      {body}
    </DroxPage>
  );
}
