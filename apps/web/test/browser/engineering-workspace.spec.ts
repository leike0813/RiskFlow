/**
 * 06 工程工作区真实浏览器验收：工程全局看板、工程准备、成员与资料访问、
 * 合并后的资料与监测页，以及规范深链上的精确序列与快照选择。
 *
 * 服务由 business-server.mjs 以真实 PostgreSQL / 迁移 / 会话 / 工件 / HTTP 接缝启动；
 * 页面只经生产 Web 构建访问，任何一步失败都计为失败，不以静态断言或关键 skip 代替。
 */
import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

import { startBusinessBrowserServer, unitParams } from "./business-server.mjs";
import { pages } from "../../src/app/pageAddressTable";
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
/** 当前工程、评估单元与本次工序；`pageMigration` 夹具给出真实单元引用。 */
let unitQuery;
let sessionOffsetMs = 0;

const unitKey = ({ reference }) => reference.entityId + "@" + reference.versionId;

const withUnit = (path) => path + (path.includes("?") ? "&" : "?") + unitQuery;

const withProject = (path) =>
  path + (path.includes("?") ? "&" : "?") + "project=" + server.projectId;

const publicMaterialsPath = pages.F8.path + "/materials";
const adoptionPath = pages.F6.path + pages.F6.children[2].suffix;

test.beforeAll(async () => {
  server = await startBusinessBrowserServer({
    pageMigration: true,
    accessNow: () => new Date(Date.now() + sessionOffsetMs),
  });
  unitQuery = new URLSearchParams({
    project: server.projectId,
    scopeRef: unitKey(server.unit.businessSpatialScopeRef),
    processRef: unitKey(server.unit.engineeringProcessRef),
  }).toString();
}, 600_000);

test.afterAll(async () => {
  await server?.close();
});

/** 登录闸门：按登录表独有的字段名定位，避免命中页面内的同名输入。 */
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
    await loginGate(page).fill(loginName);
    await page.getByLabel("密码").fill(password);
    await page.getByRole("button", { name: "登录", exact: true }).click();
  }
  await expect(loginGate(page)).toHaveCount(0, { timeout: 60_000 });
  const expectedPath = new URL(target).pathname;
  const currentPath = () => new URL(page.url()).pathname;
  if (currentPath() !== expectedPath) await page.goto(target);
  expect(currentPath()).toBe(expectedPath);
  const fullView = page.getByRole("button", { name: "完整视图", exact: true });
  await fullView.evaluate((button) => button.click());
};

/** 事实单元格：页面为关键业务值标注稳定 data-fact，测试按语义取值而非整页文本。 */
const factValue = (root, label) => root.locator(`[data-fact="${label}"]`).first();

const dialog = (page) => page.getByRole("dialog");

/** 原生确认层与 Ant Drawer 同为 dialog role；按确认标题的唯一关联定位。 */
const confirmationDialog = (page) => page.locator('dialog[aria-labelledby="confirmation-title"]');

const expectConfirmationClosed = (page) =>
  expect(confirmationDialog(page)).toHaveCount(0, { timeout: 30_000 });

/** 以页面现有 Cookie 直接调用正式 HTTP 接缝：只用于真实合成范围/数据准备与读回核对。 */
const postJson = async (page, path, body) =>
  page.evaluate(
    async ({ path, body }) => {
      const response = await fetch(path, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      let parsed;
      try {
        parsed = text === "" ? null : JSON.parse(text);
      } catch {
        parsed = text;
      }
      return { status: response.status, body: parsed };
    },
    { path, body },
  );

let rawSequence = 0;
const readIngestionWorkspace = async (page, workspaceId) => {
  const response = await postJson(
    page,
    `/api/v1/projects/${server.projectId}/source-ingestion/queries`,
    {
      queryId: `ingestion-${Date.now().toString(36)}-${++rawSequence}`,
      requestedAt: new Date().toISOString(),
      payload: { kind: "workspace", workspaceId },
    },
  );
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(response.body.kind, JSON.stringify(response.body)).toBe("succeeded");
  return response.body.result.workspace;
};
const accessQuery = (page, payload) =>
  postJson(page, `/api/v1/projects/${server.projectId}/access/queries`, {
    ...payload,
    queryId: `spec-access-${Date.now().toString(36)}-${++rawSequence}`,
    requestedAt: new Date().toISOString(),
    projectId: server.projectId,
  });

const readAllAccess = async (page, kind) => {
  const items = [];
  let cursor;
  do {
    const response = await accessQuery(page, {
      kind,
      pageSize: 50,
      ...(cursor === undefined ? {} : { cursor }),
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    items.push(...response.body.result.items);
    cursor = response.body.result.nextCursor;
  } while (cursor !== undefined);
  return items;
};

const readAllScopes = (page) => readAllAccess(page, "spatial-scopes");

/** 资料导入读面：待整理批次必须来自正式持久化结果，不能用页面当前文本代替写入验证。 */
const readImportBatches = async (page) => {
  const response = await postJson(
    page,
    `/api/v1/projects/${server.projectId}/source-imports/queries`,
    {
      queryId: `spec-source-imports-${Date.now().toString(36)}-${++rawSequence}`,
      requestedAt: new Date().toISOString(),
      payload: { kind: "list" },
    },
  );
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(response.body.kind, JSON.stringify(response.body)).toBe("succeeded");
  expect(response.body.result.kind).toBe("batches");
  return response.body.result.batches;
};

/** 正式工作区读面：按稳定空间身份读回当前业务修订，不复用页面展示文本。 */
const readSpatialRevision = async (page, scopeId) => {
  const response = await postJson(
    page,
    `/api/v1/projects/${server.projectId}/engineering-workspace/queries`,
    {
      queryId: `spec-workspace-${Date.now().toString(36)}-${++rawSequence}`,
      requestedAt: new Date().toISOString(),
      payload: { kind: "context", scopeId },
    },
  );
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(response.body.kind, JSON.stringify(response.body)).toBe("succeeded");
  expect(response.body.result.kind).toBe("context");
  expect(response.body.result.spatial, "空间业务修订必须已登记").not.toBeNull();
  return response.body.result.spatial;
};

/** 资料访问授权正式读面：登记人、指定账号与空间范围都按服务端事实核对。 */
const readSourceAccessFact = async (page, sourceVersionRef) => {
  const response = await accessQuery(page, { kind: "source-access", sourceVersionRef });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(response.body.kind, JSON.stringify(response.body)).toBe("succeeded");
  expect(response.body.result.kind).toBe("source-access");
  return response.body.result;
};

/**
 * 在点击前挂起正式命令响应，到达即按真实 JSON 断言成功。
 *
 * 成功后的刷新会更新版本/意图并可能自动卸载 ConfirmButton 与对话框，
 * 因此不依赖“命令已提交”文案或取消按钮是否仍挂载，后续事实仍需正式读面读回。
 */
const submitProjectRequest = async (page, suffix, confirm) => {
  const expectedPath = `/api/v1/projects/${server.projectId}/${suffix}`;
  const response = page.waitForResponse(
    (candidate) =>
      candidate.request().method() === "POST" && new URL(candidate.url()).pathname === expectedPath,
    { timeout: 60_000 },
  );
  await confirm();
  const settled = await response;
  const body = await settled.json();
  expect(settled.status(), JSON.stringify(body)).toBe(200);
  return body;
};

const submitCommand = async (page, suffix, confirm) => {
  const body = await submitProjectRequest(page, suffix, confirm);
  expect(body.kind, JSON.stringify(body)).toBe("succeeded");
  return body.result;
};

/** 一次资料导入确认可产生建批与逐文件暂存多条命令；逐条核对正式响应。 */
const submitImportBatch = async (page, suffix, expectedCount, confirm) => {
  const expectedPath = `/api/v1/projects/${server.projectId}/${suffix}`;
  const responses = [];
  const capture = (response) => {
    if (response.request().method() === "POST" && new URL(response.url()).pathname === expectedPath)
      responses.push(response);
  };
  page.on("response", capture);
  try {
    await confirm();
    await expect.poll(() => responses.length, { timeout: 60_000 }).toBe(expectedCount);
  } finally {
    page.off("response", capture);
  }
  const results = [];
  for (const response of responses) {
    const body = await response.json();
    expect(response.status(), JSON.stringify(body)).toBe(200);
    expect(body.kind, JSON.stringify(body)).toBe("succeeded");
    results.push(body.result);
  }
  await expectConfirmationClosed(page);
  return results;
};

/**
 * 合成「目录页外」的授权空间：真实 C06 命令逐条创建在根空间之下。
 *
 * 只准备数据，不改变页面读取方式；页面必须经自己的有界目录与显式续页才能选中这些空间。
 */
const seedOffPageScopes = async (page, count) => {
  const root = (await readAllScopes(page)).find((item) => item.parentScopeRef === undefined);
  expect(root, "工程根空间必须存在").toBeTruthy();
  const runId = Date.now().toString(36);
  const ids = [];
  for (let index = 1; index <= count; index += 1) {
    const scopeId = `zz-spec-${runId}-${index}`;
    const commandId = `spec-create-scope-${scopeId}`;
    const response = await postJson(page, `/api/v1/projects/${server.projectId}/access/commands`, {
      commandId,
      idempotencyKey: commandId,
      issuedAt: new Date().toISOString(),
      payload: {
        kind: "create-spatial-scope",
        expectedVersion: "none",
        scopeId,
        parentScopeRef: { kind: "spatial-scope", reference: root.scopeRef },
      },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    ids.push(scopeId);
  }
  return ids;
};

test("基础模式待办合并未接入提示，临时故障只重试该项", async ({ page }) => {
  server.setBasicTodos(true);
  server.setTodoReviewFailure(true);
  try {
    await login(page, server.operatorLogin, withProject("/overview?tab=todo"));
    const panel = page.locator("main [data-todo-panel]");
    const review = panel.locator('[data-todo-source="reviews"]');
    const note = panel.getByRole("status").filter({ hasText: "系统管理员" });
    await expect(note).toBeVisible();
    for (const label of ["未确认预警", "待确认命令", "待决定建议"])
      await expect(note).toContainText(label);
    await expect(panel).not.toContainText(/UNSUPPORTED_CONTRACT|TRANSIENT_FAILURE/);
    const retry = panel.getByRole("button", { name: "重试" });
    await expect(retry).toHaveCount(1);
    server.setTodoReviewFailure(false);
    await retry.click();
    await expect(review).toHaveAttribute("data-todo-state", "ready");
    await expect(retry).toHaveCount(0);
    await expect(note).toBeVisible();
  } finally {
    server.setBasicTodos(false);
    server.setTodoReviewFailure(false);
  }
});

test("工程全局看板按当前范围分别取数并呈现知识与资料监测入口", async ({ page }) => {
  await login(page, server.operatorLogin, withUnit(pages.S1.path));
  const content = page.locator("main .page");
  const projectName = (await page.locator(".app-engineering-menu > summary").innerText()).trim();
  await expect(content.getByRole("heading", { name: pages.S1.title, level: 1 })).toBeVisible();
  // 范围只读自上下文：工程、评估单元与本次工序三项都在当前范围状态中出现。
  await expect(content.locator('[data-fact="当前工程"]')).toHaveText(projectName);
  await expect(content.locator('[data-fact="当前评估单元"]')).toBeVisible();
  await expect(content.locator('[data-fact="本次工序"]')).toBeVisible();
  // 态势来源、当前知识版本与资料监测入口各自取数，不共用一个状态。
  await expect(content.getByRole("heading", { name: "风险等级分布", exact: true })).toBeVisible();
  for (const title of ["工序风险记录分布", "工程概况与当前发布", "资料与监测接入"]) {
    const summary = content.locator("details:not([open]) > summary").filter({ hasText: title });
    if (await summary.isVisible()) await summary.click();
  }
  for (const name of ["工序风险记录分布", "当前版本", "资料接入", "监测接入"]) {
    await expect(content.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await expect(content.getByText("历史运行", { exact: true }).first()).toBeVisible();
});

test("工程上下文确认时登录过期，重新登录回到原工程且不重发", async ({ page }) => {
  const path = withProject(pages.F6.path + pages.F6.children[0].suffix);
  await login(page, server.operatorLogin, path);
  const name = page.getByLabel("工程名称", { exact: true });
  await expect(name).not.toHaveValue("");
  const draft = "过期时未提交的修订";
  await name.fill(draft);
  await page.getByRole("button", { name: "确认追加工程业务修订" }).click();
  const confirm = dialog(page).getByRole("button", { name: "确认提交" });
  await expect(confirm).toBeVisible();
  let submissions = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/engineering-workspace/commands")) submissions++;
  });
  const response = page.waitForResponse("**/engineering-workspace/commands");
  sessionOffsetMs = 12 * 60 * 60 * 1000;
  try {
    await confirm.click();
    expect((await response).status()).toBe(401);
  } finally {
    sessionOffsetMs = 0;
  }
  await expect(loginGate(page)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /重新登录/ })).toBeVisible();
  await loginGate(page).fill(server.operatorLogin);
  await page.getByLabel("密码").fill(server.accountPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(server.origin + path);
  await expect(name).toHaveValue(draft);
  await expect(dialog(page)).toHaveCount(0);
  expect(submissions).toBe(1);
});

test("工程上下文可取消、按当前输入确认追加并保留真实版本", async ({ page }) => {
  await login(page, server.operatorLogin, withUnit(pages.F6.path + pages.F6.children[0].suffix));
  await expect(page.getByRole("heading", { name: "工程上下文", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "工程业务修订", exact: true })).toBeVisible();

  const projectFacts = page.locator("dl", { has: page.locator('[data-fact="工程名称"]') });
  await expect(factValue(projectFacts, "业务版本")).toContainText("@");
  const initialVersion = await factValue(projectFacts, "业务版本").innerText();
  const initialName = await factValue(projectFacts, "工程名称").innerText();
  await expect(page.getByLabel("工程名称", { exact: true })).toHaveValue(initialName);

  // 取消不发送任何命令：旧计划不得在未确认时提交。
  const commands = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/engineering-workspace/commands")) {
      commands.push(request.url());
    }
  });
  await page.getByRole("button", { name: "确认追加工程业务修订", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole("button", { name: "取消", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(commands).toHaveLength(0);
  await expect(factValue(projectFacts, "业务版本")).toHaveText(initialVersion);

  // 改动输入后重新确认：确认计划冻结的是当前输入，而不是被取消的旧计划。
  const appendedName = `浏览器验收工程修订-${Date.now().toString(36)}`;
  const initialVersionId = initialVersion.slice(initialVersion.lastIndexOf("@") + 1);
  await page.getByLabel("工程名称", { exact: true }).fill(appendedName);
  await page.getByRole("button", { name: "确认追加工程业务修订", exact: true }).click();
  await expect(dialog(page)).toContainText(appendedName);
  // 成功后 onSucceeded 刷新版本/意图，确认框可能自动卸载；只认正式命令响应与事实读回。
  const result = await submitCommand(page, "engineering-workspace/commands", () =>
    dialog(page).getByRole("button", { name: "确认提交", exact: true }).click(),
  );
  expect(result.kind).toBe("project-revision");
  const revision = result.revision;
  expect(revision.projectRevisionRef.reference.entityId).toBe(server.projectId);
  expect(revision.projectRevisionRef.reference.versionId).not.toBe(initialVersionId);
  expect(revision.name).toBe(appendedName);

  // 页面刷新后的事实必须来自服务端新修订，版本由服务端递增而不是页面计算。
  await expect(factValue(projectFacts, "工程名称")).toHaveText(appendedName, { timeout: 30_000 });
  await expect(page.locator(".app-engineering-menu > summary")).toHaveText(appendedName, {
    timeout: 30_000,
  });
  await expect(factValue(projectFacts, "业务版本")).toHaveText(
    `${server.projectId}@${revision.projectRevisionRef.reference.versionId}`,
    { timeout: 30_000 },
  );
  expect(commands.length).toBeGreaterThan(0);
});

test("工程上下文按历史 URL 精确读取且只读，单元精确修订落在当前版本时可维护", async ({ page }) => {
  const revisionParam = encodeURIComponent(`${server.projectId}@1`);
  await login(
    page,
    server.operatorLogin,
    withUnit(`${pages.F6.path + pages.F6.children[0].suffix}?revision=${revisionParam}`),
  );
  await expect(page.getByRole("heading", { name: "工程上下文", level: 1 })).toBeVisible();

  const projectFacts = page.locator("dl", { has: page.locator('[data-fact="工程名称"]') });
  // 历史修订按 URL 读取，绝不显示当前修订或回退成当前。
  await expect(factValue(projectFacts, "业务版本")).toHaveText(`${server.projectId}@1`);
  await expect(factValue(projectFacts, "工程名称")).toHaveText("C32 验收工程");
  await expect(page.getByRole("button", { name: "确认追加工程业务修订", exact: true })).toHaveCount(
    0,
  );

  // 单元与工序承载：单元列表的维护入口按精确 scope／scopeVersion 参数进入既有表单；
  // 不带 scope 参数时不渲染任何单元修订表单，精确参数只能取自维护入口本身。
  await page.goto(`${server.origin}${withUnit(pages.F6.path)}`);
  await expect(page.locator('[data-page="scope-units"]')).toBeVisible();
  // 维护入口要等区段修订目录就绪才带精确版本：只认已登记业务修订的单元行。
  const maintain = page
    .locator('[data-unit-list="true"] [data-unit-action="maintain"]')
    .filter({ hasText: "维护修订" })
    .first();
  // 前提自建：区段业务修订目录按精确工程修订过滤，前一个用例追加工程业务修订后，
  // 当前工程修订下还没有已登记的区段业务修订，单元行只提供「建立业务修订」。
  // 这里按产品流程先在当前工程修订下登记一条，维护入口才带精确版本；
  // 不依赖本文件其它用例留下的工程修订状态。
  if ((await maintain.count()) === 0) {
    const establish = page.locator('[data-unit-list="true"] [data-unit-action="maintain"]').first();
    await expect(establish).toBeVisible({ timeout: 30_000 });
    await establish.click();
    const confirm = page.getByRole("button", { name: "确认追加空间区段修订", exact: true });
    await expect(confirm).toBeEnabled({ timeout: 30_000 });
    await page
      .getByLabel("区段名称", { exact: true })
      .fill(`历史上下文前提修订-${Date.now().toString(36)}`);
    const worksite = page.getByLabel("工点位置", { exact: true });
    if ((await worksite.inputValue()).trim() === "") await worksite.fill("前提工点");
    await confirm.click();
    const appended = await submitCommand(page, "engineering-workspace/commands", () =>
      dialog(page).getByRole("button", { name: "确认提交", exact: true }).click(),
    );
    expect(appended.kind).toBe("spatial-revision");
    await expectConfirmationClosed(page);
    await page.goto(`${server.origin}${withUnit(pages.F6.path)}`);
    await expect(page.locator('[data-page="scope-units"]')).toBeVisible();
  }
  await expect(maintain).toBeVisible({ timeout: 30_000 });
  const maintainUrl = new URL((await maintain.getAttribute("href")) ?? "", server.origin);
  const scopeId = maintainUrl.searchParams.get("scope") ?? "";
  const scopeVersion = maintainUrl.searchParams.get("scopeVersion") ?? "";
  expect(scopeId).toBeTruthy();
  expect(scopeVersion).toBeTruthy();

  const scopeUrl = withUnit(
    `${pages.F6.path}?scope=${encodeURIComponent(scopeId)}&scopeVersion=${encodeURIComponent(
      scopeVersion,
    )}`,
  );
  await page.goto(`${server.origin}${scopeUrl}`);
  await expect(page.locator('[data-page="scope-units"]')).toBeVisible();
  await expect(factValue(page, "当前区段业务版本")).toHaveText(`${scopeId}@${scopeVersion}`);
  // 精确修订落在该单元当前业务版本上：修订表单可写。
  await expect(
    page.locator('[data-form="spatial-revision"][data-form-state="editable"]'),
  ).toHaveCount(1);
  // 单元承载不提供页内范围选择器：页内唯一的选择器是父范围业务字段，
  // 当前单元只由范围条、单元列表与 URL 精确参数表达。
  const pickers = page.locator("[data-unit-picker]");
  await expect(pickers).toHaveCount(1);
  await expect(pickers).toHaveAttribute("data-unit-picker", "parent-scope");
  await expect(page.locator('[data-form="spatial-revision"]')).toHaveAttribute(
    "data-unit-scope",
    scopeId,
  );

  // 历史工程修订下的单元承载保持只读：没有可写的单元修订表单。
  await page.goto(`${server.origin}${withUnit(`${pages.F6.path}?revision=${revisionParam}`)}`);
  await expect(page.locator('[data-page="scope-units"]')).toBeVisible();
  await expect(
    page.locator('[data-form="spatial-revision"][data-form-state="editable"]'),
  ).toHaveCount(0);
});

test("空间业务修订连续追加两次，C06 授权版本与 C11 业务版本互不混用", async ({ page }) => {
  await login(page, server.operatorLogin, withUnit(pages.F6.path));
  await expect(page.locator('[data-page="scope-units"]')).toBeVisible();

  // 单元列表给出业务字段；维护入口按精确 scope／scopeVersion 参数进入既有表单。
  const unit = page
    .locator("[data-unit-scope]")
    .filter({ has: page.locator('[data-unit-action="maintain"]') })
    .first();
  await expect(unit).toBeVisible({ timeout: 30_000 });
  await unit.locator('[data-unit-action="maintain"]').click();
  await expect(page).toHaveURL((url) => url.pathname === "/scope");

  const spatialFacts = page.locator(".pjwf-facts", { hasText: "当前区段业务版本" });
  await expect(spatialFacts).toBeVisible({ timeout: 30_000 });
  const initialVersion = await factValue(spatialFacts, "当前区段业务版本").innerText();
  const at = initialVersion.lastIndexOf("@");
  expect(at).toBeGreaterThan(0);
  const scopeId = initialVersion.slice(0, at);
  const scopeCatalog = (await readAllScopes(page)).find(
    (item) => item.scopeRef.entityId === scopeId,
  );
  if (scopeCatalog === undefined) throw new Error("当前空间必须出现在正式授权目录中");

  const append = async (label) => {
    const confirm = page.getByRole("button", { name: "确认追加空间区段修订", exact: true });
    await expect(confirm).toBeEnabled({ timeout: 30_000 });
    await page.getByLabel("区段名称", { exact: true }).fill(label);
    const worksite = page.getByLabel("工点位置", { exact: true });
    if ((await worksite.inputValue()).trim() === "") await worksite.fill("连续修订工点");
    await confirm.click();
    const result = await submitCommand(page, "engineering-workspace/commands", () =>
      dialog(page).getByRole("button", { name: "确认提交", exact: true }).click(),
    );
    expect(result.kind).toBe("spatial-revision");
    await expectConfirmationClosed(page);
    return result.revision;
  };

  const firstLabel = `连续空间修订A-${Date.now().toString(36)}`;
  const first = await append(firstLabel);
  expect(first.spatialScopeRef.reference.entityId).toBe(scopeId);
  expect(first.name).toBe(firstLabel);
  // 首次追加后 C11 业务版本与 C06 授权版本已分离。
  expect(first.spatialScopeRef.reference.versionId).not.toBe(scopeCatalog.scopeRef.versionId);
  await expect(factValue(spatialFacts, "当前区段业务版本")).toHaveText(
    `${scopeId}@${first.spatialScopeRef.reference.versionId}`,
    { timeout: 30_000 },
  );
  // 页面重填完成后再进行第二次修订，避免用刷新前的输入覆盖。
  await expect(page.getByLabel("区段名称", { exact: true })).toHaveValue(firstLabel, {
    timeout: 30_000,
  });
  const firstRead = await readSpatialRevision(page, scopeId);
  expect(firstRead.spatialScopeRef).toEqual(first.spatialScopeRef);
  expect(firstRead.name).toBe(firstLabel);

  const secondLabel = `连续空间修订B-${Date.now().toString(36)}`;
  const second = await append(secondLabel);
  expect(second.spatialScopeRef.reference.entityId).toBe(scopeId);
  expect(second.spatialScopeRef.reference.versionId).not.toBe(
    first.spatialScopeRef.reference.versionId,
  );
  expect(second.spatialScopeRef.reference.versionId).not.toBe(scopeCatalog.scopeRef.versionId);
  expect(second.name).toBe(secondLabel);
  await expect(factValue(spatialFacts, "当前区段业务版本")).toHaveText(
    `${scopeId}@${second.spatialScopeRef.reference.versionId}`,
    { timeout: 30_000 },
  );
  const secondRead = await readSpatialRevision(page, scopeId);
  expect(secondRead.spatialScopeRef).toEqual(second.spatialScopeRef);
  expect(secondRead.name).toBe(secondLabel);

  // 工序种类未选时也能保存，授权版本和本次区段版本各自生效。
  const processName = "合成注浆工序";
  await page.getByLabel("工序名称", { exact: true }).fill(processName);
  await page.getByLabel("登记理由", { exact: true }).fill("合成样本，待甲方复核");
  await page.getByLabel("尚缺资料（可选）", { exact: true }).fill("注浆专项方案");
  await page.getByRole("button", { name: "新增工序", exact: true }).click();
  // 模拟现场确认框停留一小时，仍由本人点击确认，服务端正常受理。
  sessionOffsetMs = 60 * 60 * 1000;
  const created = await submitCommand(page, "commands/engineering-data.maintain-process", () =>
    dialog(page).getByRole("button", { name: "确认提交", exact: true }).click(),
  ).finally(() => {
    sessionOffsetMs = 0;
  });
  expect(created.kind).toBe("process");
  await expectConfirmationClosed(page);
  const updated = await readSpatialRevision(page, scopeId);
  expect(updated.spatialScopeRef).toEqual(created.businessSpatialScopeRef);
  expect(updated.processPlan).toContainEqual({
    processRef: created.processRef,
    missingMaterials: ["注浆专项方案"],
  });
  await page.getByRole("combobox", { name: "工程工序" }).selectOption({ label: processName });
  await expect(page.getByRole("textbox", { name: "尚缺资料", exact: true })).toHaveValue(
    "注浆专项方案",
  );

  // 两次业务修订都成功，C06 授权目录里的精确版本与状态保持原样。
  const catalogAfter = (await readAllScopes(page)).find(
    (item) => item.scopeRef.entityId === scopeId,
  );
  expect(catalogAfter).toEqual(scopeCatalog);
});

test("成员修订保留真实空间范围并按精确版本真实提交", async ({ page }) => {
  await login(page, server.operatorLogin, withProject(pages.F3.path));
  await expect(page.getByRole("heading", { name: "成员与资料访问", level: 1 })).toBeVisible();
  // 成员页呈现成员与授权组入口；系统级入口不携带工程选择器。
  await expect(page.locator('[data-governance-group="governance-members"]')).toBeVisible();
  expect(await governanceGroupPaths(page, "governance-members")).toEqual(
    governanceGroupExpectedPaths("governance-members"),
  );
  expect(
    await page
      .locator('[data-governance-group="governance-members"] a[href="/ops/access"]')
      .getAttribute("href"),
  ).toBe("/ops/access");

  const row = page.locator(".data-table-host tbody tr", { hasText: "业务查看（验收）" }).first();
  await expect(row).toBeVisible({ timeout: 60_000 });
  const scopeCell = row.locator("td").nth(3);
  const originalScope = await scopeCell.innerText();
  expect(originalScope).not.toBe("—");

  const viewerMembership = await page
    .locator("#pjwf-membership option", { hasText: "业务查看（验收）" })
    .first()
    .getAttribute("value");
  if (viewerMembership === null) throw new Error("viewer membership option is missing");
  const originalMembership = (await readAllAccess(page, "memberships")).find(
    (item) => item.membershipRef.entityId === viewerMembership,
  );
  if (originalMembership === undefined) throw new Error("viewer membership read is missing");
  await page.locator("#pjwf-membership").selectOption(viewerMembership);
  // 真实成员范围逐项带入，不能初始填首空间重写权限。
  const selectedScopes = await page
    .locator("#pjwf-scopes")
    .evaluate((element) =>
      Array.from((element as HTMLSelectElement).selectedOptions, (option) => option.value),
    );
  expect(selectedScopes.sort()).toEqual(
    originalMembership.spatialScopeRefs.map((ref) => ref.reference.entityId).sort(),
  );
  await expect(page.locator("#pjwf-scopes option:checked")).toHaveText(originalScope.split("、"));

  await page.locator("#pjwf-role").selectOption("project-administrator");
  await page.getByRole("button", { name: "提交成员修订", exact: true }).click();
  await page.getByRole("button", { name: "确认提交成员修订", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  // 原成员版本来自目录读面，原样作为预期版本；无并发时不得被判陈旧。
  const result = await submitCommand(page, "access/commands", () =>
    dialog(page).getByRole("button", { name: "确认提交", exact: true }).click(),
  );
  expect(result.kind).toBe("membership");
  expect(result.resultRef.entityId).toBe(viewerMembership);

  await expect(row).toContainText("项目管理员", { timeout: 30_000 });
  expect(await scopeCell.innerText()).toBe(originalScope);

  // 正式成员目录读回：角色与空间范围来自新成员版本，原空间范围没有被改写。
  const updatedMembership = (await readAllAccess(page, "memberships")).find(
    (item) => item.membershipRef.entityId === viewerMembership,
  );
  if (updatedMembership === undefined) throw new Error("viewer membership readback is missing");
  expect(updatedMembership.membershipRef.versionId).not.toBe(
    originalMembership.membershipRef.versionId,
  );
  expect(updatedMembership.role).toBe("project-administrator");
  expect(updatedMembership.status).toBe("active");
  expect(updatedMembership.spatialScopeRefs).toEqual(originalMembership.spatialScopeRefs);
});

test("资料访问授权可收窄到本工程有效成员并读回新授权", async ({ page }) => {
  await login(page, server.operatorLogin, withProject(pages.F3.path));

  const sourceOption = await page
    .locator("#pjwf-source option", { hasText: "C32 验收资料 B" })
    .first()
    .getAttribute("value");
  if (sourceOption === null) throw new Error("source option is missing");
  await page.locator("#pjwf-source").selectOption(sourceOption);
  const editor = page.locator('[data-form="source-access"]');
  await expect(editor).toBeVisible({ timeout: 60_000 });
  const registeredBy = await factValue(editor, "来源登记人").innerText();
  expect(registeredBy.trim()).not.toBe("");
  const grantBefore = await factValue(editor, "授权引用").innerText();
  const sourceAt = sourceOption.lastIndexOf("@");
  const sourceVersionRef = {
    kind: "source-version",
    reference: {
      entityId: sourceOption.slice(0, sourceAt),
      versionId: sourceOption.slice(sourceAt + 1),
    },
  };
  const accessBefore = await readSourceAccessFact(page, sourceVersionRef);
  expect(registeredBy.trim()).toBe(accessBefore.registeredByAccountId);
  expect(grantBefore).toBe(
    `${accessBefore.sourceGrantRef.entityId}@${accessBefore.sourceGrantRef.versionId}`,
  );
  await expect(page.locator("#pjwf-source-visibility")).toHaveValue("restricted");

  // 指定账号只从本工程有效成员选择；登记人来自服务端来源事实，不是输入。
  await expect(page.locator("#pjwf-source-accounts")).toBeVisible();
  await page.locator("#pjwf-source-accounts").selectOption([server.operatorAccountId]);
  await page.getByRole("button", { name: "确认修订资料访问授权", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  // 来源权限收窄属于高影响操作，必须显式确认。
  await dialog(page).getByLabel("我已确认高影响操作").check();
  const result = await submitCommand(page, "access/commands", () =>
    dialog(page).getByRole("button", { name: "确认提交", exact: true }).click(),
  );
  expect(result.kind).toBe("source-access");
  expect(result.resultRef.entityId).toBe(accessBefore.sourceGrantRef.entityId);

  // 正式读面核对：新授权版本生效；原 C06 语义下登记人始终保留，不能因收窄被移除或伪造。
  const accessAfter = await readSourceAccessFact(page, sourceVersionRef);
  expect(accessAfter.sourceGrantRef.versionId).not.toBe(accessBefore.sourceGrantRef.versionId);
  expect(accessAfter.visibility).toBe("restricted");
  expect(accessAfter.registeredByAccountId).toBe(accessBefore.registeredByAccountId);
  const expectedAccounts = [server.operatorAccountId, accessBefore.registeredByAccountId].sort();
  expect([...accessAfter.allowedAccountIds].sort()).toEqual(expectedAccounts);
  expect(accessAfter.spatialScopeRefs.map((ref) => ref.reference.entityId).sort()).toEqual(
    accessBefore.spatialScopeRefs.map((ref) => ref.reference.entityId).sort(),
  );

  await expect(factValue(editor, "授权引用")).not.toHaveText(grantBefore, { timeout: 30_000 });
  const allowedAccounts = await page
    .locator("#pjwf-source-accounts")
    .evaluate((element) =>
      Array.from((element as HTMLSelectElement).selectedOptions, (option) => option.value),
    );
  expect([...allowedAccounts].sort()).toEqual(expectedAccounts);
  const operatorOption = await page
    .locator(`#pjwf-source-accounts option[value="${server.operatorAccountId}"]`)
    .innerText();
  expect(operatorOption).toContain("工程经理");
});

test("授权空间可新建与修订，并能选择目录页外的真实空间", async ({ page }) => {
  await login(page, server.operatorLogin, withProject(pages.F3.path));

  // 目录页外空间：只经真实命令准备，之后必须由页面自己的游标续页选中。
  const seededIds = await seedOffPageScopes(page, 51);
  await page.reload();
  const reviseSelect = page.locator("#pjwf-revise-scope");
  await expect(reviseSelect).toBeVisible({ timeout: 60_000 });

  // 新建子空间：身份一次生成，父范围来自真实授权目录；先新建，避免后续目录刷新重生成身份。
  const createId = (await page.locator("#pjwf-create-id").inputValue()).trim();
  expect(createId).not.toBe("");
  const parentSelect = page.locator("#pjwf-create-parent");
  const parentValue = await parentSelect.evaluate(
    (element) =>
      Array.from((element as HTMLSelectElement).options).find((option) => option.value !== "")
        ?.value ?? "",
  );
  expect(parentValue).not.toBe("");
  await parentSelect.selectOption(parentValue);
  await page.getByRole("button", { name: "确认新建授权空间", exact: true }).click();
  const created = await submitCommand(page, "access/commands", () =>
    dialog(page).getByRole("button", { name: "确认提交", exact: true }).click(),
  );
  expect(created.kind).toBe("spatial-scope");
  expect(created.resultRef.entityId).toBe(createId);
  await expect(page).toHaveURL((url) => url.searchParams.get("scope") === createId);
  await page.getByRole("link", { name: "区段与成员授权", exact: true }).click();
  await expect(reviseSelect).toBeVisible();

  const firstPage = await reviseSelect.evaluate((element) =>
    Array.from((element as HTMLSelectElement).options, (option) => option.value).filter(
      (value) => value !== "",
    ),
  );
  const offPageScopeId = seededIds.find((id) => !firstPage.includes(id));
  if (offPageScopeId === undefined) throw new Error("off-page scope is missing");
  const offPageOption = reviseSelect.locator(`option[value="${offPageScopeId}"]`);
  await expect(offPageOption).toHaveCount(0);
  await page.getByRole("button", { name: "加载更多空间范围", exact: true }).click();
  await expect(offPageOption).toHaveCount(1);
  await expect(page.getByRole("button", { name: "加载更多空间范围", exact: true })).toHaveCount(0);
  await reviseSelect.selectOption(offPageScopeId);
  await page.locator("#pjwf-revise-status").selectOption("inactive");
  const scopeBefore = (await readAllScopes(page)).find(
    (item) => item.scopeRef.entityId === offPageScopeId,
  );
  if (scopeBefore === undefined) throw new Error("off-page scope read is missing");
  await page.getByRole("button", { name: "确认修订授权空间", exact: true }).click();
  await dialog(page).getByLabel("我已确认高影响操作").check();
  const revised = await submitCommand(page, "access/commands", () =>
    dialog(page).getByRole("button", { name: "确认提交", exact: true }).click(),
  );
  expect(revised.kind).toBe("spatial-scope");
  expect(revised.resultRef.entityId).toBe(offPageScopeId);
  await expect
    .poll(
      async () =>
        (await readAllScopes(page)).find((item) => item.scopeRef.entityId === offPageScopeId)
          ?.status,
      { timeout: 30_000 },
    )
    .toBe("inactive");
  const scopeAfter = (await readAllScopes(page)).find(
    (item) => item.scopeRef.entityId === offPageScopeId,
  );
  if (scopeAfter === undefined) throw new Error("off-page scope readback is missing");
  // 停用提交新的 C06 授权版本；父子身份与选定空间保持同一实体。
  expect(scopeAfter.status).toBe("inactive");
  expect(scopeAfter.scopeRef).not.toEqual(scopeBefore.scopeRef);
});

test("资料工作区取消导入零写、批量草稿自动解析并保留原件、表格与历史修订", async ({ page }) => {
  page.setDefaultTimeout(15_000);
  await login(page, server.operatorLogin, withProject(pages.S2.path));
  await expect(page.getByRole("heading", { name: "工程资料", level: 1 })).toBeVisible();
  expect(new URL(page.url()).searchParams.has("processRef")).toBe(false);

  const runId = Date.now().toString(36);
  const tableFile = `workspace-table-${runId}.md`;
  const noteFile = `workspace-note-${runId}.md`;
  const tableText = [
    "# 资料工作区验收",
    "",
    "原件与解析正文使用同一份合成 Markdown。",
    "",
    "| 测点 | 采集时间（北京时间） | 累计沉降量 |",
    "| --- | --- | --- |",
    `| 工作区 ${runId} | 2026-12-21 08:00 | 12.5 mm |`,
    "",
  ].join("\n");
  const noteText = ["# 附注资料", "", `同批待整理资料 ${runId}`, ""].join("\n");
  const revisedName = `资料工作区主表修订-${runId}`;
  const draftList = page.getByRole("list", { name: "待整理文件" });

  const before = await readImportBatches(page);
  const writeRequests = [];
  const writePaths = ["source-imports/commands", "material-maintenance"].map(
    (suffix) => `/api/v1/projects/${server.projectId}/${suffix}`,
  );
  const captureWrite = (request) => {
    if (request.method() === "POST" && writePaths.includes(new URL(request.url()).pathname))
      writeRequests.push(request);
  };
  page.on("request", captureWrite);

  const importButton = page.getByRole("button", { name: "导入文件", exact: true });
  await expect(importButton).toBeVisible({ timeout: 60_000 });
  const chooser = page.waitForEvent("filechooser");
  await importButton.click();
  await (
    await chooser
  ).setFiles([
    { name: tableFile, mimeType: "text/plain", buffer: Buffer.from(tableText, "utf8") },
    { name: noteFile, mimeType: "text/plain", buffer: Buffer.from(noteText, "utf8") },
  ]);
  await expect(page.getByText(tableFile)).toBeVisible();
  await expect(page.getByText(noteFile)).toBeVisible();

  // 取消确认不得创建批次或上传任何字节。
  await page.getByRole("button", { name: "确认导入", exact: true }).click();
  await expect(
    confirmationDialog(page).getByRole("heading", { name: "导入待整理文件", exact: true }),
  ).toBeVisible();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  await expect(confirmationDialog(page)).toHaveCount(0);
  expect(writeRequests).toHaveLength(0);
  const afterCancel = await readImportBatches(page);
  expect(afterCancel.map((entry) => entry.batchId).sort()).toEqual(
    before.map((entry) => entry.batchId).sort(),
  );

  // 中断其中一份上传，另一份仍应写入原批次。
  let interrupted;
  await page.route("**/source-imports/commands", (route) => {
    const { payload } = route.request().postDataJSON();
    if (!interrupted && payload.kind === "stage-file") {
      interrupted = payload;
      return route.abort("connectionreset");
    }
    return route.continue();
  });
  await submitImportBatch(page, "source-imports/commands", 2, async () => {
    await page.getByRole("button", { name: "确认导入", exact: true }).click();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });
  await submitImportBatch(page, "source-imports/commands", 1, async () => {
    await page.getByRole("button", { name: "重试未上传文件" }).click();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });
  await page.unroute("**/source-imports/commands");
  expect(writeRequests).toHaveLength(4);
  expect(writeRequests.at(-1).postDataJSON().payload).toEqual(interrupted);
  await expect(draftList.getByRole("listitem").filter({ hasText: tableFile })).toBeVisible({
    timeout: 60_000,
  });
  await expect(draftList.getByRole("listitem").filter({ hasText: noteFile })).toBeVisible();

  const batches = await readImportBatches(page);
  const batch = batches.find(
    (entry) =>
      entry.items.some((item) => item.fileName === tableFile) &&
      entry.items.some((item) => item.fileName === noteFile),
  );
  if (batch === undefined) throw new Error("导入批次未持久化");
  expect(batch.items).toHaveLength(2);
  expect(
    batch.items.every(
      (item) => item.uploaded && item.status === "draft" && item.sourceVersionRef === undefined,
    ),
  ).toBe(true);

  const rootScope = (await readAllScopes(page)).find(
    (item) => item.parentScopeRef === undefined && item.status === "active",
  );
  if (rootScope === undefined) throw new Error("active root scope is missing");
  const rootSpatial = await readSpatialRevision(page, rootScope.scopeRef.entityId);
  expect(rootSpatial.spatialScopeRef.reference.entityId).toBe(rootScope.scopeRef.entityId);
  if (rootSpatial.name === undefined) throw new Error("root spatial name is missing");

  const saveDraftMetadata = async (fileName, documentType) => {
    const row = draftList.getByRole("listitem").filter({ hasText: fileName });
    const checkbox = row.getByRole("checkbox", { name: `选择 ${fileName}`, exact: true });
    await checkbox.check();
    await page.getByRole("button", { name: "编辑信息", exact: true }).click();
    // 名称默认完整文件名；资料类型是固定分类，只能从统一选项里选，不能自由填写。
    await expect(page.getByLabel("资料名称", { exact: true })).toHaveValue(fileName);
    await page.getByLabel("资料类型", { exact: true }).click();
    await page
      .locator(".ant-select-dropdown:visible")
      .getByText(documentType.label, { exact: true })
      .last()
      .click();
    await page.getByLabel("交付时间", { exact: true }).fill("2026-11-04T10:00");
    const scopeResponse = page.waitForResponse((response) => {
      if (
        response.request().method() !== "POST" ||
        new URL(response.url()).pathname !==
          `/api/v1/projects/${server.projectId}/engineering-workspace/queries`
      )
        return false;
      return response.request().postDataJSON()?.payload?.scopeId === rootScope.scopeRef.entityId;
    });
    await page.getByLabel("覆盖业务区段", { exact: true }).click();
    await page
      .locator(".ant-select-dropdown:visible")
      .getByText(rootSpatial.name, { exact: true })
      .click();
    expect((await scopeResponse).status()).toBe(200);
    const saved = await submitCommand(page, "source-imports/commands", async () => {
      await page.getByRole("button", { name: "保存信息", exact: true }).click();
      await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
    });
    await expectConfirmationClosed(page);
    expect(saved.kind).toBe("batch");
    const savedItem = saved.batch.items.find((item) => item.fileName === fileName);
    expect(savedItem?.metadata.name).toBe(fileName);
    expect(savedItem?.metadata.documentType).toBe(documentType.value);
    await expect(row.getByText(fileName, { exact: true })).toBeVisible({ timeout: 30_000 });
    if (await checkbox.isChecked()) await checkbox.uncheck();
  };

  await saveDraftMetadata(tableFile, { label: "监测原始记录", value: "monitoring-observations" });
  await saveDraftMetadata(noteFile, { label: "工程与空间条件", value: "engineering-context" });

  // 草稿在确认上传后自动解析，不需要人工触发登记并解析。
  for (const fileName of [tableFile, noteFile]) {
    await expect(
      draftList
        .getByRole("listitem")
        .filter({ hasText: fileName })
        .getByText("解析完成", { exact: true }),
    ).toBeVisible({ timeout: 90_000 });
  }

  await page.getByRole("checkbox", { name: `选择 ${tableFile}`, exact: true }).check();
  await page.getByRole("checkbox", { name: `选择 ${noteFile}`, exact: true }).check();
  await submitImportBatch(page, "source-imports/commands", 1, async () => {
    await page
      .getByRole("complementary", { name: "资料导航" })
      .getByRole("button", { name: "登记为工程资料", exact: true })
      .click();
    await expect(confirmationDialog(page)).toContainText(tableFile);
    await expect(confirmationDialog(page)).toContainText(noteFile);
    await expect(confirmationDialog(page)).toContainText(rootSpatial.name);
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });

  const expectedStatuses = [`${noteFile}:succeeded`, `${tableFile}:succeeded`].sort().join(",");
  await expect
    .poll(
      async () => {
        const current = (await readImportBatches(page)).find(
          (entry) => entry.batchId === batch.batchId,
        );
        return current?.items
          .map((item) => `${item.fileName}:${item.status}`)
          .sort()
          .join(",");
      },
      { timeout: 90_000 },
    )
    .toBe(expectedStatuses);

  const tableDraft = draftList.getByRole("listitem").filter({ hasText: tableFile });
  await expect(tableDraft.getByText("已完成", { exact: true })).toBeVisible({ timeout: 30_000 });
  await tableDraft.getByRole("button", { name: "核对整理结果" }).click();
  await expect(page).toHaveURL((url) => url.searchParams.has("ingestion"));
  const workspaceId = new URL(page.url()).searchParams.get("ingestion");
  await expect
    .poll(async () => (await readIngestionWorkspace(page, workspaceId)).status)
    .toBe("review");
  const { sources, plan } = await readIngestionWorkspace(page, workspaceId);
  const { sourceKey } = sources.find((source) => source.fileName === tableFile);
  expect(plan.documents).toContainEqual(
    expect.objectContaining({ sourceKey, documentType: "monitoring-observations" }),
  );
  expect(plan.tables.find((table) => table.sourceKey === sourceKey)?.columns).toEqual([
    { column: 1, semantic: "point-id" },
    { column: 2, semantic: "observed-at" },
    { column: 3, semantic: "value" },
  ]);
  await page.goBack();
  await tableDraft.getByRole("button", { name: "查看资料", exact: true }).click();
  await expect(page.getByRole("heading", { name: tableFile, level: 2 })).toBeVisible({
    timeout: 30_000,
  });
  const originalVersionPath = new URL(page.url()).pathname;

  const original = page.getByRole("region", { name: "资料原件" });
  await expect(original.locator("pre")).toHaveText(tableText, { timeout: 30_000 });
  await page.getByRole("tab", { name: "解析结果", exact: true }).click();
  const parsed = page.getByRole("region", { name: "解析结果阅读区" });
  await expect(parsed.getByRole("table")).toBeVisible({ timeout: 30_000 });
  await expect(parsed.getByRole("table")).toContainText("12.5 mm");
  await page.getByRole("tab", { name: "并排对照", exact: true }).click();
  await expect(original).toBeVisible();
  await expect(parsed.getByRole("table")).toBeVisible();

  await page.getByRole("button", { name: "返回目录", exact: true }).click();
  await page.getByRole("tab", { name: "资料", exact: true }).click();
  await expect(page.getByRole("heading", { name: "工程资料", level: 1 })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/projects/documents");
  const libraryEntry = page
    .getByRole("list", { name: "资料列表" })
    .getByRole("button")
    .filter({ hasText: tableFile })
    .first();
  await expect(libraryEntry).toBeVisible({ timeout: 30_000 });
  await libraryEntry.click();
  await expect(page.getByRole("heading", { name: tableFile, level: 2 })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(originalVersionPath);

  await page.getByRole("button", { name: "资料信息", exact: true }).click();
  const nameField = page.getByLabel("资料名称", { exact: true });
  await expect(nameField).toHaveValue(tableFile);
  await nameField.fill(revisedName);
  const revised = await submitCommand(page, "source-imports/commands", async () => {
    await page.getByRole("button", { name: "保存修订", exact: true }).click();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });
  await expectConfirmationClosed(page);
  expect(revised.kind).toBe("revision");
  await expect(page.getByRole("heading", { name: revisedName, level: 2 })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText("版本 1", { exact: true })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(originalVersionPath);

  await page.getByRole("button", { name: "历史版本", exact: true }).click();
  await expect(
    page.getByRole("button", { name: `版本 1 · ${revisedName}`, exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: `版本 1 · ${revisedName}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: revisedName, level: 2 })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(originalVersionPath);
  await page.getByRole("button", { name: "解析历史", exact: true }).click();
  const parseDrawer = page
    .getByRole("dialog")
    .filter({ has: page.getByText("解析历史", { exact: true }) });
  await expect(
    parseDrawer.getByRole("button", { name: "阅读此解析", exact: true }).first(),
  ).toBeVisible();
  await parseDrawer.getByRole("button", { name: "阅读此解析", exact: true }).first().click();
  expect(new URL(page.url()).searchParams.get("parseId")).toBeTruthy();
  const exactParseId = new URL(page.url()).searchParams.get("parseId");
  await page.reload();
  await expect(
    page.getByRole("region", { name: "解析结果阅读区" }).getByRole("table"),
  ).toBeVisible();
  expect(new URL(page.url()).searchParams.get("parseId")).toBe(exactParseId);
  await page.getByRole("button", { name: "适用范围", exact: true }).click();
  await page
    .getByRole("textbox", { name: "资料维护理由", exact: true })
    .fill("合成范围确认，待甲方复核");
  const writesBeforeCancel = writeRequests.length;
  await page.getByRole("button", { name: "确认资料修订", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  expect(writeRequests).toHaveLength(writesBeforeCancel);
  const placement = await submitProjectRequest(page, "material-maintenance", async () => {
    await page.getByRole("button", { name: "确认资料修订", exact: true }).click();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });
  expect(placement.resultRef.kind).toBe("material-item");
  await expectConfirmationClosed(page);
  await page.getByRole("button", { name: "处理与清洗", exact: true }).click();
  await submitCommand(page, "source-processing/commands", async () => {
    await page.getByRole("button", { name: "重新解析", exact: true }).click();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });
  await expectConfirmationClosed(page);
  await page.getByRole("dialog").locator(".ant-drawer-close").click();
  await page.getByRole("button", { name: "登记解析纠错", exact: true }).click();
  const correctionDrawer = page.getByRole("dialog");
  const successfulParses = correctionDrawer
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "原解析", exact: true }) });
  await expect(successfulParses).toHaveCount(2);
  await successfulParses
    .filter({ hasText: "第 1 次解析" })
    .getByRole("button", { name: "原解析", exact: true })
    .click();
  await expect(correctionDrawer).toContainText(exactParseId!);
  await successfulParses
    .filter({ hasText: "第 2 次解析" })
    .getByRole("button", { name: "更正解析", exact: true })
    .click();
  await correctionDrawer
    .getByRole("textbox", { name: "资料维护理由", exact: true })
    .fill("显式登记合成解析纠错，待甲方复核");
  const corrected = await submitProjectRequest(page, "material-maintenance", async () => {
    await correctionDrawer.getByRole("button", { name: "确认资料修订", exact: true }).click();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });
  expect(corrected.resultRef).toEqual({
    kind: "material-item",
    reference: {
      entityId: placement.resultRef.reference.entityId,
      versionId: String(Number(placement.resultRef.reference.versionId) + 1),
    },
  });
  await expectConfirmationClosed(page);
  page.off("request", captureWrite);
});

test("接入任务呈现已登记来源的解析与清洗事实", async ({ page }) => {
  await login(page, server.operatorLogin, withUnit(pages.S2.path + "?tab=ingestion"));
  await expect(page.getByRole("heading", { name: "接入任务", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "接入来源", exact: true })).toBeVisible();
  // 「接入事实」卡片内的阶段项才代表该来源的登记关系；页面下方的 Agent 清洗任务区
  // 同样含“数据清洗”字样，不能把那段合法区域计入来源事实。
  // 未登记转换的来源只呈现已登记阶段：缺席不折算为“未清洗”，也不显示处理成功。
  const plainRow = page.locator(".data-table-host tbody tr", { hasText: "C32 验收资料 A" }).first();
  const factsCard = page.locator("section.card", {
    has: page.getByRole("heading", { name: "接入事实", exact: true }),
  });
  await expect(plainRow).toBeVisible({ timeout: 60_000 });
  await plainRow.click();
  await expect(page.getByRole("heading", { name: "接入事实", exact: true })).toBeVisible();
  await expect(factsCard.getByRole("listitem", { name: "资料分段" })).toHaveCount(1);
  await expect(factsCard.getByRole("listitem", { name: "文档转换" })).toHaveCount(0);
  await expect(factsCard.getByRole("listitem", { name: "数据清洗" })).toHaveCount(0);

  // 有转换与清洗登记的来源按真实登记事实呈现三个阶段。
  const cleaningRow = page
    .locator(".data-table-host tbody tr", { hasText: "C34 清洗来源资料" })
    .first();
  await expect(cleaningRow).toBeVisible();
  await cleaningRow.click();
  const conversionStage = factsCard.getByRole("listitem", { name: "文档转换" });
  const cleaningStage = factsCard.getByRole("listitem", { name: "数据清洗" });
  await expect(conversionStage).toHaveCount(1);
  await expect(cleaningStage).toHaveCount(1);
  // 阶段呈现真实登记的转换/清洗引用，而不是页面文案猜测。
  await conversionStage.locator("details").first().locator("summary").click();
  await cleaningStage.locator("details").first().locator("summary").click();
  await expect(conversionStage.locator(".technical-details").first()).toContainText("@");
  await expect(cleaningStage.locator(".technical-details").first()).toContainText("@");
});

test("手工与标准接口监测交付沿真实序列确认，取消零写且上游重投复用", async ({ page }) => {
  await login(page, server.operatorLogin, withUnit(pages.S2.path + "?tab=monitoring&mode=import"));
  const form = page
    .locator(".card")
    .filter({ has: page.getByText("手工录入与标准接口交付", { exact: true }) });
  const series = page.getByRole("combobox", { name: "精确监测序列" });
  await series.fill("地表沉降监测点");
  await page
    .locator(".ant-select-item-option-content")
    .filter({ hasText: "地表沉降监测点" })
    .click();
  const recordKey = `synthetic-manual-${Date.now()}`;
  await page.getByRole("textbox", { name: "本次记录键", exact: true }).fill(recordKey);
  await page.getByLabel("观测时间", { exact: true }).fill("2026-11-01T08:00");
  await page.getByRole("textbox", { name: "观测值", exact: true }).fill("1.25");
  await page.getByRole("textbox", { name: "单位", exact: true }).fill("mm");
  await page.getByLabel("数据可用时间", { exact: true }).fill("2026-11-01T08:01");
  await page.getByRole("button", { name: "核验并预览", exact: true }).click();
  let posts = 0;
  const capture = (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname.endsWith("/monitoring-deliveries")
    )
      posts++;
  };
  page.on("request", capture);
  await page.getByRole("button", { name: "确认提交监测交付", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  expect(posts).toBe(0);
  const submitDelivery = async () => {
    const response = page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "POST" &&
        new URL(candidate.url()).pathname.endsWith("/monitoring-deliveries"),
    );
    await page.getByRole("button", { name: "确认提交监测交付", exact: true }).click();
    await confirmationDialog(page).getByRole("checkbox", { name: "我已确认高影响操作" }).check();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
    const settled = await response;
    const body = await settled.json();
    expect(settled.status(), JSON.stringify(body)).toBe(200);
    expect(body.sequences).toEqual([expect.objectContaining({ status: "succeeded" })]);
    await expectConfirmationClosed(page);
    return { body, command: settled.request().postDataJSON() };
  };
  const manual = await submitDelivery();
  expect(manual.command.delivery.sourceRef).toEqual({ kind: "manual" });
  expect(manual.body.recordedBy).toBe(server.operatorAccountId);
  expect(manual.command.delivery.observations[0]).toMatchObject({
    recordKey,
    value: 1.25,
    evidenceReferences: [{ kind: "manual" }],
  });
  await form.locator(".ant-segmented-item-label").getByText("标准接口", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "本次记录键", exact: true })
    .fill(`synthetic-interface-${Date.now()}`);
  await page
    .getByRole("textbox", { name: "上游来源标识", exact: true })
    .fill("synthetic-browser-sensor");
  await page.getByRole("textbox", { name: "上游来源版本", exact: true }).fill("1");
  await page
    .getByRole("textbox", { name: "上游原始交付键", exact: true })
    .fill(`synthetic-upstream-${Date.now()}`);
  await page.getByRole("button", { name: "核验并预览", exact: true }).click();
  const upstream = await submitDelivery();
  expect(upstream.command.delivery.sourceRef.kind).toBe("interface");
  await page.getByRole("button", { name: "核验并预览", exact: true }).click();
  const replay = await submitDelivery();
  expect(replay.command.delivery.deliveryId).toBe(upstream.command.delivery.deliveryId);
  expect(replay.body.deliveryRef).toEqual(upstream.body.deliveryRef);
  page.off("request", capture);
  expect(posts).toBe(3);
  await expect(form).toBeVisible();
});

test("监测详情按精确序列读取并提供快照选择", async ({ page }) => {
  await login(
    page,
    server.operatorLogin,
    withUnit(`${pages.S2.path}/monitoring/${encodeURIComponent(server.seriesEntityId)}`),
  );
  await expect(page.getByRole("heading", { name: "地表沉降监测点", level: 1 })).toBeVisible();
  // 无版本旧地址由所属目录窄解析后写回精确版本，刷新仍重建同一目标。
  await expect(page).toHaveURL(/version=/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "监测快照", exact: true })).toBeVisible();
});

test("监测导入经资料智能整理核对、固定分类与单位换算登记批次、策略和快照", async ({ page }) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(15_000);
  await login(page, server.operatorLogin, withUnit(pages.S2.path));
  await expect(page.getByRole("heading", { name: "工程资料", level: 1 })).toBeVisible();

  const runId = Date.now().toString(36);
  const readingsFile = `monitor-readings-${runId}.csv`;
  const baselineFile = `monitor-baseline-${runId}.csv`;
  const readingsText = [
    "sample_key,point_id,sampled_at,value,unit,available_at,quality",
    "s1,GS-01,2026-01-01T00:00:06Z,11.9996,m,2026-01-01T00:00:06Z,待复核",
    "s2,GS-01,2026-01-01T00:00:07Z,11.9995,m,2026-01-01T00:00:07Z,正常",
  ].join("\n");
  const baselineText = ["point_id,baseline,unit", "GS-01,12,m"].join("\n");
  const draftList = page.getByRole("list", { name: "待整理文件" });

  const choose = async (label, value, root = page) => {
    const select = root.getByLabel(label).filter({ visible: true }).last();
    await select.click();
    await page
      .locator(".ant-select-dropdown:visible")
      .getByText(value, { exact: true })
      .last()
      .click();
    await select.press("Escape");
  };

  // 只准备合成 CSV；草稿解析、资料理解、监测事实、策略与快照全部经可见 UI 和正式接缝生成。
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "导入文件", exact: true }).click();
  await (
    await chooser
  ).setFiles([
    { name: readingsFile, mimeType: "text/csv", buffer: Buffer.from(readingsText, "utf8") },
    { name: baselineFile, mimeType: "text/csv", buffer: Buffer.from(baselineText, "utf8") },
  ]);
  await submitImportBatch(page, "source-imports/commands", 3, async () => {
    await page.getByRole("button", { name: "确认导入", exact: true }).click();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });
  await expect(draftList.getByRole("listitem").filter({ hasText: readingsFile })).toBeVisible({
    timeout: 60_000,
  });
  // 草稿确认上传后自动解析；这里不点“登记并解析”。
  await expect(
    draftList
      .getByRole("listitem")
      .filter({ hasText: readingsFile })
      .getByText("解析完成", { exact: true }),
  ).toBeVisible({ timeout: 90_000 });

  const rootScope = (await readAllScopes(page)).find(
    (item) => item.parentScopeRef === undefined && item.status === "active",
  );
  if (rootScope === undefined) throw new Error("active root scope is missing");
  const rootSpatial = await readSpatialRevision(page, rootScope.scopeRef.entityId);
  if (rootSpatial.name === undefined) throw new Error("root spatial name is missing");

  const setDraftMetadata = async (fileName, documentType) => {
    const row = draftList.getByRole("listitem").filter({ hasText: fileName });
    const checkbox = row.getByRole("checkbox", { name: `选择 ${fileName}`, exact: true });
    await checkbox.check();
    await page.getByRole("button", { name: "编辑信息", exact: true }).click();
    // 名称默认完整文件名；资料类型只能从统一固定选项中选择。
    await expect(page.getByLabel("资料名称", { exact: true })).toHaveValue(fileName);
    await page.getByLabel("资料类型", { exact: true }).click();
    await page
      .locator(".ant-select-dropdown:visible")
      .getByText(documentType.label, { exact: true })
      .last()
      .click();
    await page.getByLabel("交付时间", { exact: true }).fill("2026-01-01T00:00");
    const scopeResponse = page.waitForResponse((response) => {
      if (
        response.request().method() !== "POST" ||
        new URL(response.url()).pathname !==
          `/api/v1/projects/${server.projectId}/engineering-workspace/queries`
      )
        return false;
      return response.request().postDataJSON()?.payload?.scopeId === rootScope.scopeRef.entityId;
    });
    await page.getByLabel("覆盖业务区段", { exact: true }).click();
    await page
      .locator(".ant-select-dropdown:visible")
      .getByText(rootSpatial.name, { exact: true })
      .click();
    expect((await scopeResponse).status()).toBe(200);
    const saved = await submitCommand(page, "source-imports/commands", async () => {
      await page.getByRole("button", { name: "保存信息", exact: true }).click();
      await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
    });
    await expectConfirmationClosed(page);
    expect(saved.kind).toBe("batch");
    expect(
      saved.batch.items.find((item) => item.fileName === fileName)?.metadata.documentType,
    ).toBe(documentType.value);
    if (await checkbox.isChecked()) await checkbox.uncheck();
  };

  await setDraftMetadata(readingsFile, {
    label: "监测原始记录",
    value: "monitoring-observations",
  });
  await setDraftMetadata(baselineFile, { label: "初始观测", value: "monitoring-baseline" });

  // 批次解析收口后自动启动资料理解；完成后从待整理项直接核对，不走固定字段映射表单。
  await expect(
    draftList
      .getByRole("listitem")
      .filter({ hasText: readingsFile })
      .getByText("理解待核对", { exact: true }),
  ).toBeVisible({ timeout: 120_000 });
  await draftList
    .getByRole("listitem")
    .filter({ hasText: readingsFile })
    .getByRole("button", { name: "核对整理结果", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "资料智能整理", level: 2 })).toBeVisible({
    timeout: 30_000,
  });
  const currentUrl = new URL(page.url());
  expect(currentUrl.searchParams.get("return")).toBe("documents");
  const workspaceId = currentUrl.searchParams.get("ingestion");
  if (workspaceId === null) throw new Error("source ingestion workspace is missing from the URL");

  let pendingReads = 0;
  const delayWorkspace = async (route) => {
    const query = route.request().postDataJSON();
    if (
      query.payload?.kind !== "workspace" ||
      query.payload.workspaceId !== workspaceId ||
      pendingReads >= 6
    ) {
      await route.continue();
      return;
    }
    pendingReads++;
    const response = await route.fetch();
    const body = await response.json();
    body.result.workspace.status = "running";
    delete body.result.workspace.plan;
    await route.fulfill({ response, json: body });
  };
  await page.route("**/source-ingestion/queries", delayWorkspace);
  await page.reload();
  const selectedSources = page.getByLabel("当前整理资料", { exact: true });
  await expect(selectedSources).toContainText(readingsFile);
  await expect(selectedSources).toContainText(baselineFile);
  await expect(page.getByText("尚未选择监测资料", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "保存核对方案", exact: true })).toBeVisible({
    timeout: 45_000,
  });
  expect(pendingReads).toBe(6);
  await page.unroute("**/source-ingestion/queries", delayWorkspace);
  await page.getByRole("button", { name: "返回资料选择", exact: true }).click();
  await page.getByRole("button", { name: "恢复已有整理任务", exact: true }).click();
  const history = page.getByRole("dialog", { name: "已有整理任务", exact: true });
  await history
    .getByRole("row")
    .filter({ hasText: readingsFile })
    .getByRole("button", { name: "打开整理结果", exact: true })
    .click();
  await expect(page.getByLabel("当前整理资料", { exact: true })).toContainText(readingsFile);
  expect(new URL(page.url()).searchParams.get("ingestion")).toBe(workspaceId);

  // 原件与解析正文可读；分类来自固定枚举，并用正式读面核对服务端保存的精确方案。
  const originalPane = page.getByRole("region", { name: "原件与解析正文" });
  await expect(originalPane.locator("pre")).toContainText("sample_key,point_id,sampled_at", {
    timeout: 30_000,
  });
  const readIngestion = () => readIngestionWorkspace(page, workspaceId);
  const reviewWorkspace = await readIngestion();
  expect(reviewWorkspace.status).toBe("review");
  const typeBySource = Object.fromEntries(
    reviewWorkspace.sources.map((source) => [
      source.fileName,
      reviewWorkspace.plan.documents.find((document) => document.sourceKey === source.sourceKey)
        ?.documentType,
    ]),
  );
  expect(typeBySource).toEqual({
    [readingsFile]: "monitoring-observations",
    [baselineFile]: "monitoring-baseline",
  });

  const availableAt = "2026-01-01T00:00:07.000Z";
  await page.getByRole("textbox", { name: "来源可用时间", exact: true }).fill(availableAt);
  await page.getByRole("button", { name: "保存核对方案", exact: true }).click();
  await expect(page.getByText("校验通过", { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "来源可用时间", exact: true })).toHaveValue(
    availableAt,
  );
  await page.getByRole("button", { name: "确认资料整理结果", exact: true }).click();
  const reviewDialog = confirmationDialog(page);
  await expect(reviewDialog).toContainText(readingsFile);
  await reviewDialog.getByRole("checkbox", { name: "我已确认高影响操作" }).check();
  const confirmed = await submitCommand(page, "source-ingestion/commands", () =>
    reviewDialog.getByRole("button", { name: "确认提交", exact: true }).click(),
  );
  await expectConfirmationClosed(page);
  expect(confirmed.kind).toBe("workspace");
  expect(confirmed.workspace.status).toBe("confirmed");
  expect(confirmed.workspace.preparedArtifactRef).toBeTruthy();

  // 整理结果固定后才进入测点设置：序列、指标、换算与基准都由工程人员明确确认。
  await expect(page.getByText("资料整理结果已固定", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await choose("监测所属区段", rootSpatial.name);
  const groupRow = page.getByRole("row").filter({
    has: page.getByRole("button", { name: "编辑设置", exact: true }),
  });
  await expect(groupRow).toContainText("GS-01");
  await groupRow.getByRole("button", { name: "编辑设置", exact: true }).press("Enter");
  const editor = page.getByRole("dialog", { name: "测点设置", exact: true });
  const seriesId = `browser-monitor-${runId}`;
  for (const [label, value] of [
    ["序列标识 *", seriesId],
    ["拟定修订版本 *", "1"],
    ["监测对象 *", "GS-01"],
    ["参数码 *", "cumulative-settlement"],
    ["规范单位 *", "mm"],
  ])
    await editor.getByLabel(label, { exact: true }).fill(value);
  await expect(editor.getByLabel("有效起始时间 *", { exact: true })).not.toHaveValue("");
  await choose("监测指标 *", "地表沉降", editor);
  await editor.getByRole("button", { name: "添加换算", exact: true }).click();
  await editor.getByLabel("来源单位 *", { exact: true }).fill("m");
  await editor.getByLabel("比例 *", { exact: true }).fill("1000");
  await editor.getByLabel("偏移 *", { exact: true }).fill("0");
  await editor.getByRole("button", { name: "应用设置", exact: true }).click();
  await expect(groupRow).toContainText("1 条");
  await page.getByRole("button", { name: "核验测点设置", exact: true }).click();
  await expect(page.getByText("核验通过，可以确认导入。", { exact: true })).toBeVisible({
    timeout: 30_000,
  });

  await page.getByRole("button", { name: "确认导入这批监测数据", exact: true }).click();
  const importDialog = confirmationDialog(page);
  await importDialog.getByRole("checkbox", { name: "我已确认高影响操作" }).check();
  const committed = await submitCommand(page, "monitoring-workspace/commands", () =>
    importDialog.getByRole("button", { name: "确认提交", exact: true }).click(),
  );
  await expectConfirmationClosed(page);
  expect(committed.kind).toBe("job");
  let completedJob;
  await expect
    .poll(
      async () => {
        const read = await postJson(
          page,
          `/api/v1/projects/${server.projectId}/monitoring-workspace/queries`,
          {
            queryId: `monitor-job-${runId}-${++rawSequence}`,
            requestedAt: new Date().toISOString(),
            payload: { kind: "job", jobId: committed.job.jobId },
          },
        );
        expect(read.status, JSON.stringify(read.body)).toBe(200);
        completedJob = read.body.result.job;
        return completedJob.items.some(
          (item) => item.status === "queued" || item.status === "running",
        );
      },
      { timeout: 90_000 },
    )
    .toBe(false);
  expect(completedJob.items).toEqual([expect.objectContaining({ status: "succeeded" })]);
  await expect(page.getByRole("link", { name: "打开监测序列", exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole("link", { name: "打开监测序列", exact: true }).click();
  await expect(page.getByRole("heading", { name: "GS-01", level: 1 })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "查看样本", exact: true }).first().click();
  const sampleDrawer = page.getByRole("dialog", { name: /^批次样本/u });
  const firstSample = sampleDrawer.getByRole("row").filter({ hasText: "s1" });
  await expect(firstSample).toContainText("11.9996 m");
  await expect(firstSample).toContainText("0.4 mm");
  await expect(firstSample).toContainText("待复核");
  await page.keyboard.press("Escape");
  await expect(sampleDrawer).not.toBeVisible();

  // 旧策略路径仍可用：登记计算策略后冻结快照，快照引用新导入的 V3 样本。
  await page.getByRole("button", { name: "登记计算策略", exact: true }).click();
  const policy = page.getByRole("dialog", { name: "登记计算策略", exact: true });
  await policy.getByLabel("策略标识 *", { exact: true }).fill(`browser-policy-${runId}`);
  await policy.getByLabel("策略版本 *", { exact: true }).fill("1");
  for (const [label, value] of [
    ["窗口时长（毫秒） *", "10000"],
    ["采样间隔（毫秒） *", "1000"],
    ["最大插值间隔（毫秒） *", "2000"],
    ["斜率窗口样本数 *", "2"],
    ["加速度窗口样本数 *", "3"],
    ["频率窗口样本数 *", "2"],
    ["异常基线样本数 *", "2"],
    ["异常尺度下限 *", "0.1"],
    ["频率功率下限 *", "0"],
    ["最小覆盖率 *", "0.1"],
    ["最大频率样本数 *", "32"],
  ])
    await policy.getByLabel(label).fill(value);
  await submitCommand(page, "monitoring-workspace/commands", async () => {
    await policy.getByRole("button", { name: "确认登记计算策略", exact: true }).click();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });
  await expectConfirmationClosed(page);
  await policy.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(policy).not.toBeVisible();
  await page.getByLabel("监测截止时间", { exact: true }).fill("2026-01-02T00:00");
  const frozen = await submitCommand(page, "monitoring-workspace/commands", async () => {
    await page.getByRole("button", { name: "冻结监测快照", exact: true }).click();
    await confirmationDialog(page).getByRole("checkbox", { name: "我已确认高影响操作" }).check();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });
  await expectConfirmationClosed(page);
  expect(frozen.kind).toBe("snapshot");
  await expect(page).toHaveURL(/snapshot=/u);

  // 监测返回目标贯穿导入入口：回到导入页仍可直接返回资料目录。
  await page.goBack();
  await expect(page.getByRole("heading", { name: "导入监测数据", level: 1 })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("link", { name: "返回资料目录", exact: true }).click();
  await expect(page.getByRole("heading", { name: "工程资料", level: 1 })).toBeVisible({
    timeout: 30_000,
  });
  expect(new URL(page.url()).pathname).toBe("/projects/documents");
});

test("公共资料稀疏搜索的空窗口仍可翻页，修改条件回到首窗", async ({ page }) => {
  await login(
    page,
    server.administratorLogin,
    publicMaterialsPath + "?category=reference",
    server.administratorPassword,
  );
  const runId = Date.now().toString(36);
  const targetName = `Case%_Tail-${runId}.txt`;
  // 合成目录经正式命令登记；前50项无命中，第51项才匹配。
  for (let index = 0; index < 51; index += 1) {
    const commandId = `bounds-${runId}-${index}`;
    const result = await postJson(page, "/api/v1/material-library/commands", {
      schemaVersion: "1",
      commandId,
      idempotencyKey: commandId,
      issuedAt: new Date().toISOString(),
      action: {
        kind: "create-material",
        materialId: `000-bounds-${runId}-${String(index).padStart(4, "0")}`,
        category: "reference",
        fileName: index === 50 ? targetName : `候选-${index}.txt`,
      },
    });
    expect(result.status, JSON.stringify(result.body)).toBe(200);
  }
  await page.goto(
    `${server.origin}${publicMaterialsPath}?category=reference&search=${encodeURIComponent(`case%_tail-${runId}`)}`,
  );
  await expect(page.getByText("本页无匹配资料", { exact: true })).toBeVisible();
  const next = page.getByRole("button", { name: "下一批", exact: true });
  await expect(next).toBeEnabled();
  await next.click();
  await expect(
    page.getByRole("checkbox", { name: `选择 ${targetName}`, exact: true }),
  ).toBeVisible();
  expect(new URL(page.url()).searchParams.get("cursor")).toBeTruthy();
  await page.getByLabel("搜索公共资料").fill(`absent-${runId}`);
  await expect(page.getByText("本页无匹配资料", { exact: true })).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get("cursor")).toBeNull();
  await expect(next).toBeEnabled();
});

test("PDF原件不依赖解析服务即可预览缩放，损坏文件保留下载", async ({ page }) => {
  await login(
    page,
    server.administratorLogin,
    publicMaterialsPath + "?category=reference",
    server.administratorPassword,
  );
  const valid = await readFile(
    new URL(
      "../../../../packages/adapters/test/fixtures/structured-document-conversion/sample.pdf",
      import.meta.url,
    ),
  );
  const multipage = await readFile(
    new URL(
      "../../../../references/acceptance/synthetic-v1/documents/SYN-DEV/method-statement.pdf",
      import.meta.url,
    ),
  );
  for (const [kind, bytes] of [
    ["valid", valid],
    ["multipage", multipage],
    ["damaged", Buffer.from("%PDF-1.4\ninvalid")],
  ] as const) {
    await page.goto(`${server.origin}${publicMaterialsPath}?category=reference`);
    const name = `pdf-${kind}-${Date.now()}.pdf`;
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "导入文件", exact: true }).click();
    await (await chooser).setFiles({ name, mimeType: "application/pdf", buffer: bytes });
    await page
      .getByRole("dialog", { name: "导入公共资料", exact: true })
      .getByRole("button", { name: "确认导入", exact: true })
      .click();
    const staged = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/v1/material-library/source-imports" &&
        response.request().postDataJSON().payload.kind === "stage-file",
    );
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
    const response = await staged;
    expect(response.status()).toBe(200);
    const item = (await response.json()).batch.items.find((item) => item.fileName === name);
    await expectConfirmationClosed(page);
    const ref = item.originalRef.reference;
    await page.goto(
      `${server.origin}${publicMaterialsPath}?category=reference&view=original&original=${encodeURIComponent(ref.entityId)}&version=${encodeURIComponent(ref.versionId)}`,
    );
    const original = page.getByRole("region", { name: "资料原件" });
    if (kind === "valid") {
      await expect(original.locator(".textLayer")).toContainText("C12 fixture PDF");
      await expect(original.locator("canvas")).toHaveAttribute("width", "300");
      await original.getByRole("button", { name: "放大", exact: true }).click();
      await expect(original.locator("canvas")).toHaveAttribute("width", "375");
      await expect(original.getByRole("alert")).toHaveCount(0);
    } else if (kind === "multipage") {
      await expect(original.locator(".original-toolbar")).toContainText("1 / 7");
      await expect(original.locator("canvas")).toBeVisible();
      const initialWidth = await original.locator("canvas").getAttribute("width");
      await original.getByRole("button", { name: "下一页", exact: true }).click();
      await expect(original.locator(".original-toolbar")).toContainText("2 / 7");
      await original.getByRole("button", { name: "上一页", exact: true }).click();
      await expect(original.locator(".original-toolbar")).toContainText("1 / 7");
      await original.getByRole("button", { name: "放大", exact: true }).click();
      await expect
        .poll(async () => Number(await original.locator("canvas").getAttribute("width")))
        .toBeGreaterThan(Number(initialWidth));
      await expect(original.getByRole("alert")).toHaveCount(0);
    } else {
      await expect(original.getByRole("alert")).toBeVisible();
    }
    const download = await page.request.get(
      `${server.origin}/api/v1/material-library/materials/${encodeURIComponent(ref.entityId)}/originals/${encodeURIComponent(ref.versionId)}?kind=original`,
    );
    expect(download.status()).toBe(200);
    expect((await download.body()).equals(bytes)).toBe(true);
  }
});

test("公共资料无工程导入可取消，规范发布后可采用、撤回并读取历史", async ({ page }) => {
  await login(
    page,
    server.administratorLogin,
    publicMaterialsPath + "?category=standard",
    server.administratorPassword,
  );
  await expect(page.getByRole("heading", { name: "公共资料", exact: true })).toBeVisible();
  await expect(page.locator('[data-library-partition="public"]')).toHaveCount(1);
  const fileName = `public-standard-${Date.now().toString(36)}.txt`;
  const content = `合成公共规范资料 ${fileName}，待甲方复核。`;
  const writes = [];
  const capture = (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/material-library/source-imports"
    )
      writes.push(request);
  };
  page.on("request", capture);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "导入文件", exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: fileName, mimeType: "text/plain", buffer: Buffer.from(content) });
  const upload = page.getByRole("dialog", { name: "导入公共资料", exact: true });
  await upload.getByRole("button", { name: "确认导入", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  expect(writes).toHaveLength(0);
  await upload.getByRole("button", { name: "确认导入", exact: true }).click();
  const staged = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/v1/material-library/source-imports" &&
      response.request().postDataJSON().payload.kind === "stage-file",
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  const response = await staged;
  const body = await response.json();
  expect(response.status(), JSON.stringify(body)).toBe(200);
  expect(body.kind).toBe("batch");
  const item = body.batch.items.find((entry) => entry.fileName === fileName);
  expect(item.originalRef.kind).toBe("material-original");
  expect(item.sourceVersionRef).toBeUndefined();
  await expectConfirmationClosed(page);
  await expect(page.getByRole("tab", { name: "导入记录", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  page.off("request", capture);
  for (const request of writes) {
    const payload = request.postDataJSON();
    expect(payload.projectId).toBeUndefined();
    expect(payload.actorId).toBeUndefined();
    expect(payload.payload.spatialScopeRefs).toBeUndefined();
  }
  const metadataPath = `/api/v1/material-library/materials/${encodeURIComponent(item.originalRef.reference.entityId)}/originals/${encodeURIComponent(item.originalRef.reference.versionId)}`;
  await expect
    .poll(
      async () => {
        const metadata = await page.request.get(`${server.origin}${metadataPath}?kind=metadata`);
        expect(metadata.status()).toBe(200);
        return (await metadata.json()).currentParse?.status;
      },
      { timeout: 60_000 },
    )
    .toBe("succeeded");
  await page.getByRole("tab", { name: "资料", exact: true }).click();
  await page
    .locator(".dw-toolbar")
    .getByRole("button", { name: /刷\s*新/u })
    .click();
  const row = page
    .getByRole("list", { name: "资料列表" })
    .getByRole("listitem")
    .filter({ hasText: fileName });
  await row.locator("button.dw-file").click();
  await expect(page.getByText(content, { exact: true }).first()).toBeVisible();
  const original = await page.request.get(`${server.origin}${metadataPath}?kind=original`);
  expect(original.status()).toBe(200);
  expect(await original.text()).toBe(content);
  const selected = new URL(page.url());
  expect(selected.searchParams.get("original")).toBe(item.originalRef.reference.entityId);
  expect(selected.searchParams.get("parse")).toBeTruthy();
  expect(selected.searchParams.has("project")).toBe(false);
  await page.reload();
  await expect(page.getByText(content, { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "资料信息", exact: true }).click();
  await page.getByLabel("发布理由").fill("合成样本，待甲方复核。验证规范发布与采用。");
  await page.getByRole("button", { name: "确认发布", exact: true }).click();
  const publicationResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/v1/material-library/commands",
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  const published = await publicationResponse;
  expect(published.status(), JSON.stringify(await published.json())).toBe(200);
  await expectConfirmationClosed(page);

  await page.context().clearCookies();
  // 公共资料维护在系统管理页；工程采用是工程准备页的独立承载。
  const adoptedPath = `${adoptionPath}?${selected.searchParams.toString()}`;
  await login(page, server.operatorLogin, withUnit(adoptedPath));
  await expect(page.getByText(content, { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "采用到当前工程", exact: true }).click();
  const adoptionModal = page.getByRole("dialog", { name: "采用到当前工程", exact: true });
  await adoptionModal.getByRole("combobox", { name: "采用范围", exact: true }).click();
  await page
    .locator(".ant-select-dropdown:visible .ant-select-item-option-content")
    .first()
    .click();
  await page.keyboard.press("Escape");
  const adoptionWrites = [];
  const captureAdoption = (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === `/api/v1/projects/${server.projectId}/material-adoptions`
    )
      adoptionWrites.push(request);
  };
  page.on("request", captureAdoption);
  await adoptionModal.getByRole("button", { name: "确认采用", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  expect(adoptionWrites).toHaveLength(0);
  const adopt = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname ===
        `/api/v1/projects/${server.projectId}/material-adoptions`,
  );
  await adoptionModal.getByRole("button", { name: "确认采用", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  const adoptedResponse = await adopt;
  expect(adoptedResponse.status(), JSON.stringify(await adoptedResponse.json())).toBe(200);
  await expectConfirmationClosed(page);
  const adoptionId = adoptionWrites[0].postDataJSON().action.adoptionId;
  await page.getByRole("button", { name: "工程已采用", exact: true }).click();
  const adopted = page.getByRole("list", { name: "工程已采用资料", exact: true });
  await expect(adopted.getByRole("listitem")).toHaveCount(1);
  await adopted.getByRole("button").click();
  await page.getByRole("textbox", { name: "撤回采用理由", exact: true }).fill("合成采用撤回核验");
  await page.getByRole("button", { name: "撤回采用", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  expect(adoptionWrites).toHaveLength(1);
  const withdraw = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname ===
        `/api/v1/projects/${server.projectId}/material-adoptions`,
  );
  await page.getByRole("button", { name: "撤回采用", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  expect((await withdraw).status()).toBe(200);
  await expectConfirmationClosed(page);
  await expect(page.getByRole("textbox", { name: "采用修订号", exact: true })).toHaveValue("2");
  const readAdoption = async (revision) => {
    const response = await page.request.get(
      `${server.origin}/api/v1/projects/${server.projectId}/material-adoptions?kind=adoption&adoptionId=${encodeURIComponent(adoptionId)}&revision=${revision}`,
    );
    expect(response.status()).toBe(200);
    return (await response.json()).adoption;
  };
  expect(await readAdoption(2)).toMatchObject({ revision: 2, status: "withdrawn" });
  expect(await readAdoption(1)).toMatchObject({ revision: 1, status: "active" });
  await page.getByRole("textbox", { name: "采用修订号", exact: true }).fill("1");
  await page.getByRole("button", { name: "读取该修订", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "采用修订号", exact: true })).toHaveValue("1");
  await expect(page.getByRole("button", { name: "撤回采用", exact: true })).toHaveCount(0);
  page.off("request", captureAdoption);
});

test("公共资料按指定账号发布，取消保留范围且未列入账号不可读取", async ({ page }) => {
  await login(
    page,
    server.administratorLogin,
    publicMaterialsPath + "?category=reference",
    server.administratorPassword,
  );
  const fileName = `specified-reference-${Date.now().toString(36)}.txt`;
  const content = "指定账号可见的合成公共参考，待甲方复核。";
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "导入文件", exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: fileName, mimeType: "text/plain", buffer: Buffer.from(content) });
  const upload = page.getByRole("dialog", { name: "导入公共资料", exact: true });
  await upload.getByRole("button", { name: "确认导入", exact: true }).click();
  const staged = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/v1/material-library/source-imports" &&
      response.request().postDataJSON().payload.kind === "stage-file",
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  const stagedResponse = await staged;
  expect(stagedResponse.status()).toBe(200);
  const item = (await stagedResponse.json()).batch.items.find(
    (entry) => entry.fileName === fileName,
  );
  await expectConfirmationClosed(page);
  const base = `/api/v1/material-library/materials/${encodeURIComponent(item.originalRef.reference.entityId)}/originals/${encodeURIComponent(item.originalRef.reference.versionId)}`;
  await expect
    .poll(
      async () =>
        (await (await page.request.get(`${server.origin}${base}?kind=metadata`)).json())
          .currentParse?.status,
      { timeout: 60000 },
    )
    .toBe("succeeded");
  await page.goto(
    `${server.origin}${publicMaterialsPath}?category=reference&original=${encodeURIComponent(item.originalRef.reference.entityId)}&version=${encodeURIComponent(item.originalRef.reference.versionId)}`,
  );
  await page.getByRole("button", { name: "资料信息", exact: true }).click();
  await page.getByLabel("发布理由").fill("合成样本，待甲方复核。验证指定账号可见范围。");
  await page.getByRole("combobox", { name: "资料可见范围", exact: true }).click();
  await page.locator(".ant-select-dropdown:visible").getByText("指定账号", { exact: true }).click();
  const publish = page.getByRole("button", { name: "确认发布", exact: true });
  await expect(publish).toBeDisabled();
  const accounts = page.getByRole("combobox", { name: "可见账号标识", exact: true });
  await accounts.fill(server.operatorAccountId);
  await accounts.press("Enter");
  await accounts.press("Escape");
  let writes = 0;
  const capture = (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/material-library/commands"
    )
      writes++;
  };
  page.on("request", capture);
  await publish.click();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  expect(writes).toBe(0);
  await publish.click();
  const response = page.waitForResponse(
    (candidate) =>
      candidate.request().method() === "POST" &&
      new URL(candidate.url()).pathname === "/api/v1/material-library/commands",
  );
  await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  const settled = await response;
  expect(settled.status(), JSON.stringify(await settled.json())).toBe(200);
  expect(settled.request().postDataJSON().action.visibility).toEqual({
    kind: "specified",
    accountIds: [server.operatorAccountId],
  });
  await expectConfirmationClosed(page);
  page.off("request", capture);
  expect(writes).toBe(1);
  await page.context().clearCookies();
  await login(page, server.operatorLogin, withUnit(adoptionPath + "?category=reference"));
  const allowed = await page.request.get(`${server.origin}${base}?kind=metadata`);
  expect(allowed.status()).toBe(200);
  expect((await allowed.json()).publication.visibility).toEqual({
    kind: "specified",
    accountIds: [server.operatorAccountId],
  });
  await page.context().clearCookies();
  await login(page, server.viewerLogin, withUnit(pages.S1.path));
  expect((await page.request.get(`${server.origin}${base}?kind=metadata`)).status()).toBe(404);
  expect((await page.request.get(`${server.origin}${base}?kind=original`)).status()).toBe(404);
  // 工程侧只保留采用入口；公共资料维护入口仍不向普通工程账号渲染。
  await page.goto(`${server.origin}${withUnit(adoptionPath)}`);
  await expect(page.getByRole("button", { name: "导入文件", exact: true })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "导入记录", exact: true })).toHaveCount(0);
});

test("工程规则编制读取精确来源、覆盖与差异，按编制意见续编且取消发布零写", async ({ page }) => {
  page.setDefaultTimeout(15000);
  const sessionId = await server.createCompilationSession(Date.now().toString(36));
  const route = withProject(`${pages.F6.path + pages.F6.children[1].suffix}?session=${sessionId}`);
  await login(page, server.operatorLogin, route);
  await expect(page.getByRole("heading", { name: "工程规则", exact: true })).toBeVisible();
  const read = () =>
    page.evaluate(
      async (path) => {
        const response = await fetch(path, { credentials: "same-origin", cache: "no-store" });
        return { status: response.status, body: await response.json() };
      },
      `/api/v1/projects/${server.projectId}/rule-compilation?query=${encodeURIComponent(JSON.stringify({ kind: "read-session", sessionId }))}`,
    );
  await expect
    .poll(async () => !!(await read()).body?.latestRevision, { timeout: 60000 })
    .toBe(true);
  const settled = (await read()).body;
  expect(
    settled.latestRevision.status,
    JSON.stringify(
      await server.readCompilationTask(sessionId, settled.latestRevision.agentTaskRef),
    ),
  ).toBe("ready");
  await page.getByRole("button", { name: /^刷\s*新$/u }).click();
  await expect(page.getByRole("heading", { name: "合成现场核查", exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "查看来源：补充说明", exact: true }).first(),
  ).toBeVisible();
  const initial = (await read()).body;
  await page.getByRole("tab", { name: "覆盖", exact: true }).click();
  await expect(page.getByText("人工核查", { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: "来源", exact: true }).click();
  await page.getByRole("button", { name: "补充说明", exact: true }).click();
  const source = page.getByRole("complementary", { name: "来源原文对照" });
  await expect(source.getByText("合成现场条件核查，待甲方复核", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "关闭对照" }).click();
  await expect(source).not.toBeVisible();
  const chat = page.getByRole("region", { name: "工程规则编制对话", exact: true });
  await expect(chat).toBeVisible();
  const feedbackText = "补充现场记录要求，合成意见待甲方复核";
  await chat.getByLabel("编制意见").fill(feedbackText);
  await chat.getByRole("button", { name: "保存意见", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  await expect(chat.getByLabel("编制意见")).toHaveValue(feedbackText);
  expect((await read()).body.session.revision).toBe(initial.session.revision);
  await chat.getByRole("button", { name: "保存意见", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  await expectConfirmationClosed(page);
  const feedback = (await read()).body;
  expect(feedback.session.sessionId).toBe(sessionId);
  expect(feedback.session.revision).toBeGreaterThan(initial.session.revision);
  await chat.getByLabel("编制意见").fill("合成续编：补充现场记录要求");
  await chat.getByRole("button", { name: "按意见编制", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  await expectConfirmationClosed(page);
  await expect
    .poll(async () => (await read()).body?.latestRevision?.reference, { timeout: 60000 })
    .not.toEqual(initial.latestRevision.reference);
  await page.getByRole("button", { name: /^刷\s*新$/u }).click();
  await page.getByRole("tab", { name: "差异", exact: true }).click();
  await expect(
    page.getByText("合成续编：补充现场记录要求", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByLabel("修改前").first()).toBeVisible();
  await expect(page.getByLabel("修改后").first()).toBeVisible();
  const current = (await read()).body;
  await page.goto(
    `${server.origin}${route}&draft=${encodeURIComponent(initial.latestRevision.reference.entityId)}&draftVersion=${encodeURIComponent(initial.latestRevision.reference.versionId)}`,
  );
  await expect(page.getByRole("heading", { name: "合成现场核查", exact: true })).toBeVisible();
  await expect(page.locator('[data-draft-readonly="true"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "确认发布", exact: true })).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("draft")).toBe(
    initial.latestRevision.reference.entityId,
  );
  await page.getByRole("button", { name: "查看最近草稿", exact: true }).click();
  await page.getByRole("button", { name: "确认发布", exact: true }).click();
  const publish = page.getByRole("dialog", { name: "确认发布工程规则", exact: true });
  const publicationScope = publish.locator('input[type="checkbox"][value="browser-check"]');
  await publicationScope.check();
  await expect(publicationScope).toBeChecked();
  await publish.getByLabel("发布理由").fill("按核对后的范围发布");
  await publish.getByRole("button", { name: "确认发布", exact: true }).click();
  await expect(confirmationDialog(page)).toBeVisible();
  let publishWrites = 0;
  const capture = (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname.endsWith("/rule-compilation")
    )
      publishWrites++;
  };
  page.on("request", capture);
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  page.off("request", capture);
  expect(publishWrites).toBe(0);
  expect((await read()).body.session.revision).toBe(current.session.revision);
});

test("运行事实批量修订以必填理由提交并按修订续办原任务，不增加模型用量", async ({ page }) => {
  page.setDefaultTimeout(15000);
  const taskRef = await server.createRuleFactTask(Date.now().toString(36));
  await expect
    .poll(
      async () => {
        const task = await server.readRuleFactTask(taskRef);
        return ["waiting-user-confirmation", "terminal-failure"].includes(task.state?.status);
      },
      { timeout: 60000 },
    )
    .toBe(true);
  const before = await server.readRuleFactTask(taskRef);
  expect(before.state.status, JSON.stringify(before.state.error)).toBe("waiting-user-confirmation");
  const taskPath = `/agent/tasks/${encodeURIComponent(taskRef.reference.entityId)}?project=${server.projectId}&taskVersion=${encodeURIComponent(taskRef.reference.versionId)}`;
  await login(page, server.operatorLogin, taskPath);
  await expect(page.getByLabel("现场条件的值")).toBeVisible();
  await expect(page.getByLabel("记录内容的值")).toBeVisible();
  const firstEvidence = page.getByRole("button", { name: "查看依据", exact: true }).first();
  await firstEvidence.click();
  const evidence = page.getByRole("region", { name: "选中事实的依据" });
  await expect(evidence.locator("blockquote")).toContainText("地表沉降");
  const sources = evidence.getByRole("list", { name: "来源列表" });
  await expect(sources.getByRole("button", { pressed: true })).toContainText("候选采用");
  await page.getByRole("button", { name: "收起依据", exact: true }).click();
  await expect(evidence).toHaveCount(0);
  await firstEvidence.click();
  await expect(evidence.locator("blockquote")).toContainText("地表沉降");
  await page.getByLabel("现场条件的值").fill("人工核对现场条件，合成样本待甲方复核");
  await page.getByLabel("记录内容的值").fill("人工核对记录内容，合成样本待甲方复核");
  await page.getByLabel("修订原因", { exact: true }).fill("按冻结报告核对两项陈述");
  let writes = 0;
  const capture = (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname.endsWith("/rule-facts/revisions")
    )
      writes++;
  };
  page.on("request", capture);
  await page.getByRole("button", { name: "确认修订（2项）", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  expect(writes).toBe(0);
  await expect(page.getByLabel("现场条件的值")).toHaveValue("人工核对现场条件，合成样本待甲方复核");
  await page.getByRole("button", { name: "确认修订（2项）", exact: true }).click();
  await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  await expectConfirmationClosed(page);
  page.off("request", capture);
  expect(writes).toBe(1);
  await expect.poll(() => new URL(page.url()).searchParams.get("factRevision")).toBeTruthy();
  await page.reload();
  await expect(
    page.getByText("人工核对现场条件，合成样本待甲方复核", { exact: false }).first(),
  ).toBeVisible();
  const resume = page.getByRole("button", { name: "按修订继续", exact: true });
  await expect(resume).toBeEnabled();
  await resume.click();
  await confirmationDialog(page).getByRole("button", { name: "取消", exact: true }).click();
  expect((await server.readRuleFactTask(taskRef)).state.status).toBe("waiting-user-confirmation");
  const resumed = await submitCommand(page, "commands/agent-task.resume-task", async () => {
    await resume.click();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
  });
  expect(resumed.agentTaskRef).toEqual(taskRef);
  await expectConfirmationClosed(page);
  await expect
    .poll(async () => (await server.readRuleFactTask(taskRef)).state.status, { timeout: 60000 })
    .toBe("completed");
  expect((await server.readRuleFactTask(taskRef)).budgetUsage.modelInvocations).toBe(
    before.budgetUsage.modelInvocations,
  );
});

for (const scenario of ["return", "partial"] as const) {
  test(`事实修订和缺项补充沿同一任务累计预算续办：${scenario}`, async ({ page }) => {
    page.setDefaultTimeout(15000);
    const taskRef = await server.createRuleFactTask(
      `${scenario}-${Date.now().toString(36)}`,
      scenario,
    );
    const read = () => server.readRuleFactTask(taskRef);
    await expect
      .poll(
        async () =>
          ["waiting-user-confirmation", "terminal-failure"].includes((await read()).state.status),
        { timeout: 60000 },
      )
      .toBe(true);
    const first = await read();
    expect(first.state.status, JSON.stringify(first.state.error)).toBe("waiting-user-confirmation");
    const taskPath = `/agent/tasks/${encodeURIComponent(taskRef.reference.entityId)}?${new URLSearchParams(unitParams(server))}&taskVersion=${encodeURIComponent(taskRef.reference.versionId)}`;
    await login(page, server.operatorLogin, taskPath);
    if (scenario === "partial") {
      const input = page.getByLabel("补充事实输入");
      await expect(input).toBeVisible();
      await expect(
        page.getByText("合成缺项：请核对原冻结报告后继续", { exact: false }).first(),
      ).toBeVisible();
      await input.fill("请按原冻结报告核对记录内容，沿原来源补齐");
      await page.getByRole("button", { name: "补充并继续", exact: true }).click();
      await submitCommand(page, "commands/risk-identification.supplement", async () => {
        await confirmationDialog(page)
          .getByRole("button", { name: "确认提交", exact: true })
          .click();
      });
      await expectConfirmationClosed(page);
      await expect
        .poll(async () => (await read()).state, { timeout: 60000 })
        .toMatchObject({ latestCandidateVersion: 2, status: "waiting-user-confirmation" });
      await page.reload();
    }
    const usageBeforeRevision = (await read()).budgetUsage.modelInvocations;
    if (scenario === "partial")
      expect(usageBeforeRevision).toBeGreaterThan(first.budgetUsage.modelInvocations);
    await expect(page.getByLabel("现场条件的值")).toBeVisible();
    await page.getByLabel("现场条件的值").fill("人工核对现场条件，合成样本待甲方复核");
    await page.getByLabel("修订原因", { exact: true }).fill("按冻结报告核对现场条件");
    await page.getByRole("button", { name: "确认修订（1项）", exact: true }).click();
    await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
    await expectConfirmationClosed(page);
    await expect.poll(() => new URL(page.url()).searchParams.get("factRevision")).toBeTruthy();
    await page.getByRole("button", { name: "按修订继续", exact: true }).click();
    await submitCommand(page, "commands/agent-task.resume-task", async () => {
      await confirmationDialog(page).getByRole("button", { name: "确认提交", exact: true }).click();
    });
    await expectConfirmationClosed(page);
    await expect
      .poll(async () => (await read()).state.status, { timeout: 60000 })
      .toBe("completed");
    expect((await read()).budgetUsage.modelInvocations).toBe(usageBeforeRevision);
  });
}
