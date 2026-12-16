import { lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { readRequiredItems, skeletonEvidenceMarker } from "./create-batch.mjs";

const kit = resolve(import.meta.dirname, "../../../references/acceptance/guangbai-acceptance-kit");
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const present = (value) => typeof value === "string" && value.trim().length > 0;
const pendingSignoff = new Set([
  "待填写",
  "待指定",
  "待签核",
  "待补充",
  "待确认",
  "待定",
  "未知",
  "未指定",
  "未填写",
  "占位",
  "placeholder",
  "selfcheck",
  "tbd",
  "todo",
  "unknown",
  "n/a",
]);
const isPending = (value) => pendingSignoff.has(String(value).trim().toLowerCase());
const evidenceRoots = new Set(["evidence", "logs"]);
const sensitive =
  /(?:^|[\s"'?&,])(?:authorization|cookie|set-cookie|sessionToken|api[_-]?key|password|access[_-]?token|rawModelResponse|rawResponse|chainOfThought)["']?\s*[:=]|-----BEGIN [\w ]*PRIVATE KEY-----/i;

async function scanFiles(root, dir, issues) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const name = relative(root, path);
    if (entry.isDirectory()) await scanFiles(root, path, issues);
    else if (!entry.isFile()) issues.push("证据目录含外部链接或特殊文件 " + name);
    else if (/\.(?:jsonl?|md|txt|log|csv|html?|ya?ml|har|xml|ndjson)$/i.test(name)) {
      if (sensitive.test(await readFile(path, "utf8"))) issues.push("文件可能含敏感数据 " + name);
    }
  }
}

export async function checkRecord(batch) {
  const root = resolve(batch);
  const mapping = await readRequiredItems();
  const ids = mapping.map((item) => item.id);
  const required = new Set(ids);
  const schema = await readJson(join(kit, "判定表结构.json"));
  const issues = [];
  try {
    await scanFiles(root, root, issues);
  } catch (error) {
    issues.push("无法扫描批次目录 " + error.message);
  }

  const load = async (name, label) => {
    try {
      return await readJson(join(root, name));
    } catch (error) {
      issues.push("无法读取" + label + " " + error.message);
      return null;
    }
  };
  const data = await load("results.json", "判定表");
  const host = await load("host.json", "宿主信息");
  const environment = await load("environment.json", "正式环境记录");
  if (!data || typeof data !== "object" || Array.isArray(data))
    return { pass: false, total: ids.length, passed: 0, issues: [...issues, "无法读取完整判定表"] };

  const shape = schema.properties;
  const itemShape = shape.items.items;
  const checkFields = (value, rule, label) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      issues.push(label + " 应为对象");
      return false;
    }
    const validateField = (fieldValue, field, fieldLabel) => {
      if ("const" in field) return fieldValue === field.const;
      if (field.enum) return field.enum.includes(fieldValue);
      if (field.type === "array")
        return (
          Array.isArray(fieldValue) &&
          fieldValue.length >= (field.minItems ?? 0) &&
          fieldValue.every((item) => validateField(item, field.items, fieldLabel))
        );
      if (field.type === "string")
        return typeof fieldValue === "string" && (!field.minLength || present(fieldValue));
      if (field.type === "object") return checkFields(fieldValue, field, fieldLabel);
      return false;
    };
    const requiredValid = rule.required.every((key) =>
      validateField(value[key], rule.properties[key], label + " " + key),
    );
    const unexpected = Object.keys(value).some((key) => !(key in rule.properties));
    if (!requiredValid || unexpected) issues.push(label + " 字段缺失或格式无效");
    return requiredValid && !unexpected;
  };

  const fields = {
    ...schema,
    required: schema.required.filter((key) => !["items", "overall"].includes(key)),
  };
  checkFields(data, fields, "判定表");

  const actors = Array.isArray(data.executors)
    ? data.executors.filter((actor) => typeof actor === "string").map((actor) => actor.trim())
    : [];
  const normalizedActors = actors.map((actor) => actor.toLowerCase());
  if (normalizedActors.some((actor, index) => normalizedActors.indexOf(actor) !== index))
    issues.push("执行人重复登记");
  if (actors.some(isPending)) issues.push("执行人尚未填写");
  const verifier = present(data.verifier) ? data.verifier.trim() : "";
  if (!verifier || isPending(verifier)) issues.push("核验人尚未填写");
  const signedAtText = present(data.signedAt) ? data.signedAt.trim() : "";
  const signedAt = Date.parse(signedAtText);
  if (!signedAtText) issues.push("签核时间尚未填写");
  else if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(signedAtText) || !Number.isFinite(signedAt))
    issues.push("签核时间无效或缺少时区");

  if (!host || typeof host !== "object" || Array.isArray(host) || !present(host.head))
    issues.push("宿主记录缺少代码版本");
  if (
    data.batch !== basename(root) ||
    data.host !== "host.json" ||
    !present(host?.head) ||
    data.head !== host?.head
  )
    issues.push("批次、判定表或宿主引用不一致");
  if (
    !environment ||
    typeof environment !== "object" ||
    Array.isArray(environment) ||
    environment.schemaVersion !== 1
  )
    issues.push("正式环境记录结构无效");
  const environmentHead = environment?.buildIdentity?.codeCommit;
  if (!present(environmentHead) || !present(host?.head) || environmentHead !== host.head)
    issues.push("environment.json 与 host.json 代码版本不一致");
  if (environment?.emptyAssertions?.passed !== true) issues.push("空白断言未通过");
  if (environment?.selfcheck !== null) issues.push("正式批次必须由非 selfcheck 环境建立");
  if (environment?.initialization?.initialAdministratorCreated !== true)
    issues.push("正式初始化未建立初始管理员");

  const chromiumVersion = present(host?.chromiumVersion) ? host.chromiumVersion.trim() : "";
  const chromiumPlaceholder =
    /(?:selfcheck|self-check|placeholder|mock|占位|未填写|未知|unknown|n\/a)/i;
  if (!chromiumVersion || chromiumPlaceholder.test(chromiumVersion))
    issues.push("宿主缺少实际 Chromium 版本");
  else if (!/\b\d+\.\d+\.\d+\.\d+\b/.test(chromiumVersion))
    issues.push("宿主 Chromium 版本格式无效");

  const createdAt = Date.parse(host?.createdAt);
  if (!present(host?.createdAt) || !Number.isFinite(createdAt))
    issues.push("宿主记录缺少有效批次创建时间");
  if (Number.isFinite(signedAt) && Number.isFinite(createdAt) && signedAt < createdAt)
    issues.push("签核时间早于批次创建时间");
  const startedAt = Date.parse(environment?.startedAt);
  if (!present(environment?.startedAt) || !Number.isFinite(startedAt))
    issues.push("正式环境记录缺少有效启动时间");
  if (Number.isFinite(signedAt) && Number.isFinite(startedAt) && signedAt < startedAt)
    issues.push("签核时间早于正式环境启动时间");

  const rows = new Map();
  const seen = new Set();
  if (!Array.isArray(data.items)) issues.push("判定表缺少 items");
  for (const row of Array.isArray(data.items) ? data.items : []) {
    const id = row && typeof row === "object" ? row.id : undefined;
    if (typeof id === "string") {
      if (!required.has(id)) issues.push("意外编号 " + id);
      if (seen.has(id)) issues.push("重复编号 " + id);
      seen.add(id);
    }
    if (!checkFields(row, itemShape, "判定项")) continue;
    if (required.has(id) && !rows.has(id)) rows.set(id, row);
    if (
      row.conclusion === "PASS"
        ? !row.verifiedParts.length || row.notReachedParts.length
        : !present(row.note)
    )
      issues.push("核对完成范围或补记原因 " + id);
    for (const ref of row.evidence) {
      const path = resolve(root, ref);
      const local = relative(root, path);
      const topLevel = local.split(sep)[0];
      if (
        isAbsolute(ref) ||
        !local ||
        local === ".." ||
        local.startsWith(".." + sep) ||
        !evidenceRoots.has(topLevel)
      ) {
        issues.push("证据引用不属于本批证据目录 " + id);
        continue;
      }
      const file = await lstat(path).catch(() => null);
      if (!file?.isFile()) issues.push("证据引用不可用 " + id);
      else if (file.size === 0) issues.push("证据文件为空 " + id);
      else if (
        row.conclusion === "PASS" &&
        /\.(?:jsonl?|md|txt|log|csv|html?|ya?ml|har|xml|ndjson)$/i.test(ref) &&
        (await readFile(path, "utf8")).includes(skeletonEvidenceMarker)
      )
        issues.push("证据仍为未执行骨架 " + id);
    }
  }

  const missing = ids.filter((id) => !rows.has(id));
  if (missing.length) issues.push("缺项 " + missing.join("、"));
  const passed = ids.filter((id) => rows.get(id)?.conclusion === "PASS").length;
  const expected = passed === ids.length && !issues.length ? "通过" : "不通过";
  const overallValid = checkFields(data.overall, shape.overall, "整体结论");
  if (!overallValid || data.overall?.conclusion !== expected) issues.push("整体结论与记录不一致");
  return {
    pass:
      passed === ids.length &&
      !issues.length &&
      overallValid &&
      data.overall?.conclusion === "通过",
    passed,
    total: ids.length,
    issues,
  };
}

const clone = (value) => JSON.parse(JSON.stringify(value));

export async function selfCheck() {
  const mapping = await readRequiredItems();
  const head = "0123456789abcdef0123456789abcdef01234567";
  const baseData = {
    batch: "",
    head,
    host: "host.json",
    commands: ["node scripts/acceptance/guangbai/check-record.mjs --batch <批次目录>"],
    qualification: "合成样本，待甲方复核",
    executors: ["user-01"],
    verifier: "user-01",
    signedAt: "2026-12-14T12:00:00+08:00",
    items: mapping.map((item) => ({
      id: item.id,
      requirement: "广白案例包端到端验收必须覆盖全部必需项",
      scenario: "必需项齐备时给出整体结论",
      ipId: "IP-09",
      conclusion: "PASS",
      evidence: ["evidence/record.md"],
      verifiedParts: ["已核对操作、终态与证据"],
      notReachedParts: [],
      note: "",
    })),
    overall: { conclusion: "通过", reason: "全部必需项通过并完成本人核验" },
  };
  const baseHost = {
    head,
    createdAt: "2026-12-14T09:00:00+08:00",
    chromiumVersion: "153.0.8010.12",
  };
  const baseEnvironment = {
    schemaVersion: 1,
    buildIdentity: { codeCommit: head },
    emptyAssertions: { passed: true },
    initialization: { initialAdministratorCreated: true },
    selfcheck: null,
    startedAt: "2026-12-14T10:00:00+08:00",
  };
  const scenarios = [
    { name: "complete-record", expected: true, mutate: () => undefined },
    {
      name: "executor-placeholders",
      expected: false,
      mutate: ({ data }) => {
        data.executors = ["待填写", "待指定"];
        data.verifier = "待签核";
        data.signedAt = "";
      },
    },
    {
      name: "no-executor",
      expected: false,
      mutate: ({ data }) => {
        data.executors = [];
      },
    },
    {
      name: "duplicate-executor",
      expected: false,
      mutate: ({ data }) => {
        data.executors = ["operator-01", "Operator-01"];
      },
    },
    {
      name: "no-verifier",
      expected: false,
      mutate: ({ data }) => {
        data.verifier = "";
      },
    },
    {
      name: "blank-signoff",
      expected: false,
      mutate: ({ data }) => {
        data.signedAt = "";
      },
    },
    {
      name: "legacy-1970-signoff",
      expected: false,
      mutate: ({ data }) => {
        data.signedAt = "1970-01-01T00:00:00Z";
      },
    },
    {
      name: "skeleton-not-executed",
      expected: false,
      evidence: skeletonEvidenceMarker + "\n",
      mutate: ({ data }) => {
        data.executors = [];
        data.verifier = "";
        data.signedAt = "";
        for (const item of data.items) {
          item.conclusion = "未执行";
          item.verifiedParts = [];
          item.notReachedParts = ["尚未执行"];
          item.note = "未执行骨架尚未覆盖或签核";
        }
        data.overall = { conclusion: "不通过", reason: "未执行骨架尚未覆盖或签核" };
      },
    },
    {
      name: "missing-required-item",
      expected: false,
      mutate: ({ data }) => {
        data.items.shift();
      },
    },
    {
      name: "missing-items",
      expected: false,
      mutate: ({ data }) => {
        delete data.items;
      },
    },
    {
      name: "duplicate-item",
      expected: false,
      mutate: ({ data }) => {
        data.items.push(data.items[0]);
      },
    },
    {
      name: "missing-evidence",
      expected: false,
      mutate: ({ data }) => {
        data.items[0].evidence = ["evidence/missing.md"];
      },
    },
    {
      name: "skeleton-evidence",
      expected: false,
      evidence: skeletonEvidenceMarker + "\n",
    },
    {
      name: "sensitive-evidence",
      expected: false,
      evidence: "# 回执\n\ncookie: session=redacted\n",
    },
    {
      name: "invalid-conclusion",
      expected: false,
      mutate: ({ data }) => {
        data.items[0].conclusion = "通过";
      },
    },
    {
      name: "overall-mismatch",
      expected: false,
      mutate: ({ data }) => {
        data.overall.conclusion = "不通过";
      },
    },
    {
      name: "environment-version-mismatch",
      expected: false,
      mutate: ({ environment }) => {
        environment.buildIdentity.codeCommit = "deadbeef";
      },
    },
    {
      name: "empty-assertion-failed",
      expected: false,
      mutate: ({ environment }) => {
        environment.emptyAssertions.passed = false;
      },
    },
    {
      name: "selfcheck-environment",
      expected: false,
      mutate: ({ environment }) => {
        environment.selfcheck = { browserVersion: "153.0.8010.12" };
      },
    },
    {
      name: "missing-environment",
      expected: false,
      omitEnvironment: true,
    },
    {
      name: "missing-browser-version",
      expected: false,
      mutate: ({ host }) => {
        delete host.chromiumVersion;
      },
    },
    {
      name: "missing-host-time",
      expected: false,
      mutate: ({ host }) => {
        delete host.createdAt;
      },
    },
    {
      name: "missing-environment-time",
      expected: false,
      mutate: ({ environment }) => {
        delete environment.startedAt;
      },
    },
    {
      name: "placeholder-browser-version",
      expected: false,
      mutate: ({ host }) => {
        host.chromiumVersion = "selfcheck";
      },
    },
  ];

  const root = await mkdtemp(join(tmpdir(), "riskflow-check-record-"));
  try {
    const cases = [];
    for (const [index, scenario] of scenarios.entries()) {
      const batch = join(root, String(index + 1).padStart(2, "0") + "-" + scenario.name);
      const evidenceDirectory = join(batch, "evidence");
      const data = clone(baseData);
      const host = clone(baseHost);
      const environment = clone(baseEnvironment);
      data.batch = basename(batch);
      scenario.mutate?.({ data, host, environment });
      await mkdir(evidenceDirectory, { recursive: true });
      await Promise.all([
        writeFile(join(batch, "results.json"), JSON.stringify(data, null, 2)),
        writeFile(join(batch, "host.json"), JSON.stringify(host, null, 2)),
        writeFile(
          join(evidenceDirectory, "record.md"),
          scenario.evidence ?? "# 正式核验\n\n逐项核对实际回执。\n",
        ),
        scenario.omitEnvironment
          ? Promise.resolve()
          : writeFile(join(batch, "environment.json"), JSON.stringify(environment, null, 2)),
      ]);
      const result = await checkRecord(batch);
      const ok = result.pass === scenario.expected;
      cases.push({
        name: scenario.name,
        expected: scenario.expected ? "通过" : "不通过",
        actual: result.pass ? "通过" : "不通过",
        ok,
        ...(ok ? {} : { issues: result.issues }),
      });
    }
    return { pass: cases.every((entry) => entry.ok), cases };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { batch: { type: "string" }, selfcheck: { type: "boolean" } },
  });
  if (values.selfcheck) {
    const result = await selfCheck();
    console.log(JSON.stringify(result, null, 2));
    if (!result.pass) process.exitCode = 1;
  } else {
    if (!values.batch) throw new Error("请提供 --batch 批次目录");
    const result = await checkRecord(values.batch);
    console.log(
      JSON.stringify({ ...result, suggestion: result.pass ? "通过" : "不通过" }, null, 2),
    );
    if (!result.pass) process.exitCode = 1;
  }
}
