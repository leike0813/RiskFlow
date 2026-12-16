const fs = require("node:fs");
const src = JSON.parse(fs.readFileSync(".scratch/simplify-risk-workflow/03-delta-F.json", "utf8"));
const cap = "domain/material-catalog-and-project-adoption";
const entry = JSON.parse(JSON.stringify(src[cap]));
delete entry.modified["MAT-R09 公共批次上传复用系统归属与既有作业"];
const anchor = "归位 MUST NOT 改变各命令既有的权限、幂等、事务与审计边界。";
const replacement = "导入入口 MUST 按对象层级分开登记并沿统一命名口径，MUST NOT 由同一入口产生两类对象；归位 MUST NOT 改变各命令既有的权限、幂等、事务与审计边界。";
let patched = 0;
entry.added = entry.added.map((text) => {
  if (text.includes(anchor) && !text.includes("按对象层级分开登记")) { patched++; return text.replace(anchor, replacement); }
  return text;
});
if (patched !== 1) { console.error("未能唯一定位 MAT-R11 锚点，patched=" + patched); process.exit(1); }
fs.writeFileSync(".scratch/simplify-risk-workflow/03-delta-F2.json", JSON.stringify({ [cap]: entry }, null, 2) + "\n");
console.log("已写出 03-delta-F2.json；MAT-R09 改写已移除，MAT-R11 已补对象层级与命名口径条款");