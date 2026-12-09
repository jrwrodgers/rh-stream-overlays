import { render } from "preact";
import { readOverlayRuntime } from "../../core/overlayRuntime";
import { connectRotorHazardSocket } from "../../core/rotorhazardSocket";
import { LapProgressOverlay } from "./LapProgressOverlay";

const runtime = readOverlayRuntime();
connectRotorHazardSocket({
  events: ["language", "current_heat", "format_data", "race_status", "current_laps", "leaderboard"],
});
render(<LapProgressOverlay runtime={runtime} />, runtime.root);
