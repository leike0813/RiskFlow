/**
 * ui-01 ~ ui-05 统一原生桌面缩放取证。
 *
 * 运行：
 *   xvfb-run -a -s "-screen 0 2560x1440x24" node \
 *     apps/web/test/browser/ui-refactor-native-zoom.mjs
 *
 * 使用正式生产构建（apps/web/dist）与真实业务服务（真实 PostgreSQL、正式迁移、真实会话、
 * 生产 HTTP/SSE）；Chromium 上下文 viewport:null，不设置模拟 viewport。三种外窗口
 * （1280×720 / 1440×900 / 1920×1080）× 100% / 200% 共六种组合均由 CDP 设置外窗口、
 * 由 xdotool 发送原生 Ctrl+0 / Ctrl+plus，截图由 CDP Page.captureScreenshot 保存。
 *
 * 末尾可指定单个外窗口宽度，使用 RISKFLOW_ZOOM_DIR 分批保存证据。
 * 合成样本统一标注「合成样本，待甲方复核」。
 */
/* global document, getComputedStyle, fetch */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, URL, URLSearchParams } from "node:url";

import { chromium, expect } from "@playwright/test";

import { startBusinessBrowserServer, unitParams } from "./business-server.mjs";
import { startQualityBrowserServer } from "./server.mjs";

const EVIDENCE_DIR = resolve(
  process.env.RISKFLOW_ZOOM_DIR ??
    "openspec/changes/simplify-ui-runtime-and-acceptance/evidence/native-zoom",
);
const SHOT_DIR = EVIDENCE_DIR;
const WINDOW_CLASS = "riskflow-ui-refactor-zoom";
const width = process.argv[2];
const RUNNER_COMMAND =
  'xvfb-run -a -s "-screen 0 2560x1440x24" node apps/web/test/browser/ui-refactor-native-zoom.mjs' +
  (width ? " " + width : "");

const CHANGE_IDS = [
  "ui-01-design-shell-and-overview",
  "ui-02-auth-ops-engineering-and-knowledge",
  "ui-03-documents-monitoring-and-identification",
  "ui-04-assessment-warning-and-response",
  "ui-05-decisions-trace-audit-quality-report-and-agent",
];

const WINDOWS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
].filter((size) => !width || size.width === Number(width));
if (!WINDOWS.length) throw new Error("请选择已有的外窗口宽度");
const ZOOMS = [
  { percent: 100, steps: 0 },
  { percent: 200, steps: 5 },
];

const messageOf = (error) => (error instanceof Error ? error.message : String(error));

const addCheck = (checks, issues, name, ok, detail) => {
  const passed = Boolean(ok);
  checks.push({
    name,
    ok: passed,
    ...(detail === undefined ? {} : { detail }),
  });
  if (!passed) issues.push({ name, ...(detail === undefined ? {} : { detail }) });
  return passed;
};

const xdotool = (...args) => execFileSync("xdotool", args, { encoding: "utf8" }).trim();

const preflightTooling = () => {
  if (process.platform !== "win32") {
    if (!process.env.DISPLAY) {
      throw new Error("DISPLAY 未设置：原生桌面缩放取证必须有可用的 X 显示（使用 xvfb-run 启动）");
    }
    try {
      xdotool("getmouselocation");
    } catch (error) {
      throw new Error("xdotool 不可用或无法连接当前 DISPLAY：" + messageOf(error), {
        cause: error,
      });
    }
  }
};

const chromiumWindowId = () => {
  const found = xdotool("search", "--onlyvisible", "--class", WINDOW_CLASS)
    .split("\n")
    .filter(Boolean);
  if (found.length !== 1) {
    throw new Error("需要唯一可见的 Chromium 原生窗口，实际找到 " + found.length + " 个");
  }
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
  if (bounds.width !== width || bounds.height !== height) {
    throw new Error(
      "外窗口 bounds 回读不一致：期望 " +
        width +
        "x" +
        height +
        "，实际 " +
        bounds.width +
        "x" +
        bounds.height,
    );
  }
  await delay(200);
  return { windowId, bounds };
};

const applyNativeZoom = async (xWindowId, steps) => {
  // 专用 Xvfb 没有窗口管理器；XTEST 键盘事件只聚焦目标 Chromium，不用窗口激活协议。
  xdotool("windowfocus", String(xWindowId));
  xdotool("key", "ctrl+0");
  for (let index = 0; index < steps; index += 1) {
    xdotool("key", "ctrl+plus");
  }
  await delay(650);
};

const buildPageUrl = (server, pathname, { project = true } = {}) => {
  const [base, existing = ""] = pathname.split("?");
  const params = new URLSearchParams(existing);
  if (project) {
    params.set("project", server.projectId);
    const unit = unitParams(server);
    for (const [key, value] of Object.entries(unit)) params.set(key, value);
    params.set(
      "assessmentSources",
      JSON.stringify({
        projectId: server.projectId,
        revisionId: null,
        refs: server.assessmentSourceVersionRefs,
      }),
    );
  }
  const query = params.toString();
  return new URL(base + (query === "" ? "" : "?" + query), server.origin).href;
};

const loginPageButton = (page) => page.getByRole("button", { name: "登录", exact: true });

const loginAs = async (page, loginName, password, targetUrl) => {
  await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const loginButton = loginPageButton(page);
  await Promise.race([
    loginButton.waitFor({ state: "visible", timeout: 30_000 }),
    page.getByRole("button", { name: "登出", exact: true }).waitFor({
      state: "attached",
      timeout: 30_000,
    }),
  ]);
  const needsLogin = await loginButton.isVisible().catch(() => false);
  if (needsLogin) {
    const gate = page.locator('input[name="loginName"]').first();
    await gate.fill(loginName);
    await page.getByLabel("密码", { exact: true }).fill(password);
    await loginButton.click();
    await expect(loginButton).toHaveCount(0, { timeout: 60_000 });
    await expect(page.locator(".app-shell")).toBeVisible({ timeout: 30_000 });
  }
  const target = new URL(targetUrl);
  if (new URL(page.url()).pathname !== target.pathname) {
    await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  }
  await expect(page.locator(".app-shell")).toBeVisible({ timeout: 30_000 });
};

const logout = async (page, { capture, combo, defects } = {}) => {
  const menu = page.locator(".app-user-menu");
  if ((await menu.count()) === 0) return true;
  let blockedReason = null;
  try {
    if (!(await menu.evaluate((node) => node.hasAttribute("open")))) {
      await menu.locator("summary").click({ timeout: 5000 });
    }
    await expect(menu).toHaveAttribute("open", "", { timeout: 5000 });
    await page.getByRole("button", { name: "登出", exact: true }).click({ timeout: 5000 });
  } catch (error) {
    blockedReason = messageOf(error);
    let screenshot = null;
    if (capture) {
      try {
        screenshot = await capture("logout-blocked");
      } catch {
        /* 截图失败时仍保留结构化缺陷。 */
      }
    }
    if (defects) {
      defects.push({
        combo: combo ?? "unknown",
        page: "shell/logout",
        kind: "logout-blocked",
        detail: { reason: blockedReason },
        screenshot,
      });
    }
    // 兜底：模态/停靠覆盖层挡住用户菜单时直接打开菜单并触发登出，避免中断后续组合取证。
    await menu
      .evaluate((node) => {
        if (!node.hasAttribute("open")) node.setAttribute("open", "");
      })
      .catch(() => undefined);
    await delay(100);
    const button = page.getByRole("button", { name: "登出", exact: true });
    if ((await button.count()) > 0) {
      try {
        await button.first().click({ force: true, timeout: 5000 });
      } catch {
        await button
          .first()
          .evaluate((element) => element.click())
          .catch(() => undefined);
      }
    } else {
      await page
        .goto(new URL("/login", page.url()).href, {
          waitUntil: "domcontentloaded",
          timeout: 30_000,
        })
        .catch(() => undefined);
    }
  }
  await expect(loginPageButton(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "登出", exact: true })).toHaveCount(0);
  return blockedReason === null;
};

const ensureNoPageErrors = (pageErrors, stage) => {
  if (pageErrors.length > 0) {
    throw new Error(stage + " 捕获到浏览器 pageerror/崩溃：" + pageErrors.join(" | "));
  }
};

const settle = async (page) => {
  await page
    .waitForFunction(
      () => document.querySelectorAll('main [data-page-state="loading"]').length === 0,
      null,
      { timeout: 12_000 },
    )
    .catch(() => undefined);
  await delay(150);
};

const awaitLoadingGone = async (page) => {
  await page
    .waitForFunction(
      () => document.querySelectorAll('main [data-page-state="loading"]').length === 0,
      null,
      { timeout: 12_000 },
    )
    .catch(() => undefined);
};

/** 导航前若当前壳层未被模态遮挡，先切到目标视图模式，保证进入全屏覆盖层路由时已处于所需模式。 */
const preSwitchMode = async (page, mode) => {
  if (!(await visible(page.locator(".view-mode-switch"), 800))) return;
  try {
    await ensureMode(page, mode);
  } catch {
    // 目标路由导航后再按页面实测切换；模态覆盖层会拦截壳层点击，属于正常焦点陷阱。
  }
};

const ensureMode = async (page, mode) => {
  const label = mode === "simple" ? "简洁视图" : "完整视图";
  const button = page.getByRole("button", { name: label, exact: true });
  await expect(button).toBeVisible({ timeout: 15_000 });
  if ((await button.getAttribute("aria-pressed")) !== "true") {
    await button.click();
  }
  await expect(page.locator(".app-shell")).toHaveAttribute("data-view-mode", mode, {
    timeout: 10_000,
  });
  await delay(150);
  return mode;
};

const visible = async (locator, timeout = 5000) => {
  try {
    await locator.first().waitFor({ state: "visible", timeout });
    return true;
  } catch {
    return false;
  }
};

const readLayout = (page) =>
  page.evaluate(() => {
    const shell = document.querySelector(".app-shell");
    const nav = document.querySelector(".app-nav");
    const dock = document.querySelector(".right-dock");
    const main = document.querySelector(".app-main");
    const round = (value) => Math.round(Number(value) * 100) / 100;
    return {
      viewMode: shell?.getAttribute("data-view-mode") ?? null,
      navState: shell?.getAttribute("data-nav") ?? null,
      dockState: shell?.getAttribute("data-dock") ?? null,
      navWidth: nav ? round(nav.getBoundingClientRect().width) : null,
      dockWidth: dock ? round(dock.getBoundingClientRect().width) : null,
      mainWidth: main ? round(main.getBoundingClientRect().width) : null,
      gridTemplateColumns: shell ? getComputedStyle(shell).gridTemplateColumns : null,
    };
  });

const readGeneric = (page) =>
  page.evaluate(() => {
    const shell = document.querySelector(".app-shell");
    const nav = document.querySelector(".app-nav");
    const dock = document.querySelector(".right-dock");
    const main = document.querySelector(".app-main");
    const header = document.querySelector(".app-header");
    const closedDockPanel = document.querySelector('.right-dock[data-panel="closed"] .dock-panel');
    const h1s = [...document.querySelectorAll("main h1")];
    const h1 = h1s[0] ?? null;
    const rectOf = (element) => {
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return {
        x: Math.round(r.x * 100) / 100,
        y: Math.round(r.y * 100) / 100,
        width: Math.round(r.width * 100) / 100,
        height: Math.round(r.height * 100) / 100,
        right: Math.round(r.right * 100) / 100,
        bottom: Math.round(r.bottom * 100) / 100,
      };
    };
    const h1Rect = rectOf(h1);
    const headerRect = rectOf(header);
    const mainRect = rectOf(main);
    const closedDockPanelVisible =
      closedDockPanel !== null && getComputedStyle(closedDockPanel).display !== "none";
    const closedDockPanelRect = closedDockPanelVisible ? rectOf(closedDockPanel) : null;
    const overlap = (a, b) =>
      a !== null &&
      b !== null &&
      !(a.right <= b.x || a.x >= b.right || a.bottom <= b.y || a.y >= b.bottom);
    const closedDockPanelOverlapsMain =
      closedDockPanelVisible && overlap(closedDockPanelRect, mainRect);
    const closedDockPanelOverlapsHeader =
      closedDockPanelVisible && overlap(closedDockPanelRect, headerRect);
    return {
      url: globalThis.location.href,
      documentTitle: document.title,
      h1Count: h1s.length,
      h1Texts: h1s.map((node) => (node.textContent ?? "").trim()),
      h1Rect,
      h1ClippedHorizontally:
        h1Rect !== null && (h1Rect.x < -1 || h1Rect.right > globalThis.innerWidth + 1),
      bodyTextLength: (document.body.innerText ?? "").trim().length,
      pageStates: [...document.querySelectorAll("[data-page-state]")].map((element) => ({
        state: element.getAttribute("data-page-state"),
        text: (element.textContent ?? "").trim().slice(0, 120),
      })),
      shell: shell
        ? {
            viewMode: shell.getAttribute("data-view-mode"),
            nav: shell.getAttribute("data-nav"),
            dock: shell.getAttribute("data-dock"),
            gridTemplateColumns: getComputedStyle(shell).gridTemplateColumns,
          }
        : null,
      widths: {
        nav: nav ? Math.round(nav.getBoundingClientRect().width * 100) / 100 : null,
        dock: dock ? Math.round(dock.getBoundingClientRect().width * 100) / 100 : null,
        main: main ? Math.round(main.getBoundingClientRect().width * 100) / 100 : null,
      },
      viewport: {
        innerWidth: globalThis.innerWidth,
        innerHeight: globalThis.innerHeight,
        dpr: globalThis.devicePixelRatio,
      },
      closedDockPanel: {
        visible: closedDockPanelVisible,
        rect: closedDockPanelRect,
        overlapsMain: closedDockPanelOverlapsMain,
        overlapsHeader: closedDockPanelOverlapsHeader,
        hiddenAttribute: closedDockPanel ? closedDockPanel.hasAttribute("hidden") : null,
        display: closedDockPanel ? getComputedStyle(closedDockPanel).display : null,
      },
      headerRect,
      headerClippedHorizontally:
        header !== null && (headerRect.x < -1 || headerRect.right > globalThis.innerWidth + 1),
      overflow: {
        documentScrollWidth: document.documentElement.scrollWidth,
        documentClientWidth: document.documentElement.clientWidth,
        bodyScrollWidth: document.body.scrollWidth,
        mainScrollWidth: main?.scrollWidth ?? null,
        mainClientWidth: main?.clientWidth ?? null,
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      },
    };
  });

/**
 * 二维横向滚动实测：仅在 scrollWidth > clientWidth 且实际改变 scrollLeft 时记 scrolled=true。
 * 无溢出或滚动位置未变化一律记 false，绝不把无溢出记成发生滚动。
 */
const measureHorizontalScroller = (page) =>
  page.evaluate(() => {
    const selector = [
      ".data-table-host",
      ".ar-table-scroll",
      ".rf-rm5-wrap",
      ".rf-matrix-wrap",
      ".rf-quality-table-wrap",
      ".rf-audit-table-wrap",
      ".rf-split-aside",
      ".dw-body",
      ".dw-library",
      ".app-main",
      "[role='region'][aria-label='矩阵评估记录表']",
      "table",
    ].join(", ");
    const all = [...new Set(document.querySelectorAll(selector))].filter(
      (element) => element.clientWidth > 0,
    );
    const overflowing = all.filter((element) => element.scrollWidth > element.clientWidth);
    const target = overflowing[0] ?? all[0];
    const pageOverflow =
      document.documentElement.scrollWidth > document.documentElement.clientWidth;
    if (target === undefined) {
      return {
        found: false,
        element: null,
        overflow: false,
        scrollLeftBefore: 0,
        scrollLeftAfter: 0,
        scrolled: false,
        pageOverflow,
        candidateCount: 0,
        overflowingCount: 0,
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
      element: target.getAttribute("aria-label") || target.className || target.tagName,
      clientWidth: target.clientWidth,
      scrollWidth: target.scrollWidth,
      overflow,
      scrollLeftBefore: before,
      scrollLeftAfter: after,
      scrolled: overflow && after !== before,
      pageOverflow,
      candidateCount: all.length,
      overflowingCount: overflowing.length,
    };
  });

const postQuery = (page, server, branch, payload, sourceVersionRefs = []) =>
  page.evaluate(
    async ({ origin, projectId, branch, payload, sourceVersionRefs }) => {
      const response = await fetch(
        origin +
          "/api/v1/projects/" +
          encodeURIComponent(projectId) +
          "/queries/" +
          encodeURIComponent(branch),
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { accept: "application/json", "content-type": "application/json" },
          body: JSON.stringify({
            schemaVersion: "1",
            queryId:
              "ui-refactor-zoom-" +
              branch +
              "-" +
              Date.now() +
              "-" +
              Math.random().toString(36).slice(2),
            requestedAt: new Date().toISOString(),
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: sourceVersionRefs,
            payload,
          }),
        },
      );
      const text = await response.text();
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
      return { status: response.status, body };
    },
    {
      origin: server.origin,
      projectId: server.projectId,
      branch,
      payload,
      sourceVersionRefs,
    },
  );

const postCommand = (page, server, command, payload) =>
  page.evaluate(
    async ({ origin, projectId, command, payload }) => {
      const id =
        "ui-refactor-zoom-" +
        command +
        "-" +
        Date.now() +
        "-" +
        Math.random().toString(36).slice(2);
      const response = await fetch(
        origin + "/api/v1/projects/" + encodeURIComponent(projectId) + "/commands/" + command,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { accept: "application/json", "content-type": "application/json" },
          body: JSON.stringify({
            schemaVersion: "1",
            commandId: id,
            idempotencyKey: id,
            issuedAt: new Date().toISOString(),
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
            payload,
          }),
        },
      );
      const text = await response.text();
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
      return { status: response.status, body };
    },
    { origin: server.origin, projectId: server.projectId, command, payload },
  );

const resolveIds = async (page, server) => {
  const resolution = { assessmentRecordRef: null, warningRef: null, taskRef: null, notes: [] };
  const sourceRefs = server.assessmentSourceVersionRefs.map((reference) => ({
    kind: "source-version",
    reference,
  }));
  try {
    let records = await postQuery(
      page,
      server,
      "risk-assessment.read",
      { operation: "record-catalog", pageSize: 50 },
      sourceRefs,
    );
    if (records.status === 200 && records.body?.kind === "succeeded") {
      const first = records.body.result?.items?.[0];
      if (first?.assessmentRecordRef?.reference) {
        resolution.assessmentRecordRef = first.assessmentRecordRef.reference;
      }
    } else {
      resolution.notes.push({
        step: "record-catalog",
        status: records.status,
        kind: records.body?.kind ?? null,
      });
    }
    if (resolution.assessmentRecordRef === null) {
      const started = await postCommand(page, server, "workflow.start-run", {
        ...server.assessStartInput,
        entryMode: "assess",
      });
      resolution.notes.push({
        step: "workflow.start-run",
        status: started.status,
        kind: started.body?.kind ?? null,
      });
      await delay(500);
      records = await postQuery(
        page,
        server,
        "risk-assessment.read",
        { operation: "record-catalog", pageSize: 50 },
        sourceRefs,
      );
      if (records.status === 200 && records.body?.kind === "succeeded") {
        const first = records.body.result?.items?.[0];
        if (first?.assessmentRecordRef?.reference) {
          resolution.assessmentRecordRef = first.assessmentRecordRef.reference;
        }
      } else {
        resolution.notes.push({
          step: "record-catalog-after-start",
          status: records.status,
          kind: records.body?.kind ?? null,
        });
      }
    }
  } catch (error) {
    resolution.notes.push({ step: "assessment-record", error: messageOf(error) });
  }
  if (resolution.assessmentRecordRef === null) {
    resolution.notes.push({ step: "assessment-record", reason: "真实种子下未解析到评估记录引用" });
  }
  try {
    const warnings = await postQuery(page, server, "warning-response.read", {
      operation: "warning-catalog",
      pageSize: 50,
    });
    if (warnings.status === 200 && warnings.body?.kind === "succeeded") {
      const items = warnings.body.result?.items ?? [];
      const assessment = resolution.assessmentRecordRef;
      // 优先选择本轮评估记录对应的真实预警；catalog 列表项才是可读的预警记录身份。
      const matching =
        assessment === null
          ? undefined
          : items.find(
              (item) =>
                item.assessmentRecordRef?.reference?.entityId === assessment.entityId &&
                item.assessmentRecordRef?.reference?.versionId === assessment.versionId,
            );
      const chosen = matching ?? items[0];
      if (chosen?.warningRecordRef?.reference) {
        resolution.warningRef = chosen.warningRecordRef.reference;
      } else {
        resolution.notes.push({ step: "warning-catalog", reason: "catalog 未返回可用预警记录" });
      }
    } else {
      resolution.notes.push({
        step: "warning-catalog",
        status: warnings.status,
        kind: warnings.body?.kind ?? null,
      });
    }
  } catch (error) {
    resolution.notes.push({ step: "warning-catalog", error: messageOf(error) });
  }
  try {
    const tasks = await postQuery(page, server, "warning-response.read", {
      operation: "task-catalog",
      pageSize: 50,
    });
    if (tasks.status === 200 && tasks.body?.kind === "succeeded") {
      const first = tasks.body.result?.items?.[0];
      if (first?.taskRef?.reference) resolution.taskRef = first.taskRef.reference;
    }
  } catch (error) {
    resolution.notes.push({ step: "task-catalog", error: messageOf(error) });
  }
  if (resolution.taskRef === null) {
    resolution.taskRef = server.migrationTaskRef?.reference ?? server.warningDetailRef ?? null;
  }
  return resolution;
};

const exerciseEvidenceDrawer = async ({ page, trigger, capture, suffix }) => {
  const result = {
    triggerCount: await trigger.count().catch(() => 0),
    opened: false,
    state: null,
    hasMarkElement: false,
    escapeClosed: false,
    focusReturned: false,
  };
  if (result.triggerCount === 0) return result;
  try {
    await trigger
      .first()
      .scrollIntoViewIfNeeded()
      .catch(() => undefined);
    await trigger.first().click({ timeout: 5000 });
    await page.locator('[data-drawer="evidence"]').waitFor({ state: "visible", timeout: 8000 });
    result.opened = true;
    await page
      .waitForFunction(
        () => {
          const element = document.querySelector(".evidence-access-body");
          if (element === null) return false;
          const state = element.getAttribute("data-evidence-state");
          return state !== "loading" && state !== "idle";
        },
        null,
        { timeout: 10_000 },
      )
      .catch(() => undefined);
    result.state = await page
      .locator(".evidence-access-body")
      .getAttribute("data-evidence-state")
      .catch(() => null);
    result.hasMarkElement = (await page.locator(".evidence-access-body mark").count()) > 0;
    if (capture !== undefined) await capture(suffix);
    await page.keyboard.press("Escape");
    await page.locator('[data-drawer="evidence"]').waitFor({ state: "detached", timeout: 4000 });
    result.escapeClosed = true;
    await delay(150);
    result.focusReturned = await trigger
      .first()
      .evaluate((element) => document.activeElement === element)
      .catch(() => false);
  } catch (error) {
    result.error = messageOf(error);
    await page.keyboard.press("Escape").catch(() => undefined);
  }
  return result;
};

/* ------------------------------------------------------------------ 页面检查 */

const checkOverview = async ({ page, checks, issues, capture }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "工程全局看板", h1);
  await capture("overview-top");
  addCheck(
    checks,
    issues,
    "overview-kpis",
    await visible(page.locator('[data-overview-kpis="true"]'), 5000),
  );
  addCheck(
    checks,
    issues,
    "current-scope-section",
    await visible(page.locator('section[aria-label="当前范围状态"]'), 5000),
  );
  addCheck(
    checks,
    issues,
    "scope-matrix-ready",
    (await page.locator('[data-scope-matrix="ready"]').count()) > 0,
  );
  const h2Texts = (await page.locator("main h2").allInnerTexts()).map((text) => text.trim());
  addCheck(
    checks,
    issues,
    "section-structure",
    h2Texts.some((text) => text.includes("当前范围状态")) &&
      h2Texts.some((text) => text.includes("待处理摘要")),
    h2Texts.slice(0, 10),
  );
  const ribbon = page.locator('[data-scope-ribbon="true"]');
  const ribbonVisible = await visible(ribbon, 3000);
  const ribbonSelects = await ribbon.locator("select").count();
  addCheck(checks, issues, "scope-ribbon", ribbonVisible && ribbonSelects === 3, {
    ribbonVisible,
    ribbonSelects,
  });

  const search = {
    opened: false,
    inputVisible: false,
    escapeClosed: false,
    triggerRefocused: false,
  };
  const searchTrigger = page.locator("[data-search-trigger]");
  try {
    await searchTrigger.click({ timeout: 5000 });
    await page.locator("[data-search-panel]").waitFor({ state: "visible", timeout: 5000 });
    search.opened = true;
    search.inputVisible = await page
      .locator("[data-search-input]")
      .isVisible()
      .catch(() => false);
    await page.keyboard.press("Escape");
    await page.locator("[data-search-panel]").waitFor({ state: "detached", timeout: 4000 });
    search.escapeClosed = true;
    await delay(100);
    search.triggerRefocused = await searchTrigger.evaluate(
      (element) => document.activeElement === element,
    );
  } catch (error) {
    search.error = messageOf(error);
    await page.keyboard.press("Escape").catch(() => undefined);
  }
  addCheck(
    checks,
    issues,
    "search-panel",
    search.opened && search.inputVisible && search.escapeClosed && search.triggerRefocused,
    search,
  );

  const nav = { initial: await readLayout(page) };
  const navToggle = page.locator(".app-nav-toggle");
  try {
    await navToggle.click({ timeout: 5000 });
    await delay(150);
    nav.afterToggle = await readLayout(page);
    nav.flipped = nav.afterToggle.navState !== nav.initial.navState;
    nav.widthChanged =
      nav.initial.navState === "expanded"
        ? nav.afterToggle.navWidth < nav.initial.navWidth
        : nav.afterToggle.navWidth > nav.initial.navWidth;
    await navToggle.click({ timeout: 5000 });
    await delay(150);
    nav.restored = await readLayout(page);
    nav.restoredStateOk = nav.restored.navState === nav.initial.navState;
  } catch (error) {
    nav.error = messageOf(error);
  }
  addCheck(
    checks,
    issues,
    "nav-collapse",
    nav.flipped === true && nav.widthChanged === true && nav.restoredStateOk === true,
    nav,
  );

  const dock = { initial: await readLayout(page) };
  try {
    if (dock.initial.dockState === "open") {
      dock.initialPanel = await page
        .locator(".right-dock")
        .getAttribute("data-panel")
        .catch(() => null);
      await page.getByRole("button", { name: "关闭停靠区", exact: true }).click({ timeout: 5000 });
      await delay(150);
      dock.closed = await readLayout(page);
      dock.openButtonVisible = await page
        .getByRole("button", { name: "打开停靠区", exact: true })
        .isVisible()
        .catch(() => false);
      await page.getByRole("button", { name: "打开停靠区", exact: true }).click({ timeout: 5000 });
      await delay(150);
      dock.reopened = await readLayout(page);
      dock.ok =
        dock.closed.dockState === "closed" &&
        dock.openButtonVisible &&
        dock.reopened.dockState === "open";
    } else {
      await page.getByRole("button", { name: "打开停靠区", exact: true }).click({ timeout: 5000 });
      await delay(150);
      dock.opened = await readLayout(page);
      dock.closeButtonVisible = await page
        .getByRole("button", { name: "关闭停靠区", exact: true })
        .isVisible()
        .catch(() => false);
      await page.getByRole("button", { name: "关闭停靠区", exact: true }).click({ timeout: 5000 });
      await delay(150);
      dock.reclosed = await readLayout(page);
      dock.ok =
        dock.opened.dockState === "open" &&
        dock.closeButtonVisible &&
        dock.reclosed.dockState === "closed";
    }
  } catch (error) {
    dock.error = messageOf(error);
  }
  addCheck(checks, issues, "right-dock-toggle", dock.ok === true, dock);

  const drawer = { available: false };
  const cell = page.locator('[data-scope-matrix-cell="true"]').first();
  try {
    if ((await cell.count()) === 0) throw new Error("范围定位网格无单元单元格");
    drawer.available = true;
    await cell.scrollIntoViewIfNeeded().catch(() => undefined);
    await cell.click({ timeout: 5000 });
    await page.locator('[data-unit-drawer="true"]').waitFor({ state: "visible", timeout: 5000 });
    drawer.opened = true;
    drawer.title = await page
      .locator("#ov-unit-drawer-title")
      .innerText()
      .catch(() => null);
    await capture("overview-unit-drawer");
    await page.keyboard.press("Escape");
    await page.locator('[data-unit-drawer="true"]').waitFor({ state: "detached", timeout: 4000 });
    drawer.escapeClosed = true;
    await delay(150);
    drawer.focusReturned = await page.evaluate(
      () => document.activeElement?.getAttribute("data-scope-matrix-cell") === "true",
    );
  } catch (error) {
    drawer.error = messageOf(error);
    await page.keyboard.press("Escape").catch(() => undefined);
  }
  addCheck(
    checks,
    issues,
    "unit-drawer",
    drawer.available && drawer.opened && drawer.escapeClosed && drawer.focusReturned === true,
    drawer,
  );

  return { interactions: { search, nav, dock, unitDrawer: drawer } };
};

const checkScope = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "单元与工序", h1);
  addCheck(
    checks,
    issues,
    "scope-page",
    (await page.locator('[data-page="scope-units"]').count()) === 1,
  );
  addCheck(checks, issues, "split-layout", (await page.locator(".rf-split-aside").count()) > 0);
  const unitListed = (await page.locator('[data-unit-list="true"]').count()) > 0;
  const processModel = await page
    .locator("[data-process-model]")
    .first()
    .getAttribute("data-process-model")
    .catch(() => null);
  addCheck(checks, issues, "unit-list", unitListed);
  return { observations: { unitListed, processModel } };
};

const checkScopeContext = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "工程上下文", h1);
  addCheck(checks, issues, "fact-grid", await visible(page.locator(".rf-fact-grid"), 5000));
  const name = await page
    .locator('[data-fact="工程名称"]')
    .first()
    .innerText()
    .catch(() => "");
  addCheck(checks, issues, "project-name-fact", name.trim().length > 0, name.trim());
  return { observations: { projectName: name.trim() } };
};

const checkKnowledge = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "h1-present", h1.length > 0, h1);
  addCheck(checks, issues, "governance-grid", await visible(page.locator(".rf-gov-grid"), 5000));
  const domains = await page.locator("[data-gov-domain]").count();
  addCheck(checks, issues, "governance-domains", domains >= 8, domains);
  return { observations: { h1, domains } };
};

const checkKnowledgeMatrix = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "风险矩阵", h1);
  const dimensions = await page
    .locator("[data-matrix-dimensions]")
    .first()
    .getAttribute("data-matrix-dimensions")
    .catch(() => null);
  addCheck(checks, issues, "matrix-dimensions", dimensions !== null, dimensions);
  addCheck(checks, issues, "matrix-table", (await page.locator(".rf-rm5-table").count()) > 0);
  const cells = await page.locator("[data-matrix-cell]").count();
  addCheck(checks, issues, "matrix-cells", cells > 0, cells);
  return { observations: { dimensions, cells } };
};

const checkKnowledgeProcessModel = async ({ page, checks, issues, capture }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "h1-present", h1.length > 0, h1);
  const selectedNode = await page
    .locator("[data-dag-selected-node]")
    .first()
    .getAttribute("data-dag-selected-node")
    .catch(() => null);
  addCheck(checks, issues, "process-dag", selectedNode !== null, selectedNode);
  // 工序模型正文默认收在折叠详情里，需先展开才能操作证据链接。
  let detailsExpanded = false;
  const details = page
    .locator("details.technical-details")
    .filter({ has: page.locator("[data-dag-selected-node]") })
    .first();
  if ((await details.count()) > 0) {
    if (!(await details.evaluate((element) => element.open))) {
      await details.locator("summary").first().click();
      await delay(150);
    }
    detailsExpanded = await details.evaluate((element) => element.open);
  }
  addCheck(checks, issues, "process-details-expanded", detailsExpanded, detailsExpanded);
  const drawer = await exerciseEvidenceDrawer({
    page,
    trigger: page.locator('[data-evidence-link="true"]'),
    capture,
    suffix: "knowledge-process-model-evidence",
  });
  addCheck(checks, issues, "evidence-links", drawer.triggerCount > 0, drawer.triggerCount);
  addCheck(
    checks,
    issues,
    "evidence-drawer",
    drawer.opened &&
      drawer.escapeClosed &&
      drawer.focusReturned &&
      ["ready", "redacted"].includes(drawer.state) &&
      !drawer.error &&
      !drawer.hasMarkElement,
    drawer,
  );
  return {
    interactions: { evidenceDrawer: drawer },
    observations: { h1, selectedNode },
  };
};

const checkMembers = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "成员与资料访问", h1);
  addCheck(
    checks,
    issues,
    "subtab-bar",
    await visible(page.locator('[role="tablist"][aria-label="成员与资料访问分区"]'), 5000),
  );
  const subtabs = await page.locator(".rf-subtabs .rf-subtab").count();
  addCheck(checks, issues, "subtab-count", subtabs >= 2, subtabs);
  return { observations: { subtabs } };
};

const checkOpsRoot = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "系统管理", h1);
  addCheck(checks, issues, "ops-page", (await page.locator(".ops-page").count()) === 1);
  const cards = await page.locator(".rf-gov-grid .rf-gov-card").count();
  addCheck(checks, issues, "ops-module-cards", cards >= 1, cards);
  return { observations: { cards } };
};

const checkOpsAccess = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "账号与工程开通", h1);
  addCheck(checks, issues, "ops-page", (await page.locator(".ops-page").count()) === 1);
  const accessText = await page.locator("main").innerText();
  // ready 态 SystemReadView 直接渲染 children，不渲染 title 文案；按真实表单与目录表单核对。
  const hasCreateAccount = accessText.includes("创建账号");
  const hasOpenProject = accessText.includes("开通工程");
  addCheck(checks, issues, "access-directories", hasCreateAccount && hasOpenProject, {
    hasCreateAccount,
    hasOpenProject,
  });
  return { observations: { h1, hasCreateAccount, hasOpenProject } };
};

const checkDocumentsRoot = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "工程资料", h1);
  addCheck(checks, issues, "workspace", await visible(page.locator(".dw-workspace"), 6000));
  addCheck(checks, issues, "workspace-body", await visible(page.locator(".dw-body"), 6000));
  addCheck(checks, issues, "library-aside", await visible(page.locator("aside.dw-library"), 6000));
  const bodyColumns = await page
    .locator(".dw-body")
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        display: style.display,
        gridTemplateColumns: style.gridTemplateColumns,
      };
    })
    .catch(() => null);
  return { observations: { h1, bodyColumns } };
};

const checkDocumentDetail = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "工程资料", h1);
  addCheck(checks, issues, "workspace", await visible(page.locator(".dw-workspace"), 6000));
  addCheck(checks, issues, "workspace-body", await visible(page.locator(".dw-body"), 6000));
  const readerVisible = await visible(
    page.locator('section.dw-reader[aria-label="资料阅读"]'),
    10000,
  );
  const readerTitle = (
    await page
      .locator(".dw-reader-title h2")
      .first()
      .innerText()
      .catch(() => "")
  ).trim();
  addCheck(checks, issues, "reader-pane", readerVisible && readerTitle.length > 0, {
    readerVisible,
    readerTitle,
  });
  const tabTexts = (await page.locator('.dw-reader [role="tab"]').allInnerTexts()).map((text) =>
    text.trim(),
  );
  const tabsOk = ["原件", "解析结果", "并排对照"].every((label) => tabTexts.includes(label));
  addCheck(checks, issues, "reader-tabs", tabsOk, tabTexts);
  const infoButtonVisible = await visible(
    page.getByRole("button", { name: "资料信息", exact: true }),
    8000,
  );
  addCheck(checks, issues, "document-info-action", infoButtonVisible);
  let parsedTabVisible = false;
  let compareBothPanes = false;
  try {
    await page.getByRole("tab", { name: "解析结果", exact: true }).click({ timeout: 5000 });
    await page
      .locator('section[aria-label="解析结果阅读区"]')
      .waitFor({ state: "visible", timeout: 10000 });
    parsedTabVisible = true;
    await page.getByRole("tab", { name: "并排对照", exact: true }).click({ timeout: 5000 });
    await page
      .locator('section[aria-label="原件阅读区"]')
      .waitFor({ state: "visible", timeout: 10000 });
    await page
      .locator('section[aria-label="解析结果阅读区"]')
      .waitFor({ state: "visible", timeout: 10000 });
    compareBothPanes = true;
    await delay(150);
  } catch (error) {
    issues.push({ name: "reader-view-switch", detail: messageOf(error) });
    checks.push({ name: "reader-view-switch", ok: false, detail: messageOf(error) });
  }
  addCheck(checks, issues, "reader-tab-switch", parsedTabVisible && compareBothPanes, {
    parsedTabVisible,
    compareBothPanes,
  });
  return {
    observations: {
      h1,
      readerTitle,
      tabTexts,
      infoButtonVisible,
      parsedTabVisible,
      compareBothPanes,
    },
  };
};

const checkMonitoringDetail = async ({ page, checks, issues, capture }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "h1-present", h1.length > 0, h1);
  const snapshotButtons = page.locator(".pjmon-snapshots button");
  let snapshots;
  try {
    await snapshotButtons.first().waitFor({ state: "visible", timeout: 15000 });
    snapshots = await snapshotButtons.count();
  } catch {
    snapshots = 0;
  }
  const catalogText =
    snapshots === 0
      ? (
          await page
            .locator("main")
            .innerText()
            .catch(() => "")
        ).slice(0, 120)
      : "";
  addCheck(checks, issues, "snapshot-list", snapshots > 0, { snapshots, catalogText });
  let chartVisible = false;
  if (snapshots > 0) {
    try {
      await snapshotButtons.first().click({ timeout: 5000 });
      await page.locator(".pjmon-chart-row").first().waitFor({ state: "visible", timeout: 15000 });
      chartVisible = true;
      await capture("monitoring-chart");
    } catch (error) {
      issues.push({ name: "monitoring-chart", detail: messageOf(error) });
      checks.push({ name: "monitoring-chart", ok: false, detail: messageOf(error) });
    }
  }
  const pageStateErrors = await page
    .locator('main [data-page-state="error"]')
    .allInnerTexts()
    .catch(() => []);
  return {
    observations: { h1, snapshots, chartVisible, pageStateErrors },
    interactions: { snapshotClicked: chartVisible },
  };
};

const checkIdentification = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "风险识别", h1);
  // 预检卡片只在当前单元发起预检后出现：点击预检按钮以验证真实交互。
  const preflightButton = page.getByRole("button", { name: /预检/ }).first();
  let preflightClicked = false;
  let preflightGrid = false;
  let cards = 0;
  let statuses = [];
  try {
    await expect(preflightButton).toBeEnabled({ timeout: 15000 });
    await preflightButton.click({ timeout: 5000 });
    preflightClicked = true;
    await page
      .locator('[data-preflight-grid="true"]')
      .waitFor({ state: "visible", timeout: 15000 });
    preflightGrid = true;
    cards = await page.locator("[data-unit-preflight]").count();
    statuses = await page
      .locator("[data-unit-preflight]")
      .evaluateAll((elements) =>
        elements.map((element) => (element.textContent ?? "").trim().slice(0, 120)),
      );
  } catch (error) {
    issues.push({ name: "preflight-interaction", detail: messageOf(error) });
    checks.push({ name: "preflight-interaction", ok: false, detail: messageOf(error) });
  }
  addCheck(checks, issues, "preflight-grid", preflightGrid, cards);
  addCheck(checks, issues, "preflight-cards", cards > 0, cards);
  return {
    observations: { h1, preflightClicked, cards, statuses },
    interactions: { preflightClicked },
  };
};

const checkIdentificationRun = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "h1-present", h1.length > 0, h1);
  const stages = await page.locator(".stage-bar > li, .rf-stage-grid .rf-stage-pill").count();
  const inspector = await page.locator("[data-stage-inspector]").count();
  addCheck(checks, issues, "stage-rail", stages > 0, stages);
  addCheck(checks, issues, "stage-inspector", inspector > 0, inspector);
  return { observations: { h1, stages, inspector } };
};

const checkAssessment = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "待评估风险", h1);
  const readiness = await visible(page.locator('[data-assessment-readiness="true"]'), 8000);
  const readinessGroups = await page.locator("[data-readiness-group]").count();
  addCheck(checks, issues, "readiness-grid", readiness, readinessGroups);
  const pendingCards = await page.locator("main .ar-compare, main .card").count();
  return { observations: { h1, readiness, readinessGroups, pendingCards } };
};

const checkAssessmentRun = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "评估运行", h1);
  const pills = page.locator(".rf-stage-grid .rf-stage-pill");
  const stageCount = await pills.count();
  const inspectorBefore = await page
    .locator("[data-stage-inspector]")
    .first()
    .getAttribute("data-stage-inspector")
    .catch(() => null);
  addCheck(checks, issues, "stage-grid", stageCount > 0, stageCount);
  addCheck(checks, issues, "stage-inspector", inspectorBefore !== null, inspectorBefore);
  let afterSelection = null;
  if (stageCount > 1) {
    try {
      await pills.nth(1).click({ timeout: 5000 });
      await delay(300);
      afterSelection = await page
        .locator("[data-stage-inspector]")
        .first()
        .getAttribute("data-stage-inspector")
        .catch(() => null);
    } catch (error) {
      issues.push({ name: "stage-select", detail: messageOf(error) });
      checks.push({ name: "stage-select", ok: false, detail: messageOf(error) });
    }
  }
  return {
    observations: { h1, stageCount, inspectorBefore, afterSelection },
    interactions: {
      stageSelection: {
        inspectorBefore,
        afterSelection,
        changed: inspectorBefore !== afterSelection,
      },
    },
  };
};

const checkAssessmentRecord = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "h1-present", h1.length > 0, h1);
  const hero = await visible(page.locator('[aria-label="评分与风险等级推导结论"]'), 8000);
  addCheck(checks, issues, "derivation-card", hero);
  const values = await page.locator("[data-indicator-value-state]").count();
  addCheck(checks, issues, "indicator-values", values > 0, values);
  return { observations: { h1, hero, values } };
};

const checkWarnings = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "预警中心", h1);
  addCheck(checks, issues, "kpi-grid", await visible(page.locator(".wc-kpis"), 5000));
  const rows = await page.locator("main table tbody tr").count();
  return { observations: { h1, rows } };
};

const checkWarningDetail = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "h1-present", h1.length > 0, h1);
  const trigger = await visible(page.locator('[data-trigger-compare="true"]'), 8000);
  addCheck(checks, issues, "trigger-compare", trigger);
  const pageStateErrors = await page
    .locator('main [data-page-state="error"]')
    .allInnerTexts()
    .catch(() => []);
  return { observations: { h1, trigger, pageStateErrors } };
};

const checkResponseTasks = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "处置任务", h1);
  const mainlines = await page.locator('[data-response-mainline="true"]').count();
  const pageCount = await page.locator("main table tbody tr, main .rq-row, main li").count();
  addCheck(checks, issues, "response-mainline", mainlines > 0, mainlines);
  return { observations: { h1, mainlines, pageCount } };
};

const checkDecisions = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "决定队列", h1);
  addCheck(
    checks,
    issues,
    "queue-section",
    (await page.locator('[data-review-queue-section="true"]').count()) === 1,
  );
  addCheck(checks, issues, "master-detail", await visible(page.locator(".rf-dec-layout"), 8000));
  const filters = await page.locator("[data-rq-filter-value]").count();
  addCheck(checks, issues, "approval-filters", filters === 5, filters);
  const rows = await page.locator("[data-review-queue-row]").count();
  const columns = await page
    .locator(".rf-dec-layout")
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        display: style.display,
        gridTemplateColumns: style.gridTemplateColumns,
        children: element.children.length,
      };
    })
    .catch(() => null);
  const result = {
    observations: { h1, filters, rows, columns },
  };
  if (rows === 0)
    result.uncoveredReason = "真实种子下决定队列无待决行（rows=0），仅核对空态与筛选结构";
  return result;
};

const checkDecisionDetail = async ({ page, checks, issues, capture }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "审批详情", h1);
  const detail = page.locator('[data-review-detail="true"]');
  addCheck(checks, issues, "detail-region", (await detail.count()) === 1);
  const status = await page
    .locator("[data-review-status]")
    .first()
    .getAttribute("data-review-status")
    .catch(() => null);
  const type = await page
    .locator("[data-review-type]")
    .first()
    .getAttribute("data-review-type")
    .catch(() => null);
  const trigger = detail.locator('[data-review-decision="approve-unchanged"] button');
  await trigger
    .first()
    .waitFor({ state: "visible", timeout: 15000 })
    .catch(() => undefined);
  const confirm = {
    triggerCount: await trigger.count().catch(() => 0),
    writesDuringDialog: 0,
    dialogOpened: false,
    cancelFocused: false,
    dialogClosed: false,
    triggerRefocused: false,
  };
  let writeCount = 0;
  const onRequest = (request) => {
    if (request.method() === "POST" && request.url().includes("/commands/")) writeCount += 1;
  };
  page.on("request", onRequest);
  try {
    if (confirm.triggerCount === 0) {
      throw new Error("未找到 approve-unchanged 动作触发按钮");
    }
    await trigger.first().click({ timeout: 5000 });
    const dialog = page.locator('dialog[aria-labelledby="confirmation-title"]');
    await dialog.waitFor({ state: "visible", timeout: 5000 });
    confirm.dialogOpened = true;
    confirm.cancelFocused = await dialog
      .getByRole("button", { name: "取消", exact: true })
      .first()
      .evaluate((element) => document.activeElement === element)
      .catch(() => false);
    confirm.initialFocus = await page.evaluate(() => {
      const element = document.activeElement;
      return element ? (element.textContent ?? "").trim().slice(0, 40) : null;
    });
    await capture("decisions-confirm-dialog");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached", timeout: 4000 }).catch(() => undefined);
    confirm.dialogClosed = (await dialog.count()) === 0;
    await delay(150);
    confirm.triggerRefocused = await trigger
      .first()
      .evaluate((element) => document.activeElement === element)
      .catch(() => false);
    confirm.writesDuringDialog = writeCount;
  } catch (error) {
    confirm.error = messageOf(error);
    await page.keyboard.press("Escape").catch(() => undefined);
  } finally {
    page.off("request", onRequest);
  }
  addCheck(
    checks,
    issues,
    "confirm-dialog",
    confirm.triggerCount > 0 &&
      confirm.dialogOpened &&
      confirm.cancelFocused &&
      confirm.dialogClosed &&
      confirm.triggerRefocused &&
      confirm.writesDuringDialog === 0,
    confirm,
  );
  const candidateBodyState = await page
    .locator("[data-review-candidate-body-state]")
    .first()
    .getAttribute("data-review-candidate-body-state")
    .catch(() => null);
  return {
    interactions: { confirmDialog: confirm },
    observations: { h1, status, type, candidateBodyState },
  };
};

const checkTrace = async ({ page, checks, issues, capture }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "h1-present", h1.length > 0, h1);
  // 追溯链随记录读面异步落位：先等首个节点出现再计数，链条始终不渲染时仍如实判失败。
  await page
    .locator("[data-trace-node]")
    .first()
    .waitFor({ state: "attached", timeout: 15000 })
    .catch(() => undefined);
  const nodes = await page.locator("[data-trace-node]").count();
  addCheck(checks, issues, "trace-chain", nodes === 8, nodes);
  // 完整视图下 /trace/:recordId 直接渲染 RiskTraceSection（而非记录页签里的简洁视图），
  // 因此以追溯区块与记录网格互斥作为全宽追溯页的判定，不套用记录正文的 rdp-main-split。
  const traceIntro = await visible(page.locator(".et-intro"), 8000);
  const recordGrid = await page.locator("main .rdp-grid").count();
  addCheck(checks, issues, "trace-full-section", traceIntro && recordGrid === 0, {
    traceIntro,
    recordGrid,
  });
  const drawer = await exerciseEvidenceDrawer({
    page,
    trigger: page.locator('[data-evidence-link="true"]'),
    capture,
    suffix: "trace-evidence",
  });
  addCheck(checks, issues, "trace-evidence-links", drawer.triggerCount > 0, drawer.triggerCount);
  addCheck(
    checks,
    issues,
    "trace-evidence-drawer",
    drawer.opened &&
      drawer.escapeClosed &&
      drawer.focusReturned &&
      ["ready", "redacted"].includes(drawer.state) &&
      !drawer.error &&
      !drawer.hasMarkElement,
    drawer,
  );
  return {
    interactions: { evidenceDrawer: drawer },
    observations: { h1, nodes, traceIntro, recordGrid },
  };
};

const checkAudit = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "版本与操作审计", h1);
  addCheck(
    checks,
    issues,
    "clock-bar",
    await visible(page.locator('[data-audit-clock-bar="true"]'), 5000),
  );
  addCheck(
    checks,
    issues,
    "result-filters",
    (await page.locator('[data-audit-result-filters="true"]').count()) > 0,
  );
  const layout = await visible(page.locator(".rf-audit-layout"), 8000);
  addCheck(checks, issues, "audit-layout", layout);
  const rows = page.locator("[data-audit-row]");
  const rowCount = await rows.count();
  addCheck(checks, issues, "audit-rows", rowCount > 0, rowCount);
  let inspectorTitle = null;
  if (rowCount > 1) {
    try {
      await rows.nth(1).locator("button").first().click({ timeout: 5000 });
      await visible(page.locator('[data-audit-inspector="true"]'), 4000);
      inspectorTitle = await page
        .locator(".rf-audit-inspector-title")
        .first()
        .innerText()
        .catch(() => null);
    } catch (error) {
      issues.push({ name: "audit-inspector-select", detail: messageOf(error) });
      checks.push({ name: "audit-inspector-select", ok: false, detail: messageOf(error) });
    }
  }
  const columns = await page
    .locator(".rf-audit-layout")
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return style.gridTemplateColumns;
    })
    .catch(() => null);
  return { observations: { h1, rowCount, inspectorTitle, columns } };
};

const checkQuality = async ({ page, server, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "质量评估", h1);
  const qualityState = await page
    .locator("[data-quality-page]")
    .first()
    .getAttribute("data-page-state")
    .catch(() => null);
  const report = server.reportArtifactRef.reference;
  const summary = page.locator(`[data-quality-summary="${report.entityId}"]`);
  await expect(summary).toBeVisible();
  await expect(summary).toHaveAttribute("data-quality-version", report.versionId);
  addCheck(
    checks,
    issues,
    "sample-banner",
    await visible(page.locator('[data-quality-sample-banner="true"]'), 5000),
  );
  const sampleText = await page
    .locator('[data-quality-sample-banner="true"]')
    .innerText()
    .catch(() => "");
  const metricCount = await page.locator("[data-quality-metric]").count();
  addCheck(checks, issues, "quality-metrics", metricCount === 7, metricCount);
  const batches = await page.locator("[data-quality-batch-row]").count();
  return {
    observations: {
      h1,
      qualityState,
      report,
      metricCount,
      batches,
      sampleText: sampleText.slice(0, 160),
    },
  };
};

const checkReportExport = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "报告导出", h1);
  addCheck(checks, issues, "split-layout", await visible(page.locator(".rf-export-layout"), 8000));
  addCheck(
    checks,
    issues,
    "report-source",
    await visible(page.locator('section[aria-label="报告来源"]'), 5000),
  );
  addCheck(
    checks,
    issues,
    "report-policy",
    await visible(page.locator('section[aria-label="报告策略"]'), 5000),
  );
  const previewButton = page.getByRole("button", { name: "加载首屏预览", exact: true });
  let previewLoaded = false;
  if ((await previewButton.count()) > 0 && (await previewButton.isEnabled().catch(() => false))) {
    try {
      await previewButton.click({ timeout: 5000 });
      await page
        .locator('[data-report-preview-paper="true"]')
        .waitFor({ state: "visible", timeout: 8000 });
      previewLoaded = true;
    } catch (error) {
      issues.push({ name: "report-preview", detail: messageOf(error) });
      checks.push({ name: "report-preview", ok: false, detail: messageOf(error) });
    }
  }
  const previewItems = await page.locator("[data-report-preview-kind]").count();
  addCheck(checks, issues, "preview-paper", previewLoaded, previewItems);
  return { observations: { h1, previewLoaded, previewItems } };
};

const checkAgentWorkbench = async ({ page, checks, issues }) => {
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "title", h1 === "智能助手工作台", h1);
  addCheck(checks, issues, "split-layout", await visible(page.locator(".rf-agent-layout"), 8000));
  const rows = await page.locator("[data-agent-task-row]").count();
  const session = await page.locator('main [data-assistant-session="true"]').count();
  addCheck(checks, issues, "task-rows", rows > 0, rows);
  addCheck(checks, issues, "assistant-session", session === 1, session);
  return { observations: { h1, rows, session } };
};

const checkAgentTaskDetail = async ({ page, checks, issues }) => {
  // 任务详情由共享读取在挂载后异步加载；等会话进入 ready 再读取标题与模型用量。
  await visible(page.locator('main [data-assistant-session-state="ready"]'), 15000);
  const h1 = (await page.locator("main h1").first().innerText()).trim();
  addCheck(checks, issues, "h1-present", h1.length > 0, h1);
  addCheck(checks, issues, "task-detail-loaded", h1 !== "智能助手任务", h1);
  // 模型用量位于默认折叠的 TechnicalDetails（title=模型用量）内，先展开再核对。
  const budgetDetails = page
    .locator("main details.technical-details")
    .filter({ hasText: "模型用量" })
    .first();
  let budgetDetailsOpened = false;
  try {
    if ((await budgetDetails.count()) > 0) {
      if (!(await budgetDetails.evaluate((element) => element.hasAttribute("open")))) {
        await budgetDetails.locator(":scope > summary").click({ timeout: 5000 });
      }
      await expect(budgetDetails).toHaveAttribute("open", "");
      budgetDetailsOpened = true;
    }
  } catch (error) {
    issues.push({ name: "budget-details-open", detail: messageOf(error) });
    checks.push({ name: "budget-details-open", ok: false, detail: messageOf(error) });
  }
  addCheck(
    checks,
    issues,
    "budget-segment",
    await visible(page.locator('[data-agent-segment="budget"]'), 8000),
    budgetDetailsOpened,
  );
  const session = await page.locator('main [data-assistant-session="true"]').count();
  addCheck(checks, issues, "assistant-session", session === 1, session);
  return { observations: { h1, session, budgetDetailsOpened } };
};

const buildRoutes = (server, resolved) => {
  const routes = [];
  const add = (route) => routes.push({ as: "operator", project: true, ...route });
  // ui-01
  add({
    id: "overview",
    change: "ui-01-design-shell-and-overview",
    path: "/overview",
    mode: "simple",
    check: checkOverview,
  });
  // ui-02
  add({
    id: "scope",
    change: "ui-02-auth-ops-engineering-and-knowledge",
    path: "/scope",
    mode: "full",
    check: checkScope,
  });
  add({
    id: "scope-context",
    change: "ui-02-auth-ops-engineering-and-knowledge",
    path: "/scope/context",
    mode: "full",
    check: checkScopeContext,
  });
  add({
    id: "knowledge",
    change: "ui-02-auth-ops-engineering-and-knowledge",
    path: "/knowledge",
    mode: "full",
    check: checkKnowledge,
  });
  add({
    id: "knowledge-matrix",
    change: "ui-02-auth-ops-engineering-and-knowledge",
    path: "/knowledge/matrix",
    mode: "full",
    check: checkKnowledgeMatrix,
  });
  add({
    id: "knowledge-process-model",
    change: "ui-02-auth-ops-engineering-and-knowledge",
    path: "/knowledge/process-model",
    mode: "full",
    check: checkKnowledgeProcessModel,
  });
  add({
    id: "projects-members",
    change: "ui-02-auth-ops-engineering-and-knowledge",
    path: "/projects/members",
    mode: "full",
    check: checkMembers,
  });
  routes.push({
    id: "ops",
    as: "admin",
    project: false,
    change: "ui-02-auth-ops-engineering-and-knowledge",
    path: "/ops",
    mode: "full",
    check: checkOpsRoot,
  });
  routes.push({
    id: "ops-access",
    as: "admin",
    project: false,
    change: "ui-02-auth-ops-engineering-and-knowledge",
    path: "/ops/access",
    mode: "full",
    check: checkOpsAccess,
  });
  // ui-03
  add({
    id: "documents",
    change: "ui-03-documents-monitoring-and-identification",
    path: "/projects/documents",
    mode: "simple",
    check: checkDocumentsRoot,
  });
  add({
    id: "documents-detail",
    change: "ui-03-documents-monitoring-and-identification",
    path:
      "/projects/documents/" +
      encodeURIComponent(server.sourceAVersionRef.reference.entityId) +
      "?version=" +
      encodeURIComponent(server.sourceAVersionRef.reference.versionId),
    mode: "simple",
    check: checkDocumentDetail,
  });
  add({
    id: "monitoring-detail",
    change: "ui-03-documents-monitoring-and-identification",
    path:
      "/projects/documents/monitoring/" +
      encodeURIComponent(server.seriesEntityId) +
      "?version=" +
      encodeURIComponent(server.seriesVersionId),
    mode: "simple",
    check: checkMonitoringDetail,
  });
  add({
    id: "identification",
    change: "ui-03-documents-monitoring-and-identification",
    path: "/identification",
    mode: "simple",
    check: checkIdentification,
  });
  add({
    id: "identification-run",
    change: "ui-03-documents-monitoring-and-identification",
    path:
      "/identification/runs/" +
      encodeURIComponent(server.identification.completedRunId) +
      "?version=" +
      encodeURIComponent(server.identification.completedRunVersionId),
    mode: "simple",
    check: checkIdentificationRun,
  });
  // ui-04
  add({
    id: "assessment",
    change: "ui-04-assessment-warning-and-response",
    path: "/assessment",
    mode: "simple",
    check: checkAssessment,
  });
  add({
    id: "assessment-run",
    change: "ui-04-assessment-warning-and-response",
    path:
      "/assessment/runs/" +
      encodeURIComponent(server.paginatedRunRef.reference.entityId) +
      "?version=" +
      encodeURIComponent(server.paginatedRunRef.reference.versionId),
    mode: "simple",
    check: checkAssessmentRun,
  });
  if (resolved.assessmentRecordRef !== null) {
    add({
      id: "assessment-record",
      change: "ui-04-assessment-warning-and-response",
      path:
        "/assessment/records/" +
        encodeURIComponent(resolved.assessmentRecordRef.entityId) +
        "?version=" +
        encodeURIComponent(resolved.assessmentRecordRef.versionId),
      mode: "simple",
      check: checkAssessmentRecord,
    });
  }
  add({
    id: "warnings",
    change: "ui-04-assessment-warning-and-response",
    path: "/warnings",
    mode: "simple",
    check: checkWarnings,
  });
  if (resolved.warningRef !== null) {
    add({
      id: "warning-detail",
      change: "ui-04-assessment-warning-and-response",
      path:
        "/warnings/" +
        encodeURIComponent(resolved.warningRef.entityId) +
        "?version=" +
        encodeURIComponent(resolved.warningRef.versionId),
      mode: "simple",
      check: checkWarningDetail,
    });
  }
  add({
    id: "warnings-tasks",
    change: "ui-04-assessment-warning-and-response",
    path: "/warnings/tasks",
    mode: "simple",
    check: checkResponseTasks,
  });
  // ui-05
  add({
    id: "decisions",
    change: "ui-05-decisions-trace-audit-quality-report-and-agent",
    path: "/decisions?allScopes=1",
    mode: "full",
    check: checkDecisions,
  });
  add({
    id: "decision-detail",
    change: "ui-05-decisions-trace-audit-quality-report-and-agent",
    path:
      "/decisions/" +
      encodeURIComponent(server.agentAudit.approvalSubmission.entityId) +
      "?version=" +
      encodeURIComponent(server.agentAudit.approvalSubmission.versionId),
    mode: "full",
    check: checkDecisionDetail,
  });
  add({
    id: "trace",
    change: "ui-05-decisions-trace-audit-quality-report-and-agent",
    path: "/trace/" + encodeURIComponent(server.identification.recordAutoId) + "?version=1",
    mode: "full",
    check: checkTrace,
  });
  add({
    id: "audit",
    change: "ui-05-decisions-trace-audit-quality-report-and-agent",
    path: "/review-audit/audit",
    mode: "full",
    check: checkAudit,
  });
  add({
    id: "report-export",
    change: "ui-05-decisions-trace-audit-quality-report-and-agent",
    path:
      "/report/export?sourceKind=query-result&sourceId=" +
      encodeURIComponent(server.agentAudit.reportQueryResultRef.entityId) +
      "&sourceVersion=" +
      encodeURIComponent(server.agentAudit.reportQueryResultRef.versionId),
    mode: "simple",
    check: checkReportExport,
  });
  add({
    id: "agent",
    change: "ui-05-decisions-trace-audit-quality-report-and-agent",
    path: "/agent",
    mode: "simple",
    check: checkAgentWorkbench,
  });
  add({
    id: "agent-task-detail",
    change: "ui-05-decisions-trace-audit-quality-report-and-agent",
    path:
      "/agent/tasks/" +
      encodeURIComponent(server.agentAudit.agentTask.entityId) +
      "?taskVersion=" +
      encodeURIComponent(server.agentAudit.agentTask.versionId),
    mode: "simple",
    check: checkAgentTaskDetail,
  });
  add({
    id: "quality",
    change: "ui-05-decisions-trace-audit-quality-report-and-agent",
    path: "/assessment/quality",
    mode: "full",
    check: checkQuality,
  });
  return routes;
};

const visitPage = async ({ page, cdp, server, route, combo, capture, resolved }) => {
  const url = route.url ?? buildPageUrl(server, route.path, { project: route.project });
  const checks = [];
  const issues = [];
  let pageOpened = false;
  let specific = {};
  let generic = null;
  let scroll = null;
  let titleText = "";
  let modeUsed = null;
  try {
    await preSwitchMode(page, route.mode);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    pageOpened = true;
    if (
      new URL(page.url()).pathname === "/login" ||
      (await loginPageButton(page)
        .isVisible()
        .catch(() => false))
    ) {
      throw new Error("会话丢失：导航落到登录页");
    }
    await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
    await settle(page);
    // 外壳权限上下文偶发受环境网络抖动影响未加载：重载一次再继续，仍缺失则按页面失败记录。
    if (!(await visible(page.locator(".view-mode-switch"), 8000))) {
      await page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
      await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
      await settle(page);
      await expect(page.locator(".view-mode-switch")).toBeVisible({ timeout: 15_000 });
    }
    modeUsed = await ensureMode(page, route.mode);
    await awaitLoadingGone(page);
    await delay(100);
    const currentUrl = new URL(page.url());
    const expectedUrl = new URL(url);
    addCheck(
      checks,
      issues,
      "route-path",
      currentUrl.origin === expectedUrl.origin && currentUrl.pathname === expectedUrl.pathname,
      { expected: expectedUrl.pathname, actual: currentUrl.pathname },
    );
    if (route.project) {
      addCheck(
        checks,
        issues,
        "route-project",
        currentUrl.searchParams.get("project") === server.projectId,
        currentUrl.searchParams.get("project"),
      );
    }
    const h1Count = await page.locator("main h1").count();
    titleText = (await page.locator("main h1").first().innerText()).trim();
    addCheck(checks, issues, "single-h1", h1Count === 1, { h1Count, titleText });
    addCheck(
      checks,
      issues,
      "view-mode",
      (await page.locator(".app-shell").getAttribute("data-view-mode")) === route.mode,
      modeUsed,
    );
    const context = { page, cdp, server, checks, issues, capture, resolved, route };
    specific = (await route.check(context)) ?? {};
    await awaitLoadingGone(page);
    await delay(100);
    generic = await readGeneric(page);
    if (generic.bodyTextLength < 40) {
      addCheck(checks, issues, "non-empty-page", false, generic.bodyTextLength);
    } else {
      checks.push({ name: "non-empty-page", ok: true, detail: generic.bodyTextLength });
    }
    if (generic.pageStates.some((item) => item.state === "error")) {
      addCheck(checks, issues, "no-error-state", false, generic.pageStates);
    } else {
      checks.push({ name: "no-error-state", ok: true });
    }
    if (generic.h1ClippedHorizontally) {
      const detail = { h1Rect: generic.h1Rect, viewport: generic.viewport };
      checks.push({ name: "h1-clipped", ok: false, detail });
    } else {
      checks.push({ name: "h1-clipped", ok: true });
    }
    if (generic.headerClippedHorizontally) {
      const detail = { headerRect: generic.headerRect, viewport: generic.viewport };
      checks.push({ name: "header-clipped", ok: false, detail });
    } else {
      checks.push({ name: "header-clipped", ok: true });
    }
    scroll = await measureHorizontalScroller(page);
    const screenshot = await capture(route.id);
    const status =
      specific.uncoveredReason !== undefined && issues.length === 0
        ? "uncovered"
        : issues.length > 0
          ? "failed"
          : "ok";
    const result = {
      combo,
      id: route.id,
      change: route.change,
      as: route.as,
      requestedPath: route.path,
      requestedUrl: url,
      actualUrl: page.url(),
      expectedMode: route.mode,
      modeUsed,
      title: titleText,
      status,
      checks,
      issues,
      ...(specific.uncoveredReason === undefined
        ? {}
        : { uncoveredReason: specific.uncoveredReason }),
      observations: specific.observations ?? {},
      interactions: specific.interactions ?? {},
      layout: {
        shell: generic.shell,
        widths: generic.widths,
        viewport: generic.viewport,
        headerRect: generic.headerRect,
        h1Rect: generic.h1Rect,
        headerClippedHorizontally: generic.headerClippedHorizontally,
        h1ClippedHorizontally: generic.h1ClippedHorizontally,
        closedDockPanel: generic.closedDockPanel,
        pageStates: generic.pageStates,
        overflow: generic.overflow,
      },
      scroll,
      screenshot,
    };
    return result;
  } catch (error) {
    let screenshot = null;
    if (pageOpened) {
      try {
        screenshot = await capture(route.id + "-failure");
      } catch {
        /* 截图失败时仍保留结构化失败原因。 */
      }
    }
    const failure = { name: "page-experience", detail: messageOf(error) };
    checks.push({ name: "page-experience", ok: false, detail: messageOf(error) });
    issues.push(failure);
    return {
      combo,
      id: route.id,
      change: route.change,
      as: route.as,
      requestedPath: route.path,
      requestedUrl: url,
      actualUrl: pageOpened ? page.url() : "",
      expectedMode: route.mode,
      modeUsed,
      title: titleText,
      status: "failed",
      checks,
      issues,
      observations: specific.observations ?? {},
      interactions: specific.interactions ?? {},
      layout: generic,
      scroll,
      screenshot,
    };
  }
};

const writeEvidence = (record) => {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(resolve(EVIDENCE_DIR, "native-zoom.json"), JSON.stringify(record, null, 2) + "\n");
};

export const runUiRefactorNativeZoomEvidence = async () => {
  preflightTooling();
  mkdirSync(SHOT_DIR, { recursive: true });
  const server = await startBusinessBrowserServer({
    pageMigration: true,
    dashboardAcceptance: true,
  });
  let browser;
  let quality;
  let context;
  let browserVersion = null;
  let resolved = { assessmentRecordRef: null, warningRef: null, taskRef: null, notes: [] };
  const results = [];
  const pageErrors = [];
  const queryFailures = [];
  const shellDefects = [];
  let fatalError = null;
  let currentCombo = null;

  try {
    quality = await startQualityBrowserServer();
    const revision = quality.projectRevisionRef;
    const qualityUrl = new URL("/assessment/quality", quality.origin);
    qualityUrl.searchParams.set("project", quality.projectId);
    qualityUrl.searchParams.set("revision", `${revision.entityId}@${revision.versionId}`);
    browser = await chromium.launch({
      headless: false,
      args: ["--class=" + WINDOW_CLASS],
    });
    browserVersion = browser.version();
    // viewport:null 保留 Chromium 外窗口与原生缩放；HTTPS 只忽略自签证书信任。
    context = await browser.newContext({ viewport: null, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    page.setDefaultNavigationTimeout(60_000);
    page.on("pageerror", (error) => {
      pageErrors.push(error instanceof Error ? error.message : String(error));
    });
    page.on("crash", () => pageErrors.push("浏览器页面崩溃"));
    page.on("requestfailed", (request) => {
      const pathname = new URL(request.url()).pathname;
      if (pathname.startsWith("/api/v1/")) {
        queryFailures.push({
          combo: currentCombo,
          path: pathname,
          transport: request.failure()?.errorText ?? "requestfailed",
        });
      }
    });
    page.on("response", async (response) => {
      const pathname = new URL(response.url()).pathname;
      if (!pathname.startsWith("/api/v1/")) return;
      if (response.status() < 400) return;
      let requestPayload = null;
      try {
        const posted = response.request().postDataJSON();
        if (posted !== null && typeof posted === "object" && "payload" in posted) {
          requestPayload = JSON.stringify(posted.payload).slice(0, 600);
        }
      } catch {
        requestPayload = null;
      }
      try {
        const body = await response.json();
        queryFailures.push({
          combo: currentCombo,
          path: pathname,
          status: response.status(),
          error: body?.error ?? body?.code ?? body?.error?.code ?? null,
          responseBody: JSON.stringify(body).slice(0, 400),
          requestPayload,
        });
      } catch {
        queryFailures.push({
          combo: currentCombo,
          path: pathname,
          status: response.status(),
          error: null,
          requestPayload,
        });
      }
    });

    const initialUrl = buildPageUrl(server, "/overview");
    await loginAs(page, server.operatorLogin, server.accountPassword, initialUrl);
    ensureNoPageErrors(pageErrors, "初始登录");
    resolved = await resolveIds(page, server);
    const routes = buildRoutes(server, resolved);
    const operatorRoutes = routes.filter((route) => route.as !== "admin");
    const adminRoutes = routes.filter((route) => route.as === "admin");
    const expectedCombinations = WINDOWS.length * ZOOMS.length;
    let completedCombinations = 0;

    for (const windowSize of WINDOWS) {
      for (const zoom of ZOOMS) {
        const combination = windowSize.width + "x" + windowSize.height + "@" + zoom.percent;
        currentCombo = combination;
        const cdp = await context.newCDPSession(page);
        try {
          const { windowId, bounds } = await setOuterWindow(
            cdp,
            windowSize.width,
            windowSize.height,
          );
          await applyNativeZoom(await chromiumWindowId(), zoom.steps);
          const { bounds: boundsAfterZoom } = await cdp.send("Browser.getWindowBounds", {
            windowId,
          });
          if (
            boundsAfterZoom.width !== windowSize.width ||
            boundsAfterZoom.height !== windowSize.height
          ) {
            throw new Error(
              combination +
                " 原生缩放后外窗口 bounds 改变：期望 " +
                windowSize.width +
                "x" +
                windowSize.height +
                "，实际 " +
                boundsAfterZoom.width +
                "x" +
                boundsAfterZoom.height,
            );
          }
          const metrics = await page.evaluate(() => ({
            outer: [globalThis.outerWidth, globalThis.outerHeight],
            inner: [globalThis.innerWidth, globalThis.innerHeight],
            dpr: globalThis.devicePixelRatio,
          }));
          if (metrics.outer[0] !== windowSize.width || metrics.outer[1] !== windowSize.height) {
            throw new Error(
              combination + " outerWindow 回读不一致：" + JSON.stringify(metrics.outer),
            );
          }
          if (Math.abs(metrics.dpr - zoom.percent / 100) > 0.02) {
            throw new Error(combination + " devicePixelRatio 不符合原生缩放：" + metrics.dpr);
          }
          const expectedInnerWidth = windowSize.width / (zoom.percent / 100);
          if (Math.abs(metrics.inner[0] - expectedInnerWidth) > 2) {
            throw new Error(
              combination +
                " CSS 视口宽度与原生缩放不符：期望约 " +
                expectedInnerWidth +
                "，实际 " +
                metrics.inner[0],
            );
          }
          if (metrics.inner[1] <= 0) {
            throw new Error(combination + " CSS 视口高度无效：" + metrics.inner[1]);
          }

          const slug = "native-" + windowSize.width + "x" + windowSize.height + "-" + zoom.percent;
          const screenshots = [];
          const capture = async (suffix) => {
            const { data } = await cdp.send("Page.captureScreenshot", {
              format: "png",
              captureBeyondViewport: false,
            });
            const file = slug + "-" + suffix + ".png";
            writeFileSync(resolve(SHOT_DIR, file), Buffer.from(data, "base64"));
            screenshots.push(file);
            return file;
          };

          // 每个组合都从干净会话开始：登出被覆盖层拦截后残留的会话，会让后续组合以错误身份取证。
          await context.clearCookies();
          await loginAs(page, server.operatorLogin, server.accountPassword, initialUrl);
          ensureNoPageErrors(pageErrors, combination + " 操作员会话");
          const pages = [];
          for (const route of operatorRoutes) {
            if (route.id === "quality") {
              await logout(page, { capture, combo: combination, defects: shellDefects });
              route.url = qualityUrl.href;
              await loginAs(page, quality.operatorLogin, quality.operatorPassword, route.url);
            }
            const result = await visitPage({
              page,
              cdp,
              server: route.id === "quality" ? quality : server,
              route,
              combo: combination,
              capture,
              resolved,
            });
            pages.push(result);
            console.error("[native-zoom] " + combination + " " + route.id + " -> " + result.status);
            if (result.status === "failed") {
              console.error("  issues: " + JSON.stringify(result.issues));
            }
            ensureNoPageErrors(pageErrors, combination + " " + route.id);
          }
          if (adminRoutes.length > 0) {
            await logout(page, { capture, combo: combination, defects: shellDefects });
            await loginAs(
              page,
              server.administratorLogin,
              server.administratorPassword,
              server.origin + "/ops/access",
            );
            ensureNoPageErrors(pageErrors, combination + " 管理员会话");
            for (const route of adminRoutes) {
              const result = await visitPage({
                page,
                cdp,
                server,
                route,
                combo: combination,
                capture,
                resolved,
              });
              pages.push(result);
              console.error(
                "[native-zoom] " + combination + " " + route.id + " -> " + result.status,
              );
              if (result.status === "failed") {
                console.error("  issues: " + JSON.stringify(result.issues));
              }
              ensureNoPageErrors(pageErrors, combination + " " + route.id);
            }
            await logout(page, { capture, combo: combination, defects: shellDefects });
            ensureNoPageErrors(pageErrors, combination + " 管理员登出");
          }
          results.push({
            combination,
            window: windowSize,
            zoom: zoom.percent,
            browserBounds: boundsAfterZoom,
            initialBounds: bounds,
            metrics,
            pages,
            screenshots,
          });
          completedCombinations += 1;
          expect(completedCombinations).toBeLessThanOrEqual(expectedCombinations);
        } finally {
          await cdp.detach().catch(() => undefined);
        }
      }
    }
    if (results.length !== expectedCombinations) {
      throw new Error("原生缩放组合未完整运行：" + results.length + "/" + expectedCombinations);
    }
  } catch (error) {
    fatalError = error;
  } finally {
    try {
      await context?.close();
    } finally {
      try {
        await browser?.close();
      } finally {
        await quality?.close().catch(() => undefined);
        await server.close().catch(() => undefined);
      }
    }
  }

  const allPages = results.flatMap((result) => result.pages);
  const failedPages = allPages.filter((page) => page.status === "failed");
  const uncoveredPages = allPages.filter((page) => page.status === "uncovered");
  const byChange = Object.fromEntries(
    CHANGE_IDS.map((change) => {
      const pages = allPages.filter((page) => page.change === change);
      const uniquePageIds = [...new Set(pages.map((page) => page.id))];
      return [
        change,
        {
          uniquePages: uniquePageIds,
          visits: pages.length,
          ok: pages.filter((page) => page.status === "ok").length,
          uncovered: pages.filter((page) => page.status === "uncovered").length,
          failed: pages.filter((page) => page.status === "failed").length,
        },
      ];
    }),
  );
  const layoutFindings = [];
  for (const page of allPages) {
    if (page.layout?.h1ClippedHorizontally) {
      layoutFindings.push({
        combo: page.combo,
        page: page.id,
        change: page.change,
        kind: "h1-clipped",
        detail: { h1Rect: page.layout.h1Rect, viewport: page.layout.viewport },
        screenshot: page.screenshot,
      });
    }
    if (page.layout?.headerClippedHorizontally) {
      layoutFindings.push({
        combo: page.combo,
        page: page.id,
        change: page.change,
        kind: "header-clipped",
        detail: { headerRect: page.layout.headerRect, viewport: page.layout.viewport },
        screenshot: page.screenshot,
      });
    }
    if (page.scroll?.pageOverflow) {
      layoutFindings.push({
        combo: page.combo,
        page: page.id,
        change: page.change,
        kind: "document-horizontal-overflow",
        detail: { overflow: page.layout?.overflow, scroll: page.scroll },
        screenshot: page.screenshot,
      });
    }
    if (page.layout?.closedDockPanel?.visible) {
      layoutFindings.push({
        combo: page.combo,
        page: page.id,
        change: page.change,
        kind: "closed-dock-panel-visible",
        detail: {
          closedDockPanel: page.layout.closedDockPanel,
          shell: page.layout.shell ?? null,
          viewport: page.layout.viewport ?? null,
        },
        screenshot: page.screenshot,
      });
    }
  }
  const criticalPages = failedPages.filter((page) =>
    (page.issues ?? []).some((issue) => issue.name === "non-empty-page"),
  );
  const failedIssues = failedPages.flatMap((page) =>
    (page.issues ?? []).map((issue) => ({
      combo: page.combo,
      page: page.id,
      change: page.change,
      title: page.title,
      ...issue,
      screenshot: page.screenshot,
      observations: page.observations,
    })),
  );
  const uncoveredSummary = uncoveredPages.map((page) => ({
    combo: page.combo,
    page: page.id,
    change: page.change,
    reason: page.uncoveredReason ?? "未记录原因",
    screenshot: page.screenshot,
  }));
  const anyActualScroll = allPages.some((page) => page.scroll?.scrolled === true);
  const record = {
    change: "ui-refactor-native-zoom",
    changes: CHANGE_IDS,
    date: new Date().toISOString().slice(0, 10),
    qualification: "合成样本，待甲方复核",
    status:
      fatalError !== null || criticalPages.length > 0
        ? "failed"
        : failedPages.length > 0 || shellDefects.length > 0
          ? "completed-with-findings"
          : "completed",
    ...(fatalError === null ? {} : { fatalError: messageOf(fatalError) }),
    projectId: server.projectId,
    projectRevisionRef: server.projectRevisionRef,
    sourceVersionRefs: server.assessmentSourceVersionRefs,
    browser: browserVersion,
    method: {
      server:
        "startBusinessBrowserServer 与 startQualityBrowserServer 加载生产构建、真实 PostgreSQL、正式迁移和 Cookie 会话（合成样本，待甲方复核）",
      window:
        "Chromium 上下文 viewport:null；CDP Browser.setWindowBounds 设置外窗口并在缩放前后回读 Browser.getWindowBounds，未设置模拟 viewport",
      zoom:
        "xdotool windowfocus 向 --class=" +
        WINDOW_CLASS +
        " 的 Chromium 原生外窗口发送 Ctrl+0 与 N 次 Ctrl+plus（100% 为 0 步，200% 为 5 步）；未使用 CSS zoom、deviceScaleFactor 或 pageScaleFactor",
      screenshot:
        "CDP Page.captureScreenshot 不传 CSS clip，captureBeyondViewport=false，保存原生缩放后的可视区域",
      runner: RUNNER_COMMAND,
      checks:
        "按页面地址表模式选择简洁视图/完整视图并记录实际模式；覆盖 5 个 change 的重构面（看板与壳层交互、工程/治理/组织/系统管理、资料/监测/识别、评估/预警/处置、决定/追溯/审计/质量/报告/助手），检查真实 DOM 结构、标题、搜索/导航/停靠/证据抽屉/确认弹窗/阶段轨/预览等交互；每页记录 outer/inner/dpr 与布局回读",
      scrolling:
        "二维溢出仅在 scrollWidth > clientWidth 且实际改变 scrollLeft 时记为 scrolled=true；无溢出或滚动位置未变化一律记 false；同时记录 documentElement 横向溢出",
      errors:
        "浏览器 pageerror 与页面崩溃立即失败；空页不以 h1 或 DOM 挂载视为通过；工具或显示不可用时在启动前明确失败",
      transport:
        "浏览器访问真实 HTTPS loopback（只忽略自签证书信任，不降级 Secure/SameSite Cookie）；符号数据均来自真实种子/真实查询，不使用 Mock 后端",
      viewModes: "F 页面使用完整视图，S 页面使用简洁视图；每页记录 expectedMode/modeUsed",
    },
    windows: WINDOWS,
    zooms: ZOOMS,
    resolvedData: resolved,
    coverage: {
      combinationsCompleted: results.length,
      combinationsExpected: WINDOWS.length * ZOOMS.length,
      pageDefinitions: buildRoutes(server, resolved).map((route) => ({
        id: route.id,
        change: route.change,
        path: route.path,
        mode: route.mode,
        as: route.as,
      })),
      byChange,
      uncoveredPages: uncoveredSummary,
      failedPages: failedPages.map((page) => ({
        combo: page.combo,
        page: page.id,
        change: page.change,
        title: page.title,
        issues: page.issues,
        screenshot: page.screenshot,
      })),
      actualHorizontalScrollObserved: anyActualScroll,
    },
    results,
    pageErrors,
    queryFailures,
    layoutFindings,
    findings: {
      failedIssues,
      layoutFindings,
      accessibilityFindings: shellDefects,
      uncoveredPages: uncoveredSummary,
    },
  };
  writeEvidence(record);
  if (fatalError !== null) throw fatalError;
  if (criticalPages.length > 0) {
    throw new Error(
      "ui-refactor 原生缩放取证出现空页/严重失败页面 " +
        criticalPages.length +
        " 个：" +
        criticalPages
          .slice(0, 10)
          .map((page) => page.combo + ":" + page.id)
          .join(", "),
    );
  }
  if (failedPages.length > 0) {
    console.error(
      "[native-zoom] 取证完成但记录到页面检查缺陷 " +
        failedPages.length +
        " 项（已写入 findings，不修改生产代码）",
    );
  }
  return record;
};

const isDirectRun =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  await runUiRefactorNativeZoomEvidence();
}
