/**
 * A 轮诊断补充 3：
 * 1. 已有会话刷新后，范围条「本次工序」选项是否恢复（判定缺陷影响面）。
 * 2. 并列区两侧为空时，评估记录与预警目录读面的真实返回（判定是数据缺失还是读不到）。
 * 不属于产品代码。合成数据标注：合成样本，待甲方复核。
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

let capture = [];
page.on("response", async (response) => {
  const url = response.url();
  if (!url.includes("/queries/")) return;
  let operation = null;
  try {
    operation = response.request().postDataJSON()?.payload?.operation ?? null;
  } catch {
    operation = null;
  }
  let body = null;
  try {
    body = await response.text();
  } catch {
    body = null;
  }
  capture.push({
    branch: url.split("/queries/")[1] ?? url,
    operation,
    status: response.status(),
    body: body === null ? null : body.slice(0, 2500),
  });
});

const login = async (targetPath) => {
  await page.goto(server.origin + targetPath);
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
  await page.waitForTimeout(5_000);
};

const readProcessOptions = async () => {
  const ribbon = page.locator('[data-scope-ribbon="true"]');
  return ribbon
    .locator("select")
    .nth(2)
    .locator("option")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("value")));
};

const report = {};

// 1. 登录切换路径下的选项
await login('/scope?project=' + server.projectId);
report.afterLoginTransition = await readProcessOptions();

// 2. 已有会话整页刷新后的选项
await page.reload();
await page.waitForTimeout(6_000);
report.afterReloadWithSession = await readProcessOptions();

// 3. 并列区两侧读面
const scopeRef =
  server.assessStartInput.spatialScopeRef.reference.entityId +
  "@" +
  server.assessStartInput.spatialScopeRef.reference.versionId;
capture = [];
await page.goto(
  server.origin + '/assessment?project=' + server.projectId + '&scopeRef=' + encodeURIComponent(scopeRef),
);
await page.waitForTimeout(8_000);
report.compareReads = capture.filter((entry) =>
  entry.branch.includes("risk-assessment.read") || entry.branch.includes("warning-response.read"),
);

await browser.close();
await server.close();

console.log(JSON.stringify(report, null, 2));
