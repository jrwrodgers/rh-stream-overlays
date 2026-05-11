var data_dependencies = [
    "all_languages",
    "language",
    "result_data",
];

rotorhazard.show_messages = false;
var result_data;
var followCurrentHeatClass = true;
var requestedClassId = 0;

$(document).ready(function () {
    requestedClassId = resolveRequestedClassId();
    stream_class_id = requestedClassId;
    followCurrentHeatClass = requestedClassId === 0;

    console.log("stream_class_id:", stream_class_id);
    if (stream_class_id == 0) {
        socket.emit("load_data", { "load_types": [
            "current_heat",
        ]});
    }

    socket.on("language", function (msg) {
        if (msg.language) {
            rotorhazard.interface_language = msg.language;
        }
    });

    // Will update after changing heat
    socket.on("current_heat", function (msg) {
        if (followCurrentHeatClass && msg.heat_class) {
            stream_class_id = msg.heat_class;
            if (result_data != undefined) {
                showResultsData(result_data);
            }
        } else {
            // Keep pinned class pages fixed; for "current class" keep using last results.
            if (result_data != undefined) {
                showResultsData(result_data);
            } else {
                showNoResults();
            }
        }
    });

    socket.on("result_data", function (msg) {
        result_data = msg;
        showResultsData(result_data);
    });
});

function showNoResults() {
    $("#header h1").html(__("No Data"));
    $("#leaderboard").html("<p>" + __("There is no saved race data available to view.") + "</p>");
}

function showResultsData(data) {
    if (!data || !data.classes) {
        showNoResults();
        return;
    }

    var targetClassId = String(stream_class_id);
    if (
        followCurrentHeatClass &&
        (!targetClassId || targetClassId === "0" || !findClassById(data.classes, targetClassId))
    ) {
        var classesArray = toArray(data.classes);
        if (classesArray.length) {
            classesArray.sort(function (a, b) {
                return Number(a.id) - Number(b.id);
            });
            targetClassId = String(classesArray[0].id);
        }
    }

    var currentClass = findClassById(data.classes, targetClassId);
    if (!currentClass) {
        showNoResults();
        return;
    }

    var classRows = getClassRows(currentClass);
    var displayType = classRows.displayType;
    var leaderboardRows = classRows.rows;

    if (currentClass.name) {
        className = "Leaderboard - " + currentClass.name;
    } else {
        className = "Leaderboard - Class " + currentClass.id;
    }
    $("#title").html(className);

    if (leaderboardRows.length) {
        generateLeaderboard(leaderboardRows, displayType, intervalTime = 10);
    } else {
        showNoResults();
    }
}

let currentGroupIndex = 0;
const itemsPerPage = 8;
let intervalID;

function generateLeaderboard(data, displayType, intervalTime) {
    console.log("leaderboard:", data);
    const groupedData = chunkArray(data, itemsPerPage);
    updateHeaderLabels(displayType);
    displayGroup(data, groupedData, displayType, currentGroupIndex);

    if (data.length > itemsPerPage) {
        clearInterval(intervalID);
        intervalID = setInterval(() => {
            currentGroupIndex = (currentGroupIndex + 1) % groupedData.length;
            hideEntries().then(() => {
                displayGroup(data, groupedData, displayType, currentGroupIndex);
            });
        }, intervalTime * 1000);
        document.getElementById("currentIndexIndicator").style.display = "block";
    } else {
        document.getElementById("currentIndexIndicator").style.display = "none";
    }
}

function chunkArray(array, chunkSize) {
    const results = [];
    for (let i = 0; i < array.length; i += chunkSize) {
        results.push(array.slice(i, i + chunkSize));
    }
    return results;
}

// Function to display the group of entries
function displayGroup(data, groupedData, displayType, groupIndex) {
    const leaderboard = document.getElementById("leaderboard");
    leaderboard.innerHTML = "";

    const group = groupedData[groupIndex];
    group.forEach((dataItem, index) => {
        const entry = createEntry(dataItem, displayType);
        leaderboard.appendChild(entry);

        // Add the show class to activate the animation
        setTimeout(() => {
            entry.classList.add("show");
        }, 100 * index);
    });

    // Update the current index indicator
    const currentIndexIndicator = document.getElementById("currentIndexIndicator");
    const isShortVersion = window.innerHeight <= 720;
    const startRange = groupIndex * itemsPerPage + 1;
    const endRange = Math.min((groupIndex + 1) * itemsPerPage, data.length);
    currentIndexIndicator.textContent = isShortVersion ? `${startRange}-${endRange}/${data.length}` : `Showing ${startRange}-${endRange} of ${data.length}`;
}

// Function to create an entry element
function createEntry(dataItem, displayType) {
    var entry = document.createElement("div");
    entry.className = "entry";

    var positionBox = document.createElement("div");
    positionBox.className = "box position";

    var position = document.createElement("p");
    position.textContent = dataItem.position;
    positionBox.appendChild(position);

    // Set the color of the box based on the position
    switch (dataItem.position) {
        case 1:
            positionBox.style.backgroundColor = "gold";
            break;
        case 2:
            positionBox.style.backgroundColor = "silver";
            break;
        case 3:
            positionBox.style.backgroundColor = "#cd7f32";
            break;
        default:
            positionBox.style.backgroundColor = "#1f3b5b";
    }

    entry.appendChild(positionBox);

    var info = document.createElement("div");
    info.className = "info";

    var leftInfo = createLeftInfo(dataItem.callsign);
    var rightInfo = createRightInfo(dataItem, displayType);

    info.appendChild(leftInfo);
    info.appendChild(rightInfo);
    entry.appendChild(info);
    return entry;
}

function createLeftInfo(callsign) {
    var leftInfo = document.createElement("div");
    leftInfo.className = "left";
    var pilotName = document.createElement("p");
    pilotName.className = "pilot_name";
    pilotName.textContent = callsign;

    leftInfo.appendChild(pilotName);
    return leftInfo;
}

function createRightInfo(dataItem, displayType) {
    displayType = normalizeDisplayType(displayType);
    var rightInfo = document.createElement("div");
    rightInfo.className = "right";

    if (isCumulativePointsMode(displayType, dataItem)) {
        rightInfo.style.gridTemplateColumns = "repeat(2, 1fr)";
        rightInfo.appendChild(
            createTextElement("p", "cumulative_points", getCumulativePointsValue(dataItem))
        );
        rightInfo.appendChild(
            createTextElement("p", "points_per_heat", getPointsPerHeatValue(dataItem))
        );
    } else if (displayType == "by_race_time") {
        rightInfo.style.gridTemplateColumns = "repeat(3, 1fr)";
        rightInfo.appendChild(createTextElement("p", "laps", dataItem.laps));
        rightInfo.appendChild(createTextElement("p", "avg", dataItem.average_lap));
        rightInfo.appendChild(createTextElement("p", "total_time", dataItem.total_time));
    } else if (displayType == "by_fastest_lap") {
        rightInfo.style.gridTemplateColumns = "repeat(2, 1fr)";
        rightInfo.appendChild(createTextElement("p", "fastest_lap", dataItem.fastest_lap));
        let sourceInfo = dataItem.fastest_lap_source;
        rightInfo.appendChild(createTextElement("p", "source", sourceInfo.displayname + " / " + __("Round") + " " + sourceInfo.round));
    } else if (displayType == "by_consecutives") {
        rightInfo.style.gridTemplateColumns = "repeat(2, 1fr)";
        rightInfo.appendChild(createTextElement("p", "consecutive", dataItem.consecutives_base + "/" + dataItem.consecutives));
        let sourceInfo = dataItem.consecutives_source;
        rightInfo.appendChild(createTextElement("p", "source", sourceInfo.displayname + " / " + __("Round") + " " + sourceInfo.round));
    }

    return rightInfo;
}

function createTextElement(tag, className, textContent) {
    var element = document.createElement(tag);
    element.className = className;
    element.textContent = textContent;
    return element;
}

// Function to dynamically define the header labels based on the display type
function updateHeaderLabels(displayType) {
    displayType = normalizeDisplayType(displayType);
    var headerRight = document.querySelector("#header .right");
    headerRight.innerHTML = "";

    let labels = [];
    if (isCumulativePointsMode(displayType)) {
        headerRight.style.gridTemplateColumns = "repeat(2, 1fr)";
        labels = ["TOTAL POINTS", "POINTS / HEAT"];
    } else if (displayType == "by_race_time") {
        headerRight.style.gridTemplateColumns = "repeat(3, 1fr)";
        labels = ["LAPS", "AVG", "TOTAL"];
    } else if (displayType == "by_fastest_lap") {
        headerRight.style.gridTemplateColumns = "repeat(2, 1fr)";
        labels = ["FASTEST LAP", "SOURCE"];
    } else if (displayType == "by_consecutives") {
        headerRight.style.gridTemplateColumns = "repeat(2, 1fr)";
        labels = ["CONSECUTIVE", "SOURCE"];
    }

    labels.forEach((labelText) => {
        let label = document.createElement("p");
        label.className = "label";
        label.textContent = labelText;
        headerRight.appendChild(label);
    });
}

// Function to hide the entries before displaying the next group
function hideEntries() {
    return new Promise((resolve) => {
        const entries = document.querySelectorAll(".entry");
        entries.forEach((entry, index) => {
            setTimeout(() => {
                entry.classList.add("hide");
            }, 100 * index);
        });
        setTimeout(resolve, 100 * entries.length + 500);
    });
}

function isCumulativePointsMode(displayType, dataItem) {
    var normalizedType = normalizeDisplayType(displayType);
    if (normalizedType === "by_consecutives" || normalizedType === "by_fastest_lap" || normalizedType === "by_race_time") {
        return false;
    }
    if (displayType && String(displayType).toLowerCase().includes("point")) {
        return true;
    }
    if (!dataItem) {
        return false;
    }
    return (
        hasValue(dataItem.cumulative_points) ||
        hasValue(dataItem.total_points) ||
        hasValue(dataItem.points) ||
        Array.isArray(dataItem.points_per_heat) ||
        Array.isArray(dataItem.heat_points) ||
        isObject(dataItem.points_per_heat) ||
        isObject(dataItem.heat_points)
    );
}

function getCumulativePointsValue(dataItem) {
    if (hasValue(dataItem.cumulative_points)) {
        return String(dataItem.cumulative_points);
    }
    if (hasValue(dataItem.total_points)) {
        return String(dataItem.total_points);
    }
    if (hasValue(dataItem.points)) {
        return String(dataItem.points);
    }
    return "-";
}

function getPointsPerHeatValue(dataItem) {
    var source = getPointsPerHeatSource(dataItem);
    if (!source) {
        return "-";
    }

    if (Array.isArray(source)) {
        if (!source.length) {
            return "-";
        }
        var arrValues = [];
        for (var i = 0; i < source.length; i++) {
            var item = source[i];
            if (isObject(item)) {
                var heatLabel =
                    item.heat ||
                    item.heat_id ||
                    item.round ||
                    item.round_id ||
                    item.id ||
                    (i + 1);
                var pointsValue =
                    extractPointsValue(item) ??
                    item.value ??
                    item.points_awarded ??
                    item.score_value ??
                    item;
                arrValues.push("H" + heatLabel + ":" + pointsValue);
            } else {
                arrValues.push("H" + (i + 1) + ":" + item);
            }
        }
        return arrValues.join(" | ");
    }

    if (isObject(source)) {
        return formatPointsObject(source);
    }

    return String(source);
}

function getPointsPerHeatSource(dataItem) {
    var directCandidates = [
        "points_per_heat",
        "heat_points",
        "pointsByHeat",
        "heatPoints",
        "round_points",
        "points_per_round",
        "roundPoints",
        "rounds",
    ];
    for (var i = 0; i < directCandidates.length; i++) {
        var key = directCandidates[i];
        if (hasValue(dataItem[key])) {
            return dataItem[key];
        }
    }

    // If points object exists, it might contain per-heat details.
    if (isObject(dataItem.points)) {
        if (hasValue(dataItem.points.by_heat)) {
            return dataItem.points.by_heat;
        }
        if (hasValue(dataItem.points.per_heat)) {
            return dataItem.points.per_heat;
        }
        if (hasValue(dataItem.points.breakdown)) {
            return dataItem.points.breakdown;
        }
        if (hasValue(dataItem.points.rounds)) {
            return dataItem.points.rounds;
        }
    }

    // Check nested stats/ranking payloads often used for points methods.
    var nestedCandidates = ["stats", "ranking", "meta", "details"];
    for (var n = 0; n < nestedCandidates.length; n++) {
        var nested = dataItem[nestedCandidates[n]];
        if (!isObject(nested)) {
            continue;
        }
        if (hasValue(nested.points_per_heat)) {
            return nested.points_per_heat;
        }
        if (hasValue(nested.heat_points)) {
            return nested.heat_points;
        }
        if (hasValue(nested.round_points)) {
            return nested.round_points;
        }
        if (hasValue(nested.points_breakdown)) {
            return nested.points_breakdown;
        }
    }

    // Last-resort heuristic: look for any object key containing both point + heat/round
    var keys = Object.keys(dataItem);
    for (var j = 0; j < keys.length; j++) {
        var lower = keys[j].toLowerCase();
        if (
            lower.includes("point") &&
            (lower.includes("heat") || lower.includes("round")) &&
            hasValue(dataItem[keys[j]])
        ) {
            return dataItem[keys[j]];
        }
    }
    return null;
}

function formatPointsObject(source) {
    var keys = Object.keys(source);
    if (!keys.length) {
        return "-";
    }

    // Numeric-like keys: {"1":12,"2":9}
    var numericLike = keys.every(function (k) {
        return !Number.isNaN(Number(k));
    });
    if (numericLike) {
        keys.sort(function (a, b) {
            return Number(a) - Number(b);
        });
        var numericValues = [];
        for (var i = 0; i < keys.length; i++) {
            numericValues.push("H" + keys[i] + ":" + source[keys[i]]);
        }
        return numericValues.join(" | ");
    }

    // Named keys with point payloads: {"Heat 1":{"points":12}, ...}
    var values = [];
    for (var j = 0; j < keys.length; j++) {
        var key = keys[j];
        var value = source[key];
        var pointValue = extractPointsValue(value);
        values.push(key + ":" + (pointValue !== null ? pointValue : value));
    }
    return values.join(" | ");
}

function extractPointsValue(value) {
    if (!isObject(value)) {
        return null;
    }
    if (hasValue(value.points)) {
        return value.points;
    }
    if (hasValue(value.score)) {
        return value.score;
    }
    if (hasValue(value.total)) {
        return value.total;
    }
    if (hasValue(value.value)) {
        return value.value;
    }
    if (hasValue(value.points_awarded)) {
        return value.points_awarded;
    }
    return null;
}

function hasValue(value) {
    return value !== undefined && value !== null && value !== "";
}

function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

function resolveRequestedClassId() {
    var pathMatch = window.location.pathname.match(/\/leaderboard\/(\d+)\/class$/);
    if (pathMatch && pathMatch[1]) {
        return parseInt(pathMatch[1], 10);
    }

    if (typeof stream_class_id !== "undefined") {
        var fromTemplate = parseInt(stream_class_id, 10);
        if (!Number.isNaN(fromTemplate)) {
            return fromTemplate;
        }
    }
    return 0;
}

function toArray(value) {
    if (!value) {
        return [];
    }
    return Array.isArray(value) ? value : Object.values(value);
}

function findClassById(classesData, classId) {
    if (!classesData) {
        return null;
    }
    // map-style lookup first
    if (classesData[classId]) {
        return classesData[classId];
    }

    // fallback for array-style class collections
    var classesArray = toArray(classesData);
    for (var i = 0; i < classesArray.length; i++) {
        if (String(classesArray[i].id) === String(classId)) {
            return classesArray[i];
        }
    }

    // If no exact id match, also allow zero-based index addressing:
    // /leaderboard/2/class => third class in id-sorted order
    var requestedIndex = parseInt(classId, 10);
    if (!Number.isNaN(requestedIndex) && requestedIndex >= 0 && classesArray.length) {
        classesArray.sort(function (a, b) {
            return Number(a.id) - Number(b.id);
        });
        if (requestedIndex < classesArray.length) {
            return classesArray[requestedIndex];
        }

        // Also allow one-based index addressing:
        // /leaderboard/2/class => second class in id-sorted order
        var oneBasedIndex = requestedIndex - 1;
        if (oneBasedIndex >= 0 && oneBasedIndex < classesArray.length) {
            return classesArray[oneBasedIndex];
        }
    }
    return null;
}

function getClassRows(currentClass) {
    // Preferred path: class.leaderboard
    if (currentClass.leaderboard && currentClass.leaderboard.meta) {
        var primary = currentClass.leaderboard.meta.primary_leaderboard || "by_race_time";
        var rows = toArray(currentClass.leaderboard[primary]);
        if (rows.length) {
            return { displayType: primary, rows: rows };
        }
    }

    // Fallback path: class.ranking may be used by some RH ranking methods
    if (currentClass.ranking) {
        // ranking could be {meta, by_*} or already an array/object of rows
        if (currentClass.ranking.meta) {
            var rankingPrimary =
                currentClass.ranking.meta.primary_ranking ||
                currentClass.ranking.meta.primary_leaderboard ||
                "by_race_time";
            var rankingRows = toArray(currentClass.ranking[rankingPrimary]);
            if (rankingRows.length) {
                return { displayType: rankingPrimary, rows: rankingRows };
            }
        }
        var directRankingRows = toArray(currentClass.ranking);
        if (directRankingRows.length) {
            return { displayType: "by_points", rows: directRankingRows };
        }
    }

    return { displayType: "by_race_time", rows: [] };
}

function normalizeDisplayType(displayType) {
    var raw = String(displayType || "").toLowerCase();
    if (!raw) {
        return "by_race_time";
    }

    if (raw === "by_race_time" || raw === "race_time" || raw === "total_time") {
        return "by_race_time";
    }
    if (
        raw === "by_fastest_lap" ||
        raw === "fastest_lap" ||
        raw === "fastest-lap"
    ) {
        return "by_fastest_lap";
    }
    if (
        raw === "by_consecutives" ||
        raw === "fastest-consecutive" ||
        raw === "fastest_consecutive" ||
        raw === "consecutive" ||
        raw === "consecutives"
    ) {
        return "by_consecutives";
    }
    return raw;
}
