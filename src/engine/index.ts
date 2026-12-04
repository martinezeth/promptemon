// STUB written by the main session so that tests and other modules typecheck
// before the engine exists (SPEC.md section 3, "Stubs"). The engine-builder
// agent replaces every body. The signatures are the contract: do not change
// them.

import type {
  Action,
  BattleState,
  Creature,
  CreatureSpec,
  MoveChoice,
  SideId,
  TurnResult,
} from "../../shared/types.ts";
import { RULES } from "../../shared/types.ts";

function notImplemented(name: string): never {
  throw new Error(`${name} is not implemented yet`);
}

// Energy cost of one move, in whole-number arithmetic (SPEC.md section 4):
// accuracy is turned into a whole percentage first, so that a product such as
// 0.57 * 100 never decides which side of a ceiling the cost falls on.
function moveCost(power: number, accuracy: number): number {
  const pct = Math.round(accuracy * 100);
  return Math.ceil((power * pct) / (RULES.energyCostDivisor * 100));
}

export function deriveCreature(spec: CreatureSpec): Creature {
  return {
    name: spec.name,
    description: spec.description,
    element: spec.element,
    stats: { ...spec.stats },
    moves: spec.moves.map((move) => ({ ...move })),
    maxHp: RULES.hpBase + RULES.hpPerPoint * spec.stats.hp,
    moveCosts: spec.moves.map((move) => moveCost(move.power, move.accuracy)),
  };
}

export function startMatch(a: Creature, b: Creature, seed: string): TurnResult {
  return notImplemented("startMatch");
}

export function resolveTurn(
  state: BattleState,
  actionA: Action,
  actionB: Action,
  seed: string,
): TurnResult {
  return notImplemented("resolveTurn");
}

export function computeDamage(
  power: number,
  attack: number,
  defense: number,
  multiplier: number,
  roll: number,
): number {
  return notImplemented("computeDamage");
}

export function upcomingEnergy(state: BattleState, side: SideId): number {
  return notImplemented("upcomingEnergy");
}

export function legalMoves(state: BattleState, side: SideId): MoveChoice[] {
  return notImplemented("legalMoves");
}
