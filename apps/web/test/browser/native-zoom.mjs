/**
 * 处置任务工作区原生桌面缩放取证（IP-06 / task 6.2）。
 *
 * 只用真实 Chromium 外窗口 + 原生 Ctrl+0 / Ctrl+plus 缩放：不用模拟 viewport、
 * CSS zoom、deviceScaleFactor 或 pageScaleFactor 代替真实 200%。每个组合真实打开
 * 一条真实初评开立的任务：七类关系页签、真实续页、执行登记表单、查询失败与重试、
 * 关闭任务的高影响二次确认与取消、键盘焦点，并有二维溢出时实际改变 scrollLeft。
 *
 * 结果按既有 `evidence/native-zoom.json` 的形态记录：窗口外尺寸与 CSS 视口分开写，
 * 不把无溢出的窗口记成发生滚动。工具不可用时明确失败，不靠 viewport 近似。
 * 场景取本 change 的处置任务工作区；证据根指向本 change，已归档证据不动。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, URL } from "node:url";

import { chromium, expect } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";

const CHANGE_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../openspec/changes/redesign-warning-response-workspace",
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

/** 七类关系页签：顺序与 `responseShared` 的八环枚举一致。 */
const RELATIONS = [
  { kind: "warning", label: "预警" },
  { kind: "recommendation", label: "建议" },
  { kind: "decision", label: "人工决定" },
  { kind: "execution", label: "执行" },
  { kind: "forecast", label: "效果预测" },
  { kind: "feedback", label: "反馈" },
  { kind: "calibration", label: "偏差校准" },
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

/** 业务卡片：按卡片标题定位，避免跨卡片取到同名按钮。 */
const card = (page, title) =>
  page.locator("section.card", { has: page.getByRole("heading", { name: title, exact: true }) });

const workspaceUrl = (server, taskRef, tab = "warning") =>
  `${server.origin}${projectUrl(
    server,
    `/warnings/tasks/${encodeURIComponent(taskRef.reference.entityId)}?version=${encodeURIComponent(taskRef.reference.versionId)}&tab=${tab}`,
  )}`;

/**
 * 真实链路：真正跑一次初评 → 预警目录 → 逐条正文，取回真实处置任务引用。
 * 目录里混有播种链登记的预警引用，只有读得出正文的那条才带真实任务。
 */
const readRealDisposalTask = (page, server) =>
  page.evaluate(
    async (input) => {
      const base = `/api/v1/projects/${encodeURIComponent(input.projectId)}`;
      const read = async (queryId, payload, branch = "warning-response.read") => {
        const response = await globalThis.fetch(`${base}/queries/${branch}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            schemaVersion: "1",
            queryId,
            requestedAt: new Date().toISOString(),
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
            payload,
          }),
        });
        if (!response.ok) {
          throw new Error(`warning-response.read ${queryId} failed: ${response.status}`);
        }
        const body = await response.json();
        return body.kind === "succeeded" ? body.result : null;
      };

      let previousAssessmentRecordRef;
      for (let index = 0; index < 15; index += 1) {
        const commandId = `native-zoom-real-assessment-${index}`;
        const monitoringSnapshotRefs =
          index % 2 === 0
            ? input.assessStartInput.monitoringSnapshotRefs
            : [
                input.alternateMonitoringSnapshotRef,
                input.assessStartInput.monitoringSnapshotRefs[1],
              ];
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
            payload: {
              ...input.assessStartInput,
              monitoringSnapshotRefs,
              entryMode: previousAssessmentRecordRef === undefined ? "assess" : "reassess",
              ...(previousAssessmentRecordRef === undefined
                ? {}
                : {
                    previousAssessmentRecordRef,
                    reason: "monitoring-snapshot",
                    changedInputRefs: [monitoringSnapshotRefs[0]],
                  }),
            },
          }),
        });
        if (!started.ok) throw new Error(`真实初评未被受理：${started.status}`);
        const records = await read(
          `native-zoom-assessment-${index}`,
          {
            operation: "record-catalog",
            riskInput: input.assessStartInput.riskInput,
            pageSize: 1,
          },
          "risk-assessment.read",
        );
        previousAssessmentRecordRef = records?.items[0]?.assessmentRecordRef;
        if (previousAssessmentRecordRef === undefined)
          throw new Error("正式重评必须保留前驱评估引用");
      }

      const catalog = await read("native-zoom-task-catalog", {
        operation: "task-catalog",
        pageSize: 50,
      });
      const task = catalog?.items.find((item) => item.warningCount > 50);
      if (task === undefined) throw new Error("原生缩放取证必须有超过50条真实预警的任务");
      return task.taskRef;
    },
    {
      projectId: server.projectId,
      assessStartInput: server.assessStartInput,
      alternateMonitoringSnapshotRef: server.reassessmentSettlementMonitoringSnapshotRef,
    },
  );

/**
 * 页签、续页与选定记录：七类关系各自加载，续页只按服务端游标推进，
 * 选定一条真实引用后正文替换空态提示。断言只落在可观察行为上。
 */
const checkRelationsAtZoom = async (page, capture) => {
  const facts = page.getByRole("group", { name: "八环事实" }).getByRole("button");
  await expect(facts).toHaveCount(8);
  const relationCard = card(page, "处置事实");
  const selectedCard = card(page, "选定记录");
  await expect(page.getByText("八环是可缺席的事实组织", { exact: false })).toBeVisible();
  // 未选记录时如实给空态提示，选定后才换成正文。
  await expect(
    selectedCard.getByText("从上方关系中选择一条记录查看其正文。", { exact: true }),
  ).toBeVisible();
  const tabs = [];
  let continuationExercised = false;
  let recordBodyExercised = false;
  let recordOverflow;
  for (const relation of RELATIONS) {
    await page
      .getByRole("group", { name: "八环事实" })
      .getByRole("button", { name: relation.label, exact: true })
      .click();
    await expect.poll(() => new URL(page.url()).searchParams.get("tab")).toBe(relation.kind);
    await expect(relationCard.locator('[data-page-state="loading"]')).toHaveCount(0, {
      timeout: 30_000,
    });
    await expect(relationCard.locator('[data-page-state="error"]')).toHaveCount(0, {
      timeout: 30_000,
    });
    tabs.push(relation.label);
    // 续页只在服务端给出游标时出现；出现就真实翻一页并确认列表仍渲染。
    if (!continuationExercised) {
      const continuation = relationCard.getByRole("button", { name: /^续页（/ });
      if ((await continuation.count()) > 0) {
        const nextPage = page.waitForResponse(
          (response) =>
            response.url().endsWith("/queries/warning-response.read") &&
            (response.request().postData() ?? "").includes('"cursor"'),
        );
        await continuation.click();
        await nextPage;
        await expect(relationCard.locator('[data-page-state="loading"]')).toHaveCount(0);
        await expect(relationCard.locator("ul.ar-ref-list")).toBeVisible();
        continuationExercised = true;
      }
    }
    if (!recordBodyExercised) {
      const record = relationCard.locator("ul.ar-ref-list button").first();
      if ((await record.count()) > 0) {
        await record.click();
        await expect.poll(() => new URL(page.url()).searchParams.get("recordId")).not.toBeNull();
        await expect(
          selectedCard.getByText("从上方关系中选择一条记录查看其正文。", { exact: true }),
        ).toHaveCount(0);
        await expect(selectedCard.locator('[data-page-state="loading"]')).toHaveCount(0);
        await expect(selectedCard.locator('[data-page-state="error"]')).toHaveCount(0);
        recordBodyExercised = true;
        await expect(selectedCard.locator(".ar-table-scroll").first()).toBeVisible({
          timeout: 60_000,
        });
        await selectedCard.locator(".ar-table-scroll").first().scrollIntoViewIfNeeded();
        recordOverflow = await measureOverflow(page);
        expect(recordOverflow.pageOverflow).toBe(false);
        expect(recordOverflow.mainHorizontalOverflow).toBe(false);
        if (recordOverflow.overflow) expect(recordOverflow.scrolled).toBe(true);
        await capture("selected-record");
      }
    }
    if (relation.kind === "recommendation") await capture("relations");
  }
  expect(continuationExercised, "续页不得被条件分支跳过").toBe(true);
  expect(recordBodyExercised, "必须实际读取所选记录正文").toBe(true);
  return { tabs, continuationExercised, recordBodyExercised, recordOverflow };
};

const runCombination = async ({ page, cdp, server, taskRef, windowSize, zoom }) => {
  // 任务登记：真实任务事实、关闭入口提示与两个二级入口在原生缩放下可达。
  await page.goto(workspaceUrl(server, taskRef));
  await expect(page.locator("h1.page-title")).toHaveText("处置任务", { timeout: 60_000 });
  const metrics = await page.evaluate(() => ({
    outer: [globalThis.outerWidth, globalThis.outerHeight],
    inner: [globalThis.innerWidth, globalThis.innerHeight],
    dpr: globalThis.devicePixelRatio,
  }));
  expect(metrics.outer).toEqual([windowSize.width, windowSize.height]);
  expect(metrics.dpr).toBeCloseTo(zoom.percent / 100, 2);
  expect(metrics.inner[0]).toBeCloseTo(windowSize.width / (zoom.percent / 100), 0);

  const registration = card(page, "任务登记");
  await expect(
    registration.getByText(taskRef.reference.entityId, { exact: false }).first(),
  ).toBeVisible({ timeout: 60_000 });
  for (const label of ["任务引用", "状态", "风险输入", "空间范围", "登记时间"]) {
    await expect(registration.locator("dt", { hasText: label }).first()).toBeVisible();
  }
  await expect(
    registration.getByText("关闭只终止该任务后续预警归集，不代表风险解除，也不取消既有运行。"),
  ).toBeVisible();
  const secondary = page.getByRole("navigation", { name: "处置域二级入口" });
  await expect(secondary.getByRole("link", { name: "预警", exact: true })).toBeVisible();
  await expect(secondary.getByRole("link", { name: "处置任务", exact: true })).toBeVisible();

  const slug = `ch7-${windowSize.width}x${windowSize.height}-${zoom.percent}`;
  mkdirSync(SHOT_DIR, { recursive: true });
  const capture = async (suffix) => {
    // 原生缩放会改变 DPR；不传 CSS clip，避免自动截图按旧 DPR 裁掉右半屏。
    const { data } = await cdp.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    writeFileSync(resolve(SHOT_DIR, `${slug}-${suffix}.png`), Buffer.from(data, "base64"));
  };
  await capture("workspace");

  // 焦点可见：先用键盘移动焦点，再看真实 :focus-visible outline。
  const facts = page.getByRole("group", { name: "八环事实" }).getByRole("button");
  await facts.first().focus();
  await page.keyboard.press("Tab");
  const focusRingVisible = await focusIsVisible(page);
  expect(focusRingVisible).toBe(true);

  const relations = await checkRelationsAtZoom(page, capture);
  const overflow = relations.recordOverflow ?? (await measureOverflow(page));
  expect(overflow.pageOverflow).toBe(false);
  if (overflow.overflow) expect(overflow.scrolled).toBe(true);

  // 表单：执行页签没有选定记录时就地给出真实登记表单，控件键盘可达。
  await page.goto(workspaceUrl(server, taskRef, "execution"));
  await expect(page.getByRole("heading", { name: "登记执行", exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByLabel("执行来源")).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("执行来源").selectOption("independent-action");
  const measure = page.getByRole("checkbox").filter({ visible: true }).first();
  await expect(measure).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "登记执行", exact: true })).toBeVisible();
  await page.getByLabel("执行来源").focus();
  await page.keyboard.press("Tab");
  await expect(measure).toBeFocused();
  expect(await focusIsVisible(page)).toBe(true);
  await capture("execution-form");

  // 关闭二次确认：高影响动作要先勾选确认；取消后焦点回到触发按钮，且零写命令。
  const commands = [];
  const onRequest = (request) => {
    if (request.url().includes("/commands/")) commands.push(request.url());
  };
  page.on("request", onRequest);
  const reason = page.getByLabel("关闭原因码");
  await expect(reason).toBeVisible({ timeout: 60_000 });
  await reason.fill("native-zoom-cancel");
  const trigger = page.getByRole("button", { name: "关闭任务", exact: true });
  await expect(trigger).toBeVisible({ timeout: 60_000 });
  await expect(trigger).toBeEnabled();
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();
  const confirm = dialog.getByRole("button", { name: "确认提交", exact: true });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("checkbox", { name: "我已确认高影响操作" }).check();
  await expect(confirm).toBeEnabled();
  await capture("close-confirm");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(commands, "取消不得发出任何写命令").toHaveLength(0);
  page.off("request", onRequest);

  // 错误态：查询中断后如实呈现结构化错误与重试入口；恢复后重试读回真实数据。
  await page.route("**/queries/warning-response.read", (route) => route.abort());
  await page.goto(workspaceUrl(server, taskRef));
  await expect(page.getByText(/内容加载失败/).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-page-state="error"]').first()).toBeVisible();
  const retry = page
    .locator("section.card", {
      has: page.getByRole("heading", { name: "任务详情", exact: true }),
    })
    .getByRole("button", { name: "重试" });
  await expect(retry).toBeVisible();
  await capture("error");
  await page.unroute("**/queries/warning-response.read");
  await retry.click();
  await expect(
    card(page, "任务登记").getByText(taskRef.reference.entityId, { exact: false }).first(),
  ).toBeVisible({ timeout: 60_000 });

  return {
    width: windowSize.width,
    height: windowSize.height,
    zoom: zoom.percent,
    ...metrics,
    ...overflow,
    focusRingVisible,
    ...relations,
    executionFormUsable: true,
    closeConfirmationCancelled: true,
    writeCommandsSent: commands.length,
    errorVisible: true,
    errorRetryable: true,
    screenshots: [
      `native-zoom/${slug}-workspace.png`,
      `native-zoom/${slug}-relations.png`,
      `native-zoom/${slug}-selected-record.png`,
      `native-zoom/${slug}-execution-form.png`,
      `native-zoom/${slug}-close-confirm.png`,
      `native-zoom/${slug}-error.png`,
    ],
  };
};

export const runNativeZoomEvidence = async () => {
  const server = await startBusinessBrowserServer();
  let browser;
  let taskRef;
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
    taskRef = await readRealDisposalTask(page, server);
    for (const windowSize of WINDOWS) {
      for (const zoom of ZOOMS) {
        await setOuterWindow(cdp, windowSize.width, windowSize.height);
        const xWindowId = chromiumWindowId();
        await applyNativeZoom(xWindowId, zoom.steps);
        results.push(await runCombination({ page, cdp, server, taskRef, windowSize, zoom }));
      }
    }
    expect(
      results.some((result) => result.scrolled),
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
    change: "redesign-warning-response-workspace",
    date: new Date().toISOString().slice(0, 10),
    qualification: "合成样本，待甲方复核",
    projectId: server.projectId,
    projectRevisionRef: server.projectRevisionRef,
    sourceVersionRefs: server.assessmentSourceVersionRefs,
    browser: browser.version(),
    taskRef,
    method: {
      window: "CDP Browser.setWindowBounds 设置真实浏览器外窗口；未设置模拟 viewport",
      zoom: "xdotool 向 Chromium 原生窗口发送 Ctrl+0 与五次 Ctrl+plus；未使用 CSS zoom 或 deviceScaleFactor 模拟",
      screenshot: "CDP Page.captureScreenshot 不传 CSS clip，保存真实原生缩放下的完整可视区域",
      checks:
        "真实初评及交替监测快照重评形成超过一页预警；切换七类关系页签、按服务端游标续页、选定真实引用读正文、独立行动登记表单键盘可达、打开并取消关闭任务的高影响确认（零写命令、焦点回到触发按钮）、触发并恢复一次关系读查询错误；有二维溢出时实际改变 scrollLeft",
      requestBoundary:
        "取证前经真实命令形成一次初评与十四轮重评；关闭确认只取消且零提交；错误场景只拦截一次 warning-response.read 查询",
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
