# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: simplified-workflow-acceptance.spec.ts >> 新旧并列两侧各自冻结版本，重评预填只作候选且未确认零写命令
- Location: apps/web/test/browser/simplified-workflow-acceptance.spec.ts:299:1

# Error details

```
Error: expect(locator).toHaveCount(expected) failed

Locator:  locator('[data-observation-compare="true"]').locator('[data-compare-body="assessment"]')
Expected: 1
Received: 0
Timeout:  15000ms

Call log:
  - Expect "toHaveCount" locator('[data-observation-compare="true"]').locator('[data-compare-body="assessment"]') with timeout 15000ms
  - waiting for locator('[data-observation-compare="true"]').locator('[data-compare-body="assessment"]')
    33 × locator resolved to 0 elements
       - unexpected value "0"

```

# Test source

```ts
  218 |   await expect.poll(() => selects.nth(1).inputValue()).toBe(unitOption);
  219 | 
  220 |   // 单元页的「设为当前范围」仍是页面级写入口：经统一上下文动作写入，路径不变。
  221 |   const units = page.locator('[data-unit-list="true"] li[data-unit-scope]');
  222 |   await expect(units.first()).toBeVisible({ timeout: 60_000 });
  223 |   const unitId = await units.first().getAttribute("data-unit-scope");
  224 |   await units.first().locator('[data-unit-action="set-current-scope"]').click();
  225 |   await expect.poll(() => new URL(page.url()).searchParams.get("scopeRef")).not.toBeNull();
  226 |   const after = new URL(page.url());
  227 |   expect(after.pathname).toBe(before.pathname);
  228 |   const scopeRef = after.searchParams.get("scopeRef");
  229 |   expect(scopeRef?.split("@")[0]).toBe(unitId);
  230 |   expect(after.searchParams.has("processNode")).toBe(false);
  231 | 
  232 |   // 范围深链必须恢复同一范围三元组：范围条按自己的选项值表达同一引用。
  233 |   const nodeId = await page
  234 |     .locator("[data-process-model-node]")
  235 |     .first()
  236 |     .getAttribute("data-process-model-node");
  237 |   expect(nodeId, "工序模型必须给出可定位的节点标识").not.toBeNull();
  238 |   await login(
  239 |     page,
  240 |     server.operatorLogin,
  241 |     withRange("/assessment", { scopeRef, processNode: nodeId }),
  242 |   );
  243 |   const ribbonAfter = page.locator('[data-scope-ribbon="true"]');
  244 |   await expect(ribbonAfter).toBeVisible();
  245 |   await expect
  246 |     .poll(() => ribbonAfter.locator("select").nth(1).inputValue())
  247 |     .toBe(toRibbonValue(scopeRef));
  248 |   await expect.poll(() => ribbonAfter.locator("select").nth(2).inputValue()).toBe(nodeId);
  249 | 
  250 |   // 范围写入与深链恢复都不产生任何领域写命令。
  251 |   expect(commands).toEqual([]);
  252 | });
  253 | 
  254 | test("评估缺项只呈现读面给出的准备缺项种类，并列与批次按读面有界续读", async ({ page }) => {
  255 |   test.setTimeout(180_000);
  256 |   const scopeRef = scopeRefValue(server.assessStartInput.spatialScopeRef);
  257 |   const entryRead = page.waitForResponse(
  258 |     (response) => isAssessmentRead(response.request(), "entry-context"),
  259 |     { timeout: 60_000 },
  260 |   );
  261 |   await login(page, server.operatorLogin, withRange("/assessment", { scopeRef }));
  262 |   const entryBody = await (await entryRead).json();
  263 |   const kinds = entryBody.result.preparationMissingKinds ?? [];
  264 | 
  265 |   const notice = page.locator('[data-missing-items="true"]');
  266 |   if (kinds.length === 0) {
  267 |     // 没有缺项就不渲染该区：不补造种类，也不留占位。
  268 |     await expect(notice).toHaveCount(0);
  269 |   } else {
  270 |     await expect(notice).toHaveAttribute("data-missing-items-state", "ready");
  271 |     const rendered = await page
  272 |       .locator("[data-missing-item]")
  273 |       .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-missing-item")));
  274 |     expect([...rendered].sort()).toEqual([...kinds].sort());
  275 |   }
  276 | 
  277 |   // 并列区：有界扫描未命中时只给「继续查找」，读尽才断言范围内没有。
  278 |   const compare = page.locator('[data-observation-compare="true"]');
  279 |   await expect(compare).toHaveCount(1);
  280 |   const unresolved = await compare.locator("[data-compare-unresolved]").count();
  281 |   await expect(compare.locator("[data-compare-continue]")).toHaveCount(unresolved);
  282 | 
  283 |   // 批次区按游标换页，只替换当前页：首屏没有游标时「返回首屏」不可用。
  284 |   const batches = page.locator('[data-assessment-batches="true"]');
  285 |   await expect(batches).toHaveCount(1);
  286 |   const paging = batches.locator('[data-batch-paging="true"]');
  287 |   if ((await paging.count()) === 1) {
  288 |     await expect(paging.locator("button").nth(0)).toBeDisabled();
  289 |     const nextPage = paging.locator("button").nth(1);
  290 |     if (await nextPage.isEnabled()) {
  291 |       await nextPage.click();
  292 |       await expect(batches).toHaveCount(1);
  293 |       await expect(paging.locator("button").nth(0)).toBeEnabled();
  294 |     }
  295 |   }
  296 |   await expectSettled(page);
  297 | });
  298 | 
  299 | test("新旧并列两侧各自冻结版本，重评预填只作候选且未确认零写命令", async ({ page }) => {
  300 |   test.setTimeout(180_000);
  301 |   const commands = trackCommands(page);
  302 |   const scopeRef = scopeRefValue(server.assessStartInput.spatialScopeRef);
  303 |   await login(page, server.operatorLogin, withRange("/assessment", { scopeRef }));
  304 | 
  305 |   const compare = page.locator('[data-observation-compare="true"]');
  306 |   await expect(compare).toHaveCount(1);
  307 |   const compareState = await compare.getAttribute("data-observation-compare-state");
  308 |   if (compareState === "ready") {
  309 |     // 两侧各自带自己的刻度：结论侧按矩阵、预警侧按预警等级，不合成单一严重度。
  310 |     await expect(compare.locator('[data-compare-side="assessment"]')).toHaveAttribute(
  311 |       "data-compare-scale",
  312 |       "matrix",
  313 |     );
  314 |     await expect(compare.locator('[data-compare-side="warning"]')).toHaveAttribute(
  315 |       "data-compare-scale",
  316 |       "warning",
  317 |     );
> 318 |     await expect(compare.locator('[data-compare-body="assessment"]')).toHaveCount(1);
      |                                                                       ^ Error: expect(locator).toHaveCount(expected) failed
  319 |     await expect(compare.locator('[data-compare-body="warning"]')).toHaveCount(1);
  320 |   } else {
  321 |     // 未命中时如实缺席或给出继续查找，不借用另一侧的版本。
  322 |     const unresolved = await compare.locator("[data-compare-unresolved]").count();
  323 |     await expect(compare.locator("[data-compare-continue]")).toHaveCount(unresolved);
  324 |   }
  325 | 
  326 |   // 重评入口：预填只作候选，改写入口模式即清掉前驱；未确认不产生任何写命令。
  327 |   await login(
  328 |     page,
  329 |     server.operatorLogin,
  330 |     withRange("/assessment", { scopeRef, mode: "start", entryMode: "reassess" }),
  331 |   );
  332 |   const entryGroup = page.getByRole("group", { name: "入口模式" });
  333 |   await expect(entryGroup).toBeVisible();
  334 |   const predecessor = page.getByLabel("前驱评估记录");
  335 |   await expect(predecessor).toHaveCount(1);
  336 |   if ((await predecessor.locator("option").count()) > 1) {
  337 |     await expect.poll(() => new URL(page.url()).searchParams.get("previous")).not.toBeNull();
  338 |     await entryGroup.getByRole("button", { name: "初评", exact: true }).click();
  339 |     await expect.poll(() => new URL(page.url()).searchParams.has("previous")).toBe(false);
  340 |   }
  341 |   expect(commands).toEqual([]);
  342 | });
  343 | 
  344 | test("处置任务按精确风险输入聚合，待办四来源独立失败", async ({ page }) => {
  345 |   test.setTimeout(240_000);
  346 |   await login(page, server.operatorLogin, withProject("/warnings/tasks"));
  347 |   await expect(page.locator("h1.page-title")).toHaveCount(1);
  348 | 
  349 |   const mainlineKeys = await page
  350 |     .locator("[data-response-mainline]")
  351 |     .evaluateAll((nodes) =>
  352 |       nodes.map(
  353 |         (node) =>
  354 |           `${node.getAttribute("data-response-mainline-kind")}@${node.getAttribute(
  355 |             "data-response-mainline-risk",
  356 |           )}@${node.getAttribute("data-response-mainline-version")}`,
  357 |       ),
  358 |     );
  359 |   // 同一风险输入不得拆成多条主线。
  360 |   expect(new Set(mainlineKeys).size).toBe(mainlineKeys.length);
  361 |   if (mainlineKeys.length > 0) {
  362 |     await page
  363 |       .locator("[data-response-mainline]")
  364 |       .first()
  365 |       .locator('[data-response-mainline-select="true"]')
  366 |       .click();
  367 |     const panel = page.locator('[data-response-mainline-section="true"]');
  368 |     await expect(panel).toBeVisible();
  369 |     for (const block of ["tasks", "warnings", "level"]) {
  370 |       await expect(panel.locator(`[data-response-mainline-block="${block}"]`)).toBeVisible();
  371 |     }
  372 |     // 措施状态与最新风险等级是两个独立字段，不合成单一状态。
  373 |     await expect(
  374 |       panel.locator('[data-response-mainline-task-measure="true"]').first(),
  375 |     ).toBeVisible();
  376 |     await expect(panel.locator("[data-response-mainline-level-state]")).toHaveCount(1);
  377 |   }
  378 | 
  379 |   // 待办四来源：注入单一来源失败，其余来源的真实状态不被掩盖。
  380 |   await login(page, server.operatorLogin, withProject("/overview", { tab: "todo" }));
  381 |   const readStates = () =>
  382 |     page
  383 |       .locator("[data-todo-source]")
  384 |       .evaluateAll((nodes) =>
  385 |         Object.fromEntries(
  386 |           nodes.map((node) => [
  387 |             node.getAttribute("data-todo-source"),
  388 |             node.getAttribute("data-todo-state"),
  389 |           ]),
  390 |         ),
  391 |       );
  392 |   const settled = async () =>
  393 |     Object.values(await readStates()).every((state) => state !== "loading");
  394 |   await expect.poll(settled).toBe(true);
  395 |   const before = await readStates();
  396 |   expect(Object.keys(before).sort()).toEqual([
  397 |     "commands",
  398 |     "recommendations",
  399 |     "reviews",
  400 |     "warnings",
  401 |   ]);
  402 |   expect(before.reviews).toBe("ready");
  403 | 
  404 |   await server.setTodoReviewFailure(true);
  405 |   try {
  406 |     await page.reload();
  407 |     await expect.poll(async () => (await readStates()).reviews).toBe("unavailable");
  408 |     await expect.poll(settled).toBe(true);
  409 |     const after = await readStates();
  410 |     for (const source of ["warnings", "commands", "recommendations"]) {
  411 |       expect(after[source], `${source} 不应被其它来源的失败掩盖`).toBe(before[source]);
  412 |     }
  413 |   } finally {
  414 |     await server.setTodoReviewFailure(false);
  415 |   }
  416 | });
  417 | 
  418 | test("只读角色不产生写命令，撤权后失败闭合且不披露名称与数量", async ({ page }) => {
```