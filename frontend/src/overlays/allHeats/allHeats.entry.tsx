import { render } from "preact";
import { readOverlayRuntime } from "../../core/overlayRuntime";
import { connectRotorHazardSocket } from "../../core/rotorhazardSocket";
import { AllHeatsOverlay } from "./AllHeatsOverlay";

const runtime = readOverlayRuntime();
// result_data only triggers a refetch; the rows come from the JSON endpoint.
connectRotorHazardSocket({ events: ["language", "current_heat", "result_data"] });
render(<AllHeatsOverlay runtime={runtime} />, runtime.root);
