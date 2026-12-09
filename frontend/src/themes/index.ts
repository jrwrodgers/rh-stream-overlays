import { apexTheme } from "./apex";
import { ddsTheme } from "./dds";
import { droxTheme } from "./drox";
import { lcdrTheme } from "./lcdr";
import type { OverlayThemeConfig } from "./types";

const THEMES: Record<string, OverlayThemeConfig> = {
  apex: apexTheme,
  dds: ddsTheme,
  drox: droxTheme,
  lcdr: lcdrTheme,
};

/** Look up a theme's config by name. Unknown names fall back to DDS. */
export function getThemeConfig(name: string): OverlayThemeConfig {
  return THEMES[name] ?? ddsTheme;
}

/** Classes added to <html> for a theme: its own and, if different, its layout theme's. */
export function themePageClasses(name: string): string[] {
  const layout = getThemeConfig(name).layout;
  return layout === name ? [`${name}-theme-page`] : [`${layout}-theme-page`, `${name}-theme-page`];
}
