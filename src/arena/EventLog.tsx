import { useEffect, useRef } from "react";
import { reasonSpeaker, type Owners } from "./owners.ts";
import type { LogLine } from "./view.ts";

interface EventLogProps {
  lines: readonly LogLine[];
  owners: Owners;
}

export function EventLog({ lines, owners }: EventLogProps) {
  const list = useRef<HTMLOListElement>(null);

  // Keep the newest line in view.
  useEffect(() => {
    const element = list.current;
    if (element !== null) element.scrollTop = element.scrollHeight;
  }, [lines.length]);

  return (
    <section className="panel">
      <h2 className="panel-title">Event log</h2>
      {lines.length === 0 ? (
        <p className="muted">Nothing has happened yet.</p>
      ) : null}
      <ol className="log" ref={list} data-testid="log" aria-live="polite">
        {lines.map((line) => (
          <li
            key={line.id}
            className={`log-line log-${line.kind}`}
            data-kind={line.kind}
            data-side={line.side ?? undefined}
          >
            <span className="log-turn">
              {line.turn === null ? "Start" : `Turn ${line.turn}`}
            </span>
            <span className="log-body">
              <span className="log-text">{line.text}</span>
              {line.detail === undefined ? null : (
                <span className="log-detail">{line.detail}</span>
              )}
              {line.reason === undefined || line.side === null ? null : (
                <span className="log-detail log-reason">
                  <span className="log-speaker">
                    {reasonSpeaker(owners[line.side])}:
                  </span>{" "}
                  {line.reason}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
