import blocklist from "../../fixtures/name-blocklist.json" with { type: "json" };
import { CreatureSpecSchema, RULES, type ValidationResult } from "../../shared/types.ts";
import { deriveCreature } from "../engine/index.ts";

export function validateCreature(input: unknown): ValidationResult {
  const parsed = CreatureSpecSchema.safeParse(input);
  if (!parsed.success) {
    const reasons = parsed.error.issues.map(issue =>
      `schema: ${issue.path.join(".") || "creature"}: ${issue.message}`
    );
    return { ok: false, reasons };
  }

  const spec = parsed.data;
  const reasons: string[] = [];
  const total = Object.values(spec.stats).reduce((sum, stat) => sum + stat, 0);
  if (total !== RULES.statTotal) {
    reasons.push(`stat_total: Stats total ${total} and must total ${RULES.statTotal}.`);
  }

  let budget = 0;
  const impreciseMoves: string[] = [];
  for (const move of spec.moves) {
    const scaled = move.accuracy * 100;
    const pct = Math.round(scaled);
    budget += move.power * pct;
    if (Math.abs(scaled - pct) >= 1e-9) impreciseMoves.push(move.name);
  }
  if (impreciseMoves.length) {
    reasons.push(`accuracy_precision: Use at most two decimal places for ${impreciseMoves.join(", ")}.`);
  }
  if (budget > RULES.moveBudget * 100) {
    reasons.push(`move_budget: Reduce the move budget from ${budget / 100} to ${RULES.moveBudget} or less.`);
  }

  const name = spec.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const words = new Set(spec.description.toLowerCase().match(/\w+/g));
  const blocked = blocklist.find(entry => name.includes(entry) || words.has(entry));
  if (blocked) reasons.push(`blocked_name: Remove "${blocked}" from the name or description.`);

  if (reasons.length) return { ok: false, reasons };
  return { ok: true, creature: deriveCreature(spec) };
}
