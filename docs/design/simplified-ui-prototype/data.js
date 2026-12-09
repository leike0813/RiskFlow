/* ==========================================================================
   RiskFlow 广白区间盾构隧道工程（合成案例数据）
   说明：本数据集为用于简化重构路径走查的合成业务数据，涵盖设计交接稿中全部六条走查情形。
   ========================================================================== */

window.RF_INITIAL_DATA = function createInitialData() {
  return {
    meta: {
      isSynthetic: true,
      syntheticLabel: '合成案例数据 · 广白区间盾构隧道工程',
      modelConcurrencyLimit: 1,
      openDecisions: {
        autoAssessOnAlert: '待定：是否按特定预警自动发起评估（当前由用户主动发起）',
        assistantQueuePolicy: '待定：自由对话与后台任务的单并发排队优先级',
        operatorDraftRuleCategories: '待定：评估操作员可在项目内起草的具体规则类别',
        falsePositiveFormalFlow: '待定：误识别纠正如何形成正式结论并回写识别基线'
      }
    },

    ui: {
      viewMode: 'simple',          // 'simple' | 'full'
      navCompact: false,
      navAutoCompact: false,       // 页面宽度不足时由 matchMedia 自动置为 true
      dockOpen: true,
      dockTab: 'assistant',        // 简洁模式固定 'assistant'；完整模式 'todo' | 'assistant'
      activePage: 'dashboard',     // dashboard | preparation | scope | identification | assessment | treatment | library | assistant | governance | members | audit
      activeUserId: 'u-lin',       // 默认评估操作员林工，可在顶栏切换陈工/周工/王总监
      selectedProjectId: 'p-gb',
      selectedUnitId: 'U1',
      selectedProcessId: 'PR1',
      selectedRiskId: 'R-01',      // 完整模式主从工作台当前选中风险
      selectedDocId: 'DOC-01',
      userMenuOpen: false,
      drawer: null,                // { type: 'excerpt' | 'falsePositive' | 'riskDetail', payload: ... }
      identTab: 'current',         // 'current' 本次结果 | 'history' 历史识别结果
      assessTab: 'current',        // 'current' 本次结果 | 'history' 历史评估结果
      libraryTab: 'project',       // 'project' 工程资料库 | 'public' 公共资料库
      inlineEvidenceRiskId: null,  // 评估页展开的就地补证风险 ID
      inlineQuestionRiskId: null,  // 识别页展开的现场提问 ID
      highlightRiskId: null,
      assistantInput: '',
      activeSessionId: 'RUN-20261208-02', // 助手当前会话：'CHAT' 或 agentRuns 中的运行编号
      scopeCellUnitId: 'U1',              // 「单元与工序」页当前正在配置的组合
      scopeCellProcessId: 'PR1',
      identificationCoverageMode: 'selected' // 'selected' | 'all'
    },

    users: [
      {
        id: 'u-lin',
        name: '林工',
        avatar: '林',
        title: '现场评估操作员',
        projectRole: 'operator',
        projectRoleLabel: '评估操作员',
        canCreateProject: false,
        isSuperAdmin: false,
        permissionsDesc: '开展识别与评估、就地补证、登记执行与漏测、提交处置方案/变更申请、草拟允许修订的项目规则'
      },
      {
        id: 'u-chen',
        name: '陈工',
        avatar: '陈',
        title: '项目总工（项目管理员）',
        projectRole: 'project_admin',
        projectRoleLabel: '项目管理员',
        canCreateProject: true,
        isSuperAdmin: false,
        permissionsDesc: '划分单元与工序匹配、采用机理与规范、直接采用处置方案、决定他人提交的方案与变更、提请机理入公共库'
      },
      {
        id: 'u-zhou',
        name: '周工',
        avatar: '周',
        title: '安全副总工（项目管理员）',
        projectRole: 'project_admin',
        projectRoleLabel: '项目管理员',
        canCreateProject: true,
        isSuperAdmin: false,
        permissionsDesc: '同为本项目管理员，用于承接并决定陈工或林工提交的方案、变更与规则修订（按身份排除自批）'
      },
      {
        id: 'u-wang',
        name: '王总监',
        avatar: '王',
        title: '集团风控中心（最高管理员）',
        projectRole: 'super_admin',
        projectRoleLabel: '最高管理员',
        canCreateProject: true,
        isSuperAdmin: true,
        permissionsDesc: '开通账号与建项资格、编制统一评估指标体系与方法、审阅并发布公共风险机理库'
      }
    ],

    projects: [
      {
        id: 'p-gb',
        name: '广白区间盾构隧道工程',
        code: 'PRJ-GB-2026',
        summary: '双线盾构区间全长 1.78km，依次穿越始发井近接民房燃气管线、京广铁路股道群及富水粗砂含水层。',
        ownerId: 'u-chen',
        createdAt: '2026-12-01 09:20',
        adoptedStandardId: 'STD-01',
        adoptedMethodId: 'METH-SYS-01',
        adoptedStandardDocIds: ['STD-DOC-01'],
        members: [
          { userId: 'u-chen', role: 'project_admin', grantedBy: 'u-wang', grantedAt: '2026-12-01 09:20' },
          { userId: 'u-zhou', role: 'project_admin', grantedBy: 'u-chen', grantedAt: '2026-12-01 10:05' },
          { userId: 'u-lin', role: 'operator', grantedBy: 'u-chen', grantedAt: '2026-12-01 10:12' }
        ]
      }
    ],

    units: [
      {
        id: 'U1',
        projectId: 'p-gb',
        name: '下穿铁路段',
        mileage: 'DK12+300 ~ DK12+520',
        description: '下穿既有京广铁路 4 条干线股道，隧道埋深 14.5m，上覆粉质黏土、下伏强风化花岗岩，属典型上软下硬复合地层。',
        updatedBy: '陈工',
        updatedAt: '2026-12-05 14:10'
      },
      {
        id: 'U2',
        projectId: 'p-gb',
        name: '富水砂层段',
        mileage: 'DK12+520 ~ DK12+880',
        description: '全断面中粗砂含水层，地下水头高度约 28m（水压 0.28MPa），渗透系数 18.5 m/d，地表临近城市次干道。',
        updatedBy: '陈工',
        updatedAt: '2026-12-05 14:15'
      },
      {
        id: 'U3',
        projectId: 'p-gb',
        name: '始发井近接段',
        mileage: 'DK12+100 ~ DK12+300',
        description: '盾构始发后前 200m，右侧 8m 处并行 DN400 中压燃气管线，左侧 12m 为 6 层砖混结构既有民房。',
        updatedBy: '陈工',
        updatedAt: '2026-12-05 14:18'
      }
    ],

    processes: [
      { id: 'PR1', name: '盾构掘进', phase: '主体掘进', note: '土压平衡掘进、刀盘切削与推进参数控制' },
      { id: 'PR2', name: '同步注浆', phase: '壁后填充', note: '盾尾同步注浆压力、浆液配比与二次补浆' },
      { id: 'PR3', name: '管片拼装', phase: '衬砌成环', note: '管片选型、螺栓紧固与环面止水条粘贴' },
      { id: 'PR4', name: '换刀作业', phase: '特殊工况', note: '带压或常压开仓检查与刀具更换' }
    ],

    /* 单元 × 工序匹配矩阵（P4）：记录匹配状态、关联资料和适用机理 */
    matrix: {
      'U1::PR1': {
        matched: true,
        docIds: ['DOC-01', 'DOC-02', 'DOC-03'],
        mechanismIds: ['M-PUB-01', 'M-PRJ-01'],
        missingItems: [],
        lastIdentifiedAt: '2026-12-08 08:40',
        identifiedRunId: 'RUN-20261208-01'
      },
      'U1::PR2': {
        matched: true,
        docIds: ['DOC-01'],
        mechanismIds: ['M-PUB-01'],
        missingItems: ['缺少《下穿铁路段同步注浆专项方案》（可留待以后补齐，不阻塞盾构掘进识别）'],
        lastIdentifiedAt: null,
        identifiedRunId: null
      },
      'U1::PR3': {
        matched: true,
        docIds: ['DOC-01', 'DOC-02'],
        mechanismIds: ['M-PUB-01'],
        missingItems: [],
        lastIdentifiedAt: null,
        identifiedRunId: null
      },
      'U1::PR4': {
        matched: false,
        docIds: [],
        mechanismIds: [],
        missingItems: [],
        lastIdentifiedAt: null,
        identifiedRunId: null
      },
      'U2::PR1': {
        matched: true,
        docIds: ['DOC-01', 'DOC-04', 'DOC-05'],
        mechanismIds: ['M-PUB-02'],
        missingItems: [],
        lastIdentifiedAt: '2026-12-07 16:30',
        identifiedRunId: 'RUN-20261207-04'
      },
      'U2::PR2': {
        matched: true,
        docIds: ['DOC-01', 'DOC-04'],
        mechanismIds: ['M-PUB-02'],
        missingItems: [],
        lastIdentifiedAt: '2026-12-07 16:30',
        identifiedRunId: 'RUN-20261207-04'
      },
      'U2::PR3': {
        matched: false,
        docIds: [],
        mechanismIds: [],
        missingItems: [],
        lastIdentifiedAt: null,
        identifiedRunId: null
      },
      'U2::PR4': {
        matched: true,
        docIds: ['DOC-01'],
        mechanismIds: [],
        missingItems: ['缺少《富水砂层带压进仓换刀专项方案》', '尚未绑定换刀工况适用机理'],
        lastIdentifiedAt: null,
        identifiedRunId: null
      },
      'U3::PR1': {
        matched: true,
        docIds: ['DOC-01', 'DOC-06'],
        mechanismIds: ['M-PUB-03'],
        missingItems: [],
        lastIdentifiedAt: '2026-12-06 15:10',
        identifiedRunId: 'RUN-20261206-02'
      },
      'U3::PR2': {
        matched: true,
        docIds: ['DOC-01', 'DOC-06'],
        mechanismIds: ['M-PUB-03'],
        missingItems: [],
        lastIdentifiedAt: null,
        identifiedRunId: null
      },
      'U3::PR3': { matched: false, docIds: [], mechanismIds: [], missingItems: [], lastIdentifiedAt: null, identifiedRunId: null },
      'U3::PR4': { matched: false, docIds: [], mechanismIds: [], missingItems: [], lastIdentifiedAt: null, identifiedRunId: null }
    },

    documents: [
      {
        id: 'DOC-01',
        scope: 'project',
        title: '广白区间详勘地质报告与工程概况（摘要版）',
        category: '工程勘察资料',
        unitIds: ['U1', 'U2', 'U3'],
        processIds: ['PR1', 'PR2', 'PR3', 'PR4'],
        uploadedBy: '陈工',
        uploadedAt: '2026-12-03 11:00',
        status: 'ready',
        excerpts: [
          {
            id: 'EX-01',
            clause: '第 4.2.1 节 · 下穿铁路段地层特征',
            text: 'DK12+300～DK12+520 段隧道拱顶以上 4.2m 为可塑状粉质黏土，下半断面侵入强风化花岗岩（单轴饱和抗压强度 18～32MPa），呈典型上软下硬复合断面；铁路轨面累计沉降控制标准为 10mm，报警值 7mm。'
          },
          {
            id: 'EX-02',
            clause: '第 5.1.3 节 · 富水砂层水文条件',
            text: 'DK12+520～DK12+880 段穿越全断面中粗砂层，承压水头埋深 1.8m，静止水压达 0.28MPa，渗透系数 K=18.5 m/d，开挖面自稳时间极短。'
          }
        ]
      },
      {
        id: 'DOC-02',
        scope: 'project',
        title: '下穿京广铁路段盾构掘进专项施工方案',
        category: '专项施工方案',
        unitIds: ['U1'],
        processIds: ['PR1', 'PR3'],
        uploadedBy: '陈工',
        uploadedAt: '2026-12-04 16:45',
        status: 'ready',
        excerpts: [
          {
            id: 'EX-03',
            clause: '第 3.4 节 · 掘进参数控制范围',
            text: '下穿股道影响区（第 210～355 环）采用土压平衡模式，土仓顶部设定土压 0.19～0.23MPa，单环出土量控制在 38.5～40.2 m³，掘进速度不超过 25 mm/min，总推力波动幅度需每班实测核对。'
          }
        ]
      },
      {
        id: 'DOC-03',
        scope: 'project',
        title: '京广铁路股道轨面沉降基线监测表（12月7日）',
        category: '现场监测数据',
        unitIds: ['U1'],
        processIds: ['PR1'],
        uploadedBy: '林工',
        uploadedAt: '2026-12-07 19:20',
        status: 'ready',
        excerpts: [
          {
            id: 'EX-04',
            clause: '测点 GD-04 / GD-06 监测记录',
            text: '盾构到达铁路防护边界前，GD-04 测点当前累计沉降 -5.2mm（报警值 -7.0mm），近 24h 变化速率 -1.4mm/d，处于临界接近报警状态。'
          }
        ]
      },
      {
        id: 'DOC-04',
        scope: 'project',
        title: '富水砂层段盾构施工与注浆控制方案',
        category: '专项施工方案',
        unitIds: ['U2'],
        processIds: ['PR1', 'PR2'],
        uploadedBy: '陈工',
        uploadedAt: '2026-12-05 09:30',
        status: 'ready',
        excerpts: [
          {
            id: 'EX-05',
            clause: '第 2.6 节 · 砂层防涌水与同步注浆',
            text: '富水砂层掘进须开启双液浆备用管路，盾尾油脂压力维持大于水土压力 0.05MPa；地表沉降监测点 JC-14 报警值为 25mm，日变化速率报警值 3mm/d。'
          }
        ]
      },
      {
        id: 'DOC-05',
        scope: 'project',
        title: '富水砂层段今日监测快报（12月8日 09:30 · 预警）',
        category: '现场监测数据',
        unitIds: ['U2'],
        processIds: ['PR1'],
        uploadedBy: '林工',
        uploadedAt: '2026-12-08 09:30',
        status: 'ready',
        excerpts: [
          {
            id: 'EX-06',
            clause: '今日 09:30 监测告警条目 #JC-14',
            text: 'JC-14 测点累计地表沉降由昨日 -18.2mm 增至 -28.6mm（超报警值 25mm），日变化速率达 -6.4mm/d；同时 418 环管片拼装后盾尾下方出现股状渗水，实测渗水量约 12 L/min。'
          }
        ]
      },
      {
        id: 'DOC-06',
        scope: 'project',
        title: '始发井近接 DN400 燃气管线保护调查报告',
        category: '周边环境调查',
        unitIds: ['U3'],
        processIds: ['PR1', 'PR2'],
        uploadedBy: '陈工',
        uploadedAt: '2026-12-04 10:15',
        status: 'ready',
        excerpts: [
          {
            id: 'EX-07',
            clause: '第 2.1 节 · 管线净距与变形限值',
            text: '铸铁接口 DN400 中压燃气管线距隧道外轮廓最小水平净距 8.0m，允许最大竖向沉降 10mm，差异沉降控制率 ≤ 0.002。'
          }
        ]
      },
      {
        id: 'STD-DOC-01',
        scope: 'public',
        title: 'GB 50652-2011 城市轨道交通地下工程建设风险管理规范',
        category: '国家规范（公共资料）',
        unitIds: ['U1', 'U2', 'U3'],
        processIds: ['PR1', 'PR2', 'PR3', 'PR4'],
        uploadedBy: '王总监',
        uploadedAt: '2026-11-15 14:00',
        status: 'ready',
        excerpts: [
          {
            id: 'EX-08',
            clause: '第 5.3.2 条 · 风险等级四级划分标准',
            text: '工程建设风险按发生可能性与后果严重度矩阵划分为四级：一级（重大风险）、二级（较大风险）、三级（一般风险）、四级（低风险）。当关键实测指标缺失且无法推定取值时，应对受影响项标明待补证或限制性暂评。'
          }
        ]
      }
    ],

    mechanisms: [
      {
        id: 'M-PUB-01',
        scope: 'public',
        name: '复合地层盾构下穿既有铁路路基沉降机理',
        condition: '隧道埋深 < 2.5D、上软下硬复合地层、下穿有砟/无砟铁路股道',
        consequence: '土仓压力波动或超挖引发上部软土固结与瞬时沉陷，导致轨面沉降超限影响行车安全',
        status: 'adopted',
        version: 'v1.4',
        author: '集团风控中心',
        adoptedAt: '2026-12-04 17:10'
      },
      {
        id: 'M-PRJ-01',
        scope: 'project',
        name: '上软下硬地层刀盘偏磨与土仓失压机理（项目补充）',
        condition: '断面软硬交界占比 30%~70%、推进推力持续偏高、滚刀异常磨损',
        consequence: '刀盘偏载引起姿态偏移与土仓压力骤降，诱发掌子面失稳与滞后坍塌',
        status: 'adopted',
        version: 'prj-v1.0',
        author: '陈工（Agent 辅助编制）',
        authorId: 'u-chen',
        adoptedAt: '2026-12-05 11:20',
        publicSubmissionStatus: 'pending' // 已提请收入公共库 K2 -> K4
      },
      {
        id: 'M-PUB-02',
        scope: 'public',
        name: '富水砂层高水压掌子面涌水与地表沉降机理',
        condition: '高渗透性砂层（K > 10m/d）、地下水压 ≥ 0.2MPa、盾尾密封或螺旋机喷涌风险高',
        consequence: '水土流失迅速传导至地表，引发突发性超限沉降甚至地表塌陷',
        status: 'adopted',
        version: 'v2.0',
        author: '集团风控中心',
        adoptedAt: '2026-12-05 10:00'
      },
      {
        id: 'M-PUB-03',
        scope: 'public',
        name: '近接既有铸铁燃气管线地层变形传导机理',
        condition: '盾构净距 ≤ 10m、老旧刚性/铸铁接口燃气管线',
        consequence: '不均匀沉降造成管节接口拉裂渗漏，形成次生燃爆安全隐患',
        status: 'adopted',
        version: 'v1.2',
        author: '集团风控中心',
        adoptedAt: '2026-12-05 10:05'
      }
    ],

    assessmentMethod: {
      id: 'METH-SYS-01',
      name: '轨道交通盾构风险四级综合评估法（系统统一）',
      version: 'v2.1',
      standardRef: 'GB 50652-2011',
      maintainedBy: '最高管理员（王总监）',
      ruleSummary: '按地层敏感度、工况控制实测指标、保护对象容许余量三层综合定级；要求实测值的指标若缺本班记录，须由现场补证后方可正式定级。'
    },

    /* 风险清单（承载识别 I2/I3、评估 E1-E5 与处置 T1-T7） */
    risks: [
      {
        id: 'R-01',
        unitId: 'U1',
        processId: 'PR1',
        title: '下穿京广铁路路基超限沉降风险',
        category: '变形与沉降',
        identifiedAt: '2026-12-08 08:40',
        identifiedRunId: 'RUN-20261208-01',
        mechanismId: 'M-PUB-01',
        plainReason: '该段隧道埋深 14.5m 且上软下硬，直接下穿京广铁路 4 条干线股道；12 月 7 日轨面测点 GD-04 累计沉降已达 -5.2mm，距 7mm 报警值仅余 1.8mm，掘进扰动极易触发超限沉降。',
        sourceRefs: [
          { docId: 'DOC-01', excerptId: 'EX-01', label: '详勘报告 4.2.1 节（上软下硬与 7mm 报警值）' },
          { docId: 'DOC-03', excerptId: 'EX-04', label: '轨面监测表 GD-04（累计 -5.2mm）' }
        ],
        fieldQuestion: null,
        falsePositiveReport: null,
        assessment: {
          status: 'graded', // 'unassessed' | 'needs_evidence' | 'graded'
          level: 2,
          levelText: '二级 · 较大风险',
          score: 76,
          assessedAt: '2026-12-08 09:05',
          runId: 'ASSESS-20261208-01',
          snapshotId: 'SNAP-U1-PR1-0809',
          rulesetVersion: 'METH-SYS-01 v2.1 / W-2026Q4',
          limitation: null,
          previousAssessment: null,
          newObservation: null,
          indicators: [
            { id: 'IND-01-1', name: '地层软硬复合不均度', value: '强风化岩占比 45%（偏高）', source: '详勘报告 4.2.1 节', status: 'ok', score: 24 },
            { id: 'IND-01-2', name: '既有铁路轨面沉降余量', value: '余量 1.8mm（GD-04 已达 -5.2mm）', source: '12月7日监测表', status: 'ok', score: 30 },
            { id: 'IND-01-3', name: '盾构掘进土压控制窗口', value: '设定 0.19~0.23MPa，控制窗口窄', source: '专项施工方案 3.4 节', status: 'ok', score: 22 }
          ]
        }
      },
      {
        id: 'R-02',
        unitId: 'U1',
        processId: 'PR1',
        title: '上软下硬地层刀盘偏磨与土仓失压风险',
        category: '机械与开挖面失稳',
        identifiedAt: '2026-12-08 08:40',
        identifiedRunId: 'RUN-20261208-01',
        mechanismId: 'M-PRJ-01',
        plainReason: '下穿铁路段下半断面侵入强风化花岗岩，滚刀偏磨易导致推进推力剧烈波动，进而引发土仓压力瞬时下降和开挖面失稳。',
        sourceRefs: [
          { docId: 'DOC-01', excerptId: 'EX-01', label: '详勘报告 4.2.1 节（花岗岩抗压 18~32MPa）' },
          { docId: 'DOC-02', excerptId: 'EX-03', label: '专项方案 3.4 节（要求每班核对推力与土压波动）' }
        ],
        fieldQuestion: {
          id: 'FQ-01',
          question: '第 218 环掘进期间，现场是否已出现刀盘扭矩突增或异常金属异响？',
          status: 'open', // 'open' | 'answered'
          answer: null,
          answeredBy: null,
          answeredAt: null
        },
        falsePositiveReport: null,
        assessment: {
          status: 'needs_evidence', // 情形 2：同批中一项定级，一项仅缺本班实测值
          level: null,
          levelText: '待补证（已评 2/3 项）',
          provisionalHint: '已评地层与方案两项指标偏高，待补本班实测土仓压力波动值后正式定级',
          score: null,
          assessedAt: '2026-12-08 09:05',
          runId: 'ASSESS-20261208-01',
          snapshotId: 'SNAP-U1-PR1-0809',
          rulesetVersion: 'METH-SYS-01 v2.1 / W-2026Q4',
          limitation: '指标「本班土仓压力与推力实测波动」按方法要求须提供本班实测记录，暂不可正式定级。',
          missingEvidence: {
            indicatorId: 'IND-02-3',
            indicatorName: '本班土仓压力与推进推力实测波动',
            requirement: '须提供本班实测土仓压力波动值（MPa）或附中控截图/班报记录；也可标明「暂不清楚」保留部分结果。',
            suggestedValue: '土仓压力波动 ±0.035MPa，总推力 18500kN（偏高 14%）',
            submitted: null
          },
          previousAssessment: null,
          newObservation: null,
          indicators: [
            { id: 'IND-02-1', name: '断面岩层单轴抗压强度', value: '18~32MPa（上软下硬）', source: '详勘报告 4.2.1 节', status: 'ok', score: 25 },
            { id: 'IND-02-2', name: '掘进速度与出土量受控要求', value: '限速 ≤25mm/min，出土量 38.5~40.2m³', source: '专项方案 3.4 节', status: 'ok', score: 21 },
            { id: 'IND-02-3', name: '本班土仓压力与推进推力实测波动', value: '缺少本班实测值', source: '要求本班现场实测记录', status: 'missing', score: null }
          ]
        }
      },
      {
        id: 'R-03',
        unitId: 'U2',
        processId: 'PR1',
        title: '富水砂层盾构掘进地表沉降与涌水风险',
        category: '渗流与地表塌陷',
        identifiedAt: '2026-12-07 16:30',
        identifiedRunId: 'RUN-20261207-04',
        mechanismId: 'M-PUB-02',
        plainReason: '富水粗砂层承压水头高、渗透性强，盾尾密封或土压维持不足时易造成水土流失并快速传导至地表引发沉降或塌陷。',
        sourceRefs: [
          { docId: 'DOC-01', excerptId: 'EX-02', label: '详勘报告 5.1.3 节（水压 0.28MPa）' },
          { docId: 'DOC-05', excerptId: 'EX-06', label: '12月8日 09:30 监测快报（JC-14 超警）' }
        ],
        fieldQuestion: null,
        falsePositiveReport: null,
        assessment: {
          status: 'graded',
          level: 3,
          levelText: '三级 · 一般风险',
          score: 54,
          assessedAt: '2026-12-07 18:00',
          runId: 'ASSESS-20261207-03',
          snapshotId: 'SNAP-U2-PR1-0718',
          rulesetVersion: 'METH-SYS-01 v2.1 / W-2026Q4',
          limitation: null,
          previousAssessment: null,
          /* 情形 3：监测恶化（昨日评估等级 vs 今日新观测并列） */
          newObservation: {
            observedAt: '2026-12-08 09:30',
            alertLevel: '红色监测预警',
            summary: 'JC-14 测点累计沉降由 -18.2mm 增至 -28.6mm（超报警值 25mm），日变化速率 -6.4mm/d；418 环盾尾出现股状渗水 12 L/min。',
            docId: 'DOC-05',
            excerptId: 'EX-06',
            isAcknowledgedByNewAssessment: false
          },
          indicators: [
            { id: 'IND-03-1', name: '地层渗透系数与承压水压', value: 'K=18.5 m/d，水压 0.28MPa', source: '详勘报告 5.1.3 节', status: 'ok', score: 22 },
            { id: 'IND-03-2', name: '地表沉降实测状态（昨日基准）', value: 'JC-14 累计 -18.2mm，速率 -1.8mm/d（未超警）', source: '12月7日监测日报', status: 'ok', score: 16 },
            { id: 'IND-03-3', name: '盾尾渗漏与注浆密封状态（昨日基准）', value: '无明显渗水，油脂压力正常', source: '12月7日班报', status: 'ok', score: 16 }
          ]
        }
      },
      {
        id: 'R-04',
        unitId: 'U3',
        processId: 'PR1',
        title: '始发井近接 DN400 燃气管线变形风险',
        category: '周边管线保护',
        identifiedAt: '2026-12-06 15:10',
        identifiedRunId: 'RUN-20261206-02',
        mechanismId: 'M-PUB-03',
        plainReason: '隧道外轮廓距老旧铸铁接口中压燃气管线仅 8.0m，始发掘进阶段土体扰动可能引起管节差异沉降超限。',
        sourceRefs: [
          { docId: 'DOC-06', excerptId: 'EX-07', label: '管线保护报告 2.1 节（净距 8.0m，限值 10mm）' }
        ],
        fieldQuestion: null,
        falsePositiveReport: null,
        assessment: {
          status: 'graded',
          level: 2,
          levelText: '二级 · 较大风险',
          score: 72,
          assessedAt: '2026-12-06 17:40',
          runId: 'ASSESS-20261206-02',
          snapshotId: 'SNAP-U3-PR1-0617',
          rulesetVersion: 'METH-SYS-01 v2.1 / W-2026Q4',
          limitation: null,
          previousAssessment: null,
          newObservation: null,
          indicators: [
            { id: 'IND-04-1', name: '管线净距与接口脆弱性', value: '水平净距 8.0m，老旧铸铁刚性接口', source: '管线保护报告 2.1 节', status: 'ok', score: 28 },
            { id: 'IND-04-2', name: '始发段地层损失控制难度', value: '洞门止水过渡区，控制难度中偏高', source: '详勘与始发方案', status: 'ok', score: 24 },
            { id: 'IND-04-3', name: '次生后果严重度', value: '中压燃气泄漏风险高，周边有民房', source: '周边环境调查', status: 'ok', score: 20 }
          ]
        }
      },
      {
        id: 'R-05',
        unitId: 'U2',
        processId: 'PR2',
        title: '富水砂层同步注浆浆液稀释与管片上浮风险',
        category: '衬砌与注浆质量',
        identifiedAt: '2026-12-07 16:30',
        identifiedRunId: 'RUN-20261207-04',
        mechanismId: 'M-PUB-02',
        plainReason: '高水压动水条件下同步注浆若凝结时间偏长，浆液易被地下水冲蚀稀释，造成管片上浮错台。',
        sourceRefs: [
          { docId: 'DOC-04', excerptId: 'EX-05', label: '富水砂层注浆方案 2.6 节' }
        ],
        fieldQuestion: null,
        falsePositiveReport: null,
        assessment: {
          status: 'graded',
          level: 3,
          levelText: '三级 · 一般风险',
          score: 58,
          assessedAt: '2026-12-07 18:00',
          runId: 'ASSESS-20261207-03',
          snapshotId: 'SNAP-U2-PR2-0718',
          rulesetVersion: 'METH-SYS-01 v2.1 / W-2026Q4',
          limitation: null,
          previousAssessment: null,
          newObservation: null,
          indicators: [
            { id: 'IND-05-1', name: '地下水流速与冲蚀性', value: '渗透系数 18.5m/d，动水冲蚀风险中等', source: '详勘报告 5.1.3 节', status: 'ok', score: 22 },
            { id: 'IND-05-2', name: '双液浆备用管路保障', value: '已配备双液浆管路并完成试压', source: '富水砂层方案 2.6 节', status: 'ok', score: 18 },
            { id: 'IND-05-3', name: '管片上浮复测偏差', value: '近 5 环最大上浮 +6mm（容许 15mm）', source: '12月7日测量台账', status: 'ok', score: 18 }
          ]
        }
      }
    ],

    /* 处置方案（支撑情形 4 处置交接 与 情形 5 管理员亲自决定） */
    treatments: [
      {
        id: 'TRT-01',
        riskId: 'R-01',
        status: 'needs_plan', // 'needs_plan' | 'pending_approval' | 'active' | 'returned' | 'completed'
        suggestedMeasures: '1. 加密京广铁路轨面自动化与人工复测至每 2 小时 1 次；2. 控制掘进速度 ≤20mm/min，保持土仓顶部压力 0.21MPa；3. 穿越段采用双液浆及时二次补注。',
        suggestedCriteria: '连续 3 天轨面日沉降速率 ≤1.0mm/d，且累计沉降稳定在 -7.0mm 以内。',
        measures: '',
        completionCriteria: '',
        frequency: '每 2 小时复测一次',
        submittedById: null,
        submittedByName: null,
        submittedAt: null,
        decidedById: null,
        decidedByName: null,
        decidedAt: null,
        decisionNote: null,
        executionLogs: [],
        pendingChange: null,
        completedAt: null,
        completedByName: null
      },
      {
        id: 'TRT-03',
        riskId: 'R-03',
        status: 'needs_plan',
        suggestedMeasures: '立即启动富水砂层防涌水应急预案：停止掘进保压、向 418 环盾尾压注聚氨酯与双液浆封堵渗水点、地面 JC-14 周边实施跟踪注浆并加密至每 1 小时监测。',
        suggestedCriteria: '盾尾渗水量降至 0 L/min，JC-14 连续 48 小时日沉降速率回落至 1.5mm/d 以内。',
        measures: '',
        completionCriteria: '',
        frequency: '每 1 小时监测一次',
        submittedById: null,
        submittedByName: null,
        submittedAt: null,
        decidedById: null,
        decidedByName: null,
        decidedAt: null,
        decisionNote: null,
        executionLogs: [],
        pendingChange: null,
        completedAt: null,
        completedByName: null
      },
      {
        id: 'TRT-04',
        riskId: 'R-04',
        status: 'needs_plan',
        suggestedMeasures: '在 DN400 燃气管线正上方增设 6 个沉降监测点（每 4 小时观测一次），并与燃气权属单位建立联合值班；盾构通过 15m 影响区采用低推力慢速掘进。',
        suggestedCriteria: '盾构尾端脱离管线影响区 30m 且连续 5 天管线日沉降 ≤0.5mm/d。',
        measures: '',
        completionCriteria: '',
        frequency: '每 4 小时观测一次',
        submittedById: null,
        submittedByName: null,
        submittedAt: null,
        decidedById: null,
        decidedByName: null,
        decidedAt: null,
        decisionNote: null,
        executionLogs: [],
        pendingChange: null,
        completedAt: null,
        completedByName: null
      },
      {
        id: 'TRT-05',
        riskId: 'R-05',
        status: 'active',
        suggestedMeasures: '同步注浆改用早强配比，每 2 小时复核一次管片上浮量与浆液初凝时间。',
        suggestedCriteria: '连续 10 环管片上浮量 ≤8mm 且无环缝渗漏。',
        measures: '1. 同步注浆改用早强型双液浆配比（初凝 ≤45s）；2. 每 2 小时复核一次管片上浮量与注浆压力。',
        completionCriteria: '连续 10 环管片上浮量 ≤8mm 且环缝无明显渗漏。',
        frequency: '每 2 小时复核一次',
        submittedById: 'u-lin',
        submittedByName: '林工',
        submittedAt: '2026-12-07 18:30',
        decidedById: 'u-chen',
        decidedByName: '陈工',
        decidedAt: '2026-12-07 19:05',
        decisionNote: '采用原方案，注意重点核对 415~425 环盾尾注浆压力。',
        executionLogs: [
          {
            id: 'LOG-01',
            type: 'execution',
            actorName: '林工',
            time: '2026-12-07 22:00',
            content: '416 环已完成早强配比切换，管片上浮 +5.4mm，满足控制值。'
          },
          {
            id: 'LOG-02',
            type: 'deviation',
            actorName: '林工',
            time: '2026-12-08 04:15',
            content: '【漏测登记】02:00 班次因注浆泵检修中断，未按时复核管片上浮；已于 04:05 完成补测（上浮 +5.8mm），原每 2 小时复核要求继续执行。'
          }
        ],
        /* 预置一条待审变更，方便开箱验证审批交接与"本人不能自批" */
        pendingChange: {
          id: 'CHG-01',
          submittedById: 'u-lin',
          submittedByName: '林工',
          submittedAt: '2026-12-08 08:15',
          proposedFrequency: '每 4 小时复核一次',
          proposedMeasures: '1. 维持早强双液浆配比不变；2. 将管片上浮人工复核频次由每 2 小时调整为每 4 小时 1 次。',
          proposedCriteria: '连续 10 环管片上浮量 ≤8mm 且环缝无明显渗漏。',
          reason: '近 6 环管片上浮已稳定在 +5~6mm，浆液初凝稳定，希望降低夜间人工频次。',
          status: 'pending' // 'pending' | 'approved' | 'returned'
        },
        completedAt: null,
        completedByName: null
      }
    ],

    /* 规则与公共库待决定项（K4 / K6） */
    governanceRequests: [
      {
        id: 'LIB-01',
        kind: 'public_mechanism',
        title: '提请将项目机理「上软下硬地层刀盘偏磨与土仓失压机理」收入公共库',
        targetId: 'M-PRJ-01',
        submittedById: 'u-chen',
        submittedByName: '陈工',
        submittedAt: '2026-12-06 16:20',
        requiredApproverRole: 'super_admin',
        requiredApproverLabel: '最高管理员（非提交者本人）',
        summary: '广白区间下穿铁路段验证有效，适用条件清晰，建议推广至集团其他复合地层盾构项目。未获公共发布前本项目仍可继续使用。',
        status: 'pending',
        decisionNote: null,
        decidedByName: null,
        decidedAt: null
      },
      {
        id: 'RULE-01',
        kind: 'project_rule_draft',
        title: '修订《广白区间下穿段监测预警复核口径（试行）》',
        targetId: 'R-RULE-01',
        submittedById: 'u-lin',
        submittedByName: '林工',
        submittedAt: '2026-12-07 14:50',
        requiredApproverRole: 'project_admin',
        requiredApproverLabel: '项目管理员（非提交者本人）',
        summary: '补充夜间铁路天窗点延迟复测的补测时限口径（2 小时内补测并登记偏差）。[待定：操作员可起草的项目规则具体类别待明确]',
        status: 'pending',
        decisionNote: null,
        decidedByName: null,
        decidedAt: null
      }
    ],

    /* 共用工程助手任务与对话（H1 - H4，本地模型有效推理并发为 1） */
    agentRuns: [
      {
        id: 'RUN-20261208-02',
        title: '富水砂层段 · 换刀作业 机理草拟',
        kind: 'mechanism_draft',
        status: 'running', // 'queued' | 'running' | 'needs_input' | 'completed' | 'failed'
        occupiesModelSlot: true,
        initiatedByName: '陈工',
        startedAt: '2026-12-08 09:36',
        stepLabel: '正在对照高水压带压进仓规范整理风险成因条目（2/3）',
        origin: { page: 'preparation', unitId: 'U2', processId: 'PR4', label: '返回「工程准备 · 富水砂层段 · 换刀作业」' },
        resultSummary: '占用当前唯一本地推理名额；页面仍可正常浏览已有识别与评估结论。',
        messages: [
          { kind: 'user', time: '09:36', text: '按富水砂层段换刀作业整理风险成因条目，纳入项目补充机理草稿。' },
          { kind: 'thinking', time: '09:36', text: '比对带压进仓规范条文与已采用机理 M-PUB-02 的适用条件，确认需补充换刀工况专用条款。' },
          { kind: 'tool', time: '09:37', text: 'read_project_docs(DOC-01 / 5.1.3 节) → 承压水头 1.8m、水压 0.28MPa' },
          { kind: 'agent', time: '09:37', text: '已取得该段水文条件；现有公共机理只覆盖掘进与注浆，换刀工况缺少带压进仓条款，需要单独起草。' },
          { kind: 'tool', time: '09:38', text: 'query_public_mechanisms(高水压换刀工况) → 0 条直接命中' },
          { kind: 'agent', time: '09:38', text: '公共库无直接可用机理，正在本地推理草拟 3 条成因条目（已完成 2/3）。' }
        ],
        tools: [
          { name: 'read_project_docs', target: 'DOC-01 / 5.1.3 节', duration: '0.4s', status: '完成' },
          { name: 'query_public_mechanisms', target: '高水压换刀工况', duration: '0.6s', status: '完成' },
          { name: 'draft_mechanism_clauses', target: '本地推理模型（并发 1/1）', duration: '进行中', status: '运行中' }
        ]
      },
      {
        id: 'RUN-20261208-01',
        title: '下穿铁路段 · 盾构掘进 风险识别',
        kind: 'identification',
        status: 'completed',
        occupiesModelSlot: false,
        initiatedByName: '林工',
        startedAt: '2026-12-08 08:38',
        completedAt: '2026-12-08 08:40',
        stepLabel: '已完成：识别出 2 项风险，标注 1 项现场核实问题',
        origin: { page: 'identification', unitId: 'U1', processId: 'PR1', label: '返回「风险识别 · 下穿铁路段 · 盾构掘进」' },
        resultSummary: '本次覆盖工序：盾构掘进（同步注浆因缺专项方案本次未覆盖）。识别出「下穿京广铁路路基超限沉降风险」与「刀盘偏磨与土仓失压风险」。',
        messages: [
          { kind: 'user', time: '08:38', text: '对下穿铁路段 · 盾构掘进启动风险识别。' },
          { kind: 'tool', time: '08:38', text: 'check_scope_readiness(U1 × PR1) → 四项条件齐备' },
          { kind: 'thinking', time: '08:39', text: '轨面沉降余量仅 1.8mm 且属上软下硬断面，优先匹配路基沉降与刀盘偏磨两类机理。' },
          { kind: 'tool', time: '08:39', text: 'retrieve_document_chunks(DOC-01, DOC-02, DOC-03) → 6 段原文' },
          { kind: 'agent', time: '08:40', text: '识别出 2 项风险，并就第 218 环刀盘扭矩异常提出 1 项现场核实问题。' },
          { kind: 'tool', time: '08:40', text: 'emit_identification_list(R-01, R-02) → 已写入本范围清单' },
          { kind: 'result', time: '08:40', text: '本范围清单更新完成；同期同步注浆因缺专项方案本次未覆盖。' }
        ],
        tools: [
          { name: 'check_scope_readiness', target: 'U1 × PR1', duration: '0.1s', status: '完成' },
          { name: 'retrieve_document_chunks', target: 'DOC-01, DOC-02, DOC-03', duration: '0.5s', status: '完成' },
          { name: 'match_risk_mechanisms', target: 'M-PUB-01, M-PRJ-01', duration: '1.8s', status: '完成' },
          { name: 'emit_identification_list', target: 'R-01, R-02', duration: '0.2s', status: '完成' }
        ]
      },
      {
        id: 'CHAT-01',
        title: '工程助手 · 自由对话',
        kind: 'chat',
        status: 'idle', // 'idle' | 'queued' | 'running' | 'needs_input' | 'completed' | 'failed'
        occupiesModelSlot: false,
        initiatedByName: '林工',
        startedAt: '2026-12-08 08:40',
        stepLabel: '可随时提问或交代工作；发起后台任务后在此显示进度',
        origin: { page: 'identification', unitId: 'U1', processId: 'PR1', label: '返回「风险识别 · 下穿铁路段 · 盾构掘进」' },
        resultSummary: null,
        messages: [
          {
            kind: 'agent',
            time: '08:40',
            text: '「下穿铁路段 · 盾构掘进」风险识别已完成，共识别出 2 项风险（下穿铁路路基超限沉降风险、刀盘偏磨与土仓失压风险）。同期「同步注浆」因缺少专项方案本次未覆盖，不影响当前结果使用。',
            citations: ['详勘报告 4.2.1 节', '轨面监测表 GD-04'],
            originLink: { page: 'identification', unitId: 'U1', processId: 'PR1', label: '回到本次识别结果' }
          }
        ],
        tools: []
      }
    ],

    /* 历史识别批次与历史评估批次（供识别/评估页的历史结果列表与详情查看） */
    identificationRuns: [
      {
        id: 'RUN-20261208-01',
        unitId: 'U1',
        processId: 'PR1',
        time: '2026-12-08 08:40',
        actor: '林工',
        riskIds: ['R-01', 'R-02'],
        uncovered: [{ processId: 'PR2', reason: '缺同步注浆专项施工方案' }],
        summary: '识别出 2 项风险，并提出 1 项现场核实问题。'
      },
      {
        id: 'RUN-20261207-04',
        unitId: 'U2',
        processId: 'PR1',
        time: '2026-12-07 16:30',
        actor: '林工',
        riskIds: ['R-03'],
        uncovered: [],
        summary: '识别出 1 项风险，覆盖工序盾构掘进。'
      },
      {
        id: 'RUN-20261207-04',
        unitId: 'U2',
        processId: 'PR2',
        time: '2026-12-07 16:30',
        actor: '林工',
        riskIds: ['R-05'],
        uncovered: [],
        summary: '识别出 1 项风险，覆盖工序同步注浆。'
      },
      {
        id: 'RUN-20261206-02',
        unitId: 'U3',
        processId: 'PR1',
        time: '2026-12-06 15:10',
        actor: '陈工',
        riskIds: ['R-04'],
        uncovered: [],
        summary: '识别出 1 项风险，覆盖工序盾构掘进。'
      }
    ],

    assessmentRuns: [
      {
        id: 'ASSESS-20261208-01',
        unitId: 'U1',
        processId: 'PR1',
        time: '2026-12-08 09:05',
        actor: '林工',
        method: 'METH-SYS-01 v2.1',
        items: [
          { riskId: 'R-01', level: 2, levelText: '二级 · 较大风险', score: 76 },
          { riskId: 'R-02', level: null, levelText: '待补证（已评 2/3 项）', score: null }
        ],
        summary: '同批 2 项：1 项正式定级，1 项因缺本班实测挂起。'
      },
      {
        id: 'ASSESS-20261207-03',
        unitId: 'U2',
        processId: 'PR1',
        time: '2026-12-07 18:00',
        actor: '林工',
        method: 'METH-SYS-01 v2.1',
        items: [{ riskId: 'R-03', level: 3, levelText: '三级 · 一般风险', score: 54 }],
        summary: '按 12 月 7 日监测基准定级；今日恶化观测尚未纳入。'
      },
      {
        id: 'ASSESS-20261207-03',
        unitId: 'U2',
        processId: 'PR2',
        time: '2026-12-07 18:00',
        actor: '林工',
        method: 'METH-SYS-01 v2.1',
        items: [{ riskId: 'R-05', level: 3, levelText: '三级 · 一般风险', score: 58 }],
        summary: '按 12 月 7 日测量台账定级。'
      },
      {
        id: 'ASSESS-20261206-02',
        unitId: 'U3',
        processId: 'PR1',
        time: '2026-12-06 17:40',
        actor: '陈工',
        method: 'METH-SYS-01 v2.1',
        items: [{ riskId: 'R-04', level: 2, levelText: '二级 · 较大风险', score: 72 }],
        summary: '按管线保护报告与始发方案定级。'
      }
    ],

    /* 审计日志（完整模式「审计与追溯」页及右侧检查器展示） */
    auditLogs: [
      {
        id: 'AUD-05',
        time: '2026-12-08 09:30',
        actor: '林工（评估操作员）',
        action: '接入现场监测预警',
        scope: '富水砂层段 · 盾构掘进',
        detail: '上传《富水砂层段今日监测快报》，测点 JC-14 累计沉降 -28.6mm 超报警值，等待用户决定是否针对 R-03 发起独立新评估。',
        selfApprovalCheck: '不涉及审批'
      },
      {
        id: 'AUD-04',
        time: '2026-12-08 09:05',
        actor: '林工（评估操作员）',
        action: '沿用范围启动风险评估',
        scope: '下穿铁路段 · 盾构掘进',
        detail: '批次 ASSESS-20261208-01：R-01 定级为二级·较大风险；R-02 因缺本班土仓压力实测值挂起待补证。',
        selfApprovalCheck: '不涉及审批'
      },
      {
        id: 'AUD-03',
        time: '2026-12-08 08:40',
        actor: '林工（评估操作员）',
        action: '完成范围风险识别',
        scope: '下穿铁路段 · 盾构掘进',
        detail: '覆盖工序：盾构掘进；未覆盖工序：同步注浆（缺专项方案）。依据资料 DOC-01/02/03 与机理 M-PUB-01/M-PRJ-01。',
        selfApprovalCheck: '不涉及审批'
      },
      {
        id: 'AUD-02',
        time: '2026-12-08 08:15',
        actor: '林工（评估操作员）',
        action: '提交处置方案变更申请',
        scope: '富水砂层段 · 同步注浆（R-05）',
        detail: '申请将管片上浮复核频次由每 2 小时调整为每 4 小时。审批前原每 2 小时方案保持生效。',
        selfApprovalCheck: '已排除提交者 u-lin 自批资格'
      },
      {
        id: 'AUD-01',
        time: '2026-12-07 19:05',
        actor: '陈工（项目管理员）',
        action: '采用处置方案',
        scope: '富水砂层段 · 同步注浆（R-05）',
        detail: '审核采用林工提交的早强双液浆与 2 小时复核方案。',
        selfApprovalCheck: '提交者 u-lin ≠ 决定者 u-chen（校验通过）'
      }
    ]
  };
};
