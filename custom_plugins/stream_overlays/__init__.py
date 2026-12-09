"""DDS - RotorHazard Stream Overlay Plugin."""

import re

from eventmanager import Evt
from flask import jsonify, templating
from flask.blueprints import Blueprint

from .utils import (
    create_heat_markdown,
    create_leaderboard_markdown,
    create_nodes_markdown,
    create_topbar_markdown,
)

overlays: dict = {
    "DDS": {"node": True, "topbar": True, "leaderboard": True, "heat": True},
    "LCDR": {"node": True, "topbar": True, "leaderboard": False, "heat": True},
    "APEX": {"node": True, "topbar": True, "leaderboard": False, "heat": True},
    "DROX": {
        "node": True,
        "topbar": True,
        "leaderboard": True,
        "last_heat_results": True,
        "all_heats": True,
        "heat": True,
        "lap_progress": True,
        "heat_schedule": True,
    },
}


def _parse_time_to_ms(value: str) -> int | None:
    """Parse formatted race time into milliseconds."""
    if value is None:
        return None
    raw = str(value).strip()
    if not raw or raw == "-":
        return None

    min_sec = re.match(r"^(\d+):(\d{1,2})[.:](\d{1,3})$", raw)
    if min_sec:
        minutes = int(min_sec.group(1))
        seconds = int(min_sec.group(2))
        millis = int(min_sec.group(3).ljust(3, "0")[:3])
        return (minutes * 60 + seconds) * 1000 + millis

    sec = re.match(r"^(\d+)[.:](\d{1,3})$", raw)
    if sec:
        seconds = int(sec.group(1))
        millis = int(sec.group(2).ljust(3, "0")[:3])
        return seconds * 1000 + millis

    return None


def _parse_lap_count(value: object) -> int:
    """Parse lap count from consecutive base/value such as '3' or '3/00:27.123'."""
    if value is None:
        return 0
    raw = str(value).strip()
    if not raw:
        return 0
    slash_match = re.match(r"^(\d+)\s*/", raw)
    if slash_match:
        return int(slash_match.group(1))
    direct_match = re.match(r"^(\d+)$", raw)
    if direct_match:
        return int(direct_match.group(1))
    return 0


def _parse_consecutive_meta(value: object) -> tuple[int, int | None]:
    """Return (laps, ms) metadata for sorting consecutive values."""
    if value is None:
        return (0, None)
    raw = str(value).strip()
    if not raw or raw == "-" or raw.upper() == "DNS":
        return (0, None)
    laps = _parse_lap_count(raw)
    time_part = raw.split("/", 1)[-1].strip() if "/" in raw else raw
    return (laps, _parse_time_to_ms(time_part))


def _is_better_consecutive(
    new_laps: int, new_ms: int | None, current_laps: int, current_ms: int | None
) -> bool:
    """Compare consecutive values by laps first, then time."""
    if new_laps != current_laps:
        return new_laps > current_laps
    if new_ms is None:
        return False
    if current_ms is None:
        return True
    return new_ms < current_ms


def _build_all_heats_rows(rhapi: object, class_id: int, max_rounds: int = 10) -> dict:
    """Build all-heats table rows from saved race DB data.

    max_rounds is treated as the minimum displayed rounds.
    """
    raceclass = rhapi.db.raceclass_by_id(class_id)
    races = list(rhapi.db.races_by_raceclass(class_id))
    races.sort(
        key=lambda r: (
            getattr(r, "start_time", 0) or 0,
            getattr(r, "round_id", 0) or 0,
            getattr(r, "id", 0) or 0,
        )
    )

    round_ids = [
        int(getattr(r, "round_id", 0) or 0)
        for r in races
        if int(getattr(r, "round_id", 0) or 0) > 0
    ]
    unique_round_ids = set(round_ids)
    # If all saved races report only round 1 (or a single round id),
    # use race sequence as fallback round index for table columns.
    use_sequence_rounds = len(races) > 1 and len(unique_round_ids) <= 1

    pilot_rows: dict = {}
    processed_races = 0
    processed_entries = 0
    for race_idx, race in enumerate(races, start=1):
        race_round_number = getattr(race, "round_id", None) or getattr(race, "round", None)
        if race_round_number:
            race_round_number = int(race_round_number)
        else:
            race_round_number = None
        if use_sequence_rounds:
            race_round_number = race_idx
        processed_races += 1

        race_results = rhapi.db.race_results(race)
        if not race_results:
            continue

        # Support multiple RH result shapes.
        leaderboard = race_results.get("leaderboard", {})
        started_pilot_ids = set()
        for key in ("by_consecutives", "by_race_time", "by_fastest_lap", "by_avg_fastest_lap"):
            # Some RH payloads expose leaderboards under race_results['leaderboard'][key],
            # others expose them at race_results[key] directly.
            leaderboard_sources = [leaderboard.get(key), race_results.get(key)]
            for source in leaderboard_sources:
                raw_entries = source or []
                entries = raw_entries.values() if isinstance(raw_entries, dict) else raw_entries
                for entry in entries:
                    if not isinstance(entry, dict):
                        continue
                    pid = str(entry.get("pilot_id") or entry.get("pilot") or "")
                    if pid:
                        started_pilot_ids.add(pid)
        raw_results = race_results.get("results") or []
        results = raw_results.values() if isinstance(raw_results, dict) else raw_results
        for entry in results:
            if not isinstance(entry, dict):
                continue
            pid = str(entry.get("pilot_id") or entry.get("pilot") or "")
            if pid:
                started_pilot_ids.add(pid)

        race_pilot_has_consecutive = set()
        by_consecutives = []
        if "by_consecutives" in race_results:
            by_consecutives = race_results.get("by_consecutives") or []
        elif leaderboard:
            by_consecutives = leaderboard.get("by_consecutives") or []
        if not by_consecutives:
            primary = (
                (leaderboard.get("meta", {}).get("primary_leaderboard") if leaderboard else None)
                or race_results.get("meta", {}).get("primary_leaderboard")
            )
            if primary and leaderboard:
                by_consecutives = leaderboard.get(primary, [])
            elif primary:
                by_consecutives = race_results.get(primary, [])

        for entry in by_consecutives:
            processed_entries += 1
            pilot_id = str(entry.get("pilot_id") or entry.get("pilot") or "")
            if not pilot_id:
                continue

            if pilot_id not in pilot_rows:
                pilot_rows[pilot_id] = {
                    "callsign": entry.get("callsign") or f"Pilot {pilot_id}",
                    "rounds": {},
                    "best_ms": None,
                    "best_laps": 0,
                    "best_base": None,
                    "round_counter": 0,
                }

            consecutive_value = entry.get("consecutives") or entry.get("consecutive")
            if not consecutive_value:
                continue

            ms = _parse_time_to_ms(str(consecutive_value))
            consecutive_base = entry.get("consecutives_base")
            if ms is not None:
                minutes = ms // 60000
                seconds = (ms % 60000) // 1000
                millis = ms % 1000
                formatted = f"{minutes:02d}:{seconds:02d}.{millis:03d}"
            else:
                formatted = str(consecutive_value)

            if consecutive_base:
                round_value = f"{consecutive_base}/{formatted}"
            else:
                round_value = formatted

            race_pilot_has_consecutive.add(pilot_id)
            # Per-pilot round indexing:
            # R1 is the first time THIS pilot records a valid consecutive value,
            # regardless of global race/round numbering.
            pilot_rows[pilot_id]["round_counter"] += 1
            round_number = pilot_rows[pilot_id]["round_counter"]
            pilot_rows[pilot_id]["rounds"][str(round_number)] = round_value
            laps = _parse_lap_count(consecutive_base or consecutive_value)
            if _is_better_consecutive(
                laps, ms, pilot_rows[pilot_id]["best_laps"], pilot_rows[pilot_id]["best_ms"]
            ):
                pilot_rows[pilot_id]["best_laps"] = laps
                pilot_rows[pilot_id]["best_ms"] = ms
                pilot_rows[pilot_id]["best_base"] = consecutive_base or (str(laps) if laps else None)

        # If pilot started but has no valid consecutive entry, show DNS for that race round.
        for pilot_id in started_pilot_ids:
            if pilot_id in race_pilot_has_consecutive:
                continue
            if pilot_id not in pilot_rows:
                pilot_rows[pilot_id] = {
                    "callsign": f"Pilot {pilot_id}",
                    "rounds": {},
                    "best_ms": None,
                    "best_laps": 0,
                    "best_base": None,
                    "round_counter": 0,
                }
            pilot_rows[pilot_id]["round_counter"] += 1
            round_number = pilot_rows[pilot_id]["round_counter"]
            pilot_rows[pilot_id]["rounds"][str(round_number)] = "DNS"

    rows = []
    observed_max_round = 0
    for row in pilot_rows.values():
        best = "-"
        if row["best_ms"] is not None:
            minutes = row["best_ms"] // 60000
            seconds = (row["best_ms"] % 60000) // 1000
            millis = row["best_ms"] % 1000
            best_time = f"{minutes:02d}:{seconds:02d}.{millis:03d}"
            if row["best_laps"] > 0:
                best = f"{row['best_laps']}/{best_time}"
            elif row["best_base"]:
                best = f"{row['best_base']}/{best_time}"
            else:
                best = best_time
        rows.append(
            {
                "callsign": row["callsign"],
                "rounds": row["rounds"],
                "best_consecutive": best,
            }
        )
        if row["round_counter"] > observed_max_round:
            observed_max_round = row["round_counter"]

    rows.sort(
        key=lambda r: (
            -_parse_consecutive_meta(r.get("best_consecutive"))[0],
            _parse_consecutive_meta(r.get("best_consecutive"))[1] or float("inf"),
            r["callsign"].lower(),
        )
    )
    effective_max_rounds = max(max_rounds, observed_max_round)
    return {
        "class_id": class_id,
        "class_name": getattr(raceclass, "name", "") if raceclass else "",
        "rows": rows,
        "max_rounds": effective_max_rounds,
        "debug": {
            "races_found": len(races),
            "races_used": processed_races,
            "entries_used": processed_entries,
            "rows_built": len(rows),
            "max_rounds": effective_max_rounds,
        },
    }


def _resolve_round_number(entry: dict, fallback_round: int | None) -> int | None:
    """Resolve a reliable round number for an entry."""
    source = entry.get("consecutives_source") if isinstance(entry, dict) else None
    if isinstance(source, dict):
        for key in ("round", "round_id", "round_number", "round_num"):
            value = source.get(key)
            if value is None:
                continue
            try:
                parsed = int(value)
            except (TypeError, ValueError):
                continue
            if parsed > 0:
                return parsed

    # Entry-level fallback keys
    for key in ("round", "round_id", "round_number", "round_num"):
        value = entry.get(key) if isinstance(entry, dict) else None
        if value is None:
            continue
        try:
            parsed = int(value)
        except (TypeError, ValueError):
            continue
        if parsed > 0:
            return parsed

    return fallback_round


class StreamOverlays:
    """Stream Overlays plugin class."""

    def __init__(self, rhapi: object) -> None:
        """Initialize StreamOverlays.

        Args:
        ----
            rhapi (RotorHazardAPI): RotorHazard API instance.

        """
        self._rhapi = rhapi
        self._overlays = overlays

    def create_panels(self, _args: dict) -> None:
        """Create the stream overlay panels.

        Args:
        ----
            _args: Arguments passed to function.

        """
        num_nodes: int = len(self._rhapi.interface.seats)
        race_classes: list = self._rhapi.db.raceclasses

        for overlay_name, features in self._overlays.items():
            base_path: str = f"/stream/overlay/{overlay_name.lower()}"

            # Register a panel for each overlay on the streams page
            panel_id = f"stream_overlays_{overlay_name.lower()}"
            self._rhapi.ui.register_panel(
                panel_id,
                f"{overlay_name} - OBS Overlays",
                "streams",
                open=False,
            )

            # Create and register markdown blocks based on the features
            if features.get("leaderboard"):
                leaderboard_markdown = create_leaderboard_markdown(
                    overlay_name, base_path, race_classes
                )
                self._rhapi.ui.register_markdown(
                    panel_id,
                    f"{overlay_name}-Leaderboard",
                    leaderboard_markdown,
                )

            if features.get("topbar"):
                topbar_markdown = create_topbar_markdown(overlay_name, base_path)
                self._rhapi.ui.register_markdown(
                    panel_id,
                    f"{overlay_name}-Topbar",
                    topbar_markdown,
                )

            if features.get("node"):
                nodes_markdown = create_nodes_markdown(
                    overlay_name, base_path, num_nodes
                )
                self._rhapi.ui.register_markdown(
                    panel_id, f"{overlay_name}-Nodes", nodes_markdown
                )

            if features.get("heat"):
                heat_markdown = create_heat_markdown(
                    overlay_name,
                    base_path,
                    show_last_heat_results=features.get("last_heat_results", False),
                    show_all_heats=features.get("all_heats", False),
                    show_lap_progress=features.get("lap_progress", False),
                    show_heat_schedule=features.get("heat_schedule", False),
                )
                self._rhapi.ui.register_markdown(
                    panel_id, f"{overlay_name}-Heat", heat_markdown
                )

    def register_settings_endpoint_links(self, _args: dict) -> None:
        """Register a Settings panel with links to DROX overlay HTTP routes."""
        panel_id = "stream_overlays_settings"
        self._rhapi.ui.register_panel(
            panel_id,
            "Stream overlay URLs",
            "settings",
            open=False,
        )
        num_nodes: int = len(self._rhapi.interface.seats)
        race_classes: list = self._rhapi.db.raceclasses
        features: dict = self._overlays.get("DROX", {})
        base = "/stream/overlay/drox"
        lines: list[str] = [
            "DROX theme — use these paths in OBS (Browser Source) or a browser. "
            "Class id `0` matches the leaderboard helpers used elsewhere in this plugin.\n",
            "## DROX\n",
        ]
        if features.get("topbar"):
            lines.append(f"- [Topbar]({base}/topbar)\n")
        if features.get("node"):
            lines.append("### Nodes\n")
            for i in range(num_nodes):
                lines.append(f"- [Node {i + 1}]({base}/node/{i + 1})\n")
        if features.get("heat"):
            lines.append("### Heat\n")
            lines.append(f"- [Upcoming heat]({base}/heat/upcoming)\n")
            if features.get("last_heat_results"):
                lines.append(
                    f"- [Last heat results]({base}/heat/last_heat_results)\n"
                )
            if features.get("lap_progress"):
                lines.append(f"- [Lap progress]({base}/heat/lap_progress)\n")
            if features.get("heat_schedule"):
                lines.append(f"- [Heat schedule (all classes)]({base}/heat/schedule)\n")
                for race_class in race_classes:
                    cid = race_class.id
                    cname = getattr(race_class, "name", "") or f"class {cid}"
                    lines.append(
                        f"- [Heat schedule — {cname}]({base}/heat/schedule/{cid})\n"
                    )
        if features.get("leaderboard"):
            lines.append("### Leaderboard\n")
            lines.append(f"- [Overall (class 0)]({base}/leaderboard/0/overall)\n")
            lines.append(f"- [Class table (class 0)]({base}/leaderboard/0/class)\n")
            if features.get("all_heats"):
                lines.append(
                    f"- [All heats page (class 0)]({base}/leaderboard/0/all_heats)\n"
                )
                lines.append(
                    f"- [All heats JSON (class 0)]({base}/leaderboard/0/all_heats/data)\n"
                )
                lines.append(
                    f"- [All heats page alias]({base}/leaderboards/0/all_heats) "
                    "(same as `leaderboard/.../all_heats`)\n"
                )
                lines.append(
                    f"- [All heats JSON alias]({base}/leaderboards/0/all_heats/data)\n"
                )
            for race_class in race_classes:
                cid = race_class.id
                cname = getattr(race_class, "name", "") or f"class {cid}"
                lines.append(
                    f"- [Class leaderboard — {cname}]({base}/leaderboard/{cid}/class)\n"
                )
                if features.get("all_heats"):
                    lines.append(
                        f"- [All heats — {cname}]({base}/leaderboard/{cid}/all_heats)\n"
                    )
                    lines.append(
                        f"- [All heats JSON — {cname}]({base}/leaderboard/{cid}/all_heats/data)\n"
                    )
        self._rhapi.ui.register_markdown(
            panel_id,
            "DROX endpoint links",
            "".join(lines),
        )


def initialize(rhapi: object) -> None:
    """Initialize the plugin.

    Args:
    ----
        rhapi (RotorHazardAPI): RotorHazard API instance.

    """
    stream_overlays = StreamOverlays(rhapi)

    def _on_startup(_args: dict) -> None:
        stream_overlays.create_panels(_args)
        stream_overlays.register_settings_endpoint_links(_args)

    rhapi.events.on(Evt.STARTUP, _on_startup)

    bp = Blueprint(
        "stream_overlays",
        __name__,
        template_folder="pages",
        static_folder="static",
        static_url_path="/stream_overlays/static",
    )

    @bp.route("/stream/overlay/<string:name>/node/<int:node_id>")
    def render_node_overlay(name: str, node_id: int) -> str:
        """Render the node overlay."""
        return templating.render_template(
            f"stream/nodes/node_{name}.html",
            serverInfo=None,
            getOption=rhapi.db.option,
            getConfig=rhapi.config.get_item,
            __=rhapi.__,
            node_id=node_id - 1,
        )

    @bp.route("/stream/overlay/<string:name>/topbar")
    def render_topbar_overlay(name: str) -> str:
        """Render the topbar overlay."""
        return templating.render_template(
            f"stream/topbars/topbar_{name}.html",
            serverInfo=None,
            getOption=rhapi.db.option,
            getConfig=rhapi.config.get_item,
            __=rhapi.__,
        )

    @bp.route("/stream/overlay/<string:name>/leaderboard/<int:class_id>/overall")
    def render_overall_class_overlay(name: str, class_id: int) -> str:
        """Render the overall class leaderboard overlay."""
        return templating.render_template(
            f"stream/leaderboard/{name}/overall.html",
            serverInfo=None,
            getOption=rhapi.db.option,
            getConfig=rhapi.config.get_item,
            __=rhapi.__,
            class_id=class_id,
        )

    @bp.route("/stream/overlay/<string:name>/leaderboard/<int:class_id>/class")
    def render_class_leaderboard_overlay(name: str, class_id: int) -> str:
        """Render the class leaderboard overlay."""
        return templating.render_template(
            f"stream/leaderboard/{name}/class.html",
            serverInfo=None,
            getOption=rhapi.db.option,
            getConfig=rhapi.config.get_item,
            __=rhapi.__,
            class_id=class_id,
        )

    @bp.route("/stream/overlay/<string:name>/heat/last_heat_results")
    def render_last_heat_results_overlay(name: str) -> str:
        """Render the last heat results overlay."""
        return templating.render_template(
            f"stream/heat/last_heat_results_{name}.html",
            serverInfo=None,
            getOption=rhapi.db.option,
            getConfig=rhapi.config.get_item,
            __=rhapi.__,
        )

    @bp.route("/stream/overlay/<string:name>/heat/upcoming")
    def render_heat_overlay(name: str) -> str:
        """Render the upcoming heat overlay."""
        return templating.render_template(
            f"stream/heat/heat_{name}.html",
            serverInfo=None,
            getOption=rhapi.db.option,
            getConfig=rhapi.config.get_item,
            __=rhapi.__,
            num_nodes=len(rhapi.interface.seats),
        )

    @bp.route("/stream/overlay/<string:name>/heat/lap_progress")
    def render_lap_progress_overlay(name: str) -> str:
        """Render the race lap progress overlay."""
        return templating.render_template(
            f"stream/heat/lap_progress_{name}.html",
            serverInfo=None,
            getOption=rhapi.db.option,
            getConfig=rhapi.config.get_item,
            __=rhapi.__,
        )

    @bp.route("/stream/overlay/<string:name>/heat/schedule")
    @bp.route("/stream/overlay/<string:name>/heat/schedule/<int:class_id>")
    def render_heat_schedule_overlay(name: str, class_id: int = 0) -> str:
        """Render the heat schedule overlay grouped by class."""
        return templating.render_template(
            f"stream/heat/heat_schedule_{name}.html",
            serverInfo=None,
            getOption=rhapi.db.option,
            getConfig=rhapi.config.get_item,
            __=rhapi.__,
            class_id=class_id,
            num_nodes=len(rhapi.interface.seats),
        )

    @bp.route("/stream/overlay/<string:name>/leaderboard/<int:class_id>/all_heats")
    @bp.route("/stream/overlay/<string:name>/leaderboards/<int:class_id>/all_heats")
    def render_all_heats_overlay(name: str, class_id: int) -> str:
        """Render the all heats leaderboard overlay."""
        return templating.render_template(
            f"stream/leaderboard/{name}/all_heats.html",
            serverInfo=None,
            getOption=rhapi.db.option,
            getConfig=rhapi.config.get_item,
            __=rhapi.__,
            class_id=class_id,
            num_nodes=len(rhapi.interface.seats),
        )

    @bp.route("/stream/overlay/<string:name>/leaderboard/<int:class_id>/all_heats/data")
    @bp.route("/stream/overlay/<string:name>/leaderboards/<int:class_id>/all_heats/data")
    def render_all_heats_overlay_data(name: str, class_id: int):
        """Render all-heats data as JSON from saved race DB."""
        del name  # route parity; data is class-scoped
        return jsonify(_build_all_heats_rows(rhapi, class_id))

    rhapi.ui.blueprint_add(bp)
