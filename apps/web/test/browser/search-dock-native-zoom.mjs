/**
 * CH-9 搜索／待办／精确复核的原生桌面缩放取证（SD-S13）。
 *
 * 只用真实 Chromium 外窗口 + 原生 Ctrl+0 / Ctrl+plus：不用模拟 viewport、CSS zoom、
 * deviceScaleFactor 或 pageScaleFactor 假装 200%。1280×720、1440×900、1920×1080 三种外窗口
 * 各跑 100% 与 200%，共六个组合；每个组合真实执行键盘搜索、待办续页、精确复核的
 * 打开／取消／确认，并在二维区域上真正改变 scrollLeft。
 *
 * 结果写本 change 的 evidence 目录：窗口外尺寸与 CSS 视口分开记录，没有发生滚动就不记成滚动；
 * 工具或显示不可用时明确失败，不用近似值代替。场景取本 change 的搜索与待办；
 * 已归档 change 的证据路径不动。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";

import { chromium, expect } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";

const CHANGE_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../openspec/changes/deliver-search-dock-and-navigation",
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

/** 专属窗口 class：只用专用显示器上的这个 Chromium 接收 XTEST 键盘事件。 */
const WINDOW_CLASS = "riskflow-search-dock-zoom";

const xdotool = (...args) => execFileSync("xdotool", args, { encoding: "utf8" }).trim();

const chromiumWindowId = () => {
  const found = xdotool("search", "--onlyvisible", "--class", WINDOW_CLASS)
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

/** 深链必须带工程与资料来源声明，否则所属读按「未声明来源」拒绝。 */
const withProject = (server, pathname) => {
  const [base, existing = ""] = pathname.split("?");
  const params = new globalThis.URLSearchParams(existing);
  params.set("project", server.projectId);
  params.set(
    "assessmentSources",
    JSON.stringify({
      projectId: server.projectId,
      revisionId: null,
      refs: server.assessmentSourceVersionRefs,
    }),
  );
  return `${base}?${params.toString()}`;
};

const login = async (page, server) => {
  await page.goto(`${server.origin}/login?project=${server.projectId}`);
  await page.locator('input[name="loginName"]').fill(server.operatorLogin);
  await page.getByLabel("密码").fill(server.accountPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.locator('input[name="loginName"]')).toHaveCount(0, { timeout: 60_000 });
};

/** 真实命令：评估链同步跑完，产出可搜索的预警／处置任务／评估记录与正式建议。 */
const postBranch = (page, server, branch, envelope, kind) =>
  page.evaluate(
    async ({ branch: targetBranch, envelope: body, kind: envelopeKind, projectId }) => {
      const response = await globalThis.fetch(
        `/api/v1/projects/${encodeURIComponent(projectId)}/${envelopeKind}/${targetBranch}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body.envelope),
        },
      );
      return { status: response.status, body: await response.json() };
    },
    {
      branch,
      kind,
      envelope: { projectId: server.projectId, envelope },
      projectId: server.projectId,
    },
  );

/**
 * 建立本轮取证需要的真实事实：运行一次初评，取回真正读得出正文的预警（含处置任务与
 * 评估记录），并把一条同关键词复核任务留在待决状态供键盘搜索使用。
 */
const buildFacts = async (page, server) => {
  const commandId = "search-dock-zoom-assess";
  const started = await postBranch(
    page,
    server,
    "workflow.start-run",
    {
      schemaVersion: "1",
      commandId,
      idempotencyKey: commandId,
      issuedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: { ...server.assessStartInput, entryMode: "assess" },
    },
    "commands",
  );
  expect(started.status, JSON.stringify(started.body)).toBe(200);

  const catalog = await postBranch(
    page,
    server,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: "search-dock-zoom-warning-catalog",
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: { operation: "warning-catalog", pageSize: 50 },
    },
    "queries",
  );
  expect(catalog.status, JSON.stringify(catalog.body)).toBe(200);
  for (const item of catalog.body?.result?.items ?? []) {
    const record = await postBranch(
      page,
      server,
      "warning-response.read",
      {
        schemaVersion: "1",
        queryId: `search-dock-zoom-warning-${item.warningRecordRef.reference.entityId}`,
        requestedAt: new Date().toISOString(),
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        payload: { operation: "warning-read", warningRecordRef: item.warningRecordRef },
      },
      "queries",
    );
    if (record.status === 200 && record.body?.kind === "succeeded") return record.body.result;
  }
  throw new Error("真实初评没有产出可读预警");
};

const runCombination = async ({
  page,
  cdp,
  server,
  facts,
  windowSize,
  zoom,
  approvalSubmission,
}) => {
  const metrics = await page.evaluate(() => ({
    outer: [globalThis.outerWidth, globalThis.outerHeight],
    inner: [globalThis.innerWidth, globalThis.innerHeight],
    dpr: globalThis.devicePixelRatio,
  }));
  expect(metrics.outer).toEqual([windowSize.width, windowSize.height]);
  expect(metrics.dpr).toBeCloseTo(zoom.percent / 100, 2);
  expect(metrics.inner[0]).toBeCloseTo(windowSize.width / (zoom.percent / 100), 0);

  const slug = `ch9-${windowSize.width}x${windowSize.height}-${zoom.percent}`;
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

  // ---- 键盘搜索：Ctrl+K 打开，输入精确标识，焦点环可见，Escape 收起并把焦点交还触发按钮。
  await page.goto(`${server.origin}${withProject(server, "/overview?tab=todo")}`);
  await page.waitForLoadState("domcontentloaded");
  const panel = page.locator("[data-search-panel]");
  // 整页导航后外壳尚未挂载时首个按键会被丢掉：重试直到面板真的出现。
  await expect(async () => {
    if ((await panel.count()) === 0) await page.keyboard.press("Control+k");
    await expect(panel).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  const keyword = facts.warning.taskRef.reference.entityId;
  await panel.locator("[data-search-input]").fill(keyword);
  const hit = panel.locator('[data-search-result-kind="warning-response-task"]').first();
  await expect(hit).toBeVisible({ timeout: 60_000 });
  expect(await focusIsVisible(page)).toBe(true);
  await capture("search");
  const resultCount = await panel.locator("[data-search-result]").count();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-search-panel]")).toHaveCount(0);
  const triggerRefocused = await page.evaluate(() =>
    globalThis.document.activeElement?.hasAttribute("data-search-trigger"),
  );
  expect(triggerRefocused).toBe(true);

  // ---- 待办页：键盘搜索之后读取四来源；二维表格在原生缩放下局部滚动；续页读真实下一页。
  const todoOverflow = await measureOverflow(page);
  expect(todoOverflow.pageOverflow).toBe(false);
  expect(todoOverflow.mainHorizontalOverflow).toBe(false);
  if (todoOverflow.overflow) expect(todoOverflow.scrolled).toBe(true);
  const reviews = page.locator('[data-todo-source="reviews"]').first();
  await expect(reviews).toHaveAttribute("data-todo-state", "ready", { timeout: 60_000 });
  const firstPageItems = await reviews
    .locator("[data-todo-item]")
    .evaluateAll((items) => items.map((item) => item.textContent));
  const continueButton = reviews.locator("[data-todo-continue]");
  await expect(continueButton).toBeVisible();
  await continueButton.click();
  // 续页在既有事项后追加（与搜索续页同一语义）：读到事项数增长，且追加后没有重复。
  await expect
    .poll(
      async () =>
        page.locator('[data-todo-source="reviews"]').first().locator("[data-todo-item]").count(),
      { timeout: 60_000 },
    )
    .toBeGreaterThan(firstPageItems.length);
  const appendedPage = await page
    .locator('[data-todo-source="reviews"]')
    .first()
    .locator("[data-todo-item]")
    .evaluateAll((items) => items.map((item) => item.textContent));
  const appendedItems = appendedPage.slice(firstPageItems.length);
  expect(appendedItems.length, "待办续页必须真的读到新增事项").toBeGreaterThan(0);
  expect(new Set(appendedPage).size, "待办续页不得出现重复事项").toBe(appendedPage.length);
  await capture("todo");

  // ---- 精确复核：全屏覆盖层可打开并承载同一份精确正文。
  const taskId = approvalSubmission.reference.entityId;
  const versionId = approvalSubmission.reference.versionId;
  await page
    .locator(`[data-todo-item-ref="${taskId}"]`)
    .getByRole("link", { name: "详情" })
    .click();
  await expect(page.locator("[data-review-overlay]")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("[data-review-detail]")).toHaveAttribute(
    "data-review-status",
    "submitted",
    { timeout: 60_000 },
  );
  await capture("review-overlay");
  const overlay = page.locator("[data-review-overlay]");
  expect(await overlay.evaluate((element) => element.matches(":modal"))).toBe(true);
  const queueDecision = overlay.locator('[data-review-decision="approve-unchanged"] button');
  await expect(queueDecision).toBeEnabled({ timeout: 60_000 });

  const commands = [];
  const onRequest = (request) => {
    if (request.url().includes("/commands/")) commands.push(request.url());
  };
  page.on("request", onRequest);
  let cancelFocusVisible;
  try {
    // 用键盘激活决定：确认层的初始焦点继承键盘模态，焦点环因此可见。
    await queueDecision.focus();
    await page.keyboard.press("Enter");
    // 确认层是原生 dialog；用它的标题唯一定位，避免与复核正文同时命中。
    const dialog = page.getByRole("dialog", { name: "确认命令" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();
    cancelFocusVisible = await focusIsVisible(page);
    expect(cancelFocusVisible).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "确认命令" })).toHaveCount(0);
    await expect(overlay).toBeVisible();
  } finally {
    page.off("request", onRequest);
  }
  expect(commands, "取消不得发出任何写命令").toHaveLength(0);
  await capture("review-cancelled");
  await queueDecision.click();
  const submitted = page.waitForResponse((response) =>
    response.url().includes("/commands/risk-identification.approve-acceptance"),
  );
  await page
    .getByRole("dialog", { name: "确认命令" })
    .getByRole("button", { name: "确认提交" })
    .click();
  const decided = await submitted;
  expect(decided.status(), JSON.stringify(await decided.json())).toBe(200);
  await expect(page.locator("[data-review-detail]")).toHaveAttribute(
    "data-review-status",
    "decided",
  );
  await capture("review-confirmed");
  await page.getByRole("button", { name: "关闭复核" }).click();
  await expect(overlay).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("tab")).toBe("todo");

  return {
    width: windowSize.width,
    height: windowSize.height,
    zoom: zoom.percent,
    ...metrics,
    search: {
      keyboardShortcut: "Control+k",
      keyword,
      results: resultCount,
      focusRingVisible: true,
      escapeClosed: true,
      triggerRefocused,
      screenshots: captured.filter((item) => item.endsWith("-search.png")),
    },
    todo: {
      firstPageItems: firstPageItems.length,
      appendedItems: appendedItems.length,
      totalItems: appendedPage.length,
      duplicateItems: appendedPage.length - new Set(appendedPage).size,
    },
    overflow: todoOverflow,
    review: {
      taskId,
      versionId,
      overlayVisible: true,
      overlayClosed: true,
      decisionCancelled: true,
      writeCommandsOnCancel: commands.length,
      cancelFocusVisible,
      decisionConfirmed: true,
    },
    screenshots: captured,
  };
};

export const runNativeZoomEvidence = async () => {
  const server = await startBusinessBrowserServer({ searchDockAcceptance: true });
  let browser;
  const results = [];
  try {
    // viewport:null 保留原生外窗口；专用 class 防止键盘误送至同显示器上的其它 Chromium。
    browser = await chromium.launch({
      headless: false,
      args: [`--class=${WINDOW_CLASS}`],
    });
    // 服务是真实 HTTPS（自签 loopback 证书）；只忽略证书信任，不模拟页面或降低 Secure Cookie 语义。
    const context = await browser.newContext({ viewport: null, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await login(page, server);
    const facts = { warning: await buildFacts(page, server) };
    // 每个组合用一条不同的待决复核任务确认：确认是真实写命令，不能在同一任务上重放。
    const approvalSubmissions = server.searchDock.pagedApprovalSubmissions.slice(1, 7);
    expect(approvalSubmissions.length).toBe(6);
    let reviewIndex = 0;
    for (const windowSize of WINDOWS) {
      for (const zoom of ZOOMS) {
        await setOuterWindow(cdp, windowSize.width, windowSize.height);
        const xWindowId = chromiumWindowId();
        await applyNativeZoom(xWindowId, zoom.steps);
        results.push(
          await runCombination({
            page,
            cdp,
            server,
            facts,
            windowSize,
            zoom,
            approvalSubmission: approvalSubmissions[reviewIndex],
          }),
        );
        reviewIndex += 1;
      }
    }
    // 施工图对续页与局部滚动的取证义务：六个组合都必须真的读到下一页，
    // 且至少一个组合必须实际改变二维正文的 scrollLeft。
    expect(results.every((result) => result.todo.appendedItems > 0)).toBe(true);
    expect(
      results.some((result) => result.overflow.scrolled),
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
    change: "deliver-search-dock-and-navigation",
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
        "六个组合逐项执行 Ctrl+K 键盘搜索（焦点环可见、Escape 收起并交还焦点）、待办续页与二维表格局部滚动、精确复核覆盖层打开／取消（零写命令）／确认（原决定命令）",
      requestBoundary: "取证只读搜索与待办；复核只确认一次原决定命令，取消不产生任何写命令",
      transport:
        "浏览器访问真实 HTTPS loopback（自签证书仅忽略信任）；Secure/SameSite Cookie 与业务请求未经伪 scheme 或忽略语义处理",
      display:
        "需要至少 1920x1080 的专用 Xvfb；外窗口尺寸由 CDP 设置并严格断言，显示不足会失败而不是裁剪后计为通过",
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
