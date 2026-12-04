// The live match stream (SPEC.md section 9).
//
// THE RULE THIS FILE EXISTS TO KEEP: the browser never reconnects by itself.
//
// Opening `GET /api/match/:matchup/events` starts a match, and a real match
// makes paid model calls. A browser EventSource reconnects on its own
// whenever the connection drops, including when the server closes the stream
// normally at the end of a match. A reconnect would therefore start a second
// match nobody asked for. So:
//
//   1. This is the only file in src/arena/ that constructs an EventSource,
//      and it does so in exactly one place, inside openMatchStream.
//   2. openMatchStream is called only from the Start button's click handler.
//      Never call it from an effect, a timer or a retry loop.
//   3. The `error` handler calls close() before it does anything else. An
//      EventSource fires `error` before every automatic reconnect, so a
//      closed source at that point means no reconnect can happen. This is
//      the backstop: it holds even if every other check here is wrong.
//   4. After `match_end` and an `art` message for both sides, the page
//      closes the stream itself, without waiting for the server.
//   5. A message that cannot be read closes the stream too.
//   6. While a stream is open, openMatchStream refuses to open another.
//
// In every case close() runs before any handler from the page, so an
// exception in page code cannot leave the stream open.

import type { ArtReady, BattleEvent, SideId } from "../../shared/types.ts";

export type StreamEnd =
  | "complete" // match_end and both art messages arrived
  | "error" // the connection failed or dropped
  | "bad_message" // a message was not a BattleEvent or an ArtReady
  | "stopped"; // the page closed it (Stop button or leaving the page)

export interface MatchStreamHandlers {
  onBattle(event: BattleEvent): void;
  onArt(art: ArtReady): void;
  // Called exactly once. The stream is already closed when this runs.
  onEnd(why: StreamEnd): void;
}

export interface MatchStream {
  // Closes the stream. Safe to call more than once.
  stop(): void;
}

const BATTLE_EVENT_TYPES: ReadonlySet<string> = new Set<BattleEvent["type"]>([
  "match_start",
  "turn_start",
  "move_used",
  "miss",
  "hit",
  "faint",
  "match_end",
]);

const SIDES: readonly SideId[] = ["a", "b"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// A light check that a parsed message is a battle event. The server and the
// engine own the exact shape. This only keeps junk out of the page.
export function isBattleEvent(value: unknown): value is BattleEvent {
  return (
    isRecord(value) &&
    typeof value.type === "string" &&
    BATTLE_EVENT_TYPES.has(value.type)
  );
}

export function isArtReady(value: unknown): value is ArtReady {
  return (
    isRecord(value) &&
    (value.side === "a" || value.side === "b") &&
    (typeof value.url === "string" || value.url === null)
  );
}

function parse(data: unknown): unknown {
  if (typeof data !== "string") return undefined;
  try {
    return JSON.parse(data) as unknown;
  } catch {
    return undefined;
  }
}

export function matchStreamUrl(matchup: string): string {
  return `/api/match/${encodeURIComponent(matchup)}/events`;
}

// At most one stream is open at a time, across the whole page.
let open: MatchStream | null = null;

export function isMatchStreamOpen(): boolean {
  return open !== null;
}

// Starts a match on the server and streams it. Returns null, and starts
// nothing, if a stream is already open. Call only from the Start button.
export function openMatchStream(
  matchup: string,
  handlers: MatchStreamHandlers,
): MatchStream | null {
  if (open !== null) return null;

  // The one and only EventSource. See the rule at the top of this file.
  const source = new EventSource(matchStreamUrl(matchup));

  let ended = false;
  let matchEnded = false;
  const artSides = new Set<SideId>();

  const end = (why: StreamEnd): void => {
    source.close(); // first, always, and harmless when already closed
    if (ended) return;
    ended = true;
    if (open === stream) open = null;
    handlers.onEnd(why);
  };

  const stream: MatchStream = { stop: () => end("stopped") };
  open = stream;

  // Fired on any failure and before every automatic reconnect.
  source.onerror = () => end("error");

  const isComplete = (): boolean =>
    matchEnded && SIDES.every((side) => artSides.has(side));

  source.addEventListener("battle", (message: MessageEvent<unknown>) => {
    if (ended) return;
    const event = parse(message.data);
    if (!isBattleEvent(event)) {
      end("bad_message");
      return;
    }
    if (event.type === "match_end") matchEnded = true;
    const complete = isComplete();
    if (complete) source.close(); // before any page code runs
    try {
      handlers.onBattle(event);
    } finally {
      if (complete) end("complete");
    }
  });

  source.addEventListener("art", (message: MessageEvent<unknown>) => {
    if (ended) return;
    const art = parse(message.data);
    if (!isArtReady(art)) {
      end("bad_message");
      return;
    }
    artSides.add(art.side);
    const complete = isComplete();
    if (complete) source.close(); // before any page code runs
    try {
      handlers.onArt(art);
    } finally {
      if (complete) end("complete");
    }
  });

  return stream;
}
