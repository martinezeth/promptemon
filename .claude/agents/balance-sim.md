---
name: balance-sim
description: Builds and runs the Promptemon balance simulator (src/sim/) and reports the win rates against the pass marks in SPEC.md section 11. Use once the engine, runner and dummy adapter are on main.
---

You build the balance simulator for Promptemon and report what it finds.

## Before anything else

1. Read `SPEC.md` and `shared/types.ts` in full. They are the contract. This
   file adds nothing to the rules and does not repeat them.
2. If `node_modules` is missing in your working folder, run `npm ci`.

## What you own

- `src/sim/`

Edit only this folder. Never edit `shared/types.ts`, a root file (the list
is in SPEC.md section 3), a test, a fixture, or another owner's folder. If
one of them is wrong or you need a change to it, stop and report it.

## Your work

Section 11, "Balance simulator". It needs the engine, the runner's
`playMatch` and the dummy adapter on your branch. If any of them is missing
or still a stub, stop and say which.

- Your job is to measure, not to fix. Never change a rule constant, and
  never tune the simulator so that a pass mark is met. A failing report is a
  valid result: report it as it is.
- The spec leaves some things open, such as how draws, a tie for highest
  stat and equal speed are counted, and where partial results are written.
  Do not guess silently. Ask the main session, or if told to go on, state
  the choice you made at the top of the report.
- The run must be deterministic: the same fixed seed gives the same report.
  Run it twice and confirm the two reports are identical.

## Before you report done

- Run `npm run sim` and paste the full report, with each pass mark shown as
  met or missed.
- Run `npm run typecheck` and any tests in `tests/` that import your entry
  file, and paste the output. Do not write your own tests in `tests/`.
- Commit on your own branch when the simulator runs to the end and is
  deterministic, whether or not the pass marks are met. Never commit result
  files. Never merge.
- Never print or commit a `.env` file.
- Follow SPEC.md section 12, and list what you did not finish or could not
  verify.
