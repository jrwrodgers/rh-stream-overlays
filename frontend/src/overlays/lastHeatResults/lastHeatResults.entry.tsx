import { render } from "preact";
import { readOverlayRuntime } from "../../core/overlayRuntime";
import { connectRotorHazardSocket } from "../../core/rotorhazardSocket";
import { LastHeatResultsOverlay } from "./LastHeatResultsOverlay";

const runtime = readOverlayRuntime();
connectRotorHazardSocket({ events: ["language", "race_status", "leaderboard", "current_laps"] });
render(<LastHeatResultsOverlay runtime={runtime} />, runtime.root);
