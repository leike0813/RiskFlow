import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(dir, "../../..");
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(repoRoot, "node_modules/@playwright/test"));

const PORT = 5331;
const BASE = `http://127.0.0.1:${PORT}`;
const REPORT_DIR = path.resolve(dir, "../screenshots/report");
const PAPER_DIR = path.resolve(dir, "../screenshots/paper");

const CHROMIUM_CANDIDATES = [
  path.join(homedir(), ".cache/ms-playwright/chromium-1243/chrome-linux64/chrome"),
  path.join(homedir(), ".cache/ms-playwright/chromium-1223/chrome-linux64/chrome"),
  "/usr/bin/google-chrome",
];

function resolveBrowser() {
  for (const candidate of CHROMIUM_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("未找到本机 Chromium 浏览器");
}

async function waitForServer(url, attempts = 50) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // waiting
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`静态服务未在预期时间内就绪: ${url}`);
}

/**
 * 8 张端到端核心展示截图：
 * - report（1440×900 @2x）：适合项目进展报告/PPT 演示（S1 与 F1 展示完整停靠区，其余重图表页给足主区画布）
 * - paper（1280×800 @2x）：适合学术论文单栏/跨栏插图（统一高对比度紧凑构图，确保缩印后字迹清晰）
 */
const REPORT_SHOTS = [
  ["01-overview-board.png", "/overview?mode=simple&dock=1&capture=1"],
  ["02-materials-monitoring.png", "/projects/documents?unit=GB-SU-02&proc=GB-EP-01&mode=simple&dock=0&capture=1"],
  ["03-identification.png", "/identification?unit=GB-SU-02&proc=GB-EP-01&mode=simple&dock=0&capture=1"],
  ["04-assessment-matrix.png", "/assessment?unit=GB-SU-02&proc=GB-EP-01&mode=simple&dock=0&capture=1"],
  ["05-response-warning.png", "/warnings?unit=GB-SU-02&proc=GB-EP-01&mode=simple&dock=0&capture=1"],
  ["06-decision-queue.png", "/decisions?mode=full&dock=1&dockTab=todo&capture=1"],
  ["07-trace-chain.png", "/trace/R-GB-001?mode=full&dock=0&capture=1"],
  ["08-quality-summary.png", "/assessment/quality?mode=full&dock=0&capture=1"],
];

const PAPER_SHOTS = [
  ["01-overview-board.png", "/overview?mode=simple&dock=1&capture=1"],
  ["02-materials-monitoring.png", "/projects/documents?unit=GB-SU-02&proc=GB-EP-01&mode=simple&dock=0&capture=1"],
  ["03-identification.png", "/identification?unit=GB-SU-02&proc=GB-EP-01&mode=simple&dock=0&capture=1"],
  ["04-assessment-matrix.png", "/assessment?unit=GB-SU-02&proc=GB-EP-01&mode=simple&dock=0&capture=1"],
  ["05-response-warning.png", "/warnings?unit=GB-SU-02&proc=GB-EP-01&mode=simple&dock=0&capture=1"],
  ["06-decision-queue.png", "/decisions?mode=full&dock=0&capture=1"],
  ["07-trace-chain.png", "/trace/R-GB-001?mode=full&dock=0&capture=1"],
  ["08-quality-summary.png", "/assessment/quality?mode=full&dock=0&capture=1"],
];

mkdirSync(REPORT_DIR, { recursive: true });
mkdirSync(PAPER_DIR, { recursive: true });

const server = spawn(process.execPath, [path.join(dir, "serve.mjs")], {
  env: { ...process.env, RF_SHOWCASE_PORT: String(PORT) },
  stdio: "ignore",
});

let exitCode = 0;
try {
  await waitForServer(`${BASE}/`);
  const browser = await chromium.launch({ executablePath: resolveBrowser() });
  try {
    async function captureSuite(label, outDir, viewport, shots) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
      });

      for (const [filename, hashPath] of shots) {
        await page.setViewportSize(viewport);
        const url = `${BASE}/#${hashPath}`;
        await page.goto(url, { waitUntil: "networkidle" });
        await page.waitForTimeout(160);
        // 若主画布底部仍有少量图表/卡片超出默认高度，自动增高视口（上限 1140px）确保零底部裁切
        const neededH = await page.evaluate(() => {
          const main = document.querySelector(".rf-main");
          if (!main) return 0;
          const extra = Math.max(0, main.scrollHeight - main.clientHeight);
          return extra > 4 && extra < 280 ? window.innerHeight + extra + 8 : window.innerHeight;
        });
        if (neededH > viewport.height) {
          await page.setViewportSize({ width: viewport.width, height: Math.min(1140, neededH) });
          await page.waitForTimeout(120);
        }
        await page.evaluate(() => {
          const main = document.querySelector(".rf-main");
          if (main) main.scrollTop = 0;
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });
        const overflow = await page.evaluate(() => {
          return document.documentElement.scrollWidth > window.innerWidth + 1;
        });
        if (overflow) {
          throw new Error(`[${label}] ${filename} 存在横向溢出滚动条`);
        }
        await page.screenshot({ path: path.join(outDir, filename) });
        const finalVp = page.viewportSize();
        console.log(`[${label}] 已导出 ${filename} (${finalVp.width}x${finalVp.height} @2x)`);
      }

      if (errors.length > 0) {
        throw new Error(`[${label}] 页面运行存在错误:\n${errors.join("\n")}`);
      }
      await context.close();
    }

    await captureSuite("report", REPORT_DIR, { width: 1440, height: 920 }, REPORT_SHOTS);
    await captureSuite("paper", PAPER_DIR, { width: 1320, height: 860 }, PAPER_SHOTS);
  } finally {
    await browser.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  exitCode = 1;
} finally {
  server.kill();
}
process.exit(exitCode);
