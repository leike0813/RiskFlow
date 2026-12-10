/**
 * S08 简化操作流原生缩放取证（IP-02）。
 *
 * 运行：xvfb-run -a -s "-screen 0 2560x1440x24" node \
 *   apps/web/test/browser/simplified-workflow-native-zoom.mjs
 *
 * 使用正式生产构建与真实业务服务：Chromium 外窗口不设置模拟 viewport，六种
 * 窗口／缩放组合均由 CDP 设置真实外窗口、由 xdotool 向 Chromium 发送原生
 * Ctrl+plus。截图与记录只写证据目录（可用 RISKFLOW_NATIVE_ZOOM_EVIDENCE_DIR
 * 指定，默认写本次验收记录目录），不复用已归档证据，也不改既有三份 *-native-zoom.mjs。
 *
 * 宿主缺少容器运行时、Chromium 或 xdotool 时以非零状态退出并保留失败证据，
 * 不用视口、deviceScaleFactor 或 CSS 缩放冒充原生缩放。
 *
 * 合成数据标注：合成样本，待甲方复核。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, URL, URLSearchParams } from "node:url";

import { chromium, expect } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";

const CHANGE_NAME = "fix-simplified-workflow-acceptance-defects";
/** 证据目录可配置：不在已归档 change 下凭空建目录。 */
const EVIDENCE_DIR = resolve(
  process.env.RISKFLOW_NATIVE_ZOOM_EVIDENCE_DIR ?? "artifacts/acceptance-2026-12-10/evidence",
);
const SHOT_DIR = resolve(EVIDENCE_DIR, "native-zoom");
const WINDOW_CLASS = "riskflow-simplified-workflow-zoom";
const SYNTHETIC_LABEL = "合成样本，待甲方复核";
const COMMAND =
  "xvfb-run -a -s '-screen 0 2560x1440x24' node " +
  "apps/web/test/browser/simplified-workflow-native-zoom.mjs";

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

const withRange = (server, pathname, params = {}) => {
  const search = new URLSearchParams({ project: server.projectId, ...params });
  return `${pathname}?${search.toString()}`;
};

const login = async (page, server) => {
  await page.goto(server.origin + "/login?project=" + encodeURIComponent(server.projectId));
  await page.locator('input[name="loginName"]').fill(server.operatorLogin);
  await page.getByLabel("密码", { exact: true }).fill(server.accountPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.locator('input[name="loginName"]')).toHaveCount(0, { timeout: 60_000 });
};

const openPage = async (page, server, target) => {
  const expected = new URL(target, server.origin);
  await page.goto(expected.href);
  await expect(page.locator("#main-content")).toBeVisible({ timeout: 60_000 });
  const actual = new URL(page.url());
  expect(actual.origin).toBe(expected.origin);
  expect(actual.pathname).toBe(expected.pathname);
  return actual.href;
};

/**
 * 键盘焦点取证：按候选顺序取第一个真正拿到焦点的控件，滚动到可见位置后聚焦，核对
 * 焦点确实落在该控件、控件在视口内，且中心点没有被固定层遮挡。
 *
 * 只认真正获焦的候选：禁用控件与折叠披露（未展开 `<details>`）里的隐藏控件
 * 拿不到焦点，不能证明该面键盘可达；全部候选都拿不到焦点时如实记为不可达，
 * 由门禁判失败。逐个候选的尝试结果一并记录在 `attempts`。
 */
const focusState = (page, selectors) =>
  page.evaluate((candidates) => {
    const document = globalThis.document;
    const attempts = [];
    for (const selector of candidates) {
      const element = document.querySelector(selector);
      if (element === null) continue;
      element.scrollIntoView({ block: "center", inline: "nearest" });
      element.focus();
      const rect = element.getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      const attempt = {
        selector,
        focused: document.activeElement === element,
        visible: rect.width > 0 && rect.height > 0,
        inViewport:
          rect.top >= 0 &&
          rect.left >= 0 &&
          rect.bottom <= globalThis.innerHeight &&
          rect.right <= globalThis.innerWidth,
        occluded: top !== null && !element.contains(top) && !top.contains(element),
      };
      attempts.push(attempt);
      if (attempt.focused) return { found: true, ...attempt, attempts };
    }
    if (attempts.length === 0) return { found: false, selector: null, attempts };
    return { found: true, ...attempts[0], attempts };
  }, selectors);

/**
 * 取证面内容就绪后再测量：页面读面仍在读取时，表格与并列区还没有真实内容，
 * 局部二维滚动与键盘焦点都会被记成不可达。
 */
const waitSurfaceReady = async (page, surface) => {
  await expect(page.locator(surface.wait).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-page-state="loading"]')).toHaveCount(0, { timeout: 60_000 });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
};

/** 局部二维溢出：只有实际改变 scrollLeft 才记为可达。 */
const measureScroller = (page) =>
  page.evaluate(() => {
    const document = globalThis.document;
    const hosts = [...document.querySelectorAll("div, section, ul, table")].filter((element) => {
      if (element.clientWidth <= 0 || element.scrollWidth <= element.clientWidth) {
        return false;
      }
      const overflowX = globalThis.getComputedStyle(element).overflowX;
      return overflowX === "auto" || overflowX === "scroll";
    });
    const pageOverflow =
      document.documentElement.scrollWidth > document.documentElement.clientWidth;
    const target = hosts[0];
    if (target === undefined) {
      return { found: false, overflow: false, scrolled: false, pageOverflow };
    }
    const before = target.scrollLeft;
    target.scrollLeft = Math.min(target.scrollWidth - target.clientWidth, 240);
    const after = target.scrollLeft;
    target.scrollLeft = before;
    return {
      found: true,
      element: target.getAttribute("aria-label") ?? target.className,
      overflow: true,
      scrollLeftBefore: before,
      scrollLeftAfter: after,
      scrolled: after !== before,
      pageOverflow,
    };
  });

/**
 * 横向被裁切且没有可滚动祖先的元素：这类内容在原生缩放下不可达。
 * 无溢出时用它证明「没有溢出」不等于「内容被裁掉」。
 */
const measureClipping = (page) =>
  page.evaluate(() => {
    const document = globalThis.document;
    const scrollableAncestor = (element) => {
      let node = element.parentElement;
      while (node !== null) {
        const style = globalThis.getComputedStyle(node);
        if (
          (style.overflowX === "auto" || style.overflowX === "scroll") &&
          node.scrollWidth > node.clientWidth
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };
    const clipped = [...document.querySelectorAll("body *")]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        if (rect.bottom <= 0 || rect.top >= globalThis.innerHeight) return false;
        const outside = rect.right > globalThis.innerWidth + 1 || rect.left < -1;
        return outside && !scrollableAncestor(element);
      })
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName,
          className: String(element.className).slice(0, 80),
          rect: [
            Math.round(rect.left),
            Math.round(rect.top),
            Math.round(rect.width),
            Math.round(rect.height),
          ],
        };
      });
    return { count: clipped.length, samples: clipped.slice(0, 8) };
  });

/** 简化操作流的五个取证面：范围条、评估缺项区、新旧并列区、处置聚合区、助手会话。 */
const surfacePlan = (server, scopeRef) => [
  {
    key: "scope-ribbon",
    target: withRange(server, "/scope"),
    wait: '[data-scope-ribbon="true"]',
    focus: ['[data-scope-ribbon="true"] select', '[data-unit-action="set-current-scope"]'],
  },
  {
    key: "assessment-missing-items",
    target: withRange(server, "/assessment", { scopeRef }),
    wait: '[data-missing-items="true"], [data-observation-compare="true"]',
    focus: [
      '[data-missing-items="true"] button',
      '[data-batch-paging="true"] button',
      "main button",
    ],
  },
  {
    key: "observation-compare",
    target: withRange(server, "/assessment", { scopeRef }),
    wait: '[data-observation-compare="true"]',
    focus: ["[data-compare-continue]", '[data-batch-paging="true"] button', "main button"],
  },
  {
    key: "response-mainline",
    target: withRange(server, "/warnings/tasks"),
    wait: "main",
    focus: ['[data-response-mainline-select="true"]', "[data-response-task-ref]", "main button"],
  },
  {
    key: "assistant-session",
    target: withRange(server, "/agent"),
    wait: '[data-assistant-session="true"]',
    focus: [
      '[data-assistant-return="true"]',
      '[data-assistant-session="true"] button',
      "main button",
    ],
  },
];

const runCombination = async ({
  page,
  cdp,
  server,
  windowSize,
  zoom,
  pageErrors,
  browserBounds,
  scopeRef,
}) => {
  const combination = `${windowSize.width}x${windowSize.height}@${zoom.percent}`;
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

  const slug = `s08-${windowSize.width}x${windowSize.height}-${zoom.percent}`;
  const screenshots = [];
  const capture = async (suffix) => {
    const { data } = await cdp.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    const file = `${slug}-${suffix}.png`;
    writeFileSync(resolve(SHOT_DIR, file), Buffer.from(data, "base64"));
    screenshots.push(`native-zoom/${file}`);
  };

  const surfaces = [];
  for (const surface of surfacePlan(server, scopeRef)) {
    const url = await openPage(page, server, surface.target);
    await waitSurfaceReady(page, surface);
    const focus = await focusState(page, surface.focus);
    const scroll = await measureScroller(page);
    const clipping = await measureClipping(page);
    await capture(surface.key);
    surfaces.push({ key: surface.key, url, focus, scroll, clipping });
  }
  expect(pageErrors, combination + " 捕获到浏览器 pageerror: " + pageErrors.join(" | ")).toEqual(
    [],
  );

  return {
    combination,
    window: windowSize,
    zoom: zoom.percent,
    browserBounds,
    metrics,
    surfaces,
    screenshots,
  };
};

export const runSimplifiedWorkflowNativeZoomEvidence = async () => {
  mkdirSync(SHOT_DIR, { recursive: true });
  const server = await startBusinessBrowserServer({
    dashboardAcceptance: true,
    searchDockAcceptance: true,
  });
  let browser;
  let context;
  let browserVersion;
  const results = [];
  const pageErrors = [];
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
    await login(page, server);
    const scope = server.assessStartInput.spatialScopeRef.reference;
    const scopeRef = `${scope.entityId}@${scope.versionId}`;
    // 简洁模式是业务账号的默认呈现：取证面按简化操作流的默认密度取样。
    await openPage(page, server, withRange(server, "/scope"));
    await expect(page.locator(".app-shell")).toHaveAttribute("data-view-mode", "simple");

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
            scopeRef,
          }),
        );
        await cdp.detach();
      }
    }

    expect(results).toHaveLength(WINDOWS.length * ZOOMS.length);
    // 条件式门禁：有横向溢出就必须实际改变 scrollLeft；没有溢出如实记为未滚动，
    // 并且不得有被裁切且无滚动祖先的元素——无溢出不等于内容不可达。
    expect(
      results.every((result) =>
        result.surfaces.every((surface) => !surface.scroll.found || surface.scroll.scrolled),
      ),
      "存在横向溢出的二维区域必须实际改变 scrollLeft",
    ).toBe(true);
    expect(
      results.every((result) => result.surfaces.every((surface) => surface.clipping.count === 0)),
      "原生缩放下不得有被裁切且无滚动祖先的元素",
    ).toBe(true);
    expect(
      results.every((result) =>
        result.surfaces.every(
          (surface) =>
            !surface.focus.found ||
            (surface.focus.focused && surface.focus.visible && !surface.focus.occluded),
        ),
      ),
      "键盘焦点必须可见且不被固定层遮挡",
    ).toBe(true);
    expect(pageErrors).toEqual([]);
  } finally {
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
    change: CHANGE_NAME,
    task: "IP-10 / 3.4",
    date: new Date().toISOString().slice(0, 10),
    qualification: SYNTHETIC_LABEL,
    command: COMMAND,
    projectId: server.projectId,
    projectRevisionRef: server.projectRevisionRef,
    sourceVersionRefs: server.assessmentSourceVersionRefs,
    browser: browserVersion,
    method: {
      server:
        "startBusinessBrowserServer({dashboardAcceptance:true,searchDockAcceptance:true}) " +
        "加载正式生产构建、真实 API 与业务种子",
      window:
        "Chromium viewport:null；CDP Browser.setWindowBounds 设置外窗口并回读 bounds，未设置模拟 viewport",
      zoom:
        "xdotool 向 --class=" +
        WINDOW_CLASS +
        " 的 Chromium 原生窗口发送 Ctrl+0 与五次 Ctrl+plus；未使用 CSS zoom、deviceScaleFactor 或 pageScaleFactor",
      screenshot: "CDP Page.captureScreenshot 不传 CSS clip，保存原生缩放后的完整可视区域",
      surfaces:
        "范围条、评估缺项区、新旧并列区、处置聚合区与助手会话逐面取证键盘焦点、局部二维滚动、固定层遮挡与横向裁切",
      focus:
        "按候选顺序取第一个真正拿到焦点的控件；禁用控件与未展开披露里的隐藏控件不作为可达证据，逐个候选的尝试结果记录在 attempts",
      scroll:
        "有横向溢出时实际改变 scrollLeft 并记录前后值；无溢出如实记为未滚动，不把无溢出记成发生滚动",
      clipping: "横向越出视口且没有可滚动祖先的元素计为被裁切，逐面记录数量与样本",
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
  try {
    await runSimplifiedWorkflowNativeZoomEvidence();
  } catch (error) {
    // 宿主不可用时如实留证并以非零状态退出：不改判为通过，也不用视口模拟冒充。
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    writeFileSync(
      resolve(EVIDENCE_DIR, "native-zoom-failure.json"),
      JSON.stringify(
        {
          change: CHANGE_NAME,
          task: "IP-10 / 3.4",
          date: new Date().toISOString(),
          qualification: SYNTHETIC_LABEL,
          command: COMMAND,
          blocked: true,
          reason: error instanceof Error ? error.message : String(error),
        },
        null,
        2,
      ) + "\n",
    );
    process.exitCode = 1;
  }
}
