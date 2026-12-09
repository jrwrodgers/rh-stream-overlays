import { asNumber, asRecord, asString, objectValues } from "./primitives";
import type { LeaderboardEntry, NormalizedCurrentHeat, RawRecord } from "./rotorhazardTypes";

export type ClassLeaderboardDisplayType =
  | "by_consecutives"
  | "by_fastest_lap"
  | "by_race_time"
  | string;

/** A column from a RotorHazard ranking method, e.g. { name: "points", label: "Points" }. */
export type RankField = { label: string; name: string };

export type OverallResults = {
  className: string;
  entries: LeaderboardEntry[];
  rankFields: RankField[];
  title: string;
};

export type ClassResults = {
  className: string;
  /** Primary leaderboard key, or "ranking" when the class uses a ranking method. */
  displayType: ClassLeaderboardDisplayType;
  entries: LeaderboardEntry[];
  rankFields: RankField[];
  title: string;
};

type ClassRanking = { entries: LeaderboardEntry[]; rankFields: RankField[] };

/** Rows and columns from a class's ranking (points formats), or null when it has none. */
function selectRanking(currentClass: RawRecord): ClassRanking | null {
  const ranking = asRecord(currentClass.ranking);
  const entries = objectValues(ranking.ranking)
    .map(normalizeSavedEntry)
    .filter((e): e is LeaderboardEntry => e !== null);
  if (entries.length === 0) return null;
  const rankFields = objectValues(asRecord(ranking.meta).rank_fields)
    .map(asRecord)
    .map((field) => ({ label: asString(field.label) ?? "", name: asString(field.name) ?? "" }))
    .filter((field) => field.name !== "");
  return { entries, rankFields };
}

function normalizeSavedEntry(value: unknown): LeaderboardEntry | null {
  const raw = asRecord(value);
  if (Object.keys(raw).length === 0) return null;
  return {
    callsign: asString(raw.callsign),
    lastLap: asString(raw.last_lap),
    laps: asNumber(raw.laps),
    node: asNumber(raw.node),
    position: asNumber(raw.position),
    totalTime: asString(raw.total_time),
    raw,
  };
}

function resolveClassId(
  requestedClassId: number | null,
  currentHeat: NormalizedCurrentHeat | null
): number | null {
  if (requestedClassId && requestedClassId > 0) return requestedClassId;
  return currentHeat?.heatClassId ?? null;
}

function resolveClass(
  resultData: RawRecord,
  classId: number
): RawRecord | null {
  const classes = asRecord(resultData.classes);
  const entry = classes[String(classId)] ?? classes[classId as unknown as string];
  const record = asRecord(entry);
  return Object.keys(record).length > 0 ? record : null;
}

export function selectOverallResults(
  resultData: RawRecord | null,
  requestedClassId: number | null,
  currentHeat: NormalizedCurrentHeat | null,
  { useRanking = false }: { useRanking?: boolean } = {}
): OverallResults | null {
  if (!resultData || Object.keys(asRecord(resultData.heats)).length === 0) return null;

  const classId = resolveClassId(requestedClassId, currentHeat);
  if (classId === null) return null;

  const currentClass = resolveClass(resultData, classId);
  if (!currentClass) return null;

  const name = asString(currentClass.name);
  const fallbackId = asNumber(currentClass.id) ?? classId;
  const className = name ?? `Class ${fallbackId}`;
  const title = `${className} - Overall Ranking`;

  const ranking = useRanking ? selectRanking(currentClass) : null;
  if (ranking) return { className, ...ranking, title };

  const leaderboard = asRecord(currentClass.leaderboard);
  const meta = asRecord(leaderboard.meta);
  const primary = asString(meta.primary_leaderboard);
  const entries = objectValues(primary ? leaderboard[primary] : null)
    .map(normalizeSavedEntry)
    .filter((e): e is LeaderboardEntry => e !== null);

  return { className, entries, rankFields: [], title };
}

export function selectClassResults(
  resultData: RawRecord | null,
  requestedClassId: number | null,
  currentHeat: NormalizedCurrentHeat | null,
  { useRanking = false }: { useRanking?: boolean } = {}
): ClassResults | null {
  if (!resultData || Object.keys(asRecord(resultData.heats)).length === 0) return null;

  const classId = resolveClassId(requestedClassId, currentHeat);
  if (classId === null) return null;

  const currentClass = resolveClass(resultData, classId);
  if (!currentClass) return null;

  const name = asString(currentClass.name);
  const fallbackId = asNumber(currentClass.id) ?? classId;
  const className = name ?? `Class ${fallbackId}`;
  const title = `Leaderboard - ${className}`;

  const ranking = useRanking ? selectRanking(currentClass) : null;
  if (ranking) return { className, displayType: "ranking", ...ranking, title };

  const leaderboard = asRecord(currentClass.leaderboard);
  const meta = asRecord(leaderboard.meta);
  const displayType = asString(meta.primary_leaderboard) ?? "by_race_time";
  const entries = objectValues(leaderboard[displayType])
    .map(normalizeSavedEntry)
    .filter((e): e is LeaderboardEntry => e !== null);

  return { className, displayType, entries, rankFields: [], title };
}
