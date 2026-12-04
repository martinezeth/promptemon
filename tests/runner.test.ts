// Tests for src/runner/index.ts, written from SPEC.md sections 6 and 9 and
// shared/types.ts only.
//
// Section 11 asks for one thing here: bad input becomes a basic strike,
// through toAction. Section 9:
//   - a reply that does not parse with MoveReplySchema -> basic, source "malformed"
//   - a move not in `legal`                            -> basic, source "illegal"
//   - anything else keeps its move                     -> source "model"

import { describe, expect, it } from "vitest";
import { toAction } from "../src/runner/index";
import type { MoveChoice } from "../shared/types";

// Moves 0 and 2 affordable, 1 and 3 not. Section 7: indices ascending, "basic" last.
const LEGAL: MoveChoice[] = [0, 2, "basic"];
const ALL: MoveChoice[] = [0, 1, 2, 3, "basic"];
const ONLY_BASIC: MoveChoice[] = ["basic"];

describe("toAction: a good reply keeps its move", () => {
  it("keeps a legal move index, with source model and the model's reason", () => {
    expect(toAction({ move: 2, reason: "it is weak to this" }, LEGAL)).toEqual({
      move: 2,
      source: "model",
      reason: "it is weak to this",
    });
  });

  it("keeps move 0 (a falsy value must not be read as missing)", () => {
    const action = toAction({ move: 0, reason: "open strong" }, LEGAL);
    expect(action.move).toBe(0);
    expect(action.source).toBe("model");
  });

  it.each([0, 1, 2, 3] as const)("keeps move %i when every move is legal", (move) => {
    const action = toAction({ move, reason: "chosen" }, ALL);
    expect(action.move).toBe(move);
    expect(action.source).toBe("model");
  });

  it("a basic strike the model chose itself has source model", () => {
    const action = toAction({ move: "basic", reason: "saving energy" }, LEGAL);
    expect(action.move).toBe("basic");
    expect(action.source).toBe("model");
    expect(toAction({ move: "basic", reason: "nothing else" }, ONLY_BASIC).source).toBe("model");
  });

  it("accepts a reason of exactly 200 characters and an empty reason", () => {
    // MoveReplySchema: reason is a string of at most 200 characters, no minimum.
    const long = toAction({ move: 0, reason: "r".repeat(200) }, LEGAL);
    expect(long.move).toBe(0);
    expect(long.source).toBe("model");
    const empty = toAction({ move: 2, reason: "" }, LEGAL);
    expect(empty.move).toBe(2);
    expect(empty.source).toBe("model");
  });
});

describe("toAction: an illegal move becomes a basic strike", () => {
  it.each([1, 3] as const)("move %i, not in the legal list, becomes basic with source illegal", (move) => {
    const action = toAction({ move, reason: "I want the big one" }, LEGAL);
    expect(action.move).toBe("basic");
    expect(action.source).toBe("illegal");
  });

  it.each([0, 1, 2, 3] as const)("move %i is illegal when only the basic strike is legal", (move) => {
    const action = toAction({ move, reason: "anything" }, ONLY_BASIC);
    expect(action.move).toBe("basic");
    expect(action.source).toBe("illegal");
  });
});

describe("toAction: a malformed reply becomes a basic strike", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["free text", "I will use Flare Lash because it is strong."],
    ["a JSON string instead of an object", '{"move":0,"reason":"x"}'],
    ["a number", 2],
    ["an array", [0, "reason"]],
    ["an empty object", {}],
    ["no reason", { move: 0 }],
    ["no move", { reason: "thinking about it" }],
    ["a reason that is not a string", { move: 0, reason: 12 }],
    ["a null reason", { move: 0, reason: null }],
    ["a reason of 201 characters", { move: 0, reason: "r".repeat(201) }],
    ["move 4, outside 0..3", { move: 4, reason: "fifth move" }],
    ["move -1", { move: -1, reason: "last move" }],
    ["a move that is not a whole number", { move: 1.5, reason: "between two" }],
    ["a move index sent as a string", { move: "0", reason: "first move" }],
    ["a move sent by name", { move: "Flare Lash", reason: "by name" }],
    ["the wrong spelling of basic", { move: "Basic", reason: "capital letter" }],
    ["a null move", { move: null, reason: "none" }],
    ["a move wrapped in an object", { move: { index: 0 }, reason: "nested" }],
  ])("%s becomes basic with source malformed", (_label, reply) => {
    // Every legal list: a malformed reply never depends on what was legal.
    for (const legal of [LEGAL, ALL, ONLY_BASIC]) {
      const action = toAction(reply, legal);
      expect(action.move).toBe("basic");
      expect(action.source).toBe("malformed");
    }
  });

  it("a move outside the schema is malformed, not illegal", () => {
    // 4 does not parse with MoveChoiceSchema (0..3 or "basic"), so the reply
    // never reaches the legality check, even though 4 is also not in `legal`.
    expect(toAction({ move: 4, reason: "x" }, LEGAL).source).toBe("malformed");
    // 1 parses, and is simply not legal here.
    expect(toAction({ move: 1, reason: "x" }, LEGAL).source).toBe("illegal");
  });
});

describe("toAction: shape and purity", () => {
  it("anything but source model always carries the basic strike", () => {
    const replies: unknown[] = [
      { move: 0, reason: "a" },
      { move: 1, reason: "b" },
      { move: 2, reason: "c" },
      { move: 3, reason: "d" },
      { move: "basic", reason: "e" },
      { move: 9, reason: "f" },
      "text",
      null,
    ];
    for (const reply of replies) {
      for (const legal of [LEGAL, ALL, ONLY_BASIC]) {
        const action = toAction(reply, legal);
        expect(["model", "illegal", "malformed"]).toContain(action.source);
        if (action.source !== "model") expect(action.move).toBe("basic");
        expect(legal).toContain(action.move);
      }
    }
  });

  it("does not change the reply or the legal list, and answers the same twice", () => {
    const reply = { move: 1, reason: "the same again" };
    const legal: MoveChoice[] = [0, 2, "basic"];
    const once = toAction(reply, legal);
    const twice = toAction(reply, legal);
    expect(twice).toEqual(once);
    expect(reply).toEqual({ move: 1, reason: "the same again" });
    expect(legal).toEqual([0, 2, "basic"]);
  });
});
