// Step 3 of the art pipeline (SPEC.md section 10): remove the picture's
// plain background, but only pixels connected to the image border and within
// a tolerance of the background colour. A patch of background colour that
// the creature fully encloses is not connected to the border, so it stays.
//
// Pure: it works on raw RGBA bytes and touches no page API. The numbers it
// is called with come from tuning.ts.

export interface BackgroundOptions {
  // Largest colour distance from the background that still counts as
  // background. Distance is straight-line distance in RGB, 0 to about 441.
  tolerance: number;
  // Pixels touching the removed area and closer to the background than this
  // are made partly transparent, to soften the edge.
  edgeTolerance: number;
}

export interface BackgroundResult {
  background: [number, number, number];
  // Share of the picture's pixels that were removed, 0 to 1.
  removedFraction: number;
}

const CHANNELS = 4; // RGBA
const OPAQUE = 255;

function median(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[sorted.length >> 1] ?? 0;
}

// The background colour is read from the picture, not assumed: the median of
// each channel along the four edges.
function borderColour(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): [number, number, number] {
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  const take = (x: number, y: number): void => {
    const at = (y * width + x) * CHANNELS;
    r.push(pixels[at] ?? 0);
    g.push(pixels[at + 1] ?? 0);
    b.push(pixels[at + 2] ?? 0);
  };
  for (let x = 0; x < width; x++) {
    take(x, 0);
    take(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    take(0, y);
    take(width - 1, y);
  }
  return [median(r), median(g), median(b)];
}

// Changes `pixels` in place.
export function removeBackground(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options: BackgroundOptions,
): BackgroundResult {
  const count = width * height;
  const background = borderColour(pixels, width, height);
  const [br, bg, bb] = background;
  if (count === 0) return { background, removedFraction: 0 };

  const distance = (index: number): number => {
    const at = index * CHANNELS;
    return Math.hypot(
      (pixels[at] ?? 0) - br,
      (pixels[at + 1] ?? 0) - bg,
      (pixels[at + 2] ?? 0) - bb,
    );
  };

  // Flood fill inwards from every border pixel that is background-coloured.
  const removed = new Uint8Array(count);
  const stack = new Int32Array(count);
  let top = 0;
  let removedCount = 0;
  const visit = (index: number): void => {
    if (removed[index] === 1 || distance(index) > options.tolerance) return;
    removed[index] = 1;
    removedCount++;
    stack[top++] = index;
  };
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (top > 0) {
    const index = stack[--top] ?? 0;
    const x = index % width;
    if (x > 0) visit(index - 1);
    if (x < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < count - width) visit(index + width);
  }

  // Soften the edge. A kept pixel that touches the removed area and is still
  // close to the background colour is a blend of creature and background:
  // give it matching transparency and take the background back out of it.
  const span = options.edgeTolerance - options.tolerance;
  for (let index = 0; index < count; index++) {
    const at = index * CHANNELS;
    if (removed[index] === 1) {
      pixels[at + 3] = 0;
      continue;
    }
    if (span <= 0) continue;
    const x = index % width;
    const touches =
      (x > 0 && removed[index - 1] === 1) ||
      (x < width - 1 && removed[index + 1] === 1) ||
      (index >= width && removed[index - width] === 1) ||
      (index < count - width && removed[index + width] === 1);
    if (!touches) continue;
    const d = distance(index);
    if (d >= options.edgeTolerance) continue;
    const alpha = Math.max(0, (d - options.tolerance) / span);
    if (alpha === 0) {
      pixels[at + 3] = 0;
      continue;
    }
    pixels[at] = br + ((pixels[at] ?? 0) - br) / alpha;
    pixels[at + 1] = bg + ((pixels[at + 1] ?? 0) - bg) / alpha;
    pixels[at + 2] = bb + ((pixels[at + 2] ?? 0) - bb) / alpha;
    pixels[at + 3] = Math.round(alpha * OPAQUE);
  }

  return { background, removedFraction: removedCount / count };
}
