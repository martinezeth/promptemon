// Tests for src/validator/index.ts, written from SPEC.md sections 4 and 5 and
// shared/types.ts only. Rejections are checked by reason code, never by text.
//
// Budget and cost arithmetic (section 4, whole numbers):
//   pct    = round(accuracy * 100)
//   budget = sum of power * pct, legal when 20000 or less
//   cost   = ceil(power * pct / 1500)
//   maxHp  = 50 + 4 * hp

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { validateCreature } from "../src/validator/index";
import type { CreatureSpec, ValidationResult } from "../shared/types";
import { BRINECOIL_SPEC, CINDERMAW_SPEC, clone } from "./helpers/creatures";

const CODES = ["schema", "stat_total", "accuracy_precision", "move_budget", "blocked_name"];

// A plain legal creature that every rejection case starts from.
// stats 25 + 25 + 25 + 25 = 100. maxHp = 50 + 4 * 25 = 150.
// moves: four of 40 @ 1.00 -> 40 * 100 = 4000 each, budget 16000 (160).
//        cost 4000 / 1500 = 2.67 -> 3 each.
function base(): CreatureSpec {
  return {
    name: "Vexaloom",
    description: "A squat marsh wader with a glowing tail that hums at dusk.",
    element: "plant",
    stats: { hp: 25, attack: 25, defense: 25, speed: 25 },
    moves: [
      { name: "Reed Whip", power: 40, accuracy: 1.0 },
      { name: "Bog Stomp", power: 40, accuracy: 1.0 },
      { name: "Dusk Hum", power: 40, accuracy: 1.0 },
      { name: "Tail Flick", power: 40, accuracy: 1.0 },
    ],
  };
}

/** base() with one change applied to a loose copy, for building bad input. */
function withChange(change: (draft: any) => void): unknown {
  const draft = clone(base());
  change(draft);
  return draft;
}

/** Asserts a rejection in the `<code>: <text>` format and returns its codes, in order. */
function rejectionCodes(result: ValidationResult): string[] {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("expected a rejection");
  expect(Array.isArray(result.reasons)).toBe(true);
  expect(result.reasons.length).toBeGreaterThan(0);
  return result.reasons.map((reason) => {
    expect(typeof reason).toBe("string");
    // The text is free: only the code and the ": " after it are checked,
    // and that some text follows.
    const match = /^([a-z_]+): ([\s\S]*)$/.exec(reason);
    expect(match, `reason not in "<code>: <text>" form: ${reason}`).not.toBeNull();
    const code = match![1];
    expect(match![2].trim().length, `reason has no text: ${reason}`).toBeGreaterThan(0);
    expect(CODES).toContain(code);
    return code;
  });
}

function uniqueSorted(codes: string[]): string[] {
  return [...new Set(codes)].sort();
}

function expectAccepted(result: ValidationResult) {
  if (!result.ok) throw new Error(`expected acceptance, got: ${result.reasons.join(" | ")}`);
  return result.creature;
}

/** Schema failures: at least one reason, every one of them `schema`, and nothing else. */
function expectSchemaOnly(input: unknown): void {
  const codes = rejectionCodes(validateCreature(input));
  expect(uniqueSorted(codes)).toEqual(["schema"]);
}

// ---------------------------------------------------------------------------
describe("validateCreature: legal samples", () => {
  it("accepts a plain legal creature and returns it with derived values", () => {
    // maxHp 150 and costs [3, 3, 3, 3]: working above base().
    const creature = expectAccepted(validateCreature(base()));
    expect(creature).toEqual({ ...base(), maxHp: 150, moveCosts: [3, 3, 3, 3] });
  });

  it("accepts a creature whose budget is exactly 200", () => {
    // Cindermaw: 60 * 100 + 100 * 50 + 30 * 100 + 80 * 75
    //          = 6000 + 5000 + 3000 + 6000 = 20000, exactly 200.
    // maxHp = 50 + 4 * 25 = 150. Costs [4, 4, 2, 4] (tests/helpers/creatures.ts).
    const creature = expectAccepted(validateCreature(clone(CINDERMAW_SPEC)));
    expect(creature).toEqual({ ...CINDERMAW_SPEC, maxHp: 150, moveCosts: [4, 4, 2, 4] });
  });

  it("accepts a second creature at exactly 200, with a move it cannot afford on turn 1", () => {
    // Brinecoil: 10000 + 4000 + 2000 + 4000 = 20000. maxHp 170. Costs [7, 3, 2, 3].
    const creature = expectAccepted(validateCreature(clone(BRINECOIL_SPEC)));
    expect(creature).toEqual({ ...BRINECOIL_SPEC, maxHp: 170, moveCosts: [7, 3, 2, 3] });
  });

  it("accepts a budget of exactly 200 that floating point would put above 200", () => {
    // 86 * 65 + 63 * 93 + 76 * 55 + 47 * 93 = 5590 + 5859 + 4180 + 4371 = 20000.
    // Summed as power * accuracy in JavaScript this is 200.00000000000003,
    // which is why section 4 does the sum in whole numbers.
    // Costs: 5590 / 1500 = 3.73 -> 4; 5859 / 1500 = 3.91 -> 4;
    //        4180 / 1500 = 2.79 -> 3; 4371 / 1500 = 2.91 -> 3.
    const spec: CreatureSpec = {
      ...base(),
      moves: [
        { name: "One", power: 86, accuracy: 0.65 },
        { name: "Two", power: 63, accuracy: 0.93 },
        { name: "Three", power: 76, accuracy: 0.55 },
        { name: "Four", power: 47, accuracy: 0.93 },
      ],
    };
    expect(86 * 0.65 + 63 * 0.93 + 76 * 0.55 + 47 * 0.93).toBeGreaterThan(200); // the trap is real
    const creature = expectAccepted(validateCreature(spec));
    expect(creature.moveCosts).toEqual([4, 4, 3, 3]);
    expect(creature.maxHp).toBe(150);
  });

  it("accepts the extremes of every range", () => {
    // stats 10 + 45 + 10 + 35 = 100. maxHp = 50 + 4 * 10 = 90.
    // moves: 100 @ 1.00 = 10000 -> cost 7; 100 @ 0.50 = 5000 -> cost 4;
    //        20 @ 1.00 = 2000 -> cost 2; 20 @ 0.50 = 1000 -> cost 1. budget 18000.
    const spec: CreatureSpec = {
      ...base(),
      element: "water",
      stats: { hp: 10, attack: 45, defense: 10, speed: 35 },
      moves: [
        { name: "One", power: 100, accuracy: 1.0 },
        { name: "Two", power: 100, accuracy: 0.5 },
        { name: "Three", power: 20, accuracy: 1.0 },
        { name: "Four", power: 20, accuracy: 0.5 },
      ],
    };
    const creature = expectAccepted(validateCreature(spec));
    expect(creature).toEqual({ ...spec, maxHp: 90, moveCosts: [7, 4, 2, 1] });
  });

  it("accepts each of the three elements", () => {
    for (const element of ["ember", "water", "plant"] as const) {
      expect(expectAccepted(validateCreature({ ...base(), element })).element).toBe(element);
    }
  });

  it("accepts every accuracy with two decimal places from 0.50 to 1.00", () => {
    // 0.55, 0.56, 0.57 and 0.58 times 100 are not whole numbers in JavaScript
    // (55.00000000000001, 56.00000000000001, 56.99999999999999, 57.99999999999999),
    // so a naive check rejects them. Section 4: |accuracy * 100 - pct| < 1e-9.
    // Budget: 20 * pct + 3 * 4000 is at most 2000 + 12000 = 14000, legal.
    for (let pct = 50; pct <= 100; pct++) {
      const accuracy = pct / 100;
      const input = withChange((d) => {
        d.moves[0] = { name: "Reed Whip", power: 20, accuracy };
      });
      const result = validateCreature(input);
      expect(result.ok, `accuracy ${accuracy}`).toBe(true);
    }
  });

  it("does not change its input", () => {
    const input = base();
    const before = clone(input);
    validateCreature(input);
    expect(input).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
describe("validateCreature: schema rejections", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["a string", "a creature made of fog"],
    ["a number", 42],
    ["an array", []],
    ["an empty object", {}],
  ])("rejects %s", (_label, input) => {
    expectSchemaOnly(input);
  });

  it.each(["name", "description", "element", "stats", "moves"])(
    "rejects a creature with no %s",
    (field) => {
      expectSchemaOnly(withChange((d) => delete d[field]));
    },
  );

  it("rejects an empty name, a name over 40 characters and wrong types", () => {
    expectSchemaOnly(withChange((d) => (d.name = "")));
    expectSchemaOnly(withChange((d) => (d.name = "x".repeat(41))));
    expectSchemaOnly(withChange((d) => (d.name = 7)));
    expectSchemaOnly(withChange((d) => (d.description = "")));
    expectSchemaOnly(withChange((d) => (d.description = "y".repeat(601))));
  });

  describe("stats", () => {
    it.each(["hp", "attack", "defense", "speed"])("rejects %s below 10", (stat) => {
      // 9 in one stat, the other three sharing 91 (30 + 30 + 31), so the total
      // is still 100 and only the range is wrong.
      const others = [30, 30, 31];
      expectSchemaOnly(
        withChange((d) => {
          for (const key of ["hp", "attack", "defense", "speed"]) {
            d.stats[key] = key === stat ? 9 : others.pop();
          }
        }),
      );
    });

    it.each(["hp", "attack", "defense", "speed"])("rejects %s above 45", (stat) => {
      // 46 in one stat, the other three sharing 54 (18 each): total still 100.
      expectSchemaOnly(
        withChange((d) => {
          for (const key of ["hp", "attack", "defense", "speed"]) {
            d.stats[key] = key === stat ? 46 : 18;
          }
        }),
      );
    });

    it("rejects non-integer stats", () => {
      // 25.5 + 24.5 + 25 + 25 = 100: the total is right, the stats are not whole.
      expectSchemaOnly(
        withChange((d) => {
          d.stats.hp = 25.5;
          d.stats.attack = 24.5;
        }),
      );
    });

    it("rejects a missing stat and a stat that is not a number", () => {
      expectSchemaOnly(withChange((d) => delete d.stats.speed));
      expectSchemaOnly(withChange((d) => (d.stats.speed = "25")));
      expectSchemaOnly(withChange((d) => (d.stats = [25, 25, 25, 25])));
    });
  });

  describe("moves", () => {
    it.each([0, 1, 3, 5])("rejects a creature with %i moves", (count) => {
      // Power 20 each, so even five moves stay under the budget: only the count is wrong.
      expectSchemaOnly(
        withChange((d) => {
          d.moves = Array.from({ length: count }, (_, i) => ({
            name: `Move ${i + 1}`,
            power: 20,
            accuracy: 1.0,
          }));
        }),
      );
    });

    it("rejects moves that are not an array", () => {
      expectSchemaOnly(withChange((d) => (d.moves = "four good ones")));
    });

    it.each([19, 101, 0, -40])("rejects power %i", (power) => {
      expectSchemaOnly(withChange((d) => (d.moves[1].power = power)));
    });

    it("rejects a power that is not a whole number", () => {
      expectSchemaOnly(withChange((d) => (d.moves[1].power = 40.5)));
    });

    it.each([0.49, 1.01, 0, 1.5, -0.8])("rejects accuracy %d", (accuracy) => {
      expectSchemaOnly(withChange((d) => (d.moves[2].accuracy = accuracy)));
    });

    it("rejects a move with a missing or badly typed field", () => {
      expectSchemaOnly(withChange((d) => delete d.moves[3].name));
      expectSchemaOnly(withChange((d) => delete d.moves[3].power));
      expectSchemaOnly(withChange((d) => delete d.moves[3].accuracy));
      expectSchemaOnly(withChange((d) => (d.moves[3].name = "")));
      expectSchemaOnly(withChange((d) => (d.moves[3].name = "z".repeat(41))));
      expectSchemaOnly(withChange((d) => (d.moves[3].accuracy = "0.9")));
    });
  });

  it.each(["fire", "grass", "Ember", "", null])("rejects the unknown element %j", (element) => {
    expectSchemaOnly(withChange((d) => (d.element = element)));
  });

  it("runs no other check when the data does not parse", () => {
    // Unknown element (schema), and also: stats 25 + 25 + 25 + 24 = 99
    // (stat_total), accuracy 0.755 (accuracy_precision) and a budget of
    // 100 * 100 * 3 + 100 * 76 = 37600 (move_budget). Only schema is reported.
    expectSchemaOnly(
      withChange((d) => {
        d.element = "shadow";
        d.stats.speed = 24;
        d.moves = [
          { name: "One", power: 100, accuracy: 1.0 },
          { name: "Two", power: 100, accuracy: 1.0 },
          { name: "Three", power: 100, accuracy: 1.0 },
          { name: "Four", power: 100, accuracy: 0.755 },
        ];
      }),
    );
  });
});

// ---------------------------------------------------------------------------
describe("validateCreature: rule rejections", () => {
  it("rejects stats that total 99 with stat_total", () => {
    // 25 + 25 + 25 + 24 = 99, every stat in range.
    const codes = rejectionCodes(validateCreature(withChange((d) => (d.stats.speed = 24))));
    expect(codes).toEqual(["stat_total"]);
  });

  it("rejects stats that total 101 with stat_total", () => {
    // 26 + 25 + 25 + 25 = 101.
    const codes = rejectionCodes(validateCreature(withChange((d) => (d.stats.hp = 26))));
    expect(codes).toEqual(["stat_total"]);
  });

  it("rejects the lowest and highest in-range totals with stat_total", () => {
    // 10 * 4 = 40 and 45 * 4 = 180.
    const low = withChange((d) => (d.stats = { hp: 10, attack: 10, defense: 10, speed: 10 }));
    const high = withChange((d) => (d.stats = { hp: 45, attack: 45, defense: 45, speed: 45 }));
    expect(rejectionCodes(validateCreature(low))).toEqual(["stat_total"]);
    expect(rejectionCodes(validateCreature(high))).toEqual(["stat_total"]);
  });

  it.each([0.755, 0.999, 0.6789, 0.505, 0.5000001])(
    "rejects accuracy %d with accuracy_precision",
    (accuracy) => {
      // One move of power 20 carries the bad accuracy: at most 20 * 100 = 2000,
      // plus 3 * 4000 = 12000, so the budget is legal whatever pct comes out.
      const input = withChange((d) => (d.moves[0] = { name: "Reed Whip", power: 20, accuracy }));
      expect(rejectionCodes(validateCreature(input))).toEqual(["accuracy_precision"]);
    },
  );

  it("rejects a budget above 200 with move_budget", () => {
    // 100 * 100 + 100 * 100 + 20 * 50 + 20 * 50 = 10000 + 10000 + 1000 + 1000 = 22000 (220).
    const input = withChange((d) => {
      d.moves = [
        { name: "One", power: 100, accuracy: 1.0 },
        { name: "Two", power: 100, accuracy: 1.0 },
        { name: "Three", power: 20, accuracy: 0.5 },
        { name: "Four", power: 20, accuracy: 0.5 },
      ];
    });
    expect(rejectionCodes(validateCreature(input))).toEqual(["move_budget"]);
  });

  it("rejects a budget one step above 200 with move_budget", () => {
    // Cindermaw's moves are exactly 20000. Changing 80 @ 0.75 to 80 @ 0.76
    // adds 80: 6000 + 5000 + 3000 + 6080 = 20080 (200.8).
    const input = withChange((d) => {
      d.moves = clone(CINDERMAW_SPEC.moves);
      d.moves[3].accuracy = 0.76;
    });
    expect(rejectionCodes(validateCreature(input))).toEqual(["move_budget"]);
    // The smallest possible excess: 20 @ 0.51 in place of 20 @ 0.50 adds 20.
    // 100 * 100 + 60 * 100 + 30 * 100 + 20 * 51 = 10000 + 6000 + 3000 + 1020 = 20020 (200.2),
    // where 20 @ 0.50 gives exactly 20000.
    const moves = (accuracy: number) => [
      { name: "One", power: 100, accuracy: 1.0 },
      { name: "Two", power: 60, accuracy: 1.0 },
      { name: "Three", power: 30, accuracy: 1.0 },
      { name: "Four", power: 20, accuracy },
    ];
    expect(rejectionCodes(validateCreature({ ...base(), moves: moves(0.51) }))).toEqual(["move_budget"]);
    expect(validateCreature({ ...base(), moves: moves(0.5) }).ok).toBe(true);
  });

  it("rejects the largest possible budget with move_budget", () => {
    // 4 * 100 * 100 = 40000 (400).
    const input = withChange((d) => {
      for (const move of d.moves) move.power = 100;
    });
    expect(rejectionCodes(validateCreature(input))).toEqual(["move_budget"]);
  });

  it("reports every failed check when the data parses, one reason each", () => {
    // stats 25 + 25 + 25 + 24 = 99                          -> stat_total
    // one accuracy of 0.755                                  -> accuracy_precision
    // budget at least 3 * 100 * 100 = 30000 before that move -> move_budget
    const input = withChange((d) => {
      d.stats.speed = 24;
      d.moves = [
        { name: "One", power: 100, accuracy: 1.0 },
        { name: "Two", power: 100, accuracy: 1.0 },
        { name: "Three", power: 100, accuracy: 1.0 },
        { name: "Four", power: 20, accuracy: 0.755 },
      ];
    });
    const codes = rejectionCodes(validateCreature(input));
    expect([...codes].sort()).toEqual(["accuracy_precision", "move_budget", "stat_total"]);
  });

  it("reports two failed checks together", () => {
    // 26 + 25 + 25 + 25 = 101 -> stat_total; 4 * 100 * 100 = 40000 -> move_budget.
    const input = withChange((d) => {
      d.stats.hp = 26;
      for (const move of d.moves) move.power = 100;
    });
    const codes = rejectionCodes(validateCreature(input));
    expect([...codes].sort()).toEqual(["move_budget", "stat_total"]);
  });
});

// ---------------------------------------------------------------------------
describe("validateCreature: blocklist (first entry of fixtures/name-blocklist.json)", () => {
  let blocklist: string[] = [];
  let entry = "";

  beforeAll(() => {
    const url = new URL("../fixtures/name-blocklist.json", import.meta.url);
    blocklist = JSON.parse(readFileSync(url, "utf8"));
    entry = blocklist[0];
  });

  /**
   * The name rule strips the name to letters and digits before looking for
   * the entry, so an entry holding anything else could never match a name.
   * The name cases below need a first entry of letters and digits only.
   */
  function entryForName(maxLength: number): string {
    if (!/^[a-z0-9]+$/.test(entry) || entry.length > maxLength) {
      throw new Error(
        `first blocklist entry ${JSON.stringify(entry)} cannot be used to build a name case: ` +
          `it must be letters and digits only and at most ${maxLength} characters`,
      );
    }
    return entry;
  }

  it("the fixture is an array of lower-case strings, at least one", () => {
    expect(Array.isArray(blocklist)).toBe(true);
    expect(blocklist.length).toBeGreaterThan(0);
    for (const item of blocklist) {
      expect(typeof item).toBe("string");
      expect(item.length).toBeGreaterThan(0);
      expect(item).toBe(item.toLowerCase());
    }
  });

  it("the plain creature these cases start from is not itself blocked", () => {
    expect(validateCreature(base()).ok).toBe(true);
  });

  it("rejects a name that is the entry", () => {
    const input = { ...base(), name: entryForName(40) };
    expect(rejectionCodes(validateCreature(input))).toEqual(["blocked_name"]);
  });

  it("rejects the entry in upper case", () => {
    const input = { ...base(), name: entryForName(40).toUpperCase() };
    expect(rejectionCodes(validateCreature(input))).toEqual(["blocked_name"]);
  });

  it("rejects a name that contains the entry inside a longer word", () => {
    // Lower-cased and stripped: "neo" + entry + "x", which contains the entry.
    const input = { ...base(), name: `Neo${entryForName(36)}x` };
    expect(rejectionCodes(validateCreature(input))).toEqual(["blocked_name"]);
  });

  it("rejects a name that hides the entry behind spaces and punctuation", () => {
    // Everything but letters and digits is stripped before the comparison.
    const e = entryForName(40);
    const middle = Math.ceil(e.length / 2);
    const split = `${e.slice(0, middle)} -_.!${e.slice(middle)}`.slice(0, 40);
    // Keep the whole entry even if it is long: fall back to one separator.
    const name = split.replace(/[^a-z0-9]/g, "") === e ? split : `${e.slice(0, middle)} ${e.slice(middle)}`;
    if (name.length <= 40) {
      expect(rejectionCodes(validateCreature({ ...base(), name }))).toEqual(["blocked_name"]);
    }
    // One separator between every character, where that fits in 40 characters.
    const dotted = e.toUpperCase().split("").join(".");
    if (dotted.length <= 40) {
      expect(rejectionCodes(validateCreature({ ...base(), name: dotted }))).toEqual(["blocked_name"]);
    }
    expect(name.length <= 40 || dotted.length <= 40).toBe(true);
  });

  it("rejects a description that contains the entry as a whole word", () => {
    const input = {
      ...base(),
      description: `A squat marsh wader, said to be a distant cousin of ${entry} from the old stories.`,
    };
    expect(rejectionCodes(validateCreature(input))).toEqual(["blocked_name"]);
  });

  it("rejects the entry in a description whatever its case", () => {
    const upper = { ...base(), description: `It looks a lot like ${entry.toUpperCase()} at night.` };
    expect(rejectionCodes(validateCreature(upper))).toEqual(["blocked_name"]);
    const capital = {
      ...base(),
      description: `${entry.charAt(0).toUpperCase()}${entry.slice(1)} is its closest rival.`,
    };
    expect(rejectionCodes(validateCreature(capital))).toEqual(["blocked_name"]);
  });

  it("rejects the entry in a description when punctuation is all that surrounds it", () => {
    const input = { ...base(), description: `A marsh wader (think ${entry}, but smaller).` };
    expect(rejectionCodes(validateCreature(input))).toEqual(["blocked_name"]);
    const atEnd = { ...base(), description: `A marsh wader that is not ${entry}` };
    expect(rejectionCodes(validateCreature(atEnd))).toEqual(["blocked_name"]);
  });

  it("accepts a description where the entry is only part of a longer word", () => {
    // Whole words only: letters glued to both ends of the entry make a different word.
    const input = { ...base(), description: `A marsh wader that hums a zq${entry}qz tune at dusk.` };
    expect(validateCreature(input).ok).toBe(true);
  });

  it("reports blocked_name when both the name and the description match", () => {
    const input = {
      ...base(),
      name: entryForName(40),
      description: `Simply ${entry} again.`,
    };
    const codes = rejectionCodes(validateCreature(input));
    expect(uniqueSorted(codes)).toEqual(["blocked_name"]);
  });

  it("reports blocked_name alongside the other failed checks", () => {
    // 25 + 25 + 25 + 24 = 99 -> stat_total; 4 * 100 * 100 = 40000 -> move_budget.
    const input = withChange((d) => {
      d.description = `It wants to be ${entry} when it grows up.`;
      d.stats.speed = 24;
      for (const move of d.moves) move.power = 100;
    });
    const codes = rejectionCodes(validateCreature(input));
    expect([...codes].sort()).toEqual(["blocked_name", "move_budget", "stat_total"]);
  });

  it("does not run the blocklist check when the data does not parse", () => {
    expectSchemaOnly(
      withChange((d) => {
        d.description = `It wants to be ${entry} when it grows up.`;
        d.element = "shadow";
      }),
    );
  });
});
