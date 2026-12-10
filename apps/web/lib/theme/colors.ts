/**
 * Centralized theme color palette.
 *
 * Change colors here to affect Monaco editor, Pierre diffs, xterm terminal,
 * and any other component that references these values.
 *
 * CSS variables in globals.css (--background, --foreground, --card, etc.)
 * define the same palette for Tailwind / CSS consumers. Keep them in sync
 * when changing values here.
 */

// ---------------------------------------------------------------------------
// Core palette — dark
// ---------------------------------------------------------------------------
export const DARK = {
  bg: "#15171c",
  fg: "#e6e7ea",
  card: "#1d2027",
  border: "#2e323c",
  hover: "#2c313b",
  popover: "#232731",
  lineHighlight: "#1d2027",
  lineNumber: "#6b7079",
  lineNumberActive: "#c9ccd3",
  selection: "#2c3e8c",
  selectionInactive: "#3a3d41",
  cursor: "#e6e7ea",
  scrollbarShadow: "#00000000",
  scrollbarThumb: "#64646480",
  scrollbarThumbHover: "#82828299",
  scrollbarThumbActive: "#828282bb",
} as const;

// ---------------------------------------------------------------------------
// Core palette — light
// ---------------------------------------------------------------------------
export const LIGHT = {
  bg: "#ffffff",
  fg: "#1a1a1a",
  card: "#ffffff",
  lineHighlight: "#f4f5f7",
  lineNumber: "#8a8f99",
  lineNumberActive: "#1a1a1a",
  selection: "#2c3e8c2e",
  selectionInactive: "#2c3e8c1a",
  cursor: "#2c3e8c",
} as const;

// ---------------------------------------------------------------------------
// Git diff colors (shared across Monaco, Pierre, CSS --git-addition/deletion)
// ---------------------------------------------------------------------------
export const DIFF_COLORS = {
  addition: "#3fb950", // GitHub addition green
  deletion: "#f47067", // GitHub deletion red (rgb(244, 112, 103))
  /** Alpha variants for Monaco diff backgrounds */
  additionTextBg: "#3fb95040",
  deletionTextBg: "#f4706740",
  additionLineBg: "#3fb95015",
  deletionLineBg: "#f4706715",
} as const;

// ---------------------------------------------------------------------------
// Font stack
// ---------------------------------------------------------------------------
// i18n-exempt: CSS font-family stack and metrics, not copy.
export const FONT = {
  mono: '"Monaspace Neon", "Geist Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  size: 12,
  lineHeight: 20,
} as const;

// ---------------------------------------------------------------------------
// Pierre diffs — Shiki syntax-highlighting themes
// ---------------------------------------------------------------------------
export const PIERRE_THEME = {
  dark: "github-dark-high-contrast" as const,
  light: "github-light" as const,
};
