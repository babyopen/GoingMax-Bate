/**
 * 视图层：我的（Profile）页面渲染
 * @namespace ViewProfile
 * 职责：只做 DOM 渲染，动态注入到已有面板，不修改 index.html 已有 DOM
 * 依赖方向：被 event.js 调用（事件层 → 视图层）
 * 红线：不调用业务层、不做计算、不绑定事件
 */
const ViewProfile = {

  /**
   * 渲染"使用说明"卡片到 #profileMinePanel（动态注入，不破坏已有 DOM）
   * 已注入则跳过（幂等）。
   */
  renderHelpCard: function() {
    const panel = document.getElementById('profileMinePanel');
    if (!panel) return;

    // 已存在则不再重复注入
    if (document.getElementById('profileHelpCard')) return;

    const helpCard = document.createElement('div');
    helpCard.className = 'card';
    helpCard.id = 'profileHelpCard';

    const version = (typeof CONFIG !== 'undefined' && CONFIG && CONFIG.VERSION) ? CONFIG.VERSION : 'Beta';
    const dataVersion = (typeof CONFIG !== 'undefined' && CONFIG && CONFIG.DATA_VERSION) ? CONFIG.DATA_VERSION : '-';

    helpCard.innerHTML =
      '<div class="card-header">' +
        '<h2>使用说明</h2>' +
      '</div>' +
      '<div class="card-body">' +
        '<div style="font-size:13px;line-height:1.7;color:var(--text);">' +
          '<div style="margin-bottom:10px;padding:8px 12px;background:var(--bg-secondary);border-radius:8px;">' +
            '<div style="font-size:12px;color:var(--sub-text);margin-bottom:2px;">当前版本</div>' +
            '<div style="font-weight:600;">v' + version + '（数据版本：' + dataVersion + '）</div>' +
          '</div>' +
          '<div style="margin-bottom:8px;">' +
            '<div style="font-weight:600;margin-bottom:4px;">📌 主要功能</div>' +
            '<div style="color:var(--sub-text);">· 历史开奖查询与走势分析</div>' +
            '<div style="color:var(--sub-text);">· 生肖 / 波色 / 五行等多维预测</div>' +
            '<div style="color:var(--sub-text);">· 滑动窗口算法推荐 + 回测追踪</div>' +
            '<div style="color:var(--sub-text);">· 终极算法自适应模式</div>' +
          '</div>' +
          '<div style="margin-bottom:8px;">' +
            '<div style="font-weight:600;margin-bottom:4px;">⚠️ 重要提示</div>' +
            '<div style="color:var(--sub-text);">· 本工具仅供娱乐与数据分析参考</div>' +
            '<div style="color:var(--sub-text);">· 不构成任何投注建议</div>' +
            '<div style="color:var(--sub-text);">· 数据陈旧时预测结果不可靠</div>' +
          '</div>' +
          '<div style="color:var(--sub-text);font-size:11px;text-align:center;padding-top:8px;border-top:1px solid var(--border);">' +
            '请理性使用，祝您生活愉快 🙏' +
          '</div>' +
        '</div>' +
      '</div>';

    panel.appendChild(helpCard);
  },

  /**
   * 渲染"书签管理"卡片到 #profileMinePanel（动态注入，幂等）
   * 2026-07-04 新增：用户长按 div 后输入网址跳转 + 保存书签
   */
  renderBookmarkCard: function() {
    if (typeof ViewBookmark !== 'undefined' && ViewBookmark.renderBookmarkCard) {
      ViewBookmark.renderBookmarkCard();
    }
  },

  /**
   * 切换『我的』页面子 tab 的 UI（仅渲染 DOM，不做业务）
   * @param {string} tab - mine
   */
  switchProfileTabUI: function(tab) {
    // 切到「我的」时确保书签卡片已注入（幂等）
    if (tab === 'mine') {
      ViewProfile.renderBookmarkCard();
    }
    ViewCommon.switchTabUI({
      tabSelector: '#profilePage .zodiac-tab-btn[data-profile-tab]',
      tabDataAttr: 'profileTab',
      panelMap: {
        mine: 'profileMinePanel'
      },
      navBtnSelector: '.nav-tab[data-page="profile"]'
    }, tab);
  },

  // ============================================================
  // 2026-11-29 新增：以「独立页面窗口」承载「我的」功能
  // 布局：顶部渐变统计卡 + 书签卡片列表 + 底部悬浮搜索框
  // 实现要点：
  //   1) 书签数据来自 BusinessBookmark，打开书签复用原 iframe 容器与逻辑
  //   2) data-action 事件委托不变，关闭窗口时节点原样归还
  // ============================================================

  /** 窗口打开前的节点原始位置（关闭时用于还原） */
  _windowOrigin: null,

  /** 书签卡片图标配色（按序轮换） */
  _CARD_COLORS: ['#0E8F7E', '#3E7BFA', '#8E5CF7', '#E86A33', '#D6336C', '#1D7F35'],

  /**
   * 判断独立窗口是否已打开
   * @returns {boolean}
   */
  isWindowOpen: function() {
    const page = document.getElementById('profileWindowPage');
    return !!page && page.style.display !== 'none';
  },

  /**
   * 打开「我的」内嵌页面（不新建 HTML、不覆盖底部导航栏）
   */
  openWindow: function() {
    if (ViewProfile.isWindowOpen()) return;

    // 若快捷导航栏处于展开态，先收起
    if (typeof Business !== 'undefined' && Business.isQuickNavExpanded && Business.isQuickNavExpanded()) {
      Business.toggleQuickNav(false);
    }

    // 记录当前可见页面（关闭时恢复）
    const pageIds = ['filterPage', 'analysisPage', 'randomPage', 'profilePage', 'excludePage'];
    let prevPageId = 'filterPage';
    pageIds.forEach(function(id) {
      const el = document.getElementById(id);
      if (el && el.style.display !== 'none') prevPageId = id;
    });

    ViewProfile._windowOrigin = {
      prevPageId: prevPageId,
      iframeWrapParent: null,
      iframeWrapNext: null,
      iframeWrapPointerEvents: ''
    };

    const bodyBox = document.querySelector('.body-box');
    if (!bodyBox) return;

    // 首次打开时创建内嵌页面，后续仅显示/隐藏
    let page = document.getElementById('profileWindowPage');
    if (!page) {
      page = document.createElement('div');
      page.id = 'profileWindowPage';
      page.className = 'page';
      page.style.display = 'none';
      ViewProfile._buildWindowContent(page);
      bodyBox.appendChild(page);
    }

    // 隐藏其它页面，显示内嵌页面
    pageIds.forEach(function(id) {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    page.style.display = 'block';

    // 与其它非主页保持一致：隐藏顶部结果条、调整内容区上边距
    const topBox = document.getElementById('topBox');
    if (topBox) topBox.style.display = 'none';
    bodyBox.style.marginTop = 'calc(12px + var(--safe-top))';

    // 书签 iframe 容器移入页面（复用原节点，打开/刷新/关闭逻辑不变）
    ViewProfile._moveIframeIntoWindow(document.getElementById('profileWindowIframe'));

    // 渲染书签列表与统计
    ViewProfile.renderWindowBookmarkList('');
  },

  /**
   * 构造内嵌「我的」页面内容（渐变卡 + 列表 + 悬浮搜索 + iframe 层）
   * @param {HTMLElement} host - 内嵌页面容器
   */
  _buildWindowContent: function(host) {
    const scroll = document.createElement('div');
    scroll.id = 'profileWindowScroll';
    scroll.style.cssText = 'padding:0 0 calc(170px + var(--safe-bottom));';

    // 顶部渐变统计卡
    scroll.appendChild(ViewProfile._buildHeroCard());

    // 列表标题行
    const listTitle = document.createElement('div');
    listTitle.style.cssText = 'display:flex;align-items:baseline;justify-content:space-between;margin:18px 4px 10px;';
    listTitle.innerHTML =
      '<span style="font-size:17px;font-weight:700;color:var(--text);">全部书签</span>' +
      '<span id="profileWindowBookmarkCount" style="font-size:12px;color:var(--sub-text);">0 个</span>';
    scroll.appendChild(listTitle);

    // 书签卡片列表容器
    const listWrap = document.createElement('div');
    listWrap.id = 'profileWindowBookmarkList';
    listWrap.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
    scroll.appendChild(listWrap);

    // 悬浮搜索栏（固定在底部导航栏上方）
    const searchBar = document.createElement('div');
    searchBar.id = 'profileWindowSearchBar';
    searchBar.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(88px + var(--safe-bottom));' +
      'z-index:900;display:flex;align-items:center;gap:10px;';
    searchBar.innerHTML =
      '<div style="flex:1;display:flex;align-items:center;gap:8px;padding:11px 16px;border-radius:24px;' +
        'background:var(--card);box-shadow:0 6px 20px rgba(0,0,0,0.18);">' +
        '<i class="fa-solid fa-magnifying-glass" style="color:var(--sub-text);font-size:14px;"></i>' +
        '<input id="profileWindowSearch" type="text" placeholder="搜索书签" autocomplete="off" ' +
          'style="flex:1;min-width:0;border:none;outline:none;background:transparent;color:var(--text);font-size:14px;">' +
      '</div>' +
      '<button type="button" data-action="closeProfileWindow" aria-label="关闭" ' +
        'style="width:44px;height:44px;flex:0 0 auto;border:none;border-radius:50%;background:var(--card);' +
        'color:var(--text);font-size:18px;display:flex;align-items:center;justify-content:center;cursor:pointer;' +
        'box-shadow:0 6px 20px rgba(0,0,0,0.18);">' +
        '<i class="fa-solid fa-xmark"></i>' +
      '</button>';

    // iframe 全屏层（z-index 低于底部导航，导航栏保持可见可点）
    const iframeLayer = document.createElement('div');
    iframeLayer.id = 'profileWindowIframe';
    iframeLayer.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:950;pointer-events:none;';

    host.appendChild(scroll);
    host.appendChild(searchBar);
    host.appendChild(iframeLayer);
  },

  /**
   * 构造顶部渐变统计卡（返回 + 刷新 + 新增 + 三项统计）
   * @returns {HTMLElement}
   */
  _buildHeroCard: function() {
    const stats = (typeof BusinessBookmark !== 'undefined' && BusinessBookmark.getStats)
      ? BusinessBookmark.getStats()
      : { total: 0, openable: 0 };
    const version = (typeof CONFIG !== 'undefined' && CONFIG && CONFIG.VERSION) ? CONFIG.VERSION : 'Beta';
    const circleBtn = 'width:36px;height:36px;border:none;border-radius:50%;' +
      'background:rgba(255,255,255,0.18);color:#fff;font-size:15px;cursor:pointer;' +
      'display:flex;align-items:center;justify-content:center;flex:0 0 auto;';

    const card = document.createElement('div');
    card.style.cssText = 'position:relative;border-radius:20px;padding:18px;color:#fff;' +
      'background:linear-gradient(135deg,#14594E 0%,#1E7A66 55%,#2C8F74 100%);' +
      'box-shadow:0 8px 24px rgba(20,89,78,0.28);';
    card.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
        '<button type="button" data-action="closeProfileWindow" aria-label="返回" style="' + circleBtn + '">←</button>' +
        '<div style="display:flex;gap:8px;">' +
          '<button type="button" data-action="refreshProfileWindow" aria-label="刷新" style="' + circleBtn + '">' +
            '<i class="fa-solid fa-rotate-right"></i></button>' +
          '<button type="button" data-action="addProfileBookmark" aria-label="添加书签" style="' + circleBtn + '">' +
            '<i class="fa-solid fa-plus"></i></button>' +
        '</div>' +
      '</div>' +
      '<div style="font-size:24px;font-weight:800;margin-top:14px;letter-spacing:0.5px;">我的书签</div>' +
      '<div style="font-size:12px;opacity:0.85;margin-top:6px;line-height:1.5;">管理常用网址，一键快速打开</div>' +
      '<div style="display:flex;gap:8px;margin-top:16px;">' +
        ViewProfile._buildStatBlockHtml(stats.total, '书签', 'profileStatTotal') +
        ViewProfile._buildStatBlockHtml(stats.openable, '可打开', 'profileStatOpenable') +
        ViewProfile._buildStatBlockHtml('v' + version, '版本', 'profileStatVersion') +
      '</div>';
    return card;
  },

  /**
   * 构造统计块 HTML
   * @param {string|number} value - 统计值
   * @param {string} label - 统计项名称
   * @param {string} id - 数值节点 id（供刷新时更新）
   * @returns {string}
   */
  _buildStatBlockHtml: function(value, label, id) {
    return '<div style="flex:1;min-width:0;padding:10px 8px;border-radius:12px;background:rgba(255,255,255,0.14);">' +
      '<div id="' + id + '" style="font-size:18px;font-weight:700;line-height:1.1;' +
        'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
        ViewBookmark._escape(String(value)) + '</div>' +
      '<div style="font-size:10px;opacity:0.8;margin-top:4px;">' + ViewBookmark._escape(label) + '</div>' +
    '</div>';
  },

  /**
   * 渲染窗口内书签卡片列表
   * @param {string} [keyword] - 搜索关键字（为空时显示全部）
   */
  renderWindowBookmarkList: function(keyword) {
    const listWrap = document.getElementById('profileWindowBookmarkList');
    if (!listWrap) return;
    const kw = (keyword || '').trim();
    let list = [];
    if (typeof BusinessBookmark !== 'undefined') {
      list = (kw && BusinessBookmark.searchBookmarks)
        ? BusinessBookmark.searchBookmarks(kw)
        : BusinessBookmark.getBookmarks();
    }

    const countEl = document.getElementById('profileWindowBookmarkCount');
    if (countEl) countEl.textContent = list.length + ' 个';

    if (!list.length) {
      listWrap.innerHTML = '<div style="padding:40px 16px;text-align:center;color:var(--sub-text);' +
        'font-size:13px;background:var(--card);border-radius:16px;">' +
        (kw ? '没有匹配的书签' : '暂无书签，点击右上角 + 添加') + '</div>';
    } else {
      listWrap.innerHTML = list.map(function(b, i) {
        return ViewProfile._buildBookmarkCardHtml(b, i);
      }).join('');
    }
    ViewProfile.refreshWindowStats();
  },

  /**
   * 刷新窗口统计数字（书签总数 / 可打开数）
   */
  refreshWindowStats: function() {
    const stats = (typeof BusinessBookmark !== 'undefined' && BusinessBookmark.getStats)
      ? BusinessBookmark.getStats()
      : { total: 0, openable: 0 };
    const totalEl = document.getElementById('profileStatTotal');
    const openableEl = document.getElementById('profileStatOpenable');
    if (totalEl) totalEl.textContent = stats.total;
    if (openableEl) openableEl.textContent = stats.openable;
  },

  /**
   * 刷新窗口内容（供事件层在书签增删后调用）
   */
  refreshWindow: function() {
    if (!ViewProfile.isWindowOpen()) return;
    const input = document.getElementById('profileWindowSearch');
    ViewProfile.renderWindowBookmarkList(input ? input.value : '');
  },

  /**
   * 构造单个书签卡片 HTML
   * 说明：保留 .bookmark-tag / data-bookmark-id，长按删除逻辑可直接复用
   * @param {Object} bookmark - { id, title, url }
   * @param {number} index - 序号（用于配色轮换）
   * @returns {string}
   */
  _buildBookmarkCardHtml: function(bookmark, index) {
    const colors = ViewProfile._CARD_COLORS;
    const bg = colors[index % colors.length];
    const safeTitle = ViewBookmark._escape(bookmark.title);
    const safeUrl = ViewBookmark._escape(bookmark.url);
    const initial = (bookmark.title || '?').trim().charAt(0).toUpperCase() || '?';
    return '<div class="bookmark-tag" data-action="openBookmark" data-bookmark-id="' + bookmark.id + '" ' +
      'style="position:relative;display:flex;align-items:center;gap:12px;padding:12px 14px;background:var(--card);' +
      'border-radius:16px;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,0.06);">' +
      '<i class="fa-solid fa-chevron-right" style="position:absolute;right:14px;top:50%;transform:translateY(-50%);' +
        'color:var(--sub-text);font-size:12px;"></i>' +
      '<div style="width:46px;height:46px;flex:0 0 auto;border-radius:13px;background:' + bg + ';color:#fff;' +
        'font-size:18px;font-weight:700;display:flex;align-items:center;justify-content:center;">' +
        ViewBookmark._escape(initial) + '</div>' +
      '<div style="flex:1;min-width:0;padding-right:20px;">' +
        '<div style="font-size:15px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
          safeTitle + '</div>' +
        '<div style="font-size:11px;color:var(--sub-text);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
          safeUrl + '</div>' +
      '</div>' +
    '</div>';
  },

  /**
   * 把书签 iframe 容器移入窗口中（原节点复用，打开/刷新/关闭逻辑不变）
   * @param {HTMLElement} iframeLayer - 窗口 iframe 全屏层
   */
  _moveIframeIntoWindow: function(iframeLayer) {
    // 确保 iframe 容器已注入（幂等，注入到原 #profileMinePanel 即可）
    if (typeof ViewBookmark !== 'undefined' && ViewBookmark.renderBookmarkCard) {
      ViewBookmark.renderBookmarkCard();
    }
    const wrap = document.getElementById('bookmarkIframeWrap');
    if (!wrap) return;
    if (wrap.parentNode !== iframeLayer) {
      ViewProfile._windowOrigin.iframeWrapParent = wrap.parentNode;
      ViewProfile._windowOrigin.iframeWrapNext = wrap.nextSibling;
      ViewProfile._windowOrigin.iframeWrapPointerEvents = wrap.style.pointerEvents || '';
      iframeLayer.appendChild(wrap);
    }
    // iframe 层本身不拦截点击，仅容器内可交互
    wrap.style.pointerEvents = 'auto';
  },

  /**
   * 关闭「我的」内嵌页面，并把节点原样还回原位
   */
  closeWindow: function() {
    const page = document.getElementById('profileWindowPage');
    if (!page || page.style.display === 'none') return;
    const origin = ViewProfile._windowOrigin;

    // 关闭 iframe（清空 src，避免归还后残留加载）
    if (typeof ViewBookmark !== 'undefined' && ViewBookmark.closeIframe) {
      ViewBookmark.closeIframe();
    }

    // 归还书签 iframe 容器
    const wrap = document.getElementById('bookmarkIframeWrap');
    if (wrap && origin && origin.iframeWrapParent) {
      wrap.style.pointerEvents = origin.iframeWrapPointerEvents || '';
      if (origin.iframeWrapNext && origin.iframeWrapNext.parentNode === origin.iframeWrapParent) {
        origin.iframeWrapParent.insertBefore(wrap, origin.iframeWrapNext);
      } else {
        origin.iframeWrapParent.appendChild(wrap);
      }
    }

    page.style.display = 'none';
    ViewProfile._windowOrigin = null;

    // 恢复打开前的页面（顶部结果条、内容区边距、底部导航高亮一并恢复）
    const pageIds = ['filterPage', 'analysisPage', 'randomPage', 'profilePage', 'excludePage'];
    const idx = pageIds.indexOf(origin ? origin.prevPageId : 'filterPage');
    if (typeof ViewFilter !== 'undefined' && ViewFilter.switchBottomNavUI) {
      ViewFilter.switchBottomNavUI(idx >= 0 ? idx : 0);
    }
  }
};