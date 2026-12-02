// 只读捕获现有 UI；拟议调整仅写入规划目录的离线快照。
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { chromium } = createRequire(path.join(process.cwd(), 'package.json'))('@playwright/test');

const output = __dirname;
const origin = 'https://localhost:19744';
const project = 'project-470879dcf959';
const acceptanceRoot = '/home/joshua/.local/state/riskflow/acceptance/cw-v2-ui-round2-20261104-cDXTdK';
const screenRoutes = {
  documents: '/projects/documents',
  library: '/knowledge/standards',
  rules: '/knowledge/rules',
};

async function snapshot(page) {
  return page.evaluate(() => {
    const clone = document.documentElement.cloneNode(true);
    const sourceNodes = document.documentElement.querySelectorAll('*');
    const copiedNodes = clone.querySelectorAll('*');
    sourceNodes.forEach((node, index) => {
      if (node.scrollTop) copiedNodes[index].dataset.snapshotScroll = String(node.scrollTop);
      if (node instanceof HTMLInputElement && node.type !== 'password') copiedNodes[index].setAttribute('value', node.value);
    });
    clone.querySelectorAll('script, link, style, base, meta[http-equiv], input[type="password"]').forEach(node => node.remove());
    clone.querySelectorAll('*').forEach(node => {
      for (const attribute of [...node.attributes]) if (attribute.name.startsWith('on')) node.removeAttribute(attribute.name);
      if (node.hasAttribute('href')) node.setAttribute('href', '#');
      node.removeAttribute('action');
    });
    const css = [...document.styleSheets].map(sheet => [...sheet.cssRules].map(rule => rule.cssText).join('\n')).join('\n');
    const style = document.createElement('style');
    style.textContent = css;
    clone.querySelector('head').append(style);
    return { html: '<!doctype html>\n' + clone.outerHTML, css };
  });
}

async function proposedHtml(page, source, screen, documentCss) {
  return page.evaluate(({ source, screen, documentCss }) => {
    const document = new DOMParser().parseFromString(source, 'text/html');
    const find = selector => document.querySelector(selector);
    const mark = (element, key) => { element.dataset.change = key; return element; };
    const element = (tag, html, className = '') => {
      const node = document.createElement(tag); node.className = className; node.innerHTML = html; return node;
    };
    const ant = 'ant-btn css-jdb7z4 css-var-_r_0_ ant-btn-default ant-btn-color-default ant-btn-variant-outlined';
    const button = (text, action, primary = false) => `<button type="button" class="${primary ? ant.replace('ant-btn-default ant-btn-color-default ant-btn-variant-outlined', 'ant-btn-primary ant-btn-color-primary ant-btn-variant-solid') : ant}" data-proposal-action="${action}"><span>${text}</span></button>`;
    const tabs = (values, active) => `<nav class="section-tabs proposal-tabs">${values.map(([key, label]) => `<button type="button" class="section-tab ${key === active ? 'section-tab--active' : ''}" data-proposal-tab="${key}">${label}</button>`).join('')}</nav>`;
    const extraCss = document.createElement('style');
    extraCss.textContent = documentCss + `
      [data-show-changes="true"] [data-change]{outline:2px solid var(--blue);outline-offset:-2px}
      .proposal-tabs{margin:0;flex-shrink:0}.proposal-tabs button{background:transparent;border:0;cursor:pointer;font:inherit}
      .proposal-tabs button.section-tab--active{color:var(--blue);box-shadow:inset 0 -2px var(--blue)}
      .proposal-note{padding:8px 16px;font-size:var(--text-sm);color:var(--text-2);border-bottom:1px solid var(--border)}
      .proposal-note:empty{display:none}.proposal-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .proposal-library{height:calc(100dvh - var(--topbar-height) - 170px);min-height:420px}
      .proposal-rules{height:calc(100dvh - var(--topbar-height) - 205px);min-height:460px}
      .proposal-rules .dw-library{width:220px}.proposal-rule-text{padding:20px 24px;overflow:auto;line-height:1.8}
      .proposal-rule-text h2{font-size:var(--text-xl);line-height:1.5;margin:0 0 20px}
      .proposal-rule-text h3{font-size:var(--text-lg);margin:20px 0 8px}.proposal-rule-text p{margin:8px 0 12px}
      .proposal-rule-text .kme-filter-row{margin-bottom:12px}.proposal-rule-text table{width:100%;border-collapse:collapse}
      .proposal-rule-text td,.proposal-rule-text th{padding:10px;text-align:left;border-bottom:1px solid var(--border)}
      .proposal-outline{display:flex;flex-direction:column;gap:6px;padding:16px 0}
      .proposal-outline button{background:none;border:0;font:inherit;text-align:left;color:var(--text-2);padding:8px;cursor:pointer}
      .proposal-outline button:hover{background:var(--blue-soft);color:var(--blue)}
      .proposal-chat{padding:12px}.proposal-chat textarea{width:100%;min-height:100px;resize:vertical;padding:10px;border:1px solid var(--border);border-radius:var(--radius-sm);font:inherit;color:var(--text);background:var(--card)}
      .proposal-chat .ag-card{margin-bottom:12px}.proposal-chat p{margin:6px 0;line-height:1.7}
      .proposal-selection{margin-top:12px;font-size:var(--text-sm);color:var(--text-2)}
      .proposal-sample{color:var(--text-2);font-size:var(--text-sm)}
      [data-change="rule-scope"]{padding:4px 8px}
      [data-proposal-pane][hidden]{display:none!important}
      .proposal-library [hidden]{display:none!important}
      .proposal-issue{border-left:3px solid var(--review);padding:10px 14px;background:var(--review-soft)}
      button:focus-visible,textarea:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
      @media(max-width:1050px){.proposal-rules .dw-library{width:170px}}
    `;
    find('head').append(extraCss);
    const list = find('#app-nav-list');
    const libraryItem = list.lastElementChild.cloneNode(true);
    const libraryLink = libraryItem.querySelector('a');
    libraryLink.setAttribute('href', '#');
    libraryLink.dataset.navigation = 'material-center';
    libraryLink.setAttribute('aria-label', '资料中心');
    libraryLink.removeAttribute('aria-current');
    libraryLink.querySelector('.app-nav-label').textContent = '资料中心';
    mark(libraryItem, 'navigation');
    list.insertBefore(libraryItem, list.lastElementChild);

    if (screen === 'documents') {
      const workspace = find('.dw-workspace');
      const scope = element('div', tabs([['documents','工程资料'],['adopted','已采用规范'],['private','私有参考'],['monitoring','监测数据'],['rules','规则集']], 'documents'));
      mark(scope, 'project-scope');
      workspace.insertBefore(scope, find('.dw-body'));
      const action = element('span', button('编制工程规则', 'open-rules'));
      mark(action, 'compile-entry');
      find('.dw-toolbar-actions').prepend(action);
      const version = find('.dw-reader-meta > span');
      if (version) { version.textContent = '原件版本 1'; mark(version, 'source-identity'); }
      const history = [...document.querySelectorAll('.dw-reader-actions button')].find(node => node.textContent === '历史版本');
      if (history) { history.textContent = '原件与解析记录'; mark(history, 'source-identity'); }
      const note = element('div', '', 'proposal-note'); note.id = 'proposal-context-note'; workspace.insertBefore(note, find('.dw-body'));
    }

    if (screen === 'library') {
      document.querySelectorAll('.app-nav a[aria-current]').forEach(node => node.removeAttribute('aria-current'));
      libraryLink.setAttribute('aria-current', 'page');
      const menu = find('.app-engineering-menu');
      menu.innerHTML = '<summary>系统资料</summary><div class="context-bar"><span>公共资料不依赖工程选择</span></div>';
      mark(menu, 'system-scope');
      find('.page-title').textContent = '资料中心';
      find('.page-subtitle')?.remove();
      const sectionTabs = find('.page > .section-tabs');
      sectionTabs.outerHTML = `<div data-change="public-library">${tabs([['standard','规范库'],['reference','公共参考库']], 'standard')}</div>`;
      find('.page > .kme-filter-row')?.remove();
      const catalog = find('.page > .card');
      catalog.outerHTML = `<section class="dw-workspace proposal-library" data-change="library-adoption">
        <header class="dw-toolbar"><div class="dw-toolbar-title"><h1 id="proposal-library-heading">规范库</h1></div><div class="dw-toolbar-controls"><span class="dw-muted">已发布 · 合成示例</span></div><div class="dw-toolbar-actions">${button('导入资料','explain-import')}</div></header>
        <div class="dw-body"><aside class="dw-library" aria-label="公共资料目录"><div class="dw-list-tools"><span>1 份资料</span></div><ul class="dw-files">
          <li><button class="dw-file dw-file--active" aria-pressed="true" data-library-item="standard"><span class="dw-file-type">规范</span><span><strong>合成规范</strong><small>v1 · 已发布</small></span><span class="ant-tag">公共</span></button></li>
          <li hidden><button class="dw-file" aria-pressed="false" data-library-item="reference"><span class="dw-file-type">参考</span><span><strong>合成工程案例</strong><small>v1 · 已发布</small></span><span class="ant-tag">公共</span></button></li>
        </ul></aside><main class="dw-reader"><div class="dw-reader-header"><div class="dw-reader-title"><h2 id="proposal-library-title">合成规范</h2><div class="dw-reader-meta"><span>原件 v1</span><span>已发布</span></div></div><div class="dw-reader-actions">${button('采用到工程','adopt',true)}</div></div>
        <div class="dw-reading"><section class="proposal-rule-text"><h2 id="proposal-library-kind">规范原文</h2><p class="proposal-sample">拟议界面合成条目，不是现有库中已发布资料。</p><div id="proposal-library-text"><h3>§A　指标取值与评分</h3><p>合成指标 X：单位 mm，0 ≤ X &lt; 10 得 1 分，X ≥ 10 得 2 分。</p><h3>§B　证据要求</h3><p>定性判断须能定位到对象、时点与核查部位。</p><h3>§C　人工核查</h3><p>开工前核对现场标识与记录的一致性。</p></div><div class="proposal-selection" id="proposal-library-message">选择工程后确认采用明确版本；公共原件保留一份。</div></section></div></main></div></section>`;
    }

    if (screen === 'rules') {
      find('.page-title').textContent = '工程规则集';
      find('.page-subtitle')?.remove();
      const tabs = find('.page > .section-tabs');
      const current = tabs.querySelector('[aria-current="page"]');
      if (current) current.textContent = '工程规则集';
      document.querySelectorAll('.page > .kme-filter-row, .page > .card').forEach(node => node.remove());
      const scope = element('div', '<span class="version-tag">草稿 r1</span><span>工序 P · 指标评分</span>' + button('确认发布', 'review-release', true), 'proposal-actions');
      mark(scope, 'rule-scope'); find('.page-header').append(scope);
      const draft = element('section', `
        <div class="dw-body"><aside class="dw-library" aria-label="规则大纲"><div class="proposal-outline"><strong>规则大纲</strong><button data-rule-anchor="applicability">适用范围</button><button data-rule-anchor="objective">指标 X 评分</button><button data-rule-anchor="qualitative">定性判断准则</button><button data-rule-anchor="manual">人工核查</button></div></aside>
        <main class="dw-reader"><div class="dw-reader-header"><div class="dw-reader-title"><h2>合成工序 P · 指标评分</h2><div class="dw-reader-meta"><span>规则候选</span><span>合成示例</span></div></div></div>
          <div class="proposal-rule-text"><nav class="kme-filter-row" aria-label="规则阅读模式"><button class="kme-filter kme-filter--active" data-rule-view="text">规则正文</button><button class="kme-filter" data-rule-view="coverage">条款覆盖</button><button class="kme-filter" data-rule-view="changes">修改差异</button><button class="kme-filter" data-rule-view="issues">问题 <span id="proposal-issue-count">1</span></button></nav>
          <article data-proposal-pane="text"><h3 id="applicability">适用范围</h3><p>本工程合成工序 P 的指标评分。指标体系、权重与矩阵分别引用明确版本。</p><h3 id="objective">指标 X 评分</h3><p>非负幅值，单位 mm。0 ≤ X &lt; 10 得 1 分；X ≥ 10 得 2 分。</p><p id="proposal-input-basis" class="proposal-issue">取值口径待确认：使用单次观测，还是按时间窗口聚合？</p><p>缺值、单位不明或负值时不形成该项评分。</p><h3 id="qualitative">定性判断准则</h3><p>有当期证据证明全部所需部位完整：1 分；证明至少一处缺失：2 分。证据不足或冲突时待核对。</p><h3 id="manual">人工核查</h3><p>开工前核对标识与记录，登记对象、结果和证据。</p><div class="proposal-actions">${button('查看来源条款','source')}</div></article>
          <article data-proposal-pane="coverage" hidden><h3>条款覆盖</h3><table><tr><th>条款</th><th>处理方式</th></tr><tr><td>§A</td><td>确定性评分规则</td></tr><tr><td>§B</td><td>定性判断准则</td></tr><tr><td>§C</td><td>人工核查项，运行时提供结果及证据</td></tr></table></article>
          <article data-proposal-pane="changes" hidden><h3>修改差异</h3><p id="proposal-diff">尚未修订。输入口径需要补充确认。</p></article>
          <article data-proposal-pane="issues" hidden><h3>待处理问题</h3><p id="proposal-issues">指标 X 取值口径未明确，影响评分规则发布。</p></article>
          <article data-proposal-pane="source" hidden><h3>来源条款 · 合成规范 v1</h3><p>§A：非负指标 X，单位 mm。0 ≤ X &lt; 10 得 1 分，X ≥ 10 得 2 分。</p><p>原文没有明确单次观测或窗口聚合，需要用户补充依据。</p>${button('返回规则正文','return-rule')}</article>
          <p class="proposal-sample">拟议界面使用合成规则；当前工程尚未发布这份规则。</p></div></main></div>`, 'dw-workspace proposal-rules');
      mark(draft, 'rule-reader');find('.page').append(draft);
      const dock = find('#dock-agent > div');
      dock.innerHTML = `<div class="agent-dock-body proposal-chat" data-change="agent-conversation"><section class="ag-card"><h3 class="ag-card-title">工程规则编制</h3><p class="ag-muted">当前草稿 r1 · 合成对话</p></section><div id="proposal-chat-messages"><section class="ag-card"><strong>Agent · 演示</strong><p>已形成候选和覆盖清单。指标 X 的取值口径尚不明确，请补充要求。</p></section></div><form id="proposal-feedback-form"><label for="proposal-feedback">修改意见</label><textarea id="proposal-feedback" placeholder="例如：X 按单次有效观测评分，不取日最大值"></textarea><div class="proposal-actions">${button('提交意见','feedback',true)}${button('填入示例','fill-feedback')}</div></form></div><footer class="agent-dock-footer"><span class="ag-muted">发布决定由用户确认</span></footer>`;
    }

    return '<!doctype html>\n' + document.documentElement.outerHTML;
  }, { source, screen, documentCss });
}

function wrap(html, screen, mode) {
  const runtime = fs.readFileSync(path.join(output, 'snapshot-runtime.js'), 'utf8');
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'">`;
  return html.replace('<head>', '<head>' + policy).replace('<body', `<body data-snapshot-screen="${screen}" data-snapshot-mode="${mode}"`).replace('</body>', `<script>${runtime}</script></body>`);
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1600, height: 1000 } });
  page.setDefaultTimeout(10000);
  const metadata = { capturedAt: new Date().toISOString(), origin, viewport: { width: 1600, height: 1000 }, screens: {} };
  try {
    await page.goto(`${origin}${screenRoutes.documents}?project=${project}`);
    await page.waitForTimeout(600);
    if (await page.locator('[name="loginName"]').count()) {
      await page.locator('[name="loginName"]').fill('cw-round2-risk-manager');
      await page.locator('input[type="password"]').fill(fs.readFileSync(path.join(acceptanceRoot, 'secrets/cw-round2-risk-manager-current-password'), 'utf8').trim());
      await page.locator('button[type="submit"]').click();
      await page.waitForURL(url => !url.pathname.includes('login'));
    }
    await page.locator('.dw-file').first().waitFor();
    const captures = {};
    for (const [screen, route] of Object.entries(screenRoutes)) {
      if (screen !== 'documents') await page.goto(`${origin}${route}?project=${project}`);
      if (screen === 'documents') {
        await page.locator('.dw-file').filter({ hasText: 'CW2-D01' }).click();
        await page.locator('.original-view pre').waitFor();
      } else {
        await page.locator('.kme-empty').waitFor();
      }
      if (screen === 'rules') {
        await page.getByRole('button', { name: '打开停靠区', exact: true }).click();
        await page.getByRole('tab', { name: '助手工作', exact: true }).click();
        await page.locator('.agent-dock-body').waitFor();
        await page.waitForTimeout(700);
      }
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(output, `${screen}-current.png`), fullPage: false });
      captures[screen] = await snapshot(page);
      metadata.screens[screen] = { url: page.url(), title: await page.locator('.app-main').innerText().then(value => value.split('\n').find(Boolean)) };
    }
    for (const [screen, capture] of Object.entries(captures)) {
      fs.writeFileSync(path.join(output, `${screen}-current.html`), wrap(capture.html, screen, 'current'));
      const proposal = await proposedHtml(page, capture.html, screen, captures.documents.css);
      fs.writeFileSync(path.join(output, `${screen}-proposed.html`), wrap(proposal, screen, 'proposed'));
    }
    fs.writeFileSync(path.join(output, 'capture-info.json'), JSON.stringify(metadata, null, 2) + '\n');
    console.log('已捕获三个现有页面及离线拟议副本；未提交业务写操作。');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
