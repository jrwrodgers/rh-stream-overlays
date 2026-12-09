import { useEffect, useRef, useState } from "preact/hooks";
import { DroxEmpty, DroxPage } from "../../components/drox/DroxPage";
import { t } from "../../core/i18n";
import type { OverlayRuntimeConfig } from "../../core/overlayRuntime";
import { asNumber, asRecord, asString, objectValues } from "../../core/primitives";
import { useRaceState } from "../../core/raceStore";
import type { NormalizedCollection, NormalizedFrequencyData, RawRecord } from "../../core/rotorhazardTypes";

const ROTATE_INTERVAL_MS = 12_000;
const UNCLASSIFIED_KEY = "unclassified";

type SeatCell = { nodeIndex: number; callsign: string; band: string; color: string };
type HeatCard = { id: number; name: string; seats: SeatCell[] };
type ClassSection = { key: string; name: string; heats: HeatCard[] };

type FreqGlobals = typeof globalThis & {
  freq?: { getFObjbyFData?: (fdata: unknown) => Record<string, unknown> | null };
};

function byOrderThenName(
  a: { order: number | null; name: string; id: number },
  b: { order: number | null; name: string; id: number }
): number {
  const orderA = a.order ?? Number.MAX_SAFE_INTEGER;
  const orderB = b.order ?? Number.MAX_SAFE_INTEGER;
  if (orderA !== orderB) return orderA - orderB;
  const byName = a.name.localeCompare(b.name, undefined, { numeric: true });
  return byName !== 0 ? byName : a.id - b.id;
}

function seatBand(frequencyData: NormalizedFrequencyData | null, nodeIndex: number): string {
  const fdata = asRecord(frequencyData?.frequenciesByNode[String(nodeIndex)]);
  const band = asString(fdata.band);
  const channel = asNumber(fdata.channel);
  return band && channel !== null ? `${band}${channel}` : "";
}

/** Seat colour: frequency colour, then pilot colour, then the theme's seat hue (used as is). */
function seatColor(frequencyData: NormalizedFrequencyData | null, nodeIndex: number, pilot: RawRecord): string {
  const fdata = frequencyData?.frequenciesByNode[String(nodeIndex)];
  const fObj = fdata ? (globalThis as FreqGlobals).freq?.getFObjbyFData?.(fdata) : null;
  const frequencyColor = asString(asRecord(fObj).color);
  if (frequencyColor) return frequencyColor;
  const pilotColor = asString(pilot.color);
  if (pilotColor) return pilotColor;
  return `hsl(var(--hue_${nodeIndex}, 190), var(--sat_${nodeIndex}, 100%), var(--lum_${nodeIndex}_low, 50%))`;
}

function buildSections(
  heatData: NormalizedCollection | null,
  classData: NormalizedCollection | null,
  pilotData: NormalizedCollection | null,
  frequencyData: NormalizedFrequencyData | null,
  numNodes: number | null,
  pinnedClassId: number | null
): ClassSection[] {
  const groups = new Map<string, { classId: number | null; heats: { order: number | null; name: string; id: number; card: HeatCard }[] }>();

  (heatData?.items ?? []).forEach((heat) => {
    const id = asNumber(heat.id);
    if (id === null) return;
    const classId = asNumber(heat.class_id);
    if (pinnedClassId !== null && classId !== pinnedClassId) return;

    const slotsByNode = new Map<number, RawRecord>();
    objectValues(heat.slots).map(asRecord).forEach((slot) => {
      const nodeIndex = asNumber(slot.node_index);
      if (nodeIndex !== null) slotsByNode.set(nodeIndex, slot);
    });
    const seatCount = numNodes && numNodes > 0 ? numNodes : Math.max(-1, ...slotsByNode.keys()) + 1;
    const seats: SeatCell[] = [];
    let pilots = 0;
    for (let nodeIndex = 0; nodeIndex < seatCount; nodeIndex += 1) {
      const pilotId = asNumber(slotsByNode.get(nodeIndex)?.pilot_id);
      const pilot = pilotId ? asRecord(pilotData?.byId[String(pilotId)]) : {};
      const callsign = asString(pilot.callsign) ?? "";
      if (callsign) pilots += 1;
      seats.push({
        nodeIndex,
        callsign,
        band: seatBand(frequencyData, nodeIndex),
        color: seatColor(frequencyData, nodeIndex, pilot),
      });
    }
    if (pilots === 0) return; // Heats with no pilots are hidden.

    const name = asString(heat.displayname) ?? asString(heat.name) ?? `${t("Heat")} ${id}`;
    const key = classId ? String(classId) : UNCLASSIFIED_KEY;
    const group = groups.get(key) ?? { classId, heats: [] };
    group.heats.push({ order: asNumber(heat.order), name, id, card: { id, name, seats } });
    groups.set(key, group);
  });

  const sections = [...groups.entries()].map(([key, group]) => {
    const raceClass = group.classId ? asRecord(classData?.byId[String(group.classId)]) : {};
    const name =
      key === UNCLASSIFIED_KEY
        ? t("Unclassified")
        : asString(raceClass.displayname) ?? asString(raceClass.name) ?? `${t("Class")} ${group.classId}`;
    return {
      sort: { order: key === UNCLASSIFIED_KEY ? Infinity : asNumber(raceClass.order), name, id: group.classId ?? 0 },
      section: { key, name, heats: group.heats.sort(byOrderThenName).map((heat) => heat.card) },
    };
  });

  return sections
    .sort((a, b) => {
      // "Unclassified" always comes last.
      if (a.section.key === UNCLASSIFIED_KEY) return 1;
      if (b.section.key === UNCLASSIFIED_KEY) return -1;
      return byOrderThenName(a.sort, b.sort);
    })
    .map((entry) => entry.section);
}

function HeatBlock({ heat }: { heat: HeatCard }) {
  const columns = { gridTemplateColumns: `repeat(${heat.seats.length}, minmax(0, 1fr))` };
  return (
    <div class="schedule-heat drox-row">
      <h3 class="schedule-heat__title">{heat.name}</h3>
      <div class="schedule-grid" style={columns}>
        {heat.seats.map((seat) => (
          <div class="schedule-seat" key={`seat-${seat.nodeIndex}`}>
            {t("Seat")} {seat.nodeIndex + 1}
          </div>
        ))}
        {heat.seats.map((seat) => (
          <div
            class={`schedule-pilot${seat.callsign ? "" : " empty"}`}
            key={`pilot-${seat.nodeIndex}`}
            style={{ "--seat-color": seat.color }}
          >
            {seat.callsign || "—"}
          </div>
        ))}
        {heat.seats.map((seat) => (
          <div class={`schedule-band${seat.band ? "" : " drox-muted"}`} key={`band-${seat.nodeIndex}`}>
            {seat.band || "—"}
          </div>
        ))}
      </div>
    </div>
  );
}

export function HeatScheduleOverlay({ runtime }: { runtime: OverlayRuntimeConfig }) {
  const { connection, heatData, classData, pilotData, frequencyData } = useRaceState();
  const pinnedClassId = runtime.classId && runtime.classId > 0 ? runtime.classId : null;
  const sections = buildSections(heatData, classData, pilotData, frequencyData, runtime.numNodes, pinnedClassId);

  // Track the shown class by key, so new heat data keeps the current page.
  const [currentKey, setCurrentKey] = useState<string | null>(null);
  const sectionKeysRef = useRef<string[]>([]);
  sectionKeysRef.current = sections.map((section) => section.key);
  const rotating = pinnedClassId === null && sections.length > 1;

  // The timer depends only on whether we rotate, so data updates don't reset it.
  useEffect(() => {
    if (!rotating) return;
    const interval = setInterval(() => {
      setCurrentKey((key) => {
        const keys = sectionKeysRef.current;
        if (keys.length === 0) return null;
        // No key (or a removed class) means the first class is showing.
        const index = key === null ? 0 : Math.max(0, keys.indexOf(key));
        return keys[(index + 1) % keys.length];
      });
    }, ROTATE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [rotating]);

  // If the shown class no longer exists, fall back to the first one.
  const currentIndex = Math.max(0, sections.findIndex((section) => section.key === currentKey));
  const current = sections[currentIndex] ?? null;

  const filterLabel = current
    ? rotating
      ? `${current.name} (${currentIndex + 1}/${sections.length})`
      : current.name
    : null;

  return (
    <DroxPage
      theme={runtime.theme}
      connection={connection}
      pageClass="page-heat-schedule"
      lead={t("Schedule")}
      title={t("Heat Schedule")}
      chips={[runtime.eventName, filterLabel]}
    >
      {current ? (
        <div class="schedule-class" key={current.key}>
          <h2 class="schedule-class__title">{current.name}</h2>
          <div class="schedule-heats">
            {current.heats.map((heat) => (
              <HeatBlock heat={heat} key={heat.id} />
            ))}
          </div>
        </div>
      ) : (
        <DroxEmpty text={heatData ? t("No heats with pilots to show.") : t("Loading…")} />
      )}
    </DroxPage>
  );
}
