const fs = require("node:fs");
const path = require("node:path");
const root = "openspec/specs";
const groups = {
  deleted: ["request-review","decide-review","queue-read","review-todo","projection.subscribe"],
  reviewTask: ["复核任务","ReviewTaskRef","reviewDecisionRef","复核队列","复核决定","待办"],
  internalStep: ["risk-identification.plan","assemble-and-infer","repair-and-validate","merge-run-candidates","route-acceptance","risk-assessment.evaluate","prepare-scoring","warning-response.open","create-candidate","validate-and-record","calculate-deviation"],
  workflow: ["workflow.start-run","start-run","resume-run","cancel-run"],
  mergedRead: ["source-original","read-result","context-read","monitoring-catalog","monitoring-workspace.read","material-imports","source-import","source-document-read","material-library.document","retrieval-result","hybrid-evidence","relationship-context","measure-candidates"],
  unitParam: ["requestedSpatialScopeRefs","评估单元","单元参数"],
  approval: ["批准","退回","撤回","重提"],
};
const files = [];
(function walk(d){ for (const e of fs.readdirSync(d,{withFileTypes:true})) { const p = path.join(d,e.name); if (e.isDirectory()) walk(p); else if (e.name === "spec.md") files.push(p); } })(root);
const blocks = [];
for (const f of files) {
  const lines = fs.readFileSync(f,"utf8").split("\n");
  const cap = path.relative(root, path.dirname(f));
  let cur = null;
  lines.forEach((l,i)=>{
    if (l.startsWith("### Requirement: ")) { if (cur) blocks.push(cur); cur = { cap, title: l.slice(17).trim(), start: i+1, text: "" }; }
    else if (cur) cur.text += l + "\n";
  });
  if (cur) blocks.push(cur);
}
const out = [];
const byCap = {};
const byGroup = {};
for (const b of blocks) {
  const hits = [];
  for (const [g, terms] of Object.entries(groups)) {
    const m = terms.filter(t => b.text.includes(t) || b.title.includes(t));
    if (m.length) { hits.push(g + ":" + m.join("|")); byGroup[g] = (byGroup[g]||0)+1; }
  }
  if (hits.length) {
    const lineCount = b.text.split("\n").length;
    out.push(b.cap + " | " + b.title + " | " + b.start + "-" + (b.start+lineCount-1) + " | " + hits.join(" ; "));
    byCap[b.cap] = (byCap[b.cap]||0)+1;
  }
}
fs.writeFileSync(".scratch/simplify-risk-workflow/03-spec-hits.md", "# change 03 精确标识命中\n\n共 " + out.length + " 条\n\n" + out.join("\n") + "\n");
console.log(JSON.stringify({ total: out.length, byGroup, byCap }, null, 1));