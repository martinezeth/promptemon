// STUB written by the main session so that tests and other modules typecheck
// before the runner exists (SPEC.md section 3, "Stubs"). The engine-builder
// agent replaces every body. The signatures are the contract: do not change
// them.

import type {
  Action,
  BattleEvent,
  MatchRecord,
  ModelAdapter,
  MoveChoice,
} from "../../shared/types.ts";

export function toAction(reply: unknown, legal: MoveChoice[]): Action {
  throw new Error("toAction is not implemented yet");
}

export function playMatch(options: {
  a: ModelAdapter;
  b: ModelAdapter;
  seed: string;
  onEvent?: (event: BattleEvent) => void;
}): Promise<MatchRecord> {
  throw new Error("playMatch is not implemented yet");
}
