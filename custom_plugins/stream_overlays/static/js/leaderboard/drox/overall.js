var data_dependencies = [
    "all_languages",
    "language",
    "result_data",
];

rotorhazard.show_messages = false;
var result_data;

$(document).ready(function () {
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
        if (msg.heat_class) {
            stream_class_id = msg.heat_class;
            if (result_data != undefined) {
                showResultsData(result_data);
            }
        } else {
            showNoResults();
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
    if (!$.isEmptyObject(data.heats)) {
        for (let class_id in data.heats_by_class) {
            if (class_id == stream_class_id) {
                let current_class = data.classes[class_id];
                let displayType = current_class.leaderboard.meta.primary_leaderboard;
                let current_class_leaderboard = current_class.leaderboard[displayType];

                // If class is not empty
                if (current_class) {
                    // Define class name
                    if (current_class.name) {
                        class_name = current_class.name + " - Overall Ranking";
                    } else {
                        class_name = __("Class") + " " + current_class.id + " - Overall Ranking";
                    }
                    $("#header h1").html(class_name);

                    // If class has ranking
                    if (current_class.ranking) {
                        console.log("Ranking:", current_class.ranking);
                    } else if ([current_class_leaderboard].length) {
                        generateLeaderboard(current_class_leaderboard, displayType);
                    } else {
                        showNoResults();
                    }
                }
            }
        }
    } else {
        showNoResults();
    }
}

// Function to dynamically generate the leaderboard
function generateLeaderboard(data, displayType) {
    var leaderboard = document.getElementById("leaderboard");
    leaderboard.innerHTML = "";

    // Create 4 columns
    for (var i = 0; i < 4; i++) {
        var column = document.createElement("div");
        column.className = "column";
        leaderboard.appendChild(column);
    }

    // Add the data to the columns
    var columns = document.querySelectorAll(".column");
    for (var i = 0; i < Math.min(data.length, 32); i++) {
        var columnIndex = Math.floor(i / 8);
        var column = columns[columnIndex];

        // Create an entry element
        var entry = document.createElement("div");
        entry.className = "entry";

        // Create a box for the position
        var positionBox = document.createElement("div");
        positionBox.className = "box position";

        // Add the position to the box
        var position = document.createElement("p");
        position.textContent = data[i].position;
        positionBox.appendChild(position);

        // Set the color of the box based on the position
        switch (data[i].position) {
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

        // Add the box to the entry
        entry.appendChild(positionBox);

        // Add pilot and points details
        var infoWrap = document.createElement("div");
        infoWrap.className = "pilot-info-wrap";

        var pilotName = document.createElement("p");
        pilotName.id = "pilot_name";
        pilotName.textContent = data[i].callsign;
        infoWrap.appendChild(pilotName);

        if (isCumulativePointsMode(displayType, data[i])) {
            var pointsTotal = document.createElement("p");
            pointsTotal.className = "points-total";
            pointsTotal.textContent = "Total: " + getCumulativePointsValue(data[i]);
            infoWrap.appendChild(pointsTotal);

            var pointsPerHeat = document.createElement("p");
            pointsPerHeat.className = "points-per-heat";
            pointsPerHeat.textContent = "Per heat: " + getPointsPerHeatValue(data[i]);
            infoWrap.appendChild(pointsPerHeat);
        }

        entry.appendChild(infoWrap);
        column.appendChild(entry);

        // Animation to show the entries
        setTimeout(function (entry) {
            entry.classList.add("show");
        }, 100 * i, entry);
    }
}

function isCumulativePointsMode(displayType, dataItem) {
    if (displayType && String(displayType).toLowerCase().includes("point")) {
        return true;
    }
    if (!dataItem) {
        return false;
    }
    return (
        hasValue(dataItem.cumulative_points) ||
        hasValue(dataItem.total_points) ||
        hasValue(dataItem.points_per_heat) ||
        hasValue(dataItem.heat_points) ||
        hasValue(dataItem.round_points)
    );
}

function getCumulativePointsValue(dataItem) {
    if (hasValue(dataItem.cumulative_points)) {
        return dataItem.cumulative_points;
    }
    if (hasValue(dataItem.total_points)) {
        return dataItem.total_points;
    }
    if (hasValue(dataItem.points) && !isObject(dataItem.points)) {
        return dataItem.points;
    }
    return "-";
}

function getPointsPerHeatValue(dataItem) {
    var source =
        dataItem.points_per_heat ||
        dataItem.heat_points ||
        dataItem.round_points ||
        dataItem.points_per_round;
    if (!source && isObject(dataItem.points)) {
        source = dataItem.points.by_heat || dataItem.points.per_heat || dataItem.points.rounds || dataItem.points.breakdown;
    }
    if (!source) {
        return "-";
    }
    if (Array.isArray(source)) {
        var parts = [];
        for (var i = 0; i < source.length; i++) {
            var item = source[i];
            if (isObject(item)) {
                var heatLabel = item.heat || item.heat_id || item.round || item.round_id || item.id || (i + 1);
                var val = extractPointsValue(item);
                parts.push("H" + heatLabel + ":" + (val !== null ? val : "-"));
            } else {
                parts.push("H" + (i + 1) + ":" + item);
            }
        }
        return parts.join(" | ");
    }
    if (isObject(source)) {
        var keys = Object.keys(source).sort(function (a, b) {
            return Number(a) - Number(b);
        });
        var values = [];
        for (var j = 0; j < keys.length; j++) {
            var key = keys[j];
            var value = source[key];
            values.push("H" + key + ":" + (extractPointsValue(value) ?? value));
        }
        return values.length ? values.join(" | ") : "-";
    }
    return String(source);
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
    return null;
}

function hasValue(value) {
    return value !== undefined && value !== null && value !== "";
}

function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
}
