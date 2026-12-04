// A creature's picture frame. It shows what picture.ts decided: the
// picture, a loading state while the picture is being drawn, or a silhouette
// tinted by the creature's element.

import { useEffect, useState, type CSSProperties } from "react";
import type { Creature } from "../../shared/types.ts";
import type { Picture } from "./picture.ts";
import { ELEMENT_TINT } from "./tuning.ts";

const SILHOUETTES: readonly string[] = [
  new URL("../../fixtures/silhouettes/quadruped.svg", import.meta.url).href,
  new URL("../../fixtures/silhouettes/winged.svg", import.meta.url).href,
];

// The same creature always gets the same silhouette.
function silhouetteFor(name: string): string {
  let sum = 0;
  for (const letter of name) sum += letter.codePointAt(0) ?? 0;
  return SILHOUETTES[sum % SILHOUETTES.length] ?? "";
}

interface PortraitProps {
  creature: Creature;
  picture: Picture;
  testId: string;
}

export function Portrait({ creature, picture, testId }: PortraitProps) {
  // A picture the browser cannot show after all falls back to a silhouette.
  const src = picture.mode === "art" ? picture.src : null;
  const [broken, setBroken] = useState<string | null>(null);
  useEffect(() => setBroken(null), [src]);

  const shown: Picture =
    picture.mode === "art" && broken === picture.src
      ? { mode: "silhouette", why: "failed" }
      : picture;
  const state =
    shown.mode === "silhouette" ? `silhouette-${shown.why}` : shown.mode;
  const tint = { "--tint": ELEMENT_TINT[creature.element] } as CSSProperties;

  return (
    <div className="portrait" data-testid={testId} data-art={state} style={tint}>
      {shown.mode === "art" ? (
        <img
          className="portrait-art"
          src={shown.src}
          alt={`Picture of ${creature.name}`}
          onError={() => setBroken(shown.src)}
        />
      ) : shown.mode === "drawing" ? (
        <div className="portrait-drawing" role="status">
          <span className="portrait-drawing-caption">Drawing</span>
          <span className="portrait-drawing-name">{creature.name}</span>
        </div>
      ) : (
        <div
          className="portrait-silhouette"
          role="img"
          aria-label={`Silhouette standing in for ${creature.name}`}
          style={
            {
              "--silhouette": `url("${silhouetteFor(creature.name)}")`,
            } as CSSProperties
          }
        />
      )}
    </div>
  );
}
