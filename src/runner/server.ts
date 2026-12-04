// The match server's routes (SPEC.md section 9). serve.ts listens with them.

import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";

import type { AdapterId } from "../../config/models.ts";
import { MATCHUPS } from "../../config/models.ts";
import type {
  ArtReady,
  BattleEvent,
  Creature,
  ModelAdapter,
  SideId,
} from "../../shared/types.ts";
import { createAdapter } from "../adapters/index.ts";
import { requestArt } from "../art/index.ts";
import { playMatch } from "./index.ts";
import {
  errorMessage,
  isMatchupName,
  MATCHUP_NAMES,
  newSeed,
  saveRecord,
} from "./record.ts";

const KEEP_ALIVE_MS = 10_000;

// Finished art, by id, for `GET /api/art/:id`. Held in memory, oldest out.
const ART_KEPT = 64;
const artStore = new Map<string, { mime: string; bytes: Uint8Array }>();

function keepArt(image: { mime: string; bytes: Uint8Array }): string {
  const id = randomUUID();
  artStore.set(id, image);
  for (const oldest of artStore.keys()) {
    if (artStore.size <= ART_KEPT) break;
    artStore.delete(oldest);
  }
  return id;
}

// A match the browser can walk away from. playMatch has no cancel option, so
// the server hands it adapters wrapped in this: once the match is cancelled,
// every further call is refused here and never reaches the model. playMatch
// then plays the rest as basic strikes, which costs nothing, and the result
// is thrown away.
interface Cancellation {
  cancelled: boolean;
  refusedCalls: number;
}

function guard(adapter: ModelAdapter, cancellation: Cancellation): ModelAdapter {
  const refuse = (): Promise<never> => {
    cancellation.refusedCalls++;
    return Promise.reject(new Error("The match was cancelled"));
  };
  return {
    id: adapter.id,
    designCreature: (brief, rejection) =>
      cancellation.cancelled ? refuse() : adapter.designCreature(brief, rejection),
    chooseMove: (view) =>
      cancellation.cancelled ? refuse() : adapter.chooseMove(view),
  };
}

export interface ServerOptions {
  // Replaces the adapter factory. For checks that need a slow or fake model.
  createAdapter?: (id: AdapterId, seed: string) => ModelAdapter;
}

export function createApp(options: ServerOptions = {}): Hono {
  const makeAdapter = options.createAdapter ?? createAdapter;
  const app = new Hono();

  app.get("/api/matchups", (c) => c.json(MATCHUP_NAMES));

  app.get("/api/art/:id", (c) => {
    const image = artStore.get(c.req.param("id"));
    if (image === undefined) return c.json({ error: "No such art" }, 404);
    return new Response(new Uint8Array(image.bytes), {
      headers: { "Content-Type": image.mime },
    });
  });

  app.get("/api/match/:matchup/events", (c) => {
    const matchup = c.req.param("matchup");
    if (!isMatchupName(matchup)) {
      return c.json(
        {
          error: `Unknown matchup "${matchup}". Known matchups: ${MATCHUP_NAMES.join(", ")}`,
        },
        404,
      );
    }
    const seed = c.req.query("seed") || newSeed();

    // Each side gets its own adapter seed (SPEC.md section 8). An adapter
    // that cannot be made fails the request before any stream opens.
    const adapters = {} as Record<SideId, ModelAdapter>;
    for (const side of ["a", "b"] as const) {
      const id = MATCHUPS[matchup][side];
      try {
        adapters[side] = makeAdapter(id, `${seed}:${side}`);
      } catch (error) {
        return c.json(
          {
            error:
              `Cannot play ${matchup}: the "${id}" adapter for side ${side} could not be created ` +
              `(${errorMessage(error)}). No match was started.`,
          },
          501,
        );
      }
    }

    const label = `${matchup} seed ${JSON.stringify(seed)}`;

    return streamSSE(c, async (stream) => {
      const cancellation: Cancellation = { cancelled: false, refusedCalls: 0 };
      let turn = 0;
      let finished = false;
      let disconnected: () => void = () => {};
      const disconnect = new Promise<void>((resolve) => (disconnected = resolve));

      stream.onAbort(() => {
        if (finished) return;
        cancellation.cancelled = true;
        console.log(
          `[match ${label}] the browser disconnected after turn ${turn}: no more model calls will be made`,
        );
        disconnected();
      });

      // Messages are written one after another, in the order they were sent.
      let queue: Promise<unknown> = Promise.resolve();
      const write = (text: () => Promise<unknown>): void => {
        queue = queue.then(() => (cancellation.cancelled ? undefined : text())).catch(() => {});
      };
      const send = (event: "battle" | "art", data: BattleEvent | ArtReady): void =>
        write(() => stream.writeSSE({ event, data: JSON.stringify(data) }));

      // A comment line, which an EventSource ignores, keeps the connection
      // open while nothing else is being sent.
      const keepAlive = setInterval(
        () => write(() => stream.write(": keep-alive\n\n")),
        KEEP_ALIVE_MS,
      );

      // Never awaited before the battle: art arrives whenever it is ready.
      const art: Promise<void>[] = [];
      const sendArt = async (side: SideId, creature: Creature): Promise<void> => {
        const image = await requestArt(creature).catch(() => null);
        const url = image === null ? null : `/api/art/${keepArt(image)}`;
        send("art", { side, url });
      };

      console.log(`[match ${label}] started`);
      try {
        const record = await playMatch({
          a: guard(adapters.a, cancellation),
          b: guard(adapters.b, cancellation),
          seed,
          onEvent(event) {
            if ("turn" in event) turn = event.turn;
            send("battle", event);
            if (event.type === "match_start" && !cancellation.cancelled) {
              art.push(sendArt("a", event.a), sendArt("b", event.b));
            }
          },
        });

        if (cancellation.cancelled) {
          console.log(
            `[match ${label}] abandoned: ${cancellation.refusedCalls} model calls were refused ` +
              `after the disconnect, and no record was saved`,
          );
          return;
        }

        const path = await saveRecord(matchup, record);
        console.log(`[match ${label}] winner ${record.winner}, saved ${path}`);

        // The stream closes after match_end and both art messages.
        await Promise.race([Promise.all(art), disconnect]);
        await queue;
      } catch (error) {
        console.error(`[match ${label}] failed: ${errorMessage(error)}`);
      } finally {
        finished = true;
        clearInterval(keepAlive);
      }
    });
  });

  return app;
}
