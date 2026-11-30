/**
 * 视图层：快捷导航栏（拆分自 view-filter.js，2026-06-05）
 * @namespace ViewQuickNav
 * 包含：refreshQuickNav + _navConfigs
 * 依赖：DOM 元素 #navTabs
 *
 * 拆分原则（只新增不破坏）：
 * - 原 ViewFilter.refreshQuickNav() 调用方式完全保留（通过文件末尾的 Object.assign 挂载）
 * - _navConfigs 从 view-filter.js 搬入此处
 *
 * 2026-08-14 新增：profile 页书签列表展示 + 添加按钮注入到快捷导航栏
 */
const ViewQuickNav = {
  /**
   * 快捷导航配置
   */
  _navConfigs: {
    filter: [
      { id: 'mod-saved', label: '方案', type: 'scroll' },
      { id: 'mod-zodiac', label: '生肖', type: 'scroll' },
      { id: 'mod-color', label: '波色', type: 'scroll' },
      { id: 'mod-type', label: '属性', type: 'scroll' },
      { id: 'mod-element', label: '五行', type: 'scroll' },
      { id: 'mod-head', label: '头数', type: 'scroll' },
      { id: 'mod-tail', label: '尾数', type: 'scroll' },
      { id: 'mod-sum', label: '尾合', type: 'scroll' },
      { id: 'mod-bs', label: '大小', type: 'scroll' },
      { id: 'mod-num', label: '号码选择', type: 'scroll' },
      { id: 'mod-exclude', label: '号码排除', type: 'scroll' }
    ],
    analysis: [
      { label: '历史记录', type: 'tab', page: 'analysis', tabName: 'history' },
      { label: '维度分析', type: 'tab', page: 'analysis', tabName: 'analysis' },
      { label: '生肖关联', type: 'tab', page: 'analysis', tabName: 'zodiac' }
    ],
    random: [
      { label: '主推', type: 'tab', page: 'random', tabName: 'main' },
      { label: '算法', type: 'tab', page: 'random', tabName: 'ultimate' },
      { label: 'Gemini', type: 'tab', page: 'random', tabName: 'predict' },
      { label: 'Giong', type: 'tab', page: 'random', tabName: 'giong' },
      { label: 'TongJi', type: 'tab', page: 'random', tabName: 'tongji' }
    ],
    // 2026-11-30：「我的」为空白预留页，快捷导航不再提供书签入口
    // 书签功能统一在圆形按钮的浏览器页中
    settings: []
  },

  _getActiveTab: (pageKey) => {
    if (pageKey === 'filter' || typeof Storage === 'undefined' || !Storage.getLastTab) return null;
    return Storage.getLastTab(pageKey);
  },

  _createNavButton: (cfg, currentActiveTab) => {
    const btn = document.createElement('button');
    btn.className = 'nav-tab';
    ViewQuickNav._setNavButtonType(btn, cfg, currentActiveTab);
    if (cfg.type === 'bookmark') {
      btn.innerHTML = '<i class="fa-solid fa-circle-plus"></i>';
    } else {
      btn.textContent = cfg.label;
    }
    return btn;
  },

  _setNavButtonType: (btn, cfg, currentActiveTab) => {
    if (cfg.type === 'scroll') {
      btn.dataset.target = cfg.id;
      btn.dataset.navType = 'scroll';
    } else if (cfg.type === 'tab') {
      btn.dataset.navType = 'tab';
      btn.dataset.page = cfg.page;
      btn.dataset.tabName = cfg.tabName;
      if (currentActiveTab && cfg.tabName === currentActiveTab) {
        btn.classList.add('active');
      }
    } else if (cfg.type === 'bookmark') {
      btn.dataset.navType = 'bookmark';
      btn.id = cfg.id || 'bookmarkAddBtn';
      ViewQuickNav._styleBookmarkNavButton(btn);
    }
  },

  _styleBookmarkNavButton: (btn) => {
    btn.setAttribute('title', '添加书签');
    btn.setAttribute('aria-label', '添加书签');
    btn.style.padding = '8px 12px';
    btn.style.minWidth = '40px';
    btn.style.display = 'inline-flex';
    btn.style.alignItems = 'center';
    btn.style.justifyContent = 'center';
    btn.style.fontSize = '14px';
  },

  /**
   * 刷新快捷导航栏内容（根据当前页面）
   * @param {string} pageKey - 'filter', 'analysis', 'random', 'settings'
   */
  refreshQuickNav: (pageKey) => {
    const navTabs = document.getElementById('navTabs');
    if (!navTabs) return;
    const configs = ViewFilter._navConfigs[pageKey];
    if (!configs) return;
    const currentActiveTab = ViewQuickNav._getActiveTab(pageKey);
    const fragment = document.createDocumentFragment();
    configs.forEach(cfg => {
      fragment.appendChild(ViewQuickNav._createNavButton(cfg, currentActiveTab));
    });
    navTabs.innerHTML = '';
    navTabs.appendChild(fragment);
  }
};

// 兼容路径：挂载到 ViewFilter，使 event.js / view-filter.js 中 ViewFilter.refreshQuickNav() 调用不变
if (typeof ViewFilter !== 'undefined' && ViewFilter) {
  Object.assign(ViewFilter, ViewQuickNav);
}
