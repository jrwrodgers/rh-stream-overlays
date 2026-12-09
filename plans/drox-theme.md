# DROx theme: specification

Status: draft for review
Source of truth for the current look and behaviour: branch `drox-legacy` (commit `2e8bdaf`), the jQuery implementation.
Target: upstream `develop` after the Preact migration (#354), as theme `drox`.

This document describes what DROx **should** look like and do. Where the legacy code has a bug, the spec describes the intended behaviour and lists the legacy behaviour under *Do not port*.

---

## 1. Scope

DROx is a broadcast overlay set for RotorHazard races. It is based on the Apex visual language: dark glass panels, a cyan accent, Orbitron and Rajdhani type, and pilot colours from the active heat. It also adds overlays for consecutive-lap racing and for running an event: lap progress, last heat results, results by round, and the heat schedule.

| # | Overlay | Upstream equivalent | Work needed |
|---|---------|---------------------|-------------|
| 1 | Node (per seat) | `node` | Theme config + `css/drox/node.css` + small component options |
| 2 | Topbar | `topbar` | Theme config + `css/drox/topbar.css` (Apex re-export) |
| 3 | Upcoming heat | `heat` | `css/drox/heat.css` (Apex re-export) |
| 4 | Leaderboard: class | `leaderboard-class` | `css/drox/leaderboard/class.css` + fixes in shared component |
| 5 | Leaderboard: overall | `leaderboard-overall` | `css/drox/leaderboard/overall.css` |
| 6 | Last heat results | none | **New overlay** |
| 7 | All heats (consecutives by round) | none | **New overlay** + JSON endpoint |
| 8 | Lap progress | none (TrackDraw is related) | **New overlay** |
| 9 | Heat schedule | none | **New overlay** |
| 10 | TrackDraw map/overview | `trackdraw-*` | `css/drox/trackdraw_map.css` (Apex re-export) |

Out of scope: changing other themes. (Legacy changed Apex and the shared `base.css` socket warning; see §3.6.)

## 2. Target environment

- **Canvas:** OBS browser source at 1920×1080 with a transparent page background. Every overlay must also work at 1280×720; sizes use `clamp()` so both look right.
- **Data:** RotorHazard socket events through upstream's `connectRotorHazardSocket` and `raceStore`. The only REST call is the all-heats JSON endpoint (§5.7).
- **Fonts:** Google Fonts imports (Orbitron, Rajdhani, Oxanium), the same as Apex. If the font server can't be reached (for example, an event with no internet), the overlays fall back to `sans-serif` and still lay out correctly.
- **No RotorHazard pop-ups:** banners and modals are hidden. Upstream #450 already does this for every overlay.

---

## 3. Design language

### 3.1 Tokens

DROx uses the Apex token names (`--apex-*`), so Apex rules can be reused unchanged. `css/drox/tokens.css` defines them once and every DROx stylesheet imports that file.

| Token | Value | Use |
|-------|-------|-----|
| `--apex-bg` | `rgba(25, 30, 40, 0.85)` | Full-page canvases (heat, leaderboards, results, schedule) |
| `--apex-bg-glass` | `rgba(10, 15, 30, 0.75)` | Node info card |
| `--apex-bg-dark` | `rgba(5, 8, 15, 0.92)` | Node card header |
| `--apex-text-primary` | `#ffffff` | |
| `--apex-text-secondary` | `rgba(255,255,255,0.75)` (canvases) / `0.7` (node) | Labels, secondary values |
| `--apex-text-muted` | `rgba(255,255,255,0.5)` | Empty values, separators |
| `--apex-accent` | `#00d9ff` | Accent: borders, lead labels, positions |
| `--apex-accent-glow` | `rgba(0, 217, 255, 0.3)` | |
| `--apex-divider` | `rgba(255,255,255,0.12)` | Table and row dividers |
| `--apex-border` | `rgba(255,255,255,0.15)` | Card borders |
| `--apex-card-shadow` | `0 8px 32px rgba(0,0,0,0.4)` | |
| `--apex-blur` | `blur(12px)` | Backdrop blur on cards (canvases use 20px) |
| `--drox-row-bg` | `rgba(0, 10, 25, 0.8)` | Rows, cards and table backgrounds |
| `--drox-header-cell-bg` | `rgba(0, 217, 255, 0.15)` | Table header cells |
| `--drox-fastest` | `#ff66cc` | Best value in a row of results (glow `rgba(255,102,204,0.5)`) |
| `--drox-highlight-bg` | `rgba(0, 217, 255, 0.2)`, border `rgba(0,217,255,0.35)` | Laps that make up the consecutive window |
| `--drox-finished` | `rgba(127, 255, 127, 0.5)` | Finished-pilot glow (lap progress) |
| `--drox-podium-1/2/3` | `gold` / `silver` / `#cd7f32` | Position boxes 1–3 |
| `--drox-position-default` | `#1f3b5b` | Position box 4+ |

Pilot colours come from `current_heat.heatNodes[n].activeColor` and are exposed as `--pilot_color` and `--contrast_pilot_color`, as upstream already does.

### 3.2 Typography

| Role | Font | Weight | Size (1080p) | Treatment |
|------|------|--------|--------------|-----------|
| Page title (h1) | Orbitron | 900 | `clamp(3rem, 6vw, 5rem)` (overlays may override, see §5) | Uppercase, `0.05em` tracking, line-height 1 |
| Lead label | Rajdhani | 600 | 1.1rem | Uppercase, `0.3em` tracking, accent colour |
| Section label | Rajdhani | 700 | 1rem | Uppercase, `0.25em` tracking, secondary colour |
| Meta chips | Rajdhani | 600 | 1.1rem | Uppercase, separated by `•` in muted colour |
| Table header | Rajdhani | 700 | 0.82rem (1.22rem for the main columns) | Uppercase, `0.06em` tracking |
| Callsigns | Rajdhani | 700 | 1.2rem (rows), 1.8rem (node card) | Uppercase, ellipsis when too long |
| Positions | Orbitron | 800 | 1.15rem in boxes | |
| Timer / big times | Oxanium (timer), Orbitron (node total) | 700 | 3.2rem / 2.4rem | Tabular numbers |

Every number column uses `font-variant-numeric: tabular-nums` (`"tnum" 1, "lnum" 1`) so digits don't shift as they update.

### 3.3 Surfaces and layout primitives

- **Canvas** (`.apex-canvas`): `width: min(1600px, 96vw)`, padding 2.5rem, 2rem gap, radius 8px, `--apex-bg`, 20px backdrop blur. Centred on a transparent page with 2rem page padding.
- **Header** (`.apex-header`): lead label, then h1, then a row of meta chips, with a 2px accent bottom border and 1.5rem bottom padding.
- **Row / card:** `--drox-row-bg`, a 3px accent left border, radius 6px.
- **Table:** collapsed borders, fixed layout, `--drox-row-bg`, radius 6px, 1px divider between rows, odd rows tinted `rgba(255,255,255,0.02)`, no border under the last row.
- **Position box:** 64px wide, full row height, podium colours (§3.1), Orbitron 800. Text is `#111` on podium colours and `#fff` on the default colour. (Legacy used `#111` on `#1f3b5b`, which is unreadable; do not port.)

### 3.4 Motion

| Name | Spec |
|------|------|
| Row reveal | opacity 0→1 and `translateY(14px)`→0 over 0.6s ease, each row 100ms after the previous |
| Row hide (page change) | Reverse of the reveal, staggered 100ms; the next page shows 500ms after the last row hides |
| Node card in | `slideInLeft` / `slideInRight` 0.6s `cubic-bezier(0.16,1,0.3,1)` (from Apex) |
| New lap row | `slideInLap` 0.4s `cubic-bezier(0.34,1.56,0.64,1)` from `translateX(-30px)` |
| Lap popup (node) | in 0.4s overshoot from `translate(-50%,-30px) scale(0.6)`; hold 2.2s; out 0.3s to `translate(-50%,-20px) scale(0.85)`; 2.9s in total |
| Accent bar | opacity pulse 0.6↔1 over 2s, repeating |

All motion is skipped when `prefers-reduced-motion: reduce` is set (OBS doesn't set it, but the dev launcher can).

### 3.5 Time formatting

| Context | Format | Example |
|---------|--------|---------|
| Lap times, holeshot (all overlays) | `S.mmm`, total seconds with no minutes | `12.345`, `75.120` |
| Node total / fastest | `S.mmm` | `81.002` |
| Consecutive value | `N/S.mmm` | `3/38.912` |
| Results tables (last heat, all heats, leaderboards) | `N/S.mmm`, the same as the node (Q1) | `3/38.912` |

These conversions live in one place, `frontend/src/themes/drox/format.ts` (`toSecondsMs`, `formatConsecutive`). No overlay parses or formats times itself.

### 3.6 Connection warning

Upstream's `ConnectionWarning` component is used unchanged. Legacy restyled it green for every theme with `!important` rules in `main/base.css` and `apex/node.css`. **Do not port that.** DROx keeps its green warning style (Q5), but only in `css/drox/*`, scoped to `[data-theme="drox"]`.

---

## 4. Theme configuration

`frontend/src/themes/drox.ts`:

```ts
export const droxTheme: OverlayThemeConfig = {
  name: "drox",
  nodeAnimation: "drop",           // new value: top-centre compact popup (§5.1)
  showFastestLapHighlight: true,
  leaderboardPageSize: 8,
  lapDisplayLimit: 3,
  showAllLapsWhenNotRunning: true, // new option (§5.1)
  timeFormat: "seconds",           // new option: "clock" (default, other themes) | "seconds"
};
```

`OverlayThemeConfig` gains `name: "drox"`, `nodeAnimation: "drop"`, and the two new optional fields. Other themes leave the new fields unset and behave exactly as before. Each component's `themeConfig()` switch (currently in `NodeOverlay.tsx`) moves to a shared `themes/index.ts` lookup so a new theme is added in one place.

Plugin side (`__init__.py`): add `"DROX"` to `overlays` with `node, topbar, leaderboard, heat, trackdraw_map` and the new feature keys `last_heat_results, all_heats, lap_progress, heat_schedule`. The routes for the new overlays use `@require_theme(<themes with that feature>)`, following the `_LEADERBOARD_THEMES` pattern.

---

## 5. Overlays

The common states apply to every overlay:
- **Loading:** shown until the overlay's required socket data has arrived.
- **No data:** a row-styled panel with the text "There is no saved race data available to view."
- **Disconnected:** upstream `ConnectionWarning`.

### 5.1 Node: `/stream/overlay/drox/node/<seat>`

Layout (from Apex, unchanged):
- Position badge fixed at top-left 30px: Orbitron 900 `clamp(3.8rem, 6.5vw, 9.5rem)` with a superscript ordinal.
- Info card fixed at bottom-right 30px, 320–380px wide:
  - **Header:** callsign (1.8rem, max 200px, ellipsis), then "LAP" and the lap count in pilot colour. Pilot-colour bottom border.
  - **Time display:** Orbitron 2.4rem, centred.
  - **Lap list:** each row is a 52px number box plus a time box (Orbitron 1.6rem); the holeshot is labelled `HS`.
  - **Accent bar:** 4px gradient in pilot colour, pulsing.

DROx differences:
1. **Lap popup ("drop")** at the top centre, 24px from the top: a compact inline pill, `LAP n` (0.85rem label, 1.1rem number) then the time (1.6rem; 1.5rem at ≤1920px wide; 1.3rem at ≤1280px). Padding 10px 24px, 2px border, radius 12px. Shown on each new lap, with the timing from §3.4.
2. **Lap list size:** the last 3 laps while the race is running (`race_status == 1`). Otherwise every lap, in compact rows: 40px number box, 36px row height, 1.15rem time, 5px gap, no slide-in animation.
3. **Times** in `S.mmm` (§3.5) for the lap list, popup and time display.
4. **Time display content** depends on the primary leaderboard:
   - `by_race_time`: total time
   - `by_fastest_lap`: fastest lap
   - Consecutives (`win_condition == 4` or primary `by_consecutives`): `N/S.mmm`
5. **Fastest lap** row filled with pilot colour and contrast text.
6. **Min-lap warning** on any lap other than the holeshot (`lap_number > 0`) that is shorter than the configured minimum lap time.

Consecutive fallback: use the leaderboard's `consecutives_base` / `consecutives` when present. Otherwise compute the best window from `current_laps`, where the window size is RotorHazard's **`consecutivesCount` option** (passed to the page as `data-consecutives-count`, default 3).

Do not port:
- Using `format.number_laps_win` as the consecutive window.
- `min-lap-warning` keyed on list position.
- Fastest-lap highlighting that matches rows by their text.
- Module-level lap counters.

### 5.2 Topbar: `/stream/overlay/drox/topbar`

Identical to Apex:
- 100px bar, `rgba(0,0,0,0.92)` glass, slides in from the top.
- Timer block on the left: min 280px, 40px horizontal padding, Oxanium 3.2rem, 2px accent right edge with a 4px glowing strip.
- Centre: heat title `|` event name, in Rajdhani 2.6rem.

`css/drox/topbar.css` only does `@import "../apex/topbar.css";`.

### 5.3 Upcoming heat: `/stream/overlay/drox/heat/upcoming`

Identical to Apex:
- Lead label "Up Next", heat name as h1.
- Meta chips: event, class, round, format.
- "Seat lineup" grid of slot cards (`repeat(auto-fit, minmax(380px, 1fr))`, 1.5rem gap). Cards use the row style with 2rem 1.75rem padding.

`css/drox/heat.css` only does `@import "../apex/heat.css";`.

### 5.4 Leaderboard, class: `/stream/overlay/drox/leaderboard/<class_id>/class`

`class_id = 0` means "follow the class of the current heat". Any other value pins that class: **class ID only, never a list index.** If the class doesn't exist, show "No data".

- **Header:** lead label "Leaderboard", h1 "Leaderboard – {class name}" (inserted as text, not HTML), 2px accent bottom border. Column labels sit on the right of the header in a grid matching the row stats (0.95rem, secondary colour, uppercase, `0.08em` tracking).
- **Rows:** 64px minimum height, position box (§3.3), callsign (Rajdhani 1.2rem 700) on the left, stats on the right (1rem 600, secondary colour, tabular, right-aligned), 0.65rem gap.
- **Stats by primary leaderboard:**

| Primary | Columns |
|---------|---------|
| `by_race_time` | LAPS · AVG · TOTAL |
| `by_fastest_lap` | FASTEST LAP · SOURCE (`{heat} / Round {n}`) |
| `by_consecutives` | CONSECUTIVE (`N/time`) · SOURCE |
| ranking with points | TOTAL POINTS · POINTS / HEAT |

  SOURCE shows `—` when the source is null; it must never throw.
- **Paging:** 8 rows per page. With more than 8 rows, the page changes every 10s using the hide/reveal motion. The page indicator sits at bottom-right ("Showing 1–8 of 20", or "1–8/20" when the window is ≤720px tall). New data resets to page 1 and **restarts** the timer. When the data fits on one page, the timer is stopped.

Do not port: index-based class lookup, `.html()` with class names, the timer that keeps showing an old class, crashing on a null `*_source`.

### 5.5 Leaderboard, overall: `/stream/overlay/drox/leaderboard/<class_id>/overall`

- **Header:** "{class name} – Overall Ranking".
- **Layout:** 4 columns of up to 8 rows each (32 maximum). Below 1400px wide, 2 columns. Rows use the class-leaderboard style, but the info block is a column: callsign, then for points classes "Total: n" (0.92rem, primary) and "Per heat: H1:x | H2:y" (0.92rem, secondary).
- **Class selection:** the same follow/pin rules as §5.4. A pinned class is **never** replaced by the current heat's class.
- **Ranking data:** classes that only have a `ranking` (points formats) are drawn from the ranking rows, not left blank.

### 5.6 Last heat results: `/stream/overlay/drox/heat/last_heat_results`

Purpose: the full result of the most recently **finished** heat (Q2). While the next heat is running, the overlay keeps showing the previous finished heat.

- **Header:** lead label "Results", h1 "Last Heat Results – {heat name}" at `clamp(1.1rem, 2.8vw, 2.2rem)`, 2px accent bottom border.
- **Round-type line:** 1rem 700 uppercase secondary, e.g. "Round Type: Fastest Consecutive" (or Race Time, Fastest Lap, Cumulative Points per Heat).
- **Table columns and widths:**

| Mode | Columns |
|------|---------|
| Race time / fastest lap | Pos 6% · Pilot 26% · HS 12% · Lap Times 56% |
| Consecutives | Pos 5% · Pilot 18% · HS 9% · Fastest Consecutive 16% · Lap Times 52% |
| Points | Pos · Pilot · Total Points · Points / Heat |

- **Cell styling:**
  - Pos: Orbitron 800 in accent colour.
  - Pilot: uppercase 700, ellipsis.
  - HS and Fastest Consecutive: tabular 700.
  - Main columns: 1.22rem (1.05rem at ≤1280px wide).
  - Lap Times: a 4-column grid of `L{n} {S.mmm}` items in secondary colour. The laps that make up the best consecutive window get a cyan pill (`--drox-highlight-bg`, 4px radius, weight 800). The window comes from `consecutives_source` when available; otherwise it is the window of `consecutivesCount` laps whose sum matches `consecutives` (±8ms), or the fastest window.
- **Snapshot rules:**
  - Take the snapshot when the race stops (`race_status` changes from running to stopped) or when it is saved.
  - Never take it from a race that is still running.
  - Keep the last snapshot in `localStorage`, so reloading the OBS browser source still shows it.
  - The heat name is captured at the same moment, not later.
- All headings are translatable with `__()`.

### 5.7 All heats (consecutives by round): `/stream/overlay/drox/leaderboard/<class_id>/all_heats`

Purpose: for a consecutives class, show each pilot's best consecutive result in every round.

- **Header:** lead label "Leaderboard", title "Fastest Consecutive Laps" (`clamp(0.7rem, 1.2vw, 1.05rem)`; deliberately small, keep as is (Q9)). Section label "Pilot consecutive results by round".
- **Table:** Pilot 20% (left, uppercase 700) · Best Time 14% (700) · R1…R10. Cells are 0.95rem with 0.65rem 0.55rem padding; headers are 0.82rem uppercase in secondary colour on `--drox-header-cell-bg`.
- **Values:**
  - `N/time`.
  - `-` in muted colour when there is no entry.
  - Started but no valid consecutive: `DNF` in muted colour (Q4).
  - Each pilot's best round is drawn in `--drox-fastest` with a glow.
- **Sort:** most laps first, then shortest time, then callsign.
- **More than 10 rounds:** two pages (R1–R10, then R11–Rn), switching every 8s. New data keeps the current page and does not restart the timer.
- **Data:** `GET /stream/overlay/drox/leaderboard/<class_id>/all_heats/data` returns `{class_id, class_name, rows:[{callsign, rounds:{"1": "3/38.912"}, best_consecutive}], max_rounds}`.
  - Races are ordered by `race.id`, not `start_time`.
  - R*n* is the heat's round number (`round_id`), so pilots line up by round (Q3). If a pilot has two results for the same round, keep the better one.
  - The callsign is always taken from the pilot record, never left as a placeholder.
  - Socket `result_data` is only a fallback when the endpoint fails.
  - Fetches are tagged with the class they were made for, and a response for a different class is ignored.
  - Drop the `debug` field and the `/leaderboards/...` alias route.

### 5.8 Lap progress: `/stream/overlay/drox/heat/lap_progress`

Purpose: a live view of how far each pilot is through the race, one row per pilot.

- **Shell:**
  - Size and position: `width: min(96vw, 2200px)`, centred, min-height `clamp(140px, 86px + pilots × 42px, 42vh)`.
  - Surface: background `linear-gradient(110deg, rgba(9,14,26,0.92), rgba(9,14,26,0.74))`, 1px `rgba(255,255,255,0.14)` border, radius 14px, shadow `0 18px 55px rgba(0,0,0,0.45)`.
- **Row grid:** label `clamp(160px, 15vw, 290px)` · track · position `clamp(52px, 4.2vw, 88px)`, with a `clamp(10px, 0.85vw, 20px)` gap. Rows are ordered by seat.
  - **Label:** callsign in pilot colour, `clamp(17px, 1.15vw, 28px)` 700 uppercase, ellipsis.
  - **Track:** a pill `clamp(20px, 1.2vw, 30px)` high on `rgba(10,16,31,0.72)` with a 1px `rgba(255,255,255,0.16)` border. A 2px centre line runs left to right with a white gradient (0.28→0.78).
  - **Markers:** 2×12px ticks (`rgba(255,255,255,0.5)`) at HS and at each lap. The finish is a 10px chequered square. Labels (`HS`, `L1`…`Ln`, `clamp(10px, 0.7vw, 14px)` 700) appear **only above the top row**.
  - **Dot:** `clamp(16px, 1.15vw, 26px)` circle in pilot colour, with a 2px dark ring and a white glow. Once the pilot finishes, the glow turns green.
  - **Position:** ordinal (`1st`), `clamp(12px, 0.85vw, 18px)` 700, right-aligned.
- **Track geometry:** holeshot = 0.32 lap units; total = 0.32 + target laps. The target laps come from the active format's `number_laps_win`, When it is unset or 0 (timed and consecutive formats), size the track for a **2-minute race** (Q7): target laps = `ceil(120 s / expected lap time)`, using the expected lap time TrackDraw has learned for the heat, or 10 laps when there is none yet. The target is fixed at race start, so markers don't move mid-race. Laps beyond the target stay at the finish.
- **Motion model:**
  - Between laps, the dot moves at a speed derived from the pilot's most recent lap time (12s before the first lap).
  - Each recorded lap snaps the dot to that lap's marker.
  - If the dot passes the next marker and no lap is recorded within 2s, it is pulled back to the marker and waits there.
  - When the race isn't running, dots sit at their confirmed position.
  - At race start, dots start at 0.
  - Build on TrackDraw's `pilotState` (`createPilot`, `setPilotAnchor`, `estimateProgress`, `learnLapSamples`), not a separate model (Q6).
- **Rendering:** rebuild the markers whenever the target lap count changes. Use refs rather than re-querying or re-appending the DOM on every frame. Only move the dot's position (via `transform`) at 60fps.

### 5.9 Heat schedule: `/stream/overlay/drox/heat/schedule[/<class_id>]`

Purpose: show the heat list with seat, pilot and frequency band for each heat, one class at a time.

- **Page:** fills the viewport (padding `clamp(0.75rem, 1.5vw, 1.25rem)`) with a full-height canvas and no scrolling.
- **Header:**
  - Lead label "Schedule".
  - h1 "Heat Schedule" at `clamp(1.4rem, 2.8vw, 2.4rem)`.
  - Chips: event name, then the filter label ("{class}" when pinned, "{class} (2/5)" when rotating).
- **Class page:** class title centred, Orbitron `clamp(1.2rem, 2.1vw, 1.75rem)`, accent colour, 1px divider below. Heat cards stack in a centred column.
- **Heat card:** `width: min(98vw, 1280px)`, row style, padding 0.95rem 1.35rem 1.1rem. Title centred, `clamp(1.15rem, 1.95vw, 1.5rem)` uppercase. Below it, a grid with one column per seat and three rows:
  - **Seat:** "Seat n", 700 uppercase, secondary colour.
  - **Pilot:** callsign, 800 uppercase, in the seat colour with a 12px glow at 40% mix. Transparent when the seat is empty.
  - **Band:** band and channel, e.g. `R1`, tabular 700. Muted when unknown.
- **Behaviour:**
  - Heats with no pilots are hidden.
  - Classes are ordered by `order`, then name; heats by `order`, then name. "Unclassified" comes last.
  - With no class pinned and more than one class, the page rotates every 12s.
  - **New data keeps the current page and timer**, unless the current class no longer exists.
- **Seat colour fallback:** frequency colour, then pilot colour, then the theme's seat hue variable. Use the CSS value as is; don't pass it through `colorvalToHex`.

---

## 6. Plugin integration

- **Templates:** `pages/overlays/{last-heat-results,all-heats,lap-progress,heat-schedule}.html`, following upstream's `data-*` runtime pattern (`data-theme`, `data-class-id`, `data-num-nodes`, `data-consecutives-count`).
- **Vite entries:** `last-heat-results`, `all-heats`, `lap-progress`, `heat-schedule`.
- **Panel links:** the standard per-theme Streams panel (`create_*_markdown`). Feature flags add links for the new overlays only for themes that have them. Remove the legacy "Stream overlay URLs" Settings panel and the broken `heat/all_heats` link.
- **Docs:** `docs/overlays/drox.md` with screenshots and the URL list, plus an entry in `mkdocs.yml`.

## 7. Implementation phases

Each phase ends with `npm run build` passing, ruff passing, a check in the dev `OverlayLauncher` with mock data, and a check against a live RotorHazard where one is available.

1. **Theme base:** `themes/drox.ts`, `themes/index.ts`, `css/drox/tokens.css`, re-exports for heat/topbar/trackdraw, the `overlays["DROX"]` entry.
2. **Node:** the `drop` animation, `showAllLapsWhenNotRunning`, `timeFormat`, `consecutivesCount`.
3. **Leaderboards:** DROx CSS, plus fixes to the shared `LeaderboardOverlay` (null source, paging reset, pin handling). These fixes help every theme.
4. **Last heat results.**
5. **All heats** (Python endpoint plus overlay).
6. **Lap progress.**
7. **Heat schedule.**
8. **Docs.**

## 8. Acceptance checks (non-exhaustive)

- Switching between a 20-pilot class and a 6-pilot class on the class leaderboard never throws and never brings back the previous class.
- `/leaderboard/3/overall` still shows class 3 after the current heat changes to class 1.
- A consecutives heat with 7 laps shows `3/…` (with `consecutivesCount` = 3) on the node, never `7/…`.
- Changing the current heat to a format with a different lap target redraws the lap-progress markers.
- A lap shorter than the minimum lap time is flagged as soon as it arrives.
- Last heat results doesn't change while the next heat is running.
- The heat schedule shows every class in turn while `heat_data` keeps updating.
- Overlays of other themes (DDS, LCDR, Apex) look exactly the same before and after the change.

## 9. Decisions

Answered by the owner on 2026-12-09:

- **Q1 Time format in tables:** `N/S.mmm` everywhere, the same as the node.
- **Q2 Last heat results:** the last finished heat, never the live one.
- **Q3 All-heats round numbering:** R*n* is the heat's round number.
- **Q4 Flew but no valid consecutive:** `DNF`.
- **Q5 Connection warning:** keep the green variant, scoped to DROx only.
- **Q6 Lap progress engine:** reuse TrackDraw's `pilotState`.
- **Q7 Lap progress with no lap target:** size the track for a 2-minute race (§5.8).
- **Q8 Upstream contribution:** DROx stays in this fork. The new overlays can be DROx-only, but still use `__()` for text.
- **Q9 All-heats title size:** keep it small.
