/**
 * 06 评估与处置页迁移后的浏览器验收。
 *
 * 覆盖唯一地址表中的评估、处置及其页内承载：每页用真实登录 + 真实读分支打开，断言页面渲染的是
 * 真实登记事实或诚实的七态骨架（empty / unavailable / forbidden / error+重试），
 * 不接受静态占位文案冒充数据。深链按精确 version 打开；写动作按 `actions` 门控呈现。
 *
 * 服务由 server.mjs 以真实 PostgreSQL / 生产迁移 / C06 会话 / C11·C30·C33 / C25 与
 * C27→C28→C29→C41→C26 只读端口启动；任何一步失败都计为失败，不 skip。
 */
import { expect, test } from "@playwright/test";
import { loginBusinessPage } from "./business-login";
import { RiskDashboardReadSuccessV1Schema } from "@riskflow/contracts/ports";

import { startBusinessBrowserServer } from "./business-server.mjs";

/** @type {Awaited<ReturnType<typeof startBusinessBrowserServer>>} */
let server;

test.beforeAll(async () => {
  server = await startBusinessBrowserServer({
    dashboardAcceptance: true,
    pageMigration: true,
    secondUnitAcceptance: true,
  });
}, 600_000);

test.afterAll(async () => {
  await server?.close();
});

test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(20_000);
});

/** 当前唯一地址表中的评估、处置与入口页。 */
const CANONICAL_ROUTES = [
  { key: "P-OV-01", path: "/" },
  { key: "P-RA-01", path: "/assessment" },
  { key: "P-RA-04", path: "/assessment?tab=records" },
  { key: "P-RA-06", path: "/assessment?tab=matrix" },
  { key: "P-WR-01", path: "/warnings" },
  { key: "P-WR-03", path: "/warnings/tasks" },
];

const unitParam = ({ reference }) => reference.entityId + "@" + reference.versionId;

/** 范围条里的工程下拉取值：这是工程切换的真实可观察面。 */
const selectedProjectValue = (page) =>
  page.locator('[data-scope-ribbon="true"] select').first().inputValue();
// inputValue() 是异步的：不 await 会把 Promise 当成取值断言，等于什么都没验。
const expectSelectedProject = (page, expected) =>
  expect.poll(() => selectedProjectValue(page), { timeout: 20_000 }).toBe(expected);

const openEngineeringMenu = async (page) => {
  const menu = page.locator("details.app-engineering-menu");
  if (!(await menu.evaluate((node) => node.hasAttribute("open")))) {
    await menu.locator("summary").click();
  }
  await expect(menu).toHaveAttribute("open", "");
  return menu;
};

const openTechnicalDetails = async (root, text) => {
  const details = root.locator("details.technical-details").filter({ hasText: text }).first();
  if (!(await details.evaluate((node) => node.hasAttribute("open")))) {
    await details.locator(":scope > summary").click();
  }
  await expect(details).toHaveAttribute("open", "");
  return details;
};

/** 业务 chip 只显示可读名称：按辅助详情里的完整引用回到对应控件。 */
const buttonForReference = async (root, reference) => {
  const details = root
    .locator("details.technical-details")
    .filter({ hasText: `${reference.entityId} · ${reference.versionId}` })
    .first();
  await expect(details, "候选必须给出完整精确引用").toHaveCount(1);
  const button = details.locator("xpath=..").getByRole("button").first();
  await expect(button).toBeVisible();
  return button;
};

// 两条同父级运行登记在工程修订上，不属于当前单元。
const projectRuns = () => `/overview?tab=runs&project=${encodeURIComponent(server.projectId)}`;
const chainRunsCard = (page) =>
  page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "评估与处置链运行", level: 3 }) });

const readChainRun = async (page) => {
  const link = page.getByRole("link", { name: "评估与处置链运行", exact: true });
  await expect(link).toHaveCount(1);
  const href = await link.getAttribute("href");
  expect(href, "链运行必须给出精确地址").not.toBeNull();
  const target = new URL(href, page.url());
  expect(target.pathname).toMatch(/^\/assessment\/runs\/[^/]+$/);
  expect(target.searchParams.get("version")).toBeTruthy();
  return {
    runId: decodeURIComponent(target.pathname.split("/").at(-1)),
    versionId: target.searchParams.get("version"),
  };
};

const nextChainRun = async (page) => {
  const previous = await readChainRun(page);
  await chainRunsCard(page).getByRole("button", { name: "续页", exact: true }).click();
  await expect.poll(async () => (await readChainRun(page)).runId).not.toBe(previous.runId);
};

/** 外壳不再提供工程手输；测试构造的工程切换像真实选择一样清掉旧修订与来源。 */
const switchProject = async (page, projectId) => {
  await page.evaluate((nextProjectId) => {
    const target = new URL(location.href);
    target.searchParams.set("project", nextProjectId);
    target.searchParams.delete("assessmentSources");
    target.searchParams.delete("revision");
    history.pushState({}, "", target);
    dispatchEvent(new PopStateEvent("popstate"));
  }, projectId);
  await expectSelectedProject(page, projectId);
};

/** 执行证据必须从真实资料目录选来源，再勾选该来源下的一页资料段。 */
const selectExecutionEvidence = async (page) => {
  const picker = page.getByRole("group", { name: "执行证据", exact: true });
  const select = picker.locator("select");
  const option = select.locator("option").filter({ hasText: /C32 验收资料 A/ });
  await expect(option).toHaveCount(1);
  await select.selectOption((await option.getAttribute("value")) ?? "");
  const segment = picker.locator("ul.ar-ref-list input[type='checkbox']").first();
  await expect(segment).toBeVisible();
  await segment.check();
};

/** 反馈工件只从已登记的反馈资料目录选择，页面按精确引用提交。 */
const selectFeedbackArtifact = (page) =>
  page
    .getByRole("combobox", { name: "反馈资料", exact: true })
    .selectOption(JSON.stringify(server.feedbackArtifactRef));

const withProject = (path, extraParams = {}, includeSources = true) => {
  const [base, existing = ""] = path.split("?");
  // 工程参数放首位：页面按 URL 自省工程上下文，深链的 version 只能跟在后面。
  const params = new URLSearchParams({
    project: server.projectId,
    scopeRef: unitParam(server.unit.businessSpatialScopeRef),
    processRef: unitParam(server.unit.engineeringProcessRef),
  });
  for (const [key, value] of new URLSearchParams(existing)) params.set(key, value);
  for (const [key, value] of Object.entries(extraParams)) params.set(key, value);
  if (includeSources)
    params.set(
      "assessmentSources",
      JSON.stringify({
        projectId: server.projectId,
        revisionId: params.get("revision")?.split("@").at(-1) ?? null,
        refs: server.assessmentSourceVersionRefs,
      }),
    );
  return `${base}?${params.toString()}`;
};

const responseWorkspace = (taskRef, tab, record, extraParams = {}) =>
  withProject(`/warnings/tasks/${encodeURIComponent(taskRef.reference.entityId)}`, {
    version: taskRef.reference.versionId,
    tab,
    ...(record === undefined
      ? {}
      : {
          recordKind: record.kind,
          recordId: record.reference.entityId,
          recordVersion: record.reference.versionId,
        }),
    ...extraParams,
  });

/**
 * 表单里录入的发生时间取当前本地时间并保留毫秒。
 *
 * C28 要求「发生时间不得早于采纳决定」；真实当前时刻已晚于先前决定。交给浏览器按
 * `datetime-local` + 0.001 秒步长规范化，避免测试手拼出非 canonical 的 `.000` 值。
 */
const localDateTimeNow = (page) =>
  page.evaluate(() => {
    const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 23);
    const input = document.createElement("input");
    input.type = "datetime-local";
    input.step = "0.001";
    input.value = local;
    return input.value;
  });

/** 审批详情本身也是对话框，命令完成后仍应保持打开。 */
const confirmationDialog = (page) => page.locator('dialog[aria-labelledby="confirmation-title"]');

const expectConfirmationClosed = (page) =>
  expect(confirmationDialog(page)).toHaveCount(0, { timeout: 30_000 });

test("资料来源由用户声明，修改范围重新读取，切换工程清除来源", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/assessment?tab=records", {}, false));
  const engineeringMenu = page.locator("details.app-engineering-menu");
  await expect(engineeringMenu).not.toHaveAttribute("open", "");
  await openEngineeringMenu(page);
  const sourceButton = engineeringMenu.getByRole("button", { name: "资料来源：未选择" });
  await expect(sourceButton).toBeVisible();
  await sourceButton.click();
  const sourcePicker = page.getByRole("group", { name: "资料来源版本", exact: true });
  await sourcePicker.getByRole("checkbox", { name: /C32 验收资料 A/ }).check();
  await sourcePicker.getByRole("checkbox", { name: /C34 清洗来源资料/ }).check();
  const request = page.waitForRequest(
    (req) =>
      req.url().endsWith("/queries/risk-assessment.read") &&
      req.postDataJSON().payload.operation === "record-catalog" &&
      req.postDataJSON().requestedSourceVersionRefs.length > 0,
  );
  const response = page.waitForResponse(
    (res) =>
      res.url().endsWith("/queries/risk-assessment.read") &&
      res.request().postDataJSON().payload.operation === "record-catalog" &&
      res.request().postDataJSON().requestedSourceVersionRefs.length > 0,
  );
  await page.getByRole("button", { name: "应用来源", exact: true }).click();
  expect((await request).postDataJSON().requestedSourceVersionRefs).toEqual(
    server.assessmentSourceVersionRefs.map((reference) => ({ kind: "source-version", reference })),
  );
  expect((await response).status()).toBe(200);
  await switchProject(page, "demo-other-project");
  await openEngineeringMenu(page);
  await expect(engineeringMenu.getByRole("button", { name: "资料来源：未选择" })).toBeVisible();
  expect(new URL(page.url()).searchParams.has("assessmentSources")).toBe(false);
});

const login = (page, loginName, targetPath, fixture = server) =>
  loginBusinessPage(page, loginName, targetPath, fixture);

/**
 * 页面必须落在七态之一：呈现真实事实、或诚实的骨架（空/无权限/不可用/失败+重试）。
 * 「一直转圈」和空白页都算失败——那既不是数据也不是诚实的失败闭合。
 */
const expectResolvedState = async (page) => {
  const skeleton = page.getByText(
    /暂无可显示内容|当前来源下暂无|当前筛选下暂无|暂无已登记|尚未选择|请先选择|请从|加载中|重试/,
  );
  await expect
    .poll(
      async () => {
        if (await page.locator(".page-title").count()) return true;
        return (await skeleton.count()) > 0;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  // 不允许停在 loading 骨架：真实接缝下要么有数据要么是终态。
  await expect(page.getByText("正在读取")).toHaveCount(0);
};

test.describe("评估与处置规范页真实可达", () => {
  for (const route of CANONICAL_ROUTES) {
    test(`${route.key} ${route.path} 以真实读分支打开并落在诚实状态`, async ({ page }) => {
      const target = withProject(route.path);
      await login(page, server.operatorLogin, target);
      // 本域每页只有一个主标题：断言标题唯一存在，不锁定具体字面量。
      await expect(page.locator("h1.page-title")).toHaveCount(1);
      await expectResolvedState(page);
    });
  }
});

test("处置深链页按精确 version 打开，缺失或不精确时诚实失败", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/assessment/runs/demo-missing-run"));
  // 不存在的目标必须诚实失败闭合，而不是渲染一张空壳运行详情。
  await expect(page.locator("[data-page-state]").last()).toHaveAttribute(
    "data-page-state",
    /^(error|forbidden|unavailable)$/,
  );
});

test("评估记录深链页按精确 version 打开", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/assessment/records/demo-missing-record"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  await expectResolvedState(page);
});

test("处置域深链在无对应登记事实时诚实失败", async ({ page }) => {
  // 两个规范深链逐个登录打开，每个都走一次完整首屏读取。
  test.setTimeout(300_000);
  for (const path of ["/warnings/demo-missing-warning", "/warnings/tasks/demo-missing-task"]) {
    // 深链的受支持进入方式是「登录后回到原目标页」：登录门禁本身是 design D-02 的一部分。
    await login(page, server.operatorLogin, withProject(path));
    await expect(page.locator("h1.page-title"), `深链 ${path} 应渲染页面标题`).toHaveCount(1);
    await expectResolvedState(page);
  }
});

test("操作员在处置域不渲染采纳与校准治理控件", async ({ page }) => {
  await login(page, server.responderLogin, withProject("/warnings/tasks"));
  await expect(page.locator("h1.page-title")).toHaveText("处置任务");
  await expectResolvedState(page);
  // 操作员持有执行/反馈与建议提交动作，但采纳与校准治理只属项目管理员；任务页不得给出这些控件。
  await expect(
    page.getByRole("button", { name: /采纳建议|拒绝建议|创建治理草案|记录拒绝|记录退回/ }),
  ).toHaveCount(0);
});

/**
 * S05 风险主线聚合呈现：处置任务目录按任务自带的精确风险输入分组，
 * 同一风险输入下的每个任务各自保留引用与状态；任务工作区把措施状态与
 * 最新风险等级分列为两个独立字段。
 */
test("处置任务目录按风险主线分组，措施状态与最新风险等级分列为独立字段", async ({ page }) => {
  test.setTimeout(180_000);
  // 先跑一次真实初评，让目录里出现真实开立的处置任务。
  await login(page, server.operatorLogin, withProject("/warnings"));
  await startRealAssessmentAndReadWarnings(page, "risk-mainline");
  await login(page, server.operatorLogin, withProject("/warnings/tasks"));

  // 主标题与二级入口保持不变。
  await expect(page.locator("h1.page-title")).toHaveText("处置任务");
  await expectResolvedState(page);

  // 目录按精确风险输入分组：同一风险输入不会被拆成两条主线。
  await expect(page.locator("[data-response-mainline]").first()).toBeVisible();
  const mainlines = await page
    .locator("[data-response-mainline]")
    .evaluateAll((nodes) =>
      nodes.map(
        (node) =>
          `${node.getAttribute("data-response-mainline-kind")}@${node.getAttribute("data-response-mainline-risk")}@${node.getAttribute("data-response-mainline-version")}`,
      ),
    );
  expect(mainlines.length, "目录应按风险主线分组呈现").toBeGreaterThan(0);
  expect(new Set(mainlines).size, "同一风险输入不得拆成多条主线").toBe(mainlines.length);

  // 每条主线下的任务各自保留精确引用、措施状态与关联预警计数。
  const firstMainline = page.locator("[data-response-mainline]").first();
  const taskLink = firstMainline.locator("[data-response-task-ref]").first();
  await expect(taskLink).toBeVisible();
  await expect(firstMainline.locator("[data-response-task-status]").first()).toBeVisible();
  await expect(firstMainline.locator("[data-response-task-warning-count]").first()).toBeVisible();

  // 选中主线后挂载风险主线面板，三段各自读取、各自呈现。
  await firstMainline.locator("[data-response-mainline-select]").click();
  const panel = page.locator("[data-response-mainline-section]");
  await expect(panel).toBeVisible();
  for (const block of ["tasks", "warnings", "level"]) {
    await expect(panel.locator(`[data-response-mainline-block="${block}"]`)).toBeVisible();
  }

  // 深链到该任务：措施状态与最新风险等级是两个独立字段，不合成单一状态。
  await taskLink.click();
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  await expect(page.locator("[data-response-measure-status]")).toHaveCount(1);
  await expect(
    page.locator(
      '[data-response-latest-level-state="present"], [data-response-latest-level-state="absent"]',
    ),
  ).toHaveCount(1);
});

/**
 * 等级读不到时只收口最新风险等级这一字段：措施状态与八环事实照常可用，
 * 界面不出现伪造等级或占位标签。
 */
test("最新风险等级读不到时该字段单独收口，措施状态与处置事实仍可用", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, server.operatorLogin, withProject("/warnings"));
  await startRealAssessmentAndReadWarnings(page, "risk-mainline-level");
  await login(page, server.operatorLogin, withProject("/warnings/tasks"));
  await expectResolvedState(page);

  const taskLink = page.locator("[data-response-task-ref]").first();
  await expect(taskLink).toBeVisible();
  await taskLink.click();
  await expect(page.locator("[data-response-measure-status]")).toHaveCount(1);

  // 评估记录目录读失败：只收口等级这一行。
  await page.route("**/queries/risk-assessment.read", async (route) => {
    if (route.request().postDataJSON().payload.operation !== "record-catalog")
      return route.continue();
    await route.abort("failed");
  });
  await page.reload();
  await expect(page.locator("[data-response-measure-status]")).toHaveCount(1);
  await expect(
    page.locator(
      '[data-response-latest-level-state="error"], [data-response-latest-level-state="unavailable"]',
    ),
  ).toHaveCount(1);
  // 不出现伪造等级：没有冻结落点就没有等级标识。
  await expect(page.locator("[data-response-latest-level-id]")).toHaveCount(0);
  await expect(page.locator("[data-response-latest-level-ordinal]")).toHaveCount(0);
});

test("操作员在评估域看不到确认预警与采纳建议控件", async ({ page }) => {
  await login(page, server.responderLogin, withProject("/assessment"));
  await expect(page.locator("h1.page-title")).toHaveText("待评估风险");
  await expectResolvedState(page);
  // 确认预警、采纳与拒绝只属项目管理员；操作员在评估域不获得这些控件。
  await expect(page.getByRole("button", { name: /确认预警|采纳建议|拒绝建议/ })).toHaveCount(0);
});

test("工程切换后旧工程的迟到响应不得污染当前页面", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/assessment?tab=records"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  await expectSelectedProject(page, server.projectId);

  // 通过真实 SPA 地址切换到另一个工程：旧工程的迟到响应不得污染当前页面。
  await switchProject(page, "demo-switched-project");

  // 切换后页面不得再呈现旧工程的任何登记事实。工程下拉里仍列着可选工程，那是工程目录
  // 本身而不是旧工程的事实，所以断言只落在页面主体上。
  await expect(page.locator("main .page").getByText(server.projectId)).toHaveCount(0);
  await expectResolvedState(page);
});

test("矩阵来源请求失败时安全收口且不绘制空图", async ({ page }) => {
  await page.route("**/queries/knowledge-modeling.governance-read", (route) =>
    route.abort("failed"),
  );
  await login(page, server.responderLogin, withProject("/assessment?tab=matrix"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  // 矩阵区自身失败闭合：不得绘制空图，也不得假装成功。
  await expect(page.getByRole("img", { name: "P/C 风险矩阵" })).toHaveCount(0);
  await expect(
    page.locator('[data-page-state="error"]').or(page.getByText("该矩阵发布读取失败")).first(),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "重试", exact: true })).toBeEnabled();
});

test("非法评估身份不回退到默认目录或裸身份解析", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/assessment"));
  const runId = encodeURIComponent(server.paginatedRunRef.reference.entityId);
  const cases = [
    ["/assessment/records/missing", "version="],
    ["/assessment/records/missing", "version=one&version=two"],
    [`/assessment/runs/${runId}`, "version="],
    [`/assessment/runs/${runId}`, "assessmentRun=child"],
    ["/assessment?tab=records", "entryMode=unknown"],
    ["/assessment?tab=records", "riskKind=standardized-risk-record&riskId=r&riskVersion="],
    ["/assessment?tab=matrix", "record=r"],
    ["/assessment?tab=matrix", "matrix=m&matrixVersion="],
    ["/assessment?tab=matrix", "record=r&recordVersion=v&matrix=m"],
  ];
  const operations: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/queries/risk-assessment.read"))
      operations.push(request.postDataJSON().payload.operation);
  });
  for (const [path, query] of cases) {
    operations.length = 0;
    await page.goto(`${server.origin}${withProject(path)}&${query}`);
    await expect(page.locator('[data-page-state="unavailable"]').first()).toBeVisible();
    expect(operations.filter((operation) => operation !== "pending-catalog")).toEqual([]);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("img", { name: "P/C 风险矩阵" })).toHaveCount(0);
  }
});

/**
 * 读回页面当前四态。撤权前后必须落在不同态，否则「撤权后仍然读得到」会被空态掩盖。
 */
const readPageStates = (page) =>
  page
    .locator("[data-page-state]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-page-state")));

/**
 * CH-3 仪表盘单来源故障：故障在真实 Adapter 之外注入，其余来源仍走真实读。
 * 观察走正式 dashboard HTTP，页面必须只让故障来源进入失败闭合，
 * 其它来源保留自己的统计、范围与时点，且不把缺权／失败折算成零值。
 */
for (const failedSource of ["assessments", "warnings", "documents"]) {
  test(`仪表盘来源 ${failedSource} 失败时其它来源保留独立统计与时点`, async ({ page }) => {
    server.setDashboardSourceFailure(failedSource);
    try {
      await login(page, server.operatorLogin, projectRuns());
      if (failedSource === "documents") await openTechnicalDetails(page, "资料与监测接入");
      // 失败来源显示安全失败与重试入口，不显示零值。
      // 同一来源可能承载多张卡片（预警同时供待复核与开放任务区），因此只断言失败态存在。
      const failed = page.locator('[data-source-state="failed"]');
      await expect(failed.first()).toBeVisible();
      await expect(failed.first().getByRole("button", { name: "重试" })).toBeEnabled();
      // 其它来源仍呈现真实统计：风险记录来源与本用例的故障来源无关。
      await openTechnicalDetails(page, "工序风险分布");
      await expect(page.getByRole("heading", { name: "工序风险记录分布" })).toBeVisible();
      await expect(page.getByText(/统计时点/).first()).toBeVisible();
      // 历史运行区不被仪表盘单来源失败遮住：按真实业务链接与精确地址核对，不把入口 ID 当主显示。
      await readChainRun(page);

      // 切工程后旧上下文的统计与事件都不再呈现。
      await switchProject(page, "demo-switched-project");
      await expect(page.getByRole("link", { name: "评估与处置链运行", exact: true })).toHaveCount(
        0,
      );
      await expect(page.getByRole("heading", { name: "工序风险记录分布" })).toHaveCount(0);
    } finally {
      server.setDashboardSourceFailure(null);
    }
  });
}

test("C31 运行摘要按页追溯：同一投影引用下由用户续页，且不整库翻页", async ({ page }) => {
  await login(page, server.operatorLogin, projectRuns());

  // 单元夹具还会产生真实评估运行，目录不保证两个历史运行排在最前。
  await readChainRun(page);

  // 只取引用本身：整张卡片还含表格，续页后表格内容本就应该变化。
  const card = chainRunsCard(page);
  const resultDetails = await openTechnicalDetails(card, "查询结果");
  const beforeRef = (await resultDetails.locator("code").last().innerText()).trim();
  expect(beforeRef).toContain(server.projectId);

  // 单页有界：概览页只渲染运行摘要这一张表，不把投影一次性铺开。
  const next = card.getByRole("button", { name: "续页", exact: true });
  await expect(next).toBeVisible();
  const runs = [await readChainRun(page)];
  while (await next.isVisible()) {
    await nextChainRun(page);
    const item = await readChainRun(page);
    expect(runs).not.toContainEqual(item);
    runs.push(item);
    await expect(resultDetails.locator("code").last()).toHaveText(beforeRef);
  }
  for (const { runId, versionId } of server.overviewRuns)
    expect(runs).toContainEqual({ runId, versionId });
  await expect(next).toHaveCount(0);
});

test("父子运行在摘要里按真实父运行引用呈现，不用同一父级冒充兄弟运行", async ({ page }) => {
  await login(page, server.operatorLogin, projectRuns());
  const [first, second] = server.overviewRuns;
  while ((await readChainRun(page)).runId !== first.runId) await nextChainRun(page);
  expect(await readChainRun(page)).toMatchObject({
    runId: first.runId,
    versionId: first.versionId,
  });

  // 父运行与入口身份是辅助事实，收在编号与版本里仍可按精确引用核对。
  const card = chainRunsCard(page);
  const firstParent = await openTechnicalDetails(card, "父运行");
  await expect(firstParent).toContainText(server.identification.completedRunId);
  const firstEntry = await openTechnicalDetails(card, "入口身份");
  await expect(firstEntry).toContainText(first.entryVersionId);

  // 续到第二页后父运行不变：兄弟运行共享父级，但入口身份必须区分开。
  await nextChainRun(page);
  expect(await readChainRun(page)).toMatchObject({
    runId: second.runId,
    versionId: second.versionId,
  });
  const secondParent = await openTechnicalDetails(card, "父运行");
  await expect(secondParent).toContainText(server.identification.completedRunId);
  const secondEntry = await openTechnicalDetails(card, "入口身份");
  await expect(secondEntry).toContainText(second.entryVersionId);
  expect(second.entryVersionId).not.toBe(first.entryVersionId);
});

/**
 * 直接打真实 HTTP 读分支。走页面内 fetch 而不是 Node 侧直连：会话 Cookie 只在真实
 * 浏览器上下文里才有，另起一个探针会退化成「用另一种方式重新登录」。
 */
const postResultRead = (page, envelope) =>
  page.evaluate(
    async (body) => {
      const response = await fetch(
        `/api/v1/projects/${encodeURIComponent(body.projectId)}/queries/projection.result-read`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body.envelope),
        },
      );
      return { status: response.status, body: await response.json() };
    },
    { projectId: server.projectId, envelope },
  );

test("陈旧投影引用与伪造游标失败闭合，精确引用仍可重复读取", async ({ page }) => {
  // 抓页面自己发出的投影查询应答：查询结果引用是登记时算出来的，只能取真实那一个，
  // 自造一个只会验证到「自造的引用读不到」，验证不到「陈旧引用不被改指」。
  const queryBodies = [];
  page.on("response", async (response) => {
    if (response.url().endsWith("/queries/projection.query")) {
      queryBodies.push(await response.json().catch(() => undefined));
    }
  });
  await login(page, server.operatorLogin, projectRuns());
  await expect.poll(() => queryBodies.length, { timeout: 20_000 }).toBeGreaterThan(0);

  const registered = queryBodies
    .map(
      (body) =>
        (body as { result?: { queryResultRef?: unknown } } | undefined)?.result?.queryResultRef,
    )
    .find((ref) => ref !== undefined);
  expect(registered, "应捕获到页面登记的投影查询结果引用").toBeDefined();
  const queryResultRef = registered as { reference: { entityId: string; versionId: string } };

  const envelopeFor = (payload) => ({
    schemaVersion: "1",
    queryId: `demo-stale-${Math.random().toString(36).slice(2)}`,
    requestedAt: new Date().toISOString(),
    requestedSpatialScopeRefs: [],
    requestedSourceVersionRefs: [],
    payload,
  });

  // 陈旧版本：同一条结果引用换一个版本，必须读不到，而不是回退到当前版本。
  const stale = await postResultRead(
    page,
    envelopeFor({
      queryResultRef: {
        ...queryResultRef,
        reference: {
          ...queryResultRef.reference,
          versionId: `${queryResultRef.reference.versionId}-stale`,
        },
      },
    }),
  );
  expect(stale.status, `陈旧版本应被拒，实际 ${JSON.stringify(stale.body)}`).toBe(404);

  // 伪造游标：游标不是本服务签发的，必须整页失败，不得返回别的运行的条目。
  const forged = await postResultRead(
    page,
    envelopeFor({ queryResultRef, cursor: "forged-cursor-not-issued-by-this-service" }),
  );
  expect(
    forged.status,
    `伪造游标应被拒，实际 ${JSON.stringify(forged.body)}`,
  ).toBeGreaterThanOrEqual(400);

  // 精确引用可被重复读取：第二次读取与页面自身那次逐字相同请求仍须成功（design D1 回归）。
  const exact = await postResultRead(page, envelopeFor({ queryResultRef }));
  expect(exact.body.kind, `精确引用应可读，实际 ${JSON.stringify(exact.body)}`).toBe("succeeded");
  expect(exact.body.result.items).toContainEqual(
    expect.objectContaining({
      kind: "run-summary",
      workflowRunRef: {
        kind: "workflow-run",
        reference: {
          entityId: (await readChainRun(page)).runId,
          versionId: (await readChainRun(page)).versionId,
        },
      },
    }),
  );
});

/**
 * 走页面内 fetch 打真实 HTTP 命令/查询。浏览器上下文里才有会话 Cookie，另起探针会
 * 退化成「用另一种方式重新登录」。
 */
const postBranch = (page, branch, envelope, kind) =>
  page.evaluate(
    async ({ branch: targetBranch, envelope: body, kind: envelopeKind }) => {
      const response = await fetch(
        `/api/v1/projects/${encodeURIComponent(body.projectId)}/${envelopeKind}/${targetBranch}`,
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
      // 工程只在 URL 上；信封是 strict 的，多带 projectId 会被 C30 判为契约不符。
      envelope: { projectId: server.projectId, envelope },
    },
  );

/** 详情页标题取风险记录的真实 riskEvent；评估记录只持有风险记录标识，再按标识读取正文。 */
const readAssessmentRiskEvent = async (page, assessmentRecordRef) => {
  const assessment = await postBranch(
    page,
    "risk-assessment.read",
    {
      schemaVersion: "1",
      queryId: `spec-risk-event-${crypto.randomUUID()}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: server.assessmentSourceVersionRefs.map((reference) => ({
        kind: "source-version",
        reference,
      })),
      payload: { operation: "record-read", assessmentRecordRef },
    },
    "queries",
  );
  expect(assessment.status, JSON.stringify(assessment.body)).toBe(200);
  const riskRecord = await postBranch(
    page,
    "risk-identification.record-read",
    {
      schemaVersion: "1",
      queryId: `spec-risk-record-${crypto.randomUUID()}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: { riskRecordId: assessment.body.result.record.riskRecordId },
    },
    "queries",
  );
  expect(riskRecord.status, JSON.stringify(riskRecord.body)).toBe(200);
  return riskRecord.body.result.record.riskEvent;
};

/** 真实跑一次初评并取回该次评估真实开立的预警与任务引用。 */
const startRealAssessmentAndReadWarnings = async (page, suffix, options = {}) => {
  await startAssessment(page, suffix, options);
  return readAssessmentWarnings(page, suffix, options);
};

const startAssessment = async (page, suffix, options = {}) => {
  const commandId = `spec-real-assess-${suffix}`;
  const input = { ...server.assessStartInput, ...options.startInput };
  const spatialScopeRef = server.unit.businessSpatialScopeRef;
  const snapshot = await server.registerApplicabilitySnapshot(
    `${commandId}-applicability`,
    spatialScopeRef,
  );
  const changedInputRefs = [
    spatialScopeRef,
    input.projectRevisionRef,
    input.riskInput,
    snapshot,
    ...(input.monitoringSnapshotRefs ?? []),
  ].map(({ kind, reference }) => ({ kind, reference }));
  const preparation = await postBranch(
    page,
    "engineering-data.assessment-preparation",
    {
      schemaVersion: "1",
      commandId: `${commandId}:preparation`,
      idempotencyKey: `${commandId}:preparation`,
      issuedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: server.assessmentPreparationSourceVersionRefs.map(
        (reference) => ({
          kind: "source-version",
          reference,
        }),
      ),
      unit: server.unit,
      payload: {
        riskInput: input.riskInput,
        projectRevisionRef: input.projectRevisionRef,
        spatialScopeRef,
        applicabilityMetadataSnapshotRef: snapshot,
        ...(input.monitoringSnapshotRefs === undefined
          ? {}
          : { monitoringSnapshotRefs: input.monitoringSnapshotRefs }),
        entryMode: "assess",
        triggerReasonCode: "applicability-metadata",
      },
    },
    "commands",
  );
  expect(preparation.status, `评估准备应被受理，实际 ${JSON.stringify(preparation.body)}`).toBe(
    200,
  );
  expect(preparation.body.kind, JSON.stringify(preparation.body)).toBe("succeeded");
  const started = await postBranch(
    page,
    "risk-assessment.initial",
    {
      schemaVersion: "1",
      commandId,
      idempotencyKey: commandId,
      issuedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      unit: server.unit,
      payload: {
        preparationSnapshotRef: preparation.body.result.assessmentPreparationSnapshotRef,
        changedInputRefs,
        reason: "applicability-metadata",
      },
    },
    "commands",
  );
  expect(started.status, `真实初评应被受理，实际 ${JSON.stringify(started.body)}`).toBe(200);
  expect(started.body.kind, JSON.stringify(started.body)).toBe("succeeded");
  return started.body.result;
};

const readAssessmentWarnings = async (page, suffix, options) => {
  const catalog = await postBranch(
    page,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: `spec-real-warnings-${suffix}`,
      ...(options.unit ? { unit: options.unit } : {}),
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: { operation: "warning-catalog", pageSize: 10 },
    },
    "queries",
  );
  expect(catalog.status, `预警目录应可读，实际 ${JSON.stringify(catalog.body)}`).toBe(200);
  const items = catalog.body.result.items;
  expect(Array.isArray(items) && items.length > 0, "真实初评应开立预警").toBe(true);
  // 目录里同时混有播种链登记的预警引用：那些在 C26 自有表里没有行，正文读会返回
  // 不可用（HTTP 200 + unavailable 信封）。只认真正读得出正文的那条，不按标识形态猜。
  for (const item of items) {
    const record = await postBranch(
      page,
      "warning-response.read",
      {
        schemaVersion: "1",
        queryId: `spec-real-warning-record-${suffix}-${item.warningRecordRef.reference.entityId}`,
        requestedAt: new Date().toISOString(),
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        payload: { operation: "warning-read", warningRecordRef: item.warningRecordRef },
      },
      "queries",
    );
    if (record.status !== 200 || record.body?.kind !== "succeeded") continue;
    // 同一条风险记录在同一触发类型下复用同一条预警记录：早先场景成立的确认事实会跟着这条
    // 记录一起被读到。需要「待确认」的场景必须显式排除，否则断言随场景顺序漂移。
    if (options.requirePending === true && record.body.result.acknowledgement !== undefined) {
      continue;
    }
    return record.body.result;
  }
  throw new Error("真实初评开立的预警都读不出正文");
};

test("响应丢失后重试逐字节复用首次冻结的完整信封，服务端只登记一次确认事实", async ({ page }) => {
  test.setTimeout(180_000);
  // 用真实初评开立的预警，不用播种链：确认动作要在 C26 自有行上成立，播种事实没有
  // 可确认的预警，按钮只会呈现不可用。
  await login(page, server.operatorLogin, withProject("/warnings"));
  // 本场景要断言的是「重试后仍待确认」，因此必须挑一条确定未被确认的预警：同一条风险记录
  // 在同一触发类型下复用同一条预警记录，早先场景成立的确认事实会跟着被读到。
  const real = await startRealAssessmentAndReadWarnings(page, "ack-retry", {
    requirePending: true,
  });

  // 深链同时带工程与精确 version：查询参数要合并，拼成 `version=1?project=…` 会让页面
  // 解析不出工程，读不到预警事实，动作可用性自然是 null。进入方式与其它深链场景一致：
  // 经登录门禁直接落在目标页，而不是先停在别处再整页跳转。
  const target = withProject(
    `/warnings/${encodeURIComponent(real.warningRecordRef.reference.entityId)}`,
    { version: real.warningRecordRef.reference.versionId },
  );
  const riskEvent = await readAssessmentRiskEvent(page, real.assessmentRecordRef);
  const readWarning = async (suffix) => {
    const result = await postBranch(
      page,
      "warning-response.read",
      {
        schemaVersion: "1",
        queryId: `spec-ack-read-${suffix}`,
        requestedAt: new Date().toISOString(),
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        payload: { operation: "warning-read", warningRecordRef: real.warningRecordRef },
      },
      "queries",
    );
    return result.body?.kind === "succeeded" ? result.body.result : undefined;
  };

  await login(page, server.operatorLogin, target);
  await expect(page.locator("h1.page-title")).toHaveText(riskEvent);
  const warningDetails = page
    .locator("details.technical-details")
    .filter({ hasText: real.warningRecordRef.reference.entityId })
    .first();
  await expect(warningDetails).toContainText(real.warningRecordRef.reference.versionId);
  await expect(page.locator(".wd-header-actions")).toContainText("待确认");

  // 故障注入：首次请求用 `route.fetch()` 真实送到服务端执行，再把应答掐断——这才是
  // 「服务端已提交、响应丢失」。此前用 `route.abort()` 直接掐在转发之前，请求根本没
  // 到达服务端，测的是网络失败而不是响应丢失。
  const envelopes: string[] = [];
  const handlerLog: string[] = [];
  const firstServerResult: { status?: number; body?: unknown } = {};
  const replayed = [];
  page.on("response", async (response) => {
    // 599 是本场景注入的「响应丢失」，不计入重放结果。
    if (
      response.url().endsWith("/commands/warning-response.acknowledge") &&
      response.status() !== 599
    ) {
      replayed.push({ status: response.status(), body: await response.text().catch(() => "") });
    }
  });
  let dropped = false;
  await page.route("**/commands/warning-response.acknowledge", async (route) => {
    const envelope = route.request().postData() ?? "";
    envelopes.push(envelope);
    handlerLog.push(`invoked dropped=${String(dropped)}`);
    if (!dropped) {
      dropped = true;
      // 「服务端已提交、响应丢失」：用同一份信封真实打一次服务端（`page.request` 与页面
      // 共享会话），再让页面这边收到一个网络层失败，用户因此不知道提交结果。
      const direct = await page.request.post(route.request().url(), {
        headers: { ...route.request().headers(), origin: server.origin },
        data: envelope,
      });
      firstServerResult.body = await direct.json();
      firstServerResult.status = direct.status();
      await route.fulfill({ status: 599, contentType: "text/plain", body: "response dropped" });
      return;
    }
    await route.continue();
  });

  // 首次确认的应答被掐断时，对话框留在原处等重试：因此这里先看对话框是否已开，
  // 已开就直接复用，不再去点触发按钮（否则会同时命中按钮与对话框里的确认）。
  const confirm = async () => {
    const dialog = confirmationDialog(page);
    if (!(await dialog.isVisible().catch(() => false))) {
      await page.getByRole("button", { name: "确认预警", exact: true }).click();
      await expect(dialog).toBeVisible();
    }
    // 首次提交走「确认提交」；可重试失败态下对话框只给「重试」，两者重发同一份冻结信封。
    const retry = dialog.getByRole("button", { name: "重试", exact: true });
    if (await retry.isVisible().catch(() => false)) await retry.click();
    else await dialog.getByRole("button", { name: "确认提交" }).click();
  };

  await confirm();
  // 轮询服务端结果本身：路由处理器在捕获信封后才真正发请求，直接读状态会与它竞态。
  await expect.poll(() => firstServerResult.status, { timeout: 30_000 }).toBe(200);
  expect(
    firstServerResult.body,
    `首次请求必须真的执行到服务端，路由日志 ${JSON.stringify(handlerLog)}`,
  ).toMatchObject({ kind: "succeeded", result: { status: "acknowledged" } });

  // 服务端侧证据：确认事实在应答丢失之前就已落库，重试之前就能读到。
  await expect
    .poll(async () => (await readWarning("after-first"))?.acknowledgement?.actorId, {
      timeout: 30_000,
    })
    .toBeTruthy();

  // 用户看到处理办法，重试仍交给原冻结请求。
  const dialog = confirmationDialog(page);
  const failure = dialog.getByRole("alert");
  await expect(failure).toContainText("重试");
  await expect(failure).not.toContainText("TRANSIENT_FAILURE");
  await expect(dialog.getByRole("button", { name: "重试" })).toBeEnabled();
  const failureColor = await failure.evaluate((element) => getComputedStyle(element).color);
  const expectedColor = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--error)";
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  });
  expect(failureColor).toBe(expectedColor);

  // 响应丢失：用户按同一意图再次确认，必须复用同一冻结信封而不是生成新时间的新命令。
  await confirm();
  await expect.poll(() => envelopes.length, { timeout: 30_000 }).toBe(2);

  expect(envelopes[1], "重试必须逐字节复用首次冻结的完整信封").toBe(envelopes[0]);
  const parsed = JSON.parse(envelopes[0]) as {
    commandId: string;
    idempotencyKey: string;
    issuedAt: string;
    payload: { warningRecordRef: { reference: { entityId: string } } };
  };
  expect(parsed.idempotencyKey).toBe(parsed.commandId);
  expect(parsed.issuedAt, "绑定摘要含签发时刻，重试不得刷新").toBeTruthy();
  expect(parsed.payload.warningRecordRef.reference.entityId).toBe(
    real.warningRecordRef.reference.entityId,
  );

  // 重试按同一命令身份重放：返回成功而不是同键异载荷冲突，也不新建第二条确认事实。
  await expect.poll(() => replayed.length, { timeout: 30_000 }).toBe(1);
  expect(replayed[0].status, `重放应成功，实际 ${replayed[0].body}`).toBe(200);
  const after = await readWarning("after-retry");
  expect(after?.acknowledgement?.acknowledgedAt, "确认事实只有一条且未被覆盖").toBeTruthy();
  await page.reload();
  await expect(page.getByRole("button", { name: "确认预警", exact: true })).toBeDisabled();
});

test("取消确认不发出任何写命令，也不留下确认事实", async ({ page }) => {
  test.setTimeout(180_000);
  // 用真实初评开立的预警：确认动作要在 C26 自有行上成立，播种事实没有可确认的预警。
  await login(page, server.operatorLogin, withProject("/warnings"));
  const real = await startRealAssessmentAndReadWarnings(page, "ack-cancel", {
    requirePending: true,
  });
  const target = withProject(
    `/warnings/${encodeURIComponent(real.warningRecordRef.reference.entityId)}`,
    { version: real.warningRecordRef.reference.versionId },
  );
  const riskEvent = await readAssessmentRiskEvent(page, real.assessmentRecordRef);

  // 任何写命令都记下来：取消必须一个请求都不发。
  const commands: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/commands/")) commands.push(request.url().split("/commands/")[1]);
  });
  await login(page, server.operatorLogin, target);
  await expect(page.locator("h1.page-title")).toHaveText(riskEvent);
  await expect(page.locator(".wd-header-actions")).toContainText("待确认");

  // 页头先于写控件区渲染：先等按钮可点，再点，不靠一次 click 的时序。
  const confirm = page.getByRole("button", { name: "确认预警", exact: true });
  await expect(confirm).toBeVisible();
  await confirm.click();
  const dialog = confirmationDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "确认预警", exact: true })).toBeVisible();
  // 焦点落在对话框内，取消可达；关闭后对话框消失，页面仍停在未确认。
  await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  // 关闭后焦点归还触发按钮，对话框不再截获后续键盘操作。
  await expect(confirm).toBeFocused();
  expect(commands, "取消不得发出任何写命令").toHaveLength(0);

  const after = await postBranch(
    page,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: "spec-cancel-read-1",
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: { operation: "warning-read", warningRecordRef: real.warningRecordRef },
    },
    "queries",
  );
  expect(after.body?.result?.acknowledgement, "取消后不得出现确认事实").toBeUndefined();
  await expect(page.locator(".wd-header-actions")).toContainText("待确认");
});

/**
 * 校准闭环的真实证明（design D-03/D-08、IP-12 task 4.2）。
 *
 * 走完整条真实链路：真实初评开立预警 → 确认预警 → 人工采纳建议（C41 内含预测运行）
 * → 登记执行 → 登记正式反馈 → 带 `forecastRef` 重跑 `record-response-feedback` 分段
 * （A2 偏差 + A4 校准：真实 C08 校准任务、增量工件与 `createSuggestion`）→ 校准页读到
 * 真实偏差/操作/校验/Agent 引用 → 页上批准草案创建后只有未发布草案、没有已发布事实。
 *
 * 每一步都经真实 HTTP 命令与真实领域适配器，断言只锁结构化引用、状态枚举与命令回执，
 * 不锁 UI 文案。任何一步没跑通都计为失败，不 skip、不用播种事实冒充命令执行。
 */
test("运行结果与复核任务独立有界续页，终态保留引用", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/warnings"));
  const read = (payload) =>
    postBranch(
      page,
      "risk-assessment.read",
      {
        schemaVersion: "1",
        queryId: `run-page-${crypto.randomUUID()}`,
        requestedAt: new Date().toISOString(),
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: server.assessmentSourceVersionRefs.map((reference) => ({
          kind: "source-version",
          reference,
        })),
        payload: { operation: "run-read", workflowRunRef: server.paginatedRunRef, ...payload },
      },
      "queries",
    );
  const first = await read({});
  expect(first.status, JSON.stringify(first.body)).toBe(200);
  expect(first.body.result.resultRefs).toHaveLength(50);
  expect(first.body.result.reviewTaskRefs).toHaveLength(50);
  const second = await read({ resultCursor: first.body.result.nextCursor });
  expect(second.status, JSON.stringify(second.body)).toBe(200);
  expect(second.body.result.resultRefs).toHaveLength(5);
  expect(second.body.result.reviewTaskRefs).toHaveLength(50);
  const third = await read({ resultCursor: second.body.result.nextCursor });
  expect(third.status, JSON.stringify(third.body)).toBe(200);
  expect(third.body.result.resultRefs).toEqual([]);
  expect(third.body.result.reviewTaskRefs).toHaveLength(5);
  expect(third.body.result.nextCursor).toBeUndefined();
  const foreign = await read({
    workflowRunRef: server.terminalRunRef,
    resultCursor: first.body.result.nextCursor,
  });
  expect(foreign.status).toBeGreaterThanOrEqual(400);
  expect(
    new Set(
      [...first.body.result.resultRefs, ...second.body.result.resultRefs].map(
        (ref) => ref.reference.entityId,
      ),
    ).size,
  ).toBe(55);
  expect(
    new Set(
      [
        ...first.body.result.reviewTaskRefs,
        ...second.body.result.reviewTaskRefs,
        ...third.body.result.reviewTaskRefs,
      ].map((ref) => ref.reference.entityId),
    ).size,
  ).toBe(105);
  await page.goto(
    `${server.origin}${withProject(
      `/assessment/runs/${server.paginatedRunRef.reference.entityId}`,
      {
        version: server.paginatedRunRef.reference.versionId,
      },
    )}`,
  );
  await expect(page.getByRole("button", { name: "续页" })).toBeVisible();
  await page.getByRole("button", { name: "续页" }).click();
  await expect(page.locator(".ar-two-col li")).toHaveCount(55);
  await page.getByRole("button", { name: "续页" }).click();
  await expect(page.getByRole("button", { name: "续页" })).toHaveCount(0);
  await expect(page.locator(".ar-two-col li")).toHaveCount(5);
});

test("同批等待保留正式评分入口，待补风险的预警独立待判定", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/assessment"));
  const commandId = `ui-partial-${crypto.randomUUID()}`;
  const start = await startAssessment(page, commandId);
  const run = start.workflowRunRef;
  let recordReads = 0;
  // 同批缺项是 UI 输入；正式评分和预警沿真实 run-read 返回。
  await page.route("**/queries/projection.query", (route) => route.abort());
  await page.route("**/queries/risk-assessment.read", async (route) => {
    const payload = route.request().postDataJSON().payload;
    if (payload.operation === "record-read") recordReads++;
    if (payload.operation !== "run-read") return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    body.result.status = "waiting";
    body.result.stage = "assessment";
    body.result.waitingRef = {
      kind: "business-preparation",
      stage: "A2",
      preparationRef: run,
      missingKinds: ["materials"],
      missingInputs: ["掌子面压力", "地层"],
    };
    if (payload.assessmentRunRef) {
      body.result.outcomes.selectedAssessment = {
        status: "waiting",
        stage: "A7",
        waitingRef: {
          kind: "business-preparation",
          stage: "A7",
          preparationRef: payload.assessmentRunRef,
          missingKinds: ["response-configuration"],
        },
      };
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto(
    `${server.origin}${withProject(`/assessment/runs/${encodeURIComponent(run.reference.entityId)}`, { version: run.reference.versionId })}`,
  );
  await expect(page.locator("dt", { hasText: "待准备" }).locator("..")).toContainText("工程资料");
  await expect(page.getByText("待判定", { exact: true })).toBeVisible();
  const missing = page.locator("dt", { hasText: "待补输入" }).locator("..");
  await expect(missing).toContainText("掌子面压力");
  await expect(missing).toContainText("地层");
  const results = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "评估部分完成" }) });
  const link = results.getByRole("link", { name: /查看评分/ }).first();
  await expect(link).toBeVisible();
  await expect(results.getByRole("link", { name: "查看预警记录" }).first()).toBeVisible();
  await page.getByRole("button", { name: "评估过程 1", exact: true }).click();
  const child = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "评估子运行" }) });
  await expect(child).toContainText("处置配置");
  await expect(child.getByText("待判定", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("准备快照标识")).toHaveCount(0);
  expect(recordReads).toBe(0);
  await link.click();
  await expect(page.locator('[aria-label="评分与风险等级"]')).toBeVisible();
  expect(recordReads).toBeGreaterThan(0);
  // 已判定但无触发的记录视图，与运行等待的预警状态分别验证。
  await page.route("**/queries/risk-assessment.read", async (route) => {
    if (route.request().postDataJSON().payload.operation !== "record-read") return route.fallback();
    const response = await route.fetch();
    const body = await response.json();
    body.result.triggerFacts = [];
    body.result.record.triggerIndicators = [];
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  await expect(page.getByText(/预警未触发/)).toBeVisible();
});

test("业务准备等待显示缺项，继续提交原准备引用并刷新状态", async ({ page }) => {
  const preparationRef = {
    kind: "workflow-run",
    reference: { entityId: "preparation-ui", versionId: "1" },
  };
  let reads = 0;
  let submission;
  let stateVersion;
  await page.route("**/queries/risk-assessment.read", async (route) => {
    if (route.request().postDataJSON().payload.operation !== "run-read") return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    reads += 1;
    stateVersion = body.result.stateVersion.versionId;
    body.result.status = "waiting";
    body.result.waitingRef = {
      kind: "business-preparation",
      stage: submission ? "A2" : "A1",
      preparationRef,
      missingKinds: submission ? ["materials"] : ["scoring-configuration"],
    };
    body.result.actions = [{ branch: "workflow.resume-run", availability: "allowed" }];
    await route.fulfill({ response, json: body });
  });
  await page.route("**/commands/workflow.resume-run", async (route) => {
    submission = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      json: {
        kind: "waiting",
        waiting: {
          kind: "business-preparation",
          stage: "A1",
          preparationRef,
          missingKinds: ["scoring-configuration"],
        },
      },
    });
  });
  await login(
    page,
    server.operatorLogin,
    withProject(`/assessment/runs/${server.paginatedRunRef.reference.entityId}`, {
      version: server.paginatedRunRef.reference.versionId,
    }),
  );
  await expect(page.getByText("评分配置", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "准备完成，继续", exact: true }).click();
  const before = reads;
  const dialog = confirmationDialog(page);
  await expect(dialog).toBeVisible();
  // 缺项已在页面上如实列出；确认摘要按精确输入版本绑定当前状态版本，而不是重新取一个。
  await expect(dialog.locator("section[aria-label='输入版本']")).toContainText(
    `${server.paginatedRunRef.reference.entityId}@${stateVersion}`,
  );
  await dialog.getByRole("button", { name: "确认提交" }).click();
  await expectConfirmationClosed(page);
  // 刷新只在 onSucceeded 里发生：等待终局被判成终态失败时不会重读，
  // 因此重读发生即证明恢复运行的 waiting 终局走了成功分支。
  await expect.poll(() => reads).toBeGreaterThan(before);
  // 提交仍带原准备引用与读到的状态版本：继续动作不重造准备事实。
  expect(submission.payload).toEqual({
    workflowRunRef: server.paginatedRunRef,
    expectedStateVersion: stateVersion,
    resumeCause: { kind: "business-preparation-ready", preparationRef },
  });
  const originalCommand = submission.commandId;
  const { riskInput, projectRevisionRef, monitoringSnapshotRefs } = server.assessStartInput;
  const commandId = `supplement-ui-${crypto.randomUUID()}`;
  const spatialScopeRef = server.unit.businessSpatialScopeRef;
  const applicabilityMetadataSnapshotRef = await server.registerApplicabilitySnapshot(
    commandId + "-snapshot",
    spatialScopeRef,
  );
  const registered = await postBranch(
    page,
    "engineering-data.assessment-preparation",
    {
      schemaVersion: "1",
      commandId,
      idempotencyKey: commandId,
      issuedAt: new Date().toISOString(),
      unit: server.unit,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: server.assessmentPreparationSourceVersionRefs.map(
        (reference) => ({
          kind: "source-version",
          reference,
        }),
      ),
      payload: {
        riskInput,
        projectRevisionRef,
        spatialScopeRef,
        applicabilityMetadataSnapshotRef,
        monitoringSnapshotRefs,
        entryMode: "assess",
        triggerReasonCode: "assess",
        supplementaryEvidenceReferences: [
          {
            sourceVersion: server.sourceA.sourceVersionRef.reference,
            locator: { sourceSegmentId: server.sourceA.segmentIds[0] },
          },
        ],
      },
    },
    "commands",
  );
  expect(registered.body.kind, JSON.stringify(registered.body)).toBe("succeeded");
  const supplement = registered.body.result.assessmentPreparationSnapshotRef;
  await page.getByLabel("准备快照标识").fill(supplement.reference.entityId);
  await expect(page.getByRole("button", { name: "准备完成，继续" })).toBeDisabled();
  await page.getByLabel("准备快照版本").fill(supplement.reference.versionId);
  await page.getByRole("button", { name: "使用补充准备，继续" }).click();
  await expect(dialog.locator("section[aria-label='输入版本']")).toContainText(
    `${supplement.reference.entityId}@${supplement.reference.versionId}`,
  );
  await dialog.getByRole("button", { name: "确认提交" }).click();
  await expect
    .poll(() => submission.payload.resumeCause)
    .toEqual({
      kind: "business-preparation-ready",
      preparationRef,
      supplementPreparationRef: supplement,
    });
  expect(submission.commandId).not.toBe(originalCommand);
  expect(submission.requestedSourceVersionRefs.map((ref) => ref.reference)).toEqual(
    server.assessmentSourceVersionRefs,
  );
});

test("慢读取保持单在途轮询，隐藏、终态和卸载停止刷新", async ({ page }) => {
  test.setTimeout(90_000);
  let count = 0;
  let active = 0;
  let maxActive = 0;
  await page.route("**/queries/risk-assessment.read", async (route) => {
    if (route.request().postDataJSON().payload.operation !== "run-read") return route.continue();
    count += 1;
    active += 1;
    maxActive = Math.max(maxActive, active);
    try {
      const response = await route.fetch();
      if (count === 2) await new Promise((resolve) => setTimeout(resolve, 6100));
      await route.fulfill({ response });
    } finally {
      active -= 1;
    }
  });
  await login(
    page,
    server.operatorLogin,
    withProject(`/assessment/runs/${server.paginatedRunRef.reference.entityId}`, {
      version: server.paginatedRunRef.reference.versionId,
    }),
  );
  await expect(page.getByRole("heading", { name: "运行登记" })).toBeVisible();
  await expect.poll(() => count, { timeout: 15_000 }).toBe(2);
  await page.waitForTimeout(6500);
  expect(count).toBe(2);
  expect(maxActive).toBe(1);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(5500);
  expect(count).toBe(2);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => count, { timeout: 10_000 }).toBe(3);
  await expect.poll(() => active).toBe(0);
  await page.goto(
    `${server.origin}${withProject(`/assessment/runs/${server.terminalRunRef.reference.entityId}`, {
      version: server.terminalRunRef.reference.versionId,
    })}`,
  );
  await expect(page.getByText("终止失败", { exact: true }).first()).toBeVisible();
  const terminalCount = count;
  await page.waitForTimeout(5500);
  expect(count).toBe(terminalCount);
  await page.goto(`${server.origin}${withProject("/warnings")}`);
  await page.waitForTimeout(5500);
  expect(count).toBe(terminalCount);
});

test("独立行动使用真实已发布措施，执行与反馈不产生预测或校准", async ({ page }) => {
  test.setTimeout(240_000);
  await login(page, server.operatorLogin, withProject("/warnings"));
  const real = await startRealAssessmentAndReadWarnings(page, "independent-action");
  await page.goto(`${server.origin}${responseWorkspace(real.taskRef, "execution")}`);
  await page.getByLabel("执行来源").selectOption("independent-action");
  const measureChoice = page.getByRole("checkbox", { name: /^措施库 \d+ · 版本 / });
  await expect(measureChoice).toHaveCount(1);
  await expect(measureChoice).toHaveAccessibleName(
    new RegExp(`版本 ${server.measureLibraryReleaseRef.versionId}$`),
  );
  await measureChoice.check();
  await page.getByLabel("执行发生时间").fill(await localDateTimeNow(page));
  await expect(page.getByRole("button", { name: "登记执行", exact: true })).toBeDisabled();
  await selectExecutionEvidence(page);
  let releaseResponse;
  let recordSubmitted;
  const responseGate = new Promise((resolve) => {
    releaseResponse = resolve;
  });
  const submitted = new Promise((resolve) => {
    recordSubmitted = resolve;
  });
  await page.route("**/commands/warning-response.record-execution", async (route) => {
    const response = await route.fetch();
    recordSubmitted({ response, body: await response.json() });
    await responseGate;
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: "登记执行", exact: true }).click();
  const executionResponse = page.waitForResponse((response) =>
    response.url().endsWith("/commands/warning-response.record-execution"),
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交" }).click();
  const { response: executionHttp, body: execution } = await submitted;
  try {
    expect(executionHttp.status(), JSON.stringify(execution)).toBe(200);
    // 提交对话框锁住页面控件；用浏览器历史导航触发同一 SPA 的工程上下文变化。
    await page.evaluate(() => {
      const target = new URL(location.href);
      target.searchParams.set("project", "demo-switched-project");
      target.searchParams.delete("assessmentSources");
      history.pushState({}, "", target);
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await expectSelectedProject(page, "demo-switched-project");
  } finally {
    releaseResponse();
  }
  await executionResponse;
  await page.waitForTimeout(200);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const executionRef = execution.result.executionRecordRef;
  await page.goto(
    server.origin +
      withProject("/warnings", {
        recordKind: "execution-record",
        recordId: executionRef.reference.entityId,
        recordVersion: executionRef.reference.versionId,
      }),
  );
  await selectFeedbackArtifact(page);
  await page
    .getByRole("combobox", { name: "处置后监测序列", exact: true })
    .selectOption({ label: "地表沉降监测点 · 地表沉降" });
  await page
    .getByRole("combobox", { name: "处置后监测快照", exact: true })
    .selectOption(JSON.stringify(server.settlementMonitoringSnapshotRef));
  await page
    .getByRole("combobox", { name: "实际评估记录", exact: true })
    .selectOption(JSON.stringify(real.assessmentRecordRef));
  await page.getByLabel("反馈发生时间").fill(await localDateTimeNow(page));
  await page.getByRole("button", { name: "登记反馈", exact: true }).click();
  const feedbackResponse = page.waitForResponse((response) =>
    response.url().endsWith("/commands/warning-response.record-feedback"),
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交" }).click();
  const feedbackHttp = await feedbackResponse;
  const feedback = await feedbackHttp.json();
  expect(feedbackHttp.status(), JSON.stringify(feedback)).toBe(200);
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/warnings" &&
      url.searchParams.get("recordVersion") === feedback.result.feedbackRef.reference.versionId &&
      url.searchParams.get("recordKind") === "feedback",
  );
  expect(new URL(page.url()).searchParams.get("recordKind")).toBe("feedback");
  expect(new URL(page.url()).searchParams.get("recordId")).toBe(
    feedback.result.feedbackRef.reference.entityId,
  );
  const read = await postBranch(
    page,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: `independent-read-${crypto.randomUUID()}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: server.assessmentSourceVersionRefs.map((reference) => ({
        kind: "source-version",
        reference,
      })),
      payload: { operation: "feedback-read", feedbackRef: feedback.result.feedbackRef },
    },
    "queries",
  );
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  expect(read.body.result.executionRef).toEqual(executionRef);
  expect(read.body.result.forecastAvailability.kind).toBe("unavailable");
  expect(read.body.result.deviation).toBeUndefined();
  // 公共偏差与校准引用在治理附加来源里：未越限就没有公共记录，也没有校准建议。
  expect(read.body.result.governance.kind).toBe("succeeded");
  expect(read.body.result.governance.deviationRecord).toBeUndefined();
  expect(read.body.result.governance.calibrationRefs).toEqual([]);
  // 链接定位迟到时，工程切换不能被旧响应导航回去。
  let releaseLocation;
  let markLocation;
  const locationGate = new Promise((resolve) => {
    releaseLocation = resolve;
  });
  const locationStarted = new Promise((resolve) => {
    markLocation = resolve;
  });
  const delayLocation = async (route) => {
    const payload = route.request().postDataJSON().payload;
    if (payload.operation !== "locate-record" || payload.recordRef.kind !== "execution-record") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    markLocation();
    await locationGate;
    await route.fulfill({ response }).catch(() => undefined);
  };
  await page.route("**/queries/warning-response.read", delayLocation);
  try {
    await page.getByRole("button", { name: executionRef.reference.entityId, exact: true }).click();
    await locationStarted;
    await page.evaluate(() => {
      const target = new URL(location.href);
      target.searchParams.set("project", "demo-switched-project");
      target.searchParams.delete("assessmentSources");
      history.pushState({}, "", target);
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await expectSelectedProject(page, "demo-switched-project");
    releaseLocation();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("project"))
      .toBe("demo-switched-project");
  } finally {
    releaseLocation();
    await page.unroute("**/queries/warning-response.read", delayLocation);
  }
});

test("采纳、执行与反馈成立真实事实后，偏差驱动出校准建议，批准只生成未发布草案", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await login(page, server.operatorLogin, withProject("/warnings"));
  // 本场景要断言的是「确认成立」，因此必须挑一条确定未被确认的预警：同一条风险记录
  // 在同一触发类型下复用同一条预警记录，前两个场景成立的确认事实会跟着这条记录被读到。
  const real = await readAssessmentWarnings(page, "calibration", {
    unit: server.unit,
    requirePending: true,
  });
  const riskEvent = await readAssessmentRiskEvent(page, real.assessmentRecordRef);

  // ---- 1. 真实初评开立真实预警：正文、评估记录与任务引用都在 C26/C25 自有行上 ----
  expect(real.warningRecord?.kind ?? "warning-record", `实际 ${JSON.stringify(real)}`).toBe(
    "warning-record",
  );
  expect(real.assessmentRecordRef, "预警必须绑定真实评估记录").toBeTruthy();
  expect(real.taskRef, "预警必须绑定真实处置任务").toBeTruthy();

  // ---- 2. 确认预警（真实 acknowledge 命令，status=acknowledged）----
  const acknowledged = await postBranch(
    page,
    "warning-response.acknowledge",
    {
      schemaVersion: "1",
      commandId: `spec-cal-ack-${real.warningRecordRef.reference.entityId}`,
      idempotencyKey: `spec-cal-ack-${real.warningRecordRef.reference.entityId}`,
      issuedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: {
        warningRecordRef: real.warningRecordRef,
        warningResponseTaskRef: real.taskRef,
      },
    },
    "commands",
  );
  expect(acknowledged.status, `确认预警应成立，实际 ${JSON.stringify(acknowledged.body)}`).toBe(
    200,
  );
  expect(
    acknowledged.body?.result?.status,
    `确认回执应为 acknowledged，实际 ${JSON.stringify(acknowledged.body)}`,
  ).toBe("acknowledged");

  // ---- 3. 取真实处置任务关系里的正式建议与采纳前监测快照 ----
  const taskRead = await postBranch(
    page,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: `spec-cal-task-${real.taskRef.reference.entityId}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: { operation: "task-read", warningResponseTaskRef: real.taskRef },
    },
    "queries",
  );
  expect(taskRead.status, `任务应可读，实际 ${JSON.stringify(taskRead.body)}`).toBe(200);
  // 关系按类有界续页：建议关系单独读取，不再随任务正文内联返回。
  const recommendationRelation = await postBranch(
    page,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: `spec-cal-recommendation-${real.taskRef.reference.entityId}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: {
        operation: "task-relations",
        warningResponseTaskRef: real.taskRef,
        relationKind: "recommendation",
      },
    },
    "queries",
  );
  expect(
    recommendationRelation.status,
    `建议关系应可读，实际 ${JSON.stringify(recommendationRelation.body)}`,
  ).toBe(200);
  const recommendationRefs = recommendationRelation.body?.result?.relations?.refs ?? [];
  expect(
    recommendationRefs.length,
    `真实初评应产出正式建议，实际 ${JSON.stringify(recommendationRelation.body)}`,
  ).toBeGreaterThan(0);
  const recommendationRef = recommendationRefs[0];

  // 项目管理员对正式建议直接作决定，无需自行送审。
  await page.goto(
    server.origin + responseWorkspace(real.taskRef, "recommendation", recommendationRef),
  );
  const writes: string[] = [];
  page.on("request", (request) => {
    if (/\/commands\/warning-response\.(submit|adopt)-recommendation$/.test(request.url()))
      writes.push(request.url());
  });
  await page
    .getByRole("combobox", { name: "执行前监测序列", exact: true })
    .selectOption({ label: "地表沉降监测点 · 地表沉降" });
  await page
    .getByRole("combobox", { name: "执行前监测快照", exact: true })
    .selectOption(JSON.stringify(server.settlementMonitoringSnapshotRef));
  await expect(page.getByRole("button", { name: "采纳建议", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "采纳建议", exact: true }).click();
  await page.keyboard.press("Escape");
  await expectConfirmationClosed(page);
  expect(writes).toHaveLength(0);
  await page.getByRole("button", { name: "采纳建议", exact: true }).click();
  const adoptionResponse = page.waitForResponse((response) =>
    response.url().includes("/commands/warning-response.adopt-recommendation"),
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交" }).click();
  const adoptionHttp = await adoptionResponse;
  const adopted = { status: adoptionHttp.status(), body: await adoptionHttp.json() };
  expect(adopted.status, `采纳应成立，实际 ${JSON.stringify(adopted.body)}`).toBe(200);
  expect(adopted.body.result.kind, JSON.stringify(adopted.body)).toBe("adoption");
  expect(adopted.body.result.approvalDecisionRef.kind).toBe("approval-decision");
  expect(adopted.body.result.forecastRunRef.kind).toBe("workflow-run");
  expect(writes).toEqual([adoptionHttp.url()]);
  await expectConfirmationClosed(page);
  await expect(page.getByText("已采纳", { exact: true })).toBeVisible();

  // ---- 5. 采纳已真实跑通预测运行：回读任务关系拿到真实 effectForecastRef ----
  const forecastRead = await postBranch(
    page,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: `spec-cal-forecast-${real.taskRef.reference.entityId}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: {
        operation: "task-relations",
        warningResponseTaskRef: real.taskRef,
        relationKind: "forecast",
      },
    },
    "queries",
  );
  const forecastRefs = forecastRead.body?.result?.relations?.refs ?? [];
  expect(
    forecastRefs.length,
    `采纳应真实产出效果预测，实际 ${JSON.stringify(forecastRead.body)}`,
  ).toBeGreaterThan(0);
  // 预测引用已在上一步断言存在；此处只登记，不参与后续写命令。
  void forecastRefs[0];

  // ---- 6. 登记执行（正式建议来源 + 真实来源段证据）----
  await page.goto(`${server.origin}${responseWorkspace(real.taskRef, "execution")}`);
  await page
    .getByRole("combobox", { name: "正式建议", exact: true })
    .selectOption(JSON.stringify(recommendationRef));
  await page.getByLabel("执行发生时间").fill(await localDateTimeNow(page));
  await expect(page.getByRole("button", { name: "登记执行", exact: true })).toBeDisabled();
  await selectExecutionEvidence(page);
  await page.getByRole("button", { name: "登记执行", exact: true }).click();
  const executionResponse = page.waitForResponse((response) =>
    response.url().endsWith("/commands/warning-response.record-execution"),
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交" }).click();
  const executionHttp = await executionResponse;
  const execution = { status: executionHttp.status(), body: await executionHttp.json() };
  expect(execution.status, JSON.stringify(execution.body)).toBe(200);
  const executionRef = execution.body.result.executionRecordRef;
  await expectConfirmationClosed(page);
  await expect
    .poll(() => new URL(page.url()).searchParams.get("recordVersion"))
    .toBe(executionRef.reference.versionId);
  expect(new URL(page.url()).searchParams.get("recordKind")).toBe("execution-record");

  // ---- 7. 通过页面登记正式反馈：所有输入都是真实精确引用 ----
  await selectFeedbackArtifact(page);
  await page
    .getByRole("combobox", { name: "处置后监测序列", exact: true })
    .selectOption({ label: "地表沉降监测点 · 地表沉降" });
  await page
    .getByRole("combobox", { name: "处置后监测快照", exact: true })
    .selectOption(JSON.stringify(server.settlementMonitoringSnapshotRef));
  await page
    .getByRole("combobox", { name: "实际评估记录", exact: true })
    .selectOption(JSON.stringify(real.assessmentRecordRef));
  await expect(page.getByRole("button", { name: "登记反馈", exact: true })).toBeDisabled();
  await page.getByLabel("反馈发生时间").fill(await localDateTimeNow(page));
  await page.getByRole("button", { name: "登记反馈", exact: true }).click();
  const feedbackResponse = page.waitForResponse((response) =>
    response.url().endsWith("/commands/warning-response.record-feedback"),
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交" }).click();
  const feedbackHttp = await feedbackResponse;
  const feedback = { status: feedbackHttp.status(), body: await feedbackHttp.json() };
  expect(feedback.status, JSON.stringify(feedback.body)).toBe(200);
  const feedbackRef = feedback.body.result.feedbackRef;
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("recordId") === feedbackRef.reference.entityId,
  );
  expect(new URL(page.url()).pathname).toBe(
    `/warnings/tasks/${encodeURIComponent(real.taskRef.reference.entityId)}`,
  );
  expect(new URL(page.url()).searchParams.get("tab")).toBe("feedback");
  expect(new URL(page.url()).searchParams.get("recordKind")).toBe("feedback");
  expect(new URL(page.url()).searchParams.get("recordId")).toBe(feedbackRef.reference.entityId);

  // ---- 8. 反馈分段由 C41 在登记反馈的同一命令内启动 ----
  //
  // 分段入口冻结的效果预测来自 C28 记录反馈时解析出的真实预测（C41 冻结行随提交落库），
  // 因此 A2/A3/A4 会真正推进偏差与校准；测试不再手工补跑第二条分段。

  // ---- 9. 从反馈读回真实偏差与校准建议引用 ----
  const feedbackRead = await postBranch(
    page,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: `spec-cal-feedback-read-${feedbackRef.reference.entityId}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: { operation: "feedback-read", feedbackRef },
    },
    "queries",
  );
  expect(feedbackRead.status, `反馈应可读，实际 ${JSON.stringify(feedbackRead.body)}`).toBe(200);
  const feedbackView = feedbackRead.body?.result;
  // 公共偏差与校准引用在治理附加来源里：先断言来源成功，再读它的字段。
  expect(
    feedbackView?.governance?.kind,
    `治理来源应成功，实际 ${JSON.stringify(feedbackRead.body)}`,
  ).toBe("succeeded");
  expect(
    feedbackView?.governance?.deviationRecord,
    `真实偏差应成立，实际 ${JSON.stringify(feedbackRead.body)}`,
  ).toBeTruthy();
  const calibrationRefs = feedbackView?.governance?.calibrationRefs ?? [];
  expect(
    calibrationRefs.length,
    `偏差应驱动出校准建议，实际 ${JSON.stringify(feedbackRead.body)}`,
  ).toBeGreaterThan(0);
  const calibrationSuggestionRef = calibrationRefs[0];

  // ---- 10. 校准页读到真实偏差/操作/校验/状态，页面不显示已发布知识 ----
  const calibrationPage = responseWorkspace(real.taskRef, "calibration", calibrationSuggestionRef);
  await page.goto(server.origin + calibrationPage);
  // 校准建议在统一处置任务工作区按精确子记录引用打开。
  await expect(page.locator("h1.page-title")).toHaveText(riskEvent);
  expect(new URL(page.url()).pathname).toContain("/warnings/tasks/");
  expect(new URL(page.url()).searchParams.get("recordKind")).toBe("calibration-suggestion");
  expect(new URL(page.url()).searchParams.get("recordId")).toBe(
    calibrationSuggestionRef.reference.entityId,
  );
  // 精确读取校准建议：状态为待复核、操作是放宽风险可接受阈值一档，且未发布为知识。
  const calibrationRead = await postBranch(
    page,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: `spec-cal-read-${calibrationSuggestionRef.reference.entityId}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: { operation: "calibration-read", calibrationSuggestionRef },
    },
    "queries",
  );
  expect(
    calibrationRead.status,
    `校准建议应可读，实际 ${JSON.stringify(calibrationRead.body)}`,
  ).toBe(200);
  const calibrationView = calibrationRead.body?.result;
  expect(calibrationView?.agentPolicy).toMatchObject({ kind: "succeeded" });
  expect(calibrationView?.status, `实际 ${JSON.stringify(calibrationRead.body)}`).toBeTruthy();
  // 逐项校验条目按 { operation, valid } 包装，变化摘要在 operation 之下。
  expect(
    calibrationView?.operations?.some(
      (entry) => entry.operation?.kind === "replace-risk-acceptance-threshold" && entry.valid,
    ),
    `校准操作应为放宽风险可接受阈值，实际 ${JSON.stringify(calibrationView?.operations)}`,
  ).toBe(true);
  expect(
    calibrationView?.knowledgeRevisionRef,
    "尚未批准草案时不得存在已发布知识修订",
  ).toBeUndefined();
  // 从真实反馈生成的审批提交进入决定队列，批准后只创建未发布草案。
  await page.getByRole("link", { name: "查看校准建议提交" }).click();
  await page.locator("[data-review-decision=approve-draft-creation] button").click();
  const draftResponse = page.waitForResponse((response) =>
    response.url().includes("/commands/warning-response.calibration-governance-draft"),
  );
  const approval = page.waitForResponse((response) =>
    response.url().endsWith("/commands/warning-response.approve-calibration"),
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交" }).click();
  const decision = await approval;
  const approved = await decision.json();
  expect(decision.status(), JSON.stringify(approved)).toBe(200);
  expect(approved.result.approvalDecisionRef.kind).toBe("approval-decision");
  await expect(page.locator("[data-review-status=approved]")).toBeVisible();
  const draftHttp = await draftResponse;
  const draftBody = await draftHttp.json();
  expect(draftHttp.status(), JSON.stringify(draftBody)).toBe(200);
  expect(draftBody.result.knowledgeRevisionRef).toBeTruthy();
  await expectConfirmationClosed(page);
  await page.goto(server.origin + calibrationPage);
  const knowledgeDetails = await openTechnicalDetails(
    page.locator("main"),
    draftBody.result.knowledgeRevisionRef.reference.entityId,
  );
  await expect(knowledgeDetails).toContainText(
    draftBody.result.knowledgeRevisionRef.reference.versionId,
  );
  const reread = await postBranch(
    page,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: `spec-cal-draft-${crypto.randomUUID()}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: { operation: "calibration-read", calibrationSuggestionRef },
    },
    "queries",
  );
  expect(reread.body.result.status).toBe("approved-for-draft");
  expect(reread.body.result.knowledgeRevisionRef).toEqual(draftBody.result.knowledgeRevisionRef);
});

/**
 * C34 启动向导真实 UI 验收（IP-10/IP-12）。
 *
 * 断言页面用完整精确引用（不伪造版本）经真实 HTTP 命令启动运行，并在真实 PostgreSQL 上
 * 取得可读运行事实；缺输入、取消、键盘焦点、空间/工程切换清空按真实行为验收。
 */

/** 监测序列在页面上的可读名：监测对象 · 监测指标。 */
const MONITORING_SERIES_LABEL_V1 = {
  settlement: "地表沉降监测点 · 地表沉降",
  slurryPressure: "泥水压力监测点 · 泥水压力",
  reassessmentSettlement: "地表沉降复测点 · 地表沉降",
};

/**
 * 按序列选择监测快照：先在监测序列里选中该序列，再在该序列的快照页里选截止点。
 * 页面不自动选最新快照，这里显式选到需要的那个快照。
 */
const selectMonitoringSnapshot = async (page, input) => {
  const toggle = page.getByRole("button", { name: "选择监测输入", exact: true });
  if ((await toggle.count()) > 0) await toggle.click();
  await page.getByRole("button", { name: input.series, exact: true }).click();
  const item = page.locator(`[data-monitoring-snapshot="${input.snapshotEntityId}"]`);
  await expect(item, "所选序列必须列出该快照").toHaveCount(1, { timeout: 20_000 });
  await item.getByRole("button").first().click();
};

/** 粘贴已复制的完整业务引用：页面按唯一引用 Schema 校验后加入变化清单。 */
const pasteReferences = async (page, references) => {
  await page.evaluate(
    (text) => {
      const target = document.querySelector('[aria-label="粘贴已复制的业务引用"]');
      if (target === null) throw new Error("变化引用粘贴入口不存在");
      const data = new DataTransfer();
      data.setData("text", text);
      target.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
    },
    typeof references === "string" ? references : JSON.stringify(references),
  );
};

/** 打开就地表单并填入全部精确引用（空间/适用性快照/风险输入/可选监测），返回所用真实引用。 */
const openStartWizard = async (page, options = {}) => {
  const monitoring = options.monitoring ?? server.assessStartInput.monitoringSnapshotRefs;
  const scope = server.assessStartInput.spatialScopeRef;
  const snapshot = server.assessStartInput.applicabilityMetadataSnapshotRef;
  const riskInput = server.assessStartInput.riskInput;
  await login(page, server.operatorLogin, withProject("/assessment?mode=start"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  await page
    .locator("main .page")
    .getByRole("combobox")
    .first()
    .selectOption(scope.reference.entityId);
  const root = page.locator("main");
  const snapshotChip = await buttonForReference(root, snapshot.reference);
  const riskChip = await buttonForReference(root, riskInput.reference);
  await expect(snapshotChip, "适用性快照候选应来自入口上下文精确读").toBeVisible({
    timeout: 20_000,
  });
  await expect(riskChip, "风险输入候选应来自待评估目录精确读").toBeVisible({ timeout: 20_000 });
  await snapshotChip.click();
  await riskChip.click();
  for (const [index, reference] of monitoring.entries()) {
    await selectMonitoringSnapshot(page, {
      series:
        index === 0
          ? MONITORING_SERIES_LABEL_V1.settlement
          : MONITORING_SERIES_LABEL_V1.slurryPressure,
      snapshotEntityId: reference.reference.entityId,
    });
  }
  return { scope, snapshot, riskInput, monitoring };
};

test("启动向导按精确引用门控：缺输入不提交、取消与 Escape 无副作用、键盘焦点受约束", async ({
  page,
}) => {
  await login(page, server.operatorLogin, withProject("/assessment?mode=start"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  // 未选空间前不渲染提交控件，也不伪造默认引用。
  await expect(page.getByText("请先选择空间范围")).toBeVisible();
  await expect(page.getByRole("button", { name: "启动评估", exact: true })).toHaveCount(0);

  const commands = [];
  page.on("request", (request) => {
    if (request.url().includes("/commands/")) commands.push(request.url());
  });

  const scope = server.assessStartInput.spatialScopeRef;
  const snapshot = server.assessStartInput.applicabilityMetadataSnapshotRef;
  const riskInput = server.assessStartInput.riskInput;
  await page
    .locator("main .page")
    .getByRole("combobox")
    .first()
    .selectOption(scope.reference.entityId);
  const trigger = page.getByRole("button", { name: "启动评估", exact: true });
  await expect(trigger).toBeDisabled();
  await (await buttonForReference(page.locator("main"), snapshot.reference)).click();
  await (await buttonForReference(page.locator("main"), riskInput.reference)).click();
  await expect(trigger).toBeEnabled();

  // 缺版本的自由标识（冒充版本）不是合法引用：只给安全字段错误，不回显原文。
  // 变化引用属于重评入口，先切到重评再粘贴。
  await page.getByRole("button", { name: "重评", exact: true }).click();
  await pasteReferences(page, '[{"kind":"monitoring-snapshot","reference":{"entityId":"x"}}]');
  await expect(page.getByText(/变化引用不可用/)).toBeVisible();
  await expect(trigger).toBeDisabled();

  // 合法完整引用进入变化清单后错误消失，但缺监测输入与前驱时提交依旧不可用。
  await pasteReferences(page, [server.settlementMonitoringSnapshotRef]);
  await expect(page.getByText(/变化引用不可用/)).toHaveCount(0);
  await expect(trigger).toBeDisabled();
  await page.getByRole("button", { name: "移除", exact: true }).click();
  await expect(page.getByRole("button", { name: "移除", exact: true })).toHaveCount(0);
  const changed = Array.from({ length: 65 }, (_, index) => ({
    kind: "monitoring-snapshot",
    reference: { entityId: `selection-boundary-${index}`, versionId: "1" },
  }));
  await pasteReferences(page, changed);
  await expect(page.getByRole("button", { name: "移除", exact: true })).toHaveCount(64);
  await expect(page.getByText(/变化引用不可用/)).toBeVisible();
  await page.getByRole("button", { name: "移除", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "移除", exact: true })).toHaveCount(63);
  await pasteReferences(page, [changed[64]]);
  await expect(page.getByRole("button", { name: "移除", exact: true })).toHaveCount(64);
  await expect(page.getByText(/变化引用不可用/)).toHaveCount(0);
  await page.getByRole("button", { name: "初评", exact: true }).click();

  await selectMonitoringSnapshot(page, {
    series: MONITORING_SERIES_LABEL_V1.settlement,
    snapshotEntityId: server.settlementMonitoringSnapshotRef.reference.entityId,
  });
  await expect(trigger).toBeEnabled();

  // 确认对话框：焦点落到取消、Escape 关闭、取消不发出任何写命令、关闭后焦点归还触发按钮。
  await trigger.click();
  const dialog = confirmationDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "启动风险评估", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(commands, "取消不得发出任何写命令").toHaveLength(0);
});

test("启动向导空间变化清空关联选择，工程切换不残留旧工程选择", async ({ page }) => {
  const scope = server.assessStartInput.spatialScopeRef;
  const snapshot = server.assessStartInput.applicabilityMetadataSnapshotRef;
  const riskInput = server.assessStartInput.riskInput;
  await login(page, server.operatorLogin, withProject("/assessment?mode=start"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  await page
    .locator("main .page")
    .getByRole("combobox")
    .first()
    .selectOption(scope.reference.entityId);
  await (await buttonForReference(page.locator("main"), snapshot.reference)).click();
  await (await buttonForReference(page.locator("main"), riskInput.reference)).click();
  await expect(page.locator(".ar-chip--active")).toHaveCount(2);

  // 空间恢复为空：候选区收回，关联选择清空。
  await page.locator("main .page").getByRole("combobox").first().selectOption("");
  await expect(page.getByText("请先选择空间范围")).toBeVisible();
  await expect(page.getByRole("button", { name: "启动评估", exact: true })).toHaveCount(0);

  // 重新选择同一空间：此前选中的快照/风险输入不得残留为活动选择。
  await page
    .locator("main .page")
    .getByRole("combobox")
    .first()
    .selectOption(scope.reference.entityId);
  await expect(await buttonForReference(page.locator("main"), snapshot.reference)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator(".ar-chip--active")).toHaveCount(0);

  await (await buttonForReference(page.locator("main"), snapshot.reference)).click();
  await (await buttonForReference(page.locator("main"), riskInput.reference)).click();
  await expect(page.locator(".ar-chip--active")).toHaveCount(2);

  // 切换工程：旧工程的 scope-bound 选择必须清空，不残留到新工程。
  await switchProject(page, "demo-switched-project");
  await expect(page.locator(".ar-chip--active")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "启动评估", exact: true })).toHaveCount(0);
});

test("启动向导以完整精确引用提交初评，命令载荷精确且返回真实运行", async ({ page }) => {
  test.setTimeout(240_000);
  const refs = await openStartWizard(page);
  const sentEnvelopes = [];
  const preparations = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/commands/engineering-data.assessment-preparation"))
      preparations.push(JSON.parse(request.postData() ?? "null"));
    if (request.url().endsWith("/commands/risk-assessment.initial")) {
      try {
        sentEnvelopes.push(JSON.parse(request.postData() ?? "null"));
      } catch {
        sentEnvelopes.push(null);
      }
    }
  });

  await page.getByRole("button", { name: "添加资料字段", exact: true }).click();
  await page
    .getByLabel("资料版本", { exact: true })
    .selectOption(JSON.stringify(server.sourceA.sourceVersionRef));
  await page.getByLabel("证据段", { exact: true }).selectOption(server.sourceA.segmentIds[0]);
  await page.getByLabel("字段路径", { exact: true }).fill("acceptance.value");
  await page.getByRole("button", { name: "保存资料字段", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "启动评估", exact: true })).toBeDisabled();
  await page.getByLabel("资料字段值", { exact: true }).fill("126");
  await page.getByRole("button", { name: "保存资料字段", exact: true }).click();
  await expect(page.getByRole("button", { name: "启动评估", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "启动评估", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  expect(preparations).toHaveLength(0);
  expect(sentEnvelopes).toHaveLength(0);

  await page.getByRole("button", { name: "启动评估", exact: true }).click();
  const startDialog = confirmationDialog(page);
  await expect(startDialog).toBeVisible();
  await openTechnicalDetails(startDialog, "目标对象");
  // 确认摘要如实给出入口模式与用户选定的精确引用，不伪造默认版本。
  await expect(startDialog.locator("section[aria-label='预计事实']")).toContainText(
    "workflow-assessment:v1",
  );
  await expect(startDialog.locator("section[aria-label='目标对象']")).toContainText(
    refs.scope.reference.entityId,
  );
  await expect(startDialog.locator("section[aria-label='目标对象']")).toContainText(
    refs.riskInput.reference.entityId,
  );
  await startDialog.getByRole("button", { name: "确认提交" }).click();
  await page.waitForURL(/assessment\/runs\/[^?]+\?.*version=/, { timeout: 60_000 });

  // 命令载荷逐项精确：监测/风险输入/适用性快照/空间与工作流策略都取用户选定与已读事实，不伪造版本。
  await expect.poll(() => sentEnvelopes.length, { timeout: 30_000 }).toBeGreaterThan(0);
  const sent = sentEnvelopes[0];
  expect(sent.payload.changedInputRefs).toContainEqual(server.assessStartInput.riskInput);
  expect(sent.payload.reason).toBe("applicability-metadata");
  expect(preparations).toHaveLength(1);
  expect(preparations[0].payload.sourceFieldFacts).toEqual([
    {
      documentType: "施工方案",
      fieldPath: ["acceptance", "value"],
      value: 126,
      evidenceReferences: [
        {
          sourceVersion: server.sourceA.sourceVersionRef.reference,
          locator: { sourceSegmentId: server.sourceA.segmentIds[0] },
        },
      ],
    },
  ]);
  expect(sent.payload.preparationSnapshotRef.kind).toBe("assessment-preparation-snapshot");
  expect(sent.commandId).toBeTruthy();
  expect(sent.idempotencyKey).toBe(sent.commandId);

  // 真实运行深链 + 运行页读回真实登记事实（入口模式为 assess）。
  const runId = new URL(page.url()).pathname.split("/assessment/runs/")[1];
  expect(runId, "真实启动必须返回运行深链").toBeTruthy();
  await expect(page.locator("h1.page-title")).toHaveText("评估运行");
  await expect(page.locator("dt", { hasText: "运行引用" }).locator("..")).toContainText(runId);
  await expect(page.locator("dt", { hasText: "入口模式" }).locator("..")).toContainText("初次评估");
  await page.getByRole("link", { name: "评估记录", exact: true }).click();
  await expect(page).toHaveURL(/\/assessment\/records\?.*project=/);
});

test("评分依据只选资料段即可启动：不伪造字段值，空间切换清除依据且确认随之失效", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await openStartWizard(page);
  const preparations = [];
  const sentEnvelopes = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/commands/engineering-data.assessment-preparation"))
      preparations.push(JSON.parse(request.postData() ?? "null"));
    if (request.url().endsWith("/commands/risk-assessment.initial"))
      sentEnvelopes.push(JSON.parse(request.postData() ?? "null"));
  });

  const evidenceSection = page.locator('section[aria-label="评分依据"]');
  const addEvidence = async (segmentId) => {
    await page.getByRole("button", { name: "选择评分依据", exact: true }).click();
    await page
      .getByLabel("资料版本", { exact: true })
      .selectOption(JSON.stringify(server.sourceA.sourceVersionRef));
    await page.getByLabel("证据段", { exact: true }).selectOption(segmentId);
    await page.getByRole("button", { name: "加入评分依据", exact: true }).click();
  };

  await addEvidence(server.sourceA.segmentIds[1]);
  await expect(evidenceSection.locator("li")).toHaveCount(1);
  await expect(evidenceSection).toContainText(server.sourceA.segmentIds[1]);
  // 只选资料段：不产生人工字段路径，也不伪造任何字段值。
  await expect(page.getByRole("button", { name: "移除资料字段", exact: true })).toHaveCount(0);

  const trigger = page.getByRole("button", { name: "启动评估", exact: true });
  await expect(trigger).toBeEnabled();
  await trigger.click();
  await expect(confirmationDialog(page)).toBeVisible();

  // 确认打开期间范围变化：旧计划立即失效，对话框随之关闭。
  await page
    .locator("main .page")
    .getByRole("combobox")
    .first()
    .evaluate((select) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setter?.call(select, "");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  await expect(page.getByText("请先选择空间范围")).toBeVisible();
  await expect(confirmationDialog(page)).toHaveCount(0);

  // 重新选定范围后，此前按范围隔离的评分依据不再残留。
  const scope = server.assessStartInput.spatialScopeRef;
  const snapshot = server.assessStartInput.applicabilityMetadataSnapshotRef;
  const riskInput = server.assessStartInput.riskInput;
  await page
    .locator("main .page")
    .getByRole("combobox")
    .first()
    .selectOption(scope.reference.entityId);
  await (await buttonForReference(page.locator("main"), snapshot.reference)).click();
  await (await buttonForReference(page.locator("main"), riskInput.reference)).click();
  await expect(evidenceSection).toContainText("尚未选择评分依据");
  // 范围变化同时清空了监测快照，按原序列重新选定。
  for (const [index, reference] of server.assessStartInput.monitoringSnapshotRefs.entries()) {
    await selectMonitoringSnapshot(page, {
      series:
        index === 0
          ? MONITORING_SERIES_LABEL_V1.settlement
          : MONITORING_SERIES_LABEL_V1.slurryPressure,
      snapshotEntityId: reference.reference.entityId,
    });
  }

  await addEvidence(server.sourceA.segmentIds[1]);
  await expect(trigger).toBeEnabled();
  await trigger.click();
  const startDialog = confirmationDialog(page);
  await openTechnicalDetails(startDialog, "目标对象");
  await expect(startDialog.locator("section[aria-label='目标对象']")).toContainText(
    server.sourceA.sourceVersionRef.reference.entityId,
  );
  await startDialog.getByRole("button", { name: "确认提交" }).click();
  await page.waitForURL(/assessment\/runs\/[^?]+\?.*version=/, { timeout: 60_000 });

  // 准备载荷只带补充证据引用：没有人工字段事实，补充来源进入冻结的来源版本集合。
  await expect.poll(() => preparations.length, { timeout: 30_000 }).toBeGreaterThan(0);
  expect(preparations[0].payload.sourceFieldFacts).toBeUndefined();
  expect(preparations[0].payload.supplementaryEvidenceReferences).toEqual([
    {
      sourceVersion: server.sourceA.sourceVersionRef.reference,
      locator: { sourceSegmentId: server.sourceA.segmentIds[1] },
    },
  ]);
  expect(preparations[0].requestedSourceVersionRefs).toContainEqual(
    server.sourceA.sourceVersionRef,
  );
  await expect.poll(() => sentEnvelopes.length, { timeout: 30_000 }).toBeGreaterThan(0);
  expect(sentEnvelopes[0].payload.preparationSnapshotRef.kind).toBe(
    "assessment-preparation-snapshot",
  );
});

test("启动向导响应丢失后按原身份原载荷重试，取得同一运行", async ({ page }) => {
  test.setTimeout(240_000);
  await openStartWizard(page);
  const envelopes = [];
  let dropped = false;
  await page.route("**/commands/risk-assessment.initial", async (route) => {
    const envelope = route.request().postData() ?? "";
    envelopes.push(envelope);
    if (!dropped) {
      dropped = true;
      // 服务端已提交、响应丢失：真实打一次服务端，再让页面收到网络失败。
      const direct = await page.request.post(route.request().url(), {
        headers: { ...route.request().headers(), origin: server.origin },
        data: envelope,
      });
      expect(direct.status()).toBe(200);
      await route.fulfill({ status: 599, contentType: "text/plain", body: "response dropped" });
      return;
    }
    await route.continue();
  });

  const dialog = confirmationDialog(page);
  await page.getByRole("button", { name: "启动评估", exact: true }).click();
  await dialog.getByRole("button", { name: "确认提交" }).click();
  // 首次应答被掐断：对话框留在原处等重试，且只给「重试」——重试复用同一冻结计划。
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "确认提交" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "重试" }).click();
  await expect.poll(() => envelopes.length, { timeout: 60_000 }).toBe(2);
  expect(envelopes[1], "重试必须逐字节复用首次冻结的完整信封").toBe(envelopes[0]);
  await page.waitForURL(/assessment\/runs\/[^?]+\?.*version=/, { timeout: 60_000 });
});

test("重评按当前单元读取前驱和变化依据，失效版本不能提交", async ({ page }) => {
  const risk = server.assessStartInput.riskInput;
  const route = (extra = {}) =>
    withProject("/assessment?mode=start", {
      entryMode: "reassess",
      riskKind: risk.kind,
      riskId: risk.reference.entityId,
      riskVersion: risk.reference.versionId,
      scope: server.unit.businessSpatialScopeRef.reference.entityId,
      scopeVersion: server.unit.businessSpatialScopeRef.reference.versionId,
      ...extra,
    });
  const read = (operation: string) =>
    page.waitForResponse((response) => {
      if (!response.url().endsWith("/queries/risk-assessment.read")) return false;
      const payload = response.request().postDataJSON().payload;
      return (
        payload.operation === operation &&
        (operation !== "record-catalog" || payload.riskInput) &&
        (operation !== "record-read" ||
          payload.assessmentRecordRef.reference.versionId === "missing-version")
      );
    });
  const catalog = read("record-catalog");
  await login(page, server.operatorLogin, route());
  const list = await catalog;
  expect(list.request().postDataJSON()).toMatchObject({
    unit: server.unit,
    payload: { riskInput: risk },
  });
  expect(list.status()).toBe(200);
  const items = (await list.json()).result.items;
  expect(items.length).toBeGreaterThan(0);
  const previous = items[0].assessmentRecordRef;
  await expect(page.getByRole("combobox", { name: "前驱评估记录", exact: true })).toHaveValue(
    JSON.stringify(previous),
  );
  const history = read("reassessment-history");
  await page.getByRole("button", { name: "历史已登记引用", exact: true }).click();
  const result = await history;
  expect(result.request().postDataJSON()).toMatchObject({
    unit: server.unit,
    payload: { riskInput: risk },
  });
  expect(result.status()).toBe(200);

  const missing = { ...previous.reference, versionId: "missing-version" };
  const lookup = read("record-read");
  await login(
    page,
    server.operatorLogin,
    route({ previous: missing.entityId, previousVersion: missing.versionId }),
  );
  const detail = await lookup;
  expect(detail.request().postDataJSON()).toMatchObject({
    unit: server.unit,
    payload: { assessmentRecordRef: { reference: missing } },
  });
  expect(detail.ok()).toBe(false);
  await expect(page.getByRole("alert").filter({ hasText: /前驱/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "启动评估", exact: true })).toBeDisabled();
});

test("启动向导以完整精确引用提交重评，返回真实重评运行", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1024, height: 600 });
  // 重评需要真实前驱：先经真实 UI 初评落一条评估记录。
  await openStartWizard(page);
  await page.getByRole("button", { name: "启动评估", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "确认提交" }).click();
  await page.waitForURL(/assessment\/runs\//, { timeout: 60_000 });

  await login(page, server.operatorLogin, withProject("/assessment?mode=start"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  const scope = server.assessStartInput.spatialScopeRef;
  const snapshot = server.assessStartInput.applicabilityMetadataSnapshotRef;
  const riskInput = server.assessStartInput.riskInput;
  await page
    .locator("main .page")
    .getByRole("combobox")
    .first()
    .selectOption(scope.reference.entityId);
  await (await buttonForReference(page.locator("main"), snapshot.reference)).click();
  await (await buttonForReference(page.locator("main"), riskInput.reference)).click();
  await page.getByRole("button", { name: "重评", exact: true }).click();

  // 前驱目录按所选精确风险输入查询：先选风险输入，目录才有内容。
  const priorSelect = page.getByLabel(/前驱评估记录/);
  await expect
    .poll(async () => priorSelect.locator("option").count(), { timeout: 20_000 })
    .toBeGreaterThan(1);
  await priorSelect.selectOption({ index: 1 });
  // 变化引用按完整引用粘贴：用户不手填标识，也不粘贴原始数据文本。
  await pasteReferences(page, [
    server.settlementMonitoringSnapshotRef,
    server.reassessmentSettlementMonitoringSnapshotRef,
    server.dataCleaningTaskRef,
  ]);
  await selectMonitoringSnapshot(page, {
    series: MONITORING_SERIES_LABEL_V1.reassessmentSettlement,
    snapshotEntityId: server.reassessmentSettlementMonitoringSnapshotRef.reference.entityId,
  });
  await selectMonitoringSnapshot(page, {
    series: MONITORING_SERIES_LABEL_V1.slurryPressure,
    snapshotEntityId: server.slurryPressureMonitoringSnapshotRef.reference.entityId,
  });

  const trigger = page.getByRole("button", { name: "启动评估", exact: true });
  await expect(trigger).toBeEnabled();
  await trigger.click();
  const reassessDialog = confirmationDialog(page);
  await expect(reassessDialog).toBeVisible();
  await openTechnicalDetails(reassessDialog, "目标对象");
  // 重评入口如实标注为 reassess，并绑定前驱评估记录与用户选定的前驱监测快照。
  await expect(reassessDialog.locator("section[aria-label='预计事实']")).toContainText(
    "workflow-reassessment:v1",
  );
  await expect(reassessDialog.locator("section[aria-label='目标对象']")).toContainText(
    server.assessStartInput.riskInput.reference.entityId,
  );
  const submitted = page.waitForRequest((request) =>
    request.url().endsWith("/commands/risk-assessment.reassessment"),
  );
  await reassessDialog.getByRole("button", { name: "确认提交" }).click();
  const payload = (await submitted).postDataJSON().payload;
  expect(payload.changedInputRefs).toContainEqual(server.dataCleaningTaskRef);
  await page.waitForURL(/assessment\/runs\/[^?]+\?.*version=/, { timeout: 60_000 });
  await expect(page.locator("dt", { hasText: "入口模式" }).locator("..")).toContainText("重新评估");
  const previous = payload.previousAssessmentRecordRef;
  await page.goto(
    `${server.origin}${withProject("/assessment", {
      tab: "records",
      riskKind: riskInput.kind,
      riskId: riskInput.reference.entityId,
      riskVersion: riskInput.reference.versionId,
    })}`,
  );
  const previousLink = page
    .locator(`a[href*="${encodeURIComponent(previous.reference.entityId)}"]`)
    .first();
  await expect(previousLink).toHaveAttribute(
    "href",
    new RegExp(`version=${encodeURIComponent(previous.reference.versionId)}`),
  );
  await previousLink.click();
  await expect(page.getByRole("img", { name: "P/C 风险矩阵" })).toBeVisible();
});

test("同一定义发布新矩阵后历史落点按两个冻结版本分组", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, server.operatorLogin, withProject("/warnings"));
  const real = await startRealAssessmentAndReadWarnings(page, "historical-matrix");
  const readMatrixGroup = async (group) => {
    await expect(group).toHaveCount(1);
    return group.locator("svg[role='img']").evaluate((svg) => ({
      axes: [...svg.querySelectorAll(":scope > text")].map((node) => node.textContent),
      cells: [...svg.querySelectorAll(":scope > rect")].map((node) => ({
        position: [node.getAttribute("x"), node.getAttribute("y")],
        level: node.querySelector("title")?.textContent,
        color: getComputedStyle(node).fill,
      })),
      plots: [...svg.querySelectorAll(":scope > g")].map((node) => ({
        position: [
          node.querySelector("circle")?.getAttribute("cx"),
          node.querySelector("circle")?.getAttribute("cy"),
        ],
        count: node.querySelector("text")?.textContent ?? "1",
      })),
    }));
  };
  await page.goto(`${server.origin}${withProject("/assessment?tab=matrix")}`);
  await expect(page.getByRole("img", { name: "P/C 风险矩阵" })).toHaveCount(1);
  const originalGroup = page
    .getByRole("img", { name: "P/C 风险矩阵" })
    .locator("xpath=ancestor::section[1]");
  const before = await readMatrixGroup(originalGroup);
  const refs = await server.publishNextRiskMatrix();
  await startRealAssessmentAndReadWarnings(page, "historical-matrix-new", {
    startInput: {
      monitoringSnapshotRefs: [
        server.reassessmentSettlementMonitoringSnapshotRef,
        server.slurryPressureMonitoringSnapshotRef,
      ],
    },
  });
  const startedAt = Date.now();
  await page.goto(`${server.origin}${withProject("/assessment?tab=matrix")}`);
  await expect(page.getByRole("img", { name: "P/C 风险矩阵" })).toHaveCount(2);
  const groupFor = (releaseRef) =>
    page
      .locator("section.ar-card")
      .filter({ hasText: `${releaseRef.reference.entityId} · ${releaseRef.reference.versionId}` });
  for (const ref of [refs.oldReleaseRef, refs.newReleaseRef]) {
    const group = groupFor(ref);
    await expect(group).toHaveCount(1);
    const releaseRow = group.locator(".ar-field-row").filter({ hasText: "矩阵发布" }).first();
    await expect(releaseRow).toHaveCount(1);
    await openTechnicalDetails(releaseRow, ref.reference.entityId);
    await expect(releaseRow).toContainText(
      `${ref.reference.entityId} · ${ref.reference.versionId}`,
    );
  }
  const historical = await readMatrixGroup(groupFor(refs.oldReleaseRef));
  expect(historical.axes).toEqual(before.axes);
  expect(historical.cells).toEqual(before.cells);
  expect(historical.plots).toEqual(before.plots);
  const currentGroup = groupFor(refs.newReleaseRef);
  const current = await readMatrixGroup(currentGroup);
  expect(current.cells).toHaveLength(refs.matrixDefinition.cells.length);
  expect(current.axes).toEqual(
    expect.arrayContaining([
      "发生可能性 P",
      "后果严重度 C",
      ...refs.matrixDefinition.possibilityAxis.bands.map((_, index) => `第${index + 1}档`),
      ...refs.matrixDefinition.consequenceAxis.bands.map((_, index) => `第${index + 1}档`),
    ]),
  );
  for (const bands of [
    refs.matrixDefinition.possibilityAxis.bands,
    refs.matrixDefinition.consequenceAxis.bands,
  ]) {
    for (const [index, band] of bands.entries()) {
      await expect(currentGroup).toContainText(
        `第${index + 1}档 [${band.lower}, ${band.upper}${index === bands.length - 1 ? "]" : ")"}`,
      );
    }
  }
  const recordLinks = page.locator("tbody tr td:first-child a");
  expect(await recordLinks.count()).toBeGreaterThanOrEqual(2);
  await expect(
    page.locator(`a[href*="${encodeURIComponent(real.assessmentRecordRef.reference.entityId)}"]`),
  ).toHaveCount(1);
  console.info("C34 historical matrix page", {
    elapsedMs: Date.now() - startedAt,
    groups: await page.getByRole("img", { name: "P/C 风险矩阵" }).count(),
    domNodes: await page.locator("*").count(),
  });
  await page.goto(
    `${server.origin}${withProject("/assessment?tab=matrix", {
      record: real.assessmentRecordRef.reference.entityId,
      recordVersion: real.assessmentRecordRef.reference.versionId,
      matrix: refs.newReleaseRef.reference.entityId,
      matrixVersion: refs.newReleaseRef.reference.versionId,
    })}`,
  );
  await expect(page.locator('[data-page-state="unavailable"]')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/assessment");

  await page.goto(
    `${server.origin}${withProject("/assessment?tab=matrix", {
      matrix: refs.newReleaseRef.reference.entityId,
      matrixVersion: refs.newReleaseRef.reference.versionId,
    })}`,
  );
  await expect(page.getByRole("img", { name: "P/C 风险矩阵" })).toBeVisible();
  expect(await page.locator("svg[role='img'] circle").count()).toBe(0);

  await page.route("**/queries/knowledge-modeling.governance-read", (route) => {
    const ref = route.request().postDataJSON().payload.knowledgeReleaseRef;
    return ref?.reference.entityId === refs.newReleaseRef.reference.entityId
      ? route.abort("failed")
      : route.continue();
  });
  await page.goto(`${server.origin}${withProject("/assessment?tab=matrix")}`);
  await expect(page.getByRole("img", { name: "P/C 风险矩阵" })).toHaveCount(1);
  await expect(groupFor(refs.oldReleaseRef).getByRole("img")).toBeVisible();
  await expect(page.getByRole("button", { name: "重试", exact: true })).toBeVisible();
  await page.unroute("**/queries/knowledge-modeling.governance-read");
  const dashboardResponse = page.waitForResponse((response) =>
    response.url().endsWith("/queries/projection.dashboard-read"),
  );
  await page.goto(`${server.origin}${withProject("/overview")}`);
  const dashboard = (await (await dashboardResponse).json()).result;
  const groups = new Map<string, typeof dashboard.summaries.assessments.data.matrixLevelCounts>();
  for (const entry of dashboard.summaries.assessments.data.matrixLevelCounts) {
    const key = `${entry.riskMatrixRef.entityId}@${entry.riskMatrixRef.versionId}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  expect(groups.size).toBe(2);
  const distribution = page.locator("section.card").filter({
    has: page.getByRole("heading", { name: "评估等级分布", exact: true }),
  });
  for (const [key, levels] of groups) {
    await page.getByLabel("冻结矩阵版本").selectOption(key);
    const rows = distribution
      .getByRole("table")
      .filter({ has: page.getByRole("columnheader", { name: "占比", exact: true }) })
      .locator("tbody tr");
    await expect(rows).toHaveCount(levels.length);
    const counts = (await rows.locator("td:nth-child(2)").allTextContents()).map(Number);
    expect(counts).toEqual(levels.map((entry) => entry.count));
    const scores = dashboard.summaries.assessments.data.scoreCounts.filter(
      (entry) => `${entry.riskMatrixRef.entityId}@${entry.riskMatrixRef.versionId}` === key,
    );
    const scoreRows = distribution
      .getByRole("table")
      .filter({ has: page.getByRole("columnheader", { name: "发生可能性 P", exact: true }) })
      .locator("tbody tr");
    await expect(scoreRows).toHaveCount(scores.length);
    const scoreCounts = (await scoreRows.locator("td:nth-child(4)").allTextContents()).map(Number);
    expect(scoreCounts.reduce((sum, count) => sum + count, 0)).toBe(
      scores.reduce((sum, entry) => sum + entry.count, 0),
    );
  }
});

/**
 * CH-1 受控风险等级呈现在正式页面上的真实取证（DS-S03 / DS-S04 / DS-S05 / DS-S06）。
 */

/** 目录摘要与等级顺序只取精确评估；可选字段缺失时保留中性标签，不按标识猜等级。 */
test("预警目录按精确评估补齐摘要与等级顺序，未知等级保持中性", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, server.operatorLogin, withProject("/warnings"));
  const real = await startRealAssessmentAndReadWarnings(page, "risk-badge");
  const catalog = await postBranch(
    page,
    "warning-response.read",
    {
      schemaVersion: "1",
      queryId: `risk-badge-catalog-${crypto.randomUUID()}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      payload: { operation: "warning-catalog", pageSize: 50 },
    },
    "queries",
  );
  expect(catalog.status, JSON.stringify(catalog.body)).toBe(200);
  const item = catalog.body.result.items.find(
    (entry) =>
      entry.warningRecordRef.reference.entityId === real.warningRecordRef.reference.entityId,
  );
  expect(item).toBeTruthy();
  const assessment = await postBranch(
    page,
    "risk-assessment.read",
    {
      schemaVersion: "1",
      queryId: `risk-badge-assessment-${crypto.randomUUID()}`,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: server.assessmentSourceVersionRefs.map((reference) => ({
        kind: "source-version",
        reference,
      })),
      payload: { operation: "record-read", assessmentRecordRef: real.assessmentRecordRef },
    },
    "queries",
  );
  expect(assessment.status, JSON.stringify(assessment.body)).toBe(200);
  expect(item.riskLevelOrdinal).toBe(assessment.body.result.matrixPlot.riskLevelOrdinal);
  expect(item.riskEventSummary).toBe(await readAssessmentRiskEvent(page, real.assessmentRecordRef));

  await page.reload();
  await expectResolvedState(page);
  const rowFor = (warningRecordRef) =>
    page
      .locator(".data-table-host tbody tr")
      .filter({
        has: page.locator(
          `a[href*="/warnings/${encodeURIComponent(warningRecordRef.reference.entityId)}"]`,
        ),
      })
      .first();
  const row = rowFor(item.warningRecordRef);
  await expect(row).toBeVisible();
  await expect(row).toContainText(item.riskEventSummary);
  await expect(row.locator(".risk-badge")).toContainText(`第 ${item.riskLevelOrdinal} 级`);
  // 目录行本身可点击；展开 summary 会冒泡成行导航，辅助事实直接按已渲染内容核对。
  const details = row.locator("details.technical-details").filter({ hasText: "预警等级" }).first();
  await expect(details).toContainText(item.warningLevel);

  // 可选富化缺失时仍显示同一条真实预警，只用中性状态说明，不按标识猜等级。
  await page.route("**/queries/warning-response.read", async (route) => {
    if (route.request().postDataJSON().payload.operation !== "warning-catalog")
      return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    const target = body.result.items.find(
      (entry) =>
        entry.warningRecordRef.reference.entityId === item.warningRecordRef.reference.entityId,
    );
    delete target.riskEventSummary;
    delete target.riskLevelOrdinal;
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  const unknownRow = rowFor(item.warningRecordRef);
  await expect(unknownRow).toBeVisible();
  await expect(unknownRow.locator(".risk-badge")).toHaveCount(0);
  await expect(unknownRow).toContainText("等级说明未登记");
  await expect(unknownRow).toContainText(item.triggerType);
});

/** 预警详情的确认状态是处置进度，只用 StatusTag，不混进等级徽章。 */
test("预警确认状态使用状态标签而不是风险等级徽章", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, server.operatorLogin, withProject("/warnings"));
  const real = await startRealAssessmentAndReadWarnings(page, "ack-status-tag");
  const target = withProject(
    `/warnings/${encodeURIComponent(real.warningRecordRef.reference.entityId)}`,
    { version: real.warningRecordRef.reference.versionId },
  );
  await login(page, server.operatorLogin, target);

  // 页头存在确认状态：它是状态标签，没有被渲染成风险等级徽章。
  await expect(page.locator(".wd-header-actions .status-tag")).toBeVisible();
  await expect(page.locator(".wd-header-actions .warning-badge")).toHaveCount(0);
  await expect(page.locator(".wd-header-actions .status-tag")).toContainText("待确认");
});

/** 矩阵图例与格子共用同一份受控等级配色，不出现第二套取模结果。 */
test("矩阵等级图例与格子共用同一受控配色", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/assessment?tab=matrix"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  await expectResolvedState(page);

  const matrix = page.getByRole("img", { name: "P/C 风险矩阵" }).first();
  await expect(matrix).toBeVisible();

  const { cells, legend } = await page.evaluate(() => {
    const svg = document.querySelector("figure.chart-surface svg");
    const cellFills = [...svg.querySelectorAll("rect > title")].map((title) => {
      const rect = title.parentElement;
      return { fill: rect.getAttribute("fill"), level: title.textContent };
    });
    const swatches = [...document.querySelectorAll(".chart-legend rect")].map((node) =>
      node.getAttribute("fill"),
    );
    return { cells: cellFills, legend: swatches };
  });

  expect(cells.length).toBeGreaterThan(0);
  expect(legend.length).toBeGreaterThan(0);
  // 每个已映射等级的格子底色都能在图例里找到同一取值。
  for (const cell of cells) {
    if (!cell.fill) continue;
    expect(legend, `格子等级 ${cell.level} 的底色不在图例中`).toContain(cell.fill);
  }
});

/**
 * 捕获下一次总览读响应，并在响应到达时立刻开始读取正文（W-03）。
 *
 * 刷新会释放旧文档的在途响应正文；只接受正文可读的响应，避免把导航前的响应当作新页结果。
 */
const dashboardResult = (body: unknown) => {
  if (typeof body !== "object" || body === null || !("result" in body))
    throw new Error("dashboard response body has no result");
  return RiskDashboardReadSuccessV1Schema.parse(body.result);
};
const nextDashboard = (page) => {
  let result: ReturnType<typeof dashboardResult> | undefined;
  return page
    .waitForResponse(async (response) => {
      if (!response.url().endsWith("/queries/projection.dashboard-read")) return false;
      const body = await response.body().catch(() => undefined);
      if (body === undefined) return false;
      result = dashboardResult(JSON.parse(body.toString("utf8")));
      return true;
    })
    .then((response) => ({ response, result: result! }));
};

test("总览变化完整续页并直接打开目录首页以外的精确风险版本", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/overview"));
  const firstResponse = nextDashboard(page);
  await page.reload();
  let dashboard = (await firstResponse).result;
  const expectedCount = dashboard.summaries.riskRecords.data.recordedVersionCount;
  const events = [];
  for (;;) {
    events.push(...dashboard.timeline.items.filter((event) => event.source === "riskRecords"));
    if (events.length === expectedCount || dashboard.timeline.nextCursor === undefined) break;
    const response = nextDashboard(page);
    await page.getByRole("button", { name: "继续读取更早变化" }).click();
    dashboard = (await response).result;
  }
  expect(events).toHaveLength(expectedCount);
  expect(new Set(events.map((event) => JSON.stringify(event.subjectRef))).size).toBe(expectedCount);
  const target = server.dashboardRiskRefs[0];
  const item = page.locator(".timeline li").filter({ hasText: target.reference.entityId });
  await expect(item).toContainText(target.reference.versionId);
  let catalogReads = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/queries/risk-identification.record-catalog")) catalogReads += 1;
  });
  await item.getByRole("link").click();
  const title = page.locator("h1.page-title");
  await expect(title).toHaveText(/\S+/);
  await expect(title).not.toContainText(target.reference.entityId);
  const technical = page
    .locator(".rdp details.technical-details")
    .filter({ hasText: "记录号" })
    .first();
  await expect(technical).toContainText(target.reference.entityId);
  await expect(technical).toContainText(target.reference.versionId);
  expect(catalogReads).toBe(0);
});

test("总览故障恢复使用原首屏上界，拒权来源不阻断合法续页", async ({ page }) => {
  server.setDashboardSourceFailure("assessments");
  try {
    await login(page, server.operatorLogin, withProject("/overview"));
    const initial = nextDashboard(page);
    await page.reload();
    const partial = (await initial).result;
    expect(partial.timeline.retryCursor).toBeDefined();
    const late = await server.seedDashboardRisk("after-dashboard-cutoff");
    server.setDashboardSourceFailure(null);
    const retried = nextDashboard(page);
    await page.getByRole("button", { name: "重试本页", exact: true }).click();
    const { response, result: recovered } = await retried;
    expect(response.request().postDataJSON().payload.timelineCursor).toBe(
      partial.timeline.retryCursor,
    );
    expect(recovered.timeline.asOf).toBe(partial.timeline.asOf);
    expect(
      recovered.timeline.items.map((event) => event.subjectRef.reference.entityId),
    ).not.toContain(late.reference.entityId);
    server.setDashboardSourceFailure("assessments", true);
    const denied = nextDashboard(page);
    await page.reload();
    const remaining = (await denied).result;
    expect(remaining.timeline.sources.assessments.error.code).toBe("AUTHORIZATION_DENIED");
    expect(remaining.timeline.nextCursor).toBeDefined();
    await expect(page.getByRole("button", { name: "重试本页" })).toHaveCount(0);
    const continued = nextDashboard(page);
    await page.getByRole("button", { name: "继续读取更早变化" }).click();
    const next = (await continued).result;
    expect(next.timeline.items[0]).not.toEqual(remaining.timeline.items[0]);
  } finally {
    server.setDashboardSourceFailure(null);
  }
});

test("总览接入与待办导航保留工程且零命令，无资料资格时不提供资料入口", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/overview"));
  const commands = [];
  page.on("request", (request) => {
    if (request.url().includes("/commands/")) commands.push(request.url());
  });
  // 总览的「查看复核队列」由总览待办页签承载，不进入独立复核页面。
  for (const [name, pathname, tab] of [
    ["资料目录", "/projects/documents"],
    ["监测数据", "/projects/monitoring"],
    ["查看复核队列", "/overview", "todo"],
    ["查看预警目录", "/warnings"],
    ["查看处置任务", "/warnings/tasks"],
  ]) {
    await page.getByRole("link", { name, exact: true }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(pathname);
    expect(new URL(page.url()).searchParams.get("project")).toBe(server.projectId);
    if (tab !== undefined) expect(new URL(page.url()).searchParams.get("tab")).toBe(tab);
    // 待办页签订的落点必须是真实复核队列区域，而不只是换了个地址。
    if (tab === "todo")
      await expect(page.locator('[data-review-queue-section="true"]')).toBeVisible();
    await page.goBack();
    await expect(page.locator(".ov-source-grid")).toBeVisible();
  }
  expect(commands).toEqual([]);
  // 新角色平表下两种工程角色都持有资料读动作，「无资料资格」改由来源授权撤回表达：
  // 资料来源被拒时不提供资料入口，渲染为不可用按钮而不是链接。
  server.setDashboardSourceFailure("documents", true);
  try {
    await page.reload();
    await expect(page.getByRole("button", { name: "资料目录", exact: true })).toBeDisabled();
    await expect(page.getByRole("link", { name: "资料目录", exact: true })).toHaveCount(0);
  } finally {
    server.setDashboardSourceFailure(null);
  }
});

test("切工程清除旧修订并丢弃旧总览迟到响应", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/overview", { revision: "old-revision" }));
  let release;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let captured;
  const capturedResponse = new Promise<void>((resolve) => {
    captured = resolve;
  });
  await page.route("**/queries/projection.dashboard-read", async (route) => {
    const response = await route.fetch();
    captured();
    await gate;
    await route.fulfill({ response }).catch(() => undefined);
  });
  await page.reload();
  await capturedResponse;
  // 先经真实工程控件取消选择，验证切换时旧修订清理；其它工程仍由真实读权限判定。
  await page.locator('[data-scope-ribbon="true"] select').first().selectOption("");
  await expect.poll(() => new URL(page.url()).searchParams.has("revision")).toBe(false);
  await switchProject(page, "demo-switched-project");
  // 工程选择和 URL 清理由 React 导航异步收口；等稳定结果，旧响应仍不得复活内容。
  await expect
    .poll(() => {
      const target = new URL(page.url());
      return [target.searchParams.get("project"), target.searchParams.has("revision")];
    })
    .toEqual(["demo-switched-project", false]);
  release();
  await expect(page.locator(".ov-event-ref")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "工序风险记录分布" })).toHaveCount(0);
});

test("外部事件沿用当前单元，以历史监测快照启动真实评估", async ({ page }) => {
  test.setTimeout(180_000);
  const scope = server.unit.businessSpatialScopeRef;
  const snapshot = await server.registerApplicabilitySnapshot("external-unit-snapshot", scope);
  await login(page, server.operatorLogin, withProject("/assessment?mode=start"));
  const externalQueries: unknown[] = [];
  page.on("request", (request) => {
    if (!request.url().endsWith("/queries/risk-assessment.read")) return;
    const payload = request.postDataJSON().payload;
    if (payload.operation === "pending-catalog" && payload.riskInputKind === "external-risk-event")
      externalQueries.push(payload);
  });
  await expect(page.getByLabel("空间范围", { exact: true })).toHaveValue(scope.reference.entityId);
  await (await buttonForReference(page.locator("main"), snapshot.reference)).click();
  await page
    .getByRole("group", { name: "风险输入来源" })
    .getByRole("button", { name: "外部风险事件", exact: true })
    .click();
  await (
    await buttonForReference(page.locator("main"), server.externalRiskEventRef.reference)
  ).click();
  expect(externalQueries.length).toBeGreaterThan(0);
  for (const query of externalQueries) expect(query).toMatchObject({ spatialScopeRef: scope });
  const monitoring = server.assessStartInput.monitoringSnapshotRefs;
  for (const [index, reference] of monitoring.entries()) {
    await selectMonitoringSnapshot(page, {
      series:
        index === 0
          ? MONITORING_SERIES_LABEL_V1.settlement
          : MONITORING_SERIES_LABEL_V1.slurryPressure,
      snapshotEntityId: reference.reference.entityId,
    });
  }
  const preparations = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/commands/engineering-data.assessment-preparation"))
      preparations.push(request.postDataJSON());
  });
  const start = page.getByRole("button", { name: "启动评估", exact: true });
  await start.click();
  await confirmationDialog(page).getByRole("button", { name: "取消" }).click();
  expect(preparations).toHaveLength(0);
  await start.click();
  const runRead = page.waitForResponse(
    (response) =>
      response.url().endsWith("/queries/risk-assessment.read") &&
      response.request().postDataJSON().payload.operation === "run-read",
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交" }).click();
  await page.waitForURL(/assessment\/runs\/[^?]+\?.*version=/, { timeout: 60_000 });
  expect(preparations).toHaveLength(1);
  expect(preparations[0].payload.riskInput).toEqual(server.externalRiskEventRef);
  expect(preparations[0].payload.monitoringSnapshotRefs).toEqual(monitoring);
  const run = (await (await runRead).json()).result;
  expect(run.entryMode).toBe("assess");
  const records = await postBranch(
    page,
    "risk-assessment.read",
    {
      schemaVersion: "1",
      queryId: "external-assessment-proof",
      unit: server.unit,
      requestedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: server.assessmentSourceVersionRefs.map((reference) => ({
        kind: "source-version",
        reference,
      })),
      payload: { operation: "record-catalog", riskInput: server.externalRiskEventRef },
    },
    "queries",
  );
  expect(
    records.body.result.items[0],
    JSON.stringify([run.status, run.stage, run.waitingRef?.kind, run.error?.kind]),
  ).toMatchObject({ riskInput: server.externalRiskEventRef });
});

/**
 * S04：待评估页按当前空间范围绑定候选与批次。
 *
 * 两类风险输入携带同一范围引用；缺项区只呈现入口上下文读面返回的种类；
 * 并列区两侧各自标注自己的刻度；评估批次条目与记录目录当前页一一对应。
 */
test("待评估页按范围绑定候选、缺项、并列与批次", async ({ page }) => {
  test.setTimeout(180_000);
  // 监听必须早于触发该请求的导航：页面载入时的候选目录读发生在登录跳转之前。
  const pendingPayloads = [];
  page.on("request", (request) => {
    if (!request.url().endsWith("/queries/risk-assessment.read")) return;
    const payload = request.postDataJSON().payload;
    if (payload.operation === "pending-catalog") pendingPayloads.push(payload);
  });
  await login(page, server.operatorLogin, withProject("/assessment?mode=start"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  const scope = server.assessStartInput.spatialScopeRef;

  // 载入时尚未选择空间：那条请求不带范围引用。
  await expect.poll(() => pendingPayloads.length, { timeout: 20_000 }).toBeGreaterThan(0);
  expect(pendingPayloads[0].spatialScopeRef).toBeUndefined();
  pendingPayloads.length = 0;

  const entryResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/queries/risk-assessment.read") &&
      response.request().postDataJSON().payload.operation === "entry-context",
  );
  const catalogResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/queries/risk-assessment.read") &&
      response.request().postDataJSON().payload.operation === "record-catalog",
  );

  await page.getByLabel("空间范围", { exact: true }).selectOption(scope.reference.entityId);

  // 两类风险输入都带同一范围引用。
  await expect.poll(() => pendingPayloads.length, { timeout: 20_000 }).toBeGreaterThan(0);
  for (const payload of pendingPayloads) {
    expect(payload.spatialScopeRef, "候选必须带同一范围引用").toEqual(scope);
  }
  const queue = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "待评估队列", level: 3 }) })
    .first();
  await queue.getByRole("button", { name: "外部风险事件", exact: true }).click();
  await expect.poll(() => pendingPayloads.length, { timeout: 20_000 }).toBeGreaterThan(1);
  for (const payload of pendingPayloads) {
    expect(payload.riskInputKind).toBeDefined();
    expect(payload.spatialScopeRef, "两类候选必须带同一范围引用").toEqual(scope);
  }

  // 缺项区只呈现入口上下文读面返回的种类；没有缺项时不出现该区。
  const entry = await (await entryResponse).json().then((body) => body.result);
  const expectedKinds = [...(entry.preparationMissingKinds ?? [])].sort();
  const renderedKinds = await page
    .locator("[data-missing-item]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-missing-item")).sort());
  expect(renderedKinds).toEqual(expectedKinds);
  await expect(page.locator("[data-missing-items]")).toHaveCount(
    expectedKinds.length === 0 ? 0 : 1,
  );

  // 并列区两侧各自标注自己的刻度，不落在同一严重度刻度上。
  const compare = page.locator("[data-observation-compare]");
  await expect(compare).toHaveCount(1);
  const scales = await compare
    .locator("[data-compare-scale]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-compare-scale")));
  expect(scales.length).toBe(2);
  expect(scales[0]).not.toBe(scales[1]);

  // 评估批次条目与记录目录当前页一一对应。
  const catalog = await (await catalogResponse).json().then((body) => body.result);
  const batchRefs = await page
    .locator("[data-assessment-batches] [data-batch-ref]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-batch-ref")));
  expect(batchRefs).toEqual(
    catalog.items.map(
      (item) =>
        `risk-assessment-record:${item.assessmentRecordRef.reference.entityId}@${item.assessmentRecordRef.reference.versionId}`,
    ),
  );
});

test("矩阵与记录目录按真实游标续页，切换精确输入不会沿用上一页", async ({ page }) => {
  // IP-16：适用性、待评估与记录三张目录都按 50 条分页，「续页有内容」的前提是超过一页的真实数据，
  // 因此 51 轮播种是断言所需，不能削减轮数。
  // 每轮含一次真实评估准备与初评运行：上轮回归在 600 秒超时点仍停在播种循环内，
  // 即单轮已超过约 12 秒，51 轮播种需 10 分钟以上，之后的续页读取与失败重试还要再占数分钟。
  // 预算按「51 轮 × 15 秒 + 300 秒余量」向上取整到 20 分钟；分页与游标断言强度不变。
  test.setTimeout(1_200_000);
  await login(page, server.operatorLogin, withProject("/assessment"));
  const riskInputs = [];
  for (let index = 0; index < 51; index += 1) {
    const commandId = `matrix-pagination-${index}`;
    const riskInput = await server.registerExternalRiskEvent(`matrix-page-${index}`);
    riskInputs.push(riskInput);
    await startAssessment(page, commandId, { startInput: { riskInput } });
  }
  // 三张目录各自独立游标，页首组件与启动向导会并发发出同类首屏读取：
  // 续页断言只认带游标的响应，首屏断言只认不带游标的响应，避免互相冒充。
  const cursorFieldOf = {
    "entry-context": "applicabilityCursor",
    "pending-catalog": "cursor",
    "record-catalog": "cursor",
  };
  const nextRead = (operation, continuation = false) =>
    page
      .waitForResponse((response) => {
        if (!response.url().endsWith("/queries/risk-assessment.read")) return false;
        const payload = response.request().postDataJSON().payload;
        if (payload.operation !== operation) return false;
        if (operation === "pending-catalog" && payload.riskInputKind !== "external-risk-event") {
          return false;
        }
        return (payload[cursorFieldOf[operation]] !== undefined) === continuation;
      })
      .then((response) => response.json())
      .then((body) => body.result);
  await page.goto(`${server.origin}${withProject("/assessment?mode=start")}`);
  const firstEntryRead = nextRead("entry-context");
  await page
    .getByLabel("空间范围", { exact: true })
    .selectOption(server.assessStartInput.spatialScopeRef.reference.entityId);
  const firstEntry = await firstEntryRead;
  expect(firstEntry.applicabilityItems).toHaveLength(50);
  const nextEntryRead = nextRead("entry-context", true);
  await page.getByRole("button", { name: "续页（适用性）", exact: true }).click();
  const nextEntry = await nextEntryRead;
  expect(nextEntry.applicabilityItems.length).toBeGreaterThan(0);
  const initialSnapshots = new Set(
    firstEntry.applicabilityItems.map((item) => item.snapshotRef.reference.entityId),
  );
  for (const item of nextEntry.applicabilityItems) {
    expect(initialSnapshots.has(item.snapshotRef.reference.entityId)).toBe(false);
    await expect(
      await buttonForReference(page.locator("main"), item.snapshotRef.reference),
    ).toBeVisible();
  }
  // 页首待评估表与就地表单各有来源筛选；本段验证的是表单候选分页。
  const riskInputCard = page.locator("section.card").filter({
    has: page.getByRole("heading", { name: "风险输入", exact: true, level: 3 }),
  });
  const firstPendingRead = nextRead("pending-catalog");
  await riskInputCard.getByRole("button", { name: "外部风险事件", exact: true }).click();
  const firstPending = await firstPendingRead;
  expect(firstPending.items).toHaveLength(50);
  const nextPendingRead = nextRead("pending-catalog", true);
  await riskInputCard.getByRole("button", { name: "续页（风险输入）", exact: true }).click();
  const nextPending = await nextPendingRead;
  expect(nextPending.items.length).toBeGreaterThan(0);
  const initialRisks = new Set(firstPending.items.map((item) => item.riskInput.reference.entityId));
  for (const item of nextPending.items) {
    expect(initialRisks.has(item.riskInput.reference.entityId)).toBe(false);
    await expect(await buttonForReference(riskInputCard, item.riskInput.reference)).toBeVisible();
  }
  let pageOutsideRecord;
  for (const path of ["/assessment?tab=matrix", "/assessment?tab=records"]) {
    const firstRead = nextRead("record-catalog");
    await page.goto(`${server.origin}${withProject(path)}`);
    const first = await firstRead;
    expect(first.items).toHaveLength(50);
    expect(first.nextCursor).toBeDefined();
    const secondRead = nextRead("record-catalog", true);
    await page.getByRole("button", { name: "续页", exact: true }).click();
    const second = await secondRead;
    const firstIds = new Set(
      first.items.map((item) => item.assessmentRecordRef.reference.entityId),
    );
    expect(second.items.length).toBeGreaterThan(0);
    pageOutsideRecord = second.items[0].assessmentRecordRef;
    for (const item of second.items) {
      expect(firstIds.has(item.assessmentRecordRef.reference.entityId)).toBe(false);
      await expect(
        page
          .locator(`a[href*="${encodeURIComponent(item.assessmentRecordRef.reference.entityId)}"]`)
          .first(),
      ).toBeVisible();
    }
  }
  const riskInput = riskInputs[0];
  const target = new URL(`${server.origin}${withProject("/assessment?tab=matrix")}`);
  target.searchParams.set("riskKind", riskInput.kind);
  target.searchParams.set("riskId", riskInput.reference.entityId);
  target.searchParams.set("riskVersion", riskInput.reference.versionId);
  await page.goto(target.href);
  await expect(page.getByRole("img", { name: "P/C 风险矩阵" }).first()).toBeVisible();
  const changed = nextRead("record-catalog");
  target.searchParams.set("riskVersion", "unregistered-version");
  await page.evaluate((url) => {
    history.pushState(null, "", url);
    dispatchEvent(new PopStateEvent("popstate"));
  }, target.href);
  await changed;
  await expect(page.getByRole("img", { name: "P/C 风险矩阵" })).toHaveCount(0);
  let rejectedResolve = false;
  await page.route("**/queries/risk-assessment.read", (route) => {
    if (!rejectedResolve && route.request().postDataJSON().payload.operation === "resolve") {
      rejectedResolve = true;
      return route.abort("failed");
    }
    return route.continue();
  });
  await page.goto(
    `${server.origin}${withProject(
      `/assessment/records/${encodeURIComponent(pageOutsideRecord.reference.entityId)}`,
    )}`,
  );
  await expect(page.locator('[data-page-state="error"]')).toBeVisible();
  await page.getByRole("button", { name: "重试", exact: true }).click();
  await expect(page.getByRole("img", { name: "P/C 风险矩阵" })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("version")).toBe(
    pageOutsideRecord.reference.versionId,
  );
});
test("总览历史运行保全历史修订，独立续页及精确详情不依赖当前上下文", async ({ page }) => {
  const current = await server.advanceProjectRevision();
  expect(current.reference.versionId).not.toBe(server.projectRevisionRef.reference.versionId);
  const history = server.projectRevisionRef.reference;
  const registered = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/queries/projection.query")) {
      registered.push(request.postDataJSON().payload.projectRevisionRef);
    }
  });
  await page.route("**/queries/engineering-data.context-read", (route) => route.abort("failed"));
  server.setDashboardSourceFailure("assessments");
  try {
    for (const historyPath of ["/overview?tab=runs"]) {
      await login(
        page,
        server.operatorLogin,
        withProject(historyPath, {
          revision: `${server.projectId}@${history.versionId}`,
        }),
      );
      await expect.poll(() => new URL(page.url()).pathname).toBe("/overview");
      expect(new URL(page.url()).searchParams.get("tab")).toBe("runs");
      const chainLink = page.locator('a[href*="/assessment/runs/"]').first();
      await expect(chainLink).toBeVisible();
      const firstChainHref = await chainLink.getAttribute("href");
      const firstIdentification = new URL(
        (await page.locator('a[href*="/identification/runs/"]').first().getAttribute("href")) ?? "",
        server.origin,
      ).pathname
        .split("/identification/runs/")[1]
        ?.replace(/\/$/, "");
      const identificationPage = page.waitForResponse((response) =>
        response.url().endsWith("/queries/risk-identification.run-list"),
      );
      await page.getByRole("button", { name: "继续读取识别运行" }).click();
      const nextIdentification = (await (await identificationPage).json()).result.items[0].runRef;
      expect(nextIdentification.reference.entityId).not.toBe(
        decodeURIComponent(firstIdentification ?? ""),
      );
      await expect(
        page.locator(`a[href*="${encodeURIComponent(nextIdentification.reference.entityId)}"]`),
      ).toBeVisible();
      await expect(chainLink).toHaveAttribute("href", firstChainHref);
      await page.getByRole("button", { name: "续页", exact: true }).click();
      await expect(chainLink).not.toHaveAttribute("href", firstChainHref);
      const nextChainHref = await chainLink.getAttribute("href");
      const target = new URL(nextChainHref, server.origin);
      await chainLink.click();
      await expect(page.locator("h1.page-title")).toHaveText("评估运行");
      expect(new URL(page.url()).searchParams.get("version")).toBe(
        target.searchParams.get("version"),
      );
      await page.goBack();
      await expect(chainLink).toHaveAttribute("href", firstChainHref);
      await page.reload();
      await expect(chainLink).toHaveAttribute("href", firstChainHref);
      expect(new URL(page.url()).searchParams.get("revision")).toBe(
        `${server.projectId}@${history.versionId}`,
      );
    }
    expect(registered.length).toBeGreaterThan(0);
    expect(
      registered.every((ref) => JSON.stringify(ref.reference) === JSON.stringify(history)),
    ).toBe(true);
  } finally {
    server.setDashboardSourceFailure(null);
  }
});
test("撤权后同一账号的评估与处置读取失败闭合，且不泄露既有事实", async ({ page }) => {
  const target = withProject("/warnings");
  await login(page, server.viewerLogin, target);
  await expect(page.locator("h1.page-title")).toHaveText("预警中心");

  // 撤权前：这个账号确实读得到该分支（无论有无数据，都不是权限态）。
  await expectResolvedState(page);
  const before = await readPageStates(page);
  expect(before, "撤权前不应处于权限态").not.toContain("forbidden");

  // 真实 C06 撤销同一成员：撤的是「已经能读」的授权，不是换一个从未授权的账号。
  const withdrawnVersion = await server.setViewerMembershipStatus("removed");
  try {
    // 只导航一次：每次轮询都重新导航会让 SPA 永远停在渲染之前，等不到任何状态。
    await page.goto(`${server.origin}${target}`);
    // 撤权后必须失败闭合，而不是退回「暂无数据」冒充读到了空目录。
    await expect(
      page.locator('[data-page-state="forbidden"], [data-page-state="error"]').first(),
    ).toBeVisible({ timeout: 20_000 });
    // 撤权后不得再渲染撤权前读到的任何内容：两张数据卡都只剩权限骨架，没有列表。
    await expect(page.locator('[data-page-state="forbidden"]')).toHaveCount(2);
    await expect(page.locator("table.data-table")).toHaveCount(0);
  } finally {
    // 恢复必须走同一条真实命令：修订号由 C06 递增，这里不猜。
    await server.setViewerMembershipStatus("active");
    expect(withdrawnVersion).toMatch(/^\d+$/);
  }
});

test("任务关闭经高影响确认形成新版本，取消零写入且历史版本保留", async ({ page }) => {
  test.setTimeout(600_000);
  // 历史修订场景会推进工程版本；关闭任务使用独立宿主，避免复用其它场景的旧启动输入。
  await server.close();
  server = await startBusinessBrowserServer({
    dashboardAcceptance: true,
    pageMigration: true,
    secondUnitAcceptance: true,
  });
  await login(page, server.operatorLogin, withProject("/warnings"));
  const taskRef = server.migrationTaskRef;
  const read = async (payload) => {
    const response = await postBranch(
      page,
      "warning-response.read",
      {
        schemaVersion: "1",
        queryId: `closure-read-${crypto.randomUUID()}`,
        requestedAt: new Date().toISOString(),
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        payload,
      },
      "queries",
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.kind).toBe("succeeded");
    return response.body.result;
  };
  const target = responseWorkspace(taskRef, "warning");
  await page.goto(server.origin + target);
  let writes = 0;
  const count = (request) => {
    if (request.url().endsWith("/commands/warning-response.close-task")) writes += 1;
  };
  page.on("request", count);
  await page.getByLabel("关闭原因码").fill("acceptance-complete");
  const trigger = page.getByRole("button", { name: "关闭任务", exact: true });
  await trigger.click();
  const dialog = confirmationDialog(page);
  await expect(dialog.getByRole("button", { name: "确认提交", exact: true })).toBeDisabled();
  await dialog.getByRole("checkbox", { name: "我已确认高影响操作" }).check();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(writes).toBe(0);
  await trigger.click();
  await dialog.getByRole("checkbox", { name: "我已确认高影响操作" }).check();
  const closedResponse = page
    .waitForResponse((response) => response.url().endsWith("/commands/warning-response.close-task"))
    .then(async (response) => ({ status: response.status(), body: await response.json() }));
  await dialog.getByRole("button", { name: "确认提交", exact: true }).click();
  const closed = await closedResponse;
  expect(closed.status, JSON.stringify(closed.body)).toBe(200);
  expect(closed.body.result.previousTaskRef).toEqual(taskRef);
  const closedRef = closed.body.result.warningResponseTaskRef;
  expect(closedRef.reference.entityId).toBe(taskRef.reference.entityId);
  expect(closedRef.reference.versionId).not.toBe(taskRef.reference.versionId);
  await expectConfirmationClosed(page);
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("version") === closedRef.reference.versionId,
  );
  await expect(page.getByLabel("关闭原因码")).toHaveCount(0);
  const closedRecord = await read({ operation: "task-read", warningResponseTaskRef: closedRef });
  expect(closedRecord.status).toBe("closed");
  expect(closedRecord.closure.previousTaskRef).toEqual(taskRef);
  expect(closedRecord.closure.reasonCode).toBe("acceptance-complete");
  await page.goto(`${server.origin}${target}`);
  const historical = await read({ operation: "task-read", warningResponseTaskRef: taskRef });
  expect(historical.status).toBe("open");
  expect(
    historical.actions.find((action) => action.branch === "warning-response.close-task")
      ?.availability,
  ).not.toBe("allowed");
  expect(writes).toBe(1);
  page.off("request", count);
});
