// The match runner (SPEC.md section 9): toAction and playMatch.
//
// playMatch collects two designs, plays the battle through the engine and
// returns the record. It requests no art and writes no files: the scripts
// and the server do that.

import {
  DESIGN_TIMEOUT_MS,
  TURN_TIMEOUT_MS,
} from "../../config/models.ts";
import defaults from "../../fixtures/default-creatures.json" with { type: "json" };
import type {
  Action,
  BattleEvent,
  BattleState,
  BattleView,
  Creature,
  DesignBrief,
  MatchCounters,
  MatchRecord,
  ModelAdapter,
  MoveChoice,
  SideId,
} from "../../shared/types.ts";
import { MoveReplySchema, RULES } from "../../shared/types.ts";
import {
  legalMoves,
  resolveTurn,
  startMatch,
  upcomingEnergy,
} from "../engine/index.ts";
import { validateCreature } from "../validator/index.ts";
import { designBrief } from "./brief.ts";

// Turns one model reply into an action (SPEC.md section 9). Pure.
// A reply that does not parse is malformed; a parsed move that is not in
// `legal` is illegal. Both become a basic strike. An illegal reply keeps the
// model's reason, so the log can show what it was trying to do.
export function toAction(reply: unknown, legal: MoveChoice[]): Action {
  const parsed = MoveReplySchema.safeParse(reply);
  if (!parsed.success) return { move: "basic", source: "malformed" };

  const { move, reason } = parsed.data;
  if (!legal.includes(move)) return { move: "basic", source: "illegal", reason };

  return { move, source: "model", reason };
}

// ---------- Calls to an adapter ----------

// How long the runner waits for one adapter call.
export interface MatchLimits {
  turnTimeoutMs: number;
  designTimeoutMs: number;
}

const CONFIG_LIMITS: MatchLimits = {
  turnTimeoutMs: TURN_TIMEOUT_MS,
  designTimeoutMs: DESIGN_TIMEOUT_MS,
};

type Settled<T> =
  | { kind: "value"; value: T }
  | { kind: "error" }
  | { kind: "timeout" };

// An SDK can give up on a call before the runner's own timer does. That is
// still a timeout, not a malformed reply.
function isTimeoutError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { name, code, message } = error as Record<string, unknown>;
  if (typeof name === "string" && /timeout/i.test(name)) return true;
  if (code === "ETIMEDOUT") return true;
  return typeof message === "string" && /timed out|timeout/i.test(message);
}

// Runs one adapter call against a timer. Never rejects. ModelAdapter has no
// cancel signal, so a call that loses to the timer keeps running: its late
// result is ignored, and because both outcomes of the call are handled here,
// a late rejection cannot become an unhandled rejection.
function settle<T>(call: () => Promise<T>, timeoutMs: number): Promise<Settled<T>> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ kind: "timeout" }), timeoutMs);
    // The inner promise also catches an adapter that throws before returning
    // a promise.
    new Promise<T>((started) => started(call())).then(
      (value) => {
        clearTimeout(timer);
        resolve({ kind: "value", value });
      },
      (error: unknown) => {
        clearTimeout(timer);
        resolve(isTimeoutError(error) ? { kind: "timeout" } : { kind: "error" });
      },
    );
  });
}

// ---------- Designs ----------

// What a model is told when its design call threw instead of returning data.
const CALL_FAILED_REASON =
  "call_failed: your last design call failed or was refused, so no design was received. " +
  "Submit one complete creature that follows the rulebook.";

// Side a is given the first default creature, side b the second.
function defaultCreature(side: SideId): Creature {
  const checked = validateCreature(defaults[side === "a" ? 0 : 1]);
  if (!checked.ok) {
    throw new Error(
      `fixtures/default-creatures.json: the default creature for side ${side} is not legal: ` +
        checked.reasons.join("; "),
    );
  }
  return checked.creature;
}

// One side's design: up to three calls, then the default creature. A call
// that times out substitutes the default at once.
async function designSide(
  side: SideId,
  adapter: ModelAdapter,
  brief: DesignBrief,
  counters: MatchCounters,
  limits: MatchLimits,
): Promise<Creature> {
  let rejection: string[] | undefined;

  for (let call = 0; call <= RULES.maxResubmissions; call++) {
    const reasons = rejection;
    const result = await settle(
      () => adapter.designCreature({ ...brief }, reasons && [...reasons]),
      limits.designTimeoutMs,
    );

    if (result.kind === "timeout") {
      counters.timeouts++;
      break;
    }
    if (result.kind === "error") {
      counters.malformedReplies++;
      rejection = [CALL_FAILED_REASON];
      continue;
    }

    const checked = validateCreature(result.value);
    if (checked.ok) return checked.creature;
    counters.validatorRejections++;
    rejection = checked.reasons;
  }

  return defaultCreature(side);
}

// ---------- Turns ----------

const BASIC_STRIKE_NAME = "Basic Strike";

function otherSide(side: SideId): SideId {
  return side === "a" ? "b" : "a";
}

// What one side is shown before it chooses (SPEC.md section 8). Energy and
// legal moves are the engine's answer for the turn about to be played, never
// the raw state. The view is a copy, so an adapter cannot reach the state.
function buildView(
  state: BattleState,
  side: SideId,
  legal: MoveChoice[],
  recentEvents: BattleEvent[],
): BattleView {
  const self = state[side];
  const opponent = state[otherSide(side)];

  // Each move name once, in the order the opponent first used it.
  const movesUsed: string[] = [];
  for (const move of opponent.movesUsed) {
    const name =
      move === "basic" ? BASIC_STRIKE_NAME : opponent.creature.moves[move].name;
    if (!movesUsed.includes(name)) movesUsed.push(name);
  }

  return structuredClone({
    turn: state.turn + 1,
    self: {
      creature: self.creature,
      hp: self.hp,
      energy: upcomingEnergy(state, side),
    },
    opponent: {
      name: opponent.creature.name,
      element: opponent.creature.element,
      hp: opponent.hp,
      maxHp: opponent.creature.maxHp,
      movesUsed,
    },
    recentEvents,
    legalMoves: legal,
  });
}

// One side's action for the turn about to be played, with its bad-input
// counter kept (SPEC.md section 6, "Bad input").
async function chooseAction(
  adapter: ModelAdapter,
  view: BattleView,
  legal: MoveChoice[],
  counters: MatchCounters,
  limits: MatchLimits,
): Promise<Action> {
  const result = await settle(() => adapter.chooseMove(view), limits.turnTimeoutMs);

  let action: Action;
  if (result.kind === "timeout") action = { move: "basic", source: "timeout" };
  else if (result.kind === "error") action = { move: "basic", source: "malformed" };
  else action = toAction(result.value, legal);

  if (action.source === "timeout") counters.timeouts++;
  else if (action.source === "malformed") counters.malformedReplies++;
  else if (action.source === "illegal") counters.illegalMoves++;
  return action;
}

// ---------- The match ----------

function newCounters(): MatchCounters {
  return {
    validatorRejections: 0,
    illegalMoves: 0,
    malformedReplies: 0,
    timeouts: 0,
  };
}

// How many turns of events a model is shown (SPEC.md section 8).
const RECENT_TURNS = 3;

// playMatch with the two timeouts given by the caller instead of read from
// config. playMatch is this with the config values. It exists so the
// timeout paths can be exercised without waiting a minute.
export async function playMatchWithLimits(
  options: {
    a: ModelAdapter;
    b: ModelAdapter;
    seed: string;
    onEvent?: (event: BattleEvent) => void;
  },
  limits: MatchLimits,
): Promise<MatchRecord> {
  const { seed, onEvent } = options;
  const adapters: Record<SideId, ModelAdapter> = { a: options.a, b: options.b };
  const counters: Record<SideId, MatchCounters> = {
    a: newCounters(),
    b: newCounters(),
  };

  // Steps 1 and 2: the same brief and rulebook to both, at the same time.
  const brief = designBrief();
  const [creatureA, creatureB] = await Promise.all([
    designSide("a", adapters.a, brief, counters.a, limits),
    designSide("b", adapters.b, brief, counters.b, limits),
  ]);

  const start = startMatch(creatureA, creatureB, seed);
  let state = start.state;
  for (const event of start.events) onEvent?.(event);

  const actions: Array<Record<SideId, Action>> = [];
  // The events of each resolved turn. match_start is left out on purpose: it
  // carries the opponent's full design, which a model is not shown.
  const turns: BattleEvent[][] = [];

  // Steps 4 and 5.
  while (!state.finished) {
    const current = state;
    const recent = turns.slice(-RECENT_TURNS).flat();
    const choose = (side: SideId): Promise<Action> => {
      const legal = legalMoves(current, side);
      return chooseAction(
        adapters[side],
        buildView(current, side, legal, recent),
        legal,
        counters[side],
        limits,
      );
    };

    const [actionA, actionB] = await Promise.all([choose("a"), choose("b")]);
    const result = resolveTurn(current, actionA, actionB, seed);

    actions.push({ a: actionA, b: actionB });
    turns.push(result.events);
    state = result.state;
    for (const event of result.events) onEvent?.(event);
  }

  if (state.winner === null) {
    throw new Error("playMatch: the engine finished a match without a winner");
  }

  return {
    seed,
    creatures: { a: creatureA, b: creatureB },
    actions,
    counters,
    winner: state.winner,
  };
}

export function playMatch(options: {
  a: ModelAdapter;
  b: ModelAdapter;
  seed: string;
  onEvent?: (event: BattleEvent) => void;
}): Promise<MatchRecord> {
  return playMatchWithLimits(options, CONFIG_LIMITS);
}
