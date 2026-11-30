/**
 * 视图层：我的（Profile）页面渲染
 * @namespace ViewProfile
 * 职责：只做 DOM 渲染，动态注入到已有面板，不修改 index.html 已有 DOM
 * 依赖方向：被 event.js 调用（事件层 → 视图层）
 * 红线：不调用业务层、不做计算、不绑定事件
 */
const ViewProfile = {

  /**
   * 切换『我的』页面子 tab 的 UI（仅渲染 DOM，不做业务）
   * @param {string} tab - mine
   */
  switchProfileTabUI: function(tab) {
    // 2026-11-30 调整：「我的」页为空白页，不再注入书签卡片
    ViewCommon.switchTabUI({
      tabSelector: '#settingsPage .zodiac-tab-btn[data-profile-tab]',
      tabDataAttr: 'profileTab',
      panelMap: {
        mine: 'profileMinePanel'
      },
      navBtnSelector: '.nav-tab[data-page="settings"]'
    }, tab);
  }
};

window.ViewProfile = ViewProfile;
