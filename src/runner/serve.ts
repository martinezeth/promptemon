// npm run serve
//
// The match server the browser connects to (SPEC.md section 9). The arena's
// dev server passes `/api` requests through to it.

import { serve } from "@hono/node-server";

import { createApp } from "./server.ts";

const PORT = 8787;
// The same name the arena's dev server passes `/api` to. Local only.
const HOSTNAME = "localhost";

const server = serve({ fetch: createApp().fetch, port: PORT, hostname: HOSTNAME }, () => {
  console.log(`Promptemon match server listening on http://${HOSTNAME}:${PORT}`);
});

server.on("error", (error) => {
  console.error(`The match server could not start: ${error.message}`);
  process.exit(1);
});
