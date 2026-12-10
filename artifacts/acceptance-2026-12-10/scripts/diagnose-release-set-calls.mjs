/**
 * A 轮诊断补充 2：两次 current-release-set 的完整 URL、状态与成员列表（不属于产品代码）。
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

const governance = [];
page.on("response", async (response) => {
  const url = response.url();
  if (!url.includes("governance-read")) return;
  let operation = null;
  try {
    operation = response.request().postDataJSON()?.payload?.operation ?? null;
  } catch {
    operation = null;
  }
  let members = null;
  let kind = null;
  let text = null;
  try {
    text = await response.text();
    const parsed = JSON.parse(text);
    kind = parsed?.result?.kind ?? parsed?.kind ?? null;
    if (Array.isArray(parsed?.result?.releases)) {
      members = parsed.result.releases.map((item) => item.definitionType);
    }
  } catch {
    members = null;
  }
  governance.push({
    url,
    operation,
    status: response.status(),
    kind,
    members,
    bodyHead: text === null ? null : text.slice(0, 300),
  });
});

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

console.log(JSON.stringify({ processOptions, governance }, null, 2));
