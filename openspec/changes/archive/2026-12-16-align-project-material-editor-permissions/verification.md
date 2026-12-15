# 工程资料权限复核

基于 3649cd3b 及本 change 的两处 Web 改动。合成样本，待甲方复核。

- IP-01 在原始 Chrome 操作员会话对《注浆压力-01.csv》尝试改名，服务端拒绝，审计 security-0cc5dbc9-c20c-4b21-88de-ccb16b75e89b，名称、资料与元数据版本均未改变。修复后，操作员资料信息只读、保留上传，项目管理员仍可修订、移动、移除和纠错。两窗口读取同一版本，未提交管理员改动。
- IP-02 生产 Vite 构建并核对 HTTPS 入口摘要，Chromium 运行 page-migration.spec.ts 的两角色资料用例，2/2 通过。两文件 ESLint 和 Prettier 通过。服务端权限与接口不变。
- 独立验收材料见 artifacts/acceptance-2026-12-14/evidence/S03-gb-operator-metadata-denied.json、S03-gb-operator-metadata-readonly.png、S03-gb-admin-metadata-maintain.png。识别页面的并行修复单独核验，未作为本变更结论。
