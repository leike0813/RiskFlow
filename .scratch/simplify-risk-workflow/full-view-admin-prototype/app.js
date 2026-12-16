/* ==========================================================================
   完整视图 · 管理面原型 — 渲染与交互
   范围：统一决定队列、机理与规则治理（列表详情批量编辑）、成员与授权、
   审计台账、风险详情与同屏追溯检查器、系统管理六页。
   原型只在本地改视图状态：决定、编辑与发布都不发起任何写操作。
   走查入口：?user=super 切到最高系统管理员，系统管理入口随之出现。
   ========================================================================== */
(function () {
  'use strict';

  var data = window.RF_FULL_DATA;
  var params = new URLSearchParams(window.location.search);

  /* ---------- 图标：沿用现行实现的线性图标集（viewBox 24，stroke 1.5） ---------- */
  var ICON_PATHS = {
    overview: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
    project: '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2.5h9A1.5 1.5 0 0 1 21 10v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18Z"/><path d="M3 10h18"/>',
    scope: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 10h16M10 4v16"/>',
    identification: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.8" fill="currentColor" stroke="none"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2"/>',
    assessment: '<path d="M4 20h16"/><path d="M6.5 20v-7M11 20V9.5M15.5 20v-5M20 20V6"/>',
    warnings: '<path d="M12 3.5 2.8 19.2a1 1 0 0 0 .86 1.5h16.7a1 1 0 0 0 .86-1.5Z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none"/>',
    doc: '<path d="M7 3.5h7L19 8.5V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M13.5 3.5V9H19"/><path d="M9 13h6M9 16.5h6"/>',
    agent: '<path d="M12 3.5c.4 3.8 2 5.6 5.8 6-3.8.4-5.4 2.2-5.8 6-.4-3.8-2-5.6-5.8-6 3.8-.4 5.4-2.2 5.8-6Z"/><path d="M18.5 14.5c.2 1.9 1 2.8 2.9 3-1.9.2-2.7 1.1-2.9 3-.2-1.9-1-2.8-2.9-3 1.9-.2 2.7-1.1 2.9-3Z"/>',
    queue: '<path d="M8.5 6h11.5M8.5 12h11.5M8.5 18h11.5"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    knowledge: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H12v16H5.5A1.5 1.5 0 0 1 4 18.5Z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H12v16h6.5a1.5 1.5 0 0 0 1.5-1.5Z"/>',
    members: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 5.6M18 14.9c1.9.7 3 2.4 3 5.1"/>',
    audit: '<path d="M6 3.5h9l4 4V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M8.5 11h7M8.5 14.5h4"/><circle cx="16" cy="16.5" r="2.5"/><path d="m17.9 18.4 2 2"/>',
    ops: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M9 4v16"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    arrowRight: '<path d="M4.5 12h15m-6-6 6 6-6 6"/>'
  };

  function icon(name, size) {
    return '<svg class="od-icon" style="--od-icon-size:' + (size || 16) + 'px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON_PATHS[name] + '</svg>';
  }

  function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ---------- 视图状态 ---------- */
  var state = {
    user: params.get('user') === 'super' ? 'super' : 'admin',
    page: 'queue',
    unitId: null,
    processId: null,
    navCompact: false,
    dockOpen: true,
    dockTab: 'todo',
    point: 'all',
    selected: {},
    decisions: data.decisions.map(function (item) { return Object.assign({}, item); }),
    outcomes: [],
    govGroup: data.governance[0].id,
    govObject: data.governance[0].objects[0].id,
    govDraft: {},
    auditSource: 'all',
    auditCutoff: '',
    auditSubject: '',
    auditLimit: 5,
    auditRows: data.audit.slice(),
    riskId: data.risks[0].id,
    opsTab: 'access',
    wfId: data.ops.workflows[0].id,
    wfDraft: {},
    wfResult: null,
    openFolds: {},
    clock: 30
  };

  function viewer() {
    return state.user === 'super' ? data.superViewer : data.viewer;
  }

  function stamp() {
    state.clock += 1;
    return '2026-12-08 10:' + state.clock;
  }

  function unitById(id) {
    return data.units.filter(function (u) { return u.id === id; })[0] || null;
  }
  function processById(id) {
    return data.processes.filter(function (p) { return p.id === id; })[0] || null;
  }
  function scopeLabel(unitId, processId) {
    if (!unitId) return '工程级';
    var unit = unitById(unitId);
    var process = processById(processId);
    return (unit ? unit.name : unitId) + (process ? ' · ' + process.name : '');
  }
  function inScope(item) {
    if (!state.unitId) return true;
    if (!item.unitId) return true;
    if (item.unitId !== state.unitId) return false;
    return !state.processId || item.processId === state.processId;
  }

  var RESULT_LABEL = { approved: '批准', returned: '退回', ack: '已读确认' };
  var DECISION_TAG = {
    pending: ['review', '待决定'],
    superseded: ['neutral', '已被取代'],
    approved: ['success', '已批准'],
    returned: ['failed', '已退回'],
    ack: ['success', '已读']
  };
  var RISK_LABEL = { 1: '一级 · 重大风险', 2: '二级 · 较大风险', 3: '三级 · 一般风险', 4: '四级 · 低风险' };

  function tag(tone, text) {
    return '<span class="status-tag status-tag--' + tone + '">' + esc(text) + '</span>';
  }
  function riskBadge(level) {
    return '<span class="risk-badge risk-badge--' + level + '">' + esc(RISK_LABEL[level]) + '</span>';
  }
  function pointById(id) {
    return data.decisionPoints.filter(function (p) { return p.id === id; })[0];
  }
  function evidenceFold(rows, key, label) {
    if (!rows || rows.length === 0) return '';
    return (
      '<details class="technical-details" data-fold="' + esc(key) + '"><summary>' + esc(label || '查看依据') + '</summary>' +
      '<ul class="evidence-list">' + rows.map(function (row) {
        return '<li><span class="k">' + esc(row[0]) + '</span><span class="v">' + esc(row[1]) + '</span></li>';
      }).join('') + '</ul></details>'
    );
  }
  function emptyBlock(kind, title, lines) {
    return (
      '<div class="state-block">' + tag('neutral', kind) + '<h3>' + esc(title) + '</h3>' +
      lines.map(function (line) { return '<p>' + esc(line) + '</p>'; }).join('') + '</div>'
    );
  }

  /* ---------- 顶栏 ---------- */
  function renderHeader() {
    var who = viewer();
    return (
      '<header class="app-header">' +
      '<p class="app-header-title">RiskFlow</p>' +
      '<div class="app-header-meta">' +
      '<div class="app-search"><button type="button" class="app-omnibox" data-action="search" data-focus="header:search" aria-label="搜索">' +
      '<span>搜索风险、资料、任务，或输入命令…</span><kbd>Ctrl K</kbd></button></div>' +
      '<span class="status-tag status-tag--neutral">完整视图</span>' +
      (state.dockOpen ? '' : '<button type="button" class="btn btn--sm" data-action="toggle-dock" data-focus="dock:open">打开停靠区</button>') +
      '<details class="app-user-menu"><summary data-focus="header:user">' + esc(who.name) + '</summary>' +
      '<div class="app-user-popover"><span class="who">' + esc(who.name) + ' · ' + esc(who.role) + '</span>' +
      '<span class="who">工程：' + esc(data.project.name) + '</span>' +
      '<span class="who">原型只在本地改视图状态</span></div></details>' +
      '</div></header>'
    );
  }

  /* ---------- 常驻范围条：与简洁视图同一范围条语义 ---------- */
  function renderRibbon() {
    var options = function (items, selected, blank) {
      return '<option value="">' + esc(blank) + '</option>' + items.map(function (item) {
        return '<option value="' + esc(item.id) + '"' + (item.id === selected ? ' selected' : '') + '>' + esc(item.name) + '</option>';
      }).join('');
    };
    var status = state.unitId ? tag('running', '当前范围') : tag('neutral', '全部范围（只读）');
    return (
      '<div class="scope-ribbon" role="region" aria-label="当前业务范围">' +
      '<span class="scope-ribbon-title">当前范围</span>' +
      '<label>工程<select disabled><option>' + esc(data.project.name) + '</option></select></label>' +
      '<label>评估单元<select data-action="set-unit" data-focus="ribbon:unit">' +
      options(data.units, state.unitId, '未选择评估单元') + '</select></label>' +
      '<label>本次工序<select data-action="set-process" data-focus="ribbon:process">' +
      options(data.processes, state.processId, '未选择工序节点') + '</select></label>' +
      '<div class="scope-ribbon-status">' + status + '</div>' +
      '</div>'
    );
  }

  /* ---------- 分组导航 ---------- */
  var NAV = [
    {
      group: '业务主线',
      items: [
        { id: 'overview', label: '工作台', icon: 'overview', stub: true },
        { id: 'preparation', label: '工程准备', icon: 'project', stub: true },
        { id: 'scope', label: '单元与工序', icon: 'scope', stub: true },
        { id: 'identification', label: '风险识别', icon: 'identification', stub: true },
        { id: 'assessment', label: '风险评估', icon: 'assessment', stub: true },
        { id: 'response', label: '处置与反馈', icon: 'warnings', stub: true },
        { id: 'library', label: '资料库', icon: 'doc', stub: true },
        { id: 'assistant', label: '助手对话', icon: 'agent', stub: true }
      ]
    },
    {
      group: '治理与管理',
      items: [
        { id: 'queue', label: '决定队列', icon: 'queue' },
        { id: 'governance', label: '机理与规则治理', icon: 'knowledge' },
        { id: 'members', label: '成员与授权', icon: 'members' },
        { id: 'audit', label: '审计与追溯', icon: 'audit' },
        { id: 'risk', label: '风险详情与追溯', icon: 'identification' }
      ]
    },
    {
      group: '系统管理',
      superOnly: true,
      items: [
        { id: 'ops:access', label: '账号与权限', icon: 'ops' },
        { id: 'ops:sources', label: '数据来源', icon: 'ops' },
        { id: 'ops:health', label: '系统健康', icon: 'ops' },
        { id: 'ops:models', label: '模型版本', icon: 'ops' },
        { id: 'ops:backup', label: '备份与恢复', icon: 'ops' },
        { id: 'ops:workflows', label: '工作流管理', icon: 'ops' }
      ]
    }
  ];

  function renderNav() {
    var groups = NAV.filter(function (g) { return !g.superOnly || state.user === 'super'; });
    return (
      '<nav class="app-nav" aria-label="管理导航">' +
      '<button type="button" class="app-nav-toggle" data-action="toggle-nav" data-focus="nav:toggle" aria-label="折叠或展开导航">' +
      icon('panel', 14) + (state.navCompact ? '' : '<span class="app-nav-label">收起导航</span>') + '</button>' +
      groups.map(function (group) {
        return (
          '<div class="app-nav-group"><span class="app-nav-group-label">' + esc(group.group) + '</span><ul>' +
          group.items.map(function (item) {
            var current = state.page === item.id || (state.page === 'ops' && item.id === 'ops:' + state.opsTab);
            return (
              '<li><a href="#' + esc(item.id) + '" data-action="nav" data-page="' + esc(item.id) + '" data-focus="nav:' + esc(item.id) + '"' +
              (current ? ' aria-current="page"' : '') + (item.stub ? ' aria-disabled="true"' : '') + ' title="' + esc(item.label) + '">' +
              icon(item.icon, 14) + '<span class="app-nav-label">' + esc(item.label) + '</span></a></li>'
            );
          }).join('') +
          '</ul></div>'
        );
      }).join('') +
      '</nav>'
    );
  }

  /* ---------- 决定队列 ---------- */
  function visibleDecisions() {
    return state.decisions.filter(function (item) {
      if (!inScope(item)) return false;
      return state.point === 'all' || item.point === state.point;
    });
  }

  function selectedIds() {
    return Object.keys(state.selected).filter(function (id) { return state.selected[id]; });
  }

  function pendingOf(ids) {
    return ids.map(function (id) {
      return state.decisions.filter(function (d) { return d.id === id; })[0];
    }).filter(function (item) { return item && item.state === 'pending'; });
  }

  function renderQueue() {
    var rows = visibleDecisions();
    var counts = { all: state.decisions.filter(inScope).length };
    data.decisionPoints.forEach(function (p) {
      counts[p.id] = state.decisions.filter(function (d) { return inScope(d) && d.point === p.id; }).length;
    });
    var chips = [{ id: 'all', label: '全部' }].concat(data.decisionPoints.map(function (p) {
      return { id: p.id, label: p.label };
    })).map(function (chip) {
      return (
        '<button type="button" class="chip" data-action="set-point" data-point="' + esc(chip.id) + '" data-focus="point:' + esc(chip.id) + '"' +
        ' aria-pressed="' + (state.point === chip.id ? 'true' : 'false') + '">' + esc(chip.label) + ' · ' + (counts[chip.id] || 0) + '</button>'
      );
    }).join('');

    var chosen = selectedIds();
    var approvable = pendingOf(chosen).filter(function (d) { return d.point !== 'ack'; }).length;
    var ackable = pendingOf(chosen).filter(function (d) { return d.point === 'ack'; }).length;
    var selectable = rows.filter(function (d) { return d.state === 'pending'; }).length;
    var toolbar =
      '<div class="queue-toolbar"><div class="queue-toolbar-info">' +
      '<span>已选 ' + chosen.length + ' 项</span>' +
      '<button type="button" class="btn btn--link" data-action="clear-selection" data-focus="queue:clear"' + (chosen.length === 0 ? ' disabled' : '') + '>清空选择</button>' +
      '<button type="button" class="btn btn--link" data-action="select-all" data-focus="queue:all"' + (selectable === 0 ? ' disabled' : '') + '>全选可决定</button>' +
      '</div><div class="action-bar">' +
      '<button type="button" class="btn btn--sm btn--primary" data-action="batch" data-mode="approve" data-focus="queue:approve"' + (approvable === 0 ? ' disabled' : '') + '>批量批准' + (approvable ? '（' + approvable + '）' : '') + '</button>' +
      '<button type="button" class="btn btn--sm" data-action="batch" data-mode="return" data-focus="queue:return"' + (approvable === 0 ? ' disabled' : '') + '>批量退回' + (approvable ? '（' + approvable + '）' : '') + '</button>' +
      '<button type="button" class="btn btn--sm" data-action="batch" data-mode="ack" data-focus="queue:ack"' + (ackable === 0 ? ' disabled' : '') + '>批量确认已读' + (ackable ? '（' + ackable + '）' : '') + '</button>' +
      '</div></div>';

    var body;
    if (rows.length === 0) {
      body = emptyBlock('本范围无结果', '这个筛选下没有待处理的对象', [
        '当前范围与审批点组合下确无条目；换范围或换审批点可以继续查看。'
      ]);
    } else {
      body =
        '<div class="table-wrap"><table class="data-table"><thead><tr>' +
        '<th class="cell-check" scope="col"><span class="visually-hidden">选择</span></th>' +
        '<th scope="col">审批点</th><th scope="col">对象</th><th scope="col">范围</th>' +
        '<th scope="col">提交</th><th scope="col">状态</th><th scope="col">操作</th>' +
        '</tr></thead><tbody>' +
        rows.map(function (item) {
          var point = pointById(item.point);
          var pending = item.state === 'pending';
          var actions =
            '<button type="button" class="btn btn--sm" data-action="detail" data-id="' + esc(item.id) + '" data-focus="detail:' + esc(item.id) + '">详情</button>';
          if (pending && item.point === 'ack') {
            actions = '<button type="button" class="btn btn--sm" data-action="decide" data-mode="ack" data-id="' + esc(item.id) + '" data-focus="ack:' + esc(item.id) + '">确认已读</button>' + actions;
          } else if (pending) {
            actions =
              '<button type="button" class="btn btn--sm btn--primary" data-action="decide" data-mode="approve" data-id="' + esc(item.id) + '" data-focus="approve:' + esc(item.id) + '">批准</button>' +
              '<button type="button" class="btn btn--sm" data-action="decide" data-mode="return" data-id="' + esc(item.id) + '" data-focus="return:' + esc(item.id) + '">退回</button>' + actions;
          } else if (item.state === 'superseded') {
            actions = '<span class="status-tag status-tag--neutral">目标版本已被取代，请重新领取</span>' + actions;
          }
          var statusTag = DECISION_TAG[item.state];
          return (
            '<tr data-state="' + esc(item.state) + '">' +
            '<td class="cell-check"><input type="checkbox" data-action="select" data-id="' + esc(item.id) + '" data-focus="select:' + esc(item.id) + '"' +
            (state.selected[item.id] ? ' checked' : '') + (pending ? '' : ' disabled') +
            ' aria-label="选择 ' + esc(item.title) + '"></td>' +
            '<td>' + esc(point.label) + '<div class="queue-target-id">' + (point.blocking ? '阻塞下游' : item.point === 'ack' ? '已读接管' : '不阻塞') + '</div></td>' +
            '<td><div class="queue-target"><span class="queue-target-title">' + esc(item.title) + '</span>' +
            '<span class="queue-target-id mono">' + esc(item.subject) + '</span></div></td>' +
            '<td>' + esc(scopeLabel(item.unitId, item.processId)) + '</td>' +
            '<td>' + esc(item.submitter) + '<div class="queue-target-id mono">' + esc(item.submittedAt) + '</div></td>' +
            '<td>' + tag(statusTag[0], statusTag[1]) + '</td>' +
            '<td><div class="row-actions">' + actions + '</div></td>' +
            '</tr>'
          );
        }).join('') +
        '</tbody></table></div>';
    }

    var outcomes = state.outcomes.length === 0 ? '' : (
      '<section class="card"><header class="card-header"><h2 class="card-title">本次决定结果</h2>' +
      '<div class="card-extra">提交人、决定人、对象版本、决定结果、理由、时间</div></header>' +
      '<div class="card-body"><ul class="outcome-list">' +
      state.outcomes.map(function (row) {
        return '<li>' + esc(row.time) + ' · ' + esc(row.actor) + ' · ' + esc(row.subject) + ' · ' + esc(row.result) +
          ' · 提交人 ' + esc(row.submitter) + ' · 理由：' + esc(row.reason) + '</li>';
      }).join('') +
      '</ul></div></section>'
    );

    return (
      '<div class="page-header"><div><h1 class="page-title">决定队列</h1>' +
      '<p class="page-subtitle">识别验收、评分接受、处置采纳与关闭、校准批准；预警确认是已读接管，不是审批。</p></div></div>' +
      '<p class="sample-note">广白区间合成样本，待甲方复核。决定只在本地记录，不发起任何写操作。</p>' +
      '<section class="card"><header class="card-header"><h2 class="card-title">待决定</h2>' +
      '<div class="card-extra">退回必须写理由，批准的理由可选；管理员不能直接改内容</div></header>' +
      '<div class="card-body"><div class="queue-filter"><span class="queue-filter-label">审批点</span>' + chips + '</div>' +
      toolbar + body + '</div></section>' +
      outcomes
    );
  }

  function applyDecision(ids, mode, reason) {
    var result = mode === 'approve' ? 'approved' : mode === 'return' ? 'returned' : 'ack';
    var who = viewer().name;
    pendingOf(ids).forEach(function (item) {
      if (mode !== 'ack' && item.point === 'ack') return;
      if (mode === 'ack' && item.point !== 'ack') return;
      var time = stamp();
      item.state = result;
      delete state.selected[item.id];
      state.outcomes.unshift({
        time: time, actor: who, subject: item.subject, result: RESULT_LABEL[result],
        submitter: item.submitter, reason: reason || '—'
      });
      state.auditRows.unshift({
        id: 'AUD-' + (90 + state.outcomes.length),
        time: time,
        activity: (mode === 'ack' ? '确认预警' : mode === 'approve' ? '批准' : '退回') + ' · ' + pointById(item.point).label,
        source: item.point === 'accept' ? '识别运行' : item.point === 'score' ? '评估运行' : item.point === 'calibration' ? '校准' : '处置',
        actor: who,
        result: '成功',
        resultTone: 'success',
        subject: item.subject,
        detail: [
          ['提交人', item.submitter], ['决定人', who], ['对象版本', item.subject],
          ['决定结果', RESULT_LABEL[result]], ['理由', reason || '—'],
          ['记录时间', time + ':07'], ['写入时间', time + ':08']
        ]
      });
    });
  }

  /* ---------- 机理与规则治理：列表 + 详情，编辑在详情里 ---------- */
  function govGroups() {
    return data.governance;
  }
  function currentGroup() {
    return govGroups().filter(function (g) { return g.id === state.govGroup; })[0];
  }
  function currentObject() {
    var group = currentGroup();
    return group.objects.filter(function (o) { return o.id === state.govObject; })[0] || group.objects[0];
  }
  function draftValue(obj, edit) {
    var draft = state.govDraft[obj.id];
    return draft && draft[edit.key] !== undefined ? draft[edit.key] : edit.value;
  }

  function renderGovernance() {
    var group = currentGroup();
    var obj = currentObject();
    var tabs = govGroups().map(function (g) {
      return '<button type="button" class="section-tab" data-action="set-gov-group" data-group="' + esc(g.id) + '" data-focus="govgroup:' + esc(g.id) + '"' +
        ' aria-current="' + (g.id === group.id ? 'true' : 'false') + '">' + esc(g.label) + '</button>';
    }).join('');
    var list = group.objects.map(function (o) {
      return (
        '<li><button type="button" class="object-item" data-action="set-gov-object" data-object="' + esc(o.id) + '" data-focus="govobject:' + esc(o.id) + '"' +
        ' aria-current="' + (o.id === obj.id ? 'true' : 'false') + '">' +
        '<span class="object-name">' + esc(o.name) + '</span>' +
        '<span class="object-meta"><span class="mono">' + esc(o.id) + ' · ' + esc(o.version) + '</span>' +
        (o.editable ? tag('review', '可编辑') : tag('neutral', '只读')) + '</span></button></li>'
      );
    }).join('');

    var fields = '<dl class="field-grid">' + obj.fields.map(function (f) {
      return '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>';
    }).join('') + '</dl>';

    var editBlock;
    if (obj.editable) {
      editBlock =
        '<div class="form-grid">' + obj.edits.map(function (edit) {
          var value = draftValue(obj, edit);
          var attrs = ' data-action="gov-edit" data-object="' + esc(obj.id) + '" data-key="' + esc(edit.key) + '" data-focus="govedits:' + esc(obj.id) + ':' + esc(edit.key) + '"';
          return (
            '<label class="form-field' + (edit.type === 'textarea' ? ' form-field--wide' : '') + '"><span>' + esc(edit.label) + '</span>' +
            (edit.type === 'textarea'
              ? '<textarea' + attrs + '>' + esc(value) + '</textarea>'
              : '<input type="text" value="' + esc(value) + '"' + attrs + '>') +
            '</label>'
          );
        }).join('') + '</div>' +
        '<div class="action-bar">' +
        '<button type="button" class="btn btn--sm" data-action="gov-save" data-object="' + esc(obj.id) + '" data-focus="govsave:' + esc(obj.id) + '">保存草稿</button>' +
        '<button type="button" class="btn btn--sm btn--primary" data-action="gov-publish" data-object="' + esc(obj.id) + '" data-focus="govpublish:' + esc(obj.id) + '">发布</button>' +
        '<span class="card-extra">发布需二次确认；发布后该对象转为只读</span>' +
        '</div>';
    } else {
      editBlock = '<p class="readonly-note">已发布版本只读。修订需另提新版本，不能在原版本上改写。</p>';
    }

    var history = obj.history.length === 0
      ? '<p class="inline-note">尚无发布记录。</p>'
      : '<div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">版本</th><th scope="col">时间</th><th scope="col">操作者</th><th scope="col">结果</th></tr></thead><tbody>' +
        obj.history.map(function (row) {
          return '<tr><td class="mono">' + esc(row[0]) + '</td><td class="mono">' + esc(row[1]) + '</td><td>' + esc(row[2]) + '</td><td>' + esc(row[3]) + '</td></tr>';
        }).join('') + '</tbody></table></div>';

    return (
      '<div class="page-header"><div><h1 class="page-title">机理与规则治理</h1>' +
      '<p class="page-subtitle">可编辑对象在详情里编辑，发布需二次确认；已发布版本、数据源与模型版本只读。</p></div></div>' +
      '<p class="sample-note">广白区间合成样本，待甲方复核。编辑与发布只在本地记录。</p>' +
      '<div class="section-tabs" role="tablist">' + tabs + '</div>' +
      '<div class="master-detail">' +
      '<ul class="object-list">' + list + '</ul>' +
      '<section class="card"><header class="card-header"><h2 class="card-title">' + esc(obj.name) + '</h2>' +
      '<div class="card-extra"><span class="mono">' + esc(obj.id) + ' · ' + esc(obj.version) + '</span>' + (obj.editable ? tag('review', '可编辑') : tag('neutral', '只读')) + '</div></header>' +
      '<div class="card-body"><p class="inline-note">' + esc(obj.summary) + '</p>' + fields + editBlock +
      '<div><h3 class="card-title">发布记录</h3>' + history + '</div></div></section>' +
      '</div>'
    );
  }

  /* ---------- 成员与授权 ---------- */
  function renderMembers() {
    var rows = data.members.map(function (m) {
      var scopes = data.units.map(function (u) {
        var checked = m.scopes.indexOf(u.id) >= 0;
        return (
          '<label class="od-row" style="--od-gap:4px"><input type="checkbox" data-action="member-scope" data-member="' + esc(m.id) + '" data-unit="' + esc(u.id) + '"' +
          ' data-focus="member:' + esc(m.id) + ':' + esc(u.id) + '"' + (checked ? ' checked' : '') + '><span>' + esc(u.name) + '</span></label>'
        );
      }).join('');
      return (
        '<tr><td class="cell-strong">' + esc(m.name) + '<div class="queue-target-id mono">' + esc(m.account) + '</div></td>' +
        '<td><select data-action="member-role" data-member="' + esc(m.id) + '" data-focus="role:' + esc(m.id) + '" aria-label="' + esc(m.name) + ' 的工程角色">' +
        '<option value="operator"' + (m.role === 'operator' ? ' selected' : '') + '>操作员</option>' +
        '<option value="admin"' + (m.role === 'admin' ? ' selected' : '') + '>项目管理员</option></select></td>' +
        '<td><div class="od-cluster" style="--od-gap:8px">' + scopes + '</div></td>' +
        '<td>' + esc(m.note) + '</td></tr>'
      );
    }).join('');
    return (
      '<div class="page-header"><div><h1 class="page-title">成员与授权</h1>' +
      '<p class="page-subtitle">工程成员只担任一个工程角色；同一账号可以在不同工程担任不同角色。</p></div></div>' +
      '<p class="sample-note">广白区间合成样本，待甲方复核。修订只在本地记录。</p>' +
      '<section class="card"><header class="card-header"><h2 class="card-title">工程成员</h2>' +
      '<div class="card-extra">管理员拥有完整动作权限；操作员按禁令清单限制</div></header>' +
      '<div class="card-body"><div class="table-wrap"><table class="data-table"><thead><tr>' +
      '<th scope="col">成员</th><th scope="col">工程角色</th><th scope="col">空间范围</th><th scope="col">说明</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="action-bar"><button type="button" class="btn btn--sm btn--primary" data-action="member-save" data-focus="member:save">保存成员修订</button>' +
      '<span class="card-extra">成员修订归项目管理员；账号创建与停用归最高系统管理员</span></div>' +
      '</div></section>'
    );
  }

  /* ---------- 审计与追溯 ---------- */
  function filteredAudit() {
    return state.auditRows.filter(function (row) {
      if (state.auditSource !== 'all' && row.source !== state.auditSource) return false;
      if (state.auditCutoff && row.time > state.auditCutoff + ' 23:59') return false;
      if (state.auditSubject && row.subject.indexOf(state.auditSubject) < 0) return false;
      return true;
    });
  }

  function renderAudit() {
    var rows = filteredAudit();
    var shown = rows.slice(0, state.auditLimit);
    var chips = ['all'].concat(data.auditSources).map(function (source) {
      var label = source === 'all' ? '全部来源' : source;
      return (
        '<button type="button" class="chip" data-action="set-audit-source" data-source="' + esc(source) + '" data-focus="auditsource:' + esc(source) + '"' +
        ' aria-pressed="' + (state.auditSource === source ? 'true' : 'false') + '">' + esc(label) + '</button>'
      );
    }).join('');
    var table = shown.length === 0
      ? emptyBlock('本范围无结果', '这个筛选下没有审计活动', ['放宽来源、截止时间或主体条件后可以继续查看。'])
      : '<div class="table-wrap"><table class="data-table"><thead><tr>' +
        '<th scope="col">发生时间</th><th scope="col">活动</th><th scope="col">来源</th><th scope="col">操作者</th><th scope="col">结果</th><th scope="col">核对</th>' +
        '</tr></thead><tbody>' +
        shown.map(function (row) {
          return (
            '<tr><td class="mono">' + esc(row.time) + '</td><td class="cell-strong">' + esc(row.activity) + '</td>' +
            '<td>' + esc(row.source) + '</td><td>' + esc(row.actor) + '</td><td>' + tag(row.resultTone, row.result) + '</td>' +
            '<td><div class="queue-target"><span class="queue-target-id mono">' + esc(row.subject) + '</span>' +
            evidenceFold(row.detail, 'audit:' + row.id, '核对') + '</div></td></tr>'
          );
        }).join('') + '</tbody></table></div>';
    var more = shown.length < rows.length
      ? '<button type="button" class="btn btn--sm" data-action="audit-more" data-focus="audit:more">加载更早一页</button>'
      : '<span class="card-extra">已显示全部活动</span>';
    return (
      '<div class="page-header"><div><h1 class="page-title">审计与追溯</h1>' +
      '<p class="page-subtitle">读审计与追溯仅项目管理员与最高系统管理员可用；每条记录可核对编号、版本与写入时间。</p></div></div>' +
      '<p class="sample-note">广白区间合成样本，待甲方复核。</p>' +
      '<section class="card"><header class="card-header"><h2 class="card-title">活动台账</h2>' +
      '<div class="card-extra">共 ' + rows.length + ' 条</div></header>' +
      '<div class="card-body"><div class="queue-filter"><span class="queue-filter-label">来源</span>' + chips + '</div>' +
      '<div class="queue-filter">' +
      '<label class="form-field"><span>记录时间不晚于</span><input type="date" value="' + esc(state.auditCutoff) + '" data-action="audit-cutoff" data-focus="audit:cutoff"></label>' +
      '<label class="form-field"><span>精确主体</span><input type="text" value="' + esc(state.auditSubject) + '" placeholder="如 ASSESS-20261208-01@v1" data-action="audit-subject" data-focus="audit:subject"></label>' +
      '<div class="action-bar" style="align-self:end"><button type="button" class="btn btn--sm" data-action="audit-refresh" data-focus="audit:refresh">应用条件</button></div>' +
      '</div>' + table +
      '<div class="action-bar">' + more + '</div></div></section>'
    );
  }

  /* ---------- 风险详情 + 同屏追溯检查器 ---------- */
  function renderRisk() {
    var risks = data.risks.filter(inScope);
    if (risks.length === 0) {
      return (
        '<div class="page-header"><div><h1 class="page-title">风险详情与追溯</h1></div></div>' +
        '<section class="card"><div class="card-body">' +
        emptyBlock('本范围无结果', '当前范围内没有可查看的风险', ['换评估单元或工序后可以继续查看。']) +
        '</div></section>'
      );
    }
    var risk = risks.filter(function (r) { return r.id === state.riskId; })[0] || risks[0];
    var list = risks.map(function (r) {
      return (
        '<li><button type="button" class="object-item" data-action="set-risk" data-risk="' + esc(r.id) + '" data-focus="risk:' + esc(r.id) + '"' +
        ' aria-current="' + (r.id === risk.id ? 'true' : 'false') + '">' +
        '<span class="object-name">' + esc(r.name) + '</span>' +
        '<span class="object-meta"><span class="mono">' + esc(r.id) + '</span>' + riskBadge(r.level) + '</span></button></li>'
      );
    }).join('');
    var chain = risk.chain.map(function (node, index) {
      return (
        (index === 0 ? '' : '<div class="et-connector"></div>') +
        '<div class="et-node' + (node.present ? '' : ' et-node--absent') + '">' +
        '<span class="et-order">' + node.order + '</span>' +
        '<div class="et-main"><div class="et-head"><span class="et-kind">' + esc(node.kind) + '</span>' +
        (node.present ? '<span class="et-id mono">' + esc(node.id) + '</span>' : '') + '</div>' +
        '<div class="et-name">' + esc(node.name) + '</div></div></div>'
      );
    }).join('');
    return (
      '<div class="page-header"><div><h1 class="page-title">风险详情与追溯</h1>' +
      '<p class="page-subtitle">同屏检查器按资料、工序、机理、记录、评估、预警、处置、偏差八段呈现可证明的追溯链边。</p></div></div>' +
      '<p class="sample-note">广白区间合成样本，待甲方复核。</p>' +
      '<div class="master-detail"><ul class="object-list">' + list + '</ul>' +
      '<section class="card"><header class="card-header"><h2 class="card-title">' + esc(risk.name) + '</h2>' +
      '<div class="card-extra"><span class="mono">' + esc(risk.id) + '</span>' + riskBadge(risk.level) + '</div></header>' +
      '<div class="card-body"><p class="inline-note">' + esc(risk.conclusion) + '</p>' +
      evidenceFold(risk.evidence, 'risk:' + risk.id) +
      '<div><h3 class="card-title">全链路追溯检查器</h3>' +
      '<p class="inspector-subject">被检视主体：<span class="mono">risk · ' + esc(risk.id) + '@v1</span> · ' + esc(scopeLabel(risk.unitId, risk.processId)) + '</p></div>' +
      '<div class="et-chain">' + chain + '</div></div></section>' +
      '</div>'
    );
  }

  /* ---------- 系统管理：六项入口归一 ---------- */
  var OPS_TABS = [
    { id: 'access', label: '账号与权限' },
    { id: 'sources', label: '数据来源' },
    { id: 'health', label: '系统健康' },
    { id: 'models', label: '模型版本' },
    { id: 'backup', label: '备份与恢复' },
    { id: 'workflows', label: '工作流管理' }
  ];

  function renderOpsAccess() {
    var accounts = data.ops.accounts.map(function (a) {
      return (
        '<tr><td class="mono cell-strong">' + esc(a.account) + '</td><td>' + esc(a.name) + '</td>' +
        '<td>' + tag(a.status === '启用' ? 'success' : 'neutral', a.status) + '</td>' +
        '<td>' + esc(a.firstLogin) + '</td><td>' + esc(a.publicMaterial) + '</td>' +
        '<td><div class="row-actions"><button type="button" class="btn btn--sm" data-action="ops-stub" data-focus="acct:' + esc(a.account) + '">重置口令</button>' +
        '<button type="button" class="btn btn--sm" data-action="ops-stub" data-focus="acctstop:' + esc(a.account) + '">停用账号</button></div></td></tr>'
      );
    }).join('');
    var projects = data.ops.projects.map(function (p) {
      return (
        '<tr><td class="mono cell-strong">' + esc(p.id) + '</td><td>' + esc(p.name) + '</td>' +
        '<td>' + tag(p.access === '已开通' ? 'success' : 'neutral', p.access) + '</td><td>' + esc(p.owner) + '</td>' +
        '<td><button type="button" class="btn btn--sm" data-action="ops-stub" data-focus="proj:' + esc(p.id) + '">查看成员</button></td></tr>'
      );
    }).join('');
    return (
      '<section class="card"><header class="card-header"><h2 class="card-title">账号</h2>' +
      '<div class="card-extra">账号创建、停用与口令重置归最高系统管理员</div></header>' +
      '<div class="card-body"><div class="table-wrap"><table class="data-table"><thead><tr>' +
      '<th scope="col">账号</th><th scope="col">姓名</th><th scope="col">状态</th><th scope="col">需首次改密</th><th scope="col">公共资料维护</th><th scope="col">操作</th>' +
      '</tr></thead><tbody>' + accounts + '</tbody></table></div>' +
      '<div class="form-grid">' +
      '<label class="form-field"><span>新账号</span><input type="text" placeholder="如 zhao.gong" data-focus="newacct"></label>' +
      '<label class="form-field"><span>姓名</span><input type="text" placeholder="如 赵工" data-focus="newname"></label>' +
      '<div class="action-bar" style="align-self:end"><button type="button" class="btn btn--sm btn--primary" data-action="ops-stub" data-focus="createacct">创建账号</button></div>' +
      '</div></div></section>' +
      '<section class="card"><header class="card-header"><h2 class="card-title">工程开通</h2>' +
      '<div class="card-extra">工程开通与暂停归最高系统管理员</div></header>' +
      '<div class="card-body"><div class="table-wrap"><table class="data-table"><thead><tr>' +
      '<th scope="col">工程标识</th><th scope="col">工程</th><th scope="col">访问状态</th><th scope="col">初始工程风险负责人</th><th scope="col">操作</th>' +
      '</tr></thead><tbody>' + projects + '</tbody></table></div>' +
      '<div class="form-grid">' +
      '<label class="form-field"><span>工程标识</span><input type="text" placeholder="如 PRJ-XX-2026" data-focus="newproj"></label>' +
      '<label class="form-field"><span>初始工程风险负责人</span><input type="text" placeholder="如 陈工" data-focus="newowner"></label>' +
      '<div class="action-bar" style="align-self:end"><button type="button" class="btn btn--sm btn--primary" data-action="ops-stub" data-focus="createproj">开通工程</button></div>' +
      '</div></div></section>'
    );
  }

  function renderOpsSources() {
    var rows = data.ops.sources.map(function (s) {
      return (
        '<tr><td class="mono cell-strong">' + esc(s.id) + '</td><td>' + esc(s.name) + '</td><td>' + esc(s.kind) + '</td>' +
        '<td>' + tag(s.status === '正常' ? 'success' : 'neutral', s.status) + '</td><td class="mono">' + esc(s.last) + '</td></tr>'
      );
    }).join('');
    return (
      '<section class="card"><header class="card-header"><h2 class="card-title">数据来源</h2>' +
      '<div class="card-extra">来源授权归项目管理员；本表只读</div></header>' +
      '<div class="card-body"><p class="readonly-note">数据来源为只读对象：接入与授权在工程侧办理，这里不提供编辑。</p>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr>' +
      '<th scope="col">编号</th><th scope="col">名称</th><th scope="col">类型</th><th scope="col">状态</th><th scope="col">最近一次</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div></div></section>'
    );
  }

  function renderOpsHealth() {
    var rows = data.ops.health.map(function (h) {
      var tone = h.state === '运行中' ? 'running' : h.state === '正常' || h.state === '已完成' ? 'success' : 'neutral';
      return '<tr><td class="mono cell-strong">' + esc(h.item) + '</td><td>' + tag(tone, h.state) + '</td><td>' + esc(h.note) + '</td></tr>';
    }).join('');
    return (
      '<section class="card"><header class="card-header"><h2 class="card-title">系统健康</h2>' +
      '<div class="card-extra">运行健康为只读对象</div></header>' +
      '<div class="card-body"><p class="readonly-note">运行健康只呈现事实，不提供编辑或发布动作。</p>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr>' +
      '<th scope="col">对象</th><th scope="col">状态</th><th scope="col">说明</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div></div></section>'
    );
  }

  function renderOpsModels() {
    var rows = data.ops.models.map(function (m) {
      return (
        '<tr><td class="mono cell-strong">' + esc(m.id) + '</td><td>' + esc(m.name) + '</td><td class="mono">' + esc(m.version) + '</td>' +
        '<td>' + tag(m.state === '生效中' ? 'success' : 'neutral', m.state) + '</td><td class="mono">' + esc(m.released) + '</td></tr>'
      );
    }).join('');
    return (
      '<section class="card"><header class="card-header"><h2 class="card-title">模型版本</h2>' +
      '<div class="card-extra">只读：不提供发布或回滚</div></header>' +
      '<div class="card-body"><p class="readonly-note">模型版本为只读对象，本页不提供发布与回滚动作。</p>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr>' +
      '<th scope="col">编号</th><th scope="col">模型</th><th scope="col">版本</th><th scope="col">状态</th><th scope="col">发布时间</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div></div></section>'
    );
  }

  function renderOpsBackup() {
    var fields = data.ops.backup.fields.map(function (f) {
      return '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>';
    }).join('');
    return (
      '<section class="card"><header class="card-header"><h2 class="card-title">备份与恢复</h2>' +
      '<div class="card-extra">只呈现缺失事实</div></header>' +
      '<div class="card-body">' + emptyBlock('未提供', data.ops.backup.absent, [data.ops.backup.restore]) +
      '<dl class="field-grid">' + fields + '</dl>' +
      '<div class="action-bar"><button type="button" class="btn btn--sm" data-action="goto-ops" data-tab="health" data-focus="backup:health">返回运行健康</button></div>' +
      '</div></section>'
    );
  }

  function currentWorkflow() {
    return data.ops.workflows.filter(function (w) { return w.id === state.wfId; })[0];
  }
  function wfPromptValue(wf, prompt) {
    var draft = state.wfDraft[wf.id];
    return draft && draft.prompts && draft.prompts[prompt.key] !== undefined ? draft.prompts[prompt.key] : prompt.value;
  }
  function wfParamValue(wf, param) {
    var draft = state.wfDraft[wf.id];
    return draft && draft.params && draft.params[param.key] !== undefined ? draft.params[param.key] : param.value;
  }

  function renderOpsWorkflows() {
    var wf = currentWorkflow();
    var catalog = data.ops.workflows.map(function (w) {
      return (
        '<li><button type="button" class="object-item" data-action="set-wf" data-wf="' + esc(w.id) + '" data-focus="wf:' + esc(w.id) + '"' +
        ' aria-current="' + (w.id === wf.id ? 'true' : 'false') + '">' +
        '<span class="object-name">' + esc(w.title) + '</span>' +
        '<span class="object-meta"><span class="mono">' + esc(w.code) + '</span><span class="mono">' + esc(w.effective) + '</span></span></button></li>'
      );
    }).join('');
    var prompts = wf.prompts.map(function (p) {
      return (
        '<label class="form-field form-field--wide"><span>' + esc(p.label) + '</span>' +
        '<textarea data-action="wf-prompt" data-wf="' + esc(wf.id) + '" data-key="' + esc(p.key) + '" data-focus="wfprompt:' + esc(wf.id) + ':' + esc(p.key) + '">' +
        esc(wfPromptValue(wf, p)) + '</textarea></label>'
      );
    }).join('');
    var params = wf.params.map(function (p) {
      return (
        '<label class="form-field"><span>' + esc(p.label) + '（默认 ' + p.def + '，上限 ' + p.max + '）</span>' +
        '<input type="number" step="0.1" value="' + esc(wfParamValue(wf, p)) + '" data-action="wf-param" data-wf="' + esc(wf.id) + '" data-key="' + esc(p.key) + '"' +
        ' data-focus="wfparam:' + esc(wf.id) + ':' + esc(p.key) + '"></label>'
      );
    }).join('');
    var history = wf.history.map(function (h) {
      return '<tr><td class="mono">' + esc(h.version) + '</td><td class="mono">' + esc(h.time) + '</td><td>' + esc(h.actor) + '</td><td>' + esc(h.result) + '</td></tr>';
    }).join('');
    var result = state.wfResult && state.wfResult.wfId === wf.id
      ? '<p class="inline-note">' + esc(state.wfResult.text) + '</p>'
      : '';
    return (
      '<div class="master-detail"><ul class="object-list">' + catalog + '</ul>' +
      '<section class="card"><header class="card-header"><h2 class="card-title">' + esc(wf.title) + '</h2>' +
      '<div class="card-extra"><span class="mono">' + esc(wf.code) + '</span>' + tag('success', '有效配置 ' + wf.effective) + '</div></header>' +
      '<div class="card-body"><dl class="field-grid">' +
      '<div><dt>类型</dt><dd>工作流配置</dd></div>' +
      '<div><dt>代码版本</dt><dd class="mono">' + esc(wf.code) + '</dd></div>' +
      '<div><dt>有效配置版本</dt><dd class="mono">' + esc(wf.effective) + '</dd></div>' +
      '<div><dt>执行阶段</dt><dd>' + esc(wf.stage) + '</dd></div>' +
      '</dl><h3 class="card-title">当前配置</h3>' +
      '<div class="form-grid">' + prompts + params + '</div>' +
      '<div class="action-bar">' +
      '<button type="button" class="btn btn--sm btn--primary" data-action="wf-publish" data-wf="' + esc(wf.id) + '" data-focus="wfpublish:' + esc(wf.id) + '">发布</button>' +
      '<button type="button" class="btn btn--sm" data-action="wf-reset" data-wf="' + esc(wf.id) + '" data-focus="wfreset:' + esc(wf.id) + '">恢复默认</button>' +
      '<span class="card-extra">发布需二次确认</span></div>' + result +
      '<h3 class="card-title">发布记录</h3>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr>' +
      '<th scope="col">配置版本</th><th scope="col">时间</th><th scope="col">操作者</th><th scope="col">结果</th>' +
      '</tr></thead><tbody>' + history + '</tbody></table></div></div></section></div>'
    );
  }

  function renderOps() {
    if (state.user !== 'super') {
      return (
        '<div class="page-header"><div><h1 class="page-title">系统管理</h1></div></div>' +
        '<section class="card"><div class="card-body">' +
        emptyBlock('权限不足', '当前会话不具备系统管理身份', ['账号与工程开通、数据来源、系统健康、模型版本、备份与恢复、工作流管理需要最高系统管理员处理。']) +
        '</div></section>'
      );
    }
    var tabs = OPS_TABS.map(function (t) {
      return '<button type="button" class="section-tab" data-action="set-ops-tab" data-tab="' + esc(t.id) + '" data-focus="opstab:' + esc(t.id) + '"' +
        ' aria-current="' + (state.opsTab === t.id ? 'true' : 'false') + '">' + esc(t.label) + '</button>';
    }).join('');
    var body =
      state.opsTab === 'access' ? renderOpsAccess() :
      state.opsTab === 'sources' ? renderOpsSources() :
      state.opsTab === 'health' ? renderOpsHealth() :
      state.opsTab === 'models' ? renderOpsModels() :
      state.opsTab === 'backup' ? renderOpsBackup() : renderOpsWorkflows();
    var current = OPS_TABS.filter(function (t) { return t.id === state.opsTab; })[0];
    return (
      '<div class="page-header"><div><h1 class="page-title">系统管理 · ' + esc(current.label) + '</h1>' +
      '<p class="page-subtitle">六项入口归一；账号、工程开通、备份与工作流管理都在这里进入。</p></div></div>' +
      '<p class="sample-note">广白区间合成样本，待甲方复核。配置与发布只在本地记录。</p>' +
      '<div class="section-tabs" role="tablist">' + tabs + '</div>' +
      body
    );
  }

  /* ---------- 主区 ---------- */
  function renderMain() {
    var body =
      state.page === 'queue' ? renderQueue() :
      state.page === 'governance' ? renderGovernance() :
      state.page === 'members' ? renderMembers() :
      state.page === 'audit' ? renderAudit() :
      state.page === 'risk' ? renderRisk() : renderOps();
    return '<main id="main-content" class="app-main" tabindex="-1"><div class="page">' + body + '</div></main>';
  }

  /* ---------- 右侧停靠区 ---------- */
  var MSG_LABEL = { user: '用户指令', agent: 'Agent 回复', tool: '工具调用', thinking: '思考过程' };

  function renderDock() {
    if (!state.dockOpen) return '';
    var tabs =
      '<div class="dock-toolbar" role="tablist">' +
      '<button type="button" role="tab" data-action="set-dock-tab" data-tab="todo" data-focus="docktab:todo" aria-selected="' + (state.dockTab === 'todo' ? 'true' : 'false') + '">待办</button>' +
      '<button type="button" role="tab" data-action="set-dock-tab" data-tab="agent" data-focus="docktab:agent" aria-selected="' + (state.dockTab === 'agent' ? 'true' : 'false') + '">助手工作</button>' +
      '<button type="button" class="btn btn--sm" data-action="toggle-dock" data-focus="dock:toggle" aria-label="收起停靠区">' + icon('close', 14) + '</button>' +
      '</div>';
    var body;
    if (state.dockTab === 'todo') {
      var pending = state.decisions.filter(function (d) { return d.state === 'pending' && inScope(d); });
      body = pending.length === 0
        ? emptyBlock('本范围无结果', '当前范围内没有待决定对象', ['换范围或在决定队列里放宽审批点。'])
        : '<ul class="dock-todo-list">' + pending.map(function (d) {
            return (
              '<li class="dock-todo"><span class="dock-todo-title">' + esc(d.title) + '</span>' +
              '<span class="dock-todo-meta">' + esc(pointById(d.point).label) + ' · ' + esc(d.submitter) + ' · ' + esc(d.submittedAt) + '</span>' +
              '<button type="button" class="btn btn--sm" data-action="dock-open" data-id="' + esc(d.id) + '" data-focus="docktodo:' + esc(d.id) + '">在决定队列中打开</button></li>'
            );
          }).join('') + '</ul>';
    } else {
      var session = data.session;
      var main = session.messages.filter(function (m) { return m.kind === 'user' || m.kind === 'agent'; });
      var folded = session.messages.filter(function (m) { return m.kind === 'tool' || m.kind === 'thinking'; });
      body =
        '<div class="od-stack" style="--od-gap:4px"><span class="dock-todo-title">' + esc(session.title) + '</span>' +
        '<span class="dock-todo-meta">' + esc(session.step) + '</span>' +
        '<span class="dock-todo-meta">工作结果：' + esc(session.result) + '</span>' +
        '<div><button type="button" class="btn btn--sm" data-action="return-origin" data-focus="dock:origin">' + esc(session.origin.label) + '</button></div></div>' +
        main.map(function (m) {
          return '<div class="chat-msg' + (m.kind === 'user' ? ' chat-msg--user' : '') + '"><div class="chat-meta">' +
            esc(MSG_LABEL[m.kind]) + ' · ' + esc(m.time) + '</div><div>' + esc(m.text) + '</div></div>';
        }).join('') +
        evidenceFold(folded.map(function (m) { return [MSG_LABEL[m.kind], m.time + ' · ' + m.text]; }), 'dock:tools', '工具调用与思考过程（' + folded.length + ' 条）');
    }
    return (
      '<aside class="right-dock" aria-label="停靠区">' + tabs +
      '<div class="dock-body">' + body + '</div>' +
      '<div class="dock-footer"><div class="chat-composer">' +
      '<input type="text" id="assistant-input" data-focus="dock:input" aria-label="向助手发送消息" placeholder="向助手提问，或交代一项工作…">' +
      '<button type="button" class="btn btn--sm" data-action="send" data-focus="dock:send" aria-label="发送消息">' + icon('arrowRight', 14) + '</button>' +
      '</div></div></aside>'
    );
  }

  /* ---------- 提示与对话框 ---------- */
  function toast(message) {
    var host = document.getElementById('fv-toasts');
    var node = document.createElement('div');
    node.className = 'rf-toast';
    node.textContent = message;
    host.appendChild(node);
    window.setTimeout(function () {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 2600);
  }

  var dlg = document.getElementById('fv-dialog');

  function openDialog(title, bodyHtml, footHtml) {
    if (dlg.open) dlg.close();
    dlg.innerHTML =
      '<div class="dlg-head"><h2 class="dlg-title" id="fv-dialog-title">' + esc(title) + '</h2></div>' +
      '<div class="dlg-body">' + bodyHtml + '</div>' +
      '<div class="dlg-foot">' + footHtml + '</div>';
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
    var reason = dlg.querySelector('#dlg-reason');
    if (reason) reason.focus();
  }

  function closeDialog() {
    if (dlg.open) dlg.close();
  }

  function openReasonDialog(mode, ids) {
    var title = mode === 'approve' ? '批准' : mode === 'return' ? '退回' : '确认已读';
    var note = mode === 'ack'
      ? '预警确认是已读接管，不改变任何对象版本，也不记录理由。'
      : mode === 'approve'
        ? '批准理由可选。管理员不能直接改内容；需要修改时退回给提交人。'
        : '退回必须写理由，提交人按理由修改后以新版本重提。';
    // 预警确认的标题已是「确认已读」，按钮不再叠加「确认」前缀。
    var confirmLabel = mode === 'ack' ? title : '确认' + title;
    var field = mode === 'ack' ? '' :
      '<label class="form-field"><span>理由' + (mode === 'return' ? '（必填）' : '（可选）') + '</span>' +
      '<textarea id="dlg-reason" data-focus="dlg:reason"></textarea></label>' +
      '<p class="field-error" id="dlg-error" hidden>退回必须写理由。</p>';
    openDialog(
      title + '（' + ids.length + ' 项）',
      '<p class="inline-note">' + esc(note) + '</p>' + field,
      '<button type="button" class="btn" data-action="dlg-cancel">取消</button>' +
      '<button type="button" class="btn btn--primary" data-action="dlg-confirm" data-mode="' + esc(mode) + '" data-ids="' + esc(ids.join(',')) + '">' + esc(confirmLabel) + '</button>'
    );
  }

  function openDetailDialog(id) {
    var item = state.decisions.filter(function (d) { return d.id === id; })[0];
    if (!item) return;
    var point = pointById(item.point);
    openDialog(
      item.title,
      '<p class="inline-note">' + esc(point.label) + ' · ' + esc(point.note) + '</p>' +
      '<dl class="field-grid">' +
      '<div><dt>对象版本</dt><dd class="mono">' + esc(item.subject) + '</dd></div>' +
      '<div><dt>范围</dt><dd>' + esc(scopeLabel(item.unitId, item.processId)) + '</dd></div>' +
      '<div><dt>提交人</dt><dd>' + esc(item.submitter) + '</dd></div>' +
      '<div><dt>提交时间</dt><dd class="mono">' + esc(item.submittedAt) + '</dd></div>' +
      '</dl>' +
      '<p>' + esc(item.summary) + '</p>' +
      '<ul class="evidence-list">' + item.evidence.map(function (row) {
        return '<li><span class="k">' + esc(row[0]) + '</span><span class="v">' + esc(row[1]) + '</span></li>';
      }).join('') + '</ul>',
      '<button type="button" class="btn" data-action="dlg-cancel">关闭</button>'
    );
  }

  function openPublishDialog(kind, id) {
    openDialog(
      '发布确认',
      '<p class="inline-note">' + (kind === 'gov'
        ? '发布后该对象生效并转为只读，历史版本保留；原型只在本地记录。'
        : '发布后新配置版本生效，历史配置保留；原型只在本地记录。') + '</p>',
      '<button type="button" class="btn" data-action="dlg-cancel">取消</button>' +
      '<button type="button" class="btn btn--primary" data-action="dlg-publish" data-kind="' + esc(kind) + '" data-id="' + esc(id) + '">确认发布</button>'
    );
  }

  /* ---------- 渲染 ---------- */
  function render() {
    var root = document.getElementById('root');
    var active = document.activeElement;
    var focusKey = active && root.contains(active) ? active.getAttribute('data-focus') : null;
    Array.prototype.forEach.call(root.querySelectorAll('details[data-fold]'), function (node) {
      state.openFolds[node.getAttribute('data-fold')] = node.open;
    });
    root.innerHTML =
      '<div class="app-shell" data-view-mode="full" data-nav="' + (state.navCompact ? 'compact' : 'full') + '" data-dock="' + (state.dockOpen ? 'open' : 'closed') + '">' +
      '<a class="skip-link" href="#main-content">跳到主内容</a>' +
      renderHeader() + renderRibbon() + renderNav() + renderMain() + renderDock() +
      '</div>';
    Array.prototype.forEach.call(root.querySelectorAll('details[data-fold]'), function (node) {
      if (state.openFolds[node.getAttribute('data-fold')] === true) node.open = true;
    });
    if (focusKey) {
      var next = root.querySelector('[data-focus="' + focusKey + '"]');
      if (next) next.focus();
    }
  }

  /* ---------- 交互 ---------- */
  function setScope(unitId, processId) {
    state.unitId = unitId;
    state.processId = processId;
  }

  function goPage(page) {
    if (page.indexOf('ops:') === 0) {
      state.page = 'ops';
      state.opsTab = page.slice(4);
    } else {
      state.page = page;
    }
  }

  document.getElementById('root').addEventListener('click', function (event) {
    var target = event.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');

    if (action === 'nav') {
      event.preventDefault();
      var page = target.getAttribute('data-page');
      if (target.getAttribute('aria-disabled') === 'true') {
        toast('本原型只做完整视图的管理面，业务主线沿用简洁视图');
        return;
      }
      goPage(page);
      render();
      return;
    }
    if (action === 'toggle-nav') { state.navCompact = !state.navCompact; render(); return; }
    if (action === 'toggle-dock') { state.dockOpen = !state.dockOpen; render(); return; }
    if (action === 'set-dock-tab') { state.dockTab = target.getAttribute('data-tab'); render(); return; }
    if (action === 'dock-open') {
      state.page = 'queue';
      state.point = 'all';
      render();
      toast('已在决定队列中定位该对象');
      return;
    }
    if (action === 'return-origin') {
      setScope(data.session.origin.unitId, data.session.origin.processId);
      render();
      toast('已回到「' + scopeLabel(data.session.origin.unitId, data.session.origin.processId) + '」');
      return;
    }
    if (action === 'search') { toast('原型只读：搜索不发起查询'); return; }
    if (action === 'send') { toast('原型只读：消息未发送'); return; }

    /* 决定队列 */
    if (action === 'set-point') { state.point = target.getAttribute('data-point'); render(); return; }
    if (action === 'clear-selection') { state.selected = {}; render(); return; }
    if (action === 'select-all') {
      visibleDecisions().forEach(function (d) { if (d.state === 'pending') state.selected[d.id] = true; });
      render();
      return;
    }
    if (action === 'decide') { openReasonDialog(target.getAttribute('data-mode'), [target.getAttribute('data-id')]); return; }
    if (action === 'batch') {
      var mode = target.getAttribute('data-mode');
      var ids = pendingOf(selectedIds()).filter(function (d) {
        return mode === 'ack' ? d.point === 'ack' : d.point !== 'ack';
      }).map(function (d) { return d.id; });
      if (ids.length === 0) return;
      openReasonDialog(mode, ids);
      return;
    }
    if (action === 'detail') { openDetailDialog(target.getAttribute('data-id')); return; }

    /* 治理 */
    if (action === 'set-gov-group') {
      state.govGroup = target.getAttribute('data-group');
      state.govObject = currentGroup().objects[0].id;
      render();
      return;
    }
    if (action === 'set-gov-object') { state.govObject = target.getAttribute('data-object'); render(); return; }
    if (action === 'gov-save') { toast('草稿已在本地保存，尚未发布'); return; }
    if (action === 'gov-publish') { openPublishDialog('gov', target.getAttribute('data-object')); return; }

    /* 成员 */
    if (action === 'member-save') { toast('原型只在本地记录成员修订'); return; }

    /* 审计 */
    if (action === 'set-audit-source') { state.auditSource = target.getAttribute('data-source'); state.auditLimit = 5; render(); return; }
    if (action === 'audit-refresh') { state.auditLimit = 5; render(); toast('已按当前条件刷新'); return; }
    if (action === 'audit-more') { state.auditLimit += 5; render(); return; }

    /* 风险 */
    if (action === 'set-risk') { state.riskId = target.getAttribute('data-risk'); render(); return; }

    /* 系统管理 */
    if (action === 'set-ops-tab') { state.opsTab = target.getAttribute('data-tab'); render(); return; }
    if (action === 'goto-ops') { state.page = 'ops'; state.opsTab = target.getAttribute('data-tab'); render(); return; }
    if (action === 'ops-stub') { toast('原型只在本地记录，不发起任何写操作'); return; }
    if (action === 'set-wf') { state.wfId = target.getAttribute('data-wf'); render(); return; }
    if (action === 'wf-reset') {
      delete state.wfDraft[target.getAttribute('data-wf')];
      state.wfResult = null;
      render();
      toast('已恢复到当前生效配置');
      return;
    }
    if (action === 'wf-publish') { openPublishDialog('wf', target.getAttribute('data-wf')); return; }
  });

  document.getElementById('root').addEventListener('change', function (event) {
    var target = event.target;
    var action = target.getAttribute('data-action');
    if (action === 'set-unit') { setScope(target.value || null, null); render(); return; }
    if (action === 'set-process') { setScope(state.unitId, target.value || null); render(); return; }
    if (action === 'select') {
      var id = target.getAttribute('data-id');
      if (target.checked) state.selected[id] = true;
      else delete state.selected[id];
      render();
      return;
    }
    if (action === 'audit-cutoff') { state.auditCutoff = target.value; return; }
    if (action === 'member-role') {
      var member = data.members.filter(function (m) { return m.id === target.getAttribute('data-member'); })[0];
      if (member) member.role = target.value;
      return;
    }
    if (action === 'member-scope') {
      var m = data.members.filter(function (x) { return x.id === target.getAttribute('data-member'); })[0];
      var unit = target.getAttribute('data-unit');
      if (!m) return;
      if (target.checked && m.scopes.indexOf(unit) < 0) m.scopes.push(unit);
      if (!target.checked) m.scopes = m.scopes.filter(function (u) { return u !== unit; });
    }
  });

  document.getElementById('root').addEventListener('input', function (event) {
    var target = event.target;
    var action = target.getAttribute('data-action');
    if (action === 'gov-edit') {
      var objId = target.getAttribute('data-object');
      state.govDraft[objId] = state.govDraft[objId] || {};
      state.govDraft[objId][target.getAttribute('data-key')] = target.value;
      return;
    }
    if (action === 'wf-prompt') {
      var wfId = target.getAttribute('data-wf');
      state.wfDraft[wfId] = state.wfDraft[wfId] || { prompts: {}, params: {} };
      state.wfDraft[wfId].prompts[target.getAttribute('data-key')] = target.value;
      return;
    }
    if (action === 'wf-param') {
      var id = target.getAttribute('data-wf');
      state.wfDraft[id] = state.wfDraft[id] || { prompts: {}, params: {} };
      state.wfDraft[id].params[target.getAttribute('data-key')] = target.value;
      return;
    }
    if (action === 'audit-subject') { state.auditSubject = target.value; }
  });

  document.getElementById('root').addEventListener('keydown', function (event) {
    if (event.target.id === 'assistant-input' && event.key === 'Enter') {
      toast('原型只读：消息未发送');
    }
  });

  dlg.addEventListener('click', function (event) {
    var target = event.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');
    if (action === 'dlg-cancel') { closeDialog(); return; }
    if (action === 'dlg-confirm') {
      var mode = target.getAttribute('data-mode');
      var reasonField = dlg.querySelector('#dlg-reason');
      var reason = reasonField ? reasonField.value.trim() : '';
      if (mode === 'return' && !reason) {
        var error = dlg.querySelector('#dlg-error');
        if (error) error.hidden = false;
        if (reasonField) reasonField.focus();
        return;
      }
      applyDecision(target.getAttribute('data-ids').split(','), mode, reason);
      closeDialog();
      render();
      toast('决定已记录在本地，审计台账同步新增一条');
      return;
    }
    if (action === 'dlg-publish') {
      var kind = target.getAttribute('data-kind');
      var id = target.getAttribute('data-id');
      closeDialog();
      if (kind === 'gov') {
        var obj = data.governance.reduce(function (acc, g) {
          return acc || g.objects.filter(function (o) { return o.id === id; })[0];
        }, null);
        if (obj) {
          obj.status = 'published';
          obj.editable = false;
          obj.updated = stamp();
          obj.history.unshift([obj.version, obj.updated, viewer().name, '已发布']);
          delete state.govDraft[obj.id];
        }
        render();
        toast('已发布：对象转为只读');
        return;
      }
      var wf = data.ops.workflows.filter(function (w) { return w.id === id; })[0];
      if (wf) {
        var invalid = wf.params.some(function (p) {
          var raw = wfParamValue(wf, p);
          var num = Number(raw);
          return raw === '' || isNaN(num) || num < 0 || num > p.max;
        });
        if (invalid) {
          state.wfResult = { wfId: wf.id, text: '配置未通过校验：参数需为数字且不超过上限。' };
        } else {
          var version = 'cfg-2026-12-08-' + (wf.history.length + 1);
          wf.effective = version;
          wf.history.unshift({ version: version, time: stamp(), actor: viewer().name, result: '已发布' });
          delete state.wfDraft[wf.id];
          state.wfResult = { wfId: wf.id, text: '已发布：有效配置版本 ' + version + '。' };
        }
      }
      render();
    }
  });

  render();
})();
