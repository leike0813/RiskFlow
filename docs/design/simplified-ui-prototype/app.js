/* ==========================================================================
   RiskFlow Electron 桌面端双模式原型 — 状态管理、渲染器与全路径交互逻辑
   ========================================================================== */
(function () {
  'use strict';

  const state = window.RF_INITIAL_DATA();
  let lastTriggerSelector = null;
  let dialogConfig = null;
  let cmdQuery = '';

  /* ---------- 基础工具 ---------- */
  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function nowTimeStr() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function shortClock() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function getUser(id) {
    return state.users.find((u) => u.id === (id || state.ui.activeUserId)) || state.users[0];
  }

  function getProject(id) {
    return state.projects.find((p) => p.id === (id || state.ui.selectedProjectId)) || state.projects[0];
  }

  function getUnit(id) {
    return state.units.find((u) => u.id === (id || state.ui.selectedUnitId)) || state.units[0];
  }

  function getProcess(id) {
    return state.processes.find((p) => p.id === (id || state.ui.selectedProcessId)) || state.processes[0];
  }

  function getMatrixEntry(unitId, processId) {
    const key = `${unitId || state.ui.selectedUnitId}::${processId || state.ui.selectedProcessId}`;
    return state.matrix[key] || { matched: false, docIds: [], mechanismIds: [], missingItems: [] };
  }

  function ensureMatrixEntry(unitId, processId) {
    const key = `${unitId}::${processId}`;
    if (!state.matrix[key]) {
      state.matrix[key] = { matched: false, docIds: [], mechanismIds: [], missingItems: [], lastIdentifiedAt: null, identifiedRunId: null };
    }
    return state.matrix[key];
  }

  function nextId(list, prefix) {
    const max = list.reduce((m, it) => Math.max(m, parseInt(String(it.id).replace(/\D/g, ''), 10) || 0), 0);
    return `${prefix}${max + 1}`;
  }

  function getMechanism(id) {
    return state.mechanisms.find((m) => m.id === id) || null;
  }

  function getDoc(id) {
    return state.documents.find((d) => d.id === id) || null;
  }

  function getRisk(id) {
    return state.risks.find((r) => r.id === id) || null;
  }

  function getTreatmentByRisk(riskId) {
    return state.treatments.find((t) => t.riskId === riskId) || null;
  }

  function isProjectAdmin(user) {
    const u = user || getUser();
    return u.projectRole === 'project_admin' || u.isSuperAdmin;
  }

  function isSuperAdmin(user) {
    const u = user || getUser();
    return !!u.isSuperAdmin;
  }

  function canDecideApproval(submittedById, requiredRole, user) {
    const u = user || getUser();
    if (!u) return { ok: false, reason: '未识别当前用户' };
    if (submittedById && submittedById === u.id) {
      return { ok: false, reason: '提交者本人不可审批自己的申请（按人员身份校验）' };
    }
    if (requiredRole === 'super_admin') {
      return u.isSuperAdmin
        ? { ok: true }
        : { ok: false, reason: '须由最高管理员审阅并决定' };
    }
    if (requiredRole === 'project_admin') {
      return u.projectRole === 'project_admin'
        ? { ok: true }
        : { ok: false, reason: '须由本项目另一位项目管理员决定' };
    }
    return { ok: false, reason: '无决定权限' };
  }

  function addAudit(action, scope, detail, selfApprovalCheck) {
    const u = getUser();
    state.auditLogs.unshift({
      id: `AUD-${String(state.auditLogs.length + 1).padStart(2, '0')}`,
      time: nowTimeStr(),
      actor: `${u.name}（${u.projectRoleLabel}）`,
      action,
      scope,
      detail,
      selfApprovalCheck: selfApprovalCheck || '不涉及审批'
    });
  }

  function toast(msg) {
    const box = document.getElementById('rf-toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'rf-toast';
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3200);
  }

  /* ---------- 统一内联 SVG 图标（遵循 .od-icon 契约，线宽统一 1.6） ---------- */
  function icon(name, size) {
    const s = size || 15;
    const paths = {
      shield: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"/>',
      home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/>',
      layers: '<path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z"/><path d="M3 12l9 4.5 9-4.5"/><path d="M3 16.5L12 21l9-4.5"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
      radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l5-5"/>',
      gauge: '<path d="M4 16a8 8 0 1116 0"/><path d="M12 16l4-5"/><circle cx="12" cy="16" r="1.5"/>',
      wrench: '<path d="M14.7 6.3a4 4 0 00-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 005.4-5.4l-2.5 2.5-2-2 1.5-3.5z"/>',
      book: '<path d="M4 5.5A2.5 2.5 0 016.5 3H20v17H6.5A2.5 2.5 0 004 22V5.5z"/><path d="M8 7h8M8 11h6"/>',
      grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
      sliders: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="11" cy="18" r="2" fill="currentColor"/>',
      users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 19a6 6 0 0112 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15 19a5 5 0 016-4"/>',
      history: '<path d="M3 12a9 9 0 103-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
      spark: '<path d="M12 3l2.2 6.2L20 12l-5.8 2.8L12 21l-2.2-6.2L4 12l5.8-2.8L12 3z"/>',
      check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
      alert: '<path d="M12 3L2.5 19.5h19L12 3z"/><path d="M12 9v4.5"/><circle cx="12" cy="16.8" r="0.8" fill="currentColor"/>',
      close: '<path d="M6 6l12 12M18 6L6 18"/>',
      panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
      chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
      chevronRight: '<path d="M9 6l6 6-6 6"/>',
      chevronDown: '<path d="M6 9l6 6 6-6"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      send: '<path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4 18-7z"/>',
      doc: '<path d="M6 3h8l4 4v14H6V3z"/><path d="M14 3v4h4M9 12h6M9 16h4"/>',
      returnArrow: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
      lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
      play: '<path d="M7 5l12 7-12 7V5z"/>',
      edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/>'
    };
    const inner = paths[name] || paths.doc;
    return `<svg class="od-icon" style="--od-icon-size:${s}px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }

  /* 风险四级三重编码：颜色 + 几何形状 + 文字 */
  function riskBadge(level, fallbackText) {
    if (level === 1) {
      return `<span class="risk-badge risk-badge-1"><span aria-hidden="true">◆</span> 一级 · 重大风险</span>`;
    }
    if (level === 2) {
      return `<span class="risk-badge risk-badge-2"><span aria-hidden="true">▲</span> 二级 · 较大风险</span>`;
    }
    if (level === 3) {
      return `<span class="risk-badge risk-badge-3"><span aria-hidden="true">■</span> 三级 · 一般风险</span>`;
    }
    if (level === 4) {
      return `<span class="risk-badge risk-badge-4"><span aria-hidden="true">●</span> 四级 · 低风险</span>`;
    }
    return `<span class="risk-badge risk-badge-pending"><span aria-hidden="true">○</span> ${esc(fallbackText || '待定级')}</span>`;
  }

  function treatmentStatusTag(status) {
    const map = {
      needs_plan: ['tag-warn', '待提出/采用方案'],
      pending_approval: ['tag-review', '方案待管理员决定'],
      active: ['tag-blue', '措施执行中'],
      returned: ['tag-error', '已退回待修订'],
      completed: ['tag-success', '本轮措施已完成']
    };
    const [cls, label] = map[status] || ['tag', status];
    return `<span class="tag ${cls}">${label}</span>`;
  }

  /* ---------- 派生统计与待办队列（按提交者本人排除自批） ---------- */
  function getScopeReadiness(unitId, processId) {
    const entry = getMatrixEntry(unitId, processId);
    if (!entry.matched) {
      return { ready: false, state: 'unmatched', label: '该单元未匹配此工序', reasons: ['尚未在单元与工序匹配中启用此组合'] };
    }
    const reasons = [];
    if (!entry.docIds || entry.docIds.length === 0) reasons.push('缺少适用工程资料或现场数据');
    if (!entry.mechanismIds || entry.mechanismIds.length === 0) reasons.push('缺少适用风险机理');
    if (entry.missingItems && entry.missingItems.length > 0) {
      entry.missingItems.forEach((m) => reasons.push(m));
    }
    if (reasons.length > 0) {
      return { ready: false, state: 'missing', label: '缺少必要依据', reasons };
    }
    return { ready: true, state: 'ready', label: '四项业务条件已齐备，可启动识别', reasons: [] };
  }

  function getUncoveredProcessesForUnit(unitId) {
    const uid = unitId || state.ui.selectedUnitId;
    return state.processes
      .map((pr) => {
        const entry = getMatrixEntry(uid, pr.id);
        if (!entry.matched) return null;
        if (entry.lastIdentifiedAt) return null;
        const rd = getScopeReadiness(uid, pr.id);
        return { process: pr, readiness: rd };
      })
      .filter(Boolean);
  }

  function getScopedRisks(unitId, processId) {
    const uid = unitId || state.ui.selectedUnitId;
    const pid = processId || state.ui.selectedProcessId;
    if (state.ui.identificationCoverageMode === 'all') {
      return state.risks.filter((r) => r.unitId === uid);
    }
    return state.risks.filter((r) => r.unitId === uid && r.processId === pid);
  }

  function collectPendingApprovals() {
    const u = getUser();
    const actionable = [];
    const selfSubmitted = [];
    const otherRole = [];

    // 1. 处置初案审批 (T3)
    state.treatments.forEach((tr) => {
      const risk = getRisk(tr.riskId);
      if (!risk) return;
      if (tr.status === 'pending_approval') {
        const check = canDecideApproval(tr.submittedById, 'project_admin', u);
        const item = {
          kind: 'treatment_initial',
          id: tr.id,
          riskId: risk.id,
          unitId: risk.unitId,
          processId: risk.processId,
          title: `处置方案待决定：${risk.title}`,
          summary: `${tr.submittedByName}提交 · ${tr.frequency}`,
          submittedById: tr.submittedById,
          submittedByName: tr.submittedByName,
          submittedAt: tr.submittedAt,
          check
        };
        if (check.ok) actionable.push(item);
        else if (tr.submittedById === u.id) selfSubmitted.push(item);
        else otherRole.push(item);
      }
      // 2. 处置变更审批 (T6 -> T3)
      if (tr.pendingChange && tr.pendingChange.status === 'pending') {
        const ch = tr.pendingChange;
        const check = canDecideApproval(ch.submittedById, 'project_admin', u);
        const item = {
          kind: 'treatment_change',
          id: ch.id,
          treatmentId: tr.id,
          riskId: risk.id,
          unitId: risk.unitId,
          processId: risk.processId,
          title: `处置变更申请：${risk.title}`,
          summary: `${ch.submittedByName}提议调整为「${ch.proposedFrequency}」`,
          reason: ch.reason,
          submittedById: ch.submittedById,
          submittedByName: ch.submittedByName,
          submittedAt: ch.submittedAt,
          check
        };
        if (check.ok) actionable.push(item);
        else if (ch.submittedById === u.id) selfSubmitted.push(item);
        else otherRole.push(item);
      }
    });

    // 3. 公共库与规则修订审批 (K4 / K6)
    state.governanceRequests.forEach((req) => {
      if (req.status !== 'pending') return;
      const check = canDecideApproval(req.submittedById, req.requiredApproverRole, u);
      const item = {
        kind: 'governance',
        id: req.id,
        title: req.title,
        summary: `${req.submittedByName}提交 · ${req.requiredApproverLabel}`,
        reason: req.summary,
        submittedById: req.submittedById,
        submittedByName: req.submittedByName,
        submittedAt: req.submittedAt,
        check
      };
      if (check.ok) actionable.push(item);
      else if (req.submittedById === u.id) selfSubmitted.push(item);
      else otherRole.push(item);
    });

    return { actionable, selfSubmitted, otherRole };
  }

  function collectActionableTasks() {
    const missingEvidence = state.risks.filter((r) => r.assessment.status === 'needs_evidence');
    const worseningAlerts = state.risks.filter((r) => r.assessment.newObservation && !r.assessment.newObservation.isAcknowledgedByNewAssessment);
    const openQuestions = state.risks.filter((r) => r.fieldQuestion && r.fieldQuestion.status === 'open');
    const needsTreatments = state.treatments.filter((t) => t.status === 'needs_plan' || t.status === 'returned');
    const approvals = collectPendingApprovals();
    return { missingEvidence, worseningAlerts, openQuestions, needsTreatments, approvals };
  }

  function getActiveModelRun() {
    return state.agentRuns.find((r) => r.status === 'running' && r.occupiesModelSlot) || null;
  }

  /* ---------- 助手会话（agent harness）：每个会话保存自己的消息流、工具活动与工作状态 ---------- */
  function getSession() {
    return state.agentRuns.find((r) => r.id === state.ui.activeSessionId)
      || state.agentRuns.find((r) => r.kind === 'chat')
      || state.agentRuns[0];
  }

  function findSessionMessage(msgId) {
    for (const run of state.agentRuns) {
      const msg = (run.messages || []).find((m) => m.id === msgId);
      if (msg) return { run, msg };
    }
    return null;
  }

  function sessionStatusTag(status) {
    const map = {
      idle: ['tag', '空闲'],
      queued: ['tag-warn', '排队等待模型'],
      running: ['tag-blue', '进行中'],
      needs_input: ['tag-warn', '待回答'],
      completed: ['tag-success', '已完成'],
      failed: ['tag-error', '失败']
    };
    const [cls, label] = map[status] || ['tag', status];
    return `<span class="tag ${cls}">${label}</span>`;
  }

  const MSG_LABEL = { user: '用户指令', agent: 'Agent 消息', result: '工作结果', tool: '工具调用', thinking: '思考过程' };

  function renderConfirmBox(msg) {
    const ca = msg.confirmAction;
    if (ca.confirmed) {
      return `<div class="chat-confirm-box"><span class="tag tag-success">${icon('check', 12)} 已确认并执行</span></div>`;
    }
    return `
      <div class="chat-confirm-box">
        <div style="font-weight:600;font-size:var(--text-xs);color:var(--blue);margin-bottom:3px">请确认执行业务动作</div>
        <div style="font-size:var(--text-xs);color:var(--text-2);margin-bottom:7px">${esc(ca.desc)}</div>
        <div class="od-cluster" style="--od-gap:6px">
          <button type="button" class="btn btn-primary btn-xs" data-action="confirm-assistant-op" data-msg-id="${msg.id}">确认启动</button>
          <button type="button" class="btn btn-xs" data-action="cancel-assistant-op" data-msg-id="${msg.id}">暂不执行</button>
        </div>
      </div>
    `;
  }

  /* 主消息直接呈现，工具调用与思考过程默认折叠（低 verbose） */
  function renderSessionStream(run) {
    const msgs = run.messages || [];
    const mainMsgs = msgs.filter((m) => m.kind === 'user' || m.kind === 'agent' || m.kind === 'result');
    const foldedMsgs = msgs.filter((m) => m.kind === 'tool' || m.kind === 'thinking');
    return `
      ${mainMsgs.map((m) => `
        <div class="chat-msg ${m.kind === 'user' ? 'chat-msg-user' : 'chat-msg-assistant'}">
          <div class="chat-meta">${MSG_LABEL[m.kind]} · ${esc(m.time)}</div>
          <div>${esc(m.text)}</div>
          ${m.citations && m.citations.length > 0 ? `
            <div class="od-cluster" style="margin-top:6px;--od-gap:4px">
              ${m.citations.map((c) => `<span class="tag">${esc(c)}</span>`).join('')}
            </div>
          ` : ''}
          ${m.originLink ? `
            <div style="margin-top:6px">
              <button type="button" class="btn btn-xs" data-action="jump-origin-msg" data-page="${m.originLink.page}" data-unit-id="${m.originLink.unitId}" data-process-id="${m.originLink.processId}">
                ${icon('returnArrow', 12)} ${esc(m.originLink.label)}
              </button>
            </div>
          ` : ''}
          ${m.confirmAction ? renderConfirmBox(m) : ''}
        </div>
      `).join('')}
      ${foldedMsgs.length > 0 ? `
        <details class="tech-fold">
          <summary>工具调用与思考过程（${foldedMsgs.length} 条，默认折叠）</summary>
          <div class="od-stack" style="--od-gap:6px">
            ${foldedMsgs.map((m) => `
              <div style="font-size:var(--text-xs)">
                <span class="tag" style="margin-right:4px">${MSG_LABEL[m.kind]}</span>
                <span class="mono" style="color:var(--text-3)">${esc(m.time)}</span>
                <div style="color:var(--text-2);margin-top:2px">${esc(m.text)}</div>
              </div>
            `).join('')}
          </div>
        </details>
      ` : ''}
    `;
  }

  function renderSessionHead(run) {
    return `
      <div class="session-head">
        <div class="od-row" style="justify-content:space-between;gap:6px">
          <strong class="session-title">${esc(run.title)}</strong>
          ${sessionStatusTag(run.status)}
        </div>
        <div class="session-step">${esc(run.stepLabel || '')}</div>
        ${run.resultSummary ? `<div class="session-result"><strong>工作结果：</strong>${esc(run.resultSummary)}</div>` : ''}
        <div class="od-cluster" style="--od-gap:6px;margin-top:6px">
          <button type="button" class="btn btn-xs" data-action="return-run-origin" data-run-id="${run.id}">
            ${icon('returnArrow', 12)} ${esc(run.origin.label)}
          </button>
          ${run.occupiesModelSlot ? `<button type="button" class="btn btn-xs" data-action="advance-model-queue">推进完成当前占用</button>` : ''}
        </div>
      </div>
    `;
  }

  function renderSessionTools(run) {
    if (!run.tools || run.tools.length === 0) return '';
    return `
      <details class="tech-fold">
        <summary>工具活动摘要与运行编号（${esc(run.id)}）</summary>
        <div class="od-stack" style="--od-gap:4px">
          ${run.tools.map((t) => `
            <div class="od-row" style="justify-content:space-between;font-size:11px">
              <span class="mono">${esc(t.name)}</span>
              <span style="color:var(--text-2)">${esc(t.target)} · ${esc(t.duration)} · ${esc(t.status)}</span>
            </div>
          `).join('')}
        </div>
      </details>
    `;
  }

  function renderSessionInput(inputId) {
    return `
      <div class="chat-quick-prompts">
        <button type="button" class="chat-quick-chip" data-action="quick-ask" data-prompt="帮我沿用当前范围启动风险评估">沿用范围启动评估</button>
        <button type="button" class="chat-quick-chip" data-action="quick-ask" data-prompt="为什么下穿铁路段会出现超限沉降风险？">追问沉降依据</button>
        <button type="button" class="chat-quick-chip" data-action="quick-ask" data-prompt="帮我直接批准我提交的处置变更">测试助手防自批</button>
      </div>
      <div class="od-row" style="--od-gap:6px">
        <input
          id="${inputId}"
          type="text"
          class="od-fill"
          placeholder="向助手提问，或交代一项工作…"
          aria-label="向助手发送消息"
          value="${esc(state.ui.assistantInput)}"
        />
        <button type="button" class="btn btn-primary btn-xs" style="min-height:var(--control-height)" data-action="send-assistant" data-input="${inputId}" aria-label="发送消息">
          ${icon('send', 13)}
        </button>
      </div>
    `;
  }

  /* ---------- 导航配置（简洁模式 vs 完整模式架构级区分） ---------- */
  function getNavConfig() {
    const tasks = collectActionableTasks();
    const isSimple = state.ui.viewMode === 'simple';
    const primary = [
      { id: 'dashboard', label: '工作台', icon: 'home', badge: tasks.missingEvidence.length + tasks.worseningAlerts.length + tasks.approvals.actionable.length },
      { id: 'preparation', label: '工程准备', icon: 'layers', badge: 0 },
      { id: 'scope', label: '单元与工序', icon: 'grid', badge: 0 },
      { id: 'identification', label: '风险识别', icon: 'radar', badge: tasks.openQuestions.length },
      { id: 'assessment', label: '风险评估', icon: 'gauge', badge: tasks.missingEvidence.length + tasks.worseningAlerts.length, warn: true },
      { id: 'treatment', label: '处置与反馈', icon: 'wrench', badge: tasks.needsTreatments.length + tasks.approvals.actionable.filter((a) => a.kind !== 'governance').length },
      { id: 'library', label: '资料库', icon: 'book', badge: 0 },
      { id: 'assistant', label: '助手对话', icon: 'spark', badge: state.agentRuns.filter((r) => r.status === 'running' || r.status === 'queued').length }
    ];
    if (isSimple) {
      return [{ label: '日常工作', items: primary }];
    }
    const admin = [
      { id: 'governance', label: '机理与规则治理', icon: 'sliders', badge: state.governanceRequests.filter((g) => g.status === 'pending').length },
      { id: 'members', label: '成员与授权', icon: 'users', badge: 0 },
      { id: 'audit', label: '审计与追溯', icon: 'history', badge: 0 }
    ];
    return [
      { label: '业务主线', items: primary },
      { label: '治理与管理', items: admin }
    ];
  }

  /* ---------- 顶栏、范围条、左导航渲染 ---------- */
  function renderTopbar() {
    const u = getUser();
    const p = getProject();
    const isSimple = state.ui.viewMode === 'simple';
    const tasks = collectActionableTasks();
    const dockBadge = isSimple
      ? state.agentRuns.filter((r) => r.status === 'running' || r.status === 'queued').length
      : tasks.approvals.actionable.length + state.agentRuns.filter((r) => r.status === 'running' || r.status === 'queued').length;

    return `
      <header class="app-header">
        <div class="topbar-left">
          <button type="button" class="app-brand" data-action="nav" data-page="dashboard" title="回到工作台">
            <span class="app-brand-mark">${icon('shield', 13)}</span>
            <span>RiskFlow</span>
          </button>
          <span class="topbar-divider" aria-hidden="true"></span>
          <span class="topbar-project-chip" title="${esc(p.name)}">
            <span class="od-truncate">${esc(p.name)}</span>
          </span>
        </div>

        <div class="topbar-center">
          <button type="button" class="app-omnibox" id="btn-omnibox" data-action="open-cmd" aria-label="打开全局命令搜索">
            <span class="app-omnibox-left">
              ${icon('search', 13)}
              <span class="od-truncate">搜索风险、单元工序、资料条款或快捷跳转…</span>
            </span>
            <kbd class="kbd">Ctrl K</kbd>
          </button>
        </div>

        <div class="topbar-right">
          <div class="mode-switch" role="group" aria-label="切换视图模式">
            <button type="button" class="mode-switch-btn" data-action="set-mode" data-mode="simple" aria-pressed="${isSimple ? 'true' : 'false'}">
              简洁模式
            </button>
            <button type="button" class="mode-switch-btn" data-action="set-mode" data-mode="full" aria-pressed="${!isSimple ? 'true' : 'false'}">
              完整模式
            </button>
          </div>

          <button type="button" class="topbar-btn" data-action="toggle-dock" aria-pressed="${state.ui.dockOpen ? 'true' : 'false'}">
            ${icon(isSimple ? 'spark' : 'panel', 13)}
            <span>${isSimple ? '工程助手' : '工作停靠栏'}</span>
            ${dockBadge > 0 ? `<span class="topbar-badge">${dockBadge}</span>` : ''}
          </button>

          <div class="user-menu-wrap">
            <button type="button" class="user-menu-btn" id="btn-user-menu" data-action="toggle-user-menu" aria-expanded="${state.ui.userMenuOpen ? 'true' : 'false'}" aria-haspopup="menu">
              <span class="user-avatar">${esc(u.avatar)}</span>
              <span>${esc(u.name)} · ${esc(u.projectRoleLabel)}</span>
              ${icon('chevronDown', 12)}
            </button>
            <div class="user-popover" role="menu" ${state.ui.userMenuOpen ? '' : 'hidden'}>
              <div class="user-popover-head">
                <div class="user-popover-title">切换登录身份（验证职责边界与防自批）</div>
                <div style="font-size:11px;color:var(--text-2)">当前项目：${esc(p.name)}</div>
              </div>
              ${state.users.map((usr) => `
                <button type="button" class="user-role-item" role="menuitemradio" aria-checked="${usr.id === u.id ? 'true' : 'false'}" data-action="switch-user" data-user-id="${usr.id}">
                  <span>
                    <span class="user-role-name">${esc(usr.name)} · ${esc(usr.projectRoleLabel)}</span>
                    <span class="user-role-desc">${esc(usr.permissionsDesc)}</span>
                  </span>
                  ${usr.id === u.id ? `<span style="color:var(--blue)">${icon('check', 14)}</span>` : ''}
                </button>
              `).join('')}
            </div>
          </div>
        </div>
      </header>
    `;
  }

  function renderScopeRibbon() {
    const unit = getUnit();
    const proc = getProcess();
    const rd = getScopeReadiness(unit.id, proc.id);
    const isSimple = state.ui.viewMode === 'simple';
    const activeRun = getActiveModelRun();

    return `
      <div class="scope-ribbon" role="region" aria-label="当前业务范围">
        <div class="scope-controls">
          <span style="font-size:var(--text-xs);font-weight:600;color:var(--text-2)">当前范围</span>
          <label class="scope-field">
            <span>评估单元</span>
            <select data-action="change-unit" aria-label="选择评估单元">
              ${state.units.map((u) => `<option value="${u.id}" ${u.id === unit.id ? 'selected' : ''}>${esc(u.name)}（${esc(u.mileage)}）</option>`).join('')}
            </select>
          </label>
          <span class="scope-sep" aria-hidden="true">/</span>
          <label class="scope-field">
            <span>本次工序</span>
            <select data-action="change-process" aria-label="选择本次工序">
              ${state.processes.map((pr) => {
                const entry = getMatrixEntry(unit.id, pr.id);
                const mark = !entry.matched ? '（未匹配）' : (entry.missingItems.length > 0 ? '（缺专项方案）' : '');
                return `<option value="${pr.id}" ${pr.id === proc.id ? 'selected' : ''}>${esc(pr.name)}${mark}</option>`;
              }).join('')}
            </select>
          </label>
        </div>

        <div class="scope-status-cluster">
          ${rd.ready
            ? `<span class="tag tag-success">${icon('check', 12)} 范围就绪</span>`
            : `<span class="tag tag-warn">${icon('alert', 12)} ${esc(rd.label)}</span>`}
          ${!isSimple && activeRun
            ? `<span class="tag tag-blue mono">本地模型并发 1/1 占用中 · 页面查阅不受阻塞</span>`
            : ''}
          <span class="tag" title="本原型数据来自广白区间简化重构合成走查案例">合成案例 · 广白区间</span>
        </div>
      </div>
    `;
  }

  function renderSidebar() {
    const groups = getNavConfig();
    const isSimple = state.ui.viewMode === 'simple';
    return `
      <nav class="app-nav" aria-label="主导航">
        <button type="button" class="app-nav-collapse" data-action="toggle-nav" title="${state.ui.navCompact ? '展开导航' : '折叠导航'}">
          <span class="nav-text">${isSimple ? '日常任务导航' : '管理员工作台'}</span>
          ${icon(state.ui.navCompact ? 'chevronRight' : 'chevronLeft', 14)}
        </button>

        ${groups.map((grp) => `
          <div class="nav-section">
            <div class="nav-section-label">${esc(grp.label)}</div>
            <ul class="nav-list">
              ${grp.items.map((item) => `
                <li>
                  <button type="button" class="nav-btn" data-action="nav" data-page="${item.id}" aria-current="${state.ui.activePage === item.id ? 'page' : 'false'}" title="${esc(item.label)}">
                    <span class="nav-btn-main">
                      ${icon(item.icon, 15)}
                      <span class="nav-text od-truncate">${esc(item.label)}</span>
                    </span>
                    ${item.badge > 0 ? `<span class="nav-count ${item.warn ? 'nav-count-warn' : ''}">${item.badge}</span>` : ''}
                  </button>
                </li>
              `).join('')}
            </ul>
          </div>
        `).join('')}

        <div class="nav-footer">
          <div class="nav-footer-card">
            <div style="font-weight:600;color:var(--text);margin-bottom:2px">${isSimple ? '简洁模式已开启' : '完整审计模式'}</div>
            <div>${isSimple ? '仅展示结论、待处理事项与下一步，隐藏内部编号与技术台账。' : '开放图形化匹配、机理规则治理、成员授权与全链路审计追溯。'}</div>
          </div>
        </div>
      </nav>
    `;
  }

  /* ---------- 页面 1：工作台（简洁模式：当前范围状态 + 待处理 + 最近结论；完整模式：全局管控台） ---------- */
  function renderDashboard() {
    const unit = getUnit();
    const proc = getProcess();
    const rd = getScopeReadiness(unit.id, proc.id);
    const tasks = collectActionableTasks();
    const scopedRisks = state.risks.filter((r) => r.unitId === unit.id && r.processId === proc.id);
    const isSimple = state.ui.viewMode === 'simple';
    const u = getUser();

    const highCount = state.risks.filter((r) => r.assessment.level === 1 || r.assessment.level === 2).length;
    const activeTreatments = state.treatments.filter((t) => t.status === 'active').length;

    const lastIdentRun = state.identificationRuns.find((r) => r.unitId === unit.id && r.processId === proc.id);
    const lastAssessRun = state.assessmentRuns.find((r) => r.unitId === unit.id && r.processId === proc.id);

    const myTodoCards = [];
    tasks.worseningAlerts.forEach((r) => {
      myTodoCards.push({
        tag: '监测预警',
        tagCls: 'tag-error',
        title: `${r.title} 出现今日恶化观测`,
        desc: `昨日等级为${r.assessment.levelText}，今日 09:30 监测已超报警值，请决定是否基于今日事实发起新评估。`,
        btnLabel: '查看对照并决定',
        action: `data-action="jump-risk" data-page="assessment" data-unit-id="${r.unitId}" data-process-id="${r.processId}" data-risk-id="${r.id}"`
      });
    });
    tasks.missingEvidence.forEach((r) => {
      myTodoCards.push({
        tag: '评估待补证',
        tagCls: 'tag-warn',
        title: `${r.title} 缺本班实测值`,
        desc: `已评出 2/3 项指标，补充「${r.assessment.missingEvidence.indicatorName}」后即可续办受影响项。`,
        btnLabel: '前往就地补证',
        action: `data-action="jump-evidence" data-unit-id="${r.unitId}" data-process-id="${r.processId}" data-risk-id="${r.id}"`
      });
    });
    tasks.approvals.actionable.forEach((a) => {
      myTodoCards.push({
        tag: '待您决定',
        tagCls: 'tag-review',
        title: a.title,
        desc: a.summary,
        btnLabel: '前往决定',
        action: a.kind === 'governance'
          ? `data-action="nav" data-page="${isSimple ? 'dashboard' : 'governance'}"`
          : `data-action="jump-risk" data-page="treatment" data-unit-id="${a.unitId}" data-process-id="${a.processId}" data-risk-id="${a.riskId}"`
      });
    });
    if (tasks.needsTreatments.length > 0) {
      const tr = tasks.needsTreatments[0];
      const rk = getRisk(tr.riskId);
      if (rk) {
        myTodoCards.push({
          tag: '待处置',
          tagCls: 'tag-blue',
          title: `${rk.title} 尚无生效处置方案`,
          desc: isProjectAdmin(u) ? '您具有本项目决定权，可直接采用并生效。' : '可填写具体措施与完成条件，提交给本项目管理员决定。',
          btnLabel: isProjectAdmin(u) ? '直接采用方案' : '去提处置方案',
          action: `data-action="jump-risk" data-page="treatment" data-unit-id="${rk.unitId}" data-process-id="${rk.processId}" data-risk-id="${rk.id}"`
        });
      }
    }

    return `
      <div class="page-wrap od-stack" style="--od-gap:16px">
        <div class="page-head">
          <div>
            <h1 class="page-title">${isSimple ? `你好，${esc(u.name)} — 接下来处理什么？` : '广白区间风险管控工作台（完整模式）'}</h1>
            <p class="page-desc">
              当前锁定范围：<strong>${esc(unit.name)} · ${esc(proc.name)}</strong>
              ${isSimple ? '（切换顶部范围后，识别、评估与处置将全程沿用）' : ` · 项目编码 <span class="mono">${esc(getProject().code)}</span> · 统一评估方法 ${esc(state.assessmentMethod.name)}`}
            </p>
          </div>
          <div class="page-actions">
            ${u.canCreateProject && !isSimple ? `<button type="button" class="btn" data-action="open-create-project">${icon('plus', 14)} 新建项目</button>` : ''}
            <button type="button" class="btn" data-action="nav" data-page="scope">单元与工序</button>
            ${rd.ready
              ? `<button type="button" class="btn btn-primary" data-action="start-identification">${icon('play', 13)} 识别本范围</button>`
              : `<button type="button" class="btn btn-primary" data-action="nav" data-page="scope">去补齐缺项</button>`}
          </div>
        </div>

        ${isSimple ? `
          <section class="card">
            <div class="od-row" style="justify-content:space-between;flex-wrap:wrap;gap:10px">
              <div class="od-fill">
                <div class="od-cluster" style="--od-gap:6px;margin-bottom:4px">
                  <span class="tag ${rd.ready ? 'tag-success' : 'tag-warn'}">${rd.ready ? '可开展识别' : '暂不可开展识别'}</span>
                  <strong style="font-size:var(--text-md)">${esc(unit.name)} · ${esc(proc.name)}</strong>
                  <span class="mono" style="font-size:var(--text-xs);color:var(--text-2)">${esc(unit.mileage)}</span>
                </div>
                <div style="font-size:var(--text-sm);color:var(--text-2)">
                  ${rd.ready
                    ? `本范围已识别 ${scopedRisks.length} 项风险；同单元未覆盖工序不受影响，可另行开展。`
                    : `${esc(rd.reasons[0] || '')}。已齐备的其他工序不受阻塞。`}
                </div>
              </div>
              <div class="od-cluster" style="--od-gap:6px">
                <button type="button" class="btn btn-xs" data-action="nav" data-page="preparation">准备检查</button>
                <button type="button" class="btn btn-xs" data-action="nav" data-page="scope">调整范围</button>
              </div>
            </div>
          </section>
        ` : `
          <!-- 完整模式首屏：紧凑 KPI + 全项目单元×工序状态概览 -->
          <section class="kpi-strip" aria-label="关键管控指标">
            <div class="kpi-box">
              <div class="kpi-label">全项目已识别风险</div>
              <div class="kpi-val">${state.risks.length}</div>
              <div class="kpi-sub">一级/二级高风险 ${highCount} 项</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">评估待补证 / 监测恶化</div>
              <div class="kpi-val">${tasks.missingEvidence.length} / ${tasks.worseningAlerts.length}</div>
              <div class="kpi-sub">均不阻塞其他风险查看</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">待我决定队列</div>
              <div class="kpi-val">${tasks.approvals.actionable.length}</div>
              <div class="kpi-sub">已排除本人提交项 ${tasks.approvals.selfSubmitted.length} 条</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">处置方案执行中</div>
              <div class="kpi-val">${activeTreatments}</div>
              <div class="kpi-sub">另有 ${tasks.needsTreatments.length} 项待提出/采用</div>
            </div>
          </section>
        `}

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">待你处理</h2>
            <span class="tag">${myTodoCards.length} 项可立即处理</span>
          </div>
          ${myTodoCards.length === 0
            ? `<div style="color:var(--text-2);font-size:var(--text-sm)">当前身份下没有待处理事项，可切换单元工序或查阅已有结论。</div>`
            : `<div class="od-stack" style="--od-gap:8px">
                ${myTodoCards.map((c) => `
                  <div class="od-row" style="justify-content:space-between;padding:10px 12px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-subtle);flex-wrap:wrap">
                    <div class="od-fill">
                      <div class="od-cluster" style="--od-gap:6px;margin-bottom:3px">
                        <span class="tag ${c.tagCls}">${esc(c.tag)}</span>
                        <strong style="font-size:var(--text-md)">${esc(c.title)}</strong>
                      </div>
                      <div style="font-size:var(--text-sm);color:var(--text-2)">${esc(c.desc)}</div>
                    </div>
                    <button type="button" class="btn btn-soft btn-xs" ${c.action}>${esc(c.btnLabel)}</button>
                  </div>
                `).join('')}
              </div>`}
        </section>

        <section class="od-grid" style="--od-cols:2;--od-gap:12px">
          <div class="card">
            <div class="card-head">
              <h2 class="card-title">最近一次识别结论</h2>
              <button type="button" class="btn btn-xs" data-action="nav" data-page="identification">全部结果</button>
            </div>
            ${lastIdentRun ? `
              <div style="font-size:var(--text-xs);color:var(--text-2);margin-bottom:6px">${esc(lastIdentRun.time)} · ${esc(lastIdentRun.actor)}</div>
              <div style="font-size:var(--text-sm);margin-bottom:8px">${esc(lastIdentRun.summary)}</div>
              <div class="od-cluster" style="--od-gap:6px">
                ${lastIdentRun.riskIds.map((rid) => {
                  const r = getRisk(rid);
                  return r ? `<button type="button" class="btn btn-xs" data-action="open-risk-detail" data-risk-id="${rid}" data-focus="identification">${icon('doc', 12)} ${esc(r.title)}</button>` : '';
                }).join('')}
              </div>
            ` : `<div style="font-size:var(--text-sm);color:var(--text-2)">本范围尚未开展识别。</div>`}
          </div>

          <div class="card">
            <div class="card-head">
              <h2 class="card-title">最近一次评估结论</h2>
              <button type="button" class="btn btn-xs" data-action="nav" data-page="assessment">全部结果</button>
            </div>
            ${lastAssessRun ? `
              <div style="font-size:var(--text-xs);color:var(--text-2);margin-bottom:6px">${esc(lastAssessRun.time)} · ${esc(lastAssessRun.actor)}</div>
              <div style="font-size:var(--text-sm);margin-bottom:8px">${esc(lastAssessRun.summary)}</div>
              <div class="od-cluster" style="--od-gap:6px">
                ${lastAssessRun.items.map((it) => {
                  const r = getRisk(it.riskId);
                  return r ? `<button type="button" class="btn btn-xs" data-action="open-risk-detail" data-risk-id="${it.riskId}" data-focus="assessment">${icon('doc', 12)} ${esc(r.title)} · ${esc(it.levelText)}</button>` : '';
                }).join('')}
              </div>
            ` : `<div style="font-size:var(--text-sm);color:var(--text-2)">本范围尚未开展评估。</div>`}
          </div>
        </section>

        ${!isSimple ? `
          <section class="card">
            <div class="card-head">
              <h2 class="card-title">各评估单元就绪与覆盖速览</h2>
              <button type="button" class="btn btn-xs" data-action="nav" data-page="scope">打开单元与工序</button>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>评估单元</th>
                    <th>里程范围</th>
                    <th>已匹配工序与状态</th>
                    <th>已识别风险</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  ${state.units.map((un) => {
                    const matchedCells = state.processes
                      .map((pr) => ({ pr, entry: getMatrixEntry(un.id, pr.id), rd: getScopeReadiness(un.id, pr.id) }))
                      .filter((x) => x.entry.matched);
                    const rCount = state.risks.filter((r) => r.unitId === un.id).length;
                    return `
                      <tr>
                        <td><strong>${esc(un.name)}</strong></td>
                        <td class="mono">${esc(un.mileage)}</td>
                        <td>
                          <div class="od-cluster" style="--od-gap:4px">
                            ${matchedCells.map((c) => `
                              <span class="tag ${c.rd.ready ? 'tag-success' : 'tag-warn'}">
                                ${esc(c.pr.name)} · ${c.rd.ready ? '就绪' : '缺项'}
                              </span>
                            `).join('')}
                          </div>
                        </td>
                        <td class="num">${rCount} 项</td>
                        <td>
                          <button type="button" class="btn btn-xs" data-action="select-scope-nav" data-unit-id="${un.id}" data-process-id="PR1" data-page="identification">切至此单元</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </section>
        ` : ''}
      </div>
    `;
  }

  /* ---------- 页面 2：工程准备（P1-P6） ---------- */
  function renderPreparation() {
    const unit = getUnit();
    const proc = getProcess();
    const rd = getScopeReadiness(unit.id, proc.id);
    const entry = getMatrixEntry(unit.id, proc.id);
    const isSimple = state.ui.viewMode === 'simple';
    const u = getUser();
    const hasMissingSyncGrouting = (state.matrix['U1::PR2']?.missingItems || []).length > 0;

    return `
      <div class="page-wrap od-stack" style="--od-gap:14px">
        <div class="page-head">
          <div>
            <h1 class="page-title">工程准备 · 范围与依据检查</h1>
            <p class="page-desc">
              准备项可交错完成；各单元及工序独立判断就绪状态，某一工序缺项不阻塞已齐备范围的识别。
            </p>
          </div>
          <div class="page-actions">
            <button type="button" class="btn" data-action="open-upload-doc">${icon('plus', 14)} 提交工程资料 / 监测表</button>
            <button type="button" class="btn btn-soft" data-action="nav" data-page="scope">${icon('grid', 14)} 单元与工序</button>
            <button type="button" class="btn btn-primary" data-action="nav" data-page="identification" ${rd.ready ? '' : 'disabled'}>前往启动识别</button>
          </div>
        </div>

        <!-- 四项业务就绪检查（S2） -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">当前范围识别条件检查：${esc(unit.name)} · ${esc(proc.name)}</h2>
            <span class="tag ${rd.ready ? 'tag-success' : 'tag-warn'}">${rd.ready ? '四项齐备 · 可启动识别' : '存在缺项'}</span>
          </div>
          <div class="od-grid" style="--od-cols:4;--od-gap:10px">
            <div class="kpi-box">
              <div class="kpi-label">1. 空间评估单元</div>
              <div style="font-weight:600;margin-top:4px">${esc(unit.name)}</div>
              <div class="kpi-sub">${esc(unit.mileage)}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">2. 匹配施工工序</div>
              <div style="font-weight:600;margin-top:4px">${esc(proc.name)}</div>
              <div class="kpi-sub">${entry.matched ? '已匹配并可复用' : '尚未匹配此工序'}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">3. 适用风险机理</div>
              <div style="font-weight:600;margin-top:4px">${entry.mechanismIds.length} 条已采用</div>
              <div class="kpi-sub">${entry.mechanismIds.length > 0 ? entry.mechanismIds.map((id) => getMechanism(id)?.name.slice(0, 12)).join('、') : '需补充适用机理'}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">4. 工程资料 / 现场数据</div>
              <div style="font-weight:600;margin-top:4px">${entry.docIds.length} 份已关联</div>
              <div class="kpi-sub">${entry.missingItems.length > 0 ? '缺关键专项方案' : '满足当前范围判断'}</div>
            </div>
          </div>

          ${!rd.ready ? `
            <div class="notice-bar notice-bar-warn" style="margin-top:12px">
              <div>
                <strong>本次缺少的业务条件：</strong>${esc(rd.reasons.join('；'))}
                <div style="margin-top:4px;font-size:var(--text-xs)">您可先切换至已就绪工序（例如「下穿铁路段 · 盾构掘进」）开展识别，或直接补齐该缺项。</div>
              </div>
              <div class="od-cluster" style="--od-gap:6px">
                ${unit.id === 'U1' && proc.id === 'PR2' && hasMissingSyncGrouting
                  ? `<button type="button" class="btn btn-primary btn-xs" data-action="quick-upload-sync-grouting">补传同步注浆专项方案</button>`
                  : ''}
                <button type="button" class="btn btn-xs" data-action="select-scope-nav" data-unit-id="U1" data-process-id="PR1" data-page="identification">只做已齐备的盾构掘进</button>
              </div>
            </div>
          ` : `
            <div class="notice-bar notice-bar-success" style="margin-top:12px">
              <div>当前所选范围条件已齐备。同期「下穿铁路段 · 同步注浆」${hasMissingSyncGrouting ? '虽缺专项方案，但不阻塞本次「盾构掘进」识别。' : '也已补齐方案。'}</div>
              <button type="button" class="btn btn-primary btn-xs" data-action="nav" data-page="identification">进入风险识别</button>
            </div>
          `}
        </section>

        <!-- 简洁模式下呈现可读单元×工序卡片；完整模式提供完整矩阵与资料表 -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">评估单元与工序可用范围</h2>
            ${isProjectAdmin(u) && !isSimple
              ? `<button type="button" class="btn btn-xs" data-action="nav" data-page="scope">去「单元与工序」编辑关联与依据</button>`
              : `<span style="font-size:var(--text-xs);color:var(--text-2)">点击任一已匹配工序可直接切换当前范围</span>`}
          </div>
          <div class="od-stack" style="--od-gap:10px">
            ${state.units.map((un) => `
              <div style="padding:10px 12px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-subtle)">
                <div class="od-row" style="justify-content:space-between;margin-bottom:4px;flex-wrap:wrap">
                  <div>
                    <strong>${esc(un.name)}</strong>
                    <span class="mono" style="font-size:var(--text-xs);color:var(--text-2);margin-left:6px">${esc(un.mileage)}</span>
                  </div>
                  ${!isSimple ? `<span style="font-size:11px;color:var(--text-3)">维护人：${esc(un.updatedBy)} · ${esc(un.updatedAt)}</span>` : ''}
                </div>
                <p style="margin:0 0 8px;font-size:var(--text-sm);color:var(--text-2)">${esc(un.description)}</p>
                <div class="od-cluster" style="--od-gap:6px">
                  ${state.processes.map((pr) => {
                    const cell = getMatrixEntry(un.id, pr.id);
                    if (!cell.matched) return '';
                    const cRd = getScopeReadiness(un.id, pr.id);
                    const isCur = un.id === unit.id && pr.id === proc.id;
                    return `
                      <button type="button" class="btn btn-xs ${isCur ? 'btn-primary' : (cRd.ready ? 'btn-soft' : '')}" data-action="select-scope" data-unit-id="${un.id}" data-process-id="${pr.id}">
                        ${esc(pr.name)} · ${cRd.ready ? '就绪' : '缺项'}
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
            `).join('')}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">当前项目已采用的评估标准与资料摘要</h2>
            <button type="button" class="btn btn-xs" data-action="nav" data-page="library">打开完整资料库</button>
          </div>
          <div class="notice-bar" style="margin-bottom:10px">
            <div>
              <strong>已采用规范与方法：</strong>${esc(state.assessmentMethod.standardRef)} · ${esc(state.assessmentMethod.name)}
              ${!isSimple ? `<span class="mono" style="margin-left:6px;color:var(--text-2)">(${esc(state.assessmentMethod.id)} ${esc(state.assessmentMethod.version)})</span>` : ''}
              <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:2px">${esc(state.assessmentMethod.ruleSummary)}</div>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>资料名称</th>
                  <th>类型</th>
                  <th>适用单元</th>
                  <th>接入状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${state.documents.filter((d) => d.scope === 'project').map((doc) => `
                  <tr>
                    <td><strong>${esc(doc.title)}</strong></td>
                    <td>${esc(doc.category)}</td>
                    <td>${doc.unitIds.map((uid) => esc(getUnit(uid)?.name || uid)).join('、')}</td>
                    <td><span class="tag tag-success">已接入</span></td>
                    <td>
                      <button type="button" class="btn btn-xs" data-action="open-excerpt" data-doc-id="${doc.id}" data-excerpt-id="${doc.excerpts[0]?.id || ''}">查看原文</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;
  }

  /* ---------- 页面 3：风险识别（S1-S3, I1-I3） ---------- */
  function renderIdentification() {
    const unit = getUnit();
    const proc = getProcess();
    const rd = getScopeReadiness(unit.id, proc.id);
    const risks = getScopedRisks();
    const uncovered = getUncoveredProcessesForUnit(unit.id);
    const isSimple = state.ui.viewMode === 'simple';

    if (!state.ui.selectedRiskId || !risks.some((r) => r.id === state.ui.selectedRiskId)) {
      if (risks[0]) state.ui.selectedRiskId = risks[0].id;
    }
    const activeRisk = getRisk(state.ui.selectedRiskId) || risks[0] || null;

    return `
      <div class="page-wrap od-stack" style="--od-gap:14px">
        <div class="page-head">
          <div>
            <h1 class="page-title">风险识别 · ${esc(unit.name)} · ${esc(proc.name)}</h1>
            <p class="page-desc">
              系统依据当前所选单元、工序、适用机理与工程资料输出风险清单；其他工序缺项不阻塞本次识别。
            </p>
          </div>
          <div class="page-actions">
            ${renderResultTabs('identification')}
            <button type="button" class="btn" data-action="start-identification" ${rd.ready ? '' : 'disabled'}>
              ${icon('play', 13)} ${risks.length > 0 ? '重新识别本范围' : '启动风险识别'}
            </button>
            <button type="button" class="btn btn-primary" data-action="open-start-assessment" ${risks.length === 0 ? 'disabled' : ''}>
              ${icon('gauge', 13)} 沿用范围启动评估（${risks.length} 项）
            </button>
          </div>
        </div>

        ${!rd.ready ? `
          <div class="notice-bar notice-bar-warn">
            <div>
              <strong>当前所选工序暂不可启动识别：</strong>${esc(rd.reasons.join('；'))}
            </div>
            <button type="button" class="btn btn-xs" data-action="nav" data-page="preparation">前往工程准备补齐</button>
          </div>
        ` : ''}

        <!-- 本次覆盖范围与未覆盖工序明确告知（I2） -->
        <div class="notice-bar notice-bar-info">
          <div>
            <strong>本次识别实际覆盖：</strong>${esc(unit.name)} — ${esc(proc.name)}（共 ${risks.length} 项风险）。
            ${uncovered.length > 0
              ? `<span>同单元本次未覆盖工序：${uncovered.map((u) => `<strong>${esc(u.process.name)}</strong>（${u.readiness.ready ? '条件已齐，可另行开展' : esc(u.readiness.reasons[0])}）`).join('；')}。</span>`
              : '该单元所有已匹配工序均已完成识别。'}
          </div>
          ${!isSimple ? `<span class="mono" style="font-size:11px">Run ${esc(getMatrixEntry(unit.id, proc.id).identifiedRunId || '待运行')}</span>` : ''}
        </div>

        ${state.ui.identTab === 'history' ? renderRunHistory('identification') : (risks.length === 0 ? `
          <div class="card" style="text-align:center;padding:32px 16px">
            <h2 class="card-title" style="margin-bottom:6px">「${esc(unit.name)} · ${esc(proc.name)}」尚未生成风险清单</h2>
            <p style="color:var(--text-2);font-size:var(--text-sm);margin:0 0 14px">
              ${rd.ready ? '四项业务条件已齐备，点击下方按钮即可启动本范围识别。' : '请先在工程准备中补齐缺少的资料或机理，或切换至「盾构掘进」查看已有结果。'}
            </p>
            <div class="od-cluster" style="justify-content:center">
              ${rd.ready
                ? `<button type="button" class="btn btn-primary" data-action="start-identification">立即启动风险识别</button>`
                : `<button type="button" class="btn btn-soft" data-action="select-scope" data-unit-id="U1" data-process-id="PR1">切至下穿铁路段 · 盾构掘进</button>`}
            </div>
          </div>
        ` : (isSimple ? renderSimpleIdentificationList(risks) : renderFullIdentificationWorkbench(risks, activeRisk, uncovered)))}
      </div>
    `;
  }

  function renderSimpleIdentificationList(risks) {
    return `
      <div class="od-stack" style="--od-gap:12px">
        ${risks.map((r) => `
          <article class="risk-item-card ${state.ui.highlightRiskId === r.id ? 'is-highlighted' : ''}" id="risk-card-${r.id}">
            <div class="od-row-top" style="justify-content:space-between;gap:12px;flex-wrap:wrap">
              <div class="od-fill">
                <div class="od-cluster" style="--od-gap:6px;margin-bottom:4px">
                  <span class="tag">${esc(r.category)}</span>
                  ${r.assessment.status === 'graded' ? riskBadge(r.assessment.level) : (r.assessment.status === 'needs_evidence' ? `<span class="tag tag-warn">评估待补证</span>` : `<span class="tag">待评估</span>`)}
                  ${r.falsePositiveReport ? `<span class="tag tag-review">已标记误识别待确认</span>` : ''}
                </div>
                <h2 class="card-title">${esc(r.title)}</h2>
              </div>
              <div class="od-cluster" style="--od-gap:6px">
                <button type="button" class="btn btn-xs" data-action="open-risk-detail" data-risk-id="${r.id}" data-focus="identification">查看详情</button>
                <button type="button" class="btn btn-xs" data-action="open-false-positive" data-risk-id="${r.id}">指出误识别</button>
                <button type="button" class="btn btn-soft btn-xs" data-action="jump-risk" data-page="assessment" data-unit-id="${r.unitId}" data-process-id="${r.processId}" data-risk-id="${r.id}">去评估</button>
              </div>
            </div>

            <div style="margin-top:8px;font-size:var(--text-sm);color:var(--text)">
              <strong style="color:var(--text-2)">为什么会出现这项风险：</strong>${esc(r.plainReason)}
            </div>

            <div class="od-cluster" style="margin-top:10px;--od-gap:6px">
              <span style="font-size:var(--text-xs);color:var(--text-2)">查看依据原文：</span>
              ${r.sourceRefs.map((ref) => `
                <button type="button" class="btn btn-xs" data-action="open-excerpt" data-doc-id="${ref.docId}" data-excerpt-id="${ref.excerptId}">
                  ${icon('doc', 12)} ${esc(ref.label)}
                </button>
              `).join('')}
            </div>

            ${r.fieldQuestion ? `
              <div class="inline-evidence-box">
                <div class="od-row" style="justify-content:space-between;flex-wrap:wrap">
                  <div>
                    <span class="tag ${r.fieldQuestion.status === 'open' ? 'tag-warn' : 'tag-success'}">${r.fieldQuestion.status === 'open' ? '需要现场核实' : '已核实'}</span>
                    <strong style="margin-left:6px;font-size:var(--text-sm)">${esc(r.fieldQuestion.question)}</strong>
                  </div>
                  ${r.fieldQuestion.status === 'open'
                    ? `<button type="button" class="btn btn-primary btn-xs" data-action="toggle-inline-question" data-risk-id="${r.id}">回答或选择暂不清楚</button>`
                    : `<span style="font-size:var(--text-xs);color:var(--text-2)">${esc(r.fieldQuestion.answeredBy)}：${esc(r.fieldQuestion.answer)}</span>`}
                </div>
                ${state.ui.inlineQuestionRiskId === r.id && r.fieldQuestion.status === 'open' ? `
                  <div class="od-stack" style="margin-top:10px;--od-gap:8px">
                    <div class="form-field" style="margin:0">
                      <label for="fq-input-${r.id}">现场核实说明（同范围风险共用该回答，其他风险继续不受阻塞）</label>
                      <input id="fq-input-${r.id}" type="text" placeholder="例如：第218环扭矩短暂升至 2800kN·m，未闻异常金属异响" value="第218环掘进扭矩升至 2850kN·m，暂未闻异常金属异响" />
                    </div>
                    <div class="od-cluster" style="--od-gap:6px">
                      <button type="button" class="btn btn-primary btn-xs" data-action="submit-field-question" data-risk-id="${r.id}" data-mode="answer">提交现场核实</button>
                      <button type="button" class="btn btn-xs" data-action="submit-field-question" data-risk-id="${r.id}" data-mode="unknown">暂不清楚，先保留可用结果</button>
                    </div>
                  </div>
                ` : ''}
              </div>
            ` : ''}

            ${r.falsePositiveReport ? `
              <div class="notice-bar" style="margin-top:10px">
                <div>
                  <strong>已提交误识别纠正说明：</strong>${esc(r.falsePositiveReport.reason)}（${esc(r.falsePositiveReport.actor)}）
                  <span class="tag tag-tbd" style="margin-left:6px">待定：纠正如何形成正式结论待专项设计</span>
                </div>
              </div>
            ` : ''}
          </article>
        `).join('')}
      </div>
    `;
  }

  function renderFullIdentificationWorkbench(risks, activeRisk, uncovered) {
    const mech = activeRisk ? getMechanism(activeRisk.mechanismId) : null;
    return `
      <div class="split-workbench">
        <div class="od-stack" style="--od-gap:12px">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>编号</th>
                  <th>风险项与成因摘要</th>
                  <th>来源机理</th>
                  <th>当前状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${risks.map((r) => {
                  const m = getMechanism(r.mechanismId);
                  const sel = activeRisk && activeRisk.id === r.id;
                  return `
                    <tr class="is-selectable ${sel ? 'is-selected' : ''}" data-action="select-risk" data-risk-id="${r.id}">
                      <td class="mono">${esc(r.id)}</td>
                      <td>
                        <strong>${esc(r.title)}</strong>
                        <div style="font-size:11px;color:var(--text-2);margin-top:2px">${esc(r.plainReason)}</div>
                        ${r.fieldQuestion && r.fieldQuestion.status === 'open' ? `<div style="margin-top:4px"><span class="tag tag-warn">待核实：${esc(r.fieldQuestion.question)}</span></div>` : ''}
                        ${r.falsePositiveReport ? `<div style="margin-top:4px"><span class="tag tag-review">已登记误识别纠正</span></div>` : ''}
                      </td>
                      <td>
                        <div class="mono" style="font-size:11px">${esc(r.mechanismId)}</div>
                        <div style="font-size:11px;color:var(--text-2)">${esc(m ? m.version : '')}</div>
                      </td>
                      <td>
                        ${r.assessment.status === 'graded' ? riskBadge(r.assessment.level) : `<span class="tag tag-warn">${esc(r.assessment.levelText)}</span>`}
                      </td>
                      <td>
                        <div class="od-cluster" style="--od-gap:4px">
                          <button type="button" class="btn btn-xs" data-action="open-risk-detail" data-risk-id="${r.id}" data-focus="identification">详情</button>
                          <button type="button" class="btn btn-xs" data-action="open-false-positive" data-risk-id="${r.id}">误识别</button>
                          <button type="button" class="btn btn-soft btn-xs" data-action="jump-risk" data-page="assessment" data-unit-id="${r.unitId}" data-process-id="${r.processId}" data-risk-id="${r.id}">评估</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <div class="card">
            <div class="card-head">
              <h3 class="card-title-sm">本次未覆盖工序审计（同单元）</h3>
              <span class="tag">${uncovered.length} 项未覆盖</span>
            </div>
            ${uncovered.length === 0
              ? `<div style="font-size:var(--text-xs);color:var(--text-2)">当前单元已匹配工序均已覆盖。</div>`
              : `<div class="od-stack" style="--od-gap:6px">
                  ${uncovered.map((u) => `
                    <div class="od-row" style="justify-content:space-between;font-size:var(--text-xs);padding:6px 8px;border:1px solid var(--border);border-radius:var(--radius-sm)">
                      <span><strong>${esc(u.process.name)}</strong> — ${u.readiness.ready ? '条件已齐，尚未单独运行识别' : esc(u.readiness.reasons.join('；'))}</span>
                      <button type="button" class="btn btn-xs" data-action="select-scope" data-unit-id="${state.ui.selectedUnitId}" data-process-id="${u.process.id}">切至该工序</button>
                    </div>
                  `).join('')}
                </div>`}
          </div>
        </div>

        ${activeRisk ? renderFullInspector(activeRisk, mech) : ''}
      </div>
    `;
  }

  /* ---------- 页面 4：风险评估（E1-E5：已定级、就地补证、昨日/今日对比重评） ---------- */
  function renderAssessment() {
    const unit = getUnit();
    const proc = getProcess();
    const risks = getScopedRisks();
    const isSimple = state.ui.viewMode === 'simple';

    if (!state.ui.selectedRiskId || !risks.some((r) => r.id === state.ui.selectedRiskId)) {
      if (risks[0]) state.ui.selectedRiskId = risks[0].id;
    }
    const activeRisk = getRisk(state.ui.selectedRiskId) || risks[0] || null;
    const worseningInOtherScope = state.risks.find((r) => r.assessment.newObservation && !r.assessment.newObservation.isAcknowledgedByNewAssessment && (r.unitId !== unit.id || r.processId !== proc.id));

    return `
      <div class="page-wrap od-stack" style="--od-gap:14px">
        <div class="page-head">
          <div>
            <h1 class="page-title">风险评估 · ${esc(unit.name)} · ${esc(proc.name)}</h1>
            <p class="page-desc">
              依据当前范围事实与统一评估方法独立定级；缺关键实测项时在受影响风险旁就地补证并续办，其余风险照常查看。
            </p>
          </div>
          <div class="page-actions">
            ${renderResultTabs('assessment')}
            <button type="button" class="btn btn-primary" data-action="open-start-assessment" ${risks.length === 0 ? 'disabled' : ''}>
              ${icon('play', 13)} 发起独立新评估
            </button>
          </div>
        </div>

        ${worseningInOtherScope ? `
          <div class="notice-bar notice-bar-warn">
            <div>
              <strong>其他范围有今日监测恶化预警：</strong>「${esc(getUnit(worseningInOtherScope.unitId)?.name)} · ${esc(getProcess(worseningInOtherScope.processId)?.name)}」的 <strong>${esc(worseningInOtherScope.title)}</strong> 今日 09:30 监测已超警。
            </div>
            <button type="button" class="btn btn-xs" data-action="jump-risk" data-page="assessment" data-unit-id="${worseningInOtherScope.unitId}" data-process-id="${worseningInOtherScope.processId}" data-risk-id="${worseningInOtherScope.id}">切至该范围对照并重评</button>
          </div>
        ` : ''}

        ${state.ui.assessTab === 'history' ? renderRunHistory('assessment') : (risks.length === 0 ? `
          <div class="card" style="text-align:center;padding:30px 16px">
            <h2 class="card-title" style="margin-bottom:6px">当前范围暂无已识别风险可评估</h2>
            <p style="font-size:var(--text-sm);color:var(--text-2);margin:0 0 12px">请先完成当前范围的风险识别，或切换至已有结果的单元工序。</p>
            <button type="button" class="btn btn-primary" data-action="nav" data-page="identification">返回风险识别</button>
          </div>
        ` : (isSimple ? renderSimpleAssessmentList(risks) : renderFullAssessmentWorkbench(risks, activeRisk)))}
      </div>
    `;
  }

  function renderObservationCompareBlock(r) {
    const obs = r.assessment.newObservation;
    const prev = r.assessment.previousAssessment;
    if (!obs && !prev) return '';

    if (obs && !obs.isAcknowledgedByNewAssessment) {
      return `
        <div class="compare-grid" style="margin-top:10px">
          <div class="compare-pane">
            <div style="font-size:var(--text-xs);color:var(--text-2);margin-bottom:4px">昨日评估结论（${esc(r.assessment.assessedAt)}）</div>
            <div style="margin-bottom:4px">${riskBadge(r.assessment.level)}</div>
            <div style="font-size:var(--text-xs);color:var(--text-2)">基于昨日未超警监测基准得出，仅供对照，不作为新评估分值前提。</div>
          </div>
          <div class="compare-pane compare-pane-alert">
            <div class="od-row" style="justify-content:space-between;margin-bottom:4px">
              <span style="font-size:var(--text-xs);font-weight:600;color:var(--risk-1-dark)">今日最新监测观测（${esc(obs.observedAt)} · ${esc(obs.alertLevel)}）</span>
              <button type="button" class="btn btn-xs" data-action="open-excerpt" data-doc-id="${obs.docId}" data-excerpt-id="${obs.excerptId}">查看快报原文</button>
            </div>
            <div style="font-size:var(--text-sm);color:var(--text);margin-bottom:8px">${esc(obs.summary)}</div>
            <div class="od-cluster" style="--od-gap:6px">
              <button type="button" class="btn btn-primary btn-xs" data-action="reassess-on-observation" data-risk-id="${r.id}">基于今日事实发起独立新评估</button>
              <span class="tag tag-tbd">待定：是否按预警自动触发评估</span>
            </div>
          </div>
        </div>
      `;
    }

    if (prev) {
      return `
        <div class="compare-grid" style="margin-top:10px">
          <div class="compare-pane">
            <div style="font-size:var(--text-xs);color:var(--text-2);margin-bottom:4px">上次历史结论（${esc(prev.assessedAt)} · 仅供对照）</div>
            <div>${riskBadge(prev.level)}</div>
          </div>
          <div class="compare-pane" style="background:var(--blue-soft);border-color:var(--blue-border)">
            <div style="font-size:var(--text-xs);color:var(--blue);font-weight:600;margin-bottom:4px">本次独立新评估结论（${esc(r.assessment.assessedAt)}）</div>
            <div>${riskBadge(r.assessment.level)}</div>
          </div>
        </div>
      `;
    }
    return '';
  }

  function renderInlineEvidenceBox(r) {
    const me = r.assessment.missingEvidence;
    if (r.assessment.status !== 'needs_evidence' || !me) return '';
    const isExpanded = state.ui.inlineEvidenceRiskId === r.id;

    return `
      <div class="inline-evidence-box">
        <div class="od-row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div>
            <span class="tag tag-warn">待补证项</span>
            <strong style="margin-left:6px;font-size:var(--text-sm)">${esc(me.indicatorName)}</strong>
            <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:3px">${esc(me.requirement)}</div>
          </div>
          <button type="button" class="btn btn-primary btn-xs" data-action="toggle-inline-evidence" data-risk-id="${r.id}">
            ${isExpanded ? '收起补证表单' : '就地补证并续办'}
          </button>
        </div>

        ${isExpanded ? `
          <div class="od-stack" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);--od-gap:8px">
            <div class="form-field" style="margin:0">
              <label for="ev-val-${r.id}">本班实测记录 / 现场核实事实 <span style="color:var(--error)">*</span></label>
              <input id="ev-val-${r.id}" type="text" value="${esc(me.suggestedValue)}" placeholder="请输入本班实测土仓压力波动与推力值" />
              <span class="form-hint">提交后将记录提供者（${esc(getUser().name)}）、核实时间与适用范围，仅续办受影响项，不影响已定级风险。</span>
            </div>
            <div class="form-field" style="margin:0">
              <label for="ev-att-${r.id}">附件记录（可选，例如中控参数截图或班报编号）</label>
              <input id="ev-att-${r.id}" type="text" value="第218环中控土压曲线班报_1208早班.pdf" placeholder="可选填写现场附件文件名" />
            </div>
            <div class="od-cluster" style="--od-gap:6px">
              <button type="button" class="btn btn-primary btn-xs" data-action="submit-evidence" data-risk-id="${r.id}" data-mode="measured">提交实测并续办受影响项</button>
              <button type="button" class="btn btn-xs" data-action="submit-evidence" data-risk-id="${r.id}" data-mode="unknown">暂不清楚，保留已评部分</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderSimpleAssessmentList(risks) {
    return `
      <div class="od-stack" style="--od-gap:12px">
        ${risks.map((r) => {
          const tr = getTreatmentByRisk(r.id);
          return `
            <article class="risk-item-card ${state.ui.highlightRiskId === r.id ? 'is-highlighted' : ''}" id="assess-card-${r.id}">
              <div class="od-row-top" style="justify-content:space-between;gap:12px;flex-wrap:wrap">
                <div class="od-fill">
                  <div class="od-cluster" style="--od-gap:6px;margin-bottom:4px">
                    ${riskBadge(r.assessment.level, r.assessment.levelText)}
                    <span class="tag">评估时间：${esc(r.assessment.assessedAt)}</span>
                    ${r.assessment.limitation ? `<span class="tag tag-warn">含限制说明</span>` : ''}
                  </div>
                  <h2 class="card-title">${esc(r.title)}</h2>
                </div>
                <div class="od-cluster" style="--od-gap:6px">
                  <button type="button" class="btn btn-xs" data-action="open-risk-detail" data-risk-id="${r.id}" data-focus="assessment">查看详情</button>
                  ${r.assessment.status === 'graded'
                    ? `<button type="button" class="btn btn-soft btn-xs" data-action="jump-risk" data-page="treatment" data-unit-id="${r.unitId}" data-process-id="${r.processId}" data-risk-id="${r.id}">${tr && tr.status === 'active' ? '查看执行中的处置' : '进入处置决定'}</button>`
                    : ''}
                </div>
              </div>

              ${renderObservationCompareBlock(r)}
              ${renderInlineEvidenceBox(r)}

              ${r.assessment.missingEvidence && r.assessment.missingEvidence.submitted ? `
                <div class="notice-bar notice-bar-success" style="margin-top:10px">
                  <div>
                    <strong>已补证记录：</strong>${esc(r.assessment.missingEvidence.submitted.value)}
                    （提供人：${esc(r.assessment.missingEvidence.submitted.actor)} · ${esc(r.assessment.missingEvidence.submitted.time)}${r.assessment.missingEvidence.submitted.attachment ? ` · 附件：${esc(r.assessment.missingEvidence.submitted.attachment)}` : ''}）
                  </div>
                </div>
              ` : ''}

              <div style="margin-top:10px">
                <div style="font-size:var(--text-xs);font-weight:600;color:var(--text-2);margin-bottom:6px">逐项评估依据</div>
                <div class="table-wrap">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>评估指标</th>
                        <th>本次事实与取值</th>
                        <th>来源依据</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${r.assessment.indicators.map((ind) => `
                        <tr>
                          <td><strong>${esc(ind.name)}</strong></td>
                          <td>${ind.status === 'missing' ? `<span class="tag tag-warn">${esc(ind.value)}</span>` : esc(ind.value)}</td>
                          <td style="color:var(--text-2)">${esc(ind.source)}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderFullAssessmentWorkbench(risks, activeRisk) {
    const mech = activeRisk ? getMechanism(activeRisk.mechanismId) : null;
    return `
      <div class="split-workbench">
        <div class="od-stack" style="--od-gap:12px">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>编号</th>
                  <th>风险项</th>
                  <th>最新评估等级</th>
                  <th>补证 / 观测状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${risks.map((r) => {
                  const sel = activeRisk && activeRisk.id === r.id;
                  const hasAlert = r.assessment.newObservation && !r.assessment.newObservation.isAcknowledgedByNewAssessment;
                  return `
                    <tr class="is-selectable ${sel ? 'is-selected' : ''}" data-action="select-risk" data-risk-id="${r.id}">
                      <td class="mono">${esc(r.id)}</td>
                      <td>
                        <strong>${esc(r.title)}</strong>
                        <div class="mono" style="font-size:11px;color:var(--text-3)">${esc(r.assessment.runId)} · ${esc(r.assessment.assessedAt)}</div>
                      </td>
                      <td>
                        ${riskBadge(r.assessment.level, r.assessment.levelText)}
                        ${r.assessment.score !== null ? `<div class="mono" style="font-size:11px;color:var(--text-2);margin-top:2px">分值 ${r.assessment.score}</div>` : ''}
                      </td>
                      <td>
                        ${r.assessment.status === 'needs_evidence' ? `<span class="tag tag-warn">缺本班实测</span>` : ''}
                        ${hasAlert ? `<span class="tag tag-error">今日观测超警</span>` : ''}
                        ${r.assessment.status === 'graded' && !hasAlert ? `<span class="tag tag-success">完整可追溯</span>` : ''}
                      </td>
                      <td>
                        <div style="margin-bottom:4px">
                          <button type="button" class="btn btn-xs" data-action="open-risk-detail" data-risk-id="${r.id}" data-focus="assessment">详情</button>
                        </div>
                        ${r.assessment.status === 'needs_evidence'
                          ? `<button type="button" class="btn btn-primary btn-xs" data-action="toggle-inline-evidence" data-risk-id="${r.id}">就地补证</button>`
                          : (hasAlert
                              ? `<button type="button" class="btn btn-primary btn-xs" data-action="reassess-on-observation" data-risk-id="${r.id}">基于今日重评</button>`
                              : `<button type="button" class="btn btn-soft btn-xs" data-action="jump-risk" data-page="treatment" data-unit-id="${r.unitId}" data-process-id="${r.processId}" data-risk-id="${r.id}">处置</button>`)}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          ${activeRisk ? `
            <div class="card">
              <div class="card-head">
                <h3 class="card-title-sm">指标逐层取值与补证操作：${esc(activeRisk.title)}</h3>
                <span class="mono" style="font-size:11px;color:var(--text-2)">${esc(activeRisk.assessment.rulesetVersion)}</span>
              </div>
              ${renderObservationCompareBlock(activeRisk)}
              ${renderInlineEvidenceBox(activeRisk)}
              <div class="table-wrap" style="margin-top:10px">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>指标编码</th>
                      <th>指标名称</th>
                      <th>本次取值</th>
                      <th>来源依据</th>
                      <th>得分</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${activeRisk.assessment.indicators.map((ind) => `
                      <tr>
                        <td class="mono">${esc(ind.id)}</td>
                        <td>${esc(ind.name)}</td>
                        <td>${ind.status === 'missing' ? `<span class="tag tag-warn">${esc(ind.value)}</span>` : esc(ind.value)}</td>
                        <td>${esc(ind.source)}</td>
                        <td class="mono">${ind.score !== null ? ind.score : '—'}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}
        </div>

        ${activeRisk ? renderFullInspector(activeRisk, mech) : ''}
      </div>
    `;
  }

  /* ---------- 页面 5：处置与反馈（T1-T7：操作员提交/漏测/变更交接 vs 管理员直接采用） ---------- */
  function renderTreatment() {
    const u = getUser();
    const isSimple = state.ui.viewMode === 'simple';
    const items = state.treatments
      .map((tr) => ({ tr, risk: getRisk(tr.riskId) }))
      .filter((x) => x.risk);

    if (!state.ui.selectedRiskId || !items.some((x) => x.risk.id === state.ui.selectedRiskId)) {
      if (items[0]) state.ui.selectedRiskId = items[0].risk.id;
    }
    const activePair = items.find((x) => x.risk.id === state.ui.selectedRiskId) || items[0] || null;

    return `
      <div class="page-wrap od-stack" style="--od-gap:14px">
        <div class="page-head">
          <div>
            <h1 class="page-title">处置与执行反馈</h1>
            <p class="page-desc">
              项目管理员可直接采用处置方案；操作员可提交方案、直接登记漏测/偏差反馈、提议变更（须另一位项目管理员决定，审批前原方案继续有效），满足条件后直接登记本轮措施完成。
            </p>
          </div>
          <div class="page-actions">
            <span class="tag">当前身份：${esc(u.name)}（${esc(u.projectRoleLabel)}）</span>
          </div>
        </div>

        ${isSimple
          ? `<div class="od-stack" style="--od-gap:12px">${items.map(({ tr, risk }) => renderTreatmentCard(tr, risk, true)).join('')}</div>`
          : `
            <div class="split-workbench">
              <div class="od-stack" style="--od-gap:12px">
                ${items.map(({ tr, risk }) => renderTreatmentCard(tr, risk, false)).join('')}
              </div>
              ${activePair ? renderFullInspector(activePair.risk, getMechanism(activePair.risk.mechanismId)) : ''}
            </div>
          `}
      </div>
    `;
  }

  function renderTreatmentCard(tr, risk, isSimple) {
    const u = getUser();
    const admin = isProjectAdmin(u);
    const unit = getUnit(risk.unitId);
    const proc = getProcess(risk.processId);
    const initialCheck = tr.status === 'pending_approval' ? canDecideApproval(tr.submittedById, 'project_admin', u) : null;
    const changeCheck = tr.pendingChange && tr.pendingChange.status === 'pending'
      ? canDecideApproval(tr.pendingChange.submittedById, 'project_admin', u)
      : null;

    return `
      <article class="risk-item-card ${!isSimple && state.ui.selectedRiskId === risk.id ? 'is-highlighted' : ''}" data-action="select-risk" data-risk-id="${risk.id}">
        <div class="od-row-top" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
          <div class="od-fill">
            <!-- 措施完成状态 与 最近风险等级 严格分列呈现（T5/T7） -->
            <div class="od-cluster" style="--od-gap:6px;margin-bottom:5px">
              <span class="tag">${esc(unit?.name)} · ${esc(proc?.name)}</span>
              <span style="font-size:11px;color:var(--text-3)">风险等级：</span>
              ${riskBadge(risk.assessment.level, risk.assessment.levelText)}
              <span style="font-size:11px;color:var(--text-3)">措施状态：</span>
              ${treatmentStatusTag(tr.status)}
              ${tr.pendingChange && tr.pendingChange.status === 'pending' ? `<span class="tag tag-review">变更待另一位管理员决定</span>` : ''}
            </div>
            <h2 class="card-title">${esc(risk.title)}</h2>
          </div>

          <div class="od-cluster" style="--od-gap:6px">
            ${(tr.status === 'needs_plan' || tr.status === 'returned') ? (
              admin
                ? `<button type="button" class="btn btn-primary btn-xs" data-action="open-treatment-form" data-mode="direct" data-risk-id="${risk.id}">直接采用并生效</button>`
                : `<button type="button" class="btn btn-primary btn-xs" data-action="open-treatment-form" data-mode="submit" data-risk-id="${risk.id}">${tr.status === 'returned' ? '修订并重新提交' : '提出处置方案'}</button>`
            ) : ''}

            ${tr.status === 'active' ? `
              <button type="button" class="btn btn-xs" data-action="open-execution-log" data-risk-id="${risk.id}">登记执行 / 漏测反馈</button>
              <button type="button" class="btn btn-xs" data-action="open-change-request" data-risk-id="${risk.id}">${admin ? '直接调整后续要求' : '提议变更频次/措施'}</button>
              <button type="button" class="btn btn-soft btn-xs" data-action="complete-treatment" data-risk-id="${risk.id}">登记本轮措施完成</button>
            ` : ''}
          </div>
        </div>

        ${tr.status === 'needs_plan' ? `
          <div style="margin-top:10px;padding:10px 12px;background:var(--surface-subtle);border:1px solid var(--border);border-radius:var(--radius-sm);font-size:var(--text-sm)">
            <div style="font-weight:600;color:var(--text-2);margin-bottom:4px">系统建议措施与完成条件</div>
            <div>${esc(tr.suggestedMeasures)}</div>
            <div style="margin-top:4px;color:var(--text-2)"><strong>建议完成条件：</strong>${esc(tr.suggestedCriteria)}</div>
          </div>
        ` : `
          <div style="margin-top:10px;padding:10px 12px;background:var(--surface-subtle);border:1px solid var(--border);border-radius:var(--radius-sm);font-size:var(--text-sm)">
            <div class="od-cluster" style="justify-content:space-between;margin-bottom:4px">
              <strong>当前${tr.status === 'pending_approval' ? '待审' : (tr.status === 'completed' ? '已完成' : '生效')}方案 · ${esc(tr.frequency)}</strong>
              <span style="font-size:var(--text-xs);color:var(--text-2)">
                ${tr.decidedByName ? `决定人：${esc(tr.decidedByName)}` : `提交人：${esc(tr.submittedByName)}`}
              </span>
            </div>
            <div>${esc(tr.measures)}</div>
            <div style="margin-top:4px;color:var(--text-2)"><strong>完成条件：</strong>${esc(tr.completionCriteria)}</div>
            ${tr.decisionNote ? `<div style="margin-top:4px;font-size:var(--text-xs);color:var(--text-2)">决定说明：${esc(tr.decisionNote)}</div>` : ''}
            ${tr.status === 'completed' ? `<div style="margin-top:6px;font-size:var(--text-xs);color:#116b4a">已由 ${esc(tr.completedByName)} 于 ${esc(tr.completedAt)} 登记本轮措施完成；注意本项最近风险等级仍独立保留，后续新观测可随时发起新评估。</div>` : ''}
          </div>
        `}

        <!-- 初案待审批交接条（T3，按身份排除自批） -->
        ${tr.status === 'pending_approval' ? `
          <div class="notice-bar ${initialCheck.ok ? 'notice-bar-info' : ''}" style="margin-top:10px">
            <div>
              <strong>${esc(tr.submittedByName)} 提交了处置方案，待本项目管理员决定。</strong>
              ${!initialCheck.ok ? `<div style="font-size:var(--text-xs);color:var(--text-2);margin-top:2px">${esc(initialCheck.reason)}</div>` : ''}
            </div>
            ${initialCheck.ok ? `
              <div class="od-cluster" style="--od-gap:6px">
                <button type="button" class="btn btn-primary btn-xs" data-action="decide-initial" data-risk-id="${risk.id}" data-decision="approve">采用</button>
                <button type="button" class="btn btn-xs" data-action="decide-initial" data-risk-id="${risk.id}" data-decision="adjust">调整后采用</button>
                <button type="button" class="btn btn-danger btn-xs" data-action="decide-initial" data-risk-id="${risk.id}" data-decision="return">退回修订</button>
              </div>
            ` : ''}
          </div>
        ` : ''}

        <!-- 变更申请待审批交接条（T6 -> T3，期间原方案继续有效） -->
        ${tr.pendingChange && tr.pendingChange.status === 'pending' ? `
          <div class="notice-bar ${changeCheck.ok ? 'notice-bar-info' : 'notice-bar-warn'}" style="margin-top:10px">
            <div class="od-fill">
              <div><strong>${esc(tr.pendingChange.submittedByName)} 提议变更后续要求：</strong>${esc(tr.pendingChange.proposedFrequency)}</div>
              <div style="font-size:var(--text-xs);margin-top:2px">拟改措施：${esc(tr.pendingChange.proposedMeasures)}</div>
              <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:2px">依据：${esc(tr.pendingChange.reason)}（决定前原方案继续有效，可继续登记执行与反馈）</div>
              ${!changeCheck.ok ? `<div style="font-size:var(--text-xs);color:var(--error);margin-top:3px">${esc(changeCheck.reason)}</div>` : ''}
            </div>
            ${changeCheck.ok ? `
              <div class="od-cluster" style="--od-gap:6px">
                <button type="button" class="btn btn-primary btn-xs" data-action="decide-change" data-risk-id="${risk.id}" data-decision="approve">采用变更</button>
                <button type="button" class="btn btn-xs" data-action="decide-change" data-risk-id="${risk.id}" data-decision="adjust">调整后采用</button>
                <button type="button" class="btn btn-danger btn-xs" data-action="decide-change" data-risk-id="${risk.id}" data-decision="return">退回变更</button>
              </div>
            ` : ''}
          </div>
        ` : ''}

        <!-- 执行、漏测与偏差记录（T5） -->
        ${tr.executionLogs.length > 0 ? `
          <div style="margin-top:10px">
            <div style="font-size:var(--text-xs);font-weight:600;color:var(--text-2);margin-bottom:5px">执行与现场反馈记录（${tr.executionLogs.length}）</div>
            <div class="od-stack" style="--od-gap:5px">
              ${tr.executionLogs.map((lg) => `
                <div style="padding:6px 9px;border:1px solid var(--border);border-radius:var(--radius-sm);font-size:var(--text-xs);background:${lg.type === 'deviation' ? 'var(--risk-3-soft)' : 'var(--card)'}">
                  <div class="od-row" style="justify-content:space-between;margin-bottom:2px">
                    <strong>${esc(lg.actorName)} · ${lg.type === 'deviation' ? '漏测/偏差反馈' : '执行记录'}</strong>
                    <span style="color:var(--text-3)">${esc(lg.time)}</span>
                  </div>
                  <div>${esc(lg.content)}</div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </article>
    `;
  }

  /* ---------- 页面 6：资料库（只读查阅 + 原文抽屉，管理员可上传公共资料 K1） ---------- */
  function renderLibrary() {
    const u = getUser();
    const isSimple = state.ui.viewMode === 'simple';
    const isPublic = state.ui.libraryTab === 'public';
    const canWritePublic = isProjectAdmin(u) && !isSimple;
    const projDocs = state.documents.filter((d) => d.scope === 'project');
    const pubDocs = state.documents.filter((d) => d.scope === 'public');
    const docs = isPublic ? pubDocs : projDocs;

    return `
      <div class="page-wrap od-stack" style="--od-gap:14px">
        <div class="page-head">
          <div>
            <h1 class="page-title">资料库</h1>
            <p class="page-desc">${isPublic
              ? '公共资料库由最高管理员统一发布，全系统只读引用；普通用户可查阅条文原文，不能新增或修改。'
              : '工程资料库仅收录本项目资料与现场监测记录，可由项目成员提交接入。'}</p>
          </div>
          <div class="page-actions">
            <div class="mode-switch" role="tablist" aria-label="资料库分区切换">
              <button type="button" class="mode-switch-btn" role="tab" aria-selected="${!isPublic ? 'true' : 'false'}" aria-pressed="${!isPublic ? 'true' : 'false'}" data-action="set-library-tab" data-tab="project">工程资料库（${projDocs.length}）</button>
              <button type="button" class="mode-switch-btn" role="tab" aria-selected="${isPublic ? 'true' : 'false'}" aria-pressed="${isPublic ? 'true' : 'false'}" data-action="set-library-tab" data-tab="public">公共资料库（${pubDocs.length}）</button>
            </div>
            ${!isPublic
              ? `<button type="button" class="btn" data-action="open-upload-doc">${icon('plus', 14)} 提交工程资料</button>`
              : (canWritePublic
                  ? `<button type="button" class="btn btn-soft" data-action="open-upload-public-doc">${icon('plus', 14)} 发布公共资料（K1）</button>`
                  : `<span class="tag">${icon('lock', 12)} 公共资料库只读</span>`)}
          </div>
        </div>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">${isPublic ? `公共规范与标准资料（${pubDocs.length}）` : `本项目工程资料与监测数据（${projDocs.length}）`}</h2>
            ${isPublic && !canWritePublic ? `<span class="tag">${icon('lock', 12)} 只读</span>` : ''}
          </div>
          <div class="od-stack" style="--od-gap:8px">
            ${docs.map((d) => `
              <div style="padding:10px 12px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-subtle)">
                <div class="od-row" style="justify-content:space-between;flex-wrap:wrap">
                  <div>
                    <strong>${esc(d.title)}</strong>
                    <span class="tag ${isPublic ? 'tag-blue' : ''}" style="margin-left:6px">${isPublic ? '公共资料' : esc(d.category)}</span>
                  </div>
                  <button type="button" class="btn btn-xs" data-action="open-excerpt" data-doc-id="${d.id}" data-excerpt-id="${d.excerpts[0]?.id || ''}">${isPublic ? '查阅条文' : '展开原文摘录'}</button>
                </div>
                <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:4px">
                  ${isPublic
                    ? `发布人：${esc(d.uploadedBy)}（${esc(d.uploadedAt)}）· 全系统只读引用`
                    : `适用单元：${d.unitIds.map((id) => esc(getUnit(id)?.name || id)).join('、')} · 上传人：${esc(d.uploadedBy)}（${esc(d.uploadedAt)}）`}
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      </div>
    `;
  }

  /* ---------- 页面：单元与工序（制定 P2 / P3、关联 P4、机理资料配置 P5、采用规范与方法 P6） ---------- */
  function renderScopePage() {
    const u = getUser();
    const admin = isProjectAdmin(u);
    const superAdmin = isSuperAdmin(u);
    const cellUnit = getUnit(state.ui.scopeCellUnitId);
    const cellProc = getProcess(state.ui.scopeCellProcessId);
    const entry = getMatrixEntry(cellUnit.id, cellProc.id);
    const rd = getScopeReadiness(cellUnit.id, cellProc.id);
    const projDocs = state.documents.filter((d) => d.scope === 'project');
    const pubDocs = state.documents.filter((d) => d.scope === 'public');
    const project = getProject();

    return `
      <div class="page-wrap od-stack" style="--od-gap:14px">
        <div class="page-head">
          <div>
            <h1 class="page-title">单元与工序</h1>
            <p class="page-desc">
              先用文字划分评估单元、设置项目工序，再在画布中关联两者，并为每个组合指定适用机理与工程资料；采用适用规范与统一评估方法后即可开展识别。
            </p>
          </div>
          <div class="page-actions">
            ${admin ? `
              <button type="button" class="btn" data-action="agent-suggest-units">${icon('spark', 14)} 让助手从资料提取单元候选</button>
              <button type="button" class="btn" data-action="agent-suggest-processes">${icon('spark', 14)} 从资料提取工序</button>
              <button type="button" class="btn btn-primary" data-action="open-add-unit">${icon('plus', 14)} 新增评估单元</button>
              <button type="button" class="btn" data-action="open-add-process">${icon('plus', 14)} 新增工序</button>
            ` : `<span class="tag">${icon('lock', 12)} 仅项目管理员可修改（当前只读）</span>`}
          </div>
        </div>

        <section class="od-grid" style="--od-cols:2;--od-gap:12px">
          <div class="card">
            <div class="card-head">
              <h2 class="card-title">评估单元（文字划分）</h2>
              <span class="tag">${state.units.length} 个</span>
            </div>
            <div class="od-stack" style="--od-gap:8px">
              ${state.units.map((un) => `
                <div class="scope-item ${un.id === cellUnit.id ? 'is-active' : ''}">
                  <div class="od-row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
                    <button type="button" class="scope-item-name" data-action="select-scope-cell" data-unit-id="${un.id}" data-process-id="${cellProc.id}">
                      ${esc(un.name)}<span class="mono">${esc(un.mileage)}</span>
                    </button>
                    ${admin ? `
                      <span class="od-cluster" style="--od-gap:4px">
                        <button type="button" class="btn btn-xs" data-action="open-edit-unit" data-unit-id="${un.id}">${icon('edit', 12)} 编辑</button>
                        <button type="button" class="btn btn-xs" data-action="delete-unit" data-unit-id="${un.id}">删除</button>
                      </span>
                    ` : ''}
                  </div>
                  <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:4px;line-height:1.5">${esc(un.description)}</div>
                  <div style="font-size:11px;color:var(--text-3);margin-top:3px">维护人 ${esc(un.updatedBy)} · ${esc(un.updatedAt)}</div>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <h2 class="card-title">项目工序</h2>
              <span class="tag">${state.processes.length} 道</span>
            </div>
            <div class="od-stack" style="--od-gap:8px">
              ${state.processes.map((pr) => `
                <div class="scope-item ${pr.id === cellProc.id ? 'is-active' : ''}">
                  <div class="od-row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
                    <button type="button" class="scope-item-name" data-action="select-scope-cell" data-unit-id="${cellUnit.id}" data-process-id="${pr.id}">
                      ${esc(pr.name)}<span>${esc(pr.phase)}</span>
                    </button>
                    ${admin ? `
                      <span class="od-cluster" style="--od-gap:4px">
                        <button type="button" class="btn btn-xs" data-action="open-edit-process" data-process-id="${pr.id}">${icon('edit', 12)} 编辑</button>
                        <button type="button" class="btn btn-xs" data-action="delete-process" data-process-id="${pr.id}">删除</button>
                      </span>
                    ` : ''}
                  </div>
                  <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:4px">${esc(pr.note || '')}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">单元 × 工序 关联画布</h2>
            <div class="od-cluster" style="--od-gap:6px">
              <span class="tag tag-success">绿底：已关联且条件齐备</span>
              <span class="tag tag-warn">黄底：已关联但有缺项</span>
              <span class="tag">虚线：未关联</span>
            </div>
          </div>
          <div class="table-wrap">
            <table class="matrix-table">
              <thead>
                <tr>
                  <th>评估单元</th>
                  ${state.processes.map((pr) => `<th>${esc(pr.name)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${state.units.map((un) => `
                  <tr>
                    <td><strong>${esc(un.name)}</strong></td>
                    ${state.processes.map((pr) => {
                      const cell = getMatrixEntry(un.id, pr.id);
                      const cellRd = getScopeReadiness(un.id, pr.id);
                      const isSel = un.id === cellUnit.id && pr.id === cellProc.id;
                      const cls = !cell.matched ? 'is-unmatched' : (cellRd.ready ? 'is-ready' : 'is-missing');
                      return `
                        <td>
                          <button type="button" class="matrix-cell-btn ${cls} ${isSel ? 'is-active-scope' : ''}" data-action="select-scope-cell" data-unit-id="${un.id}" data-process-id="${pr.id}">
                            <span style="font-weight:600;font-size:var(--text-xs)">${!cell.matched ? '未关联' : (cellRd.ready ? '✓ 已关联 · 就绪' : '▲ 已关联 · 有缺项')}</span>
                            ${cell.matched ? `<span style="font-size:11px;color:var(--text-2)">资料 ${cell.docIds.length} · 机理 ${cell.mechanismIds.length}</span>` : ''}
                          </button>
                        </td>
                      `;
                    }).join('')}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">选中组合的依据配置：${esc(cellUnit.name)} × ${esc(cellProc.name)}</h2>
            <span class="tag ${rd.ready ? 'tag-success' : 'tag-warn'}">${rd.ready ? '条件齐备 · 可开展识别' : '存在缺项'}</span>
          </div>

          <div class="od-row" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px">
            <div style="font-size:var(--text-sm);color:var(--text-2)">
              ${entry.matched ? '已关联此工序；可为该组合增减适用机理与关联资料。' : '该组合尚未关联，点击右侧按钮启用关联后再配置依据。'}
            </div>
            <div class="od-cluster" style="--od-gap:6px">
              ${admin ? `
                <button type="button" class="btn btn-xs" data-action="toggle-matrix-cell" data-unit-id="${cellUnit.id}" data-process-id="${cellProc.id}">
                  ${entry.matched ? '取消关联' : '启用关联'}
                </button>
              ` : ''}
              <button type="button" class="btn btn-xs" data-action="select-scope" data-unit-id="${cellUnit.id}" data-process-id="${cellProc.id}">设为当前范围</button>
              <button type="button" class="btn btn-primary btn-xs" data-action="select-scope-nav" data-unit-id="${cellUnit.id}" data-process-id="${cellProc.id}" data-page="identification" ${rd.ready ? '' : 'disabled'}>去识别</button>
            </div>
          </div>

          ${!rd.ready ? `
            <div class="notice-bar notice-bar-warn" style="margin-bottom:10px">
              <div><strong>缺项：</strong>${esc(rd.reasons.join('；'))}</div>
            </div>
          ` : ''}

          <div class="od-grid" style="--od-cols:2;--od-gap:12px">
            <div>
              <div class="inspector-section-title">适用风险机理（${entry.mechanismIds.length} / ${state.mechanisms.length}）</div>
              <div class="od-stack" style="--od-gap:6px">
                ${state.mechanisms.map((m) => `
                  <label class="check-row">
                    <input type="checkbox" data-action="toggle-cell-mechanism" data-mech-id="${m.id}" ${entry.mechanismIds.includes(m.id) ? 'checked' : ''} ${admin && entry.matched ? '' : 'disabled'} />
                    <span>
                      <strong>${esc(m.name)}</strong>
                      <span class="tag ${m.scope === 'public' ? 'tag-blue' : ''}" style="margin-left:4px">${m.scope === 'public' ? '公共机理' : '项目机理'}</span>
                      <span class="check-row-sub">适用条件：${esc(m.condition)}</span>
                    </span>
                  </label>
                `).join('')}
              </div>
            </div>
            <div>
              <div class="inspector-section-title">关联工程资料（${entry.docIds.length} / ${projDocs.length}）</div>
              <div class="od-stack" style="--od-gap:6px">
                ${projDocs.map((d) => `
                  <label class="check-row">
                    <input type="checkbox" data-action="toggle-cell-doc" data-doc-id="${d.id}" ${entry.docIds.includes(d.id) ? 'checked' : ''} ${admin && entry.matched ? '' : 'disabled'} />
                    <span>
                      <strong>${esc(d.title)}</strong>
                      <span class="check-row-sub">${esc(d.category)} · ${esc(d.uploadedBy)}（${esc(d.uploadedAt)}）</span>
                    </span>
                  </label>
                `).join('')}
              </div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">适用规范与统一评估方法</h2>
            <span class="tag">项目级采用，作用于全部单元与工序</span>
          </div>
          <div class="od-stack" style="--od-gap:8px">
            ${pubDocs.map((d) => {
              const adopted = project.adoptedStandardDocIds.includes(d.id);
              return `
                <div class="od-row" style="justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-subtle)">
                  <div class="od-fill">
                    <strong>${esc(d.title)}</strong>
                    <span class="tag ${adopted ? 'tag-success' : ''}" style="margin-left:6px">${adopted ? '本项目已采用' : '未采用'}</span>
                    <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:3px">${esc(d.excerpts[0]?.clause || '')}</div>
                  </div>
                  <div class="od-cluster" style="--od-gap:6px">
                    <button type="button" class="btn btn-xs" data-action="open-excerpt" data-doc-id="${d.id}" data-excerpt-id="${d.excerpts[0]?.id || ''}">查阅条文</button>
                    ${admin ? `<button type="button" class="btn btn-xs" data-action="adopt-standard" data-doc-id="${d.id}">${adopted ? '取消采用' : '采用'}</button>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
            <div class="od-row" style="justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-subtle)">
              <div class="od-fill">
                <strong>${esc(state.assessmentMethod.name)}</strong>
                <span class="mono" style="margin-left:6px;font-size:var(--text-xs);color:var(--text-2)">${esc(state.assessmentMethod.id)} · ${esc(state.assessmentMethod.version)} · ${esc(state.assessmentMethod.standardRef)}</span>
                <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:3px">${esc(state.assessmentMethod.ruleSummary)}</div>
              </div>
              <div class="od-cluster" style="--od-gap:6px">
                ${project.adoptedMethodId === state.assessmentMethod.id
                  ? `<span class="tag tag-success">本项目已应用</span>`
                  : (admin ? `<button type="button" class="btn btn-primary btn-xs" data-action="adopt-method">应用此方法</button>` : `<span class="tag">未应用</span>`)}
                <span class="tag">${superAdmin ? '最高管理员可编制' : `维护权：${esc(state.assessmentMethod.maintainedBy)}`}</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  /* ---------- 完整模式专属管理页 2：机理与规则治理（P5/P6/K1-K6） ---------- */
  function renderGovernancePage() {
    const u = getUser();
    const admin = isProjectAdmin(u);
    const superAdmin = isSuperAdmin(u);

    return `
      <div class="page-wrap od-stack" style="--od-gap:14px">
        <div class="page-head">
          <div>
            <h1 class="page-title">机理、方法与规则治理（P5 / P6 / K1–K6）</h1>
            <p class="page-desc">
              项目管理员可采用公共机理或编制项目补充机理，并提请收入公共库；统一指标体系与方法由最高管理员编制维护。所有审批严格按提交者本人排除自批。
            </p>
          </div>
          <div class="page-actions">
            ${admin ? `<button type="button" class="btn btn-primary" data-action="open-add-mechanism">${icon('plus', 14)} 编制项目补充机理（P5）</button>` : ''}
            ${!admin ? `<button type="button" class="btn" data-action="open-draft-rule">${icon('edit', 14)} 草拟项目规则修订（K5）</button>` : ''}
          </div>
        </div>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">系统统一评估指标体系与方法（K3 / P6）</h2>
            <span class="tag tag-blue">${superAdmin ? '最高管理员可维护' : '项目级只读应用'}</span>
          </div>
          <div class="od-row" style="justify-content:space-between;flex-wrap:wrap">
            <div>
              <strong>${esc(state.assessmentMethod.name)}</strong>
              <span class="mono" style="margin-left:6px;font-size:var(--text-xs);color:var(--text-2)">${esc(state.assessmentMethod.id)} · ${esc(state.assessmentMethod.version)}</span>
              <div style="font-size:var(--text-sm);color:var(--text-2);margin-top:4px">${esc(state.assessmentMethod.ruleSummary)}</div>
            </div>
            <span class="tag">维护权：${esc(state.assessmentMethod.maintainedBy)}</span>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">待决定队列：公共库入库与项目规则修订（K4 / K6）</h2>
            <span class="tag tag-tbd">待定：操作员可起草的规则具体类别待明确</span>
          </div>
          <div class="od-stack" style="--od-gap:8px">
            ${state.governanceRequests.map((req) => {
              const check = req.status === 'pending' ? canDecideApproval(req.submittedById, req.requiredApproverRole, u) : null;
              return `
                <div style="padding:10px 12px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-subtle)">
                  <div class="od-row-top" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
                    <div class="od-fill">
                      <div class="od-cluster" style="--od-gap:6px;margin-bottom:4px">
                        <span class="tag ${req.kind === 'public_mechanism' ? 'tag-blue' : 'tag-review'}">${req.kind === 'public_mechanism' ? '公共机理入库（K4）' : '项目规则修订（K6）'}</span>
                        <span class="tag ${req.status === 'approved' ? 'tag-success' : (req.status === 'returned' ? 'tag-error' : 'tag-warn')}">${req.status === 'pending' ? '待决定' : (req.status === 'approved' ? '已批准发布' : '已退回')}</span>
                      </div>
                      <strong>${esc(req.title)}</strong>
                      <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:3px">${esc(req.summary)}</div>
                      <div style="font-size:11px;color:var(--text-3);margin-top:4px">提交人：${esc(req.submittedByName)}（${esc(req.submittedAt)}） · 决定权要求：${esc(req.requiredApproverLabel)}</div>
                      ${req.status === 'pending' && !check.ok ? `<div style="font-size:11px;color:var(--error);margin-top:3px">${esc(check.reason)}</div>` : ''}
                      ${req.decidedByName ? `<div style="font-size:11px;color:#116b4a;margin-top:3px">已由 ${esc(req.decidedByName)} 于 ${esc(req.decidedAt)} 处理：${esc(req.decisionNote || '')}</div>` : ''}
                    </div>
                    ${req.status === 'pending' && check.ok ? `
                      <div class="od-cluster" style="--od-gap:6px">
                        <button type="button" class="btn btn-primary btn-xs" data-action="decide-governance" data-req-id="${req.id}" data-decision="approve">批准发布</button>
                        <button type="button" class="btn btn-danger btn-xs" data-action="decide-governance" data-req-id="${req.id}" data-decision="return">退回修改</button>
                      </div>
                    ` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">本项目已采用的风险机理（${state.mechanisms.length}）</h2>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>编号</th>
                  <th>机理名称与适用条件</th>
                  <th>来源层级</th>
                  <th>公共库状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${state.mechanisms.map((m) => `
                  <tr>
                    <td class="mono">${esc(m.id)}<div style="color:var(--text-3)">${esc(m.version)}</div></td>
                    <td>
                      <strong>${esc(m.name)}</strong>
                      <div style="font-size:11px;color:var(--text-2);margin-top:2px">条件：${esc(m.condition)}</div>
                      <div style="font-size:11px;color:var(--text-2)">后果：${esc(m.consequence)}</div>
                    </td>
                    <td><span class="tag ${m.scope === 'public' ? 'tag-blue' : ''}">${m.scope === 'public' ? '公共机理' : '项目机理'}</span></td>
                    <td>
                      ${m.scope === 'public'
                        ? '<span class="tag tag-success">公共库已发布</span>'
                        : (m.publicSubmissionStatus === 'pending'
                            ? '<span class="tag tag-review">已提请入库待审（本项目正常可用）</span>'
                            : (m.publicSubmissionStatus === 'approved' ? '<span class="tag tag-success">已收入公共库</span>' : '<span class="tag">仅本项目使用</span>'))}
                    </td>
                    <td>
                      ${m.scope === 'project' && !m.publicSubmissionStatus && admin
                        ? `<button type="button" class="btn btn-xs" data-action="submit-mechanism-public" data-mech-id="${m.id}">提请收入公共库</button>`
                        : '<span style="font-size:11px;color:var(--text-3)">—</span>'}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;
  }

  /* ---------- 完整模式专属管理页 3：成员与授权（A1/A2/A3） ---------- */
  function renderMembersPage() {
    const u = getUser();
    const p = getProject();
    const admin = isProjectAdmin(u);

    return `
      <div class="page-wrap od-stack" style="--od-gap:14px">
        <div class="page-head">
          <div>
            <h1 class="page-title">成员与项目授权（A1 / A2 / A3）</h1>
            <p class="page-desc">
              最高管理员开通账号并授予建项资格；项目管理员给已有账号授予本项目角色。所有审批按人员身份校验，兼任或切换角色均不可自批。
            </p>
          </div>
          <div class="page-actions">
            ${admin ? `<button type="button" class="btn btn-primary" data-action="open-grant-member">${icon('plus', 14)} 授予成员项目角色</button>` : ''}
          </div>
        </div>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">「${esc(p.name)}」授权成员表</h2>
            <span class="tag">${p.members.length} 位项目成员</span>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>人员</th>
                  <th>职务</th>
                  <th>本项目角色</th>
                  <th>建项资格</th>
                  <th>授权来源</th>
                  <th>审批边界说明</th>
                </tr>
              </thead>
              <tbody>
                ${state.users.map((usr) => {
                  const mem = p.members.find((m) => m.userId === usr.id);
                  return `
                    <tr>
                      <td><strong>${esc(usr.name)}</strong> ${usr.id === u.id ? '<span class="tag tag-blue" style="margin-left:4px">当前登录</span>' : ''}</td>
                      <td>${esc(usr.title)}</td>
                      <td>
                        <span class="tag ${usr.isSuperAdmin ? 'tag-review' : (mem?.role === 'project_admin' ? 'tag-blue' : '')}">
                          ${usr.isSuperAdmin ? '最高管理员（系统级）' : (mem ? (mem.role === 'project_admin' ? '项目管理员' : '评估操作员') : '未加入本项目')}
                        </span>
                      </td>
                      <td>${usr.canCreateProject ? '<span class="tag tag-success">可建项目</span>' : '—'}</td>
                      <td style="font-size:11px;color:var(--text-2)">${mem ? `${esc(getUser(mem.grantedBy)?.name)} 授予 · ${esc(mem.grantedAt)}` : '系统级账号'}</td>
                      <td style="font-size:11px;color:var(--text-2)">${esc(usr.permissionsDesc)}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;
  }

  /* ---------- 完整模式专属管理页 4：审计与追溯 ---------- */
  function renderAuditPage() {
    return `
      <div class="page-wrap od-stack" style="--od-gap:14px">
        <div class="page-head">
          <div>
            <h1 class="page-title">全链路审计与操作日志</h1>
            <p class="page-desc">记录识别、补证、评估、处置交接与规则审批的完整审计轨迹及身份防自批校验结果。</p>
          </div>
          <div class="page-actions">
            <span class="tag mono">共 ${state.auditLogs.length} 条记录</span>
          </div>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>日志编号</th>
                <th>时间</th>
                <th>执行人</th>
                <th>业务动作</th>
                <th>业务范围</th>
                <th>详情与审批校验</th>
              </tr>
            </thead>
            <tbody>
              ${state.auditLogs.map((a) => `
                <tr>
                  <td class="mono">${esc(a.id)}</td>
                  <td class="mono" style="white-space:nowrap">${esc(a.time)}</td>
                  <td>${esc(a.actor)}</td>
                  <td><strong>${esc(a.action)}</strong></td>
                  <td>${esc(a.scope)}</td>
                  <td>
                    <div>${esc(a.detail)}</div>
                    <div style="font-size:11px;color:var(--text-2);margin-top:2px">防自批校验：${esc(a.selfApprovalCheck)}</div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ---------- 完整模式同屏审计检查器（Inspector） ---------- */
  /* ---------- 结果页页签：本次结果 / 历史结果 ---------- */
  function renderResultTabs(kind) {
    const isIdent = kind === 'identification';
    const cur = isIdent ? state.ui.identTab : state.ui.assessTab;
    const action = isIdent ? 'set-ident-tab' : 'set-assess-tab';
    const tabs = [
      { id: 'current', label: isIdent ? '本次识别结果' : '本次评估结果' },
      { id: 'history', label: isIdent ? '历史识别结果' : '历史评估结果' }
    ];
    return `
      <div class="mode-switch" role="tablist" aria-label="${isIdent ? '识别结果' : '评估结果'}切换">
        ${tabs.map((t) => `
          <button type="button" class="mode-switch-btn" role="tab" aria-selected="${cur === t.id ? 'true' : 'false'}" aria-pressed="${cur === t.id ? 'true' : 'false'}" data-action="${action}" data-tab="${t.id}">
            ${t.label}
          </button>
        `).join('')}
      </div>
    `;
  }

  /* ---------- 历史识别 / 评估批次列表（每批可点进各风险详情） ---------- */
  function renderRunHistory(kind) {
    const isIdent = kind === 'identification';
    const runs = (isIdent ? state.identificationRuns : state.assessmentRuns).slice().sort((a, b) => (a.time < b.time ? 1 : -1));
    if (runs.length === 0) {
      return `<div class="card" style="padding:24px 16px;text-align:center;color:var(--text-2);font-size:var(--text-sm)">暂无历史${isIdent ? '识别' : '评估'}结果</div>`;
    }
    return `
      <div class="od-stack" style="--od-gap:10px">
        ${runs.map((run) => {
          const ids = isIdent ? run.riskIds : run.items.map((i) => i.riskId);
          return `
            <section class="card">
              <div class="card-head">
                <div>
                  <h3 class="card-title-sm">${esc(getUnit(run.unitId)?.name)} · ${esc(getProcess(run.processId)?.name)}</h3>
                  <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:2px">${esc(run.time)} · 发起人 ${esc(run.actor)}${run.method ? ` · 方法 ${esc(run.method)}` : ''}</div>
                </div>
                <span class="mono" style="font-size:11px;color:var(--text-3)">${esc(run.id)}</span>
              </div>
              <div style="font-size:var(--text-sm);color:var(--text-2);margin-bottom:8px">${esc(run.summary)}</div>
              <div class="od-cluster" style="--od-gap:6px">
                ${ids.map((rid) => {
                  const r = getRisk(rid);
                  if (!r) return '';
                  const item = isIdent ? null : run.items.find((i) => i.riskId === rid);
                  return `
                    <button type="button" class="btn btn-xs" data-action="open-risk-detail" data-risk-id="${rid}" data-focus="${isIdent ? 'identification' : 'assessment'}">
                      ${icon('doc', 12)} ${esc(r.title)}${item ? ` · ${esc(item.levelText)}` : ''}
                    </button>
                  `;
                }).join('')}
              </div>
              ${isIdent && run.uncovered && run.uncovered.length > 0 ? `
                <div style="margin-top:8px;font-size:var(--text-xs);color:var(--text-2)">
                  本次未覆盖工序：${run.uncovered.map((u) => `${esc(getProcess(u.processId)?.name)}（${esc(u.reason)}）`).join('；')}
                </div>
              ` : ''}
            </section>
          `;
        }).join('')}
      </div>
    `;
  }

  /* 记录一次评估批次，供评估页历史列表回看 */
  function recordAssessmentRun(unitId, processId, riskIds, summary) {
    state.assessmentRuns.push({
      id: `ASSESS-${Date.now().toString().slice(-6)}`,
      unitId,
      processId,
      time: nowTimeStr(),
      actor: getUser().name,
      method: state.assessmentMethod.version ? `${state.assessmentMethod.id} ${state.assessmentMethod.version}` : state.assessmentMethod.id,
      items: riskIds.map((rid) => {
        const r = getRisk(rid);
        return { riskId: rid, level: r.assessment.level, levelText: r.assessment.levelText, score: r.assessment.score };
      }),
      summary
    });
  }

  function renderFullInspector(risk, mech) {
    const unit = getUnit(risk.unitId);
    const proc = getProcess(risk.processId);
    const tr = getTreatmentByRisk(risk.id);
    const obs = risk.assessment.newObservation;

    return `
      <aside class="inspector-panel" aria-label="同屏审计追溯面板">
        <div class="inspector-head">
          <div>
            <div class="mono" style="font-size:11px;color:var(--text-3)">${esc(risk.id)} · 全链路审计检查器</div>
            <h3 class="card-title-sm" style="margin-top:2px">${esc(risk.title)}</h3>
          </div>
          ${riskBadge(risk.assessment.level, risk.assessment.levelText)}
        </div>

        <div>
          <div class="inspector-section-title">全链路证据追溯（资料段 → 工序 → 机理 → 风险 → 评估 → 预警 → 处置）</div>
          <div class="trace-chain">
            <div class="trace-node">
              <span class="trace-node-label">资料原文段</span>
              <span class="trace-node-val">
                ${risk.sourceRefs.map((ref) => `
                  <button type="button" style="color:var(--blue);text-decoration:underline;text-align:left;display:block;margin-bottom:2px" data-action="open-excerpt" data-doc-id="${ref.docId}" data-excerpt-id="${ref.excerptId}">${esc(ref.label)}</button>
                `).join('')}
              </span>
            </div>
            <div class="trace-node">
              <span class="trace-node-label">单元 · 工序</span>
              <span class="trace-node-val">${esc(unit?.name)}（${esc(unit?.mileage)}） / ${esc(proc?.name)}</span>
            </div>
            <div class="trace-node">
              <span class="trace-node-label">风险机理</span>
              <span class="trace-node-val">${mech ? `${esc(mech.name)}（${esc(mech.id)} ${esc(mech.version)}）` : '—'}</span>
            </div>
            <div class="trace-node">
              <span class="trace-node-label">风险记录</span>
              <span class="trace-node-val mono">${esc(risk.id)} · Run ${esc(risk.identifiedRunId)} · ${esc(risk.identifiedAt)}</span>
            </div>
            <div class="trace-node">
              <span class="trace-node-label">评估与版本</span>
              <span class="trace-node-val">
                ${esc(risk.assessment.levelText)}
                <div class="mono" style="color:var(--text-2)">${esc(risk.assessment.runId)} · ${esc(risk.assessment.snapshotId)} · ${esc(risk.assessment.rulesetVersion)}</div>
              </span>
            </div>
            <div class="trace-node">
              <span class="trace-node-label">最新预警</span>
              <span class="trace-node-val">${obs ? `${esc(obs.alertLevel)}（${esc(obs.observedAt)}）` : '当前无未处理预警'}</span>
            </div>
            <div class="trace-node">
              <span class="trace-node-label">处置决定</span>
              <span class="trace-node-val">
                ${tr ? `${treatmentStatusTag(tr.status)} ${tr.decidedByName ? `· 决定人 ${esc(tr.decidedByName)}` : ''}` : '尚未发起处置'}
              </span>
            </div>
          </div>
        </div>

        <div class="inspector-section">
          <div class="inspector-section-title">快捷核查</div>
          <div class="od-cluster" style="--od-gap:6px">
            <button type="button" class="btn btn-xs" data-action="jump-risk" data-page="identification" data-unit-id="${risk.unitId}" data-process-id="${risk.processId}" data-risk-id="${risk.id}">识别源</button>
            <button type="button" class="btn btn-xs" data-action="jump-risk" data-page="assessment" data-unit-id="${risk.unitId}" data-process-id="${risk.processId}" data-risk-id="${risk.id}">指标取值</button>
            <button type="button" class="btn btn-xs" data-action="jump-risk" data-page="treatment" data-unit-id="${risk.unitId}" data-process-id="${risk.processId}" data-risk-id="${risk.id}">处置交接</button>
          </div>
        </div>
      </aside>
    `;
  }

  /* ---------- 右侧停靠栏 RightDock（简洁模式：统一工程助手；完整模式：待办决定 / 助手工作双页签） ---------- */
  function renderRightDock() {
    const isSimple = state.ui.viewMode === 'simple';
    const activeTab = isSimple ? 'assistant' : state.ui.dockTab;
    const tasks = collectActionableTasks();

    return `
      <aside class="right-dock" aria-label="${isSimple ? '工程助手' : '待办与助手工作栏'}">
        <div class="dock-header">
          ${isSimple ? `
            <div class="od-row" style="--od-gap:6px;font-weight:600;font-size:var(--text-sm)">
              ${icon('spark', 14)}
              <span>工程助手</span>
            </div>
          ` : `
            <div class="dock-tabs" role="tablist">
              <button type="button" class="dock-tab" role="tab" aria-selected="${activeTab === 'todo' ? 'true' : 'false'}" data-action="set-dock-tab" data-tab="todo">
                待办决定 ${tasks.approvals.actionable.length > 0 ? `<span class="topbar-badge">${tasks.approvals.actionable.length}</span>` : ''}
              </button>
              <button type="button" class="dock-tab" role="tab" aria-selected="${activeTab === 'assistant' ? 'true' : 'false'}" data-action="set-dock-tab" data-tab="assistant">
                助手工作
              </button>
            </div>
          `}
          <button type="button" class="btn btn-ghost btn-xs" data-action="toggle-dock" aria-label="关闭右侧停靠栏">
            ${icon('close', 14)}
          </button>
        </div>

        ${activeTab === 'todo' ? renderDockTodoTab(tasks) : renderDockAssistantTab(isSimple)}
      </aside>
    `;
  }

  function renderDockTodoTab(tasks) {
    const { actionable, selfSubmitted } = tasks.approvals;
    return `
      <div class="dock-body">
        <div>
          <div class="od-row" style="justify-content:space-between;margin-bottom:6px">
            <strong style="font-size:var(--text-xs);color:var(--text-2)">待我决定（${actionable.length}）</strong>
            <span class="tag">已按身份排重</span>
          </div>
          ${actionable.length === 0
            ? `<div class="task-run-card" style="color:var(--text-2)">当前登录身份（${esc(getUser().name)}）下没有待您决定的审批事项。</div>`
            : `<div class="od-stack" style="--od-gap:8px">
                ${actionable.map((a) => `
                  <div class="task-run-card">
                    <div style="font-weight:600;color:var(--text);margin-bottom:2px">${esc(a.title)}</div>
                    <div style="color:var(--text-2);margin-bottom:6px">${esc(a.summary)}</div>
                    <div class="od-cluster" style="--od-gap:4px">
                      ${a.kind === 'treatment_initial' ? `
                        <button type="button" class="btn btn-primary btn-xs" data-action="decide-initial" data-risk-id="${a.riskId}" data-decision="approve">采用</button>
                        <button type="button" class="btn btn-danger btn-xs" data-action="decide-initial" data-risk-id="${a.riskId}" data-decision="return">退回</button>
                        <button type="button" class="btn btn-xs" data-action="jump-risk" data-page="treatment" data-unit-id="${a.unitId}" data-process-id="${a.processId}" data-risk-id="${a.riskId}">详情</button>
                      ` : (a.kind === 'treatment_change' ? `
                        <button type="button" class="btn btn-primary btn-xs" data-action="decide-change" data-risk-id="${a.riskId}" data-decision="approve">采用变更</button>
                        <button type="button" class="btn btn-danger btn-xs" data-action="decide-change" data-risk-id="${a.riskId}" data-decision="return">退回</button>
                        <button type="button" class="btn btn-xs" data-action="jump-risk" data-page="treatment" data-unit-id="${a.unitId}" data-process-id="${a.processId}" data-risk-id="${a.riskId}">详情</button>
                      ` : `
                        <button type="button" class="btn btn-primary btn-xs" data-action="decide-governance" data-req-id="${a.id}" data-decision="approve">批准</button>
                        <button type="button" class="btn btn-danger btn-xs" data-action="decide-governance" data-req-id="${a.id}" data-decision="return">退回</button>
                      `)}
                    </div>
                  </div>
                `).join('')}
              </div>`}
        </div>

        ${selfSubmitted.length > 0 ? `
          <div>
            <div style="font-size:var(--text-xs);font-weight:600;color:var(--text-2);margin-bottom:6px">本人提交 · 等待他人决定（${selfSubmitted.length}）</div>
            <div class="od-stack" style="--od-gap:6px">
              ${selfSubmitted.map((a) => `
                <div class="task-run-card">
                  <div style="font-weight:600">${esc(a.title)}</div>
                  <div style="color:var(--text-2);margin-top:2px">已按提交者本人排除自批，须另一位有决定权的管理员处理。</div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div>
          <div style="font-size:var(--text-xs);font-weight:600;color:var(--text-2);margin-bottom:6px">待补证与监测预警（${tasks.missingEvidence.length + tasks.worseningAlerts.length}）</div>
          <div class="od-stack" style="--od-gap:6px">
            ${tasks.worseningAlerts.map((r) => `
              <div class="task-run-card" style="border-color:#f8c5c8;background:var(--risk-1-soft)">
                <div style="font-weight:600;color:var(--risk-1-dark)">监测恶化 · ${esc(r.title)}</div>
                <div style="margin:3px 0 6px">${esc(r.assessment.newObservation.summary)}</div>
                <button type="button" class="btn btn-xs" data-action="jump-risk" data-page="assessment" data-unit-id="${r.unitId}" data-process-id="${r.processId}" data-risk-id="${r.id}">去对照并决定</button>
              </div>
            `).join('')}
            ${tasks.missingEvidence.map((r) => `
              <div class="task-run-card">
                <div style="font-weight:600">缺本班实测 · ${esc(r.title)}</div>
                <div style="color:var(--text-2);margin:3px 0 6px">${esc(r.assessment.missingEvidence.indicatorName)}</div>
                <button type="button" class="btn btn-xs" data-action="jump-evidence" data-unit-id="${r.unitId}" data-process-id="${r.processId}" data-risk-id="${r.id}">去就地补证</button>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderDockAssistantTab(isSimple) {
    const run = getSession();
    const activeRun = getActiveModelRun();

    return `
      <div class="dock-body" id="assistant-scroll">
        <div class="session-switcher">
          <select data-action="set-active-session" aria-label="切换助手会话">
            ${state.agentRuns.map((r) => `
              <option value="${r.id}" ${r.id === run.id ? 'selected' : ''}>${esc(r.title)}</option>
            `).join('')}
          </select>
          <button type="button" class="btn btn-xs" data-action="nav" data-page="assistant" title="在全宽页面中查看完整对话">
            ${icon('panel', 12)} 展开
          </button>
        </div>

        ${!isSimple ? `
          <div class="task-run-card">
            <div class="od-row" style="justify-content:space-between">
              <span class="mono">本地推理并发：${activeRun ? '1/1 占用' : '0/1 空闲'}</span>
              <span class="tag tag-tbd">待定：排队优先级</span>
            </div>
            <div style="color:var(--text-2);margin-top:3px">页面查阅已有风险与进展不占用推理名额；内部思维链不采集。</div>
          </div>
        ` : (activeRun && activeRun.id !== run.id ? `
          <div class="task-run-card is-running">
            <div style="color:var(--blue);font-weight:600">后台有一项任务正在整理中</div>
            <div style="color:var(--text-2);margin-top:2px">您现在仍可正常查看已有风险清单和评估结果，新提问或任务会自动顺延。</div>
          </div>
        ` : '')}

        ${renderSessionHead(run)}

        <div class="od-stack" style="--od-gap:8px">
          ${renderSessionStream(run)}
        </div>

        ${!isSimple ? renderSessionTools(run) : ''}
      </div>

      <div class="dock-footer">
        ${renderSessionInput('assistant-input')}
      </div>
    `;
  }

  /* ---------- 侧滑原文与误识别抽屉（不打断业务页上下文） ---------- */
  /* ---------- 页面：助手对话（常规 agent harness 对话界面，全宽） ---------- */
  function renderAssistantPage() {
    const isSimple = state.ui.viewMode === 'simple';
    const run = getSession();
    const activeRun = getActiveModelRun();

    return `
      <div class="page-wrap page-wrap-wide od-stack" style="--od-gap:12px">
        <div class="page-head">
          <div>
            <h1 class="page-title">助手对话</h1>
            <p class="page-desc">每个会话展示助手的工作过程、结果与当前状态；工具调用与思考过程默认折叠，可随时向助手发消息或交代工作。</p>
          </div>
          <div class="page-actions">
            ${activeRun ? `<span class="tag tag-blue mono">本地推理并发 1/1 占用中 · 页面查阅不受阻塞</span>` : `<span class="tag tag-success">本地模型空闲</span>`}
            <button type="button" class="btn" data-action="new-chat-session">${icon('plus', 14)} 新建会话</button>
          </div>
        </div>

        <div class="chat-layout">
          <aside class="chat-sessions" aria-label="会话列表">
            <div class="inspector-section-title">会话（${state.agentRuns.length}）</div>
            ${state.agentRuns.map((r) => `
              <button type="button" class="session-item ${r.id === run.id ? 'is-active' : ''}" data-action="set-active-session" data-session-id="${r.id}">
                <span class="session-item-title">${esc(r.title)}</span>
                <span class="session-item-meta">${esc(r.initiatedByName)} · ${esc(r.startedAt)}</span>
                ${sessionStatusTag(r.status)}
              </button>
            `).join('')}
          </aside>

          <section class="chat-panel" aria-label="对话内容">
            ${renderSessionHead(run)}
            <div class="chat-stream od-stack" id="assistant-page-scroll" style="--od-gap:8px">
              ${renderSessionStream(run)}
            </div>
            ${!isSimple ? renderSessionTools(run) : ''}
            <div class="chat-composer">
              ${renderSessionInput('assistant-page-input')}
            </div>
          </section>
        </div>
      </div>
    `;
  }

  function renderDrawer() {
    const dr = state.ui.drawer;
    if (!dr) return '';

    if (dr.type === 'excerpt') {
      const doc = getDoc(dr.docId);
      if (!doc) return '';
      return `
        <div class="slide-drawer-backdrop" data-action="close-drawer-backdrop">
          <div class="slide-drawer" role="dialog" aria-label="资料原文依据">
            <div class="slide-drawer-head">
              <div>
                <div style="font-size:var(--text-xs);color:var(--text-2)">${esc(doc.category)}</div>
                <strong style="font-size:var(--text-md)">${esc(doc.title)}</strong>
              </div>
              <button type="button" class="btn btn-xs" data-action="close-drawer">返回原位置</button>
            </div>
            <div class="slide-drawer-body od-stack" style="--od-gap:12px">
              <div style="font-size:var(--text-xs);color:var(--text-2)">
                上传人：${esc(doc.uploadedBy)} · 时间：${esc(doc.uploadedAt)}
              </div>
              ${doc.excerpts.map((ex) => `
                <div class="excerpt-box" style="${ex.id === dr.excerptId ? 'border-color:var(--blue);background:#f5f9ff' : ''}">
                  <div class="excerpt-cite">${esc(ex.clause)} ${ex.id === dr.excerptId ? '<span class="tag tag-blue" style="margin-left:4px">当前引用</span>' : ''}</div>
                  <div>${esc(ex.text)}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (dr.type === 'falsePositive') {
      const risk = getRisk(dr.riskId);
      if (!risk) return '';
      return `
        <div class="slide-drawer-backdrop" data-action="close-drawer-backdrop">
          <div class="slide-drawer" role="dialog" aria-label="指出误识别">
            <div class="slide-drawer-head">
              <div>
                <div style="font-size:var(--text-xs);color:var(--text-2)">识别结果核对（I3）</div>
                <strong style="font-size:var(--text-md)">指出误识别：${esc(risk.title)}</strong>
              </div>
              <button type="button" class="btn btn-xs" data-action="close-drawer">取消</button>
            </div>
            <div class="slide-drawer-body od-stack" style="--od-gap:12px">
              <div class="notice-bar">
                <div>
                  说明纠正依据后将挂接在该风险条目上并可随时回看。
                  <span class="tag tag-tbd" style="margin-left:4px">待定：纠正如何形成正式结论待专项设计</span>
                </div>
              </div>
              <div class="form-field">
                <label for="fp-reason-input">纠正依据说明 <span style="color:var(--error)">*</span></label>
                <textarea id="fp-reason-input" rows="4" placeholder="请说明为何该风险不适用于当前单元工序（例如：现场已提前完成地层加固或该构筑物已拆除）">${esc(risk.falsePositiveReport ? risk.falsePositiveReport.reason : '')}</textarea>
              </div>
              <div class="od-cluster" style="--od-gap:8px">
                <button type="button" class="btn btn-primary" data-action="submit-false-positive" data-risk-id="${risk.id}">提交纠正说明</button>
                <button type="button" class="btn" data-action="close-drawer">返回风险清单</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (dr.type === 'riskDetail') {
      const risk = getRisk(dr.riskId);
      if (!risk) return '';
      const mech = getMechanism(risk.mechanismId);
      const tr = getTreatmentByRisk(risk.id);
      const focus = dr.focus === 'assessment' ? 'assessment' : 'identification';
      return `
        <div class="slide-drawer-backdrop" data-action="close-drawer-backdrop">
          <div class="slide-drawer" role="dialog" aria-label="风险识别与评估详情">
            <div class="slide-drawer-head">
              <div>
                <div style="font-size:var(--text-xs);color:var(--text-2)">${esc(getUnit(risk.unitId)?.name)} · ${esc(getProcess(risk.processId)?.name)} · ${esc(risk.category)}</div>
                <strong style="font-size:var(--text-md)">${esc(risk.title)}</strong>
              </div>
              <button type="button" class="btn btn-xs" data-action="close-drawer">返回原位置</button>
            </div>
            <div class="slide-drawer-body od-stack" style="--od-gap:12px">
              <div class="od-cluster" style="--od-gap:6px">
                ${riskBadge(risk.assessment.level, risk.assessment.levelText)}
                <span class="tag">识别时间 ${esc(risk.identifiedAt)}</span>
                <span class="tag">评估时间 ${esc(risk.assessment.assessedAt)}</span>
                ${risk.assessment.limitation ? `<span class="tag tag-warn">含限制说明</span>` : ''}
              </div>

              <section>
                <div class="inspector-section-title">识别结论与成因</div>
                <div style="font-size:var(--text-sm);line-height:1.65">${esc(risk.plainReason)}</div>
                ${mech ? `<div style="font-size:var(--text-xs);color:var(--text-2);margin-top:6px">适用机理：${esc(mech.name)}（${esc(mech.version)}）</div>` : ''}
                <div class="od-cluster" style="margin-top:8px;--od-gap:6px">
                  ${risk.sourceRefs.map((ref) => `
                    <button type="button" class="btn btn-xs" data-action="open-excerpt" data-doc-id="${ref.docId}" data-excerpt-id="${ref.excerptId}">
                      ${icon('doc', 12)} ${esc(ref.label)}
                    </button>
                  `).join('')}
                </div>
                ${risk.fieldQuestion ? `
                  <div class="notice-bar" style="margin-top:8px">
                    <div>
                      <strong>现场核实：</strong>${esc(risk.fieldQuestion.question)}
                      ${risk.fieldQuestion.status === 'answered'
                        ? `<div style="font-size:var(--text-xs);color:var(--text-2);margin-top:3px">${esc(risk.fieldQuestion.answeredBy)}（${esc(risk.fieldQuestion.answeredAt)}）：${esc(risk.fieldQuestion.answer)}</div>`
                        : `<span class="tag tag-warn" style="margin-left:6px">待回答</span>`}
                    </div>
                  </div>
                ` : ''}
                ${risk.falsePositiveReport ? `
                  <div class="notice-bar" style="margin-top:8px">
                    <div><strong>已登记误识别纠正：</strong>${esc(risk.falsePositiveReport.reason)}（${esc(risk.falsePositiveReport.actor)}）</div>
                  </div>
                ` : ''}
              </section>

              <section>
                <div class="inspector-section-title">评估指标取值</div>
                <div class="table-wrap">
                  <table class="data-table">
                    <thead><tr><th>指标</th><th>取值</th><th>来源依据</th></tr></thead>
                    <tbody>
                      ${risk.assessment.indicators.map((ind) => `
                        <tr>
                          <td><strong>${esc(ind.name)}</strong></td>
                          <td>${ind.status === 'missing' ? `<span class="tag tag-warn">${esc(ind.value)}</span>` : esc(ind.value)}</td>
                          <td style="color:var(--text-2)">${esc(ind.source)}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
                ${risk.assessment.limitation ? `<div style="font-size:var(--text-xs);color:var(--text-2);margin-top:6px">限制说明：${esc(risk.assessment.limitation)}</div>` : ''}
                ${risk.assessment.previousAssessment ? `
                  <div style="font-size:var(--text-xs);color:var(--text-2);margin-top:6px">
                    上次结论对照：${esc(risk.assessment.previousAssessment.levelText)}（${esc(risk.assessment.previousAssessment.assessedAt)}）
                  </div>
                ` : ''}
              </section>

              <section>
                <div class="inspector-section-title">当前处置状态</div>
                <div style="font-size:var(--text-sm)">${tr ? `${treatmentStatusTag(tr.status)} ${tr.decidedByName ? `· 决定人 ${esc(tr.decidedByName)}` : ''}` : '尚未发起处置'}</div>
              </section>

              <div class="od-cluster" style="--od-gap:6px">
                ${focus === 'identification'
                  ? `<button type="button" class="btn btn-soft btn-xs" data-action="jump-risk" data-page="assessment" data-unit-id="${risk.unitId}" data-process-id="${risk.processId}" data-risk-id="${risk.id}">转到评估</button>`
                  : `<button type="button" class="btn btn-soft btn-xs" data-action="jump-risk" data-page="treatment" data-unit-id="${risk.unitId}" data-process-id="${risk.processId}" data-risk-id="${risk.id}">转到处置</button>`}
                <button type="button" class="btn btn-xs" data-action="close-drawer">关闭</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    return '';
  }

  /* ---------- 主渲染入口 ---------- */
  function render() {
    document.documentElement.setAttribute('data-view-mode', state.ui.viewMode);

    let mainHtml = '';
    switch (state.ui.activePage) {
      case 'dashboard': mainHtml = renderDashboard(); break;
      case 'preparation': mainHtml = renderPreparation(); break;
      case 'identification': mainHtml = renderIdentification(); break;
      case 'assessment': mainHtml = renderAssessment(); break;
      case 'treatment': mainHtml = renderTreatment(); break;
      case 'library': mainHtml = renderLibrary(); break;
      case 'scope': mainHtml = renderScopePage(); break;
      case 'assistant': mainHtml = renderAssistantPage(); break;
      case 'governance': mainHtml = renderGovernancePage(); break;
      case 'members': mainHtml = renderMembersPage(); break;
      case 'audit': mainHtml = renderAuditPage(); break;
      default: mainHtml = renderDashboard();
    }

    const root = document.getElementById('root');
    root.innerHTML = `
      <div
        class="app-shell"
        data-view-mode="${state.ui.viewMode}"
        data-nav="${state.ui.navCompact ? 'compact' : 'expanded'}"
        data-dock="${state.ui.dockOpen ? 'open' : 'closed'}"
      >
        ${renderTopbar()}
        ${renderScopeRibbon()}
        ${renderSidebar()}
        <main class="app-main" id="app-main" tabindex="-1">
          ${mainHtml}
        </main>
        ${renderRightDock()}
      </div>
      ${renderDrawer()}
    `;
  }

  /* ---------- 原生模态对话框（表单与决策） ---------- */
  function openDialog(cfg) {
    dialogConfig = cfg;
    const dlg = document.getElementById('rf-dialog');
    dlg.innerHTML = `
      <div class="dlg-head">
        <strong id="rf-dialog-title" style="font-size:var(--text-lg)">${esc(cfg.title)}</strong>
        <button type="button" class="btn btn-ghost btn-xs" data-dlg-action="close" aria-label="关闭对话框">${icon('close', 14)}</button>
      </div>
      <div class="dlg-body">
        ${cfg.bodyHtml}
        <div id="rf-dlg-err" class="form-error" style="margin-top:6px" hidden></div>
      </div>
      <div class="dlg-foot">
        <button type="button" class="btn" data-dlg-action="close">取消</button>
        <button type="button" class="btn btn-primary" data-dlg-action="confirm">${esc(cfg.confirmText || '确认')}</button>
      </div>
    `;
    dlg.showModal();
    const firstInput = dlg.querySelector('input, textarea, select');
    if (firstInput) firstInput.focus();
  }

  function closeDialog() {
    const dlg = document.getElementById('rf-dialog');
    if (dlg.open) dlg.close();
    dialogConfig = null;
    if (lastTriggerSelector) {
      const el = document.querySelector(lastTriggerSelector);
      if (el) el.focus();
      lastTriggerSelector = null;
    }
  }

  /* ---------- Ctrl+K 全局命令面板 ---------- */
  function openCmdPalette() {
    cmdQuery = '';
    renderCmdPalette();
    const dlg = document.getElementById('rf-cmd');
    if (!dlg.open) dlg.showModal();
    const inp = dlg.querySelector('#cmd-search-input');
    if (inp) inp.focus();
  }

  function renderCmdPalette() {
    const dlg = document.getElementById('rf-cmd');
    const q = cmdQuery.trim().toLowerCase();
    const commands = [];

    getNavConfig().forEach((g) => {
      g.items.forEach((it) => {
        commands.push({ type: '页面跳转', title: it.label, sub: g.label, cmd: `nav:${it.id}` });
      });
    });
    state.risks.forEach((r) => {
      commands.push({
        type: '风险定位',
        title: r.title,
        sub: `${getUnit(r.unitId)?.name} · ${getProcess(r.processId)?.name} · ${r.assessment.levelText}`,
        cmd: `risk:${r.id}`
      });
    });
    state.documents.forEach((d) => {
      commands.push({ type: '原件查阅', title: d.title, sub: d.category, cmd: `doc:${d.id}` });
    });

    const filtered = q
      ? commands.filter((c) => `${c.type} ${c.title} ${c.sub}`.toLowerCase().includes(q))
      : commands.slice(0, 10);

    dlg.innerHTML = `
      <div class="dlg-head">
        <strong id="rf-cmd-title" style="font-size:var(--text-md)">全局命令与业务搜索（Ctrl K）</strong>
        <button type="button" class="btn btn-ghost btn-xs" data-cmd-close="1">${icon('close', 14)}</button>
      </div>
      <div class="dlg-body">
        <div class="form-field">
          <label for="cmd-search-input" class="visually-hidden">输入关键词搜索</label>
          <input id="cmd-search-input" type="text" value="${esc(cmdQuery)}" placeholder="搜索风险项、评估单元、资料原文或页面…" />
        </div>
        <div class="od-stack" style="--od-gap:2px">
          ${filtered.length === 0
            ? `<div style="padding:12px;text-align:center;color:var(--text-2);font-size:var(--text-sm)">没有匹配的项目或风险条目</div>`
            : filtered.map((c) => `
                <button type="button" class="cmd-item" data-cmd-exec="${esc(c.cmd)}">
                  <span>
                    <strong>${esc(c.title)}</strong>
                    <span style="display:block;font-size:11px;color:var(--text-2)">${esc(c.sub)}</span>
                  </span>
                  <span class="tag">${esc(c.type)}</span>
                </button>
              `).join('')}
        </div>
      </div>
    `;
  }

  /* ---------- 业务动作处理 ---------- */
  function startIdentificationForCurrentScope() {
    const unit = getUnit();
    const proc = getProcess();
    const rd = getScopeReadiness(unit.id, proc.id);
    if (!rd.ready) {
      toast('当前范围仍有缺项，请先补齐或切换至已就绪工序');
      return;
    }
    const busy = getActiveModelRun();
    const runId = `RUN-${Date.now().toString().slice(-6)}`;
    const newRun = {
      id: runId,
      title: `${unit.name} · ${proc.name} 风险识别`,
      kind: 'identification',
      status: busy ? 'queued' : 'completed',
      occupiesModelSlot: false,
      initiatedByName: getUser().name,
      startedAt: nowTimeStr(),
      stepLabel: busy
        ? '排队中（本地模型并发 1 已被占用；等待释放后自动运行，期间可照常查看已有结果）'
        : '已完成：依据当前资料与机理更新了本范围识别清单',
      origin: { page: 'identification', unitId: unit.id, processId: proc.id, label: `返回「风险识别 · ${unit.name} · ${proc.name}」` },
      resultSummary: busy ? null : `已完成「${unit.name} · ${proc.name}」本范围识别并更新风险清单。`,
      messages: [
        { kind: 'user', time: shortClock(), text: `对${unit.name} · ${proc.name}启动风险识别。` },
        { kind: 'tool', time: shortClock(), text: `check_scope_readiness(${unit.id} × ${proc.id}) → 范围就绪` },
        { kind: 'agent', time: shortClock(), text: busy ? '本地模型并发 1 占用中，本次识别已排队，等待释放后自动执行。' : '已按当前资料与机理更新本范围风险清单。' }
      ],
      tools: [
        { name: 'check_scope_readiness', target: `${unit.id} × ${proc.id}`, duration: '0.1s', status: '完成' },
        { name: 'match_risk_mechanisms', target: getMatrixEntry(unit.id, proc.id).mechanismIds.join(', '), duration: busy ? '等待中' : '1.4s', status: busy ? '排队' : '完成' }
      ]
    };
    state.agentRuns.unshift(newRun);
    state.ui.dockOpen = true;
    state.ui.dockTab = 'assistant';

    if (!busy) {
      finishIdentificationSideEffects(unit.id, proc.id, runId);
      toast(`已完成「${unit.name} · ${proc.name}」风险识别`);
    } else {
      toast('本地模型并发 1 占用中，已加入队列；您可继续浏览已有风险，或在助手栏一键推进完成');
    }
    render();
  }

  function finishIdentificationSideEffects(unitId, processId, runId) {
    const key = `${unitId}::${processId}`;
    if (state.matrix[key]) {
      state.matrix[key].lastIdentifiedAt = nowTimeStr();
      state.matrix[key].identifiedRunId = runId;
    }
    // 若该组合原本没有风险，补一条合理的合成识别风险（例如补传同步注浆方案后）
    const existing = state.risks.filter((r) => r.unitId === unitId && r.processId === processId);
    if (existing.length === 0) {
      const newId = `R-0${state.risks.length + 1}`;
      state.risks.push({
        id: newId,
        unitId,
        processId,
        title: `${getUnit(unitId)?.name}${getProcess(processId)?.name}浆液填充不足与沉降控制风险`,
        category: '施工过程控制',
        identifiedAt: nowTimeStr(),
        identifiedRunId: runId,
        mechanismId: getMatrixEntry(unitId, processId).mechanismIds[0] || 'M-PUB-01',
        plainReason: `依据已补传的专项施工方案与地质条件，${getUnit(unitId)?.name}开展${getProcess(processId)?.name}时需重点防范壁后空隙填充不密实导致的后期沉降。`,
        sourceRefs: [{ docId: getMatrixEntry(unitId, processId).docIds[0] || 'DOC-01', excerptId: 'EX-01', label: '当前范围已关联工程资料' }],
        fieldQuestion: null,
        falsePositiveReport: null,
        assessment: {
          status: 'unassessed',
          level: null,
          levelText: '待评估',
          score: null,
          assessedAt: '尚未评估',
          runId: '—',
          snapshotId: '—',
          rulesetVersion: `${state.assessmentMethod.id} ${state.assessmentMethod.version}`,
          limitation: null,
          previousAssessment: null,
          newObservation: null,
          indicators: [
            { id: `IND-${newId}-1`, name: '地层敏感度', value: '复合地层敏感度高', source: '详勘报告', status: 'ok', score: 24 },
            { id: `IND-${newId}-2`, name: '专项方案措施完备度', value: '方案参数已明确', source: '已补传专项方案', status: 'ok', score: 20 }
          ]
        }
      });
    }
    addAudit('完成范围风险识别', `${getUnit(unitId)?.name} · ${getProcess(processId)?.name}`, `运行编号 ${runId}，已更新本范围风险清单。`);
    const scopeRisks = state.risks.filter((r) => r.unitId === unitId && r.processId === processId);
    state.identificationRuns.unshift({
      id: runId,
      unitId,
      processId,
      time: nowTimeStr(),
      actor: getUser().name,
      riskIds: scopeRisks.map((r) => r.id),
      uncovered: [],
      summary: `识别出 ${scopeRisks.length} 项风险，本范围清单已更新。`
    });
    const run = state.agentRuns.find((r) => r.id === runId);
    if (run) {
      run.resultSummary = run.resultSummary || `本次识别出 ${scopeRisks.length} 项风险，已写入本范围清单。`;
      run.messages = run.messages || [];
      run.messages.push({ kind: 'result', time: shortClock(), text: `本范围清单更新完成，共 ${scopeRisks.length} 项风险。` });
    }
  }

  function advanceModelQueue() {
    const running = getActiveModelRun();
    if (running) {
      running.status = 'completed';
      running.occupiesModelSlot = false;
      running.stepLabel = '已完成：已生成换刀工况机理草稿并释放本地模型名额';
      running.tools.forEach((t) => { t.status = '完成'; if (t.duration === '进行中') t.duration = '2.3s'; });
    }
    // 自动推进所有排队中的任务
    state.agentRuns.forEach((run) => {
      if (run.status === 'queued') {
        run.status = 'completed';
        run.stepLabel = '已完成：模型名额释放后自动执行完成，结果已同步至业务页';
        run.tools.forEach((t) => { t.status = '完成'; if (t.duration === '等待中') t.duration = '1.5s'; });
        if (run.kind === 'identification') {
          finishIdentificationSideEffects(run.origin.unitId, run.origin.processId, run.id);
        }
      }
    });
    toast('当前占用任务已完成，本地模型名额已释放并推进排队任务');
    render();
  }

  function handleAssistantPrompt(text) {
    const q = (text || '').trim();
    if (!q) return;
    state.ui.assistantInput = '';
    const unit = getUnit();
    const proc = getProcess();
    const u = getUser();
    const run = getSession();
    const stamp = Date.now();
    run.messages = run.messages || [];

    run.messages.push({
      id: `MSG-${stamp}-U`,
      kind: 'user',
      time: shortClock(),
      text: q
    });

    const msgId = `MSG-${stamp}-A`;
    if (q.includes('批准') || q.includes('审批')) {
      run.messages.push({
        id: msgId,
        kind: 'agent',
        time: shortClock(),
        text: `无法代为批准您（${u.name}）本人提交的申请。根据规则，所有审批按人员身份判断，切换角色或通过助手操作均不能批准自己的申请；请由另一位具备决定权的项目管理员处理。`,
        citations: ['审批边界：按提交者本人排除自批']
      });
      run.stepLabel = '已答复：按提交者本人排除自批，助手不代为批准';
    } else if (q.includes('评估')) {
      const scoped = state.risks.filter((r) => r.unitId === unit.id && r.processId === proc.id);
      run.messages.push({
        id: msgId,
        kind: 'agent',
        time: shortClock(),
        text: `已定位当前范围【${unit.name} · ${proc.name}】（含 ${scoped.length} 项已识别风险），将直接沿用已采用方法「${state.assessmentMethod.name}」。请确认后启动评估：`,
        confirmAction: {
          type: 'start_assessment',
          unitId: unit.id,
          processId: proc.id,
          desc: `沿用范围「${unit.name} · ${proc.name}」启动本次风险评估（共 ${scoped.length} 项），操作沿用当前用户「${u.name}」权限。`,
          confirmed: false
        }
      });
      run.status = 'needs_input';
      run.stepLabel = '待您确认是否启动评估';
    } else {
      run.messages.push({
        id: msgId,
        kind: 'agent',
        time: shortClock(),
        text: `在「下穿铁路段 · 盾构掘进」范围内，详勘报告 4.2.1 节显示拱顶上方为软土、下半断面为强风化花岗岩，且 12 月 7 日监测表 GD-04 测点已累计沉降 -5.2mm（距 7mm 报警值仅余 1.8mm），因此识别为高敏感超限沉降风险。`,
        citations: ['详勘报告 4.2.1 节', '轨面监测表 GD-04'],
        originLink: { page: 'identification', unitId: 'U1', processId: 'PR1', label: '返回下穿铁路段识别清单' }
      });
      run.stepLabel = '已答复：给出可核对的资料依据';
    }
    if (run.kind === 'chat' && run.status === 'idle') run.status = 'completed';
    run.startedAt = run.startedAt || nowTimeStr();

    render();
    ['assistant-scroll', 'assistant-page-scroll'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.scrollTop = el.scrollHeight;
    });
  }

  /* ---------- 统一事件委托 ---------- */
  document.addEventListener('click', (e) => {
    // 若用户菜单打开，点击外部关闭
    if (state.ui.userMenuOpen && !e.target.closest('.user-menu-wrap')) {
      state.ui.userMenuOpen = false;
      render();
      return;
    }

    // 处理命令搜索框点击
    const cmdClose = e.target.closest('[data-cmd-close]');
    if (cmdClose) {
      const dlg = document.getElementById('rf-cmd');
      if (dlg.open) dlg.close();
      return;
    }
    const cmdExec = e.target.closest('[data-cmd-exec]');
    if (cmdExec) {
      const raw = cmdExec.dataset.cmdExec;
      const dlg = document.getElementById('rf-cmd');
      if (dlg.open) dlg.close();
      if (raw.startsWith('nav:')) {
        state.ui.activePage = raw.slice(4);
      } else if (raw.startsWith('risk:')) {
        const r = getRisk(raw.slice(5));
        if (r) {
          state.ui.selectedUnitId = r.unitId;
          state.ui.selectedProcessId = r.processId;
          state.ui.selectedRiskId = r.id;
          state.ui.highlightRiskId = r.id;
          state.ui.activePage = 'assessment';
        }
      } else if (raw.startsWith('doc:')) {
        const d = getDoc(raw.slice(4));
        if (d) {
          state.ui.drawer = { type: 'excerpt', docId: d.id, excerptId: d.excerpts[0]?.id || '' };
        }
      }
      render();
      return;
    }

    // 处理模态对话框按钮
    const dlgBtn = e.target.closest('[data-dlg-action]');
    if (dlgBtn) {
      const act = dlgBtn.dataset.dlgAction;
      if (act === 'close') {
        closeDialog();
      } else if (act === 'confirm' && dialogConfig && typeof dialogConfig.onConfirm === 'function') {
        const err = dialogConfig.onConfirm(document.getElementById('rf-dialog'));
        if (err) {
          const errEl = document.getElementById('rf-dlg-err');
          if (errEl) {
            errEl.textContent = err;
            errEl.hidden = false;
          }
        } else {
          closeDialog();
          render();
        }
      }
      return;
    }

    // 点击抽屉遮罩关闭
    if (e.target.classList.contains('slide-drawer-backdrop')) {
      state.ui.drawer = null;
      render();
      return;
    }

    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;

    switch (action) {
      case 'nav': {
        state.ui.activePage = el.dataset.page;
        state.ui.highlightRiskId = null;
        render();
        break;
      }
      case 'set-mode': {
        const nextMode = el.dataset.mode;
        state.ui.viewMode = nextMode;
        if (nextMode === 'simple') {
          const adminOnly = ['governance', 'members', 'audit'];
          if (adminOnly.includes(state.ui.activePage)) {
            state.ui.activePage = 'dashboard';
          }
          state.ui.dockTab = 'assistant';
        } else {
          state.ui.dockOpen = true;
          state.ui.dockTab = 'todo';
        }
        toast(nextMode === 'simple' ? '已切换至简洁模式（聚焦日常任务流）' : '已切换至完整模式（管理员三栏审计工作台）');
        render();
        break;
      }
      case 'toggle-nav': {
        state.ui.navCompact = !state.ui.navCompact;
        state.ui.navAutoCompact = false;
        render();
        break;
      }
      case 'open-risk-detail': {
        state.ui.drawer = { type: 'riskDetail', riskId: el.dataset.riskId, focus: el.dataset.focus };
        render();
        break;
      }
      case 'set-ident-tab': {
        state.ui.identTab = el.dataset.tab;
        render();
        break;
      }
      case 'set-assess-tab': {
        state.ui.assessTab = el.dataset.tab;
        render();
        break;
      }
      case 'set-library-tab': {
        state.ui.libraryTab = el.dataset.tab;
        render();
        break;
      }
      case 'toggle-dock': {
        state.ui.dockOpen = !state.ui.dockOpen;
        render();
        break;
      }
      case 'set-dock-tab': {
        state.ui.dockTab = el.dataset.tab;
        render();
        break;
      }
      case 'toggle-user-menu': {
        state.ui.userMenuOpen = !state.ui.userMenuOpen;
        render();
        break;
      }
      case 'switch-user': {
        state.ui.activeUserId = el.dataset.userId;
        state.ui.userMenuOpen = false;
        const u = getUser();
        toast(`已切换登录账号：${u.name}（${u.projectRoleLabel}）`);
        render();
        break;
      }
      case 'open-cmd': {
        openCmdPalette();
        break;
      }
      case 'select-scope': {
        state.ui.selectedUnitId = el.dataset.unitId;
        state.ui.selectedProcessId = el.dataset.processId;
        render();
        break;
      }
      case 'select-scope-nav': {
        state.ui.selectedUnitId = el.dataset.unitId;
        state.ui.selectedProcessId = el.dataset.processId;
        state.ui.activePage = el.dataset.page;
        render();
        break;
      }
      case 'select-risk': {
        // 避免点击行内按钮时重复覆盖页面
        if (e.target.closest('button') && e.target.closest('button') !== el) return;
        state.ui.selectedRiskId = el.dataset.riskId;
        render();
        break;
      }
      case 'jump-risk': {
        state.ui.selectedUnitId = el.dataset.unitId;
        state.ui.selectedProcessId = el.dataset.processId;
        state.ui.selectedRiskId = el.dataset.riskId;
        state.ui.highlightRiskId = el.dataset.riskId;
        state.ui.activePage = el.dataset.page;
        render();
        break;
      }
      case 'jump-evidence': {
        state.ui.selectedUnitId = el.dataset.unitId;
        state.ui.selectedProcessId = el.dataset.processId;
        state.ui.selectedRiskId = el.dataset.riskId;
        state.ui.highlightRiskId = el.dataset.riskId;
        state.ui.inlineEvidenceRiskId = el.dataset.riskId;
        state.ui.activePage = 'assessment';
        render();
        break;
      }
      case 'open-excerpt': {
        state.ui.drawer = { type: 'excerpt', docId: el.dataset.docId, excerptId: el.dataset.excerptId };
        render();
        break;
      }
      case 'open-false-positive': {
        state.ui.drawer = { type: 'falsePositive', riskId: el.dataset.riskId };
        render();
        break;
      }
      case 'close-drawer': {
        state.ui.drawer = null;
        render();
        break;
      }
      case 'submit-false-positive': {
        const risk = getRisk(el.dataset.riskId);
        const inp = document.getElementById('fp-reason-input');
        const reason = inp ? inp.value.trim() : '';
        if (!reason) {
          toast('请先填写误识别纠正依据说明');
          return;
        }
        if (risk) {
          risk.falsePositiveReport = { reason, actor: getUser().name, time: nowTimeStr() };
          addAudit('指出误识别风险', `${getUnit(risk.unitId)?.name} · ${getProcess(risk.processId)?.name}`, `${risk.title}：${reason}（正式生效流待专项设计）`);
        }
        state.ui.drawer = null;
        toast('已记录误识别纠正说明，返回风险清单');
        render();
        break;
      }
      case 'toggle-inline-question': {
        const rid = el.dataset.riskId;
        state.ui.inlineQuestionRiskId = state.ui.inlineQuestionRiskId === rid ? null : rid;
        render();
        break;
      }
      case 'submit-field-question': {
        const risk = getRisk(el.dataset.riskId);
        const mode = el.dataset.mode;
        if (risk && risk.fieldQuestion) {
          const inp = document.getElementById(`fq-input-${risk.id}`);
          const ans = mode === 'unknown' ? '暂不清楚（先保留可用结果，稍后补充）' : (inp ? inp.value.trim() : '');
          if (mode === 'answer' && !ans) {
            toast('请填写现场核实说明，或点击「暂不清楚」');
            return;
          }
          risk.fieldQuestion.status = 'answered';
          risk.fieldQuestion.answer = ans;
          risk.fieldQuestion.answeredBy = getUser().name;
          risk.fieldQuestion.answeredAt = nowTimeStr();
          state.ui.inlineQuestionRiskId = null;
          addAudit('回答识别现场提问', `${getUnit(risk.unitId)?.name} · ${getProcess(risk.processId)?.name}`, `${risk.title}：${ans}`);
          toast('现场核实回答已保存，同范围共享该事实');
          render();
        }
        break;
      }
      case 'start-identification': {
        startIdentificationForCurrentScope();
        break;
      }
      case 'quick-upload-sync-grouting': {
        const docId = 'DOC-07';
        if (!getDoc(docId)) {
          state.documents.push({
            id: docId,
            scope: 'project',
            title: '下穿铁路段同步注浆专项施工方案（补传）',
            category: '专项施工方案',
            unitIds: ['U1'],
            processIds: ['PR2'],
            uploadedBy: getUser().name,
            uploadedAt: nowTimeStr(),
            status: 'ready',
            excerpts: [{ id: 'EX-09', clause: '第 2.3 节 · 同步注浆压力与浆液配比', text: '下穿铁路股道段采用双液可调控凝结时间浆液，注浆压力严格控制在 0.25～0.30MPa，单环注浆量不小于理论建筑空隙的 150%。' }]
          });
        }
        state.matrix['U1::PR2'].docIds.push(docId);
        state.matrix['U1::PR2'].missingItems = [];
        addAudit('补传专项方案资料', '下穿铁路段 · 同步注浆', '已补传《下穿铁路段同步注浆专项施工方案》，该范围现已就绪。');
        toast('已补传同步注浆专项方案，「下穿铁路段 · 同步注浆」现已就绪');
        render();
        break;
      }
      case 'open-start-assessment': {
        const unit = getUnit();
        const proc = getProcess();
        const risks = getScopedRisks();
        openDialog({
          title: `沿用范围启动风险评估（${unit.name} · ${proc.name}）`,
          confirmText: '确认启动评估',
          bodyHtml: `
            <p style="font-size:var(--text-sm);color:var(--text-2);margin:0 0 10px">
              已自动带入当前单元、工序、可评风险与项目已采用方法（${esc(state.assessmentMethod.name)}），默认纳入全部已识别风险，无需逐条审批；如需缩小范围可取消勾选。
            </p>
            <div class="od-stack" style="--od-gap:6px">
              ${risks.map((r) => `
                <label style="display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);font-size:var(--text-sm)">
                  <input type="checkbox" name="assess-risk" value="${r.id}" checked style="margin-top:3px" />
                  <span><strong>${esc(r.title)}</strong><span style="display:block;font-size:11px;color:var(--text-2)">当前状态：${esc(r.assessment.levelText)}</span></span>
                </label>
              `).join('')}
            </div>
          `,
          onConfirm(dlg) {
            const checked = Array.from(dlg.querySelectorAll('input[name="assess-risk"]:checked')).map((i) => i.value);
            if (checked.length === 0) return '请至少保留一项需要评估的风险';
            checked.forEach((rid) => {
              const r = getRisk(rid);
              if (r && r.assessment.status === 'unassessed') {
                r.assessment.status = 'graded';
                r.assessment.level = 3;
                r.assessment.levelText = '三级 · 一般风险';
                r.assessment.score = 56;
                r.assessment.assessedAt = nowTimeStr();
                r.assessment.runId = `ASSESS-${Date.now().toString().slice(-6)}`;
              }
            });
            addAudit('沿用范围启动风险评估', `${unit.name} · ${proc.name}`, `纳入 ${checked.length} 项风险，沿用方法 ${state.assessmentMethod.id}。`);
            recordAssessmentRun(unit.id, proc.id, checked, `沿用当前范围启动评估，纳入 ${checked.length} 项风险。`);
            state.ui.activePage = 'assessment';
            toast(`已沿用当前范围启动评估（纳入 ${checked.length} 项风险）`);
            return null;
          }
        });
        break;
      }
      case 'toggle-inline-evidence': {
        const rid = el.dataset.riskId;
        state.ui.inlineEvidenceRiskId = state.ui.inlineEvidenceRiskId === rid ? null : rid;
        state.ui.selectedRiskId = rid;
        render();
        break;
      }
      case 'submit-evidence': {
        const risk = getRisk(el.dataset.riskId);
        const mode = el.dataset.mode;
        if (!risk || !risk.assessment.missingEvidence) return;
        const valInp = document.getElementById(`ev-val-${risk.id}`);
        const attInp = document.getElementById(`ev-att-${risk.id}`);
        const val = valInp ? valInp.value.trim() : '';
        const att = attInp ? attInp.value.trim() : '';

        if (mode === 'measured' && !val) {
          toast('请填写本班实测记录，或点击「暂不清楚」');
          return;
        }
        const u = getUser();
        if (mode === 'unknown') {
          risk.assessment.missingEvidence.submitted = {
            value: '现场暂不清楚（保留已评 2/3 项部分结果）',
            attachment: '',
            actor: u.name,
            time: nowTimeStr()
          };
          state.ui.inlineEvidenceRiskId = null;
          toast('已记录「暂不清楚」，保留受影响项的可评部分');
        } else {
          risk.assessment.missingEvidence.submitted = { value: val, attachment: att, actor: u.name, time: nowTimeStr() };
          const ind = risk.assessment.indicators.find((i) => i.status === 'missing');
          if (ind) {
            ind.value = val;
            ind.source = `${u.name}现场补证（${nowTimeStr()}）${att ? ` · ${att}` : ''}`;
            ind.status = 'ok';
            ind.score = 28;
          }
          risk.assessment.status = 'graded';
          risk.assessment.level = 2;
          risk.assessment.levelText = '二级 · 较大风险';
          risk.assessment.score = 74;
          risk.assessment.limitation = null;
          risk.assessment.assessedAt = nowTimeStr();
          state.ui.inlineEvidenceRiskId = null;
          // 同步创建一条待处置入口
          if (!getTreatmentByRisk(risk.id)) {
            state.treatments.push({
              id: `TRT-${risk.id}`,
              riskId: risk.id,
              status: 'needs_plan',
              suggestedMeasures: '加密刀盘扭矩与土仓压力巡检，调整渣土改良泡沫注入率并控制单环推力波动。',
              suggestedCriteria: '连续 5 环土仓压力波动回落至 ±0.015MPa 以内。',
              measures: '',
              completionCriteria: '',
              frequency: '每环核对一次',
              submittedById: null,
              submittedByName: null,
              decidedById: null,
              decidedByName: null,
              executionLogs: [],
              pendingChange: null
            });
          }
          addAudit('就地补证并续办评估', `${getUnit(risk.unitId)?.name} · ${getProcess(risk.processId)?.name}`, `${risk.title} 补齐实测值「${val}」，续办定级为二级·较大风险。`);
          recordAssessmentRun(risk.unitId, risk.processId, [risk.id], `${risk.title} 补齐本班实测后续办定级。`);
          toast('实测补证已提交，受影响项已续办定级为「二级 · 较大风险」');
        }
        render();
        break;
      }
      case 'reassess-on-observation': {
        const risk = getRisk(el.dataset.riskId);
        if (!risk || !risk.assessment.newObservation) return;
        const obs = risk.assessment.newObservation;
        risk.assessment.previousAssessment = {
          level: risk.assessment.level,
          levelText: risk.assessment.levelText,
          score: risk.assessment.score,
          assessedAt: risk.assessment.assessedAt
        };
        risk.assessment.level = 1;
        risk.assessment.levelText = '一级 · 重大风险';
        risk.assessment.score = 89;
        risk.assessment.assessedAt = nowTimeStr();
        risk.assessment.runId = `ASSESS-${Date.now().toString().slice(-6)}`;
        risk.assessment.indicators = [
          { id: 'IND-03-1', name: '地层渗透系数与承压水压', value: 'K=18.5 m/d，水压 0.28MPa', source: '详勘报告 5.1.3 节', status: 'ok', score: 24 },
          { id: 'IND-03-2', name: '地表沉降实测状态（今日新事实）', value: 'JC-14 累计 -28.6mm（超报警值），速率 -6.4mm/d', source: '12月8日 09:30 监测快报', status: 'ok', score: 35 },
          { id: 'IND-03-3', name: '盾尾渗漏状态（今日新事实）', value: '418 环盾尾股状渗水 12 L/min', source: '12月8日 09:30 监测快报', status: 'ok', score: 30 }
        ];
        obs.isAcknowledgedByNewAssessment = true;
        addAudit('基于今日监测发起独立新评估', `${getUnit(risk.unitId)?.name} · ${getProcess(risk.processId)?.name}`, `${risk.title} 按今日事实独立定级为一级·重大风险（保留昨日三级结论供对照）。`);
        recordAssessmentRun(risk.unitId, risk.processId, [risk.id], `${risk.title} 按今日监测事实独立重评，保留上次结论对照。`);
        toast('已按今日事实完成独立新评估：定级为「一级 · 重大风险」（保留昨日结论对照）');
        render();
        break;
      }
      case 'open-treatment-form': {
        const risk = getRisk(el.dataset.riskId);
        const tr = getTreatmentByRisk(risk.id);
        const isDirect = el.dataset.mode === 'direct';
        openDialog({
          title: isDirect ? `直接采用处置方案（T4）：${risk.title}` : `提出处置方案（T2）：${risk.title}`,
          confirmText: isDirect ? '直接采用并生效' : '提交给项目管理员决定',
          bodyHtml: `
            <p style="font-size:var(--text-xs);color:var(--text-2);margin:0 0 10px">
              ${isDirect
                ? '您以项目管理员身份直接采用本方案，一次决定立即生效，待办中不会生成要求本人审批的申请。'
                : '提交后将进入本项目管理员的待决定队列；审批按提交者本人排除自批。'}
            </p>
            <div class="form-field">
              <label for="tr-freq">监测/执行频次 <span style="color:var(--error)">*</span></label>
              <input id="tr-freq" type="text" value="${esc(tr.frequency || '每 2 小时复测一次')}" />
            </div>
            <div class="form-field">
              <label for="tr-measures">具体处置措施 <span style="color:var(--error)">*</span></label>
              <textarea id="tr-measures" rows="3">${esc(tr.measures || tr.suggestedMeasures)}</textarea>
            </div>
            <div class="form-field">
              <label for="tr-criteria">既定完成条件 <span style="color:var(--error)">*</span></label>
              <textarea id="tr-criteria" rows="2">${esc(tr.completionCriteria || tr.suggestedCriteria)}</textarea>
            </div>
          `,
          onConfirm(dlg) {
            const freq = dlg.querySelector('#tr-freq').value.trim();
            const measures = dlg.querySelector('#tr-measures').value.trim();
            const criteria = dlg.querySelector('#tr-criteria').value.trim();
            if (!freq || !measures || !criteria) return '请完整填写频次、具体处置措施和完成条件';
            const u = getUser();
            tr.frequency = freq;
            tr.measures = measures;
            tr.completionCriteria = criteria;
            if (isDirect) {
              tr.status = 'active';
              tr.decidedById = u.id;
              tr.decidedByName = u.name;
              tr.decidedAt = nowTimeStr();
              tr.decisionNote = '项目管理员直接采用并生效。';
              addAudit('管理员直接采用处置方案', `${getUnit(risk.unitId)?.name} · ${risk.title}`, `${u.name}直接采用生效（${freq}），未生成本人待批项。`, '直接决定（无审批申请）');
              toast('方案已直接采用并生效，未生成本人待批项');
            } else {
              tr.status = 'pending_approval';
              tr.submittedById = u.id;
              tr.submittedByName = u.name;
              tr.submittedAt = nowTimeStr();
              tr.decisionNote = null;
              addAudit('提交处置方案待决定', `${getUnit(risk.unitId)?.name} · ${risk.title}`, `${u.name}提交方案（${freq}），等待本项目管理员决定。`, `已排除提交者 ${u.id} 自批`);
              toast('处置方案已提交，请切换项目管理员（陈工或周工）决定');
            }
            return null;
          }
        });
        break;
      }
      case 'decide-initial': {
        const risk = getRisk(el.dataset.riskId);
        const tr = getTreatmentByRisk(risk.id);
        const dec = el.dataset.decision;
        const u = getUser();
        const check = canDecideApproval(tr.submittedById, 'project_admin', u);
        if (!check.ok) {
          toast(check.reason);
          return;
        }
        if (dec === 'approve') {
          tr.status = 'active';
          tr.decidedById = u.id;
          tr.decidedByName = u.name;
          tr.decidedAt = nowTimeStr();
          tr.decisionNote = '同意采用该处置方案。';
          addAudit('采用处置方案', `${getUnit(risk.unitId)?.name} · ${risk.title}`, `${u.name}采用${tr.submittedByName}提交的方案。`, `提交者 ${tr.submittedById} ≠ 决定者 ${u.id}（校验通过）`);
          toast('已采用该处置方案，现已生效执行');
          render();
        } else {
          openDialog({
            title: dec === 'adjust' ? `调整后采用：${risk.title}` : `退回方案并说明需修改处：${risk.title}`,
            confirmText: dec === 'adjust' ? '保存调整并生效' : '确认退回',
            bodyHtml: `
              ${dec === 'adjust' ? `
                <div class="form-field">
                  <label for="dec-measures">调整后的措施</label>
                  <textarea id="dec-measures" rows="3">${esc(tr.measures)}</textarea>
                </div>
              ` : ''}
              <div class="form-field">
                <label for="dec-note">${dec === 'adjust' ? '调整说明' : '退回原因与修改要求'} <span style="color:var(--error)">*</span></label>
                <textarea id="dec-note" rows="2">${dec === 'adjust' ? '补充双液浆补注压力控制上限 0.30MPa 后采用。' : '请补充极端沉降超警时的停机保压触发阈值。'}</textarea>
              </div>
            `,
            onConfirm(dlg) {
              const note = dlg.querySelector('#dec-note').value.trim();
              if (!note) return '请填写说明';
              if (dec === 'adjust') {
                tr.measures = dlg.querySelector('#dec-measures').value.trim() || tr.measures;
                tr.status = 'active';
              } else {
                tr.status = 'returned';
              }
              tr.decidedById = u.id;
              tr.decidedByName = u.name;
              tr.decidedAt = nowTimeStr();
              tr.decisionNote = note;
              addAudit(dec === 'adjust' ? '调整后采用处置方案' : '退回处置方案', `${getUnit(risk.unitId)?.name} · ${risk.title}`, note, `提交者 ${tr.submittedById} ≠ 决定者 ${u.id}（校验通过）`);
              toast(dec === 'adjust' ? '已调整并生效执行' : '已退回给提交人修订');
              return null;
            }
          });
        }
        break;
      }
      case 'open-execution-log': {
        const risk = getRisk(el.dataset.riskId);
        const tr = getTreatmentByRisk(risk.id);
        openDialog({
          title: `登记执行、漏测或现场反馈（T5）：${risk.title}`,
          confirmText: '保存记录',
          bodyHtml: `
            <p style="font-size:var(--text-xs);color:var(--text-2);margin:0 0 10px">
              操作员可直接登记现场实际执行与漏测/偏差事实，无需审批；记录偏差后原已批准措施继续有效。
            </p>
            <div class="form-field">
              <label for="log-type">记录类别</label>
              <select id="log-type">
                <option value="deviation">漏测 / 执行偏差登记</option>
                <option value="execution">正常执行与复测反馈</option>
              </select>
            </div>
            <div class="form-field">
              <label for="log-content">现场事实说明 <span style="color:var(--error)">*</span></label>
              <textarea id="log-content" rows="3">【漏测登记】本班因铁路天窗点调度延迟漏测一次，已于 15:10 完成补测，数据未超限；原既定频次继续执行。</textarea>
            </div>
          `,
          onConfirm(dlg) {
            const type = dlg.querySelector('#log-type').value;
            const content = dlg.querySelector('#log-content').value.trim();
            if (!content) return '请填写现场事实说明';
            tr.executionLogs.unshift({
              id: `LOG-${Date.now().toString().slice(-4)}`,
              type,
              actorName: getUser().name,
              time: nowTimeStr(),
              content
            });
            addAudit(type === 'deviation' ? '登记现场漏测/偏差' : '登记措施执行反馈', `${getUnit(risk.unitId)?.name} · ${risk.title}`, content);
            toast('现场反馈已登记，原方案继续有效');
            return null;
          }
        });
        break;
      }
      case 'open-change-request': {
        const risk = getRisk(el.dataset.riskId);
        const tr = getTreatmentByRisk(risk.id);
        const admin = isProjectAdmin();
        openDialog({
          title: admin ? `直接调整后续处置要求：${risk.title}` : `提议变更后续处置要求（T6）：${risk.title}`,
          confirmText: admin ? '直接生效' : '提交变更申请',
          bodyHtml: `
            <p style="font-size:var(--text-xs);color:var(--text-2);margin:0 0 10px">
              ${admin
                ? '您为项目管理员，调整后将直接生效。'
                : '降低后续观测频次、更换措施或调整完成条件属于实质性变更，须由另一位项目管理员决定；等待期间原方案继续有效。'}
            </p>
            <div class="form-field">
              <label for="chg-freq">拟调整后的频次 <span style="color:var(--error)">*</span></label>
              <input id="chg-freq" type="text" value="每 4 小时复测一次" />
            </div>
            <div class="form-field">
              <label for="chg-measures">拟调整后的措施</label>
              <textarea id="chg-measures" rows="2">${esc(tr.measures)}</textarea>
            </div>
            <div class="form-field">
              <label for="chg-reason">变更依据说明 <span style="color:var(--error)">*</span></label>
              <textarea id="chg-reason" rows="2">近 48 小时连续复测沉降速率稳定在 0.8mm/d 以内，建议降低人工观测频次以减少夜间天窗干扰。</textarea>
            </div>
          `,
          onConfirm(dlg) {
            const freq = dlg.querySelector('#chg-freq').value.trim();
            const measures = dlg.querySelector('#chg-measures').value.trim();
            const reason = dlg.querySelector('#chg-reason').value.trim();
            if (!freq || !reason) return '请填写拟调整频次与变更依据';
            const u = getUser();
            if (admin) {
              tr.frequency = freq;
              tr.measures = measures || tr.measures;
              tr.decidedById = u.id;
              tr.decidedByName = u.name;
              tr.decidedAt = nowTimeStr();
              tr.decisionNote = `管理员直接调整：${reason}`;
              addAudit('管理员直接调整处置方案', `${getUnit(risk.unitId)?.name} · ${risk.title}`, `频次调整为 ${freq}（${reason}）`, '直接决定（无审批申请）');
              toast('处置方案后续要求已直接调整生效');
            } else {
              tr.pendingChange = {
                id: `CHG-${Date.now().toString().slice(-4)}`,
                submittedById: u.id,
                submittedByName: u.name,
                submittedAt: nowTimeStr(),
                proposedFrequency: freq,
                proposedMeasures: measures || tr.measures,
                proposedCriteria: tr.completionCriteria,
                reason,
                status: 'pending'
              };
              addAudit('提议处置方案变更', `${getUnit(risk.unitId)?.name} · ${risk.title}`, `${u.name}申请调整为「${freq}」，等待另一位管理员决定。`, `已排除提交者 ${u.id} 自批`);
              toast('变更申请已提交；获决定前原方案继续有效');
            }
            return null;
          }
        });
        break;
      }
      case 'decide-change': {
        const risk = getRisk(el.dataset.riskId);
        const tr = getTreatmentByRisk(risk.id);
        const dec = el.dataset.decision;
        const u = getUser();
        if (!tr || !tr.pendingChange) return;
        const check = canDecideApproval(tr.pendingChange.submittedById, 'project_admin', u);
        if (!check.ok) {
          toast(check.reason);
          return;
        }
        const ch = tr.pendingChange;
        if (dec === 'approve' || dec === 'adjust') {
          tr.frequency = ch.proposedFrequency;
          tr.measures = ch.proposedMeasures;
          tr.decidedById = u.id;
          tr.decidedByName = u.name;
          tr.decidedAt = nowTimeStr();
          tr.decisionNote = dec === 'adjust' ? `调整后采用变更（${ch.proposedFrequency}，保留异常时立即恢复加密观测条款）。` : `同意采用变更：${ch.proposedFrequency}。`;
          tr.pendingChange = null;
          addAudit('决定采用处置变更', `${getUnit(risk.unitId)?.name} · ${risk.title}`, `${u.name}批准${ch.submittedByName}的变更申请。`, `提交者 ${ch.submittedById} ≠ 决定者 ${u.id}（校验通过）`);
          toast('已采用变更申请，新要求立即生效');
        } else {
          tr.decisionNote = `已退回变更申请（${u.name}）：当前监测窗口仍敏感，请继续按原频次执行。`;
          tr.pendingChange = null;
          addAudit('退回处置变更申请', `${getUnit(risk.unitId)?.name} · ${risk.title}`, `${u.name}退回${ch.submittedByName}的变更申请，维持原方案。`, `提交者 ${ch.submittedById} ≠ 决定者 ${u.id}（校验通过）`);
          toast('已退回变更申请，原方案继续有效');
        }
        render();
        break;
      }
      case 'complete-treatment': {
        const risk = getRisk(el.dataset.riskId);
        const tr = getTreatmentByRisk(risk.id);
        if (!tr) return;
        tr.status = 'completed';
        tr.completedAt = nowTimeStr();
        tr.completedByName = getUser().name;
        tr.pendingChange = null;
        addAudit('登记本轮措施完成', `${getUnit(risk.unitId)?.name} · ${risk.title}`, `${getUser().name}确认满足既定完成条件并登记完成；最近风险等级仍独立展示。`);
        toast('已登记本轮措施完成（措施状态与风险等级保持分列展示）');
        render();
        break;
      }
      case 'toggle-matrix-cell': {
        if (!isProjectAdmin()) return;
        const unitId = el.dataset.unitId;
        const processId = el.dataset.processId;
        const entry = ensureMatrixEntry(unitId, processId);
        entry.matched = !entry.matched;
        state.ui.scopeCellUnitId = unitId;
        state.ui.scopeCellProcessId = processId;
        addAudit('调整单元与工序匹配', `${getUnit(unitId)?.name} · ${getProcess(processId)?.name}`, entry.matched ? '启用匹配关系' : '取消匹配关系');
        toast(`已${entry.matched ? '启用' : '取消'}「${getUnit(unitId)?.name} × ${getProcess(processId)?.name}」关联`);
        render();
        break;
      }
      case 'select-scope-cell': {
        state.ui.scopeCellUnitId = el.dataset.unitId;
        state.ui.scopeCellProcessId = el.dataset.processId;
        render();
        break;
      }
      case 'adopt-standard': {
        if (!isProjectAdmin()) return;
        const project = getProject();
        const docId = el.dataset.docId;
        const i = project.adoptedStandardDocIds.indexOf(docId);
        if (i >= 0) project.adoptedStandardDocIds.splice(i, 1);
        else project.adoptedStandardDocIds.push(docId);
        addAudit(i >= 0 ? '取消采用规范' : '采用适用规范', getDoc(docId)?.title || docId, `本项目当前采用 ${project.adoptedStandardDocIds.length} 部规范`);
        toast(i >= 0 ? '已取消采用该规范' : '已采用该规范，作用于全部单元与工序');
        render();
        break;
      }
      case 'adopt-method': {
        if (!isProjectAdmin()) return;
        getProject().adoptedMethodId = state.assessmentMethod.id;
        addAudit('应用统一评估方法', state.assessmentMethod.name, `${state.assessmentMethod.id} ${state.assessmentMethod.version}`);
        toast(`已对本项目应用「${state.assessmentMethod.name}」`);
        render();
        break;
      }
      case 'agent-suggest-units':
      case 'agent-suggest-processes': {
        if (!isProjectAdmin()) return;
        const isUnits = action === 'agent-suggest-units';
        const cands = isUnits
          ? [
              { name: '联络通道加固段', mileage: 'DK12+880 ~ DK12+940', note: '详勘报告第 4.2.1 节：联络通道所处地层与富水砂层段连续，埋深 16m' },
              { name: '接收井端头段', mileage: 'DK12+940 ~ DK13+020', note: '详勘报告第 4.2.1 节：接收井端头地层加固区，临近既有市政管线' }
            ]
          : [
              { name: '联络通道冻结开挖', phase: '附属结构', note: '富水砂层段盾构施工与注浆控制方案第 2.6 节' },
              { name: '二次补浆', phase: '壁后填充', note: '富水砂层段盾构施工与注浆控制方案第 2.6 节' }
            ];
        openDialog({
          title: isUnits ? '助手从工程资料提取的单元候选（P2）' : '助手从工程资料提取的工序候选（P3）',
          confirmText: '采纳所选',
          bodyHtml: `
            <div class="notice-bar">
              <div>候选项来自本项目已接入的工程资料原文；采纳后仍可在下方列表中编辑或删除。</div>
            </div>
            <div class="od-stack" style="--od-gap:6px;margin-top:8px">
              ${cands.map((c, i) => `
                <label class="check-row">
                  <input type="checkbox" class="agent-cand" data-idx="${i}" checked />
                  <span>
                    <strong>${esc(c.name)}</strong>
                    <span class="mono" style="margin-left:6px;font-size:var(--text-xs);color:var(--text-2)">${esc(c.mileage || c.phase)}</span>
                    <span class="check-row-sub">依据：${esc(c.note)}</span>
                  </span>
                </label>
              `).join('')}
            </div>
          `,
          onConfirm(dlg) {
            const picked = [...dlg.querySelectorAll('.agent-cand:checked')].map((c) => cands[Number(c.dataset.idx)]);
            if (picked.length === 0) return '请至少勾选一项候选';
            const u = getUser();
            if (isUnits) {
              picked.forEach((c) => {
                state.units.push({ id: nextId(state.units, 'U'), projectId: state.ui.selectedProjectId, name: c.name, mileage: c.mileage, description: c.note, updatedBy: u.name, updatedAt: nowTimeStr() });
              });
            } else {
              picked.forEach((c) => {
                state.processes.push({ id: nextId(state.processes, 'PR'), name: c.name, phase: c.phase, note: c.note });
              });
            }
            addAudit(isUnits ? '采纳助手提取的单元候选' : '采纳助手提取的工序候选', picked.map((c) => c.name).join('、'), `共 ${picked.length} 项`);
            toast(`已采纳 ${picked.length} 项${isUnits ? '评估单元' : '工序'}候选，请继续在关联画布中匹配`);
            return null;
          }
        });
        break;
      }
      case 'open-add-unit':
      case 'open-edit-unit': {
        if (!isProjectAdmin()) return;
        const editing = action === 'open-edit-unit' ? getUnit(el.dataset.unitId) : null;
        openDialog({
          title: editing ? `编辑评估单元：${editing.name}` : '用文字划分新的评估单元（P2）',
          confirmText: editing ? '保存修改' : '保存评估单元',
          bodyHtml: `
            <div class="form-field">
              <label for="u-name">单元名称 <span style="color:var(--error)">*</span></label>
              <input id="u-name" type="text" placeholder="例如：接收井端头加固段" value="${esc(editing?.name || '')}" />
            </div>
            <div class="form-field">
              <label for="u-mile">里程/空间范围 <span style="color:var(--error)">*</span></label>
              <input id="u-mile" type="text" placeholder="例如：DK12+880 ~ DK12+960" value="${esc(editing?.mileage || '')}" />
            </div>
            <div class="form-field">
              <label for="u-desc">工程空间与地质描述 <span style="color:var(--error)">*</span></label>
              <textarea id="u-desc" rows="3" placeholder="用文字清晰描述该评估单元的边界、埋深、地层与周边环境">${esc(editing?.description || '')}</textarea>
            </div>
          `,
          onConfirm(dlg) {
            const name = dlg.querySelector('#u-name').value.trim();
            const mileage = dlg.querySelector('#u-mile').value.trim();
            const description = dlg.querySelector('#u-desc').value.trim();
            if (!name || !mileage || !description) return '请完整填写单元名称、空间范围与描述';
            if (editing) {
              Object.assign(editing, { name, mileage, description, updatedBy: getUser().name, updatedAt: nowTimeStr() });
              addAudit('编辑评估单元', name, `${mileage} · ${description}`);
              toast(`已保存评估单元「${name}」`);
              return null;
            }
            const id = nextId(state.units, 'U');
            state.units.push({ id, projectId: state.ui.selectedProjectId, name, mileage, description, updatedBy: getUser().name, updatedAt: nowTimeStr() });
            state.ui.scopeCellUnitId = id;
            addAudit('新增评估单元', name, `${mileage} · ${description}`);
            toast(`已新增评估单元「${name}」，请在关联画布中与工序建立关联`);
            return null;
          }
        });
        break;
      }
      case 'delete-unit': {
        if (!isProjectAdmin()) return;
        const unitId = el.dataset.unitId;
        if (state.risks.some((r) => r.unitId === unitId)) {
          toast('该单元下已有识别结果，不能删除；请先在风险清单中处理');
          return;
        }
        const unitName = getUnit(unitId)?.name || unitId;
        state.units = state.units.filter((u) => u.id !== unitId);
        Object.keys(state.matrix).forEach((k) => { if (k.startsWith(`${unitId}::`)) delete state.matrix[k]; });
        if (state.ui.selectedUnitId === unitId) state.ui.selectedUnitId = state.units[0].id;
        if (state.ui.scopeCellUnitId === unitId) state.ui.scopeCellUnitId = state.units[0].id;
        addAudit('删除评估单元', unitName, '已同时移除其单元×工序关联');
        toast('已删除该评估单元及其关联');
        render();
        break;
      }
      case 'open-add-process':
      case 'open-edit-process': {
        if (!isProjectAdmin()) return;
        const editing = action === 'open-edit-process' ? getProcess(el.dataset.processId) : null;
        openDialog({
          title: editing ? `编辑工序：${editing.name}` : '新增项目工序（P3）',
          confirmText: editing ? '保存修改' : '保存工序',
          bodyHtml: `
            <div class="form-field">
              <label for="pr-name">工序名称 <span style="color:var(--error)">*</span></label>
              <input id="pr-name" type="text" placeholder="例如：联络通道冻结开挖" value="${esc(editing?.name || '')}" />
            </div>
            <div class="form-field">
              <label for="pr-phase">所属施工阶段</label>
              <input id="pr-phase" type="text" value="${esc(editing?.phase || '附属结构')}" />
            </div>
            <div class="form-field">
              <label for="pr-note">作业内容说明</label>
              <textarea id="pr-note" rows="2" placeholder="简述该工序的作业内容与控制重点">${esc(editing?.note || '')}</textarea>
            </div>
          `,
          onConfirm(dlg) {
            const name = dlg.querySelector('#pr-name').value.trim();
            const phase = dlg.querySelector('#pr-phase').value.trim() || '专项施工';
            const note = dlg.querySelector('#pr-note').value.trim();
            if (!name) return '请输入工序名称';
            if (editing) {
              Object.assign(editing, { name, phase, note });
              addAudit('编辑项目工序', name, `${phase} · ${note}`);
              toast(`已保存工序「${name}」`);
              return null;
            }
            const id = nextId(state.processes, 'PR');
            state.processes.push({ id, name, phase, note });
            state.ui.scopeCellProcessId = id;
            addAudit('新增项目工序', name, `${phase} · ${note}`);
            toast(`已新增工序「${name}」，可在关联画布中勾选关联`);
            return null;
          }
        });
        break;
      }
      case 'delete-process': {
        if (!isProjectAdmin()) return;
        const processId = el.dataset.processId;
        if (state.risks.some((r) => r.processId === processId)) {
          toast('该工序下已有识别结果，不能删除；请先在风险清单中处理');
          return;
        }
        const processName = getProcess(processId)?.name || processId;
        state.processes = state.processes.filter((p) => p.id !== processId);
        Object.keys(state.matrix).forEach((k) => { if (k.endsWith(`::${processId}`)) delete state.matrix[k]; });
        if (state.ui.selectedProcessId === processId) state.ui.selectedProcessId = state.processes[0].id;
        if (state.ui.scopeCellProcessId === processId) state.ui.scopeCellProcessId = state.processes[0].id;
        addAudit('删除项目工序', processName, '已同时移除其单元×工序关联');
        toast('已删除该工序及其关联');
        render();
        break;
      }
      case 'decide-governance': {
        const req = state.governanceRequests.find((g) => g.id === el.dataset.reqId);
        const dec = el.dataset.decision;
        const u = getUser();
        if (!req) return;
        const check = canDecideApproval(req.submittedById, req.requiredApproverRole, u);
        if (!check.ok) {
          toast(check.reason);
          return;
        }
        req.status = dec === 'approve' ? 'approved' : 'returned';
        req.decidedByName = u.name;
        req.decidedAt = nowTimeStr();
        req.decisionNote = dec === 'approve' ? '审核通过并发布生效。' : '请补充适用边界说明后重新提交。';
        if (req.kind === 'public_mechanism' && dec === 'approve') {
          const m = getMechanism(req.targetId);
          if (m) {
            m.scope = 'public';
            m.publicSubmissionStatus = 'approved';
          }
        }
        addAudit(dec === 'approve' ? '批准治理申请' : '退回治理申请', req.title, req.decisionNote, `提交者 ${req.submittedById} ≠ 决定者 ${u.id}（校验通过）`);
        toast(dec === 'approve' ? '已批准并发布生效' : '已退回修改');
        render();
        break;
      }
      case 'submit-mechanism-public': {
        const m = getMechanism(el.dataset.mechId);
        const u = getUser();
        if (!m) return;
        m.publicSubmissionStatus = 'pending';
        state.governanceRequests.unshift({
          id: `LIB-${Date.now().toString().slice(-3)}`,
          kind: 'public_mechanism',
          title: `提请将项目机理「${m.name}」收入公共库`,
          targetId: m.id,
          submittedById: u.id,
          submittedByName: u.name,
          submittedAt: nowTimeStr(),
          requiredApproverRole: 'super_admin',
          requiredApproverLabel: '最高管理员（非提交者本人）',
          summary: '提请推广至全集团公共机理库，审阅期间本项目可继续正常使用。',
          status: 'pending'
        });
        toast('已提请收入公共库，等待最高管理员审阅');
        render();
        break;
      }
      case 'open-upload-doc':
      case 'open-upload-public-doc': {
        const isPub = action === 'open-upload-public-doc';
        openDialog({
          title: isPub ? '上传公共资料（K1）' : '提交工程资料或现场监测数据（P1）',
          confirmText: '接入资料',
          bodyHtml: `
            <div class="form-field">
              <label for="doc-title">资料名称 <span style="color:var(--error)">*</span></label>
              <input id="doc-title" type="text" placeholder="${isPub ? '例如：城市轨道交通盾构施工安全技术规程' : '例如：下穿铁路段 12 月 8 日午班监测表'}" />
            </div>
            <div class="form-field">
              <label for="doc-cat">资料类别</label>
              <select id="doc-cat">
                <option value="${isPub ? '行业规范（公共资料）' : '现场监测数据'}">${isPub ? '行业规范（公共资料）' : '现场监测数据'}</option>
                <option value="专项施工方案">专项施工方案</option>
                <option value="工程勘察资料">工程勘察资料</option>
              </select>
            </div>
            <div class="form-field">
              <label for="doc-excerpt">核心内容摘录（供识别与评估引用） <span style="color:var(--error)">*</span></label>
              <textarea id="doc-excerpt" rows="3" placeholder="输入关键参数、监测数值或条文原文"></textarea>
            </div>
          `,
          onConfirm(dlg) {
            const title = dlg.querySelector('#doc-title').value.trim();
            const category = dlg.querySelector('#doc-cat').value;
            const text = dlg.querySelector('#doc-excerpt').value.trim();
            if (!title || !text) return '请填写资料名称与关键摘录';
            const id = `DOC-${state.documents.length + 1}`;
            state.documents.unshift({
              id,
              scope: isPub ? 'public' : 'project',
              title,
              category,
              unitIds: [state.ui.selectedUnitId],
              processIds: [state.ui.selectedProcessId],
              uploadedBy: getUser().name,
              uploadedAt: nowTimeStr(),
              status: 'ready',
              excerpts: [{ id: `EX-${Date.now().toString().slice(-3)}`, clause: '新增接入摘录', text }]
            });
            addAudit(isPub ? '上传公共资料' : '提交工程资料', title, `类别：${category}`);
            toast(`已接入资料「${title}」`);
            return null;
          }
        });
        break;
      }
      case 'open-add-mechanism': {
        openDialog({
          title: '编制项目补充风险机理（P5）',
          confirmText: '保存并用于本项目',
          bodyHtml: `
            <div class="form-field">
              <label for="m-name">机理名称 <span style="color:var(--error)">*</span></label>
              <input id="m-name" type="text" placeholder="例如：富水砂层带压开仓气压失稳机理" />
            </div>
            <div class="form-field">
              <label for="m-cond">适用条件 <span style="color:var(--error)">*</span></label>
              <textarea id="m-cond" rows="2" placeholder="说明在什么地质与施工条件下会触发"></textarea>
            </div>
            <div class="form-field">
              <label for="m-cons">风险及成因后果 <span style="color:var(--error)">*</span></label>
              <textarea id="m-cons" rows="2" placeholder="说明发生什么风险以及为什么"></textarea>
            </div>
          `,
          onConfirm(dlg) {
            const name = dlg.querySelector('#m-name').value.trim();
            const condition = dlg.querySelector('#m-cond').value.trim();
            const consequence = dlg.querySelector('#m-cons').value.trim();
            if (!name || !condition || !consequence) return '请完整填写机理名称、适用条件与成因后果';
            state.mechanisms.unshift({
              id: `M-PRJ-0${state.mechanisms.length + 1}`,
              scope: 'project',
              name,
              condition,
              consequence,
              status: 'adopted',
              version: 'prj-v1.0',
              author: `${getUser().name}（Agent 辅助编制）`,
              authorId: getUser().id,
              adoptedAt: nowTimeStr(),
              publicSubmissionStatus: null
            });
            toast(`已编制项目补充机理「${name}」，可直接用于本项目`);
            return null;
          }
        });
        break;
      }
      case 'open-draft-rule': {
        openDialog({
          title: '草拟项目规则修订（K5 · 待管理员决定）',
          confirmText: '提交给项目管理员',
          bodyHtml: `
            <div class="notice-bar" style="margin-bottom:10px">
              <span class="tag tag-tbd">待定：操作员可起草的具体规则类别待明确</span>
            </div>
            <div class="form-field">
              <label for="rl-title">修订标题 <span style="color:var(--error)">*</span></label>
              <input id="rl-title" type="text" value="补充富水砂层盾尾渗水人工加密复核频次口径" />
            </div>
            <div class="form-field">
              <label for="rl-desc">修订内容与理由 <span style="color:var(--error)">*</span></label>
              <textarea id="rl-desc" rows="3">当渗水量大于 5 L/min 时，现场复核频次由每 4 小时自动加密为每 1 小时并同步通知项目管理员。</textarea>
            </div>
          `,
          onConfirm(dlg) {
            const title = dlg.querySelector('#rl-title').value.trim();
            const summary = dlg.querySelector('#rl-desc').value.trim();
            if (!title || !summary) return '请填写标题与修订说明';
            const u = getUser();
            state.governanceRequests.unshift({
              id: `RULE-${Date.now().toString().slice(-3)}`,
              kind: 'project_rule_draft',
              title,
              targetId: 'R-RULE-NEW',
              submittedById: u.id,
              submittedByName: u.name,
              submittedAt: nowTimeStr(),
              requiredApproverRole: 'project_admin',
              requiredApproverLabel: '项目管理员（非提交者本人）',
              summary,
              status: 'pending'
            });
            toast('规则修订草稿已提交，等待本项目管理员决定');
            return null;
          }
        });
        break;
      }
      case 'open-grant-member': {
        openDialog({
          title: '授予已有账号本项目角色（A3）',
          confirmText: '确认授予',
          bodyHtml: `
            <div class="form-field">
              <label for="gm-name">已有账号姓名 <span style="color:var(--error)">*</span></label>
              <input id="gm-name" type="text" placeholder="例如：赵工（监测工程师）" />
            </div>
            <div class="form-field">
              <label for="gm-role">授予本项目角色</label>
              <select id="gm-role">
                <option value="operator">评估操作员</option>
                <option value="project_admin">项目管理员</option>
              </select>
            </div>
          `,
          onConfirm(dlg) {
            const name = dlg.querySelector('#gm-name').value.trim();
            const role = dlg.querySelector('#gm-role').value;
            if (!name) return '请输入账号姓名';
            const id = `u-${Date.now().toString().slice(-4)}`;
            state.users.push({
              id,
              name,
              avatar: name.slice(0, 1),
              title: role === 'project_admin' ? '项目管理员' : '现场评估操作员',
              projectRole: role,
              projectRoleLabel: role === 'project_admin' ? '项目管理员' : '评估操作员',
              canCreateProject: role === 'project_admin',
              isSuperAdmin: false,
              permissionsDesc: role === 'project_admin' ? '项目配置、方案决定与治理' : '识别、评估、补证与执行反馈'
            });
            getProject().members.push({ userId: id, role, grantedBy: getUser().id, grantedAt: nowTimeStr() });
            addAudit('授予项目成员角色', getProject().name, `授予 ${name} ${role === 'project_admin' ? '项目管理员' : '评估操作员'} 权限。`);
            toast(`已授予「${name}」本项目权限`);
            return null;
          }
        });
        break;
      }
      case 'open-create-project': {
        openDialog({
          title: '新建工程项目（A2）',
          confirmText: '创建并登记概况',
          bodyHtml: `
            <div class="form-field">
              <label for="prj-name">项目名称 <span style="color:var(--error)">*</span></label>
              <input id="prj-name" type="text" placeholder="例如：东白延长线矿山法区间工程" />
            </div>
            <div class="form-field">
              <label for="prj-sum">工程概况</label>
              <textarea id="prj-sum" rows="2" placeholder="简述线路长度、工法与主要周边环境"></textarea>
            </div>
          `,
          onConfirm(dlg) {
            const name = dlg.querySelector('#prj-name').value.trim();
            if (!name) return '请输入项目名称';
            toast(`已登记新项目「${name}」（当前演示仍停留在广白区间合成案例）`);
            return null;
          }
        });
        break;
      }
      case 'advance-model-queue': {
        advanceModelQueue();
        break;
      }
      case 'return-run-origin': {
        const run = state.agentRuns.find((r) => r.id === el.dataset.runId);
        if (run && run.origin) {
          state.ui.selectedUnitId = run.origin.unitId;
          state.ui.selectedProcessId = run.origin.processId;
          state.ui.activePage = run.origin.page;
          toast(`已返回原业务位置：${getUnit(run.origin.unitId)?.name} · ${getProcess(run.origin.processId)?.name}`);
          render();
        }
        break;
      }
      case 'jump-origin-msg': {
        state.ui.selectedUnitId = el.dataset.unitId;
        state.ui.selectedProcessId = el.dataset.processId;
        state.ui.activePage = el.dataset.page;
        render();
        break;
      }
      case 'quick-ask': {
        handleAssistantPrompt(el.dataset.prompt);
        break;
      }
      case 'send-assistant': {
        const inp = document.getElementById(el.dataset.input || 'assistant-input');
        handleAssistantPrompt(inp ? inp.value : state.ui.assistantInput);
        break;
      }
      case 'set-active-session': {
        if (el.dataset.sessionId) state.ui.activeSessionId = el.dataset.sessionId;
        render();
        break;
      }
      case 'new-chat-session': {
        const id = `CHAT-${Date.now().toString().slice(-4)}`;
        const unit = getUnit();
        const proc = getProcess();
        state.agentRuns.unshift({
          id,
          title: `工程助手 · ${unit.name} ${proc.name}`,
          kind: 'chat',
          status: 'idle',
          occupiesModelSlot: false,
          initiatedByName: getUser().name,
          startedAt: nowTimeStr(),
          stepLabel: '可随时提问或交代工作',
          origin: { page: state.ui.activePage, unitId: unit.id, processId: proc.id, label: `返回「${unit.name} · ${proc.name}」` },
          resultSummary: null,
          messages: [{ kind: 'agent', time: shortClock(), text: `已沿用当前范围「${unit.name} · ${proc.name}」。可以直接提问，或交代需要我做的事。` }],
          tools: []
        });
        state.ui.activeSessionId = id;
        render();
        break;
      }
      case 'confirm-assistant-op': {
        const hit = findSessionMessage(el.dataset.msgId);
        if (hit && hit.msg.confirmAction && !hit.msg.confirmAction.confirmed) {
          hit.msg.confirmAction.confirmed = true;
          hit.run.status = 'completed';
          hit.run.stepLabel = '已按确认指令启动评估';
          state.ui.selectedUnitId = hit.msg.confirmAction.unitId;
          state.ui.selectedProcessId = hit.msg.confirmAction.processId;
          state.ui.activePage = 'assessment';
          addAudit('通过工程助手确认启动评估', `${getUnit(hit.msg.confirmAction.unitId)?.name} · ${getProcess(hit.msg.confirmAction.processId)?.name}`, '经用户明确确认后沿用范围启动评估。');
          toast('已按确认指令沿用范围进入风险评估');
          render();
        }
        break;
      }
      case 'cancel-assistant-op': {
        const hit = findSessionMessage(el.dataset.msgId);
        if (hit && hit.msg.confirmAction) {
          hit.msg.confirmAction = null;
          hit.msg.text += '（已取消启动，未产生业务变更）';
          hit.run.status = 'completed';
          hit.run.stepLabel = '已取消本次启动，未产生业务变更';
          render();
        }
        break;
      }
      default:
        break;
    }
  });

  /* ---------- 下拉框与输入事件 ---------- */
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.action === 'change-unit') {
      state.ui.selectedUnitId = el.value;
      // 自动选该单元第一个已匹配工序，若无则保留 PR1
      const firstMatched = state.processes.find((pr) => getMatrixEntry(el.value, pr.id).matched);
      state.ui.selectedProcessId = firstMatched ? firstMatched.id : 'PR1';
      state.ui.highlightRiskId = null;
      render();
    } else if (el.dataset.action === 'change-process') {
      state.ui.selectedProcessId = el.value;
      state.ui.highlightRiskId = null;
      render();
    } else if (el.dataset.action === 'set-active-session') {
      state.ui.activeSessionId = el.value;
      render();
    } else if (el.dataset.action === 'toggle-cell-mechanism' || el.dataset.action === 'toggle-cell-doc') {
      if (!isProjectAdmin()) return;
      const entry = ensureMatrixEntry(state.ui.scopeCellUnitId, state.ui.scopeCellProcessId);
      const list = el.dataset.action === 'toggle-cell-mechanism' ? entry.mechanismIds : entry.docIds;
      const id = el.dataset.action === 'toggle-cell-mechanism' ? el.dataset.mechId : el.dataset.docId;
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1);
      else list.push(id);
      const label = `${getUnit(state.ui.scopeCellUnitId)?.name} · ${getProcess(state.ui.scopeCellProcessId)?.name}`;
      addAudit(el.dataset.action === 'toggle-cell-mechanism' ? '调整组合适用机理' : '调整组合关联资料', label, `${i >= 0 ? '移除' : '加入'} ${el.dataset.action === 'toggle-cell-mechanism' ? getMechanism(id)?.name : getDoc(id)?.title}`);
      render();
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'assistant-input' || e.target.id === 'assistant-page-input') {
      state.ui.assistantInput = e.target.value;
    } else if (e.target.id === 'cmd-search-input') {
      cmdQuery = e.target.value;
      renderCmdPalette();
      const inp = document.getElementById('cmd-search-input');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(cmdQuery.length, cmdQuery.length);
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCmdPalette();
      return;
    }
    if (e.key === 'Escape') {
      if (state.ui.drawer) {
        state.ui.drawer = null;
        render();
      } else if (state.ui.userMenuOpen) {
        state.ui.userMenuOpen = false;
        render();
      }
    }
    if (e.key === 'Enter' && (e.target.id === 'assistant-input' || e.target.id === 'assistant-page-input')) {
      e.preventDefault();
      handleAssistantPrompt(e.target.value);
    }
  });

  render();
  /* 页面宽度不足时自动折叠左侧导航，回到宽屏后恢复（手动切换过则不再自动干预） */
  const narrowMq = window.matchMedia('(max-width: 1180px)');
  const applyNarrowNav = (narrow) => {
    if (narrow === state.ui.navCompact) return;
    if (narrow) {
      state.ui.navCompact = true;
      state.ui.navAutoCompact = true;
    } else if (state.ui.navAutoCompact) {
      state.ui.navCompact = false;
      state.ui.navAutoCompact = false;
    } else {
      return;
    }
    render();
  };
  applyNarrowNav(narrowMq.matches);
  if (narrowMq.addEventListener) {
    narrowMq.addEventListener('change', (e) => applyNarrowNav(e.matches));
  }
})();
