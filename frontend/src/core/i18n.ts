type I18nGlobals = typeof globalThis & { __?: (text: string) => string };

/** Translate with RotorHazard's global `__()` when the page provides it. */
export function t(text: string): string {
  const translate = (globalThis as I18nGlobals).__;
  if (typeof translate !== "function") return text;
  try {
    return translate(text) || text;
  } catch {
    return text;
  }
}
