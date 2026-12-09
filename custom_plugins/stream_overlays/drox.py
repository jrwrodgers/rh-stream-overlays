"""Server-side data for the DROx-only overlays."""

from __future__ import annotations

from typing import Any

_LEADERBOARD_KEYS = ("by_consecutives", "by_race_time", "by_fastest_lap")


def _as_int(value: object) -> int | None:
    """Return value as a positive int, or None."""
    try:
        number = int(value)  # type: ignore[call-overload]
    except (TypeError, ValueError):
        return None
    return number if number > 0 else None


def _parse_time_ms(value: object) -> int | None:
    """Parse RotorHazard time values ("1:15.120", "38.912" or ms) into ms."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        return int(value) if value > 0 else None
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    if text.isdigit():
        return int(text) or None
    seconds = 0.0
    try:
        for part in text.split(":"):
            seconds = seconds * 60 + float(part)
    except ValueError:
        return None
    return round(seconds * 1000) if seconds > 0 else None


def _leaderboard(results: dict, key: str) -> list[dict]:
    """Return one leaderboard list from race_results, in either RH shape."""
    nested = results.get("leaderboard")
    source = results.get(key)
    if source is None and isinstance(nested, dict):
        source = nested.get(key)
    entries = source.values() if isinstance(source, dict) else source or []
    return [entry for entry in entries if isinstance(entry, dict)]


def _is_better(candidate: dict, current: dict | None) -> bool:
    """More laps wins; with equal laps, the shorter time wins."""
    if current is None:
        return True
    if candidate["laps"] != current["laps"]:
        return candidate["laps"] > current["laps"]
    return candidate["ms"] < current["ms"]


def _consecutive_result(entry: dict) -> dict | None:
    """Return {"laps", "ms"} for a valid consecutive result, else None."""
    laps = _as_int(entry.get("consecutives_base"))
    ms = _parse_time_ms(entry.get("consecutives_raw")) or _parse_time_ms(
        entry.get("consecutives")
    )
    if laps is None or ms is None:
        return None
    return {"laps": laps, "ms": ms}


def _race_pilot_results(results: dict) -> dict[int, dict | None]:
    """Map each pilot who flew in a race to their consecutive result or None.

    A pilot counts as having flown when any leaderboard shows laps for them.
    """
    flown: dict[int, dict | None] = {}
    for key in _LEADERBOARD_KEYS:
        for entry in _leaderboard(results, key):
            pilot_id = _as_int(entry.get("pilot_id"))
            if pilot_id is not None and (_as_int(entry.get("laps")) or 0) > 0:
                flown.setdefault(pilot_id, None)
    for entry in _leaderboard(results, "by_consecutives"):
        pilot_id = _as_int(entry.get("pilot_id"))
        result = _consecutive_result(entry)
        if pilot_id is not None and result is not None:
            flown[pilot_id] = result
    return flown


def _record_round(row: dict, round_number: int, result: dict | None) -> None:
    """Store a round result, keeping the better one if the round repeats."""
    key = str(round_number)
    previous = row["rounds"].get(key)
    if result is None:
        row["rounds"].setdefault(key, None)
        return
    if previous is None or _is_better(result, previous):
        row["rounds"][key] = result
    if _is_better(result, row["best"]):
        row["best"] = result
        row["best_round"] = round_number


def build_all_heats_payload(rhapi: Any, class_id: int) -> dict:
    """Build each pilot's best consecutive result per round for one class.

    Rounds are the heat's round number (race.round_id). A pilot who flew in a
    round without a valid consecutive result gets None (shown as DNF). If a
    pilot has more than one result in a round, the better one is kept.
    """
    raceclass = rhapi.db.raceclass_by_id(class_id)
    if raceclass is None:
        return {"class_id": class_id, "class_name": None, "rows": [], "max_rounds": 0}

    races = sorted(
        rhapi.db.races_by_raceclass(class_id) or [],
        key=lambda race: getattr(race, "id", 0) or 0,
    )

    pilots: dict[int, dict] = {}
    max_round = 0
    for race in races:
        round_number = _as_int(getattr(race, "round_id", None))
        results = rhapi.db.race_results(race)
        if round_number is None or not isinstance(results, dict):
            continue
        max_round = max(max_round, round_number)
        for pilot_id, result in _race_pilot_results(results).items():
            row = pilots.setdefault(
                pilot_id, {"rounds": {}, "best": None, "best_round": None}
            )
            _record_round(row, round_number, result)

    rows = []
    for pilot_id, row in pilots.items():
        pilot = rhapi.db.pilot_by_id(pilot_id)
        callsign = getattr(pilot, "callsign", None) or getattr(pilot, "name", None)
        rows.append({"callsign": callsign or f"Pilot {pilot_id}", **row})

    rows.sort(
        key=lambda row: (
            -(row["best"] or {}).get("laps", 0),
            (row["best"] or {}).get("ms", float("inf")),
            row["callsign"].lower(),
        )
    )

    return {
        "class_id": class_id,
        "class_name": getattr(raceclass, "name", None) or f"Class {class_id}",
        "rows": rows,
        "max_rounds": max_round,
    }
