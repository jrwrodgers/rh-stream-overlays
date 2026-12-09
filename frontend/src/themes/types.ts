export type OverlayThemeName = "apex" | "dds" | "lcdr" | "drox";

export type OverlayThemeConfig = {
  name: OverlayThemeName;
  /** Theme whose markup and base CSS this theme builds on (itself for base themes). */
  layout: "apex" | "dds" | "lcdr";
  nodeAnimation: "slide" | "zoom" | "minimal" | "drop";
  showFastestLapHighlight: boolean;
  leaderboardPageSize: number;
  lapDisplayLimit: number;
  /** Show every lap on the node card while no race is running. */
  showAllLapsWhenNotRunning?: boolean;
  /** "clock" keeps RotorHazard's formatted times; "seconds" shows S.mmm. */
  timeFormat?: "clock" | "seconds";
};
