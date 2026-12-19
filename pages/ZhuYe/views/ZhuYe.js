/**
 * 视图层：筛选页面导航与UI
 * @namespace ViewFilter
 * 职责：只做 DOM 操作，不包含业务计算
 * 依赖方向：被 business/ 调用（business → views，上层→下层）
 *
 * 子模块拆分（2026-06-05 兼容性重构，零行为变更）：
 * - 批量选择弹窗（adjustModalPosition / showBatchModal / closeBatchModal / confirmBatchSelect）
 *   → views/TanChuang/PiLiangTanChuang.js
 * - 快捷导航栏（refreshQuickNav + _navConfigs）
 *   → views/view-quick-nav.js
 * - 重叠号码弹窗（showOverlapModal）
 *   → views/TanChuang/ChongDieTanChuang.js
 * 子模块加载完毕后通过 Object.assign 自动挂载到 ViewFilter 上，
 * event.js / app.js 中的 ViewFilter.xxx() 调用方式完全不变。
 */
const ViewFilter = {
  /**
   * 切换底部导航UI（纯DOM，不包含业务逻辑）
   * @param {number} index - 导航索引 (0=筛选,1=机选,2=分析,3=我的)
   */
  switchBottomNavUI: (index) => {
    ViewFilter._syncDockAndPages(index);
    ViewFilter._leaveBrowserPage();
    ViewFilter._resetProfilePage(index);
    ViewFilter._syncTopAndBody(index);
    ViewFilter._syncQuickNavVisibility(index);
    ViewFilter._refreshQuickNavForIndex(index);
  },

  _syncDockAndPages: (index) => {
    document.querySelectorAll('.app-dock-tab').forEach(function(el, i) {
      el.setAttribute('aria-selected', i === index ? 'true' : 'false');
    });
    const dock = document.getElementById('appDock');
    if (dock) dock.style.setProperty('--dock-i', index);

    const pages = ['filterPage', 'analysisPage', 'randomPage', 'settingsPage'];
    pages.forEach(function(pageId, i) {
      const pageEl = document.getElementById(pageId);
      if(pageEl) {
        pageEl.style.display = i === index ? 'block' : 'none';
        pageEl.classList.toggle('active', i === index);
      }
    });
  },

  _leaveBrowserPage: () => {
    // 离开独立「指南针」页面（任何底部导航切换都会隐藏它）
    const browserPage = document.getElementById('browserPage');
    if (browserPage) browserPage.style.display = 'none';
    // 2026-11-30 变更：离开浏览器页时仅挂起 iframe（保留已打开网站实例），
    // 不再销毁，供下次点击浏览按钮时直接恢复，避免网站被重新加载
    if (typeof ViewBookmark !== 'undefined' && ViewBookmark.hideIframe) {
      ViewBookmark.hideIframe();
    }
  },

  _resetProfilePage: (index) => {
    if (index !== 3) return;
    const profileTabRow = document.querySelector('#settingsPage .zodiac-tab-row');
    if (profileTabRow) profileTabRow.style.display = 'none';
    // 2026-11-30：设置页内容由 ViewSettings 在启动时挂载并常驻，
    // 此处不再清空 #profileMinePanel，避免每次进入设置页丢失已渲染内容
  },

  _syncTopAndBody: (index) => {
    const topBox = document.getElementById('topBox');
    if(topBox) {
      topBox.style.display = index === 0 ? 'block' : 'none';
    }

    const bodyBox = document.querySelector('.body-box');
    if(bodyBox) {
      // 对齐设置页：滚动容器始终贴合顶部 top:0，改用 paddingTop 避开灵动岛安全区
      bodyBox.style.marginTop = '0px';
      if(index === 0) {
        bodyBox.style.paddingTop = 'calc(var(--top-offset) + var(--safe-top))';
      } else {
        bodyBox.style.paddingTop = 'calc(12px + var(--safe-top))';
      }
    }
  },

  _syncQuickNavVisibility: (index) => {
    const quickNav = document.getElementById('quickNav');
    if(quickNav) {
      if (index === 0 || index === 1 || index === 2) {
        quickNav.style.display = 'block';
      } else {
        // 「我的」（index 3）为空白预留页，不显示快捷导航
        quickNav.style.display = 'none';
      }
    }
  },

  _refreshQuickNavForIndex: (index) => {
    if (index === 0) {
      ViewFilter.refreshQuickNav('filter');
    } else if (index === 1) {
      ViewFilter.refreshQuickNav('analysis');
    } else if (index === 2) {
      ViewFilter.refreshQuickNav('random');
    } else if (index === 3) {
      ViewFilter.refreshQuickNav('settings');
    } else {
      const navTabs = document.getElementById('navTabs');
      if (navTabs) navTabs.innerHTML = '';
    }
  },

  /**
   * 打开独立「指南针」页面（不属于底部导航的 4 个 tab）
   * 2026-11-30 新增：空白页，仅由指南针按钮进入；切换底部导航即离开
   */
  openBrowserPage: () => {
    const bodyBox = document.querySelector('.body-box');
    if (!bodyBox) return;

    const page = ViewFilter._ensureBrowserPage(bodyBox);

    // 隐藏底部导航对应的 5 个页面
    ['filterPage', 'analysisPage', 'randomPage', 'settingsPage'].forEach(function(id) {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    page.style.display = 'block';

    // 渲染书签功能（列表 / 添加 / 内嵌 iframe 浏览）
    if (typeof ViewBookmark !== 'undefined' && ViewBookmark.renderBrowserPage) {
      ViewBookmark.renderBrowserPage(page);
    }
    // 2026-11-30 新增：若之前已打开过网站，直接恢复其页面实例（不重新加载）
    if (typeof ViewBookmark !== 'undefined' && ViewBookmark.restoreIframe) {
      ViewBookmark.restoreIframe();
    }
    ViewFilter._hideBrowserPageChrome(bodyBox);
  },

  _ensureBrowserPage: (bodyBox) => {
    let page = document.getElementById('browserPage');
    if (!page) {
      page = document.createElement('div');
      page.id = 'browserPage';
      page.className = 'page';
      page.style.display = 'none';
      bodyBox.appendChild(page);
    }
    return page;
  },

  _hideBrowserPageChrome: (bodyBox) => {
    // 与其它非主页一致：隐藏顶部结果条、调整内容区上边距
    const topBox = document.getElementById('topBox');
    if (topBox) topBox.style.display = 'none';
    bodyBox.style.marginTop = '0px';
    bodyBox.style.paddingTop = 'calc(12px + var(--safe-top))';

    // 独立页面：不参与底部导航高亮，隐藏快捷导航栏
    document.querySelectorAll('.app-dock-tab').forEach(function(el) {
      el.setAttribute('aria-selected', 'false');
    });
    const quickNav = document.getElementById('quickNav');
    if (quickNav) quickNav.style.display = 'none';
    const navTabs = document.getElementById('navTabs');
    if (navTabs) navTabs.innerHTML = '';
  },

  /**
   * 滚动到指定模块
   * @param {string} targetId - 模块ID
   */
  scrollToModule: (targetId) => {
    const targetEl = document.getElementById(targetId);
    if (!targetEl) return;
    const scrollContainer = document.querySelector('.page-scroll');
    if (scrollContainer) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      const offset = CONFIG.TOP_OFFSET + Utils.getSafeTop();
      window.scrollTo({ top: targetEl.offsetTop - offset, behavior: 'smooth' });
    }
    Business.toggleQuickNav(false);
  },

  /**
   * 切换快捷导航展开/收起UI
   * @param {boolean} shouldOpen - 是否展开
   */
  toggleQuickNavUI: (shouldOpen) => {
    if(shouldOpen){
      DOM.quickNav.classList.remove('collapsed');
      DOM.quickNav.classList.add('expanded');
      DOM.navTabs.style.display = 'flex';
    } else {
      DOM.quickNav.classList.remove('expanded');
      DOM.quickNav.classList.add('collapsed');
      DOM.navTabs.style.display = 'none';
    }
  },

  /**
   * 判断快捷导航是否展开
   * @returns {boolean}
   */
  isQuickNavExpanded: () => {
    return DOM.quickNav.classList.contains('expanded');
  },

  /**
   * 返回顶部
   * v2.0.9 修复：html/body 都被设为 overflow:hidden，真正的滚动容器是 .page-scroll
   * 改用 .page-scroll.scrollTo 而不是 window.scrollTo（window 不能滚动）
   */
  backToTop: () => {
    const scrollContainer = document.querySelector('.page-scroll');
    if (scrollContainer) {
      scrollContainer.scrollTo({top: 0, behavior: 'smooth'});
    }
  },

  /**
   * 显示/隐藏返回顶部按钮
   * @param {boolean} show
   */
  toggleBackTopBtn: (show) => {
    if(show) {
      DOM.backTopBtn.classList.add('show');
    } else {
      DOM.backTopBtn.classList.remove('show');
    }
  },

  /**
   * 获取滚动位置
   * v2.0.9 修复：html/body 都是 overflow:hidden，scrollTop 永远为 0
   * 改读 .page-scroll 的 scrollTop
   * @returns {number}
   */
  getScrollTop: () => {
    const scrollContainer = document.querySelector('.page-scroll');
    return scrollContainer ? scrollContainer.scrollTop : 0;
  },

  /**
   * 页面卸载清理DOM事件
   * v2.0.9 修复：scroll 监听已迁移到 .page-scroll，清理时也要从 .page-scroll 上解绑
   */
  cleanupPageEvents: (scrollHandler, unloadHandler) => {
    const scrollContainer = document.querySelector('.page-scroll');
    if (scrollContainer) {
      scrollContainer.removeEventListener('scroll', scrollHandler);
    }
    window.removeEventListener('beforeunload', unloadHandler);
  },

  /**
   * 动态注入"复制已选生肖"按钮到主页生肖卡片(#mod-zodiac) 头部按钮组
   * 说明：仅在主页生肖卡片内注入，不影响 index.html 已有的 DOM 结构
   * 幂等：多次调用只注入一次
   * 位置：插入到"清除"按钮(btn-icon-red)之前，与"清除"按钮互换相对位置
   */
  injectZodiacCopyBtn: () => {
    const card = document.getElementById('mod-zodiac');
    if(!card) return;
    const btnGroup = card.querySelector('.card-header .btn-group[aria-label="生肖操作"]');
    if(!btnGroup) return;
    if(btnGroup.querySelector('[data-action="copySelectedZodiacs"]')) return;

    const btn = document.createElement('button');
    btn.className = 'btn-mini btn-icon';
    btn.setAttribute('data-action', 'copySelectedZodiacs');
    btn.setAttribute('data-group', 'zodiac');
    btn.setAttribute('type', 'button');
    btn.setAttribute('title', '复制已选生肖');
    btn.setAttribute('aria-label', '复制已选生肖');
    btn.innerHTML = '<i class="fa-solid fa-copy"></i>';

    // 插入到"反选"按钮之前(与"反选"按钮互换位置)
    // 兼容：找不到 invertGroup 时回退到"清除"按钮之前
    const invertBtn = btnGroup.querySelector('[data-action="invertGroup"]');
    const clearBtn = btnGroup.querySelector('[data-action="clearGroup"]');
    if(invertBtn){
      btnGroup.insertBefore(btn, invertBtn);
    } else if(clearBtn){
      btnGroup.insertBefore(btn, clearBtn);
    } else {
      btnGroup.appendChild(btn);
    }
  },

  /**
   * 给主页生肖卡片(#mod-zodiac) 施加 CSS 液态玻璃质感
   * - 不改 index.html 已有 DOM / 不改只读 CSS：动态注入 <style> + 加 class
   * - 复用 --nav-glass-* token，深浅色自动跟随
   * - 含 low-performance / reduced-transparency / contrast 无障碍降级
   * 幂等：多次调用只注入一次样式、只加一次 class
   */
  applyZodiacGlass: () => {
    const card = document.getElementById('mod-zodiac');
    if (!card || card.classList.contains('zodiac-glass')) return;
    if (!document.getElementById('zodiac-glass-style')) {
      const s = document.createElement('style');
      s.id = 'zodiac-glass-style';
      s.textContent =
        '#mod-zodiac.zodiac-glass{background:var(--nav-glass-bg);' +
        '-webkit-backdrop-filter:blur(var(--nav-glass-blur)) saturate(var(--nav-glass-saturate));' +
        'backdrop-filter:blur(var(--nav-glass-blur)) saturate(var(--nav-glass-saturate));' +
        'border:1px solid var(--nav-glass-border);box-shadow:0 4px 24px var(--nav-glass-shadow),0 0 0 0.5px var(--nav-glass-border);}' +
        'body.low-performance-mode #mod-zodiac.zodiac-glass{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:var(--card)!important;}' +
        '@media (prefers-reduced-transparency:reduce){#mod-zodiac.zodiac-glass{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:var(--card)!important;}}' +
        '@media (prefers-contrast:more){#mod-zodiac.zodiac-glass{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:var(--card)!important;border:1px solid var(--text)!important;}}';
      document.head.appendChild(s);
    }
    card.classList.add('zodiac-glass');
  }
};
