(() => {
  'use strict';

  const storageKey = 'wu-m1ng.portal.v1';
  const themes = ['system', 'light', 'dark'];
  const widgets = {
    modules: '学习模块',
    recent: '最近访问',
    pinned: '已固定',
  };
  const moduleInfo = {
    ctf: { name: 'CTF 学习中心', icon: '&gt;_', color: 'blue', keywords: '网络安全 Pwn 知识图谱 题解 工具 复盘' },
    cpp: { name: 'C++ 训练工作台', icon: '{}', color: 'teal', keywords: 'cpp 编程 章节 知识 题库 草稿 练习' },
    codesprint: { name: 'CodeSprint', icon: '⌨', color: 'amber', keywords: 'C++ 打字 跟打 练习 训练 速度 准确率 WPM' },
  };
  const widgetIds = Object.keys(widgets);
  const moduleIds = Object.keys(moduleInfo);
  const page = document.body.dataset.page;
  const portalRoot = document.body.dataset.portalRoot;
  const query = (selector) => document.querySelector(selector);
  const uniqueKnown = (value, valid) => Array.isArray(value) ? [...new Set(value.filter((key) => valid.includes(key)))] : [];

  function safeUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash ? url.href : '';
    } catch {
      return '';
    }
  }

  function readState() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(storageKey)) || {};
    } catch {
      // The portal remains usable with in-memory defaults when storage is unavailable.
    }
    return {
      theme: themes.includes(saved.theme) ? saved.theme : 'system',
      order: uniqueKnown([...(Array.isArray(saved.order) ? saved.order : []), ...widgetIds], widgetIds),
      hidden: uniqueKnown(saved.hidden, widgetIds),
      pinned: uniqueKnown(saved.pinned, moduleIds),
      recent: uniqueKnown(saved.recent, moduleIds),
      collapsed: saved.collapsed === true,
      cppUrl: safeUrl(saved.cppUrl),
    };
  }

  const state = readState();

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  function reflectTheme() {
    document.documentElement.dataset.theme = state.theme;
  }

  function rememberModule(id) {
    if (!moduleIds.includes(id) || state.recent[0] === id) return;
    state.recent = [id, ...state.recent.filter((key) => key !== id)];
    persist();
  }

  function href(id) {
    if (location.protocol === 'file:') {
      if (id === 'codesprint') return 'http://127.0.0.1:4173/codesprint/';
      if (id === 'home') return `${portalRoot}index.html`;
    }
    return id === 'home' ? portalRoot : `${portalRoot}${id}/`;
  }

  function navLink(id, label, icon, color = '') {
    const classes = color ? `nav-link accent-${color}` : 'nav-link';
    const current = page === id ? ' aria-current="page"' : '';
    const tracked = moduleIds.includes(id) ? ` data-module-link="${id}"` : '';
    return `<a class="${classes}" href="${href(id)}"${current}${tracked}><span class="nav-icon" aria-hidden="true">${icon}</span><span class="nav-text">${label}</span></a>`;
  }

  function renderNavigation() {
    const modules = moduleIds.map((id) => {
      const { name, icon, color } = moduleInfo[id];
      return navLink(id, name, icon, color);
    }).join('');
    const overview = navLink('home', '首页', '⌂');
    const settings = navLink('settings', '设置', '⚙');
    const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
    query('[data-portal-navigation]').innerHTML = `
      <header class="site-header">
        <a class="brand" href="${href('home')}"><span class="brand-mark" aria-hidden="true"></span>wu_m1ng</a>
        <button class="icon-button sidebar-toggle" type="button" data-sidebar-toggle aria-label="收起侧边栏" aria-controls="portal-sidebar" aria-expanded="true"><span class="icon-menu" aria-hidden="true"></span></button>
        <span class="header-caption">学习工作台</span>
        <div class="header-actions">
          <button class="search-trigger" type="button" data-search-open aria-haspopup="dialog"><span class="icon-search" aria-hidden="true"></span><span class="search-label">搜索学习入口</span><kbd aria-hidden="true">${shortcut}</kbd></button>
          <button class="icon-button mobile-menu-trigger" type="button" data-mobile-open aria-label="打开导航菜单" aria-haspopup="dialog"><span class="icon-menu" aria-hidden="true"></span></button>
        </div>
      </header>
      <nav class="sidebar" id="portal-sidebar" aria-label="主导航">
        <div class="nav-group">${overview}</div>
        <div class="nav-group"><span class="nav-label">学习模块</span>${modules}</div>
        <div class="nav-settings">${settings}</div>
      </nav>
      <nav class="mobile-navigation" aria-label="快捷导航">
        ${overview}
        <button class="nav-link" type="button" data-mobile-open aria-haspopup="dialog"${moduleIds.includes(page) ? ' aria-current="page"' : ''}><span class="nav-icon" aria-hidden="true">▦</span>模块</button>
        ${settings}
      </nav>
      <dialog class="overlay" data-search-dialog aria-labelledby="search-title">
        <div class="overlay-title"><h2 id="search-title">搜索学习入口</h2><button class="icon-button" type="button" data-close-dialog aria-label="关闭搜索">×</button></div>
        <label class="visually-hidden" for="portal-search">输入要查找的模块或设置</label>
        <input class="search-input" id="portal-search" type="search" placeholder="例如 C++、打字、主题" autocomplete="off">
        <ul class="overlay-results" data-search-results aria-live="polite"></ul>
      </dialog>
      <dialog class="overlay" data-mobile-dialog aria-labelledby="mobile-title">
        <div class="overlay-title"><h2 id="mobile-title">学习模块</h2><button class="icon-button" type="button" data-close-dialog aria-label="关闭导航菜单">×</button></div>
        <nav class="nav-group" aria-label="模块导航">${modules}</nav>
      </dialog>`;

    const toggle = query('[data-sidebar-toggle]');
    function reflectSidebar() {
      document.body.dataset.sidebarCollapsed = String(state.collapsed);
      toggle.setAttribute('aria-label', state.collapsed ? '展开侧边栏' : '收起侧边栏');
      toggle.setAttribute('aria-expanded', String(!state.collapsed));
    }
    reflectSidebar();
    toggle.addEventListener('click', () => {
      state.collapsed = !state.collapsed;
      reflectSidebar();
      persist();
    });
  }

  function bindDialogs() {
    const dialog = query('[data-search-dialog]');
    const input = query('#portal-search');
    const results = query('[data-search-results]');
    const mobileDialog = query('[data-mobile-dialog]');
    const entries = [
      ...moduleIds.map((id) => ({ id, name: moduleInfo[id].name, keywords: moduleInfo[id].keywords, kind: '学习模块' })),
      { id: 'settings', name: '工作台设置', keywords: '主题 深色 浅色 首页 布局 固定 组件 地址', kind: '设置' },
      { id: 'home', name: '学习工作台', keywords: '首页 最近访问 快捷入口', kind: '首页' },
    ];

    function renderResults() {
      const terms = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const matching = entries.filter(({ name, keywords, id }) => {
        const content = `${name} ${keywords} ${id}`.toLowerCase();
        return terms.every((term) => content.includes(term));
      });
      results.innerHTML = matching.length ? matching.map(({ id, name, kind }) => {
        const tracked = moduleIds.includes(id) ? ` data-module-link="${id}"` : '';
        return `<li><a href="${href(id)}"${tracked}><strong>${name}</strong><small>${kind}</small></a></li>`;
      }).join('') : '<li>没有匹配的入口。</li>';
    }

    function openSearch() {
      if (dialog.open || mobileDialog.open) return;
      input.value = '';
      renderResults();
      dialog.showModal();
      input.focus();
    }

    query('[data-search-open]').addEventListener('click', openSearch);
    input.addEventListener('input', renderResults);
    input.addEventListener('keydown', (event) => {
      const first = results.querySelector('a');
      if (event.isComposing || !first) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        first.focus();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        first.click();
      }
    });
    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openSearch();
      }
    });
    for (const button of document.querySelectorAll('[data-mobile-open]')) {
      button.addEventListener('click', () => mobileDialog.showModal());
    }
    for (const overlay of [dialog, mobileDialog]) {
      overlay.querySelector('[data-close-dialog]').addEventListener('click', () => overlay.close());
      overlay.addEventListener('click', (event) => {
        if (event.target === overlay || event.target.closest('a')) overlay.close();
      });
    }
  }

  function listModules(ids, empty, continueFirst = false) {
    if (!ids.length) return `<p class="empty-state">${empty}</p>`;
    const rows = ids.map((id, index) => {
      const { name, icon, color } = moduleInfo[id];
      const detail = continueFirst && index === 0 ? '<span class="module-state">继续学习</span>' : '';
      return `<li><a class="accent-${color}" href="${href(id)}" data-module-link="${id}"><span class="nav-icon" aria-hidden="true">${icon}</span>${name}${detail}</a></li>`;
    });
    return `<ul class="module-list">${rows.join('')}</ul>`;
  }

  function bindDashboard() {
    const board = query('[data-dashboard]');
    if (!board) return;

    const sections = new Map([...board.querySelectorAll('[data-widget]')].map((node) => [node.dataset.widget, node]));
    for (const id of state.order) {
      const section = sections.get(id);
      section.hidden = state.hidden.includes(id);
      board.append(section);
    }
    if (state.hidden.includes('modules')) {
      const start = query('[data-start-learning]');
      start.href = href('settings');
      start.textContent = '管理学习入口';
    }

    const pinButtons = [...board.querySelectorAll('[data-pin]')];
    const clear = query('[data-clear-recent]');
    function updatePanels() {
      query('[data-recent]').innerHTML = listModules(state.recent, '访问学习模块后，可以从这里继续。', true);
      query('[data-pinned]').innerHTML = listModules(state.pinned, '固定常用模块，在这里快速打开。');
      clear.hidden = !state.recent.length;
      for (const button of pinButtons) {
        const id = button.dataset.pin;
        const selected = state.pinned.includes(id);
        button.setAttribute('aria-pressed', String(selected));
        button.setAttribute('aria-label', `${selected ? '取消固定' : '固定'} ${moduleInfo[id].name}`);
        button.title = selected ? '取消固定' : '固定到首页';
        button.textContent = selected ? '◆' : '◇';
      }
    }
    for (const button of pinButtons) {
      button.addEventListener('click', () => {
        const id = button.dataset.pin;
        state.pinned = state.pinned.includes(id) ? state.pinned.filter((key) => key !== id) : [...state.pinned, id];
        persist();
        updatePanels();
      });
    }
    clear.addEventListener('click', () => {
      state.recent = [];
      persist();
      updatePanels();
      query('#recent').focus();
    });
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      state.recent = readState().recent;
      updatePanels();
    });
    updatePanels();
  }

  function bindSettings() {
    const list = query('[data-widget-settings]');
    if (!list) return;

    const status = query('[data-setting-status]');
    function saveSetting(message) {
      status.textContent = persist() ? message : '浏览器无法保存设置，本页会暂时应用调整。';
    }

    for (const radio of document.querySelectorAll('input[name="theme"]')) {
      radio.checked = state.theme === radio.value;
      radio.addEventListener('change', () => {
        state.theme = radio.value;
        reflectTheme();
        saveSetting('主题已保存。');
      });
    }

    function renderWidgetSettings() {
      list.innerHTML = state.order.map((id, index) => `
        <div class="widget-settings-row">
          <label><input type="checkbox" data-visibility="${id}" ${state.hidden.includes(id) ? '' : 'checked'}>${widgets[id]}</label>
          <div class="order-controls">
            <button type="button" data-order="${id}" data-offset="-1" aria-label="上移${widgets[id]}" ${index === 0 ? 'disabled' : ''}>上移</button>
            <button type="button" data-order="${id}" data-offset="1" aria-label="下移${widgets[id]}" ${index === state.order.length - 1 ? 'disabled' : ''}>下移</button>
          </div>
        </div>`).join('');
    }

    list.addEventListener('change', (event) => {
      const id = event.target.dataset.visibility;
      if (!id) return;
      state.hidden = event.target.checked ? state.hidden.filter((key) => key !== id) : [...state.hidden, id];
      saveSetting(`${widgets[id]}的显示设置已保存。`);
    });
    list.addEventListener('click', (event) => {
      const button = event.target.closest('[data-order]');
      if (!button || button.disabled) return;
      const id = button.dataset.order;
      const index = state.order.indexOf(id);
      const offset = Number(button.dataset.offset);
      [state.order[index], state.order[index + offset]] = [state.order[index + offset], state.order[index]];
      saveSetting(`${widgets[id]}的位置已调整。`);
      renderWidgetSettings();
      const next = list.querySelector(`[data-order="${id}"][data-offset="${offset}"]:not(:disabled)`);
      (next || list.querySelector(`[data-order="${id}"]:not(:disabled)`))?.focus();
    });
    query('[data-reset-layout]').addEventListener('click', () => {
      state.order = [...widgetIds];
      state.hidden = [];
      saveSetting('首页布局已恢复。');
      renderWidgetSettings();
    });
    renderWidgetSettings();

    const form = query('[data-cpp-settings]');
    const urlInput = form.elements.namedItem('cpp-url');
    const urlStatus = query('[data-cpp-status]');
    urlInput.value = state.cppUrl;
    urlInput.addEventListener('input', () => urlInput.setCustomValidity(''));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const address = safeUrl(urlInput.value.trim());
      if (!address) {
        urlInput.setCustomValidity('请输入不含登录信息、查询参数或片段的 HTTPS 地址。');
        urlInput.reportValidity();
        return;
      }
      state.cppUrl = address;
      urlInput.value = address;
      urlStatus.textContent = persist() ? '地址已保存。' : '浏览器无法保存地址。';
    });
    query('[data-clear-cpp]').addEventListener('click', () => {
      state.cppUrl = '';
      urlInput.value = '';
      urlInput.setCustomValidity('');
      urlStatus.textContent = persist() ? '地址已清除。' : '浏览器无法清除已保存的地址。';
    });
  }

  reflectTheme();
  rememberModule(page);
  renderNavigation();
  for (const link of document.querySelectorAll('a[data-module-link="codesprint"]')) {
    link.href = href('codesprint');
  }
  const codeSprintLocal = query('[data-codesprint-local]');
  if (codeSprintLocal && location.protocol === 'file:') {
    codeSprintLocal.href = href('codesprint');
    codeSprintLocal.hidden = false;
  }
  bindDialogs();
  bindDashboard();
  bindSettings();

  const cppLaunch = query('[data-cpp-launch]');
  if (cppLaunch && state.cppUrl) {
    cppLaunch.href = state.cppUrl;
    cppLaunch.textContent = '打开原工作台';
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-module-link]');
    if (link) rememberModule(link.dataset.moduleLink);
  });
})();
