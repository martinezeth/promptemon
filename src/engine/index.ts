// Promptemon rules engine (SPEC.md sections 4, 6 and 7).
//
// Every export is pure: no network, no clock, no global state, and no input
// is ever mutated. All randomness comes from a generator made from the match
// seed and the number of the turn being resolved.

import seedrandom from "seedrandom";

import type {
  Action,
  BattleEvent,
  BattleSide,
  BattleState,
  Creature,
  CreatureSpec,
  MoveChoice,
  SideId,
  TurnResult,
} from "../../shared/types.ts";
import { BEATS, RULES } from "../../shared/types.ts";

// The spec gives the basic strike no name. This is the `moveName` of its
// `move_used` event.
const BASIC_STRIKE_NAME = "Basic Strike";

// ---------- Creatures ----------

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

// ---------- Match start ----------

function freshSide(creature: Creature): BattleSide {
  return {
    creature,
    hp: creature.maxHp,
    energy: RULES.energyStart,
    movesUsed: [],
  };
}

export function startMatch(a: Creature, b: Creature, seed: string): TurnResult {
  return {
    state: {
      turn: 0,
      a: freshSide(a),
      b: freshSide(b),
      finished: false,
      winner: null,
    },
    events: [{ type: "match_start", a, b, seed }],
  };
}

// ---------- Damage ----------

export function computeDamage(
  power: number,
  attack: number,
  defense: number,
  multiplier: number,
  roll: number,
): number {
  const damage = Math.floor(
    RULES.damageScale * power * (attack / defense) * multiplier * roll,
  );
  return Math.max(1, damage);
}

// ---------- Energy and legal moves ----------

// Energy a side holds once the turn numbered `turn` has started.
function energyAtTurnStart(energy: number, turn: number): number {
  if (turn <= 1) return energy;
  return Math.min(RULES.energyMax, energy + RULES.energyRegen);
}

export function upcomingEnergy(state: BattleState, side: SideId): number {
  return energyAtTurnStart(state[side].energy, state.turn + 1);
}

export function legalMoves(state: BattleState, side: SideId): MoveChoice[] {
  const energy = upcomingEnergy(state, side);
  const legal: MoveChoice[] = [];
  state[side].creature.moveCosts.forEach((cost, index) => {
    if (cost <= energy) legal.push(index);
  });
  legal.push("basic");
  return legal;
}

// ---------- Turn resolution ----------

// What one action comes to once it is looked up on its creature.
interface ResolvedMove {
  name: string;
  power: number;
  accuracy: number;
  cost: number;
  elemental: boolean; // false for the basic strike, which has no element
}

function lookUpMove(
  creature: Creature,
  side: SideId,
  move: MoveChoice,
): ResolvedMove {
  if (move === "basic") {
    return {
      name: BASIC_STRIKE_NAME,
      power: RULES.basicStrikePower,
      accuracy: 1.0,
      cost: 0,
      elemental: false,
    };
  }
  const chosen = Number.isInteger(move) ? creature.moves[move] : undefined;
  const cost = Number.isInteger(move) ? creature.moveCosts[move] : undefined;
  if (chosen === undefined || cost === undefined) {
    throw new Error(
      `resolveTurn: side ${side} named move ${JSON.stringify(move)}, which is not one of its moves`,
    );
  }
  return {
    name: chosen.name,
    power: chosen.power,
    accuracy: chosen.accuracy,
    cost,
    elemental: true,
  };
}

function elementMultiplier(
  move: ResolvedMove,
  attacker: Creature,
  defender: Creature,
): number {
  if (!move.elemental) return 1.0;
  if (BEATS[attacker.element] === defender.element) {
    return RULES.strongMultiplier;
  }
  if (BEATS[defender.element] === attacker.element) {
    return RULES.weakMultiplier;
  }
  return 1.0;
}

function otherSide(side: SideId): SideId {
  return side === "a" ? "b" : "a";
}

export function resolveTurn(
  state: BattleState,
  actionA: Action,
  actionB: Action,
  seed: string,
): TurnResult {
  if (state.finished) {
    throw new Error("resolveTurn: the match is already finished");
  }
  if (state.turn >= RULES.maxTurns) {
    throw new Error(
      `resolveTurn: turn ${state.turn} was the last turn, so the match is already finished`,
    );
  }

  const turn = state.turn + 1;

  // Working copies. The input state is never touched.
  const sides: Record<SideId, BattleSide> = {
    a: {
      creature: state.a.creature,
      hp: state.a.hp,
      energy: energyAtTurnStart(state.a.energy, turn),
      movesUsed: [...state.a.movesUsed],
    },
    b: {
      creature: state.b.creature,
      hp: state.b.hp,
      energy: energyAtTurnStart(state.b.energy, turn),
      movesUsed: [...state.b.movesUsed],
    },
  };
  const actions: Record<SideId, Action> = { a: actionA, b: actionB };

  // Both actions are checked before anything resolves, so an unaffordable
  // move throws even when it belongs to the side that would not have acted.
  const moves: Record<SideId, ResolvedMove> = {
    a: lookUpMove(sides.a.creature, "a", actionA.move),
    b: lookUpMove(sides.b.creature, "b", actionB.move),
  };
  for (const side of ["a", "b"] as const) {
    if (moves[side].cost > sides[side].energy) {
      throw new Error(
        `resolveTurn: side ${side} cannot afford move ${JSON.stringify(actions[side].move)} ` +
          `(cost ${moves[side].cost}, energy ${sides[side].energy})`,
      );
    }
  }

  const events: BattleEvent[] = [
    {
      type: "turn_start",
      turn,
      energy: { a: sides.a.energy, b: sides.b.energy },
    },
  ];

  const rng = seedrandom(seed + ":" + turn);

  // Draw 1: turn order. Taken every turn, used only when speeds are equal.
  const orderDraw = rng();
  const speedA = sides.a.creature.stats.speed;
  const speedB = sides.b.creature.stats.speed;
  let first: SideId;
  if (speedA > speedB) first = "a";
  else if (speedB > speedA) first = "b";
  else first = orderDraw < 0.5 ? "a" : "b";

  let fainted: SideId | null = null;

  for (const side of [first, otherSide(first)]) {
    // If the first action made the opponent faint, the second does not happen.
    if (fainted !== null) break;

    const target = otherSide(side);
    const attacker = sides[side];
    const defender = sides[target];
    const action = actions[side];
    const move = moves[side];

    // Step 1: deduct the energy cost.
    attacker.energy -= move.cost;
    attacker.movesUsed.push(action.move);

    const used: Extract<BattleEvent, { type: "move_used" }> = {
      type: "move_used",
      turn,
      side,
      move: action.move,
      moveName: move.name,
      energyCost: move.cost,
      source: action.source,
    };
    if (action.reason !== undefined) used.reason = action.reason;
    events.push(used);

    // Step 2: accuracy check, one draw, also for a basic strike.
    if (!(rng() < move.accuracy)) {
      events.push({ type: "miss", turn, side });
      continue;
    }

    // Steps 3 and 4: damage roll, drawn only on a hit.
    const roll = RULES.rollMin + (RULES.rollMax - RULES.rollMin) * rng();
    const multiplier = elementMultiplier(
      move,
      attacker.creature,
      defender.creature,
    );
    const damage = computeDamage(
      move.power,
      attacker.creature.stats.attack,
      defender.creature.stats.defense,
      multiplier,
      roll,
    );

    // Step 5: subtract, never below 0.
    defender.hp = Math.max(0, defender.hp - damage);
    events.push({
      type: "hit",
      turn,
      side,
      damage,
      multiplier,
      targetHp: defender.hp,
    });

    if (defender.hp === 0) {
      fainted = target;
      events.push({ type: "faint", turn, side: target });
    }
  }

  let winner: SideId | "draw" | null = null;
  if (fainted !== null) {
    winner = otherSide(fainted);
  } else if (turn >= RULES.maxTurns) {
    // Higher remaining percentage of hit points wins. Compared by
    // cross-multiplying whole numbers, so equal percentages are exactly equal.
    const scoreA = sides.a.hp * sides.b.creature.maxHp;
    const scoreB = sides.b.hp * sides.a.creature.maxHp;
    if (scoreA > scoreB) winner = "a";
    else if (scoreB > scoreA) winner = "b";
    else winner = "draw";
  }

  if (winner !== null) {
    events.push({
      type: "match_end",
      turn,
      winner,
      hp: { a: sides.a.hp, b: sides.b.hp },
    });
  }

  return {
    state: {
      turn,
      a: sides.a,
      b: sides.b,
      finished: winner !== null,
      winner,
    },
    events,
  };
}
