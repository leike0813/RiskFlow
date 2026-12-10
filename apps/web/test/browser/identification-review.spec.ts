/**
 * C33 识别 + 复核 demo 浏览器验收（IP-10）：识别运行列表/详情、风险记录列表/详情、
 * 关联图、复核队列、证据追溯、运行记录八页的真实浏览器验收——登录门禁、真实事实渲染、
 * 四态骨架、图/链失败闭合、证据抽屉脱敏两态、深链穿透、复核决定（通过/拒绝/批量）与
 * 重复提交幂等、过期禁决定、viewer/responder 降级。
 * 服务由 server.mjs 以真实 PostgreSQL/迁移/会话/工件接缝启动；任何一步失败都计为失败。
 */
import { expect, test } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";

/** @type {Awaited<ReturnType<typeof startBusinessBrowserServer>>} */
let server;

test.beforeAll(async () => {
  server = await startBusinessBrowserServer({ mechanismHistoryAcceptance: true });
}, 600_000);

test.afterAll(async () => {
  await server?.close();
});

/**
 * 启动先自省：会话仍有效时直接落在目标页，只有 401 才出现登录表单。
 * 同一次验收里连续打开多个深页时，后面的深链不再需要（也不应该）重复登录。
 */
/**
 * 登录闸门的稳定定位。
 *
 * `getByLabel("登录名")` 在账号与权限页会命中「新建账号」表单里的同名字段——运维面登录后
 * 页面上仍有一个登录名输入，闸门判定就永远不成立。按登录表单独有的字段名定位。
 */
const loginGate = (page) => page.locator('input[name="loginName"]');

const login = async (page, loginName, targetPath, fixture = server) => {
  const target = `${fixture.origin}${targetPath}`;
  await page.goto(target);
  // 启动先自省：只有 401 才落到登录表单。会话仍有效时表单不会出现，等它落定即可，
  // 同一个浏览器上下文里连续打开多个深页时不再重复登录。
  // 登录闸门落得比首屏慢：会话自省 401 之后表单才出现。
  // 原来只等 5 秒，慢启动时会把「还没落定」误判成「会话仍有效」，随后表单才出现、登录被跳过。
  // 不能拿页壳当「已登录」的信号——登录闸门本身也渲染页壳。
  const needsLogin = await loginGate(page)
    .waitFor({ state: "visible", timeout: 30_000 })
    .then(
      () => true,
      () => false,
    );
  if (needsLogin) {
    // 提交最多两次：整页重载后首次点击偶尔落在控件接管之前，表单留在原地，
    // 看着像登录失败，其实是提交没发出去。重填重发一次，仍不落下就如实判失败。
    for (let attempt = 0; attempt < 2 && (await loginGate(page).count()) > 0; attempt += 1) {
      await loginGate(page).fill(loginName);
      await page.getByLabel("密码").fill(fixture.accountPassword);
      await page.getByRole("button", { name: "登录", exact: true }).click();
      if (attempt === 0)
        await Promise.race([
          loginGate(page).waitFor({ state: "detached", timeout: 10_000 }),
          page.waitForTimeout(10_000),
        ]);
    }
  }
  // 等登录闸门落下，再确认落在目标路由上。
  // 只比路由，不比整串查询串：查询串由页面自己收口，运行页在 resolve 后会换成带 version 的深链。
  // 根路径是 /overview 的入口别名，应用把地址规范化到 /overview，两者都算落定。
  // 深链由应用在登录后自己导航过去；那种情况地址此刻还没到位，重放一次导航让判定落在确定地址上。
  await expect(loginGate(page)).toHaveCount(0, { timeout: 60_000 });
  const expectedPath = new URL(target).pathname;
  const settled = (path) => path === expectedPath || (expectedPath === "/" && path === "/overview");
  const currentPath = () => new URL(page.url()).pathname;
  if (!settled(currentPath())) {
    // 深链由应用在登录后自己导航过去；那种情况地址此刻还没到位，重放一次导航让判定落在确定地址上。
    await page.goto(target);
  }
  expect(settled(currentPath())).toBe(true);
  const fullView = page.getByRole("button", { name: "完整视图", exact: true });
  await fullView.evaluate((button) => button.click());
};

const withProject = (path) => `${path}?project=${server.projectId}`;

/**
 * 待办页签入口（CH-9 D-08）：复核队列不再是独立页面，而是总览待办页签里的一个区域。
 * 旧根 `/review` 与 `/review-audit` 永久解析到同一地址，新用例直接落到规范地址。
 */
const todoEntry = () => `/overview?project=${server.projectId}&tab=todo`;

/**
 * 复核队列区域的稳定定位：与同页的待办条目同时呈现复核任务，
 * 因此队列断言一律收窄到该区域，不与待办列表混淆。
 */
const reviewQueue = (page) => page.locator('[data-review-queue-section="true"]');

/**
 * SPA 内跳转：demo 会话只保存在 React 状态（无服务端会话恢复引导），整页刷新即回登录页，
 * 登录后不得再用 page.goto；pushState + popstate 事件驱动 React Router 换路由。
 */
const gotoSpa = async (page, path) => {
  await page.evaluate((url) => {
    window.history.pushState({}, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
};

const ids = () => server.identification;

const scoringTaskPath = (task: { reference: { entityId: string; versionId: string } }): string =>
  `/review-audit/tasks/${encodeURIComponent(task.reference.entityId)}?version=${encodeURIComponent(
    task.reference.versionId,
  )}&project=${server.projectId}`;

const confirmationDialog = (page) => page.locator('dialog[aria-labelledby="confirmation-title"]');

/**
 * 收口成功态对话框：原生 dialog 在成功后仍留在页面上（只呈现「命令已提交」），
 * 若调用方随成功刷新而卸载了触发组件，对话框随之消失。两条路都收口到「对话框不再存在」。
 */
const closeConfirmationDialog = async (page) => {
  const dialog = confirmationDialog(page);
  // 提交成功后对话框有两种归宿：触发组件随上下文修订刷新而卸载，或仍以成功态停留。
  // 两种都收口到「对话框不再存在」——还在就按取消，仍在提交中就等它落定。
  await expect(async () => {
    if (!(await dialog.isVisible().catch(() => false))) return;
    const cancel = dialog.getByRole("button", { name: /^(关闭|取消)$/ });
    if (!(await cancel.isEnabled().catch(() => false))) return;
    await cancel.click({ timeout: 2_000 });
    await expect(dialog).toHaveCount(0);
  }).toPass({ timeout: 30_000 });
  await expect(dialog).toHaveCount(0);
};

const openTechnicalDetails = async (root, text) => {
  const details = root.locator("details.technical-details").filter({ hasText: text }).first();
  if (!(await details.evaluate((node) => node.hasAttribute("open")))) {
    await details.locator("summary").click();
  }
  await expect(details).toHaveAttribute("open", "");
  return details;
};

const identificationRunRow = (page, status) =>
  page.getByRole("table").locator("tbody tr", { hasText: status }).first();

const reviewTaskRow = (queue, taskId) =>
  queue.locator(`tbody tr:has(a[href*="${encodeURIComponent(taskId)}"])`).first();

test("识别域页面未登录跳转登录页，登录后回到原目标页", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/identification"));
  await expect(page.getByRole("heading", { name: "识别任务", level: 1 })).toBeVisible();
});

test("识别运行列表呈现真实运行事实，行点击进入详情", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/identification"));
  await expect(page.getByText("识别任务", { exact: true }).first()).toBeVisible();
  // 三条播种运行：完成 / 等待中 / 可重试失败，触发原因缺省如实呈现「—」。
  const completedRow = identificationRunRow(page, "已完成");
  await expect(completedRow).toBeVisible();
  await expect(identificationRunRow(page, "等待中")).toBeVisible();
  await expect(identificationRunRow(page, "可重试失败")).toBeVisible();
  await expect(page.getByRole("table").getByText("结果汇总", { exact: true })).toBeVisible();
  await expect(page.getByRole("table").getByText("结构修复与校验", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("table").getByText("检索与 Agent 审阅", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("验收 2 · 待复核 0 · 拒收 1", { exact: true })).toBeVisible();
  await expect(page.getByText("验收 0 · 待复核 1 · 拒收 0", { exact: true })).toBeVisible();
  // 当前页之外没有后续运行：分页控件如实禁用，不显示虚构总页数。
  await expect(page.getByRole("button", { name: "下一页" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "返回首屏" })).toBeDisabled();

  await completedRow.click();
  await page.waitForURL(new RegExp(`/identification/runs/`));
  expect(new URL(page.url()).pathname).toBe(
    `/identification/runs/${encodeURIComponent(ids().completedRunId)}`,
  );
  // 详情链接携精确运行版本：刷新读回同一状态快照。
  await expect(page).toHaveURL((url) => url.searchParams.get("version") !== null);
  await expect(page.getByRole("heading", { name: "识别任务详情", level: 1 })).toBeVisible();
});

test("完成态运行详情呈现阶段、覆盖、合并组与结果汇总，并深链到风险记录", async ({ page }) => {
  await login(
    page,
    server.operatorLogin,
    withProject(`/identification/runs/${encodeURIComponent(ids().completedRunId)}`),
  );
  await expect(page.getByRole("heading", { name: "阶段推进", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "失败环节" })).toBeVisible();
  await expect(
    page.locator("main").getByText("变径空间扩挖", { exact: true }).first(),
  ).toBeVisible();
  // 合并组与验收路由：自动验收 + 人工复核验收 + 拒收。
  await expect(page.getByRole("heading", { name: "验收结果", exact: true })).toBeVisible();
  await expect(page.getByText("自动验收", { exact: true })).toBeVisible();
  await expect(page.getByText("人工复核验收", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("已拒收", { exact: true })).toBeVisible();
  // 关联任务与复核队列入口。
  await expect(page.getByText("相关任务", { exact: true })).toBeVisible();
  await expect(page.getByText("识别检索审阅与有界补搜")).toBeVisible();
  await expect(page.getByRole("link", { name: "前往复核队列" })).toBeVisible();
  // 结果汇总：验收 2 · 待复核 0 · 拒收 1，验收记录可深链。
  await expect(page.getByText(/验收 2 · 待复核 0 · 拒收 1/)).toBeVisible();
  const recordLink = page
    .locator(`a[href*="${encodeURIComponent(ids().recordAutoId)}"]`)
    .filter({ hasText: "查看已入库风险记录" })
    .first();
  await expect(recordLink).toBeVisible();
  await recordLink.click();
  await page.waitForURL(new RegExp(`/identification/records/`));
  await expect(
    page.locator("main .page").getByRole("heading", {
      name: "过挖导致地表沉降超限",
      level: 1,
    }),
  ).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(
    `/identification/records/${encodeURIComponent(ids().recordAutoId)}`,
  );
});

test("识别任务详情：精确版本固定快照，无版本地址跟踪最新状态", async ({ page }) => {
  const version = ids().completedRunVersionId;
  const runPath = `/identification/runs/${encodeURIComponent(ids().completedRunId)}`;
  // 精确版本地址：固定同一历史状态快照，不轮询。
  await login(
    page,
    server.operatorLogin,
    `${runPath}?version=${encodeURIComponent(version)}&project=${server.projectId}`,
  );
  await expect(page.getByRole("heading", { name: "识别任务详情", level: 1 })).toBeVisible();
  const stageCard = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "阶段推进", exact: true }) });
  await expect(stageCard).toBeVisible();
  // 头部来自读结果：启动者与启动时间真实呈现。
  const stageDetails = await openTechnicalDetails(stageCard, "启动者");
  await expect(stageDetails).toContainText("启动者");
  await expect(page.getByText("启动时间")).toBeVisible();
  await expect(page.getByRole("link", { name: "查看该识别任务的最新进展" })).toBeVisible();

  // 无版本地址：沿裸身份读最新获权状态，地址不写回版本使监控冻在首帧。
  await gotoSpa(
    page,
    withProject(`/identification/runs/${encodeURIComponent(ids().completedRunId)}`),
  );
  await expect(page.getByRole("heading", { name: "阶段推进", exact: true })).toBeVisible();
  await expect(page).toHaveURL((url) => url.searchParams.get("version") === null);
});

test("等待与失败运行详情如实呈现暂停与可重试失败", async ({ page }) => {
  await login(
    page,
    server.operatorLogin,
    withProject(`/identification/runs/${encodeURIComponent(ids().waitingRunId)}`),
  );
  await expect(page.getByText("当前等待")).toBeVisible();
  await expect(page.getByText("该识别任务暂停，等待人工复核")).toBeVisible();
  const reviewLink = page.getByRole("link", { name: "查看复核任务", exact: true });
  await expect(reviewLink).toBeVisible();
  const reviewHref = await reviewLink.getAttribute("href");
  expect(reviewHref).not.toBeNull();
  expect(new URL(reviewHref, page.url()).pathname).toBe(
    `/review-audit/tasks/${encodeURIComponent(ids().pendingTask.reference.entityId)}`,
  );
  await expect(page.getByText("前往复核队列")).toBeVisible();

  await gotoSpa(page, withProject(`/identification/runs/${encodeURIComponent(ids().failedRunId)}`));
  await expect(
    page.getByText(
      /当前阶段未完成：检索与 Agent 审阅，错误码 RETRYABLE_INFRASTRUCTURE_FAILURE，可重试/,
    ),
  ).toBeVisible();
});

test("知识准备等待呈现责任类型与准备任务，不冒充检索索引结论", async ({ page }) => {
  const preparationTaskRef = {
    kind: "knowledge-preparation-task",
    reference: { entityId: "knowledge-preparation-ui", versionId: "1" },
  };
  await page.route("**/queries/risk-identification.run-read", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    expect(body.result.kind).toBe("run-read");
    await route.fulfill({
      response,
      json: {
        ...body,
        result: {
          ...body.result,
          stage: "I1",
          status: "waiting",
          waitingRef: {
            kind: "knowledge-preparation",
            knowledgePreparationTaskRef: preparationTaskRef,
          },
          reviewTaskRefs: [],
          pendingReviewGroupRefs: [],
        },
      },
    });
  });
  await login(
    page,
    server.operatorLogin,
    withProject(`/identification/runs/${encodeURIComponent(ids().waitingRunId)}`),
  );
  await expect(page.getByText("该识别任务暂停，等待知识准备")).toBeVisible();
  const waitingCard = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "当前等待", exact: true }) });
  const details = await openTechnicalDetails(waitingCard, "等待类型");
  await expect(details).toContainText("knowledge-preparation");
  await expect(details).toContainText("knowledge-preparation-ui@1");
  await expect(page.getByText("检索索引未就绪")).toHaveCount(0);
});

test("风险记录按当前范围呈现，行点击打开侧滑抽屉并给出精确地址链接", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/identification/records"));
  // 读面只呈现当前范围：页面内没有工程、评估单元或工序的选择器。
  await expect(page.getByLabel("按工序节点筛选")).toHaveCount(0);
  await expect(page.locator('[data-scope-reading="true"]')).toBeVisible();
  // 评估单元只作阅读范围呈现，界面如实说明清单未按该单元收窄。
  await expect(page.locator('[data-scope-narrowed="false"]')).toBeVisible();

  const card = page.locator('[data-risk-card="true"]').first();
  await expect(card).toBeVisible();
  // 首列是业务事实：内部编号不充当标题，只在可展开的辅助详情里。
  const title = card.locator('[data-risk-card-field="title"]');
  await expect(title).toContainText("过挖导致地表沉降超限");
  await expect(title).not.toContainText(ids().recordAutoId);

  // 行点击打开侧滑抽屉：正文是识别侧正文，不混入评估域下游目录。
  await title.click();
  const drawer = page.locator('[data-risk-detail-drawer="open"]');
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("link", { name: "打开完整详情" })).toHaveAttribute(
    "href",
    new RegExp(`/identification/records/${encodeURIComponent(ids().recordAutoId)}`),
  );
  await expect(drawer.getByRole("heading", { name: "相关预警" })).toHaveCount(0);
  await expect(drawer.getByRole("heading", { name: "相关处置任务" })).toHaveCount(0);

  // 关闭抽屉后焦点回到打开它的卡片，范围不变。
  await drawer.getByRole("button", { name: "关闭风险记录详情抽屉" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(title).toBeFocused();
  await expect(page).toHaveURL((url) => url.pathname === "/identification/records");
});

test("识别批次按本次与历史分组，依据抽屉只呈现定位摘要", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/identification/records"));
  // 批次列表区分本次批次与历史批次。
  const currentBatch = page.locator('[data-batch-group="current"] [data-batch-item="true"]');
  const historyBatch = page.locator('[data-batch-group="history"] [data-batch-item="true"]');
  await expect(currentBatch.first()).toBeVisible();
  await expect(historyBatch.first()).toBeVisible();

  // 批次选择是页面局部状态：不写 URL，范围条状态不变。
  const before = page.url();
  // 批次归属由读面给出：历史组首条不保证持有已验收记录，按精确批次引用选择。
  const recordBatch = page.locator(
    `[data-batch-group="history"] [data-batch-ref="workflow-run:${ids().completedRunId}@${ids().completedRunVersionId}"]`,
  );
  const emptyBatch = page.locator(
    `[data-batch-group="history"] [data-batch-ref^="workflow-run:${ids().waitingRunId}@"]`,
  );
  await expect(recordBatch).toHaveCount(1);
  await expect(emptyBatch).toHaveCount(1);

  // 无已验收记录的批次如实呈现空态：不冒充有记录，也不落到失败态。
  await emptyBatch.click();
  await expect(emptyBatch).toHaveAttribute("data-batch-active", "true");
  await expect(page.locator('.records-dim, [data-page-state="empty"]').first()).toBeVisible();
  await expect(page.locator('[data-risk-card="true"]')).toHaveCount(0);
  await expect(page.locator('[data-page-state="error"]')).toHaveCount(0);

  await recordBatch.click();
  await expect(recordBatch).toHaveAttribute("data-batch-active", "true");
  await expect.poll(() => page.url()).toBe(before);
  await expect(page.locator('[data-scope-reading="true"]')).toBeVisible();

  // 依据入口只呈现定位摘要或固定脱敏，不呈现段正文原文。
  const title = page.locator('[data-risk-card-field="title"]').first();
  await title.click();
  const drawer = page.locator('[data-risk-detail-drawer="open"]');
  await expect(drawer).toBeVisible();
  await drawer.locator('[data-evidence-link="true"]').first().click();
  const excerpt = page.locator('[data-drawer="excerpt"]');
  await expect(excerpt).toBeVisible();
  // 证据定位读落定后再核对字段集：加载占位不是定位字段，不能在读途中采集。
  await expect(excerpt.locator('[data-evidence-field="loading"]')).toHaveCount(0);
  // 规格要求的定位摘要含「引用该证据的业务对象」；其余字段仍必须是定位字段，段正文原文不得出现。
  const locatingFields = [
    "segment-id",
    "name",
    "heading-path",
    "source-version",
    "source-link",
    "referenced-by",
  ];
  const fields = await excerpt
    .locator("[data-evidence-field]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-evidence-field") ?? ""));
  await expect(fields).toContain("segment-id");
  for (const field of fields) expect(locatingFields).toContain(field);
  await excerpt.getByRole("button", { name: "关闭依据抽屉" }).click();
  await expect(excerpt).toHaveCount(0);

  // 关闭抽屉后焦点回到打开它的卡片。
  await drawer.getByRole("button", { name: "关闭风险记录详情抽屉" }).click();
  await expect(title).toBeFocused();
});

test("风险记录详情呈现契约字段与真实定位，受限来源记录失败关闭", async ({ page }) => {
  const sourceScans: string[] = [];
  page.on("request", (request) => {
    if (/\/queries\/engineering-data\.(source-catalog|source-segments)$/.test(request.url()))
      sourceScans.push(request.url());
  });
  await login(
    page,
    server.operatorLogin,
    withProject(`/identification/records/${encodeURIComponent(ids().recordAutoId)}`),
  );
  // 记录七字段与信封事实。
  await expect(
    page.locator(".rdp-fields").getByText("工序节点", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.locator("main").getByText("变径空间扩挖").first()).toBeVisible();
  await expect(
    page.locator(".rdp-fields").getByText("过挖导致地表沉降超限", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".rdp-fields").getByText("土仓压力不足", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("综合置信度", { exact: true })).toBeVisible();
  await expect(page.getByText("自动路由决定")).toBeVisible();
  const runLink = page.getByRole("link", { name: "查看本次识别任务", exact: true });
  await expect(runLink).toHaveAttribute(
    "href",
    new RegExp(`/identification/runs/${encodeURIComponent(ids().completedRunId)}`),
  );
  await expect(page.getByRole("link", { name: "查看端到端追溯链" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "相关预警", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "相关处置任务", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "记录操作", exact: true })).toBeVisible();

  const recordDetails = await openTechnicalDetails(page.locator("main .page"), "记录号");
  expect(sourceScans).toEqual([]);
  await expect(recordDetails).toContainText(ids().recordAutoId);
  await expect(recordDetails).toContainText("PN-EXPAND-02");
  await expect(recordDetails).toContainText("MEC-VDS-017");

  // 共享资料 A 段：真实 evidence-access 定位（章节路径 + 资料版本 + 资料详情深链）。
  await page.getByRole("button", { name: "查看资料证据", exact: true }).first().click();
  await expect(page.locator(".evidence-drawer-title")).toBeVisible();
  await expect(page.locator(".evidence-drawer")).toContainText(
    `${server.sourceAVersionEntityId}-chapter_1-segment_1`,
  );
  await expect(page.locator(".evidence-drawer").getByText("验收章节")).toBeVisible();
  await expect(
    page.locator(".evidence-drawer").getByText(`${server.sourceAVersionEntityId} · 1`),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "打开资料详情并定位该段" })).toBeVisible();
  await page.getByRole("button", { name: "关闭证据抽屉" }).click();

  // 完整模式同屏呈现追溯检查器，页签内追溯页签随之隐藏；tab=trace 地址仍可达且仍同屏呈现检查器。
  await expect(page.locator('[data-region-kind="inspector"]')).toBeVisible();
  await expect(page.getByRole("tab", { name: "追溯链" })).toHaveCount(0);
  await page.getByRole("link", { name: "查看端到端追溯链" }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get("tab") === "trace");
  await expect(page.locator('[data-region-kind="inspector"]')).toBeVisible();
  await expect(page.locator(".et-node", { hasText: "资料段标识" })).toBeVisible();
  await page.getByRole("tab", { name: "记录正文" }).click();
  await expect(page.getByRole("heading", { name: "过挖导致地表沉降超限", level: 1 })).toBeVisible();

  // B 资料没有当前授权：详情直接读取失败闭合，派生记录正文与证据按钮都不得披露。
  const deniedRead = page.waitForResponse(
    (response) =>
      response.url().endsWith("/queries/risk-identification.record-read") &&
      response.status() === 404,
  );
  await gotoSpa(
    page,
    withProject(`/identification/records/${encodeURIComponent(ids().recordReviewId)}`),
  );
  const deniedResponse = await deniedRead;
  expect((await deniedResponse.json()).code).toBe("NOT_FOUND");
  const denied = await page.evaluate(
    async ({ projectId, recordId }) => {
      const response = await fetch(
        `/api/v1/projects/${encodeURIComponent(projectId)}/queries/risk-identification.record-read`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            schemaVersion: "1",
            queryId: `browser-denied-record-${Date.now()}`,
            requestedAt: new Date().toISOString(),
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
            payload: {
              riskRecordRef: {
                kind: "standardized-risk-record",
                reference: { entityId: recordId, versionId: "1" },
              },
            },
          }),
        },
      );
      return { status: response.status, body: await response.json() };
    },
    { projectId: server.projectId, recordId: ids().recordReviewId },
  );
  expect(denied.status).toBe(404);
  expect(denied.body.code).toBe("NOT_FOUND");
  await expect(page.getByText("刀盘扩径卡顿导致围岩扰动")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "查看资料证据", exact: true })).toHaveCount(0);
});

test("风险与追溯的机理链接固定原发布条目，不受当前发布或目录故障影响", async ({ page }) => {
  const base = withProject(`/identification/records/${encodeURIComponent(ids().recordAutoId)}`);
  const frozen = ids().mechanismRelease;
  const current = ids().currentMechanismRelease;
  expect(frozen).not.toEqual(current);
  await login(page, server.operatorLogin, base);
  const selection = await page.evaluate(async (projectId) => {
    const response = await fetch(
      `/api/v1/projects/${projectId}/queries/knowledge-modeling.governance-read`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          schemaVersion: "1",
          queryId: "mechanism-current-selection",
          requestedAt: new Date().toISOString(),
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          payload: { operation: "current-release-set" },
        }),
      },
    );
    return (await response.json()).result.releases;
  }, server.projectId);
  expect(
    selection.find((item) => item.definitionType === "risk-mechanism").releaseRef.reference,
  ).toEqual(current);
  await page.route("**/queries/knowledge-modeling.governance-read", async (route) => {
    const operation = route.request().postDataJSON().payload.operation;
    if (operation === "list-definitions" || operation === "current-release-set") {
      await route.abort();
      return;
    }
    await route.continue();
  });
  for (const tab of ["details", "trace"]) {
    await gotoSpa(page, `${base}&version=1&tab=${tab}`);
    const link = page.getByRole("link", { name: "查看风险机理条目 1", exact: true }).first();
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get("release") === frozen.entityId &&
        url.searchParams.get("releaseVersion") === frozen.versionId &&
        url.searchParams.get("entry") === "MEC-VDS-017",
    );
    await expect(page.locator(".kme-detail-grid")).toContainText("超挖");
    await expect(page.getByText("当前发布触发因素")).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".kme-detail-grid")).toContainText("超挖");
  }
  const selected = new URL(page.url());
  selected.searchParams.set("entry", "MEC-NOT-REGISTERED");
  await gotoSpa(page, `${selected.pathname}${selected.search}`);
  await expect(page.locator('[data-page-state="forbidden"]').first()).toBeVisible();
  await expect(page.locator(".kme-detail-grid")).toHaveCount(0);
  for (const query of [
    "release=",
    `release=${encodeURIComponent(frozen.entityId)}`,
    "releaseVersion=1",
    `release=${encodeURIComponent(frozen.entityId)}&releaseVersion=1&releaseVersion=1`,
    `release=${encodeURIComponent(ids().processModelRelease.entityId)}&releaseVersion=1`,
    "entry=MEC-VDS-017",
  ]) {
    await gotoSpa(page, `/knowledge/mechanisms?project=${server.projectId}&${query}`);
    await expect(page.locator('[data-page-state="forbidden"]').first()).toBeVisible();
    await expect(page.locator(".kme-detail-grid")).toHaveCount(0);
  }
});

test("风险版本切换清除旧正文，迟到响应不能覆盖当前版本", async ({ page }) => {
  const base = withProject(`/identification/records/${encodeURIComponent(ids().recordAutoId)}`);
  await login(page, server.operatorLogin, `${base}&version=1`);
  const record = page.locator(".rdp-grid");
  await expect(record).toContainText("过挖导致地表沉降超限");
  const requested = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route("**/queries/risk-identification.record-read", async (route) => {
    const version = route.request().postDataJSON().payload.riskRecordRef?.reference.versionId;
    if (version === "missing-version") {
      requested.resolve();
      await release.promise;
    }
    await route.continue();
  });
  try {
    await gotoSpa(page, `${base}&version=missing-version`);
    await requested.promise;
    await expect(record).toHaveCount(0);
    await gotoSpa(page, `${base}&version=1`);
    await expect(record).toContainText("过挖导致地表沉降超限");
  } finally {
    release.resolve();
  }
  await expect(page).toHaveURL((url) => url.searchParams.get("version") === "1");
  await expect(record).toContainText("过挖导致地表沉降超限");
});

test("关联图无主体时呈现引导与真实主体选择；带主体时呈现可证明关联边", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await login(page, server.operatorLogin, withProject("/identification/graph"));
  await expect(page.getByText(/请在上方选择一条风险记录/)).toBeVisible();
  // 主体选择来自有界目录的真实选项：受限 B 不进入选项，图谱不再内嵌第二份记录列表。
  const subjectSelect = page.getByLabel("选择风险记录");
  await expect(subjectSelect.locator("option")).toHaveText([
    "未选择风险记录",
    "过挖导致地表沉降超限",
  ]);
  await expect(page.getByText("刀盘扩径卡顿导致围岩扰动")).toHaveCount(0);

  await subjectSelect.selectOption(ids().recordAutoId);
  await page.waitForURL(new RegExp(`/identification/graph\\?.*subject=`));
  // 投影复验正向闭合：主体提示与可证明关联边的节点列表真实呈现。
  const graphHint = page.locator(".graph-hint", { hasText: "过挖导致地表沉降超限" }).first();
  await expect(graphHint).toBeVisible();
  const graphCard = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "关联关系", exact: true }) });
  const graphDetails = await openTechnicalDetails(graphCard, "过挖导致地表沉降超限");
  await expect(graphDetails).toContainText(ids().recordAutoId);
  await expect(graphDetails).toContainText(`risk-assessment-record:${ids().completedRunId}:1`);
  await expect(graphDetails).toContainText(`calibration-suggestion:${ids().completedRunId}:1`);
  const nodeLinks = page.locator(".graph-node-links");
  await expect(nodeLinks).toContainText("过挖导致地表沉降超限");
  await expect(nodeLinks.getByRole("link", { name: "查看风险记录" })).toBeVisible();
  const canvas = page.locator("main .page canvas").first();
  await expect(canvas).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const expectStableGraph = async () => {
    const rendered = await canvas.evaluate(async (element) => {
      const context = element.getContext("2d");
      const pixels = context.getImageData(0, 0, element.width, element.height).data;
      // Read the real Canvas fill, not the legend or a forwarded option.
      const swatch = document.createElement("canvas").getContext("2d");
      swatch.fillStyle = getComputedStyle(document.documentElement)
        .getPropertyValue("--bluegray-soft")
        .trim();
      swatch.fillRect(0, 0, 1, 1);
      const expected = swatch.getImageData(0, 0, 1, 1).data;
      let themedPixels = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (
          pixels[i] === expected[0] &&
          pixels[i + 1] === expected[1] &&
          pixels[i + 2] === expected[2] &&
          pixels[i + 3] === 255
        )
          themedPixels += 1;
      }
      const initial = element.toDataURL();
      for (let frame = 0; frame < 24; frame += 1) {
        const { promise, resolve } = Promise.withResolvers();
        requestAnimationFrame(resolve);
        await promise;
        if (element.toDataURL() !== initial) return { stable: false, themedPixels };
      }
      return { stable: true, themedPixels };
    });
    expect(rendered.themedPixels).toBeGreaterThan(50);
    expect(rendered.stable).toBe(true);
  };
  await expectStableGraph();
  // Switching both ways must replace the renderer, then retain a usable, stable graph.
  const reducedCanvas = await canvas.elementHandle();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => reducedCanvas.evaluate((element) => element.isConnected)).toBe(false);
  await expect(canvas).toBeVisible();
  const animatedCanvas = await canvas.elementHandle();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => animatedCanvas.evaluate((element) => element.isConnected)).toBe(false);
  await expect(canvas).toBeVisible();
  await expectStableGraph();
  // 图谱不再内嵌第二份风险记录列表：只有正式关联图与节点/边浏览。
  await expect(page.getByText("按工序分组的风险记录")).toHaveCount(0);
  await nodeLinks.getByRole("link", { name: "查看风险记录", exact: true }).click();
  await expect(page).toHaveURL(
    (url) =>
      decodeURIComponent(url.pathname) === `/identification/records/${ids().recordAutoId}` &&
      url.searchParams.get("version") === "1",
  );
});

test("复核队列呈现真实任务、过期禁决定与筛选空态", async ({ page }) => {
  await login(page, server.operatorLogin, todoEntry());
  const queue = reviewQueue(page);
  await expect(queue).toBeVisible();
  await expect(queue.getByRole("heading", { name: "复核任务", exact: true })).toBeVisible();
  const queueDetails = await openTechnicalDetails(queue, "复核任务 1");
  await expect(queueDetails).toContainText(ids().pendingTask.reference.entityId);
  await expect(queueDetails).toContainText(ids().staleTask.reference.entityId);
  await expect(queue.getByText("识别候选复核").first()).toBeVisible();
  // 触发原因缺省呈现「—」，不伪造。
  await expect(queue.getByText("—").first()).toBeVisible();

  // 过期任务：按钮禁用并提示目标版本已被取代。
  const staleRow = reviewTaskRow(queue, ids().staleTask.reference.entityId);
  await expect(staleRow.getByText("已过期")).toBeVisible();
  await expect(staleRow.getByRole("button", { name: "通过" })).toBeDisabled();
  await expect(staleRow.getByRole("button", { name: "拒绝" })).toBeDisabled();
  await expect(staleRow.getByText("目标版本已被取代，请重新领取")).toBeVisible();

  // 类型筛选空态：校准建议复核无任务。筛选落在 URL 的 reviewType 参数上。
  await queue.getByRole("button", { name: "校准建议复核" }).click();
  await expect(queue.getByText("当前筛选下暂无复核任务")).toBeVisible();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("reviewType") === "calibration-suggestion",
  );
});

test("评分复核呈现候选与证据，改分生成新工件后可批准修订候选", async ({ page }) => {
  test.setTimeout(180_000);
  const fixture = server.scoringReview.withEvidence;
  await login(page, server.operatorLogin, scoringTaskPath(fixture.reviewTaskRef));

  const detail = page.locator('[data-review-detail="true"]');
  await expect(detail).toHaveAttribute("data-review-type", "assessment-scoring");
  const review = page.locator('[data-assessment-scoring-review="true"]');
  await expect(review).toHaveAttribute("data-assessment-scoring-state", "ready");

  const table = review.locator('[data-scoring-candidate-table="true"]');
  const candidateRow = table.locator('[data-scoring-candidate-row="SYNTH-SCORE-001"]');
  await expect(candidateRow).toContainText("合成评分指标（SYNTH-SCORE-001）");
  await expect(candidateRow).toContainText("已评分");
  await expect(candidateRow).toContainText("medium");
  await expect(candidateRow).toContainText("3");
  await expect(candidateRow).toContainText("合成候选：中档判断，供复核者改判。");

  const editor = review.locator('[data-scoring-item="SYNTH-SCORE-001"]');
  await expect(editor).toContainText("合成评分准则：依据冻结证据判断档位");
  await expect(editor).toContainText("合成证据正文：用于验证评分复核页面读取与改分提交。");
  await editor.locator("select").selectOption("high");
  await editor.locator('input[type="number"]').fill("5");
  await editor.locator("textarea").fill("合成复核改判：证据支持高档。");
  await editor.locator('[data-scoring-requirements="true"] input[type="checkbox"]').check();

  await page.getByRole("button", { name: "保存修订候选" }).click();
  const reviseDialog = confirmationDialog(page);
  await expect(reviseDialog).toBeVisible();
  const reviseResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes("/commands/risk-assessment.revise-scoring") &&
      response.request().method() === "POST",
  );
  await reviseDialog.getByRole("button", { name: "确认提交" }).click();
  const reviseResponse = await reviseResponsePromise;
  const reviseResult = await reviseResponse.json();
  expect(reviseResponse.status(), JSON.stringify(reviseResult)).toBe(200);
  const reviseBody = reviseResponse.request().postDataJSON();
  expect(reviseBody.payload.candidateRef.reference).toEqual(fixture.candidateRef.reference);
  expect(reviseBody.payload.items).toEqual([
    expect.objectContaining({
      indicatorId: "SYNTH-SCORE-001",
      levelId: "high",
      baseScore: 5,
      reason: "合成复核改判：证据支持高档。",
      evidenceRequirementsCovered: [0],
    }),
  ]);
  const revised = reviseResult.result.candidateRef.reference;
  expect(revised.entityId).not.toBe(fixture.candidateRef.reference.entityId);
  await closeConfirmationDialog(page);
  await expect(page.locator('[data-scoring-revision-saved="true"]')).toContainText(
    `已生成修订候选 ${revised.entityId}@${revised.versionId}`,
  );

  const reviseCandidate = page.getByRole("radio");
  await expect(reviseCandidate).toBeChecked();
  await page
    .locator('[data-review-decision="approve-revised-candidate"]')
    .getByRole("button", { name: "批准修订评分" })
    .click();
  const approveDialog = confirmationDialog(page);
  await expect(approveDialog).toBeVisible();
  const approveResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes("/commands/review-audit.decide-review") &&
      response.request().method() === "POST",
  );
  await approveDialog.getByRole("button", { name: "确认提交" }).click();
  const approveResponse = await approveResponsePromise;
  const approveResult = await approveResponse.json();
  expect(approveResponse.status(), JSON.stringify(approveResult)).toBe(200);
  const approveBody = approveResponse.request().postDataJSON();
  expect(approveBody.payload.decision).toEqual({
    reviewType: "assessment-scoring",
    kind: "approve-revised-candidate",
    revisedCandidateRef: {
      kind: "content-artifact",
      reference: revised,
    },
  });
  await closeConfirmationDialog(page);
  await expect(
    page.locator(".rv-outcomes li").filter({ hasText: "批准修订评分：已登记决定" }).first(),
  ).toBeVisible();
});

test("评分复核缺少资料时呈现证据提示并可退回补资料", async ({ page }) => {
  const fixture = server.scoringReview.missingEvidence;
  await login(page, server.operatorLogin, scoringTaskPath(fixture.reviewTaskRef));

  const review = page.locator('[data-assessment-scoring-review="true"]');
  await expect(review).toHaveAttribute("data-assessment-scoring-state", "ready");
  await expect(review.locator('[data-scoring-candidate-row="SYNTH-SCORE-001"]')).toContainText(
    "缺证据",
  );
  await expect(review.locator('[data-scoring-insufficient="true"]')).toContainText("补充资料");

  await page.getByRole("button", { name: "退回补资料" }).click();
  const dialog = confirmationDialog(page);
  await expect(dialog).toBeVisible();
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().includes("/commands/review-audit.decide-review") &&
      response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "确认提交" }).click();
  const response = await responsePromise;
  const result = await response.json();
  expect(response.status(), JSON.stringify(result)).toBe(200);
  expect(response.request().postDataJSON().payload.decision).toEqual({
    reviewType: "assessment-scoring",
    kind: "return-for-revision",
  });
  await closeConfirmationDialog(page);
  await expect(
    page.locator(".rv-outcomes li").filter({ hasText: "退回补资料：已登记决定" }).first(),
  ).toBeVisible();
});

test("复核决定：通过、拒绝、批量通过与重复提交幂等", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, server.operatorLogin, todoEntry());
  const queue = reviewQueue(page);
  await expect(reviewTaskRow(queue, ids().pendingTask.reference.entityId)).toBeVisible();

  // 通过：确认对话框如实呈现作用域、命令身份与预计事实。
  // 同时拦截并原样留存命令信封，供下方同幂等键重放（逐字节一致才构成服务端重放）。
  let approveRequestBody = "";
  let approveRequests = 0;
  await page.route("**/commands/review-audit.decide-review", async (route) => {
    approveRequests += 1;
    approveRequestBody = route.request().postData() ?? "";
    await route.continue();
  });
  const pendingRow = reviewTaskRow(queue, ids().pendingTask.reference.entityId);
  await pendingRow.getByRole("button", { name: "通过" }).click();
  const cancelledDialog = page.getByRole("dialog");
  await expect(cancelledDialog).toBeVisible();
  await cancelledDialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(cancelledDialog).toHaveCount(0);
  expect(approveRequests).toBe(0);

  await pendingRow.getByRole("button", { name: "通过" }).click();
  const approveDialog = page.getByRole("dialog");
  await expect(approveDialog).toBeVisible();
  // summary 文案仍在收口；行为测试只依赖确认框结构与技术详情中的冻结命令身份。
  await expect(approveDialog.getByRole("heading", { level: 2 })).toBeVisible();
  const approveDetails = await openTechnicalDetails(approveDialog, "命令标识");
  // 摘要逐项来自冻结计划：作用域如实是当前工程，决定命令、命令标识与预计事实都指向这条复核任务。
  const summaryRow = (label) => approveDetails.locator(`dl > div:has(> dt:text-is("${label}"))`);
  const summaryValue = (label) => summaryRow(label).locator("dd");
  await expect(summaryValue("作用域")).toHaveText(server.projectId);
  await expect(summaryValue("命令")).toHaveText("review-audit.decide-review");
  const commandId = await summaryValue("命令标识").innerText();
  expect(commandId).toContain(`decide-${ids().pendingTask.reference.entityId}-`);
  // 幂等键由请求信封携带，不在确认框中作为用户字段展示。
  await expect(approveDialog.getByText("幂等键", { exact: true })).toHaveCount(0);
  await expect(approveDialog.locator("section[aria-label='预计事实']")).toContainText(
    `review-decision:${ids().pendingTask.reference.entityId}`,
  );
  await approveDialog.getByRole("button", { name: "确认提交" }).click();
  // 决定成立的证据是队列登记项与幂等重放，不是对话框文案：
  // 成功态对话框会随本次命令带来的上下文修订刷新而自行失效。
  await closeConfirmationDialog(page);
  const successfulOutcomes = queue.locator(".rq-outcomes li").filter({ hasText: /已登记（决定/ });
  const approveOutcome = successfulOutcomes.first();
  await expect(approveOutcome.getByText(/已登记（决定 /)).toBeVisible();
  const outcomeText = (await approveOutcome.textContent()) ?? "";
  const decisionRefId = /决定 ([^）]+)）/.exec(outcomeText)?.[1];
  expect(decisionRefId).toBeTruthy();
  // 「查看等待运行」深链穿透到等待运行详情。
  await approveOutcome.getByRole("link", { name: "查看等待运行" }).click();
  await page.waitForURL(
    new RegExp(`/identification/runs/${encodeURIComponent(ids().waitingRunId)}`),
  );
  await expect(page.getByText("该识别任务暂停，等待人工复核")).toBeVisible();
  await page.goBack();
  await expect(queue.getByRole("heading", { name: "复核任务", exact: true })).toBeVisible();
  await page.unroute("**/commands/review-audit.decide-review");
  expect(approveRequestBody.length).toBeGreaterThan(0);
  const sentCommand = JSON.parse(approveRequestBody);
  expect(sentCommand.commandId).toBe(commandId);
  expect(sentCommand.idempotencyKey).toBe(commandId);

  // 重复提交同一幂等键（逐字节同一信封）：服务端重放同一决定，不产生新业务事实。
  const replay = await page.evaluate(
    async ({ projectId, body }) => {
      const response = await fetch(
        `/api/v1/projects/${encodeURIComponent(projectId)}/commands/review-audit.decide-review`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        },
      );
      return { status: response.status, body: await response.json() };
    },
    { projectId: server.projectId, body: approveRequestBody },
  );
  expect(replay.status).toBe(200);
  expect(replay.body.result.reviewDecisionRef.reference.entityId).toBe(decisionRefId);

  // 拒绝：freshTask（stale 系列的现行版本）。
  const freshRow = reviewTaskRow(queue, ids().freshTask.reference.entityId);
  await freshRow.getByRole("button", { name: "拒绝" }).click();
  const rejectDialog = page.getByRole("dialog");
  await expect(rejectDialog).toBeVisible();
  // 单条决定是标准影响面：无需额外勾选即可提交。
  await expect(rejectDialog.getByLabel("我已确认高影响操作")).toHaveCount(0);
  await rejectDialog.getByRole("button", { name: "确认提交" }).click();
  await closeConfirmationDialog(page);
  await expect(successfulOutcomes.first()).toContainText("拒绝");
  await expect(successfulOutcomes.first().getByText(/已登记（决定 /)).toBeVisible();

  // 批量通过：勾选两个可决定任务，逐项原样通过。
  const decidedStatuses = queue.getByRole("table").getByText("已决定", { exact: true });
  const actionableRows = queue.getByRole("table").locator('tbody input[type="checkbox"]');
  const decidedBeforeBatch = await decidedStatuses.count();
  const actionableBeforeBatch = await actionableRows.count();
  for (const task of ids().batchTasks) {
    await page.getByLabel(`选择 ${task.reference.entityId}`).check();
  }
  await page.getByRole("button", { name: "批量通过" }).click();
  const batchDialog = page.getByRole("dialog");
  await expect(batchDialog).toBeVisible();
  // 目标对象逐项如实列出两条被选中的复核任务，不合并成计数文案。
  await openTechnicalDetails(batchDialog, "目标引用");
  await expect(batchDialog.locator("section[aria-label='目标对象'] li")).toHaveCount(2);
  for (const task of ids().batchTasks) {
    await expect(batchDialog.locator("section[aria-label='预计事实']")).toContainText(
      `review-decision:${task.reference.entityId}`,
    );
  }
  // 批量是高影响动作：未显式确认时提交按钮禁用，勾选后才可用。
  const batchAcknowledge = batchDialog.getByLabel("我已确认高影响操作");
  await expect(batchAcknowledge).toBeVisible();
  await expect(batchDialog.getByRole("button", { name: "确认提交" })).toBeDisabled();
  await batchAcknowledge.check();
  await expect(batchDialog.getByRole("button", { name: "确认提交" })).toBeEnabled();
  const batchAttempts: string[] = [];
  const branchPath = "**/commands/review-audit.decide-review";
  await page.route(branchPath, async (route) => {
    batchAttempts.push(route.request().postData() ?? "");
    if (batchAttempts.length === 2) await route.abort();
    else await route.continue();
  });
  await batchDialog.getByRole("button", { name: "确认提交" }).click();
  await expect(batchDialog.getByRole("button", { name: "重试", exact: true })).toBeVisible();
  expect(batchAttempts).toHaveLength(2);
  await batchDialog.getByRole("button", { name: "重试", exact: true }).click();
  await closeConfirmationDialog(page);
  expect(batchAttempts).toHaveLength(3);
  expect(batchAttempts[2]).toBe(batchAttempts[1]);
  await page.unroute(branchPath);
  expect(await successfulOutcomes.count()).toBeGreaterThanOrEqual(2);
  await expect(successfulOutcomes.first()).toContainText("已登记（决定 ");
  await expect(successfulOutcomes.nth(1)).toContainText("已登记（决定 ");
  // 已决定任务不再呈现操作按钮；队列如实刷新为已决定。
  await expect.poll(() => decidedStatuses.count()).toBe(decidedBeforeBatch + 2);
  await expect.poll(() => actionableRows.count()).toBe(actionableBeforeBatch - 2);
  const decidedRows = queue.getByRole("table").getByRole("row").filter({ hasText: "已决定" });
  expect(await decidedRows.locator("button").count()).toBe(0);
});

test("viewer 可读复核队列但决定失败闭合", async ({ page }) => {
  await login(page, server.viewerLogin, todoEntry());
  const queue = reviewQueue(page);
  const row = reviewTaskRow(queue, ids().viewerTask.reference.entityId);
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "通过" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "确认提交" }).click();
  // 无 decide-review 分支：服务端失败闭合（无权与不存在同形），就地呈现安全错误码。
  const failure = dialog.locator("[data-confirmation-state='error']");
  await expect(failure).toContainText("NOT_FOUND");
  await expect(failure).toContainText("不可重试");
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(queue.locator(".rq-outcomes li", { hasText: /失败（NOT_FOUND）/ })).toBeVisible();
});

test("responder 无复核队列读取权限，但识别运行列表可读（降级按分支粒度）", async ({ page }) => {
  await login(page, server.responderLogin, todoEntry());
  await expect(reviewQueue(page).getByText("当前角色不具备复核队列的读取权限")).toBeVisible();
  // responder 仍具备识别只读分支：识别运行列表正常呈现。
  await gotoSpa(page, withProject("/identification"));
  await expect(identificationRunRow(page, "已完成")).toBeVisible();
});

/**
 * CH-9 D-10 永久解析：复核根不再是独立一级入口，旧根一律落到总览待办页签；
 * 根替换不吞审计与追溯，两条规范地址仍各自到达自己的页面。
 */
test("旧复核根永久解析到总览待办页签，审计与追溯不被根替换吞掉", async ({ page }) => {
  await login(page, server.operatorLogin, todoEntry());
  await expect(reviewQueue(page)).toBeVisible();
  for (const legacy of ["/review", "/review-audit"]) {
    await gotoSpa(page, withProject(legacy));
    await expect.poll(() => new URL(page.url()).pathname).toBe("/overview");
    expect(new URL(page.url()).searchParams.get("tab")).toBe("todo");
    await expect(page.locator('[data-overview-tab="todo"]')).toBeVisible();
    await expect(reviewQueue(page)).toBeVisible();
  }

  // 审计仍到达自己的页面，不被待办页签吞掉。
  await gotoSpa(page, withProject("/review-audit/audit"));
  await expect(page.getByRole("heading", { name: "版本与操作审计", level: 1 })).toBeVisible();
  // 追溯仍按原行为窄解析：无主体只到同工程风险列表。
  await gotoSpa(page, withProject("/review-audit/trace"));
  await expect.poll(() => new URL(page.url()).pathname).toBe("/identification/records");
});

test("旧证据追溯地址：无主体到风险列表；带主体解析到精确风险详情追溯", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/identification/records"));
  // 页签内追溯只在简洁视图呈现：完整视图由同屏检查器承载同一条链，地址本身不变。
  await page.getByRole("button", { name: "简洁视图", exact: true }).click();
  // 无主体：只到同工程风险列表，不猜测任何记录。
  // CH-9：`/review/trace` 不再随旧复核前缀解析，追溯的规范地址是 `/review-audit/trace`。
  await gotoSpa(page, withProject("/review-audit/trace"));
  await page.waitForURL(/\/identification\/records/);
  await expect(page.getByRole("heading", { name: "风险记录", level: 1 })).toBeVisible();

  await gotoSpa(
    page,
    `${withProject("/review-audit/trace")}&subject=${encodeURIComponent(ids().recordAutoId)}`,
  );
  // 窄解析到唯一登记版本并 replace 到规范详情的追溯页签。
  await page.waitForURL(/\/identification\/records\//);
  await expect(page).toHaveURL((url) => url.searchParams.get("tab") === "trace");
  await expect(page).toHaveURL((url) => url.searchParams.get("version") !== null);
  // 简洁视图下页签内追溯入口在位：模式前提成立后再核对链事实。
  await expect(page.locator(".rdp-tabs").getByRole("tab", { name: "追溯链" })).toBeVisible();
  // trace-chain 投影正向闭合（D7）：1–5 号节点（资料段→工序→机理→记录→评估记录）呈现
  // 真实引用；trace-chain 归档语义只返回主体相邻边，6–8 号节点按投影缺席事实如实呈现。
  const intro = page.locator(".et-intro", { hasText: "按资料证据、工序、风险、评估与处置" });
  await expect(intro).toBeVisible();
  const traceCard = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "端到端追溯链", exact: true }) });
  const traceDetails = await openTechnicalDetails(traceCard, "风险记录");
  await expect(traceDetails).toContainText(ids().recordAutoId);
  await expect(traceDetails).toContainText("chapter_1-segment_1");
  await expect(traceDetails).toContainText("PN-EXPAND-02");
  await expect(traceDetails).toContainText("MEC-VDS-017");
  const evidenceButton = page
    .locator(".et-node", { hasText: "资料段标识" })
    .getByRole("button", { name: "查看资料证据", exact: true });
  await expect(evidenceButton).toBeVisible();
  await evidenceButton.click();
  await expect(page.locator(".evidence-drawer")).toContainText("chapter_1-segment_1");
  await page.getByRole("button", { name: "关闭证据抽屉" }).click();
  const recordNode = page.locator(".et-node", { hasText: "标准化风险记录" });
  await expect(recordNode).toContainText("过挖导致地表沉降超限");
  await expect(traceDetails).toContainText(`risk-assessment-record:${ids().completedRunId}:1`);
  for (const kind of ["预警信息", "处置建议", "偏差/校准"]) {
    await expect(page.locator(".et-node--absent", { hasText: kind })).toHaveCount(1);
  }
  await expect(page.getByText("暂无该环节事实")).toHaveCount(3);
});

test("旧追溯入口的非法身份和错版保持同形拒绝", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/identification/records"));
  const subject = encodeURIComponent(ids().recordAutoId);
  for (const selection of [
    `subject=${subject}&version=`,
    `subject=${subject}&version=missing-version`,
    `subject=${subject}&subject=${subject}`,
    "subject=",
  ]) {
    await gotoSpa(page, `${withProject("/review-audit/trace")}&${selection}`);
    await expect(page.locator('[data-page-state="forbidden"]')).toBeVisible();
    await expect(page.locator(".et-chain")).toHaveCount(0);
  }
});

test("工程准备二级入口按业务分组呈现，识别域工序模型无维护入口", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/projects"));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // 工程准备二级入口按三组呈现，组内条目与既有规范地址一一对应。
  const groups = page.locator("[data-nav-group]");
  await expect(groups).toHaveCount(3);
  await expect(groups.locator('a[href^="/projects/context"]')).toHaveCount(1);
  await expect(groups.locator('a[href^="/projects/ingestion-tasks"]')).toHaveCount(1);

  // 识别域的工序模型只读呈现：页面没有任何工序维护入口。
  await page.goto(`${server.origin}${withProject("/identification/process-model")}`);
  const processModel = page.locator('[data-process-model="read-only"]');
  await expect(processModel).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("[data-process-model-node]")).toHaveCount(5);
  await expect(
    processModel.locator('button:not([data-copy-control="true"]):not([data-evidence-link="true"])'),
  ).toHaveCount(0);
});

test("运行记录页：识别运行组与评估处置链运行组均呈现真实运行", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/review/runs"));
  await expect(page.getByText("识别运行", { exact: true }).first()).toBeVisible();
  await expect(
    page.locator(`a[href*="/identification/runs/${encodeURIComponent(ids().completedRunId)}"]`),
  ).toBeVisible();
  await expect(
    page.locator(`a[href*="/identification/runs/${encodeURIComponent(ids().waitingRunId)}"]`),
  ).toBeVisible();
  // risk-overview 投影正向闭合：链运行组呈现所播种运行的 run-summary 行。
  await expect(page.getByText("评估与处置链运行").first()).toBeVisible();
  const chainRow = page
    .locator("tr")
    .filter({ has: page.locator(`a[href*="${encodeURIComponent(ids().chainRunId)}"]`) })
    .first();
  await expect(chainRow).toBeVisible();
  await expect(chainRow.getByText("已完成", { exact: true })).toBeVisible();
  const chainCard = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "评估与处置链运行", exact: true }) });
  const chainDetails = await openTechnicalDetails(chainCard, "链运行");
  await expect(chainDetails).toContainText(ids().chainRunId);
  await expect(chainDetails).toContainText(ids().completedRunId);
});

test("四态骨架：loading 与 error（重试恢复）在真实接缝下可观察", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/identification"));
  await expect(identificationRunRow(page, "已完成")).toBeVisible();

  // loading：延迟 run-list 应答，骨架可见且数据随后真实到达。
  await page.route("**/queries/risk-identification.run-list", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await gotoSpa(page, withProject("/identification/records"));
  await expect(page.getByText("过挖导致地表沉降超限", { exact: true })).toBeVisible();
  await gotoSpa(page, withProject("/identification"));
  await expect(page.locator('[data-page-state="loading"]')).toBeVisible();
  await expect(identificationRunRow(page, "已完成")).toBeVisible();
  await page.unroute("**/queries/risk-identification.run-list");

  // error：中止查询 → 结构化错误码 + 重试；解除后重试恢复真实数据。
  await page.route("**/queries/risk-identification.run-list", (route) => route.abort());
  await gotoSpa(page, withProject("/identification/records"));
  await gotoSpa(page, withProject("/identification"));
  const errorState = page.locator('[data-page-state="error"]');
  await expect(errorState).toBeVisible();
  await page.unroute("**/queries/risk-identification.run-list");
  await errorState.getByRole("button", { name: "重试", exact: true }).click();
  await expect(identificationRunRow(page, "已完成")).toBeVisible();
});

test("识别监控自动刷新有界，耗尽后暂停并可手动刷新", async ({ page }) => {
  const monitor = await server.createIdentificationMonitor();
  const initial = monitor.runRef.reference;
  const path = withProject(`/identification/runs/${encodeURIComponent(initial.entityId)}`);
  await login(page, server.operatorLogin, withProject("/identification"));

  // 登录后再安装可控时钟，并只让运行详情页挂载后的轮询受它控制。
  await page.clock.install();
  let runReads = 0;
  page.on("request", (request) => {
    if (!request.url().endsWith("/queries/risk-identification.run-read")) return;
    if (request.postDataJSON().payload.runId === initial.entityId) runReads += 1;
  });
  await gotoSpa(page, path);
  const monitorCard = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "阶段推进", exact: true }) });
  await expect(monitorCard).toBeVisible();
  await expect.poll(() => runReads).toBeGreaterThan(0);
  const runFacts = await openTechnicalDetails(monitorCard, "启动者");

  for (let refresh = 0; refresh < 6; refresh += 1) {
    const before = runReads;
    await page.clock.runFor(5_000);
    await expect.poll(() => runReads).toBeGreaterThan(before);
  }

  await expect(runFacts).toHaveAttribute("open", "");
  const refreshButton = monitorCard.getByRole("button", { name: "刷新", exact: true });
  await expect(refreshButton).toBeVisible();
  const pausedReads = runReads;
  await page.clock.runFor(30_000);
  await page.waitForTimeout(100);
  expect(runReads).toBe(pausedReads);

  await refreshButton.click();
  await expect.poll(() => runReads).toBe(pausedReads + 1);
});

test("慢于刷新间隔的识别监控单在途推进，精确历史仍固定", async ({ page }) => {
  const monitor = await server.createIdentificationMonitor();
  const initial = monitor.runRef.reference;
  const path = withProject(`/identification/runs/${encodeURIComponent(initial.entityId)}`);
  await login(page, server.operatorLogin, path);
  const monitorCard = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "阶段推进", exact: true }) });
  await expect(monitorCard).toBeVisible();
  const monitorDetails = await openTechnicalDetails(monitorCard, "识别任务");
  await expect(monitorDetails).toContainText(`@${initial.versionId}`);
  const started = Promise.withResolvers();
  let inFlight = 0;
  let maximum = 0;
  await page.route("**/queries/risk-identification.run-read", async (route) => {
    if (route.request().postDataJSON().payload.runId === initial.entityId) {
      inFlight += 1;
      maximum = Math.max(maximum, inFlight);
      started.resolve();
      try {
        await new Promise((resolve) => setTimeout(resolve, 7_000));
        await route.continue();
      } finally {
        inFlight -= 1;
      }
    } else {
      await route.continue();
    }
  });
  await started.promise;
  const completed = await monitor.complete();
  await expect(monitorDetails).toContainText(`@${completed.reference.versionId}`, {
    timeout: 30_000,
  });
  expect(maximum).toBe(1);
  await expect(page.getByText("已完成", { exact: true }).first()).toBeVisible();
  await gotoSpa(page, `${path}&version=${encodeURIComponent(initial.versionId)}`);
  await openTechnicalDetails(monitorCard, "识别任务");
  await expect(monitorDetails).toContainText(`@${initial.versionId}`);
  await expect(page.getByText("运行中", { exact: true }).first()).toBeVisible();
});

test("同主体超过50条真实链边完整分页，后页失败不展示残缺图链", async ({ page }) => {
  const fixture = await startBusinessBrowserServer({ tracePaginationAcceptance: true });
  try {
    const recordId = fixture.identification.recordAutoId;
    const recordPath = `/identification/records/${encodeURIComponent(recordId)}?project=${fixture.projectId}&version=1`;
    await login(page, fixture.operatorLogin, recordPath, fixture);
    // 页签内追溯只在简洁视图呈现：完整视图由同屏检查器承载同一条链，地址本身不变。
    await page.getByRole("button", { name: "简洁视图", exact: true }).click();
    for (const surface of ["trace", "graph"]) {
      let failContinuation = true;
      const pages = [];
      await page.route("**/queries/projection.result-read", async (route) => {
        const payload = route.request().postDataJSON().payload;
        pages.push(payload);
        if (failContinuation && payload.cursor !== undefined) await route.abort();
        else await route.continue();
      });
      const path =
        surface === "trace"
          ? `${recordPath}&tab=trace`
          : `/identification/graph?project=${fixture.projectId}&subject=${encodeURIComponent(recordId)}&version=1`;
      await gotoSpa(page, path);
      await expect(page.locator('[data-page-state="error"]')).toBeVisible();
      await expect(
        page.locator(surface === "trace" ? ".et-chain" : "main .page canvas"),
      ).toHaveCount(0);
      expect(pages[0].limit).toBe(50);
      expect(pages.some((payload) => payload.cursor !== undefined)).toBe(true);
      failContinuation = false;
      pages.length = 0;
      await page.getByRole("button", { name: "重试", exact: true }).click();
      if (surface === "trace") {
        await expect(page.locator(".et-chain")).toBeVisible();
        const traceCard = page
          .locator("section.card")
          .filter({ has: page.getByRole("heading", { name: "端到端追溯链", exact: true }) });
        const traceDetails = await openTechnicalDetails(traceCard, "评估记录");
        await expect(traceDetails).toContainText(
          `risk-assessment-record:${fixture.identification.completedRunId}:`,
        );
      } else {
        await expect(page.locator("main .page canvas")).toBeVisible();
        const graphCard = page
          .locator("section.card")
          .filter({ has: page.getByRole("heading", { name: "关联关系", exact: true }) });
        const graphDetails = await openTechnicalDetails(graphCard, "过挖导致地表沉降超限");
        await expect(graphDetails).toContainText(
          `risk-assessment-record:${fixture.identification.completedRunId}:60`,
        );
      }
      expect(pages.length).toBeGreaterThan(1);
      expect(pages.every((payload) => payload.limit === 50)).toBe(true);
      expect(new Set(pages.map((payload) => JSON.stringify(payload.queryResultRef))).size).toBe(1);
      expect(pages[1].cursor).toBeDefined();
      await page.unroute("**/queries/projection.result-read");
    }
  } finally {
    await fixture.close();
  }
});
