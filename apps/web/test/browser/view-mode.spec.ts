import { expect, test, type Page } from "@playwright/test";
import { startBusinessBrowserServer, unitParams } from "./business-server.mjs";

let server: Awaited<ReturnType<typeof startBusinessBrowserServer>>;

test.beforeAll(async () => {
  server = await startBusinessBrowserServer({ pageMigration: true, dashboardAcceptance: true });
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
  if (page.url() === "about:blank")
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
  await expect(modeButton(page, "full")).toHaveAttribute("aria-pressed", "true");
  await page.goto(`${server.origin}/scope/context?project=${server.projectId}`);
  const field = page.getByLabel("工程名称", { exact: true });
  await field.fill("仅本次编辑的工程名称");
  const url = page.url();
  await modeButton(page, "simple").click();
  await expect(field).toHaveValue("仅本次编辑的工程名称");
  expect(page.url()).toBe(url);
  await page.reload();
  await expect(modeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("a[data-user-role='administrator']")).toHaveCount(0);
});

test("系统管理员默认完整、账号隔离、登出重登保留手动选择", async ({ page }) => {
  await login(page, true);
  await expect(modeButton(page, "full")).toHaveAttribute("aria-pressed", "true");
  await modeButton(page, "simple").click();
  await page.locator(".app-user-menu > summary").click();
  await page.getByRole("button", { name: "登出", exact: true }).click();
  await login(page);
  await expect(modeButton(page, "full")).toHaveAttribute("aria-pressed", "true");
  await page.locator(".app-user-menu > summary").click();
  await page.getByRole("button", { name: "登出", exact: true }).click();
  await login(page, true);
  await expect(modeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("a[data-user-role='administrator']")).toHaveCount(1);
  await page.locator(".app-user-menu > summary").click();
  await page.locator("a[data-user-role=administrator]").click();
  await expect(page).toHaveURL((url) => url.pathname === "/ops");
});

test("存储读取失败仍可手动切换", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error("unavailable");
    };
    Storage.prototype.setItem = () => {
      throw new Error("unavailable");
    };
  });
  await login(page);
  await expect(modeButton(page, "full")).toHaveAttribute("aria-pressed", "true");
  await modeButton(page, "simple").click();
  await expect(modeButton(page, "simple")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(modeButton(page, "full")).toHaveAttribute("aria-pressed", "true");
});

test("生产页面双模式对照与桌面窗口可用性", async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);
  const paths = [
    "/overview",
    "/projects/documents",
    "/projects/documents?tab=monitoring",
    "/scope/context",
    "/scope",
    "/projects/members",
    "/identification",
    "/decisions",
    "/assessment",
    "/assessment/quality",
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
    for (const [key, value] of Object.entries(unitParams(server)))
      target.searchParams.set(key, value);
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
    const closeDock = page.getByRole("button", { name: "收起工程助手", exact: true });
    if (await closeDock.isVisible()) await closeDock.click();
    const dock = await page
      .getByRole("button", { name: "打开工程助手", exact: true })
      .boundingBox();
    const user = await page.locator(".app-user-menu > summary").boundingBox();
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
