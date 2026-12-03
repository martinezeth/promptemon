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

function notImplemented(name: string): never {
  throw new Error(`${name} is not implemented yet`);
}

export function deriveCreature(spec: CreatureSpec): Creature {
  return notImplemented("deriveCreature");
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
