/* global window, document, getComputedStyle */
/**
 * A 轮原生缩放补充取证：各窗口 × 缩放组合下是否存在横向溢出或被裁内容（不属于产品代码）。
 *
 * 背景：simplified-workflow-native-zoom.mjs 的收尾门禁要求「至少一个组合实际改变局部二维区域
 * scrollLeft」，本轮未成立。本脚本量化记录：文档是否横向溢出、是否存在可横向滚动区域、
 * 以及有多少可见元素超出视口右缘且没有可滚动祖先（即横向不可达）。
 * 合成数据标注：合成样本，待甲方复核。
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

import { chromium } from "@playwright/test";

import { startBusinessBrowserServer } from "../../../apps/web/test/browser/business-server.mjs";

const WINDOW_CLASS = "riskflow-zoom-overflow";
const WINDOWS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
const ZOOMS = [
  { percent: 100, steps: 0 },
  { percent: 200, steps: 5 },
];

const xdotool = (...args) => execFileSync("xdotool", args, { encoding: "utf8" }).trim();

const server = await startBusinessBrowserServer({
  dashboardAcceptance: true,
  searchDockAcceptance: true,
});

const browser = await chromium.launch({
  headless: false,
  args: ["--class=" + WINDOW_CLASS, "--window-position=0,0"],
});
const context = await browser.newContext({ viewport: null, ignoreHTTPSErrors: true });
const page = await context.newPage();

const login = async (targetPath) => {
  await page.goto(server.origin + targetPath);
  const gate = page.locator('input[name="loginName"]');
  const needsLogin = await gate
    .waitFor({ state: "visible", timeout: 30_000 })
    .then(
      () => true,
      () => false,
    );
  if (needsLogin) {
    await gate.fill(server.operatorLogin);
    await page.getByLabel("密码").fill(server.accountPassword);
    await page.getByRole("button", { name: "登录", exact: true }).click();
  }
  await page.waitForTimeout(3_000);
};

const scopeRef =
  server.assessStartInput.spatialScopeRef.reference.entityId +
  "@" +
  server.assessStartInput.spatialScopeRef.reference.versionId;

const surfaces = [
  {
    key: "scope",
    path: "/scope?project=" + server.projectId,
    wait: '[data-scope-ribbon="true"]',
  },
  {
    key: "assessment",
    path: "/assessment?project=" + server.projectId + "&scopeRef=" + encodeURIComponent(scopeRef),
    wait: '[data-observation-compare="true"], [data-missing-items="true"]',
  },
  {
    key: "warnings-tasks",
    path: "/warnings/tasks?project=" + server.projectId,
    wait: "main",
  },
];

const measure = () =>
  page.evaluate(() => {
    const doc = document.documentElement;
    const innerWidth = window.innerWidth;
    const scrollers = [...document.querySelectorAll("div, section, ul, table")].filter((el) => {
      if (el.clientWidth <= 0 || el.scrollWidth <= el.clientWidth) return false;
      const ox = getComputedStyle(el).overflowX;
      return ox === "auto" || ox === "scroll";
    });
    let scrolled = false;
    let scrollerInfo = null;
    if (scrollers.length > 0) {
      const target = scrollers[0];
      const before = target.scrollLeft;
      target.scrollLeft = Math.min(target.scrollWidth - target.clientWidth, 240);
      const after = target.scrollLeft;
      target.scrollLeft = before;
      scrolled = after !== before;
      scrollerInfo = {
        tag: target.tagName,
        className: String(target.className).slice(0, 80),
        before,
        after,
      };
    }
    const hasScrollableAncestor = (el) => {
      let parent = el.parentElement;
      while (parent !== null) {
        const ox = getComputedStyle(parent).overflowX;
        if (ox === "auto" || ox === "scroll") return true;
        parent = parent.parentElement;
      }
      return false;
    };
    let clippedCount = 0;
    let maxOverflow = 0;
    let worst = null;
    for (const el of document.querySelectorAll("body *")) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const over = rect.right - innerWidth;
      if (over > 1 && !hasScrollableAncestor(el)) {
        clippedCount += 1;
        if (over > maxOverflow) {
          maxOverflow = over;
          worst = {
            tag: el.tagName,
            className: String(el.className).slice(0, 80),
            overflowPx: Math.round(over),
          };
        }
      }
    }
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      docScrollWidth: doc.scrollWidth,
      docClientWidth: doc.clientWidth,
      docOverflowX: doc.scrollWidth > doc.clientWidth,
      scrollerCount: scrollers.length,
      scrolled,
      scrollerInfo,
      clippedCount,
      maxOverflowPx: Math.round(maxOverflow),
      worst,
    };
  });

const results = [];

await login(surfaces[0].path);

for (const windowSize of WINDOWS) {
  for (const zoom of ZOOMS) {
    const cdp = await context.newCDPSession(page);
    const { windowId } = await cdp.send("Browser.getWindowForTarget");
    await cdp.send("Browser.setWindowBounds", {
      windowId,
      bounds: { windowState: "normal", left: 0, top: 0, width: windowSize.width, height: windowSize.height },
    });
    const bounds = await cdp.send("Browser.getWindowForTarget");
    const found = xdotool("search", "--onlyvisible", "--class", WINDOW_CLASS)
      .split("\n")
      .filter(Boolean);
    xdotool("key", "--window", found[0], "ctrl+0");
    for (let step = 0; step < zoom.steps; step += 1) {
      xdotool("key", "--window", found[0], "ctrl+plus");
    }
    await page.waitForTimeout(800);
    for (const surface of surfaces) {
      await page.goto(server.origin + surface.path);
      await page.locator(surface.wait).first().waitFor({ state: "attached", timeout: 30_000 }).catch(() => null);
      await page.waitForTimeout(1_500);
      results.push({
        window: windowSize.width + "x" + windowSize.height,
        zoomPercent: zoom.percent,
        outerBounds: bounds.bounds,
        surface: surface.key,
        measurement: await measure(),
      });
    }
    await cdp.detach();
  }
}

await browser.close();
await server.close();

const record = {
  qualification: "合成样本，待甲方复核",
  command: "xvfb-run -a -s '-screen 0 2560x1440x24' node artifacts/acceptance-2026-12-10/scripts/native-zoom-overflow.mjs",
  date: new Date().toISOString(),
  results,
};

writeFileSync(
  "artifacts/acceptance-2026-12-10/evidence/native-zoom-overflow.json",
  JSON.stringify(record, null, 2) + "\n",
);

console.log(JSON.stringify({ combos: results.length }, null, 2));
