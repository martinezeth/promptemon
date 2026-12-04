// Shows queued battle events one at a time, with a pause after each taken
// from tuning.ts. The same queue serves the sample fixture, which arrives all
// at once, and the live stream, which arrives an event at a time.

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
  // Clears the queue and the view.
  reset(): void;
  // Clears the queue and keeps what is on screen.
  halt(): void;
}

export function usePlayback(): Playback {
  const [view, dispatch] = useReducer(reduce, EMPTY_VIEW);
  const [playing, setPlaying] = useState(false);
  const queue = useRef<BattleEvent[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pump = useCallback((): void => {
    timer.current = null;
    const event = queue.current.shift();
    if (event === undefined) {
      setPlaying(false);
      return;
    }
    dispatch({ kind: "event", event });
    timer.current = setTimeout(
      pump,
      PLAYBACK.holdMs[event.type] / PLAYBACK.speed,
    );
  }, []);

  const halt = useCallback((): void => {
    queue.current = [];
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

  const reset = useCallback((): void => {
    halt();
    dispatch({ kind: "reset" });
  }, [halt]);

  useEffect(() => halt, [halt]);

  return { view, playing, enqueue, reset, halt };
}
