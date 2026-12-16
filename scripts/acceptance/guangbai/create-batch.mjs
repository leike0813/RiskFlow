import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { hostname, release, type } from "node:os";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";

const repo = resolve(import.meta.dirname, "../../..");
const inputs = join(repo, "references/acceptance");
const kit = join(inputs, "guangbai-acceptance-kit");
const cases = join(inputs, "芳白城际广白区间-v3/04-验收用例与取证");
export const skeletonEvidenceMarker = "<!-- acceptance-skeleton: not-executed -->";

const requiredIds = [
  ...Array.from({ length: 9 }, (_, index) => "W" + (index + 1)),
  ...Array.from({ length: 4 }, (_, index) => "A" + (index + 1)),
  "B3",
  "B5",
  "B6",
  "B7",
];

export async function readRequiredItems() {
  const text = await readFile(join(kit, "必需项与步骤映射.md"), "utf8");
  const items = text
    .split("\n")
    .map((line) => line.match(/^\|\s*([WAB]\d+)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|$/))
    .filter(Boolean)
    .map((match) => ({ id: match[1], action: match[2], steps: match[3], result: match[4] }));
  const ids = items.map((item) => item.id);
  const duplicate = ids.filter((id, index) => ids.indexOf(id) !== index);
  const missing = requiredIds.filter((id) => !ids.includes(id));
  const unexpected = ids.filter((id) => !requiredIds.includes(id));
  if (duplicate.length || missing.length || unexpected.length)
    throw new Error(
      [
        duplicate.length && "必需项编号重复 " + duplicate.join("、"),
        missing.length && "必需项编号缺失 " + missing.join("、"),
        unexpected.length && "必需项含意外编号 " + unexpected.join("、"),
      ]
        .filter(Boolean)
        .join("；"),
    );
  return items;
}

function includeRequiredFields(rule, values) {
  const missing = rule.required.filter((key) => !(key in values));
  if (missing.length) throw new Error("判定表结构缺少字段模板 " + missing.join("、"));
  return Object.fromEntries(rule.required.map((key) => [key, values[key]]));
}

function resultSkeleton(schema, mapping, batch, head) {
  const itemShape = schema.properties.items.items;
  const items = mapping.map((item) => {
    const evidence = "evidence/" + item.id + "-not-executed.md";
    return {
      values: includeRequiredFields(itemShape, {
        id: item.id,
        requirement: "广白案例包端到端验收必须覆盖全部必需项",
        scenario: "任一必需项缺失即整体不通过",
        ipId: "IP-05",
        conclusion: "未执行",
        evidence: [evidence],
        verifiedParts: [],
        notReachedParts: [item.result],
        note: "未执行。本批仅建立骨架；执行后按记录模板填写终态、证据与核验结论。",
      }),
      evidence,
      item,
    };
  });
  return {
    record: includeRequiredFields(schema, {
      batch: batch,
      head: head,
      host: "host.json",
      commands: ["node scripts/acceptance/guangbai/check-record.mjs --batch <批次目录>"],
      qualification: "合成样本，待甲方复核",
      executors: [],
      verifier: "",
      signedAt: "",
      items: items.map(({ values }) => values),
      overall: { conclusion: "不通过", reason: "未执行骨架尚未覆盖或签核" },
    }),
    items,
  };
}

function hostRecord(head, packageJson) {
  const commit = execFileSync("git", ["show", "--no-patch", "--format=%s%n%cI", head], {
    cwd: repo,
    encoding: "utf8",
  }).trim();
  const [subject, committedAt] = commit.split("\n");
  const chromiumExecutable = process.env.RISKFLOW_BROWSER_EXECUTABLE || chromium.executablePath();
  const chromiumOutput = execFileSync(chromiumExecutable, ["--version"], {
    encoding: "utf8",
  }).trim();
  const chromiumVersion = chromiumOutput.match(/\d+\.\d+\.\d+\.\d+/)?.[0] ?? null;
  return {
    head,
    createdAt: new Date().toISOString(),
    platform: process.platform,
    arch: process.arch,
    os: type(),
    kernel: release(),
    hostname: hostname(),
    node: process.version,
    packageManager: packageJson.packageManager ?? null,
    chromiumVersion,
    chromiumExecutable,
    dependencyVersions: {
      playwright: packageJson.devDependencies?.["@playwright/test"] ?? null,
      eslint: packageJson.devDependencies?.eslint ?? null,
      typescript: packageJson.devDependencies?.typescript ?? null,
    },
    gitHeadSubject: subject,
    gitCommitTime: committedAt,
  };
}

export async function createBatch(date, parent = join(repo, "artifacts")) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    throw new Error("请用 --date 指定有效日期 YYYY-MM-DD");
  const [mapping, schema, packageJson] = await Promise.all([
    readRequiredItems(),
    readFile(join(kit, "判定表结构.json"), "utf8").then(JSON.parse),
    readFile(join(repo, "package.json"), "utf8").then(JSON.parse),
  ]);
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();
  const batch = join(parent, "acceptance-" + date);
  const skeleton = resultSkeleton(schema, mapping, basename(batch), head);
  const host = hostRecord(head, packageJson);
  const files = {
    "README.md": await readFile(join(kit, "记录模板.md")),
    "任务卡.md": await readFile(join(kit, "任务卡.md")),
    "取证矩阵.csv": await readFile(join(cases, "取证矩阵.csv")),
    "场景与来源绑定表.csv": await readFile(join(cases, "场景与来源绑定表.csv")),
    "引导缺口清单.md":
      "# 引导缺口清单\n\n| 步骤 | 时间 | 求助内容 | 指路范围 | 建议 |\n| --- | --- | --- | --- | --- |\n",
    "host.json": JSON.stringify(host, null, 2) + "\n",
    "results.json": JSON.stringify(skeleton.record, null, 2) + "\n",
  };
  await mkdir(parent, { recursive: true });
  await mkdir(batch, { mode: 0o700 });
  for (const dir of ["evidence", "logs"]) await mkdir(join(batch, dir));
  for (const [file, contents] of Object.entries(files))
    await writeFile(join(batch, file), contents, { flag: "wx" });
  for (const { item, evidence } of skeleton.items) {
    const contents = [
      "# " + item.id + " 未执行",
      "",
      "- 业务动作或能力：" + item.action,
      "- 映射步骤：" + item.steps,
      "- 原因：批次骨架建立时尚未执行本项，也未签核。",
      "- 限制：本文件只登记未执行状态，不能作为 PASS 证据。",
      skeletonEvidenceMarker,
      "",
    ].join("\n");
    await writeFile(join(batch, evidence), contents, { flag: "wx" });
  }
  return batch;
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { date: { type: "string" } } });
  console.log(await createBatch(values.date));
}
