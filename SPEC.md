# Promptemon: build spec

**Locked on 2026-12-03.** This file changes only when a change is essential:
something in it is wrong, contradicts `shared/types.ts`, or blocks the build.
Only the main session edits it, and only with the project owner's approval.
A gap that one owner can settle inside its own folder is reported, not
written in here.

This file is the single source of truth for every coding agent. Read it and
`shared/types.ts` before writing anything. If something here is ambiguous,
stop and say so instead of guessing.

## 1. What we are building

Two AI models each design an original creature under a fixed point budget,
then fight a turn-based battle. Each turn, both models see the battle state
and choose one move. A deterministic rules engine decides every outcome. A
browser arena plays the match back.

Creatures must be original. No names or designs from existing franchises.

## 2. Stack (fixed, do not substitute)

If a choice here blocks your work, stop and say what the problem is and what
you would use instead. Do not swap anything on your own.

- TypeScript throughout, current LTS Node, npm, ES modules
- Scripts run with tsx. Nothing is compiled to disk
- Front end: Vite, React, React Three Fiber with drei
- Server: Node with Hono, events streamed to the browser as server-sent events
- Schemas: Zod
- Tests: Vitest
- Randomness: seedrandom
- Model access: each provider's official SDK behind the adapter interface

## 3. Folders and ownership

| Folder | Contents | Owner |
| --- | --- | --- |
| `shared/types.ts` | All shared types and Zod schemas | Nobody edits. Report problems |
| `src/engine/` | Rules engine | engine-builder agent |
| `src/runner/` | Match runner and server | engine-builder agent |
| `src/adapters/` | Dummy adapter and real model adapters | Codex |
| `src/validator/` | Creature validator | Codex |
| `src/arena/` | Plain view, 3D arena, browser half of the art pipeline | arena-builder agent |
| `src/art/` | Server half of the art pipeline (section 10) | arena-builder agent |
| `src/sim/` | Balance simulator | balance-sim subagent |
| `tests/` | All tests | test-writer subagent |
| `fixtures/sample-events.json`, `fixtures/silhouettes/`, `fixtures/art-style-suffix.txt` | See below | arena-builder agent creates these |
| `fixtures/default-creatures.json`, `fixtures/name-blocklist.json` | See below | Codex creates these |
| `config/models.ts` | Model IDs, settings, matchups | Codex creates this first |
| `package.json`, lockfile, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.gitignore`, `CLAUDE.md`, `AGENTS.md`, `.claude/agents/` | Root files | Main session only |

The agents named in the Owner column are defined in `.claude/agents/`. Each
works on its own branch in its own worktree. Codex is a separate tool working
on the `codex` branch in its own worktree, so neither tool writes over the
other's work. No fixture exists yet, and the only source files are the stubs
described below.

Edit only your own folders. Each file in `fixtures/` belongs to the owner
named above, and nobody else edits it.

**Root files.** All of them exist. `vite.config.ts` sets the arena's root to
`src/arena`, lets it import from `shared/` and `fixtures/`, and passes `/api`
through to port 8787. `vitest.config.ts` runs `tests/**/*.test.ts` in Node.
The npm scripts in section 9 are defined and point at the entry files in the
next table, which are not written yet, so each script fails until its owner
writes that file. `match` and `serve` load `.env` when it exists. A worktree
has no `.env`, which is fine for `dummy-vs-dummy`. If you need a new
dependency, a new script or a config change, stop and ask. Do not edit a root
file on your branch.

**Entry files.** Every module is imported through its entry file, with these
exact export names. Tests are written against these names.

| File | Exports | Owner |
| --- | --- | --- |
| `src/engine/index.ts` | `resolveTurn`, `startMatch`, `deriveCreature`, `computeDamage`, `upcomingEnergy`, `legalMoves` (section 7) | engine-builder |
| `src/validator/index.ts` | `validateCreature` (section 5) | Codex |
| `src/adapters/index.ts` | `createAdapter` (section 8) | Codex |
| `config/models.ts` | `MODELS`, `MATCHUPS`, `TURN_TIMEOUT_MS`, `DESIGN_TIMEOUT_MS` (section 8) | Codex |
| `src/art/index.ts` | `requestArt` (section 10) | arena-builder |
| `src/runner/index.ts` | `playMatch`, `toAction` (section 9) | engine-builder |
| `src/runner/match.ts`, `replay.ts`, `serve.ts` | Scripts for `npm run match`, `replay`, `serve` | engine-builder |
| `src/sim/index.ts` | Script for `npm run sim` | balance-sim |
| `src/arena/index.html` | Page for `npm run dev` | arena-builder |

**Stubs.** So that tests and `npm run typecheck` work from the first day,
every entry file with TypeScript exports starts on `main` as a typed stub:
the exact signatures, with bodies that throw "not implemented"
(`requestArt` returns `null`). The main session has written the stubs for
`src/engine/index.ts`, `src/runner/index.ts` and `src/art/index.ts`. Codex
writes the stubs for `src/validator/index.ts`, `src/adapters/index.ts` and
`config/models.ts` as its first commit, and the main session merges that
commit before anything else of Codex's. An owner replaces a stub's bodies and
never changes its signatures.

**Fixture files.**

| File | Contents |
| --- | --- |
| `fixtures/default-creatures.json` | Array of two legal `CreatureSpec` objects. Side a is given the first, side b the second |
| `fixtures/name-blocklist.json` | Array of lower-case strings, at least one |
| `fixtures/sample-events.json` | `BattleEvent[]` for one complete match, `match_start` to `match_end` |
| `fixtures/silhouettes/` | One or more neutral SVG silhouettes, tinted by element in the browser |
| `fixtures/art-style-suffix.txt` | The fixed style suffix, plain text |

**Order of work.** The main session merges branches into `main`. Nobody else
merges.

1. Start together: engine, tests, plain view (against
   `fixtures/sample-events.json`), and Codex's config, fixtures, validator
   and dummy adapter. Merges into `main` happen in this order, and every
   branch picks up `main` after each one:
   1. Codex's stubs.
   2. The tests, written but not run, so every builder can run the tests for
      its own module.
   3. The engine's `deriveCreature`, on its own, because the validator needs
      it.
   4. Everything else as it passes its tests.
2. Once the engine, validator and dummy adapter are on `main`: the runner.
   This is the first checkpoint, `dummy-vs-dummy` in the terminal.
3. Once the runner is on `main` and the checkpoint has passed: the balance
   simulator. It plays its battles through `playMatch`, so it cannot run
   before then.
4. Also after the checkpoint, alongside the simulator: real adapters, the 3D
   arena and the art pipeline.

## 4. Creature rules

A creature has a name, a one-paragraph description, one element, four stats
and exactly four moves.

**Stats.** `hp`, `attack`, `defense`, `speed`. Integers. Each between 10 and
45 inclusive. The four must total exactly 100.

**Elements.** `ember`, `water`, `plant`. Water beats ember, ember beats
plant, plant beats water.

**Moves.** Each move has a name, `power` (integer 20 to 100) and `accuracy`
(0.5 to 1.0, with at most two decimal places). A move uses its creature's
element.

**Move budget.** The sum over the four moves of `power * accuracy` must be
200 or less.

**Derived values, computed by the engine, never supplied by a model:**

- Maximum hit points = `50 + 4 * hp`
- Energy cost of a move = `ceil(power * accuracy / 15)`

**Whole-number arithmetic.** Fractions such as `0.57 * 100` do not come out
exact in JavaScript, so the budget and the energy cost are never computed
from `accuracy` directly. Every module that needs them uses
`pct = Math.round(accuracy * 100)`, a whole number from 50 to 100:

- Budget: the sum of `power * pct` over the four moves must be 20000 or less
- Energy cost: `Math.ceil((power * pct) / 1500)`
- Two decimal places: `Math.abs(accuracy * 100 - pct) < 1e-9`

The accuracy check in battle (section 6) still compares the draw with
`accuracy` itself.

## 5. Validator

`validateCreature(input: unknown)` returns either `{ ok: true, creature }` or
`{ ok: false, reasons: string[] }`. It must reject, each with a specific
reason:

- Data that does not match the schema
- Stats outside 10 to 45, non-integer stats, or stats not totalling 100
- A number of moves other than four
- Power or accuracy outside their ranges
- An accuracy with more than two decimal places
- A move budget above 200
- An unknown element
- A franchise name from `fixtures/name-blocklist.json`. Lower-case the
  creature name and strip everything but letters and digits: reject if the
  result contains a blocklist entry. Also reject if the description contains
  an entry as a whole word, ignoring case

**Reason format.** Every reason is `<code>: <text>`. The text is free and
written for the model that has to fix its design. The code is one of these,
and tests check the code only:

| Code | Raised when |
| --- | --- |
| `schema` | The data does not parse with `CreatureSpecSchema`. This covers a stat out of range or not an integer, a number of moves other than four, power or accuracy out of range, and an unknown element. The text names the field. No other check runs |
| `stat_total` | The four stats do not total 100 |
| `accuracy_precision` | An accuracy has more than two decimal places |
| `move_budget` | The move budget is above 200 |
| `blocked_name` | The name or the description matches the blocklist |

When the data parses, every other check runs and every failure is reported,
one reason each.

An accepted creature is returned as a `Creature`, built by calling the
engine's `deriveCreature`. The validator does not compute derived values
itself.

A rejected creature goes back to the model with the reasons. After two failed
resubmissions the runner substitutes a default creature from `fixtures/`.

## 6. Battle rules

**Energy.** Each creature starts with 5 energy, holds at most 10, and gains 3
at the start of each turn after the first.

**Basic strike.** Always legal. Power 20, accuracy 1.0, energy cost 0, no
element (multiplier 1.0). Its `moveName` in events is `"Basic Strike"`.

**Legal move.** A move the creature can afford with its current energy, or
the basic strike.

**Turn order.** Both actions are chosen before either resolves. The creature
with higher speed acts first. Equal speed is settled by one seeded coin flip
per turn. If the first action makes the opponent faint, the second action
does not happen: that side spends no energy, has no event, takes no random
draw and gets no entry in `movesUsed`.

**Resolving an action.**

1. Deduct the energy cost.
2. Accuracy check: draw one seeded number in [0, 1). The move hits if the
   number is less than `accuracy`.
3. On a hit, draw a damage roll uniformly in [0.85, 1.0] and compute:

   `damage = floor(0.4 * power * (attack / defense) * multiplier * roll)`

   with a minimum of 1. `attack` is the attacker's, `defense` the defender's.
4. Multiplier: 1.5 if the move's element beats the defender's, 0.67 if the
   defender's beats the move's, otherwise 1.0.
5. Subtract damage from hit points, never below 0. The `hit` event carries
   the full computed damage even when fewer hit points were left, and
   `targetHp` is then 0.

**Bad input.** An illegal move, a malformed reply or a timeout becomes a
basic strike. The runner records which kind it was, and counts each kind per
side in the four counters of `MatchCounters`. A design call that times out
counts as a timeout.

**End.** The match ends when a creature reaches 0 hit points. If turn 20
completes with both standing, the higher remaining percentage of hit points
wins. Equal percentages are a draw. Percentages are compared in whole
numbers, `a.hp * b.maxHp` against `b.hp * a.maxHp`, never by dividing.

**Hand-calculated damage cases (roll fixed for the test):**

| Power | Attack | Defense | Multiplier | Roll | Damage |
| --- | --- | --- | --- | --- | --- |
| 60 | 30 | 30 | 1.0 | 1.0 | 24 |
| 80 | 40 | 20 | 1.5 | 0.85 | 81 |
| 20 | 10 | 45 | 0.67 | 0.85 | 1 |

## 7. Engine contract

```ts
resolveTurn(state: BattleState, actionA: Action, actionB: Action, seed: string)
  : { state: BattleState; events: BattleEvent[] }
```

- Pure function. No network, clock, or global state.
- All randomness comes from a generator created from `seed` and the turn
  number. The same inputs always give the same output.
- Only the engine changes battle state.
- It throws if the match is already finished, or if an action names a move
  the creature cannot afford. Both actions are checked before either
  resolves, so it throws even if that action would have been skipped by a
  faint. The runner turns illegal moves into basic strikes before calling it.

**Other exports of `src/engine/index.ts`.** All pure.

```ts
deriveCreature(spec: CreatureSpec): Creature
startMatch(a: Creature, b: Creature, seed: string): TurnResult
computeDamage(power: number, attack: number, defense: number,
              multiplier: number, roll: number): number
upcomingEnergy(state: BattleState, side: SideId): number
legalMoves(state: BattleState, side: SideId): MoveChoice[]
```

- `deriveCreature` adds maximum hit points and move costs (section 4).
- `startMatch` returns the state before the first turn (`turn` 0, full hit
  points, 5 energy) and the single event `match_start`.
- `computeDamage` is step 3 of section 6 including the minimum of 1. The
  hand-calculated cases are tested through it.
- `legalMoves` returns the affordable move indices in ascending order, then
  `"basic"` last.
- `resolveTurn` emits `match_end` in the events of the turn that ends the
  match.

**Energy timing.** `BattleState` holds energy as it stood at the end of the
last resolved turn. `resolveTurn` adds the 3 energy itself at the start of
every turn after the first, then emits `turn_start` with the new values.
`upcomingEnergy` and `legalMoves` answer for the turn about to be played,
with that gain already counted. The runner builds each `BattleView` from
them, never from the raw state.

**Random draws.** The generator for a turn is `seedrandom(seed + ":" + turn)`,
where `turn` is the number of the turn being resolved, starting at 1. Draws
are taken in this order and no other:

1. One draw for turn order, every turn, even when speeds differ. With equal
   speed, side a acts first if the draw is below 0.5.
2. For the first action: one accuracy draw, including for a basic strike.
   Then, only on a hit, one draw `u` for the damage roll, `0.85 + 0.15 * u`.
3. The same for the second action, if it happens.

**Events**, in the order they happen: `match_start`, `turn_start`,
`move_used`, `miss`, `hit` (with damage and multiplier), `faint`, `match_end`
(with winner or draw). Exact shapes are in `shared/types.ts`.

A replay is the seed plus the list of actions. Replaying must reproduce the
same event log.

## 8. Adapter contract

```ts
interface ModelAdapter {
  id: string // "claude" | "gemini" | "gpt" | "dummy"
  designCreature(brief: DesignBrief, rejection?: string[]): Promise<unknown>
  chooseMove(view: BattleView): Promise<MoveReply> // { move: number | "basic"; reason: string }
}
```

- Real adapters return data that parses with the shared schema, or throw.
  Never return free text.
- `reason` is one sentence, 200 characters at most.
- The dummy adapter returns a default creature and a random legal move drawn
  from a seeded generator. It makes no network calls.
- Which model plays each side is set in config. Supported: Claude, Gemini,
  GPT, dummy.
- Every real adapter uses its provider's structured-output or tool-call
  feature with the shared schema, for both design and turn calls. Asking for
  JSON in the prompt alone is not enough.
- Design calls use the highest thinking setting that finishes in under 45
  seconds, taken from config. Turn calls use the fastest setting. For Gemini
  4 Neon, set the thinking level explicitly on every call.
- The turn timeout comes from config. Value: 14 seconds.
- The design timeout is 60 seconds for each design call, so a side has at
  most three calls. On timeout the runner substitutes a default creature at
  once, the same as after two failed resubmissions.
- Adapters are made with
  `createAdapter(id: "claude" | "gemini" | "gpt" | "dummy", seed: string)`.
  Real adapters ignore the seed. The runner gives each side its own seed,
  the match seed followed by `:a` or `:b`, so two dummy adapters do not make
  identical choices. API keys come from the environment
  variables named in `.env.example`.

**Model config.** Codex creates `config/models.ts` first, from the table
below. Nothing in the repo is prepared except this spec, `shared/types.ts`,
installed dependencies, the root files and stubs of section 3,
`.env.example` and `.cursorignore`. `config/models.ts` is the only place
model IDs and thinking settings appear. Adapters read from it and never
hard-code a model name. Pinned IDs:

| Role | Model ID | Design setting | Turn setting |
| --- | --- | --- | --- |
| Claude battler | `claude-opus-5-5` | high | low |
| Gemini battler | `gemini-4-neon` | medium | low |
| GPT battler | `gpt-6.2-astra` | xhigh | low |
| Creature art | `gpt-image-2.6-sunburst` | n/a | n/a |

Starting settings, chosen by judgement. They change only when real matches
show a problem in the per-side counters (timeouts, malformed replies,
validator rejections), and this file is updated first.

`config/models.ts` exports `MODELS` (the table above), `MATCHUPS` (keyed by
the names below, each naming the adapter for side a and side b),
`TURN_TIMEOUT_MS` and `DESIGN_TIMEOUT_MS`.

The file also lists named matchups, so a match is started by name:

- `claude-vs-gemini`: `claude-opus-5-5` against `gemini-4-neon`
- `claude-vs-gpt`: `claude-opus-5-5` against `gpt-6.2-astra`
- `dummy-vs-dummy`: no API calls, for tests and the first checkpoint

**What a model sees each turn (`BattleView`):** its own creature in full with
current hit points, energy and each move's cost; the opponent's name,
element, hit points and moves used so far; events from the last three turns;
the list of legal moves.

## 9. Match runner

1. Send both adapters the same brief and rulebook.
2. Validate each design. Resubmit with reasons up to twice, then substitute.
3. Request art for each creature by calling `requestArt` (section 10).
   Never wait on art to start.
4. Each turn, request both moves at the same time, with a timeout taken from
   config.
5. Call `resolveTurn`, stream the events, repeat until `match_end`.
6. Keep counters per side: validator rejections, illegal moves, malformed
   replies, timeouts.
7. Save a `MatchRecord`, including the winner, to
   `matches/<matchup>-<seed>.json` so the match can be replayed. The folder
   is ignored by git.

A terminal mode prints the event log with no browser. It requests no art.

**Exports of `src/runner/index.ts`.** The scripts, the server and the
simulator all play matches through these, and the tests import them.

```ts
toAction(reply: unknown, legal: MoveChoice[]): Action
playMatch(options: {
  a: ModelAdapter
  b: ModelAdapter
  seed: string
  onEvent?: (event: BattleEvent) => void
}): Promise<MatchRecord>
```

- `toAction` turns one model reply into an `Action`. A reply that does not
  parse with `MoveReplySchema` becomes a basic strike with source
  `malformed`. A move not in `legal` becomes a basic strike with source
  `illegal`. Anything else keeps its move, with source `model`. It is pure.
- `playMatch` does steps 1, 2 and 4 to 6 above and returns the record. It
  turns a timed-out turn into a basic strike with source `timeout`. It does
  not request art or write files: the scripts and the server do that.

**Replay.** `npm run replay` runs the engine again from the record's seed,
creatures and actions, calls no adapter, and exits with an error if the
winner differs from the one in the record.

**Server.** `npm run serve` listens on port 8787. The arena's dev server
passes `/api` requests through to it.

| Route | Reply |
| --- | --- |
| `GET /api/matchups` | JSON array of matchup names |
| `GET /api/match/:matchup/events?seed=<text>` | Starts a match and streams it as server-sent events. `seed` is optional |
| `GET /api/art/:id` | The image bytes for one creature, background not yet removed |

The stream carries two kinds of message. `event: battle` has one
`BattleEvent` as JSON. `event: art` has one `ArtReady` as JSON, sent once per
side whenever that side's art finishes or fails. Art messages are not part of
the battle event log. While designs are being made the server sends a comment
line every 10 seconds to keep the connection open. The stream closes after
`match_end` and both art messages have been sent.

**Commands.** These npm scripts must exist with exactly these names:

| Command | What it does | Owner |
| --- | --- | --- |
| `npm run match -- <matchup>` | Plays one match in the terminal and saves the match record. Accepts `--seed <text>` | Runner |
| `npm run replay -- <record file>` | Replays a saved match and confirms the same winner | Runner |
| `npm run serve` | Starts the match server the browser connects to | Runner |
| `npm run dev` | Starts the browser arena | Arena |
| `npm test` | Runs all Vitest tests | Test writer |
| `npm run sim` | Runs the balance simulator and prints the report | Balance sim |
| `npm run typecheck` | Checks types across the repo, writing no files | Main session |

Commit your work on your own branch whenever a stage passes its tests.

## 10. Arena

The arena plays back events and nothing else. It never computes an outcome.

**Plain view, built first.** Two health bars, two energy bars and the event
log as ordinary page elements. Build it against `fixtures/sample-events`
until the runner exists.

**3D arena, built second.** Start with the stage: a circular platform, a
gradient sky, fog, two lights, an orbiting camera and two anchor points. Each creature is a flat
panel that always faces the camera, at one of the two anchor points, with an
idle bob. One animation per event type: lunge on `move_used`, coloured
particle burst and shake on `hit`, floating damage number, a whiff on `miss`,
fade on `faint`. An overlay shows health, energy, the turn log and each
model's reason.

**Art pipeline.**

The image API key must never reach the browser, so the pipeline has two
halves. Steps 1 and 2 run on the server in `src/art/`. Steps 3 and 4 run in
the browser in `src/arena/`.

```ts
requestArt(creature: Creature): Promise<{ mime: string; bytes: Uint8Array } | null>
```

`requestArt` never throws. It returns `null` on any failure, and the runner
then sends `ArtReady` with `url: null`. The image model ID comes from
`config/models.ts`.

1. Build the prompt: creature description plus the fixed style suffix from
   `fixtures/art-style-suffix.txt`, on a plain single-colour background,
   avoiding that colour in the creature.
2. Call the image API.
3. In the browser, on a canvas, remove the background colour, but only pixels
   connected to the image border and within a tolerance.
4. On any failure, including `url: null`, use a silhouette from
   `fixtures/silhouettes/` tinted by element.

## 11. Verification

**Tests (`tests/`), written from this file and `shared/types.ts` only.**
They import modules through the entry files in section 3 and never read the
code under `src/`:

- Validator: every rejection in section 5, checked by reason code and never
  by reason text, and legal samples that pass, including one whose budget is
  exactly 200. Blocklist cases are built from the first entry of
  `fixtures/name-blocklist.json`, which the tests may read
- Determinism: the same seed and actions give an identical event log twice
- Invariants: hit points between 0 and maximum, energy between 0 and 10, no
  match longer than 20 turns
- The three damage cases in section 6, through `computeDamage`
- Turn order, including the equal-speed case: the same seed always gives the
  same order, and across many seeds each side goes first some of the time
- Bad input becomes a basic strike, through the runner's `toAction`

**Balance simulator (`src/sim/`).** One deterministic script with a fixed
seed. Generate random legal creatures, play 10,000 battles using the dummy
adapter's move policy, and write partial results to a file every 1,000
battles. Report win rate by highest stat, by element, and for the faster
creature. Pass marks:

- No highest-stat group above 60%
- No element above 55%
- The faster creature below 58%

How the simulator plays and counts:

- `playMatch` gets its creatures from the adapters, so the simulator wraps
  the dummy adapter: the wrapper's `designCreature` returns the generated
  creature and its `chooseMove` is the dummy adapter's.
- A win rate is wins divided by appearances. A creature appears once in each
  battle it fights, so a battle between two creatures of the same group
  counts as two appearances and at most one win. A draw is an appearance and
  not a win.
- A creature whose highest stat is tied between two or more stats is left
  out of the highest-stat report.
- A battle between creatures of equal speed is left out of the
  faster-creature report.
- The report states how many battles were draws and how many were left out
  of each breakdown.
- Partial results go to `matches/sim-partial.json`, which git ignores.

Rule constants in this file are starting values. They change only on a
failing balance report, and this file is updated first.

## 12. Rules for every agent

- Run your module's tests before reporting done, and paste the output. They
  are the files in `tests/` that import your entry file, and they reach your
  branch from `main`. Only the test writer adds or changes a test.
- Report what you did not finish or could not verify.
- Never edit a test to make it pass.
- The test writer starts before the code exists, so its tests fail against
  the stubs at first. It writes one test file per entry file, confirms they
  typecheck, and reports them as written but not run. The main session
  merges them at once. The test writer runs them again once the main session
  has merged the code they import. When a test and the code
  disagree, the main session decides which is wrong, and a test changes only
  on that decision.
- Never change `shared/types.ts`. If a type is wrong, stop and say so.
