const fs = require('fs');
const spec = fs.readFileSync('openspec/specs/data/agent-cleaning-and-partial-availability/spec.md', 'utf8');
const lines = spec.split('\n');
const start = lines.findIndex(l => l.startsWith('### Requirement: 识别准备只冻结已收口的可用输入'));
let end = start + 1;
while (end < lines.length && !lines[end].startsWith('#### Scenario:')) end++;
const body = lines.slice(start + 1, end).join('\n').trim();
console.log('main body length =', body.length);
const cands = {
  A_long: '纳入准备的每个 `sourceVersionRef` 按相同顺序对应一个精确资料段集合；在本单元没有任何可读段落的资料版本不进入本次准备、也不产生段集合条目，排除决定 MUST 指向集合内资料段。',
  A_mid: '纳入准备的每个 `sourceVersionRef` 按相同顺序对应一个精确资料段集合；本单元无可读段落的资料版本不进入本次准备，排除决定 MUST 指向集合内资料段。',
  A_short: '每个 `sourceVersionRef` 按相同顺序对应一个精确资料段集合；本单元无可读段落的资料版本不进入本次准备，排除决定 MUST 指向集合内资料段。',
  B_freeze: 'MUST 保存可由公共 `IdentificationPreparationSnapshotV1` Schema 完整解析的不可变快照并冻结可读段落清单；不可用文档全部段显式排除',
  C_head: '系统 MUST 实现 `identification-preparation` 冻结语义，消费复数',
};
const pairs = [
  ['每个 `sourceVersionRef` 按相同顺序对应一个精确资料段集合，排除决定 MUST 指向集合内资料段。', cands.A_short],
  ['MUST 保存可由公共 `IdentificationPreparationSnapshotV1` Schema 完整解析的不可变快照；不可用文档全部段显式排除', cands.B_freeze],
];
const apply = (list) => { let t = body; for (const [f, to] of list) { if (t.split(f).length !== 2) throw new Error('未命中: ' + f.slice(0, 20)); t = t.replace(f, to); } return t; };
console.log('A_short only =', apply([pairs[0]]).length);
console.log('A_short + B =', apply(pairs).length);
const head = ['系统 MUST 实现既有 `identification-preparation` 冻结语义，消费前置契约演进后的复数', cands.C_head];
console.log('A_short + B + C =', apply([head, ...pairs]).length);
console.log('A_mid + B + C =', apply([head, ['每个 `sourceVersionRef` 按相同顺序对应一个精确资料段集合，排除决定 MUST 指向集合内资料段。', cands.A_mid], pairs[1]]).length);