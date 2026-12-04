// Every number or colour someone might tune in the arena lives in this file
// and nowhere else. Components and the stylesheet read from here: the
// stylesheet through the CSS variables that theme.ts builds from these values.
//
// Rule constants (energy cap, turn limit and so on) are not tuning. They come
// from RULES in shared/types.ts.

import type { BattleEvent, Element } from "../../shared/types.ts";

// ---------- Playback ----------

export const PLAYBACK = {
  // Milliseconds to hold on each kind of event before showing the next one.
  holdMs: {
    match_start: 1000,
    turn_start: 600,
    move_used: 900,
    miss: 800,
    hit: 900,
    faint: 1100,
    match_end: 0,
  } satisfies Record<BattleEvent["type"], number>,
  // Multiplies playback speed. 2 plays twice as fast.
  speed: 1,
  // A live match is not played until both pictures are ready. This is the
  // longest that wait may last, in milliseconds, counted from the moment
  // `match_start` arrives. After it the match plays, with a silhouette on
  // any side whose picture is still missing.
  pictureWaitMaxMs: 30_000,
} as const;

// ---------- Layout, in CSS pixels unless the name says otherwise ----------

export const LAYOUT = {
  pageMaxWidth: 920,
  pagePadding: 24,
  // Below this width the two side panels stack.
  sideMinWidth: 300,
  gap: 16,
  gapSmall: 8,
  panelPadding: 16,
  panelRadius: 10,
  borderWidth: 1,
  controlHeight: 36,
  controlPaddingX: 14,
  controlRadius: 8,
  // Width and height of a creature's picture on the page.
  portraitSize: 132,
  // How solid a fainted creature's picture stays, 0 to 1.
  faintedOpacity: 0.45,
  logHeight: 340,
  logLinePaddingY: 6,
  logTurnColumnWidth: 64,
  bannerPaddingY: 10,
} as const;

export const BARS = {
  hpHeight: 22,
  energyHeight: 12,
  radius: 6,
  labelWidth: 64,
  // How long a bar takes to slide to a new value.
  transitionMs: 450,
} as const;

export const TYPE = {
  baseSize: 15,
  smallSize: 13,
  titleSize: 22,
  nameSize: 18,
  lineHeight: 1.45,
  weightNormal: 400,
  weightBold: 650,
} as const;

// ---------- Creature art (SPEC.md section 10, step 3) ----------

export const ART = {
  // The picture is scaled down so its longer edge is at most this many
  // pixels before the background is removed.
  workSize: 512,
  // Largest colour distance from the background colour that is still
  // removed. Straight-line distance in RGB: 0 is identical, about 441 is
  // black against white.
  tolerance: 70,
  // Edge pixels closer to the background than this are made partly
  // transparent. Must be above `tolerance`.
  edgeTolerance: 160,
  // If at least this share of the picture is removed, there is no creature
  // in it and the silhouette is shown instead.
  maxRemovedFraction: 0.98,
} as const;

// The picture frame while a picture is being drawn.
export const DRAWING = {
  // How strongly the frame is tinted with the element's colour, 0 to 100.
  tintPercent: 14,
  // Width of the frame's border.
  borderWidth: 2,
  radius: 12,
  // One full pulse, there and back.
  pulseMs: 2400,
  // How faint the frame gets at the low point of a pulse, 0 to 1.
  pulseMinOpacity: 0.55,
} as const;

// ---------- Colour ----------

export const COLOURS = {
  page: "#f4f2ee",
  panel: "#ffffff",
  border: "#d9d4cb",
  text: "#1f1d1a",
  textMuted: "#6a655d",
  track: "#e7e3db",
  hp: "#2f9e62",
  energy: "#d49a16",
  accent: "#2b4f8c",
  accentText: "#ffffff",
  warning: "#9a3412",
  warningBackground: "#fdf1e7",
  fainted: "#9a968f",
} as const;

// Tint for each element: the name tag now, the silhouettes and particle
// bursts in the 3D arena later.
export const ELEMENT_TINT: Record<Element, string> = {
  ember: "#d9481f",
  water: "#1f7fc4",
  plant: "#3f8f2c",
};
