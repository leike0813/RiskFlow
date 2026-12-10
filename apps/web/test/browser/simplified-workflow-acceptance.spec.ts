/**
 * S08 简化操作流实机验收（IP-01）。
 *
 * 覆盖 design D-01～D-03、D-06 的六类前端可走通情形与负向条件：准备与范围选择、
 * 评估缺项呈现与既有续办、监测恶化的新旧并列与重评预填、处置按风险聚合与待办、
 * 现有权限下的可见性、页面与助手接续。
 *
 * 服务由 business-server.mjs 以真实 PostgreSQL、正式迁移、生产构建与 HTTPS loopback
 * 启动；任何一步失败都计为失败，不 skip、不以静态检查替代。断言只落在可观察行为与
 * 结构化字段（语义钩子、精确引用、请求计数），不断言完整文案、字段顺序或 CSS 类名。
 *
 * S09 接线后，范围条用例按真实选项取证：两个范围选择器提供既有读面返回的评估单元与
 * 本次工序选项，经范围条选择写回地址栏；单元页动作与范围深链仍然有效。
 * 合成数据标注：合成样本，待甲方复核。
 */
import { expect, test } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";

/** @type {Awaited<ReturnType<typeof startBusinessBrowserServer>>} */
let server;

test.beforeAll(async () => {
  server = await startBusinessBrowserServer({
    dashboardAcceptance: true,
    searchDockAcceptance: true,
    // 迟到响应用例需要两个不同的评估单元才能验证范围切换。
    secondUnitAcceptance: true,
  });
}, 600_000);

test.afterAll(async () => {
  await server?.close();
});

test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(30_000);
});

const loginGate = (page) => page.locator('input[name="loginName"]');

/** 深链必须带工程：直接拼接会在已有查询串后接出坏 URL。 */
const withProject = (path, params = {}) =>
  `${path}?${new URLSearchParams({
    project: server.projectId,
    ...params,
  }).toString()}`;

/**
 * 范围三元组按 context.ts 的参数名表达：scopeRef 与 processNode 只在有工程时成立。
 * 页面自己的 scope／scopeVersion 是精确修订深链，不是范围三元组。
 */
const withRange = (path, range = {}) => {
  const params = { project: server.projectId };
  for (const [key, value] of Object.entries(range)) {
    if (value !== undefined && value !== null) params[key] = value;
  }
  return `${path}?${new URLSearchParams(params).toString()}`;
};

const scopeRefValue = (ref) => `${ref.reference.entityId}@${ref.reference.versionId}`;

/** 领域写命令只经 commands 分支发出；确认前必须为零。 */
const trackCommands = (page) => {
  const commands = [];
  page.on("request", (request) => {
    if (request.url().includes("/commands/")) commands.push(request.url());
  });
  return commands;
};

/** 部署 origin 之外的任何请求都算越界（含原型目录与外部 CDN）。 */
const trackForeignRequests = (page) => {
  const foreign = [];
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== server.origin) {
      foreign.push(request.url());
    }
  });
  return foreign;
};

const queryPayload = (request) => {
  try {
    return request.postDataJSON()?.payload ?? null;
  } catch {
    return null;
  }
};

const isAssessmentRead = (request, operation) =>
  request.url().includes("/queries/risk-assessment.read") &&
  queryPayload(request)?.operation === operation;

const pendingCatalogScopeId = (request) => {
  const payload = queryPayload(request);
  if (payload?.operation !== "pending-catalog") return null;
  return payload.spatialScopeRef?.reference?.entityId ?? null;
};

/**
 * 并列两侧的目录读事实：监听必须先于触发该请求的导航挂载，命中与读尽都由真实响应决定。
 */
const trackCatalogReads = (page) => {
  const reads = [];
  page.on("response", (response) => {
    const operation = queryPayload(response.request())?.operation;
    if (operation === "record-catalog" || operation === "warning-catalog") reads.push(response);
  });
  return reads;
};

/**
 * 按真实目录读响应给出该侧事实：是否命中、读面是否仍有后续页。
 *
 * 结论侧取任一页的条目即命中，预警侧只认未确认条目；读尽与否则看是否存在没有后续页的响应。
 * 这里只判断读面事实，不复制页面自己的扫描状态机。
 */
const catalogFacts = async (reads, operation, isHit) => {
  const pages = reads.filter(
    (response) => queryPayload(response.request())?.operation === operation,
  );
  expect(pages.length, `${operation} 必须有真实读面响应`).toBeGreaterThan(0);
  const results = [];
  for (const response of pages) {
    const body = await response.json().catch(() => null);
    results.push(body?.result ?? null);
  }
  const items = results.flatMap((result) => result?.items ?? []);
  return {
    hit: items.some(isHit),
    hasMore: results.every((result) => result?.nextCursor !== undefined),
  };
};

/** 两侧正文各自冻结的事实字段：有正文时逐项要求，缺一即失败。 */
const COMPARE_SIDE_FACTS = {
  assessment: ["likelihood", "consequence", "risk-level"],
  warning: ["trigger-type", "warning-level", "occurred-at"],
};

/**
 * 按读面事实断言一侧：命中要求正文与冻结事实，未命中按读尽与否要求如实空态或继续查找。
 * 读面失败必须让验收失败，不得呈现成空态或正文。
 */
const expectCompareSide = async (compare, side, facts) => {
  const body = compare.locator(`[data-compare-body="${side}"]`);
  const unresolved = compare.locator(`[data-compare-unresolved="${side}"]`);
  const cont = compare.locator(`[data-compare-continue="${side}"]`);
  await expect(
    compare.locator(
      `[data-compare-side="${side}"] [data-page-state="error"], ` +
        `[data-compare-side="${side}"] [data-page-state="forbidden"], ` +
        `[data-compare-side="${side}"] [data-page-state="unavailable"]`,
    ),
    `${side} 侧读面失败必须让验收失败`,
  ).toHaveCount(0);
  if (facts.hit) {
    await expect(body).toHaveCount(1);
    await expect(unresolved).toHaveCount(0);
    for (const fact of COMPARE_SIDE_FACTS[side]) {
      await expect(body.locator(`[data-compare-fact="${fact}"]`)).toHaveCount(1);
    }
    return;
  }
  await expect(body).toHaveCount(0);
  if (facts.hasMore) {
    // 预算内未命中且读面仍有后续页：只给继续查找，不把未命中说成范围内没有。
    await expect(unresolved).toHaveCount(1);
    await expect(cont).toHaveCount(1);
    return;
  }
  await expect(unresolved).toHaveCount(0);
  await expect(cont).toHaveCount(0);
};

/** 页面必须落在七态之一，不允许停在读取中。 */
const expectSettled = async (page) => {
  await expect(page.locator('[data-page-state="loading"]')).toHaveCount(0);
};

/**
 * 登录闸门按登录表自己的字段名定位：会话仍有效时直接落在目标页，只有 401 才出现表单。
 */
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
      if (attempt === 0) {
        await Promise.race([
          loginGate(page).waitFor({ state: "detached", timeout: 10_000 }),
          page.waitForTimeout(10_000),
        ]);
      }
    }
  }
  await expect(loginGate(page)).toHaveCount(0, { timeout: 60_000 });
  const expectedPath = new URL(target).pathname;
  const settled = (path) => path === expectedPath || (expectedPath === "/" && path === "/overview");
  if (!settled(new URL(page.url()).pathname)) await page.goto(target);
  expect(settled(new URL(page.url()).pathname)).toBe(true);
};

/** 范围切换按真实地址栏表达：宿主从 URL 恢复范围三元组，路径不变。 */
const switchScope = async (page, scopeRef) => {
  await page.evaluate((next) => {
    const target = new URL(window.location.href);
    target.searchParams.set("scopeRef", next);
    target.searchParams.delete("processNode");
    window.history.pushState({}, "", target);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, scopeRef);
};

/** 单元页给出的评估单元精确引用：取自维护入口的成套深链参数。 */
const readUnitRefs = async (page) => {
  await login(page, server.operatorLogin, withProject("/scope"));
  const links = page.locator('[data-unit-list="true"] [data-unit-action="maintain"]');
  await expect(links.first()).toBeVisible({ timeout: 60_000 });
  const refs = await links.evaluateAll((nodes) =>
    nodes
      .map((node) => {
        const url = new URL(node.getAttribute("href") ?? "", window.location.origin);
        const scope = url.searchParams.get("scope");
        const version = url.searchParams.get("scopeVersion");
        return scope !== null && version !== null ? `${scope}@${version}` : null;
      })
      .filter((value) => value !== null),
  );
  return [...new Set(refs)];
};

test("范围条提供既有读面的真实选项，选择写回地址栏、路径不变、深链可恢复", async ({ page }) => {
  test.setTimeout(180_000);
  const commands = trackCommands(page);
  await login(page, server.operatorLogin, withProject("/scope"));

  // 简洁模式是业务账号的默认呈现；范围条常驻且只有三项范围选择。
  await expect(page.locator(".app-shell")).toHaveAttribute("data-view-mode", "simple");
  const ribbon = page.locator('[data-scope-ribbon="true"]');
  await expect(ribbon).toBeVisible();
  const selects = ribbon.locator("select");
  await expect(selects).toHaveCount(3);
  await expect.poll(() => selects.nth(0).inputValue()).toBe(server.projectId);
  expect(await selects.nth(1).inputValue()).toBe("");
  expect(await selects.nth(2).inputValue()).toBe("");

  // 选项值按范围条自己的表达给出（评估单元为「实体:版本」），地址栏按 context.ts 的
  // 「实体@版本」表达：两者是同一份精确引用，只是分隔符不同。
  const optionValues = async (index) =>
    selects
      .nth(index)
      .locator("option")
      .evaluateAll((options) =>
        options.map((option) => option.getAttribute("value") ?? "").filter((value) => value !== ""),
      );
  const toUrlScopeRef = (optionValue) => {
    const separator = optionValue.lastIndexOf(":");
    return `${optionValue.slice(0, separator)}@${optionValue.slice(separator + 1)}`;
  };
  const toRibbonValue = (scopeRef) => {
    const separator = scopeRef.lastIndexOf("@");
    return `${scopeRef.slice(0, separator)}:${scopeRef.slice(separator + 1)}`;
  };

  // 接线后两个范围选择器提供既有读面返回的真实选项：评估单元取工程上下文读，
  // 本次工序取当前发布集合的工序模型节点；未选择时仍为空值。
  await expect.poll(async () => (await optionValues(1)).length).toBeGreaterThan(0);
  await expect.poll(async () => (await optionValues(2)).length).toBeGreaterThan(0);
  const [unitOption] = await optionValues(1);
  const [nodeOption] = await optionValues(2);

  // 经范围条选择本次工序：写回地址栏、路径不变。
  const before = new URL(page.url());
  await selects.nth(2).selectOption(nodeOption);
  await expect.poll(() => new URL(page.url()).searchParams.get("processNode")).toBe(nodeOption);
  expect(new URL(page.url()).pathname).toBe(before.pathname);

  // 经范围条选择评估单元：写回地址栏、路径不变，换单元即清掉本次工序。
  await selects.nth(1).selectOption(unitOption);
  await expect
    .poll(() => new URL(page.url()).searchParams.get("scopeRef"))
    .toBe(toUrlScopeRef(unitOption));
  expect(new URL(page.url()).pathname).toBe(before.pathname);
  expect(new URL(page.url()).searchParams.has("processNode")).toBe(false);
  await expect.poll(() => selects.nth(1).inputValue()).toBe(unitOption);

  // 单元页的「设为当前范围」仍是页面级写入口：经统一上下文动作写入，路径不变。
  const units = page.locator('[data-unit-list="true"] li[data-unit-scope]');
  await expect(units.first()).toBeVisible({ timeout: 60_000 });
  const unitId = await units.first().getAttribute("data-unit-scope");
  await units.first().locator('[data-unit-action="set-current-scope"]').click();
  await expect.poll(() => new URL(page.url()).searchParams.get("scopeRef")).not.toBeNull();
  const after = new URL(page.url());
  expect(after.pathname).toBe(before.pathname);
  const scopeRef = after.searchParams.get("scopeRef");
  expect(scopeRef?.split("@")[0]).toBe(unitId);
  expect(after.searchParams.has("processNode")).toBe(false);

  // 范围深链必须恢复同一范围三元组：范围条按自己的选项值表达同一引用。
  const nodeId = await page
    .locator("[data-process-model-node]")
    .first()
    .getAttribute("data-process-model-node");
  expect(nodeId, "工序模型必须给出可定位的节点标识").not.toBeNull();
  await login(
    page,
    server.operatorLogin,
    withRange("/assessment", { scopeRef, processNode: nodeId }),
  );
  const ribbonAfter = page.locator('[data-scope-ribbon="true"]');
  await expect(ribbonAfter).toBeVisible();
  await expect
    .poll(() => ribbonAfter.locator("select").nth(1).inputValue())
    .toBe(toRibbonValue(scopeRef));
  await expect.poll(() => ribbonAfter.locator("select").nth(2).inputValue()).toBe(nodeId);

  // 范围写入与深链恢复都不产生任何领域写命令。
  expect(commands).toEqual([]);
});

test("评估缺项只呈现读面给出的准备缺项种类，并列与批次按读面有界续读", async ({ page }) => {
  test.setTimeout(180_000);
  const scopeRef = scopeRefValue(server.assessStartInput.spatialScopeRef);
  const entryRead = page.waitForResponse(
    (response) => isAssessmentRead(response.request(), "entry-context"),
    { timeout: 60_000 },
  );
  await login(page, server.operatorLogin, withRange("/assessment", { scopeRef }));
  const entryBody = await (await entryRead).json();
  const kinds = entryBody.result.preparationMissingKinds ?? [];

  const notice = page.locator('[data-missing-items="true"]');
  if (kinds.length === 0) {
    // 没有缺项就不渲染该区：不补造种类，也不留占位。
    await expect(notice).toHaveCount(0);
  } else {
    await expect(notice).toHaveAttribute("data-missing-items-state", "ready");
    const rendered = await page
      .locator("[data-missing-item]")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-missing-item")));
    expect([...rendered].sort()).toEqual([...kinds].sort());
  }

  // 并列区：有界扫描未命中时只给「继续查找」，读尽才断言范围内没有。
  const compare = page.locator('[data-observation-compare="true"]');
  await expect(compare).toHaveCount(1);
  const unresolved = await compare.locator("[data-compare-unresolved]").count();
  await expect(compare.locator("[data-compare-continue]")).toHaveCount(unresolved);

  // 批次区按游标换页，只替换当前页：首屏没有游标时「返回首屏」不可用。
  const batches = page.locator('[data-assessment-batches="true"]');
  await expect(batches).toHaveCount(1);
  const paging = batches.locator('[data-batch-paging="true"]');
  if ((await paging.count()) === 1) {
    await expect(paging.locator("button").nth(0)).toBeDisabled();
    const nextPage = paging.locator("button").nth(1);
    if (await nextPage.isEnabled()) {
      await nextPage.click();
      await expect(batches).toHaveCount(1);
      await expect(paging.locator("button").nth(0)).toBeEnabled();
    }
  }
  await expectSettled(page);
});

test("新旧并列两侧各自冻结版本，重评预填只作候选且未确认零写命令", async ({ page }) => {
  test.setTimeout(180_000);
  const commands = trackCommands(page);
  const scopeRef = scopeRefValue(server.assessStartInput.spatialScopeRef);
  // 两侧目录读的监听先于导航挂载：并列区按真实读面事实分支。
  const catalogReads = trackCatalogReads(page);
  await login(page, server.operatorLogin, withRange("/assessment", { scopeRef }));

  const compare = page.locator('[data-observation-compare="true"]');
  await expect(compare).toHaveCount(1);
  const compareState = await compare.getAttribute("data-observation-compare-state");
  if (compareState === "ready") {
    // 两侧各自带自己的刻度：结论侧按矩阵、预警侧按预警等级，不合成单一严重度。
    await expect(compare.locator('[data-compare-side="assessment"]')).toHaveAttribute(
      "data-compare-scale",
      "matrix",
    );
    await expect(compare.locator('[data-compare-side="warning"]')).toHaveAttribute(
      "data-compare-scale",
      "warning",
    );
    // 两侧读面落定后再按事实分支：有命中要求正文与冻结事实，无命中要求如实空态。
    await expectSettled(page);
    await expectCompareSide(
      compare,
      "assessment",
      await catalogFacts(catalogReads, "record-catalog", () => true),
    );
    await expectCompareSide(
      compare,
      "warning",
      await catalogFacts(catalogReads, "warning-catalog", (item) => item.acknowledged === false),
    );
  } else {
    // 未命中时如实缺席或给出继续查找，不借用另一侧的版本。
    const unresolved = await compare.locator("[data-compare-unresolved]").count();
    await expect(compare.locator("[data-compare-continue]")).toHaveCount(unresolved);
  }

  // 重评入口：预填只作候选，改写入口模式即清掉前驱；未确认不产生任何写命令。
  await login(
    page,
    server.operatorLogin,
    withRange("/assessment", { scopeRef, mode: "start", entryMode: "reassess" }),
  );
  // 就地表单自有的空间选择来自页面自己的 scope／scopeVersion：范围三元组不代替它，
  // 按读面给出的选项选定空间后，入口模式与前驱评估记录才成立。
  const scopeSelect = page.getByRole("combobox", { name: "空间范围" });
  await expect(scopeSelect).toBeVisible();
  await scopeSelect.selectOption(server.assessStartInput.spatialScopeRef.reference.entityId);
  const entryGroup = page.getByRole("group", { name: "入口模式" });
  await expect(entryGroup).toBeVisible();
  const predecessor = page.getByLabel("前驱评估记录");
  await expect(predecessor).toHaveCount(1);
  if ((await predecessor.locator("option").count()) > 1) {
    await expect.poll(() => new URL(page.url()).searchParams.get("previous")).not.toBeNull();
    await entryGroup.getByRole("button", { name: "初评", exact: true }).click();
    await expect.poll(() => new URL(page.url()).searchParams.has("previous")).toBe(false);
  }
  expect(commands).toEqual([]);
});

test("处置任务按精确风险输入聚合，待办四来源独立失败", async ({ page }) => {
  test.setTimeout(240_000);
  await login(page, server.operatorLogin, withProject("/warnings/tasks"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);

  const mainlineKeys = await page
    .locator("[data-response-mainline]")
    .evaluateAll((nodes) =>
      nodes.map(
        (node) =>
          `${node.getAttribute("data-response-mainline-kind")}@${node.getAttribute(
            "data-response-mainline-risk",
          )}@${node.getAttribute("data-response-mainline-version")}`,
      ),
    );
  // 同一风险输入不得拆成多条主线。
  expect(new Set(mainlineKeys).size).toBe(mainlineKeys.length);
  if (mainlineKeys.length > 0) {
    await page
      .locator("[data-response-mainline]")
      .first()
      .locator('[data-response-mainline-select="true"]')
      .click();
    const panel = page.locator('[data-response-mainline-section="true"]');
    await expect(panel).toBeVisible();
    for (const block of ["tasks", "warnings", "level"]) {
      await expect(panel.locator(`[data-response-mainline-block="${block}"]`)).toBeVisible();
    }
    // 措施状态与最新风险等级是两个独立字段，不合成单一状态。
    await expect(
      panel.locator('[data-response-mainline-task-measure="true"]').first(),
    ).toBeVisible();
    await expect(panel.locator("[data-response-mainline-level-state]")).toHaveCount(1);
  }

  // 待办四来源：注入单一来源失败，其余来源的真实状态不被掩盖。
  await login(page, server.operatorLogin, withProject("/overview", { tab: "todo" }));
  const readStates = () =>
    page
      .locator("[data-todo-source]")
      .evaluateAll((nodes) =>
        Object.fromEntries(
          nodes.map((node) => [
            node.getAttribute("data-todo-source"),
            node.getAttribute("data-todo-state"),
          ]),
        ),
      );
  const settled = async () =>
    Object.values(await readStates()).every((state) => state !== "loading");
  await expect.poll(settled).toBe(true);
  const before = await readStates();
  expect(Object.keys(before).sort()).toEqual([
    "commands",
    "recommendations",
    "reviews",
    "warnings",
  ]);
  expect(before.reviews).toBe("ready");

  await server.setTodoReviewFailure(true);
  try {
    await page.reload();
    await expect.poll(async () => (await readStates()).reviews).toBe("unavailable");
    await expect.poll(settled).toBe(true);
    const after = await readStates();
    for (const source of ["warnings", "commands", "recommendations"]) {
      expect(after[source], `${source} 不应被其它来源的失败掩盖`).toBe(before[source]);
    }
  } finally {
    await server.setTodoReviewFailure(false);
  }
});

test("只读角色不产生写命令，撤权后失败闭合且不披露名称与数量", async ({ page }) => {
  test.setTimeout(240_000);
  const commands = trackCommands(page);
  const scopeRef = scopeRefValue(server.assessStartInput.spatialScopeRef);

  await login(page, server.viewerLogin, withRange("/assessment", { scopeRef, mode: "start" }));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  // 只读角色：写控件要么不渲染，要么不可用；全程不产生任何领域写命令。
  const startButtons = page.getByRole("button", { name: "启动评估", exact: true });
  const startCount = await startButtons.count();
  for (let index = 0; index < startCount; index += 1) {
    await expect(startButtons.nth(index)).toBeDisabled();
  }
  expect(commands).toEqual([]);

  // 撤权：同一账号的读取被关闭，页面失败闭合而不是回落为空态。
  await login(page, server.viewerLogin, withProject("/warnings/tasks"));
  await expect(page.locator("h1.page-title")).toHaveCount(1);
  const removedVersion = await server.setViewerMembershipStatus("removed");
  expect(typeof removedVersion).toBe("string");
  try {
    await page.reload();
    await expect(
      page
        .locator(
          '[data-page-state="error"], [data-page-state="forbidden"], [data-page-state="unavailable"]',
        )
        .first(),
    ).toBeVisible();
    // 不披露名称、引用与数量。
    await expect(page.locator("[data-response-mainline]")).toHaveCount(0);
    await expect(page.locator("[data-response-task-ref]")).toHaveCount(0);
    await expect(page.locator('[data-response-task-page-count="true"]')).toHaveCount(0);
  } finally {
    await server.setViewerMembershipStatus("active");
  }
  expect(commands).toEqual([]);
});

test("识别抽屉关闭归还焦点，助手会话返回原位置，确认卡确认前零写命令", async ({ page }) => {
  test.setTimeout(300_000);
  const commands = trackCommands(page);

  // 识别侧正文由抽屉承载：关闭后焦点归还打开它的卡片，路径与范围不变。
  await login(page, server.operatorLogin, withProject("/identification/records"));
  const cards = page.locator('[data-risk-card="true"]');
  await expect(cards.first()).toBeVisible({ timeout: 60_000 });
  const title = cards.first().locator('[data-risk-card-field="title"]');
  const pathBefore = new URL(page.url()).pathname;
  await title.click();
  const drawer = page.locator('[data-risk-detail-drawer="open"]');
  await expect(drawer).toBeVisible();
  await expect(drawer).toHaveAttribute("data-risk-detail-drawer-return-focus", "true");
  await drawer.getByRole("button", { name: "关闭风险记录详情抽屉" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(title).toBeFocused();
  expect(new URL(page.url()).pathname).toBe(pathBefore);

  // 助手会话：从待办进入任务详情是会话内路由，原位置保持为进入前的业务位置。
  await login(page, server.operatorLogin, withProject("/overview", { tab: "todo" }));
  const commandItem = page.locator('[data-todo-item-source="commands"]').first();
  await expect(commandItem).toBeVisible({ timeout: 60_000 });
  const origin = new URL(page.url());
  const originTarget = `${origin.pathname}${origin.search}`;
  await commandItem.locator("a").first().click();
  const session = page.locator('[data-assistant-session="true"]');
  await expect(session).toBeVisible();
  const back = page.locator('[data-assistant-return="true"]');
  await expect(back).toBeVisible();
  await back.click();
  await expect
    .poll(() => {
      const current = new URL(page.url());
      return `${current.pathname}${current.search}`;
    })
    .toBe(originTarget);

  // 确认卡：只绑定当前提案版本；打开确认与取消都不产生任何领域写命令。
  const waiting = server.searchDock.commandTasks[0];
  // 任务版本作为参数交给 withProject：路径自带查询串时再拼一个 `?` 会得到坏地址，
  // 工程参数读不到，任务详情页因此不加载任何提案卡。
  await login(
    page,
    server.operatorLogin,
    withProject(`/agent/tasks/${encodeURIComponent(waiting.taskRef.reference.entityId)}`, {
      taskVersion: waiting.taskRef.reference.versionId,
    }),
  );
  // 确认卡取任务详情页那一处：停靠区助手面板同时镜像同一提案，页面级定位会命中两处。
  const card = page
    .getByRole("main", { name: "Agent 任务详情" })
    .locator('[data-assistant-proposal-card="true"]');
  await expect(card).toBeVisible({ timeout: 60_000 });
  await expect(card).toHaveAttribute(
    "data-assistant-proposal-version",
    waiting.proposalRef.reference.versionId,
  );
  const confirmTrigger = card.locator('[data-assistant-decision="confirmed"] button').first();
  await expect(confirmTrigger).toBeVisible();
  await confirmTrigger.click();
  const dialog = page.locator("dialog[aria-modal='true']");
  await expect(dialog).toBeVisible();
  expect(commands).toEqual([]);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(commands).toEqual([]);
});

test("上下文切换后的迟到响应不污染当前范围", async ({ page }) => {
  test.setTimeout(300_000);
  const refs = await readUnitRefs(page);
  expect(refs.length, "需要两个不同的评估单元才能验证范围切换").toBeGreaterThanOrEqual(2);
  const [fromRef, toRef] = refs;
  const fromEntityId = fromRef.split("@")[0];
  const toEntityId = toRef.split("@")[0];

  await login(page, server.operatorLogin, withRange("/assessment", { scopeRef: fromRef }));
  await expect(page.locator('[data-scope-ribbon="true"]')).toBeVisible();

  // 旧范围的在途读取挂起；新范围的读取照常返回。
  let held = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/queries/risk-assessment.read", async (route) => {
    if (held === 0 && pendingCatalogScopeId(route.request()) === fromEntityId) {
      held += 1;
      await gate;
    }
    try {
      await route.fallback();
    } catch {
      // 请求已随范围切换中止：迟到响应没有到达页面，同样不得写回。
    }
  });

  // 触发一次旧范围读取：切换风险来源即按同一范围重读。
  await page.getByRole("button", { name: "外部风险事件", exact: true }).click();
  await expect.poll(() => held).toBe(1);

  const toRead = page.waitForResponse(
    (response) => pendingCatalogScopeId(response.request()) === toEntityId,
    { timeout: 60_000 },
  );
  await switchScope(page, toRef);
  const toBody = await (await toRead).json();
  const expected = new Set(
    toBody.result.items.flatMap((item) =>
      (item.spatialScopeRefs ?? []).map(
        (ref) => `${ref.reference.entityId}@${ref.reference.versionId}`,
      ),
    ),
  );

  // 释放旧范围的迟到响应：当前范围的内容不得被它改写。
  release();
  await page.waitForTimeout(1_000);
  const rendered = await page
    .locator("[data-scope-ref]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-scope-ref")));
  for (const ref of rendered) {
    expect(expected.has(ref), `迟到响应不得写回旧范围 ${ref}`).toBe(true);
  }
  expect(new URL(page.url()).searchParams.get("scopeRef")).toBe(toRef);
  await page.unroute("**/queries/risk-assessment.read");
});

test("简化操作流承载页面的全部请求都落在部署 origin 内", async ({ page }) => {
  test.setTimeout(300_000);
  const foreign = trackForeignRequests(page);
  for (const path of [
    "/scope",
    "/assessment",
    "/identification/records",
    "/warnings/tasks",
    "/overview",
  ]) {
    await login(page, server.operatorLogin, withProject(path));
    await expect(page.locator("#main-content")).toBeVisible();
  }
  expect(foreign).toEqual([]);
});
