var data_dependencies = [
    "all_languages",
    "language",
    "heat_data",
    "pilot_data",
    "class_data",
    "frequency_data",
];

var heatScheduleState = {
    numNodes: typeof heat_schedule_num_nodes !== "undefined" ? heat_schedule_num_nodes : 0,
    filterClassId: resolveFilterClassId(),
    heats: [],
    heatById: {},
    pilotsById: {},
    classesById: {},
    frequencyByNode: {},
    classElements: [],
    currentClassIndex: 0,
    classRotationIntervalMs: 12000,
    rotationTimer: null,
    ready: {
        heats: false,
        pilots: false,
        classes: false,
        frequencies: false,
    },
};

rotorhazard.show_messages = false;

$(document).ready(function () {
    initializeNodeModels();
    updateFilterLabel();

    socket.on("language", function (msg) {
        if (msg.language) {
            rotorhazard.interface_language = msg.language;
        }
    });

    socket.on("heat_data", function (msg) {
        heatScheduleState.heats = toArray(msg && msg.heats);
        heatScheduleState.heatById = indexById(heatScheduleState.heats, "id");
        heatScheduleState.ready.heats = true;
        renderHeatSchedule();
    });

    socket.on("pilot_data", function (msg) {
        heatScheduleState.pilotsById = indexById(toArray(msg && msg.pilots), "pilot_id");
        heatScheduleState.ready.pilots = true;
        renderHeatSchedule();
    });

    socket.on("class_data", function (msg) {
        heatScheduleState.classesById = indexById(toArray(msg && msg.classes), "id");
        heatScheduleState.ready.classes = true;
        updateFilterLabel();
        renderHeatSchedule();
    });

    socket.on("frequency_data", function (msg) {
        applyFrequencyData(msg);
        heatScheduleState.ready.frequencies = true;
        renderHeatSchedule();
    });
});

function initializeNodeModels() {
    for (var i = 0; i < heatScheduleState.numNodes; i++) {
        rotorhazard.nodes[i] = new nodeModel();
    }
}

function applyFrequencyData(msg) {
    if (!msg || !msg.fdata) {
        return;
    }
    heatScheduleState.frequencyByNode = {};
    for (var idx in msg.fdata) {
        if (!Object.prototype.hasOwnProperty.call(msg.fdata, idx)) {
            continue;
        }
        var nodeIndex = parseInt(idx, 10);
        if (Number.isNaN(nodeIndex)) {
            continue;
        }
        heatScheduleState.frequencyByNode[nodeIndex] = msg.fdata[idx];
        if (typeof freq !== "undefined" && typeof freq.getFObjbyFData === "function") {
            var fObj = freq.getFObjbyFData(msg.fdata[idx]);
            if (rotorhazard.nodes[nodeIndex]) {
                rotorhazard.nodes[nodeIndex].fObj = fObj;
            }
        }
    }
}

function renderHeatSchedule() {
    var root = document.getElementById("heat-schedule-root");
    if (!root) {
        return;
    }

    stopRotation();
    root.className = "heat-schedule-root";

    if (!isScheduleDataReady()) {
        root.classList.add("is-loading");
        root.textContent = __("Loading") + "...";
        return;
    }

    var sections = buildClassSections();
    root.innerHTML = "";
    root.classList.remove("is-loading", "is-empty");
    heatScheduleState.classElements = [];
    heatScheduleState.currentClassIndex = 0;

    if (!sections.length) {
        root.classList.add("is-empty");
        root.textContent = __("No Data");
        updateFilterLabel();
        return;
    }

    for (var i = 0; i < sections.length; i++) {
        var sectionEl = renderClassSection(sections[i]);
        if (sectionEl) {
            sectionEl.dataset.classIndex = String(heatScheduleState.classElements.length);
            root.appendChild(sectionEl);
            heatScheduleState.classElements.push(sectionEl);
        }
    }

    if (!heatScheduleState.classElements.length) {
        root.classList.add("is-empty");
        root.textContent = __("No Data");
        updateFilterLabel();
        return;
    }

    showClassPage(heatScheduleState.currentClassIndex);
    updateFilterLabel();

    if (!heatScheduleState.filterClassId && heatScheduleState.classElements.length > 1) {
        startRotation();
    }
}

function showClassPage(pageIndex) {
    var classes = heatScheduleState.classElements;
    if (!classes.length) {
        return;
    }

    heatScheduleState.currentClassIndex =
        ((pageIndex % classes.length) + classes.length) % classes.length;

    for (var i = 0; i < classes.length; i++) {
        var isActive = i === heatScheduleState.currentClassIndex;
        classes[i].classList.toggle("is-active", isActive);
        classes[i].classList.toggle("is-hidden", !isActive);
        classes[i].setAttribute("aria-hidden", isActive ? "false" : "true");
    }

    updateFilterLabel();
}

function advanceClass() {
    if (heatScheduleState.filterClassId) {
        return;
    }
    showClassPage(heatScheduleState.currentClassIndex + 1);
}

function startRotation() {
    stopRotation();
    heatScheduleState.rotationTimer = window.setInterval(
        advanceClass,
        heatScheduleState.classRotationIntervalMs
    );
}

function stopRotation() {
    if (heatScheduleState.rotationTimer) {
        window.clearInterval(heatScheduleState.rotationTimer);
        heatScheduleState.rotationTimer = null;
    }
}

function buildClassSections() {
    var classMap = {};
    var unassignedHeats = [];

    for (var i = 0; i < heatScheduleState.heats.length; i++) {
        var heat = heatScheduleState.heats[i];
        if (!heat || typeof heat.id === "undefined") {
            continue;
        }
        if (heatScheduleState.filterClassId && !classMatchesFilter(heat.class_id)) {
            continue;
        }
        if (!heat.class_id) {
            unassignedHeats.push(heat);
            continue;
        }
        var classId = String(heat.class_id);
        if (!classMap[classId]) {
            classMap[classId] = {
                classId: heat.class_id,
                className: resolveClassName(heat.class_id),
                classOrder: resolveClassOrder(heat.class_id),
                heats: [],
            };
        }
        classMap[classId].heats.push(heat);
    }

    var sections = Object.keys(classMap)
        .map(function (key) {
            return classMap[key];
        })
        .sort(compareClassSections);

    for (var j = 0; j < sections.length; j++) {
        sections[j].heats.sort(compareHeats);
    }

    if (unassignedHeats.length) {
        unassignedHeats.sort(compareHeats);
        sections.push({
            classId: 0,
            className: __("Unclassified"),
            classOrder: Number.MAX_SAFE_INTEGER,
            heats: unassignedHeats,
        });
    }

    return sections;
}

function renderClassSection(section) {
    var block = document.createElement("section");
    block.className = "heat-schedule-class";

    var heading = document.createElement("h2");
    heading.className = "heat-schedule-class__title";
    heading.textContent = section.className;
    block.appendChild(heading);

    var heatsWrap = document.createElement("div");
    heatsWrap.className = "heat-schedule-class__heats";
    block._heatElements = [];

    for (var i = 0; i < section.heats.length; i++) {
        var heatEl = renderHeatBlock(section.heats[i]);
        if (heatEl) {
            heatsWrap.appendChild(heatEl);
            block._heatElements.push(heatEl);
        }
    }

    if (!block._heatElements.length) {
        return null;
    }

    block.appendChild(heatsWrap);
    return block;
}

function renderHeatBlock(heat) {
    var columns = buildHeatColumns(heat);
    if (!columns.length) {
        return null;
    }

    var hasPilot = false;
    for (var c = 0; c < columns.length; c++) {
        if (columns[c].pilotLabel) {
            hasPilot = true;
            break;
        }
    }
    if (!hasPilot) {
        return null;
    }

    var card = document.createElement("article");
    card.className = "heat-schedule-heat";

    var title = document.createElement("h3");
    title.className = "heat-schedule-heat__title";
    title.textContent = heat.displayname || heat.name || __("Heat");
    card.appendChild(title);

    var grid = document.createElement("div");
    grid.className = "heat-schedule-grid";
    grid.style.setProperty("--seat-columns", String(columns.length));

    grid.appendChild(renderGridRow("seat", columns, function (col) {
        return col.seatLabel;
    }));
    grid.appendChild(
        renderGridRow("pilot", columns, function (col) {
            return col.pilotLabel;
        }, true)
    );
    grid.appendChild(renderGridRow("band", columns, function (col) {
        return col.bandLabel;
    }));

    card.appendChild(grid);
    return card;
}

function renderGridRow(rowType, columns, valueFn, useSeatColor) {
    var row = document.createElement("div");
    row.className = "heat-schedule-grid__row heat-schedule-grid__row--" + rowType;

    for (var i = 0; i < columns.length; i++) {
        var col = columns[i];
        var cell = document.createElement("div");
        cell.className = "heat-schedule-grid__cell";
        if (useSeatColor) {
            cell.style.setProperty("--seat-color", col.seatColor);
        }
        var value = valueFn(col);
        cell.textContent = value || "";
        if (!value) {
            cell.classList.add("is-empty");
        }
        row.appendChild(cell);
    }

    return row;
}

function buildHeatColumns(heat) {
    var slotByNode = {};
    if (heat && heat.slots) {
        var slots = toArray(heat.slots);
        for (var i = 0; i < slots.length; i++) {
            var slot = slots[i];
            if (typeof slot.node_index === "number") {
                slotByNode[slot.node_index] = slot;
            }
        }
    }

    var nodeIndices = resolveSeatIndices(slotByNode);
    if (!nodeIndices.length) {
        return [];
    }

    var columns = [];
    for (var j = 0; j < nodeIndices.length; j++) {
        var nodeIndex = nodeIndices[j];
        var slot = slotByNode[nodeIndex] || null;
        var pilot =
            slot && slot.pilot_id && heatScheduleState.pilotsById[slot.pilot_id]
                ? heatScheduleState.pilotsById[slot.pilot_id]
                : null;
        var colors = resolveSeatColors(nodeIndex, pilot);

        columns.push({
            node_index: nodeIndex,
            seatLabel: formatSeatLabel(nodeIndex),
            pilotLabel: slot ? resolvePilotLabel(slot, pilot) : "",
            bandLabel: resolveBandLabel(nodeIndex),
            seatColor: colors.color,
        });
    }

    return columns;
}

function resolveSeatIndices(slotByNode) {
    if (heatScheduleState.numNodes > 0) {
        var indices = [];
        for (var i = 0; i < heatScheduleState.numNodes; i++) {
            indices.push(i);
        }
        return indices;
    }

    return Object.keys(slotByNode)
        .map(function (k) {
            return parseInt(k, 10);
        })
        .filter(function (n) {
            return !Number.isNaN(n);
        })
        .sort(function (a, b) {
            return a - b;
        });
}

function resolvePilotLabel(slot, pilot) {
    if (!slot.pilot_id || !pilot) {
        return "";
    }
    return pilot.callsign || "";
}

function resolveBandLabel(nodeIndex) {
    var fObj = getFrequencyObject(nodeIndex);
    if (!fObj) {
        return "";
    }

    var band = fObj.b || fObj.band || "";
    var channel = fObj.c || fObj.channel || "";
    var label = String(band || "") + String(channel || "");
    return label || "";
}

function getFrequencyObject(nodeIndex) {
    if (rotorhazard.nodes[nodeIndex] && rotorhazard.nodes[nodeIndex].fObj) {
        return rotorhazard.nodes[nodeIndex].fObj;
    }
    if (heatScheduleState.frequencyByNode[nodeIndex]) {
        if (typeof freq !== "undefined" && typeof freq.getFObjbyFData === "function") {
            return freq.getFObjbyFData(heatScheduleState.frequencyByNode[nodeIndex]);
        }
    }
    return null;
}

function resolveSeatColors(nodeIndex, pilot) {
    var fObj = getFrequencyObject(nodeIndex);
    var color = "";

    if (fObj) {
        color = fObj.color || fObj.cColor || fObj.nodeColor || "";
    }
    if (!color && pilot && pilot.color) {
        color = pilot.color;
    }
    if (!color) {
        color = seatColorFromCssVar(nodeIndex);
    }
    if (typeof colorvalToHex === "function" && color && color.indexOf("#") !== 0) {
        color = colorvalToHex(color);
    }

    return { color: color || "#00d9ff" };
}

function seatColorFromCssVar(nodeIndex) {
    return (
        "hsl(var(--hue_" +
        nodeIndex +
        "), var(--sat_" +
        nodeIndex +
        "), var(--lum_" +
        nodeIndex +
        "_low))"
    );
}

function resolveClassName(classId) {
    var raceClass = heatScheduleState.classesById[classId];
    if (raceClass) {
        return raceClass.displayname || raceClass.name || __("Class") + " " + classId;
    }
    return __("Class") + " " + classId;
}

function resolveClassOrder(classId) {
    var raceClass = heatScheduleState.classesById[classId];
    if (raceClass && typeof raceClass.order === "number") {
        return raceClass.order;
    }
    return parseInt(classId, 10) || 0;
}

function classMatchesFilter(classId) {
    if (!heatScheduleState.filterClassId) {
        return true;
    }
    return String(classId) === String(heatScheduleState.filterClassId);
}

function resolveFilterClassId() {
    var pathMatch = window.location.pathname.match(/\/heat\/schedule\/(\d+)$/);
    if (pathMatch && pathMatch[1]) {
        var pathId = parseInt(pathMatch[1], 10);
        if (!Number.isNaN(pathId) && pathId > 0) {
            return pathId;
        }
    }
    if (typeof stream_class_id !== "undefined") {
        var fromTemplate = parseInt(stream_class_id, 10);
        if (!Number.isNaN(fromTemplate) && fromTemplate > 0) {
            return fromTemplate;
        }
    }
    return 0;
}

function updateFilterLabel() {
    var label = document.getElementById("schedule-filter-label");
    if (!label) {
        return;
    }

    if (heatScheduleState.filterClassId) {
        label.textContent = resolveClassName(heatScheduleState.filterClassId);
        return;
    }

    var classes = heatScheduleState.classElements;
    if (!classes.length) {
        label.textContent = __("All Classes");
        return;
    }

    var classEl = classes[heatScheduleState.currentClassIndex];
    var className = "";
    if (classEl) {
        var classTitle = classEl.querySelector(".heat-schedule-class__title");
        className = classTitle ? classTitle.textContent : "";
    }

    if (classes.length > 1) {
        label.textContent =
            className + " (" + (heatScheduleState.currentClassIndex + 1) + "/" + classes.length + ")";
        return;
    }

    label.textContent = className || __("All Classes");
}

function isScheduleDataReady() {
    return (
        heatScheduleState.ready.heats &&
        heatScheduleState.ready.pilots &&
        heatScheduleState.ready.classes &&
        heatScheduleState.ready.frequencies
    );
}

function compareClassSections(a, b) {
    if (a.classOrder !== b.classOrder) {
        return a.classOrder - b.classOrder;
    }
    return String(a.className || "").localeCompare(String(b.className || ""));
}

function compareHeats(a, b) {
    var aOrder = typeof a.order === "number" ? a.order : parseInt(a.order, 10) || 0;
    var bOrder = typeof b.order === "number" ? b.order : parseInt(b.order, 10) || 0;
    if (aOrder !== bOrder) {
        return aOrder - bOrder;
    }
    return String(a.displayname || a.name || "").localeCompare(
        String(b.displayname || b.name || "")
    );
}

function formatSeatLabel(index) {
    return (__("Seat") || "Seat") + " " + (index + 1);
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
        var entry = collection[i];
        if (entry && typeof entry[idField] !== "undefined") {
            map[entry[idField]] = entry;
        }
    }
    return map;
}
