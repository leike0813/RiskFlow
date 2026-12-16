/* ==========================================================================
   四步走查原型（04 号票）— 渲染与交互
   走查问题：操作员能否从上传资料走到处置反馈，管理员能否接到一次确需其决定的事项；
   两人能否仅凭页面看懂当前结果、找到下一步、解释一次风险等级并回到原文；
   哪些信息默认呈现，哪些留到用户追问时展示。
   三段：项目准备 → 从识别到处置 → 处置沿同一观测方案走两遍。
   原型只读：所有动作只改本地视图状态，不发起任何写操作。
   入口：?step=<步骤 id>；范围三元组按票据 12 写进地址（project / unit / process）。
   ========================================================================== */
(function () {
  'use strict';

  var data = window.RF_WALK;
  var params = new URLSearchParams(window.location.search);

  var SEGMENTS = ['段一 · 项目准备', '段二 · 从识别到处置', '段三 · 处置走两遍'];

  /* ---------- 图标：沿用 10／11 号票原型的线性图标集 ---------- */
  var ICONS = {
    overview: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
    project: '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2.5h9A1.5 1.5 0 0 1 21 10v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18Z"/><path d="M3 10h18"/>',
    scope: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 10h16M10 4v16"/>',
    identification: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.8" fill="currentColor" stroke="none"/>',
    assessment: '<path d="M4 20h16"/><path d="M6.5 20v-7M11 20V9.5M15.5 20v-5M20 20V6"/>',
    warnings: '<path d="M12 3.5 2.8 19.2a1 1 0 0 0 .86 1.5h16.7a1 1 0 0 0 .86-1.5Z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none"/>',
    doc: '<path d="M7 3.5h7L19 8.5V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M13.5 3.5V9H19"/>',
    agent: '<path d="M12 3.5c.4 3.8 2 5.6 5.8 6-3.8.4-5.4 2.2-5.8 6-.4-3.8-2-5.6-5.8-6 3.8-.4 5.4-2.2 5.8-6Z"/>',
    queue: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    knowledge: '<path d="M5 4.5h11a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2Z"/><path d="M9 9h6M9 13h6"/>',
    members: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 11.5h5M18.5 9v5"/>',
    audit: '<path d="M6 3.5h9l4 4V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M9 12h6M9 15.5h4"/>'
  };

  function icon(name, size) {
    return '<svg width="' + (size || 14) + '" height="' + (size || 14) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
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

  function tag(tone, text) {
    return '<span class="status-tag status-tag--' + tone + '">' + esc(text) + '</span>';
  }

  var RISK_LABEL = { 1: '一级 · 重大风险', 2: '二级 · 较大风险', 3: '三级 · 一般风险', 4: '四级 · 低风险' };

  function riskBadge(level) {
    return '<span class="risk-badge risk-badge--' + level + '">' + esc(RISK_LABEL[level]) + '</span>';
  }

  function fold(key, label, rows) {
    if (!rows || rows.length === 0) return '';
    return (
      '<details class="technical-details" data-fold="' + esc(key) + '"><summary>' + esc(label) + '</summary>' +
      '<ul class="evidence-list">' +
      rows.map(function (row) {
        return '<li><span class="k">' + esc(row[0]) + '</span><span class="v">' + esc(row[1]) + '</span></li>';
      }).join('') +
      '</ul></details>'
    );
  }

  function kv(rows) {
    return '<dl class="wt-kv">' + rows.map(function (row) {
      return '<dt>' + esc(row[0]) + '</dt><dd>' + esc(row[1]) + '</dd>';
    }).join('') + '</dl>';
  }

  function card(title, extra, body) {
    return (
      '<section class="card"><header class="card-header"><h2 class="card-title">' + esc(title) + '</h2>' +
      (extra ? '<div class="card-extra">' + esc(extra) + '</div>' : '') +
      '</header><div class="card-body">' + body + '</div></section>'
    );
  }

  function pageHead(title, subtitle) {
    return '<div class="page-header"><div><h1 class="page-title">' + esc(title) + '</h1>' +
      (subtitle ? '<p class="page-subtitle">' + esc(subtitle) + '</p>' : '') + '</div></div>';
  }

  function bar(done, total) {
    var pct = total ? Math.round((done / total) * 100) : 0;
    return '<div class="wt-bar" role="img" aria-label="已完成 ' + done + ' / ' + total + '"><span style="width:' + pct + '%"></span></div>';
  }

  /* ---------- 视图状态 ---------- */
  function clone(list) {
    return list.map(function (item) { return Object.assign({}, item); });
  }

  var state = {
    step: 0,
    unitId: null,
    processId: null,
    matches: Object.assign({}, data.matches),
    matchSaved: false,
    suggestionAccepted: false,
    mechApplied: {},
    mechDraft: '',
    promoteRequested: false,
    materials: clone(data.materials),
    doc4Scope: '',
    riskFix: {},
    started: {},
    answerDraft: '',
    answerState: null,
    decisions: clone(data.decisions),
    audit: clone(data.audit),
    execRings: 9,
    execObs: 18,
    pass1Done: false,
    deviation: null,
    changeBasisDraft: '',
    change: null,
    folds: {},
    clock: 0
  };

  data.mechanisms.forEach(function (m) { state.mechApplied[m.id] = m.applied; });

  function stamp() {
    state.clock += 1;
    var mm = 10 + state.clock;
    return '2026-12-11 09:' + (mm < 10 ? '0' + mm : mm);
  }

  /* ---------- 范围与识别条件 ---------- */
  function unitById(id) { return data.units.filter(function (u) { return u.id === id; })[0] || null; }
  function processById(id) { return data.processes.filter(function (p) { return p.id === id; })[0] || null; }
  function scopeLabel(unitId, processId) {
    var unit = unitById(unitId);
    var process = processById(processId);
    return (unit ? unit.name : '未选择评估单元') + ' · ' + (process ? process.name : '未选择工序');
  }
  function hasScope() { return state.unitId !== null && state.processId !== null; }
  function cellKey(unitId, processId) { return unitId + '::' + processId; }

  function missingFor(key) {
    var need = data.needs[key];
    if (!need) return { materials: [], mechanisms: [], who: '' };
    var mechanisms = need.mechanisms.filter(function (name) {
      var id = name.split(' ')[0];
      return !state.mechApplied[id];
    });
    return { materials: need.materials.slice(), mechanisms: mechanisms, who: need.who };
  }

  /* kind: ready 可启动识别 | missing 缺条件 | none 尚未匹配 */
  function cellStatus(key) {
    if (!state.matches[key]) {
      return { kind: 'none', label: '尚未匹配', line: '需要项目管理员在「单元与工序」中匹配', needs: [], who: '' };
    }
    var miss = missingFor(key);
    if (miss.materials.length === 0 && miss.mechanisms.length === 0) {
      return { kind: 'ready', label: '可启动识别', line: '空间范围、匹配工序、适用机理、支持资料四项齐备', needs: [], who: '' };
    }
    var lines = miss.materials.concat(miss.mechanisms).map(function (item) { return '缺 ' + item; });
    return { kind: 'missing', label: '缺条件', line: lines.join('；'), needs: lines, who: miss.who };
  }

  function readyCount() {
    var n = 0;
    Object.keys(state.matches).forEach(function (key) { if (state.matches[key] && cellStatus(key).kind === 'ready') n += 1; });
    return n;
  }

  function hasDraft() {
    return Boolean(state.answerDraft.trim() || state.changeBasisDraft.trim() || state.mechDraft.trim());
  }

  /* ---------- 地址：范围三元组与当前步骤 ---------- */
  function writeAddress() {
    var next = new URLSearchParams(window.location.search);
    next.set('step', STEPS[state.step].id);
    next.set('project', data.project.id);
    if (state.unitId) next.set('unit', state.unitId); else next.delete('unit');
    if (state.processId) next.set('process', state.processId); else next.delete('process');
    var query = next.toString();
    window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
  }

  function readAddress() {
    var stepId = params.get('step');
    var index = STEPS.map(function (s) { return s.id; }).indexOf(stepId);
    state.step = index >= 0 ? index : 0;
    var unit = unitById(params.get('unit'));
    var process = processById(params.get('process'));
    state.unitId = unit ? unit.id : null;
    state.processId = process ? process.id : null;
  }

  /* ---------- 提示与对话框 ---------- */
  function toast(message) {
    var host = document.getElementById('wt-toasts');
    var node = document.createElement('div');
    node.className = 'rf-toast';
    node.textContent = message;
    host.appendChild(node);
    window.setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 2600);
  }

  var dlg = document.getElementById('wt-dialog');

  function openDialog(title, bodyHtml, footHtml) {
    if (dlg.open) dlg.close();
    dlg.innerHTML =
      '<div class="dlg-head"><h2 class="dlg-title" id="wt-dialog-title">' + esc(title) + '</h2></div>' +
      '<div class="dlg-body">' + bodyHtml + '</div>' +
      '<div class="dlg-foot">' + footHtml + '</div>';
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    var reason = dlg.querySelector('#wt-reason');
    if (reason) reason.focus();
  }

  function closeDialog() { if (dlg.open) dlg.close(); }

  /* ---------- 走查要点面板 ---------- */
  function note(step) {
    return (
      '<section class="wt-note" aria-label="走查要点">' +
      '<div class="wt-note-head"><span class="wt-badge">走查件</span><span>本步要看：' + esc(step.title) + '</span></div>' +
      '<ul>' + step.checks.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' +
      '<div class="wt-layers">' +
      '<div><h4>默认呈现</h4><ul>' + step.defaults.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>' +
      '<div><h4>追问才展示</h4><ul>' + step.onAsk.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>' +
      '</div></section>'
    );
  }

  /* ---------- 段一：项目准备 ---------- */
  function renderPrepMatch() {
    var rows = data.units.map(function (unit) {
      var cells = data.processes.map(function (process) {
        var key = cellKey(unit.id, process.id);
        var status = cellStatus(key);
        var matched = Boolean(state.matches[key]);
        return (
          '<td><button type="button" class="wt-match-cell" data-action="toggle-match" data-key="' + esc(key) + '"' +
          ' data-focus="match:' + esc(key) + '" aria-pressed="' + (matched ? 'true' : 'false') + '">' +
          '<span>' + (matched ? '已匹配' : '未匹配') + '</span>' +
          '<small>' + esc(status.label) + '</small></button></td>'
        );
      }).join('');
      return '<tr><th scope="row">' + esc(unit.name) + '<br /><small>' + esc(unit.mileage) + '</small></th>' + cells + '</tr>';
    }).join('');

    var suggestion = state.suggestionAccepted
      ? '<p class="inline-note">建议已采纳：下穿铁路段已匹配换刀作业。</p>'
      : '<p class="inline-note">' + esc(data.matchSuggestion.why) + '</p>' +
        '<div class="wt-actions"><button type="button" class="btn btn--sm" data-action="accept-suggestion">采纳建议</button></div>';

    return (
      pageHead('单元与工序', '用文字描述评估单元，在矩阵里匹配工序；匹配后各组合独立判断是否具备识别条件。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。匹配只在本地记录。</p>' +
      card('评估单元 × 工序匹配', '已具备识别条件的组合 ' + readyCount() + ' 个',
        '<div class="wt-match-wrap"><table class="wt-match"><thead><tr><th scope="col">评估单元</th>' +
        data.processes.map(function (p) { return '<th scope="col">' + esc(p.name) + '</th>'; }).join('') +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<div class="wt-actions"><button type="button" class="btn btn--sm btn--primary" data-action="save-match">保存匹配</button>' +
        '<span class="card-extra">' + (state.matchSaved ? '已保存；未匹配组合仍标为「尚未匹配」' : '尚未保存') + '</span></div>') +
      card('助手建议', '采纳与否由项目管理员决定', suggestion)
    );
  }

  function renderPrepMech() {
    var rows = data.mechanisms.map(function (m) {
      var applied = state.mechApplied[m.id];
      return (
        '<li><div class="wt-item-head"><span class="wt-item-title">' + esc(m.name) + '</span>' +
        tag('neutral', m.scope + ' · ' + m.version) + (applied ? tag('success', '已应用') : tag('review', '未应用')) + '</div>' +
        '<div class="wt-item-meta">' + esc(m.note) + '</div>' +
        '<div class="wt-actions"><button type="button" class="btn btn--sm" data-action="toggle-mech" data-mech="' + esc(m.id) + '"' +
        ' data-focus="mech:' + esc(m.id) + '">' + (applied ? '取消应用' : '应用') + '</button></div></li>'
      );
    }).join('');

    return (
      pageHead('机理与规则治理', '项目管理员采用公共机理，也可补充项目级机理；只有收入公共库才需要最高系统管理员批准。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。应用与提请只在本地记录。</p>' +
      card('风险机理', '应用后，缺该项机理的组合才具备识别条件', '<ul class="wt-list">' + rows + '</ul>') +
      card('项目级机理草稿', '始发井近接既有管线沉降机理 · prj-v0.2',
        '<div class="wt-form"><label>补充说明（未提交）<textarea rows="2" data-action="mech-draft" placeholder="补充该机理适用的条件或限制…">' + esc(state.mechDraft) + '</textarea></label>' +
        '<div class="wt-actions"><button type="button" class="btn btn--sm" data-action="promote-mech">' +
        (state.promoteRequested ? '已提请，等待最高系统管理员批准' : '提请收入公共库') + '</button></div></div>') +
      card('评估方法', '项目管理员只能应用',
        '<p class="inline-note">指标体系与评估方法由最高系统管理员编制；项目管理员在工程内选择应用，不能改写。</p>')
    );
  }

  function renderPrepUpload() {
    var rows = state.materials.map(function (m) {
      var stateTag = m.missing ? tag('review', '未上传') : tag('success', m.state);
      return (
        '<li><div class="wt-item-head"><span class="wt-item-title">' + esc(m.name) + '</span>' + stateTag + '</div>' +
        '<div class="wt-item-meta">归属：' + esc(m.id === 'DOC-04' && state.doc4Scope ? state.doc4Scope : m.scope) + '</div>' +
        (m.id === 'DOC-04'
          ? '<div class="wt-form"><label>这份资料属于哪个单元或工序？<select data-action="doc4-scope" data-focus="doc4">' +
            '<option value="">请选择</option>' +
            data.units.map(function (u) {
              return data.processes.map(function (p) {
                var label = u.name + ' · ' + p.name;
                return '<option value="' + esc(label) + '"' + (state.doc4Scope === label ? ' selected' : '') + '>' + esc(label) + '</option>';
              }).join('');
            }).join('') +
            '</select></label></div>'
          : '') +
        '</li>'
      );
    }).join('');

    return (
      pageHead('资料库', '资料可先上传，供划分单元、设置工序与编制机理使用；上传后自动解析正文。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。原型只读，不上传文件。</p>' +
      card('工程资料', '共 ' + state.materials.length + ' 份',
        '<ul class="wt-list">' + rows + '</ul>' +
        '<div class="wt-actions"><button type="button" class="btn btn--sm btn--primary" data-action="upload">上传资料</button></div>') +
      card('缺少明确归属时', '指出要补充哪个单元或工序的信息',
        '<p class="inline-note">已能独立判断的范围可以继续：归属待确认的资料只影响它该支撑的那个组合。</p>')
    );
  }

  function renderPrepReady() {
    var rows = data.units.map(function (unit) {
      var cells = data.processes.map(function (process) {
        var key = cellKey(unit.id, process.id);
        var status = cellStatus(key);
        var tone = status.kind === 'ready' ? 'running' : status.kind === 'missing' ? 'review' : 'neutral';
        var started = state.started[key];
        return (
          '<td><div class="wt-cell" data-key="' + esc(key) + '">' +
          tag(tone, status.label) +
          '<span class="wt-cell-line">' + esc(status.line) + '</span>' +
          (status.who ? '<span class="wt-cell-need">需要 ' + esc(status.who) + ' 补齐</span>' : '') +
          (status.kind === 'ready'
            ? '<div class="wt-actions"><button type="button" class="btn btn--sm btn--primary" data-action="start-ident" data-key="' + esc(key) + '"' +
              ' data-focus="start:' + esc(key) + '">' + (started ? '已启动（本地记录）' : '启动识别') + '</button></div>'
            : '') +
          '</div></td>'
        );
      }).join('');
      return '<tr><th scope="row">' + esc(unit.name) + '<br /><small>' + esc(unit.mileage) + '</small></th>' + cells + '</tr>';
    }).join('');

    return (
      pageHead('工程全局看板', '各单元独立判断：具备条件的组合可以先启动识别，缺项的组合不阻塞它。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。启动只在本地记录，不发起运行。</p>' +
      card('单元 × 工序状态', '可启动识别 ' + readyCount() + ' 个组合',
        '<div class="wt-match-wrap"><table class="wt-match"><thead><tr><th scope="col">评估单元</th>' +
        data.processes.map(function (p) { return '<th scope="col">' + esc(p.name) + '</th>'; }).join('') +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>')
    );
  }

  /* ---------- 段二：从识别到处置 ---------- */
  function renderIdentResult() {
    var rows = data.risks.map(function (risk) {
      var fix = state.riskFix[risk.id];
      var title = '<span class="wt-item-title' + (fix === 'misidentified' ? ' wt-strike' : '') + '">' + esc(risk.title) + '</span>';
      var fixNote = fix === 'misidentified'
        ? '<p class="inline-note">已标记为误识别，不再进入评估。</p>'
        : fix === 'moved'
          ? '<p class="inline-note">已改归同步注浆工序；本范围的评估不再包含它。</p>'
          : '';
      var actions = risk.questionable && !fix
        ? '<div class="wt-actions"><button type="button" class="btn btn--sm" data-action="fix-risk" data-risk="' + esc(risk.id) + '" data-fix="misidentified">标记为误识别</button>' +
          '<button type="button" class="btn btn--sm" data-action="fix-risk" data-risk="' + esc(risk.id) + '" data-fix="moved">改归同步注浆</button></div>'
        : '';
      return (
        '<li><div class="wt-item-head">' + title + riskBadge(risk.level) + tag('neutral', risk.accept) + '</div>' +
        '<div class="wt-item-meta">' + esc(risk.id) + ' · 置信度 ' + esc(risk.confidence) + ' · 工序 盾构掘进</div>' +
        '<p>' + esc(risk.summary) + '</p>' +
        fold('risk:' + risk.id, '查看依据', [['依据资料与机理', risk.basis]]) +
        fixNote + actions + '</li>'
      );
    }).join('');

    return (
      pageHead('风险记录', '范围：' + scopeLabel(state.unitId, state.processId) + '。依据齐全的风险默认纳入评估，无需逐条勾选。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。纠正与启动只在本地记录。</p>' +
      card('本次识别结果', 'RUN-20261208-01 · 识别出 3 项',
        '<ul class="wt-list">' + rows + '</ul>' +
        '<div class="wt-actions"><button type="button" class="btn btn--sm btn--primary" data-action="start-assess">启动评估</button></div>') +
      card('识别运行', '已完成',
        kv([['运行编号', 'RUN-20261208-01'], ['覆盖工序', '盾构掘进（同步注浆缺专项方案，未覆盖）'], ['依据资料', 'DOC-01 / DOC-02 / DOC-03'], ['适用机理', 'M-PUB-01 v1.4']]))
    );
  }

  function renderAssessExplain() {
    var a = data.assessment;
    var rows = a.indicators.map(function (item) {
      return (
        '<li><div class="wt-item-head"><span class="wt-item-title">' + esc(item.name) + '</span>' +
        (item.state === '暂评' ? tag('review', '暂评') : tag('success', item.state)) + '</div>' +
        '<div class="wt-item-meta">取值 ' + esc(item.value) + ' · ' + esc(item.limit) + '</div>' +
        fold('ind:' + item.name, '回到原文', [['来源', item.source]]) + '</li>'
      );
    }).join('');

    var q = data.siteQuestion;
    var answer = state.answerState;
    var answerBlock = answer
      ? '<p class="inline-note">已记录：' + esc(answer.text) + '（提供者 ' + esc(answer.by) + ' · 核实时间 ' + esc(answer.at) + '）</p>' +
        '<p class="inline-note">' + esc(q.share) + '</p>'
      : '<div class="wt-form"><label>你的回答<textarea rows="2" data-action="answer-draft" placeholder="例如：已完成，观测记录见附件">' + esc(state.answerDraft) + '</textarea></label>' +
        '<div class="wt-actions"><button type="button" class="btn btn--sm btn--primary" data-action="answer-submit">提交回答</button>' +
        '<button type="button" class="btn btn--sm" data-action="answer-unknown">暂不清楚</button></div></div>';

    return (
      pageHead('风险评估', 'R-01 · ' + scopeLabel(state.unitId, state.processId) + '。等级怎么来的、依据哪份原文，都在这一页。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。回答只在本地记录。</p>' +
      card('风险等级', a.record,
        '<div class="wt-split"><div>' + riskBadge(a.level) +
        '<p>P ' + a.p + ' × C ' + a.c + ' → 二级</p>' +
        '<p class="inline-note">' + esc(a.boundary) + '</p></div>' +
        '<div>' + kv([['指标体系与方法', a.method], ['权重版本', a.weights], ['风险矩阵', a.matrix], ['适用规则集', a.ruleSet]]) + '</div></div>') +
      card('指标取值与来源', '缺实测的指标按暂评处理',
        '<ul class="wt-list">' + rows + '</ul>' +
        '<p class="inline-note">' + esc(a.quote) + '</p>') +
      card('需要你回答一个现场问题', '缺的是会改变判断的事实',
        '<div class="wt-ask"><p><strong>' + esc(q.text) + '</strong></p>' +
        '<p class="wt-item-meta">' + esc(q.why) + '</p><p class="wt-item-meta">' + esc(q.who) + '</p>' +
        answerBlock + '</div>')
    );
  }

  function decisionById(id) { return state.decisions.filter(function (d) { return d.id === id; })[0]; }

  /* 审计台账行：提交与决定分别留痕，行内「核对」展开提交人、决定人、理由与对象版本。 */
  function auditRowsHtml() {
    return state.audit.map(function (row, i) {
      var detail = row.submitter
        ? fold('audit:' + i, '核对', [['提交人', row.submitter], ['决定人', row.decider || '—'], ['理由', row.reason || '—'], ['对象版本', row.subject]])
        : '';
      return '<tr><td class="mono">' + esc(row.time) + '</td><td class="cell-strong">' + esc(row.activity) + '</td>' +
        '<td>' + esc(row.source) + '</td><td>' + esc(row.actor) + '</td><td>' + esc(row.result) + '</td>' +
        '<td class="mono">' + esc(row.subject) + detail + '</td></tr>';
    }).join('');
  }

  function renderAdminDecide() {
    var items = state.decisions.filter(function (d) { return d.id !== 'D-03'; });
    var rows = items.map(function (d) {
      var blocked = d.dependsOn && decisionById(d.dependsOn).state !== 'approved';
      var stateTag = d.state === 'approved' ? tag('success', '已批准') : d.state === 'returned' ? tag('failed', '已退回') : tag('review', '待决定');
      var actions = d.state === 'pending'
        ? (blocked
          ? '<span class="wt-item-meta">等待「' + esc(decisionById(d.dependsOn).point) + '」批准</span>'
          : '<button type="button" class="btn btn--sm btn--primary" data-action="decide" data-mode="approve" data-id="' + esc(d.id) + '">批准</button>' +
            '<button type="button" class="btn btn--sm" data-action="decide" data-mode="return" data-id="' + esc(d.id) + '">退回</button>')
        : '';
      return (
        '<tr><td class="cell-strong">' + esc(d.point) + '</td>' +
        '<td>' + esc(d.subject) + '<div class="wt-item-meta">' + esc(d.summary) + '</div></td>' +
        '<td>' + esc(d.submitter) + '<div class="wt-item-meta">' + esc(d.submittedAt) + '</div></td>' +
        '<td>' + stateTag + '</td>' +
        '<td><div class="row-actions">' + actions + '</div></td></tr>'
      );
    }).join('');

    var auditRows = auditRowsHtml();

    return (
      pageHead('决定队列', '管理员不能直接改内容；需要修改时退回给提交人，由提交人按理由改后重提。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。决定只在本地记录。</p>' +
      card('待你决定', '识别与评估阻塞下游，处置与校准不阻塞',
        '<div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">审批点</th><th scope="col">对象</th>' +
        '<th scope="col">提交人</th><th scope="col">状态</th><th scope="col">操作</th></tr></thead><tbody>' + rows + '</tbody></table></div>') +
      card('审计台账', '每条决定记录提交人、决定人、对象版本、结果与理由',
        '<div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">时间</th><th scope="col">活动</th>' +
        '<th scope="col">来源</th><th scope="col">操作者</th><th scope="col">结果</th><th scope="col">对象</th></tr></thead><tbody>' +
        auditRows + '</tbody></table></div>')
    );
  }

  function renderResponseExec() {
    var plan = data.plan;
    var measures = plan.measures.map(function (m) {
      var done = m.id === 'M-01' ? state.execRings : state.execObs;
      return (
        '<li><div class="wt-item-head"><span class="wt-item-title">' + esc(m.name) + '</span>' + tag('running', '执行中') + '</div>' +
        '<div class="wt-item-meta">' + esc(m.detail) + ' · 进度 ' + done + ' / ' + m.total + ' ' + esc(m.unit) + '</div>' +
        '<div class="wt-progress">' + bar(done, m.total) + '</div>' +
        '<div class="wt-actions"><button type="button" class="btn btn--sm" data-action="log-exec" data-measure="' + esc(m.id) + '">登记执行</button></div></li>'
      );
    }).join('');

    return (
      pageHead('处置与反馈', '方案已获采纳。登记执行、上传现场反馈、发起重评都在这里；措施进度与风险等级分开呈现。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。登记只在本地记录。</p>' +
      card('处置方案', plan.id,
        '<ul class="wt-list">' + measures + '</ul>' +
        kv([['完成条件', plan.completion], ['观测方案', plan.observation.id + ' ' + plan.observation.name + ' · ' + plan.observation.frequency]]) +
        '<div class="wt-actions"><button type="button" class="btn btn--sm" data-action="feedback">上传现场反馈</button>' +
        '<button type="button" class="btn btn--sm" data-action="reassess">发起重评</button></div>') +
      card('最新风险等级', plan.latestLevel.record,
        riskBadge(plan.latestLevel.level) + '<p class="wt-item-meta">评估时间 ' + esc(plan.latestLevel.at) + '；等级与措施进度分别呈现，互不覆盖。</p>')
    );
  }

  /* ---------- 段三：处置沿同一观测方案走两遍 ---------- */
  function renderPass1() {
    var plan = data.plan;
    var p1 = data.pass1;
    var measures = plan.measures.map(function (m) {
      return (
        '<li><div class="wt-item-head"><span class="wt-item-title">' + esc(m.name) + '</span>' + tag('success', '本轮已执行') + '</div>' +
        '<div class="wt-item-meta">进度 ' + m.done + ' / ' + m.total + ' ' + esc(m.unit) + '</div>' +
        '<div class="wt-progress">' + bar(m.done, m.total) + '</div></li>'
      );
    }).join('');

    return (
      pageHead('处置 · 第一遍', '按批准条件登记完成：观测方案 ' + plan.observation.id + ' · ' + plan.observation.frequency + '。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。登记只在本地记录。</p>' +
      card('措施进度', plan.id, '<ul class="wt-list">' + measures + '</ul>') +
      card('完成条件核对', p1.window,
        kv([['完成条件', plan.completion], ['沉降速率', p1.rate + '（满足）'], ['注浆压力', p1.pressure + '（满足）']]) +
        '<div class="wt-actions"><button type="button" class="btn btn--sm btn--primary" data-action="register-done">' +
        (state.pass1Done ? '本轮措施已登记完成' : '登记本轮措施完成') + '</button></div>' +
        (state.pass1Done
          ? '<p class="inline-note">已完成条件由操作员登记，无需管理员再次批准；处置任务关闭仍由项目管理员执行。</p>'
          : '')) +
      card('最新风险等级', plan.latestLevel.record,
        riskBadge(plan.latestLevel.level) + '<p class="wt-item-meta">评估时间 ' + esc(plan.latestLevel.at) + '；措施完成不等于风险等级下降，两者分别读。</p>')
    );
  }

  function renderPass2() {
    var p2 = data.pass2;
    var plan = data.plan;
    var deviation = state.deviation
      ? '<p><strong>已记录：' + esc(p2.missWhen) + '漏测 ' + p2.missCount + ' 次</strong></p><p>' + esc(p2.missWhy) + '</p>' +
        '<p class="wt-item-meta">操作员直接记录已发生的事实，管理员可查看；记录本身不改变已批准的措施。</p>'
      : '<p>观测台账显示 ' + esc(p2.missWhen) + ' 缺 2 次观测。</p>' +
        '<div class="wt-actions"><button type="button" class="btn btn--sm btn--primary" data-action="record-deviation">记录漏测</button></div>';

    var change = state.change
      ? '<p><strong>已提交：观测频次 ' + esc(plan.observation.frequency) + ' → ' + esc(p2.newFrequency) + '</strong></p>' +
        '<p>' + esc(state.change.basis) + '</p>' +
        '<p class="wt-item-meta">等待项目管理员决定；决定前原方案继续有效。</p>'
      : '<div class="wt-form"><label>调整为<select data-action="change-frequency" data-focus="change-freq">' +
        '<option value="每 1 小时 1 次">每 1 小时 1 次</option>' +
        '<option value="每 4 小时 1 次">每 4 小时 1 次</option></select></label>' +
        '<label>依据<textarea rows="2" data-action="change-basis" placeholder="说明改动与依据">' + esc(state.changeBasisDraft || p2.basis) + '</textarea></label>' +
        '<div class="wt-actions"><button type="button" class="btn btn--sm btn--primary" data-action="submit-change">提出变更</button></div></div>';

    return (
      pageHead('处置 · 第二遍', '同一观测方案 ' + plan.observation.id + '：记录漏测后，提出调整后续观测频次。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。记录与提交只在本地记录。</p>' +
      '<div class="wt-tri">' +
      '<div class="wt-tri-col"><h3>已发生的偏差</h3>' + deviation + '</div>' +
      '<div class="wt-tri-col"><h3>等待决定的变更</h3>' + change + '</div>' +
      '<div class="wt-tri-col"><h3>当前仍有效的措施</h3>' +
      '<p>' + esc(plan.measures[0].name) + '；' + esc(plan.measures[1].name) + '（' + esc(plan.observation.frequency) + '）。</p>' +
      '<p class="wt-item-meta">变更获批前，原方案继续有效，操作员可继续登记执行与重评。</p></div>' +
      '</div>' +
      card('措施进度与最新风险等级', '分别读出',
        '<div class="wt-split"><div>' + kv([['同步注浆压力与出土量控制', p2.progress.m1], ['加密地表沉降观测', p2.progress.m2]]) + '</div>' +
        '<div>' + riskBadge(p2.latestLevel.level) + '<p class="wt-item-meta">' + esc(p2.latestLevel.record) + ' · ' + esc(p2.latestLevel.at) + '</p>' +
        '<p class="wt-item-meta">沉降速率 ' + esc(p2.rate) + '（' + esc(p2.rateAt) + '）</p></div></div>')
    );
  }

  function renderPass2Decide() {
    var d = decisionById('D-03');
    var p2 = data.pass2;
    var plan = data.plan;
    var blocked = d.state === 'pending';
    var actions = blocked
      ? '<button type="button" class="btn btn--sm btn--primary" data-action="decide" data-mode="approve" data-id="D-03">批准</button>' +
        '<button type="button" class="btn btn--sm" data-action="decide" data-mode="return" data-id="D-03">退回</button>'
      : '';
    var outcome = d.state === 'approved'
      ? '<p class="inline-note">已批准：观测频次自决定起改为 ' + esc(p2.newFrequency) + '，历史观测记录保留；处置方案新增变更版本。</p>'
      : d.state === 'returned'
        ? '<p class="inline-note">已退回：原方案（' + esc(plan.observation.frequency) + '）继续有效，提交人按理由补充后重提。</p>'
        : '<p class="inline-note">决定前原方案（' + esc(plan.observation.frequency) + '）继续有效，操作员可继续登记执行与重评。</p>';

    var auditRows = auditRowsHtml();

    return (
      pageHead('决定队列', '处置变更由项目管理员决定；提交与决定分别留痕。') +
      '<p class="sample-note">广白区间合成样本，待甲方复核。决定只在本地记录。</p>' +
      card('待你决定', d.point,
        '<div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">审批点</th><th scope="col">对象</th>' +
        '<th scope="col">提交人</th><th scope="col">状态</th><th scope="col">操作</th></tr></thead><tbody>' +
        '<tr><td class="cell-strong">' + esc(d.point) + '</td><td>' + esc(d.subject) +
        '<div class="wt-item-meta">' + esc(d.summary) + '</div></td><td>' + esc(d.submitter) +
        '<div class="wt-item-meta">' + esc(d.submittedAt) + '</div></td>' +
        '<td>' + (d.state === 'approved' ? tag('success', '已批准') : d.state === 'returned' ? tag('failed', '已退回') : tag('review', '待决定')) + '</td>' +
        '<td><div class="row-actions">' + actions + '</div></td></tr></tbody></table></div>' +
        outcome) +
      card('审计台账', '提交人与决定人分别记录',
        '<div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">时间</th><th scope="col">活动</th>' +
        '<th scope="col">来源</th><th scope="col">操作者</th><th scope="col">结果</th><th scope="col">对象</th></tr></thead><tbody>' +
        auditRows + '</tbody></table></div>')
    );
  }

  /* ---------- 步骤表 ---------- */
  var STEPS = [
    {
      id: 'prep-match', seg: 0, role: 'admin', nav: 'scope', title: '匹配评估单元与工序',
      scope: { unit: null, process: null },
      checks: [
        '管理员能否在图形界面里一眼看出哪些组合已匹配、哪些还缺什么。',
        '单元用文字描述即可，需要动手的只有匹配这一件事。'
      ],
      defaults: ['单元与里程', '工序名称', '已匹配或未匹配', '每个组合的识别条件是否齐备'],
      onAsk: ['资料里与该组合相关的原文', '助手给出匹配建议的理由'],
      render: renderPrepMatch
    },
    {
      id: 'prep-mech', seg: 0, role: 'admin', nav: 'knowledge', title: '采用与补充风险机理',
      scope: { unit: null, process: null },
      checks: [
        '管理员能否分清公共机理、项目级机理与需要最高系统管理员批准的动作。',
        '应用机理之后，缺该项机理的组合是否随之具备条件。'
      ],
      defaults: ['机理名称、来源与版本', '是否已应用', '草稿与提请入口'],
      onAsk: ['机理的适用条件与原文', '指标体系与评估方法的编制来源'],
      render: renderPrepMech
    },
    {
      id: 'prep-upload', seg: 0, role: 'operator', nav: 'library', title: '上传工程资料与监测表',
      scope: { unit: null, process: null },
      checks: [
        '操作员能否看懂每份资料归属哪个单元与工序。',
        '归属不明的资料是否只指出要补什么，而不阻塞其他范围。'
      ],
      defaults: ['资料名称、归属与解析状态', '未上传或待确认的标记'],
      onAsk: ['资料正文与解析结果', '解析时的定位与置信度'],
      render: renderPrepUpload
    },
    {
      id: 'prep-ready', seg: 0, role: 'operator', nav: 'workbench', title: '找到已具备条件的单元并启动识别',
      scope: { unit: null, process: null },
      checks: [
        '其他单元缺资料时，操作员能否找到已具备条件的组合并启动识别。',
        '缺条件的组合是否写明缺什么、谁能补。'
      ],
      defaults: ['每个组合的状态与一句话结论', '缺项与谁能补', '启动入口'],
      onAsk: ['四项识别基础各自的核对明细', '资料与机理的对应关系'],
      render: renderPrepReady
    },
    {
      id: 'ident-result', seg: 1, role: 'operator', nav: 'identification', title: '查看识别结果并纠正',
      scope: { unit: 'U1', process: 'PR1' },
      checks: [
        '操作员能否看懂每条风险来自哪份资料、哪个工序、哪条机理。',
        '误识别与工序归属错误能否就地纠正，而不必逐条勾选确认。'
      ],
      defaults: ['风险标题、等级与验收方式', '一句话摘要', '纠正入口'],
      onAsk: ['置信度与证据构成', '运行编号、批次与覆盖工序'],
      render: renderIdentResult
    },
    {
      id: 'assess-explain', seg: 1, role: 'operator', nav: 'assessment', title: '解释一次风险等级并回到原文',
      scope: { unit: 'U1', process: 'PR1' },
      checks: [
        '操作员能否说清等级由哪些指标、哪套方法与矩阵得出。',
        '缺现场事实时是否就地提问，回答后同一范围内共用。',
        '能否从指标回到资料原文。'
      ],
      defaults: ['等级、P/C 与一句话结论', '指标取值与来源', '暂评与定级边界', '需要回答的现场问题'],
      onAsk: ['指标体系、权重、矩阵与规则集版本', '每项指标的资料原文'],
      render: renderAssessExplain
    },
    {
      id: 'admin-decide', seg: 1, role: 'admin', nav: 'queue', title: '管理员接到确需其决定的事项',
      scope: { unit: 'U1', process: 'PR1' },
      checks: [
        '管理员能否在一条队列里看清要决定什么、谁提交的、依据是什么。',
        '退回是否必须写理由，批准前下游是否被阻塞。'
      ],
      defaults: ['审批点、对象与摘要', '提交人与时间', '状态与操作'],
      onAsk: ['对象版本的完整内容', '审计台账的编号与写入时间'],
      render: renderAdminDecide
    },
    {
      id: 'response-exec', seg: 1, role: 'operator', nav: 'response', title: '处置执行与反馈',
      scope: { unit: 'U1', process: 'PR1' },
      checks: [
        '操作员能否看清每项措施的进度、完成条件与观测方案。',
        '措施进度与最新风险等级是否分开呈现，互不覆盖。'
      ],
      defaults: ['措施名称与进度', '完成条件', '最新风险等级'],
      onAsk: ['措施依据的方案版本', '现场反馈与重评记录'],
      render: renderResponseExec
    },
    {
      id: 'pass-1', seg: 2, role: 'operator', nav: 'response', title: '第一遍：按批准条件登记完成',
      scope: { unit: 'U1', process: 'PR1' },
      checks: [
        '满足完成条件后，操作员能否自行登记本轮措施完成。',
        '完成后能否仍分别读出措施进度与风险等级。'
      ],
      defaults: ['措施进度', '完成条件与核对结果', '登记入口', '最新风险等级'],
      onAsk: ['观测记录明细', '评估记录版本'],
      render: renderPass1
    },
    {
      id: 'pass-2', seg: 2, role: 'operator', nav: 'response', title: '第二遍：记录漏测并提出调整观测频次',
      scope: { unit: 'U1', process: 'PR1' },
      checks: [
        '两人能否分辨已发生的偏差、等待决定的变更与当前仍有效的措施。',
        '提出变更后，原方案是否仍显示为有效。'
      ],
      defaults: ['三栏状态', '变更的调整内容与依据', '措施进度与最新风险等级'],
      onAsk: ['观测台账明细', '偏差记录与变更的审计条目'],
      render: renderPass2
    },
    {
      id: 'pass-2-decide', seg: 2, role: 'admin', nav: 'queue', title: '管理员决定观测频次变更',
      scope: { unit: 'U1', process: 'PR1' },
      checks: [
        '管理员能否看清变更内容、依据与决定前的效力。',
        '决定后是否留下提交人与决定人。'
      ],
      defaults: ['变更对象与摘要', '决定前的效力说明', '状态与操作'],
      onAsk: ['偏差记录原文', '审计条目的编号与写入时间'],
      render: renderPass2Decide
    }
  ];

  /* ---------- 壳层 ---------- */
  var SIMPLE_NAV = [
    { id: 'workbench', label: '工作台', icon: 'overview' },
    { id: 'preparation', label: '工程准备', icon: 'project' },
    { id: 'scope', label: '单元与工序', icon: 'scope' },
    { id: 'identification', label: '风险识别', icon: 'identification' },
    { id: 'assessment', label: '风险评估', icon: 'assessment' },
    { id: 'response', label: '处置与反馈', icon: 'warnings' },
    { id: 'library', label: '资料库', icon: 'doc' },
    { id: 'assistant', label: '助手对话', icon: 'agent' }
  ];

  var ADMIN_NAV = [
    { id: 'queue', label: '决定队列', icon: 'queue' },
    { id: 'knowledge', label: '机理与规则治理', icon: 'knowledge' },
    { id: 'members', label: '成员与授权', icon: 'members' },
    { id: 'audit', label: '审计与追溯', icon: 'audit' }
  ];

  function renderNav(step) {
    var groups = step.role === 'operator'
      ? [{ group: '日常工作', items: SIMPLE_NAV }]
      : [{ group: '业务主线', items: SIMPLE_NAV }, { group: '治理与管理', items: ADMIN_NAV }];
    return (
      '<nav class="app-nav" aria-label="主导航">' +
      groups.map(function (g) {
        return '<div class="app-nav-group"><span class="app-nav-group-label">' + esc(g.group) + '</span><ul>' +
          g.items.map(function (item) {
            var current = item.id === step.nav;
            return '<li><a href="#' + esc(item.id) + '" data-action="nav" data-page="' + esc(item.id) + '"' +
              (current ? ' aria-current="page"' : '') + '>' + icon(item.icon) +
              '<span class="app-nav-label">' + esc(item.label) + '</span></a></li>';
          }).join('') +
          '</ul></div>';
      }).join('') +
      '</nav>'
    );
  }

  function renderRibbon(step) {
    var options = function (items, selected, blank) {
      return '<option value="">' + esc(blank) + '</option>' + items.map(function (item) {
        return '<option value="' + esc(item.id) + '"' + (item.id === selected ? ' selected' : '') + '>' + esc(item.name) + '</option>';
      }).join('');
    };
    var status = hasScope() ? tag('running', '当前范围') : tag('neutral', '全部范围（只读）');
    return (
      '<div class="scope-ribbon" role="region" aria-label="当前业务范围">' +
      '<span class="scope-ribbon-title">当前范围</span>' +
      '<label>工程<select disabled><option>' + esc(data.project.name) + '</option></select></label>' +
      '<label>评估单元<select data-action="set-unit" data-focus="ribbon:unit">' +
      options(data.units, state.unitId, '未选择评估单元') + '</select></label>' +
      '<label>本次工序<select data-action="set-process" data-focus="ribbon:process">' +
      options(data.processes, state.processId, '未选择工序节点') + '</select></label>' +
      '<div class="scope-ribbon-status">' + status + '</div></div>'
    );
  }

  function renderDock(step) {
    var dock = data.dock[step.id];
    var who = data.people[step.role];
    return (
      '<aside class="right-dock" aria-label="工程助手">' +
      '<div class="dock-toolbar"><h2>' + icon('agent') + ' 工程助手</h2></div>' +
      '<div class="dock-body">' +
      '<div class="session-head"><div class="session-title">' + esc(dock.title) + '</div>' +
      '<div class="session-step">' + esc(dock.step) + '</div></div>' +
      '<div class="session-result">' + esc(dock.result) + '</div>' +
      fold('dock:tools', '工具调用与思考过程（' + dock.tools.length + ' 条）', dock.tools) +
      '</div>' +
      '<div class="dock-footer"><div class="chat-composer">' +
      '<input type="text" data-action="ask" aria-label="向助手发送消息" placeholder="向助手提问，或交代一项工作…">' +
      '</div></div>' +
      '<p class="wt-item-meta" style="padding:0 var(--space-5) var(--space-4)">当前身份：' + esc(who.name) + ' · ' + esc(who.role) + '</p>' +
      '</aside>'
    );
  }

  function renderRail(step) {
    var who = data.people[step.role];
    var dots = STEPS.map(function (s, i) {
      return '<li><button type="button" data-action="goto-step" data-index="' + i + '"' +
        (i === state.step ? ' aria-current="true"' : '') + ' title="' + esc(s.title) + '">' + (i + 1) + '</button></li>';
    }).join('');
    return (
      '<div class="wt-rail" role="navigation" aria-label="走查步骤">' +
      '<button type="button" data-action="step-prev"' + (state.step === 0 ? ' disabled' : '') + ' aria-label="上一步">‹</button>' +
      '<div class="wt-rail-mid"><span class="wt-rail-seg">' + esc(SEGMENTS[step.seg]) + '</span>' +
      '<span class="wt-rail-step">' + (state.step + 1) + ' / ' + STEPS.length + '</span>' +
      '<span class="wt-rail-title">' + esc(step.title) + '</span>' +
      '<span class="wt-rail-role" data-role="' + esc(step.role) + '">' + esc(who.role) + ' · ' + esc(who.name) + '</span></div>' +
      '<ol class="wt-dots">' + dots + '</ol>' +
      '<button type="button" data-action="step-next"' + (state.step === STEPS.length - 1 ? ' disabled' : '') + ' aria-label="下一步">›</button>' +
      '</div>'
    );
  }

  function applyTheme(role) {
    var link = document.getElementById('wt-theme');
    var href = role === 'operator' ? '../simple-view-board-prototype-v2/styles.css' : '../full-view-admin-prototype/styles.css';
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
    document.documentElement.setAttribute('data-view-mode', role === 'operator' ? 'simple' : 'full');
  }

  function render() {
    var step = STEPS[state.step];
    applyTheme(step.role);
    var root = document.getElementById('root');
    var active = document.activeElement;
    var focusKey = active && root.contains(active) ? active.getAttribute('data-focus') : null;
    Array.prototype.forEach.call(root.querySelectorAll('details[data-fold]'), function (node) {
      state.folds[node.getAttribute('data-fold')] = node.open;
    });
    var who = data.people[step.role];
    root.innerHTML =
      '<div class="app-shell" data-view-mode="' + (step.role === 'operator' ? 'simple' : 'full') + '" data-dock="open">' +
      '<a class="skip-link" href="#main-content">跳到主内容</a>' +
      '<header class="app-header"><div class="app-header-title">RiskFlow</div>' +
      '<div class="app-header-meta"><div class="app-omnibox">搜索风险、资料、任务，或输入命令…</div>' +
      '<details class="app-user-menu"><summary>' + esc(who.name) + '</summary>' +
      '<div class="app-user-popover"><div class="who">' + esc(who.name) + '</div><div>' + esc(who.role) + '</div></div></details>' +
      '</div></header>' +
      renderRibbon(step) + renderNav(step) +
      '<main class="app-main" id="main-content"><div class="page">' + note(step) + step.render() + '</div></main>' +
      renderDock(step) +
      '</div>' + renderRail(step);
    Array.prototype.forEach.call(root.querySelectorAll('details[data-fold]'), function (node) {
      var key = node.getAttribute('data-fold');
      if (state.folds[key] === true) node.open = true;
    });
    if (focusKey) {
      var next = root.querySelector('[data-focus="' + focusKey + '"]');
      if (next) next.focus();
    }
    writeAddress();
  }

  /* ---------- 步骤切换 ---------- */
  function gotoStep(index) {
    if (index < 0 || index >= STEPS.length) return;
    var step = STEPS[index];
    state.step = index;
    state.unitId = step.scope.unit;
    state.processId = step.scope.process;
    if (step.id === 'pass-2-decide' && !state.change) {
      state.change = { frequency: data.pass2.newFrequency, basis: data.pass2.basis, at: stamp() };
      toast('为演示需要，已按第 10 步的变更内容代为提交');
    }
    render();
  }

  /* ---------- 决定：批准与退回 ---------- */
  function applyDecision(id, mode, reason) {
    var item = decisionById(id);
    if (!item || item.state !== 'pending') return;
    item.state = mode === 'approve' ? 'approved' : 'returned';
    state.audit.unshift({
      time: stamp(),
      activity: (mode === 'approve' ? '批准' : '退回') + item.point,
      source: '决定',
      actor: data.people.admin.name,
      result: mode === 'approve' ? '已批准' : '已退回',
      subject: item.subject,
      submitter: item.submitter,
      decider: data.people.admin.name,
      reason: reason || '—'
    });
    toast(mode === 'approve' ? '已批准：' + item.point : '已退回：' + item.point);
  }

  function openDecideDialog(mode, id) {
    var item = decisionById(id);
    var title = mode === 'approve' ? '批准' : '退回';
    var note = mode === 'approve'
      ? '批准理由可选。管理员不能直接改内容；需要修改时退回给提交人。'
      : '退回必须写理由，提交人按理由修改后以新版本重提。';
    openDialog(
      title + '（' + item.point + '）',
      '<p class="inline-note">' + esc(note) + '</p>' +
      '<label class="form-field"><span>理由' + (mode === 'return' ? '（必填）' : '（可选）') + '</span>' +
      '<textarea id="wt-reason" rows="3"></textarea></label>' +
      '<p class="field-error" id="wt-error" hidden>退回必须写理由。</p>',
      '<button type="button" class="btn" data-action="dlg-cancel">取消</button>' +
      '<button type="button" class="btn btn--primary" data-action="dlg-confirm" data-mode="' + esc(mode) + '" data-id="' + esc(id) + '">' +
      (mode === 'approve' ? '确认批准' : '确认退回') + '</button>'
    );
  }

  /* ---------- 事件 ---------- */
  function pendingScopeChange(unitId, processId) {
    state.unitId = unitId;
    state.processId = processId;
    render();
  }

  function requestScopeChange(unitId, processId) {
    if (!hasDraft()) { pendingScopeChange(unitId, processId); return; }
    openDialog(
      '有未提交的输入',
      '<p class="inline-note">切换范围会丢弃当前未提交的输入。</p>',
      '<button type="button" class="btn" data-action="dlg-cancel">留在当前范围</button>' +
      '<button type="button" class="btn btn--primary" data-action="dlg-discard" data-unit="' + esc(unitId || '') + '" data-process="' + esc(processId || '') + '">放弃输入并切换</button>'
    );
  }

  document.getElementById('root').addEventListener('click', function (event) {
    var target = event.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');

    if (action === 'step-prev') { gotoStep(state.step - 1); return; }
    if (action === 'step-next') { gotoStep(state.step + 1); return; }
    if (action === 'goto-step') { gotoStep(Number(target.getAttribute('data-index'))); return; }
    if (action === 'nav') { event.preventDefault(); toast('走查件按步骤推进，导航只作对照'); return; }

    if (action === 'toggle-match') {
      var key = target.getAttribute('data-key');
      state.matches[key] = !state.matches[key];
      state.matchSaved = false;
      render();
      return;
    }
    if (action === 'accept-suggestion') {
      state.matches[data.matchSuggestion.key] = true;
      state.suggestionAccepted = true;
      state.matchSaved = false;
      toast('已采纳建议，尚未保存');
      render();
      return;
    }
    if (action === 'save-match') {
      state.matchSaved = true;
      toast('匹配已保存在本地');
      render();
      return;
    }
    if (action === 'toggle-mech') {
      var mech = target.getAttribute('data-mech');
      state.mechApplied[mech] = !state.mechApplied[mech];
      toast(state.mechApplied[mech] ? '已应用该机理' : '已取消应用');
      render();
      return;
    }
    if (action === 'promote-mech') {
      state.promoteRequested = true;
      toast('已提请；需最高系统管理员批准后向各项目发布');
      render();
      return;
    }
    if (action === 'upload') { toast('原型只读：未上传文件'); return; }

    if (action === 'start-ident') {
      var startKey = target.getAttribute('data-key');
      state.started[startKey] = true;
      toast('原型只读：识别运行未发起');
      render();
      return;
    }
    if (action === 'fix-risk') {
      state.riskFix[target.getAttribute('data-risk')] = target.getAttribute('data-fix');
      toast('已记录纠正；本范围的评估清单随之更新');
      render();
      return;
    }
    if (action === 'start-assess') { toast('原型只读：评估运行未发起'); return; }

    if (action === 'answer-submit') {
      var text = state.answerDraft.trim();
      if (!text) { toast('先写下回答，或选择「暂不清楚」'); return; }
      state.answerState = { text: text, by: data.people.operator.name, at: stamp() };
      state.answerDraft = '';
      toast('回答已记录');
      render();
      return;
    }
    if (action === 'answer-unknown') {
      state.answerState = { text: '暂不清楚', by: data.people.operator.name, at: stamp() };
      state.answerDraft = '';
      toast('已记录为暂不清楚');
      render();
      return;
    }

    if (action === 'decide') { openDecideDialog(target.getAttribute('data-mode'), target.getAttribute('data-id')); return; }

    if (action === 'log-exec') {
      if (target.getAttribute('data-measure') === 'M-01') state.execRings = Math.min(12, state.execRings + 1);
      else state.execObs = Math.min(24, state.execObs + 1);
      toast('已登记执行（本地记录）');
      render();
      return;
    }
    if (action === 'feedback') { toast('原型只读：现场反馈未上传'); return; }
    if (action === 'reassess') { toast('原型只读：重评未发起'); return; }

    if (action === 'register-done') {
      state.pass1Done = true;
      toast('已登记本轮措施完成，无需管理员再次批准');
      render();
      return;
    }
    if (action === 'record-deviation') {
      state.deviation = { at: stamp(), by: data.people.operator.name };
      state.audit.unshift({
        time: stamp(), activity: '记录执行偏差', source: '处置', actor: data.people.operator.name,
        result: '已记录', subject: '处置方案 · ' + data.plan.id, submitter: data.people.operator.name
      });
      toast('已记录偏差；已批准的措施不变');
      render();
      return;
    }
    if (action === 'submit-change') {
      var select = document.querySelector('[data-action="change-frequency"]');
      var basis = state.changeBasisDraft.trim() || data.pass2.basis;
      state.change = { frequency: select ? select.value : data.pass2.newFrequency, basis: basis, at: stamp() };
      state.changeBasisDraft = '';
      state.audit.unshift({
        time: stamp(), activity: '提交处置变更', source: '处置', actor: data.people.operator.name,
        result: '待决定', subject: '处置变更 · ' + data.plan.id + ' 变更 1', submitter: data.people.operator.name,
        reason: state.change.basis
      });
      toast('变更已提交，等待项目管理员决定');
      render();
      return;
    }
  });

  document.getElementById('root').addEventListener('change', function (event) {
    var action = event.target.getAttribute('data-action');
    if (action === 'set-unit') { requestScopeChange(event.target.value || null, null); return; }
    if (action === 'set-process') { requestScopeChange(state.unitId, event.target.value || null); return; }
    if (action === 'doc4-scope') { state.doc4Scope = event.target.value; render(); return; }
  });

  document.getElementById('root').addEventListener('input', function (event) {
    var action = event.target.getAttribute('data-action');
    if (action === 'answer-draft') { state.answerDraft = event.target.value; return; }
    if (action === 'change-basis') { state.changeBasisDraft = event.target.value; return; }
    if (action === 'mech-draft') { state.mechDraft = event.target.value; return; }
    if (action === 'ask') { return; }
  });

  document.addEventListener('keydown', function (event) {
    var tagName = event.target && event.target.tagName;
    if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') return;
    if (event.key === 'ArrowLeft') gotoStep(state.step - 1);
    if (event.key === 'ArrowRight') gotoStep(state.step + 1);
  });

  dlg.addEventListener('click', function (event) {
    var target = event.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');
    // 取消后重绘：范围条的选择器回到未切换前的值。
    if (action === 'dlg-cancel') { closeDialog(); render(); return; }
    if (action === 'dlg-confirm') {
      var mode = target.getAttribute('data-mode');
      var field = dlg.querySelector('#wt-reason');
      var reason = field ? field.value.trim() : '';
      if (mode === 'return' && !reason) {
        var error = dlg.querySelector('#wt-error');
        if (error) error.hidden = false;
        return;
      }
      closeDialog();
      applyDecision(target.getAttribute('data-id'), mode, reason);
      render();
      return;
    }
    if (action === 'dlg-discard') {
      state.answerDraft = '';
      state.changeBasisDraft = '';
      state.mechDraft = '';
      closeDialog();
      pendingScopeChange(target.getAttribute('data-unit') || null, target.getAttribute('data-process') || null);
      return;
    }
  });

  readAddress();
  render();
})();
