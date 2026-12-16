/* ==========================================================================
   四步走查原型（04 号票）数据
   广白区间盾构隧道工程（合成案例数据 · 待甲方复核）
   原型只读：所有动作只改本地视图状态，不连接后端、不发起任何写操作。
   口径来源：.scratch/simplify-risk-workflow/issues/04-walkthrough.md
   ========================================================================== */

window.RF_WALK = {
  project: { id: 'p-gb', name: '广白区间盾构隧道工程' },

  people: {
    operator: { name: '林工', role: '评估操作员' },
    admin: { name: '陈工', role: '项目管理员' },
    superAdmin: { name: '周工', role: '最高系统管理员' }
  },

  units: [
    { id: 'U1', name: '下穿铁路段', mileage: 'DK12+300 ~ DK12+520' },
    { id: 'U2', name: '富水砂层段', mileage: 'DK12+520 ~ DK12+880' },
    { id: 'U3', name: '始发井近接段', mileage: 'DK12+100 ~ DK12+300' }
  ],

  processes: [
    { id: 'PR1', name: '盾构掘进' },
    { id: 'PR2', name: '同步注浆' },
    { id: 'PR3', name: '管片拼装' },
    { id: 'PR4', name: '换刀作业' }
  ],

  /* 管理员在图形界面里匹配的结果；未列出的组合表示尚未匹配。 */
  matches: {
    'U1::PR1': true,
    'U1::PR2': true,
    'U2::PR1': true,
    'U2::PR2': true,
    'U2::PR4': true,
    'U3::PR1': true
  },

  matchSuggestion: {
    key: 'U1::PR4',
    why: 'DOC-02《下穿铁路段盾构掘进专项方案》提到 12 月中旬安排换刀，建议为下穿铁路段匹配「换刀作业」。'
  },

  /* 已匹配组合的缺项；未列出的组合视为资料与机理齐备。 */
  needs: {
    'U1::PR2': {
      materials: ['《下穿铁路段同步注浆专项方案》'],
      mechanisms: [],
      who: '项目管理员（陈工 / 周工）'
    },
    'U2::PR4': {
      materials: ['《富水砂层带压进仓换刀专项方案》'],
      mechanisms: ['M-PUB-02 富水砂层带压进仓换刀涌水机理 v1.1'],
      who: '项目管理员（陈工 / 周工）'
    }
  },

  mechanisms: [
    {
      id: 'M-PUB-01',
      name: '复合地层盾构下穿既有铁路路基沉降机理',
      version: 'v1.4',
      scope: '公共',
      applied: true,
      note: '已应用；适用于下穿铁路段与始发井近接段的掘进与注浆'
    },
    {
      id: 'M-PUB-02',
      name: '富水砂层带压进仓换刀涌水机理',
      version: 'v1.1',
      scope: '公共',
      applied: false,
      note: '尚未应用；采用后富水砂层段的换刀作业才具备识别条件'
    },
    {
      id: 'M-PRJ-01',
      name: '始发井近接既有管线沉降机理',
      version: 'prj-v0.2',
      scope: '项目级草稿',
      applied: true,
      note: '项目内可用；提请收入公共库需最高系统管理员批准'
    }
  ],

  materials: [
    { id: 'DOC-01', name: '广白区间详勘地质报告与工程概况', scope: '全部单元', state: '已解析' },
    { id: 'DOC-02', name: '下穿铁路段盾构掘进专项方案', scope: '下穿铁路段 · 盾构掘进', state: '已解析' },
    { id: 'DOC-03', name: '广白区间沉降监测日报（12-01 至 12-10）', scope: '下穿铁路段 / 富水砂层段 · 盾构掘进', state: '已解析' },
    { id: 'DOC-04', name: '下穿铁路段同步注浆专项方案', scope: '归属待确认', state: '未上传', missing: true }
  ],

  risks: [
    {
      id: 'R-01',
      title: '下穿京广铁路路基超限沉降风险',
      level: 2,
      confidence: '0.82',
      accept: '自动验收',
      basis: 'DOC-03 沉降监测日报 · M-PUB-01 v1.4',
      summary: 'DK12+410 路基沉降速率 1.8 mm/d，超过 0.5 mm/d 阈值。'
    },
    {
      id: 'R-02',
      title: '盾构姿态偏差导致管片错台风险',
      level: 3,
      confidence: '0.74',
      accept: '自动验收',
      basis: 'DOC-02 专项方案 · M-PUB-01 v1.4',
      summary: '掘进姿态偏差在允许值内，但管片拼装前需复核。'
    },
    {
      id: 'R-03',
      title: '同步注浆压力不足导致地表隆陷',
      level: 3,
      confidence: '0.61',
      accept: '待人工判断',
      basis: 'DOC-03 沉降监测日报 · M-PUB-01 v1.4',
      summary: '机理与资料都指向同步注浆，但被归入盾构掘进工序。',
      questionable: true
    }
  ],

  assessment: {
    riskId: 'R-01',
    record: 'ASSESS-20261208-01@v1',
    level: 2,
    p: 3,
    c: 4,
    matrix: 'MTX-2026Q1',
    method: 'METH-SYS-01 v2.1',
    weights: 'W-2026Q4',
    ruleSet: 'RS-GB-2026',
    indicators: [
      { name: '地表沉降速率', value: '1.8 mm/d', limit: '阈值 0.5 mm/d', source: 'DOC-03 第 2 页「DK12+410 路基沉降速率 1.8 mm/d」', state: '实测' },
      { name: '路基累计沉降', value: '6.2 mm', limit: '阈值 5 mm', source: 'DOC-03 第 2 页「累计沉降 6.2 mm」', state: '实测' },
      { name: '列车通过频次', value: '每日 42 列', limit: '事实项', source: 'DOC-01 3.2 节「下穿段日均通过 42 列」', state: '资料事实' },
      { name: '注浆压力', value: '缺实测', limit: '方法要求实测值', source: '尚未取得', state: '暂评' }
    ],
    boundary: '注浆压力按暂评处理：若实测达标且连续 24 小时沉降速率回落至 0.5 mm/d 以内，等级可能降为三级；当前保留二级并标注暂评。',
    quote: 'DOC-01 3.2 节：「下穿段地层为粉质黏土与砂层互层，地下水位高于路基基底 2.4 m。」'
  },

  siteQuestion: {
    text: '12-08 夜班是否按 2 小时频次完成沉降观测？',
    why: '该事实决定「监测执行」指标的取值，会改变 P 值。',
    who: '操作员可以回答；本人核实的事实可作为现场反馈使用，附件可选。',
    share: '同一范围内依赖该事实的判断共用这一次回答。'
  },

  decisions: [
    {
      id: 'D-01',
      point: '评分接受',
      subject: '评估记录 · ASSESS-20261208-01@v1',
      title: '接受 R-01 的二级评分',
      submitter: '林工',
      submittedAt: '2026-12-08 09:20',
      summary: '二级 · 较大风险；注浆压力暂评，已标注定级边界。',
      state: 'pending',
      dependsOn: null
    },
    {
      id: 'D-02',
      point: '处置采纳',
      subject: '处置方案 · DPOS-20261208-01@v1',
      title: '采纳 R-01 的处置方案',
      submitter: '林工',
      submittedAt: '2026-12-08 10:05',
      summary: '同步注浆压力与出土量控制 + 加密沉降观测；完成条件已写明。',
      state: 'pending',
      dependsOn: 'D-01'
    },
    {
      id: 'D-03',
      point: '处置变更',
      subject: '处置变更 · DPOS-20261208-01@v1 变更 1',
      title: '把沉降观测频次从每 2 小时改为每 1 小时',
      submitter: '林工',
      submittedAt: '2026-12-10 08:30',
      summary: '依据：12-09 夜班漏测 2 次，12-10 沉降速率回升至 1.2 mm/d。',
      state: 'pending',
      dependsOn: null,
      hiddenUntil: 'pass-2'
    }
  ],

  audit: [
    { time: '2026-12-08 08:45', activity: '提交识别分组', source: '识别运行', actor: '林工', result: '成功', subject: '识别分组 · IDG-20261208-01@v1' },
    { time: '2026-12-08 09:05', activity: '完成评估', source: '评估运行', actor: '系统', result: '成功', subject: '评估记录 · ASSESS-20261208-01@v1' }
  ],

  plan: {
    id: 'DPOS-20261208-01@v1',
    riskId: 'R-01',
    measures: [
      { id: 'M-01', name: '同步注浆压力与出土量控制', detail: '每环复核注浆压力与出土量', done: 12, total: 12, unit: '环' },
      { id: 'M-02', name: '加密地表沉降观测', detail: 'DB-01 路基沉降观测点，每 2 小时 1 次', done: 24, total: 24, unit: '次' }
    ],
    completion: '连续 24 小时沉降速率 ≤ 0.5 mm/d，且注浆压力达标',
    observation: { id: 'DB-01', name: 'DK12+410 路基沉降观测点', frequency: '每 2 小时 1 次' },
    latestLevel: { level: 2, at: '2026-12-09 12:00', record: 'ASSESS-20261209-01@v1' }
  },

  pass1: {
    window: '2026-12-09 12:00 至 2026-12-10 12:00',
    rate: '0.4 mm/d',
    pressure: '达标',
    met: true
  },

  pass2: {
    missCount: 2,
    missWhen: '2026-12-09 夜班',
    missWhy: '夜间施工照明故障，已恢复',
    rate: '1.2 mm/d',
    rateAt: '2026-12-10 06:00',
    newFrequency: '每 1 小时 1 次',
    basis: '漏测 2 次且沉降速率回升至 1.2 mm/d，原频次不足以反映夜间变化。',
    progress: { m1: '16 / 16 环', m2: '34 / 36 次' },
    latestLevel: { level: 2, at: '2026-12-10 07:30', record: 'ASSESS-20261210-01@v1' }
  },

  /* 右侧单会话助手：每步只呈现当前步骤、待回应的问题、结果与依据。 */
  dock: {
    'prep-match': { title: '辅助划分单元与工序', step: '已从 DOC-01、DOC-02 整理出 3 个单元与 4 个工序', result: '有一条匹配建议待你确认。', tools: [['读取资料', 'DOC-01 / DOC-02 正文'], ['整理单元', '按里程与地层分段'], ['匹配建议', '下穿铁路段 ↔ 换刀作业']] },
    'prep-mech': { title: '辅助编制项目级机理', step: '公共机理 2 条，项目级草稿 1 条', result: '项目级草稿可先在本项目使用。', tools: [['读取规范', '公共机理库'], ['起草机理', '始发井近接既有管线沉降机理']] },
    'prep-upload': { title: '解析新上传的资料', step: 'DOC-03 已解析，归属到两个单元的盾构掘进', result: '一份资料缺少明确归属，需要你确认。', tools: [['解析正文', 'DOC-03 沉降监测日报'], ['识别归属', '按单元与工序匹配']] },
    'prep-ready': { title: '判断哪些范围可以启动识别', step: '按单元 × 工序逐项核对四项识别基础', result: '4 个组合具备条件，2 个组合缺项。', tools: [['核对基础', '空间范围 / 匹配工序 / 适用机理 / 支持资料']] },
    'ident-result': { title: '识别运行已完成', step: 'RUN-20261208-01 · 识别出 3 项风险', result: '其中 1 项的工序归属存疑。', tools: [['检索机理', 'M-PUB-01 v1.4'], ['合并证据', 'DOC-02 / DOC-03']] },
    'assess-explain': { title: '评估已完成，有一处缺事实', step: 'ASSESS-20261208-01@v1 · 二级 · 较大风险', result: '「监测执行」指标缺一项现场事实，需要你回答。', tools: [['取值', '4 项指标'], ['矩阵映射', 'MTX-2026Q1']] },
    'admin-decide': { title: '有两项决定等你处理', step: '评分接受与处置采纳', result: '处置采纳要等评分接受之后才能决定。', tools: [['汇总待决', '按审批点分组']] },
    'response-exec': { title: '处置执行中', step: 'M-01 已复核 12 环，M-02 已观测 24 次', result: '完成条件尚未满足，继续执行。', tools: [['登记执行', '本地记录']] },
    'pass-1': { title: '完成条件已满足', step: '连续 24 小时沉降速率 0.4 mm/d，注浆压力达标', result: '可以登记本轮措施完成。', tools: [['核对条件', '沉降速率 / 注浆压力']] },
    'pass-2': { title: '出现一次偏差', step: '12-09 夜班漏测 2 次', result: '已记录偏差；如需调整观测频次，要提交变更。', tools: [['核对观测记录', 'DB-01 观测台账']] },
    'pass-2-decide': { title: '有一项变更等你决定', step: '观测频次每 2 小时 → 每 1 小时', result: '决定前原方案继续有效。', tools: [['汇总变更', '偏差与依据']] }
  }
};
