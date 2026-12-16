const fs = require("node:fs");
const path = require("node:path");
const root = "openspec/specs";
const groups = {
  spatial: ["spatialScopeRef","spatialScopeRefs","spatial_scope_ref","空间区段","engineering_spatial_segments","access_spatial_scopes"],
  process: ["processNodeId","processNodeIds","工序节点","processKind","process-model","工序模型"],
  unit: ["评估单元","本次工序"],
  segment: ["sourceSegmentSetRefs","includedSourceSegmentSetRefs","source_segments","资料段落","段集合","sourceSegmentId"],
  monitoring: ["monitoringSeries","监测序列","monitoring-catalog","pointId","测点"],
  prepSnapshot: ["准备快照","preparationSnapshotRef","输入快照"],
  warning: ["归集键","WarningAggregationKey","处置空间范围","warning-catalog","task-catalog"],
  workItem: ["工作项","workItem","工作计划","workPlan"],
  binding: ["工序绑定","段落绑定","序列绑定","泛化工序绑定","绑定实体","绑定版本","绑定变更"],
  agentTask: ["任务类型","data-cleaning","候选契约","allowedToolRefs"],
  pending: ["待归类","未绑定","越界产出"],
  ribbon: ["范围条"],
  contractKernel: ["不制造独立测点实体","唯一类型联合引用"],
  retrievalIdentity: ["baselineQueryId","relationshipQueryId","检索身份","冻结查询文本","frozenQueryText"],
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
fs.writeFileSync(".scratch/simplify-risk-workflow/04-spec-hits.md", "# change 04 精确标识命中\n\n共 " + out.length + " 条（总 Requirement " + blocks.length + " 条）\n\n" + out.join("\n") + "\n");
console.log(JSON.stringify({ total: out.length, allRequirements: blocks.length, byGroup, byCap }, null, 1));