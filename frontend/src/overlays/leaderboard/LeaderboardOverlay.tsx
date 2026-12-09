import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { ConnectionWarning } from "../../components/ConnectionWarning";
import { t } from "../../core/i18n";
import type { OverlayRuntimeConfig } from "../../core/overlayRuntime";
import { asRecord, asString } from "../../core/primitives";
import { useRaceState } from "../../core/raceStore";
import {
  selectClassResults,
  selectOverallResults,
  type ClassResults,
  type OverallResults,
  type RankField,
} from "../../core/resultDataSelectors";
import type { LeaderboardEntry } from "../../core/rotorhazardTypes";
import { formatConsecutive, secondsFrom } from "../../themes/drox/format";
import { getThemeConfig, themePageClasses } from "../../themes/index";

const PAGE_INTERVAL_MS = 10_000;
const ENTRY_ANIM_STEP_MS = 100;

type Props = { runtime: OverlayRuntimeConfig; view: "overall" | "class" };

/** DROx shows times as S.mmm, sources defensively, and uses the Apex canvas markup. */
type Variant = { drox: boolean; pageSize: number };

// --- shared helpers ---

function positionColor(pos: number | null): string {
  if (pos === 1) return "gold";
  if (pos === 2) return "silver";
  if (pos === 3) return "#cd7f32";
  return "darkorange";
}

function PositionBox({
  position,
  variant,
  extraClass = "",
}: {
  position: number | null;
  variant: Variant;
  extraClass?: string;
}) {
  if (variant.drox) {
    // Colours come from CSS (--drox-podium-*, --drox-position-default).
    const podium = position !== null && position >= 1 && position <= 3 ? ` podium-${position}` : "";
    return (
      <div class={`${extraClass}position${podium}`}>
        <p>{position ?? "—"}</p>
      </div>
    );
  }
  return (
    <div class={`${extraClass}position`} style={{ backgroundColor: positionColor(position) }}>
      <p>{position}</p>
    </div>
  );
}

/** Page frame: DDS markup for DDS, Apex canvas markup for DROx. */
function Shell({
  variant,
  title,
  headerRight,
  children,
}: {
  variant: Variant;
  title: string;
  headerRight?: ComponentChildren;
  children: ComponentChildren;
}) {
  if (variant.drox) {
    return (
      <main class="page-streamheat theme-apex theme-drox page-streamclass">
        <div class="apex-canvas leaderboard-canvas">
          <div id="header" class="apex-header leaderboard-header">
            <div class="left apex-header__primary">
              <p class="lead-label">{t("Leaderboard")}</p>
              <h1 id="title">{title}</h1>
            </div>
            {headerRight}
          </div>
          <section class="apex-body leaderboard-body">{children}</section>
        </div>
      </main>
    );
  }
  return (
    <main class="page-streamclass">
      <div class="container">
        <div id="header">
          <div class="left">
            <h1 id="title">{title}</h1>
          </div>
          {headerRight}
        </div>
        {children}
      </div>
    </main>
  );
}

function NoData({ variant }: { variant: Variant }) {
  if (variant.drox) {
    return (
      <Shell variant={variant} title={t("No Data")}>
        <div class="leaderboard" id="leaderboard">
          <p class="drox-empty">{t("There is no saved race data available to view.")}</p>
        </div>
      </Shell>
    );
  }
  return (
    <main class="page-streamclass">
      <div class="container">
        <div id="header">
          <h1>No Data</h1>
        </div>
        <div class="leaderboard" id="leaderboard">
          <p>There is no saved race data available to view.</p>
        </div>
      </div>
    </main>
  );
}

/** A stable key for the rows' content, so paging only resets when the data really changes. */
function entriesSignature(title: string, displayType: string, entries: LeaderboardEntry[]): string {
  return JSON.stringify([title, displayType, entries.map((e) => e.raw)]);
}

function rankFieldValue(entry: LeaderboardEntry, field: RankField): string {
  const value = entry.raw[field.name];
  if (value === null || value === undefined || value === "") return "—";
  return typeof value === "object" ? "—" : String(value);
}

// --- overall view ---

function OverallEntry({
  entry,
  animDelay,
  rankFields,
  variant,
}: {
  entry: LeaderboardEntry;
  animDelay: number;
  rankFields: RankField[];
  variant: Variant;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), animDelay);
    return () => clearTimeout(timer);
  }, [animDelay]);

  if (variant.drox) {
    return (
      <div class={`entry${visible ? " show" : ""}`}>
        <PositionBox position={entry.position} variant={variant} />
        <div class="pilot-info-wrap">
          <p class="pilot_name">{entry.callsign ?? "—"}</p>
          {rankFields.map((field, index) => (
            <p class={index === 0 ? "points-total" : "points-per-heat"} key={field.name}>
              {`${field.label || field.name}: ${rankFieldValue(entry, field)}`}
            </p>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div class={`entry${visible ? " show" : ""}`}>
      <PositionBox position={entry.position} variant={variant} extraClass="box " />
      <p class="pilot_name">{entry.callsign ?? "—"}</p>
    </div>
  );
}

function OverallView({ results, variant }: { results: OverallResults; variant: Variant }) {
  const { entries, rankFields, title } = results;
  const columnSize = variant.pageSize;
  const columns: LeaderboardEntry[][] = [[], [], [], []];
  entries
    .slice(0, columnSize * 4)
    .forEach((entry, index) => columns[Math.floor(index / columnSize)].push(entry));

  return (
    <Shell variant={variant} title={title}>
      <div class="leaderboard" id="leaderboard">
        {columns.map((column, columnIndex) => (
          <div class="column" key={columnIndex}>
            {column.map((entry, entryIndex) => (
              <OverallEntry
                key={`${entry.node ?? "x"}-${entry.callsign ?? entryIndex}`}
                entry={entry}
                rankFields={rankFields}
                variant={variant}
                animDelay={ENTRY_ANIM_STEP_MS * (columnIndex * columnSize + entryIndex)}
              />
            ))}
          </div>
        ))}
      </div>
    </Shell>
  );
}

// --- class view ---

type DisplayType = ClassResults["displayType"];

function columnCount(displayType: DisplayType, rankFields: RankField[]): number {
  if (displayType === "ranking") return Math.max(rankFields.length, 1);
  if (displayType === "by_race_time") return 3;
  return 2;
}

function gridTemplate(displayType: DisplayType, rankFields: RankField[]): string {
  return `repeat(${columnCount(displayType, rankFields)}, 1fr)`;
}

function headerLabels(displayType: DisplayType, rankFields: RankField[]): string[] {
  if (displayType === "ranking") return rankFields.map((field) => (field.label || field.name).toUpperCase());
  if (displayType === "by_race_time") return ["LAPS", "AVG", "TOTAL"];
  if (displayType === "by_fastest_lap") return ["FASTEST LAP", "SOURCE"];
  if (displayType === "by_consecutives") return ["CONSECUTIVE", "SOURCE"];
  return [];
}

/** "{heat} / Round {n}", or "—" when RotorHazard sends no source. Never throws. */
function formatSource(value: unknown): string {
  const source = asRecord(value);
  const name = asString(source.displayname);
  if (!name) return "—";
  const round = source.round;
  return round === null || round === undefined ? name : `${name} / Round ${String(round)}`;
}

function EntryStats({
  entry,
  displayType,
  rankFields,
  variant,
}: {
  entry: LeaderboardEntry;
  displayType: DisplayType;
  rankFields: RankField[];
  variant: Variant;
}) {
  const raw = entry.raw;
  const style = { gridTemplateColumns: gridTemplate(displayType, rankFields) };

  if (displayType === "ranking") {
    return (
      <div class="right" style={style}>
        {rankFields.map((field) => (
          <p class="rank-field" key={field.name}>
            {rankFieldValue(entry, field)}
          </p>
        ))}
      </div>
    );
  }
  if (displayType === "by_race_time") {
    return (
      <div class="right" style={style}>
        <p class="laps">{entry.laps ?? "—"}</p>
        <p class="avg">
          {variant.drox ? secondsFrom(raw.average_lap_raw, raw.average_lap) : String(raw.average_lap ?? "—")}
        </p>
        <p class="total_time">
          {variant.drox ? secondsFrom(raw.total_time_raw, raw.total_time) : entry.totalTime ?? "—"}
        </p>
      </div>
    );
  }
  if (displayType === "by_fastest_lap") {
    return (
      <div class="right" style={style}>
        <p class="fastest_lap">
          {variant.drox ? secondsFrom(raw.fastest_lap_raw, raw.fastest_lap) : String(raw.fastest_lap ?? "—")}
        </p>
        <p class="source">{formatSource(raw.fastest_lap_source)}</p>
      </div>
    );
  }
  if (displayType === "by_consecutives") {
    return (
      <div class="right" style={style}>
        <p class="consecutive">
          {variant.drox
            ? formatConsecutive(raw.consecutives_base, raw.consecutives_raw ?? raw.consecutives)
            : `${raw.consecutives_base ?? "—"}/${raw.consecutives ?? "—"}`}
        </p>
        <p class="source">{formatSource(raw.consecutives_source)}</p>
      </div>
    );
  }
  return null;
}

function ClassEntry({
  entry,
  displayType,
  rankFields,
  animDelay,
  hiding,
  variant,
}: {
  entry: LeaderboardEntry;
  displayType: DisplayType;
  rankFields: RankField[];
  animDelay: number;
  hiding: boolean;
  variant: Variant;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (hiding && !variant.drox) {
      setVisible(false);
      return;
    }
    // DROx hides rows in the same staggered order they appeared.
    const timer = setTimeout(() => setVisible(!hiding), animDelay);
    return () => clearTimeout(timer);
  }, [animDelay, hiding, variant.drox]);
  const hideClass = hiding && (!variant.drox || !visible) ? " hide" : "";
  return (
    <div class={`entry${visible ? " show" : ""}${hideClass}`}>
      <PositionBox position={entry.position} variant={variant} />
      <div class="info">
        <div class="left">
          <p class="pilot_name">{entry.callsign ?? "—"}</p>
        </div>
        <EntryStats entry={entry} displayType={displayType} rankFields={rankFields} variant={variant} />
      </div>
    </div>
  );
}

function ClassView({ results, variant }: { results: ClassResults; variant: Variant }) {
  const { title, entries, displayType, rankFields } = results;
  const pageSize = variant.pageSize;
  const hideSettleMs = ENTRY_ANIM_STEP_MS * pageSize + 500;
  const [pageIndex, setPageIndex] = useState(0);
  const [hiding, setHiding] = useState(false);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pageCount = Math.max(1, Math.ceil(entries.length / pageSize));
  const paginated = entries.length > pageSize;
  const page = Math.min(pageIndex, pageCount - 1);
  const paged = entries.slice(page * pageSize, (page + 1) * pageSize);
  const start = page * pageSize + 1;
  const end = Math.min((page + 1) * pageSize, entries.length);
  const signature = entriesSignature(title, displayType, entries);

  // New data: back to page 1, and (below) the timer restarts.
  useEffect(() => {
    setPageIndex(0);
    setHiding(false);
  }, [signature]);

  useEffect(() => {
    if (!paginated) return;
    const interval = setInterval(() => {
      setHiding(true);
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = setTimeout(() => {
        setPageIndex((index) => (index + 1) % pageCount);
        setHiding(false);
        hideTimeoutRef.current = null;
      }, hideSettleMs);
    }, PAGE_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      if (hideTimeoutRef.current) {
        clearTimeout(hideTimeoutRef.current);
        hideTimeoutRef.current = null;
      }
    };
  }, [signature, paginated, pageCount, hideSettleMs]);

  const labels = headerLabels(displayType, rankFields);
  const headerRight = (
    <div
      class="right"
      style={{ gridTemplateColumns: labels.length > 0 ? gridTemplate(displayType, rankFields) : undefined }}
    >
      {labels.map((label) => (
        <p class="label" key={label}>
          {label}
        </p>
      ))}
    </div>
  );

  return (
    <Shell variant={variant} title={title} headerRight={headerRight}>
      <div class="leaderboard" id="leaderboard">
        {paged.map((entry, index) => (
          <ClassEntry
            key={`${page}-${entry.node ?? "x"}-${entry.callsign ?? index}`}
            entry={entry}
            displayType={displayType}
            rankFields={rankFields}
            animDelay={ENTRY_ANIM_STEP_MS * index}
            hiding={hiding}
            variant={variant}
          />
        ))}
      </div>
      {paginated &&
        (variant.drox ? (
          <div id="currentIndexIndicator">
            <span class="indicator-long">
              {t("Showing")} {start}–{end} {t("of")} {entries.length}
            </span>
            <span class="indicator-short">
              {start}–{end}/{entries.length}
            </span>
          </div>
        ) : (
          <div id="currentIndexIndicator">
            Showing {start}–{end} of {entries.length}
          </div>
        ))}
    </Shell>
  );
}

// --- main component ---

export function LeaderboardOverlay({ runtime, view }: Props) {
  const { connection, currentHeat, resultData } = useRaceState();
  const theme = getThemeConfig(runtime.theme);
  const variant: Variant = { drox: theme.name === "drox", pageSize: theme.leaderboardPageSize };

  useEffect(() => {
    if (!variant.drox) return;
    const classes = themePageClasses(runtime.theme);
    document.documentElement.classList.add(...classes);
    return () => document.documentElement.classList.remove(...classes);
  }, [runtime.theme, variant.drox]);

  const options = { useRanking: variant.drox };
  const content =
    view === "class"
      ? (() => {
          const results = selectClassResults(resultData, runtime.classId, currentHeat, options);
          return results ? <ClassView results={results} variant={variant} /> : <NoData variant={variant} />;
        })()
      : (() => {
          const results = selectOverallResults(resultData, runtime.classId, currentHeat, options);
          return results ? <OverallView results={results} variant={variant} /> : <NoData variant={variant} />;
        })();

  return (
    <>
      <ConnectionWarning connection={connection} />
      {content}
    </>
  );
}
