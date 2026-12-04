import type { CSSProperties } from "react";
import { RULES, type SideId } from "../../shared/types.ts";
import { designingText, UNKNOWN_OWNER, type Owner } from "./owners.ts";
import type { Picture } from "./picture.ts";
import { Portrait } from "./Portrait.tsx";
import { ELEMENT_TINT } from "./tuning.ts";
import type { SideView } from "./view.ts";

interface BarProps {
  id: string;
  kind: "hp" | "energy";
  label: string;
  value: number | null;
  max: number;
}

function Bar({ id, kind, label, value, max }: BarProps) {
  const fraction = value === null || max <= 0 ? 0 : value / max;
  const percent = `${Math.min(1, Math.max(0, fraction)) * 100}%`;
  return (
    <div className="bar-row">
      <span className="bar-label">{label}</span>
      <div
        className={`bar bar-${kind}`}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value ?? undefined}
      >
        <div className="bar-fill" style={{ width: percent }} />
      </div>
      <span className="bar-value" data-testid={id}>
        {value === null ? "-" : value} / {max}
      </span>
    </div>
  );
}

interface SidePanelProps {
  side: SideId;
  view: SideView | null;
  picture: Picture;
  // Null before any match has been started.
  owner: Owner | null;
  // True while the stream is open and `match_start` has not arrived.
  designing: boolean;
}

export function SidePanel({
  side,
  view,
  picture,
  owner,
  designing,
}: SidePanelProps) {
  if (view === null) {
    return (
      <section className="panel side" data-testid={`side-${side}`}>
        <div className="side-details">
          <h2 className="side-name muted">Side {side.toUpperCase()}</h2>
          {owner === null ? null : (
            <p className="owner" data-testid={`owner-${side}`}>
              <span className="owner-caption">Owned by</span>{" "}
              <span className="owner-label" title={(owner ?? UNKNOWN_OWNER).modelId ?? undefined}>{owner.label}</span>
            </p>
          )}
          <p className="muted" data-testid={`waiting-${side}`}>
            {owner === null
              ? "No match has been started."
              : designing
                ? designingText(owner)
                : "No creature was received."}
          </p>
        </div>
      </section>
    );
  }
  const { creature } = view;
  const tint = { "--tint": ELEMENT_TINT[creature.element] } as CSSProperties;
  return (
    <section
      className={`panel side${view.fainted ? " fainted" : ""}`}
      data-testid={`side-${side}`}
      style={tint}
    >
      <Portrait
        creature={creature}
        picture={picture}
        testId={`portrait-${side}`}
      />
      <div className="side-details">
        <h2 className="side-name">
          {creature.name}
          <span className="element-tag">{creature.element}</span>
          {view.fainted ? <span className="fainted-tag">fainted</span> : null}
        </h2>
        <p className="owner" data-testid={`owner-${side}`}>
          <span className="owner-caption">
            Side {side.toUpperCase()}, owned by
          </span>{" "}
          <span className="owner-label" title={(owner ?? UNKNOWN_OWNER).modelId ?? undefined}>
            {(owner ?? UNKNOWN_OWNER).label}
          </span>
        </p>
        <Bar
          id={`hp-${side}`}
          kind="hp"
          label="Health"
          value={view.hp}
          max={creature.maxHp}
        />
        <Bar
          id={`energy-${side}`}
          kind="energy"
          label="Energy"
          value={view.energy}
          max={RULES.energyMax}
        />
      </div>
    </section>
  );
}
