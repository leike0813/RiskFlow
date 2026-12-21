/**
 * 合成样本、待甲方复核：独立发布配置，只关闭监测触发、保留默认风险接受阈值。
 *
 * 本场景只开单条风险等级预警，真实链路为：三项校验通过 → 人工采纳（含真实预测运行）
 * → UI 登记执行 → UI 登记反馈 → 回读精确偏差与校准建议 → C07 真实批准 → UI 创建未发布草案。
 */
import { selectExecutionEvidence, adoptRecommendation } from "./business-assessment";
import { expect, test } from "@playwright/test";
import { loginBusinessPage } from "./business-login";
import { startBusinessBrowserServer, unitParams } from "./business-server.mjs";

let server;
test.beforeAll(async () => {
  server = await startBusinessBrowserServer({ riskLevelOnly: true, pageMigration: true });
}, 600_000);
test.afterAll(async () => {
  await server?.close();
});

/** 工程参数放首位：页面按 URL 自省工程上下文，深链的精确 version 只能跟在后面。 */
const withProject = (path, extraParams = {}) => {
  const [base, existing = ""] = path.split("?");
  const params = new URLSearchParams(unitParams(server));
  for (const [key, value] of new URLSearchParams(existing)) params.set(key, value);
  for (const [key, value] of Object.entries(extraParams)) params.set(key, value);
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

const openWithLogin = (page, path) => loginBusinessPage(page, server.operatorLogin, path, server);

const expectConfirmationClosed = (page) =>
  expect(page.locator('dialog[aria-labelledby="confirmation-title"]')).toHaveCount(0, {
    timeout: 30_000,
  });

const localDateTimeNow = (page) =>
  page.evaluate(() => {
    const now = new Date();
    const input = document.createElement("input");
    input.type = "datetime-local";
    input.step = "0.001";
    input.value = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 23);
    return input.value;
  });

const revealReference = async (page, id) => {
  const details = page.locator("main details.technical-details").filter({ hasText: id }).first();
  await expect(details).toHaveCount(1);
  if (!(await details.evaluate((element) => element.hasAttribute("open"))))
    await details.locator("summary").click();
  await expect(details).toContainText(id);
};

const selectFeedbackArtifact = (page) =>
  page
    .getByRole("combobox", { name: "反馈资料", exact: true })
    .selectOption(JSON.stringify(server.feedbackArtifactRef));

test("单独风险等级预警经三项约束采纳后，经 UI 完成执行/反馈并批准出未发布校准草案", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await openWithLogin(page, withProject("/warnings"));
  await expect(page.locator("h1.page-title")).toHaveText("预警中心");
  const call = async (branch, payload, command = false) => {
    const id = `level-only:${crypto.randomUUID()}`;
    return await page.evaluate(
      async ({ projectId, branch, payload, command, id }) => {
        const response = await fetch(
          `/api/v1/projects/${projectId}/${command ? "commands" : "queries"}/${branch}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              schemaVersion: "1",
              payload,
              requestedSpatialScopeRefs: [],
              requestedSourceVersionRefs: [],
              ...(command
                ? { commandId: id, idempotencyKey: id, issuedAt: new Date().toISOString() }
                : { queryId: id, requestedAt: new Date().toISOString() }),
            }),
          },
        );
        return { status: response.status, body: await response.json() };
      },
      { projectId: server.projectId, branch, payload, command, id },
    );
  };
  const catalog = await call("warning-response.read", {
    operation: "warning-catalog",
    pageSize: 50,
  });
  expect(catalog.status).toBe(200);
  let warning;
  for (const item of catalog.body.result.items) {
    const read = await call("warning-response.read", {
      operation: "warning-read",
      warningRecordRef: item.warningRecordRef,
    });
    if (
      read.body.kind === "succeeded" &&
      read.body.result.taskRef.reference.entityId === server.migrationTaskRef.reference.entityId
    ) {
      warning = read.body.result;
      break;
    }
  }
  expect(warning).toBeTruthy();
  const taskWorkspacePath = `/warnings/tasks/${encodeURIComponent(warning.taskRef.reference.entityId)}`;
  const task = await call("warning-response.read", {
    operation: "task-read",
    warningResponseTaskRef: warning.taskRef,
  });
  expect(task.body.kind, JSON.stringify(task.body)).toBe("succeeded");
  // 关系按类单独有界读取：任务正文不再内联七类关系。
  const relations = async (relationKind) => {
    const read = await call("warning-response.read", {
      operation: "task-relations",
      warningResponseTaskRef: warning.taskRef,
      relationKind,
    });
    expect(read.body.kind, JSON.stringify(read.body)).toBe("succeeded");
    return read.body.result.relations.refs;
  };
  const triggers = [];
  for (const warningRecordRef of await relations("warning")) {
    const read = await call("warning-response.read", {
      operation: "warning-read",
      warningRecordRef,
    });
    expect(read.body.kind).toBe("succeeded");
    triggers.push(read.body.result.warningRecord.triggerType);
  }
  expect(triggers).toEqual(["风险等级超过风险可接受阈值"]);
  const acknowledged = await call(
    "warning-response.acknowledge",
    {
      warningRecordRef: warning.warningRecordRef,
      warningResponseTaskRef: warning.taskRef,
    },
    true,
  );
  expect(acknowledged.body.kind, JSON.stringify(acknowledged.body)).toBe("succeeded");
  const recommendationRef = (await relations("recommendation"))[0];
  expect(recommendationRef).toBeTruthy();
  const recommendation = await call("warning-response.read", {
    operation: "recommendation-read",
    responseRecommendationRef: recommendationRef,
  });
  expect(recommendation.body.result.validationResults).toHaveLength(3);
  expect(recommendation.body.result.validationResults.every((check) => check.pass)).toBe(true);
  const adopted = await adoptRecommendation(page, server, recommendationRef);
  expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
  expect(adopted.body.result.kind).toBe("adoption");
  expect(adopted.body.result.forecastRunRef).toBeTruthy();
  expect((await relations("forecast")).length).toBeGreaterThan(0);
  expect(await relations("execution")).toEqual([]);

  // ---- 经真实 UI 登记执行：建议引用取页面按任务读回的权威关系，证据取真实资料段 ----
  await openWithLogin(
    page,
    withProject(taskWorkspacePath, {
      version: warning.taskRef.reference.versionId,
      tab: "execution",
    }),
  );
  await page
    .getByRole("combobox", { name: "正式建议", exact: true })
    .selectOption(JSON.stringify(recommendationRef));
  await page.getByLabel("执行发生时间").fill(await localDateTimeNow(page));
  await expect(page.getByRole("button", { name: "登记执行", exact: true })).toBeDisabled();
  await selectExecutionEvidence(page, server);
  await page.getByRole("button", { name: "登记执行", exact: true }).click();
  const executionResponse = page
    .waitForResponse((response) =>
      response.url().endsWith("/commands/warning-response.record-execution"),
    )
    .then(async (response) => ({ status: response.status(), body: await response.json() }));
  await page.getByRole("dialog").getByRole("button", { name: "确认提交", exact: true }).click();
  const execution = await executionResponse;
  expect(execution.status, JSON.stringify(execution.body)).toBe(200);
  const executionRef = execution.body.result.executionRecordRef;
  await expectConfirmationClosed(page);
  // 登记成功写回规范地址：执行记录按 recordId/recordVersion 精确选定，version 是任务版本。
  await expect.poll(() => new URL(page.url()).searchParams.get("tab")).toBe("execution");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("recordVersion"))
    .toBe(executionRef.reference.versionId);

  // ---- 经真实 UI 登记反馈：执行/工件/快照/实际评估记录全部是精确引用 ----
  await selectFeedbackArtifact(page);
  await page
    .getByRole("combobox", { name: "处置后监测序列", exact: true })
    .selectOption({ label: "地表沉降监测点 · 地表沉降" });
  await page
    .getByRole("combobox", { name: "处置后监测快照", exact: true })
    .selectOption(JSON.stringify(server.settlementMonitoringSnapshotRef));
  await page
    .getByRole("combobox", { name: "实际评估记录", exact: true })
    .selectOption(JSON.stringify(warning.assessmentRecordRef));
  await expect(page.getByRole("button", { name: "登记反馈", exact: true })).toBeDisabled();
  await page.getByLabel("反馈发生时间").fill(await localDateTimeNow(page));
  await page.getByRole("button", { name: "登记反馈", exact: true }).click();
  const feedbackResponse = page
    .waitForResponse((response) =>
      response.url().endsWith("/commands/warning-response.record-feedback"),
    )
    .then(async (response) => ({ status: response.status(), body: await response.json() }));
  await page.getByRole("dialog").getByRole("button", { name: "确认提交", exact: true }).click();
  const feedback = await feedbackResponse;
  expect(feedback.status, JSON.stringify(feedback.body)).toBe(200);
  const feedbackRef = feedback.body.result.feedbackRef;
  // 反馈有任务归属：登记后落在规范地址的反馈页签，标题与正文都由统一工作区提供。
  await expect(page.locator("h1.page-title")).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toBe(taskWorkspacePath);
  await expect.poll(() => new URL(page.url()).searchParams.get("tab")).toBe("feedback");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("recordId"))
    .toBe(feedbackRef.reference.entityId);
  await revealReference(page, server.feedbackArtifactRef.reference.entityId);

  // UI 登记的执行与反馈落在同一条处置任务上：关系读回真实成立，不靠页面文案判断。
  expect((await relations("execution")).map((ref) => ref.reference.entityId)).toContain(
    executionRef.reference.entityId,
  );
  expect((await relations("feedback")).map((ref) => ref.reference.entityId)).toContain(
    feedbackRef.reference.entityId,
  );

  // ---- 回读精确偏差：越限由同一偏差事实驱动出校准建议 ----
  const feedbackRead = await call("warning-response.read", {
    operation: "feedback-read",
    feedbackRef,
  });
  expect(feedbackRead.status, JSON.stringify(feedbackRead.body)).toBe(200);
  const feedbackResult = feedbackRead.body.result;
  const deviation = feedbackResult.deviation;
  expect(deviation, JSON.stringify(feedbackRead.body)).toBeTruthy();
  expect(deviation.thresholdExceeded, JSON.stringify(deviation)).toBe(true);
  expect(Number.isFinite(Number(deviation.deviationValue))).toBe(true);
  expect(deviation.direction).toBeTruthy();
  // 公共偏差记录与校准引用是独立治理来源：只有读到成功时才按精确引用断言。
  const governance = feedbackResult.governance;
  expect(governance.kind, JSON.stringify(feedbackRead.body)).toBe("succeeded");
  expect(governance.deviationRecordRef, JSON.stringify(feedbackRead.body)).toBeTruthy();
  const calibrationSuggestionRef = governance.calibrationRefs[0];
  expect(calibrationSuggestionRef, JSON.stringify(feedbackRead.body)).toBeTruthy();

  // 任务与校准建议各自使用冻结版本。
  await openWithLogin(
    page,
    withProject(taskWorkspacePath, {
      version: warning.taskRef.reference.versionId,
      tab: "calibration",
      recordKind: "calibration-suggestion",
      recordId: calibrationSuggestionRef.reference.entityId,
      recordVersion: calibrationSuggestionRef.reference.versionId,
    }),
  );
  await expect(page.locator("h1.page-title")).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toBe(taskWorkspacePath);
  const workspace = new URL(page.url());
  // 规范地址的工程参数由页面自行收口；这里保留地址以便刷新后重新进入同一选择。
  expect(workspace.searchParams.get("tab")).toBe("calibration");
  expect(workspace.searchParams.get("recordKind")).toBe("calibration-suggestion");
  expect(workspace.searchParams.get("recordId")).toBe(calibrationSuggestionRef.reference.entityId);
  expect(workspace.searchParams.get("recordVersion")).toBe(
    calibrationSuggestionRef.reference.versionId,
  );
  // 任务版本由定位结果给出：任务事实每变一次就换版本，不在这里钉成预警时刻的版本。
  expect(workspace.searchParams.get("version")).toBeTruthy();
  const calibrationRead = await call("warning-response.read", {
    operation: "calibration-read",
    calibrationSuggestionRef,
  });
  expect(calibrationRead.status, JSON.stringify(calibrationRead.body)).toBe(200);
  const calibrationView = calibrationRead.body.result;
  expect(calibrationView.deviationRecordRef.reference.entityId).toBe(
    governance.deviationRecordRef.reference.entityId,
  );
  expect(
    calibrationView.operations.some(
      (entry) => entry.operation?.kind === "replace-risk-acceptance-threshold" && entry.valid,
    ),
  ).toBe(true);
  expect(calibrationView.knowledgeRevisionRef, "未批准前不得存在已发布知识修订").toBeUndefined();

  // ---- 真实 C07 批准后用 UI 以精确决定创建未发布草案 ----
  await page.getByRole("link", { name: /校准建议审批提交/ }).click();
  await page.locator("[data-review-decision=approve-draft-creation] button").click();
  const approval = page.waitForResponse((response) =>
    response.url().endsWith("/commands/warning-response.approve-calibration"),
  );
  const draftResponse = page
    .waitForResponse((response) =>
      response.url().endsWith("/commands/warning-response.calibration-governance-draft"),
    )
    .then(async (response) => ({ status: response.status(), body: await response.json() }));
  await page.getByRole("dialog").getByRole("button", { name: "确认提交", exact: true }).click();
  const approved = await (await approval).json();
  expect(approved.result.approvalDecisionRef.kind).toBe("approval-decision");
  const { status: draftStatus, body: draftBody } = await draftResponse;
  expect(draftStatus, JSON.stringify(draftBody)).toBe(200);
  expect(draftBody.result.knowledgeRevisionRef).toBeTruthy();
  await expectConfirmationClosed(page);
  await page.goto(workspace.href);
  await revealReference(page, draftBody.result.knowledgeRevisionRef.reference.entityId);
  const reread = await call("warning-response.read", {
    operation: "calibration-read",
    calibrationSuggestionRef,
  });
  expect(reread.body.result.status).toBe("approved-for-draft");
  expect(reread.body.result.knowledgeRevisionRef).toEqual(draftBody.result.knowledgeRevisionRef);
});
