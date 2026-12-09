// v2.0.9 新增：requestIdleCallback polyfill + 业务层工具
// 原因：业务层 initGiongTab / initUltimateAlgorithm 中用 setTimeout(100/150ms) 推迟回测渲染，
//       这些 setTimeout 会在用户进入资料页时立即触发，与滚动争抢主线程。
//       改用 requestIdleCallback：浏览器空闲时才执行，用户滚动时不会被打断。
//       兼容：Safari 16.4 之前不支持，回退到 setTimeout(150ms)（行为与原来一致）
const _requestIdleCallback = window.requestIdleCallback || function(fn) {
  return setTimeout(function() {
    const start = Date.now();
    fn({
      didTimeout: false,
      timeRemaining: function() { return Math.max(0, 50 - (Date.now() - start)); }
    });
  }, 150);
};
// 业务层专用：在资料页初始化时调度的回测/重计算，统一走空闲回调
// 用法：Business._scheduleIdle(workFn) 返回一个可取消的 id
const _scheduleIdle = function(workFn) {
  return _requestIdleCallback(workFn, { timeout: 500 });
};
// v2.6.9 清理：_cancelIdleCallback polyfill 暂未使用（无对应取消场景），移除避免 ESLint 警告
// 需要时重新添加并暴露到 Business 命名空间


/**
 * 业务主入口（v2.6.10 重构：按业务域拆分）
 * 原 2558 行单文件已拆为：
 *   - business-exclude.js        排除号码 + 重叠号码
 *   - business-filter-scheme.js  方案管理 + 筛选持久化
 *   - business-analysis-page.js  分析页面（历史/全维度/生肖关联/倒计时）
 *   - business-zodiac-prediction.js  生肖预测/回测/Giong/终极算法
 *
 * 本文件仅保留：requestIdleCallback polyfill + Business 命名空间初始化 + 导航桥接
 */
const Business = {
  // 导航桥接（business-quick-nav.js 提供实现）
  // ====================== 导航相关（2026-06-13 拆分至 business/business-quick-nav.js）======================
  switchBottomNav: (index) => BusinessQuickNav.handleBottomNavClick(index),

  // 暴露空闲调度工具到命名空间（供资料页回测初始化使用）
  _scheduleIdle: _scheduleIdle,
};
