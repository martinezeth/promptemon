// Shows queued battle events one at a time, in the order they were given,
// with a pause after each taken from tuning.ts. The same queue serves the
// sample fixture, which arrives all at once, and the live stream, which
// arrives an event at a time. Nothing is ever shown before it was queued and
// nothing queued is skipped, unless the queue is thrown away by halt or
// reset.
//
// Playback can be held: `match_start` is still shown, so the creatures are
// on the page, and everything after it waits in the queue until release.
// The page holds a live match until both pictures are ready. Holding only
// delays what is shown. It has no effect on the stream.

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { BattleEvent } from "../../shared/types.ts";
import { PLAYBACK } from "./tuning.ts";
import { applyEvent, EMPTY_VIEW, type ArenaView } from "./view.ts";

type Step = { kind: "event"; event: BattleEvent } | { kind: "reset" };

function reduce(view: ArenaView, step: Step): ArenaView {
  return step.kind === "reset" ? EMPTY_VIEW : applyEvent(view, step.event);
}

export interface Playback {
  view: ArenaView;
  // True while events are still waiting to be shown.
  playing: boolean;
  enqueue(events: readonly BattleEvent[]): void;
  // From now on, show nothing after `match_start` until release.
  hold(): void;
  // Ends a hold and plays what has been queued. Safe when not held.
  release(): void;
  // Clears the queue, any hold and the view.
  reset(): void;
  // Clears the queue and any hold, and keeps what is on screen.
  halt(): void;
}

export function usePlayback(): Playback {
  const [view, dispatch] = useReducer(reduce, EMPTY_VIEW);
  const [playing, setPlaying] = useState(false);
  const queue = useRef<BattleEvent[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);

  const pump = useCallback((): void => {
    timer.current = null;
    const event = queue.current[0];
    if (event === undefined) {
      setPlaying(false);
      return;
    }
    // Held: leave it queued. Release calls pump again.
    if (held.current && event.type !== "match_start") return;
    queue.current.shift();
    dispatch({ kind: "event", event });
    timer.current = setTimeout(
      pump,
      PLAYBACK.holdMs[event.type] / PLAYBACK.speed,
    );
  }, []);

  const halt = useCallback((): void => {
    queue.current = [];
    held.current = false;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    setPlaying(false);
  }, []);

  const enqueue = useCallback(
    (events: readonly BattleEvent[]): void => {
      if (events.length === 0) return;
      queue.current.push(...events);
      setPlaying(true);
      if (timer.current === null) pump();
    },
    [pump],
  );

  const hold = useCallback((): void => {
    held.current = true;
  }, []);

  const release = useCallback((): void => {
    if (!held.current) return;
    held.current = false;
    if (timer.current === null) pump();
  }, [pump]);

  const reset = useCallback((): void => {
    halt();
    dispatch({ kind: "reset" });
  }, [halt]);

  useEffect(() => halt, [halt]);

  return { view, playing, enqueue, hold, release, reset, halt };
}
