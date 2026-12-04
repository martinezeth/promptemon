// Which model owns each side of a match.
//
// Battle events carry no model information, so this comes from the matchup
// the user started, looked up in config/models.ts. That file is the only
// place a model ID or a matchup is written down: nothing here retypes one.

import { MATCHUPS, MODELS } from "../../config/models.ts";
import type { SideId } from "../../shared/types.ts";

export interface Owner {
  kind: "model" | "dummy" | "sample" | "unknown";
  // The owner in plain words, such as "Claude".
  name: string;
  // The exact model ID, or null when no model is involved or it is unknown.
  // Shown as a tooltip, never as the visible text.
  modelId: string | null;
  // The line shown beside the creature and in the picker: the model's name
  // set as a title, such as "Claude Opus 5.5".
  label: string;
}

export type Owners = Record<SideId, Owner>;

const SEPARATOR = " · ";

export const UNKNOWN_OWNER: Owner = {
  kind: "unknown",
  name: "unknown model",
  modelId: null,
  label: "unknown model",
};

const DUMMY: Owner = {
  kind: "dummy",
  name: "Dummy adapter",
  modelId: null,
  label: `Dummy adapter${SEPARATOR}no model`,
};

const SAMPLE: Owner = {
  kind: "sample",
  name: "Sample fixture",
  modelId: null,
  label: `Sample fixture${SEPARATOR}no model played this`,
};

export const SAMPLE_OWNERS: Owners = { a: SAMPLE, b: SAMPLE };
export const UNKNOWN_OWNERS: Owners = { a: UNKNOWN_OWNER, b: UNKNOWN_OWNER };

// Plain-word names for the adapters. An adapter missing from here is shown
// by its id.
const PLAIN_NAMES: Record<string, string> = {
  claude: "Claude",
  gemini: "Gemini",
  gpt: "GPT",
};

// Words in a model ID that are not simply capitalised.
const WORD_FORMS: Record<string, string> = { gpt: "GPT" };

// Turns a model ID from the config into a title a person would write:
// "claude-opus-5-5" gives "Claude Opus 5.5", "gpt-6.2-astra" gives
// "GPT 6.2 Astra". Hyphens become spaces, words are capitalised, and
// neighbouring version numbers are joined with a point. A trailing date
// stamp is dropped. Nothing here knows any particular model.
export function modelTitle(modelId: string): string {
  const words: string[] = [];
  let lastWasNumber = false;
  for (const part of modelId.split("-")) {
    if (part === "") continue;
    const isNumber = /^\d+(\.\d+)*$/.test(part);
    if (isNumber && /^\d{6,}$/.test(part)) continue;
    if (isNumber && lastWasNumber) {
      words[words.length - 1] += `.${part}`;
    } else if (isNumber) {
      words.push(part);
    } else {
      const lower = part.toLowerCase();
      words.push(WORD_FORMS[lower] ?? lower.charAt(0).toUpperCase() + lower.slice(1));
    }
    lastWasNumber = isNumber;
  }
  return words.join(" ") || modelId;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function ownerOf(adapterId: unknown): Owner {
  if (typeof adapterId !== "string") return UNKNOWN_OWNER;
  if (adapterId === "dummy") return DUMMY;
  if (adapterId === "art" || !Object.hasOwn(MODELS, adapterId)) return UNKNOWN_OWNER;
  const model: unknown = (MODELS as Record<string, unknown>)[adapterId];
  if (!isRecord(model) || typeof model.id !== "string") return UNKNOWN_OWNER;
  const name = PLAIN_NAMES[adapterId] ?? adapterId;
  return {
    kind: "model",
    name,
    modelId: model.id,
    label: modelTitle(model.id),
  };
}

// Never throws. A matchup the config does not list gives "unknown model" on
// both sides.
export function ownersFor(matchup: string): Owners {
  if (!Object.hasOwn(MATCHUPS, matchup)) return UNKNOWN_OWNERS;
  const sides: unknown = (MATCHUPS as Record<string, unknown>)[matchup];
  if (!isRecord(sides)) return UNKNOWN_OWNERS;
  return { a: ownerOf(sides.a), b: ownerOf(sides.b) };
}

// The picker's text for one matchup: the two owners as a title, side a
// first, such as "Claude Opus 5.5 vs Gemini 4 Neon".
export function describeMatchup(matchup: string): string {
  const owners = ownersFor(matchup);
  if (owners.a.kind === "unknown" && owners.b.kind === "unknown") {
    return `${matchup} (unknown models)`;
  }
  if (owners.a.kind === "dummy" && owners.b.kind === "dummy") {
    return "Practice match (dummy adapters, no models)";
  }
  const short = (owner: Owner): string =>
    owner.kind === "model" ? owner.label : owner.name;
  return `${short(owners.a)} vs ${short(owners.b)}`;
}

// What a side's panel says while its creature does not exist yet. The
// stream reports nothing before `match_start`, so this never claims that
// one side has finished before the other.
export function designingText(owner: Owner): string {
  switch (owner.kind) {
    case "model":
      return `${owner.label} is designing its creature.`;
    case "dummy":
      return "The dummy adapter is supplying a default creature. No model is designing one.";
    case "sample":
      return "The sample creature is loading.";
    case "unknown":
      return "This side's creature is being designed.";
  }
}

// Who a move's reason is attributed to in the log.
export function reasonSpeaker(owner: Owner): string {
  switch (owner.kind) {
    case "model":
      return `${owner.label} said`;
    case "dummy":
      return "Dummy adapter (no model) said";
    case "sample":
      return "Scripted reason from the sample fixture (no model)";
    case "unknown":
      return "unknown model said";
  }
}
