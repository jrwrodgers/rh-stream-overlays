import { render } from "preact";
import { readOverlayRuntime } from "../../core/overlayRuntime";
import { connectRotorHazardSocket } from "../../core/rotorhazardSocket";
import { HeatScheduleOverlay } from "./HeatScheduleOverlay";

const runtime = readOverlayRuntime();
connectRotorHazardSocket({
  events: ["language", "heat_data", "class_data", "pilot_data", "frequency_data"],
});
render(<HeatScheduleOverlay runtime={runtime} />, runtime.root);
