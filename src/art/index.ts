// Server half of the art pipeline (SPEC.md section 10, steps 1 and 2).
//
// requestArt builds the prompt, calls the image API and returns the picture's
// bytes. It never throws: any failure at all gives null, and the arena then
// shows a silhouette. The API key stays in this process. Nothing here runs at
// import time, and nothing here writes the key or an API error message to
// the log, because an authentication error message can quote part of the key.
//
// The request and response shapes follow the installed SDK's own types,
// node_modules/openai/resources/images.d.ts (openai 7.68.0).

import { readFile } from "node:fs/promises";
import OpenAI from "openai";
import { MODELS } from "../../config/models.ts";
import type { Creature } from "../../shared/types.ts";

// The longest one picture may take, from the start of requestArt to its
// answer. After this the call is abandoned and requestArt returns null, so a
// hung image call cannot hold the match stream open.
const ART_TIMEOUT_MS = 90_000;

// The smallest of the standard sizes the SDK documents for the GPT image
// models, and the cheapest quality. The arena shows the picture small.
const ART_SIZE = "1024x1024";
const ART_QUALITY = "low";

// PNG is lossless, so the flat background stays one colour and the browser
// can remove it cleanly. A lossy format would speckle it.
const ART_FORMAT = "png";

const SUFFIX_FILE = new URL(
  "../../fixtures/art-style-suffix.txt",
  import.meta.url,
);

type Art = { mime: string; bytes: Uint8Array };

// The file types a browser can decode, recognised by their first bytes.
function sniffMime(bytes: Uint8Array): string | null {
  const starts = (offset: number, ...signature: number[]): boolean =>
    signature.every((byte, index) => bytes[offset + index] === byte);
  if (starts(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return "image/png";
  }
  if (starts(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0, 0x52, 0x49, 0x46, 0x46) && starts(8, 0x57, 0x45, 0x42, 0x50)) {
    return "image/webp";
  }
  return null;
}

// Why a call failed, in words that are safe to log.
function describeFailure(error: unknown): string {
  if (error instanceof OpenAI.APIError) {
    const parts = [
      `status ${error.status ?? "none"}`,
      error.type ? `type ${error.type}` : "",
      error.code ? `code ${error.code}` : "",
    ];
    return `image API error (${parts.filter(Boolean).join(", ")})`;
  }
  if (error instanceof Error) return error.name;
  return "unknown error";
}

async function generate(creature: Creature, signal: AbortSignal): Promise<Art> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new ArtFailure("OPENAI_API_KEY is not set");

  // Step 1: the creature's description plus the fixed style suffix. The
  // suffix asks for the plain single-colour background and keeps that colour
  // out of the creature.
  let suffix: string;
  try {
    suffix = (await readFile(SUFFIX_FILE, "utf8")).trim();
  } catch {
    throw new ArtFailure("the style suffix file could not be read");
  }
  if (suffix === "") throw new ArtFailure("the style suffix file is empty");
  const prompt = `${creature.description.trim()}\n\n${suffix}`;

  // Step 2: one image, no retries. A retry would be a second paid call.
  const client = new OpenAI({ apiKey, maxRetries: 0 });
  const response = await client.images.generate(
    {
      model: MODELS.art.id,
      prompt,
      n: 1,
      size: ART_SIZE,
      quality: ART_QUALITY,
      background: "opaque",
      output_format: ART_FORMAT,
    },
    { signal, timeout: ART_TIMEOUT_MS },
  );

  const encoded = response.data?.[0]?.b64_json;
  if (typeof encoded !== "string" || encoded === "") {
    throw new ArtFailure("the image API returned no image data");
  }
  const bytes = new Uint8Array(Buffer.from(encoded, "base64"));
  const mime = sniffMime(bytes);
  if (mime === null) {
    throw new ArtFailure("the image API returned data that is not an image");
  }
  return { mime, bytes };
}

// A failure of our own, whose message is safe to log as it is.
class ArtFailure extends Error {}

export async function requestArt(
  creature: Creature,
): Promise<{ mime: string; bytes: Uint8Array } | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new ArtFailure(`no picture after ${ART_TIMEOUT_MS} ms`));
      }, ART_TIMEOUT_MS);
    });
    const picture = generate(creature, controller.signal);
    // If the timer wins, the abandoned call may still reject later.
    picture.catch(() => {});
    return await Promise.race([picture, timedOut]);
  } catch (error) {
    try {
      const reason =
        error instanceof ArtFailure ? error.message : describeFailure(error);
      console.warn(`[art] no picture: ${reason}`);
    } catch {
      // Logging must not be able to make requestArt throw.
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}
