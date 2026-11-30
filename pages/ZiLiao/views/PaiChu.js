/**
 * 视图层：排除页（v2.0.9 新增）
 * @namespace ViewExclude
 * 职责：只做 DOM 操作，不包含业务计算
 * 依赖方向：被 business/ 调用（business → views，上层→下层）
 *
 * 文件拆分原则：
 * - 排除页 1 个页面 = 1 个子目录
 * - 当前只有 view-exclude.js 共享逻辑，后续如需拆分多个标签页，
 *   命名为 view-exclude-<tabname>.js 即可
 *
 * v2.1.0 新增：作为按需加载入口，引导 view-impossible.js 的脚本注入
 * （避免修改 index.html 已有的 script 引入列表——遵循项目宪法 HTML 保护）
 *
 * 当前内容：仅渲染占位空状态，后续扩展：
 * - 号码排除（已存在的 mod-exclude 卡片可平移过来）
 * - 多维排除（生肖+波色+五行+尾数 组合）
 * - 智能排除（基于历史数据的反推排除）
 */
// eslint-disable-next-line no-unused-vars -- 顶层模块定义，供跨文件通过 window.ViewExclude 引用
const ViewExclude = {
  /** v2.1.0 新增：按需加载 guard，幂等保证只加载一次 */
  _impossibleLoaderPromise: null,

  /**
   * 加载 view-impossible.js（v2.1.0 按需加载入口）。
   * 由 initGiongTab 调用前异步预热；也支持重复调用幂等返回同一 Promise。
   * @returns {Promise<void>}
   */
  ensureImpossibleLoaded: function() {
    const self = this;
    if (typeof ViewImpossible !== 'undefined') return Promise.resolve();
    if (self._impossibleLoaderPromise) return self._impossibleLoaderPromise;

    self._impossibleLoaderPromise = new Promise(function(resolve, reject) {
      const s = document.createElement('script');
      s.src = 'pages/ZiLiao/views/BuKeNeng.js';
      s.async = true;
      s.onload = function() {
        resolve();
      };
      s.onerror = function() {
        self._impossibleLoaderPromise = null;
        reject(new Error('加载 view-impossible.js 失败'));
      };
      document.head.appendChild(s);
    });
    return self._impossibleLoaderPromise;
  }
};
