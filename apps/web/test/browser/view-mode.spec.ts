import { expect, test, type Page } from "@playwright/test";
import { startBusinessBrowserServer } from "./business-server.mjs";

let server: Awaited<ReturnType<typeof startBusinessBrowserServer>>;

test.beforeAll(async () => {
  server = await startBusinessBrowserServer({ dashboardAcceptance: true });
}, 600_000);
test.afterAll(async () => {
  await server?.close();
});
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(20_000);
});

const modeButton = (page: Page, mode: "simple" | "full") =>
  page.getByRole("button", { name: mode === "simple" ? "简洁视图" : "完整视图", exact: true });

async function login(page: Page, administrator = false) {
  await page.goto(`${server.origin}/overview?project=${server.projectId}`);
  await page
    .locator('input[name="loginName"]')
    .fill(administrator ? server.administratorLogin : server.operatorLogin);
  await page
    .getByLabel("密码", { exact: true })
    .fill(administrator ? server.administratorPassword : server.accountPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.locator(".app-shell")).toBeVisible();
}

test("账号默认、持久化、输入和深链在切换后保持", async ({ page }) => {
  await login(page);
  await expect(modeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");
  // 简洁视图默认展开停靠区并选中首个获权页签，不再强制关闭。
  await expect(page.locator(".right-dock")).toHaveAttribute("data-panel", "agent");
  await expect(page.locator("body")).toHaveCSS("font-size", "14px");
  await page.goto(`${server.origin}/projects/spatial-scopes?project=${server.projectId}`);
  const field = page.getByLabel("工程名称", { exact: true });
  await field.fill("仅本次编辑的工程名称");
  const url = page.url();
  await field.evaluate((node) => {
    node.dataset.modeStateProbe = "preserved";
  });
  await modeButton(page, "full").click();
  await expect(field).toHaveValue("仅本次编辑的工程名称");
  await expect(field).toHaveAttribute("data-mode-state-probe", "preserved");
  expect(page.url()).toBe(url);
  await expect(page.locator("body")).toHaveCSS("font-size", "13px");
  await page.reload();
  await expect(modeButton(page, "full")).toHaveAttribute("aria-pressed", "true");
  await modeButton(page, "simple").click();
  await page.goto(`${server.origin}/identification/records?project=${server.projectId}`);
  await expect(page.getByRole("columnheader", { name: "综合置信度" })).toHaveCount(0);
  await page.getByRole("button", { name: "显示完整列" }).click();
  await expect(page.getByRole("columnheader", { name: "综合置信度" })).toBeVisible();
  await page.getByRole("button", { name: "更多筛选", exact: false }).click();
  await page.getByLabel("按验收方式筛选").selectOption("review");
  await modeButton(page, "full").click();
  await modeButton(page, "simple").click();
  await expect(page.getByLabel("按验收方式筛选")).toHaveValue("review");
  await page.getByRole("button", { name: "清除", exact: true }).click();
  await expect(page.getByLabel("按验收方式筛选")).toHaveValue("");
  await page.goto(`${server.origin}/overview?project=${server.projectId}&tab=runs`);
  await expect(page.locator("#overview-runs")).toBeVisible();
  const chartToggle = page.getByRole("button", { name: "监测曲线", exact: false });
  const canvas = page.locator(".ov-trend canvas").first();
  await expect(canvas).toHaveCount(0);
  await chartToggle.click();
  await expect(canvas).toBeVisible();
  await canvas.evaluate((node) => {
    node.dataset.modeStateProbe = "chart";
  });
  await chartToggle.click();
  await expect(canvas).toBeHidden();
  await chartToggle.click();
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute("data-mode-state-probe", "chart");
  await modeButton(page, "full").click();
  const identity = await page.request.get(`${server.origin}/api/v1/administration`);
  expect(identity.ok()).toBeTruthy();
  expect(JSON.stringify(await identity.json())).toContain('"isSystemAdministrator":false');
  await expect(page.locator("[data-administrator-route]")).toHaveCount(0);
  await page.getByRole("button", { name: "打开停靠区", exact: true }).click();
  const dock = page.locator("#dock-panel");
  await dock.evaluate((node) => {
    node.dataset.modeStateProbe = "dock";
  });
  await modeButton(page, "simple").click();
  await expect(dock).toBeHidden();
  await page.getByRole("button", { name: "打开停靠区", exact: true }).click();
  await expect(dock).toBeVisible();
  await expect(dock).toHaveAttribute("data-mode-state-probe", "dock");
  await page.getByRole("tab", { name: "助手工作", exact: true }).click();
  await expect(page.locator(".agent-dock-body")).toBeVisible();
  await modeButton(page, "full").click();
  await modeButton(page, "simple").click();
  await expect(page.locator(".agent-dock-body")).toHaveCount(0);
});

test("系统管理员默认完整、账号隔离、登出重登保留手动选择", async ({ page }) => {
  await login(page, true);
  await expect(modeButton(page, "full")).toHaveAttribute("aria-pressed", "true");
  await modeButton(page, "simple").click();
  await page.locator(".app-user-menu > summary").click();
  await page.getByRole("button", { name: "登出", exact: true }).click();
  await login(page);
  await expect(modeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");
  await modeButton(page, "full").click();
  await page.locator(".app-user-menu > summary").click();
  await page.getByRole("button", { name: "登出", exact: true }).click();
  await login(page, true);
  await expect(modeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-administrator-route]")).toHaveCount(5);
});

test("存储及身份读取失败仍可手动切换", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error("unavailable");
    };
    Storage.prototype.setItem = () => {
      throw new Error("unavailable");
    };
  });
  await page.route("**/api/v1/administration", (route) => route.abort());
  await login(page);
  await expect(modeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");
  await modeButton(page, "full").click();
  await expect(modeButton(page, "full")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(modeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");
});

test("简洁视图的评估必填、折叠输入、取消和真实提交", async ({ page }) => {
  await login(page);
  const params = new URLSearchParams({
    project: server.projectId,
    mode: "start",
    assessmentSources: JSON.stringify({
      projectId: server.projectId,
      revisionId: null,
      refs: server.assessmentSourceVersionRefs,
    }),
  });
  await page.goto(`${server.origin}/assessment?${params}`);
  const trigger = page.getByRole("button", { name: "启动评估", exact: true });
  await expect(trigger).toHaveCount(0);
  const input = server.assessStartInput;
  await page
    .getByLabel("空间范围", { exact: true })
    .selectOption(input.spatialScopeRef.reference.entityId);
  await expect(trigger).toBeDisabled();
  for (const ref of [input.applicabilityMetadataSnapshotRef.reference, input.riskInput.reference]) {
    const detail = page
      .locator("main details.technical-details")
      .filter({ hasText: `${ref.entityId} · ${ref.versionId}` })
      .first();
    await detail.locator("xpath=..").getByRole("button").first().click();
  }
  await expect(trigger).toBeEnabled();
  await page.getByRole("button", { name: "可选监测输入", exact: false }).click();
  await page.getByRole("button", { name: "选择监测输入", exact: true }).click();
  for (const [index, ref] of input.monitoringSnapshotRefs.entries()) {
    await page
      .getByRole("button", {
        name: index === 0 ? "地表沉降监测点 · 地表沉降" : "泥水压力监测点 · 泥水压力",
        exact: true,
      })
      .click();
    await page
      .locator(`[data-monitoring-snapshot="${ref.reference.entityId}"]`)
      .getByRole("button")
      .first()
      .click();
  }
  await modeButton(page, "full").click();
  await modeButton(page, "simple").click();
  await expect(trigger).toBeEnabled();
  await page.getByRole("button", { name: "工程与空间范围", exact: false }).click();
  await expect(page.getByLabel("空间范围", { exact: true })).toHaveValue(
    input.spatialScopeRef.reference.entityId,
  );
  const commands: { payload: Record<string, unknown> }[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/commands/workflow.start-run"))
      commands.push(request.postDataJSON());
  });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "取消", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(commands).toHaveLength(0);
  await trigger.click();
  await dialog.getByRole("button", { name: "确认提交", exact: true }).click();
  await page.waitForURL(/assessment\/runs\/[^?]+\?.*version=/, { timeout: 60_000 });
  expect(commands).toHaveLength(1);
  expect(commands[0]?.payload.riskInput).toEqual(input.riskInput);
  expect(commands[0]?.payload.spatialScopeRef).toEqual(input.spatialScopeRef);
  expect(commands[0]?.payload.monitoringSnapshotRefs).toEqual(input.monitoringSnapshotRefs);
  await expect(page.locator("h1.page-title")).toHaveText("评估运行");
});

test("生产页面双模式对照与桌面窗口可用性", async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);
  const paths = [
    "/overview",
    "/projects",
    "/projects/documents",
    "/projects/monitoring",
    "/projects/spatial-scopes",
    "/projects/members",
    "/identification",
    "/identification/records",
    "/identification/process-model",
    "/assessment",
    "/assessment/records",
    "/assessment/matrix",
    "/warnings",
    "/warnings/tasks",
    "/knowledge",
    "/knowledge/mechanisms",
    "/knowledge/rules",
    "/knowledge/indicators",
    "/knowledge/measures",
    "/knowledge/matrix",
    "/knowledge/standards",
    "/knowledge/cases",
    "/review-audit/audit",
    "/report/export",
    "/agent",
    `/identification/runs/${encodeURIComponent(server.identification.completedRunId)}?version=${server.identification.completedRunVersionId}`,
    `/identification/records/${encodeURIComponent(server.identification.recordAutoId)}?version=1`,
  ];
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [index, path] of paths.entries()) {
    const target = new URL(path, server.origin);
    target.searchParams.set("project", server.projectId);
    await page.goto(target.href);
    await expect(page.locator("main h1")).toHaveCount(1);
    await expect(page.locator("main h1")).toBeVisible();
    for (const mode of ["simple", "full"] as const) {
      await modeButton(page, mode).click();
      await expect(page.locator(".app-shell")).toHaveAttribute("data-view-mode", mode);
      await expect(page.locator("main h1")).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: testInfo.outputPath(`${index}-${mode}.png`) });
    }
  }
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({
      width,
      height: width === 1280 ? 720 : width === 1440 ? 900 : 1080,
    });
    await page.goto(`${server.origin}/overview?project=${server.projectId}`);
    await modeButton(page, "simple").click();
    await expect(page.locator(".app-user-menu > summary")).toBeInViewport();
    const user = await page.locator(".app-user-menu > summary").boundingBox();
    const dock = await page.getByRole("button", { name: "打开停靠区", exact: true }).boundingBox();
    expect(user).not.toBeNull();
    expect(dock).not.toBeNull();
    expect(user!.x + user!.width).toBeLessThanOrEqual(dock!.x);
    await expect(modeButton(page, "full")).toBeInViewport();
    await modeButton(page, "full").focus();
    await page.keyboard.press("Enter");
    await expect(modeButton(page, "full")).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  expect(errors).toEqual([]);
});
