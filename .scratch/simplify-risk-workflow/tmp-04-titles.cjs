const fs = require('fs');
const path = require('path');
const root = 'openspec/changes/04-establish-evaluation-units-and-bindings/specs';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(root).filter((f) => f.endsWith('spec.md')).sort();
let total = 0;
for (const f of files) {
  const cap = f.slice(root.length + 1, -9);
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  let section = '';
  const out = [];
  for (const l of lines) {
    if (l.startsWith('## ')) section = l.slice(3).replace(' Requirements', '');
    else if (l.startsWith('### Requirement: ')) out.push(section + ' | ' + l.slice(16));
  }
  total += out.length;
  console.log('\n### ' + cap + ' (' + out.length + ')');
  out.forEach((o) => console.log('  ' + o));
}
console.log('\nTOTAL=' + total + ' FILES=' + files.length);