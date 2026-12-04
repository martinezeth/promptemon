// The brief and the rulebook both models are sent before they design a
// creature (SPEC.md section 9, step 1). Both sides get exactly this text.
//
// Every number comes from RULES or from the shared schemas, so the text
// cannot drift from the rules the validator and the engine enforce.

import type { DesignBrief, Element } from "../../shared/types.ts";
import {
  BEATS,
  CreatureSpecSchema,
  ElementSchema,
  MoveReplySchema,
  MoveSchema,
  RULES,
} from "../../shared/types.ts";

// A length limit that exists only in a schema of shared/types.ts.
function maxLength(schema: { maxLength: number | null }, field: string): number {
  if (schema.maxLength === null) {
    throw new Error(`The shared schema has no maximum length for ${field}`);
  }
  return schema.maxLength;
}

const NAME_MAX = maxLength(CreatureSpecSchema.shape.name, "name");
const DESCRIPTION_MAX = maxLength(
  CreatureSpecSchema.shape.description,
  "description",
);
const MOVE_NAME_MAX = maxLength(MoveSchema.shape.name, "moves[].name");
const REASON_MAX = maxLength(MoveReplySchema.shape.reason, "reason");

const ELEMENTS: readonly Element[] = ElementSchema.options;
const LAST_MOVE_INDEX = RULES.moveCount - 1;
const DESIGN_CALLS = RULES.maxResubmissions + 1;

// A worked energy cost, in the whole-number arithmetic of SPEC.md section 4.
const EXAMPLE_POWER = RULES.powerMax;
const EXAMPLE_PCT = 75;
const EXAMPLE_COST = Math.ceil(
  (EXAMPLE_POWER * EXAMPLE_PCT) / (RULES.energyCostDivisor * 100),
);

const elementList = ELEMENTS.map((element) => `"${element}"`).join(", ");
const elementCycle = ELEMENTS.map(
  (element) => `${element} beats ${BEATS[element]}`,
).join(", ");

const RULEBOOK = `PROMPTEMON RULEBOOK

You design one creature, then you pilot it in a one-on-one, turn-based battle
against another model's creature. A rules engine decides every outcome.

== 1. The creature you submit ==

Submit one object with exactly these fields:

  name         text, 1 to ${NAME_MAX} characters
  description  one paragraph of text, 1 to ${DESCRIPTION_MAX} characters
  element      one of ${elementList}
  stats        { hp, attack, defense, speed }
  moves        a list of exactly ${RULES.moveCount} moves, each { name, power, accuracy }

Stats
- hp, attack, defense and speed are whole numbers.
- Each is between ${RULES.statMin} and ${RULES.statMax} inclusive.
- The four must total exactly ${RULES.statTotal}.

Moves
- name: text, 1 to ${MOVE_NAME_MAX} characters.
- power: a whole number from ${RULES.powerMin} to ${RULES.powerMax}.
- accuracy: a number from ${RULES.accuracyMin} to ${RULES.accuracyMax}, with at most two decimal places
  (0.85 is legal, 0.855 is not).
- Every move uses your creature's element. A move has no element of its own.

Move budget
- Add up power x accuracy over your ${RULES.moveCount} moves. The total must be ${RULES.moveBudget} or less.

Originality
- The creature must be your own invention. Do not use a name, a character or
  a design from any existing franchise, in the name or in the description.
  A design that does is rejected.

Do not send maximum hit points or energy costs. The engine works them out:
- Maximum hit points = ${RULES.hpBase} + ${RULES.hpPerPoint} x hp.
- Energy cost of a move = power x accuracy / ${RULES.energyCostDivisor}, rounded up.
  Example: power ${EXAMPLE_POWER} at accuracy 0.${EXAMPLE_PCT} costs ${EXAMPLE_COST} energy.

A design that breaks a rule comes back to you with the reasons. You have ${DESIGN_CALLS}
submissions in all. If none is legal, or if a submission takes too long, you
fight with a stock creature instead of your own.

== 2. Elements ==

${elementCycle}.
- Your move does x${RULES.strongMultiplier} damage when your element beats the defender's.
- It does x${RULES.weakMultiplier} damage when the defender's element beats yours.
- Otherwise x1.

== 3. Energy ==

- Each creature starts with ${RULES.energyStart} energy and can hold at most ${RULES.energyMax}.
- Each creature gains ${RULES.energyRegen} energy at the start of every turn after the first.
- Using a move spends its energy cost, whether it hits or misses.

== 4. The basic strike ==

Always available. Power ${RULES.basicStrikePower}, accuracy 1.0, costs no energy, and has no element, so
its multiplier is always x1.

== 5. A turn ==

- Both sides choose a move at the same time, without seeing the other's choice.
- A legal choice is one of your moves that you can afford with your current
  energy, or the basic strike.
- The creature with the higher speed acts first. Equal speed is settled by a
  coin flip each turn.
- If the first action makes the other creature faint, the second action does
  not happen.

Resolving an action:
1. The energy cost is deducted.
2. The move hits with probability equal to its accuracy.
3. On a hit:
   damage = ${RULES.damageScale} x power x (attacker's attack / defender's defense) x multiplier x roll
   rounded down, and never less than 1. The roll is random between ${RULES.rollMin} and ${RULES.rollMax}.
4. The damage is taken off the defender's hit points.

== 6. Choosing a move ==

Each turn you are shown your creature with its hit points, energy and move
costs; the opponent's name, element, hit points and the moves it has used;
what happened in the last three turns; and your list of legal moves.

Reply with:

  move    the index of one of your moves, 0 to ${LAST_MOVE_INDEX} in the order you submitted
          them, or "basic" for the basic strike
  reason  one sentence, ${REASON_MAX} characters at most

If you pick a move you cannot afford, send a reply in any other shape, or
take too long, you use the basic strike that turn.

== 7. Winning ==

- The match ends as soon as a creature reaches 0 hit points. The other wins.
- If turn ${RULES.maxTurns} ends with both standing, the creature with the higher percentage
  of its maximum hit points left wins. Equal percentages are a draw.
`;

const BRIEF = `Design one original creature for a Promptemon battle, then fight with it.

Invent it from nothing: a new name, a new look, a new idea. Describe it in one
vivid paragraph, as it would appear standing in an arena, because an
illustrator will paint it from your description alone.

Pick its element, spread its ${RULES.statTotal} stat points and build its ${RULES.moveCount} moves with a plan in
mind. You will pilot this creature yourself, one move per turn, so give it
moves you can afford to use and a way to win.

The rulebook has every limit. A design that follows it is accepted first time.`;

export function designBrief(): DesignBrief {
  return { rulebook: RULEBOOK, brief: BRIEF };
}
