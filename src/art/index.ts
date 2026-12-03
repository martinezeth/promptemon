// STUB written by the main session so that the server typechecks before the
// art pipeline exists (SPEC.md section 3, "Stubs"). The arena-builder agent
// replaces the body. The signature is the contract: do not change it.
//
// requestArt never throws, so the stub reports failure the way the real one
// will: the arena then shows a silhouette.

import type { Creature } from "../../shared/types.ts";

export async function requestArt(
  creature: Creature,
): Promise<{ mime: string; bytes: Uint8Array } | null> {
  return null;
}
