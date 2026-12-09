import { expect, test } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { startBusinessBrowserServer } from "./business-server.mjs";

let server: Awaited<ReturnType<typeof startBusinessBrowserServer>>;
const evidence = resolve("test-results/simple-user-view/full-view-comparison");
test.beforeAll(async () => {
  server = await startBusinessBrowserServer({ dashboardAcceptance: true });
  await mkdir(evidence, { recursive: true });
}, 600_000);
test.afterAll(async () => {
  await server?.close();
});

test("27个批准入口的生产对照及业务身份可读性", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(`${server.origin}/overview?project=${server.projectId}`);
  await page.locator('input[name="loginName"]').fill(server.operatorLogin);
  await page.getByLabel("密码", { exact: true }).fill(server.accountPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.locator(".page-title")).toBeVisible();
  await page.getByRole("button", { name: "完整视图", exact: true }).click();
  const memberProjects = await page.request.get(`${server.origin}/api/v1/session/projects`);
  expect(memberProjects.ok()).toBeTruthy();
  expect((await memberProjects.json()).items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ projectId: server.projectId, name: expect.any(String) }),
    ]),
  );
  const started = await page.request.post(
    `${server.origin}/api/v1/projects/${encodeURIComponent(server.projectId)}/commands/workflow.start-run`,
    {
      headers: { origin: server.origin },
      data: {
        schemaVersion: "1",
        commandId: "ui-review-assessment",
        idempotencyKey: "ui-review-assessment",
        issuedAt: new Date().toISOString(),
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        payload: { ...server.assessStartInput, entryMode: "assess" },
      },
    },
  );
  expect(started.status(), `真实评估准备失败: ${await started.text()}`).toBe(200);
  const params = new URLSearchParams({
    project: server.projectId,
    assessmentSources: JSON.stringify({
      projectId: server.projectId,
      revisionId: null,
      refs: server.assessmentSourceVersionRefs,
    }),
  });
  const query = async (branch: string, payload: object) => {
    const response = await page.request.post(
      `${server.origin}/api/v1/projects/${encodeURIComponent(server.projectId)}/queries/${branch}`,
      {
        headers: { origin: server.origin },
        data: {
          schemaVersion: "1",
          queryId: `ui-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          requestedAt: new Date().toISOString(),
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs:
            branch === "risk-assessment.read" ||
            (branch === "warning-response.read" &&
              "operation" in payload &&
              payload.operation === "feedback-artifact-catalog")
              ? server.assessmentSourceVersionRefs.map((reference) => ({
                  kind: "source-version",
                  reference,
                }))
              : [],
          payload,
        },
      },
    );
    expect(
      response.ok(),
      `目录请求失败 ${response.status()}: ${await response.text()}`,
    ).toBeTruthy();
    const body = await response.json();
    expect(body.kind).toBe("succeeded");
    return body.result;
  };
  const assessments = await query("risk-assessment.read", {
    operation: "record-catalog",
    pageSize: 50,
  });
  expect(assessments.items.length).toBeGreaterThan(0);
  const assessment = assessments.items[0].assessmentRecordRef.reference;
  const tasks = await query("warning-response.read", { operation: "task-catalog", pageSize: 50 });
  expect(tasks.items.length).toBeGreaterThan(0);
  const warnings = await query("warning-response.read", {
    operation: "warning-catalog",
    pageSize: 50,
  });
  const warning = warnings.items.find(
    (item) =>
      item.assessmentRecordRef.reference.entityId === assessment.entityId &&
      item.assessmentRecordRef.reference.versionId === assessment.versionId,
  );
  expect(warning, "预警截图必须使用本轮真实评估产生的记录").toBeDefined();
  const selectedTask = tasks.items.find(
    (item) => item.taskRef.reference.entityId === warning.taskRef.reference.entityId,
  );
  expect(selectedTask, "处置截图必须使用本轮预警归属任务").toBeDefined();
  const task = selectedTask.taskRef.reference;
  const records = await query("risk-identification.record-catalog", {
    recordRefs: [
      {
        kind: "standardized-risk-record",
        reference: { entityId: server.identification.recordAutoId, versionId: "1" },
      },
    ],
  });
  expect(records.items).toHaveLength(1);
  expect(records.items[0].processNodeName).toBe("变径空间扩挖");
  const feedbackArtifacts = await query("warning-response.read", {
    operation: "feedback-artifact-catalog",
  });
  expect(feedbackArtifacts.items).toEqual(
    expect.arrayContaining([expect.objectContaining({ artifactRef: server.feedbackArtifactRef })]),
  );
  const routes: [string, string][] = [
    ["overview", "/overview"],
    ["engineering", "/projects"],
    ["documentList", "/projects/documents"],
    [
      "documentDetail",
      `/projects/documents/${encodeURIComponent(server.sourceAVersionRef.reference.entityId)}?version=${server.sourceAVersionRef.reference.versionId}`,
    ],
    ["monitoringList", "/projects/monitoring"],
    [
      "monitoringDetail",
      `/projects/monitoring/${encodeURIComponent(server.seriesEntityId)}?version=${server.seriesVersionId}`,
    ],
    ["idRunList", "/identification"],
    [
      "idRunDetail",
      `/identification/runs/${encodeURIComponent(server.identification.completedRunId)}?version=${server.identification.completedRunVersionId}`,
    ],
    ["riskRecordList", "/identification/records"],
    [
      "riskRecordDetail",
      `/identification/records/${encodeURIComponent(server.identification.recordAutoId)}?version=1`,
    ],
    [
      "graph",
      `/identification/graph?subject=${encodeURIComponent(server.identification.recordAutoId)}&version=1`,
    ],
    ["processModel", "/identification/process-model"],
    ["pendingAssessment", "/assessment?tab=pending"],
    ["assessmentList", "/assessment/records"],
    [
      "assessmentDetail",
      `/assessment/records/${encodeURIComponent(assessment.entityId)}?version=${assessment.versionId}`,
    ],
    ["assessmentMatrix", "/assessment/matrix"],
    ["warningCenter", "/warnings"],
    [
      "warningDetail",
      `/warnings/${encodeURIComponent(warning.warningRecordRef.reference.entityId)}?version=${warning.warningRecordRef.reference.versionId}`,
    ],
    ["responseTaskList", "/warnings/tasks"],
    [
      "responseTaskDetail",
      `/warnings/tasks/${encodeURIComponent(task.entityId)}?version=${task.versionId}`,
    ],
    ["mechanism", "/knowledge/mechanisms"],
    ["ruleSet", "/knowledge/rules"],
    ["indicatorSystem", "/knowledge/indicators"],
    ["measure", "/knowledge/measures"],
    ["governanceMatrix", "/knowledge/matrix"],
    ["auditLog", "/review-audit/audit"],
  ];
  const results = [];
  for (const [key, path] of routes) {
    const target = new URL(path, server.origin);
    for (const [name, value] of params) target.searchParams.set(name, value);
    await page.goto(target.href);
    if (key === "monitoringDetail") {
      const snapshot = page.locator(".pjmon-snapshots button").first();
      await expect(snapshot).toBeVisible();
      await snapshot.click();
      await expect(page.locator(".pjmon-chart-row")).toBeVisible();
    }
    if (key === "responseTaskDetail") {
      const firstWarning = page.getByRole("button", { name: "预警 1", exact: true });
      await expect(firstWarning).toBeVisible();
      await firstWarning.click();
      await expect(page.getByRole("heading", { name: "触发指标", exact: true })).toBeVisible();
    }
    if (key === "warningDetail") {
      await expect(page.getByRole("heading", { name: "触发指标", exact: true })).toBeVisible();
      await expect(page.locator('main [data-page-state="error"]')).toHaveCount(0);
    }
    await expect(page.locator("main h1")).toHaveCount(1);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.locator(".app-header")).toBeVisible();
    // 范围条在全部已交付业务页常驻可见。
    await expect(page.locator('[data-scope-ribbon="true"]')).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator('main [data-page-state="loading"]')).toHaveCount(0, {
      timeout: 30_000,
    });
    if (key === "overview") {
      await expect(page.getByRole("heading", { name: "P/C 汇总", exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "监测曲线", exact: true })).toBeVisible();
      await expect(page.locator(".ov-trend")).toBeVisible();
    }
    if (key === "documentDetail") {
      await expect(page.getByRole("heading", { name: "资料信息", exact: true })).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "资料目录与分段", exact: true }),
      ).toBeVisible();
    }
    expect(pageErrors, `${key} 运行错误`).toEqual([]);
    const observations = await page.evaluate(() => ({
      heading: document.querySelector("main h1")?.textContent,
      state: [...document.querySelectorAll("[data-page-state]")].map((element) =>
        element.getAttribute("data-page-state"),
      ),
      headings: [...document.querySelectorAll("main h2, main h3")].map(
        (element) => element.textContent,
      ),
    }));
    const headerBackground = await page
      .locator(".app-header")
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(headerBackground).toBe("rgb(255, 255, 255)");
    await page.screenshot({ path: resolve(evidence, `${key}.png`), fullPage: true });
    const main = page.locator("main");
    const scroll = await main.evaluate((element) => ({
      height: element.scrollHeight,
      viewport: element.clientHeight,
    }));
    const sections = [];
    for (
      let offset = scroll.viewport;
      offset < scroll.height;
      offset += Math.max(1, scroll.viewport - 80)
    ) {
      await main.evaluate((element, top) => {
        element.scrollTop = top;
      }, offset);
      const file = `${key}-scroll-${sections.length + 1}.png`;
      await page.screenshot({ path: resolve(evidence, file) });
      sections.push(file);
    }
    await main.evaluate((element) => {
      element.scrollTop = 0;
    });
    results.push({
      key,
      path: target.pathname + target.search,
      ...observations,
      screenshot: `${key}.png`,
      sections,
      visualReview: "pending",
    });
  }
  await page.locator(".app-user-menu > summary").click();
  await page.getByRole("button", { name: "快捷键", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "键盘快捷键" })).toBeVisible();
  await page.screenshot({ path: resolve(evidence, "__shortcuts.png"), fullPage: true });
  results.push({ key: "__shortcuts", screenshot: "__shortcuts.png", visualReview: "pending" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "键盘快捷键" })).not.toBeVisible();
  await writeFile(
    resolve(evidence, "production-pages.json"),
    JSON.stringify({ source: "合成样本，待甲方复核", results }, null, 2),
  );
});

test("分组导航与常驻范围条，窄宽自动折叠并保留手动选择", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${server.origin}/overview?project=${server.projectId}`);
  await page.locator('input[name="loginName"]').fill(server.operatorLogin);
  await page.getByLabel("密码", { exact: true }).fill(server.accountPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.locator(".page-title")).toBeVisible();
  await page.getByRole("button", { name: "完整视图", exact: true }).click();

  // 范围条常驻在顶栏下方：它是唯一的范围选择器，只承载三项选择。
  await expect(page.locator('[data-scope-ribbon="true"]')).toBeVisible();
  await expect(page.locator('[data-scope-ribbon="true"] select')).toHaveCount(3);
  // 分组导航：完整视图追加三个治理条目位。
  await expect(
    page.locator('nav[aria-label="业务导航"] [data-navigation="governance-audit"]'),
  ).toBeVisible();
  // 未交付条目位不渲染入口，也不留占位。
  await expect(page.locator('[data-navigation="scope"]')).toHaveCount(0);

  // 窄宽自动折叠为 48px 形态，路由与上下文不变。
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(page.locator(".app-shell")).toHaveAttribute("data-nav", "compact");
  // 用户仍可手动展开。
  await page.getByRole("button", { name: "展开导航", exact: true }).click();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-nav", "expanded");
  // 视口变宽后回到用户此前的手动选择。
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".app-shell")).toHaveAttribute("data-nav", "expanded");
});
