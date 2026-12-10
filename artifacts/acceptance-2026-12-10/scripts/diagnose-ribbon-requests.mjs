/**
 * A 轮诊断补充：范围条「本次工序」读面是否发出、是否被中止（不属于产品代码）。
 * 合成数据标注：合成样本，待甲方复核。
 */
import { chromium } from "@playwright/test";

import { startBusinessBrowserServer } from "../../../apps/web/test/browser/business-server.mjs";

const server = await startBusinessBrowserServer({
  dashboardAcceptance: true,
  searchDockAcceptance: true,
});

const browser = await chromium.launch();
const context = await browser.newContext({ ignoreHTTPSErrors: true });
const page = await context.newPage();

const events = [];
const describe = (request) => {
  const url = request.url();
  if (!url.includes("/queries/")) return null;
  let payload = null;
  try {
    payload = request.postDataJSON()?.payload ?? null;
  } catch {
    payload = null;
  }
  return {
    branch: url.split("/queries/")[1] ?? url,
    operation: payload?.operation ?? null,
  };
};

page.on("request", (request) => {
  const info = describe(request);
  if (info !== null) events.push({ at: "request", ...info });
});
page.on("requestfinished", (request) => {
  const info = describe(request);
  if (info !== null) events.push({ at: "finished", ...info });
});
page.on("requestfailed", (request) => {
  const info = describe(request);
  if (info !== null)
    events.push({ at: "failed", ...info, error: request.failure()?.errorText ?? null });
});

const consoleErrors = [];
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text().slice(0, 300));
});
page.on("pageerror", (error) => consoleErrors.push("pageerror: " + String(error).slice(0, 300)));

const target = server.origin + '/scope?project=' + server.projectId;
await page.goto(target);
const gate = page.locator('input[name="loginName"]');
const needsLogin = await gate
  .waitFor({ state: "visible", timeout: 30_000 })
  .then(
    () => true,
    () => false,
  );
if (needsLogin) {
  await gate.fill(server.operatorLogin);
  await page.getByLabel("密码").fill(server.accountPassword);
  await page.getByRole("button", { name: "登录", exact: true }).click();
}
await page.waitForTimeout(12_000);

const ribbon = page.locator('[data-scope-ribbon="true"]');
const processOptions = await ribbon
  .locator("select")
  .nth(2)
  .locator("option")
  .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("value")));

await browser.close();
await server.close();

console.log(
  JSON.stringify(
    {
      processOptions,
      governanceEvents: events.filter((event) => event.branch.includes("governance-read")),
      allQueryCount: events.filter((event) => event.at === "request").length,
      consoleErrors,
    },
    null,
    2,
  ),
);
