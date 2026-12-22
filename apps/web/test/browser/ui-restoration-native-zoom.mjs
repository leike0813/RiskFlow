/**
 * IP08 原生桌面缩放取证。
 *
 * 运行：xvfb-run -a -s "-screen 0 2560x1440x24" node \
 *   apps/web/test/browser/ui-restoration-native-zoom.mjs
 *
 * 使用正式生产构建与真实业务服务，Chromium 外窗口不设置模拟 viewport。六种窗口/缩放
 * 组合均由 CDP 设置外窗口、由 xdotool 向 Chromium 发送原生 Ctrl+plus。截图和记录只写
 * 本 change 的 evidence，不复用已归档证据。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, URL, URLSearchParams } from "node:url";

import { chromium, expect } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";

const VIEW_MODE = process.env.RISKFLOW_VIEW_MODE ?? "full";
if (!["simple", "full"].includes(VIEW_MODE)) throw new Error("Invalid view mode");
const EVIDENCE_DIR = resolve("test-results/simple-user-view/native", VIEW_MODE);
const SHOT_DIR = resolve(EVIDENCE_DIR, "native-zoom");
const WINDOW_CLASS = "riskflow-ui-restoration-zoom";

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
  const found = xdotool("search", "--onlyvisible", "--class", WINDOW_CLASS)
    .split("\n")
    .filter(Boolean);
  expect(found).toHaveLength(1);
  return found[0];
};

/** 设置真实浏览器外窗口，并回读 CDP 实际落下的 bounds。 */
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

const applyNativeZoom = async (xWindowId, steps) => {
  // 专用 Xvfb 没有窗口管理器；XTEST 键盘事件只聚焦目标 Chromium，不用窗口激活协议。
  xdotool("windowfocus", String(xWindowId));
  xdotool("key", "ctrl+0");
  for (let index = 0; index < steps; index += 1) {
    xdotool("key", "ctrl+plus");
  }
  await new Promise((done) => globalThis.setTimeout(done, 600));
};

const withProject = (server, pathname) => {
  const [base, existing = ""] = pathname.split("?");
  const params = new URLSearchParams(existing);
  params.set("project", server.projectId);
  params.set(
    "assessmentSources",
    JSON.stringify({
      projectId: server.projectId,
      revisionId: null,
      refs: server.assessmentSourceVersionRefs,
    }),
  );
  return base + "?" + params.toString();
};

const login = async (page, server) => {
  await page.goto(server.origin + "/login?project=" + encodeURIComponent(server.projectId));
  await page.locator('input[name="loginName"]').fill(server.operatorLogin);
  await page.getByLabel("密码", { exact: true }).fill(server.accountPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.locator('input[name="loginName"]')).toHaveCount(0, { timeout: 60_000 });
  await page
    .getByRole("button", { name: VIEW_MODE === "simple" ? "简洁视图" : "完整视图", exact: true })
    .click();
};

const openProjectPage = async (page, server, pathname) => {
  const expectedPath = withProject(server, pathname);
  const expectedUrl = new URL(expectedPath, server.origin);
  await page.goto(expectedUrl.href);
  try {
    await expect(page.locator("main h1")).toHaveCount(1, { timeout: 20_000 });
  } catch (error) {
    await page.screenshot({ path: resolve(SHOT_DIR, "navigation-failure.png") });
    writeFileSync(
      resolve(SHOT_DIR, "navigation-failure.json"),
      JSON.stringify(
        {
          path: expectedUrl.pathname,
          title: await page.title(),
          text: await page.locator("body").innerText(),
        },
        null,
        2,
      ),
    );
    throw error;
  }
  const actualUrl = new URL(page.url());
  expect(actualUrl.origin).toBe(expectedUrl.origin);
  expect(actualUrl.pathname).toBe(expectedUrl.pathname);
  expect(actualUrl.searchParams.get("project")).toBe(server.projectId);
  expect(actualUrl.searchParams.get("assessmentSources")).toBe(
    expectedUrl.searchParams.get("assessmentSources"),
  );
  return actualUrl.href;
};

const readLayout = (page) =>
  page.evaluate(() => {
    const shell = globalThis.document.querySelector(".app-shell");
    const nav = globalThis.document.querySelector(".app-nav");
    const dock = globalThis.document.querySelector(".right-dock");
    const main = globalThis.document.querySelector(".app-main");
    if (shell === null || nav === null || dock === null || main === null) {
      throw new Error("应用外壳缺失");
    }
    return {
      navWidth: nav.getBoundingClientRect().width,
      dockWidth: dock.getBoundingClientRect().width,
      mainWidth: main.getBoundingClientRect().width,
      gridTemplateColumns: globalThis.getComputedStyle(shell).gridTemplateColumns,
    };
  });

const measureHorizontalScroller = (page) =>
  page.evaluate(() => {
    const hosts = [
      ...new Set([
        ...globalThis.document.querySelectorAll(
          ".data-table-host, .ar-table-scroll, [role='region'][aria-label='矩阵评估记录表']",
        ),
      ]),
    ].filter((element) => element.clientWidth > 0);
    const target = hosts.find((element) => element.scrollWidth > element.clientWidth) ?? hosts[0];
    const pageOverflow =
      globalThis.document.documentElement.scrollWidth >
      globalThis.document.documentElement.clientWidth;
    if (target === undefined) {
      return {
        found: false,
        element: null,
        overflow: false,
        scrollLeftBefore: 0,
        scrollLeftAfter: 0,
        scrolled: false,
        pageOverflow,
      };
    }
    const before = target.scrollLeft;
    const overflow = target.scrollWidth > target.clientWidth;
    if (overflow) {
      target.scrollLeft = Math.min(target.scrollWidth - target.clientWidth, 240);
    }
    const after = target.scrollLeft;
    target.scrollLeft = before;
    return {
      found: true,
      element: target.getAttribute("aria-label") ?? target.className,
      clientWidth: target.clientWidth,
      scrollWidth: target.scrollWidth,
      overflow,
      scrollLeftBefore: before,
      scrollLeftAfter: after,
      scrolled: overflow && after !== before,
      pageOverflow,
    };
  });

const checkOverviewAndShell = async ({ page, capture, assertNoPageErrors, combination }) => {
  await expect(page.locator("main h1")).toHaveText("本工程风险态势", { timeout: 60_000 });
  await expect(page.locator("h2.ov-section-title").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".ov-metric-line").first()).toBeVisible({ timeout: 60_000 });
  await capture("overview");

  const openDock = page.getByRole("button", { name: "打开工程助手", exact: true });
  if (await openDock.isVisible()) await openDock.click();
  const expanded = await readLayout(page);
  const searchTrigger = page.locator("[data-search-trigger]");
  await expect(searchTrigger).toBeVisible();
  await searchTrigger.click();
  const searchPanel = page.locator("[data-search-panel]");
  await expect(searchPanel).toBeVisible();
  await expect(searchPanel.locator("[data-search-input]")).toBeVisible();
  await expect(searchPanel.locator("[data-search-shortcut]").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(searchPanel).toHaveCount(0);
  await expect(searchTrigger).toBeFocused();

  const navToggle = page.locator(".app-nav-toggle");
  await expect(navToggle).toHaveAttribute("aria-label", "收起导航");
  await navToggle.click();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-nav", "compact");
  await expect(navToggle).toHaveAttribute("aria-label", "展开导航");

  const closeDock = page.getByRole("button", { name: "收起工程助手", exact: true });
  await expect(closeDock).toBeVisible();
  await closeDock.click();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-dock", "closed");
  await expect(page.getByRole("button", { name: "打开工程助手", exact: true })).toBeVisible();

  const collapsed = await readLayout(page);
  expect(collapsed.navWidth).toBeLessThan(expanded.navWidth);
  expect(collapsed.mainWidth).toBeGreaterThan(expanded.mainWidth);
  await capture("overview-panels-collapsed");
  assertNoPageErrors(combination + " overview");

  return {
    heading: await page.locator("main h1").innerText(),
    search: { opened: true, inputVisible: true, escapeClosed: true, triggerRefocused: true },
    navigationCollapse: { reachable: true, collapsed: true, expanded, collapsedLayout: collapsed },
    rightDockClose: { reachable: true, closed: true, reopenControlVisible: true },
  };
};

const checkAssessmentMatrix = async ({ page, capture, assertNoPageErrors, combination }) => {
  await expect(page.locator("main h1")).toHaveText("风险矩阵", { timeout: 60_000 });
  const chart = page.locator('.chart-frame svg[role="img"][aria-label="P/C 风险矩阵"]').first();
  await expect(chart).toBeVisible({ timeout: 60_000 });
  const geometry = await chart.evaluate((svg) => {
    const cells = [...svg.querySelectorAll(":scope > rect")];
    const xs = [...new Set(cells.map((cell) => Number(cell.getAttribute("x"))))];
    const ys = [...new Set(cells.map((cell) => Number(cell.getAttribute("y"))))];
    return {
      cells: cells.length,
      columns: xs.length,
      rows: ys.length,
      plots: svg.querySelectorAll(":scope > g circle").length,
    };
  });
  expect(geometry.cells).toBeGreaterThan(0);
  expect(geometry.cells).toBe(geometry.columns * geometry.rows);
  const scroll = await measureHorizontalScroller(page);
  expect(scroll.pageOverflow).toBe(false);
  await capture("assessment-matrix");
  assertNoPageErrors(combination + " assessment-matrix");
  return {
    heading: await page.locator("main h1").innerText(),
    chartVisible: true,
    geometry,
    scroll,
  };
};

const checkDocuments = async ({ page, capture, assertNoPageErrors, combination }) => {
  await expect(page.locator("main h1")).toHaveText("资料目录", { timeout: 60_000 });
  const table = page.locator(".data-table-host").first();
  await expect(table).toBeVisible({ timeout: 60_000 });
  const row = table.locator("tbody tr.ant-table-row").first();
  await expect(row).toBeVisible({ timeout: 60_000 });
  const rows = await table.locator("tbody tr.ant-table-row").count();
  expect(rows).toBeGreaterThan(0);
  const scroll = await measureHorizontalScroller(page);
  expect(scroll.pageOverflow).toBe(false);
  await capture("documents");
  assertNoPageErrors(combination + " documents");
  return {
    heading: await page.locator("main h1").innerText(),
    rows,
    nonEmpty: true,
    scroll,
  };
};

const runCombination = async ({
  page,
  cdp,
  server,
  windowSize,
  zoom,
  pageErrors,
  browserBounds,
}) => {
  const combination = windowSize.width + "x" + windowSize.height + "@" + zoom.percent;
  const metrics = await page.evaluate(() => ({
    outer: [globalThis.outerWidth, globalThis.outerHeight],
    inner: [globalThis.innerWidth, globalThis.innerHeight],
    dpr: globalThis.devicePixelRatio,
  }));
  expect(metrics.outer).toEqual([windowSize.width, windowSize.height]);
  expect(metrics.dpr).toBeCloseTo(zoom.percent / 100, 2);
  expect(metrics.inner[0]).toBeCloseTo(windowSize.width / (zoom.percent / 100), 0);
  expect(metrics.inner[0]).toBeGreaterThan(0);
  expect(metrics.inner[1]).toBeGreaterThan(0);

  const slug = "ip08-" + windowSize.width + "x" + windowSize.height + "-" + zoom.percent;
  const screenshots = [];
  const capture = async (suffix) => {
    const { data } = await cdp.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    const file = slug + "-" + suffix + ".png";
    writeFileSync(resolve(SHOT_DIR, file), Buffer.from(data, "base64"));
    screenshots.push("native-zoom/" + file);
  };
  const assertNoPageErrors = (stage) => {
    expect(pageErrors, stage + " 捕获到浏览器 pageerror: " + pageErrors.join(" | ")).toEqual([]);
  };

  await openProjectPage(page, server, "/overview");
  const overviewUrl = page.url();
  const overview = await checkOverviewAndShell({
    page,
    capture,
    assertNoPageErrors,
    combination,
  });

  await openProjectPage(page, server, "/assessment/matrix");
  const matrixUrl = page.url();
  const matrix = await checkAssessmentMatrix({
    page,
    capture,
    assertNoPageErrors,
    combination,
  });

  await openProjectPage(page, server, "/projects/documents");
  const documentsUrl = page.url();
  const documents = await checkDocuments({
    page,
    capture,
    assertNoPageErrors,
    combination,
  });
  assertNoPageErrors(combination + " complete");

  return {
    combination,
    window: windowSize,
    zoom: zoom.percent,
    browserBounds,
    metrics,
    urls: { overview: overviewUrl, assessmentMatrix: matrixUrl, documents: documentsUrl },
    overview,
    assessmentMatrix: matrix,
    documents,
    screenshots,
  };
};

export const runUiRestorationNativeZoomEvidence = async () => {
  mkdirSync(SHOT_DIR, { recursive: true });
  const server = await startBusinessBrowserServer({ dashboardAcceptance: true });
  let browser;
  let context;
  let browserVersion;
  const results = [];
  const pageErrors = [];
  const queryFailures = [];
  try {
    browser = await chromium.launch({
      headless: false,
      args: ["--class=" + WINDOW_CLASS],
    });
    browserVersion = browser.version();
    // viewport:null 保留 Chromium 的外窗口与原生缩放；HTTPS 只忽略自签证书信任。
    context = await browser.newContext({ viewport: null, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    page.setDefaultNavigationTimeout(60_000);
    page.on("pageerror", (error) => {
      pageErrors.push(error instanceof Error ? error.message : String(error));
    });
    page.on("crash", () => pageErrors.push("浏览器页面崩溃"));
    page.on("requestfailed", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/api/v1/"))
        queryFailures.push({ path, transport: request.failure()?.errorText });
    });
    page.on("response", async (response) => {
      const path = new URL(response.url()).pathname;
      if (!path.startsWith("/api/v1/")) return;
      try {
        const body = await response.json();
        if (body.kind === "failed" || !response.ok())
          queryFailures.push({ path, status: response.status(), error: body.error ?? body });
        else if (path.includes("source-catalog") || path.includes("risk-assessment.read"))
          queryFailures.push({
            path,
            status: response.status(),
            kind: body.result?.kind,
            count: body.result?.items?.length,
          });
      } catch {
        /* 只记录结构化失败，不采集响应头或凭据。 */
      }
    });
    await login(page, server);
    expect(pageErrors, "登录后捕获到浏览器 pageerror: " + pageErrors.join(" | ")).toEqual([]);

    for (const windowSize of WINDOWS) {
      for (const zoom of ZOOMS) {
        const cdp = await context.newCDPSession(page);
        const browserBounds = await setOuterWindow(cdp, windowSize.width, windowSize.height);
        await applyNativeZoom(chromiumWindowId(), zoom.steps);
        results.push(
          await runCombination({
            page,
            cdp,
            server,
            windowSize,
            zoom,
            pageErrors,
            browserBounds,
          }),
        );
        await cdp.detach();
      }
    }

    expect(results).toHaveLength(WINDOWS.length * ZOOMS.length);
    expect(
      results.some((result) =>
        [result.assessmentMatrix.scroll, result.documents.scroll].some((scroll) => scroll.scrolled),
      ),
      "至少一个原生缩放组合必须实际改变二维区域 scrollLeft",
    ).toBe(true);
    expect(pageErrors).toEqual([]);
  } finally {
    if (context !== undefined) {
      const current = context.pages()[0];
      if (current !== undefined && !current.isClosed()) {
        await current.screenshot({ path: resolve(SHOT_DIR, "last-page.png") });
        writeFileSync(
          resolve(SHOT_DIR, "last-page.txt"),
          await current.locator("body").innerText(),
        );
      }
    }
    writeFileSync(
      resolve(SHOT_DIR, "query-failures.json"),
      JSON.stringify({ pageErrors, queryFailures }, null, 2),
    );
    try {
      await context?.close();
    } finally {
      try {
        await browser?.close();
      } finally {
        await server.close();
      }
    }
  }

  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const record = {
    change: "add-simple-user-view-mode",
    viewMode: VIEW_MODE,
    task: "IP-04 / 3.1",
    date: new Date().toISOString().slice(0, 10),
    qualification: "合成样本，待甲方复核",
    projectId: server.projectId,
    projectRevisionRef: server.projectRevisionRef,
    sourceVersionRefs: server.assessmentSourceVersionRefs,
    browser: browserVersion,
    method: {
      server:
        "startBusinessBrowserServer({dashboardAcceptance:true}) 加载正式生产构建、真实 API 与业务种子",
      window:
        "Chromium viewport:null；CDP Browser.setWindowBounds 设置外窗口并回读 bounds，未设置模拟 viewport",
      zoom:
        "xdotool 向 --class=" +
        WINDOW_CLASS +
        " 的 Chromium 原生窗口发送 Ctrl+0 与五次 Ctrl+plus；未使用 CSS zoom、deviceScaleFactor 或 pageScaleFactor",
      screenshot: "CDP Page.captureScreenshot 不传 CSS clip，保存原生缩放后的完整可视区域",
      runner:
        "xvfb-run -a -s '-screen 0 2560x1440x24' node apps/web/test/browser/ui-restoration-native-zoom.mjs",
      checks:
        "六个组合逐项检查总览标题与业务内容、矩阵真实 DOM 网格（从格子坐标推导行列，不假定 5x5；允许无落点）、资料目录非空表格、搜索开关、导航折叠、右栏关闭；窄宽同时收起左右面板后核对实际布局变化",
      scrolling:
        "二维区域仅在 scrollWidth 大于 clientWidth 且实际改变 scrollLeft 时记为 scrolled；无溢出记为 false",
      errors: "浏览器 pageerror 和页面崩溃立即失败，空页不以 h1 或 DOM 挂载视为通过",
      transport:
        "浏览器访问真实 HTTPS loopback（自签证书仅忽略信任）；Secure/SameSite Cookie 和业务请求未降级",
    },
    results,
    pageErrors,
  };
  writeFileSync(resolve(EVIDENCE_DIR, "native-zoom.json"), JSON.stringify(record, null, 2) + "\n");
  return record;
};

const isDirectRun =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  await runUiRestorationNativeZoomEvidence();
}
