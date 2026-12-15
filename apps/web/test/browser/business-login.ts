import { expect, type Page } from "@playwright/test";

export async function loginBusinessPage(
  page: Page,
  loginName: string,
  path: string,
  server: { origin: string; accountPassword: string; responderLogin: string },
) {
  const target = new URL(path, server.origin);
  await page.goto(target.href);
  const gate = page.locator('input[name="loginName"]');
  const full = page.getByRole("button", { name: "完整视图", exact: true });
  const shell = page.locator('[data-scope-ribbon="true"]');
  await gate.or(shell).first().waitFor({ state: "attached", timeout: 30000 });
  if (await gate.isVisible()) {
    await gate.fill(loginName);
    await page.getByLabel("密码").fill(server.accountPassword);
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await expect(gate).toHaveCount(0, { timeout: 60000 });
  }
  const route = () => new URL(page.url()).pathname;
  const settled = () =>
    route() === target.pathname || (target.pathname === "/" && route() === "/overview");
  if (!settled()) await page.goto(target.href);
  expect(settled()).toBe(true);
  await expect(shell).toHaveCount(1);
  if (loginName === server.responderLogin) {
    await expect(full).toHaveCount(0);
  } else {
    await expect(full).toBeVisible();
    if ((await full.getAttribute("aria-pressed")) !== "true") await full.click();
    await expect(full).toHaveAttribute("aria-pressed", "true");
  }
}
