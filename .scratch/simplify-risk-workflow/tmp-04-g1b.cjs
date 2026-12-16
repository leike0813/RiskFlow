const fs = require('fs');
const src = '.scratch/simplify-risk-workflow/04-delta-G1.json';
const j = JSON.parse(fs.readFileSync(src, 'utf8'));
const reg = j['domain/engineering-context-source-registry'];
const from = '没有绑定行即未绑定，未绑定段落照旧可读而不被隐藏。';
const to = '没有绑定行即未绑定，未绑定段落照旧可读；绑到其它单元的段落只进入被绑单元的可读范围。';
if (reg.added[2].split(from).length !== 2) throw new Error('reg ADDED[2] 片段未命中');
reg.added[2] = reg.added[2].replace(from, to);
const ac = j['data/agent-cleaning-and-partial-availability'];
delete ac.modified['清洗准备冻结精确文档与监测输入'];
const orig = ac.modified['识别准备只冻结已收口的可用输入'];
const scn = orig.find(p => p[0].startsWith('- **WHEN** 四份资料的清洗任务完成'));
ac.modified['识别准备只冻结已收口的可用输入'] = [
  ['系统 MUST 实现既有 `identification-preparation` 冻结语义，消费前置契约演进后的复数', '系统 MUST 实现 `identification-preparation` 冻结语义，消费复数'],
  ['每个 `sourceVersionRef` 按相同顺序对应一个精确资料段集合，排除决定 MUST 指向集合内资料段。', '每个 `sourceVersionRef` 按相同顺序对应一个精确资料段集合；本单元无可读段落的资料版本不进入本次准备，排除决定 MUST 指向集合内资料段。'],
  scn,
];
fs.writeFileSync('.scratch/simplify-risk-workflow/04-delta-G1b.json', JSON.stringify(j, null, 2));
console.log('written G1b');