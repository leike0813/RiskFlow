# 维护本文档

返回 [文档总目录](README.md)。

本页规定 `docs/` 的维护方式。它只约束文档，不修改仓库检查配置，也不引入站点、依赖或 CI。

## 1. 归属与事实源

`docs/` 只放面向读者的使用与工程说明，不复制全量字段、路由表、配置值或历史报告。事实源按职责分工：

| 内容 | 事实源 |
| --- | --- |
| 领域术语 | [CONTEXT.md](../CONTEXT.md) |
| 能力、接口与领域契约 | [OpenSpec 主规格](../openspec/specs/)与[变更归档](../openspec/changes/archive/) |
| 当前实现与入口 | 生产代码；文档只描述已核实的入口 |
| 正式启停、备份、恢复与切换步骤 | [运维手册](../deployment/OPERATIONS.md) |
| 当前与历史功能验收 | [功能验收手册](../deployment/ACCEPTANCE.md) |
| 带日期的验收结论 | 归档 change 的 `verification.md` 及其证据 |
| 阶段性成果 | [阶段成果快照](../artifacts/README.md)，仅代表当时批次 |
| 交付物范围 | [AGENTS.md 交付物对齐](../AGENTS.md) |

代码、规格与既有文档不一致时，在文档中如实写明现状与差异，不借文档任务修改产品，也不把差异静默写成一致。

## 2. 新增或修改页面

- 使用 UTF-8 Markdown 与中文标题，文件路径使用英文 kebab-case，按读者分组放在 `docs/` 下。
- 新页面必须登记到 `docs/README.md` 的对应阅读路径；不交付空页、占位章节或"待补"链接。
- 每个内容页都要返回总目录，并链接相关的下一篇。现有固定链：
  - 业务：`getting-started` → `engineering-data` → `knowledge-configuration` → `risk-workflow` → `review-traceability`。
  - 开发：`development/setup` → `architecture` → `interfaces` → `testing`。
  - 运维与交付：`operations/deployment` → `operations/maintenance` → `delivery/acceptance`。
- 页面标题与总目录中的链接文字保持一致，读者从入口和页面都能判断自己在哪里。
- 不新增文档框架、站点生成器、搜索组件、永久检查脚本或 CI 任务。

## 3. 链接规范

- 文件之间使用内联相对链接，指向文件本身；不带 `#` 锚点，不带行号，避免标题或行号漂移。
- UI 路由、HTTP 端点、环境变量写成行内代码；站外地址只使用 `https://`。
- 只链接已存在或本次同时交付的文件；移动或删除页面后，更新全部引用。
- 不写私有实例地址、主机名、端口组合或真实 `.env` 内容；秘密只描述受限文件入口。

## 4. 内容与证据

- 结论必须带日期与适用范围。合成样本标注"合成样本，待甲方复核"；配置校验不能写成场景或性能通过。
- 历史失败、历史快照和历史服务状态保持原样，不因新结论改写；新结论另起带日期的记录。
- 不把历史模型、实例、版本或环境当作当前部署承诺；本地 LLM 型号须另行批准。
- 不复制大型报告和受限证据到普通文档；只链接其受控位置。
- 不把内部 change 编号、C/IP 编号当作读者必须理解的概念；必要时用业务语言说明。

## 5. 随业务变化更新

业务能力、权限、状态或交互发生变化时，先走 OpenSpec change，再同步本目录。文档 change 本身也走同一流程：仅调整文档时设置 `skip_specs: true`，不为主规格发明新要求。

change 归档后：

- 把指向活动 change 的链接改为归档路径；归档目录名带日期，本项目不使用行号或活动路径做长期引用。
- 重跑链接检查，确认入口未依赖活动 change。
- 验收结论变化时更新交付页的日期与范围，不只替换结论文字。

## 6. 临时只读检查

根 `format:check` 不覆盖 Markdown（[.prettierignore](../.prettierignore) 排除了 `**/*.md`），因此它不能作为文档已检查的证据。需要时从仓库根目录运行一次性只读命令；不提交脚本、不安装解析器：

```bash
node --input-type=module <<'NODE'
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
const files = [
  'README.md',
  ...readdirSync('docs', { recursive: true })
    .filter((name) => extname(name) === '.md')
    .map((name) => `docs/${name}`),
];
for (const file of files) {
  const raw = readFileSync(file, 'utf8');
  if (((raw.match(/^\s*```/gm) ?? []).length) % 2 !== 0) throw new Error(`${file}: 围栏未闭合`);
  const text = raw.replace(/```[\s\S]*?```/g, '');
  for (const [, href] of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    if (/^https:\/\//.test(href)) continue;
    if (/^[a-z]+:|^\//i.test(href) || href.includes('#')) throw new Error(`${file}: ${href}`);
    if (!existsSync(resolve(dirname(file), href))) throw new Error(`${file}: 缺少 ${href}`);
  }
}
console.log('文档链接与围栏检查通过');
NODE
```

该命令只检查围栏与链接目标，不判断内容正确性；内容仍按四类读者路径人工走查。历史归档中的既有链接不在本目录维护范围内，不借文档维护重写历史。

相关页面：[部署准备与启动](operations/deployment.md)、[交付与验收](delivery/acceptance.md)。
