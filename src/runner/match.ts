// npm run match -- <matchup> [--seed <text>]
//
// Plays one match in the terminal, prints the event log and saves the match
// record (SPEC.md section 9). Requests no art.

import { MATCHUPS } from "../../config/models.ts";
import type { ModelAdapter, SideId } from "../../shared/types.ts";
import { createAdapter } from "../adapters/index.ts";
import { playMatch } from "./index.ts";
import {
  errorMessage,
  formatEvent,
  isMatchupName,
  MATCHUP_NAMES,
  newSeed,
  saveRecord,
} from "./record.ts";

const USAGE =
  "Usage: npm run match -- <matchup> [--seed <text>]\n" +
  `Matchups: ${MATCHUP_NAMES.join(", ")}`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function parseArgs(args: string[]): { matchup: string; seed: string | undefined } {
  let matchup: string | undefined;
  let seed: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--seed") {
      const value = args[++i];
      if (value === undefined) fail(`--seed needs a value.\n${USAGE}`);
      seed = value;
    } else if (arg.startsWith("--seed=")) {
      seed = arg.slice("--seed=".length);
    } else if (arg.startsWith("--")) {
      fail(`Unknown option ${arg}.\n${USAGE}`);
    } else if (matchup === undefined) {
      matchup = arg;
    } else {
      fail(`Unexpected argument ${arg}.\n${USAGE}`);
    }
  }

  if (matchup === undefined) fail(USAGE);
  return { matchup, seed };
}

const args = parseArgs(process.argv.slice(2));
if (!isMatchupName(args.matchup)) {
  fail(`Unknown matchup "${args.matchup}".\n${USAGE}`);
}
const matchup = args.matchup;
const seed = args.seed ?? newSeed();

// Each side gets its own adapter seed (SPEC.md section 8).
const adapters = {} as Record<SideId, ModelAdapter>;
for (const side of ["a", "b"] as const) {
  const id = MATCHUPS[matchup][side];
  try {
    adapters[side] = createAdapter(id, `${seed}:${side}`);
  } catch (error) {
    fail(
      `Cannot play ${matchup}: the "${id}" adapter for side ${side} could not be created ` +
        `(${errorMessage(error)}). No match was started and no model was called.`,
    );
  }
}

console.log(`matchup ${matchup}, seed ${JSON.stringify(seed)}`);

try {
  const record = await playMatch({
    ...adapters,
    seed,
    onEvent: (event) => console.log(formatEvent(event)),
  });

  for (const side of ["a", "b"] as const) {
    const c = record.counters[side];
    console.log(
      `counters ${side}: validator rejections ${c.validatorRejections}, illegal moves ${c.illegalMoves}, ` +
        `malformed replies ${c.malformedReplies}, timeouts ${c.timeouts}`,
    );
  }
  console.log(`saved ${await saveRecord(matchup, record)}`);
} catch (error) {
  fail(`The match failed: ${errorMessage(error)}`);
}

// A model call that timed out may still be pending, and nothing can cancel
// it. The match is over, so do not wait for it.
process.exit(0);
