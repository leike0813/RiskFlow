/* ==========================================================================
   广白区间盾构隧道工程（合成案例数据 · 待甲方复核）
   原型只在本地改视图状态：决定、编辑与发布都不发起任何写操作。
   口径来源：.scratch/simplify-risk-workflow/issues/11-full-view-shape.md、
   14-b5-b6-response-approval.md（四个审批点与审计字段）、07-role-mapping.md（三级权限）。
   ========================================================================== */

window.RF_FULL_DATA = {
  project: { id: 'PRJ-GB-2026', name: '广白区间盾构隧道工程' },
  viewer: { name: '陈工', role: '项目管理员' },
  superViewer: { name: '王总监', role: '最高系统管理员' },

  units: [
    { id: 'U1', name: '下穿铁路段' },
    { id: 'U2', name: '富水砂层段' },
    { id: 'U3', name: '始发井近接段' }
  ],
  processes: [
    { id: 'PR1', name: '盾构掘进' },
    { id: 'PR2', name: '同步注浆' },
    { id: 'PR3', name: '管片拼装' },
    { id: 'PR4', name: '换刀作业' }
  ],

  /* 审批点：前四个是审批，预警确认是已读接管。 */
  decisionPoints: [
    { id: 'accept', label: '识别验收', blocking: true, note: '未验收的识别候选不能进入评估' },
    { id: 'score', label: '评分接受', blocking: true, note: '未接受的评分不能形成风险等级' },
    { id: 'disposal', label: '处置采纳与关闭', blocking: false, note: '决定前原方案继续有效' },
    { id: 'calibration', label: '校准批准', blocking: false, note: '未批准前规则不变' },
    { id: 'ack', label: '预警确认', blocking: false, note: '已读接管，不是审批' }
  ],

  /* state: pending 待决定 | superseded 目标版本已被取代 | approved | returned | ack 已读 */
  decisions: [
    {
      id: 'D-01', point: 'accept', riskId: 'R-01',
      title: '下穿铁路段 · 盾构掘进 识别分组验收',
      subject: '识别分组 · IDG-20261208-01@v1',
      unitId: 'U1', processId: 'PR1',
      submitter: '林工', submittedAt: '2026-12-08 08:45',
      summary: '识别出 2 项风险，并提出 1 项现场核实问题。',
      evidence: [
        ['识别批次', 'RUN-20261208-01'],
        ['依据资料', 'DOC-01 / DOC-02 / DOC-03'],
        ['适用机理', 'M-PUB-01 v1.4、M-PRJ-01 prj-v1.0'],
        ['未覆盖', '同步注浆（缺专项方案）']
      ],
      state: 'pending'
    },
    {
      id: 'D-02', point: 'score', riskId: 'R-01',
      title: 'R-01 评分接受（已评 3/3 项）',
      subject: '评估记录 · ASSESS-20261208-01@v1',
      unitId: 'U1', processId: 'PR1',
      submitter: '林工', submittedAt: '2026-12-08 09:05',
      summary: '按 METH-SYS-01 v2.1 / W-2026Q4 评为二级 · 较大风险。',
      evidence: [
        ['快照', 'SNAP-U1-PR1-0809'],
        ['适用方法', 'METH-SYS-01 v2.1 / W-2026Q4'],
        ['依据原文', '详勘报告 4.2.1 节；轨面监测表 GD-04']
      ],
      state: 'pending'
    },
    {
      id: 'D-03', point: 'score', riskId: 'R-02',
      title: 'R-02 评分接受（已评 2/3 项）',
      subject: '评估记录 · ASSESS-20261208-02@v1',
      unitId: 'U1', processId: 'PR1',
      submitter: '林工', submittedAt: '2026-12-08 09:07',
      summary: '缺本班土仓压力与推力实测，定级不成立。',
      evidence: [
        ['缺项', '本班土仓压力与推进推力实测波动'],
        ['规则', '要求实测值的指标缺本班记录时，须补证后方可正式定级'],
        ['来源原文', '下穿京广铁路段盾构掘进专项施工方案 3.4 节']
      ],
      state: 'pending'
    },
    {
      id: 'D-04', point: 'disposal', riskId: 'R-01',
      title: 'R-01 处置方案采纳',
      subject: '处置方案 · DPOS-20261208-01@v1',
      unitId: 'U1', processId: 'PR1',
      submitter: '林工', submittedAt: '2026-12-08 09:20',
      summary: '加密轨面复测、控制掘进速度、穿越段二次补注。',
      evidence: [
        ['完成条件', '连续 3 天轨面日沉降速率 ≤ 1.0mm/d'],
        ['决定前', '原方案继续有效，操作员可继续登记执行与反馈']
      ],
      state: 'pending'
    },
    {
      id: 'D-05', point: 'disposal', riskId: 'R-05',
      title: 'R-05 处置变更采纳（复核频次 每 2 小时 → 每 4 小时）',
      subject: '处置变更 · CHG-20261208-01@v1',
      unitId: 'U2', processId: 'PR2',
      submitter: '林工', submittedAt: '2026-12-08 08:15',
      summary: '申请把管片上浮复核频次由每 2 小时调整为每 4 小时。',
      evidence: [
        ['原方案', '每 2 小时复核一次（生效中）'],
        ['申请变更', '每 4 小时复核一次'],
        ['决定前', '原方案继续有效']
      ],
      state: 'pending'
    },
    {
      id: 'D-06', point: 'disposal', riskId: 'R-03',
      title: 'R-03 处置任务关闭',
      subject: '处置任务 · DTASK-20261207-02@v1',
      unitId: 'U2', processId: 'PR1',
      submitter: '林工', submittedAt: '2026-12-08 10:02',
      summary: '操作员已登记本轮措施完成；关闭由管理员执行。',
      evidence: [
        ['本轮措施', '同步注浆压力复核、盾尾渗水封堵'],
        ['登记性质', '事实记录，不触发自动关闭']
      ],
      state: 'pending'
    },
    {
      id: 'D-07', point: 'calibration', riskId: null,
      title: 'W-2026Q4 评分校准建议批准',
      subject: '校准建议 · CAL-2026Q4-01@v1',
      unitId: null, processId: null,
      submitter: '林工', submittedAt: '2026-12-07 17:20',
      summary: '建议把富水砂层段涌水后果分值上调一档。',
      evidence: [
        ['影响范围', 'W-2026Q4 适用规则集'],
        ['决定前', '规则不变，不影响在办业务']
      ],
      state: 'pending'
    },
    {
      id: 'D-08', point: 'accept', riskId: 'R-04',
      title: 'R-04 识别分组验收',
      subject: '识别分组 · IDG-20261206-02@v2',
      unitId: 'U3', processId: 'PR1',
      submitter: '林工', submittedAt: '2026-12-08 09:40',
      summary: '操作员撤回后以新版本重提，本版本已被取代。',
      evidence: [
        ['撤回时间', '2026-12-08 09:38'],
        ['重提版本', 'IDG-20261206-02@v3']
      ],
      state: 'superseded'
    },
    {
      id: 'D-09', point: 'accept', riskId: 'R-04',
      title: 'R-04 识别分组验收',
      subject: '识别分组 · IDG-20261206-02@v3',
      unitId: 'U3', processId: 'PR1',
      submitter: '林工', submittedAt: '2026-12-08 09:41',
      summary: '补充管线保护报告 2.1 节后重提。',
      evidence: [
        ['识别批次', 'RUN-20261206-02'],
        ['补充依据', '管线保护报告 2.1 节']
      ],
      state: 'pending'
    },
    {
      id: 'D-10', point: 'ack', riskId: 'R-03',
      title: 'JC-14 红色监测预警确认',
      subject: '预警 · WARN-20261208-01@v1',
      unitId: 'U2', processId: 'PR1',
      submitter: '监测接入', submittedAt: '2026-12-08 09:30',
      summary: '累计 -28.6mm，超报警值 25mm；盾尾渗水 12 L/min。',
      evidence: [
        ['观测点', 'JC-14'],
        ['日变化', '-6.4mm/d'],
        ['性质', '已读接管，不改变任何对象版本']
      ],
      state: 'pending'
    }
  ],

  /* 治理对象：editable 决定能否在详情里编辑；只读对象在界面上明确标注。 */
  governance: [
    {
      id: 'sources', label: '风险源清单',
      objects: [
        {
          id: 'RS-01', name: '富水砂层涌水风险源', version: 'v0.3', status: 'draft', editable: true,
          owner: '林工', updated: '2026-12-08 09:10',
          summary: '富水砂层段掘进时涌水与地表沉降的触发条件草案。',
          fields: [['适用地层', '富水砂层'], ['关联机理', 'M-PUB-02 v2.0'], ['来源', '详勘报告 4.3 节']],
          edits: [
            { key: 'name', label: '名称', type: 'text', value: '富水砂层涌水风险源' },
            { key: 'scope', label: '适用范围', type: 'textarea', value: '富水砂层段盾构掘进与同步注浆。' },
            { key: 'threshold', label: '触发阈值', type: 'text', value: '单日涌水量 > 5 m³/h' }
          ],
          history: []
        },
        {
          id: 'RS-02', name: '下穿既有铁路路基沉降风险源', version: 'v1.2', status: 'published', editable: false,
          owner: '陈工', updated: '2026-11-26 15:00',
          summary: '已发布版本，只读；修订需另提新版本。',
          fields: [['适用地层', '上软下硬复合地层'], ['关联机理', 'M-PUB-01 v1.4'], ['来源', '专项施工方案 3.4 节']],
          history: [['v1.2', '2026-11-26 15:00', '陈工', '已发布']]
        }
      ]
    },
    {
      id: 'scoring', label: '评分规则',
      objects: [
        {
          id: 'RULE-01', name: '项目评分规则修订', version: 'prj-v0.2', status: 'draft', editable: true,
          owner: '林工', updated: '2026-12-07 17:20',
          summary: '配合 W-2026Q4 校准建议的项目级评分规则修订草案。',
          fields: [['适用规则集', 'W-2026Q4'], ['关联校准', 'CAL-2026Q4-01@v1'], ['状态', '待项目管理员发布']],
          edits: [
            { key: 'name', label: '名称', type: 'text', value: '项目评分规则修订' },
            { key: 'rule', label: '规则正文', type: 'textarea', value: '涌水后果分值按实测涌水量分档；缺本班实测值时不得定级。' },
            { key: 'weight', label: '后果权重', type: 'text', value: '0.35' }
          ],
          history: []
        },
        {
          id: 'RULE-00', name: '系统评分规则', version: 'v2.1', status: 'published', editable: false,
          owner: '王总监', updated: '2026-10-30 10:00',
          summary: '已发布版本，只读。',
          fields: [['适用方法', 'METH-SYS-01 v2.1'], ['维护方', '最高系统管理员']],
          history: [['v2.1', '2026-10-30 10:00', '王总监', '已发布']]
        }
      ]
    },
    {
      id: 'indicators', label: '指标体系与量化标准',
      objects: [
        {
          id: 'IND-01', name: '轨面沉降量化标准', version: 'v0.4', status: 'draft', editable: true,
          owner: '林工', updated: '2026-12-08 08:30',
          summary: '下穿铁路段轨面沉降的报警值、控制值与日变化率。',
          fields: [['报警值', '25mm'], ['控制值', '30mm'], ['日变化率', '≤ 1.0mm/d']],
          edits: [
            { key: 'name', label: '名称', type: 'text', value: '轨面沉降量化标准' },
            { key: 'alarm', label: '报警值', type: 'text', value: '25mm' },
            { key: 'rate', label: '日变化率', type: 'text', value: '≤ 1.0mm/d' }
          ],
          history: []
        },
        {
          id: 'IND-00', name: '通用监测指标体系', version: 'v1.0', status: 'published', editable: false,
          owner: '王总监', updated: '2026-09-12 09:00',
          summary: '已发布版本，只读。',
          fields: [['指标数', '26 项'], ['维护方', '最高系统管理员']],
          history: [['v1.0', '2026-09-12 09:00', '王总监', '已发布']]
        }
      ]
    },
    {
      id: 'measures', label: '措施库',
      objects: [
        {
          id: 'MEAS-01', name: '穿越段二次补注', version: 'v0.2', status: 'draft', editable: true,
          owner: '林工', updated: '2026-12-08 09:20',
          summary: '下穿铁路段穿越段二次补注措施草案。',
          fields: [['适用风险', 'R-01'], ['完成条件', '连续 3 天轨面日沉降速率 ≤ 1.0mm/d']],
          edits: [
            { key: 'name', label: '名称', type: 'text', value: '穿越段二次补注' },
            { key: 'detail', label: '措施内容', type: 'textarea', value: '掘进通过后 24 小时内二次补注，注浆压力不超过 0.3MPa。' }
          ],
          history: []
        },
        {
          id: 'MEAS-00', name: '通用措施库', version: 'v3.0', status: 'published', editable: false,
          owner: '王总监', updated: '2026-08-01 09:00',
          summary: '已发布版本，只读。',
          fields: [['措施数', '118 条'], ['维护方', '最高系统管理员']],
          history: [['v3.0', '2026-08-01 09:00', '王总监', '已发布']]
        }
      ]
    },
    {
      id: 'matrix', label: '风险矩阵',
      objects: [
        {
          id: 'MAT-01', name: '项目风险矩阵', version: 'v1.0', status: 'published', editable: false,
          owner: '陈工', updated: '2026-11-02 14:00',
          summary: 'P/C 确定性计算矩阵，只读；等级映射不可手工改写。',
          fields: [['等级映射', '一级 重大 / 二级 较大 / 三级 一般 / 四级 低'], ['计算方式', 'P × C 确定性计算']],
          history: [['v1.0', '2026-11-02 14:00', '陈工', '已发布']]
        }
      ]
    }
  ],

  members: [
    {
      id: 'M-01', name: '林工', account: 'lin.gong', role: 'operator',
      scopes: ['U1', 'U2', 'U3'],
      note: '操作员按禁令清单限制；可提交，提交即冻结为不可变对象版本。'
    },
    {
      id: 'M-02', name: '陈工', account: 'chen.gong', role: 'admin',
      scopes: ['U1', 'U2', 'U3'],
      note: '项目管理员拥有完整动作权限；同一工程内只担任一个工程角色。'
    },
    {
      id: 'M-03', name: '周工', account: 'zhou.gong', role: 'admin',
      scopes: ['U2', 'U3'],
      note: '项目管理员；空间范围限于富水砂层段与始发井近接段。'
    }
  ],

  /* 审计记录：提交人、决定人、对象版本、决定结果、理由、时间。 */
  auditSources: ['识别运行', '评估运行', '处置', '校准', '治理发布', '系统管理', '助手任务'],
  audit: [
    {
      id: 'AUD-01', time: '2026-12-08 09:41', activity: '提交识别分组', source: '识别运行',
      actor: '林工', result: '成功', resultTone: 'success',
      subject: '识别分组 · IDG-20261206-02@v3',
      detail: [
        ['活动编号', 'AUD-01'], ['提交人', '林工'], ['决定人', '—'],
        ['对象版本', 'IDG-20261206-02@v3'], ['决定结果', '待决定'], ['理由', '—'],
        ['记录时间', '2026-12-08 09:41:07'], ['写入时间', '2026-12-08 09:41:08']
      ]
    },
    {
      id: 'AUD-02', time: '2026-12-08 09:38', activity: '撤回识别分组', source: '识别运行',
      actor: '林工', result: '已被替代', resultTone: 'neutral',
      subject: '识别分组 · IDG-20261206-02@v2',
      detail: [
        ['活动编号', 'AUD-02'], ['提交人', '林工'], ['决定人', '—'],
        ['对象版本', 'IDG-20261206-02@v2'], ['决定结果', '已被替代'], ['理由', '操作员撤回并以新版本重提'],
        ['记录时间', '2026-12-08 09:38:22'], ['写入时间', '2026-12-08 09:38:23']
      ]
    },
    {
      id: 'AUD-03', time: '2026-12-08 09:20', activity: '提交处置方案', source: '处置',
      actor: '林工', result: '成功', resultTone: 'success',
      subject: '处置方案 · DPOS-20261208-01@v1',
      detail: [
        ['活动编号', 'AUD-03'], ['提交人', '林工'], ['决定人', '—'],
        ['对象版本', 'DPOS-20261208-01@v1'], ['决定结果', '待决定'], ['理由', '—'],
        ['记录时间', '2026-12-08 09:20:15'], ['写入时间', '2026-12-08 09:20:16']
      ]
    },
    {
      id: 'AUD-04', time: '2026-12-08 09:05', activity: '提交评分', source: '评估运行',
      actor: '林工', result: '成功', resultTone: 'success',
      subject: '评估记录 · ASSESS-20261208-01@v1',
      detail: [
        ['活动编号', 'AUD-04'], ['提交人', '林工'], ['决定人', '—'],
        ['对象版本', 'ASSESS-20261208-01@v1'], ['决定结果', '待决定'], ['理由', '—'],
        ['记录时间', '2026-12-08 09:05:41'], ['写入时间', '2026-12-08 09:05:42']
      ]
    },
    {
      id: 'AUD-05', time: '2026-12-07 18:02', activity: '接受评分', source: '评估运行',
      actor: '陈工', result: '成功', resultTone: 'success',
      subject: '评估记录 · ASSESS-20261207-03@v1',
      detail: [
        ['活动编号', 'AUD-05'], ['提交人', '林工'], ['决定人', '陈工'],
        ['对象版本', 'ASSESS-20261207-03@v1'], ['决定结果', '批准'], ['理由', '—'],
        ['记录时间', '2026-12-07 18:02:09'], ['写入时间', '2026-12-07 18:02:10']
      ]
    },
    {
      id: 'AUD-06', time: '2026-12-07 17:20', activity: '提交校准建议', source: '校准',
      actor: '林工', result: '成功', resultTone: 'success',
      subject: '校准建议 · CAL-2026Q4-01@v1',
      detail: [
        ['活动编号', 'AUD-06'], ['提交人', '林工'], ['决定人', '—'],
        ['对象版本', 'CAL-2026Q4-01@v1'], ['决定结果', '待决定'], ['理由', '—'],
        ['记录时间', '2026-12-07 17:20:33'], ['写入时间', '2026-12-07 17:20:34']
      ]
    },
    {
      id: 'AUD-07', time: '2026-12-07 11:20', activity: '发布规则集', source: '治理发布',
      actor: '陈工', result: '成功', resultTone: 'success',
      subject: '适用规则集 · W-2026Q4@v1',
      detail: [
        ['活动编号', 'AUD-07'], ['提交人', '陈工'], ['决定人', '陈工'],
        ['对象版本', 'W-2026Q4@v1'], ['决定结果', '已发布'], ['理由', '—'],
        ['记录时间', '2026-12-07 11:20:02'], ['写入时间', '2026-12-07 11:20:03']
      ]
    },
    {
      id: 'AUD-08', time: '2026-12-06 16:40', activity: '读取审计台账', source: '系统管理',
      actor: '周工', result: '未获授权', resultTone: 'failed',
      subject: '审计台账 · 全部活动',
      detail: [
        ['活动编号', 'AUD-08'], ['提交人', '—'], ['决定人', '—'],
        ['对象版本', '—'], ['决定结果', '未获授权'], ['理由', '读审计与追溯仅项目管理员与最高系统管理员可用'],
        ['记录时间', '2026-12-06 16:40:18'], ['写入时间', '2026-12-06 16:40:19']
      ]
    }
  ],

  /* 同屏追溯检查器：八段链，absent 表示该主体在这一段没有可证明的边。 */
  risks: [
    {
      id: 'R-01', name: '下穿京广铁路路基超限沉降风险', level: 2,
      unitId: 'U1', processId: 'PR1',
      conclusion: '二级 · 较大风险；处置方案待决定，决定前原方案继续有效。',
      evidence: [
        ['识别批次', 'RUN-20261208-01'],
        ['评估批次', 'ASSESS-20261208-01'],
        ['快照', 'SNAP-U1-PR1-0809'],
        ['适用方法', 'METH-SYS-01 v2.1 / W-2026Q4']
      ],
      chain: [
        { order: 1, kind: '资料', id: 'DOC-01@v3', name: '广白区间详勘地质报告与工程概况', present: true },
        { order: 2, kind: '工序', id: 'PR1', name: '盾构掘进 · 下穿铁路段', present: true },
        { order: 3, kind: '机理', id: 'M-PUB-01@v1.4', name: '复合地层盾构下穿既有铁路路基沉降机理', present: true },
        { order: 4, kind: '记录', id: 'RUN-20261208-01', name: '识别运行 · 已完成', present: true },
        { order: 5, kind: '评估', id: 'ASSESS-20261208-01@v1', name: '二级 · 较大风险', present: true },
        { order: 6, kind: '预警', id: '—', name: '该主体暂无可证明的追溯链边', present: false },
        { order: 7, kind: '处置', id: 'DPOS-20261208-01@v1', name: '处置方案待决定', present: true },
        { order: 8, kind: '偏差', id: '—', name: '该主体暂无可证明的追溯链边', present: false }
      ]
    },
    {
      id: 'R-03', name: '富水砂层盾构掘进地表沉降与涌水风险', level: 3,
      unitId: 'U2', processId: 'PR1',
      conclusion: '三级 · 一般风险（按 12 月 7 日基准）；今日监测越限尚未纳入新评估。',
      evidence: [
        ['评估批次', 'ASSESS-20261207-03'],
        ['快照', 'SNAP-U2-PR1-0718'],
        ['今日观测', 'JC-14 累计 -28.6mm，超报警值 25mm']
      ],
      chain: [
        { order: 1, kind: '资料', id: 'DOC-01@v3', name: '广白区间详勘地质报告与工程概况', present: true },
        { order: 2, kind: '工序', id: 'PR1', name: '盾构掘进 · 富水砂层段', present: true },
        { order: 3, kind: '机理', id: 'M-PUB-02@v2.0', name: '富水砂层掘进涌水与地表沉降机理', present: true },
        { order: 4, kind: '记录', id: 'RUN-20261207-05', name: '识别运行 · 已完成', present: true },
        { order: 5, kind: '评估', id: 'ASSESS-20261207-03@v1', name: '三级 · 一般风险', present: true },
        { order: 6, kind: '预警', id: 'WARN-20261208-01@v1', name: 'JC-14 红色监测预警', present: true },
        { order: 7, kind: '处置', id: 'DTASK-20261207-02@v1', name: '本轮措施已登记，待关闭', present: true },
        { order: 8, kind: '偏差', id: '—', name: '该主体暂无可证明的追溯链边', present: false }
      ]
    }
  ],

  /* 系统管理六项，入口归一；只有最高系统管理员可进入。 */
  ops: {
    accounts: [
      { account: 'lin.gong', name: '林工', status: '启用', firstLogin: '否', publicMaterial: '否' },
      { account: 'chen.gong', name: '陈工', status: '启用', firstLogin: '否', publicMaterial: '是' },
      { account: 'zhou.gong', name: '周工', status: '启用', firstLogin: '是', publicMaterial: '否' },
      { account: 'wang.zongjian', name: '王总监', status: '启用', firstLogin: '否', publicMaterial: '是' }
    ],
    projects: [
      { id: 'PRJ-GB-2026', name: '广白区间盾构隧道工程', access: '已开通', owner: '陈工' },
      { id: 'PRJ-LS-2026', name: '兰山区间盾构隧道工程', access: '已暂停', owner: '周工' }
    ],
    sources: [
      { id: 'SRC-01', name: '监测接入 · JC 序列', kind: '实时监测', status: '正常', last: '2026-12-08 09:30' },
      { id: 'SRC-02', name: '资料库 · DOC 序列', kind: '文档', status: '正常', last: '2026-12-08 08:40' },
      { id: 'SRC-03', name: '盾构掘进参数', kind: '设备参数', status: '未接入', last: '—' }
    ],
    health: [
      { item: 'RUN-20261208-02', state: '运行中', note: '机理草拟 · 已用 4 分 12 秒' },
      { item: 'RUN-20261208-01', state: '已完成', note: '识别运行 · 2 项风险' },
      { item: '模型服务', state: '正常', note: '最近一次调用 09:41' },
      { item: '待决定队列', state: '正常', note: '10 项待处理' }
    ],
    models: [
      { id: 'MDL-01', name: '识别模型', version: 'v4.2', state: '生效中', released: '2026-11-18' },
      { id: 'MDL-02', name: '评估模型', version: 'v3.0', state: '生效中', released: '2026-10-09' },
      { id: 'MDL-03', name: '校准模型', version: 'v1.1', state: '已停用', released: '2026-06-30' }
    ],
    backup: {
      absent: '暂无可查看的备份策略或恢复点',
      fields: [['策略版本', '未提供'], ['覆盖范围', '未提供'], ['频率与保留', '未提供'], ['发布审计', '未提供']],
      restore: '当前没有可列出的恢复点，也没有可执行的恢复操作'
    },
    workflows: [
      {
        id: 'WF-01', title: '风险识别工作流', code: 'wf-identify@v3', effective: 'cfg-2026-11-02',
        stage: '识别',
        prompts: [
          { key: 'system', label: '系统提示', value: '只依据已登记资料与适用机理输出识别候选，不得补写未登记事实。' },
          { key: 'question', label: '现场核实问题', value: '对无法从资料证明的条件提出核实问题。' }
        ],
        params: [
          { key: 'maxCandidates', label: '候选上限', value: 8, def: 8, max: 20 },
          { key: 'temperature', label: '温度', value: 0.2, def: 0.2, max: 1 }
        ],
        history: [
          { version: 'cfg-2026-11-02', time: '2026-11-02 14:20', actor: '王总监', result: '已发布' },
          { version: 'cfg-2026-09-15', time: '2026-09-15 10:05', actor: '王总监', result: '已发布' }
        ]
      },
      {
        id: 'WF-02', title: '风险评估工作流', code: 'wf-assess@v2', effective: 'cfg-2026-10-09',
        stage: '评估',
        prompts: [
          { key: 'system', label: '系统提示', value: '按适用方法逐项评分；缺实测值的指标不得定级。' }
        ],
        params: [
          { key: 'maxRetries', label: '重试上限', value: 2, def: 2, max: 5 }
        ],
        history: [
          { version: 'cfg-2026-10-09', time: '2026-10-09 09:30', actor: '王总监', result: '已发布' }
        ]
      },
      {
        id: 'WF-03', title: '处置建议生成', code: 'wf-disposal@v1', effective: 'cfg-2026-08-01',
        stage: '处置',
        prompts: [
          { key: 'system', label: '系统提示', value: '从措施库选措，不生成库外措施。' }
        ],
        params: [
          { key: 'maxMeasures', label: '措施上限', value: 5, def: 5, max: 10 }
        ],
        history: [
          { version: 'cfg-2026-08-01', time: '2026-08-01 09:00', actor: '王总监', result: '已发布' }
        ]
      }
    ]
  },

  /* 右侧停靠区：单会话 Agent harness。 */
  session: {
    title: '下穿铁路段 · 盾构掘进 风险识别',
    status: '已完成',
    step: '识别已完成：2 项风险，1 项现场核实问题。',
    result: '本范围清单已更新；同期同步注浆因缺专项方案本次未覆盖。',
    origin: { unitId: 'U1', processId: 'PR1', label: '返回「下穿铁路段 · 盾构掘进」' },
    messages: [
      { kind: 'user', time: '08:38', text: '对下穿铁路段 · 盾构掘进启动风险识别。' },
      { kind: 'thinking', time: '08:39', text: '轨面沉降余量仅 1.8mm 且属上软下硬断面，优先匹配路基沉降与刀盘偏磨两类机理。' },
      { kind: 'tool', time: '08:39', text: 'retrieve_document_chunks(DOC-01, DOC-02, DOC-03) → 6 段原文' },
      { kind: 'tool', time: '08:40', text: 'emit_identification_list(R-01, R-02) → 已写入本范围清单' },
      { kind: 'agent', time: '08:40', text: '识别出 2 项风险，并就第 218 环刀盘扭矩异常提出 1 项现场核实问题。' },
      { kind: 'agent', time: '08:41', text: '识别分组已提交，等待项目管理员验收。' }
    ]
  }
};
