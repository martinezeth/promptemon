// A creature's picture (SPEC.md section 10, steps 3 and 4).
//
// The picture is fetched from the URL in the side's `art` message, drawn to
// a canvas and has its background removed. Until that has worked, and
// whenever anything about it fails, a silhouette tinted by the creature's
// element is shown instead: before art arrives, on `url: null`, on a failed
// fetch, on a file that will not decode, and in the sample playback, which
// has no art at all.

import { useEffect, useState, type CSSProperties } from "react";
import type { Creature } from "../../shared/types.ts";
import { removeBackground } from "./removeBackground.ts";
import { ART, ELEMENT_TINT } from "./tuning.ts";

// What the page knows about one side's art.
export type ArtState =
  | { status: "none" } // no art message yet, or a match with no art
  | { status: "failed" } // the server said url: null
  | { status: "url"; url: string };

export const NO_ART: ArtState = { status: "none" };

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

// Fetches a picture and returns it with the background removed, as PNG.
async function loadCutOut(url: string, signal: AbortSignal): Promise<Blob> {
  const reply = await fetch(url, { signal });
  if (!reply.ok) throw new Error(`art request failed with ${reply.status}`);
  const bitmap = await createImageBitmap(await reply.blob());
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    if (longest === 0) throw new Error("the picture is empty");
    const scale = Math.min(1, ART.workSize / longest);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context === null) throw new Error("no canvas");
    context.drawImage(bitmap, 0, 0, width, height);
    const image = context.getImageData(0, 0, width, height);
    const result = removeBackground(image.data, width, height, {
      tolerance: ART.tolerance,
      edgeTolerance: ART.edgeTolerance,
    });
    // A picture that is all background has no creature in it.
    if (result.removedFraction >= ART.maxRemovedFraction) {
      throw new Error("nothing left after removing the background");
    }
    context.putImageData(image, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob === null ? reject(new Error("no PNG")) : resolve(blob),
        "image/png",
      );
    });
  } finally {
    bitmap.close();
  }
}

type Loaded =
  | { status: "loading" }
  | { status: "ready"; src: string }
  | { status: "failed" };

function useCutOut(url: string | null): Loaded | null {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (url === null) {
      setLoaded(null);
      return;
    }
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setLoaded({ status: "loading" });
    loadCutOut(url, controller.signal).then(
      (blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setLoaded({ status: "ready", src: objectUrl });
      },
      () => {
        if (!controller.signal.aborted) setLoaded({ status: "failed" });
      },
    );
    return () => {
      controller.abort();
      if (objectUrl !== null) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  return loaded;
}

interface PortraitProps {
  creature: Creature;
  art: ArtState;
  testId: string;
}

export function Portrait({ creature, art, testId }: PortraitProps) {
  const loaded = useCutOut(art.status === "url" ? art.url : null);
  const [broken, setBroken] = useState(false);
  const src = loaded?.status === "ready" && !broken ? loaded.src : null;
  useEffect(() => setBroken(false), [loaded]);

  // Why a silhouette is showing, for anyone inspecting the page.
  const state =
    src !== null
      ? "art"
      : art.status === "none"
        ? "silhouette-no-art"
        : loaded?.status === "loading"
          ? "silhouette-loading"
          : "silhouette-failed";

  return (
    <div className="portrait" data-testid={testId} data-art={state}>
      {src !== null ? (
        <img
          className="portrait-art"
          src={src}
          alt={`Picture of ${creature.name}`}
          onError={() => setBroken(true)}
        />
      ) : (
        <div
          className="portrait-silhouette"
          role="img"
          aria-label={`Silhouette standing in for ${creature.name}`}
          style={
            {
              "--silhouette": `url("${silhouetteFor(creature.name)}")`,
              "--tint": ELEMENT_TINT[creature.element],
            } as CSSProperties
          }
        />
      )}
    </div>
  );
}
