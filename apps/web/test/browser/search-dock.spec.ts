/**
 * CH-9 搜索／待办／精确复核组合验收（SD-R6：SD-S12、SD-S13）。
 *
 * 服务由 business-server.mjs 以真实 PostgreSQL／生产迁移／HTTPS Cookie／正式 dist 启动；
 * 搜索与待办读的是同一批所属来源适配器，本文件不注入任何夹具响应，也不使用静态截图。
 *
 * 九个场景对应用户列出的九项覆盖：
 * 1 五类搜索精确穿透、2 四来源真实未决、3 历史复核直达、4 原命令确认、5 六导航与辅助入口、
 * 6 单域角色、7 撤权、8 后续页、9 独立故障与迟到响应。
 *
 * 「真实未决」需要评估链真实跑过一次：预警、处置任务、评估记录与正式建议都由
 * `workflow.start-run` 命令同步产出；待确认命令由装配在 searchDockAcceptance 下按
 * C08 原方法（startTask → claim → markWaiting）登记。两者都不是界面夹具。
 */
import { expect, test } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";

/** @type {any} */
let server;

/**
 * 由真实命令建立的四类未决事实：
 * - listedWarning / listedRecommendation：保持未决，待办里必须出现；
 * - acknowledgedWarning / adoptedRecommendation：已确认／已采纳，待办里必须不出现；
 * - decidedReview：已决定的复核任务，待办里不出现，精确 URL 仍能打开详情；
 * - waitingCommand / confirmedCommand：待确认与已确认的命令提案。
 */
/** @type {any} */
let fixture;

test.beforeAll(async ({ browser }) => {
  server = await startBusinessBrowserServer({ searchDockAcceptance: true });
  // 验收事实由真实命令写下；beforeAll 里用独立上下文，避免与各用例的页面状态耦合。
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    await login(page, server.operatorLogin, withProject("/overview?tab=todo"));
    fixture = await buildAcceptanceFacts(page);
  } finally {
    await context.close();
  }
}, 900_000);

test.afterAll(async () => {
  await server?.close();
});

test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(30_000);
});

// ---------------------------------------------------------------- 真实读写的公共辅助

/** 深链必须带工程与资料来源声明，否则所属读按「未声明来源」拒绝。 */
const withProject = (path, extraParams = {}) => {
  const [base, existing = ""] = path.split("?");
  const params = new URLSearchParams(existing);
  params.set("project", server.projectId);
  for (const [key, value] of Object.entries(extraParams)) params.set(key, value);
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

/**
 * 登录闸门：会话仍有效时直接落在目标页，只有 401 才出现登录表单。
 * 与 read-only.spec.ts 同一形状（含整页重载后首次点击偶尔落空的第二次提交）。
 */
const loginGate = (page) => page.locator('input[name="loginName"]');

const login = async (page, loginName, targetPath, password = server.accountPassword) => {
  const target = `${server.origin}${targetPath}`;
  await page.goto(target);
  const needsLogin = await loginGate(page)
    .waitFor({ state: "visible", timeout: 30_000 })
    .then(
      () => true,
      () => false,
    );
  if (needsLogin) {
    for (let attempt = 0; attempt < 2 && (await loginGate(page).count()) > 0; attempt += 1) {
      await loginGate(page).fill(loginName);
      await page.getByLabel("密码").fill(password);
      await page.getByRole("button", { name: "登录", exact: true }).click();
      if (attempt === 0)
        await Promise.race([
          loginGate(page).waitFor({ state: "detached", timeout: 10_000 }),
          page.waitForTimeout(10_000),
        ]);
    }
  }
  await expect(loginGate(page)).toHaveCount(0, { timeout: 60_000 });
  const expectedPath = new URL(target).pathname;
  expect(new URL(page.url()).pathname).toBe(expectedPath);
  const fullView = page.getByRole("button", { name: "完整视图", exact: true });
  await fullView.evaluate((button) => button.click());
};

const openDetails = async (details) => {
  if (!(await details.evaluate((node) => node.hasAttribute("open")))) {
    await details.locator("summary").click();
  }
  await expect(details).toHaveAttribute("open", "");
};

const revealIdentifier = async (page, entityId, timeout = 60_000) => {
  await expect(async () => {
    const details = page
      .locator("details.technical-details")
      .filter({ has: page.getByText(entityId, { exact: false }) })
      .first();
    if ((await details.count()) > 0) {
      await openDetails(details);
      await expect(details.getByText(entityId, { exact: false }).first()).toBeVisible();
      return;
    }
    await expect(page.getByText(entityId, { exact: false }).first()).toBeVisible();
  }).toPass({ timeout });
};

/** 浏览器上下文里打真实 HTTP 命令／查询：只有这里才带真实会话 Cookie。 */
const postBranch = (page, branch, envelope, kind) =>
  page.evaluate(
    async ({ branch: targetBranch, envelope: body, kind: envelopeKind, projectId }) => {
      const response = await fetch(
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
      // 工程只在 URL 上；信封是 strict 的，多带 projectId 会被 C30 判为契约不符。
      envelope: { projectId: server.projectId, envelope },
      projectId: server.projectId,
    },
  );

const commandEnvelope = (commandId, payload) => ({
  schemaVersion: "1",
  commandId,
  idempotencyKey: commandId,
  issuedAt: new Date().toISOString(),
  requestedSpatialScopeRefs: [],
  requestedSourceVersionRefs: [],
  payload,
});

const queryEnvelope = (queryId, payload) => ({
  schemaVersion: "1",
  queryId,
  requestedAt: new Date().toISOString(),
  requestedSpatialScopeRefs: [],
  requestedSourceVersionRefs: [],
  payload,
});

/** 真实初评：整条评估子图同步跑完，评估记录／预警／处置任务／正式建议一并落库。 */
const startAssessmentRun = async (page, suffix, riskInput) => {
  const commandId = `spec-ch9-assess-${suffix}`;
  const started = await postBranch(
    page,
    "workflow.start-run",
    commandEnvelope(commandId, {
      ...server.assessStartInput,
      ...(riskInput === undefined ? {} : { riskInput }),
      entryMode: "assess",
    }),
    "commands",
  );
  expect(started.status, `真实初评应被受理：${JSON.stringify(started.body)}`).toBe(200);
};

/** 只认正文读得出的预警：播种链登记的引用在 C26 自有表里没有行（读面如实不可用）。 */
const readableWarnings = async (page) => {
  const catalog = await postBranch(
    page,
    "warning-response.read",
    queryEnvelope("spec-ch9-warning-catalog", { operation: "warning-catalog", pageSize: 50 }),
    "queries",
  );
  expect(catalog.status, JSON.stringify(catalog.body)).toBe(200);
  const readable = [];
  for (const item of catalog.body?.result?.items ?? []) {
    const record = await postBranch(
      page,
      "warning-response.read",
      queryEnvelope(`spec-ch9-warning-${item.warningRecordRef.reference.entityId}`, {
        operation: "warning-read",
        warningRecordRef: item.warningRecordRef,
      }),
      "queries",
    );
    if (record.status === 200 && record.body?.kind === "succeeded")
      readable.push(record.body.result);
  }
  return readable;
};

const recommendationFor = async (page, taskRef) => {
  const relations = await postBranch(
    page,
    "warning-response.read",
    queryEnvelope(`spec-ch9-relations-${taskRef.reference.entityId}`, {
      operation: "task-relations",
      warningResponseTaskRef: taskRef,
      relationKind: "recommendation",
    }),
    "queries",
  );
  expect(relations.status, JSON.stringify(relations.body)).toBe(200);
  const refs = relations.body?.result?.relations?.refs ?? [];
  expect(refs.length, "真实初评应产出正式建议").toBeGreaterThan(0);
  return refs[0];
};

/**
 * 建立本文件全部用例共享的真实事实。每一步都是公开命令，没有直接改表。
 */
const buildAcceptanceFacts = async (page) => {
  // 运行 A：默认风险记录。它的预警与建议保持未决，是待办四来源里的真实事项。
  await startAssessmentRun(page, "a", server.assessStartInput.riskInput);
  const warningsA = await readableWarnings(page);
  expect(warningsA.length, "运行 A 应产出可读预警").toBeGreaterThan(0);
  // C27 的正式建议由确认驱动：先确认运行 A 的预警，再读它产出的未决建议。
  // 这条建议保持未决，是待办「建议」来源的真实事项；它的预警则作为「已确认不收录」。
  const acknowledgedWarningA = warningsA.at(-1);
  const acknowledgedA = await postBranch(
    page,
    "warning-response.acknowledge",
    commandEnvelope(
      `spec-ch9-acknowledge-a-${acknowledgedWarningA.warningRecordRef.reference.entityId}`,
      {
        warningRecordRef: acknowledgedWarningA.warningRecordRef,
        warningResponseTaskRef: acknowledgedWarningA.taskRef,
      },
    ),
    "commands",
  );
  expect(acknowledgedA.status, JSON.stringify(acknowledgedA.body)).toBe(200);
  const listedRecommendation = await recommendationFor(page, acknowledgedWarningA.taskRef);

  // 运行 B：另一条风险输入的预警保持未确认，是待办「预警」来源的真实事项。
  const knownA = new Set(warningsA.map((warning) => warning.warningRecordRef.reference.entityId));
  await startAssessmentRun(page, "b", await server.registerExternalRiskEvent("ch9-listed"));
  const warningsB = await readableWarnings(page);
  const listedWarning = warningsB.find(
    (warning) => !knownA.has(warning.warningRecordRef.reference.entityId),
  );
  expect(listedWarning, "运行 B 应产出另一条可读预警").toBeTruthy();

  // 运行 C：第三条风险输入的预警与建议分别被确认／采纳，用来证明「已处理的未决不收录」。
  await startAssessmentRun(page, "c", await server.registerExternalRiskEvent("ch9-acknowledged"));
  const warningsC = await readableWarnings(page);
  const decidedWarning = warningsC.find(
    (warning) =>
      !knownA.has(warning.warningRecordRef.reference.entityId) &&
      warning.warningRecordRef.reference.entityId !==
        listedWarning.warningRecordRef.reference.entityId,
  );
  expect(decidedWarning, "运行 C 应产出第三条可读预警").toBeTruthy();
  const acknowledged = await postBranch(
    page,
    "warning-response.acknowledge",
    commandEnvelope(`spec-ch9-acknowledge-${decidedWarning.warningRecordRef.reference.entityId}`, {
      warningRecordRef: decidedWarning.warningRecordRef,
      warningResponseTaskRef: decidedWarning.taskRef,
    }),
    "commands",
  );
  expect(acknowledged.status, JSON.stringify(acknowledged.body)).toBe(200);
  const decidedRecommendation = await recommendationFor(page, decidedWarning.taskRef);
  {
    const adopted = await postBranch(
      page,
      "warning-response.adopt-recommendation",
      commandEnvelope(`spec-ch9-adopt-${decidedRecommendation.reference.entityId}`, {
        responseRecommendationRef: decidedRecommendation,
        decision: "adopted",
        reasonCode: "spec-ch9-adopted",
        preActionMonitoringSnapshotRef: server.settlementMonitoringSnapshotRef,
      }),
      "commands",
    );
    expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
  }

  // 已决定的复核任务：用种子里的第一条分页任务走原决定命令，历史直达与「不收录」共用它。
  const decidedReview = server.searchDock.pagedReviewTasks[0];
  const decided = await postBranch(
    page,
    "review-audit.decide-review",
    commandEnvelope(`spec-ch9-decide-${decidedReview.reference.entityId}`, {
      reviewTaskRef: decidedReview,
      targetRef: decidedReview.targetRef,
      decision: { reviewType: "identification-group", kind: "approve-unchanged" },
      reasonCode: "spec-ch9-decided",
    }),
    "commands",
  );
  expect(decided.status, JSON.stringify(decided.body)).toBe(200);

  // 已确认的命令提案：原 C08 确认路径 + 本装配记录的确定性执行端口。
  const [waitingCommand, confirmedSeed] = server.searchDock.commandTasks;
  const confirmedCommand = confirmedSeed;
  const confirmed = await postBranch(
    page,
    "agent-task.confirm-command",
    commandEnvelope(`spec-ch9-confirm-${confirmedSeed.proposalRef.reference.entityId}`, {
      agentTaskRef: confirmedSeed.taskRef,
      commandProposalRef: confirmedSeed.proposalRef,
      confirmation: "confirmed",
    }),
    "commands",
  );
  expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
  {
    expect(
      server.searchDock.executedCommands.some(
        (proposal) =>
          proposal.entityId === confirmedSeed.proposalRef.reference.entityId &&
          proposal.versionId === confirmedSeed.proposalRef.reference.versionId,
      ),
      "确认必须经原 C08 执行端口，且执行的是同一提案版本",
    ).toBe(true);
  }

  return {
    listedWarning,
    listedRecommendation,
    acknowledgedWarning: decidedWarning,
    adoptedRecommendation: decidedRecommendation,
    decidedReview,
    waitingCommand,
    confirmedCommand,
  };
};

// ---------------------------------------------------------------- 搜索面板辅助

const searchPanel = (page) => page.locator("[data-search-panel]");

/** 打开搜索：优先真实键盘手势 Ctrl+K；已打开时保持原样。 */
const openSearch = async (page, { keyboard = false } = {}) => {
  if ((await searchPanel(page).count()) === 0) {
    if (keyboard) {
      // 整页导航后外壳尚未挂载时首个按键会被丢掉：重试直到面板真的出现。
      await expect(async () => {
        await page.keyboard.press("Control+k");
        await expect(searchPanel(page)).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
    } else {
      await page.locator("[data-search-trigger]").click();
    }
  }
  await expect(searchPanel(page)).toBeVisible();
  await expect(searchPanel(page).locator("[data-search-input]")).toBeVisible();
};

const closeSearch = async (page) => {
  if ((await searchPanel(page).count()) === 0) return;
  await searchPanel(page).getByRole("button", { name: "关闭搜索", exact: true }).click();
  await expect(searchPanel(page)).toHaveCount(0);
};

/**
 * 输入关键词（可选类型筛选）并等到这一关键词的读取真的返回。
 * 以网络应答为落定判据：面板在防抖前仍显示 idle 占位，只看 DOM 会把占位当成结果。
 */
const search = async (page, keyword, objectType) => {
  await openSearch(page);
  const panel = searchPanel(page);
  if (objectType !== undefined) {
    // 类型筛选是五个精确种类加「全部」；选项值就是契约取值。
    await expect(panel.locator(`[data-search-type="${objectType}"]`)).toHaveCount(1);
    await panel.locator("[data-search-type-filter]").selectOption(objectType);
  }
  const settled = page.waitForResponse(
    (response) => {
      if (!response.url().includes("/queries/projection.search")) return false;
      const payload = response.request().postDataJSON()?.payload ?? {};
      return payload.keyword === keyword && payload.objectType === objectType;
    },
    { timeout: 60_000 },
  );
  await panel.locator("[data-search-input]").fill(keyword);
  // 被取消的请求不会产生应答；调用方随后自行断言面板的真实状态。
  const response = await settled.catch(() => undefined);
  await expect(panel.locator('[data-search-state="loading"]')).toHaveCount(0, {
    timeout: 60_000,
  });
  const body = response === undefined ? undefined : await response.json();
  // 来源状态只存在于读取结果里：面板仅在技术失败（complete=false）时列出它，
  // 被拒来源按「不披露存在性」不进入界面，因此来源判权只能看真实应答。
  return { panel, result: body?.result };
};

/** 把结果里的来源状态收敛成「对象类型 → ready／forbidden／unavailable」。 */
const sourceStates = (result) =>
  Object.fromEntries(
    Object.entries(result?.sources ?? {}).map(([kind, status]) => [kind, status.kind]),
  );

/**
 * 现场处置角色的来源视图：它没有资料目录（engineering-data.source-catalog）与
 * 复核（review-audit.queue-read）两个来源的分支，其余三个来源照常可读。
 */
const RESPONDER_SOURCE_STATES = {
  "standardized-risk-record": "ready",
  "source-version": "forbidden",
  "warning-response-task": "ready",
  "review-task": "forbidden",
  "risk-assessment-record": "ready",
};

const resultHrefs = (panel) =>
  panel
    .locator("[data-search-result]")
    .evaluateAll((items) => items.map((item) => item.getAttribute("href")));

// ---------------------------------------------------------------- 待办辅助

const todoSource = (page, source) => page.locator(`[data-todo-source="${source}"]`).first();

const waitTodoSettled = async (page, source) => {
  await expect
    .poll(async () => todoSource(page, source).getAttribute("data-todo-state"), {
      timeout: 60_000,
    })
    .not.toBe("loading");
  return todoSource(page, source);
};

/**
 * 读完一个来源的全部分页：来源按自己的页大小与顺序分页，续页只追加。
 * 未决事实可能落在后续页，因此「出现／不收录」必须在读完全部页之后判定。
 */
const readTodoSourceToEnd = async (page, source) => {
  for (;;) {
    const block = await waitTodoSettled(page, source);
    const next = block.locator("[data-todo-continue]");
    if ((await next.count()) === 0) return block;
    const before = await block.locator("[data-todo-item]").count();
    await next.click();
    await expect
      .poll(async () => block.locator("[data-todo-item]").count(), { timeout: 60_000 })
      .toBeGreaterThan(before);
  }
};

/** 命令待办项的详情链接：待办只给原任务精确地址，不带任何自造跳转参数。 */
const commandItemHref = async (page, proposalEntityId) => {
  const source = await waitTodoSettled(page, "commands");
  const item = source.locator("[data-todo-item]", { hasText: proposalEntityId });
  await expect(item).toHaveCount(1);
  const href = await item.getByRole("link", { name: "详情" }).getAttribute("href");
  expect(href).toBeTruthy();
  return href;
};

// ---------------------------------------------------------------- 场景

test("五类搜索精确穿透：键盘搜索命中各自类型的原版本并打开精确承载", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/overview?tab=todo"));
  const cases = [
    {
      kind: "standardized-risk-record",
      entityId: server.identification.recordAutoId,
      versionId: "1",
      pathPrefix: "/identification/records/",
    },
    {
      kind: "source-version",
      entityId: server.sourceAVersionEntityId,
      pathPrefix: "/projects/documents/",
    },
    {
      kind: "warning-response-task",
      entityId: fixture.listedWarning.taskRef.reference.entityId,
      versionId: fixture.listedWarning.taskRef.reference.versionId,
      pathPrefix: "/warnings/tasks/",
    },
    {
      kind: "review-task",
      entityId: server.identification.pendingTask.reference.entityId,
      versionId: server.identification.pendingTask.reference.versionId,
      pathPrefix: "/review-audit/tasks/",
    },
    {
      kind: "risk-assessment-record",
      entityId: fixture.listedWarning.assessmentRecordRef.reference.entityId,
      versionId: fixture.listedWarning.assessmentRecordRef.reference.versionId,
      pathPrefix: "/assessment/records/",
    },
  ];
  for (const item of cases) {
    // 第一次用真实键盘手势打开，之后面板仍可用同一入口。
    await openSearch(page, { keyboard: true });
    const { panel } = await search(page, item.entityId, item.kind);
    // 命中按精确引用定位：摘要不承载实体标识，引用才是可观察的精确事实。
    const hit = panel.locator(
      `[data-search-result-kind="${item.kind}"][data-search-result-ref="${item.entityId}"]`,
    );
    await expect(hit).toHaveCount(1);
    const href = await hit.getAttribute("href");
    expect(href).toBeTruthy();
    const target = new URL(href, "https://placeholder.invalid");
    expect(target.pathname.startsWith(item.pathPrefix)).toBe(true);
    const version = target.searchParams.get("version");
    expect(version, `${item.kind} 命中必须携带精确版本`).toBeTruthy();
    if (item.versionId !== undefined)
      expect(version, `${item.kind} 命中版本不得换成最新版本`).toBe(item.versionId);
    await hit.click();
    await page.waitForURL(
      (url) =>
        url.pathname.startsWith(item.pathPrefix) && url.searchParams.get("version") === version,
      { timeout: 60_000 },
    );
    // 精确承载真的读出了同一个对象与同一版本，而不是落在目录或最新版本上。
    expect(new URL(page.url()).searchParams.get("version")).toBe(version);
    await revealIdentifier(page, item.entityId);
    if (item.kind === "review-task") await page.getByRole("button", { name: "关闭复核" }).click();
  }
});

test("搜索空结果与键盘退出：空命中明确反馈，Escape 一次关闭并归还焦点", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/overview?tab=todo"));
  const { panel, result } = await search(page, "ch9-empty-no-such-record-zz");
  expect(result.complete).toBe(true);
  expect(result.items).toEqual([]);
  await expect(panel.locator('[data-search-state="empty"]')).toBeVisible();
  expect(await panel.evaluate((element) => element.matches(":modal"))).toBe(true);
  await panel.locator("[data-search-input]").focus();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-search-panel]")).toHaveCount(0);
  await expect(page.locator("[data-search-trigger]")).toBeFocused();
});

test("四来源真实未决：各来源只列自己的未决事项，已处理事实不收录", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/overview?tab=todo"));
  await expect(page.locator('[data-overview-tab="todo"]')).toBeVisible();

  for (const source of ["reviews", "warnings", "commands", "recommendations"]) {
    const block = await waitTodoSettled(page, source);
    await expect(block).toHaveAttribute("data-todo-state", "ready");
    await expect(block.locator("[data-todo-page-count]")).toBeVisible();
    await expect(block.locator("[data-todo-item]").first()).toBeVisible();
  }

  // 未决事实出现；已处理事实（已决定／已确认／已确认命令／已采纳）不出现。
  // 每个来源先读完自己的全部分页，再按精确引用判定：「不在第一页」不等于不收录。
  const reviews = await readTodoSourceToEnd(page, "reviews");
  const warnings = await readTodoSourceToEnd(page, "warnings");
  const commands = await readTodoSourceToEnd(page, "commands");
  const recommendations = await readTodoSourceToEnd(page, "recommendations");
  await expect(
    reviews.locator(
      `[data-todo-item-ref="${server.identification.pendingTask.reference.entityId}"]`,
    ),
  ).toHaveCount(1);
  await expect(
    warnings.locator(
      `[data-todo-item-ref="${fixture.listedWarning.warningRecordRef.reference.entityId}"]`,
    ),
  ).toHaveCount(1);
  await expect(
    recommendations.locator(
      `[data-todo-item-ref="${fixture.listedRecommendation.reference.entityId}"]`,
    ),
  ).toHaveCount(1);
  await expect(
    commands.locator("[data-todo-item]", {
      hasText: fixture.waitingCommand.proposalRef.reference.entityId,
    }),
  ).toHaveCount(1);

  await expect(reviews, "已决定的复核任务不得进入待办").not.toContainText(
    fixture.decidedReview.reference.entityId,
  );
  await expect(warnings, "已确认的预警不得进入待办").not.toContainText(
    fixture.acknowledgedWarning.warningRecordRef.reference.entityId,
  );
  await expect(commands, "已确认的命令提案不得进入待办").not.toContainText(
    fixture.confirmedCommand.proposalRef.reference.entityId,
  );
  await expect(recommendations, "已采纳的建议不得进入待办").not.toContainText(
    fixture.adoptedRecommendation.reference.entityId,
  );

  // 停靠双页签是同一份待办内容的第二个入口。
  const openDock = page.getByRole("button", { name: "打开停靠区" });
  if (await openDock.isVisible()) await openDock.click();
  await expect(page.locator('[data-dock-tab="todo"]')).toBeVisible();
  await expect(page.locator('[data-dock-tab="agent"]')).toBeVisible();
});

/**
 * S05：四个来源按两个语义组并列，逐来源独立计数且不给出跨来源合计；
 * 处置类条目给出风险主线标识，详情链接指向风险聚合后的规范承载并保留精确版本。
 */
test("待办四来源并列且不合并计数，处置类条目指向规范承载", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/overview?tab=todo"));

  // 两个语义组并列：每组两个来源，各来源一个自己的计数位，不存在跨来源合计位。
  for (const group of ["reviews", "execute"]) {
    const groupNode = page.locator(`[data-todo-group="${group}"]`).first();
    await expect(groupNode.locator("[data-todo-source]")).toHaveCount(2);
    await expect(groupNode.locator("[data-todo-page-count]")).toHaveCount(2);
  }

  // 逐来源独立计数：每个来源的计数等于该来源自己的条目数。
  for (const source of ["reviews", "warnings", "commands", "recommendations"]) {
    const block = await waitTodoSettled(page, source);
    await expect(block).toHaveAttribute("data-todo-state", "ready");
    const size = await block.locator("[data-todo-page-count]").getAttribute("data-todo-page-size");
    expect(size, "每个来源必须各自给出本页条数").toBeTruthy();
    const items = await block.locator("[data-todo-item]").count();
    expect(Number(size), "来源计数必须等于该来源自己的条目数").toBe(items);
  }

  // 处置类条目：风险主线标识与规范承载地址成套给出。
  const warnings = await waitTodoSettled(page, "warnings");
  const warningItem = warnings.locator("[data-todo-item]", {
    hasText: fixture.listedWarning.warningRecordRef.reference.entityId,
  });
  await expect(warningItem).toHaveCount(1);
  const mainline = warningItem.locator("[data-todo-mainline]");
  await expect(mainline).toHaveCount(1);
  expect(await mainline.getAttribute("data-todo-mainline-ref")).toBe(
    fixture.listedWarning.taskRef.reference.entityId,
  );
  const warningHref = await warningItem.getByRole("link", { name: "详情" }).getAttribute("href");
  const warningTarget = new URL(warningHref, "https://placeholder.invalid");
  expect(warningTarget.pathname).toBe(
    `/warnings/tasks/${encodeURIComponent(fixture.listedWarning.taskRef.reference.entityId)}`,
  );
  expect(warningTarget.searchParams.get("version")).toBe(
    fixture.listedWarning.taskRef.reference.versionId,
  );
  expect(warningTarget.searchParams.get("tab")).toBe("warning");
  expect(warningTarget.searchParams.get("recordKind")).toBe("warning-record");
  expect(warningTarget.searchParams.get("recordId")).toBe(
    fixture.listedWarning.warningRecordRef.reference.entityId,
  );
  expect(warningTarget.searchParams.get("recordVersion")).toBe(
    fixture.listedWarning.warningRecordRef.reference.versionId,
  );

  const recommendations = await waitTodoSettled(page, "recommendations");
  const recommendationItem = recommendations.locator("[data-todo-item]", {
    hasText: fixture.listedRecommendation.reference.entityId,
  });
  await expect(recommendationItem).toHaveCount(1);
  const recommendationMainline = recommendationItem.locator("[data-todo-mainline]");
  await expect(recommendationMainline).toHaveCount(1);
  expect(await recommendationMainline.getAttribute("data-todo-mainline-ref")).toBeTruthy();
  const recommendationHref = await recommendationItem
    .getByRole("link", { name: "详情" })
    .getAttribute("href");
  const recommendationTarget = new URL(recommendationHref, "https://placeholder.invalid");
  expect(recommendationTarget.pathname.startsWith("/warnings/tasks/")).toBe(true);
  expect(recommendationTarget.searchParams.get("version")).toBeTruthy();
  expect(recommendationTarget.searchParams.get("tab")).toBe("recommendation");
  expect(recommendationTarget.searchParams.get("recordKind")).toBe("response-recommendation");
  expect(recommendationTarget.searchParams.get("recordId")).toBe(
    fixture.listedRecommendation.reference.entityId,
  );
  expect(recommendationTarget.searchParams.get("recordVersion")).toBe(
    fixture.listedRecommendation.reference.versionId,
  );
});

test("历史复核直达：已决定的复核任务按精确 URL 打开详情且不提供决定", async ({ page }) => {
  const taskId = fixture.decidedReview.reference.entityId;
  const versionId = fixture.decidedReview.reference.versionId;
  await login(
    page,
    server.operatorLogin,
    withProject(`/review-audit/tasks/${encodeURIComponent(taskId)}`, { version: versionId }),
  );

  // 不再是队列，而是同一份精确复核正文的全屏承载。
  await expect(page.locator("[data-review-overlay]")).toBeVisible();
  const detail = page.locator("[data-review-detail]");
  await expect(detail).toHaveAttribute("data-review-status", "decided");
  await expect(detail).toHaveAttribute("data-review-type", "identification-group");
  expect(new URL(page.url()).pathname).toBe(`/review-audit/tasks/${encodeURIComponent(taskId)}`);
  expect(new URL(page.url()).searchParams.get("version")).toBe(versionId);

  // 已决定任务不提供任何可提交决定：每种分支都在，但全部不可提交。
  const decisions = detail.locator("[data-review-decision]");
  expect(await decisions.count()).toBeGreaterThan(0);
  for (const item of await decisions.all())
    await expect(item.locator("button").first()).toBeDisabled();
});

test("原命令确认：打开待确认命令零写命令，确认走原确认路径且提案版本不变", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/overview?tab=todo"));
  const proposalEntityId = fixture.waitingCommand.proposalRef.reference.entityId;
  const href = await commandItemHref(page, proposalEntityId);
  const target = new URL(href, server.origin);
  expect(target.pathname).toBe(
    `/agent/tasks/${encodeURIComponent(fixture.waitingCommand.taskRef.reference.entityId)}`,
  );

  const commands = [];
  const onRequest = (request) => {
    if (request.url().includes("/commands/")) commands.push(request.url());
  };
  page.on("request", onRequest);
  try {
    expect(target.searchParams.get("taskVersion")).toBe(
      fixture.waitingCommand.taskRef.reference.versionId,
    );
    await page
      .locator(`a[href=${JSON.stringify(href)}]`)
      .first()
      .click();
    const content = page.locator("[data-agent-task-content]");
    await expect(content).toBeVisible({ timeout: 60_000 });
    // 待确认提案以独立确认卡呈现：目标对象、精确版本、预期效果与外部副作用。
    const card = page.locator('[data-assistant-proposal-card="true"]');
    await expect(card).toHaveCount(1, { timeout: 60_000 });
    // 页面给出的提案版本就是种子里登记的那个版本；后面确认后必须一字不差。
    const proposalVersion = fixture.waitingCommand.proposalRef.reference.versionId;
    await expect(card).toHaveAttribute("data-assistant-proposal-version", proposalVersion);
    await expect(card).toContainText(proposalEntityId);
    // 卡内只有该提案自身的确认与拒绝两个动作，没有第二个审批决定。
    expect(await card.locator("[data-assistant-decision]").count()).toBe(2);
    await card.getByRole("button", { name: "确认执行", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "确认执行助手提案", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "确认执行助手提案", exact: true })).toHaveCount(
      0,
    );
  } finally {
    page.off("request", onRequest);
  }
  expect(commands, "打开待确认命令不得发出任何写命令").toHaveLength(0);

  await page.getByRole("button", { name: "确认执行", exact: true }).click();
  const confirmation = page.getByRole("dialog", { name: "确认执行助手提案", exact: true });
  await confirmation.getByRole("checkbox").check();
  const submitted = page.waitForResponse((response) =>
    response.url().includes("/commands/agent-task.confirm-command"),
  );
  await confirmation.getByRole("button", { name: "确认提交", exact: true }).click();
  const confirmed = await submitted;
  expect(confirmed.status(), JSON.stringify(await confirmed.json())).toBe(200);
  expect(confirmed.request().postDataJSON().payload.commandProposalRef).toEqual(
    fixture.waitingCommand.proposalRef,
  );
  {
    const executed = server.searchDock.executedCommands.find(
      (proposal) => proposal.entityId === proposalEntityId,
    );
    expect(executed, "确认必须到达原命令执行端口").toBeTruthy();
    expect(executed.versionId, "执行不得换用别的提案版本").toBe(
      fixture.waitingCommand.proposalRef.reference.versionId,
    );

    // 已确认后待办不再把它当未决事项。
    await page.goto(`${server.origin}${withProject("/overview?tab=todo")}`);
    await waitTodoSettled(page, "commands");
    await expect(todoSource(page, "commands")).not.toContainText(proposalEntityId);
  }
});

test("分组导航与辅助入口：复核根不是一级入口，旧根永久解析到待办，治理条目位各自可达", async ({
  page,
}) => {
  await login(page, server.operatorLogin, withProject("/overview?tab=todo"));
  const nav = page.locator('nav[aria-label="业务导航"] [data-navigation]');
  // 不钉导航数量与文案：那是实现细节。钉的是「复核根不是一级入口」这一行为事实。
  await expect(nav.first()).toBeVisible({ timeout: 60_000 });
  // 一级导航里没有任何指向旧复核根的入口；复核与审计不是独立的一级入口。
  expect(
    await nav.evaluateAll((items) =>
      items.map((item) => item.getAttribute("href") ?? "").filter((href) => href !== ""),
    ),
  ).not.toContain("/review-audit");
  // 分组导航：完整视图追加三个治理条目位，其中审计与追溯指向自己的承载。
  await expect(page.locator('[data-navigation="governance-mechanism"]')).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.locator('[data-navigation="governance-members"]')).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.locator('[data-navigation="governance-audit"]')).toBeVisible({
    timeout: 60_000,
  });
  // 单元与工序承载已交付：条目位渲染入口并指向规范承载。
  await expect(page.locator('[data-navigation="scope"]')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-navigation="scope"]')).toHaveAttribute("href", "/scope");

  // 旧根：两条都永久解析到总览的待办页签。
  for (const legacy of ["/review-audit", "/review"]) {
    await page.goto(`${server.origin}${withProject(`${legacy}?tab=runs`, {})}`);
    await page.waitForURL(
      (url) => url.pathname === "/overview" && url.searchParams.get("tab") === "todo",
      { timeout: 60_000 },
    );
    await expect(page.locator('[data-overview-tab="todo"]')).toBeVisible();
  }

  // 子路径不被根解析吞掉：审计与追溯仍解析到自己的承载。
  await page.goto(`${server.origin}${withProject("/review-audit/audit")}`);
  await expect(page.getByRole("heading", { name: "版本与操作审计", level: 1 })).toBeVisible({
    timeout: 60_000,
  });
  expect(new URL(page.url()).pathname).toBe("/review-audit/audit");

  // 无主体的旧追溯地址永久解析到风险记录列表（自身的规范目标），而不是待办。
  await page.goto(`${server.origin}${withProject("/review-audit/trace")}`);
  await expect(page).toHaveURL((url) => url.pathname === "/identification/records", {
    timeout: 60_000,
  });

  // 辅助入口：Agent 与系统管理不在六项一级导航里，但仍作为独立入口可达。
  await page.goto(`${server.origin}${withProject("/agent")}`);
  await expect(page.getByRole("heading", { name: "智能助手工作台", level: 1 })).toBeVisible({
    timeout: 60_000,
  });
});

test("单域角色：现场处置角色仍可达本域，六导航不成为权限交集", async ({ page }) => {
  await login(page, server.responderLogin, withProject("/warnings"));
  // 本域承载可达。
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
  expect(new URL(page.url()).pathname).toBe("/warnings");

  // 一级导航按各自能力判定：该角色看不到任何被拒的入口，
  // 导航不是其余来源的权限交集（不钉导航数量与文案）。
  await expect(page.locator('nav[aria-label="业务导航"] [data-navigation]').first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.locator('[data-navigation-state="denied"]')).toHaveCount(0);

  // 待办按来源独立裁剪：本域（预警／建议）可用，复核与命令来源无权但不清空待办。
  await page.goto(`${server.origin}${withProject("/overview?tab=todo")}`);
  for (const source of ["warnings", "recommendations"]) {
    const block = await waitTodoSettled(page, source);
    await expect(block).toHaveAttribute("data-todo-state", "ready");
  }
  await expect(todoSource(page, "reviews")).toHaveAttribute("data-todo-state", "forbidden");
  await expect(todoSource(page, "commands")).toHaveAttribute("data-todo-state", "forbidden");

  // 入口资格不隐含来源读权：该角色没有资料目录与复核两个来源的分支，其余三个来源
  // 照常返回真实命中，且没有任何来源技术故障。被拒来源不进入界面（不披露存在性），
  // 因此来源判权以真实读取结果为据。
  const { panel, result } = await search(page, fixture.listedWarning.taskRef.reference.entityId);
  await expect(
    panel.locator('[data-search-result-kind="warning-response-task"]').first(),
  ).toBeVisible();
  expect(sourceStates(result)).toEqual(RESPONDER_SOURCE_STATES);
});

test("撤权：一个来源的授权撤回后只有该来源失败，其余来源继续可用", async ({ page }) => {
  const keyword = fixture.listedWarning.taskRef.reference.entityId;
  await login(page, server.viewerLogin, withProject("/overview?tab=todo"));

  // 撤权前：五个来源全部可读，且没有任何来源技术故障。
  const before = await search(page, keyword);
  await expect(
    before.panel.locator('[data-search-result-kind="warning-response-task"]').first(),
  ).toBeVisible({ timeout: 60_000 });
  expect(sourceStates(before.result)).toEqual({
    "standardized-risk-record": "ready",
    "source-version": "ready",
    "warning-response-task": "ready",
    "review-task": "ready",
    "risk-assessment-record": "ready",
  });
  await closeSearch(page);

  // 真实 C06 成员改写：查看者改为只有现场处置角色，资料目录来源（唯一使用
  // `engineering-data.source-catalog` 的来源）因此失去读权；预警等来源不受影响。
  await server.setViewerMembershipStatus("active", ["field-responder"]);
  try {
    await page.goto(`${server.origin}${withProject("/overview?tab=todo")}`);
    const { panel, result } = await search(page, keyword);
    await expect(
      panel.locator('[data-search-result-kind="warning-response-task"]').first(),
      "撤权只影响被撤回的来源",
    ).toBeVisible({ timeout: 60_000 });
    // 该角色没有资料目录与复核两个来源的分支：恰两个来源被拒，且不是技术故障。
    expect(sourceStates(result)).toEqual(RESPONDER_SOURCE_STATES);

    // 待办同样按来源独立裁剪：复核来源失去读权，其它来源仍可读。
    await page.goto(`${server.origin}${withProject("/overview?tab=todo")}`);
    await expect(todoSource(page, "reviews")).toHaveAttribute("data-todo-state", "forbidden");
    await expect(todoSource(page, "warnings")).toHaveAttribute("data-todo-state", "ready");
  } finally {
    await server.setViewerMembershipStatus("active", ["business-viewer"]);
  }
});

test("后续页：搜索与待办各自的「继续」真实读取下一页且不漏不重", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/overview?tab=todo"));

  // 搜索：24 条同关键词复核任务超过默认页大小 20。
  const { panel: firstPanel } = await search(page, "ch9-page", "review-task");
  await expect(firstPanel.locator("[data-search-result]")).toHaveCount(20);
  await expect(firstPanel.locator("[data-search-page-count]")).toContainText("20");
  const firstPage = await resultHrefs(firstPanel);
  expect(new Set(firstPage).size).toBe(firstPage.length);

  const continueButton = firstPanel.locator("[data-search-continue]");
  await expect(continueButton).toBeVisible();
  await continueButton.click();
  await expect
    .poll(async () => (await searchPanel(page).locator("[data-search-result]").count()) ?? 0, {
      timeout: 60_000,
    })
    .toBeGreaterThan(0);
  const secondPage = await resultHrefs(searchPanel(page));
  // CH-9：续页在既有结果后追加——第一页命中仍在，且追加后没有重复项。
  for (const href of firstPage) expect(secondPage).toContain(href);
  expect(secondPage.length, "续页必须追加而非替换").toBeGreaterThan(firstPage.length);
  expect(new Set(secondPage).size, "追加后不得出现重复命中").toBe(secondPage.length);
  await expect(searchPanel(page).locator("[data-search-page-count]")).not.toContainText("20");
  await closeSearch(page);

  // 待办：复核来源同样超过一页（种子 6 条 + 验收 24 条 − 1 条已决定）。
  await page.goto(`${server.origin}${withProject("/overview?tab=todo")}`);
  const source = await waitTodoSettled(page, "reviews");
  const firstItems = await source
    .locator("[data-todo-item]")
    .evaluateAll((items) => items.map((item) => item.textContent));
  expect(firstItems.length).toBe(20);
  await source.locator("[data-todo-continue]").click();
  await expect
    .poll(
      async () => (await todoSource(page, "reviews").locator("[data-todo-item]").count()) ?? 0,
      { timeout: 60_000 },
    )
    .toBeGreaterThan(firstItems.length);
  const secondItems = await todoSource(page, "reviews")
    .locator("[data-todo-item]")
    .evaluateAll((items) => items.map((item) => item.textContent));
  // CH-9：待办续页同样在既有事项后追加，且追加后没有重复事项。
  for (const item of firstItems) expect(secondItems).toContain(item);
  expect(secondItems.length, "待办续页必须追加而非替换").toBeGreaterThan(firstItems.length);
  expect(new Set(secondItems).size, "追加后不得出现重复事项").toBe(secondItems.length);
});

test("独立故障与迟到响应：中止一个来源不影响其它来源，被取代关键词的迟到响应不复活旧结果", async ({
  page,
}) => {
  await login(page, server.operatorLogin, withProject("/overview?tab=todo"));

  // 独立故障：只中止「预警」来源的待办读，其余三个来源必须照常可用。
  await page.route("**/queries/review-todo.read", async (route) => {
    const payload = route.request().postDataJSON()?.payload ?? {};
    if (payload.source === "warnings") {
      await route.abort();
      return;
    }
    await route.continue();
  });
  await page.reload();
  const warnings = await waitTodoSettled(page, "warnings");
  await expect(warnings).toHaveAttribute("data-todo-state", /^(error|unavailable)$/);
  for (const source of ["reviews", "commands", "recommendations"]) {
    const block = await waitTodoSettled(page, source);
    await expect(block).toHaveAttribute("data-todo-state", "ready");
  }
  await page.unroute("**/queries/review-todo.read");

  // 迟到响应：故意把旧关键词的应答压住，输入新关键词后再放行。
  // 代次守卫必须丢弃旧应答——面板只能呈现新关键词的结果。
  const gate = Promise.withResolvers();
  const firstRequestStarted = Promise.withResolvers();
  await page.route("**/queries/projection.search", async (route) => {
    const payload = route.request().postDataJSON()?.payload ?? {};
    if (payload.keyword !== "ch9-page") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    firstRequestStarted.resolve();
    await gate.promise;
    await route.fulfill({ response }).catch(() => undefined);
  });
  try {
    await openSearch(page);
    const panel = searchPanel(page);
    await panel.locator("[data-search-type-filter]").selectOption("review-task");
    await panel.locator("[data-search-input]").fill("ch9-page");
    await firstRequestStarted.promise;
    // 同一面板输入新关键词：旧请求被取消，迟到的应答不得复活 24 条旧结果。
    const pendingTaskId = server.identification.pendingTask.reference.entityId;
    await panel.locator("[data-search-input]").fill(pendingTaskId);
    await expect(
      panel.locator("[data-search-result]", { hasText: pendingTaskId }).first(),
    ).toBeVisible({ timeout: 60_000 });
    gate.resolve();
    await page.waitForTimeout(1_000);
    const hrefs = await resultHrefs(searchPanel(page));
    expect(hrefs).toHaveLength(1);
    expect(hrefs[0]).toContain(encodeURIComponent(pendingTaskId));
    // 迟到的旧关键词结果没有回来：没有 24 行，也没有旧的 20 条页。
    await expect(searchPanel(page).locator("[data-search-result]")).toHaveCount(1);
  } finally {
    await page.unroute("**/queries/projection.search");
  }
});

test("待办原位重试：连续失败可再次请求，恢复后保留前页且不重复", async ({ page }) => {
  await login(page, server.operatorLogin, withProject("/overview?tab=todo"));
  const source = await waitTodoSettled(page, "reviews");
  const ids = () =>
    source
      .locator("[data-todo-item-ref]")
      .evaluateAll((items) => items.map((item) => item.getAttribute("data-todo-item-ref")));
  const firstPage = await ids();
  expect(firstPage).toHaveLength(20);
  const request = () =>
    page.waitForResponse(
      (response) =>
        response.url().includes("/queries/review-todo.read") &&
        response.request().postDataJSON()?.payload?.source === "reviews",
      { timeout: 10_000 },
    );
  await server.setTodoReviewFailure(true);
  try {
    await source.locator("[data-todo-continue]").click();
    await expect(source).toHaveAttribute("data-todo-state", "unavailable");
    const failedAgain = request();
    await source.getByRole("button", { name: "重试", exact: true }).click();
    await failedAgain;
    await expect(source).toHaveAttribute("data-todo-state", "unavailable");
    await server.setTodoReviewFailure(false);
    const recovered = request();
    await source.getByRole("button", { name: "重试", exact: true }).click();
    await recovered;
    await expect(source).toHaveAttribute("data-todo-state", "ready");
    const combined = await ids();
    for (const id of firstPage) expect(combined).toContain(id);
    expect(combined.length).toBeGreaterThan(firstPage.length);
    expect(new Set(combined).size).toBe(combined.length);
  } finally {
    await server.setTodoReviewFailure(false);
  }
});

test("修正候选取上游精确引用进入确认，取消不提交", async ({ page }) => {
  const task = server.identification.pendingTask;
  const candidate = {
    kind: "identification-candidate-set",
    reference: {
      entityId: "synthetic-corrected-candidate",
      versionId: "synthetic-version-2",
    },
  };
  // 仅补充候选选择的 UI 边界；真实登记与来源约束由 C33 PostgreSQL 用例验证，不提交该合成引用。
  await page.route("**/queries/risk-identification.run-read", async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.result.kind).toBe("run-read");
    await route.fulfill({
      response,
      json: { ...body, result: { ...body.result, revisedCandidateRefs: [candidate] } },
    });
  });
  await login(
    page,
    server.operatorLogin,
    withProject(`/review-audit/tasks/${encodeURIComponent(task.reference.entityId)}`, {
      version: task.reference.versionId,
    }),
  );
  await page.getByRole("radio").check();
  const writes = [];
  page.on("request", (request) => {
    if (request.url().includes("/commands/")) writes.push(request.url());
  });
  await page.locator('[data-review-decision="approve-revised-candidate"] button').click();
  const dialog = page.getByRole("dialog", { name: "修正并通过", exact: true });
  await expect(dialog).toBeVisible();
  await openDetails(
    dialog
      .locator("details.technical-details")
      .filter({ hasText: candidate.reference.entityId })
      .first(),
  );
  await expect(
    dialog
      .getByText(`${candidate.reference.entityId}@${candidate.reference.versionId}`, {
        exact: true,
      })
      .first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("[data-review-overlay]")).toBeVisible();
  expect(writes).toEqual([]);
});
