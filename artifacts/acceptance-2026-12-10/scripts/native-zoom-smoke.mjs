/* global window */
/**
 * 原生缩放链路冒烟预检（不属于产品代码，仅用于本轮实机验收的宿主自检）。
 * 验证：xvfb 下有头 Chromium 可启动、CDP 可设真实外窗口、xdotool 可按窗口类找到窗口并发送原生 Ctrl+plus。
 * 合成数据标注：不涉及业务数据。
 */
import { execFileSync } from "node:child_process";

import { chromium } from "@playwright/test";

const WINDOW_CLASS = "riskflow-zoom-smoke";

const xdotool = (...args) => execFileSync("xdotool", args, { encoding: "utf8" }).trim();

const browser = await chromium.launch({
  headless: false,
  args: [`--class=${WINDOW_CLASS}`, "--window-position=0,0", "--window-size=1280,720"],
});
const context = await browser.newContext({ viewport: null });
const page = await context.newPage();
await page.goto("about:blank");

const cdp = await context.newCDPSession(page);
const { windowId } = await cdp.send("Browser.getWindowForTarget");
await cdp.send("Browser.setWindowBounds", {
  windowId,
  bounds: { windowState: "normal", left: 0, top: 0, width: 1280, height: 720 },
});
const bounds = await cdp.send("Browser.getWindowForTarget");

const found = xdotool("search", "--onlyvisible", "--class", WINDOW_CLASS).split("\n").filter(Boolean);
const geometry = xdotool("getwindowgeometry", found[0] ?? "");

const before = await page.evaluate(() => ({ outer: window.outerWidth, inner: window.innerWidth }));
xdotool("key", "--window", found[0], "ctrl+0");
for (let i = 0; i < 5; i += 1) xdotool("key", "--window", found[0], "ctrl+plus");
await page.waitForTimeout(500);
const after = await page.evaluate(() => ({ outer: window.outerWidth, inner: window.innerWidth }));

await browser.close();

console.log(
  JSON.stringify(
    {
      windowId,
      bounds: bounds.bounds,
      xdotoolWindows: found.length,
      geometry,
      before,
      after,
      zoomApplied: after.inner < before.inner,
    },
    null,
    2,
  ),
);
