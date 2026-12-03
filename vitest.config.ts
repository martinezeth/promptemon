import { defineConfig } from "vitest/config";

// Separate from vite.config.ts on purpose: the arena's root is src/arena,
// and the tests run in Node from the repo root.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
