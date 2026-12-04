// What the page shows, built only from the events it has been given.
//
// The arena never computes an outcome (SPEC.md section 10). Hit points come
// from `hit.targetHp` and `match_end.hp`, energy from `turn_start.energy`,
// the winner from `match_end.winner`. The one piece of bookkeeping here is
// taking `move_used.energyCost` off the energy bar, so the bar does not lag
// until the next `turn_start`. Nothing here rolls, compares or decides.

import type { BattleEvent, Creature, SideId } from "../../shared/types.ts";

export interface SideView {
  creature: Creature;
  hp: number;
  // null until the first turn_start: match_start carries no energy.
  energy: number | null;
  fainted: boolean;
}

export interface LogLine {
  id: number;
  turn: number | null;
  kind: BattleEvent["type"];
  side: SideId | null;
  text: string;
  detail?: string;
  // The reason the side's owner gave for a move, when it gave one.
  reason?: string;
}

export interface ArenaView {
  a: SideView | null;
  b: SideView | null;
  turn: number | null;
  seed: string | null;
  winner: SideId | "draw" | null;
  log: LogLine[];
}

export const EMPTY_VIEW: ArenaView = {
  a: null,
  b: null,
  turn: null,
  seed: null,
  winner: null,
  log: [],
};

const other = (side: SideId): SideId => (side === "a" ? "b" : "a");

const SOURCE_NOTE = {
  model: null,
  illegal: "Illegal move, replaced by the basic strike.",
  malformed: "Malformed reply, replaced by the basic strike.",
  timeout: "Timed out, replaced by the basic strike.",
} as const;

function nameOf(view: ArenaView, side: SideId): string {
  return view[side]?.creature.name ?? `Side ${side}`;
}

function withSide(
  view: ArenaView,
  side: SideId,
  change: (current: SideView) => SideView,
): Pick<ArenaView, SideId> {
  const current = view[side];
  const next = current ? change(current) : current;
  return side === "a" ? { a: next, b: view.b } : { a: view.a, b: next };
}

function line(
  view: ArenaView,
  event: BattleEvent,
  side: SideId | null,
  text: string,
  detail?: string,
  reason?: string,
): LogLine[] {
  const turn = event.type === "match_start" ? null : event.turn;
  return [
    ...view.log,
    { id: view.log.length, turn, kind: event.type, side, text, detail, reason },
  ];
}

export function applyEvent(view: ArenaView, event: BattleEvent): ArenaView {
  switch (event.type) {
    case "match_start": {
      const start = (creature: Creature): SideView => ({
        creature,
        hp: creature.maxHp,
        energy: null,
        fainted: false,
      });
      const next: ArenaView = {
        ...EMPTY_VIEW,
        a: start(event.a),
        b: start(event.b),
        seed: event.seed,
      };
      return {
        ...next,
        log: line(
          next,
          event,
          null,
          `${event.a.name} (${event.a.element}) against ${event.b.name} (${event.b.element}).`,
          `Seed ${event.seed}`,
        ),
      };
    }
    case "turn_start":
      return {
        ...view,
        a: view.a ? { ...view.a, energy: event.energy.a } : view.a,
        b: view.b ? { ...view.b, energy: event.energy.b } : view.b,
        turn: event.turn,
        log: line(view, event, null, `Turn ${event.turn} begins.`),
      };
    case "move_used": {
      const note = SOURCE_NOTE[event.source];
      const cost =
        event.energyCost > 0 ? ` for ${event.energyCost} energy` : "";
      return {
        ...view,
        ...withSide(view, event.side, (s) => ({
          ...s,
          energy:
            s.energy === null
              ? null
              : Math.max(0, s.energy - event.energyCost),
        })),
        log: line(
          view,
          event,
          event.side,
          `${nameOf(view, event.side)} uses ${event.moveName}${cost}.`,
          note ?? undefined,
          note === null ? event.reason : undefined,
        ),
      };
    }
    case "miss":
      return {
        ...view,
        log: line(
          view,
          event,
          event.side,
          `${nameOf(view, event.side)} misses.`,
        ),
      };
    case "hit": {
      const target = other(event.side);
      const effect =
        event.multiplier > 1
          ? " It is strong against the target."
          : event.multiplier < 1
            ? " It is weak against the target."
            : "";
      return {
        ...view,
        ...withSide(view, target, (s) => ({ ...s, hp: event.targetHp })),
        log: line(
          view,
          event,
          event.side,
          `${nameOf(view, event.side)} hits ${nameOf(view, target)} for ${event.damage}.${effect}`,
          `x${event.multiplier}, ${nameOf(view, target)} is left on ${event.targetHp}`,
        ),
      };
    }
    case "faint":
      return {
        ...view,
        ...withSide(view, event.side, (s) => ({ ...s, fainted: true })),
        log: line(
          view,
          event,
          event.side,
          `${nameOf(view, event.side)} faints.`,
        ),
      };
    case "match_end": {
      const result =
        event.winner === "draw"
          ? "The match is a draw."
          : `${nameOf(view, event.winner)} wins.`;
      return {
        ...view,
        a: view.a ? { ...view.a, hp: event.hp.a } : view.a,
        b: view.b ? { ...view.b, hp: event.hp.b } : view.b,
        winner: event.winner,
        log: line(
          view,
          event,
          null,
          result,
          `Final hit points: ${nameOf(view, "a")} ${event.hp.a}, ${nameOf(view, "b")} ${event.hp.b}`,
        ),
      };
    }
  }
}
