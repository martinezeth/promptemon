import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { applyTheme } from "./theme.ts";

const root = document.getElementById("root");
if (root === null) throw new Error("index.html has no #root element");

applyTheme(document.documentElement);

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
