/**
 * 视图层：通用渲染工具（2026-06-08 重构提取）
 * 职责：抽取多个视图层文件中重复的 tab 切换/面板切换逻辑
 * 依赖方向：被各 view-*.js 调用
 * 红线：只做 DOM 操作、不做业务计算、不绑定事件
 */
const ViewCommon = {

  /**
   * 区域名 → CSS class 映射表（4 处共用，2026-06-09 重构合并；2026-06-10 新增 6 期短期窗口映射）
   */
  ZONE_CLASS_MAP: Object.freeze({
    '封顶区': 'zone-peak',
    '降权区': 'zone-high',
    '过热区': 'zone-ovht',
    '热号区': 'zone-mid',
    '活跃区': 'zone-active',
    '穿插区': 'zone-low',
    '冷号区': 'zone-wait',
    // V1.1 新增：6 期短期窗口区域（与同语义区域配色一致：同区域同色）
    '短过热': 'zone-peak', // ≥3次，极罕见 → 同「封顶区」色
    '短热号': 'zone-mid', // 2次，短期热 → 同「热号区」色
    '短穿插': 'zone-low', // 1次，偶尔穿插 → 同「穿插区」色
    '短冷号': 'zone-wait' // 0次，完全冷 → 同「冷号区」色
  }),

  /**
   * 获取区域对应的 CSS class
   * @param {string} zone - 区域名（如 '封顶区'）
   * @param {string} [fallback='zone-wait'] - 未匹配时的兜底 class
   * @returns {string}
   */
  getZoneClass: function(zone, fallback) {
    return ViewCommon.ZONE_CLASS_MAP[zone] || fallback || 'zone-wait';
  },

  /**
   * 命中率 → CSS class 映射（3 处共用，2026-06-09 重构合并）
   * @param {number} rate - 命中率（0-100）
   * @param {number} [high=70] - 高分阈值
   * @param {number} [mid=40] - 中分阈值
   * @returns {string} 'backtest-rate-high' / 'backtest-rate-mid' / 'backtest-rate-low'
   */
  getRateClass: function(rate, high, mid) {
    if (high === undefined) high = 70;
    if (mid === undefined) mid = 40;
    if (rate >= high) return 'backtest-rate-high';
    if (rate >= mid) return 'backtest-rate-mid';
    return 'backtest-rate-low';
  },

  // ============================================================
  // DOM 元素缓存机制（2026-06-09 性能优化）
  // ============================================================

  /**
   * DOM 元素缓存 Map（全局共享）
   * 避免重复调用 document.getElementById，提升 DOM 查询性能
   */
  _domCache: new Map(),

  /**
   * 获取缓存的 DOM 元素（性能优化：避免重复查询）
   * @param {string} id - 元素 ID
   * @returns {HTMLElement|null}
   */
  $: function(id) {
    if (!ViewCommon._domCache.has(id)) {
      const el = document.getElementById(id);
      if (el) ViewCommon._domCache.set(id, el);
    }
    return ViewCommon._domCache.get(id) || null;
  },

  /**
   * 批量获取 DOM 元素并返回对象
   * @param {string[]} ids - 元素 ID 数组
   * @returns {Object} id → 元素 的映射对象
   */
  $batch: function(ids) {
    const result = {};
    ids.forEach(function(id) {
      result[id] = ViewCommon.$(id);
    });
    return result;
  },

  /**
   * 清除指定 ID 的 DOM 缓存
   * @param {string} [id] - 元素 ID，不传则清空所有
   */
  clearDomCache: function(id) {
    if (id) {
      ViewCommon._domCache.delete(id);
    } else {
      ViewCommon._domCache.clear();
    }
  },

  // ============================================================
  // HTML 字符串数组拼接优化（2026-06-09 性能优化）
  // ============================================================

  /**
   * 创建 HTML 数组构建器（使用数组 join 替代字符串 + 拼接，性能更好）
   * @returns {{parts: string[], push: Function, toString: Function}}
   */
  createHtmlBuilder: function() {
    const parts = [];
    return {
      parts: parts,
      push: function(str) { parts.push(str); return this; },
      toString: function() { return parts.join(''); }
    };
  },

  /**
   * 渲染生肖静态卡片 HTML（4 处共用，2026-06-09 重构提取，原 ViewZodiacPrediction._renderZodiacCardHtml）
   * @param {string} zodiac 生肖名
   * @param {number} rank 排名
   * @param {string} cardClass 卡片 class（如 card-rank-1 / card-rank-other）
   * @param {string} emoji emoji
   * @param {string} [extraHtml] 可选的额外子元素 HTML（如评分）
   * @returns {string} 卡片 HTML
   */
  renderZodiacCardHtml: function(zodiac, rank, cardClass, emoji, extraHtml) {
    let html = '<div class="zodiac-static-card ' + cardClass + '">';
    html += '<div class="zodiac-static-rank">' + rank + '</div>';
    html += '<div class="zodiac-static-emoji">' + emoji + '</div>';
    html += '<div class="zodiac-static-name">' + zodiac + '</div>';
    if (extraHtml) html += extraHtml;
    html += '</div>';
    return html;
  },

  /**
   * 切换 4 个顶级 panel（main / predict / giong / ultimate）
   * 2026-06-09 从 view-zodiac-prediction.js 提取
   */
  switchZodiacPanel: function(tab) {
    ViewCommon.switchTabUI({
      tabSelector: '.zodiac-tab-btn',
      tabDataAttr: 'zodiacTab',
      panelMap: {
        main: 'zodiacMainPanel',
        predict: 'zodiacPredictPanel',
        giong: 'zodiacGiongPanel',
        ultimate: 'zodiacUltimatePanel',
        tongji: 'zodiacTongJiPanel'
      },
      navBtnSelector: '.nav-tab[data-page="random"]'
    }, tab);
  },

  /**
   * 通用 tab 切换（仅 DOM 操作）
   * @param {Object} config
   * @param {string} config.tabSelector - tab 按钮的选择器（如 '.analysis-tab-btn'）
   * @param {string} config.tabDataAttr - tab 按钮的 data 属性名驼峰形式（如 'analysisTab'）
   * @param {Object} config.panelMap - tab 名 → 面板 ID 映射（如 {history:'historyPanel'}）
   * @param {string} [config.navBtnSelector] - 快捷导航里同源子 tab 的选择器（可选）
   * @param {string} tab - 要切换的 tab 名
   */
  switchTabUI: function(config, tab) {
    const panelMap = config.panelMap || {};
    const tabs = Object.keys(panelMap);
    // 非法值兜底：使用第一个合法 tab
    if (tabs.indexOf(tab) < 0) tab = tabs[0];

    // 顶部 tab 按钮
    if (config.tabSelector && config.tabDataAttr) {
      document.querySelectorAll(config.tabSelector).forEach(function(btn) {
        btn.classList.toggle('active', btn.dataset[config.tabDataAttr] === tab);
      });
    }

    // 快捷导航里同源子 tab 按钮（如有）
    if (config.navBtnSelector) {
      document.querySelectorAll(config.navBtnSelector).forEach(function(btn) {
        btn.classList.toggle('active', btn.dataset.tabName === tab);
      });
    }

    // 面板切换（通过 ID 精确控制）
    Object.keys(panelMap).forEach(function(key) {
      const panel = document.getElementById(panelMap[key]);
      if (panel) panel.classList.toggle('active', key === tab);
    });
  },

  /**
   * 滑动卡片初始化（v2.0.8 重写：纯触屏版本）
   * 共用：ViewZodiacPredict.initPredSwiper / ViewZodiacGiong.initFreqSwiper
   * 2026-06-09 从 view-zodiac-predict.js 提取
   * 2026-06-22 重构：拆分纯触屏版 + 鼠标兼容版，移除红线 12（鼠标事件）
   *
   * 行为差异：
   *   - 默认 initSwiper：仅响应 touchstart/touchmove/touchend/touchcancel（移动端）
   *   - PC 调试需要鼠标拖拽时手动调用 initLegacySwiper（兼容 PC 浏览器测试场景）
   *
   * config 字段：
   *   - wrapperId: 容器 ID
   *   - cardSelector: 卡片选择器
   *   - dotsId / dotClass: 分页指示器
   *   - initialIndex: 初始索引
   *   - updateRef: 全局函数引用（用于外部切换）
   *   - dataAttr: [attrName, attrValue] 数据属性
   */
  _createSwiper: function(config) {
    return ViewCommon._createTouchSwiper(config);
  },

  /**
   * 纯触屏 swiper（v2.0.8 新增）
   * 仅使用 touchstart/touchmove/touchend/touchcancel，不含任何鼠标事件
   * 满足红线 12（禁止 mouseover/mouseenter/mouseleave 等鼠标事件）
   */
  _createTouchSwiper: function(config) {
    const w = document.getElementById(config.wrapperId);
    if (!w) return;
    if (w.dataset.swiperInit) return;
    w.dataset.swiperInit = '1';
    const cards = w.querySelectorAll(config.cardSelector);
    if (!cards || !cards.length) return;
    const state = ViewCommon._createSwiperState(w, config, cards.length);
    const slide = ViewCommon._slideSwiper.bind(null, state);
    const start = ViewCommon._touchSwiperStart.bind(null, state);
    const moveHandler = ViewCommon._touchSwiperMove.bind(null, state);
    const end = ViewCommon._touchSwiperEnd.bind(null, state);
    ViewCommon._bindTouchSwiper(w, start, moveHandler, end);
    w._cleanupSwiper = ViewCommon._cleanupTouchSwiper.bind(null, state, start, moveHandler, end);
    ViewCommon._setupSwiper(state, slide);
  },

  /**
   * 兼容鼠标 swiper（PC 调试用，v2.0.8 保留为可选）
   * ⚠️ 包含鼠标事件，仅用于 PC 浏览器调试；移动端正式环境请用 _createSwiper / _createTouchSwiper
   * 默认不调用此函数
   */
  _createLegacySwiper: function(config) {
    const w = document.getElementById(config.wrapperId);
    if (!w) return;
    if (w.dataset.swiperInit) return;
    w.dataset.swiperInit = '1';
    const cards = w.querySelectorAll(config.cardSelector);
    if (!cards || !cards.length) return;
    const state = ViewCommon._createSwiperState(w, config, cards.length);
    const slide = ViewCommon._slideSwiper.bind(null, state);
    const start = ViewCommon._legacySwiperStart.bind(null, state);
    const moveHandler = ViewCommon._legacySwiperMove.bind(null, state);
    const end = ViewCommon._legacySwiperEnd.bind(null, state);
    ViewCommon._bindLegacySwiper(w, start, moveHandler, end);
    w._cleanupSwiper = ViewCommon._cleanupLegacySwiper.bind(null, state, start, moveHandler, end);
    ViewCommon._setupSwiper(state, slide);
  },

  _createSwiperState: function(w, config, total) {
    return {
      w: w,
      config: config,
      total: total,
      idx: config.initialIndex || 0,
      sx: 0,
      cx: 0,
      dragging: false,
      lastT: 0,
      lastX: 0,
      lastY: 0,
      animTimer: null
    };
  },

  _setSwiperTransform: function(state, offsetPercent, animate) {
    if (animate) {
      state.w.style.transition = 'transform 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94)';
    } else {
      state.w.style.transition = 'none';
    }
    state.w.style.transform = 'translate3d(' + offsetPercent + '%, 0, 0)';
  },

  _updateSwiperDots: function(state) {
    const dc = document.getElementById(state.config.dotsId);
    if (!dc) return;
    const dots = dc.querySelectorAll('.' + state.config.dotClass);
    dots.forEach(function(d, di) { d.classList.toggle('active', di === state.idx); });
  },

  _slideSwiper: function(state, i, animate) {
    if (i < 0) i = 0;
    if (i >= state.total) i = state.total - 1;
    state.idx = i;
    if (state.animTimer) clearTimeout(state.animTimer);
    ViewCommon._setSwiperTransform(state, -i * 100, animate !== false);
    ViewCommon._updateSwiperDots(state);
    state.animTimer = setTimeout(function() {}, 320);
  },

  _touchSwiperStart: function(state, e) {
    const touch = e.touches && e.touches[0];
    if (!touch) return;
    if (!state.w.offsetWidth) return;
    state.dragging = true;
    state.w.style.transition = 'none';
    if (state.animTimer) clearTimeout(state.animTimer);
    state.sx = touch.clientX;
    state.cx = state.sx;
    state.lastX = state.sx;
    state.lastY = touch.clientY;
    state.lastT = Date.now();
  },

  _touchSwiperMove: function(state, e) {
    if (!state.dragging) return;
    const touch = e.touches && e.touches[0];
    if (!touch) return;
    const nowX = touch.clientX;
    const nowY = touch.clientY;
    const dx = Math.abs(nowX - state.lastX);
    const dy = Math.abs(nowY - state.lastY);
    if (e.cancelable !== false && dx > 2 && dx > dy) e.preventDefault();
    state.cx = nowX;
    state.lastX = nowX;
    state.lastY = nowY;
    state.lastT = Date.now();
    const d = state.sx - state.cx;
    const ww = state.w.offsetWidth;
    if (!ww) return;
    const offsetPercent = -(state.idx * 100) - (d / ww * 100);
    state.w.style.transform = 'translate3d(' + offsetPercent + '%, 0, 0)';
  },

  _getSwipedIndex: function(state, d, ad, vel, cardW) {
    const shouldSwipe = ad > cardW * 0.04 || (ad > cardW * 0.02 && vel > 0.12);
    if (!shouldSwipe) return state.idx;
    if (d > 0 && state.idx < state.total - 1) return state.idx + 1;
    if (d < 0 && state.idx > 0) return state.idx - 1;
    return state.idx;
  },

  _touchSwiperEnd: function(state, e) {
    if (!state.dragging) return;
    state.dragging = false;
    if (e.changedTouches && e.changedTouches.length) {
      state.cx = e.changedTouches[0].clientX;
    }
    const d = state.sx - state.cx;
    const ad = Math.abs(d);
    const elapsed = Math.max(Date.now() - state.lastT, 16);
    const vel = ad / elapsed;
    const ww = state.w.offsetWidth;
    if (!ww) { ViewCommon._slideSwiper(state, state.idx, true); return; }
    state.idx = ViewCommon._getSwipedIndex(state, d, ad, vel, ww / state.total);
    ViewCommon._slideSwiper(state, state.idx, true);
  },

  _getLegacyStartPoint: function(e) {
    if (e.type === 'mousedown') return { x: e.clientX, y: 0 };
    const touch = e.touches && e.touches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  },

  _getLegacyMovePoint: function(state, e) {
    if (e.type === 'mousemove') return { x: e.clientX, y: state.lastY };
    const touch = e.touches && e.touches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  },

  _legacySwiperStart: function(state, e) {
    const point = ViewCommon._getLegacyStartPoint(e);
    if (!point || !state.w.offsetWidth) return;
    state.dragging = true;
    state.w.style.transition = 'none';
    if (state.animTimer) clearTimeout(state.animTimer);
    state.sx = point.x;
    state.cx = state.sx;
    state.lastX = state.sx;
    state.lastY = point.y;
    state.lastT = Date.now();
  },

  _legacySwiperMove: function(state, e) {
    if (!state.dragging) return;
    const point = ViewCommon._getLegacyMovePoint(state, e);
    if (!point) return;
    const dx = Math.abs(point.x - state.lastX);
    const dy = Math.abs(point.y - state.lastY);
    if (e.type === 'touchmove' && e.cancelable !== false && dx > 2 && dx > dy) {
      e.preventDefault();
    }
    state.cx = point.x;
    state.lastX = point.x;
    state.lastY = point.y;
    state.lastT = Date.now();
    const d = state.sx - state.cx;
    const ww = state.w.offsetWidth;
    if (!ww) return;
    const offsetPercent = -(state.idx * 100) - (d / ww * 100);
    state.w.style.transform = 'translate3d(' + offsetPercent + '%, 0, 0)';
  },

  _legacySwiperEnd: function(state, e) {
    if (!state.dragging) return;
    state.dragging = false;
    if (e.type === 'touchend' && e.changedTouches && e.changedTouches.length) {
      state.cx = e.changedTouches[0].clientX;
    }
    const d = state.sx - state.cx;
    const ad = Math.abs(d);
    const elapsed = Math.max(Date.now() - state.lastT, 16);
    const vel = ad / elapsed;
    const ww = state.w.offsetWidth;
    if (!ww) { ViewCommon._slideSwiper(state, state.idx, true); return; }
    state.idx = ViewCommon._getSwipedIndex(state, d, ad, vel, ww / state.total);
    ViewCommon._slideSwiper(state, state.idx, true);
  },

  _bindTouchSwiper: function(w, start, moveHandler, end) {
    w.addEventListener('touchstart', start, { passive: true });
    w.addEventListener('touchmove', moveHandler, { passive: false });
    w.addEventListener('touchend', end, { passive: true });
    w.addEventListener('touchcancel', end, { passive: true });
  },

  _bindLegacySwiper: function(w, start, moveHandler, end) {
    ViewCommon._bindTouchSwiper(w, start, moveHandler, end);
    w.addEventListener('mousedown', start);
    w.addEventListener('mousemove', moveHandler);
    w.addEventListener('mouseup', end);
    w.addEventListener('mouseleave', end);
  },

  _cleanupTouchSwiper: function(state, start, moveHandler, end) {
    state.w.removeEventListener('touchstart', start);
    state.w.removeEventListener('touchmove', moveHandler);
    state.w.removeEventListener('touchend', end);
    state.w.removeEventListener('touchcancel', end);
    if (state.animTimer) clearTimeout(state.animTimer);
    delete state.w.dataset.swiperInit;
  },

  _cleanupLegacySwiper: function(state, start, moveHandler, end) {
    ViewCommon._cleanupTouchSwiper(state, start, moveHandler, end);
    state.w.removeEventListener('mousedown', start);
    state.w.removeEventListener('mousemove', moveHandler);
    state.w.removeEventListener('mouseup', end);
    state.w.removeEventListener('mouseleave', end);
  },

  _setSwiperUpdateRef: function(updateRef, slide) {
    if (!updateRef) return;
    if (updateRef.indexOf('.') === -1) {
      window[updateRef] = slide;
      return;
    }
    const parts = updateRef.split('.');
    let target = window;
    for (let i = 0; i < parts.length - 1; i++) target = target[parts[i]];
    target[parts[parts.length - 1]] = slide;
  },

  _setupSwiper: function(state, slide) {
    if (state.config.dataAttr) {
      state.w.setAttribute(state.config.dataAttr[0], state.config.dataAttr[1]);
    }
    ViewCommon._setSwiperUpdateRef(state.config.updateRef, slide);
    setTimeout(function() { slide(state.idx, false); }, 50);
  },

  // ============================================================
  // 通用回测弹窗模板（2026-06-09 提取，消除 4 个子标签页重复）
  // ============================================================

  /**
   * 显示回测弹窗（通用模板，大小/单双/五行/波色共用）
   * @param {Object} config
   * @param {string} config.modalId - 弹窗 ID
   * @param {string} config.title - 弹窗标题
   * @param {string} config.closeBtnId - 关闭按钮 ID
   * @param {string} [config.highlightColor] - 主题色（如 '#30D158', '#BF5AF2'）
   * @param {Object} config.backtestData - 回测数据
   *   - totalTests: 总期数
   *   - totalHits: 命中数
   *   - totalHitRate: 命中率
   *   - currentStreak: 当前连中
   *   - recentTests: 最近测试期数
   *   - recentHits: 最近命中数
   *   - recentHitRate: 最近命中率
   *   - details: 明细数组 [{ expect, isHit, predicted, actual, value }]
   * @param {Object} [config.labels] - 标签配置
   *   - predicted: '预测'
   *   - actual: '实际'
   * @param {Function} [config.formatValue] - 值格式化函数
   * @param {string} [config.footerNote] - 底部说明文案
   */
  showBacktestModal: function(config) {
    const existingModal = document.getElementById(config.modalId);
    if (existingModal) existingModal.remove();
    const overlay = ViewCommon._createBacktestOverlay(config.modalId);
    overlay.innerHTML = ViewCommon._renderBacktestHtml(config);
    document.body.appendChild(overlay);
    ViewCommon._bindBacktestClose(overlay, config.closeBtnId);
    ViewCommon._ensureBacktestAnimations();
  },

  _createBacktestOverlay: function(modalId) {
    const overlay = document.createElement('div');
    overlay.id = modalId;
    overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:10000;padding:20px;opacity:0;animation:fadeIn 0.25s ease forwards;';
    return overlay;
  },

  _renderBacktestHtml: function(config) {
    const bd = config.backtestData;
    const hl = config.highlightColor || 'var(--primary)';
    return '<div style="background:var(--card);border-radius:16px;width:100%;max-width:400px;max-height:80vh;overflow-y:auto;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,0.3);transform:scale(0.95);animation:scaleIn 0.25s ease forwards;">' +
      ViewCommon._renderBacktestHeader(config) +
      ViewCommon._renderBacktestSummary(bd, hl) +
      ViewCommon._renderBacktestStreak(bd, hl) +
      ViewCommon._renderBacktestDetails(config) +
      ViewCommon._renderBacktestFooter(config) + '</div>';
  },

  _renderBacktestHeader: function(config) {
    return '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">' +
      '<h3 style="font-size:17px;font-weight:700;color:var(--text);margin:0;">' + config.title + '</h3>' +
      '<button id="' + config.closeBtnId + '" style="background:none;border:none;font-size:24px;color:var(--sub-text);cursor:pointer;padding:4px 8px;line-height:1;">&times;</button></div>';
  },

  _renderBacktestSummary: function(bd, hl) {
    let html = '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:16px;">';
    html += '<div style="background:var(--bg-secondary);padding:12px;border-radius:12px;text-align:center;">';
    html += '<div style="font-size:11px;color:var(--sub-text);margin-bottom:4px;">总测试</div>';
    html += '<div style="font-size:20px;font-weight:700;color:var(--text);">' + bd.totalTests + '</div></div>';
    html += '<div style="background:' + hl + '1f;padding:12px;border-radius:12px;text-align:center;">';
    html += '<div style="font-size:11px;color:var(--sub-text);margin-bottom:4px;">命中</div>';
    html += '<div style="font-size:20px;font-weight:700;color:' + hl + ';">' + bd.totalHits + '</div></div>';
    html += '<div style="background:rgba(10,132,255,0.12);padding:12px;border-radius:12px;text-align:center;">';
    html += '<div style="font-size:11px;color:var(--sub-text);margin-bottom:4px;">命中率</div>';
    html += '<div style="font-size:20px;font-weight:700;color:' + hl + ';">' + bd.totalHitRate + '%</div></div>';
    return html + '</div>';
  },

  _renderBacktestStreak: function(bd, hl) {
    if (bd.currentStreak <= 0) return '';
    return '<div style="background:linear-gradient(135deg, ' + hl + '26, ' + hl + '14);border-left:3px solid ' + hl + ';padding:10px 12px;border-radius:8px;margin-bottom:16px;">' +
      '<div style="font-size:12px;color:var(--sub-text);">当前连中</div>' +
      '<div style="font-size:22px;font-weight:700;color:' + hl + ';">' + bd.currentStreak + ' 期 🔥</div></div>';
  },

  _renderBacktestDetails: function(config) {
    const bd = config.backtestData;
    const labels = config.labels || { predicted: '预测', actual: '实际' };
    let html = '<div style="margin-bottom:12px;">';
    html += '<div style="font-size:13px;font-weight:600;color:var(--text);margin-bottom:10px;">最近 ' + bd.recentTests + ' 期详情</div>';
    html += '<div style="display:flex;flex-direction:column;gap:6px;">';
    html += (bd.details || []).map(function(item) {
      return ViewCommon._renderBacktestDetail(item, config, labels);
    }).join('');
    return html + '</div></div>';
  },

  _renderBacktestDetail: function(item, config, labels) {
    const hitBg = item.isHit ? 'rgba(59,130,246,0.12)' : 'rgba(255,69,58,0.12)';
    const hitColor = item.isHit ? '#3B82F6' : '#FF453A';
    const hitIcon = '';
    const fmtVal = config.formatValue ? config.formatValue(item) : { pred: item.predicted, actual: item.actual };
    const predHtml = ViewCommon._renderBacktestPrediction(fmtVal);
    let html = '<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-radius:8px;background:' + hitBg + ';color:' + hitColor + ';">';
    html += '<span style="font-size:12px;font-weight:600;">' + item.expect + '期</span>';
    html += '<span style="font-size:14px;font-weight:700;">' + (item.actualNumber !== undefined ? item.actualNumber : '-') + '</span>';
    html += '<span style="display:flex;align-items:center;gap:4px;"><span style="font-size:12px;font-weight:600;color:var(--sub-text);">' + labels.predicted + ':</span>' + predHtml + '</span>';
    html += '<span style="font-size:12px;font-weight:600;">' + labels.actual + ':' + fmtVal.actual + '</span>';
    html += '<span style="font-size:16px;font-weight:700;">' + hitIcon + '</span></div>';
    return html;
  },

  _renderBacktestPrediction: function(fmtVal) {
    if (!Array.isArray(fmtVal.pred)) {
      return '<span style="font-size:12px;font-weight:600;">' + fmtVal.pred + '</span>';
    }
    return fmtVal.pred.map(function(p) {
      return ViewCommon._renderBacktestPredictionItem(p, fmtVal.actual);
    }).join('');
  },

  _renderBacktestPredictionItem: function(p, actual) {
    const HIT_COLOR = '#A78BFA';
    const pHit = p === actual;
    const pStyle = 'display:inline-block;padding:1px 5px;margin-right:3px;border-radius:3px;font-size:11px;font-weight:600;background:' +
      (pHit ? HIT_COLOR + '33' : 'rgba(255,255,255,0.08)') + ';color:' + (pHit ? HIT_COLOR : 'var(--text)') + ';';
    return '<span style="' + pStyle + '">' + p + '</span>';
  },

  _renderBacktestFooter: function(config) {
    const bd = config.backtestData;
    const note = config.footerNote ||
      '• 最近 ' + bd.recentTests + ' 期命中 <strong>' + bd.recentHits + '</strong> 次 (' + bd.recentHitRate + '%)<br>' +
      '• 数据仅供参考，不构成投资建议';
    return '<div style="background:var(--bg-secondary);padding:12px;border-radius:8px;margin-top:12px;">' +
      '<div style="font-size:11px;color:var(--sub-text);line-height:1.5;">' + note + '</div></div>';
  },

  _closeBacktestOverlay: function(overlay) {
    overlay.style.animation = 'fadeOut 0.2s ease forwards';
    const innerSwiper = overlay.querySelector('[data-swiper-init]');
    if (innerSwiper && typeof innerSwiper._cleanupSwiper === 'function') {
      innerSwiper._cleanupSwiper();
    }
    setTimeout(function() { overlay.remove(); }, 200);
  },

  _bindBacktestClose: function(overlay, closeBtnId) {
    const closeHandler = function() { ViewCommon._closeBacktestOverlay(overlay); };
    const closeBtn = document.getElementById(closeBtnId);
    if (closeBtn) closeBtn.addEventListener('click', closeHandler);
    overlay.addEventListener('click', function(e) { if (e.target === overlay) closeHandler(); });
  },

  _ensureBacktestAnimations: function() {
    if (document.getElementById('backtestModalAnimations')) return;
    const styleSheet = document.createElement('style');
    styleSheet.id = 'backtestModalAnimations';
    styleSheet.textContent = '@keyframes fadeIn{from{opacity:0}to{opacity:1}}@keyframes scaleIn{from{transform:scale(0.95)}to{transform:scale(1)}}@keyframes fadeOut{from{opacity:1}to{opacity:0}}';
    document.head.appendChild(styleSheet);
  },

  // ============================================================
  // 通用综合分析渲染模板（2026-06-09 提取，消除 4 个子标签页重复）
  // ============================================================

  /**
   * 渲染综合分析内容（大小/单双/五行/波色共用）
   * @param {Object} config
   * @param {Array} config.sequence - 序列数据 [{ value, type }] 或 [{ wuxing/color/size/type }]
   * @param {Object} [config.stats] - 统计数据对象 { '金': count, '木': count } 或数组
   * @param {number} [config.total] - 总期数，用于计算百分比
   * @param {Array} [config.patterns] - 规律特征 [{ type, count }]
   * @param {Object} [config.trend] - 趋势预测 { prediction, confidence, reason }
   * @param {string} config.trendAction - 趋势点击 action
   * @param {string} [config.typePrefix] - CSS class 前缀（如 'size-', 'oddeven-'）
   * @param {string} [config.valueKey] - 序列数据项中取值的 key（如 'wuxing', 'color'）
   * @param {Object} [config.colors] - 值到颜色的映射 { '金': '#FFD700', '木': '#22C55E' }
   * @returns {string} HTML
   */
  renderCombinedAnalysisContent: function(config) {
    if (!config || !config.sequence || config.sequence.length === 0) {
      return '<div style="padding:20px;text-align:center;color:var(--sub-text);">暂无数据</div>';
    }
    return ViewCommon._renderCombinedSequence(config) +
      ViewCommon._renderCombinedStats(config) +
      ViewCommon._renderCombinedPatterns(config) +
      ViewCommon._renderCombinedTrend(config);
  },

  _renderCombinedSequence: function(config) {
    const prefix = config.typePrefix || '';
    const valueKey = config.valueKey || 'value';
    const colors = config.colors || {};
    return '<div class="combined-sequence-row">' + config.sequence.slice().reverse().map(function(item) {
      const val = item[valueKey] || item.value || '';
      const color = colors[val] || '#999';
      const fg = Utils.getAccessibleTextColor(color);
      return '<span class="combined-seq-item ' + prefix + '-item" style="background:' + color + ';color:' + fg + ';">' + val + '</span>';
    }).join('') + '</div>';
  },

  _renderCombinedStats: function(config) {
    if (!config.stats || typeof config.stats !== 'object') return '';
    const statKeys = Object.keys(config.stats);
    if (statKeys.length === 0) return '';
    return '<div class="combined-stats-grid">' + statKeys.map(function(key) {
      return ViewCommon._renderCombinedStat(key, config);
    }).join('') + '</div>';
  },

  _renderCombinedStat: function(key, config) {
    const prefix = config.typePrefix || '';
    const colors = config.colors || {};
    const count = config.stats[key] || 0;
    const total = config.total || 1;
    const percent = total > 0 ? Math.round((count / total) * 100) : 0;
    const color = colors[key] || '#999';
    return '<div class="' + prefix + '-stat"><span class="' + prefix + '-name">' + key + '</span><span class="' + prefix + '-count">' + count + '</span><span class="' + prefix + '-bar-bg"><span class="' + prefix + '-bar-fill" style="width:' + percent + '%;background:' + color + ';"></span></span><span class="' + prefix + '-pct">' + percent + '%</span></div>';
  },

  _renderCombinedPatterns: function(config) {
    if (!config.patterns || config.patterns.length === 0) return '';
    const colors = config.colors || {};
    return '<div class="combined-patterns">' + config.patterns.map(function(p) {
      const pColor = colors[p.type.charAt(0)] || '#666';
      const pFg = Utils.getAccessibleTextColor(pColor);
      return '<span class="pattern-tag" style="background:' + pColor + ';color:' + pFg + ';">' + p.type + p.count + '</span>';
    }).join('') + '</div>';
  },

  _renderCombinedTrend: function(config) {
    if (config.trendTop3 && config.trendTop3.length > 0) {
      return ViewCommon._renderCombinedTrendList(config, config.trendTop3, 'top3', 'wuxing');
    }
    if (config.trendTop2 && config.trendTop2.length > 0) {
      return ViewCommon._renderCombinedTrendList(config, config.trendTop2, 'top2', 'color');
    }
    if (config.trend && config.trend.prediction !== '-') {
      return ViewCommon._renderCombinedSingleTrend(config);
    }
    return '';
  },

  _renderCombinedTrendList: function(config, items, suffix, valueKey) {
    let html = '<div class="combined-trend combined-trend-' + suffix + '" data-action="' + config.trendAction + '" style="cursor:pointer;">';
    html += items.map(function(item, idx) {
      return ViewCommon._renderCombinedTrendItem(item, idx, config, suffix, valueKey);
    }).join('');
    if (items[0] && items[0].reason) {
      html += '<span class="trend-reason">' + items[0].reason + '</span>';
    }
    return html + '</div>';
  },

  _renderCombinedTrendItem: function(item, idx, config, suffix, valueKey) {
    const value = item[valueKey] || item.prediction;
    if (!value || value === '-') return '';
    const prefix = config.typePrefix || '';
    const colors = config.colors || {};
    const color = colors[value] || '#999';
    const fg = Utils.getAccessibleTextColor(color);
    return '<span class="trend-predict ' + prefix + '-predict trend-' + suffix + '-item" data-idx="' + idx + '" style="background:' + color + ';color:' + fg + ';">' + value + '</span>' +
      '<span class="trend-conf trend-' + suffix + '-conf">' + item.confidence + '%</span>';
  },

  _renderCombinedSingleTrend: function(config) {
    const prefix = config.typePrefix || '';
    const colors = config.colors || {};
    const predColor = colors[config.trend.prediction] || '#999';
    const tFg = Utils.getAccessibleTextColor(predColor);
    let html = '<div class="combined-trend" data-action="' + config.trendAction + '" style="cursor:pointer;">';
    html += '<span class="trend-predict ' + prefix + '-predict" style="background:' + predColor + ';color:' + tFg + ';">' + config.trend.prediction + '</span>';
    html += '<span class="trend-conf">' + config.trend.confidence + '%</span>';
    if (config.trend.reason) html += '<span class="trend-reason">' + config.trend.reason + '</span>';
    return html + '</div>';
  },

  // ============================================================
  // 卡片 rank class 选择器（2026-06-24 新增）
  // 替代 view-zodiac-predict.js / view-zodiac-giong.js / view-zodiac-main.js /
  //         view-zodiac-ultimate.js 中 5 处 if-else 链 / 三元嵌套
  // ============================================================

  /**
   * 根据排名数字返回对应的卡片样式 class
   * 抽取原因：5 个视图文件中存在完全相同的判断逻辑
   *   - view-zodiac-predict.js:41-44（4 行 if-else 链）
   *   - view-zodiac-giong.js:180-183（4 行 if-else 链）
   *   - view-zodiac-main.js:75-78（4 行 if-else 链）
   *   - view-zodiac-ultimate.js:84（三元嵌套）
   *   - view-zodiac-ultimate.js:121（三元嵌套）
   *
   * CSS 对应（在 css/card.css 中定义）：
   *   - card-rank-1：金（第 1 名）
   *   - card-rank-2：银（第 2 名）
   *   - card-rank-3：铜（第 3 名）
   *   - card-rank-other：普通（第 4 名及以后）
   *
   * @param {number} rankNum - 排名数字（1-based）
   * @returns {string} CSS class 名
   *
   * @example
   *   ViewCommon.getRankCardClass(1);  // 'card-rank-1'
   *   ViewCommon.getRankCardClass(2);  // 'card-rank-2'
   *   ViewCommon.getRankCardClass(3);  // 'card-rank-3'
   *   ViewCommon.getRankCardClass(4);  // 'card-rank-other'
   *   ViewCommon.getRankCardClass(0);  // 'card-rank-other'（兜底）
   */
  getRankCardClass: function(rankNum) {
    if (rankNum === 1) return 'card-rank-1';
    if (rankNum === 2) return 'card-rank-2';
    if (rankNum === 3) return 'card-rank-3';
    return 'card-rank-other';
  },

  // ============================================================
  // 区域标签格式化：把「区域名」渲染成「区域名+次数区间」
  // 2026-08-14 新增：用户需求"标注每个区域实际的次数"
  // 例：12 期窗口的「冷号区」→「冷号区0」、「穿插区」→「穿插区1」
  // 2026-08-14 升级：用户进一步要求显示完整次数区间（如「冷号区0-1」、「封顶区8+」）
  // 数据来源：business-sliding-window.js 中 getZone6/12/24/36 的反向映射
  // 仅渲染格式化、不做业务计算（阈值表为常量查找表）
  // ============================================================

  /**
   * 区域名 → 该区域最低次数门槛 映射表（按窗口分组）
   *  - 6  期窗口（短窗口）：与 12/24/36 同区域共用颜色，因此不显示次数下限（业务语义是"出现 N 次"，无固定下限）
   *  - 12 期窗口：冷号区=0、穿插区=1、热号区=2、降权区=3、封顶区=4+
   *  - 24 期窗口：冷号区=0-1、穿插区=2、活跃区=3、热号区=4、过热区=5、降权区=6-7、封顶区=8+
   *  - 36 期窗口：冷号区=0-1、穿插区=2、活跃区=3-4、热号区=5-6、过热区=7-8、降权区=9-11、封顶区=12+
   *
   * 值为字符串时表示完整区间（含「下限- 上限」或「下限+」上限无穷）；
   * 值为数字时表示仅记录下限（用于 12 期窗口等单值映射）。
   */
  ZONE_RANGE_MAP: Object.freeze({
    '12': { '冷号区': 0, '穿插区': 1, '热号区': 2, '降权区': 3, '封顶区': '4+' },
    '24': { '冷号区': '0-1', '穿插区': 2, '活跃区': 3, '热号区': 4, '过热区': 5, '降权区': '6-7', '封顶区': '8+' },
    '36': { '冷号区': '0-1', '穿插区': 2, '活跃区': '3-4', '热号区': '5-6', '过热区': '7-8', '降权区': '9-11', '封顶区': '12+' }
  }),

  /**
   * 生成"区域 + 次数区间"的显示文本
   * @param {string} zone - 区域名（如 '冷号区' / '穿插区'）
   * @param {number|string} window - 窗口期数（6 / 12 / 24 / 36，传字符串或数字均可）
   * @returns {string} 形如 '冷号区0-1' / '穿插区2' / '封顶区8+'；窗口不支持或区域不在映射表时回退为原区域名
   *
   * @example
   *   ViewCommon.getZoneLabel('冷号区', 12);  // '冷号区0'
   *   ViewCommon.getZoneLabel('冷号区', 24);  // '冷号区0-1'
   *   ViewCommon.getZoneLabel('封顶区', 24);  // '封顶区8+'
   *   ViewCommon.getZoneLabel('穿插区', 36);  // '穿插区2'
   *   ViewCommon.getZoneLabel('短冷号', 6);   // '短冷号'（6 期窗口未提供次数区间）
   */
  getZoneLabel: function(zone, window) {
    if (!zone) return '';
    const winKey = String(window);
    const map = ViewCommon.ZONE_RANGE_MAP[winKey];
    if (!map) return zone; // 不支持的窗口（如 6 期）：原样返回
    const range = map[zone];
    if (range === undefined) return zone; // 区域不在映射表：原样返回
    return zone + range;
  }
};