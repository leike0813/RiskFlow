/**
 * 合成样本、待甲方复核：独立发布配置，只关闭监测触发、保留默认风险接受阈值。
 *
 * 本场景只开单条风险等级预警，真实链路为：三项校验通过 → 人工采纳（含真实预测运行）
 * → UI 登记执行 → UI 登记反馈 → 回读精确偏差与校准建议 → C07 真实批准 → UI 创建未发布草案。
 */
import { expect, test } from "@playwright/test";
import { startBusinessBrowserServer } from "./business-server.mjs";

let server;
test.beforeAll(async () => {
  server = await startBusinessBrowserServer({ riskLevelOnly: true });
}, 600_000);
test.afterAll(async () => {
  await server?.close();
});

/** 工程参数放首位：页面按 URL 自省工程上下文，深链的精确 version 只能跟在后面。 */
const withProject = (path, extraParams = {}) => {
  const [base, existing = ""] = path.split("?");
  const params = new URLSearchParams({ project: server.projectId });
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

/**
 * 登录闸门的稳定定位。
 *
 * `getByLabel("登录名")` 在账号与权限页会命中「新建账号」表单里的同名字段——运维面登录后
 * 页面上仍有一个登录名输入，闸门判定就永远不成立。按登录表单独有的字段名定位。
 */
const loginGate = (page) => page.locator('input[name="loginName"]');

/** 会话仍有效时直接落在目标页，只有 401 才出现登录表单。 */
const openWithLogin = async (page, path) => {
  const target = `${server.origin}${path}`;
  await page.goto(target);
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
      await loginGate(page).fill(server.operatorLogin);
      await page.getByLabel("密码").fill(server.accountPassword);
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
};

const closeConfirmationDialog = async (page) => {
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    if (!(await dialog.isVisible().catch(() => false))) return;
    const cancel = dialog.getByRole("button", { name: "取消", exact: true });
    if (!(await cancel.isEnabled({ timeout: 1_000 }).catch(() => false))) return;
    await cancel.click({ timeout: 2_000 });
    await expect(dialog).toHaveCount(0);
  }).toPass({ timeout: 30_000 });
  await expect(dialog).toHaveCount(0);
};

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
  const started = await call(
    "workflow.start-run",
    { ...server.assessStartInput, entryMode: "assess" },
    true,
  );
  expect(started.status, JSON.stringify(started.body)).toBe(200);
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
    if (read.body.kind === "succeeded") {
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
  const recommendationRef = (await relations("recommendation"))[0];
  expect(recommendationRef).toBeTruthy();
  const recommendation = await call("warning-response.read", {
    operation: "recommendation-read",
    responseRecommendationRef: recommendationRef,
  });
  expect(recommendation.body.result.validationResults).toHaveLength(3);
  expect(recommendation.body.result.validationResults.every((check) => check.pass)).toBe(true);
  const adopted = await call(
    "warning-response.adopt-recommendation",
    {
      responseRecommendationRef: recommendationRef,
      decision: "adopted",
      reasonCode: "level-only-verification",
      preActionMonitoringSnapshotRef: server.settlementMonitoringSnapshotRef,
    },
    true,
  );
  expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
  expect(adopted.body.result.kind).toBe("adoption");
  expect(adopted.body.result.forecastRunRef).toBeTruthy();
  expect((await relations("forecast")).length).toBeGreaterThan(0);
  expect(await relations("execution")).toEqual([]);

  // ---- 经真实 UI 登记执行：建议引用取页面按任务读回的权威关系，证据取真实资料段 ----
  await openWithLogin(
    page,
    withProject("/response/executions/register", {
      task: warning.taskRef.reference.entityId,
      taskVersion: warning.taskRef.reference.versionId,
    }),
  );
  await page
    .getByRole("combobox", { name: "正式建议", exact: true })
    .selectOption(JSON.stringify(recommendationRef));
  await page.getByLabel("执行发生时间").fill(await localDateTimeNow(page));
  await expect(page.getByRole("button", { name: "登记执行", exact: true })).toBeDisabled();
  await selectExecutionEvidence(page);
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
  await closeConfirmationDialog(page);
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

  // ---- 校准旧地址：入口定位到任务后 replace 到规范承载地址，正文由统一工作区提供 ----
  await openWithLogin(
    page,
    withProject(
      `/response/calibrations/${encodeURIComponent(calibrationSuggestionRef.reference.entityId)}`,
      {
        version: calibrationSuggestionRef.reference.versionId,
      },
    ),
  );
  await expect(page.locator("h1.page-title")).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toBe(taskWorkspacePath);
  const workspace = new URL(page.url());
  // 规范地址的工程参数由页面自行收口；这里保留地址以便刷新后重新进入同一选择。
  const workspaceAddress = `${workspace.pathname}${workspace.search}`;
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
  const queue = await call("review-audit.queue-read", {
    reviewType: "calibration-suggestion",
    status: "pending",
    pageSize: 50,
  });
  expect(queue.status, JSON.stringify(queue.body)).toBe(200);
  const reviewTask = queue.body.result.items.find(
    (item) =>
      item.reviewTaskRef.targetRef.reference.entityId ===
      calibrationSuggestionRef.reference.entityId,
  );
  expect(reviewTask).toBeTruthy();
  const approved = await call(
    "review-audit.decide-review",
    {
      reviewTaskRef: reviewTask.reviewTaskRef,
      targetRef: reviewTask.reviewTaskRef.targetRef,
      decision: { reviewType: "calibration-suggestion", kind: "approve-draft-creation" },
      reasonCode: "level-only-calibration",
    },
    true,
  );
  expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  const reviewDecisionRef = approved.body.result.reviewDecisionRef;
  // 刷新动作授权：replace 后的地址不带工程参数，按规范地址重新进入同一选择。
  await openWithLogin(page, withProject(workspaceAddress));
  await expect(page.locator("h1.page-title")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(taskWorkspacePath);
  await page
    .getByRole("combobox", { name: "已有整体决定", exact: true })
    .selectOption(JSON.stringify(reviewDecisionRef));
  await page.getByRole("button", { name: "创建治理草案", exact: true }).click();
  const draftResponse = page
    .waitForResponse((response) =>
      response.url().includes("/commands/warning-response.calibration-governance-draft"),
    )
    .then(async (response) => ({ status: response.status(), body: await response.json() }));
  await page.getByRole("dialog").getByRole("button", { name: "确认提交", exact: true }).click();
  const { status: draftStatus, body: draftBody } = await draftResponse;
  expect(draftStatus, JSON.stringify(draftBody)).toBe(200);
  expect(draftBody.result.knowledgeRevisionRef).toBeTruthy();
  await closeConfirmationDialog(page);
  await revealReference(page, draftBody.result.knowledgeRevisionRef.reference.entityId);
  const reread = await call("warning-response.read", {
    operation: "calibration-read",
    calibrationSuggestionRef,
  });
  expect(reread.body.result.status).toBe("approved-for-draft");
  expect(reread.body.result.knowledgeRevisionRef).toEqual(draftBody.result.knowledgeRevisionRef);
});
