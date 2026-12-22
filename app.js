async function initApp() {
  try {
    // 0.3 原生状态栏与主题同步；Web 预览内部自动降级
    NativeBridge.initAppearance();

    // 0.4. 启动期预热号码→颜色/五行反查 Map（2026-07-04 性能优化 P2）
    //   必须在 Render.buildNumList() 之前调用；不影响任何外部行为
    if (typeof Utils !== 'undefined' && typeof Utils.prewarmNumMaps === 'function') {
      Utils.prewarmNumMaps();
    }

    // 1. 生成生肖数据
    Render.buildZodiacCycle();
    // 2. 生成号码基础数据
    Render.buildNumList();
    // 3. 初始化数据查询模块（打通所有数据关联）
    DataQuery.init();
    // 3.1 初始化主页卡片管理（2026-12-01 新增）
    //   - 加载卡片配置，注册自定义 group 到 StateManager，注入 DataQuery 号码映射
    //   - 必须在 initFilterPersistence 之前，确保自定义 group 的选中态能被恢复
    if (typeof BusinessCardManager !== 'undefined') {
      try { BusinessCardManager.init(); } catch (e) { console.warn('主页卡片管理初始化失败:', e); }
    }
    // 4. 渲染生肖标签
    Render.renderZodiacTags();
    // 5. 渲染号码选择标签
    Render.renderNumTags();
    // 6. 排除号码网格由第 15 步 Render.renderAll() 统一渲染，避免重复创建 49 个 DOM 节点（2026-06-21 性能优化）
    // 7. 加载本地存储的方案
    Storage.loadSavedFilters();
    // 7.1 加载本地存储的方案分组（2026-06-20 新增）
    Business.FilterGroup.loadGroupsFromStorage();
    // 7.2 如果有当前激活分组，将分组的快照覆盖 state（覆盖 savedFilters 等）
    try {
      const s = StateManager._state;
      if (s.currentGroupId) {
        const target = (s.filterGroups || []).find(g => g && g.id === s.currentGroupId);
        if (target) {
          // 委托 FilterGroup.applyGroupSnapshot 应用快照（含 DOM 同步）
          Business.FilterGroup.applyGroupSnapshot(target);
        }
      }
    } catch (e) {
      console.warn('分组快照应用失败:', e);
    }
    // 7.3 加载本地存储的用户书签（2026-07-04 新增）
    if (typeof BusinessBookmark !== 'undefined') {
      BusinessBookmark.initBookmarks();
    }
    // 7.4 初始化系统设置页（2026-11-30 新增）
    //   - BusinessSettings.init 读取本地设置并生成草稿
    //   - ViewSettings.mount 渲染设置页骨架并应用已保存主题
    if (typeof BusinessSettings !== 'undefined' && typeof ViewSettings !== 'undefined') {
      try {
        BusinessSettings.init();
        ViewSettings.mount();
        ViewSettings.applyAppearance(BusinessSettings.getSaved());
        NativeBridge.checkLocalVersionNotice();
      } catch (e) {
        console.warn('系统设置初始化失败:', e);
      }
    }
    // 8. 加载历史记录缓存
    //   2026-07-04 性能优化 P5：仅写 state 不渲染视图，renderHistoryViews() 推迟到首次进入分析/资料页
    Business.loadHistoryCache();
    // 9. 渲染方案列表
    Render.renderFilterList();
    // 9.1 渲染方案分组标签栏（2026-06-20 新增）
    ViewFilterGroup.render();
    // 10. 初始化快捷导航（主页默认 filter 页签）
    ViewFilter.refreshQuickNav('filter');
    // 10.1 注入主页生肖卡片的"复制已选生肖"按钮（仅主页生肖卡片，不影响其它页面）
    ViewFilter.injectZodiacCopyBtn();
    // 10.1.1 给主页生肖卡片施加 CSS 液态玻璃质感（动态注入，不改 HTML / 只读 CSS）
    ViewFilter.applyZodiacGlass();
    // 10.2 注入分析页的"直播"按钮（在"刷新历史"按钮旁边）
    if (typeof ViewAnalysis !== 'undefined' && typeof ViewAnalysis.injectLiveBtn === 'function') {
      ViewAnalysis.injectLiveBtn();
    }
    // 11. 初始化事件绑定
    EventBinder.init();
    // 12. 启动分析页面倒计时和自动刷新检查
    Business.startCountdown();
    Business.checkDrawTimeLoop();
    // 12.1 拉取真实开奖时刻（live2 接口，主备双域名）
    //   - 异步执行，不阻塞首屏；失败时倒计时保持硬编码回退
    //   - 成功后 syncDrawTime 内部会重启 startCountdown，切换到真实时刻
    try { Business.syncDrawTime(); } catch(e) { console.warn('同步开奖时刻失败:', e); }
    // 13. 后台静默更新历史数据
    Business.refreshHistory(true);
    // 14. 新增：初始化当前主页临时筛选状态持久化（必须在 renderAll 之前完成恢复）
    Business.initFilterPersistence();
    // 14.1 清理已删除自定义卡片的残留选中状态（loadCurrentFilter 可能带回孤儿 group）
    if (typeof BusinessCardManager !== 'undefined') {
      try { BusinessCardManager.applyToRuntime(); } catch (e) { console.warn('卡片运行时清理失败:', e); }
    }
    // 14.1 新增：注册方案分组的兜底持久化（iOS WebView 切后台/页面隐藏时立即保存分组数据）
    //   由入口层注册 window/document 事件（业务层不能直接使用 window/document）
    // v2.0.8 重构：同时 flush 分组 + 当前筛选状态（共用一个监听器）
    // v2.0.9 修复：同时注册 storage 事件监听器，跨标签页同步 LRU 缓存
    (function initFilterGroupFlushPersist() {
      const flush = function() {
        try { Business.FilterGroup._persistGroups(); } catch(_) {}
        try { if (Business._flushCurrentFilter) Business._flushCurrentFilter(); } catch(_) {}
      };
      window.addEventListener('pagehide', flush);
      document.addEventListener('visibilitychange', function() {
        if(document.visibilityState === 'hidden') flush();
      });
      // v2.0.9 新增：storage 事件监听器（跨标签页同步）
      // 1) 同步方案分组和筛选状态
      // 2) 同步滑动窗口 LRU 缓存（由业务层提供处理函数）
      window.addEventListener('storage', function(e) {
        const key = e && e.key;
        const keys = (typeof Storage !== 'undefined' && Storage.KEYS) ? Storage.KEYS : null;
        if (!key || !keys || key === keys.FILTER_GROUPS || key === keys.CURRENT_GROUP_ID) {
          try { Business.FilterGroup._persistGroups(); } catch(_) {}
        }
        if (!key || !keys || key === keys.CURRENT_FILTER) {
          try { if (Business._flushCurrentFilter) Business._flushCurrentFilter(); } catch(_) {}
        }
        // 调用滑动窗口业务层提供的处理函数同步 LRU 缓存
        try {
          if (typeof BusinessSlidingWindow !== 'undefined' && typeof BusinessSlidingWindow._handleStorageEvent === 'function') {
            BusinessSlidingWindow._handleStorageEvent(e);
          }
        } catch(_) {}
      });
    })();
    // 14.2 应用主页卡片配置到主页（显隐 / 排序 / 自定义卡片 DOM），必须在 renderAll 之前
    if (typeof ViewCardManager !== 'undefined') {
      try { ViewCardManager.applyToHome(); } catch (e) { console.warn('主页卡片应用失败:', e); }
    }
    // 15. 重新渲染一次以反映从 localStorage 恢复的筛选状态
    Render.renderAll();
    // 15.1 启动链路降级（2026-07-04 性能优化 P0）：
    //   把"非关键渲染 + 数据延迟加载"挪到 idle 帧，让遮罩尽快消失、主页立即可交互
    //   关键渲染（renderResult / renderTagStatus / renderExcludeGrid 已在 15 完成）保留同步
    scheduleIdleStartupTail();

    // 15.2 注册原生返回键行为（Android）：先关闭内嵌 iframe，再退回上一个底部标签，最后交还系统退出
    //   入口层负责组装具体行为，平台层只提供分发通道
    NativeBridge.registerNativeBackHandler(handleNativeBack);
    NativeBridge.listenNativeBack();
    NativeBridge.notifyAppReady();

    // 16. 隐藏加载遮罩
    Render.hideLoading();

    // 16.1 登录门禁检查（未登录显示全屏登录页，必须登录后才能使用）
    if (typeof BusinessAuth !== 'undefined' && typeof ViewAuth !== 'undefined') {
      BusinessAuth.init();
      ViewAuth.mountGate();
      if (!BusinessAuth.isAuthenticated()) {
        ViewAuth.showGate(true);
      } else {
        ViewAuth.showGate(false);
        BusinessAuth.restoreSession().then((res) => {
          if (!res || !res.authenticated) {
            ViewAuth.showGate(true);
            if (res && res.error) ViewAuth.setError(res.error);
          } else if (typeof ViewSettings !== 'undefined' && ViewSettings.refreshAccountCard) {
            ViewSettings.refreshAccountCard();
          }
        }).catch(() => {});
      }
    }

    // 17. 同步顶部版本号显示（2026-06-28 用户需求：迭代版本号）
    //   index.html 中 .top-title 最后一个 span 硬编码了版本号文本（受宪法保护不能改 HTML），
    //   此处用 CONFIG.VERSION 作为单一数据源在启动时动态注入，
    //   后续升级版本只需改 core/config.js 的 VERSION 字段即可，无需再改 HTML
    if(typeof CONFIG !== 'undefined' && CONFIG.VERSION) {
      const versionSpan = document.querySelector('.top-title > span:last-child');
      if(versionSpan) versionSpan.textContent = 'v' + CONFIG.VERSION;
    }

    console.log(`Gemini v${CONFIG.VERSION} 初始化完成，当前农历生肖：${StateManager._state.currentZodiac}`);
  } catch(e) {
    console.error('应用初始化失败', e);
    Toast.show('页面初始化失败，请刷新重试');
    Render.hideLoading();
  }
}

/**
 * 判断弹窗元素当前是否处于可见状态
 * @param {HTMLElement|null} el - 弹窗根元素
 * @returns {boolean} 是否可见
 */
function _isModalElementVisible(el) {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  return true;
}

/**
 * 原生返回键的统一处理（入口层组装：弹窗 → 内嵌 iframe → 底部标签 → 交还系统）
 * @returns {boolean} true 表示已消费返回键
 */
function handleNativeBack() {
  // 1) 优先关闭当前可见的全局弹窗（按顶层交互优先级）
  const modalCandidates = [
    typeof GIONGBETA_CONFIRM_MODAL !== 'undefined' ? GIONGBETA_CONFIRM_MODAL : null,
    typeof GIONGBETA_INPUT_MODAL !== 'undefined' ? GIONGBETA_INPUT_MODAL : null,
    typeof LiveModal !== 'undefined' ? LiveModal : null,
    typeof ImpossibleBacktrackModal !== 'undefined' ? ImpossibleBacktrackModal : null,
    typeof LevelPredictModal !== 'undefined' ? LevelPredictModal : null,
    typeof UnrecSourceModal !== 'undefined' ? UnrecSourceModal : null,
    typeof ZodiacStatModal !== 'undefined' ? ZodiacStatModal : null,
    typeof ZoneChangeModal !== 'undefined' ? ZoneChangeModal : null
  ];
  for (let i = 0; i < modalCandidates.length; i++) {
    const modalObj = modalCandidates[i];
    if (modalObj && modalObj._modal && typeof modalObj.hide === 'function' && _isModalElementVisible(modalObj._modal)) {
      modalObj.hide();
      return true;
    }
  }

  // 1.1) 静态 DOM 弹窗（尾数回测、批量选择）
  const tailModal = document.getElementById('tailBacktestModal');
  if (tailModal && _isModalElementVisible(tailModal)) {
    tailModal.style.display = 'none';
    return true;
  }
  const batchModal = document.getElementById('batchModal');
  if (batchModal && _isModalElementVisible(batchModal)) {
    const closeBtn = batchModal.querySelector('[data-action="closeBatchModal"]');
    if (closeBtn) closeBtn.click();
    else batchModal.classList.remove('show', 'active');
    return true;
  }

  // 2) 浏览页内嵌 iframe 正在显示：优先关闭 iframe
  const wrap = document.getElementById('bookmarkIframeWrap');
  if (wrap && wrap.style.display === 'block') {
    if (typeof ViewBookmark !== 'undefined' && ViewBookmark.closeIframe) {
      ViewBookmark.closeIframe();
      return true;
    }
  }
  // 3) 非主页标签：退回上一个底部标签
  if (typeof BusinessQuickNav !== 'undefined' && BusinessQuickNav._currentBottomNavIndex > 0) {
    const target = BusinessQuickNav._currentBottomNavIndex - 1;
    if (typeof Business !== 'undefined' && Business.switchBottomNav) {
      Business.switchBottomNav(target);
    }
    return true;
  }
  // 4) 已在主页：交还系统（退出应用）
  return false;
}

/**
 * 启动链路尾部非关键任务调度到浏览器空闲帧执行（2026-07-04 性能优化 P0）
 *
 * 设计原则：
 *   - 不修改任何 state / CONST，只调度已知为"非首屏关键"的纯渲染工作
 *   - 不引入任何新交互：仅在空闲帧预渲染 history 视图，用户首次进入分析/资料页时几乎零延迟
 *   - 完全等价于原版"启动时立即执行"——用户首屏可见性 100% 保持
 *   - Safari 16.4 之前 fallback 到 setTimeout(150ms)，不影响主线程立即性
 *
 * 为什么不在 app.js 顶部改：
 *   - 头部修改会冲击 P0 验收标准（同步链路必须保持遮罩立即消失）
 *   - 集中尾部调度更便于一次 review + 保留逐行解释
 */
function scheduleIdleStartupTail() {
  const _ric = window.requestIdleCallback || function(fn) {
    return setTimeout(function() {
      const start = Date.now();
      fn({
        didTimeout: false,
        timeRemaining: function() { return Math.max(0, 50 - (Date.now() - start)); }
      });
    }, 150);
  };

  // 单一调度点：把"启动后立即做但非关键"的渲染压到空闲帧
  _ric(function() {
    try {
      // 分析/资料页视图预热：
      //    - 启动期不再同步 8 个 render（已迁移到 initAnalysisPage 与首切 renderHistoryViews）
      //    - 此处提供 idle 帧内的"提前预渲染"，用户首次进入相关页面时几乎零延迟
      //    - 仅当 historyData 已在 state（来自 loadHistoryCache 写 state）时执行，避免空数据
      if (typeof Business !== 'undefined' && typeof Business.renderHistoryViews === 'function') {
        const histData = typeof BusinessCommonData !== 'undefined'
          ? BusinessCommonData.getHistoryData(StateManager._state)
          : null;
        if (histData && histData.length) {
          // scope='analysis'：在 idle 里把"分析页/主页"那一组视图渲染好，避免切页时闪空
          Business.renderHistoryViews('analysis');
        }
      }
    } catch (e) {
      // 静默兜底，绝不阻塞交互
      if (typeof console !== 'undefined') console.warn('[App] 启动尾帧调度失败:', e);
    }
  }, { timeout: 1000 });
}

// 页面加载完成后启动应用
window.addEventListener('DOMContentLoaded', initApp);
