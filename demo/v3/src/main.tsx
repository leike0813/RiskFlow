import React from "react";
import { createRoot } from "react-dom/client";
import "./theme/tokens.css";
import "./theme/global.css";
import { App } from "./App";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root mount container");
}

createRoot(rootEl).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
