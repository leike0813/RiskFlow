# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: simplified-workflow-acceptance.spec.ts >> 范围条提供既有读面的真实选项，选择写回地址栏、路径不变、深链可恢复
- Location: apps/web/test/browser/simplified-workflow-acceptance.spec.ts:165:1

# Error details

```
Error: expect(received).toBeGreaterThan(expected)

Expected: > 0
Received:   0

Call Log:
- Timeout 15000ms exceeded while waiting on the predicate
```

# Test source

```ts
  101 |   await expect(page.locator('[data-page-state="loading"]')).toHaveCount(0);
  102 | };
  103 | 
  104 | /**
  105 |  * 登录闸门按登录表自己的字段名定位：会话仍有效时直接落在目标页，只有 401 才出现表单。
  106 |  */
  107 | const login = async (page, loginName, targetPath, password = server.accountPassword) => {
  108 |   const target = `${server.origin}${targetPath}`;
  109 |   await page.goto(target);
  110 |   const needsLogin = await loginGate(page)
  111 |     .waitFor({ state: "visible", timeout: 30_000 })
  112 |     .then(
  113 |       () => true,
  114 |       () => false,
  115 |     );
  116 |   if (needsLogin) {
  117 |     for (let attempt = 0; attempt < 2 && (await loginGate(page).count()) > 0; attempt += 1) {
  118 |       await loginGate(page).fill(loginName);
  119 |       await page.getByLabel("密码").fill(password);
  120 |       await page.getByRole("button", { name: "登录", exact: true }).click();
  121 |       if (attempt === 0) {
  122 |         await Promise.race([
  123 |           loginGate(page).waitFor({ state: "detached", timeout: 10_000 }),
  124 |           page.waitForTimeout(10_000),
  125 |         ]);
  126 |       }
  127 |     }
  128 |   }
  129 |   await expect(loginGate(page)).toHaveCount(0, { timeout: 60_000 });
  130 |   const expectedPath = new URL(target).pathname;
  131 |   const settled = (path) => path === expectedPath || (expectedPath === "/" && path === "/overview");
  132 |   if (!settled(new URL(page.url()).pathname)) await page.goto(target);
  133 |   expect(settled(new URL(page.url()).pathname)).toBe(true);
  134 | };
  135 | 
  136 | /** 范围切换按真实地址栏表达：宿主从 URL 恢复范围三元组，路径不变。 */
  137 | const switchScope = async (page, scopeRef) => {
  138 |   await page.evaluate((next) => {
  139 |     const target = new URL(window.location.href);
  140 |     target.searchParams.set("scopeRef", next);
  141 |     target.searchParams.delete("processNode");
  142 |     window.history.pushState({}, "", target);
  143 |     window.dispatchEvent(new PopStateEvent("popstate"));
  144 |   }, scopeRef);
  145 | };
  146 | 
  147 | /** 单元页给出的评估单元精确引用：取自维护入口的成套深链参数。 */
  148 | const readUnitRefs = async (page) => {
  149 |   await login(page, server.operatorLogin, withProject("/scope"));
  150 |   const links = page.locator('[data-unit-list="true"] [data-unit-action="maintain"]');
  151 |   await expect(links.first()).toBeVisible({ timeout: 60_000 });
  152 |   const refs = await links.evaluateAll((nodes) =>
  153 |     nodes
  154 |       .map((node) => {
  155 |         const url = new URL(node.getAttribute("href") ?? "", window.location.origin);
  156 |         const scope = url.searchParams.get("scope");
  157 |         const version = url.searchParams.get("scopeVersion");
  158 |         return scope !== null && version !== null ? `${scope}@${version}` : null;
  159 |       })
  160 |       .filter((value) => value !== null),
  161 |   );
  162 |   return [...new Set(refs)];
  163 | };
  164 | 
  165 | test("范围条提供既有读面的真实选项，选择写回地址栏、路径不变、深链可恢复", async ({ page }) => {
  166 |   test.setTimeout(180_000);
  167 |   const commands = trackCommands(page);
  168 |   await login(page, server.operatorLogin, withProject("/scope"));
  169 | 
  170 |   // 简洁模式是业务账号的默认呈现；范围条常驻且只有三项范围选择。
  171 |   await expect(page.locator(".app-shell")).toHaveAttribute("data-view-mode", "simple");
  172 |   const ribbon = page.locator('[data-scope-ribbon="true"]');
  173 |   await expect(ribbon).toBeVisible();
  174 |   const selects = ribbon.locator("select");
  175 |   await expect(selects).toHaveCount(3);
  176 |   await expect.poll(() => selects.nth(0).inputValue()).toBe(server.projectId);
  177 |   expect(await selects.nth(1).inputValue()).toBe("");
  178 |   expect(await selects.nth(2).inputValue()).toBe("");
  179 | 
  180 |   // 选项值按范围条自己的表达给出（评估单元为「实体:版本」），地址栏按 context.ts 的
  181 |   // 「实体@版本」表达：两者是同一份精确引用，只是分隔符不同。
  182 |   const optionValues = async (index) =>
  183 |     selects
  184 |       .nth(index)
  185 |       .locator("option")
  186 |       .evaluateAll((options) =>
  187 |         options.map((option) => option.getAttribute("value") ?? "").filter((value) => value !== ""),
  188 |       );
  189 |   const toUrlScopeRef = (optionValue) => {
  190 |     const separator = optionValue.lastIndexOf(":");
  191 |     return `${optionValue.slice(0, separator)}@${optionValue.slice(separator + 1)}`;
  192 |   };
  193 |   const toRibbonValue = (scopeRef) => {
  194 |     const separator = scopeRef.lastIndexOf("@");
  195 |     return `${scopeRef.slice(0, separator)}:${scopeRef.slice(separator + 1)}`;
  196 |   };
  197 | 
  198 |   // 接线后两个范围选择器提供既有读面返回的真实选项：评估单元取工程上下文读，
  199 |   // 本次工序取当前发布集合的工序模型节点；未选择时仍为空值。
  200 |   await expect.poll(async () => (await optionValues(1)).length).toBeGreaterThan(0);
> 201 |   await expect.poll(async () => (await optionValues(2)).length).toBeGreaterThan(0);
      |                                                                 ^ Error: expect(received).toBeGreaterThan(expected)
  202 |   const [unitOption] = await optionValues(1);
  203 |   const [nodeOption] = await optionValues(2);
  204 | 
  205 |   // 经范围条选择本次工序：写回地址栏、路径不变。
  206 |   const before = new URL(page.url());
  207 |   await selects.nth(2).selectOption(nodeOption);
  208 |   await expect.poll(() => new URL(page.url()).searchParams.get("processNode")).toBe(nodeOption);
  209 |   expect(new URL(page.url()).pathname).toBe(before.pathname);
  210 | 
  211 |   // 经范围条选择评估单元：写回地址栏、路径不变，换单元即清掉本次工序。
  212 |   await selects.nth(1).selectOption(unitOption);
  213 |   await expect
  214 |     .poll(() => new URL(page.url()).searchParams.get("scopeRef"))
  215 |     .toBe(toUrlScopeRef(unitOption));
  216 |   expect(new URL(page.url()).pathname).toBe(before.pathname);
  217 |   expect(new URL(page.url()).searchParams.has("processNode")).toBe(false);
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
```