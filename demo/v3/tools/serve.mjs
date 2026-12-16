import http from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(dir, "../dist");
const port = Number(process.env.RF_SHOWCASE_PORT ?? 5330);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
};

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
  let rel = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, "");
  if (!rel) rel = "index.html";
  let fullPath = path.join(distDir, rel);
  if (!existsSync(fullPath) || statSync(fullPath).isDirectory()) {
    fullPath = path.join(distDir, "index.html");
  }
  const ext = path.extname(fullPath);
  res.writeHead(200, { "Content-Type": MIME[ext] ?? "application/octet-stream" });
  createReadStream(fullPath).pipe(res);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`RiskFlow v3 showcase serving at http://127.0.0.1:${port}/`);
});
