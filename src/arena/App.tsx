import { useEffect, useRef, useState } from "react";
import sampleEvents from "../../fixtures/sample-events.json";
import type { ArtReady, BattleEvent, SideId } from "../../shared/types.ts";
import { EventLog } from "./EventLog.tsx";
import { fetchMatchups } from "./matchups.ts";
import {
  describeMatchup,
  ownersFor,
  SAMPLE_OWNERS,
  UNKNOWN_OWNERS,
  type Owners,
} from "./owners.ts";
import { NO_ART, type ArtState } from "./Portrait.tsx";
import { SidePanel } from "./SidePanel.tsx";
import {
  isBattleEvent,
  openMatchStream,
  type MatchStream,
  type StreamEnd,
} from "./stream.ts";
import { usePlayback } from "./usePlayback.ts";

const SAMPLE: BattleEvent[] = (sampleEvents as unknown[]).filter(isBattleEvent);

type Matchups =
  | { status: "loading" }
  | { status: "ok"; names: string[] }
  | { status: "unreachable" };

interface Status {
  tone: "info" | "warning";
  text: string;
}

const NO_ART_YET: Record<SideId, ArtState> = { a: NO_ART, b: NO_ART };

const STREAM_END_STATUS: Record<StreamEnd, Status> = {
  complete: {
    tone: "info",
    text: "The match has been received in full and the stream is closed.",
  },
  error: {
    tone: "warning",
    text: "The match stream failed or was cut off. The page has closed it and will not reconnect. Press Start to begin a new match.",
  },
  bad_message: {
    tone: "warning",
    text: "The match stream sent something the page could not read. The page has closed it and will not reconnect. Press Start to begin a new match.",
  },
  stopped: { tone: "info", text: "Stopped. The stream is closed." },
};

export function App() {
  const playback = usePlayback();
  const { view } = playback;

  const [matchups, setMatchups] = useState<Matchups>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState("");
  const [live, setLive] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [art, setArt] = useState(NO_ART_YET);
  // Whose match is on screen. Null until one has been started.
  const [owners, setOwners] = useState<Owners | null>(null);
  const stream = useRef<MatchStream | null>(null);

  // Fill the picker. This is a plain request and starts no match.
  useEffect(() => {
    const controller = new AbortController();
    setMatchups({ status: "loading" });
    fetchMatchups(controller.signal).then(
      (names) => {
        if (names === null) {
          setMatchups({ status: "unreachable" });
          return;
        }
        setMatchups({ status: "ok", names });
        setSelected((current) =>
          names.includes(current) ? current : (names[0] ?? ""),
        );
      },
      () => {
        // Aborted: the effect was cleaned up, so there is nothing to show.
      },
    );
    return () => controller.abort();
  }, [attempt]);

  // Leaving the page closes the stream. It never opens one.
  useEffect(() => () => stream.current?.stop(), []);

  const busy = live || playback.playing;
  const canStart = !busy && matchups.status === "ok" && selected !== "";

  // The only caller of openMatchStream. See the rule at the top of stream.ts:
  // a match starts when the user presses Start and at no other time.
  function start(): void {
    if (!canStart) return;
    playback.reset();
    setArt(NO_ART_YET);
    const opened = openMatchStream(selected, {
      onBattle: (event: BattleEvent) => {
        if (event.type === "match_start") {
          setStatus({ tone: "info", text: `Receiving ${selected}.` });
        }
        playback.enqueue([event]);
      },
      onArt: (ready: ArtReady) =>
        setArt((current) => ({
          ...current,
          [ready.side]:
            ready.url === null
              ? { status: "failed" }
              : { status: "url", url: ready.url },
        })),
      onEnd: (why: StreamEnd) => {
        stream.current = null;
        setLive(false);
        setStatus(STREAM_END_STATUS[why]);
      },
    });
    if (opened === null) return;
    setOwners(ownersFor(selected));
    stream.current = opened;
    setLive(true);
    setStatus({
      tone: "info",
      text: `Started ${selected}. Waiting for the creatures to be designed.`,
    });
  }

  function playSample(): void {
    if (busy) return;
    playback.reset();
    setArt(NO_ART_YET);
    setOwners(SAMPLE_OWNERS);
    setStatus({
      tone: "info",
      text: "Playing the sample match from fixtures/sample-events.json. No server is involved.",
    });
    playback.enqueue(SAMPLE);
  }

  function stop(): void {
    playback.halt();
    if (stream.current !== null) stream.current.stop();
    else setStatus({ tone: "info", text: "Stopped." });
  }

  const winnerText =
    view.winner === null
      ? null
      : view.winner === "draw"
        ? "Draw"
        : `${view[view.winner]?.creature.name ?? `Side ${view.winner}`} wins`;

  return (
    <main className="page">
      <header className="header">
        <h1 className="title">Promptemon</h1>
        <span className="muted" data-testid="turn">
          {view.turn === null ? "No match playing" : `Turn ${view.turn}`}
        </span>
      </header>

      <section className="panel controls">
        <label className="control-label" htmlFor="matchup">
          Matchup
        </label>
        <select
          id="matchup"
          className="control"
          value={selected}
          disabled={busy || matchups.status !== "ok"}
          onChange={(event) => setSelected(event.target.value)}
        >
          {matchups.status === "ok" ? (
            matchups.names.map((name) => (
              <option key={name} value={name}>
                {describeMatchup(name)}
              </option>
            ))
          ) : (
            <option value="">
              {matchups.status === "loading"
                ? "Loading matchups"
                : "No server"}
            </option>
          )}
        </select>
        <button
          type="button"
          className="control primary"
          data-testid="start"
          disabled={!canStart}
          onClick={start}
        >
          Start
        </button>
        <button
          type="button"
          className="control"
          data-testid="sample"
          disabled={busy}
          onClick={playSample}
        >
          Play sample match
        </button>
        <button
          type="button"
          className="control"
          data-testid="stop"
          disabled={!busy}
          onClick={stop}
        >
          Stop
        </button>
      </section>

      {matchups.status === "unreachable" ? (
        <p className="notice warning" role="alert" data-testid="server-down">
          <span>
            The match server is not reachable, so live matches cannot be
            started. Run <code>npm run serve</code> and try again. The sample
            match still plays without it.
          </span>
          <button
            type="button"
            className="control"
            data-testid="retry"
            disabled={busy}
            onClick={() => setAttempt((count) => count + 1)}
          >
            Try again
          </button>
        </p>
      ) : null}

      {status === null ? null : (
        <p
          className={`notice ${status.tone}`}
          role="status"
          data-testid="status"
        >
          {status.text}
        </p>
      )}

      {winnerText === null ? null : (
        <p className="banner" data-testid="winner">
          {winnerText}
        </p>
      )}

      <div className="sides">
        <SidePanel side="a" view={view.a} art={art.a} owner={owners?.a ?? null} />
        <SidePanel side="b" view={view.b} art={art.b} owner={owners?.b ?? null} />
      </div>

      <EventLog lines={view.log} owners={owners ?? UNKNOWN_OWNERS} />
    </main>
  );
}
