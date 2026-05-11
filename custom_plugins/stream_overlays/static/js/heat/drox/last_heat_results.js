var data_dependencies = [
    "all_languages",
    "language",
    "leaderboard",
    "current_laps",
    "current_heat",
    "heat_data",
];

rotorhazard.show_messages = false;
var LAST_HEAT_CACHE_KEY = "stream_overlays_drox_last_heat_results";

var lastHeatResultsState = {
    leaderboardEntries: [],
    lapsByNode: {},
    liveHeatName: "",
    liveHeatId: null,
    heatById: {},
    liveRoundType: "by_race_time",
    snapshotHeatName: "",
    snapshotRoundType: "by_race_time",
    snapshotRows: [],
    snapshotSignature: "",
};

$(document).ready(function () {
    loadCachedSnapshot();

    socket.on("language", function (msg) {
        if (msg.language) {
            rotorhazard.interface_language = msg.language;
        }
    });

    socket.on("current_heat", function (msg) {
        if (msg && typeof msg.current_heat !== "undefined") {
            lastHeatResultsState.liveHeatId = msg.current_heat;
        }
        if (msg && msg.displayname) {
            lastHeatResultsState.liveHeatName = msg.displayname;
        } else {
            lastHeatResultsState.liveHeatName = resolveLiveHeatName();
        }
        renderLastHeatResults();
    });

    socket.on("heat_data", function (msg) {
        var heats = msg && msg.heats ? msg.heats : [];
        lastHeatResultsState.heatById = indexById(toArray(heats), "id");
        if (!lastHeatResultsState.liveHeatName) {
            lastHeatResultsState.liveHeatName = resolveLiveHeatName();
        }
        renderLastHeatResults();
    });

    socket.on("leaderboard", function (msg) {
        if (!msg || !msg.current || !msg.current.leaderboard) {
            renderLastHeatResults();
            return;
        }

        var leaderboard = msg.current.leaderboard;
        var primary = leaderboard.meta && leaderboard.meta.primary_leaderboard
            ? leaderboard.meta.primary_leaderboard
            : "by_race_time";
        lastHeatResultsState.liveRoundType = primary;
        var entries = toArray(leaderboard[primary]).sort(sortByPosition);
        if (isValidEntries(entries)) {
            lastHeatResultsState.leaderboardEntries = entries;
            updateSnapshotFromLiveData();
        }
        renderLastHeatResults();
    });

    socket.on("current_laps", function (msg) {
        var current = msg && msg.current ? msg.current : {};
        lastHeatResultsState.lapsByNode = current.node_index || {};
        updateSnapshotFromLiveData();
        renderLastHeatResults();
    });
});

function renderLastHeatResults() {
    var title = "Last Heat Results";
    if (lastHeatResultsState.snapshotHeatName) {
        title = title + " - " + lastHeatResultsState.snapshotHeatName;
    }
    $("#results-title").text(title);
    $("#round-type-description").text(getRoundTypeDescription(lastHeatResultsState.snapshotRoundType));

    var entries = lastHeatResultsState.snapshotRows;
    var $content = $("#results-content");
    $content.empty();

    if (!entries.length) {
        $content.append(
            $("<p>").addClass("no-data").text(__("There is no saved race data available to view."))
        );
        return;
    }

    var $table = $("<table>").addClass("last-heat-table");
    if (lastHeatResultsState.snapshotRoundType === "by_consecutives") {
        $table.addClass("last-heat-table--consecutives");
    }
    var $thead = $("<thead>");
    var $headRow = $("<tr>");
    $headRow.append($("<th>").addClass("position").text("Pos"));
    $headRow.append($("<th>").addClass("callsign").text("Pilot"));
    if (isPointsRoundType(lastHeatResultsState.snapshotRoundType)) {
        $headRow.append($("<th>").addClass("holeshot").text("Total Points"));
        $headRow.append($("<th>").addClass("laps").text("Points / Heat"));
    } else {
        $headRow.append($("<th>").addClass("holeshot").text("HS"));
    }
    if (lastHeatResultsState.snapshotRoundType === "by_consecutives") {
        $headRow.append($("<th>").addClass("fastest-consecutive").text("Fastest Consecutive"));
    }
    if (!isPointsRoundType(lastHeatResultsState.snapshotRoundType)) {
        $headRow.append($("<th>").addClass("laps").text("Lap Times"));
    }
    $thead.append($headRow);
    $table.append($thead);

    var $tbody = $("<tbody>");
    for (var i = 0; i < entries.length; i++) {
        var entry = entries[i];
        var $row = $("<tr>");
        $row.append($("<td>").addClass("position").text(entry.position || "-"));
        $row.append($("<td>").addClass("callsign").text(entry.callsign || "-"));
        if (isPointsRoundType(lastHeatResultsState.snapshotRoundType)) {
            $row.append($("<td>").addClass("holeshot").text(entry.totalPoints || "-"));
            $row.append($("<td>").addClass("laps").text(entry.pointsPerHeat || "-"));
        } else {
            $row.append($("<td>").addClass("holeshot").text(entry.holeshot || "-"));
        }
        if (lastHeatResultsState.snapshotRoundType === "by_consecutives") {
            $row.append($("<td>").addClass("fastest-consecutive").text(entry.fastestConsecutive || "-"));
        }
        if (!isPointsRoundType(lastHeatResultsState.snapshotRoundType)) {
            $row.append($("<td>").addClass("laps").append(buildLapTimesStack(entry.lapItems)));
        }
        $tbody.append($row);
    }

    $table.append($tbody);
    $content.append($table);
}

function getHoleshotTime(laps) {
    for (var i = 0; i < laps.length; i++) {
        if (laps[i].lap_number === 0) {
            return formatAsSecondsMilliseconds(laps[i].lap_time_formatted || laps[i].lap_time || "-");
        }
    }
    return "-";
}

function getLapItems(laps, highlightedLapNumbers) {
    var items = [];
    for (var i = 0; i < laps.length; i++) {
        if (laps[i].lap_number > 0) {
            var time = formatAsSecondsMilliseconds(laps[i].lap_time_formatted || laps[i].lap_time || "-");
            items.push({
                label: "L" + laps[i].lap_number + " " + time,
                highlighted:
                    highlightedLapNumbers &&
                    Object.prototype.hasOwnProperty.call(
                        highlightedLapNumbers,
                        String(laps[i].lap_number)
                    ),
            });
        }
    }
    return items;
}

function toArray(collection) {
    if (!collection) {
        return [];
    }
    return Array.isArray(collection) ? collection : Object.values(collection);
}

function indexById(collection, idField) {
    var map = {};
    for (var i = 0; i < collection.length; i++) {
        var item = collection[i];
        if (item && typeof item[idField] !== "undefined") {
            map[item[idField]] = item;
        }
    }
    return map;
}

function sortByPosition(a, b) {
    var ap = typeof a.position === "number" ? a.position : 999;
    var bp = typeof b.position === "number" ? b.position : 999;
    return ap - bp;
}

function formatAsSecondsMilliseconds(rawValue) {
    if (!rawValue || rawValue === "-") {
        return "-";
    }

    var str = String(rawValue).trim();

    // mm:ss.mmm -> totalSeconds:mmm
    var minSecMatch = str.match(/^(\d+):(\d{1,2})[.:](\d{1,3})$/);
    if (minSecMatch) {
        var minutes = parseInt(minSecMatch[1], 10);
        var seconds = parseInt(minSecMatch[2], 10);
        var millis = padMilliseconds(minSecMatch[3]);
        return String(minutes * 60 + seconds) + "." + millis;
    }

    // ss.mmm or ss:mmm -> ss.mmm
    var secMilliMatch = str.match(/^(\d+)[.:](\d{1,3})$/);
    if (secMilliMatch) {
        return String(parseInt(secMilliMatch[1], 10)) + "." + padMilliseconds(secMilliMatch[2]);
    }

    // Pure numeric seconds (float) -> ss.mmm
    var asNumber = Number(str);
    if (!Number.isNaN(asNumber)) {
        var wholeSeconds = Math.floor(asNumber);
        var milliseconds = Math.round((asNumber - wholeSeconds) * 1000);
        if (milliseconds === 1000) {
            wholeSeconds += 1;
            milliseconds = 0;
        }
        return String(wholeSeconds) + "." + String(milliseconds).padStart(3, "0");
    }

    // If format is unknown, keep original value.
    return str;
}

function formatAsMinutesSecondsMilliseconds(rawValue) {
    if (!rawValue || rawValue === "-") {
        return "-";
    }

    var str = String(rawValue).trim();
    var totalSeconds;
    var milliseconds;

    var minSecMatch = str.match(/^(\d+):(\d{1,2})[.:](\d{1,3})$/);
    if (minSecMatch) {
        var minutesFromInput = parseInt(minSecMatch[1], 10);
        var secondsFromInput = parseInt(minSecMatch[2], 10);
        var millisFromInput = parseInt(padMilliseconds(minSecMatch[3]), 10);
        totalSeconds = minutesFromInput * 60 + secondsFromInput;
        milliseconds = millisFromInput;
    } else {
        var secMilliMatch = str.match(/^(\d+)[.:](\d{1,3})$/);
        if (secMilliMatch) {
            totalSeconds = parseInt(secMilliMatch[1], 10);
            milliseconds = parseInt(padMilliseconds(secMilliMatch[2]), 10);
        } else {
            var asNumber = Number(str);
            if (Number.isNaN(asNumber)) {
                return str;
            }
            totalSeconds = Math.floor(asNumber);
            milliseconds = Math.round((asNumber - totalSeconds) * 1000);
            if (milliseconds === 1000) {
                totalSeconds += 1;
                milliseconds = 0;
            }
        }
    }

    var outputMinutes = Math.floor(totalSeconds / 60);
    var outputSeconds = totalSeconds % 60;
    return (
        String(outputMinutes).padStart(2, "0") +
        ":" +
        String(outputSeconds).padStart(2, "0") +
        "." +
        String(milliseconds).padStart(3, "0")
    );
}

function formatConsecutiveValue(consecutivesBase, consecutivesTime) {
    var base = parseInt(consecutivesBase, 10);
    var time = formatAsMinutesSecondsMilliseconds(consecutivesTime || "-");
    if (!base || time === "-") {
        return "-";
    }
    return String(base) + "/" + time;
}

function padMilliseconds(msPart) {
    return String(msPart).padEnd(3, "0").slice(0, 3);
}

function buildLapTimesStack(lapItems) {
    var $stack = $("<div>").addClass("lap-times-stack");
    if (!lapItems || !lapItems.length) {
        $stack.append($("<span>").addClass("lap-time-item").text("-"));
        return $stack;
    }

    for (var i = 0; i < lapItems.length; i++) {
        var $item = $("<span>").addClass("lap-time-item");
        if (lapItems[i].highlighted) {
            $item.addClass("consecutive-highlight");
            $item.append($("<strong>").text(lapItems[i].label));
        } else {
            $item.text(lapItems[i].label);
        }
        $stack.append($item);
    }
    return $stack;
}

function isValidEntries(entries) {
    return entries && entries.length && entries.some(function (entry) {
        return typeof entry.position === "number" || !!entry.callsign;
    });
}

function updateSnapshotFromLiveData() {
    if (!isValidEntries(lastHeatResultsState.leaderboardEntries)) {
        return;
    }

    var rows = [];
    for (var i = 0; i < lastHeatResultsState.leaderboardEntries.length; i++) {
        var entry = lastHeatResultsState.leaderboardEntries[i];
        var laps = getPilotLaps(lastHeatResultsState.lapsByNode, entry);
        rows.push({
            position: entry.position || "-",
            callsign: entry.callsign || "-",
            holeshot: getHoleshotTime(laps),
            totalPoints: getCumulativePointsValue(entry),
            pointsPerHeat: getPointsPerHeatValue(entry),
            fastestConsecutive:
                lastHeatResultsState.liveRoundType === "by_consecutives"
                    ? formatConsecutiveValue(entry.consecutives_base, entry.consecutives)
                    : "-",
            lapItems: getLapItems(
                laps,
                lastHeatResultsState.liveRoundType === "by_consecutives"
                    ? getConsecutiveHighlightLapNumbers(entry, laps)
                    : null
            ),
        });
    }

    if (rows.length) {
        var hasAnyRecordedLap = rows.some(function (row) {
            return row.holeshot !== "-" || (row.lapItems && row.lapItems.length > 0);
        });
        if (!hasAnyRecordedLap) {
            return;
        }

        var newSignature = buildRowsSignature(rows);
        var hasChanged = newSignature !== lastHeatResultsState.snapshotSignature;
        if (!hasChanged) {
            return;
        }

        lastHeatResultsState.snapshotRows = rows;
        lastHeatResultsState.snapshotSignature = newSignature;
        lastHeatResultsState.snapshotRoundType = lastHeatResultsState.liveRoundType;

        var resolvedHeatName = resolveLiveHeatName();
        if (resolvedHeatName) {
            lastHeatResultsState.snapshotHeatName = resolvedHeatName;
        }
        saveCachedSnapshot();
    }
}

function saveCachedSnapshot() {
    try {
        var payload = {
            heatName: lastHeatResultsState.snapshotHeatName,
            roundType: lastHeatResultsState.snapshotRoundType,
            rows: lastHeatResultsState.snapshotRows,
            signature: lastHeatResultsState.snapshotSignature,
            savedAt: Date.now(),
        };
        window.localStorage.setItem(LAST_HEAT_CACHE_KEY, JSON.stringify(payload));
    } catch (err) {
        console.warn("Unable to cache last heat results", err);
    }
}

function loadCachedSnapshot() {
    try {
        var raw = window.localStorage.getItem(LAST_HEAT_CACHE_KEY);
        if (!raw) {
            return;
        }
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.rows) && parsed.rows.length) {
            lastHeatResultsState.snapshotRows = parsed.rows;
            lastHeatResultsState.snapshotSignature =
                parsed.signature || buildRowsSignature(parsed.rows);
            if (parsed.heatName) {
                lastHeatResultsState.snapshotHeatName = parsed.heatName;
            }
            if (parsed.roundType) {
                lastHeatResultsState.snapshotRoundType = parsed.roundType;
            }
        }
    } catch (err) {
        console.warn("Unable to load cached last heat results", err);
    }
}

function resolveLiveHeatName() {
    if (lastHeatResultsState.liveHeatName) {
        return lastHeatResultsState.liveHeatName;
    }
    var heatId = lastHeatResultsState.liveHeatId;
    if (heatId && lastHeatResultsState.heatById[heatId]) {
        return (
            lastHeatResultsState.heatById[heatId].displayname ||
            lastHeatResultsState.heatById[heatId].name ||
            ""
        );
    }
    return "";
}

function buildRowsSignature(rows) {
    var parts = [];
    for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var lapItemsSignature = "-";
        if (row.lapItems && row.lapItems.length) {
            lapItemsSignature = row.lapItems
                .map(function (item) {
                    return item.label + ":" + (item.highlighted ? "1" : "0");
                })
                .join(",");
        }
        parts.push(
            [
                row.position || "-",
                row.callsign || "-",
                row.holeshot || "-",
                row.fastestConsecutive || "-",
                lapItemsSignature,
            ].join("~")
        );
    }
    return parts.join("|");
}

function getRoundTypeDescription(roundType) {
    if (roundType === "by_fastest_lap") {
        return "Round Type: Fastest Lap";
    }
    if (roundType === "by_consecutives") {
        return "Round Type: Fastest Consecutive";
    }
    if (isPointsRoundType(roundType)) {
        return "Round Type: Cumulative Points per Heat";
    }
    return "Round Type: Race Time";
}

function isPointsRoundType(roundType) {
    var raw = String(roundType || "").toLowerCase();
    return raw.includes("point");
}

function getCumulativePointsValue(entry) {
    if (entry && entry.cumulative_points !== undefined && entry.cumulative_points !== null) {
        return entry.cumulative_points;
    }
    if (entry && entry.total_points !== undefined && entry.total_points !== null) {
        return entry.total_points;
    }
    if (entry && entry.points !== undefined && entry.points !== null && !isObject(entry.points)) {
        return entry.points;
    }
    return "-";
}

function getPointsPerHeatValue(entry) {
    if (!entry) {
        return "-";
    }
    var source =
        entry.points_per_heat ||
        entry.heat_points ||
        entry.pointsByHeat ||
        entry.heatPoints ||
        entry.round_points ||
        entry.points_per_round;
    if (!source && isObject(entry.points)) {
        source = entry.points.by_heat || entry.points.per_heat || entry.points.rounds || entry.points.breakdown;
    }
    if (!source) {
        return "-";
    }

    if (Array.isArray(source)) {
        var parts = [];
        for (var i = 0; i < source.length; i++) {
            var v = source[i];
            if (isObject(v)) {
                var idx = v.heat || v.heat_id || v.round || v.round_id || v.id || i + 1;
                parts.push("H" + idx + ":" + (extractPointsValue(v) ?? v.value ?? "-"));
            } else {
                parts.push("H" + (i + 1) + ":" + v);
            }
        }
        return parts.join(" | ");
    }

    if (isObject(source)) {
        var keys = Object.keys(source).sort(function (a, b) {
            return Number(a) - Number(b);
        });
        var vals = [];
        for (var j = 0; j < keys.length; j++) {
            var key = keys[j];
            var item = source[key];
            vals.push("H" + key + ":" + (extractPointsValue(item) ?? item));
        }
        return vals.length ? vals.join(" | ") : "-";
    }

    return String(source);
}

function extractPointsValue(value) {
    if (!isObject(value)) {
        return null;
    }
    if (value.points !== undefined && value.points !== null) {
        return value.points;
    }
    if (value.score !== undefined && value.score !== null) {
        return value.score;
    }
    if (value.total !== undefined && value.total !== null) {
        return value.total;
    }
    if (value.value !== undefined && value.value !== null) {
        return value.value;
    }
    return null;
}

function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

function getPilotLaps(lapsByNode, entry) {
    if (!lapsByNode || !entry) {
        return [];
    }
    var keys = [];
    if (entry.node !== undefined && entry.node !== null) {
        keys.push(entry.node, String(entry.node), Number(entry.node));
    }
    if (entry.seat !== undefined && entry.seat !== null) {
        var seatIdx = parseInt(entry.seat, 10) - 1;
        if (!Number.isNaN(seatIdx) && seatIdx >= 0) {
            keys.push(seatIdx, String(seatIdx));
        }
    }
    for (var i = 0; i < keys.length; i++) {
        var nodeData = lapsByNode[keys[i]];
        if (nodeData && nodeData.laps && nodeData.laps.length) {
            return nodeData.laps;
        }
    }
    return [];
}

function parseConsecutivesBase(raw) {
    if (raw === undefined || raw === null) {
        return NaN;
    }
    var s = String(raw).trim();
    var slash = s.indexOf("/");
    if (slash >= 0) {
        s = s.slice(0, slash).trim();
    }
    var n = parseInt(s, 10);
    return n;
}

function getLapDurationMs(lap) {
    if (!lap || lap.lap_number <= 0) {
        return NaN;
    }
    if (typeof lap.lap_raw === "number" && !Number.isNaN(lap.lap_raw)) {
        return lap.lap_raw;
    }
    if (typeof lap.lap_time === "number" && !Number.isNaN(lap.lap_time)) {
        return lap.lap_time;
    }
    if (typeof lap.time === "number" && !Number.isNaN(lap.time)) {
        return lap.time;
    }
    return parseFormattedLapToMs(lap.lap_time_formatted || lap.lap_time || "");
}

function parseFormattedLapToMs(str) {
    if (!str || typeof str !== "string") {
        return NaN;
    }
    var s = str.trim();
    var minSecMatch = s.match(/^(\d+):(\d{1,2})[.:](\d{1,3})$/);
    if (minSecMatch) {
        return (
            (parseInt(minSecMatch[1], 10) * 60 + parseInt(minSecMatch[2], 10)) * 1000 +
            parseInt(padMilliseconds(minSecMatch[3]), 10)
        );
    }
    var secMatch = s.match(/^(\d+)[.:](\d{1,3})$/);
    if (secMatch) {
        return parseInt(secMatch[1], 10) * 1000 + parseInt(padMilliseconds(secMatch[2]), 10);
    }
    return NaN;
}

function parseLeaderboardConsecutivesToMs(rawValue) {
    if (!rawValue || rawValue === "-") {
        return NaN;
    }
    return parseFormattedLapToMs(String(rawValue).trim());
}

function parseConsecutivesSourceToLapSet(source) {
    if (!source || typeof source !== "object") {
        return null;
    }
    var highlighted = {};
    var k;
    if (Array.isArray(source.lap_numbers)) {
        for (k = 0; k < source.lap_numbers.length; k++) {
            highlighted[String(source.lap_numbers[k])] = true;
        }
        if (Object.keys(highlighted).length) {
            return highlighted;
        }
    }
    if (
        source.start_lap_number != null &&
        source.end_lap_number != null &&
        source.end_lap_number >= source.start_lap_number
    ) {
        for (k = source.start_lap_number; k <= source.end_lap_number; k++) {
            highlighted[String(k)] = true;
        }
        if (Object.keys(highlighted).length) {
            return highlighted;
        }
    }
    if (Array.isArray(source.laps)) {
        for (k = 0; k < source.laps.length; k++) {
            var lapRef = source.laps[k];
            if (lapRef && typeof lapRef.lap_number === "number") {
                highlighted[String(lapRef.lap_number)] = true;
            } else if (typeof lapRef === "number") {
                highlighted[String(lapRef)] = true;
            }
        }
        if (Object.keys(highlighted).length) {
            return highlighted;
        }
    }
    return null;
}

function getConsecutiveHighlightLapNumbers(entry, laps) {
    var fromSource = parseConsecutivesSourceToLapSet(entry && entry.consecutives_source);
    if (fromSource && Object.keys(fromSource).length) {
        return fromSource;
    }

    var consecutiveBase = parseConsecutivesBase(entry && entry.consecutives_base);
    if (!consecutiveBase || consecutiveBase <= 1) {
        return {};
    }

    var raceLaps = [];
    for (var i = 0; i < laps.length; i++) {
        var lap = laps[i];
        if (lap.lap_number > 0) {
            var dur = getLapDurationMs(lap);
            if (!Number.isNaN(dur) && dur > 0) {
                raceLaps.push(lap);
            }
        }
    }
    if (raceLaps.length < consecutiveBase) {
        return {};
    }

    var targetMs = parseLeaderboardConsecutivesToMs(entry && entry.consecutives);
    var tolerance = 8;
    var bestStart = 0;
    var bestSum = Number.POSITIVE_INFINITY;
    var matchedByTarget = false;

    if (!Number.isNaN(targetMs) && targetMs > 0) {
        for (var start = 0; start <= raceLaps.length - consecutiveBase; start++) {
            var sumT = 0;
            for (var o = 0; o < consecutiveBase; o++) {
                sumT += getLapDurationMs(raceLaps[start + o]);
            }
            if (Math.abs(sumT - targetMs) <= tolerance) {
                bestStart = start;
                matchedByTarget = true;
                break;
            }
        }
    }

    if (!matchedByTarget) {
        for (var start2 = 0; start2 <= raceLaps.length - consecutiveBase; start2++) {
            var sum2 = 0;
            for (var p = 0; p < consecutiveBase; p++) {
                sum2 += getLapDurationMs(raceLaps[start2 + p]);
            }
            if (sum2 < bestSum) {
                bestSum = sum2;
                bestStart = start2;
            }
        }
    }

    var highlighted = {};
    for (var idx = bestStart; idx < bestStart + consecutiveBase; idx++) {
        highlighted[String(raceLaps[idx].lap_number)] = true;
    }
    return highlighted;
}
