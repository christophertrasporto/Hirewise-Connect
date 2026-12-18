/**
 * Dark theme palette. Pure data: `scripts/gen-dark-theme.ts` turns it into `src/app/dark-theme.css`, and
 * `tests/unit/theme.test.ts` checks every text/background pairing against WCAG AA. Colour values are hex or
 * `rgb(r g b / a)` so the test can blend translucent tints over the surface they sit on.
 */

/** Surfaces, darkest to lightest. `panel` is what `bg-white` becomes (cards, sidebar, header). */
export const DARK_SURFACES = {
  page: "#061210",
  sunken: "#0a1a18",
  panel: "#0d221f",
  raised: "#143430",
  /** Navy sections and panels that are already dark in the light theme. */
  navy: "#0f2e2b",
} as const;

/** Text colour classes: light-theme token -> dark value. Tokens not listed (ink-100..300, white) keep their light-on-dark values. */
export const DARK_TEXT: Record<string, string> = {
  "ink-400": "#8fa6a2",
  "ink-500": "#a3b7b4",
  "ink-600": "#b8c9c6",
  "ink-700": "#cbd8d6",
  "ink-800": "#dee7e5",
  "ink-900": "#f1f6f5",
  "ink-950": "#f8fbfa",
  "brand-500": "#4fc3b2",
  "brand-600": "#6dcdbf",
  "brand-700": "#8fd9ce",
  "brand-800": "#b5e6df",
  "success-500": "#34c996",
  "success-600": "#45d1a1",
  "success-700": "#5fdcb0",
  "success-800": "#8fe3c3",
  "gold-600": "#e8b44c",
  "gold-700": "#f0c46a",
  "gold-800": "#f6d78c",
  "red-500": "#ff8585",
  "red-600": "#ff8f8f",
  "red-700": "#ffa6a6",
  "red-800": "#ffbcbc",
  "orange-700": "#ffb27a",
};

/** Background colour classes. Translucent tints sit on a panel or the page, so they stay readable on either. */
export const DARK_BG: Record<string, string> = {
  white: DARK_SURFACES.panel,
  "ink-50": DARK_SURFACES.sunken,
  "ink-100": DARK_SURFACES.raised,
  "ink-200": "#1f403c",
  "brand-50": "rgb(19 116 103 / 0.16)",
  "brand-100": "rgb(19 116 103 / 0.26)",
  "success-50": "rgb(14 164 122 / 0.14)",
  "success-100": "rgb(14 164 122 / 0.22)",
  "gold-50": "rgb(232 180 76 / 0.13)",
  "gold-100": "rgb(232 180 76 / 0.2)",
  "red-50": "rgb(239 68 68 / 0.14)",
  "red-100": "rgb(239 68 68 / 0.22)",
  "orange-50": "rgb(249 115 22 / 0.14)",
  /** Solid brand fills carry white text; these clear 4.5:1 against white. */
  "brand-500": "#0f5f57",
  "brand-600": "#0c4d47",
  "success-500": "#0b8663",
  "success-600": "#096b50",
};

/** Border, divider and ring colours. */
export const DARK_LINE: Record<string, string> = {
  "ink-100": "#1b3a36",
  "ink-200": "#274a45",
  "ink-300": "#345b55",
  "brand-200": "rgb(19 116 103 / 0.5)",
  "brand-300": "rgb(19 116 103 / 0.65)",
  "success-200": "rgb(14 164 122 / 0.45)",
  "success-300": "rgb(14 164 122 / 0.6)",
  "gold-200": "rgb(232 180 76 / 0.4)",
  "gold-300": "rgb(232 180 76 / 0.55)",
  "red-200": "rgb(239 68 68 / 0.4)",
  "red-300": "rgb(239 68 68 / 0.55)",
  "orange-200": "rgb(249 115 22 / 0.4)",
  /** Selected-state chips use a dark border in the light theme. */
  "ink-900": "#6dcdbf",
};

/** Opacity variants of the two neutral surfaces (`bg-white/80`, `bg-ink-50/60`) keep their opacity over the dark colour. */
export const DARK_BG_RGB: Record<string, string> = { white: "13 34 31", "ink-50": "10 26 24" };

/** Filled call-to-action controls (`bg-ink-900 text-white` buttons and chips) become brand green, white text stays. */
export const DARK_CTA_BG = "#0f5f57";
export const DARK_CTA_BG_HOVER = "#137467";
export const DARK_CTA_ELEMENTS = ["a", "button", "span", "label", "input"] as const;

/** Variables redefined under `[data-theme="dark"]`. */
export const DARK_VARIABLES: Record<string, string> = {
  "--color-surface": DARK_SURFACES.sunken,
  "--color-surface-raised": DARK_SURFACES.panel,
  "--shadow-soft": "0 1px 2px rgb(0 0 0 / 0.4), 0 8px 24px -8px rgb(0 0 0 / 0.55)",
  "--shadow-lift": "0 2px 4px rgb(0 0 0 / 0.45), 0 24px 48px -16px rgb(0 0 0 / 0.7)",
  "--shadow-card": "0 1px 2px rgb(0 0 0 / 0.45), 0 8px 24px -12px rgb(0 0 0 / 0.65)",
  "--shadow-card-hover": "0 2px 4px rgb(0 0 0 / 0.5), 0 20px 40px -14px rgb(0 0 0 / 0.75)",
};
