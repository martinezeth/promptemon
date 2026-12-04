// Hand-built creatures shared by the test files.
//
// Every derived value here (maxHp, moveCosts) is worked out by hand from
// SPEC.md section 4 and written as a literal, so no test depends on the
// engine's deriveCreature to build its inputs.
//
//   maxHp = 50 + 4 * hp
//   cost  = ceil(power * pct / 1500), pct = round(accuracy * 100)
//   budget: sum of power * pct must be 20000 or less

import type { BattleState, Creature, CreatureSpec, Move } from "../../shared/types";

function creature(spec: CreatureSpec, maxHp: number, moveCosts: number[]): Creature {
  return { ...spec, moves: spec.moves.map((m) => ({ ...m })), stats: { ...spec.stats }, maxHp, moveCosts };
}

/** Deep copy, so a test can prove an input was not changed. */
export function clone<T>(value: T): T {
  return structuredClone(value);
}

/** The state before the first turn: SPEC.md section 7, startMatch. */
export function freshState(a: Creature, b: Creature): BattleState {
  return {
    turn: 0,
    a: { creature: clone(a), hp: a.maxHp, energy: 5, movesUsed: [] },
    b: { creature: clone(b), hp: b.maxHp, energy: 5, movesUsed: [] },
    finished: false,
    winner: null,
  };
}

// ---------- Cindermaw: ember, slower of the main pair ----------
// stats 25 + 30 + 25 + 20 = 100. maxHp = 50 + 4 * 25 = 150.
// moves (power * pct -> cost):
//   0 Flare Lash  60 @ 1.00 -> 6000 / 1500 = 4      -> 4
//   1 Kiln Burst 100 @ 0.50 -> 5000 / 1500 = 3.33   -> 4
//   2 Spark Nip   30 @ 1.00 -> 3000 / 1500 = 2      -> 2
//   3 Ash Veil    80 @ 0.75 -> 6000 / 1500 = 4      -> 4
// budget 6000 + 5000 + 3000 + 6000 = 20000: exactly 200.
export const CINDERMAW_SPEC: CreatureSpec = {
  name: "Cindermaw",
  description: "A squat kiln-bellied lizard whose jaw glows like banked coals.",
  element: "ember",
  stats: { hp: 25, attack: 30, defense: 25, speed: 20 },
  moves: [
    { name: "Flare Lash", power: 60, accuracy: 1.0 },
    { name: "Kiln Burst", power: 100, accuracy: 0.5 },
    { name: "Spark Nip", power: 30, accuracy: 1.0 },
    { name: "Ash Veil", power: 80, accuracy: 0.75 },
  ],
};
export const CINDERMAW: Creature = creature(CINDERMAW_SPEC, 150, [4, 4, 2, 4]);

// ---------- Brinecoil: water, faster of the main pair ----------
// stats 30 + 20 + 20 + 30 = 100. maxHp = 50 + 4 * 30 = 170.
//   0 Tide Crush 100 @ 1.00 -> 10000 / 1500 = 6.67  -> 7  (not affordable on 5 energy)
//   1 Brine Jet   40 @ 1.00 ->  4000 / 1500 = 2.67  -> 3
//   2 Mist Snap   20 @ 1.00 ->  2000 / 1500 = 1.33  -> 2
//   3 Undertow    80 @ 0.50 ->  4000 / 1500 = 2.67  -> 3
// budget 10000 + 4000 + 2000 + 4000 = 20000.
export const BRINECOIL_SPEC: CreatureSpec = {
  name: "Brinecoil",
  description: "A ribbon-bodied eel wrapped in salt crust that sheds brine as it turns.",
  element: "water",
  stats: { hp: 30, attack: 20, defense: 20, speed: 30 },
  moves: [
    { name: "Tide Crush", power: 100, accuracy: 1.0 },
    { name: "Brine Jet", power: 40, accuracy: 1.0 },
    { name: "Mist Snap", power: 20, accuracy: 1.0 },
    { name: "Undertow", power: 80, accuracy: 0.5 },
  ],
};
export const BRINECOIL: Creature = creature(BRINECOIL_SPEC, 170, [7, 3, 2, 3]);

// ---------- Glass cannons, for knock-outs in one hit ----------
// Shared moves:
//   0 70 @ 1.00 -> 7000 / 1500 = 4.67 -> 5
//   1 50 @ 1.00 -> 5000 / 1500 = 3.33 -> 4
//   2 40 @ 1.00 -> 4000 / 1500 = 2.67 -> 3
//   3 40 @ 1.00 -> 4000 / 1500 = 2.67 -> 3
// budget 7000 + 5000 + 4000 + 4000 = 20000.
const GLASS_MOVES: Move[] = [
  { name: "Heavy Swing", power: 70, accuracy: 1.0 },
  { name: "Mid Swing", power: 50, accuracy: 1.0 },
  { name: "Quick Jab", power: 40, accuracy: 1.0 },
  { name: "Low Sweep", power: 40, accuracy: 1.0 },
];
const GLASS_COSTS = [5, 4, 3, 3];

// Fast glass cannon: 10 + 35 + 10 + 45 = 100. maxHp = 50 + 4 * 10 = 90.
const FAST_GLASS_STATS = { hp: 10, attack: 35, defense: 10, speed: 45 };

export const SCORCHFIN: Creature = creature(
  {
    name: "Scorchfin",
    description: "A dart-shaped skimmer with a fin that smoulders at the edge.",
    element: "ember",
    stats: FAST_GLASS_STATS,
    moves: GLASS_MOVES,
  },
  90,
  GLASS_COSTS,
);

export const RILLFANG: Creature = creature(
  {
    name: "Rillfang",
    description: "A dart-shaped skimmer that trails a thread of cold stream water.",
    element: "water",
    stats: FAST_GLASS_STATS,
    moves: GLASS_MOVES,
  },
  90,
  GLASS_COSTS,
);

// Slower glass cannon: 10 + 45 + 10 + 35 = 100. maxHp = 90.
export const THORNBACK: Creature = creature(
  {
    name: "Thornback",
    description: "A low bramble-shelled crawler with one oversized spiked forelimb.",
    element: "plant",
    stats: { hp: 10, attack: 45, defense: 10, speed: 35 },
    moves: GLASS_MOVES,
  },
  90,
  GLASS_COSTS,
);

// ---------- Walls, for matches that run the full 20 turns ----------
// Shared moves: four of 50 @ 1.00 -> 5000 / 1500 = 3.33 -> 4. budget 20000.
const PLAIN_MOVES: Move[] = [
  { name: "Plain Knock", power: 50, accuracy: 1.0 },
  { name: "Plain Shove", power: 50, accuracy: 1.0 },
  { name: "Plain Bump", power: 50, accuracy: 1.0 },
  { name: "Plain Press", power: 50, accuracy: 1.0 },
];
const PLAIN_COSTS = [4, 4, 4, 4];

// 35 + 10 + 45 + 10 = 100. maxHp = 50 + 4 * 35 = 190.
export const BOULDERHIDE: Creature = creature(
  {
    name: "Boulderhide",
    description: "A slab-sided grazer under a shell of river stones bound with moss.",
    element: "plant",
    stats: { hp: 35, attack: 10, defense: 45, speed: 10 },
    moves: PLAIN_MOVES,
  },
  190,
  PLAIN_COSTS,
);

// Same stats as Boulderhide, for the draw.
export const BOULDERTWIN: Creature = creature(
  {
    name: "Bouldertwin",
    description: "A slab-sided grazer under a shell of river stones bound with lichen.",
    element: "plant",
    stats: { hp: 35, attack: 10, defense: 45, speed: 10 },
    moves: PLAIN_MOVES,
  },
  190,
  PLAIN_COSTS,
);

// 10 + 10 + 45 + 35 = 100. maxHp = 90.
export const PEBBLEWISP: Creature = creature(
  {
    name: "Pebblewisp",
    description: "A hovering knot of gravel held together by a faint warm draught.",
    element: "ember",
    stats: { hp: 10, attack: 10, defense: 45, speed: 35 },
    moves: PLAIN_MOVES,
  },
  90,
  PLAIN_COSTS,
);

// 45 + 10 + 10 + 35 = 100. maxHp = 50 + 4 * 45 = 230.
export const LOAMSTRIDER: Creature = creature(
  {
    name: "Loamstrider",
    description: "A tall soft-bodied wader that carries a mound of wet earth on its back.",
    element: "water",
    stats: { hp: 45, attack: 10, defense: 10, speed: 35 },
    moves: PLAIN_MOVES,
  },
  230,
  PLAIN_COSTS,
);

// ---------- Equal speed pair ----------
// 25 + 25 + 25 + 25 = 100. maxHp = 150.
export const EVENKEEL_ONE: Creature = creature(
  {
    name: "Evenkeel",
    description: "A round-hulled paddler that never tips, whatever the current does.",
    element: "water",
    stats: { hp: 25, attack: 25, defense: 25, speed: 25 },
    moves: PLAIN_MOVES,
  },
  150,
  PLAIN_COSTS,
);
export const EVENKEEL_TWO: Creature = creature(
  {
    name: "Levelkeel",
    description: "A round-hulled paddler with a striped back that never tips.",
    element: "water",
    stats: { hp: 25, attack: 25, defense: 25, speed: 25 },
    moves: PLAIN_MOVES,
  },
  150,
  PLAIN_COSTS,
);

export const ROSTER: Creature[] = [
  CINDERMAW,
  BRINECOIL,
  SCORCHFIN,
  RILLFANG,
  THORNBACK,
  BOULDERHIDE,
  PEBBLEWISP,
  LOAMSTRIDER,
  EVENKEEL_ONE,
];
