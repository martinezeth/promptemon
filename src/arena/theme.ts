// Turns the values in tuning.ts into CSS variables, so styles.css holds no
// numbers or colours of its own.

import { BARS, COLOURS, LAYOUT, TYPE } from "./tuning.ts";

const px = (value: number): string => `${value}px`;
const ms = (value: number): string => `${value}ms`;

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function group(
  prefix: string,
  values: Record<string, string | number>,
  unit: (value: number) => string,
  unitless: readonly string[] = [],
  inMs: readonly string[] = [],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    const name = `--${prefix}-${kebab(key)}`;
    if (typeof value === "string") out[name] = value;
    else if (unitless.includes(key)) out[name] = String(value);
    else if (inMs.includes(key)) out[name] = ms(value);
    else out[name] = unit(value);
  }
  return out;
}

const variables: Record<string, string> = {
  ...group("layout", LAYOUT, px, ["faintedOpacity"]),
  ...group("bar", BARS, px, [], ["transitionMs"]),
  ...group("type", TYPE, px, ["lineHeight", "weightNormal", "weightBold"]),
  ...group("colour", COLOURS, px),
};

// Sets every variable on the given element, normally <html>.
export function applyTheme(element: HTMLElement): void {
  for (const [name, value] of Object.entries(variables)) {
    element.style.setProperty(name, value);
  }
}
