// npm run replay -- <record file>
//
// Runs the engine again from a saved record's seed, creatures and actions,
// calling no adapter, and exits with an error if the winner differs from the
// one in the record (SPEC.md section 9).

import type { BattleEvent } from "../../shared/types.ts";
import { resolveTurn, startMatch } from "../engine/index.ts";
import { errorMessage, formatEvent, loadRecord } from "./record.ts";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const [file, ...extra] = process.argv.slice(2);
if (file === undefined || extra.length > 0) {
  fail("Usage: npm run replay -- <record file>");
}

try {
  const record = await loadRecord(file);
  const print = (events: BattleEvent[]): void => {
    for (const event of events) console.log(formatEvent(event));
  };

  const start = startMatch(record.creatures.a, record.creatures.b, record.seed);
  let state = start.state;
  print(start.events);

  // resolveTurn throws if the record has a turn after the match ended or an
  // action its creature cannot afford: both mean the record is not a match.
  for (const actions of record.actions) {
    const result = resolveTurn(state, actions.a, actions.b, record.seed);
    state = result.state;
    print(result.events);
  }

  if (!state.finished) {
    fail(
      `Replay failed: the record has ${record.actions.length} turns of actions and the match is not over after them.`,
    );
  }
  if (state.winner !== record.winner) {
    fail(
      `Replay failed: the replayed winner is ${state.winner}, and the record says ${record.winner}.`,
    );
  }
  console.log(`replay ok: winner ${state.winner}, the same as the record`);
} catch (error) {
  fail(`Replay failed: ${errorMessage(error)}`);
}
