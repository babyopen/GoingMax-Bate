/**
 * 未推荐生肖 - 「查看来源」弹窗（platform 层）
 * 用于展示 ①②③ 各源推荐与合并去重数据
 * 接收纯 html 内容（由视图层拼接），弹窗本身只负责壳与显隐
 */
const UnrecSourceModal = {
  _modal: null,

  init: () => {
    if (UnrecSourceModal._modal) return;

    UnrecSourceModal._modal = document.createElement('div');
    UnrecSourceModal._modal.id = 'unrec-source-modal';
    UnrecSourceModal._modal.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.45);
      -webkit-backdrop-filter: blur(8px);
      backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1001;
      opacity: 0;
      visibility: hidden;
      transition: opacity 0.25s ease, visibility 0.25s ease;
    `;
    UnrecSourceModal._modal.innerHTML = `
      <div id="unrec-source-panel" style="
        background: var(--modal-bg, var(--card));
        border-radius: var(--modal-panel-radius, 20px);
        padding: 20px;
        width: 90%;
        max-width: 360px;
        max-height: 80vh;
        overflow-y: auto;
        box-shadow: var(--modal-panel-shadow, 0 20px 60px rgba(0, 0, 0, 0.25));
        -webkit-backdrop-filter: blur(var(--modal-glass-blur, 30px)) saturate(var(--modal-glass-saturate, 1.8));
        backdrop-filter: blur(var(--modal-glass-blur, 30px)) saturate(var(--modal-glass-saturate, 1.8));
        border: 0.5px solid var(--border);
        transform: scale(0.95) translateY(10px);
        transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
      ">
        <div style="
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 16px;
          padding-bottom: 12px;
          border-bottom: 1px solid var(--border);
        ">
          <div id="unrec-source-title" style="
            font-size: 18px;
            font-weight: 600;
            color: var(--text);
            letter-spacing: -0.01em;
          "></div>
          <button id="unrec-source-close" style="
            background: none;
            border: none;
            font-size: 24px;
            color: var(--sub-text);
            cursor: pointer;
            padding: 0;
            width: 32px;
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 50%;
            -webkit-tap-highlight-color: transparent;
          ">×</button>
        </div>
        <div id="unrec-source-content"></div>
        <div style="display: flex; gap: 12px; margin-top: 20px;">
          <button id="unrec-source-confirm" style="
            flex: 1;
            padding: 12px;
            border: none;
            border-radius: 12px;
            background: var(--primary-bg);
            color: #fff;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            -webkit-tap-highlight-color: transparent;
          ">关闭</button>
        </div>
      </div>
    `;
    document.body.appendChild(UnrecSourceModal._modal);

    document.getElementById('unrec-source-close').addEventListener('click', UnrecSourceModal.hide);
    document.getElementById('unrec-source-confirm').addEventListener('click', UnrecSourceModal.hide);
    UnrecSourceModal._modal.addEventListener('click', function(e) {
      if (e.target === UnrecSourceModal._modal) UnrecSourceModal.hide();
    });
  },

  /**
   * 显示「查看来源」弹窗
   * @param {string} title - 弹窗标题
   * @param {string} html  - 已拼接好的内容 html（由视图层生成）
   */
  show: function(title, html) {
    if (!UnrecSourceModal._modal) UnrecSourceModal.init();
    document.getElementById('unrec-source-title').innerText = title || '查看来源';
    document.getElementById('unrec-source-content').innerHTML = html || '';
    UnrecSourceModal._modal.style.opacity = '1';
    UnrecSourceModal._modal.style.visibility = 'visible';
    UnrecSourceModal._modal.querySelector('#unrec-source-panel').style.transform = 'scale(1) translateY(0)';
  },

  hide: () => {
    if (!UnrecSourceModal._modal) return;
    UnrecSourceModal._modal.style.opacity = '0';
    UnrecSourceModal._modal.style.visibility = 'hidden';
    UnrecSourceModal._modal.querySelector('#unrec-source-panel').style.transform = 'scale(0.95) translateY(10px)';
  }
};
