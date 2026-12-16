/**
 * C35 Agent 工作台 + 复核与审计 + 报告导出 + 运维面的真实浏览器验收（IP-11，task 4.1/4.2）。
 *
 * 覆盖 design §6 的 Web Scenario：
 *   - 三条业务窄读（Agent 任务、复核与审计、报告导出）对有权主体成立、对纯系统管理员同形失败；
 *   - 六项系统管理动作逐项在浏览器里真实执行并回到目录核对；
 *   - 公共资料维护资格经管理 UI 授予、撤销，管理员继承资格不提供直接撤销；
 *   - 确认对话框的键盘焦点与零写副作用；
 *   - 授权撤销在同一个账号上关闭已成立的读取；
 *   - Agent 任务读的有界单在途刷新与工程切换后的代次守卫；
 *   - 报告导出的真实 JSON 下载与对象 URL 释放；
 *   - 备份面如实缺席且零恢复请求；
 *   - 健康与模型版本面按真实事实与缺席原因呈现。
 *
 * 服务由 server.mjs 以同一个真实 PostgreSQL 启动：五条 C35 端口全部指向生产代码，
 * 不存在第二个数据库、假事务或替身端口。任何一步失败都计为失败，跳过不计通过。
 */
import { expect, test } from "@playwright/test";

import { startBusinessBrowserServer } from "./business-server.mjs";
import { governanceGroupEntriesV1 } from "../../src/pages/governanceGroups";

/** 组内入口条实际指向的地址：按分组事实源核对，不写死条目数量。 */
const governanceGroupPaths = async (page, groupId) =>
  page
    .locator(`[data-governance-group="${groupId}"] a`)
    .evaluateAll(
      (nodes, origin) =>
        nodes.map((node) => new URL(node.getAttribute("href") ?? "", origin).pathname).sort(),
      server.origin,
    );

/** 分组事实源给出的组内入口地址。 */
const governanceGroupExpectedPaths = (groupId) =>
  governanceGroupEntriesV1(groupId)
    .map((entry) => entry.path)
    .sort();

/** @type {Awaited<ReturnType<typeof startBusinessBrowserServer>>} */
let server;

test.beforeAll(async () => {
  server = await startBusinessBrowserServer();
}, 600_000);

test.afterAll(async () => {
  await server?.close();
});

/**
 * 启动先自省：会话仍有效时直接落在目标页，只有 401 才出现登录表单。
 * 口令按账号取：管理员与业务账号的初始口令不同，均由装配登记。
 */
/**
 * 登录闸门的稳定定位。
 *
 * `getByLabel("登录名")` 在账号与权限页会命中「新建账号」表单里的同名字段——运维面登录后
 * 页面上仍有一个登录名输入，闸门判定就永远不成立。按登录表单独有的字段名定位。
 */
const loginGate = (page) => page.locator('input[name="loginName"]');

const openDetails = async (details) => {
  if (!(await details.evaluate((node) => node.hasAttribute("open")))) {
    await details.locator(":scope > summary").click();
  }
  await expect(details).toHaveAttribute("open", "");
};

const openUserMenu = async (page) => {
  const menu = page.locator(".app-user-menu");
  await openDetails(menu);
  return menu;
};

const openTechnicalDetails = async (root, text) => {
  const details = root.locator("details.technical-details").filter({ hasText: text }).first();
  await expect(details).toHaveCount(1);
  await openDetails(details);
  await expect(details).toContainText(text);
  return details;
};

const expectBudgetTable = async (page) => {
  const budget = page.locator('[data-agent-segment="budget"]');
  for (const header of ["用量项", "上限", "已用", "已预留"]) {
    await expect(budget.getByRole("columnheader", { name: header })).toBeVisible({
      timeout: 30_000,
    });
  }
};

const login = async (page, loginName, password, targetPath) => {
  const target = `${server.origin}${targetPath}`;
  await page.goto(target);
  // 登录闸门落得比首屏慢：会话自省 401 之后表单才出现。
  // 原来只等 5 秒，慢启动时会把「还没落定」误判成「会话仍有效」，随后表单才出现、登录被跳过。
  // 不能拿页壳当「已登录」的信号——登录闸门本身也渲染页壳。
  await Promise.race([
    loginGate(page).waitFor({ state: "visible", timeout: 30_000 }),
    page
      .getByRole("button", { name: "登出", exact: true })
      .waitFor({ state: "attached", timeout: 30_000 }),
  ]);
  const needsLogin = (await loginGate(page).count()) > 0;
  if (needsLogin) {
    // 提交最多两次：整页重载后首次点击偶尔落在控件接管之前，表单留在原地，
    // 看着像登录失败，其实是提交没发出去。重填重发一次，仍然失败就如实判失败。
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
  const reviewOverlay = page.locator('dialog[data-review-overlay="true"]');
  if (await reviewOverlay.isVisible()) {
    // 复核深链是模态工作区，壳层菜单被模态层按设计隔离；此处以覆盖层确认已进入正式会话页面。
    await expect(reviewOverlay.getByRole("heading", { name: "精确复核" })).toBeVisible();
  } else {
    const userMenu = await openUserMenu(page);
    await expect(page.getByRole("button", { name: "登出", exact: true })).toBeVisible({
      timeout: 30_000,
    });
    if (await userMenu.evaluate((node) => node.hasAttribute("open")))
      await userMenu.locator("summary").click();
  }
};

const loginOperator = (page, targetPath) =>
  login(page, server.operatorLogin, server.accountPassword, targetPath);

const loginAdministrator = (page, targetPath) =>
  login(page, server.administratorLogin, server.administratorPassword, targetPath);

const loginViewer = (page, targetPath) =>
  login(page, server.viewerLogin, server.accountPassword, targetPath);

/** 深链必须带工程与可选参数：直接字符串拼接会在已有查询串后接出 `?a=1?project=…` 这种坏 URL。 */
const withProject = (path, params = {}) =>
  `${path}?${new URLSearchParams({ project: server.projectId, ...params }).toString()}`;

/**
 * SPA 内跳转：demo 会话只在 React 状态里，整页刷新即回登录页，
 * 登录后不得再用 page.goto；pushState + popstate 驱动 React Router 换路由。
 */
const gotoSpa = async (page, path) => {
  await page.evaluate((url) => {
    window.history.pushState({}, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
};

/**
 * 会话 cookie 是 `__Host-` 前缀的 Secure cookie：只在真实浏览器上下文里随同源请求携带，
 * Playwright 的独立请求上下文按 HTTP 语义拒绝携带它。因此这些断言性请求一律由页面自己
 * 在同源 fetch 发出——走的是与页面完全相同的传输路径、Origin 与会话，不额外开旁路。
 */
const apiRequest = async (page, method, path, body) =>
  page.evaluate(
    async ({ verb, target, payload }) => {
      const response = await fetch(target, {
        method: verb,
        credentials: "same-origin",
        headers: {
          accept: "application/json",
          ...(payload === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      });
      const text = await response.text();
      return { status: response.status, body: text.length === 0 ? null : JSON.parse(text) };
    },
    { verb: method, target: path, payload: body },
  );

/** 查询身份必须唯一：同 queryId 的重复登记会被 C31 当成同一次查询。 */
let querySequence = 0;
const submitQueryRequest = async (page, branch, payload) => {
  querySequence += 1;
  return apiRequest(page, "POST", `/api/v1/projects/${server.projectId}/queries/${branch}`, {
    schemaVersion: "1",
    queryId: `ip11-${branch.replaceAll(".", "-")}-${querySequence}`,
    requestedAt: new Date().toISOString(),
    requestedSpatialScopeRefs: [],
    requestedSourceVersionRefs: [],
    payload,
  });
};

const audit = () => server.agentAudit;

const reviewQueue = (page) => page.locator('[data-review-queue-section="true"]');

const reviewQueueRowByTask = async (page, taskId) => {
  const item = reviewQueue(page).locator(
    `li.rq-item:has(a[href*=${JSON.stringify(encodeURIComponent(taskId))}])`,
  );
  await expect(item).toBeVisible();
  return item;
};

const revealReviewDetailIdentity = async (page, taskId) => {
  const detail = page.locator('[data-review-detail="true"]');
  const details = detail
    .locator("details.technical-details")
    .filter({ hasText: "审批提交" })
    .first();
  await openDetails(details);
  await expect(details).toContainText(taskId);
};

/**
 * 系统管理查询与命令：走真实传输层，带真实会话 cookie、真实 Origin 与真实授权面。
 * 管理面是独立入口（`/api/v1/administration/*`），不挂在工程上下文下。
 */
let administrationSequence = 0;
const administrationQuery = async (page, payload) => {
  administrationSequence += 1;
  return apiRequest(page, "POST", "/api/v1/administration/queries", {
    schemaVersion: "1",
    queryId: `ip11-administration-q-${administrationSequence}`,
    requestedAt: new Date().toISOString(),
    payload,
  });
};

const administrationCommand = async (page, commandId, payload) =>
  apiRequest(page, "POST", "/api/v1/administration/commands", {
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
    payload,
  });

test("三条业务窄读对工程成员成立：Agent 任务、复核与审计、报告导出均返回真实事实", async ({
  page,
}) => {
  await loginOperator(page, withProject("/agent"));

  const taskList = await submitQueryRequest(page, "agent-task.read", {
    kind: "list",
    pageSize: 25,
  });
  expect(taskList.status).toBe(200);
  expect(taskList.body.kind).toBe("succeeded");
  expect(taskList.body.result.kind).toBe("list");
  const taskIds = taskList.body.result.items.map((item) => item.agentTaskRef.reference.entityId);
  expect(taskIds).toContain(audit().agentTask.entityId);

  // 活动流按登记时点倒序返回真实条目：本次装配刚发生的报告导出命令必须在其中，
  // 证明读的是同一份审计事实，而不是空壳或占位。
  const activities = await submitQueryRequest(page, "review-audit.read", {
    kind: "activities",
    pageSize: 50,
  });
  expect(activities.status).toBe(200);
  expect(activities.body.kind).toBe("succeeded");
  expect(activities.body.result.kind).toBe("activities");
  expect(activities.body.result.items.length).toBeGreaterThan(0);
  const activityItems = [...activities.body.result.items];
  let activityCursor = activities.body.result.nextCursor;
  const activityAsOfRecordedAt = activities.body.result.asOfRecordedAt;
  // 固定首屏记录时点后有界续页；报告导出命令可能位于后续页，不能只看首屏 25/50 条。
  for (let pageIndex = 0; activityCursor !== undefined && pageIndex < 9; pageIndex += 1) {
    const next = await submitQueryRequest(page, "review-audit.read", {
      kind: "activities",
      pageSize: 50,
      asOfRecordedAt: activityAsOfRecordedAt,
      cursor: activityCursor,
    });
    expect(next.status).toBe(200);
    expect(next.body.kind).toBe("succeeded");
    expect(next.body.result.kind).toBe("activities");
    activityItems.push(...next.body.result.items);
    activityCursor = next.body.result.nextCursor;
  }
  for (const item of activityItems) {
    expect(typeof item.occurredAt).toBe("string");
    expect(typeof item.sourceType).toBe("string");
  }
  expect(
    activityItems.some((item) => item.commandId === "demo-c35-report-export"),
    "刚完成的真实报告导出命令必须出现在审计活动里",
  ).toBe(true);

  const policies = await submitQueryRequest(page, "projection.report-read", {
    kind: "policies",
  });
  expect(policies.status).toBe(200);
  expect(policies.body.kind).toBe("succeeded");
  expect(policies.body.result.items.map((item) => item.policyRef.entityId)).toContain(
    audit().reportExportPolicyRef.entityId,
  );
});

test("纯系统管理员在三条业务窄读口同形失败，在运维面照常可用", async ({ page }) => {
  await loginAdministrator(page, "/ops/access");

  // 管理身份成立，且被服务端明确判定为系统管理员（不是客户端推断）。
  const identity = await apiRequest(page, "GET", "/api/v1/administration");
  expect(identity.status).toBe(200);
  const identityBody = identity.body;
  expect(identityBody.result.isSystemAdministrator).toBe(true);
  expect(identityBody.result.allowedActions).toEqual(
    expect.arrayContaining([
      "create-account",
      "disable-account",
      "reset-password",
      "open-project",
      "suspend-project",
      "revise-membership",
    ]),
  );

  // 同一工程上，纯管理员的三条业务窄读一律按「无权与不存在同形」收口（HTTP 404 NOT_FOUND），
  // 而不是回一个说明存在性的 403。
  for (const [branch, payload] of [
    ["agent-task.read", { kind: "list", pageSize: 5 }],
    ["review-audit.read", { kind: "activities", pageSize: 5 }],
    ["projection.report-read", { kind: "policies" }],
  ]) {
    const response = await submitQueryRequest(page, branch, payload);
    expect(response.status, `${branch} 应按同形失败收口`).toBe(404);
    expect(response.body.code).toBe("NOT_FOUND");
  }

  // 业务页按无权呈现：顶栏明确本工程无权，业务页不泄露任何队列或任务内容。
  // CH-9：复核队列并入总览待办页签，队列区域自身仍按同一权限事实失败闭合。
  await gotoSpa(page, withProject("/overview", { tab: "todo" }));
  const engineeringMenu = page.locator("details.app-engineering-menu");
  await openDetails(engineeringMenu);
  await expect(engineeringMenu.getByText(/无法访问.*工程/)).toBeVisible();
  await expect(
    page
      .locator('[data-review-queue-section="true"]')
      .getByText("当前角色不具备复核队列的读取权限"),
  ).toBeVisible();
  await expect(page.getByText(audit().approvalSubmission.entityId)).toHaveCount(0);
});

test("任务未在列表页出现时，深链仍直接读取详情，技术故障后可重试", async ({ page }) => {
  let failDetail = true;
  await page.route("**/queries/agent-task.read", async (route) => {
    const body = route.request().postDataJSON();
    if (body.payload?.kind === "detail" && failDetail) return route.abort("connectionreset");
    if (body.payload?.kind === "list") {
      const response = await route.fetch();
      const result = await response.json();
      result.result.items = [];
      return route.fulfill({ response, json: result });
    }
    return route.continue();
  });
  await loginOperator(
    page,
    withProject(`/agent/tasks/${encodeURIComponent(audit().agentTask.entityId)}`, {
      taskVersion: audit().agentTask.versionId,
    }),
  );
  const retry = page.getByRole("button", { name: "重试读取", exact: true });
  await expect(retry).toBeVisible({ timeout: 30_000 });
  failDetail = false;
  await retry.click();
  await expectBudgetTable(page);
});

test("Agent 任务窄读按精确引用返回真实任务事实", async ({ page }) => {
  await loginOperator(page, withProject("/agent"));
  await expect(page.getByRole("heading", { name: "智能助手工作台", level: 1 })).toBeVisible();

  // 先用窄读口取回真实的任务信封，再拿这个逐字相同的信封去读详情与行动：断言的是
  // 服务端登记事实本身，页面渲染另由工作台/详情页各自的用例承担。
  const list = await submitQueryRequest(page, "agent-task.read", { kind: "list", pageSize: 25 });
  expect(list.status).toBe(200);
  expect(list.body.result.kind).toBe("list");
  const envelope = list.body.result.items.find(
    (item) => item.agentTaskRef.reference.entityId === audit().agentTask.entityId,
  )?.agentTaskRef;
  expect(envelope, "列表读必须包含夹具播种的清洗任务").toBeDefined();
  expect(envelope.modelDeploymentRef.entityId).toBe("demo-c15-cleaning-model");

  const detail = await submitQueryRequest(page, "agent-task.read", {
    kind: "detail",
    agentTaskRef: envelope,
  });
  expect(detail.status).toBe(200);
  expect(detail.body.result.summary.status).toBe("completed");
  expect(detail.body.result.summary.agentTaskRef.reference.entityId).toBe(
    audit().agentTask.entityId,
  );
  // 任务详情只给预算台账与正式结果引用，行动与候选各自按分区读，不混进详情。
  expect(detail.body.result.summary.taskVersion).toBeGreaterThan(0);

  const actions = await submitQueryRequest(page, "agent-task.read", {
    kind: "actions",
    agentTaskRef: envelope,
    pageSize: 25,
  });
  expect(actions.status).toBe(200);
  expect(actions.body.result.kind).toBe("actions");
  expect(actions.body.result.items.length).toBeGreaterThan(0);
  for (const action of actions.body.result.items) {
    // 行动标识必须是任务作用域内的真实标识，且每条都带真实登记的行动类型与用量。
    expect(action.actionId).toContain(audit().agentTask.entityId);
    expect(typeof action.actionType).toBe("string");
    expect(action.usage.toolInvocations).toBeGreaterThanOrEqual(0);
  }

  // 候选分区按服务端真实结果呈现：有候选的给候选表，没有的给空态，不允许用占位候选冒充。
  const pendingEnvelope = list.body.result.items.find(
    (item) => item.status === "pending" && item.agentTaskRef.taskType !== envelope.taskType,
  )?.agentTaskRef;
  expect(pendingEnvelope, "工作台须至少有一个待决任务").toBeDefined();
  const pendingCandidates = await submitQueryRequest(page, "agent-task.read", {
    kind: "candidates",
    agentTaskRef: pendingEnvelope,
    pageSize: 25,
  });
  expect(pendingCandidates.status).toBe(200);
  expect(pendingCandidates.body.result.kind).toBe("candidates");
});

test("助手会话默认呈现指令、消息与结果，确认卡确认前零写，可返回原业务位置", async ({ page }) => {
  const confirmWrites = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().includes("/commands/agent-task.confirm-command")
    )
      confirmWrites.push(request.url());
  });
  // 从业务页面进入助手会话：会话记录进入前的原位置。
  await loginOperator(page, withProject("/decisions"));
  await gotoSpa(page, withProject("/agent"));
  // 三视图渲染同一个会话视图。
  await expect(page.locator('[data-assistant-session="true"]')).toHaveCount(1);
  await expect(page.locator("[data-assistant-message]")).toHaveCount(0);
  await expect(page.locator('[data-agent-segment="result"]')).toBeVisible();
  await expect(page.locator('[data-assistant-region="actions"]')).toHaveCount(0);
  await expect(page.locator('[data-assistant-region="launch"]')).toHaveCount(0);
  // 确认卡只绑定已登记的当前提案；确认前没有任何领域写命令。
  const card = page.locator('[data-assistant-proposal-card="true"]');
  if ((await card.count()) > 0) {
    expect(await page.locator("[data-assistant-decision]").count()).toBe(2);
    expect(confirmWrites).toHaveLength(0);
    await card.getByRole("button", { name: "拒绝提案", exact: true }).click();
    await page
      .locator('dialog[aria-labelledby="confirmation-title"]')
      .getByRole("button", { name: "取消", exact: true })
      .click();
    expect(confirmWrites).toHaveLength(0);
  }
  // 返回原位置：回到进入会话前的业务位置。
  const back = page.locator('[data-assistant-return="true"]');
  await expect(back).toHaveCount(1);
  await back.click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/decisions");
  // 切工程后原位置属于旧工程：会话不再提供返回旧位置的入口。
  await gotoSpa(page, withProject("/agent"));
  await expect(page.locator('[data-assistant-return="true"]')).toHaveCount(1);
  await gotoSpa(page, "/agent?project=demo-c35-unknown-project");
  await expect(page.locator('[data-assistant-return="true"]')).toHaveCount(0);
});

test("确认对话框：焦点移入取消、Tab 环绕、Escape 归还焦点，且取消零写", async ({ page }) => {
  const decideCalls = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().includes("/commands/risk-identification.approve-acceptance")
    ) {
      decideCalls.push(request.url());
    }
  });

  // 决定从队列进入精确提交详情，再由详情页的动作清单发起。
  await loginOperator(page, withProject("/overview", { tab: "todo" }));
  const queueItem = (
    await reviewQueueRowByTask(page, audit().approvalSubmission.entityId)
  ).getByRole("link");
  await expect(queueItem).toBeVisible();
  await queueItem.click();
  const approvalDetail = page.locator('[data-review-detail="true"]');
  const trigger = approvalDetail.locator('[data-review-decision="approve-unchanged"] button');
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // 打开即把焦点移到取消按钮：默认落点是撤销而不是执行。
  await expect(page.getByRole("button", { name: "取消", exact: true })).toBeFocused();

  // Tab 环绕：从最后一个可聚焦元素继续 Tab 回到第一个，Shift+Tab 反向同理。
  await dialog.getByRole("button", { name: "确认提交" }).focus();
  await page.keyboard.press("Tab");
  await expect(dialog.locator("details.technical-details > summary").first()).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "确认提交" })).toBeFocused();

  // Escape 关闭并把焦点归还触发按钮；此前后端一个写请求都不该发生。
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(decideCalls).toEqual([]);

  // 再开一次并点取消：仍然零写。
  await trigger.click();
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(decideCalls).toEqual([]);
});

test("项目管理员仍能打开精确复核和原决定确认", async ({ page }) => {
  // 新角色平表下两种工程角色都持有读工程业务事实，Agent 窄读不再能按角色关闭；
  // 「无 Agent 权」的边界由本文件纯系统管理员在三条业务窄读上的同形失败承接。
  await server.setViewerMembershipStatus("active", "project-administrator");
  try {
    const accessRead = page.waitForResponse("**/api/v1/projects/*/access");
    await loginViewer(page, withProject("/overview", { tab: "todo" }));
    const presentation = await (await accessRead).json();
    expect(presentation.actions).toContain("approve-calibration");
    expect(presentation.actions).not.toContain("manage-system");
    await page.getByRole("link", { name: "查看决定队列", exact: true }).click();
    await page.getByRole("button", { name: "查看全部范围（只读）" }).click();
    const submission = audit().approvalSubmission;
    const row = await reviewQueueRowByTask(page, submission.entityId);
    await row.getByRole("link").click();
    await revealReviewDetailIdentity(page, submission.entityId);
    await expect(page.locator("[data-review-decision]")).toHaveCount(0);
    // 此历史提交未绑定单元。全范围入口保持只读，办理资格由精确提交的实际动作决定。
    await gotoSpa(
      page,
      withProject(`/decisions/${encodeURIComponent(submission.entityId)}`, {
        version: submission.versionId,
      }),
    );
    const approvalDetail = page.locator('[data-review-detail="true"]');
    await approvalDetail.locator('[data-review-decision="approve-unchanged"] button').click();
    await expect(
      page
        .locator('dialog[aria-labelledby="confirmation-title"]')
        .getByRole("button", { name: "确认提交" }),
    ).toBeEnabled();
    await page.keyboard.press("Escape");
    await gotoSpa(
      page,
      withProject(`/decisions/${encodeURIComponent(audit().approvalSubmission.entityId)}`, {
        version: audit().approvalSubmission.versionId,
      }),
    );
    await revealReviewDetailIdentity(page, audit().approvalSubmission.entityId);
  } finally {
    await server.setViewerMembershipStatus("active");
  }
});

test("识别分组复核：按类型呈现分支、不自造候选，决定经队列落库后可见", async ({ page }) => {
  const taskDetailPath = `/decisions/${encodeURIComponent(audit().approvalSubmission.entityId)}`;
  await loginOperator(
    page,
    withProject(taskDetailPath, { version: audit().approvalSubmission.versionId }),
  );
  // CH-9 D-10：旧识别复核地址仍永久解析到同任务同身份版本的统一复核详情。
  await gotoSpa(
    page,
    withProject(
      `/review/identification/${encodeURIComponent(audit().approvalSubmission.entityId)}`,
      {
        version: audit().approvalSubmission.versionId,
      },
    ),
  );
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === taskDetailPath &&
      url.searchParams.get("version") === audit().approvalSubmission.versionId,
  );
  const detail = page.locator('[data-review-detail="true"]');
  await expect(detail).toHaveAttribute("data-review-type", "identification-group");
  await expect(page.getByRole("heading", { name: "审批详情", level: 1 })).toBeVisible();
  await revealReviewDetailIdentity(page, audit().approvalSubmission.entityId);

  // 「修正并通过」只接受所属模块给出的候选集身份版本。复核详情未返回候选引用时它
  // 按业务不可用呈现，页面不得自造候选，也不得把候选输入框摆在决定之前。
  const candidates = page.locator('[data-review-candidates="true"]');
  await expect(candidates).toHaveAttribute("data-review-candidates-state", "empty");
  await expect(candidates.locator("[data-identification-candidate]")).toHaveCount(0);
  const revised = page
    .locator('[data-review-decision="approve-revised-candidate"]')
    .getByRole("button", { name: "修正并通过", exact: true });
  await expect(revised).toBeVisible();
  await expect(revised).toBeDisabled();

  // 真实提交一次按原样通过：决定经 C07 命令落库，并在总览待办页签的队列区域按精确引用回显。
  await gotoSpa(page, withProject("/overview", { tab: "todo" }));
  const row = await reviewQueueRowByTask(page, audit().approvalSubmission.entityId);
  await expect(row).toBeVisible();
  await row.getByRole("link").click();
  const approvalDetail = page.locator('[data-review-detail="true"]');
  await approvalDetail.locator('[data-review-decision="approve-unchanged"] button').click();
  await page.getByRole("dialog").getByRole("button", { name: "确认提交" }).click();
  await expect(approvalDetail).toHaveAttribute("data-review-status", "approved");
});

test("授权撤销在同一个账号上关闭已成立的读取", async ({ page }) => {
  // CH-9：`/review/audit` 不再随旧复核前缀解析，审计的规范地址是 `/review-audit/audit`。
  await loginViewer(page, withProject("/review-audit/audit"));
  // 审计页只呈现审计与追溯组入口，不再呈现知识组入口。
  await expect(page.locator('[data-governance-group="governance-audit"]')).toBeVisible();
  await expect(page.locator('[data-governance-group="governance-mechanism"]')).toHaveCount(0);
  expect(await governanceGroupPaths(page, "governance-audit")).toEqual(
    governanceGroupExpectedPaths("governance-audit"),
  );
  const beforeRevoke = await submitQueryRequest(page, "review-audit.read", {
    kind: "activities",
    pageSize: 25,
  });
  expect(beforeRevoke.status).toBe(200);

  // 真实 C06 成员状态改写：同一个账号、同一个成员，从 active 置为 removed。
  const removedVersion = await server.setViewerMembershipStatus("removed");
  expect(typeof removedVersion).toBe("string");
  try {
    const afterRevoke = await submitQueryRequest(page, "review-audit.read", {
      kind: "activities",
      pageSize: 25,
    });
    expect(afterRevoke.status).toBe(404);
    expect(afterRevoke.body.code).toBe("NOT_FOUND");

    // 页面也按同一权限事实失败闭合：点刷新触发重读，读取被授权面关闭后不再呈现旧内容。
    await page.getByRole("button", { name: "刷新", exact: true }).click();
    await expect(page.getByText("当前账号无权查看审计活动")).toBeVisible();
    await expect(page.getByText(/已显示 \d+ 条/)).toHaveCount(0);
  } finally {
    await server.setViewerMembershipStatus("active");
  }

  // 恢复授权后同一账号立刻恢复读取：证明关闭来自撤销本身。
  const restored = await submitQueryRequest(page, "review-audit.read", {
    kind: "activities",
    pageSize: 25,
  });
  expect(restored.status).toBe(200);
});

test("Agent 终态停止自动刷新，显式慢读单在途且切工程取消", async ({ page }) => {
  // 有界单在途与代次守卫都发生在请求层，这里直接在请求层观测：并发峰值、请求计数，
  // 以及切工程后在途请求是否被中止、节拍是否停掉。慢读由路由层施加，不改服务端。
  // 先真实直穿核对界面能把已登记任务的状态与预算显示出来，再放慢读观测单在途与中止。
  let inFlight = 0;
  let peakInFlight = 0;
  let started = 0;
  let slowRead = false;
  let holdNext = false;
  let releaseHeld;
  const held = new Promise((resolve) => {
    releaseHeld = resolve;
  });
  const pending = new Set();
  const aborted = [];
  page.on("requestfailed", (request) => {
    if (request.url().includes("/queries/agent-task.read")) {
      aborted.push(request.failure()?.errorText ?? "failed");
      if (pending.delete(request)) inFlight -= 1;
    }
  });
  await page.route("**/queries/agent-task.read", async (route) => {
    const request = route.request();
    const kind = request.postDataJSON()?.payload?.kind;
    if (kind !== "list" && kind !== "detail") {
      await route.continue();
      return;
    }
    started += 1;
    inFlight += 1;
    peakInFlight = Math.max(peakInFlight, inFlight);
    pending.add(request);
    if (slowRead) {
      // 8 秒慢读：跨越两个以上刷新节拍（5 秒一个），慢读期间不得堆积第二个请求。
      if (holdNext) await held;
      else await new Promise((resolve) => setTimeout(resolve, 8_000));
    }
    if (pending.delete(request)) inFlight -= 1;
    try {
      await route.continue();
    } catch {
      // 页面已切工程并中止在途请求时路由放行会失败：这正是代次守卫要拦的场景。
    }
  });

  await loginOperator(page, withProject("/agent"));
  await expect(page.getByRole("heading", { name: "智能助手工作台", level: 1 })).toBeVisible();

  // 已登记任务必须真正落到界面：列表读到真实事实后按精确身份渲染任务标识与其状态，
  // 而不是永久停在读取中。清空快照曾把代际归零，真实响应永远对不上代次而被丢弃。
  const registeredRow = page
    .locator(".awb-task-item", { hasText: "数据清洗与部分可用判断" })
    .first();
  await expect(registeredRow).toBeVisible({ timeout: 30_000 });
  await expect(registeredRow.getByText("已完成")).toBeVisible();
  await openTechnicalDetails(registeredRow, audit().agentTask.entityId);
  // 共享详情与预算台账同样呈现真实事实；列头取自服务端预算台账，不是前端自造。
  await expectBudgetTable(page);

  const terminalBaseline = started;
  await page.waitForTimeout(6_000);
  expect(started, "终态不再自动刷新").toBe(terminalBaseline);
  slowRead = true;
  const slowBaseline = started;
  await page.getByRole("button", { name: "立即刷新", exact: true }).click();
  await expect.poll(() => started, { timeout: 30_000 }).toBeGreaterThanOrEqual(slowBaseline + 2);
  expect(peakInFlight, "任何时刻最多一个在途请求").toBe(1);

  // 把一次在途读取钉住，保证切工程时确实有在途请求可中止。
  holdNext = true;
  const heldBaseline = started;
  await expect(page.getByRole("button", { name: "立即刷新", exact: true })).toBeEnabled({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "立即刷新", exact: true }).click();
  await expect.poll(() => started, { timeout: 30_000 }).toBeGreaterThanOrEqual(heldBaseline + 1);
  expect(inFlight, "切换前必须存在在途读取").toBe(1);

  // 切到不存在的工程上下文：在途读取被中止，本工程的事实立即清空、不再节拍刷新。
  const beforeSwitch = started;
  try {
    await gotoSpa(page, "/agent?project=demo-c35-unknown-project");
    await expect
      .poll(() => aborted.length, { message: "切工程必须中止在途读取" })
      .toBeGreaterThanOrEqual(1);
  } finally {
    releaseHeld();
  }
  await page.waitForTimeout(15_000);
  expect(started, "切工程后不得再向旧工程发起刷新").toBe(beforeSwitch);
});

test("Agent 段读取中隐藏后结束 loading，恢复后可重新读取同一真实行动", async ({ page }) => {
  const gate = Promise.withResolvers();
  const intercepted = Promise.withResolvers();
  let hold = true;
  await page.route("**/queries/agent-task.read", async (route) => {
    if (route.request().postDataJSON()?.payload?.kind !== "actions" || !hold) {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const body = await response.json();
    intercepted.resolve(body.result.items[0].actionId);
    await gate.promise;
    await route.fulfill({ response }).catch(() => undefined);
  });
  try {
    await loginOperator(page, withProject("/agent"));
    const actionId = await intercepted.promise;
    const section = page.locator('[data-agent-segment="actions"]');
    await expect(section).toHaveAttribute("aria-busy", "true");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    hold = false;
    gate.resolve();
    await expect(section).toHaveAttribute("aria-busy", "false");
    await page.getByRole("button", { name: "立即刷新", exact: true }).click();
    await openTechnicalDetails(section, actionId);
  } finally {
    gate.resolve();
    await page.unroute("**/queries/agent-task.read");
  }
});

test("报告导出：登记策略、范围预览与真实 JSON 下载，下载后对象 URL 被释放", async ({ page }) => {
  const reportReads = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/queries/projection.report-read"))
      reportReads.push(request.postDataJSON());
  });
  await page.addInitScript(() => {
    const created = [];
    const revoked = [];
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (value) => {
      const url = create(value);
      created.push(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      revoked.push(url);
      return revoke(url);
    };
    window.__objectUrls = { created, revoked };
  });

  await loginOperator(
    page,
    withProject("/report/export", {
      sourceKind: "query-result",
      sourceId: audit().reportQueryResultRef.entityId,
      sourceVersion: audit().reportQueryResultRef.versionId,
    }),
  );
  await expect(page.getByRole("heading", { name: "报告导出", level: 1 })).toBeVisible();
  // 报告页只呈现审计与追溯组入口，不再呈现知识组入口。
  await expect(page.locator('[data-governance-group="governance-audit"]')).toBeVisible();
  await expect(page.locator('[data-governance-group="governance-mechanism"]')).toHaveCount(0);
  expect(await governanceGroupPaths(page, "governance-audit")).toEqual(
    governanceGroupExpectedPaths("governance-audit"),
  );
  // 已登记的版本化导出策略真实呈现。
  await openTechnicalDetails(
    page.locator('section[aria-label="报告策略"]'),
    audit().reportExportPolicyRef.entityId,
  );
  // 真实登记的导出工件出现在导出历史里，来源引用是同一次 risk-overview 登记。
  await openDetails(page.locator('details:has(> section[aria-label="历史报告"])'));
  const historyDetails = await openTechnicalDetails(
    page.locator('section[aria-label="历史报告"]'),
    audit().reportExportArtifactRef.reference.entityId,
  );
  await expect(historyDetails).toContainText(audit().reportQueryResultRef.entityId);

  // 范围预览按登记引用发起：真实读取服务端登记的查询结果，不扫全工程。
  await page.getByRole("button", { name: "预览报告范围" }).click();
  const preview = page.getByRole("region", { name: "报告范围预览" });
  await expect(preview.getByText("本页条目数")).toBeVisible();
  await openTechnicalDetails(preview, "risk-overview");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载报告", exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename().length).toBeGreaterThan(0);
  const failure = await file.createReadStream().then(
    (stream) =>
      new Promise((resolve, reject) => {
        const chunks = [];
        stream.on("data", (chunk) => chunks.push(chunk));
        stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
        stream.on("error", reject);
      }),
  );
  // 下载正文是服务端登记的 JSON 工件原样落地：能解析，且带导出身份。
  const body = JSON.parse(failure);
  expect(body.format).toBe("json");
  expect(body.queryResultRef.reference.entityId).toBe(audit().reportQueryResultRef.entityId);
  const generated = await submitQueryRequest(page, "projection.export", {
    sourceRef: { kind: "query-result", reference: audit().reportQueryResultRef },
    exportPolicyRef: audit().reportExportPolicyRef,
  });
  expect(generated.status).toBe(200);
  expect(generated.body.kind).toBe("succeeded");
  const generatedArtifact = await submitQueryRequest(page, "projection.report-read", {
    kind: "artifact",
    exportArtifactRef: generated.body.result.exportArtifactRef,
  });
  expect(generatedArtifact.status).toBe(200);
  expect(generatedArtifact.body.result.body.items).toEqual(body.items);
  for (const kind of ["history", "preview", "artifact"]) {
    const reads = reportReads.filter((request) => request.payload.kind === kind);
    expect(reads.length).toBeGreaterThan(0);
    for (const request of reads) expect(request.requestedSourceVersionRefs).toEqual([]);
  }

  // 下载期间页面持有的对象 URL 尚未撤销（否则浏览器取不到文件），
  // 离开页面时必须被释放。
  const heldAfterDownload = await page.evaluate(() => ({
    created: window.__objectUrls.created.length,
    revoked: window.__objectUrls.revoked.length,
  }));
  expect(heldAfterDownload.created).toBeGreaterThanOrEqual(1);
  expect(heldAfterDownload.revoked).toBeLessThan(heldAfterDownload.created);

  // SPA 切换到另一页：同一文档内才能观测对象 URL 是否随卸载释放
  //（整页跳转会重建 JS  realm，前一页创建的 URL 记录会随之消失）。
  await gotoSpa(page, withProject("/agent"));
  // 等到目标页真正提交（旧页随之卸载并执行清理），再核对释放计数。
  await expect(page.getByRole("heading", { name: "智能助手工作台", level: 1 })).toBeVisible();
  const afterLeave = await page.evaluate(() => window.__objectUrls);
  expect(afterLeave.revoked.length).toBeGreaterThanOrEqual(afterLeave.created.length);
  expect(afterLeave.created.length).toBeGreaterThanOrEqual(1);
});

test("报告生成经统一确认：取消零生成命令，确认按冻结查询信封生成，重试复用同一身份", async ({
  page,
}) => {
  // 首条生成请求被传输层中断：页面必须按可重试失败收口，重试才复用同一冻结信封。
  let failNextExport = true;
  await page.route("**/queries/projection.export", async (route) => {
    if (failNextExport) {
      failNextExport = false;
      await route.abort("failed");
      return;
    }
    await route.continue();
  });
  const exportBodies = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/queries/projection.export")) {
      exportBodies.push(request.postDataJSON());
    }
  });

  await loginOperator(
    page,
    withProject("/report/export", {
      sourceKind: "query-result",
      sourceId: audit().reportQueryResultRef.entityId,
      sourceVersion: audit().reportQueryResultRef.versionId,
    }),
  );
  await expect(page.getByRole("heading", { name: "报告导出", level: 1 })).toBeVisible();
  const dialog = page.getByRole("dialog");

  // 取消确认：不发出任何生成命令，也不产生任何生成请求。
  await page.getByRole("button", { name: "生成报告" }).click();
  await expect(dialog).toBeVisible();
  await dialog.locator("details.technical-details > summary").click();
  // 确认摘要展示冻结身份：作用域、精确输入版本与外部副作用。
  await expect(
    dialog
      .getByRole("region", { name: "目标对象" })
      .getByText(audit().reportQueryResultRef.entityId),
  ).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "操作影响", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(dialog).toHaveCount(0);
  expect(exportBodies).toHaveLength(0);

  // 确认：首条响应丢失按可重试失败收口，不冒充成功。
  await page.getByRole("button", { name: "生成报告" }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "确认提交" }).click();
  await expect(dialog.getByRole("button", { name: "重试" })).toBeVisible({ timeout: 30_000 });
  expect(exportBodies).toHaveLength(1);

  // 重试复用同一冻结身份：queryId、requestedAt 与载荷逐字节不变。
  await dialog.getByRole("button", { name: "重试" }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  expect(exportBodies).toHaveLength(2);
  expect(exportBodies[1]).toEqual(exportBodies[0]);
  const envelope = exportBodies[0];
  expect(envelope.schemaVersion).toBe("1");
  expect(envelope.queryId).toBeTruthy();
  expect(envelope.requestedAt).toBeTruthy();
  // 走既有查询信封：只读分支不冒充命令，不发 commandId/issuedAt。
  expect(envelope.commandId).toBeUndefined();
  expect(envelope.issuedAt).toBeUndefined();
  expect(envelope.payload.sourceRef.kind).toBe("query-result");
  expect(envelope.payload.sourceRef.reference.entityId).toBe(audit().reportQueryResultRef.entityId);
  expect(envelope.payload.exportPolicyRef.entityId).toBe(audit().reportExportPolicyRef.entityId);

  // 生成成功：真实工件引用回到页面。
  await expect(page.getByRole("button", { name: "下载新生成报告" })).toBeVisible();
});

test("备份与恢复未接入：路由不存在、页面零恢复请求、零可触发动作", async ({ page }) => {
  const recoveryCalls = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/(backup|recover|restore|recovery)/iu.test(path)) {
      recoveryCalls.push(`${request.method()} ${path}`);
    }
  });

  await loginOperator(page, "/ops/backup");
  await page.waitForTimeout(1_000);

  // 备份/恢复能力整项缺席：传输层没有对应路由（404），因此不存在可被调用的恢复入口。
  for (const path of ["/api/v1/backup", "/api/v1/backup/restore", "/api/v1/operations/recovery"]) {
    const response = await apiRequest(page, "POST", path, { schemaVersion: "1" });
    expect(response.status, `${path} 不得存在`).toBe(404);
  }

  // 上面的 404 探测与首次整页导航是测试自己发出的请求，不计入页面行为：
  // 清零后只观测页面在运维区内是否自发发出备份/恢复请求。
  recoveryCalls.length = 0;

  // 页面在整个运维区内不发任何备份/恢复请求，也没有可触发恢复的控件。
  for (const path of ["/ops/backup", "/ops/health", "/ops/model-versions"]) {
    await gotoSpa(page, path);
    await page.waitForTimeout(500);
  }
  expect(recoveryCalls).toEqual([]);
  expect(await page.getByRole("button", { name: /恢复|还原|回滚/u }).count()).toBe(0);
});
test("运维读取面按真实事实呈现：健康给出组件状态与缺席原因，模型版本只列已登记引用", async ({
  page,
}) => {
  await loginAdministrator(page, "/ops/health");

  const health = await apiRequest(page, "POST", "/api/v1/operations/queries", {
    schemaVersion: "1",
    queryId: "ip11-health-1",
    requestedAt: new Date().toISOString(),
    payload: { kind: "health" },
  });
  expect(health.status).toBe(200);
  expect(health.body.kind).toBe("succeeded");
  expect(health.body.result.kind).toBe("health");
  expect(typeof health.body.result.capturedAt).toBe("string");
  const components = Object.fromEntries(
    health.body.result.components.map((item) => [item.componentId, item]),
  );
  // 四个登记组件逐个有结论：本装配真实有窄探针的两个按可用呈现，
  // 没有窄探针与未接线的如实呈现未知与稳定原因码，不谎报可用。
  expect(Object.keys(components).sort()).toEqual([
    "api",
    "artifact-store",
    "model-gateway",
    "postgresql",
  ]);
  expect(components.postgresql.status).toBe("available");
  expect(components["artifact-store"].status).toBe("available");
  expect(components.api.status).toBe("unknown");
  expect(components.api.reasonCode).toBe("PROBE_NOT_CONFIGURED");
  expect(components["model-gateway"].status).toBe("unknown");
  expect(components["model-gateway"].reasonCode).toBe("MODEL_DEPLOYMENT_NOT_CONFIGURED");

  const healthCard = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "组件状态", exact: true }) });
  const healthTable = healthCard.getByRole("table");
  await expect(healthTable.locator("tbody tr")).toHaveCount(4);
  for (const [label, status, reason] of [
    ["API", "未知", "未配置运行检查"],
    ["PostgreSQL", "可用", "—"],
    ["工件存储", "可用", "—"],
    ["模型网关", "未知", "模型部署尚未配置"],
  ]) {
    const row = healthTable.locator("tbody tr").filter({
      has: page.getByRole("cell", { name: label, exact: true }),
    });
    await expect(row).toHaveCount(1);
    await expect(row.getByRole("cell")).toContainText([label, status, reason]);
  }

  const technicalDetails = await openTechnicalDetails(healthCard, "组件 1");
  for (const componentId of ["api", "postgresql", "artifact-store", "model-gateway"]) {
    await expect(technicalDetails).toContainText(componentId);
  }
  await expect(technicalDetails).toContainText("PROBE_NOT_CONFIGURED");
  await expect(technicalDetails).toContainText("MODEL_DEPLOYMENT_NOT_CONFIGURED");

  const versions = await apiRequest(page, "POST", "/api/v1/operations/queries", {
    schemaVersion: "1",
    queryId: "ip11-model-versions-1",
    requestedAt: new Date().toISOString(),
    payload: { kind: "model-versions" },
  });
  expect(versions.status).toBe(200);
  expect(versions.body.result.kind).toBe("model-versions");
  const items = versions.body.result.items;
  // 真实注册进 C08 注册表的四类任务定义逐项列出，引用全部取自已登记部署配置。
  expect(items.map((item) => item.taskType).sort()).toEqual(
    [...audit().modelVersionTaskTypes].sort(),
  );
  for (const item of items) {
    expect(item.modelVersionRef.entityId).toMatch(/^demo-model-/u);
    expect(item.modelVersionRef.versionId).toBe("1");
    expect(item.promptTemplateRef.versionId).toBe("1");
    expect(item.budgetPolicyRef.versionId).toBe("1");
    expect(item.supportedTriggerModes.length).toBeGreaterThan(0);
    // 服务地址、别名、权重路径与提示正文不在这一读面披露。
    expect(item.baseUrl).toBeUndefined();
    expect(item.modelAlias).toBeUndefined();
  }
});

test("系统管理表单直接确认：取消零写、单次提交且工程草稿跨目录刷新保持", async ({
  page,
  browser,
}) => {
  await loginAdministrator(page, "/ops/access");
  const commands: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/v1/administration/commands"))
      commands.push(request.postData() ?? "");
  });

  const stamp = `ip02-${Date.now().toString(36)}`;
  const loginName = `${stamp}-account`;
  const displayName = `IP-02 确认 ${stamp}`;
  const projectName = `广白区间 ${stamp}`;
  const password = "Riskflow-Cancel-2030!";

  const nameInput = page.getByLabel("工程名称", { exact: true });
  await nameInput.fill(projectName);
  await page.locator("#pjwf-initial-manager").selectOption(server.operatorAccountId);
  await page.getByLabel("登录名", { exact: true }).fill(loginName);
  await page.getByLabel("姓名", { exact: true }).fill(displayName);
  await page.getByLabel("初始口令", { exact: true }).fill(password);
  await page.getByRole("button", { name: "创建账号", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText(password);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("初始口令", { exact: true })).toHaveValue("");
  expect(commands).toEqual([]);

  await page.getByLabel("初始口令", { exact: true }).fill(password);
  await page.getByRole("button", { name: "创建账号", exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "确认提交", exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  const notice = page.getByRole("status").filter({ hasText: "提交成功" });
  await expect(notice).toBeVisible();
  await page.getByLabel("登录名", { exact: true }).click();
  await expect(page.getByLabel("登录名", { exact: true })).toBeFocused();
  await expect(notice).toHaveCount(0);

  await expect(page.getByRole("cell", { name: new RegExp(displayName) })).toBeVisible({
    timeout: 30_000,
  });
  expect(commands).toHaveLength(1);
  expect(JSON.parse(commands[0] ?? "{}").payload).toMatchObject({
    kind: "create-account",
    loginName,
  });
  await expect(nameInput).toHaveValue(projectName);
  await expect(page.locator("#pjwf-initial-manager")).toHaveValue(server.operatorAccountId);
  await expect(
    page.locator("#pjwf-initial-manager option").filter({ hasText: displayName }),
  ).toHaveCount(1);

  await page.getByRole("button", { name: "开通工程", exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(projectName);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(commands).toHaveLength(1);
  await expect(nameInput).toHaveValue(projectName);
  await expect(page.locator("#pjwf-initial-manager")).toHaveValue(server.operatorAccountId);

  await page.getByRole("button", { name: "开通工程", exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "确认提交", exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  expect(commands).toHaveLength(2);
  expect(commands.map((command) => JSON.parse(command).payload.kind)).toEqual([
    "create-account",
    "open-project",
  ]);
  const { projectId, name } = JSON.parse(commands[1]!).payload;
  expect(name).toBe(projectName);
  expect(projectId).toBeTruthy();
  expect(projectId).not.toBe(projectName);
  await expect(page.getByRole("cell", { name: projectName, exact: true })).toBeVisible();
  await expect(nameInput).toHaveValue("");
  await expect(page.locator("#pjwf-initial-manager")).toHaveValue("");

  const account = page.getByRole("combobox", { name: "成员账号" });
  const option = account.getByRole("option", { name: new RegExp(loginName) });
  await expect(option).toHaveCount(1);
  const accountId = await option.getAttribute("value");
  await account.selectOption(accountId!);
  const add = page.getByRole("button", { name: "添加成员", exact: true });
  await add.click();
  await expect(dialog).toContainText(loginName);
  await expect(dialog).toContainText(projectName);
  await expect(dialog.getByRole("button", { name: "取消" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "确认提交" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(commands).toHaveLength(2);
  await add.click();
  await dialog.getByRole("button", { name: "确认提交" }).click();
  await expect(dialog).toHaveCount(0);
  expect(commands).toHaveLength(3);
  const added = JSON.parse(commands[2]!).payload;
  expect(added).toMatchObject({
    kind: "revise-membership",
    projectId,
    accountId,
    expectedVersion: "none",
    role: "operator",
    status: "active",
  });
  expect(added.spatialScopeRefs).toHaveLength(1);
  const row = page.getByRole("row").filter({ hasText: loginName }).filter({ hasText: "操作员" });
  await expect(row).toBeVisible();
  await expect(option).toHaveCount(0);
  await row.getByRole("button", { name: "修订" }).click();
  await expect(account).toBeDisabled();
  await page.getByRole("button", { name: "提交修订" }).click();
  await dialog.getByRole("button", { name: "确认提交" }).click();
  await expect(dialog).toHaveCount(0);
  expect(JSON.parse(commands[3]!).payload).toMatchObject({
    membershipId: added.membershipId,
    expectedVersion: { entityId: added.membershipId },
    spatialScopeRefs: added.spatialScopeRefs,
  });

  const manager = await browser.newPage({ ignoreHTTPSErrors: true });
  try {
    await loginOperator(manager, withProject("/scope/context", { project: projectId }));
    await expect(manager.getByLabel("工程名称", { exact: true })).toHaveValue(projectName);
  } finally {
    await manager.close();
  }
});

test("六项系统管理动作在系统管理员会话里逐项真实执行并回到目录核对", async ({ page }) => {
  await loginAdministrator(page, "/ops/access");

  const stamp = `ip11-${Date.now().toString(36)}`;
  const loginName = `${stamp}-admin`;
  const projectId = `${stamp}-project`;
  const password = "Riskflow-Ip11-2030!";

  // 1) 创建账号：命令携带幂等键，成功回执给出真实账号引用。
  const created = await administrationCommand(page, `${stamp}-create`, {
    kind: "create-account",
    expectedVersion: "none",
    loginName,
    displayName: "IP-11 管理动作验收",
    password,
  });
  expect(created.status).toBe(200);
  expect(created.body.kind).toBe("succeeded");
  const accountId = created.body.result.resultRef.entityId;
  expect(typeof accountId).toBe("string");

  // 目录回读：新账号按登录名出现，状态正常且需改密。
  let accounts = await administrationQuery(page, { kind: "accounts", pageSize: 25 });
  let account = accounts.body.result.items.find((item) => item.loginName === loginName);
  expect(account, "创建后账号必须出现在系统目录里").toBeDefined();
  expect(account.accountRef.entityId).toBe(accountId);
  expect(account.status).toBe("active");
  expect(account.passwordChangeRequired).toBe(true);

  // 2) 重置口令：命令携带目录里的当前账号版本（创建后为 v1），成功且目录不回传任何派生口令。
  const reset = await administrationCommand(page, `${stamp}-reset`, {
    kind: "reset-password",
    expectedVersion: account.accountRef,
    accountId,
    password: "Riskflow-Ip11-Reset-2030!",
  });
  expect(reset.status).toBe(200);
  expect(reset.body.kind).toBe("succeeded");
  expect(JSON.stringify(accounts.body)).not.toContain("Riskflow");

  // 3) 停用账号：重置已推进安全版本，先从目录取回当前版本再提交；目录状态改写为已停用。
  accounts = await administrationQuery(page, { kind: "accounts", pageSize: 25 });
  const beforeDisable = accounts.body.result.items.find((item) => item.loginName === loginName);
  const disabled = await administrationCommand(page, `${stamp}-disable`, {
    kind: "disable-account",
    expectedVersion: beforeDisable.accountRef,
    accountId,
  });
  expect(disabled.status).toBe(200);
  expect(disabled.body.kind, JSON.stringify(disabled.body)).toBe("succeeded");
  accounts = await administrationQuery(page, { kind: "accounts", pageSize: 25 });
  account = accounts.body.result.items.find((item) => item.loginName === loginName);
  expect(account.status).toBe("disabled");

  // 4) 开通工程：初始风险负责人是目录里真实存在的工程管理员账号。
  accounts = await administrationQuery(page, { kind: "accounts", pageSize: 25 });
  const operatorAccount = accounts.body.result.items.find(
    (item) => item.loginName === server.operatorLogin,
  );
  expect(operatorAccount).toBeDefined();
  const opened = await administrationCommand(page, `${stamp}-open`, {
    kind: "open-project",
    expectedVersion: "none",
    projectId,
    initialRiskManagerAccountId: operatorAccount.accountRef.entityId,
  });
  expect(opened.status).toBe(200);
  expect(opened.body.kind, JSON.stringify(opened.body)).toBe("succeeded");
  const projects = await administrationQuery(page, { kind: "projects", pageSize: 25 });
  let project = projects.body.result.items.find((item) => item.projectId === projectId);
  expect(project, "开通后工程必须出现在系统目录里").toBeDefined();
  expect(project.status).toBe("active");

  // 5) 修订成员：按目录里的真实成员引用与当前版本修订工程角色。
  // 角色平表已收敛为单值修订，因此本步给出该成员应有的完整角色并回读核对。
  const memberships = await administrationQuery(page, {
    kind: "memberships",
    projectId,
    pageSize: 25,
  });
  const membership = memberships.body.result.items.find(
    (item) => item.accountRef.entityId === operatorAccount.accountRef.entityId,
  );
  expect(membership, "新工程应有初始风险负责人成员").toBeDefined();
  expect(membership.status).toBe("active");
  const revised = await administrationCommand(page, `${stamp}-revise`, {
    kind: "revise-membership",
    expectedVersion: membership.membershipRef,
    projectId,
    membershipId: membership.membershipRef.entityId,
    accountId: operatorAccount.accountRef.entityId,
    role: "project-administrator",
    spatialScopeRefs: membership.spatialScopeRefs,
    status: "active",
  });
  expect(revised.status).toBe(200);
  expect(revised.body.kind, JSON.stringify(revised.body)).toBe("succeeded");
  const afterRevise = await administrationQuery(page, {
    kind: "memberships",
    projectId,
    pageSize: 25,
  });
  const revisedItem = afterRevise.body.result.items.find(
    (item) => item.accountRef.entityId === operatorAccount.accountRef.entityId,
  );
  expect(revisedItem.role).toBe("project-administrator");

  // 6) 暂停工程：携带目录披露的当前访问修订，目录状态改写为已暂停。
  const suspendPayload = {
    kind: "suspend-project",
    expectedVersion: project.accessRevisionRef,
    projectId,
  };
  const suspended = await administrationCommand(page, `${stamp}-suspend`, suspendPayload);
  expect(suspended.status).toBe(200);
  expect(suspended.body.kind, JSON.stringify(suspended.body)).toBe("succeeded");
  const afterSuspend = await administrationQuery(page, { kind: "projects", pageSize: 25 });
  project = afterSuspend.body.result.items.find((item) => item.projectId === projectId);
  expect(project.status).toBe("suspended");

  // 幂等：同一 commandId 重放不重复产生业务事实，回执版本不前进。
  const replay = await administrationCommand(page, `${stamp}-suspend`, suspendPayload);
  expect(replay.status).toBe(200);
  expect(replay.body.result.resultRef).toEqual(suspended.body.result.resultRef);
});

test("公共资料维护资格经管理 UI 授予与撤销：取消零写、真实修订回执与管理员继承不可撤销", async ({
  page,
}) => {
  await loginAdministrator(page, "/ops/access");

  const materialGrantCommands = [];
  page.on("request", (request) => {
    if (request.method() !== "POST" || !request.url().endsWith("/api/v1/administration/commands"))
      return;
    const body = request.postDataJSON();
    if (body?.payload?.kind === "revise-material-library-grant") materialGrantCommands.push(body);
  });

  let accounts = await administrationQuery(page, { kind: "accounts", pageSize: 25 });
  const viewer = accounts.body.result.items.find((item) => item.loginName === server.viewerLogin);
  expect(viewer, "普通验收账号必须出现在系统目录里").toBeDefined();
  expect(viewer.materialLibraryAccess).toEqual({ canMaintain: false, inherited: false });
  const administrator = accounts.body.result.items.find(
    (item) => item.loginName === server.administratorLogin,
  );
  expect(administrator.materialLibraryAccess).toEqual({ canMaintain: true, inherited: true });

  const accountCard = page
    .locator("section.card")
    .filter({ has: page.getByRole("heading", { name: "账号", exact: true }) });
  const viewerRow = accountCard.locator("tbody tr").filter({ hasText: server.viewerLogin });
  await expect(viewerRow).toHaveCount(1);
  await expect(viewerRow).toContainText("未授予");
  const administratorRow = accountCard
    .locator("tbody tr")
    .filter({ hasText: server.administratorLogin });
  await expect(administratorRow).toHaveCount(1);
  await expect(administratorRow).toContainText("管理员默认");
  await expect(administratorRow.getByRole("button", { name: /授予维护|撤销授予/ })).toHaveCount(0);

  const dialog = page.getByRole("dialog");
  await viewerRow.getByRole("button", { name: "授予维护", exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(server.viewerLogin);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(materialGrantCommands).toHaveLength(0);

  const grantResponsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/api/v1/administration/commands") &&
      response.request().postDataJSON()?.payload?.kind === "revise-material-library-grant",
  );
  await viewerRow.getByRole("button", { name: "授予维护", exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "确认提交", exact: true }).click();
  const grantResponse = await grantResponsePromise;
  expect(grantResponse.status()).toBe(200);
  const grantReceipt = await grantResponse.json();
  expect(grantReceipt.kind).toBe("succeeded");
  expect(grantReceipt.result.resultRef).toEqual({
    entityId: `material-library-grant:${viewer.accountRef.entityId}`,
    versionId: "1",
  });
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  expect(materialGrantCommands).toHaveLength(1);
  expect(materialGrantCommands[0].payload).toEqual({
    kind: "revise-material-library-grant",
    expectedVersion: "none",
    accountId: viewer.accountRef.entityId,
    canMaintain: true,
  });

  const grantRevision = grantReceipt.result.resultRef;
  accounts = await administrationQuery(page, { kind: "accounts", pageSize: 25 });
  expect(
    accounts.body.result.items.find((item) => item.loginName === server.viewerLogin)
      .materialLibraryAccess,
  ).toEqual({ canMaintain: true, inherited: false, revisionRef: grantRevision });
  await expect(viewerRow.getByRole("button", { name: "撤销授予", exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(viewerRow).toContainText("已授予");

  const revokeResponsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/api/v1/administration/commands") &&
      response.request().postDataJSON()?.payload?.kind === "revise-material-library-grant",
  );
  await viewerRow.getByRole("button", { name: "撤销授予", exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(server.viewerLogin);
  await dialog.getByRole("button", { name: "确认提交", exact: true }).click();
  const revokeResponse = await revokeResponsePromise;
  expect(revokeResponse.status()).toBe(200);
  const revokeReceipt = await revokeResponse.json();
  expect(revokeReceipt.kind).toBe("succeeded");
  expect(revokeReceipt.result.resultRef).toEqual({
    entityId: grantRevision.entityId,
    versionId: "2",
  });
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  expect(materialGrantCommands).toHaveLength(2);
  expect(materialGrantCommands[1].payload).toEqual({
    kind: "revise-material-library-grant",
    expectedVersion: grantRevision,
    accountId: viewer.accountRef.entityId,
    canMaintain: false,
  });

  accounts = await administrationQuery(page, { kind: "accounts", pageSize: 25 });
  expect(
    accounts.body.result.items.find((item) => item.loginName === server.viewerLogin)
      .materialLibraryAccess,
  ).toEqual({
    canMaintain: false,
    inherited: false,
    revisionRef: { entityId: grantRevision.entityId, versionId: "2" },
  });
  await expect(viewerRow.getByRole("button", { name: "授予维护", exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(viewerRow).toContainText("未授予");
  await expect(administratorRow.getByRole("button", { name: /授予维护|撤销授予/ })).toHaveCount(0);
});

test("系统管理员在工作流管理确认发布提示词并恢复默认", async ({ page }) => {
  await loginAdministrator(page, "/ops/access");
  await gotoSpa(page, "/ops/workflows");
  await expect((await openUserMenu(page)).getByRole("link", { name: "工作流管理" })).toBeVisible();
  await page.getByRole("button", { name: /资料清洗/ }).click();
  const prompt = page.getByRole("textbox", { name: /提示词/ });
  const original = await prompt.inputValue();
  const revised = original + "\n逐条复核证据定位。";
  await prompt.fill(revised);
  await page.getByRole("button", { name: "发布", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^确\s*认$/ })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "已发布" })).toBeVisible();
  await expect(prompt).toHaveValue(revised);
  await page.getByRole("button", { name: "恢复默认", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^确\s*认$/ })
    .click();
  await expect(prompt).toHaveValue(original);
});

test("非系统管理员在系统管理面按无权与不存在同形收口", async ({ page }) => {
  await loginOperator(page, "/ops/access");

  // D-10：普通有效会话的 identity 读取成功返回 false，不披露任何系统对象；
  // 目录、写入与运维查询才按无权与不存在同形收口。
  const identity = await apiRequest(page, "GET", "/api/v1/administration");
  expect(identity.status).toBe(200);
  expect(identity.body.kind).toBe("succeeded");
  expect(identity.body.result.isSystemAdministrator).toBe(false);

  const accounts = await administrationQuery(page, { kind: "accounts", pageSize: 25 });
  expect(accounts.status).toBe(404);
  expect(accounts.body.code).toBe("NOT_FOUND");

  // 管理命令同样无权：不因会话有效就放行。
  const attempt = await administrationCommand(page, "ip11-unauthorized-command", {
    kind: "open-project",
    expectedVersion: "none",
    projectId: `ip11-unauthorized-${Date.now().toString(36)}`,
    initialRiskManagerAccountId: server.operatorAccountId,
  });
  expect(attempt.status).toBe(404);
  expect(attempt.body.code).toBe("NOT_FOUND");

  // 运维读取面同样只向系统管理员披露。
  const health = await apiRequest(page, "POST", "/api/v1/operations/queries", {
    schemaVersion: "1",
    queryId: "ip11-unauthorized-health",
    requestedAt: new Date().toISOString(),
    payload: { kind: "health" },
  });
  expect(health.status).toBe(404);
  const workflows = await apiRequest(page, "POST", "/api/v1/operations/workflows/queries", {
    kind: "list",
  });
  expect(workflows.status).toBe(404);
  await page.goto(`${server.origin}/ops/workflows`);
  await expect(page.getByRole("heading", { name: "无权访问" })).toBeVisible();
  await expect((await openUserMenu(page)).getByRole("link", { name: "工作流管理" })).toHaveCount(0);
});
