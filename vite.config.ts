import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const repoRoot = fileURLToPath(new URL(".", import.meta.url));

// The arena lives in src/arena (SPEC.md section 3). It imports shared/ and
// fixtures/ from the repo root, so the dev server must be allowed to serve
// files from there. /api goes to the match server (SPEC.md section 9).
export default defineConfig({
  root: fileURLToPath(new URL("src/arena", import.meta.url)),
  plugins: [react()],
  server: {
    fs: { allow: [repoRoot] },
    proxy: {
      "/api": "http://localhost:8787",
    },
  },
  build: {
    outDir: fileURLToPath(new URL("dist", import.meta.url)),
    emptyOutDir: true,
  },
});
