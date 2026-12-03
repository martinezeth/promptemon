import seedrandom from "seedrandom";
import type { AdapterId } from "../../config/models.ts";
import defaults from "../../fixtures/default-creatures.json" with { type: "json" };
import type { ModelAdapter } from "../../shared/types.ts";

export function createAdapter(id: AdapterId, seed: string): ModelAdapter {
  if (id !== "dummy") throw new Error(`Adapter ${id} is not implemented`);

  const random = seedrandom(seed);
  const design = defaults[seed.endsWith(":b") ? 1 : 0];

  return {
    id,
    async designCreature() {
      return structuredClone(design);
    },
    async chooseMove({ legalMoves }) {
      if (legalMoves.length === 0) throw new Error("No legal moves in battle view");
      const move = legalMoves[Math.floor(random() * legalMoves.length)];
      return { move, reason: "I picked a legal move at random." };
    },
  };
}
