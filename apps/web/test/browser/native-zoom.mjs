/**
 * CH-6 评估工作区原生桌面缩放取证（IP-06 / task 6.2）。
 *
 * 只用真实 Chromium 外窗口 + 原生 Ctrl+0 / Ctrl+plus 缩放：不用模拟 viewport、
 * CSS zoom、deviceScaleFactor 或 pageScaleFactor 代替真实 200%。每个组合实际完成
 * 就地评估表单、评估记录、重评历史、冻结矩阵与质量页的导航、选择、分页、错误、
 * 确认取消与焦点操作；有二维溢出时实际改变 scrollLeft。
 *
 * 结果按既有 `evidence/native-zoom.json` 的形态记录：窗口外尺寸与 CSS 视口分开写，
 * 不把 1920 的无溢出记成发生滚动。工具不可用时明确失败，不靠 viewport 近似。
 * 场景取本 change 的评估工作区承载；证据根指向本 change，已归档证据不动。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, expect } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";

const CHANGE_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../openspec/changes/redesign-assessment-workspace",
);
const EVIDENCE_DIR = resolve(CHANGE_ROOT, "evidence");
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
    const scroller =
      globalThis.document.querySelector(".data-table-host") ??
      globalThis.document.querySelector(".ar-table-scroll") ??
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

const runCombination = async ({ page, cdp, server, windowSize, zoom }) => {
  // 评估候选目录：真实业务事实与筛选控件在原生缩放下可达。
  await page.goto(`${server.origin}${projectUrl(server, "/assessment")}`);
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  await expect(
    page.getByText(server.assessStartInput.riskInput.reference.entityId).first(),
  ).toBeVisible({ timeout: 60_000 });
  const metrics = await page.evaluate(() => ({
    outer: [globalThis.outerWidth, globalThis.outerHeight],
    inner: [globalThis.innerWidth, globalThis.innerHeight],
    dpr: globalThis.devicePixelRatio,
  }));
  expect(metrics.outer).toEqual([windowSize.width, windowSize.height]);
  expect(metrics.dpr).toBeCloseTo(zoom.percent / 100, 2);
  expect(metrics.inner[0]).toBeCloseTo(windowSize.width / (zoom.percent / 100), 0);

  // 左栏折叠与焦点恢复：键盘可达，导航项不因折叠丢失。
  const navigation = page.locator("[data-navigation]");
  const originalLinks = await navigation.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-navigation")),
  );
  const collapse = page.getByRole("button", { name: "收起导航" });
  await expect(page.locator(".app-nav")).toHaveCSS("width", "152px");
  await collapse.focus();
  await page.keyboard.press("Enter");
  const expand = page.getByRole("button", { name: "展开导航" });
  await expect(expand).toBeFocused();
  await expect(page.locator(".app-nav")).toHaveCSS("width", "48px");
  expect(
    await navigation.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-navigation")),
    ),
  ).toEqual(originalLinks);
  await page.keyboard.press("Enter");
  await expect(collapse).toBeFocused();
  // 评估域控件键盘可达：候选筛选之后焦点继续移动到下一个控件，焦点环真实可见。
  const riskSourceFilter = page.getByRole("button", { name: "标准化风险记录", exact: true });
  await riskSourceFilter.focus();
  await page.keyboard.press("Tab");
  const keyboardNavigationContinues = await page.evaluate(
    () =>
      globalThis.document.activeElement !== null &&
      globalThis.document.activeElement !== globalThis.document.body,
  );
  expect(keyboardNavigationContinues).toBe(true);
  const focusRingVisible = await focusIsVisible(page);
  expect(focusRingVisible).toBe(true);

  // 右栏停靠区可开合，页签键盘可达。
  const openDock = page.getByRole("button", { name: "打开停靠区" });
  await openDock.click();
  await expect(page.locator(".right-dock")).toHaveCSS("width", "352px");
  const contextTab = page.getByRole("tab", { name: "上下文", exact: true });
  await contextTab.focus();
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Agent", exact: true })).toBeFocused();
  await page.keyboard.press("Home");
  await expect(contextTab).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(openDock).toBeFocused();
  await expect(page.getByRole("tabpanel")).toHaveCount(0);

  const slug = `ch6-${windowSize.width}x${windowSize.height}-${zoom.percent}`;
  mkdirSync(SHOT_DIR, { recursive: true });
  const capture = async (suffix) => {
    // 原生缩放会改变 DPR；不传 CSS clip，避免自动截图按旧 DPR 裁掉右半屏。
    const { data } = await cdp.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    writeFileSync(resolve(SHOT_DIR, `${slug}-${suffix}.png`), Buffer.from(data, "base64"));
  };
  await capture("layout");

  // 评估记录目录：按完整风险输入分组，真实记录或诚实空态都可读，分页控件按当前页状态可用/禁用。
  await page.goto(`${server.origin}${projectUrl(server, "/assessment/records")}`);
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  // 记录区按当前页状态如实呈现：真实记录或诚实空态都不算失败，只有错误态不可接受。
  await expect(page.getByRole("heading", { name: "评估记录" }).first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.locator('[data-page-state="error"]')).toHaveCount(0);
  const nextPage = page.getByRole("button", { name: "续页" }).first();
  if ((await nextPage.count()) > 0) {
    await nextPage.focus();
    expect(await focusIsVisible(page)).toBe(true);
  }

  // 重评历史分区：没有精确风险输入时先提示选择，不默认首项。
  await page.goto(`${server.origin}${projectUrl(server, "/assessment/records?tab=history")}`);
  await expect(page.getByText("重评历史按精确风险输入读取")).toBeVisible({ timeout: 60_000 });

  // 评估候选目录：真实候选与筛选控件在原生缩放下可达。
  await page.goto(`${server.origin}${projectUrl(server, "/assessment")}`);
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  await expect(
    page.getByText(server.assessStartInput.riskInput.reference.entityId).first(),
  ).toBeVisible({ timeout: 60_000 });

  // 错误态：查询中断后如实呈现结构化错误与重试入口；恢复后重试读回真实数据。
  await page.route("**/queries/risk-assessment.read", (route) => route.abort());
  await page.goto(`${server.origin}${projectUrl(server, "/assessment")}`);
  await expect(page.getByText(/内容加载失败/)).toBeVisible({ timeout: 60_000 });
  await capture("error");
  await page.unroute("**/queries/risk-assessment.read");
  await page.getByRole("button", { name: "重试" }).click();
  await expect(
    page.getByText(server.assessStartInput.riskInput.reference.entityId).first(),
  ).toBeVisible({ timeout: 60_000 });

  const overflowResult = await measureOverflow(page);
  expect(overflowResult.pageOverflow).toBe(false);
  if (overflowResult.overflow) expect(overflowResult.scrolled).toBe(true);
  const workspace = await checkAssessmentWorkspaceAtZoom(page, server, capture);
  return {
    width: windowSize.width,
    height: windowSize.height,
    zoom: zoom.percent,
    ...metrics,
    ...overflowResult,
    navCollapsible: true,
    navigationSurvivesCollapse: true,
    dockOpened: true,
    keyboardNavigationContinues,
    focusRingVisible,
    focusRestored: true,
    errorVisible: true,
    errorRetryable: true,
    ...workspace,
    screenshots: [
      `native-zoom/${slug}-layout.png`,
      `native-zoom/${slug}-error.png`,
      `native-zoom/${slug}-start-form.png`,
      `native-zoom/${slug}-record-matrix.png`,
      `native-zoom/${slug}-history.png`,
      `native-zoom/${slug}-matrix.png`,
      `native-zoom/${slug}-overview.png`,
    ],
  };
};

/**
 * 评估工作区在原生缩放下仍可操作：就地表单的候选与监测选择、确认取消、
 * 冻结矩阵与质量页都可达。断言只落在可观察行为上，不锁具体数值。
 */
const checkAssessmentWorkspaceAtZoom = async (page, server, capture) => {
  const start = server.assessStartInput;
  await page.goto(`${server.origin}${projectUrl(server, "/assessment?mode=start")}`);
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  await page
    .locator("[data-page-section]")
    .getByRole("combobox")
    .first()
    .selectOption(start.spatialScopeRef.reference.entityId);
  const snapshotChip = page.getByRole("button", {
    name: start.applicabilityMetadataSnapshotRef.reference.entityId,
    exact: true,
  });
  const riskChip = page.getByRole("button", {
    name: start.riskInput.reference.entityId,
    exact: true,
  });
  await expect(snapshotChip).toBeVisible({ timeout: 60_000 });
  await expect(riskChip).toBeVisible({ timeout: 60_000 });
  await snapshotChip.click();
  await riskChip.click();
  // 焦点环按浏览器键盘可见性判定：先用键盘移动焦点，再看真实 outline。
  await riskChip.focus();
  await page.keyboard.press("Tab");
  expect(await focusIsVisible(page)).toBe(true);

  // 监测按序列选快照：序列与快照页在原生缩放下都可达。
  await page.getByRole("button", { name: "选择监测输入", exact: true }).click();
  await page.getByRole("button", { name: "地表沉降监测点 · 地表沉降", exact: true }).click();
  const snapshotItem = page.locator(
    `[data-monitoring-snapshot="${server.settlementMonitoringSnapshotRef.reference.entityId}"]`,
  );
  await expect(snapshotItem).toHaveCount(1, { timeout: 60_000 });
  await snapshotItem.getByRole("button").first().click();

  // 确认对话框：焦点落到取消，Escape 关闭，焦点归还触发按钮，且不发出写命令。
  const commands = [];
  const onRequest = (request) => {
    if (request.url().includes("/commands/")) commands.push(request.url());
  };
  page.on("request", onRequest);
  const trigger = page.getByRole("button", { name: "启动评估", exact: true });
  await expect(trigger).toBeEnabled();
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(commands, "取消不得发出任何写命令").toHaveLength(0);
  page.off("request", onRequest);
  await capture("start-form");

  const recordRef = server.assessmentRecordRef;
  await page.goto(
    `${server.origin}${projectUrl(
      server,
      `/assessment/records/${encodeURIComponent(recordRef.reference.entityId)}?version=${encodeURIComponent(recordRef.reference.versionId)}`,
    )}`,
  );
  const matrix = page.getByRole("img", { name: "P/C 风险矩阵" });
  await expect(matrix).toBeVisible({ timeout: 60_000 });
  expect(await page.locator("tbody tr").count()).toBeGreaterThan(0);
  const recordOverflow = await measureOverflow(page);
  expect(recordOverflow.mainHorizontalOverflow).toBe(false);
  if (recordOverflow.overflow) expect(recordOverflow.scrolled).toBe(true);
  await matrix.scrollIntoViewIfNeeded();
  await capture("record-matrix");
  const risk = server.assessStartInput.riskInput;
  await page.goto(
    `${server.origin}${projectUrl(
      server,
      `/assessment/records?tab=history&riskKind=${encodeURIComponent(risk.kind)}&riskId=${encodeURIComponent(risk.reference.entityId)}&riskVersion=${encodeURIComponent(risk.reference.versionId)}`,
    )}`,
  );
  await expect(
    page.getByRole("link", { name: recordRef.reference.entityId, exact: true }).first(),
  ).toBeVisible({ timeout: 60_000 });
  await page
    .getByRole("link", { name: recordRef.reference.entityId, exact: true })
    .first()
    .scrollIntoViewIfNeeded();
  const historyOverflow = await measureOverflow(page);
  expect(historyOverflow.mainHorizontalOverflow).toBe(false);
  if (historyOverflow.overflow) expect(historyOverflow.scrolled).toBe(true);
  await capture("history");
  await page.goto(`${server.origin}${projectUrl(server, "/assessment/matrix")}`);
  await expect(page.getByRole("img", { name: "P/C 风险矩阵" }).first()).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole("img", { name: "P/C 风险矩阵" }).first().scrollIntoViewIfNeeded();
  await capture("matrix");
  await page.goto(`${server.origin}${projectUrl(server, "/assessment/quality")}`);
  // 质量页由 PageFrame 承担唯一 h1：断言标题存在且唯一。
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("[data-quality-page]")).toBeVisible({ timeout: 60_000 });

  const workspaceOverflow = await measureOverflow(page);
  expect(workspaceOverflow.pageOverflow).toBe(false);
  if (workspaceOverflow.overflow) expect(workspaceOverflow.scrolled).toBe(true);
  await capture("overview");
  return {
    workspaceRegionsVisible: true,
    workspaceFocusable: true,
    startFormUsable: true,
    confirmCancelClean: true,
    recordOverflow,
    historyOverflow,
    overviewOverflow: workspaceOverflow,
  };
};

export const runNativeZoomEvidence = async () => {
  const server = await startBusinessBrowserServer({ dashboardAcceptance: true });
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
    const assessmentRecordRef = await page.evaluate(
      async (input) => {
        const base = `/api/v1/projects/${encodeURIComponent(input.projectId)}`;
        const commandId = "native-zoom-assessment";
        const started = await globalThis.fetch(`${base}/commands/workflow.start-run`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            schemaVersion: "1",
            commandId,
            idempotencyKey: commandId,
            issuedAt: new Date().toISOString(),
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
            payload: { ...input.assessStartInput, entryMode: "assess" },
          }),
        });
        if (!started.ok) throw new Error(`Native zoom assessment failed: ${started.status}`);
        const response = await globalThis.fetch(`${base}/queries/risk-assessment.read`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            schemaVersion: "1",
            queryId: "native-zoom-record",
            requestedAt: new Date().toISOString(),
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: input.sourceRefs.map((reference) => ({
              kind: "source-version",
              reference,
            })),
            payload: { operation: "record-catalog", riskInput: input.assessStartInput.riskInput },
          }),
        });
        const result = await response.json();
        if (result.kind !== "succeeded" || result.result.items.length === 0)
          throw new Error("Native zoom assessment has no established record");
        return result.result.items[0].assessmentRecordRef;
      },
      {
        projectId: server.projectId,
        assessStartInput: server.assessStartInput,
        sourceRefs: server.assessmentSourceVersionRefs,
      },
    );
    const evidenceServer = { ...server, assessmentRecordRef };
    for (const windowSize of WINDOWS) {
      for (const zoom of ZOOMS) {
        await setOuterWindow(cdp, windowSize.width, windowSize.height);
        const xWindowId = chromiumWindowId();
        await applyNativeZoom(xWindowId, zoom.steps);
        results.push(await runCombination({ page, cdp, server: evidenceServer, windowSize, zoom }));
      }
    }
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
    change: "redesign-assessment-workspace",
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
        "实际折叠左栏与右栏、浏览评估候选与记录目录、选择空间/适用性/风险输入与监测快照、打开并取消启动确认、浏览真实评估详情/所属历史/冻结矩阵与质量页、触发并恢复查询错误；有二维溢出时实际改变 scrollLeft",
      requestBoundary:
        "取证前经真实命令形成评估记录；交互确认只取消且零提交；错误场景只拦截一次评估读查询",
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

// 直接执行本文件即取证：需要专用 Xvfb 与 xdotool，缺任一即非零退出。
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runNativeZoomEvidence().then(
    (record) => process.stdout.write(`${JSON.stringify(record.results, null, 2)}\n`),
    (error) => {
      process.stderr.write(`NATIVE_ZOOM_FAILED:${error.stack ?? String(error)}\n`);
      process.exitCode = 1;
    },
  );
}
