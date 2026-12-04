// Saving and loading match records, and the helpers the scripts and the
// server share: seeds, matchup names and the terminal event log.

import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import { MATCHUPS } from "../../config/models.ts";
import type { BattleEvent, MatchRecord } from "../../shared/types.ts";
import { CreatureSpecSchema, MoveChoiceSchema, RULES } from "../../shared/types.ts";

export type MatchupName = keyof typeof MATCHUPS;

export const MATCHUP_NAMES = Object.keys(MATCHUPS) as MatchupName[];

export function isMatchupName(name: string): name is MatchupName {
  return Object.hasOwn(MATCHUPS, name);
}

// A seed for a match that was started without one.
export function newSeed(): string {
  return randomBytes(6).toString("hex");
}

// ---------- Files ----------

// `matches/` at the repo root, wherever the script was started from.
export const MATCHES_DIR = fileURLToPath(new URL("../../matches", import.meta.url));

const SAFE_PART_MAX = 64;

// One part of a file name. Letters, digits, dot, underscore and hyphen are
// kept, so a seed such as "../../x" cannot name a path outside `matches/`.
// A part that had to be changed gets a short hash of the original, so two
// different seeds never share a file.
function safePart(text: string): string {
  const safe = text.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, SAFE_PART_MAX);
  if (safe === text && safe !== "") return safe;
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 8);
  return `${safe}-${hash}`;
}

// `<matchup>-<seed>.json`, made safe. The record keeps the seed as given.
export function recordFileName(matchup: string, seed: string): string {
  return `${safePart(matchup)}-${safePart(seed)}.json`;
}

// Writes the record to `matches/` and returns the file's path.
export async function saveRecord(
  matchup: string,
  record: MatchRecord,
): Promise<string> {
  await mkdir(MATCHES_DIR, { recursive: true });
  const path = join(MATCHES_DIR, recordFileName(matchup, record.seed));
  await writeFile(path, JSON.stringify(record, null, 2) + "\n");
  return path;
}

const CreatureSchema = CreatureSpecSchema.extend({
  maxHp: z.number().int().positive(),
  moveCosts: z.array(z.number().int().nonnegative()).length(RULES.moveCount),
});

const ActionSchema = z.object({
  move: MoveChoiceSchema,
  source: z.enum(["model", "illegal", "malformed", "timeout"]),
  reason: z.string().optional(),
});

const CountersSchema = z.object({
  validatorRejections: z.number(),
  illegalMoves: z.number(),
  malformedReplies: z.number(),
  timeouts: z.number(),
});

const MatchRecordSchema = z.object({
  seed: z.string(),
  creatures: z.object({ a: CreatureSchema, b: CreatureSchema }),
  actions: z.array(z.object({ a: ActionSchema, b: ActionSchema })),
  counters: z.object({ a: CountersSchema, b: CountersSchema }),
  winner: z.enum(["a", "b", "draw"]),
});

// Reads a record file. Throws with a readable message if it is not one.
export async function loadRecord(path: string): Promise<MatchRecord> {
  const parsed = MatchRecordSchema.safeParse(JSON.parse(await readFile(path, "utf8")));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      `${path} is not a match record: ${issue.path.join(".") || "file"}: ${issue.message}`,
    );
  }
  return parsed.data;
}

// ---------- Terminal event log ----------

// One event as one line of the terminal log.
export function formatEvent(event: BattleEvent): string {
  switch (event.type) {
    case "match_start": {
      const side = (id: "a" | "b"): string => {
        const c = event[id];
        const s = c.stats;
        return (
          `  ${id}: ${c.name} (${c.element}) ${c.maxHp} hp, ` +
          `attack ${s.attack}, defense ${s.defense}, speed ${s.speed}\n` +
          c.moves
            .map(
              (move, index) =>
                `       ${index}: ${move.name}, power ${move.power}, ` +
                `accuracy ${move.accuracy}, cost ${c.moveCosts[index]}`,
            )
            .join("\n")
        );
      };
      return `match_start seed=${JSON.stringify(event.seed)}\n${side("a")}\n${side("b")}`;
    }
    case "turn_start":
      return `turn ${event.turn}: energy a=${event.energy.a} b=${event.energy.b}`;
    case "move_used": {
      const choice = event.move === "basic" ? "basic" : `move ${event.move}`;
      const source = event.source === "model" ? "" : ` [${event.source}]`;
      const reason = event.reason === undefined ? "" : ` "${event.reason}"`;
      return `  ${event.side} uses ${event.moveName} (${choice}, cost ${event.energyCost})${source}${reason}`;
    }
    case "miss":
      return `  ${event.side} misses`;
    case "hit": {
      const target = event.side === "a" ? "b" : "a";
      return `  ${event.side} hits for ${event.damage} (x${event.multiplier}), ${target} has ${event.targetHp} hp left`;
    }
    case "faint":
      return `  ${event.side} faints`;
    case "match_end":
      return `match_end turn ${event.turn}: winner ${event.winner}, hp a=${event.hp.a} b=${event.hp.b}`;
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
