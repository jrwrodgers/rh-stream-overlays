var data_dependencies = [
  "all_languages",
  "language",
  "race_status",
  "leaderboard",
  "current_laps",
  "current_heat",
  "format_data",
  "class_data",
];

// Store previous total lap count to detect new laps
var previousTotalLapCount = 0;
// Track the last effective display limit so we can rebuild when it changes
var previousEffectiveLimit = null;

// Convert any MM:SS.mmm / HH:MM:SS.mmm tokens within a string to SS.mmm
NodeOverlay.prototype.toSecondsMs = function (value) {
  if (value == null) {
    return "";
  }
  return String(value).replace(/(?:\d+:)+\d+\.\d+/g, function (match) {
    var dotIdx = match.indexOf(".");
    var intPart = match.slice(0, dotIdx);
    var msPart = match.slice(dotIdx + 1);
    var parts = intPart.split(":");
    var totalSeconds = 0;
    for (var i = 0; i < parts.length; i++) {
      totalSeconds = totalSeconds * 60 + parseInt(parts[i], 10);
    }
    return totalSeconds + "." + msPart;
  });
};

// Reformat lap times shown in the lap list as SS.mmm
var _droxOriginalFormatLapTime = NodeOverlay.prototype.formatLapTime;
NodeOverlay.prototype.formatLapTime = function (lap) {
  return this.toSecondsMs(_droxOriginalFormatLapTime.call(this, lap));
};

// Reformat the times shown in the pilot info card and popup (total / last / fastest / consecutives)
var _droxOriginalUpdatePilotInfo = NodeOverlay.prototype.updatePilotInfo;
NodeOverlay.prototype.updatePilotInfo = function (pilotData, primaryLeaderboard) {
  if (pilotData) {
    var reformatted = $.extend({}, pilotData);
    var fields = ["total_time", "last_lap", "fastest_lap", "consecutives"];
    for (var i = 0; i < fields.length; i++) {
      var key = fields[i];
      if (reformatted[key]) {
        reformatted[key] = this.toSecondsMs(reformatted[key]);
      }
    }
    pilotData = reformatted;
  }
  return _droxOriginalUpdatePilotInfo.call(this, pilotData, primaryLeaderboard);
};

var _droxOriginalFormatRankStat = NodeOverlay.prototype.formatRankStat;
NodeOverlay.prototype.formatRankStat = function (pilotData, primaryLeaderboard) {
  var value = _droxOriginalFormatRankStat.call(this, pilotData, primaryLeaderboard);
  if (this.isConsecutiveRace()) {
    return this.toSecondsMs(value);
  }
  return value;
};

// Override showCurrentLaps to only add new laps, not rebuild entire list
NodeOverlay.prototype.showCurrentLaps = function () {
  if (
    !this.currentLaps ||
    !rotorhazard.event ||
    !rotorhazard.event.race_status
  ) {
    return;
  }

  var nodeIndex =
    this.currentLaps.node_index &&
    this.currentLaps.node_index[this.streamnode];
  if (!nodeIndex || !nodeIndex.laps || !this.$lapList.length) {
    if (this.$lapList.length) {
      this.$lapList.empty();
      previousTotalLapCount = 0;
      previousEffectiveLimit = null;
    }
    return;
  }

  var allLaps = nodeIndex.laps;
  var totalLapCount = allLaps.length;

  // Race statuses (from stream_topbar.js): 1 = running, 2 = stopped, 3 = staging.
  // Show all laps whenever the race isn't actively running.
  var raceStatusNum =
    rotorhazard.event.race_status &&
    rotorhazard.event.race_status.race_status;
  var raceIsRunning = raceStatusNum === 1;
  var effectiveLimit = raceIsRunning
    ? this.options.lapDisplayLimit
    : Infinity;

  this.$lapList.toggleClass("show-all-laps", !raceIsRunning);

  var limitChanged =
    previousEffectiveLimit !== null && previousEffectiveLimit !== effectiveLimit;

  // Rebuild the list when empty, on race reset, or when the display limit changes
  if (
    this.$lapList.children().length === 0 ||
    totalLapCount < previousTotalLapCount ||
    limitChanged
  ) {
    this.$lapList.empty();
    var sliceStart = isFinite(effectiveLimit)
      ? Math.max(allLaps.length - effectiveLimit, 0)
      : 0;
    var displayLaps = allLaps.slice(sliceStart);
    for (var i = 0; i < displayLaps.length; i++) {
      var lap = displayLaps[i];
      this.$lapList.prepend(this.buildLapListItem(lap, nodeIndex, i, false));
    }
    previousTotalLapCount = totalLapCount;
    previousEffectiveLimit = effectiveLimit;
    this.updateFastestLapHighlight(displayLaps, nodeIndex);
    this.refreshConsecutiveDisplay();
    return;
  }

  // Only add new laps if we have more than before
  if (totalLapCount > previousTotalLapCount) {
    var newLapsCount = totalLapCount - previousTotalLapCount;

    // Add new laps at the top (prepend)
    for (var j = 0; j < newLapsCount; j++) {
      var lapIndex = totalLapCount - 1 - j;
      var newLap = allLaps[lapIndex];
      var $newLapItem = this.buildLapListItem(newLap, nodeIndex, 0, true);
      this.$lapList.prepend($newLapItem);
    }

    // Trim to the effective limit (no-op when limit is Infinity)
    if (isFinite(effectiveLimit)) {
      var children = this.$lapList.children();
      while (children.length > effectiveLimit) {
        children.last().remove();
        children = this.$lapList.children();
      }
    }

    previousTotalLapCount = totalLapCount;
  }

  previousEffectiveLimit = effectiveLimit;

  // Update fastest lap highlighting for all visible laps
  var highlightLaps = isFinite(effectiveLimit)
    ? allLaps.slice(Math.max(allLaps.length - effectiveLimit, 0))
    : allLaps;
  this.updateFastestLapHighlight(highlightLaps, nodeIndex);
  this.refreshConsecutiveDisplay();
};

// Update fastest lap highlighting dynamically
NodeOverlay.prototype.updateFastestLapHighlight = function (displayLaps, nodeIndex) {
  var self = this;

  // Remove fastest-lap class from all items first
  this.$lapList.find("li").removeClass("fastest-lap");

  // Find and highlight the fastest lap
  if (typeof nodeIndex.fastest_lap_index !== "undefined") {
    displayLaps.forEach(function (lap) {
      if (typeof lap.lap_index !== "undefined" && lap.lap_index === nodeIndex.fastest_lap_index) {
        // Find the corresponding DOM element
        // Items are prepended, so we need to find by lap_index
        self.$lapList.find("li").each(function () {
          var $lapNumBox = $(this).find(".lap-num-box");
          var lapLabel = lap.lap_number === 0 ? "HS" : lap.lap_number.toString();
          if ($lapNumBox.text() === lapLabel) {
            $(this).addClass("fastest-lap");
          }
        });
      }
    });
  }
};

// Override the buildLapListItem method for Apex theme
NodeOverlay.prototype.buildLapListItem = function (lap, nodeIndex, index, shouldAnimate) {
  var lapTime = this.formatLapTime(lap);
  var lapLabel = lap.lap_number === 0 ? "HS" : lap.lap_number;

  // Create lap number box
  var lapNumBox = $("<div>")
    .addClass("lap-num-box")
    .text(lapLabel);

  // Create lap time box
  var lapTimeBox = $("<div>")
    .addClass("lap-time-box")
    .text(lapTime);

  // Create list item with both boxes
  var lapItem = $("<li>")
    .append(lapNumBox)
    .append(lapTimeBox);

  // Animate new laps
  if (shouldAnimate) {
    lapItem.addClass("new-lap");
    // Remove animation class after it completes
    setTimeout(function () {
      lapItem.removeClass("new-lap");
    }, 400);
  }

  if (lap.lap_number === 0) {
    lapItem.addClass("from_start");
  }

  if (
    typeof lap.lap_index !== "undefined" &&
    lap.lap_index === nodeIndex.fastest_lap_index
  ) {
    lapItem.addClass("fastest-lap");
  }

  if (
    index > 0 &&
    typeof lap.lap_raw === "number" &&
    lap.lap_raw < rotorhazard.min_lap * 1000
  ) {
    lapItem.addClass("min-lap-warning");
  }

  return lapItem;
};

new NodeOverlay({
  streamnode: streamnode,
  lapDisplayLimit: 3,
  popupAnimation: function ($popup) {
    if (!$popup || !$popup.length) {
      return;
    }

    // Add 'show' class to trigger CSS zoom animation
    $popup.addClass("show");

    // Remove 'show' class after animation completes (2.9s total: 0.4s in + 2.2s delay + 0.3s out)
    setTimeout(function () {
      $popup.removeClass("show");
    }, 2900);
  },
});
