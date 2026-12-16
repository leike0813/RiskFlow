const fs = require("node:fs");
const REQ = "### Requirement: ";
function blocks(file){
  const lines = fs.readFileSync(file,"utf8").split("\n");
  const out=[]; let cur=null;
  lines.forEach((l)=>{ if(l.startsWith(REQ)){ if(cur) out.push(cur); cur={title:l.slice(REQ.length).trim(),lines:[l]}; } else if(cur) cur.lines.push(l); });
  if(cur) out.push(cur);
  return out.map(b=>({title:b.title,text:b.lines.join("\n").replace(/\s+$/,"")}));
}
const targets = [
  ["openspec/changes/03-reshape-command-and-read-surfaces/specs/domain/module-interfaces-events-workflows/spec.md","C33 识别运行与风险记录只读必须有界且复验当前授权",true],
  ["openspec/changes/03-reshape-command-and-read-surfaces/specs/domain/module-interfaces-events-workflows/spec.md","评估准备入口显式冻结入口语义与多序列监测引用",true],
  ["openspec/changes/03-reshape-command-and-read-surfaces/specs/domain/module-interfaces-events-workflows/spec.md","C34 评估只读端口必须解释精确版本并提供有界候选",true],
  ["openspec/changes/03-reshape-command-and-read-surfaces/specs/domain/module-interfaces-events-workflows/spec.md","专用只读端口按审批决定暴露校准批准证明",true],
  ["openspec/changes/03-reshape-command-and-read-surfaces/specs/domain/material-catalog-and-project-adoption/spec.md","MAT-R09 公共批次上传复用系统归属与既有作业",true],
  ["openspec/changes/03-reshape-command-and-read-surfaces/specs/knowledge/structured-scoring-rules-and-applicable-rule-sets/spec.md","结构化评分规则唯一内容契约",false],
  ["openspec/changes/03-reshape-command-and-read-surfaces/specs/knowledge/structured-scoring-rules-and-applicable-rule-sets/spec.md","冲突与重叠确定性检测",false],
  ["openspec/changes/03-reshape-command-and-read-surfaces/specs/risk-assessment/engine/spec.md","结构化规则与权重确定性计算 P/C",false]
];
for (const [file, title, flagged] of targets) {
  const b = blocks(file).find(x=>x.title===title);
  if(!b){ console.log("缺失", title); continue; }
  const body = b.text.split(/^#### Scenario:/m)[0];
  const bodyNoTitle = body.replace(/^### Requirement: .*$/m, "").trim();
  const firstPara = bodyNoTitle.split(/\n\s*\n/)[0].trim();
  const whole = b.text;
  const wholeNoTitle = whole.replace(/^### Requirement: .*$/m, "").trim();
  const noWs = bodyNoTitle.replace(/\s+/g, "");
  console.log((flagged?"FLAG ":"ok   ") + title.slice(0,26).padEnd(28) +
    " body=" + bodyNoTitle.length +
    " body+title=" + body.length +
    " firstPara=" + firstPara.length +
    " whole=" + whole.length +
    " wholeNoTitle=" + wholeNoTitle.length +
    " noWs=" + noWs.length);
}