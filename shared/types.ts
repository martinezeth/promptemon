// shared/types.ts
// Shared shapes for every Promptemon module. Matches SPEC.md.
// No agent edits this file. If a type is wrong, stop and report it.

import { z } from "zod";

// ---------- Rule constants (starting values, see SPEC.md section 11) ----------

export const RULES = {
  statMin: 10,
  statMax: 45,
  statTotal: 100,
  moveCount: 4,
  powerMin: 20,
  powerMax: 100,
  accuracyMin: 0.5,
  accuracyMax: 1.0,
  moveBudget: 200,
  hpBase: 50,
  hpPerPoint: 4,
  energyStart: 5,
  energyMax: 10,
  energyRegen: 3,
  energyCostDivisor: 15,
  damageScale: 0.4,
  rollMin: 0.85,
  rollMax: 1.0,
  strongMultiplier: 1.5,
  weakMultiplier: 0.67,
  basicStrikePower: 20,
  maxTurns: 20,
  maxResubmissions: 2,
} as const;

// ---------- Creature design (what a model submits) ----------

export const ElementSchema = z.enum(["ember", "water", "plant"]);
export type Element = z.infer<typeof ElementSchema>;

// Water beats ember, ember beats plant, plant beats water.
export const BEATS: Record<Element, Element> = {
  ember: "plant",
  plant: "water",
  water: "ember",
};

const stat = z.number().int().min(RULES.statMin).max(RULES.statMax);

export const StatsSchema = z.object({
  hp: stat,
  attack: stat,
  defense: stat,
  speed: stat,
});
export type Stats = z.infer<typeof StatsSchema>;

export const MoveSchema = z.object({
  name: z.string().min(1).max(40),
  power: z.number().int().min(RULES.powerMin).max(RULES.powerMax),
  accuracy: z.number().min(RULES.accuracyMin).max(RULES.accuracyMax),
});
export type Move = z.infer<typeof MoveSchema>;

// Shape only. Budget rules (stat total, move budget, blocklist) are the
// validator's job, not the schema's.
export const CreatureSpecSchema = z.object({
  name: z.string().min(1).max(40),
  description: z.string().min(1).max(600),
  element: ElementSchema,
  stats: StatsSchema,
  moves: z.array(MoveSchema).length(RULES.moveCount),
});
export type CreatureSpec = z.infer<typeof CreatureSpecSchema>;

// A validated creature, with the values the engine derives.
export interface Creature extends CreatureSpec {
  maxHp: number; // hpBase + hpPerPoint * stats.hp
  moveCosts: number[]; // ceil(power * accuracy / energyCostDivisor), one per move
}

export type ValidationResult =
  | { ok: true; creature: Creature }
  | { ok: false; reasons: string[] };

// ---------- Battle state ----------

export type SideId = "a" | "b";

export interface BattleSide {
  creature: Creature;
  hp: number;
  energy: number;
  movesUsed: MoveChoice[]; // in order, one per turn played
}

export interface BattleState {
  turn: number; // 0 before the first turn, then 1..maxTurns
  a: BattleSide;
  b: BattleSide;
  finished: boolean;
  winner: SideId | "draw" | null; // null until finished
}

// ---------- Actions ----------

// An index 0..3 into the creature's moves, or the basic strike.
export const MoveChoiceSchema = z.union([
  z.number().int().min(0).max(RULES.moveCount - 1),
  z.literal("basic"),
]);
export type MoveChoice = z.infer<typeof MoveChoiceSchema>;

// What a model returns each turn.
export const MoveReplySchema = z.object({
  move: MoveChoiceSchema,
  reason: z.string().max(200),
});
export type MoveReply = z.infer<typeof MoveReplySchema>;

// How the runner arrived at the action it hands to the engine.
export type ActionSource = "model" | "illegal" | "malformed" | "timeout";

export interface Action {
  move: MoveChoice;
  source: ActionSource; // anything but "model" means move is "basic"
  reason?: string;
}

// ---------- Events (the only thing the arena reads) ----------

export type BattleEvent =
  | { type: "match_start"; a: Creature; b: Creature; seed: string }
  | { type: "turn_start"; turn: number; energy: Record<SideId, number> }
  | {
      type: "move_used";
      turn: number;
      side: SideId;
      move: MoveChoice;
      moveName: string;
      energyCost: number;
      source: ActionSource;
      reason?: string;
    }
  | { type: "miss"; turn: number; side: SideId }
  | {
      type: "hit";
      turn: number;
      side: SideId; // the attacker
      damage: number;
      multiplier: number;
      targetHp: number; // defender's hit points after the hit
    }
  | { type: "faint"; turn: number; side: SideId }
  | {
      type: "match_end";
      turn: number;
      winner: SideId | "draw";
      hp: Record<SideId, number>;
    };

// ---------- Engine ----------

export interface TurnResult {
  state: BattleState;
  events: BattleEvent[];
}

export type ResolveTurn = (
  state: BattleState,
  actionA: Action,
  actionB: Action,
  seed: string,
) => TurnResult;

// ---------- Adapters ----------

export interface DesignBrief {
  rulebook: string; // the rules text shown to the model
  brief: string; // the creative prompt, same for both sides
}

// What a model is shown each turn.
export interface BattleView {
  turn: number;
  self: {
    creature: Creature;
    hp: number;
    energy: number;
  };
  opponent: {
    name: string;
    element: Element;
    hp: number;
    maxHp: number;
    movesUsed: string[]; // names of moves seen so far
  };
  recentEvents: BattleEvent[]; // the last three turns
  legalMoves: MoveChoice[];
}

export interface ModelAdapter {
  id: string; // "claude" | "gemini" | "gpt" | "dummy"
  // Returns unvalidated data. The validator decides whether it is legal.
  designCreature(brief: DesignBrief, rejection?: string[]): Promise<unknown>;
  chooseMove(view: BattleView): Promise<MoveReply>;
}

// ---------- Match record ----------

export interface MatchCounters {
  validatorRejections: number;
  illegalMoves: number;
  malformedReplies: number;
  timeouts: number;
}

export interface MatchRecord {
  seed: string;
  creatures: Record<SideId, Creature>;
  actions: Array<Record<SideId, Action>>; // one entry per turn
  counters: Record<SideId, MatchCounters>;
  winner: SideId | "draw"; // what `npm run replay` checks its result against
}

// ---------- Server stream (SPEC.md section 9) ----------

// Sent on the match stream as SSE event "art", outside the battle event log,
// so the log stays reproducible from seed and actions alone.
export interface ArtReady {
  side: SideId;
  url: string | null; // null means art failed: the arena shows a silhouette
}
