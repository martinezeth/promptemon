// Tests for src/engine/index.ts, written from SPEC.md sections 4, 6 and 7 and
// shared/types.ts only. Expected values are worked out by hand in comments.
//
// Seeded draws: section 7 fixes the generator for a turn as
// seedrandom(seed + ":" + turn) and fixes the order of the draws, so these
// tests build the same generator to know what the engine must have drawn.
// The tests assume each draw is one plain call of that generator.

import seedrandom from "seedrandom";
import { describe, expect, it } from "vitest";
import {
  computeDamage,
  deriveCreature,
  legalMoves,
  resolveTurn,
  startMatch,
  upcomingEnergy,
} from "../src/engine/index";
import type {
  Action,
  BattleEvent,
  BattleState,
  Creature,
  CreatureSpec,
  MoveChoice,
  SideId,
} from "../shared/types";
import {
  BOULDERHIDE,
  BOULDERTWIN,
  BRINECOIL,
  BRINECOIL_SPEC,
  CINDERMAW,
  CINDERMAW_SPEC,
  EVENKEEL_ONE,
  EVENKEEL_TWO,
  LOAMSTRIDER,
  PEBBLEWISP,
  RILLFANG,
  ROSTER,
  SCORCHFIN,
  THORNBACK,
  clone,
  freshState,
} from "./helpers/creatures";

const BASIC: Action = { move: "basic", source: "model" };

function act(move: MoveChoice, reason?: string): Action {
  return reason === undefined ? { move, source: "model" } : { move, source: "model", reason };
}

function ofType<T extends BattleEvent["type"]>(
  events: BattleEvent[],
  type: T,
): Array<Extract<BattleEvent, { type: T }>> {
  return events.filter((e): e is Extract<BattleEvent, { type: T }> => e.type === type);
}

function types(events: BattleEvent[]): string[] {
  return events.map((e) => e.type);
}

function firstMover(events: BattleEvent[]): SideId {
  const used = ofType(events, "move_used");
  expect(used.length).toBeGreaterThan(0);
  return used[0].side;
}

/** The draws section 7 says a turn takes, in order. */
function draws(seed: string, turn: number, count: number): number[] {
  const rng = seedrandom(`${seed}:${turn}`);
  return Array.from({ length: count }, () => rng());
}

/**
 * Asserts that fn throws because of a rule, not because the function is
 * still a stub. Without this the "throws" tests would pass against a stub.
 */
function expectRuleError(fn: () => unknown): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught, "expected the call to throw").toBeDefined();
  expect(String((caught as Error)?.message ?? caught)).not.toMatch(/not implemented/i);
}

// ---------------------------------------------------------------------------
describe("computeDamage (section 6, step 3)", () => {
  // The three hand-calculated cases of section 6.
  // damage = floor(0.4 * power * (attack / defense) * multiplier * roll), minimum 1
  it("60 power, 30 attack, 30 defense, x1.0, roll 1.0 gives 24", () => {
    // 0.4 * 60 = 24; 30 / 30 = 1; 24 * 1 * 1.0 * 1.0 = 24 -> 24
    expect(computeDamage(60, 30, 30, 1.0, 1.0)).toBe(24);
  });

  it("80 power, 40 attack, 20 defense, x1.5, roll 0.85 gives 81", () => {
    // 0.4 * 80 = 32; 40 / 20 = 2; 32 * 2 = 64; 64 * 1.5 = 96; 96 * 0.85 = 81.6 -> 81
    expect(computeDamage(80, 40, 20, 1.5, 0.85)).toBe(81);
  });

  it("20 power, 10 attack, 45 defense, x0.67, roll 0.85 gives 1", () => {
    // 0.4 * 20 = 8; 10 / 45 = 0.2222; 8 * 0.2222 = 1.7778;
    // 1.7778 * 0.67 = 1.1911; 1.1911 * 0.85 = 1.0124 -> 1
    expect(computeDamage(20, 10, 45, 0.67, 0.85)).toBe(1);
  });

  it("never returns less than 1", () => {
    // 0.4 * 1 * (10 / 45) * 1.0 * 0.85 = 0.0756 -> floor 0 -> minimum 1.
    // Power 1 is below the legal range: no legal input floors to 0, so this
    // is the only way to reach the minimum through the bare formula.
    expect(computeDamage(1, 10, 45, 1.0, 0.85)).toBe(1);
  });

  it("floors, and returns a whole number", () => {
    // 0.4 * 50 * (25 / 25) * 1.0 * 0.9 = 18 -> 18
    expect(computeDamage(50, 25, 25, 1.0, 0.9)).toBe(18);
    // 0.4 * 70 * (35 / 10) * 1.5 * 0.85 = 147 * 0.85 = 124.95 -> 124
    expect(computeDamage(70, 35, 10, 1.5, 0.85)).toBe(124);
    // 0.4 * 100 * (45 / 10) * 1.5 * 0.9 = 270 * 0.9 = 243 -> 243
    expect(computeDamage(100, 45, 10, 1.5, 0.9)).toBe(243);
  });
});

// ---------------------------------------------------------------------------
describe("deriveCreature (section 4)", () => {
  it("adds maximum hit points and move costs to the main pair", () => {
    // Working is beside each creature in tests/helpers/creatures.ts.
    expect(deriveCreature(CINDERMAW_SPEC)).toEqual({
      ...CINDERMAW_SPEC,
      maxHp: 150,
      moveCosts: [4, 4, 2, 4],
    });
    expect(deriveCreature(BRINECOIL_SPEC)).toEqual({
      ...BRINECOIL_SPEC,
      maxHp: 170,
      moveCosts: [7, 3, 2, 3],
    });
  });

  it("gives 90 hit points at the lowest hp stat and 230 at the highest", () => {
    // 50 + 4 * 10 = 90; 50 + 4 * 45 = 230
    const low: CreatureSpec = {
      ...CINDERMAW_SPEC,
      stats: { hp: 10, attack: 45, defense: 10, speed: 35 },
    };
    const high: CreatureSpec = {
      ...CINDERMAW_SPEC,
      stats: { hp: 45, attack: 10, defense: 10, speed: 35 },
    };
    expect(deriveCreature(low).maxHp).toBe(90);
    expect(deriveCreature(high).maxHp).toBe(230);
  });

  it("does not round a cost up when power * pct is an exact multiple of 1500", () => {
    //   20 @ 0.75 -> 20 * 75  = 1500 / 1500 = 1 -> 1
    //   90 @ 0.50 -> 90 * 50  = 4500 / 1500 = 3 -> 3
    //   45 @ 1.00 -> 45 * 100 = 4500 / 1500 = 3 -> 3
    //   75 @ 1.00 -> 75 * 100 = 7500 / 1500 = 5 -> 5
    // budget 1500 + 4500 + 4500 + 7500 = 18000, legal.
    const spec: CreatureSpec = {
      ...CINDERMAW_SPEC,
      moves: [
        { name: "One", power: 20, accuracy: 0.75 },
        { name: "Two", power: 90, accuracy: 0.5 },
        { name: "Three", power: 45, accuracy: 1.0 },
        { name: "Four", power: 75, accuracy: 1.0 },
      ],
    };
    expect(deriveCreature(spec).moveCosts).toEqual([1, 3, 3, 5]);
  });

  it("computes costs from pct = round(accuracy * 100), not from accuracy", () => {
    // 0.57 * 100 is 56.99999999999999 in JavaScript; pct is 57.
    //   100 @ 0.57 -> 100 * 57  =  5700 / 1500 = 3.8  -> 4
    //    50 @ 0.57 ->  50 * 57  =  2850 / 1500 = 1.9  -> 2
    //    20 @ 0.50 ->  20 * 50  =  1000 / 1500 = 0.67 -> 1
    //   100 @ 1.00 -> 100 * 100 = 10000 / 1500 = 6.67 -> 7
    // budget 5700 + 2850 + 1000 + 10000 = 19550, legal.
    const spec: CreatureSpec = {
      ...CINDERMAW_SPEC,
      moves: [
        { name: "One", power: 100, accuracy: 0.57 },
        { name: "Two", power: 50, accuracy: 0.57 },
        { name: "Three", power: 20, accuracy: 0.5 },
        { name: "Four", power: 100, accuracy: 1.0 },
      ],
    };
    expect(deriveCreature(spec).moveCosts).toEqual([4, 2, 1, 7]);
  });

  it("keeps every field of the spec and does not change its input", () => {
    const before = clone(CINDERMAW_SPEC);
    const derived = deriveCreature(CINDERMAW_SPEC);
    expect(CINDERMAW_SPEC).toEqual(before);
    expect(derived.name).toBe("Cindermaw");
    expect(derived.description).toBe(before.description);
    expect(derived.element).toBe("ember");
    expect(derived.stats).toEqual(before.stats);
    expect(derived.moves).toEqual(before.moves);
    expect(derived.moveCosts).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
describe("startMatch (section 7)", () => {
  it("returns turn 0, full hit points, 5 energy and the single event match_start", () => {
    const result = startMatch(CINDERMAW, BRINECOIL, "alpha");
    expect(result.state).toEqual({
      turn: 0,
      a: { creature: CINDERMAW, hp: 150, energy: 5, movesUsed: [] },
      b: { creature: BRINECOIL, hp: 170, energy: 5, movesUsed: [] },
      finished: false,
      winner: null,
    });
    expect(result.events).toEqual([
      { type: "match_start", a: CINDERMAW, b: BRINECOIL, seed: "alpha" },
    ]);
  });
});

// ---------------------------------------------------------------------------
describe("upcomingEnergy and legalMoves (sections 6 and 7, energy timing)", () => {
  it("before the first turn there is no gain: 5 energy for both sides", () => {
    const state = freshState(CINDERMAW, BRINECOIL);
    expect(upcomingEnergy(state, "a")).toBe(5);
    expect(upcomingEnergy(state, "b")).toBe(5);
  });

  it("before the first turn, legal moves are those costing 5 or less, plus the basic strike", () => {
    const state = freshState(CINDERMAW, BRINECOIL);
    // Section 7: affordable move indices ascending, then "basic" last.
    // Cindermaw costs [4, 4, 2, 4]: all four affordable on 5.
    expect(legalMoves(state, "a")).toEqual([0, 1, 2, 3, "basic"]);
    // Brinecoil costs [7, 3, 2, 3]: move 0 is not affordable on 5.
    expect(legalMoves(state, "b")).toEqual([1, 2, 3, "basic"]);
  });

  it("after a turn, both answer with the 3 energy gain already counted", () => {
    // Turn 1: Cindermaw uses move 0 (cost 4): 5 - 4 = 1 left in the state.
    //         Brinecoil uses the basic strike (cost 0): 5 left in the state.
    // For turn 2: Cindermaw 1 + 3 = 4, Brinecoil 5 + 3 = 8.
    const { state } = resolveTurn(freshState(CINDERMAW, BRINECOIL), act(0), BASIC, "alpha");
    expect(state.a.energy).toBe(1);
    expect(state.b.energy).toBe(5);
    expect(upcomingEnergy(state, "a")).toBe(4);
    expect(upcomingEnergy(state, "b")).toBe(8);
    // Cindermaw on 4, costs [4, 4, 2, 4]: all four. Brinecoil on 8, costs [7, 3, 2, 3]: all four.
    expect(legalMoves(state, "a")).toEqual([0, 1, 2, 3, "basic"]);
    expect(legalMoves(state, "b")).toEqual([0, 1, 2, 3, "basic"]);
  });

  it("leaves only cheap moves and the basic strike when energy is short", () => {
    // Turn 1: Cindermaw move 0 (cost 4) -> 1 left. Turn 2: 1 + 3 = 4, move 1 (cost 4) -> 0 left.
    // For turn 3: 0 + 3 = 3. Costs [4, 4, 2, 4]: only move 2 is affordable.
    let state = freshState(CINDERMAW, BRINECOIL);
    state = resolveTurn(state, act(0), BASIC, "alpha").state;
    state = resolveTurn(state, act(1), BASIC, "alpha").state;
    expect(state.a.energy).toBe(0);
    expect(upcomingEnergy(state, "a")).toBe(3);
    expect(legalMoves(state, "a")).toEqual([2, "basic"]);
  });

  it("caps energy at 10", () => {
    // Basic strikes cost nothing. Start 5; turn 2 starts on 8; turn 3 on min(10, 11) = 10.
    let state = freshState(BOULDERHIDE, BOULDERTWIN);
    state = resolveTurn(state, BASIC, BASIC, "alpha").state;
    expect(state.a.energy).toBe(5);
    expect(upcomingEnergy(state, "a")).toBe(8);
    state = resolveTurn(state, BASIC, BASIC, "alpha").state;
    expect(state.a.energy).toBe(8);
    expect(upcomingEnergy(state, "a")).toBe(10);
    state = resolveTurn(state, BASIC, BASIC, "alpha").state;
    expect(state.a.energy).toBe(10);
    expect(upcomingEnergy(state, "a")).toBe(10);
    expect(upcomingEnergy(state, "b")).toBe(10);
  });

  it("do not change the state they are given", () => {
    const state = freshState(CINDERMAW, BRINECOIL);
    const before = clone(state);
    upcomingEnergy(state, "a");
    legalMoves(state, "b");
    expect(state).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
describe("resolveTurn: one turn in full (sections 6 and 7)", () => {
  it("emits the exact events for a turn where both moves hit", () => {
    // Side a Cindermaw (ember, attack 30, defense 25, speed 20, 150 hp).
    // Side b Brinecoil (water, attack 20, defense 20, speed 30, 170 hp).
    // Brinecoil is faster, so b acts first.
    //
    // seedrandom("alpha:1") draws, in order:
    //   0.314458  turn order (taken, not needed: speeds differ)
    //   0.567072  b accuracy: Brine Jet 40 @ 1.00, 0.567 < 1 -> hit
    //   0.629685  b damage: roll = 0.85 + 0.15 * 0.629685 = 0.944453
    //   0.601397  a accuracy: Flare Lash 60 @ 1.00, 0.601 < 1 -> hit
    //   0.086587  a damage: roll = 0.85 + 0.15 * 0.086587 = 0.862988
    //
    // b: water beats ember, x1.5. 0.4 * 40 * (20 / 25) * 1.5 = 19.2;
    //    19.2 * 0.944453 = 18.13 -> 18. Cindermaw 150 - 18 = 132.
    // a: water beats ember, so ember into water is x0.67.
    //    0.4 * 60 * (30 / 20) * 0.67 = 24.12; 24.12 * 0.862988 = 20.82 -> 20.
    //    Brinecoil 170 - 20 = 150.
    // Energy: a 5 - 4 = 1, b 5 - 3 = 2.
    const [, , u1, , u2] = draws("alpha", 1, 5);
    expect(u1).toBeCloseTo(0.629685, 5);
    expect(u2).toBeCloseTo(0.086587, 5);

    const { state, events } = resolveTurn(
      freshState(CINDERMAW, BRINECOIL),
      act(0, "lash while it is close"),
      act(1, "open with the jet"),
      "alpha",
    );

    expect(events).toEqual([
      { type: "turn_start", turn: 1, energy: { a: 5, b: 5 } },
      {
        type: "move_used",
        turn: 1,
        side: "b",
        move: 1,
        moveName: "Brine Jet",
        energyCost: 3,
        source: "model",
        reason: "open with the jet",
      },
      { type: "hit", turn: 1, side: "b", damage: 18, multiplier: 1.5, targetHp: 132 },
      {
        type: "move_used",
        turn: 1,
        side: "a",
        move: 0,
        moveName: "Flare Lash",
        energyCost: 4,
        source: "model",
        reason: "lash while it is close",
      },
      { type: "hit", turn: 1, side: "a", damage: 20, multiplier: 0.67, targetHp: 150 },
    ]);

    expect(state.turn).toBe(1);
    expect(state.finished).toBe(false);
    expect(state.winner).toBeNull();
    expect(state.a.hp).toBe(132);
    expect(state.b.hp).toBe(150);
    expect(state.a.energy).toBe(1);
    expect(state.b.energy).toBe(2);
    expect(state.a.movesUsed).toEqual([0]);
    expect(state.b.movesUsed).toEqual([1]);
    expect(state.a.creature).toEqual(CINDERMAW);
    expect(state.b.creature).toEqual(BRINECOIL);
  });

  it("a miss costs energy, does no damage and takes no damage draw", () => {
    // seedrandom("foxtrot:1") draws, in order:
    //   0.583061  turn order (b is faster anyway)
    //   0.998397  b accuracy: Undertow 80 @ 0.50, 0.998 >= 0.5 -> miss, no damage draw
    //   0.224599  a accuracy: Kiln Burst 100 @ 0.50, 0.225 < 0.5 -> hit
    //   0.477324  a damage: roll = 0.85 + 0.15 * 0.477324 = 0.921599
    // a: ember into water, x0.67. 0.4 * 100 * (30 / 20) * 0.67 = 40.2;
    //    40.2 * 0.921599 = 37.05 -> 37. Brinecoil 170 - 37 = 133.
    // If the miss had wrongly taken a damage draw, a's accuracy draw would be
    // 0.477 (still a hit) and its damage draw 0.334879: roll 0.900232,
    // 40.2 * 0.900232 = 36.19 -> 36, so the damage tells the two apart.
    // Energy: a 5 - 4 = 1, b 5 - 3 = 2.
    const d = draws("foxtrot", 1, 4);
    expect(d[1]).toBeCloseTo(0.998397, 5);
    expect(d[2]).toBeCloseTo(0.224599, 5);
    expect(d[3]).toBeCloseTo(0.477324, 5);

    const { state, events } = resolveTurn(
      freshState(CINDERMAW, BRINECOIL),
      act(1),
      act(3),
      "foxtrot",
    );

    expect(events).toEqual([
      { type: "turn_start", turn: 1, energy: { a: 5, b: 5 } },
      {
        type: "move_used",
        turn: 1,
        side: "b",
        move: 3,
        moveName: "Undertow",
        energyCost: 3,
        source: "model",
      },
      { type: "miss", turn: 1, side: "b" },
      {
        type: "move_used",
        turn: 1,
        side: "a",
        move: 1,
        moveName: "Kiln Burst",
        energyCost: 4,
        source: "model",
      },
      { type: "hit", turn: 1, side: "a", damage: 37, multiplier: 0.67, targetHp: 133 },
    ]);
    expect(state.a.hp).toBe(150);
    expect(state.b.hp).toBe(133);
    expect(state.a.energy).toBe(1);
    expect(state.b.energy).toBe(2);
  });

  it("the basic strike costs 0, always hits, has multiplier 1.0 and is recorded with its source", () => {
    // Evenkeel against Levelkeel: attack 25, defense 25 on both sides.
    // 0.4 * 20 * (25 / 25) * 1.0 = 8; roll in [0.85, 1.0) -> 6.8 to 8 -> 6 or 7.
    // Both are water, but the basic strike has no element, so the multiplier
    // would be 1.0 against any defender.
    const timedOut: Action = { move: "basic", source: "timeout" };
    const illegal: Action = { move: "basic", source: "illegal", reason: "tried move 0" };
    const { state, events } = resolveTurn(
      freshState(EVENKEEL_ONE, EVENKEEL_TWO),
      timedOut,
      illegal,
      "bravo",
    );

    expect(types(events)).toEqual(["turn_start", "move_used", "hit", "move_used", "hit"]);
    const used = ofType(events, "move_used");
    const usedA = used.find((e) => e.side === "a")!;
    const usedB = used.find((e) => e.side === "b")!;
    expect(usedA.move).toBe("basic");
    expect(usedA.energyCost).toBe(0);
    expect(usedA.source).toBe("timeout");
    expect(usedA.moveName).toBe("Basic Strike");
    expect(usedB.moveName).toBe("Basic Strike");
    expect(usedB.move).toBe("basic");
    expect(usedB.energyCost).toBe(0);
    expect(usedB.source).toBe("illegal");
    expect(usedB.reason).toBe("tried move 0");

    for (const hit of ofType(events, "hit")) {
      expect(hit.multiplier).toBe(1);
      expect(hit.damage).toBeGreaterThanOrEqual(6);
      expect(hit.damage).toBeLessThanOrEqual(7);
      expect(hit.targetHp).toBe(150 - hit.damage);
    }
    expect(state.a.energy).toBe(5);
    expect(state.b.energy).toBe(5);
    expect(state.a.movesUsed).toEqual(["basic"]);
    expect(state.b.movesUsed).toEqual(["basic"]);
  });

  it("the basic strike ignores elements even where the creature's own moves would not", () => {
    // Brinecoil (water) into Cindermaw (ember): a water move is x1.5, the basic strike x1.0.
    // 0.4 * 20 * (20 / 25) * 1.0 = 6.4; roll in [0.85, 1.0) -> 5.44 to 6.4 -> 5 or 6.
    // (At x1.5 it would be 9.6 * roll -> 8 or 9.)
    const { events } = resolveTurn(freshState(CINDERMAW, BRINECOIL), BASIC, BASIC, "charlie");
    const hitB = ofType(events, "hit").find((e) => e.side === "b")!;
    expect(hitB.multiplier).toBe(1);
    expect(hitB.damage).toBeGreaterThanOrEqual(5);
    expect(hitB.damage).toBeLessThanOrEqual(6);
  });

  it("adds 3 energy at the start of turn 2 and reports it in turn_start", () => {
    // Turn 1: a move 0 (cost 4) -> 1; b move 1 (cost 3) -> 2.
    // Turn 2 starts on a 1 + 3 = 4, b 2 + 3 = 5.
    // Turn 2: a move 2 (cost 2) -> 2; b basic -> 5.
    const first = resolveTurn(freshState(CINDERMAW, BRINECOIL), act(0), act(1), "alpha");
    const second = resolveTurn(first.state, act(2), BASIC, "alpha");
    expect(second.events[0]).toEqual({ type: "turn_start", turn: 2, energy: { a: 4, b: 5 } });
    expect(second.state.turn).toBe(2);
    expect(second.state.a.energy).toBe(2);
    expect(second.state.b.energy).toBe(5);
    expect(second.state.a.movesUsed).toEqual([0, 2]);
    expect(second.state.b.movesUsed).toEqual([1, "basic"]);
    for (const event of second.events) {
      if (event.type !== "match_start") expect(event.turn).toBe(2);
    }
  });

  it("does not change the state or the actions it is given", () => {
    const state = freshState(CINDERMAW, BRINECOIL);
    const before = clone(state);
    const actionA = act(0, "a reason");
    const actionB = act(1, "b reason");
    const actionsBefore = clone([actionA, actionB]);
    resolveTurn(state, actionA, actionB, "alpha");
    expect(state).toEqual(before);
    expect([actionA, actionB]).toEqual(actionsBefore);
  });
});

// ---------------------------------------------------------------------------
describe("resolveTurn: what it refuses (section 7)", () => {
  it("throws when an action names a move the creature cannot afford", () => {
    // Brinecoil move 0 costs 7 and turn 1 is played on 5 energy.
    expectRuleError(() => resolveTurn(freshState(CINDERMAW, BRINECOIL), BASIC, act(0), "alpha"));
    // The same on side a: Cindermaw on turn 3 has 3 energy (see the legalMoves
    // test above) and move 0 costs 4.
    let state = freshState(CINDERMAW, BRINECOIL);
    state = resolveTurn(state, act(0), BASIC, "alpha").state;
    state = resolveTurn(state, act(1), BASIC, "alpha").state;
    expectRuleError(() => resolveTurn(state, act(0), BASIC, "alpha"));
  });

  it("counts the turn's energy gain before deciding what is affordable", () => {
    // Brinecoil keeps 5 after a basic strike, and turn 2 is played on 5 + 3 = 8,
    // so move 0 (cost 7) is legal on turn 2 and leaves 8 - 7 = 1.
    // Tide Crush 100 @ 1.00, water into ember x1.5:
    // 0.4 * 100 * (20 / 25) * 1.5 = 48; roll in [0.85, 1.0) -> 40.8 to 48 -> 40 to 47.
    const first = resolveTurn(freshState(CINDERMAW, BRINECOIL), BASIC, BASIC, "alpha");
    const second = resolveTurn(first.state, BASIC, act(0), "alpha");
    const used = ofType(second.events, "move_used").find((e) => e.side === "b")!;
    expect(used.moveName).toBe("Tide Crush");
    expect(used.energyCost).toBe(7);
    expect(second.state.b.energy).toBe(1);
    const hit = ofType(second.events, "hit").find((e) => e.side === "b")!;
    expect(hit.multiplier).toBe(1.5);
    expect(hit.damage).toBeGreaterThanOrEqual(40);
    expect(hit.damage).toBeLessThanOrEqual(47);
  });

  it("throws when the match is already finished", () => {
    // Scorchfin knocks Thornback out on turn 1 (see the faint tests below).
    const { state } = resolveTurn(freshState(SCORCHFIN, THORNBACK), act(0), BASIC, "alpha");
    expect(state.finished).toBe(true);
    expectRuleError(() => resolveTurn(state, BASIC, BASIC, "alpha"));
  });
});

// ---------------------------------------------------------------------------
describe("resolveTurn: seeded draws, in the order of section 7", () => {
  const SEEDS = Array.from({ length: 200 }, (_, i) => `acc-${i}`);

  /**
   * What section 7 says happens to two actions with these accuracies:
   * draw 1 turn order, then for each action one accuracy draw and, only on
   * a hit, one damage draw.
   */
  function predict(seed: string, firstAccuracy: number, secondAccuracy: number) {
    const rng = seedrandom(`${seed}:1`);
    rng(); // turn order
    const firstHits = rng() < firstAccuracy;
    if (firstHits) rng(); // damage roll
    const secondHits = rng() < secondAccuracy;
    return { firstHits, secondHits };
  }

  it("the first action hits exactly when the second draw is below its accuracy", () => {
    // Brinecoil (faster) uses Undertow, accuracy 0.5. Cindermaw uses the basic strike.
    let hits = 0;
    for (const seed of SEEDS) {
      const { firstHits } = predict(seed, 0.5, 1.0);
      if (firstHits) hits++;
      const { events } = resolveTurn(freshState(CINDERMAW, BRINECOIL), BASIC, act(3), seed);
      expect(types(events), seed).toEqual([
        "turn_start",
        "move_used",
        firstHits ? "hit" : "miss",
        "move_used",
        "hit",
      ]);
    }
    // 102 of these 200 seeds are hits, so both outcomes are exercised.
    expect(hits).toBeGreaterThan(50);
    expect(hits).toBeLessThan(150);
  });

  it("a basic strike takes an accuracy draw and a damage draw before the second action's", () => {
    // Brinecoil (faster) uses the basic strike: draws 2 and 3. Cindermaw then
    // uses Kiln Burst, accuracy 0.5, which hits exactly when draw 4 is below 0.5.
    for (const seed of SEEDS) {
      const { secondHits } = predict(seed, 1.0, 0.5);
      const { events } = resolveTurn(freshState(CINDERMAW, BRINECOIL), act(1), BASIC, seed);
      expect(types(events), seed).toEqual([
        "turn_start",
        "move_used",
        "hit",
        "move_used",
        secondHits ? "hit" : "miss",
      ]);
    }
  });

  it("the second action's accuracy draw comes straight after a miss, or after the damage draw of a hit", () => {
    // Brinecoil Undertow @ 0.5, then Cindermaw Kiln Burst @ 0.5.
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const { firstHits, secondHits } = predict(seed, 0.5, 0.5);
      seen.add(`${firstHits}-${secondHits}`);
      const { events } = resolveTurn(freshState(CINDERMAW, BRINECOIL), act(1), act(3), seed);
      expect(types(events), seed).toEqual([
        "turn_start",
        "move_used",
        firstHits ? "hit" : "miss",
        "move_used",
        secondHits ? "hit" : "miss",
      ]);
    }
    // All four combinations of hit and miss turn up across 200 seeds.
    expect(seen.size).toBe(4);
  });

  it("the damage roll is 0.85 + 0.15 * u, so damage stays inside its range", () => {
    // Cindermaw Flare Lash into Brinecoil: 24.12 * roll (worked above).
    // roll in [0.85, 1.0): 20.50 to 24.12 -> 20 to 24.
    // Brinecoil Brine Jet into Cindermaw: 19.2 * roll: 16.32 to 19.2 -> 16 to 19.
    const seenA = new Set<number>();
    for (const seed of SEEDS) {
      const { events } = resolveTurn(freshState(CINDERMAW, BRINECOIL), act(0), act(1), seed);
      const hits = ofType(events, "hit");
      const hitA = hits.find((e) => e.side === "a")!;
      const hitB = hits.find((e) => e.side === "b")!;
      expect(hitA.damage).toBeGreaterThanOrEqual(20);
      expect(hitA.damage).toBeLessThanOrEqual(24);
      expect(hitB.damage).toBeGreaterThanOrEqual(16);
      expect(hitB.damage).toBeLessThanOrEqual(19);
      seenA.add(hitA.damage);
    }
    // The roll is not constant: more than one damage value appears.
    expect(seenA.size).toBeGreaterThan(1);
  });
});

// ---------------------------------------------------------------------------
describe("turn order (section 6, section 7 draw 1)", () => {
  const SEEDS = Array.from({ length: 200 }, (_, i) => `order-${i}`);

  it("the faster creature acts first whatever the seed, on either side", () => {
    for (const seed of SEEDS.slice(0, 60)) {
      // Brinecoil speed 30 against Cindermaw speed 20.
      expect(firstMover(resolveTurn(freshState(CINDERMAW, BRINECOIL), BASIC, BASIC, seed).events)).toBe("b");
      expect(firstMover(resolveTurn(freshState(BRINECOIL, CINDERMAW), BASIC, BASIC, seed).events)).toBe("a");
    }
  });

  it("with equal speed, side a acts first exactly when the first draw is below 0.5", () => {
    let aFirst = 0;
    for (const seed of SEEDS) {
      const [order] = draws(seed, 1, 1);
      const expected: SideId = order < 0.5 ? "a" : "b";
      if (expected === "a") aFirst++;
      const { events } = resolveTurn(freshState(EVENKEEL_ONE, EVENKEEL_TWO), BASIC, BASIC, seed);
      expect(firstMover(events), seed).toBe(expected);
      const used = ofType(events, "move_used");
      expect(used.map((e) => e.side).sort()).toEqual(["a", "b"]);
    }
    // 99 of these 200 seeds put side a first.
    expect(aFirst).toBe(99);
  });

  it("with equal speed, each side goes first some of the time across many seeds", () => {
    const counts: Record<SideId, number> = { a: 0, b: 0 };
    for (const seed of SEEDS) {
      counts[firstMover(resolveTurn(freshState(EVENKEEL_ONE, EVENKEEL_TWO), BASIC, BASIC, seed).events)]++;
    }
    expect(counts.a + counts.b).toBe(200);
    // A fair coin gives 100 each; anything from 60 to 140 is far inside chance.
    expect(counts.a).toBeGreaterThanOrEqual(60);
    expect(counts.b).toBeGreaterThanOrEqual(60);
  });

  it("with equal speed, the same seed always gives the same order", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const once = firstMover(resolveTurn(freshState(EVENKEEL_ONE, EVENKEEL_TWO), BASIC, BASIC, seed).events);
      const twice = firstMover(resolveTurn(freshState(EVENKEEL_ONE, EVENKEEL_TWO), BASIC, BASIC, seed).events);
      expect(twice).toBe(once);
    }
  });

  it("with equal speed, the coin is flipped again each turn", () => {
    // Turn t uses seedrandom(seed + ":" + t), so the order of turns 1 to 10
    // follows the first draw of each of those generators.
    let state = freshState(EVENKEEL_ONE, EVENKEEL_TWO);
    const expected: SideId[] = [];
    const actual: SideId[] = [];
    for (let turn = 1; turn <= 10; turn++) {
      expected.push(draws("each-turn", turn, 1)[0] < 0.5 ? "a" : "b");
      const result = resolveTurn(state, BASIC, BASIC, "each-turn");
      actual.push(firstMover(result.events));
      state = result.state;
    }
    expect(actual).toEqual(expected);
  });
});

// ---------------------------------------------------------------------------
describe("fainting and the end of a match (section 6)", () => {
  it("if the first action makes the opponent faint, the second action does not happen", () => {
    // Side a Scorchfin (ember, attack 35, speed 45, 90 hp).
    // Side b Thornback (plant, defense 10, speed 35, 90 hp). Scorchfin is faster.
    // Heavy Swing 70 @ 1.00, ember beats plant x1.5:
    // 0.4 * 70 * (35 / 10) * 1.5 = 147; roll in [0.85, 1.0) -> at least 124.95 -> 124 or more.
    // 124 >= 90, so Thornback drops to 0 whatever the roll.
    // seedrandom("delta:1"): 0.294336 order, 0.538406 accuracy (hit), 0.295365 damage.
    // roll = 0.85 + 0.15 * 0.295365 = 0.894305; 147 * 0.894305 = 131.46 -> 131.
    // The hit event carries the full 131 although only 90 hit points were left.
    expect(draws("delta", 1, 3)[2]).toBeCloseTo(0.295365, 5);
    const { state, events } = resolveTurn(freshState(SCORCHFIN, THORNBACK), act(0), act(0), "delta");

    expect(types(events)).toEqual(["turn_start", "move_used", "hit", "faint", "match_end"]);
    expect(ofType(events, "move_used")[0].side).toBe("a");
    const hit = ofType(events, "hit")[0];
    expect(hit.side).toBe("a");
    expect(hit.multiplier).toBe(1.5);
    expect(hit.damage).toBe(131);
    expect(hit.targetHp).toBe(0);
    expect(ofType(events, "faint")[0]).toEqual({ type: "faint", turn: 1, side: "b" });
    expect(events[4]).toEqual({ type: "match_end", turn: 1, winner: "a", hp: { a: 90, b: 0 } });

    expect(state.finished).toBe(true);
    expect(state.winner).toBe("a");
    expect(state.turn).toBe(1);
    expect(state.b.hp).toBe(0);
    expect(state.a.hp).toBe(90);
    expect(state.a.energy).toBe(0); // 5 - 5
    expect(state.a.movesUsed).toEqual([0]);
    // The side that never acted spends no energy and gets no movesUsed entry.
    expect(state.b.energy).toBe(5);
    expect(state.b.movesUsed).toEqual([]);
  });

  it("the same holds when side b is the faster one", () => {
    const { state, events } = resolveTurn(freshState(THORNBACK, SCORCHFIN), act(0), act(0), "delta");
    expect(types(events)).toEqual(["turn_start", "move_used", "hit", "faint", "match_end"]);
    expect(ofType(events, "move_used")[0].side).toBe("b");
    expect(ofType(events, "faint")[0]).toEqual({ type: "faint", turn: 1, side: "a" });
    expect(events[4]).toEqual({ type: "match_end", turn: 1, winner: "b", hp: { a: 0, b: 90 } });
    expect(state.finished).toBe(true);
    expect(state.winner).toBe("b");
    expect(state.a.hp).toBe(0);
    expect(ofType(events, "hit")[0].damage).toBe(131); // same draws as above
    expect(state.b.energy).toBe(0);
    expect(state.b.movesUsed).toEqual([0]);
    expect(state.a.energy).toBe(5);
    expect(state.a.movesUsed).toEqual([]);
  });

  it("a skipped second action takes no random draw: the turn replays the same either way", () => {
    // Whatever legal move the side that never acts had chosen, the events are the same.
    const one = resolveTurn(freshState(SCORCHFIN, THORNBACK), act(0), act(0), "delta");
    const other = resolveTurn(freshState(SCORCHFIN, THORNBACK), act(0), BASIC, "delta");
    expect(other.events).toEqual(one.events);
    expect(other.state).toEqual(one.state);
  });

  it("an unaffordable move is refused even when a faint would have skipped it", () => {
    // Turn 1: Scorchfin (a, faster) basic strike: 28 * roll -> 23 to 27, Thornback keeps 63 to 67.
    //         Thornback (b) Heavy Swing, cost 5 -> 0 energy. Plant into ember x0.67:
    //         0.4 * 70 * (45 / 10) * 0.67 = 84.42; * roll -> 71 to 84. Scorchfin keeps 6 to 19.
    // Turn 2 starts on a 5 + 3 = 8, b 0 + 3 = 3.
    //         Scorchfin Heavy Swing (cost 5): at least 124 (above) -> Thornback faints first.
    //         Thornback naming Heavy Swing (cost 5 > 3) must still throw: both
    //         actions are checked before either resolves.
    const first = resolveTurn(freshState(SCORCHFIN, THORNBACK), BASIC, act(0), "delta");
    expect(first.state.finished).toBe(false);
    expect(first.state.b.energy).toBe(0);
    expectRuleError(() => resolveTurn(first.state, act(0), act(0), "delta"));

    // With an affordable choice the turn resolves and Thornback never acts.
    const second = resolveTurn(first.state, act(0), act(2), "delta");
    expect(types(second.events)).toEqual(["turn_start", "move_used", "hit", "faint", "match_end"]);
    expect(second.events[0]).toEqual({ type: "turn_start", turn: 2, energy: { a: 8, b: 3 } });
    expect(second.state.winner).toBe("a");
    expect(second.state.a.energy).toBe(3); // 8 - 5
    // Thornback received the turn's 3 energy and spent none of it.
    expect(second.state.b.energy).toBe(3);
    expect(second.state.a.movesUsed).toEqual(["basic", 0]);
    expect(second.state.b.movesUsed).toEqual([0]);
  });

  it("a knock-out by the second action ends the match in that turn", () => {
    // Side a Rillfang (water, attack 35, defense 10, speed 45, 90 hp) acts first
    // with the basic strike: 0.4 * 20 * (35 / 10) * 1.0 = 28;
    // roll in [0.85, 1.0) -> 23.8 to 28 -> 23 to 27. Thornback keeps 63 to 67.
    // Side b Thornback (plant, attack 45) answers with Heavy Swing 70 @ 1.00,
    // plant beats water x1.5: 0.4 * 70 * (45 / 10) * 1.5 = 189; at least 160 -> Rillfang at 0.
    // seedrandom("echo:1"): 0.520300 order, 0.472642 a accuracy, 0.542612 a damage,
    //                       0.421042 b accuracy, 0.025179 b damage.
    // a: roll = 0.85 + 0.15 * 0.542612 = 0.931392; 28 * 0.931392 = 26.08 -> 26. Thornback 90 - 26 = 64.
    // b: roll = 0.85 + 0.15 * 0.025179 = 0.853777; 189 * 0.853777 = 161.36 -> 161,
    //    reported in full although Rillfang had 90.
    const echo = draws("echo", 1, 5);
    expect(echo[2]).toBeCloseTo(0.542612, 5);
    expect(echo[4]).toBeCloseTo(0.025179, 5);
    const { state, events } = resolveTurn(freshState(RILLFANG, THORNBACK), BASIC, act(0), "echo");

    expect(types(events)).toEqual([
      "turn_start",
      "move_used",
      "hit",
      "move_used",
      "hit",
      "faint",
      "match_end",
    ]);
    const [hitA, hitB] = ofType(events, "hit");
    expect(hitA.side).toBe("a");
    expect(hitA.multiplier).toBe(1);
    expect(hitA.damage).toBe(26);
    expect(hitA.targetHp).toBe(64);
    expect(hitB.side).toBe("b");
    expect(hitB.multiplier).toBe(1.5);
    expect(hitB.damage).toBe(161);
    expect(hitB.targetHp).toBe(0);
    expect(ofType(events, "faint")[0]).toEqual({ type: "faint", turn: 1, side: "a" });
    expect(events[events.length - 1]).toEqual({
      type: "match_end",
      turn: 1,
      winner: "b",
      hp: { a: 0, b: 64 },
    });
    expect(state.finished).toBe(true);
    expect(state.winner).toBe("b");
    expect(state.a.hp).toBe(0);
    expect(state.b.hp).toBe(64);
    expect(state.a.movesUsed).toEqual(["basic"]);
    expect(state.b.movesUsed).toEqual([0]);
  });

  function playBasicOnly(a: Creature, b: Creature, seed: string) {
    let state = freshState(a, b);
    const perTurn: BattleEvent[][] = [];
    while (!state.finished && state.turn < 25) {
      const result = resolveTurn(state, BASIC, BASIC, seed);
      perTurn.push(result.events);
      state = result.state;
    }
    return { state, perTurn };
  }

  it("after turn 20 with both standing, the higher percentage of hit points wins", () => {
    // Side a Pebblewisp (90 hp), side b Boulderhide (190 hp). Both attack 10, defense 45.
    // Basic strike: 0.4 * 20 * (10 / 45) = 1.778; roll in [0.85, 1.0) -> 1.51 to 1.78 -> 1.
    // Every strike hits for exactly 1, so after 20 turns each has lost 20:
    // Pebblewisp 70 / 90 = 77.8 %, Boulderhide 170 / 190 = 89.5 % -> b wins.
    const { state, perTurn } = playBasicOnly(PEBBLEWISP, BOULDERHIDE, "golf");

    expect(perTurn).toHaveLength(20);
    expect(state.turn).toBe(20);
    expect(state.finished).toBe(true);
    expect(state.winner).toBe("b");
    expect(state.a.hp).toBe(70);
    expect(state.b.hp).toBe(170);

    // No match_end before turn 20, exactly one in turn 20, and nobody fainted.
    for (const events of perTurn.slice(0, 19)) {
      expect(types(events)).toEqual(["turn_start", "move_used", "hit", "move_used", "hit"]);
    }
    expect(types(perTurn[19])).toEqual([
      "turn_start",
      "move_used",
      "hit",
      "move_used",
      "hit",
      "match_end",
    ]);
    expect(perTurn[19][5]).toEqual({
      type: "match_end",
      turn: 20,
      winner: "b",
      hp: { a: 70, b: 170 },
    });

    // Energy with nothing spent: 5 on turn 1, 8 on turn 2, then 10.
    const starts = perTurn.map((events) => ofType(events, "turn_start")[0]);
    expect(starts.map((e) => e.turn)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(starts[0].energy).toEqual({ a: 5, b: 5 });
    expect(starts[1].energy).toEqual({ a: 8, b: 8 });
    for (const start of starts.slice(2)) expect(start.energy).toEqual({ a: 10, b: 10 });

    expect(state.a.movesUsed).toEqual(Array.from({ length: 20 }, () => "basic"));
  });

  it("the percentage decides, not the raw hit points", () => {
    // Side a Loamstrider (230 hp, defense 10), side b Pebblewisp (90 hp, defense 45). Both attack 10.
    // Pebblewisp takes 1 a turn (as above): 90 - 20 = 70, which is 77.8 %.
    // Loamstrider takes 0.4 * 20 * (10 / 10) = 8 * roll: 6.8 to 8 -> 6 or 7 a turn,
    // 120 to 140 over 20 turns: 90 to 110 left, at most 110 / 230 = 47.8 %.
    // Loamstrider has more hit points left but the lower percentage -> b wins.
    const { state } = playBasicOnly(LOAMSTRIDER, PEBBLEWISP, "hotel");
    expect(state.turn).toBe(20);
    expect(state.finished).toBe(true);
    expect(state.b.hp).toBe(70);
    expect(state.a.hp).toBeGreaterThanOrEqual(90);
    expect(state.a.hp).toBeLessThanOrEqual(110);
    expect(state.winner).toBe("b");
  });

  it("equal percentages after turn 20 are a draw", () => {
    // Boulderhide against Bouldertwin: same stats, both lose exactly 20 of 190.
    const { state, perTurn } = playBasicOnly(BOULDERHIDE, BOULDERTWIN, "india");
    expect(state.turn).toBe(20);
    expect(state.finished).toBe(true);
    expect(state.winner).toBe("draw");
    expect(state.a.hp).toBe(170);
    expect(state.b.hp).toBe(170);
    const last = perTurn[19][perTurn[19].length - 1];
    expect(last).toEqual({ type: "match_end", turn: 20, winner: "draw", hp: { a: 170, b: 170 } });
    expect(perTurn.flat().filter((e) => e.type === "faint")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Whole matches, driven by a policy that picks from legalMoves with its own
// seeded generator. Used for the determinism and invariant tests.

interface PlayedMatch {
  events: BattleEvent[];
  actions: Array<Record<SideId, Action>>;
  states: BattleState[];
}

function playMatchWithPolicy(a: Creature, b: Creature, seed: string): PlayedMatch {
  const policy = seedrandom(`policy:${seed}`);
  const pick = (choices: MoveChoice[]): Action => {
    const move = choices[Math.floor(policy() * choices.length)];
    return { move, source: "model" };
  };
  const start = startMatch(a, b, seed);
  const events = [...start.events];
  const actions: Array<Record<SideId, Action>> = [];
  const states = [start.state];
  let state = start.state;
  while (!state.finished && state.turn < 25) {
    const turnActions = { a: pick(legalMoves(state, "a")), b: pick(legalMoves(state, "b")) };
    const result = resolveTurn(state, turnActions.a, turnActions.b, seed);
    actions.push(turnActions);
    events.push(...result.events);
    states.push(result.state);
    state = result.state;
  }
  return { events, actions, states };
}

function replay(a: Creature, b: Creature, seed: string, actions: Array<Record<SideId, Action>>) {
  const start = startMatch(a, b, seed);
  const events = [...start.events];
  let state = start.state;
  for (const turn of actions) {
    const result = resolveTurn(state, turn.a, turn.b, seed);
    events.push(...result.events);
    state = result.state;
  }
  return { events, state };
}

describe("determinism (section 7)", () => {
  it("the same state, actions and seed give the same result twice", () => {
    const once = resolveTurn(freshState(CINDERMAW, BRINECOIL), act(1), act(3), "kilo");
    const twice = resolveTurn(freshState(CINDERMAW, BRINECOIL), act(1), act(3), "kilo");
    expect(twice).toEqual(once);
    expect(JSON.stringify(twice)).toBe(JSON.stringify(once));
  });

  it("the same seed and actions give an identical event log twice, over whole matches", () => {
    const pairs: Array<[Creature, Creature]> = [
      [CINDERMAW, BRINECOIL],
      [BRINECOIL, CINDERMAW],
      [EVENKEEL_ONE, EVENKEEL_TWO],
      [THORNBACK, LOAMSTRIDER],
      [PEBBLEWISP, BOULDERHIDE],
    ];
    for (const [a, b] of pairs) {
      for (const seed of ["lima", "mike", "november"]) {
        const played = playMatchWithPolicy(a, b, seed);
        expect(played.events[0].type).toBe("match_start");
        expect(played.events[played.events.length - 1].type).toBe("match_end");

        // A replay is the seed plus the list of actions.
        const first = replay(a, b, seed, played.actions);
        const second = replay(a, b, seed, played.actions);
        expect(first.events).toEqual(played.events);
        expect(second.events).toEqual(played.events);
        expect(JSON.stringify(second.events)).toBe(JSON.stringify(first.events));
        expect(second.state).toEqual(first.state);
        expect(first.state).toEqual(played.states[played.states.length - 1]);
      }
    }
  });

  it("the result does not depend on calls made in between", () => {
    // No global state: resolving other turns in between changes nothing.
    const state = freshState(CINDERMAW, BRINECOIL);
    const once = resolveTurn(state, act(0), act(1), "oscar");
    resolveTurn(freshState(EVENKEEL_ONE, EVENKEEL_TWO), BASIC, BASIC, "papa");
    resolveTurn(once.state, BASIC, BASIC, "oscar");
    const twice = resolveTurn(state, act(0), act(1), "oscar");
    expect(twice).toEqual(once);
  });
});

describe("invariants over whole matches (section 11)", () => {
  const SEEDS = ["quebec", "romeo", "sierra"];

  it("hit points stay in 0..max, energy in 0..10, and no match passes 20 turns", () => {
    let matches = 0;
    let fullLength = 0;
    let knockOuts = 0;

    for (const a of ROSTER) {
      for (const b of ROSTER) {
        for (const seed of SEEDS) {
          const label = `${a.name} vs ${b.name} seed ${seed}`;
          const { events, states } = playMatchWithPolicy(a, b, seed);
          matches++;

          const final = states[states.length - 1];
          expect(final.finished, label).toBe(true);
          expect(final.turn, label).toBeLessThanOrEqual(20);
          expect(final.turn, label).toBeGreaterThanOrEqual(1);
          expect(states.length - 1, label).toBe(final.turn);

          states.forEach((state, index) => {
            expect(state.turn, label).toBe(index);
            for (const side of ["a", "b"] as const) {
              const s = state[side];
              expect(Number.isInteger(s.hp), label).toBe(true);
              expect(s.hp, label).toBeGreaterThanOrEqual(0);
              expect(s.hp, label).toBeLessThanOrEqual(s.creature.maxHp);
              expect(Number.isInteger(s.energy), label).toBe(true);
              expect(s.energy, label).toBeGreaterThanOrEqual(0);
              expect(s.energy, label).toBeLessThanOrEqual(10);
              // Hit points never go back up.
              if (index > 0) expect(s.hp, label).toBeLessThanOrEqual(states[index - 1][side].hp);
            }
            if (index < states.length - 1) {
              expect(state.finished, label).toBe(false);
              expect(state.winner, label).toBeNull();
              expect(state.a.hp, label).toBeGreaterThan(0);
              expect(state.b.hp, label).toBeGreaterThan(0);
            }
          });

          // The same bounds on what the arena is shown.
          for (const event of events) {
            if (event.type === "turn_start") {
              expect(event.turn, label).toBeLessThanOrEqual(20);
              for (const side of ["a", "b"] as const) {
                expect(event.energy[side], label).toBeGreaterThanOrEqual(0);
                expect(event.energy[side], label).toBeLessThanOrEqual(10);
              }
            }
            if (event.type === "hit") {
              expect(event.damage, label).toBeGreaterThanOrEqual(1);
              expect(event.targetHp, label).toBeGreaterThanOrEqual(0);
              expect([1, 1.5, 0.67], label).toContain(event.multiplier);
            }
            if (event.type === "move_used") {
              expect(event.energyCost, label).toBeGreaterThanOrEqual(0);
              expect(event.energyCost, label).toBeLessThanOrEqual(10);
            }
          }

          expect(ofType(events, "match_start"), label).toHaveLength(1);
          expect(ofType(events, "match_end"), label).toHaveLength(1);
          expect(ofType(events, "turn_start"), label).toHaveLength(final.turn);
          expect(ofType(events, "turn_start").length, label).toBeLessThanOrEqual(20);

          // The winner follows section 6, "End".
          const end = ofType(events, "match_end")[0];
          expect(events[events.length - 1], label).toBe(end);
          expect(end.turn, label).toBe(final.turn);
          expect(end.winner, label).toBe(final.winner);
          expect(end.hp, label).toEqual({ a: final.a.hp, b: final.b.hp });
          expect(final.a.hp === 0 && final.b.hp === 0, label).toBe(false);
          if (final.a.hp === 0) {
            knockOuts++;
            expect(final.winner, label).toBe("b");
            expect(ofType(events, "faint"), label).toEqual([{ type: "faint", turn: final.turn, side: "a" }]);
          } else if (final.b.hp === 0) {
            knockOuts++;
            expect(final.winner, label).toBe("a");
            expect(ofType(events, "faint"), label).toEqual([{ type: "faint", turn: final.turn, side: "b" }]);
          } else {
            fullLength++;
            expect(final.turn, label).toBe(20);
            expect(ofType(events, "faint"), label).toHaveLength(0);
            // hpA / maxA against hpB / maxB, cross-multiplied to stay in whole numbers.
            const left = final.a.hp * final.b.creature.maxHp;
            const right = final.b.hp * final.a.creature.maxHp;
            const expected = left > right ? "a" : right > left ? "b" : "draw";
            expect(final.winner, label).toBe(expected);
          }
        }
      }
    }

    // 9 creatures on each side, 3 seeds. The roster holds walls that cannot be
    // knocked out in 20 turns and glass cannons that fall in one or two, so
    // both ways of ending are exercised.
    expect(matches).toBe(243);
    expect(fullLength).toBeGreaterThan(0);
    expect(knockOuts).toBeGreaterThan(0);
  });

  it("before every turn, upcomingEnergy and legalMoves match the state and the move costs", () => {
    for (const [a, b] of [
      [CINDERMAW, BRINECOIL],
      [BRINECOIL, BOULDERHIDE],
      [THORNBACK, LOAMSTRIDER],
    ] as Array<[Creature, Creature]>) {
      for (const seed of SEEDS) {
        const { states, events } = playMatchWithPolicy(a, b, seed);
        const starts = ofType(events, "turn_start");
        states.slice(0, -1).forEach((state, index) => {
          for (const side of ["a", "b"] as const) {
            const s = state[side];
            // Section 6: 5 at the start, +3 at the start of each turn after the first, at most 10.
            const energy = state.turn === 0 ? s.energy : Math.min(10, s.energy + 3);
            expect(upcomingEnergy(state, side)).toBe(energy);
            expect(starts[index].energy[side]).toBe(energy);
            const affordable: MoveChoice[] = [0, 1, 2, 3].filter((i) => s.creature.moveCosts[i] <= energy);
            expect(legalMoves(state, side)).toEqual([...affordable, "basic"]);
          }
        });
        if (states[0].turn === 0) {
          expect(states[0].a.energy).toBe(5);
          expect(states[0].b.energy).toBe(5);
        }
      }
    }
  });
});
