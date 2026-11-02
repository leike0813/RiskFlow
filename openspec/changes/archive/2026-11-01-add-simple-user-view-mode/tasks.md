## 1. 共享视图

- [x] 1.1 IP-01：账号模式、顶栏切换、受控停靠；pnpm exec vitest run apps/web/test/view-mode.test.tsx apps/web/test/ssr-shells.test.tsx。
- [x] 1.2 IP-02：共享密度、AntD/图表、状态保留展开与次要列；pnpm exec vitest run apps/web/test/design-system.test.tsx apps/web/test/view-mode.test.tsx。

## 2. 业务呈现

- [x] 2.1 IP-03：总览、工程治理、识别、评估处置及辅助页面按D-04接线；pnpm typecheck；pnpm test:browser apps/web/test/browser/view-mode.spec.ts。

## 3. 验证

- [x] 3.1 IP-04：双模式真实浏览器、输入/权限/版本保留、全站及缩放证据与相关流程回归；pnpm build；pnpm exec eslint apps/web/src apps/web/test；openspec validate add-simple-user-view-mode --strict --no-interactive；记录全部已执行与未执行命令。业务套件初跑106/111通过，三项定向补验通过；两项在原始基线复现的失败详见verification.md，不宣称全套通过。
