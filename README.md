# Promptemon

Two AI models each design an original creature under a fixed point budget,
then fight a turn-based battle. Every turn both models see the battle and
pick one move. A deterministic rules engine decides every outcome, and a
browser arena plays the match back with generated pictures of the creatures.

The full rules and contracts are in [SPEC.md](SPEC.md). This file only covers
how to run the project and where things are.

## Quick start

You need a current LTS version of Node and npm.

```sh
npm ci
cp .env.example .env    # then fill in the keys you have
```

Run a match in the terminal with no API keys and no cost:

```sh
npm run match -- dummy-vs-dummy
```

Run the arena in the browser. This needs two terminals:

```sh
npm run serve    # match server, http://localhost:8787
npm run dev      # arena, http://localhost:5173
```

Open http://localhost:5173, pick a matchup and press **Start**. "Play sample
match" plays a recorded match with no server and no keys.

## API keys and cost

`.env` holds three keys. Only the ones a matchup uses are needed.

| Key | Used for |
| --- | --- |
| `ANTHROPIC_API_KEY` | Claude as a battler |
| `GOOGLE_API_KEY` | Gemini as a battler |
| `OPENAI_API_KEY` | GPT as a battler, and every creature picture |

Things that spend money:

- **A real matchup** makes up to three design calls per side and two move
  calls per turn. Each press of Start is a new match.
- **Any match started in the browser**, including the practice match, asks
  for two creature pictures. Without `OPENAI_API_KEY` the arena shows
  silhouettes instead and nothing is spent.
- **Terminal matches** never ask for pictures.

`.env` is ignored by git. Never commit or print it.

## Matchups

| Name | Side a | Side b |
| --- | --- | --- |
| `claude-vs-gemini` | Claude | Gemini |
| `claude-vs-gpt` | Claude | GPT |
| `dummy-vs-dummy` | Dummy adapter | Dummy adapter |

The dummy adapter uses the two default creatures and picks a random legal
move from a seeded generator. Model IDs, thinking settings, matchups and
timeouts all live in `config/models.ts` and nowhere else.

## Commands

| Command | What it does |
| --- | --- |
| `npm run match -- <matchup> [--seed <text>]` | Plays one match in the terminal and saves it to `matches/` |
| `npm run replay -- <record file>` | Replays a saved match through the engine and fails if the winner differs |
| `npm run serve` | Starts the match server the arena connects to |
| `npm run dev` | Starts the arena |
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks types across the repo |
| `npm run sim` | Balance simulator. Not built yet |

A match is fully determined by its seed and the moves chosen, so a saved
record replays to the same event log.

## How a match runs

1. Both models get the same brief and rulebook and each submits a creature.
2. The validator checks each design. A rejected design goes back with the
   reasons, up to twice. After that, or on a timeout, the side is given a
   default creature.
3. Each turn both models are asked for a move at the same time. An illegal
   move, a malformed reply or a timeout becomes a basic strike.
4. The engine resolves the turn and emits events. Nothing else changes the
   battle state.
5. In the browser, the server streams the events and asks for a picture of
   each creature. The arena holds the match until both pictures are ready,
   for at most 30 seconds, then plays it.

## Layout

| Path | Contents |
| --- | --- |
| `SPEC.md` | The build spec. Locked: it takes only essential changes |
| `shared/types.ts` | Shared types, Zod schemas and rule constants |
| `config/models.ts` | Model IDs, settings, matchups, timeouts |
| `src/engine/` | Rules engine. Pure functions, seeded randomness |
| `src/validator/` | Creature validator |
| `src/adapters/` | Dummy adapter and the Claude, Gemini and GPT adapters |
| `src/runner/` | `playMatch`, the terminal scripts and the match server |
| `src/art/` | Creature picture generation, server side |
| `src/arena/` | Browser arena. Tunable numbers are in `src/arena/tuning.ts` |
| `fixtures/` | Default creatures, name blocklist, sample match, silhouettes, art style |
| `tests/` | Vitest tests for the engine, validator and `toAction` |
| `matches/` | Saved match records. Ignored by git |

## Status

Working:

- Engine, validator, runner, match server and all four adapters.
- Real matches for both real matchups, in the terminal and in the browser.
- The plain-view arena: health and energy bars, event log, each creature's
  owning model, generated pictures with the background removed.

Not built or known to be rough:

- **3D arena.** Only the plain view exists.
- **Balance simulator.** `npm run sim` has no entry file yet.
- **`playMatch` has no tests** in `tests/`. It was checked with throwaway
  scripts only.
- **Pictures can keep patches of the background colour** where the creature
  fully encloses them.
- **A dropped server connection** leaves the arena on "Receiving" until Stop
  is pressed. It never starts a second match by itself.
- **Design time varies.** A model that takes longer than 60 seconds to
  design fights with a default creature.

This version is meant to run locally only.

## Working on it

The project is built by several coding agents, each owning its own folders.
Before changing anything, read [SPEC.md](SPEC.md) sections 3 and 12, and
[CLAUDE.md](CLAUDE.md) or [AGENTS.md](AGENTS.md).
