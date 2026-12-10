# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: simplified-workflow-acceptance.spec.ts >> 上下文切换后的迟到响应不污染当前范围
- Location: apps/web/test/browser/simplified-workflow-acceptance.spec.ts:518:1

# Error details

```
Error: 需要两个不同的评估单元才能验证范围切换

expect(received).toBeGreaterThanOrEqual(expected)

Expected: >= 2
Received:    0
```

# Test source

```ts
  421 |   const scopeRef = scopeRefValue(server.assessStartInput.spatialScopeRef);
  422 | 
  423 |   await login(page, server.viewerLogin, withRange("/assessment", { scopeRef, mode: "start" }));
  424 |   await expect(page.locator("h1.page-title")).toHaveCount(1);
  425 |   // 只读角色：写控件要么不渲染，要么不可用；全程不产生任何领域写命令。
  426 |   const startButtons = page.getByRole("button", { name: "启动评估", exact: true });
  427 |   const startCount = await startButtons.count();
  428 |   for (let index = 0; index < startCount; index += 1) {
  429 |     await expect(startButtons.nth(index)).toBeDisabled();
  430 |   }
  431 |   expect(commands).toEqual([]);
  432 | 
  433 |   // 撤权：同一账号的读取被关闭，页面失败闭合而不是回落为空态。
  434 |   await login(page, server.viewerLogin, withProject("/warnings/tasks"));
  435 |   await expect(page.locator("h1.page-title")).toHaveCount(1);
  436 |   const removedVersion = await server.setViewerMembershipStatus("removed");
  437 |   expect(typeof removedVersion).toBe("string");
  438 |   try {
  439 |     await page.reload();
  440 |     await expect(
  441 |       page
  442 |         .locator(
  443 |           '[data-page-state="error"], [data-page-state="forbidden"], [data-page-state="unavailable"]',
  444 |         )
  445 |         .first(),
  446 |     ).toBeVisible();
  447 |     // 不披露名称、引用与数量。
  448 |     await expect(page.locator("[data-response-mainline]")).toHaveCount(0);
  449 |     await expect(page.locator("[data-response-task-ref]")).toHaveCount(0);
  450 |     await expect(page.locator('[data-response-task-page-count="true"]')).toHaveCount(0);
  451 |   } finally {
  452 |     await server.setViewerMembershipStatus("active");
  453 |   }
  454 |   expect(commands).toEqual([]);
  455 | });
  456 | 
  457 | test("识别抽屉关闭归还焦点，助手会话返回原位置，确认卡确认前零写命令", async ({ page }) => {
  458 |   test.setTimeout(300_000);
  459 |   const commands = trackCommands(page);
  460 | 
  461 |   // 识别侧正文由抽屉承载：关闭后焦点归还打开它的卡片，路径与范围不变。
  462 |   await login(page, server.operatorLogin, withProject("/identification/records"));
  463 |   const cards = page.locator('[data-risk-card="true"]');
  464 |   await expect(cards.first()).toBeVisible({ timeout: 60_000 });
  465 |   const title = cards.first().locator('[data-risk-card-field="title"]');
  466 |   const pathBefore = new URL(page.url()).pathname;
  467 |   await title.click();
  468 |   const drawer = page.locator('[data-risk-detail-drawer="open"]');
  469 |   await expect(drawer).toBeVisible();
  470 |   await expect(drawer).toHaveAttribute("data-risk-detail-drawer-return-focus", "true");
  471 |   await drawer.getByRole("button", { name: "关闭风险记录详情抽屉" }).click();
  472 |   await expect(drawer).toHaveCount(0);
  473 |   await expect(title).toBeFocused();
  474 |   expect(new URL(page.url()).pathname).toBe(pathBefore);
  475 | 
  476 |   // 助手会话：从待办进入任务详情是会话内路由，原位置保持为进入前的业务位置。
  477 |   await login(page, server.operatorLogin, withProject("/overview", { tab: "todo" }));
  478 |   const commandItem = page.locator('[data-todo-item-source="commands"]').first();
  479 |   await expect(commandItem).toBeVisible({ timeout: 60_000 });
  480 |   const origin = new URL(page.url());
  481 |   const originTarget = `${origin.pathname}${origin.search}`;
  482 |   await commandItem.locator("a").first().click();
  483 |   const session = page.locator('[data-assistant-session="true"]');
  484 |   await expect(session).toBeVisible();
  485 |   const back = page.locator('[data-assistant-return="true"]');
  486 |   await expect(back).toBeVisible();
  487 |   await back.click();
  488 |   await expect
  489 |     .poll(() => {
  490 |       const current = new URL(page.url());
  491 |       return `${current.pathname}${current.search}`;
  492 |     })
  493 |     .toBe(originTarget);
  494 | 
  495 |   // 确认卡：只绑定当前提案版本；打开确认与取消都不产生任何领域写命令。
  496 |   const waiting = server.searchDock.commandTasks[0];
  497 |   const detailPath = `/agent/tasks/${encodeURIComponent(
  498 |     waiting.taskRef.reference.entityId,
  499 |   )}?taskVersion=${encodeURIComponent(waiting.taskRef.reference.versionId)}`;
  500 |   await login(page, server.operatorLogin, withProject(detailPath));
  501 |   const card = page.locator('[data-assistant-proposal-card="true"]');
  502 |   await expect(card).toBeVisible({ timeout: 60_000 });
  503 |   await expect(card).toHaveAttribute(
  504 |     "data-assistant-proposal-version",
  505 |     waiting.proposalRef.reference.versionId,
  506 |   );
  507 |   const confirmTrigger = card.locator('[data-assistant-decision="confirmed"] button').first();
  508 |   await expect(confirmTrigger).toBeVisible();
  509 |   await confirmTrigger.click();
  510 |   const dialog = page.locator("dialog[aria-modal='true']");
  511 |   await expect(dialog).toBeVisible();
  512 |   expect(commands).toEqual([]);
  513 |   await dialog.getByRole("button", { name: "取消", exact: true }).click();
  514 |   await expect(dialog).toHaveCount(0);
  515 |   expect(commands).toEqual([]);
  516 | });
  517 | 
  518 | test("上下文切换后的迟到响应不污染当前范围", async ({ page }) => {
  519 |   test.setTimeout(300_000);
  520 |   const refs = await readUnitRefs(page);
> 521 |   expect(refs.length, "需要两个不同的评估单元才能验证范围切换").toBeGreaterThanOrEqual(2);
      |                                              ^ Error: 需要两个不同的评估单元才能验证范围切换
  522 |   const [fromRef, toRef] = refs;
  523 |   const fromEntityId = fromRef.split("@")[0];
  524 |   const toEntityId = toRef.split("@")[0];
  525 | 
  526 |   await login(page, server.operatorLogin, withRange("/assessment", { scopeRef: fromRef }));
  527 |   await expect(page.locator('[data-scope-ribbon="true"]')).toBeVisible();
  528 | 
  529 |   // 旧范围的在途读取挂起；新范围的读取照常返回。
  530 |   let held = 0;
  531 |   let release;
  532 |   const gate = new Promise((resolve) => {
  533 |     release = resolve;
  534 |   });
  535 |   await page.route("**/queries/risk-assessment.read", async (route) => {
  536 |     if (held === 0 && pendingCatalogScopeId(route.request()) === fromEntityId) {
  537 |       held += 1;
  538 |       await gate;
  539 |     }
  540 |     try {
  541 |       await route.fallback();
  542 |     } catch {
  543 |       // 请求已随范围切换中止：迟到响应没有到达页面，同样不得写回。
  544 |     }
  545 |   });
  546 | 
  547 |   // 触发一次旧范围读取：切换风险来源即按同一范围重读。
  548 |   await page.getByRole("button", { name: "外部风险事件", exact: true }).click();
  549 |   await expect.poll(() => held).toBe(1);
  550 | 
  551 |   const toRead = page.waitForResponse(
  552 |     (response) => pendingCatalogScopeId(response.request()) === toEntityId,
  553 |     { timeout: 60_000 },
  554 |   );
  555 |   await switchScope(page, toRef);
  556 |   const toBody = await (await toRead).json();
  557 |   const expected = new Set(
  558 |     toBody.result.items.flatMap((item) =>
  559 |       (item.spatialScopeRefs ?? []).map(
  560 |         (ref) => `${ref.reference.entityId}@${ref.reference.versionId}`,
  561 |       ),
  562 |     ),
  563 |   );
  564 | 
  565 |   // 释放旧范围的迟到响应：当前范围的内容不得被它改写。
  566 |   release();
  567 |   await page.waitForTimeout(1_000);
  568 |   const rendered = await page
  569 |     .locator("[data-scope-ref]")
  570 |     .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-scope-ref")));
  571 |   for (const ref of rendered) {
  572 |     expect(expected.has(ref), `迟到响应不得写回旧范围 ${ref}`).toBe(true);
  573 |   }
  574 |   expect(new URL(page.url()).searchParams.get("scopeRef")).toBe(toRef);
  575 |   await page.unroute("**/queries/risk-assessment.read");
  576 | });
  577 | 
  578 | test("简化操作流承载页面的全部请求都落在部署 origin 内", async ({ page }) => {
  579 |   test.setTimeout(300_000);
  580 |   const foreign = trackForeignRequests(page);
  581 |   for (const path of [
  582 |     "/scope",
  583 |     "/assessment",
  584 |     "/identification/records",
  585 |     "/warnings/tasks",
  586 |     "/overview",
  587 |   ]) {
  588 |     await login(page, server.operatorLogin, withProject(path));
  589 |     await expect(page.locator("#main-content")).toBeVisible();
  590 |   }
  591 |   expect(foreign).toEqual([]);
  592 | });
  593 | 
```