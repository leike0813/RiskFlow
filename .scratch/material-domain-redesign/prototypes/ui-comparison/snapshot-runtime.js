// 快照只响应本地展示操作，不加载应用脚本或发起业务请求。
document.body.dataset.showChanges = new URLSearchParams(location.search).get('marks') === '1' ? 'true' : 'false';
document.querySelectorAll('[data-snapshot-scroll]').forEach(node => { node.scrollTop = Number(node.dataset.snapshotScroll); });
let revised = false;
let lastView = 'text';
const localNotice = text => {
  let target = document.querySelector('#snapshot-notice');
  if (!target) {
    target = document.createElement('div'); target.id = 'snapshot-notice'; target.setAttribute('role', 'status');
    target.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);max-width:75%;padding:12px 18px;background:var(--card);color:var(--text);border:1px solid var(--blue);border-radius:6px;box-shadow:0 3px 15px #0002;z-index:9999';
    document.body.append(target);
  }
  target.textContent = text;
};
function showRule(view) {
  document.querySelectorAll('[data-proposal-pane]').forEach(node => { node.hidden = node.dataset.proposalPane !== view; });
  document.querySelectorAll('[data-rule-view]').forEach(node => { node.classList.toggle('kme-filter--active', node.dataset.ruleView === view); });
  lastView = view;
}
function feedback() {
  const input = document.querySelector('#proposal-feedback');
  const text = input.value.trim(); if (!text) return;
  const message = document.createElement('section'); message.className = 'ag-card';
  const author = document.createElement('strong'); author.textContent = '你';
  const body = document.createElement('p'); body.textContent = text; message.append(author, body);
  document.querySelector('#proposal-chat-messages').append(message); input.value = '';
  if (!text.includes('单次')) { localNotice('对照稿只演示“单次观测”修订，其余意见仅在本页展示。'); return; }
  revised = true;
  document.querySelector('#proposal-input-basis').textContent = 'X 使用目标对象的一次有效观测，不作时间窗口聚合。依据：用户补充要求，待发布确认。';
  document.querySelector('#proposal-input-basis').classList.remove('proposal-issue');
  document.querySelector('#proposal-issue-count').textContent = '0';
  document.querySelector('#proposal-issues').textContent = '编制缺项已处理；运行时仍需真实观测与证据。';
  document.querySelector('#proposal-diff').textContent = 'r1 → r2：明确 X 按单次有效观测评分。新增用户补充依据；原规范条款保持引用。';
  document.querySelector('.page-header .version-tag').textContent = '草稿 r2';
  document.querySelector('.proposal-chat .ag-muted').textContent = '当前草稿 r2 · 合成对话';
  localNotice('演示草稿已更新，可查看修改差异；没有调用模型。');
}
document.addEventListener('submit', event => { event.preventDefault(); if (event.target.id === 'proposal-feedback-form') feedback(); });
document.addEventListener('click', event => {
  const link = event.target.closest('a'); if (link) event.preventDefault();
  if (document.body.dataset.snapshotMode !== 'proposed') return;
  if (link?.dataset.navigation === 'material-center') { parent.postMessage({ kind: 'riskflow-comparison-screen', screen: 'library' }, '*'); return; }
  const view = event.target.closest('[data-rule-view]'); if (view) { showRule(view.dataset.ruleView); return; }
  const anchor = event.target.closest('[data-rule-anchor]');
  if (anchor) { showRule('text'); document.getElementById(anchor.dataset.ruleAnchor)?.scrollIntoView({ block: 'nearest' }); return; }
  const tab = event.target.closest('[data-proposal-tab]');
  if (tab) {
    const key = tab.dataset.proposalTab;
    if (key === 'rules') { parent.postMessage({ kind: 'riskflow-comparison-screen', screen: 'rules' }, '*'); return; }
    if (key === 'standard' || key === 'reference') {
      const reference = key === 'reference';
      document.querySelector('#proposal-library-heading').textContent = reference ? '公共参考库' : '规范库';
      document.querySelector('#proposal-library-title').textContent = reference ? '合成工程案例' : '合成规范';
      document.querySelector('#proposal-library-kind').textContent = reference ? '参考内容' : '规范原文';
      document.querySelector('#proposal-library-text').hidden = reference;
      document.querySelector('#proposal-library-message').textContent = reference ? '已发布且获授权的公共参考可按需查询，无需工程逐份采用。' : '选择工程后确认采用明确版本；公共原件保留一份。';
      document.querySelector('[data-proposal-action="adopt"]').hidden = reference;
      document.querySelectorAll('[data-library-item]').forEach(node => { const selected = node.dataset.libraryItem === key; node.closest('li').hidden = !selected; node.setAttribute('aria-pressed', String(selected)); node.classList.toggle('dw-file--active', selected); });
    } else {
      document.querySelector('#proposal-context-note').textContent = { adopted: '本工程已采用规范的明确版本在这里查看；采用动作仍从公共资料中心发起。', private: '工程私有参考保留当前工程权限，显式发布后才共享。', monitoring: '监测按工程、测点、指标和时间组织；这里展示入口，接入流程另行设计。', documents: '' }[key] || '';
      if (key !== 'documents') return;
    }
    tab.parentElement.querySelectorAll('.section-tab').forEach(node => node.classList.toggle('section-tab--active', node === tab));
    return;
  }
  const item = event.target.closest('[data-library-item]');
  if (item) { document.querySelector(`[data-proposal-tab="${item.dataset.libraryItem}"]`).click(); return; }
  const button = event.target.closest('[data-proposal-action]'); if (!button) return; event.preventDefault();
  switch (button.dataset.proposalAction) {
    case 'open-rules': parent.postMessage({ kind: 'riskflow-comparison-screen', screen: 'rules' }, '*'); break;
    case 'explain-import': localNotice('保留现有导入交互；对照稿不上传文件。'); break;
    case 'adopt': localNotice('拟议操作：选择工程并确认采用“合成规范 v1”；此处未登记真实采用关系。'); break;
    case 'source': showRule('source'); break;
    case 'return-rule': showRule('text'); break;
    case 'fill-feedback': document.querySelector('#proposal-feedback').value = 'X 按单次有效观测评分，不取日最大值。'; document.querySelector('#proposal-feedback').focus(); break;
    case 'feedback': feedback(); break;
    case 'review-release': localNotice(revised ? '拟议确认：草稿 r2 · 工序 P 指标评分 · 未决编制问题 0。正式流程须由用户确认，本稿不执行发布。' : '尚有取值口径问题，请先通过助手工作区修订。'); break;
  }
});
