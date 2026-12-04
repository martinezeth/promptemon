// What each side's picture frame shows, and how the picture is loaded
// (SPEC.md section 10, steps 3 and 4).
//
// The picture is fetched from the URL in the side's `art` message, drawn to
// a canvas and has its background removed. While that is still possible the
// frame shows a loading state. A silhouette is for real failure only:
// `url: null`, a failed fetch, a file that will not decode, or the wait
// running out. A match with no art at all, such as the sample, shows
// silhouettes from the start.

import { useEffect, useState } from "react";
import { removeBackground } from "./removeBackground.ts";
import { ART } from "./tuning.ts";

// What the stream has said about one side's art.
export type ArtState =
  | { status: "none" } // no art message yet, or a match with no art
  | { status: "failed" } // the server said url: null
  | { status: "url"; url: string };

export const NO_ART: ArtState = { status: "none" };

// How far loading a picture from its URL has got.
export type Loaded =
  | { status: "loading" }
  | { status: "ready"; src: string }
  | { status: "failed" };

// What the frame shows.
export type Picture =
  | { mode: "art"; src: string }
  | { mode: "drawing" } // the picture may still come: show the loading state
  | { mode: "silhouette"; why: "no-art" | "failed" | "timeout" };

// `expected` is true while an art message for this side may still arrive:
// the stream is open. `waitOver` is true once the wait for pictures has run
// out, after which a side still missing shows a silhouette. A picture that
// arrives later still replaces it.
export function pictureFor(
  art: ArtState,
  loaded: Loaded | null,
  expected: boolean,
  waitOver: boolean,
): Picture {
  if (art.status === "failed") return { mode: "silhouette", why: "failed" };
  if (art.status === "url") {
    if (loaded?.status === "ready") return { mode: "art", src: loaded.src };
    if (loaded?.status === "failed") {
      return { mode: "silhouette", why: "failed" };
    }
    return waitOver
      ? { mode: "silhouette", why: "timeout" }
      : { mode: "drawing" };
  }
  if (!expected) return { mode: "silhouette", why: "no-art" };
  return waitOver ? { mode: "silhouette", why: "timeout" } : { mode: "drawing" };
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
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (made) => (made === null ? reject(new Error("no PNG")) : resolve(made)),
        "image/png",
      );
    });
    // Decode it once here, so the page can show it the moment it is "ready".
    const check = await createImageBitmap(blob);
    check.close();
    return blob;
  } finally {
    bitmap.close();
  }
}

// Loads the picture for one side's art message. Null while there is no URL.
export function useCutOut(art: ArtState): Loaded | null {
  const url = art.status === "url" ? art.url : null;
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
  // On the render where a URL first appears, the effect has not run yet.
  return url !== null && loaded === null ? { status: "loading" } : loaded;
}
