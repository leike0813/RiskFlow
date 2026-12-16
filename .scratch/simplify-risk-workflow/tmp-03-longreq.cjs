const fs = require("node:fs");
const titles = ["C33 识别运行与风险记录只读必须有界且复验当前授权","评估准备入口显式冻结入口语义与多序列监测引用","C34 评估只读端口必须解释精确版本并提供有界候选","专用只读端口按审批决定暴露校准批准证明"];
function blocks(file){
  const lines = fs.readFileSync(file,"utf8").split("\n");
  const out=[]; let cur=null;
  lines.forEach((l)=>{ if(l.startsWith("### Requirement: ")){ if(cur) out.push(cur); cur={title:l.slice(17).trim(),lines:[l]}; } else if(cur) cur.lines.push(l); });
  if(cur) out.push(cur);
  return out.map(b=>({title:b.title,text:b.lines.join("\n").replace(/\s+$/,"")}));
}
const main = blocks("openspec/specs/domain/module-interfaces-events-workflows/spec.md");
const delta = blocks("openspec/changes/03-reshape-command-and-read-surfaces/specs/domain/module-interfaces-events-workflows/spec.md");
for (const t of titles) {
  for (const [label, src] of [["MAIN", main],["DELTA", delta]]) {
    const b = src.find(x=>x.title===t);
    if(!b){ console.log("### "+label+" 缺失: "+t); continue; }
    const body = b.text.split(/^#### Scenario:/m)[0];
    const scen = (b.text.match(/^#### Scenario: .*$/gm)||[]).map(s=>s.slice(14));
    console.log("=== "+label+" | "+t+" | 正文 "+body.length+" 字符 | 场景 "+scen.length+" 个: "+scen.join(" / "));
    console.log(body.trim());
    console.log("");
  }
}