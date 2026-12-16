// change 04 规格 delta 生成器与校验器（比 03 版多一条硬规则：delta 内每条 Requirement 正文 ≤500 字符）
// 用法：node tmp-04-delta.cjs --check <plan.json>   仅校验
//       node tmp-04-delta.cjs --write <plan.json>   校验并写出 delta
const fs = require("node:fs");
const path = require("node:path");
const SPECS = "openspec/specs";
const OUT = "openspec/changes/04-establish-evaluation-units-and-bindings/specs";
const REQ = "### Requirement: ";
const MAX_BODY = 500;

function readSpec(cap) {
  const p = path.join(SPECS, cap, "spec.md");
  if (!fs.existsSync(p)) throw new Error("主规格不存在: " + p);
  return fs.readFileSync(p, "utf8").split("\n");
}

function blocks(lines) {
  const out = [];
  let cur = null;
  lines.forEach((l, i) => {
    if (l.startsWith(REQ)) {
      if (cur) out.push(cur);
      cur = { title: l.slice(REQ.length).trim(), start: i, lines: [l] };
    } else if (cur) {
      cur.lines.push(l);
    }
  });
  if (cur) out.push(cur);
  return out.map((b) => ({ title: b.title, start: b.start + 1, text: b.lines.join("\n").replace(/\s+$/, "") }));
}

function bodyLength(text) {
  const body = text.split(/^#### Scenario:/m)[0];
  return body.replace(/^### Requirement: .*$/m, "").trim().length;
}

function applyPairs(text, pairs, where) {
  let out = text;
  for (const [from, to] of pairs) {
    const n = out.split(from).length - 1;
    if (n !== 1) throw new Error(where + ": 替换对必须恰好命中 1 次，实际 " + n + " 次：[" + from.slice(0, 60) + "]");
    out = out.replace(from, () => to);
  }
  return out;
}

const args = process.argv.slice(2);
const mode = args[0];
const planPath = args[1];
if (!planPath) { console.error("缺少 plan 路径"); process.exit(2); }
const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
const errors = [];
const report = [];

for (const [cap, entry] of Object.entries(plan)) {
  const lines = readSpec(cap);
  const all = blocks(lines);
  const byTitle = new Map(all.map((b) => [b.title, b]));
  const sections = { added: [], modified: [], removed: [] };

  for (const text of entry.added ?? []) {
    const head = text.split("\n")[0];
    if (!text.startsWith(REQ)) errors.push(cap + ": ADDED 必须以 ### Requirement: 开头");
    if (!/#### Scenario: /.test(text)) errors.push(cap + ": ADDED 缺少 Scenario：" + head);
    if (!/\b(SHALL|MUST)\b/.test(text)) errors.push(cap + ": ADDED 缺少 SHALL/MUST：" + head);
    const title = head.slice(REQ.length).trim();
    if (byTitle.has(title)) errors.push(cap + ": ADDED 标题与主规格现有 Requirement 重复：" + title);
    if ((entry.removed ?? []).some((r) => r.title === title)) errors.push(cap + ": ADDED 标题与本 delta 的 REMOVED 标题重复：" + title);
    const len = bodyLength(text);
    if (len > MAX_BODY) errors.push(cap + ": ADDED 正文 " + len + " 字符，超过 " + MAX_BODY + "：" + title);
    sections.added.push(text.replace(/\s+$/, ""));
  }

  for (const [title, pairs] of Object.entries(entry.modified ?? {})) {
    const b = byTitle.get(title);
    if (!b) { errors.push(cap + ": MODIFIED 找不到 Requirement「" + title + "」"); continue; }
    let text;
    try {
      text = applyPairs(b.text, pairs, cap + " / " + title);
    } catch (e) { errors.push(e.message); continue; }
    const before = (b.text.match(/^#### Scenario: .*$/gm) || []).join("\n");
    const after = (text.match(/^#### Scenario: .*$/gm) || []).join("\n");
    if (before !== after) errors.push(cap + ": MODIFIED 不得增删或改名 Scenario：「" + title + "」");
    const len = bodyLength(text);
    if (len > MAX_BODY) errors.push(cap + ": MODIFIED 正文 " + len + " 字符，超过 " + MAX_BODY + "（主规格原正文 " + bodyLength(b.text) + "）：「" + title + "」");
    sections.modified.push(text);
  }

  for (const r of entry.removed ?? []) {
    if (!byTitle.has(r.title)) { errors.push(cap + ": REMOVED 找不到 Requirement「" + r.title + "」"); continue; }
    if (!r.reason || !r.migration) { errors.push(cap + ": REMOVED 缺少 Reason 或 Migration：「" + r.title + "」"); continue; }
    sections.removed.push(REQ + r.title + "\n\n**Reason**: " + r.reason + "\n\n**Migration**: " + r.migration);
  }

  report.push({ cap, added: sections.added.length, modified: sections.modified.length, removed: sections.removed.length });

  if (mode === "--write" && errors.length === 0) {
    const parts = [];
    if (sections.added.length) parts.push("## ADDED Requirements\n\n" + sections.added.join("\n\n"));
    if (sections.modified.length) parts.push("## MODIFIED Requirements\n\n" + sections.modified.join("\n\n"));
    if (sections.removed.length) parts.push("## REMOVED Requirements\n\n" + sections.removed.join("\n\n"));
    const dir = path.join(OUT, cap);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "spec.md"), parts.join("\n\n") + "\n");
  }
}

console.log(JSON.stringify({ mode, report, errors }, null, 1));
process.exit(errors.length ? 1 : 0);