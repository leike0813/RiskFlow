import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const dir = path.dirname(fileURLToPath(import.meta.url));
const webNodeModules = path.resolve(dir, "../../apps/web/node_modules");

export default defineConfig({
  root: dir,
  base: "./",
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^react-dom(\/.*)?$/,
        replacement: `${path.join(webNodeModules, "react-dom")}$1`,
      },
      {
        find: /^react(\/.*)?$/,
        replacement: `${path.join(webNodeModules, "react")}$1`,
      },
    ],
  },
  build: {
    outDir: path.join(dir, "dist"),
    emptyOutDir: true,
    sourcemap: false,
  },
});
