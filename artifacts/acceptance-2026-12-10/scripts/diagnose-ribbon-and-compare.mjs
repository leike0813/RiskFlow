/* global URLSearchParams */
/**
 * A 轮失败用例根因诊断（不属于产品代码，仅用于本轮实机验收）。
 *
 * 诊断两件事：
 * 1. 范围条「本次工序」选项为空：抓 knowledge-modeling.governance-read 的真实请求与响应。
 * 2. 新旧并列区状态 ready 但两侧正文缺席：抓评估页并列区的真实 DOM 与相关读面响应。
 *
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

const queries = [];
page.on("response", async (response) => {
  const url = response.url();
  if (!url.includes("/queries/")) return;
  let payload;
  try {
    payload = response.request().postDataJSON()?.payload ?? null;
  } catch {
    payload = null;
  }
  let body;
  try {
    body = await response.text();
  } catch {
    body = null;
  }
  queries.push({
    branch: url.split("/queries/")[1] ?? url,
    operation: payload?.operation ?? null,
    status: response.status(),
    body: body === null ? null : body.slice(0, 1500),
  });
});

const login = async (targetPath, loginName = server.operatorLogin) => {
  const target = server.origin + targetPath;
  await page.goto(target);
  const gate = page.locator('input[name="loginName"]');
  const needsLogin = await gate
    .waitFor({ state: "visible", timeout: 30_000 })
    .then(
      () => true,
      () => false,
    );
  if (needsLogin) {
    await gate.fill(loginName);
    await page.getByLabel("密码").fill(server.accountPassword);
    await page.getByRole("button", { name: "登录", exact: true }).click();
  }
  await page.waitForTimeout(3_000);
};

const withProject = (path, params = {}) =>
  path + "?" + new URLSearchParams({ project: server.projectId, ...params }).toString();

const report = {};

// ---- 1. 范围条选项 ----
await login(withProject("/scope"));
await page.waitForTimeout(6_000);
const ribbon = page.locator('[data-scope-ribbon="true"]');
report.ribbon = {
  selectCount: await ribbon.locator("select").count(),
  options: await ribbon
    .locator("select")
    .evaluateAll((nodes) =>
      nodes.map((node) => ({
        value: node.value,
        options: [...node.options].map((option) => ({
          value: option.value,
          label: option.textContent,
        })),
      })),
    ),
  unitListCount: await page.locator('[data-unit-list="true"] li[data-unit-scope]').count(),
  unitActions: await page
    .locator('[data-unit-list="true"] li[data-unit-scope]')
    .evaluateAll((nodes) =>
      nodes.map((node) => ({
        scope: node.getAttribute("data-unit-scope"),
        maintainHref: node.querySelector('[data-unit-action="maintain"]')?.getAttribute("href") ?? null,
      })),
    ),
  processModelNodesOnPage: await page.locator("[data-process-model-node]").count(),
};

// ---- 2. 并列区 ----
const scopeRef =
  server.assessStartInput.spatialScopeRef.reference.entityId +
  "@" +
  server.assessStartInput.spatialScopeRef.reference.versionId;
queries.length = 0;
await login(withProject("/assessment", { scopeRef }));
await page.waitForTimeout(6_000);
const compare = page.locator('[data-observation-compare="true"]');
report.compare = {
  count: await compare.count(),
  state: await compare.first().getAttribute("data-observation-compare-state").catch(() => null),
  sides: await compare
    .locator("[data-compare-side]")
    .evaluateAll((nodes) =>
      nodes.map((node) => ({
        side: node.getAttribute("data-compare-side"),
        scale: node.getAttribute("data-compare-scale"),
        text: (node.textContent ?? "").trim().slice(0, 400),
        bodyCount: node.querySelectorAll("[data-compare-body]").length,
        unresolved: node.querySelectorAll("[data-compare-unresolved]").length,
        continueCount: node.querySelectorAll("[data-compare-continue]").length,
      })),
    )
    .catch(() => []),
  bodyCount: await compare.locator("[data-compare-body]").count().catch(() => -1),
  html: (await compare.first().innerHTML().catch(() => "")).slice(0, 3000),
};

report.queries = queries;

await browser.close();
await server.close();

console.log(JSON.stringify(report, null, 2));
