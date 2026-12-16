/* ==========================================================================
   简洁视图 · 工程全局看板原型 — 渲染与交互
   范围：首屏看板（单元×工序状态 / 待我处理 / 最近结论）、范围条联动、
   依据逐层展开、三类空态、运行中断与权限不足、右侧单会话 Agent 停靠区。
   原型只读：所有动作只改本地视图状态，不发起任何写操作。
   走查入口：?case=normal|first|failed|denied
   ========================================================================== */
(function () {
  'use strict';

  var data = window.RF_BOARD_DATA;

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
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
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
  var params = new URLSearchParams(window.location.search);
  var CASES = ['normal', 'first', 'failed', 'denied'];
  var state = {
    case: CASES.indexOf(params.get('case')) >= 0 ? params.get('case') : 'normal',
    unitId: null,
    processId: null,
    dockOpen: true,
    confirmed: false,
    draft: '',
    openFolds: {}
  };

  /* ---------- 范围三元组写进地址：刷新、复制链接后仍是同一范围 ---------- */
  function readScopeFromAddress() {
    // 权限不足与尚未划分范围的情形不读取地址里的范围，也不回显任何范围名称。
    if (state.case === 'denied' || state.case === 'first') return;
    var unit = unitById(params.get('unit'));
    var process = processById(params.get('process'));
    state.unitId = unit ? unit.id : null;
    state.processId = process ? process.id : null;
  }

  function writeScopeToAddress() {
    var next = new URLSearchParams(window.location.search);
    next.set('project', data.project.id);
    if (state.unitId) next.set('unit', state.unitId); else next.delete('unit');
    if (state.processId) next.set('process', state.processId); else next.delete('process');
    var query = next.toString();
    window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
  }

  function unitById(id) {
    return data.units.filter(function (u) { return u.id === id; })[0] || null;
  }
  function processById(id) {
    return data.processes.filter(function (p) { return p.id === id; })[0] || null;
  }
  function scopeLabel(unitId, processId) {
    var unit = unitById(unitId);
    var process = processById(processId);
    return (unit ? unit.name : '未选择评估单元') + ' · ' + (process ? process.name : '未选择工序');
  }
  function hasScope() {
    return state.unitId !== null && state.processId !== null;
  }

  /* ---------- 情形模型：四种走查情形共用一份数据 ---------- */
  function model() {
    var m = {
      units: data.units,
      processes: data.processes,
      cells: data.cells,
      todos: data.todos,
      recent: data.recent,
      session: data.session
    };
    if (state.case === 'first') {
      m.units = [];
      m.processes = [];
      m.cells = {};
      m.todos = [];
      m.recent = [];
    }
    if (state.case === 'failed') {
      m.cells = Object.assign({}, data.cells, {
        'U1::PR1': {
          state: 'failed',
          line: '识别运行中断，已完成 3 项并已保存',
          need: ['剩余 2 项未完成', '可以重新发起识别'],
          evidence: [
            ['已完成部分', '3 项风险已保存，可继续查看与评估'],
            ['未完成', '剩余 2 项待识别'],
            ['中断原因', '模型服务超时，已自动重试 2 次'],
            ['可用下一步', '重新发起识别；已保存的 3 项不受影响'],
            ['运行编号', 'RUN-20261208-03']
          ]
        }
      });
      m.todos = [
        {
          title: '识别运行中断',
          unitId: 'U1',
          processId: 'PR1',
          why: '已完成 3 项并已保存，剩余 2 项未完成。',
          who: '你可以继续',
          mine: true,
          action: '重新发起识别',
          evidence: [
            ['已完成部分', '3 项风险已保存'],
            ['未完成', '2 项待识别'],
            ['中断原因', '模型服务超时，已自动重试 2 次'],
            ['运行编号', 'RUN-20261208-03']
          ]
        }
      ].concat(data.todos);
      m.recent = [
        {
          kind: '识别',
          unitId: 'U1',
          processId: 'PR1',
          value: '运行中断，已完成 3 项。',
          evidence: [
            ['时点', '2026-12-08 10:12 · 林工'],
            ['运行编号', 'RUN-20261208-03'],
            ['可用下一步', '重新发起识别']
          ]
        }
      ].concat(data.recent.slice(1));
    }
    return m;
  }

  /* ---------- 状态与风险标签 ---------- */
  var STATE_TAG = {
    active: ['running', '有结论'],
    missing: ['review', '缺条件'],
    none: ['neutral', '尚未开展'],
    empty: ['neutral', '本范围无结果'],
    failed: ['failed', '运行中断']
  };

  var RISK_LABEL = {
    1: '一级 · 重大风险',
    2: '二级 · 较大风险',
    3: '三级 · 一般风险',
    4: '四级 · 低风险'
  };

  function stateTag(key) {
    var tag = STATE_TAG[key] || STATE_TAG.none;
    return '<span class="status-tag status-tag--' + tag[0] + '">' + esc(tag[1]) + '</span>';
  }

  function riskBadge(level) {
    return '<span class="risk-badge risk-badge--' + level + '">' + esc(RISK_LABEL[level]) + '</span>';
  }

  function evidenceFold(rows, key) {
    if (!rows || rows.length === 0) return '';
    return (
      '<details class="technical-details" data-fold="' + esc(key) + '">' +
      '<summary>查看依据</summary>' +
      '<ul class="evidence-list">' +
      rows.map(function (row) {
        return '<li><span class="k">' + esc(row[0]) + '</span><span class="v">' + esc(row[1]) + '</span></li>';
      }).join('') +
      '</ul></details>'
    );
  }

  /* ---------- 顶栏 ---------- */
  function renderHeader() {
    return (
      '<header class="app-header">' +
      '<p class="app-header-title">RiskFlow</p>' +
      '<div class="app-header-meta">' +
      '<div class="app-search"><button type="button" class="app-omnibox" data-action="search" aria-label="搜索">' +
      '<span>搜索风险、资料、任务，或输入命令…</span><kbd>Ctrl K</kbd></button></div>' +
      (state.dockOpen ? '' : '<button type="button" class="btn" data-action="toggle-dock" data-focus="dock:open">打开助手</button>') +
      '<details class="app-user-menu"><summary>' + esc(data.viewer.name) + '</summary>' +
      '<div class="app-user-popover"><span class="who">' + esc(data.viewer.name) + ' · ' + esc(data.viewer.role) + '</span>' +
      '<span class="who">简洁视图 · 无模式开关</span></div></details>' +
      '</div></header>'
    );
  }

  /* ---------- 常驻范围条：与完整视图共用同一范围条语义 ---------- */
  function renderRibbon(m) {
    // 权限不足时不列出任何范围名称，范围条只保留工程与「全部范围（只读）」。
    var units = state.case === 'denied' ? [] : m.units;
    var processes = state.case === 'denied' ? [] : m.processes;
    var options = function (items, selected, blank) {
      return '<option value="">' + esc(blank) + '</option>' + items.map(function (item) {
        return '<option value="' + esc(item.id) + '"' + (item.id === selected ? ' selected' : '') + '>' + esc(item.name) + '</option>';
      }).join('');
    };
    var status = state.case === 'denied'
      ? '<span class="status-tag status-tag--neutral">未获得查看权限</span>'
      : hasScope()
        ? '<span class="status-tag status-tag--running">当前范围</span>'
        : '<span class="status-tag status-tag--neutral">全部范围（只读）</span>';
    return (
      '<div class="scope-ribbon" role="region" aria-label="当前业务范围">' +
      '<span class="scope-ribbon-title">当前范围</span>' +
      '<label>工程<select disabled><option>' + esc(data.project.name) + '</option></select></label>' +
      '<label>评估单元<select data-action="set-unit" data-focus="ribbon:unit"' + (units.length === 0 ? ' disabled' : '') + '>' +
      options(units, state.unitId, '未选择评估单元') + '</select></label>' +
      '<label>本次工序<select data-action="set-process" data-focus="ribbon:process"' + (processes.length === 0 ? ' disabled' : '') + '>' +
      options(processes, state.processId, '未选择工序节点') + '</select></label>' +
      '<div class="scope-ribbon-status">' + status + '</div>' +
      '</div>'
    );
  }

  /* ---------- 分组导航：简洁视图只有「日常工作」一组 ---------- */
  var NAV = [
    { id: 'workbench', label: '工作台', icon: 'overview', current: true },
    { id: 'preparation', label: '工程准备', icon: 'project' },
    { id: 'scope', label: '单元与工序', icon: 'scope' },
    { id: 'identification', label: '风险识别', icon: 'identification' },
    { id: 'assessment', label: '风险评估', icon: 'assessment' },
    { id: 'response', label: '处置与反馈', icon: 'warnings' },
    { id: 'library', label: '资料库', icon: 'doc' },
    { id: 'assistant', label: '助手对话', icon: 'agent' }
  ];

  function renderNav() {
    return (
      '<nav class="app-nav" aria-label="业务导航">' +
      '<ul><li class="app-nav-group"><span class="app-nav-group-label">日常工作</span><ul>' +
      NAV.map(function (entry) {
        return '<li><a href="#' + entry.id + '" data-action="nav"' + (entry.current ? ' aria-current="page"' : '') + '>' +
          icon(entry.icon, 16) + '<span>' + esc(entry.label) + '</span></a></li>';
      }).join('') +
      '</ul></li></ul></nav>'
    );
  }

  /* ---------- 单元 × 工序状态 ---------- */
  function renderMatrix(m) {
    if (m.units.length === 0) {
      return (
        '<section class="card"><header class="card-header"><h2 class="card-title">单元 × 工序状态</h2></header>' +
        '<div class="card-body"><div class="state-block"><span class="status-tag status-tag--neutral">尚未开展</span>' +
        '<h3>这个工程还没有可看的范围</h3>' +
        '<p>工程尚未划分评估单元与工序，因此没有范围状态可呈现。</p>' +
        '<p>需要项目管理员先划分评估单元与工序。</p></div></div></section>'
      );
    }
    var head = '<thead><tr><th scope="col">评估单元</th>' + m.processes.map(function (p) {
      return '<th scope="col">' + esc(p.name) + '</th>';
    }).join('') + '</tr></thead>';
    var body = m.units.map(function (u) {
      var cells = m.processes.map(function (p) {
        var cell = m.cells[u.id + '::' + p.id] || { state: 'none', line: '尚未开展' };
        var pressed = state.unitId === u.id && state.processId === p.id;
        var quiet = cell.state === 'none' || cell.state === 'empty';
        return (
          '<td><button type="button" class="scope-cell' + (quiet ? ' cell-empty' : '') + '" data-action="pick-scope" data-focus="cell:' + esc(u.id + '::' + p.id) + '"' +
          ' data-unit-id="' + esc(u.id) + '" data-process-id="' + esc(p.id) + '" aria-pressed="' + (pressed ? 'true' : 'false') + '">' +
          stateTag(cell.state) +
          (cell.level ? riskBadge(cell.level) : '') +
          '<span class="scope-cell-line">' + esc(cell.line) + '</span>' +
          (cell.need ? '<span class="scope-cell-need">' + esc(cell.need.join('；')) + '</span>' : '') +
          '</button>' + evidenceFold(cell.evidence, 'cell:' + u.id + '::' + p.id) + '</td>'
        );
      }).join('');
      return '<tr><th scope="row">' + esc(u.name) + '<div class="unit-mileage mono">' + esc(u.mileage) + '</div></th>' + cells + '</tr>';
    }).join('');
    return (
      '<section class="card"><header class="card-header"><h2 class="card-title">单元 × 工序状态</h2>' +
      '<div class="card-extra">点任一格进入该范围，范围条随之切换</div></header>' +
      '<div class="card-body"><div class="board-table-wrap"><table class="board-table">' + head + '<tbody>' + body + '</tbody></table></div></div></section>'
    );
  }

  /* ---------- 待我处理 ---------- */
  function renderTodos(m) {
    if (m.todos.length === 0) {
      if (m.units.length === 0) {
        return (
          '<section class="card"><header class="card-header"><h2 class="card-title">待我处理</h2></header>' +
          '<div class="card-body"><div class="state-block"><span class="status-tag status-tag--neutral">尚未开展</span>' +
          '<h3>还没有可处理的事项</h3>' +
          '<p>范围划分完成后，需要你决定或补齐的事项会出现在这里。</p></div></div></section>'
        );
      }
      return (
        '<section class="card"><header class="card-header"><h2 class="card-title">待我处理</h2></header>' +
        '<div class="card-body"><div class="state-block"><span class="status-tag status-tag--neutral">本范围无结果</span>' +
        '<h3>现在没有需要你处理的事项</h3>' +
        '<p>识别、评估与处置都在正常推进，本范围内确无待你决定或补齐的内容。</p></div></div></section>'
      );
    }
    var items = m.todos.map(function (todo) {
      var mine = todo.mine === true;
      return (
        '<li class="todo-item"><div class="todo-main">' +
        '<div class="todo-scope">' + esc(scopeLabel(todo.unitId, todo.processId)) + '</div>' +
        '<h3 class="todo-title">' + esc(todo.title) + '</h3>' +
        '<p class="todo-why">' + esc(todo.why) + '</p>' +
        '<p class="todo-who">' + esc(todo.who) + '</p>' +
        evidenceFold(todo.evidence, 'todo:' + todo.title) +
        '</div>' +
        '<div class="todo-actions">' +
        '<button type="button" class="btn" data-action="todo" data-focus="todo:' + esc(todo.title) + '" data-unit-id="' + esc(todo.unitId) + '" data-process-id="' + esc(todo.processId) + '" data-title="' + esc(todo.title) + '">' + esc(todo.action) + '</button>' +
        '<span class="status-tag status-tag--' + (mine ? 'running' : 'review') + '">' + (mine ? '等你' : '等他人') + '</span>' +
        '</div></li>'
      );
    }).join('');
    return (
      '<section class="card"><header class="card-header"><h2 class="card-title">待我处理</h2>' +
      '<div class="card-extra">' + m.todos.length + ' 项</div></header>' +
      '<div class="card-body"><ul class="todo-list">' + items + '</ul></div></section>'
    );
  }

  /* ---------- 最近的识别与评估结论 ---------- */
  function renderRecent(m) {
    if (m.recent.length === 0) {
      return (
        '<section class="card"><header class="card-header"><h2 class="card-title">最近的识别与评估结论</h2></header>' +
        '<div class="card-body"><div class="state-block"><span class="status-tag status-tag--neutral">尚未开展</span>' +
        '<h3>还没有识别或评估结论</h3>' +
        '<p>范围划分完成后，识别与评估结论会出现在这里。</p></div></div></section>'
      );
    }
    var items = m.recent.map(function (row) {
      return (
        '<li class="recent-item"><div class="recent-kind">' + esc(row.kind) + '</div>' +
        '<div class="recent-body"><div class="recent-scope">' + esc(scopeLabel(row.unitId, row.processId)) + '</div>' +
        '<div class="recent-value">' + esc(row.value) + '</div>' +
        evidenceFold(row.evidence, 'recent:' + row.kind + ':' + row.unitId + '::' + row.processId) + '</div></li>'
      );
    }).join('');
    return (
      '<section class="card"><header class="card-header"><h2 class="card-title">最近的识别与评估结论</h2></header>' +
      '<div class="card-body"><ul class="recent-list">' + items + '</ul></div></section>'
    );
  }

  /* ---------- 权限不足：只说需要谁处理，不出现内部错误码 ---------- */
  function renderDenied() {
    return (
      '<section class="card"><div class="card-body"><div class="state-block">' +
      '<span class="status-tag status-tag--neutral">权限不足</span>' +
      '<h3>你还没有这个工程的查看权限</h3>' +
      '<p>需要项目管理员授权后，才能看到工程全局看板。</p>' +
      '<p>下一步：联系项目管理员（陈工 / 周工）为你开通本工程。</p>' +
      '</div></div></section>'
    );
  }

  /* ---------- 主区 ---------- */
  function renderMain(m) {
    var scopeLine = state.case === 'denied'
      ? '未获得查看权限'
      : hasScope()
        ? '当前范围：' + scopeLabel(state.unitId, state.processId)
        : '全部范围（只读）';
    var body = state.case === 'denied'
      ? renderDenied()
      : renderMatrix(m) + '<div class="board-split">' + renderTodos(m) + renderRecent(m) + '</div>';
    return (
      '<main id="main-content" class="app-main" tabindex="-1">' +
      '<div class="page">' +
      '<div class="page-header"><div><h1 class="page-title">工程全局看板</h1>' +
      '<p class="page-subtitle">' + esc(data.project.name) + ' · ' + esc(scopeLine) + '</p></div></div>' +
      '<p class="sample-note">广白区间合成样本，待甲方复核。原型只读，不发起任何写操作。</p>' +
      body +
      '</div></main>'
    );
  }

  /* ---------- 右侧停靠区：单会话 Agent harness ---------- */
  var MSG_LABEL = { user: '用户指令', agent: 'Agent 回复', result: '工作结果', tool: '工具调用', thinking: '思考过程' };

  function renderDock() {
    if (!state.dockOpen) return '';
    // 未授权或尚未划分范围时不呈现会话内容：会话里的范围名称同样属于工程事实。
    if (state.case === 'denied' || state.case === 'first') {
      var dockNote = state.case === 'denied'
        ? '<p>需要项目管理员授权后，才能在本工程使用工程助手。</p>'
        : '<p>工程划分评估单元与工序后，才能在本工程发起助手工作。</p>';
      return (
        '<aside class="right-dock" aria-label="工程助手">' +
        '<div class="dock-toolbar"><h2>工程助手</h2><button type="button" class="btn" data-action="toggle-dock" data-focus="dock:toggle">收起</button></div>' +
        '<div class="dock-body"><div class="state-block"><span class="status-tag status-tag--neutral">' +
        (state.case === 'denied' ? '权限不足' : '尚未开展') + '</span>' + dockNote + '</div></div></aside>'
      );
    }
    var session = data.session;
    var main = session.messages.filter(function (msg) { return msg.kind === 'user' || msg.kind === 'agent' || msg.kind === 'result'; });
    var folded = session.messages.filter(function (msg) { return msg.kind === 'tool' || msg.kind === 'thinking'; });
    var stream = main.map(function (msg) {
      var confirm = '';
      if (msg.confirm) {
        confirm = state.confirmed
          ? '<div class="chat-confirm"><span class="status-tag status-tag--success">' + icon('check', 12) + '已确认</span></div>'
          : '<div class="chat-confirm"><div>请确认执行业务动作</div><div class="session-step">' + esc(msg.confirm.desc) + '</div>' +
            '<div class="od-cluster" style="--od-gap:8px"><button type="button" class="btn" data-action="confirm-op">' + esc(msg.confirm.accept) + '</button>' +
            '<button type="button" class="btn" data-action="decline-op">' + esc(msg.confirm.decline) + '</button></div></div>';
      }
      return (
        '<div class="chat-msg' + (msg.kind === 'user' ? ' chat-msg--user' : '') + '">' +
        '<div class="chat-meta">' + esc(MSG_LABEL[msg.kind]) + ' · ' + esc(msg.time) + '</div>' +
        '<div>' + esc(msg.text) + '</div>' + confirm + '</div>'
      );
    }).join('');
    var fold = folded.length === 0 ? '' : (
      '<details class="technical-details" data-fold="dock:tools"><summary>工具调用与思考过程（' + folded.length + ' 条）</summary>' +
      '<ul class="evidence-list">' + folded.map(function (msg) {
        return '<li><span class="k">' + esc(MSG_LABEL[msg.kind]) + '</span><span class="v">' + esc(msg.time) + ' · ' + esc(msg.text) + '</span></li>';
      }).join('') + '</ul></details>'
    );
    return (
      '<aside class="right-dock" aria-label="工程助手">' +
      '<div class="dock-toolbar"><h2>工程助手</h2><button type="button" class="btn" data-action="toggle-dock" data-focus="dock:toggle">收起</button></div>' +
      '<div class="dock-body">' +
      '<div class="session-head"><div class="od-row" style="justify-content:space-between">' +
      '<span class="session-title">' + esc(session.title) + '</span>' +
      '<span class="status-tag status-tag--success">' + icon('check', 12) + esc(session.status) + '</span></div>' +
      '<div class="session-step">' + esc(session.step) + '</div>' +
      '<div class="session-result">工作结果：' + esc(session.result) + '</div>' +
      '<div><button type="button" class="btn" data-action="return-origin" data-focus="dock:origin" data-unit-id="' + esc(session.origin.unitId) + '" data-process-id="' + esc(session.origin.processId) + '">' +
      esc(session.origin.label) + '</button></div></div>' +
      stream + fold +
      '</div>' +
      '<div class="dock-footer"><div class="chat-quick">' +
      session.quickPrompts.map(function (prompt) {
        return '<button type="button" class="chat-quick-chip" data-action="quick-ask" data-focus="quick:' + esc(prompt) + '" data-prompt="' + esc(prompt) + '">' + esc(prompt) + '</button>';
      }).join('') +
      '</div><div class="chat-composer"><input type="text" id="assistant-input" data-focus="dock:input" aria-label="向助手发送消息" placeholder="向助手提问，或交代一项工作…">' +
      '<button type="button" class="btn" data-action="send" data-focus="dock:send" aria-label="发送消息">' + icon('arrowRight', 16) + '</button></div></div>' +
      '</aside>'
    );
  }

  /* ---------- 提示 ---------- */
  function toast(message) {
    var host = document.getElementById('rf-toasts');
    var node = document.createElement('div');
    node.className = 'rf-toast';
    node.textContent = message;
    host.appendChild(node);
    window.setTimeout(function () {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 2600);
  }

  /* ---------- 渲染 ---------- */
  function render() {
    var m = model();
    var root = document.getElementById('root');
    // 重渲染会重建 DOM：先记下已展开的折叠项与当前焦点，渲染后按稳定标识恢复。
    var active = document.activeElement;
    var focusKey = active && root.contains(active) ? active.getAttribute('data-focus') : null;
    Array.prototype.forEach.call(root.querySelectorAll('details[data-fold]'), function (node) {
      state.openFolds[node.getAttribute('data-fold')] = node.open;
    });
    root.innerHTML =
      '<div class="app-shell" data-view-mode="simple" data-dock="' + (state.dockOpen ? 'open' : 'closed') + '">' +
      '<a class="skip-link" href="#main-content">跳到主内容</a>' +
      renderHeader() + renderRibbon(m) + renderNav() + renderMain(m) + renderDock() +
      '</div>';
    Array.prototype.forEach.call(root.querySelectorAll('details[data-fold]'), function (node) {
      var key = node.getAttribute('data-fold');
      if (state.openFolds[key] === true) node.open = true;
    });
    if (focusKey) {
      var next = root.querySelector('[data-focus="' + focusKey + '"]');
      if (next) next.focus();
    }
    var box = document.getElementById('assistant-input');
    if (box) box.value = state.draft;
  }

  /* ---------- 交互：事件委托到稳定祖先，渲染后不丢绑定 ---------- */
  function setScope(unitId, processId) {
    state.unitId = unitId;
    state.processId = processId;
    writeScopeToAddress();
  }

  document.getElementById('root').addEventListener('click', function (event) {
    var target = event.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');
    if (action === 'pick-scope' || action === 'return-origin' || action === 'todo') {
      // 权限不足时不接受任何范围写入，看板不会因点击而泄露范围名称。
      if (state.case === 'denied') {
        toast('需要项目管理员授权后才能进入范围');
        return;
      }
      var unitId = target.getAttribute('data-unit-id');
      var processId = target.getAttribute('data-process-id');
      var already = state.unitId === unitId && state.processId === processId;
      setScope(already && action === 'pick-scope' ? null : unitId, already && action === 'pick-scope' ? null : processId);
      render();
      if (action === 'return-origin') toast('已回到「' + scopeLabel(unitId, processId) + '」');
      if (action === 'todo') toast('原型只读：「' + target.getAttribute('data-title') + '」不发起写操作');
      return;
    }
    if (action === 'toggle-dock') {
      state.dockOpen = !state.dockOpen;
      render();
      return;
    }
    if (action === 'confirm-op') {
      state.confirmed = true;
      render();
      toast('原型只读：确认已记录，未发起评估');
      return;
    }
    if (action === 'decline-op') {
      toast('已选择暂不执行');
      return;
    }
    // 快捷提问只填入输入框，不触发重渲染：直接聚焦输入框，光标置于末尾。
    if (action === 'quick-ask') {
      var box = document.getElementById('assistant-input');
      if (!box) return;
      box.value = target.getAttribute('data-prompt') || '';
      state.draft = box.value;
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
      return;
    }
    if (action === 'send') {
      state.draft = '';
      render();
      toast('原型只读：消息未发送');
      return;
    }
    if (action === 'search' || action === 'nav') {
      toast('原型只读：仅呈现工程全局看板');
    }
  });

  document.getElementById('root').addEventListener('change', function (event) {
    var action = event.target.getAttribute('data-action');
    if (action !== 'set-unit' && action !== 'set-process') return;
    if (state.case === 'denied') return;
    // 换单元即清工序，与现行范围三元组的级联一致。
    if (action === 'set-unit') setScope(event.target.value || null, null);
    if (action === 'set-process') setScope(state.unitId, event.target.value || null);
    render();
  });

  document.getElementById('root').addEventListener('input', function (event) {
    if (event.target.id === 'assistant-input') state.draft = event.target.value;
  });

  document.getElementById('root').addEventListener('keydown', function (event) {
    if (event.target.id === 'assistant-input' && event.key === 'Enter') {
      state.draft = '';
      render();
      toast('原型只读：消息未发送');
    }
  });

  readScopeFromAddress();
  writeScopeToAddress();
  render();
})();
