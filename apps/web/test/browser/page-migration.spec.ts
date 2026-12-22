/** 06 页面验收。合成样本，待甲方复核。 */
import { expect, test, type Page } from "@playwright/test";
import { startBusinessBrowserServer, unitParams } from "./business-server.mjs";
import { loginBusinessPage } from "./business-login";

let server: Awaited<ReturnType<typeof startBusinessBrowserServer>>;
let query: string;
test.beforeAll(async () => {
  test.setTimeout(300_000);
  server = await startBusinessBrowserServer({
    pageMigration: true,
    secondUnitAcceptance: true,
    searchDockAcceptance: true,
  });
  query = "?" + new URLSearchParams(unitParams(server));
  console.log("Chromium", test.info().project.name, "合成样本，待甲方复核");
});
test.afterAll(async () => server?.close());

async function login(page: Page, role = "operator", path = "/overview") {
  await loginBusinessPage(page, server[role + "Login"], path, {
    origin: server.origin,
    accountPassword:
      role === "administrator" ? server.administratorPassword : server.accountPassword,
  });
  return page.locator("#main-content");
}

test("按精确单元启动和续办，缺少识别策略时仍等待原任务", async ({ page }) => {
  const main = await login(page);
  const submit = async (previousId?: string) => {
    await page.goto(server.origin + "/identification" + query);
    const preflight = page.waitForResponse((r) =>
      r.url().endsWith("/risk-identification.preflight-unit"),
    );
    await main.getByRole("button", { name: /预检/ }).click();
    const checked = await preflight;
    expect(checked.request().postDataJSON().unit).toEqual(server.unit);
    expect(checked.status()).toBe(200);
    expect((await checked.json()).result.resumeKnowledge?.entityId).toBe(previousId);
    await main.locator("[data-unit-preflight] button").click();
    const start = page.waitForResponse((r) => r.url().endsWith("/risk-identification.start-unit"));
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /确认提交/ })
      .click();
    const receipt = await start;
    expect(receipt.request().postDataJSON().unit).toEqual(server.unit);
    const body = await receipt.json();
    expect(body).toMatchObject({
      kind: "waiting",
      waiting: { kind: "knowledge-preparation" },
      waitStateVersion: expect.any(String),
      workflowRunRef: { kind: "workflow-run" },
    });
    return body.workflowRunRef.reference;
  };
  const run = await submit();
  await expect(main.locator('[data-unit-preflight] [role="status"]')).toContainText("知识准备");
  expect((await submit(run.entityId)).entityId).toBe(run.entityId);
});

test("子区段登记的工程资料可直接编制并回读原文", async ({ page }) => {
  const main = await login(page, "operator", "/projects/documents" + query);
  const name = "沉降监测记录.md";
  const text = "交接时复核 DB-01 的两次读数";
  const scope = "站隧一体化试验区段二";
  const options = page.locator(".ant-select-dropdown:visible .ant-select-item-option");
  const confirm = () => page.locator("dialog").getByRole("button", { name: "确认提交" }).click();
  const chooser = page.waitForEvent("filechooser");
  await main.getByRole("button", { name: "导入文件" }).click();
  await (
    await chooser
  ).setFiles({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from("# 合成样本，待甲方复核\n\n" + text),
  });
  await page.getByRole("button", { name: "确认导入" }).click();
  await confirm();
  const row = main.getByRole("listitem").filter({ hasText: name });
  await expect(row.getByText("解析完成", { exact: true })).toBeVisible();
  await row.getByRole("checkbox").check();
  await main.getByRole("button", { name: "编辑信息" }).click();
  await page.getByLabel("资料类型", { exact: true }).click();
  await options.getByText("监测原始记录", { exact: true }).last().click();
  await page.getByLabel("交付时间", { exact: true }).fill("2026-12-21T12:00");
  await page.getByLabel("覆盖业务区段", { exact: true }).click();
  await options.filter({ hasText: scope }).click();
  await page.getByRole("dialog").getByRole("button", { name: "登记为工程资料" }).click();
  await confirm();
  await expect(row.getByText("已完成", { exact: true })).toBeVisible({ timeout: 30000 });
  await page.goto(server.origin + "/scope/rules" + query);
  await main.getByRole("button", { name: "新建编制" }).click();
  const spaces = page.getByLabel("空间范围", { exact: true });
  await spaces.click();
  // 此次仅编制子区段，移除默认带入的当前区段。
  await spaces.press("Backspace");
  await options.filter({ hasText: scope }).click();
  await page.keyboard.press("Escape");
  // 当前工序已唯一绑定到发布节点，不再重新选择。
  await expect(
    page.getByLabel("工序", { exact: true }).locator("xpath=ancestor::label[1]"),
  ).toContainText("变径空间扩挖");
  const submit = async (label: string) => {
    await page.getByRole("button", { name: label, exact: true }).click();
    const response = page.waitForResponse(
      (r) => r.request().method() === "POST" && r.url().endsWith("/rule-compilation"),
    );
    await confirm();
    expect((await response).ok()).toBe(true);
  };
  await submit("确认来源选择");
  await page.getByLabel("编制意见").fill("交接时留存复测记录");
  await submit("按意见编制");
  await expect(async () => {
    await main.getByRole("button", { name: /^刷\s*新$/u }).click();
    await expect(main).toContainText(text, { timeout: 1500 });
  }).toPass({ timeout: 45000 });
  await main.getByRole("tab", { name: "条款" }).click();
  await main.getByText(name, { exact: true }).click();
  await expect(main.getByText(text, { exact: true })).toBeVisible();
});

test("缺单元停读，旧地址不跳转，看板携带单元", async ({ page }) => {
  const main = await login(page);
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") requests.push(r.url());
  });
  for (const path of ["/identification", "/assessment", "/warnings"]) {
    await page.goto(server.origin + path + "?project=" + server.projectId);
    await expect(main.locator(".app-start-guide")).toBeVisible();
  }
  expect(
    requests.filter((url) =>
      /risk-identification.run-list|risk-identification.preflight-unit|source-catalog|risk-assessment.read/.test(
        url,
      ),
    ),
  ).toEqual([]);
  await page.goto(server.origin + "/projects/documents?project=" + server.projectId);
  await expect(main.getByRole("button", { name: "导入文件" })).toBeEnabled();
  for (const path of ["/ops/backup", "/review-audit", "/projects/overview"]) {
    await page.goto(server.origin + path + query);
    const unavailable = main.locator('section[data-page-state="unavailable"]');
    await expect(unavailable).toBeVisible();
    await expect(unavailable).toContainText("页面不存在");
    await expect(unavailable).not.toContainText("not-found");
    expect(new URL(page.url()).pathname).toBe(path);
  }
  const dashboard = page.waitForRequest(
    (r) => r.url().endsWith("/projection.dashboard-read") && r.postDataJSON()?.unit,
  );
  await page.goto(server.origin + "/overview" + query);
  expect((await dashboard).postDataJSON().unit).toEqual(server.unit);
  await expect(main.locator("[data-source-scope-state=ready]").first()).toBeVisible();
});

for (const [role, manager] of [
  ["responder", false],
  ["operator", true],
] as const) {
  test((manager ? "项目管理员" : "操作员") + "上传与维护工程资料", async ({ page }) => {
    const main = await login(page, role);
    await page.goto(server.origin + "/projects/documents" + query);
    await expect(main.getByRole("button", { name: "导入文件" })).toBeEnabled();
    await main
      .getByText(/C34 清洗来源资料/)
      .first()
      .click();
    await expect(main.getByRole("button", { name: "历史版本" })).toBeEnabled();
    for (const name of ["适用范围", "登记解析纠错"]) {
      const button = main.getByRole("button", { name });
      if (manager) await expect(button).toBeEnabled();
      else await expect(button).toHaveCount(0);
    }
    await main.getByRole("button", { name: "资料信息", exact: true }).click();
    await expect(page.getByLabel("资料名称", { exact: true })).toBeEnabled({ enabled: manager });
    await expect(page.getByRole("button", { name: "保存修订", exact: true })).toHaveCount(
      manager ? 1 : 0,
    );
    await page.keyboard.press("Escape");
    await expect(page.locator(".view-mode-switch")).toHaveCount(manager ? 1 : 0);
    if (manager) {
      await main.getByRole("button", { name: "适用范围" }).click();
      await page.getByLabel("资料适用状态").click();
      await expect(page.getByText("已移除", { exact: true }).last()).toBeVisible();
    }
  });
}

test("系统管理员管理公共资料和工作流", async ({ page }) => {
  const main = await login(page, "administrator");
  await page.goto(server.origin + "/ops/materials");
  await expect(main.getByRole("button", { name: "导入文件" })).toBeEnabled();
  await page.goto(server.origin + "/ops/workflows");
  await expect(main.getByRole("button", { name: "停用工作流" })).toBeEnabled();
  await expect(page.locator('a[href^="/ops/backup"],a[href^="/ops/data-sources"]')).toHaveCount(0);
});

test("工程准备读取三类绑定和精确版本", async ({ page }) => {
  const main = await login(page, "operator", "/scope" + query);
  const unitRow = main
    .locator("[data-unit-scope]")
    .filter({ has: page.getByText("站隧一体化试验区段", { exact: true }) })
    .first();
  await unitRow.locator('[data-unit-action="maintain"]').click();
  await expect(
    main.locator('[data-form="spatial-revision"][data-form-state="editable"]'),
  ).toBeVisible();
  const select = (label: string) => main.getByRole("combobox", { name: label, exact: true });
  await select("工程工序").selectOption({ index: 1 });
  for (const [label, text] of [
    ["工程资料", "C34 清洗来源资料"],
    ["监测序列", "demo-c32-series-settlement"],
  ]) {
    const field = select(label);
    const value = await field
      .locator("option")
      .filter({ hasText: text })
      .first()
      .getAttribute("value");
    expect(value).toContain("@");
    await field.selectOption(value!);
  }
  for (const name of ["工序绑定", "资料段与单元绑定", "监测序列与单元绑定"])
    await expect(main.getByRole("heading", { name, exact: true })).toBeVisible();
});

test("评估依据、决定队列的全部范围只读", async ({ page }) => {
  const main = await login(page);
  await page.goto(server.origin + "/assessment" + query);
  await main.locator('a[href*="/assessment/records/"]').first().click();
  await expect(main.locator("[data-indicator-value-state]").first()).toBeVisible();
  await page.goto(server.origin + "/decisions" + query);
  await expect(main.locator("[data-rq-filter-value]")).toHaveCount(5);
  await main.getByRole("checkbox", { name: /全部范围/ }).check();
  await main.locator('a[href*="/decisions/"][href*="allScopes=1"]').first().click();
  await expect(main.locator("[data-review-status=submitted]")).toBeVisible();
  await expect(main.locator("[data-review-decision]")).toHaveCount(0);
  await page.goto(server.origin + "/decisions" + query);
  const scoringRef = server.scoringReview.missingEvidence.approvalSubmissionRef.reference;
  const scoringRow = main.locator(
    `tr[data-review-queue-row=${JSON.stringify(scoringRef.entityId)}]`,
  );
  await expect(scoringRow.getByRole("button", { name: /指标评分/ })).toBeVisible();
  await scoringRow.getByRole("link", { name: "详情", exact: true }).click();
  const revise = main.locator("[data-review-decision=return-for-revision] button");
  await expect(revise).toBeDisabled();
  await main.getByLabel(/理由（退回/).fill("缺少实测依据，请补充测点及时间");
  await revise.click();
  const command = page.waitForResponse((r) =>
    r.url().endsWith("/commands/risk-assessment.return-scoring"),
  );
  await page.getByRole("button", { name: "确认提交" }).click();
  expect((await command).status()).toBe(200);
  await expect(main.locator("[data-review-status=returned]")).toBeVisible();
});

test("按记录与任务的版本读取八段追溯和处置进度", async ({ page }) => {
  const main = await login(page);
  await page.goto(
    server.origin +
      "/trace/" +
      encodeURIComponent(server.identification.recordAutoId) +
      query +
      "&version=1",
  );
  await expect(main.locator("[data-trace-node]")).toHaveCount(8);
  const { entityId, versionId } = server.migrationTaskRef.reference;
  await page.goto(
    server.origin +
      "/warnings/tasks/" +
      encodeURIComponent(entityId) +
      query +
      "&version=" +
      encodeURIComponent(versionId),
  );
  await expect(main.locator("[data-response-measure-status]").first()).toBeVisible();
  await expect(main.locator('[data-response-latest-level-state="present"]').first()).toBeVisible();
});

test("操作员建议经决定队列采纳，执行和反馈按各自版本回读", async ({ page }) => {
  test.setTimeout(180_000);
  const main = await login(page, "responder");
  const { entityId, versionId } = server.migrationTaskRef.reference;
  const task =
    server.origin +
    "/warnings/tasks/" +
    encodeURIComponent(entityId) +
    query +
    "&version=" +
    encodeURIComponent(versionId);
  const field = (name: string) => main.getByRole("combobox", { name, exact: true });
  async function submit(action: string, branch: string, kind: string) {
    await main.getByRole("button", { name: action, exact: true }).click();
    const response = page.waitForResponse((r) =>
      r.url().endsWith("/commands/warning-response." + branch),
    );
    await page.getByRole("dialog").last().getByRole("button", { name: "确认提交" }).click();
    const receipt = await response;
    const body = await receipt.json();
    expect(receipt.status(), JSON.stringify(body)).toBe(200);
    expect(body.result.kind).toBe(kind);
    return body.result;
  }
  const time = () =>
    page.evaluate(() =>
      new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19),
    );
  await page.goto(task + "&tab=recommendation");
  await main.getByRole("button", { name: "建议 1", exact: true }).click();
  await main.getByLabel("提出理由").fill("现场沉降超限，请核查并调整推进速率");
  await expect(main.getByRole("button", { name: "采纳建议" })).toHaveCount(0);
  const submitted = await submit("提交建议", "submit-recommendation", "submitted");
  await page.context().clearCookies();
  await login(page);
  const ref = submitted.approvalSubmissionRef.reference;
  await page.goto(
    server.origin +
      "/decisions/" +
      encodeURIComponent(ref.entityId) +
      query +
      "&version=" +
      encodeURIComponent(ref.versionId),
  );
  const monitor = async (prefix: string) => {
    await field(prefix + "监测序列").selectOption({ label: "地表沉降监测点 · 地表沉降" });
    await field(prefix + "监测快照").selectOption(
      JSON.stringify(server.settlementMonitoringSnapshotRef),
    );
  };
  await monitor("执行前");
  await submit("采纳建议", "adopt-recommendation", "adoption");
  await expect(main.locator("[data-review-status=approved]")).toBeVisible();
  await page.goto(task + "&tab=execution");
  await field("正式建议").selectOption({ index: 1 });
  await main.getByLabel("执行发生时间").fill(await time());
  const group = main.getByRole("group", { name: "执行证据" });
  const source = group.locator("option").filter({ hasText: "C32 验收资料 A" });
  await group.locator("select").selectOption((await source.getAttribute("value"))!);
  await group.getByRole("checkbox").first().check();
  const execution = await submit("登记执行", "record-execution", "execution");
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("recordId") === execution.executionRecordRef.reference.entityId,
  );
  await field("反馈资料").selectOption(JSON.stringify(server.feedbackArtifactRef));
  await monitor("处置后");
  await field("实际评估记录").selectOption({ index: 1 });
  await main.getByLabel("反馈发生时间").fill(await time());
  const feedback = await submit("登记反馈", "record-feedback", "feedback");
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("recordId") === feedback.feedbackRef.reference.entityId &&
      url.searchParams.get("recordVersion") === feedback.feedbackRef.reference.versionId,
  );
  await page.goto(task + "&tab=calibration");
  await main.getByRole("button", { name: "偏差校准 1", exact: true }).click();
  const calibrationLink = main.getByRole("link", {
    name: "前往 F1 查看校准建议审批提交",
    exact: true,
  });
  await expect(calibrationLink).toHaveAttribute("href", /\/decisions\/[^?]+\?version=/);
  // 决定成功后中断草案请求，回到校准详情只补办草案。
  await calibrationLink.click();
  const draft = "**/commands/warning-response.calibration-governance-draft";
  await page.route(draft, (route) => route.abort(), { times: 1 });
  let approvals = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/commands/warning-response.approve-calibration")) approvals++;
  });
  const decision = await submit("批准生成草案", "approve-calibration", "decided");
  await main.getByRole("alert").getByRole("button", { name: "校准详情" }).click();
  await main.getByRole("button", { name: "创建治理草案" }).click();
  const resumed = page.waitForResponse(draft);
  await page.getByRole("dialog").last().getByRole("button", { name: "确认提交" }).click();
  const receipt = await resumed;
  expect(receipt.request().postDataJSON().payload.approvalDecisionRef).toEqual(
    decision.approvalDecisionRef,
  );
  expect((await receipt.json()).result.knowledgeRevisionRef).toBeTruthy();
  expect(approvals).toBe(1);
});

test("助手回应现有提案，返回原单元不追加业务写入", async ({ page }) => {
  const main = await login(page);
  await page.goto(server.origin + "/decisions" + query);
  await expect(main.locator("[data-rq-filter-value]")).toHaveCount(5);
  const ref = server.searchDock.commandTasks[0].taskRef.reference;
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/commands/")) writes.push(r.url());
  });
  await page.evaluate(
    (url) => {
      history.pushState({}, "", url);
      dispatchEvent(new PopStateEvent("popstate"));
    },
    "/agent/tasks/" + encodeURIComponent(ref.entityId) + query + "&taskVersion=" + ref.versionId,
  );
  const proposal = main.locator("[data-assistant-proposal-card]");
  await proposal.getByRole("button", { name: "拒绝提案" }).click();
  expect(writes).toHaveLength(0);
  const response = page.waitForResponse((r) =>
    r.url().endsWith("/commands/agent-task.confirm-command"),
  );
  await page.getByRole("dialog").getByRole("button", { name: "确认提交" }).click();
  expect((await response).status()).toBe(200);
  await expect(proposal).toHaveCount(0);
  await main.locator("[data-assistant-return]").click();
  await expect(page).toHaveURL(server.origin + "/decisions" + query);
  expect(writes).toHaveLength(1);
});

test("助手按精确任务地址进入并经确认取消排队任务", async ({ page }) => {
  const main = await login(page);
  const { entityId, versionId } = server.agentAudit.authoringTaskRef.reference;
  await page.goto(
    server.origin +
      "/agent/tasks/" +
      encodeURIComponent(entityId) +
      query +
      "&taskVersion=" +
      encodeURIComponent(versionId),
  );
  const header = main.locator("[data-assistant-header]");
  await expect(header).toContainText("排队中");
  await main.getByRole("button", { name: "取消任务" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /确认提交/ })
    .click();
  await expect(header).toContainText("已取消");
});
