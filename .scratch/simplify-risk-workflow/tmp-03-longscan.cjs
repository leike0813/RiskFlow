const fs = require("node:fs");
const path = require("node:path");
function walk(d, acc){ for (const e of fs.readdirSync(d,{withFileTypes:true})) { const p = path.join(d,e.name); if (e.isDirectory()) walk(p, acc); else if (e.name === "spec.md") acc.push(p); } return acc; }
function parse(file){
  const lines = fs.readFileSync(file,"utf8").split("\n");
  let section = ""; const out = []; let cur = null;
  lines.forEach((l)=>{
    if (/^## (ADDED|MODIFIED|REMOVED|RENAMED) Requirements/.test(l)) { if (cur) { out.push(cur); cur = null; } section = l.slice(3).split(" ")[0]; return; }
    if (l.startsWith("### Requirement: ")) { if (cur) out.push(cur); cur = { section, title: l.slice(17).trim(), lines: [l] }; }
    else if (cur) cur.lines.push(l);
  });
  if (cur) out.push(cur);
  return out.map(b => { const text = b.lines.join("\n"); const body = text.split(/^#### Scenario:/m)[0]; return { section: b.section, title: b.title, bodyLen: body.length }; });
}
const files = walk("openspec/changes/archive", []);
let modLong = 0, addLong = 0, total = 0; const samples = [];
for (const f of files) {
  for (const r of parse(f)) {
    total++;
    if (r.bodyLen > 500) {
      if (r.section === "MODIFIED") { modLong++; if (samples.length < 8) samples.push("MODIFIED " + r.bodyLen + " | " + path.relative("openspec/changes/archive", f) + " | " + r.title); }
      if (r.section === "ADDED") { addLong++; if (samples.length < 16) samples.push("ADDED " + r.bodyLen + " | " + path.relative("openspec/changes/archive", f) + " | " + r.title); }
    }
  }
}
const mainFiles = walk("openspec/specs", []);
let mainLong = 0, mainTotal = 0;
for (const f of mainFiles) { for (const r of parse(f)) { mainTotal++; if (r.bodyLen > 500) mainLong++; } }
console.log(JSON.stringify({ archiveFiles: files.length, deltaRequirements: total, modifiedOver500: modLong, addedOver500: addLong, mainRequirements: mainTotal, mainOver500: mainLong, samples }, null, 1));