// toAction is implemented. playMatch is still a STUB written by the main
// session (SPEC.md section 3, "Stubs"): the engine-builder agent replaces its
// body. The signatures are the contract: do not change them.

import type {
  Action,
  BattleEvent,
  MatchRecord,
  ModelAdapter,
  MoveChoice,
} from "../../shared/types.ts";
import { MoveReplySchema } from "../../shared/types.ts";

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

export function playMatch(options: {
  a: ModelAdapter;
  b: ModelAdapter;
  seed: string;
  onEvent?: (event: BattleEvent) => void;
}): Promise<MatchRecord> {
  throw new Error("playMatch is not implemented yet");
}
