var data_dependencies = [
  "all_languages",
  "language",
  "race_status",
  "leaderboard",
  "current_laps",
  "current_heat",
  "class_data",
  "format_data",
];

(function (window, $) {
  "use strict";

  var HOLSESHOT_DISTANCE = 0.32;
  var DEFAULT_TARGET_LAPS = 6;
  var DEFAULT_LAP_MS = 12000;
  var OVERSHOOT_TIMEOUT_MS = 2000;
  var MARKER_HOLD_EPSILON = 0.008;

  var state = {
    raceStatus: null,
    currentHeat: null,
    leaderboardMsg: null,
    currentLaps: null,
    formatsById: {},
    classesById: {},
    pilotsByNode: {},
    targetLaps: DEFAULT_TARGET_LAPS,
    wasRaceRunning: false,
    animationId: null,
  };

  var $rows = null;
  var $shell = null;

  function initSocketWarningWatcher() {
    if (window.__overlaySocketWarningWatcher) {
      return;
    }
    window.__overlaySocketWarningWatcher = true;

    function toggleWarning(isConnected) {
      var $warning = $(".socket-warning");
      if (!$warning.length) {
        return;
      }
      if (isConnected) {
        $warning.stop(true, true).slideUp();
      } else {
        $warning.stop(true, true).slideDown();
      }
    }

    if (typeof socket !== "undefined") {
      socket.on("connect", function () {
        toggleWarning(true);
      });
      socket.on("disconnect", function () {
        toggleWarning(false);
      });
      toggleWarning(socket.connected);
    }
  }

  function cacheDom() {
    $rows = $("#lap_progress_rows");
    $shell = $(".lap-progress-shell");
  }

  function toArray(value) {
    if (!value) {
      return [];
    }
    return Array.isArray(value) ? value : Object.values(value);
  }

  function indexById(collection, idField) {
    var map = {};
    for (var i = 0; i < collection.length; i++) {
      var entry = collection[i];
      if (entry && typeof entry[idField] !== "undefined") {
        map[entry[idField]] = entry;
      }
    }
    return map;
  }

  function extractTargetLaps(formatObj) {
    if (!formatObj) {
      return DEFAULT_TARGET_LAPS;
    }
    var candidateKeys = [
      "number_laps_win",
      "race_to_laps",
      "win_condition_laps",
      "laps_win",
      "target_laps",
      "race_laps",
    ];
    for (var i = 0; i < candidateKeys.length; i++) {
      var key = candidateKeys[i];
      var value = parseInt(formatObj[key], 10);
      if (!isNaN(value) && value > 0) {
        return value;
      }
    }
    return DEFAULT_TARGET_LAPS;
  }

  function resolveFormatId() {
    if (!state.currentHeat) {
      return null;
    }

    if (state.currentHeat.heat_format) {
      return state.currentHeat.heat_format;
    }

    var classId = state.currentHeat.heat_class;
    if (!classId || !state.classesById[classId]) {
      return null;
    }

    var raceClass = state.classesById[classId];
    return (
      raceClass.format_id ||
      raceClass.format_id_rel ||
      raceClass.race_format ||
      null
    );
  }

  function totalTrackUnits() {
    return HOLSESHOT_DISTANCE + state.targetLaps;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function updatePilotColor(node, heatNode) {
    if (!heatNode || !heatNode.activeColor) {
      return "";
    }
    var color = colorvalToHex(heatNode.activeColor);
    state.pilotsByNode[node].color = color;
    return color;
  }

  function measureCompletedUnits(laps) {
    if (!laps || !laps.length) {
      return 0;
    }
    var last = laps[laps.length - 1];
    var lapNumber = parseInt(last.lap_number, 10);
    if (isNaN(lapNumber) || lapNumber < 0) {
      return 0;
    }
    if (lapNumber === 0) {
      return HOLSESHOT_DISTANCE;
    }
    // Extra laps beyond the race target stay pinned at the finish marker.
    var effectiveLap = Math.min(lapNumber, state.targetLaps);
    return HOLSESHOT_DISTANCE + effectiveLap;
  }

  /** Next lap marker ahead of last confirmed progress (HS, L1, L2, …). */
  function nextUnconfirmedMarkerUnits(measuredUnits) {
    var measured = measuredUnits || 0;
    if (measured < HOLSESHOT_DISTANCE) {
      return Math.min(HOLSESHOT_DISTANCE, totalTrackUnits());
    }
    return Math.min(measured + 1, totalTrackUnits());
  }

  function clearOvershootState(pilot) {
    pilot.waitingForLap = false;
    pilot.waitHoldUnits = 0;
    pilot.overshootPastMarkerSinceMs = 0;
  }

  function isPastUnconfirmedMarker(displayUnits, measuredUnits) {
    return (displayUnits || 0) > nextUnconfirmedMarkerUnits(measuredUnits) + MARKER_HOLD_EPSILON;
  }

  /**
   * If extrapolation passes the next marker without a lap time, pull back to that
   * marker after OVERSHOOT_TIMEOUT_MS and hold until current_laps confirms it.
   */
  function updateOvershootHold(pilot, measuredUnits, nowMs, raceRunning) {
    if (!raceRunning || isPilotFinished(pilot)) {
      clearOvershootState(pilot);
      return;
    }

    var marker = nextUnconfirmedMarkerUnits(measuredUnits);

    if (pilot.waitingForLap) {
      if (measuredUnits + MARKER_HOLD_EPSILON >= pilot.waitHoldUnits) {
        clearOvershootState(pilot);
        return;
      }
      pilot.displayUnits = pilot.waitHoldUnits;
      pilot.catchupVelocity = 0;
      pilot.catchupUntilMs = 0;
      return;
    }

    if (isPastUnconfirmedMarker(pilot.displayUnits, measuredUnits)) {
      if (!pilot.overshootPastMarkerSinceMs) {
        pilot.overshootPastMarkerSinceMs = nowMs;
      } else if (nowMs - pilot.overshootPastMarkerSinceMs >= OVERSHOOT_TIMEOUT_MS) {
        pilot.waitingForLap = true;
        pilot.waitHoldUnits = marker;
        pilot.displayUnits = marker;
        pilot.overshootPastMarkerSinceMs = 0;
        pilot.catchupVelocity = 0;
        pilot.catchupUntilMs = 0;
      }
    } else {
      pilot.overshootPastMarkerSinceMs = 0;
    }
  }

  function parseFormattedLapToMs(str) {
    if (!str || typeof str !== "string") {
      return NaN;
    }
    var s = str.trim();
    if (!s || s === "-") {
      return NaN;
    }
    var minSecMatch = s.match(/^(\d+):(\d{1,2})[.:](\d{1,3})$/);
    if (minSecMatch) {
      var millis = minSecMatch[3];
      while (millis.length < 3) {
        millis += "0";
      }
      return (
        (parseInt(minSecMatch[1], 10) * 60 + parseInt(minSecMatch[2], 10)) * 1000 +
        parseInt(millis.slice(0, 3), 10)
      );
    }
    var secMatch = s.match(/^(\d+)[.:](\d{1,3})$/);
    if (secMatch) {
      var secMillis = secMatch[2];
      while (secMillis.length < 3) {
        secMillis += "0";
      }
      return parseInt(secMatch[1], 10) * 1000 + parseInt(secMillis.slice(0, 3), 10);
    }
    return NaN;
  }

  /** Lap duration (ms) from a single lap entry (matches RH node/heat helpers). */
  function lapDurationMs(lap) {
    if (!lap) {
      return NaN;
    }
    var lapNumber = parseInt(lap.lap_number, 10);
    if (isNaN(lapNumber) || lapNumber <= 0) {
      return NaN;
    }
    if (typeof lap.lap_raw === "number" && !isNaN(lap.lap_raw) && lap.lap_raw > 0) {
      return lap.lap_raw;
    }
    var lapRaw = parseFloat(lap.lap_raw);
    if (!isNaN(lapRaw) && lapRaw > 0) {
      return lapRaw;
    }
    if (typeof lap.lap_time === "number" && !isNaN(lap.lap_time) && lap.lap_time > 0) {
      return lap.lap_time;
    }
    if (typeof lap.time === "number" && !isNaN(lap.time) && lap.time > 0) {
      return lap.time;
    }
    return parseFormattedLapToMs(lap.lap_time_formatted || lap.lap_time || "");
  }

  /** Lap duration (ms) for forward extrapolation: prefer the most recently logged timing lap. */
  function extrapolationLapMsFromLaps(laps, previousMs) {
    if (!laps || !laps.length) {
      return previousMs || DEFAULT_LAP_MS;
    }
    var last = laps[laps.length - 1];
    var lastMs = lapDurationMs(last);
    if (!isNaN(lastMs) && lastMs > 0) {
      return lastMs;
    }
    for (var i = laps.length - 2; i >= 0; i--) {
      var ms = lapDurationMs(laps[i]);
      if (!isNaN(ms) && ms > 0) {
        return ms;
      }
    }
    return previousMs || DEFAULT_LAP_MS;
  }

  function advancePilotUnits(pilot, nowMs) {
    if (!pilot) {
      return;
    }
    if (!pilot.lastUpdateMs) {
      pilot.lastUpdateMs = nowMs;
      return;
    }
    var dtMs = Math.max(0, nowMs - pilot.lastUpdateMs);
    if (dtMs <= 0) {
      return;
    }
    var nowRunning =
      isRaceRunning() && !isPilotFinished(pilot) && !pilot.waitingForLap;
    var velocity = nowRunning ? pilot.baseVelocity : 0;
    pilot.displayUnits = clamp(
      (pilot.displayUnits || 0) + velocity * dtMs,
      0,
      totalTrackUnits()
    );
    pilot.lastUpdateMs = nowMs;
  }

  /** Anchor display on a confirmed lap; next segment speed comes from estimatedLapMs. */
  function syncDisplayOnNewLap(pilot, measuredUnits) {
    pilot.displayUnits = measuredUnits;
    pilot.catchupVelocity = 0;
    pilot.catchupUntilMs = 0;
  }

  function isPilotFinished(pilot) {
    return (pilot.completedUnits || 0) >= totalTrackUnits();
  }

  function isRaceRunning() {
    return (
      state.raceStatus &&
      parseInt(state.raceStatus.race_status, 10) === 1
    );
  }

  function syncPilotState() {
    var now = Date.now();
    var raceRunning = isRaceRunning();
    var raceJustStarted = raceRunning && !state.wasRaceRunning;
    var leaderboard = getPrimaryLeaderboard();
    var currentLaps = state.currentLaps && state.currentLaps.node_index
      ? state.currentLaps.node_index
      : {};
    var heatNodes = state.currentHeat && state.currentHeat.heatNodes
      ? state.currentHeat.heatNodes
      : {};

    var activeNodes = {};
    for (var i = 0; i < leaderboard.length; i++) {
      var entry = leaderboard[i];
      var node = parseInt(entry.node, 10);
      if (isNaN(node)) {
        continue;
      }
      activeNodes[node] = true;
      var pilot = state.pilotsByNode[node];
      if (!pilot) {
        pilot = {
          node: node,
          callsign: "",
          position: 0,
          completedUnits: 0,
          estimatedLapMs: DEFAULT_LAP_MS,
          displayUnits: 0,
          lastUpdateMs: now,
          baseVelocity: 1 / DEFAULT_LAP_MS,
          catchupVelocity: 0,
          catchupUntilMs: 0,
          lastLapCount: 0,
          waitingForLap: false,
          waitHoldUnits: 0,
          overshootPastMarkerSinceMs: 0,
          color: "",
        };
        state.pilotsByNode[node] = pilot;
      }

      pilot.callsign = entry.callsign || pilot.callsign || ("Node " + (node + 1));
      pilot.position = parseInt(entry.position, 10) || 0;
      pilot.color = updatePilotColor(node, heatNodes[node]) || pilot.color;

      var nodeIndex = currentLaps[node];
      var laps = nodeIndex && nodeIndex.laps ? nodeIndex.laps : [];
      var lapCount = laps.length;
      var measured = measureCompletedUnits(laps);
      pilot.estimatedLapMs = extrapolationLapMsFromLaps(
        laps,
        pilot.estimatedLapMs
      );
      pilot.baseVelocity = 1 / Math.max(800, pilot.estimatedLapMs);

      // Reset interpolation clock at race start so dots begin from the left
      // instead of carrying elapsed time from pre-race state.
      if (raceJustStarted) {
        var leaderboardLapCount = parseInt(entry.laps, 10);
        if (isNaN(leaderboardLapCount) || leaderboardLapCount <= 0) {
          measured = Math.min(measured, HOLSESHOT_DISTANCE);
        }
        pilot.displayUnits = measured;
        pilot.lastUpdateMs = now;
        pilot.catchupVelocity = 0;
        pilot.catchupUntilMs = 0;
        clearOvershootState(pilot);
      }

      // If lap stream resets (new race), force a clean baseline.
      if (lapCount < pilot.lastLapCount) {
        pilot.displayUnits = measured;
        pilot.lastUpdateMs = now;
        pilot.catchupVelocity = 0;
        pilot.catchupUntilMs = 0;
        clearOvershootState(pilot);
      }

      if (lapCount !== pilot.lastLapCount) {
        clearOvershootState(pilot);
        syncDisplayOnNewLap(pilot, measured);
      } else if (!raceRunning) {
        pilot.displayUnits = measured;
        pilot.catchupVelocity = 0;
        pilot.catchupUntilMs = 0;
        clearOvershootState(pilot);
      } else {
        updateOvershootHold(pilot, measured, now, raceRunning);
      }

      advancePilotUnits(pilot, now);

      pilot.completedUnits = measured;
      pilot.lastLapCount = lapCount;
    }

    state.wasRaceRunning = raceRunning;

    for (var nodeKey in state.pilotsByNode) {
      if (!Object.prototype.hasOwnProperty.call(state.pilotsByNode, nodeKey)) {
        continue;
      }
      if (!activeNodes[nodeKey]) {
        delete state.pilotsByNode[nodeKey];
      }
    }
  }

  function getPrimaryLeaderboard() {
    if (
      !state.leaderboardMsg ||
      !state.leaderboardMsg.current ||
      !state.leaderboardMsg.current.leaderboard
    ) {
      return [];
    }
    var race = state.leaderboardMsg.current.leaderboard;
    var primary = race.meta && race.meta.primary_leaderboard;
    if (!primary || !race[primary]) {
      return [];
    }
    return toArray(race[primary]);
  }

  function renderRows() {
    if (!$rows || !$rows.length) {
      return;
    }
    var pilots = toArray(state.pilotsByNode).sort(function (a, b) {
      return (a.node || 0) - (b.node || 0);
    });
    if ($shell && $shell.length) {
      $shell.css("--pilot-count", Math.max(1, pilots.length));
    }

    var rowMap = {};
    $rows.children(".pilot-progress-row").each(function () {
      rowMap[$(this).attr("data-node")] = $(this);
    });

    for (var i = 0; i < pilots.length; i++) {
      var pilot = pilots[i];
      var key = String(pilot.node);
      if (!rowMap[key] || !rowMap[key].length) {
        rowMap[key] = buildRow(pilot);
      }
      // Re-append each row in sorted order so the visible top row is stable.
      $rows.append(rowMap[key]);
      updateRow(rowMap[key], pilot);
      rowMap[key].toggleClass("top-label-row", i === 0);
    }

    for (var existing in rowMap) {
      if (!Object.prototype.hasOwnProperty.call(rowMap, existing)) {
        continue;
      }
      if (!state.pilotsByNode[existing]) {
        rowMap[existing].remove();
      }
    }
  }

  function buildRow(pilot) {
    var $row = $("<article>")
      .addClass("pilot-progress-row")
      .attr("data-node", String(pilot.node));

    $("<div>")
      .addClass("pilot-progress-label")
      .appendTo($row);

    var $track = $("<div>").addClass("pilot-progress-track").appendTo($row);
    var $labelRail = $("<div>").addClass("pilot-progress-markers").appendTo($track);
    $("<div>").addClass("pilot-progress-line").appendTo($track);
    $("<div>").addClass("pilot-progress-dot").appendTo($track);

    var units = totalTrackUnits();
    var hsPos = (HOLSESHOT_DISTANCE / units) * 100;
    $("<span>")
      .addClass("pilot-progress-marker")
      .css("left", hsPos + "%")
      .appendTo($track);
    $("<span>")
      .addClass("pilot-progress-marker-label")
      .text("HS")
      .css("left", hsPos + "%")
      .appendTo($labelRail);
    for (var lap = 1; lap <= state.targetLaps; lap++) {
      var x = ((HOLSESHOT_DISTANCE + lap) / units) * 100;
      $("<span>")
        .addClass("pilot-progress-marker" + (lap === state.targetLaps ? " finish" : ""))
        .css("left", x + "%")
        .appendTo($track);
      $("<span>")
        .addClass("pilot-progress-marker-label")
        .text("L" + lap)
        .css("left", x + "%")
        .appendTo($labelRail);
    }

    $("<div>").addClass("pilot-progress-finish").appendTo($row);

    return $row;
  }

  function getOrdinal(position) {
    var value = parseInt(position, 10);
    if (isNaN(value) || value <= 0) {
      return "";
    }
    var mod100 = value % 100;
    if (mod100 >= 11 && mod100 <= 13) {
      return value + "th";
    }
    switch (value % 10) {
      case 1:
        return value + "st";
      case 2:
        return value + "nd";
      case 3:
        return value + "rd";
      default:
        return value + "th";
    }
  }

  function updateRow($row, pilot) {
    var displayUnits = pilot.displayUnits || 0;
    var progress = clamp(displayUnits / totalTrackUnits(), 0, 1) * 100;
    $row.find(".pilot-progress-label").text(pilot.callsign || "");
    $row.find(".pilot-progress-dot").css("left", progress + "%");
    $row.find(".pilot-progress-finish").text(getOrdinal(pilot.position));
    if (pilot.color) {
      $row.find(".pilot-progress-dot").css("background", pilot.color);
      $row.find(".pilot-progress-label").css("color", pilot.color);
    }
    $row.toggleClass("finished", isPilotFinished(pilot));
  }

  function updateHeader() {
    var formatId = resolveFormatId();
    if (formatId && state.formatsById[formatId]) {
      state.targetLaps = extractTargetLaps(state.formatsById[formatId]);
    }
  }

  function tick() {
    syncPilotState();
    renderRows();
    state.animationId = window.requestAnimationFrame(tick);
  }

  function onFormatData(msg) {
    var formats = toArray(msg.formats);
    state.formatsById = indexById(formats, "id");
    updateHeader();
    rerenderMarkers();
  }

  function onClassData(msg) {
    var classes = toArray(msg.classes);
    state.classesById = indexById(classes, "id");
    updateHeader();
  }

  function rerenderMarkers() {
    if (!$rows || !$rows.length) {
      return;
    }
    $rows.empty();
  }

  function registerHandlers() {
    socket.on("language", function (msg) {
      if (msg.language) {
        rotorhazard.interface_language = msg.language;
      }
    });
    socket.on("race_status", function (msg) {
      state.raceStatus = msg;
    });
    socket.on("leaderboard", function (msg) {
      state.leaderboardMsg = msg;
    });
    socket.on("current_laps", function (msg) {
      state.currentLaps = msg.current || {};
    });
    socket.on("current_heat", function (msg) {
      state.currentHeat = msg;
      updateHeader();
    });
    socket.on("class_data", onClassData);
    socket.on("format_data", onFormatData);
  }

  $(document).ready(function () {
    rotorhazard.show_messages = false;
    initSocketWarningWatcher();
    cacheDom();
    registerHandlers();
    if (!state.animationId) {
      state.animationId = window.requestAnimationFrame(tick);
    }
  });
})(window, jQuery);
