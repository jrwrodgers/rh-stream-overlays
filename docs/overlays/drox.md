---
title: DROx
description: DROx overlay theme for RotorHazard, built on Apex with consecutive-lap results, lap progress and a heat schedule.
---

# DROx

DROx builds on the [Apex](apex.md) look: dark glass panels, a cyan accent, and Orbitron and Rajdhani type. It adds overlays for consecutive-lap racing and for running an event. All times are shown in seconds with milliseconds (`75.120`), and consecutive results as laps/time (`3/38.912`).

!!! note "Available overlays"
    DROx ships a **node overlay**, **topbar**, **upcoming heat**, **class and overall leaderboards**, **last heat results**, **consecutives by round**, **lap progress** and a **heat schedule**. It also supports the TrackDraw map and overview through the [TrackDraw integration](../integrations/trackdraw/index.md).

Every overlay is designed for a 1920×1080 browser source with a transparent background, and also works at 1280×720. Each link is listed in RotorHazard under **Streams → DROX - OBS Overlays**.

## Topbar and upcoming heat

These look the same as Apex.

```bash
RH-IP:5000/stream/overlay/drox/topbar
RH-IP:5000/stream/overlay/drox/heat/upcoming
```

## Node

The Apex node card, with these changes:

- The new-lap popup is a compact pill at the top centre.
- While a race runs, the card shows the last 3 laps. Between races it shows every lap in compact rows.
- The holeshot is labelled `HS`.
- The big time shows the total time, the fastest lap, or the best consecutive (`3/38.912`), depending on the format's win condition. The consecutive window uses RotorHazard's *consecutive laps* setting.
- Laps shorter than RotorHazard's minimum lap time are flagged (the holeshot never is).

```bash
RH-IP:5000/stream/overlay/drox/node/[NUMBER]
```

## Leaderboards

`[CLASS_ID]` is a class ID, or `0` to follow the class of the current heat. A pinned class never switches to another class.

```bash
RH-IP:5000/stream/overlay/drox/leaderboard/[CLASS_ID]/class
RH-IP:5000/stream/overlay/drox/leaderboard/[CLASS_ID]/overall
```

- **Class:** 8 rows per page, changing every 10 seconds. The columns depend on the class: laps, average and total; fastest lap and source; consecutive and source; or the class's ranking columns (for example points).
- **Overall:** up to 32 pilots in 4 columns (2 columns on narrow canvases). Classes with a ranking method show their ranking values under each callsign.

## Last heat results

The full result of the last **finished** heat: holeshot, every lap time, and for consecutive formats the best consecutive with its laps highlighted. It doesn't change while the next heat is running, and it survives a browser source refresh.

```bash
RH-IP:5000/stream/overlay/drox/heat/last_heat_results
```

## Consecutives by round

Each pilot's best consecutive result in every round of a class, with their best round highlighted. `R1` is round 1 of the class's heats. A pilot who flew a round without a valid consecutive shows `DNF`. With more than 10 rounds, the table switches between R1–R10 and R11 onwards every 8 seconds.

```bash
RH-IP:5000/stream/overlay/drox/leaderboard/[CLASS_ID]/all_heats
```

## Lap progress

One row per pilot in the current heat, with a dot moving along a track from the holeshot to the finish. Each recorded lap snaps the dot to its marker. Between laps it moves at the pilot's learned pace. If a lap is late, the dot waits at the next marker.

For formats with a lap target, the track has that many laps. For timed and consecutive formats, the track is sized for a 2-minute race at the heat's average pace (10 laps when no pace is known yet), and is fixed when the race starts.

```bash
RH-IP:5000/stream/overlay/drox/heat/lap_progress
```

## Heat schedule

Every heat with pilots, one class at a time, showing seat, pilot and band/channel. Without a class ID, the page rotates through the classes every 12 seconds. Add a class ID to show only that class.

```bash
RH-IP:5000/stream/overlay/drox/heat/schedule
RH-IP:5000/stream/overlay/drox/heat/schedule/[CLASS_ID]
```

## TrackDraw integration

DROx styles the TrackDraw map and overview like Apex.

```bash
RH-IP:5000/stream/overlay/drox/trackdraw/map
RH-IP:5000/stream/overlay/drox/trackdraw/overview
```
