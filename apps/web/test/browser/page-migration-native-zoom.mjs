/**
 * 06 页面迁移 17 页原生桌面缩放验收。
 *
 * 运行：xvfb-run -a -s "-screen 0 2560x1440x24" node apps/web/test/browser/page-migration-native-zoom.mjs
 * 仅使用生产构建、真实业务服务、Chromium 外窗口与 Ctrl+plus 原生缩放。
 * 合成数据标注：合成样本，待甲方复核。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, URL, URLSearchParams } from "node:url";

import { chromium, expect } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";

const CHANGE = "06-migrate-pages-to-new-paradigm";
const WINDOW_CLASS = "riskflow-page-migration-zoom";
const EVIDENCE_DIR = resolve(
  process.env.RISKFLOW_PAGE_MIGRATION_EVIDENCE_DIR ?? `openspec/changes/${CHANGE}/evidence`,
);
const COMMAND =
  "xvfb-run -a -s '-screen 0 2560x1440x24' node " +
  "apps/web/test/browser/page-migration-native-zoom.mjs";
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
const chromiumWindowId = () => {
  const windows = xdotool("search", "--onlyvisible", "--class", WINDOW_CLASS)
    .split("\n")
    .filter(Boolean);
  expect(windows).toHaveLength(1);
  return windows[0];
};

const setOuterWindow = async (cdp, width, height) => {
  const { windowId } = await cdp.send("Browser.getWindowForTarget");
  await cdp.send("Browser.setWindowBounds", {
    windowId,
    bounds: { windowState: "normal", left: 0, top: 0, width, height },
  });
  const { bounds } = await cdp.send("Browser.getWindowBounds", { windowId });
  expect(bounds.width).toBe(width);
  expect(bounds.height).toBe(height);
  return bounds;
};

const applyNativeZoom = async (windowId, steps) => {
  xdotool("windowfocus", String(windowId));
  xdotool("key", "ctrl+0");
  for (let index = 0; index < steps; index += 1) xdotool("key", "ctrl+plus");
  await new Promise((done) => globalThis.setTimeout(done, 600));
};

const pages = (server) => {
  const scope = server.unit.businessSpatialScopeRef.reference;
  const process = server.unit.engineeringProcessRef.reference;
  const params = new URLSearchParams({
    project: server.projectId,
    scopeRef: `${scope.entityId}@${scope.versionId}`,
    processRef: `${process.entityId}@${process.versionId}`,
  });
  const recordId = server.identification.recordAutoId;
  const taskRef = server.migrationTaskRef.reference;
  const recordParams = new URLSearchParams(params);
  recordParams.set("version", "1");
  const taskParams = new URLSearchParams(params);
  taskParams.set("version", taskRef.versionId);
  return [
    ["S1", "/overview"],
    ["S2", "/projects/documents"],
    ["S3", "/identification"],
    ["S4", "/assessment"],
    ["S5", "/warnings"],
    ["S6", `/identification/records/${encodeURIComponent(recordId)}?${recordParams}`],
    ["S7", `/warnings/tasks/${encodeURIComponent(taskRef.entityId)}?${taskParams}`],
    ["S8", "/report/export"],
    ["S9", "/agent"],
    ["F1", "/decisions"],
    ["F2", "/knowledge"],
    ["F3", "/projects/members"],
    ["F4", "/review-audit/audit"],
    ["F5", `/trace/${encodeURIComponent(recordId)}?${recordParams}`],
    ["F6", "/scope"],
    ["F7", "/assessment/quality"],
    ["F8", "/ops"],
  ].map(([page, path]) => ({
    page,
    url: `${server.origin}${path}${path.includes("?") || page === "F8" ? "" : `?${params}`}`,
    systemAdmin: page === "F8",
  }));
};

const login = async (page, server, systemAdmin = false) => {
  await page.goto(`${server.origin}/login`);
  await page
    .locator('input[name="loginName"]')
    .fill(systemAdmin ? server.administratorLogin : server.operatorLogin);
  await page
    .getByLabel("密码", { exact: true })
    .fill(systemAdmin ? server.administratorPassword : server.accountPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.locator(".app-user-menu")).toBeVisible({ timeout: 30000 });
};

const logout = async (page) => {
  await page.locator(".app-user-menu > summary").click();
  await page.getByRole("button", { name: "登出", exact: true }).click();
  await expect(page.locator('input[name="loginName"]')).toBeVisible({ timeout: 60_000 });
};

const inspectPage = async (page, target, zoom) => {
  const expected = new URL(target.url);
  await page.goto(expected.href);
  const main = page.locator("#main-content");
  await expect(
    main.locator(".page, [data-quality-page], .dw-workspace, .op-page").first(),
  ).toBeVisible({ timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 15000 });
  await expect(main.locator('[data-page-state="loading"]')).toHaveCount(0, { timeout: 30000 });
  const actual = new URL(page.url());
  const content = await main.innerText();
  const metrics = await page.evaluate(() => ({
    ratio: globalThis.devicePixelRatio,
    width: globalThis.innerWidth,
    overflow: globalThis.document.documentElement.scrollWidth - globalThis.innerWidth,
  }));
  const states = await main
    .locator("[data-page-state]")
    .evaluateAll((nodes) => nodes.map((node) => node.dataset.pageState));
  await page.bringToFront();
  await page.locator(".skip-link").focus();
  await page.keyboard.press("Tab");
  const focus = await page.evaluate(() => {
    const active = globalThis.document.activeElement;
    return {
      tag: active?.tagName ?? null,
      role: active?.getAttribute("role") ?? null,
      reachable:
        active instanceof globalThis.HTMLElement &&
        active !== globalThis.document.body &&
        !active.matches(".skip-link") &&
        active.getClientRects().length > 0,
    };
  });
  const errorState = await page
    .locator('[data-page-state="error"], [data-testid*="error"]')
    .count();
  return {
    page: target.page,
    url: actual.href,
    title: await page.title(),
    mainTextLength: content.trim().length,
    metrics,
    states,
    focus,
    errorState,
    passed:
      actual.origin === expected.origin &&
      actual.pathname === expected.pathname &&
      content.trim().length > 0 &&
      !states.some((state) => ["loading", "forbidden", "unavailable", "error"].includes(state)) &&
      metrics.overflow <= 1 &&
      Math.abs(metrics.ratio - zoom / 100) < 0.02 &&
      focus.reachable &&
      errorState === 0,
  };
};

export const runPageMigrationNativeZoomEvidence = async () => {
  const server = await startBusinessBrowserServer({
    pageMigration: true,
    secondUnitAcceptance: true,
  });
  let browser;
  let context;
  let browserVersion;
  const results = [];
  const failures = [];
  try {
    browser = await chromium.launch({ headless: false, args: [`--class=${WINDOW_CLASS}`] });
    browserVersion = browser.version();
    context = await browser.newContext({ viewport: null, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    page.setDefaultNavigationTimeout(60_000);
    page.on("pageerror", (error) => failures.push(error.message));
    page.on("crash", () => failures.push("浏览器页面崩溃"));
    await login(page, server);
    const targets = pages(server);

    for (const windowSize of WINDOWS) {
      for (const zoom of ZOOMS) {
        const cdp = await context.newCDPSession(page);
        const browserBounds = await setOuterWindow(cdp, windowSize.width, windowSize.height);
        await applyNativeZoom(chromiumWindowId(), zoom.steps);
        const combination = {
          window: windowSize,
          zoom: zoom.percent,
          browserBounds,
          pages: [],
        };
        for (const target of targets) {
          try {
            if (target.systemAdmin) {
              await logout(page);
              await login(page, server, true);
            }
            const checked = await inspectPage(page, target, zoom.percent);
            if (!checked.passed)
              console.error(
                await page.locator("#main-content [data-page-state]").allInnerTexts(),
                checked.focus,
              );
            combination.pages.push(checked);
            console.log(
              windowSize.width,
              zoom.percent,
              target.page,
              checked.passed,
              checked.metrics,
              checked.states,
            );
          } catch (error) {
            const failure = {
              page: target.page,
              message: error instanceof Error ? error.message : String(error),
            };
            combination.pages.push({ ...failure, passed: false });
            failures.push(`${target.page}: ${failure.message}`);
            console.error(target.page, failure.message.slice(0, 200));
          } finally {
            if (target.systemAdmin) {
              await logout(page);
              await login(page, server);
            }
          }
        }
        results.push(combination);
        await cdp.detach();
      }
    }
  } catch (error) {
    failures.push(error instanceof Error ? (error.stack ?? error.message) : String(error));
  } finally {
    await context?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    await server.close();
  }

  const record = {
    change: CHANGE,
    task: "8.4 / IP-25",
    date: new Date().toISOString().slice(0, 10),
    qualification: "合成样本，待甲方复核",
    command: COMMAND,
    browser: browserVersion ?? null,
    method: {
      host: "startBusinessBrowserServer({pageMigration:true,secondUnitAcceptance:true})",
      window: "真实 Chromium 外窗口由 CDP Browser.setWindowBounds 设置并回读；viewport:null",
      zoom: `xdotool 向 --class=${WINDOW_CLASS} 的 Chromium 窗口发送 Ctrl+0 与五次 Ctrl+plus；未模拟缩放`,
      coverage: "17 个迁移页面 × 三种桌面外窗口 × 100%/200% 原生缩放",
    },
    results,
    failures,
    uncovered: [],
  };
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    resolve(EVIDENCE_DIR, "page-migration-native-zoom.json"),
    JSON.stringify(record, null, 2) + "\n",
  );
  if (
    failures.length > 0 ||
    results.length !== WINDOWS.length * ZOOMS.length ||
    results.some(
      (result) => result.pages.length !== 17 || result.pages.some((entry) => !entry.passed),
    )
  ) {
    throw new Error(
      `页面迁移原生缩放验收失败，详见 ${resolve(EVIDENCE_DIR, "page-migration-native-zoom.json")}`,
    );
  }
  return record;
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runPageMigrationNativeZoomEvidence();
}
