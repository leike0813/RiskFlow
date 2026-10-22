/**
 * 治理工作区原生桌面缩放取证（IP-06 / task 6.2）。
 *
 * 只用真实 Chromium 外窗口 + 原生 Ctrl+0 / Ctrl+plus 缩放：不用模拟 viewport、
 * CSS zoom、deviceScaleFactor 或 pageScaleFactor 代替真实 200%。每个组合真实打开
 * 治理目录、正文、矩阵、错误态、证据抽屉与报告生成确认，并核对键盘焦点；
 * 有二维溢出时实际改变 scrollLeft。
 *
 * 结果按既有 `evidence/native-zoom.json` 的形态记录：窗口外尺寸与 CSS 视口分开写，
 * 不把无溢出的窗口记成发生滚动。工具不可用时明确失败，不靠 viewport 近似。
 * 场景取本 change 的治理工作区；证据根指向本 change，已归档证据不动。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, expect } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";

const CHANGE_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../openspec/changes/redesign-governance-workspace",
);
const EVIDENCE_DIR = resolve(CHANGE_ROOT, "evidence/recheck-2026-10-22");
const SHOT_DIR = resolve(EVIDENCE_DIR, "native-zoom");

/** 三种桌面外窗口；每种都实际跑 100% 与原生 200%。 */
const WINDOWS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

/** Chromium 原生 200% 需要五次 Ctrl+plus（100→110→125→150→175→200）。 */
const ZOOMS = [
  { percent: 100, steps: 0 },
  { percent: 200, steps: 5 },
];

const xdotool = (...args) => execFileSync("xdotool", args, { encoding: "utf8" }).trim();

const chromiumWindowId = () => {
  const found = xdotool("search", "--onlyvisible", "--class", "riskflow-native-zoom")
    .split("\n")
    .filter(Boolean);
  expect(found).toHaveLength(1);
  return found[0];
};

/** 用 CDP 设置真实浏览器外窗口；不使用 Playwright 的 viewport 模拟。 */
const setOuterWindow = async (cdp, width, height) => {
  const { windowId } = await cdp.send("Browser.getWindowForTarget");
  await cdp.send("Browser.setWindowBounds", {
    windowId,
    bounds: { windowState: "normal", left: 0, top: 0, width, height },
  });
};

const applyNativeZoom = async (xWindowId, steps) => {
  // 专用 Xvfb 没有窗口管理器：windowactivate 会因不支持 _NET_ACTIVE_WINDOW 失败，
  // 因此只用 windowfocus 把输入焦点交给目标窗口。缩放键必须走 XTEST
  // （不带 --window），Chromium 忽略 XSendEvent 合成事件。
  xdotool("windowfocus", String(xWindowId));
  xdotool("key", "ctrl+0");
  for (let index = 0; index < steps; index += 1) {
    xdotool("key", "ctrl+plus");
  }
  // 让原生缩放落到布局：下一次读取前给浏览器一次提交帧的机会。
  await new Promise((done) => globalThis.setTimeout(done, 600));
};

/** 二维溢出与实际滚动：只有真的能改 scrollLeft 才记为发生滚动。 */
const measureOverflow = async (page) =>
  page.evaluate(() => {
    const hosts = [...globalThis.document.querySelectorAll(".data-table-host, .ar-table-scroll")];
    const scroller =
      hosts.find((host) => host.clientWidth > 0 && host.scrollWidth > host.clientWidth) ??
      hosts.find((host) => host.clientWidth > 0) ??
      globalThis.document.querySelector(".app-main");
    const overflow = scroller.scrollWidth > scroller.clientWidth;
    const before = scroller.scrollLeft;
    scroller.scrollLeft = before > 0 ? 0 : 240;
    const after = scroller.scrollLeft;
    const main = globalThis.document.querySelector(".app-main");
    const vertical = main.scrollHeight > main.clientHeight;
    const verticalBefore = main.scrollTop;
    main.scrollTop = verticalBefore > 0 ? 0 : 240;
    const scrolledVertical = main.scrollTop !== verticalBefore;
    scroller.scrollLeft = before;
    main.scrollTop = verticalBefore;
    return {
      overflow,
      scrolled: after !== before,
      localVerticalScroll: vertical && scrolledVertical,
      mainHorizontalOverflow: main.scrollWidth > main.clientWidth,
      pageOverflow:
        globalThis.document.documentElement.scrollWidth >
        globalThis.document.documentElement.clientWidth,
    };
  });

/** 焦点可见：用 :focus-visible 的实际 outline 判定，不看类名或文案。 */
const focusIsVisible = async (page) =>
  page.evaluate(() => {
    const active = globalThis.document.activeElement;
    if (active === null || active === globalThis.document.body) return false;
    const style = globalThis.getComputedStyle(active);
    return style.outlineStyle !== "none" && parseFloat(style.outlineWidth || "0") > 0;
  });

/** 工程选择器：深链必须带资料来源声明，否则业务读按「未声明来源」拒绝。 */
const projectUrl = (server, pathname) => {
  const [base, existing = ""] = pathname.split("?");
  const sources = JSON.stringify({
    projectId: server.projectId,
    revisionId: null,
    refs: server.assessmentSourceVersionRefs,
  });
  const prefix = existing === "" ? "" : `${existing}&`;
  return `${base}?${prefix}project=${encodeURIComponent(server.projectId)}&assessmentSources=${encodeURIComponent(sources)}`;
};

const login = async (page, server) => {
  await page.goto(`${server.origin}/login?project=${server.projectId}`);
  await page.locator('input[name="loginName"]').fill(server.operatorLogin);
  await page.getByLabel("密码").fill(server.accountPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.locator('input[name="loginName"]')).toHaveCount(0, { timeout: 60_000 });
};

/** 治理目录：真实服务端有界页的目录表与当前版本正文。 */
const governanceDirectoryUrl = (server) =>
  `${server.origin}${projectUrl(server, "/knowledge/mechanisms")}`;

/** 风险矩阵：矩阵表格在原生缩放下必须可读，二维溢出时局部滚动。 */
const governanceMatrixUrl = (server) =>
  `${server.origin}${projectUrl(server, "/knowledge/matrix")}`;

/** 报告导出：来源与策略选定后才有生成确认。 */
const governanceReportUrl = (server) => `${server.origin}${projectUrl(server, "/report/export")}`;

/**
 * 治理目录与正文：真实目录条目、真实机理正文与证据定位在原生缩放下可达。
 * 断言只落在可观察行为上，不锁死文案。
 */
const checkGovernanceAtZoom = async (page, server, capture) => {
  await page.goto(governanceDirectoryUrl(server));
  await expect(page.locator("h1.page-title")).toHaveText("风险源清单", { timeout: 60_000 });
  // 目录表与正文都是真实登记事实。
  await expect(page.locator(".data-table-host").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("MEC-VDS-017").first()).toBeVisible({ timeout: 60_000 });
  const directoryOverflow = await measureOverflow(page);
  expect(directoryOverflow.pageOverflow).toBe(false);
  expect(directoryOverflow.mainHorizontalOverflow).toBe(false);
  if (directoryOverflow.overflow) expect(directoryOverflow.scrolled).toBe(true);
  await capture("directory");

  // 证据定位与键盘焦点：证据按钮在原生缩放下可聚焦，Tab 后焦点环仍可见。
  const evidence = page.getByRole("button", { name: /segment_1/ }).first();
  await expect(evidence).toBeVisible({ timeout: 60_000 });
  await evidence.focus();
  expect(await focusIsVisible(page)).toBe(true);
  await page.keyboard.press("Tab");
  const focusRingVisible = await focusIsVisible(page);
  expect(focusRingVisible).toBe(true);
  await capture("evidence");

  return { directoryOverflow, evidenceFocusable: true, focusRingVisible };
};

const runCombination = async ({ page, cdp, server, windowSize, zoom }) => {
  const metrics = await page.evaluate(() => ({
    outer: [globalThis.outerWidth, globalThis.outerHeight],
    inner: [globalThis.innerWidth, globalThis.innerHeight],
    dpr: globalThis.devicePixelRatio,
  }));
  expect(metrics.outer).toEqual([windowSize.width, windowSize.height]);
  expect(metrics.dpr).toBeCloseTo(zoom.percent / 100, 2);
  expect(metrics.inner[0]).toBeCloseTo(windowSize.width / (zoom.percent / 100), 0);

  const slug = `ch8-${windowSize.width}x${windowSize.height}-${zoom.percent}`;
  mkdirSync(SHOT_DIR, { recursive: true });
  const captured = [];
  const capture = async (suffix) => {
    // 原生缩放会改变 DPR；不传 CSS clip，避免自动截图按旧 DPR 裁掉右半屏。
    const { data } = await cdp.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    writeFileSync(resolve(SHOT_DIR, `${slug}-${suffix}.png`), Buffer.from(data, "base64"));
    captured.push(`native-zoom/${slug}-${suffix}.png`);
  };

  const governance = await checkGovernanceAtZoom(page, server, capture);

  // 矩阵：二维表格在原生缩放下可读，溢出时局部滚动。
  await page.goto(governanceMatrixUrl(server));
  await expect(page.locator("h1.page-title")).toHaveText("风险矩阵", { timeout: 60_000 });
  await expect(page.getByText("demo-c32-matrix").first()).toBeVisible({ timeout: 60_000 });
  const matrixOverflow = await measureOverflow(page);
  expect(matrixOverflow.pageOverflow).toBe(false);
  expect(matrixOverflow.mainHorizontalOverflow).toBe(false);
  if (matrixOverflow.overflow) expect(matrixOverflow.scrolled).toBe(true);
  await capture("matrix");

  // 错误态：治理读查询中断后如实呈现结构化错误与重试入口；恢复后重试读回真实数据。
  await page.route("**/queries/knowledge-modeling.governance-read", (route) => route.abort());
  await page.goto(governanceDirectoryUrl(server));
  await expect(page.locator('[data-page-state="error"]').first()).toBeVisible({ timeout: 60_000 });
  const retry = page.getByRole("button", { name: "重试" }).first();
  await expect(retry).toBeVisible();
  await capture("error");
  await page.unroute("**/queries/knowledge-modeling.governance-read");
  await retry.click();
  await expect(page.getByText("MEC-VDS-017").first()).toBeVisible({ timeout: 60_000 });

  // 报告确认：生成确认可打开并取消，取消零写命令，焦点回到触发按钮。
  const commands = [];
  const onRequest = (request) => {
    if (
      request.url().includes("/commands/") ||
      request.url().endsWith("/queries/projection.export")
    ) {
      commands.push(request.url());
    }
  };
  page.on("request", onRequest);
  await page.goto(governanceReportUrl(server));
  await expect(page.locator("h1.page-title")).toHaveText("报告导出", { timeout: 60_000 });
  // 来源先从已登记的导出历史选择：生成入口因此走真实引用，不手拼技术身份。
  const sourceChoice = page.locator("section[aria-label='报告来源']").getByRole("button").first();
  await expect(sourceChoice).toBeVisible({ timeout: 60_000 });
  await sourceChoice.click();
  const trigger = page.getByRole("button", { name: "生成报告", exact: true });
  await expect(trigger).toBeVisible({ timeout: 60_000 });
  {
    await expect(trigger).toBeVisible({ timeout: 60_000 });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 60_000 });
    await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();
    await capture("report-confirm");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  expect(commands, "取消不得发出任何写命令").toHaveLength(0);
  page.off("request", onRequest);

  return {
    width: windowSize.width,
    height: windowSize.height,
    zoom: zoom.percent,
    ...metrics,
    ...governance.directoryOverflow,
    focusRingVisible: governance.focusRingVisible,
    directoryVisible: true,
    evidenceFocusable: governance.evidenceFocusable,
    matrixOverflow,
    errorVisible: true,
    errorRetryable: true,
    reportConfirmationCancelled: true,
    writeCommandsSent: commands.length,
    screenshots: captured,
  };
};

export const runNativeZoomEvidence = async () => {
  const server = await startBusinessBrowserServer();
  let browser;
  const results = [];
  try {
    // viewport:null 保留原生外窗口；专用 class 防止键盘误送至同显示器上的其它 Chromium。
    browser = await chromium.launch({
      headless: false,
      args: ["--class=riskflow-native-zoom"],
    });
    // 服务是真实 HTTPS（自签 loopback 证书）；只忽略证书信任，不模拟页面或降低 Secure Cookie 语义。
    const context = await browser.newContext({ viewport: null, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await login(page, server);
    for (const windowSize of WINDOWS) {
      for (const zoom of ZOOMS) {
        await setOuterWindow(cdp, windowSize.width, windowSize.height);
        const xWindowId = chromiumWindowId();
        await applyNativeZoom(xWindowId, zoom.steps);
        results.push(await runCombination({ page, cdp, server, windowSize, zoom }));
      }
    }
    // 施工图对 GV-S12 的取证义务是“scrollLeft 实际变化”：逐组合的条件断言只保证
    // “有二维溢出时能滚动”，这里再保证整轮取证确实发生过真实滚动，不让该义务落空。
    expect(
      results.some((result) => result.scrolled || result.matrixOverflow.scrolled),
      "至少一个真实缩放组合必须实际滚动二维正文",
    ).toBe(true);
    await context.close();
  } finally {
    try {
      await browser?.close();
    } finally {
      await server.close();
    }
  }
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const record = {
    change: "redesign-governance-workspace",
    date: new Date().toISOString().slice(0, 10),
    qualification: "合成样本，待甲方复核",
    projectId: server.projectId,
    projectRevisionRef: server.projectRevisionRef,
    sourceVersionRefs: server.assessmentSourceVersionRefs,
    browser: browser.version(),
    method: {
      window: "CDP Browser.setWindowBounds 设置真实浏览器外窗口；未设置模拟 viewport",
      zoom: "xdotool 向 Chromium 原生窗口发送 Ctrl+0 与五次 Ctrl+plus；未使用 CSS zoom 或 deviceScaleFactor 模拟",
      screenshot: "CDP Page.captureScreenshot 不传 CSS clip，保存真实原生缩放下的完整可视区域",
      checks:
        "治理目录、真实机理正文、证据定位、风险矩阵二维表格、治理读查询错误与重试、报告生成确认（取消且零写命令、焦点回到触发按钮）逐项在原生缩放下可达；有二维溢出时实际改变 scrollLeft",
      requestBoundary:
        "取证只读治理与报告面；报告确认只取消不提交；错误场景只拦截一次 knowledge-modeling.governance-read 查询",
      transport:
        "浏览器访问真实 HTTPS loopback（自签证书仅忽略信任）；Secure/SameSite Cookie 与业务请求未经伪 scheme 或忽略语义处理",
      display:
        "需要至少 2560x1440 的专用 Xvfb；外窗口尺寸由 CDP 设置并严格断言，显示不足会失败而不是裁剪后计为通过",
    },
    results,
  };
  writeFileSync(resolve(EVIDENCE_DIR, "native-zoom.json"), `${JSON.stringify(record, null, 2)}\n`);
  return record;
};

const isDirectRun =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  await runNativeZoomEvidence();
}
