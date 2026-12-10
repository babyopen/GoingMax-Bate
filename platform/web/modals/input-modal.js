const GIONGBETA_INPUT_MODAL = {
  _callback: null,
  _modal: null,
  _input: null,
  _title: null,

  init: () => {
    GIONGBETA_INPUT_MODAL._modal = document.createElement('div');
    GIONGBETA_INPUT_MODAL._modal.id = 'giongbeta-input-modal';
    GIONGBETA_INPUT_MODAL._modal.style.cssText = `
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
      z-index: 1000;
      opacity: 0;
      visibility: hidden;
      transition: opacity 0.25s ease, visibility 0.25s ease;
    `;
    GIONGBETA_INPUT_MODAL._modal.innerHTML = `
      <div id="giongbeta-modal-panel" style="
        background: var(--modal-bg, var(--card));
        border-radius: var(--modal-panel-radius, 20px);
        padding: 24px 20px;
        width: 85%;
        max-width: 340px;
        box-shadow: var(--modal-panel-shadow, 0 20px 60px rgba(0, 0, 0, 0.25));
        -webkit-backdrop-filter: blur(var(--modal-glass-blur, 30px)) saturate(var(--modal-glass-saturate, 1.8));
        backdrop-filter: blur(var(--modal-glass-blur, 30px)) saturate(var(--modal-glass-saturate, 1.8));
        border: 0.5px solid var(--border);
        transform: scale(0.95) translateY(10px);
        transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
      ">
        <div id="giongbeta-modal-title" style="
          font-size: 16px;
          font-weight: 600;
          color: var(--text);
          margin-bottom: 16px;
          text-align: center;
          letter-spacing: -0.01em;
        "></div>
        <input id="giongbeta-modal-input" type="text" style="
          width: 100%;
          padding: 12px 14px;
          border: 1px solid var(--border);
          border-radius: 12px;
          font-size: 14px;
          background: var(--bg);
          color: var(--text);
          box-sizing: border-box;
          outline: none;
          transition: border-color 0.2s ease, background 0.2s ease;
          font-family: inherit;
        " placeholder="输入要排除的号码，空格/逗号/顿号/引号/竖线/点/横线分隔">
        <div style="display: flex; gap: 10px; margin-top: 20px;">
          <button id="giongbeta-modal-cancel" style="
            flex: 1;
            padding: 12px;
            border: 1px solid var(--border);
            border-radius: 12px;
            background: transparent;
            color: var(--sub-text);
            font-size: 14px;
            font-weight: 500;
            cursor: pointer;
            transition: opacity 0.15s ease;
            -webkit-tap-highlight-color: transparent;
          ">取消</button>
          <button id="giongbeta-modal-confirm" style="
            flex: 1;
            padding: 12px;
            border: none;
            border-radius: 12px;
            background: var(--primary-bg);
            color: #fff;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            transition: opacity 0.15s ease;
            -webkit-tap-highlight-color: transparent;
          ">确定</button>
        </div>
      </div>
    `;
    document.body.appendChild(GIONGBETA_INPUT_MODAL._modal);

    GIONGBETA_INPUT_MODAL._title = document.getElementById('giongbeta-modal-title');
    GIONGBETA_INPUT_MODAL._input = document.getElementById('giongbeta-modal-input');

    document.getElementById('giongbeta-modal-cancel').addEventListener('click', () => {
      GIONGBETA_INPUT_MODAL.hide();
      if(GIONGBETA_INPUT_MODAL._callback) {
        GIONGBETA_INPUT_MODAL._callback(null);
        GIONGBETA_INPUT_MODAL._callback = null;
      }
    });

    document.getElementById('giongbeta-modal-confirm').addEventListener('click', () => {
      const value = GIONGBETA_INPUT_MODAL._input.value.trim();
      GIONGBETA_INPUT_MODAL.hide();
      if(GIONGBETA_INPUT_MODAL._callback) {
        GIONGBETA_INPUT_MODAL._callback(value);
        GIONGBETA_INPUT_MODAL._callback = null;
      }
    });

    GIONGBETA_INPUT_MODAL._modal.addEventListener('click', (e) => {
      if(e.target === GIONGBETA_INPUT_MODAL._modal) {
        GIONGBETA_INPUT_MODAL.hide();
        if(GIONGBETA_INPUT_MODAL._callback) {
          GIONGBETA_INPUT_MODAL._callback(null);
          GIONGBETA_INPUT_MODAL._callback = null;
        }
      }
    });

    // 输入框与按钮的按下反馈
    GIONGBETA_INPUT_MODAL._input.addEventListener('focus', () => {
      GIONGBETA_INPUT_MODAL._input.style.borderColor = 'var(--fg-ios-blue)';
    });
    GIONGBETA_INPUT_MODAL._input.addEventListener('blur', () => {
      GIONGBETA_INPUT_MODAL._input.style.borderColor = 'var(--border)';
    });

    const cancelBtn = document.getElementById('giongbeta-modal-cancel');
    const confirmBtn = document.getElementById('giongbeta-modal-confirm');
    cancelBtn.addEventListener('touchstart', () => { cancelBtn.style.opacity = '0.6'; });
    cancelBtn.addEventListener('touchend', () => { cancelBtn.style.opacity = '1'; });
    confirmBtn.addEventListener('touchstart', () => { confirmBtn.style.opacity = '0.85'; });
    confirmBtn.addEventListener('touchend', () => { confirmBtn.style.opacity = '1'; });
  },

  show: (title, placeholder = '', defaultValue = '', callback) => {
    if(!GIONGBETA_INPUT_MODAL._modal) {
      GIONGBETA_INPUT_MODAL.init();
    }

    GIONGBETA_INPUT_MODAL._title.innerText = title;
    GIONGBETA_INPUT_MODAL._input.placeholder = placeholder;
    GIONGBETA_INPUT_MODAL._input.value = defaultValue;
    GIONGBETA_INPUT_MODAL._callback = callback;

    GIONGBETA_INPUT_MODAL._modal.style.opacity = '1';
    GIONGBETA_INPUT_MODAL._modal.style.visibility = 'visible';
    GIONGBETA_INPUT_MODAL._modal.querySelector('#giongbeta-modal-panel').style.transform = 'scale(1) translateY(0)';

    setTimeout(() => {
      GIONGBETA_INPUT_MODAL._input.focus();
    }, 100);
  },

  hide: () => {
    if(!GIONGBETA_INPUT_MODAL._modal) return;

    GIONGBETA_INPUT_MODAL._modal.style.opacity = '0';
    GIONGBETA_INPUT_MODAL._modal.style.visibility = 'hidden';
    GIONGBETA_INPUT_MODAL._modal.querySelector('#giongbeta-modal-panel').style.transform = 'scale(0.95) translateY(10px)';
    GIONGBETA_INPUT_MODAL._input.value = '';
  }
};
