// Turns the values in tuning.ts into CSS variables, so styles.css holds no
// numbers or colours of its own.

import { BARS, COLOURS, DRAWING, LAYOUT, TYPE } from "./tuning.ts";

const px = (value: number): string => `${value}px`;
const ms = (value: number): string => `${value}ms`;

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

const percent = (value: number): string => `${value}%`;

// A number's unit comes from the end of its name: "...Ms" is a time,
// "...Percent" a percentage, "...Opacity" and the names listed as unitless
// are plain numbers, and everything else is a length in pixels.
function group(
  prefix: string,
  values: Record<string, string | number>,
  unitless: readonly string[] = [],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    const name = `--${prefix}-${kebab(key)}`;
    if (typeof value === "string") out[name] = value;
    else if (unitless.includes(key) || key.endsWith("Opacity")) {
      out[name] = String(value);
    } else if (key.endsWith("Ms")) out[name] = ms(value);
    else if (key.endsWith("Percent")) out[name] = percent(value);
    else out[name] = px(value);
  }
  return out;
}

const variables: Record<string, string> = {
  ...group("layout", LAYOUT),
  ...group("bar", BARS),
  ...group("type", TYPE, ["lineHeight", "weightNormal", "weightBold"]),
  ...group("drawing", DRAWING),
  ...group("colour", COLOURS),
};

// Sets every variable on the given element, normally <html>.
export function applyTheme(element: HTMLElement): void {
  for (const [name, value] of Object.entries(variables)) {
    element.style.setProperty(name, value);
  }
}
