/* global window, document, getComputedStyle */
/**
 * A 轮原生缩放取证差异定位（不属于产品代码）。
 *
 * 复现 runner 的打开顺序（/login 登录 → #main-content 可见 → 取证面可见 → 聚焦 → 测量），
 * 并在同一组合下分别记录「就绪即测 / 聚焦后测 / 等待 2 秒后测」，
 * 同时记录 .pm-table-host 与 .data-table-host 的存在与尺寸。
 * 合成数据标注：合成样本，待甲方复核。
 */
import { execFileSync } from "node:child_process";

import { chromium } from "@playwright/test";

import { startBusinessBrowserServer } from "../../../apps/web/test/browser/business-server.mjs";

const WINDOW_CLASS = "riskflow-zoom-timing";
const xdotool = (...args) => execFileSync("xdotool", args, { encoding: "utf8" }).trim();

const server = await startBusinessBrowserServer({
  dashboardAcceptance: true,
  searchDockAcceptance: true,
});

const browser = await chromium.launch({
  headless: false,
  args: ["--class=" + WINDOW_CLASS],
});
const context = await browser.newContext({ viewport: null, ignoreHTTPSErrors: true });
const page = await context.newPage();
page.setDefaultTimeout(60_000);

// 与 runner 一致：从 /login 登录
await page.goto(server.origin + "/login?project=" + encodeURIComponent(server.projectId));
await page.locator('input[name="loginName"]').fill(server.operatorLogin);
await page.getByLabel("密码", { exact: true }).fill(server.accountPassword);
await page.getByRole("button", { name: "登录", exact: true }).click();
await page.locator('input[name="loginName"]').waitFor({ state: "detached", timeout: 60_000 });

const cdp = await context.newCDPSession(page);
const { windowId } = await cdp.send("Browser.getWindowForTarget");
await cdp.send("Browser.setWindowBounds", {
  windowId,
  bounds: { windowState: "normal", left: 0, top: 0, width: 1280, height: 720 },
});
const found = xdotool("search", "--onlyvisible", "--class", WINDOW_CLASS).split("\n").filter(Boolean);
xdotool("windowfocus", String(found[0]));
xdotool("key", "ctrl+0");
for (let index = 0; index < 5; index += 1) {
  xdotool("key", "ctrl+plus");
}
await page.waitForTimeout(600);

const metrics = await page.evaluate(() => ({
  outer: [window.outerWidth, window.outerHeight],
  inner: [window.innerWidth, window.innerHeight],
  dpr: window.devicePixelRatio,
}));

const measure = (label) =>
  page.evaluate((tag) => {
    const scrollers = [...document.querySelectorAll("div, section, ul, table")].filter((el) => {
      if (el.clientWidth <= 0 || el.scrollWidth <= el.clientWidth) return false;
      const ox = getComputedStyle(el).overflowX;
      return ox === "auto" || ox === "scroll";
    });
    let scrolled = false;
    let info = null;
    if (scrollers.length > 0) {
      const target = scrollers[0];
      const before = target.scrollLeft;
      target.scrollLeft = Math.min(target.scrollWidth - target.clientWidth, 240);
      const after = target.scrollLeft;
      target.scrollLeft = before;
      scrolled = after !== before;
      info = { className: String(target.className).slice(0, 60), before, after };
    }
    const hostInfo = [".pm-table-host", ".data-table-host"].map((selector) => {
      const el = document.querySelector(selector);
      if (el === null) return { selector, exists: false };
      return {
        selector,
        exists: true,
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        overflowX: getComputedStyle(el).overflowX,
      };
    });
    return { tag, scrollerCount: scrollers.length, scrolled, info, hostInfo };
  }, label);

const focusLike = (selectors) =>
  page.evaluate((candidates) => {
    for (const selector of candidates) {
      const element = document.querySelector(selector);
      if (element === null) continue;
      element.scrollIntoView({ block: "center", inline: "nearest" });
      element.focus();
      return selector;
    }
    return null;
  }, selectors);

const report = { metrics, surfaces: [] };

const plan = [
  {
    key: "scope",
    path: "/scope?project=" + server.projectId,
    wait: '[data-scope-ribbon="true"]',
    focus: ['[data-scope-ribbon="true"] select', '[data-unit-action="set-current-scope"]'],
  },
  {
    key: "assessment",
    path: "/assessment?project=" + server.projectId,
    wait: '[data-missing-items="true"], [data-observation-compare="true"]',
    focus: ['[data-missing-items="true"] button', '[data-batch-paging="true"] button', "main button"],
  },
];

for (const surface of plan) {
  await page.goto(server.origin + surface.path);
  await page.locator("#main-content").waitFor({ state: "visible", timeout: 60_000 });
  await page.locator(surface.wait).first().waitFor({ state: "visible", timeout: 60_000 });
  const immediate = await measure("immediate");
  const focusedSelector = await focusLike(surface.focus);
  const afterFocus = await measure("afterFocus");
  await page.waitForTimeout(2_000);
  const afterWait = await measure("afterWait2s");
  report.surfaces.push({ key: surface.key, focusedSelector, immediate, afterFocus, afterWait });
}

await browser.close();
await server.close();

console.log(JSON.stringify(report, null, 2));
