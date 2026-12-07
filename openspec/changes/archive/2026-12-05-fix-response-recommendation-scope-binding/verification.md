# 实机复验

2026-12-05，北京时间。五项实施及验证任务完成。

- 区段绑定的两个回归用例在修复前分别拒绝候选集和现场正文，修复后两个测试文件的 72 项测试通过。
- 任务工件写入的两个回归用例覆盖现有候选集正文可读和不可读。最终运行 `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs scripts/deployment/response-model-step.test.mjs packages/adapters/test/deployment/policies-readers.test.ts`，共 186 项通过。
- 适配器使用 `NODE_OPTIONS=--max-old-space-size=12288 pnpm exec tsc -b packages/adapters --pretty false` 编译通过。变更文件通过 Prettier、OpenSpec 严格校验和 `git diff --check`。
- 局域网原 N06 处置任务完成一次真实模型调用，产生候选 `recommendation-candidate-9bae00d24040a3b1c8919d0f5448da52@1`。动作意图、模型输入及增量的父工件是已登记候选集正文，验证结果见实例 `evidence/37-N11-agent-artifact-lineage.json`。
- 三套正式校验分别入库。资源齐备组现场可执行，资源不足和禁忌组得到各自的拒绝理由。三组均因现行配置的触发一致性和规范条件进入待复核，未形成正式建议。

原始证据见广白 v3 实例 `evidence/37-N11三套现场条件实机验收.md`、`evidence/37-N11-three-site-validation-audit.json`、`evidence/37-N11-review-frozen-evidence.json` 和 `evidence/37-N11-review-page.json`。该端到端验收使用原工作区和实例本地编译，不提交代码。
