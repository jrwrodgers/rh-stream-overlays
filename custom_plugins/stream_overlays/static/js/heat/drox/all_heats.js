var data_dependencies = [
    "all_languages",
    "language",
    "result_data",
    "current_heat",
];

rotorhazard.show_messages = false;

var allHeatsState = {
    resultData: null,
    currentClassId: 0,
    followCurrentHeatClass: true,
    dbRows: null,
    dbMaxRounds: 10,
    minRounds: 10,
    rotationIntervalMs: 8000,
    rotationTimer: null,
    currentPageIndex: 0,
    dataSource: "socket",
    debug: null,
};

$(document).ready(function () {
    var requestedClassId = resolveRequestedClassId();
    allHeatsState.currentClassId = requestedClassId;
    allHeatsState.followCurrentHeatClass = requestedClassId === 0;

    socket.on("language", function (msg) {
        if (msg.language) {
            rotorhazard.interface_language = msg.language;
        }
    });

    socket.on("current_heat", function (msg) {
        if (allHeatsState.followCurrentHeatClass) {
            allHeatsState.currentClassId = msg && msg.heat_class ? msg.heat_class : 0;
        }
        fetchAllHeatsData();
        renderAllHeatsTable();
    });

    socket.on("result_data", function (msg) {
        allHeatsState.resultData = msg;
        fetchAllHeatsData();
        renderAllHeatsTable();
    });

    fetchAllHeatsData();
});

function renderAllHeatsTable() {
    var wrap = document.getElementById("all-heats-table-wrap");
    if (!wrap) {
        return;
    }
    stopRoundPageRotation();
    wrap.innerHTML = "";

    var data = allHeatsState.resultData;
    if (allHeatsState.dbRows && allHeatsState.dbRows.length) {
        renderRowsTable(
            wrap,
            allHeatsState.dbRows,
            Math.max(allHeatsState.minRounds, allHeatsState.dbMaxRounds || allHeatsState.minRounds)
        );
        return;
    }

    if (!data) {
        wrap.textContent = __("No Data");
        return;
    }

    var resolvedClassId = resolveClassIdForData(data, allHeatsState.currentClassId);
    var rows = buildPilotRows(data, resolvedClassId);
    if (!rows.length) {
        wrap.textContent = __("No Data");
        return;
    }

    renderRowsTable(wrap, rows, determineMaxRounds(rows, allHeatsState.minRounds));
}

function renderRowsTable(wrap, rows, maxRounds) {
    rows = sortRowsByBestConsecutive(rows);
    var pages = buildRoundPages(maxRounds, allHeatsState.minRounds);
    allHeatsState.currentPageIndex = 0;
    renderRoundPage(wrap, rows, pages, allHeatsState.currentPageIndex, maxRounds);
    if (pages.length > 1) {
        startRoundPageRotation(wrap, rows, pages, maxRounds);
    }
}

function buildRoundPages(maxRounds, minRounds) {
    var minimum = Math.max(1, minRounds || 10);
    if (maxRounds <= minimum) {
        return [{ start: 1, end: minimum }];
    }
    return [
        { start: 1, end: minimum },
        { start: minimum + 1, end: maxRounds },
    ];
}

function renderRoundPage(wrap, rows, pages, pageIndex, totalMaxRounds) {
    wrap.innerHTML = "";
    var page = pages[pageIndex] || pages[0];
    if (!page) {
        wrap.textContent = __("No Data");
        return;
    }

    var table = document.createElement("table");
    table.className = "all-heats-table";

    var thead = document.createElement("thead");
    var headerRow = document.createElement("tr");
    headerRow.appendChild(th("Pilot", "pilot"));
    headerRow.appendChild(th("Best Time", "best"));
    for (var r = page.start; r <= page.end; r++) {
        headerRow.appendChild(th("R" + r));
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);

    var tbody = document.createElement("tbody");
    for (var i = 0; i < rows.length; i++) {
        var tr = document.createElement("tr");
        tr.appendChild(td(rows[i].callsign, "pilot"));
        var bestValue = rows[i].bestConsecutive || rows[i].best_consecutive || "-";
        tr.appendChild(td(bestValue, "best"));
        var fastestRound = findFastestRound(rows[i].rounds || {}, totalMaxRounds);
        for (var col = page.start; col <= page.end; col++) {
            var value =
                (rows[i].rounds && (rows[i].rounds[col] || rows[i].rounds[String(col)])) || "-";
            var cellClass = value === "-" ? "no-value" : "";
            if (fastestRound === col && value !== "-") {
                cellClass = (cellClass ? cellClass + " " : "") + "fastest-round";
            }
            tr.appendChild(td(value, cellClass));
        }
        tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
}

function startRoundPageRotation(wrap, rows, pages, totalMaxRounds) {
    stopRoundPageRotation();
    allHeatsState.rotationTimer = window.setInterval(function () {
        allHeatsState.currentPageIndex = (allHeatsState.currentPageIndex + 1) % pages.length;
        renderRoundPage(wrap, rows, pages, allHeatsState.currentPageIndex, totalMaxRounds);
    }, allHeatsState.rotationIntervalMs);
}

function stopRoundPageRotation() {
    if (allHeatsState.rotationTimer) {
        window.clearInterval(allHeatsState.rotationTimer);
        allHeatsState.rotationTimer = null;
    }
}

function buildPilotRows(data, classId) {
    var pilotMap = {};
    var pilots = toArray(data.pilots || {});
    for (var i = 0; i < pilots.length; i++) {
        var pilot = pilots[i];
        pilotMap[String(pilot.pilot_id || pilot.id)] = {
            callsign: pilot.callsign || pilot.name || ("Pilot " + (pilot.id || pilot.pilot_id)),
            rounds: {},
            bestConsecutiveMs: Number.POSITIVE_INFINITY,
            bestConsecutiveLaps: 0,
        };
    }

    var heats = toArray(data.heats || {});
    var classHeatIds = getClassHeatIds(data, classId);
    var foundAnyRoundData = false;
    for (var h = 0; h < heats.length; h++) {
        var heat = heats[h];
        var heatId = String(heat.id);
        if (classHeatIds.length && classHeatIds.indexOf(heatId) < 0) {
            continue;
        }
        var rounds = toArray(heat.rounds || {});
        for (var r = 0; r < rounds.length; r++) {
            var round = rounds[r];
            var roundNumber = getRoundNumber(round, r);
            if (roundNumber < 1) {
                continue;
            }
            var entries = extractRoundEntries(round);
            var startedPilots = extractRoundStartedPilots(round);
            for (var e = 0; e < entries.length; e++) {
                var entry = entries[e];
                var pilotId = String(entry.pilot_id || entry.pilot || "");
                if (!pilotId) {
                    continue;
                }
                if (!pilotMap[pilotId]) {
                    pilotMap[pilotId] = {
                        callsign: entry.callsign || ("Pilot " + pilotId),
                        rounds: {},
                        bestConsecutiveMs: Number.POSITIVE_INFINITY,
                        bestConsecutiveLaps: 0,
                    };
                }
                var consecutive = entry.consecutives || entry.consecutive || "-";
                var formatted = formatAsMinutesSecondsMilliseconds(consecutive);
                if (formatted !== "-") {
                    foundAnyRoundData = true;
                    pilotMap[pilotId].rounds[roundNumber] = formatted;
                    var ms = parseFormattedToMs(formatted);
                    var laps = parseConsecutiveLapCount(entry.consecutives_base || consecutive);
                    if (
                        !Number.isNaN(ms) &&
                        isBetterConsecutive(laps, ms, pilotMap[pilotId].bestConsecutiveLaps, pilotMap[pilotId].bestConsecutiveMs)
                    ) {
                        pilotMap[pilotId].bestConsecutiveMs = ms;
                        pilotMap[pilotId].bestConsecutiveLaps = laps;
                    }
                }
            }

            for (var s = 0; s < startedPilots.length; s++) {
                var startedPilotId = startedPilots[s];
                if (!pilotMap[startedPilotId]) {
                    pilotMap[startedPilotId] = {
                        callsign: "Pilot " + startedPilotId,
                        rounds: {},
                        bestConsecutiveMs: Number.POSITIVE_INFINITY,
                        bestConsecutiveLaps: 0,
                    };
                }
                if (!pilotMap[startedPilotId].rounds[roundNumber]) {
                    pilotMap[startedPilotId].rounds[roundNumber] = "DNS";
                }
            }
        }
    }

    // Fallback: if round-by-round heat data is unavailable, still render rows from class leaderboard
    // with "-" per round and best consecutive from class results.
    if (!foundAnyRoundData) {
        var classObj = findClassInData(data, classId);
        var classEntries = extractClassLeaderboardEntries(classObj);
        for (var c = 0; c < classEntries.length; c++) {
            var classEntry = classEntries[c];
            var classPilotId = String(classEntry.pilot_id || classEntry.pilot || "");
            var key = classPilotId || ("callsign:" + (classEntry.callsign || c));
            if (!pilotMap[key]) {
                pilotMap[key] = {
                    callsign: classEntry.callsign || ("Pilot " + (classPilotId || c + 1)),
                    rounds: {},
                    bestConsecutiveMs: Number.POSITIVE_INFINITY,
                    bestConsecutiveLaps: 0,
                };
            }
            var bestConsecutive = classEntry.consecutives || classEntry.consecutive || "-";
            var bestFormatted = formatAsMinutesSecondsMilliseconds(bestConsecutive);
            if (bestFormatted !== "-") {
                var bestMs = parseFormattedToMs(bestFormatted);
                var bestLaps = parseConsecutiveLapCount(
                    (classEntry.consecutives_source && classEntry.consecutives_source.laps) ||
                        classEntry.consecutives_base ||
                        bestConsecutive
                );
                if (
                    !Number.isNaN(bestMs) &&
                    isBetterConsecutive(
                        bestLaps,
                        bestMs,
                        pilotMap[key].bestConsecutiveLaps,
                        pilotMap[key].bestConsecutiveMs
                    )
                ) {
                    pilotMap[key].bestConsecutiveMs = bestMs;
                    pilotMap[key].bestConsecutiveLaps = bestLaps;
                }
            }

            // Fallback for per-round values from class leaderboard metadata.
            // RH often exposes the source round on consecutives_source.
            var sourceRound = resolveSourceRoundNumber(classEntry);
            if (sourceRound >= 1 && bestFormatted !== "-") {
                pilotMap[key].rounds[sourceRound] = bestFormatted;
            }

            // If entry carries explicit round breakdown object/array, map those too.
            var roundBreakdown = getRoundBreakdown(classEntry);
            if (roundBreakdown) {
                applyRoundBreakdown(pilotMap[key], roundBreakdown);
            }
        }
    }

    var rows = Object.values(pilotMap).map(function (pilotRow) {
        return {
            callsign: pilotRow.callsign,
            rounds: pilotRow.rounds,
            bestConsecutive:
                pilotRow.bestConsecutiveMs !== Number.POSITIVE_INFINITY
                    ? formatConsecutiveDisplay(pilotRow.bestConsecutiveLaps, pilotRow.bestConsecutiveMs)
                    : "-",
        };
    });

    return sortRowsByBestConsecutive(rows);
}

function extractRoundEntries(round) {
    if (!round) {
        return [];
    }
    if (round.leaderboard && round.leaderboard.by_consecutives) {
        return toArray(round.leaderboard.by_consecutives);
    }
    if (round.leaderboard && round.leaderboard.meta && round.leaderboard.meta.primary_leaderboard) {
        return toArray(round.leaderboard[round.leaderboard.meta.primary_leaderboard]);
    }
    if (round.results) {
        return toArray(round.results);
    }
    return [];
}

function extractRoundStartedPilots(round) {
    var started = {};
    var buckets = [];
    if (round && round.leaderboard) {
        buckets.push(round.leaderboard.by_consecutives);
        buckets.push(round.leaderboard.by_race_time);
        buckets.push(round.leaderboard.by_fastest_lap);
        buckets.push(round.leaderboard.by_avg_fastest_lap);
    }
    if (round) {
        buckets.push(round.results);
    }

    for (var i = 0; i < buckets.length; i++) {
        var entries = toArray(buckets[i]);
        for (var e = 0; e < entries.length; e++) {
            var entry = entries[e];
            if (!entry || !isObject(entry)) {
                continue;
            }
            var pilotId = String(entry.pilot_id || entry.pilot || "");
            if (pilotId) {
                started[pilotId] = true;
            }
        }
    }
    return Object.keys(started);
}

function getRoundNumber(round, index) {
    if (!round) {
        return index + 1;
    }
    // Prefer semantic round fields over database ids.
    var candidates = [
        round.round,
        round.round_num,
        round.round_number,
        round.round_id,
        round.number,
    ];
    for (var i = 0; i < candidates.length; i++) {
        var parsed = parseInt(candidates[i], 10);
        if (!Number.isNaN(parsed) && parsed > 0) {
            return parsed;
        }
    }

    // Use position within the heat as a stable fallback.
    return index + 1;
}

function getClassHeatIds(data, classId) {
    if (!classId || !data.heats_by_class || !data.heats_by_class[classId]) {
        return [];
    }
    return toArray(data.heats_by_class[classId]).map(function (v) {
        return String(v);
    });
}

function resolveClassIdForData(data, requestedClassId) {
    if (!requestedClassId) {
        return 0;
    }
    var classes = toArray(data && data.classes ? data.classes : {});
    if (!classes.length) {
        return requestedClassId;
    }
    classes.sort(function (a, b) {
        return Number(a.id) - Number(b.id);
    });

    // Exact class-id match
    for (var i = 0; i < classes.length; i++) {
        if (String(classes[i].id) === String(requestedClassId)) {
            return classes[i].id;
        }
    }

    var idx = parseInt(requestedClassId, 10);
    if (Number.isNaN(idx)) {
        return requestedClassId;
    }

    // Zero-based index fallback
    if (idx >= 0 && idx < classes.length) {
        return classes[idx].id;
    }
    // One-based index fallback
    if (idx - 1 >= 0 && idx - 1 < classes.length) {
        return classes[idx - 1].id;
    }

    return requestedClassId;
}

function findClassInData(data, classId) {
    var classes = toArray(data && data.classes ? data.classes : {});
    if (!classes.length) {
        return null;
    }
    for (var i = 0; i < classes.length; i++) {
        if (String(classes[i].id) === String(classId)) {
            return classes[i];
        }
    }
    return null;
}

function extractClassLeaderboardEntries(classObj) {
    if (!classObj) {
        return [];
    }
    if (classObj.leaderboard && classObj.leaderboard.meta) {
        var primary = classObj.leaderboard.meta.primary_leaderboard || "by_consecutives";
        return toArray(classObj.leaderboard[primary]);
    }
    if (classObj.ranking && classObj.ranking.meta) {
        var rankingPrimary =
            classObj.ranking.meta.primary_ranking ||
            classObj.ranking.meta.primary_leaderboard ||
            "by_consecutives";
        return toArray(classObj.ranking[rankingPrimary]);
    }
    return [];
}

function resolveSourceRoundNumber(entry) {
    if (!entry || !entry.consecutives_source) {
        return NaN;
    }
    var src = entry.consecutives_source;
    var roundCandidates = [src.round, src.round_id, src.round_number, src.round_num];
    for (var i = 0; i < roundCandidates.length; i++) {
        var parsed = parseInt(roundCandidates[i], 10);
        if (!Number.isNaN(parsed) && parsed > 0) {
            return parsed;
        }
    }
    return NaN;
}

function getRoundBreakdown(entry) {
    if (!entry) {
        return null;
    }
    return (
        entry.consecutives_by_round ||
        entry.round_consecutives ||
        entry.by_round ||
        entry.rounds ||
        null
    );
}

function applyRoundBreakdown(pilotRow, breakdown) {
    if (Array.isArray(breakdown)) {
        for (var i = 0; i < breakdown.length; i++) {
            var b = breakdown[i];
            if (isObject(b)) {
                var rn = getRoundNumber(b, i);
                var val = formatAsMinutesSecondsMilliseconds(
                    b.consecutives || b.consecutive || b.value || "-"
                );
                if (rn >= 1 && val !== "-") {
                    pilotRow.rounds[rn] = val;
                }
            } else {
                var plainVal = formatAsMinutesSecondsMilliseconds(b);
                var plainRound = i + 1;
                if (plainRound >= 1 && plainVal !== "-") {
                    pilotRow.rounds[plainRound] = plainVal;
                }
            }
        }
        return;
    }

    if (isObject(breakdown)) {
        var keys = Object.keys(breakdown);
        for (var k = 0; k < keys.length; k++) {
            var key = keys[k];
            var rnObj = parseInt(key, 10);
            var value = breakdown[key];
            var valObj = formatAsMinutesSecondsMilliseconds(
                isObject(value) ? (value.consecutives || value.consecutive || value.value || "-") : value
            );
            if (!Number.isNaN(rnObj) && rnObj >= 1 && valObj !== "-") {
                pilotRow.rounds[rnObj] = valObj;
            }
        }
    }
}

function determineMaxRounds(rows, minRounds) {
    var maxRound = minRounds || 10;
    for (var i = 0; i < rows.length; i++) {
        var rounds = rows[i] && rows[i].rounds ? rows[i].rounds : {};
        var keys = Object.keys(rounds);
        for (var k = 0; k < keys.length; k++) {
            var parsed = parseInt(keys[k], 10);
            if (!Number.isNaN(parsed) && parsed > maxRound) {
                maxRound = parsed;
            }
        }
    }
    return maxRound;
}

function toArray(value) {
    if (!value) {
        return [];
    }
    return Array.isArray(value) ? value : Object.values(value);
}

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function th(text, extraClass) {
    var el = document.createElement("th");
    el.textContent = text;
    if (extraClass) {
        el.className = extraClass;
    }
    return el;
}

function td(text, extraClass) {
    var el = document.createElement("td");
    el.textContent = text;
    if (extraClass) {
        el.className = extraClass;
    }
    return el;
}

function formatAsMinutesSecondsMilliseconds(rawValue) {
    if (!rawValue || rawValue === "-") {
        return "-";
    }
    var ms = parseFormattedToMs(String(rawValue));
    if (Number.isNaN(ms)) {
        return "-";
    }
    return formatMsToMinutesSecondsMilliseconds(ms);
}

function parseFormattedToMs(str) {
    var s = String(str).trim();
    var minSecMatch = s.match(/^(\d+):(\d{1,2})[.:](\d{1,3})$/);
    if (minSecMatch) {
        return (
            (parseInt(minSecMatch[1], 10) * 60 + parseInt(minSecMatch[2], 10)) * 1000 +
            parseInt(String(minSecMatch[3]).padEnd(3, "0").slice(0, 3), 10)
        );
    }
    var secMatch = s.match(/^(\d+)[.:](\d{1,3})$/);
    if (secMatch) {
        return (
            parseInt(secMatch[1], 10) * 1000 +
            parseInt(String(secMatch[2]).padEnd(3, "0").slice(0, 3), 10)
        );
    }
    var asNumber = Number(s);
    if (!Number.isNaN(asNumber)) {
        return Math.round(asNumber * 1000);
    }
    return NaN;
}

function formatMsToMinutesSecondsMilliseconds(ms) {
    var minutes = Math.floor(ms / 60000);
    var seconds = Math.floor((ms % 60000) / 1000);
    var millis = ms % 1000;
    return (
        String(minutes).padStart(2, "0") +
        ":" +
        String(seconds).padStart(2, "0") +
        "." +
        String(millis).padStart(3, "0")
    );
}

function resolveRequestedClassId() {
    var pathMatch = window.location.pathname.match(/\/leaderboard\/(\d+)\/all_heats$/);
    if (pathMatch && pathMatch[1]) {
        var pathId = parseInt(pathMatch[1], 10);
        if (!Number.isNaN(pathId)) {
            return pathId;
        }
    }
    if (typeof stream_class_id !== "undefined") {
        var fromTemplate = parseInt(stream_class_id, 10);
        if (!Number.isNaN(fromTemplate)) {
            return fromTemplate;
        }
    }
    return 0;
}

function fetchAllHeatsData() {
    var classId = allHeatsState.currentClassId;
    if (!classId) {
        return;
    }
    var nameMatch = window.location.pathname.match(/\/stream\/overlay\/([^/]+)\//);
    var overlayName = nameMatch && nameMatch[1] ? nameMatch[1] : "drox";
    var url = "/stream/overlay/" + overlayName + "/leaderboard/" + classId + "/all_heats/data";
    fetch(url)
        .then(function (res) {
            if (!res.ok) {
                throw new Error("bad response");
            }
            return res.json();
        })
        .then(function (payload) {
            allHeatsState.dbRows = payload && payload.rows ? payload.rows : [];
            allHeatsState.dbMaxRounds = payload && payload.max_rounds ? payload.max_rounds : 10;
            allHeatsState.debug = payload && payload.debug ? payload.debug : null;
            allHeatsState.dataSource = allHeatsState.dbRows.length ? "db" : "socket";
            renderAllHeatsTable();
        })
        .catch(function () {
            // Keep socket fallback silently.
            allHeatsState.dataSource = "socket";
        });
}

function findFastestRound(rounds, maxRounds) {
    var bestRound = null;
    var bestLaps = 0;
    var bestMs = Number.POSITIVE_INFINITY;
    for (var col = 1; col <= maxRounds; col++) {
        var value = rounds[col] || rounds[String(col)];
        if (!value || value === "-") {
            continue;
        }
        var meta = parseConsecutiveDisplayMeta(value);
        if (Number.isNaN(meta.ms)) {
            continue;
        }
        if (meta.laps > bestLaps || (meta.laps === bestLaps && meta.ms < bestMs)) {
            bestLaps = meta.laps;
            bestMs = meta.ms;
            bestRound = col;
        }
    }
    return bestRound;
}

function parseConsecutiveDisplayToMs(value) {
    var raw = String(value).trim();
    if (raw === "-" || raw === "DNS") {
        return NaN;
    }
    // Strip optional "L/" prefix, e.g. "3/00:27.532"
    var slashIdx = raw.indexOf("/");
    if (slashIdx >= 0) {
        raw = raw.slice(slashIdx + 1).trim();
    }
    return parseFormattedToMs(raw);
}

function sortRowsByBestConsecutive(rows) {
    return rows.sort(function (a, b) {
        var aMeta = parseConsecutiveDisplayMeta(a.bestConsecutive || a.best_consecutive || "-");
        var bMeta = parseConsecutiveDisplayMeta(b.bestConsecutive || b.best_consecutive || "-");
        var aHasBest = !Number.isNaN(aMeta.ms);
        var bHasBest = !Number.isNaN(bMeta.ms);
        if (aHasBest && bHasBest) {
            if (aMeta.laps !== bMeta.laps) {
                return bMeta.laps - aMeta.laps;
            }
            if (aMeta.ms !== bMeta.ms) {
                return aMeta.ms - bMeta.ms;
            }
        }
        if (aHasBest !== bHasBest) {
            return aHasBest ? -1 : 1;
        }
        return (a.callsign || "").localeCompare(b.callsign || "");
    });
}

function parseConsecutiveDisplayMeta(value) {
    var raw = String(value || "").trim();
    if (!raw || raw === "-" || raw === "DNS") {
        return { laps: 0, ms: NaN };
    }
    var laps = 0;
    var slashIdx = raw.indexOf("/");
    if (slashIdx >= 0) {
        var lapCandidate = parseInt(raw.slice(0, slashIdx).trim(), 10);
        if (!Number.isNaN(lapCandidate)) {
            laps = lapCandidate;
        }
    }
    return {
        laps: laps,
        ms: parseConsecutiveDisplayToMs(raw),
    };
}

function parseConsecutiveLapCount(value) {
    if (!value) {
        return 0;
    }
    var raw = String(value).trim();
    var slashIdx = raw.indexOf("/");
    if (slashIdx >= 0) {
        var slashParsed = parseInt(raw.slice(0, slashIdx).trim(), 10);
        if (!Number.isNaN(slashParsed) && slashParsed > 0) {
            return slashParsed;
        }
    }
    var directParsed = parseInt(raw, 10);
    if (!Number.isNaN(directParsed) && directParsed > 0) {
        return directParsed;
    }
    return 0;
}

function isBetterConsecutive(newLaps, newMs, currentLaps, currentMs) {
    var normalizedNewLaps = Number.isFinite(newLaps) ? newLaps : 0;
    var normalizedCurrentLaps = Number.isFinite(currentLaps) ? currentLaps : 0;
    if (normalizedNewLaps !== normalizedCurrentLaps) {
        return normalizedNewLaps > normalizedCurrentLaps;
    }
    if (Number.isNaN(newMs)) {
        return false;
    }
    return Number.isNaN(currentMs) || newMs < currentMs;
}

function formatConsecutiveDisplay(laps, ms) {
    var time = formatMsToMinutesSecondsMilliseconds(ms);
    if (Number.isFinite(laps) && laps > 0) {
        return String(laps) + "/" + time;
    }
    return time;
}
