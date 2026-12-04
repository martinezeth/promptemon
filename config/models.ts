export const MODELS = {
  claude: { id: "claude-opus-5-5", design: "high", turn: "low" },
  gemini: { id: "gemini-4-neon", design: "medium", turn: "low" },
  gpt: { id: "gpt-6.2-astra", design: "xhigh", turn: "low" },
  art: { id: "gpt-image-2.6-sunburst" },
} as const;

export type AdapterId = Exclude<keyof typeof MODELS, "art"> | "dummy";

export const MATCHUPS = {
  "claude-vs-gemini": { a: "claude", b: "gemini" },
  "claude-vs-gpt": { a: "claude", b: "gpt" },
  "dummy-vs-dummy": { a: "dummy", b: "dummy" },
} as const satisfies Record<string, Record<"a" | "b", AdapterId>>;

export const TURN_TIMEOUT_MS = 14_000;
export const DESIGN_TIMEOUT_MS = 60_000;
