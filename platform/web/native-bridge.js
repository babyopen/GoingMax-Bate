/**
 * 平台层：Capacitor 原生能力的安全适配。
 * 浏览器或插件不可用时静默降级，不参与业务计算。
 */
const NativeBridge = {
  _appearanceInitialized: false,
  _nativeBackHandler: null,
  _backListenerAttached: false,

  /**
   * 安全读取通知偏好（未初始化时回退到默认值）
   * @private
   */
  _isNotifEnabled: function(key, fallback) {
    try {
      if (typeof BusinessSettings !== 'undefined' && typeof BusinessSettings.getSaved === 'function') {
        const saved = BusinessSettings.getSaved();
        if (saved && saved.notifications && typeof saved.notifications[key] === 'boolean') {
          return saved.notifications[key];
        }
      }
    } catch (_) {
      // ignore
    }
    return fallback;
  },

  lightImpact: function() {
    if (!NativeBridge._isNotifEnabled('vibration', true)) return;
    try {
      if (typeof capacitorHaptics !== 'undefined' && capacitorHaptics.Haptics) {
        const style = capacitorHaptics.ImpactStyle.Light;
        Promise.resolve(capacitorHaptics.Haptics.impact({ style: style })).catch(function() {});
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(10);
      }
    } catch (_) {
      // Web 预览不支持触觉时忽略。
    }
  },

  /**
   * 播放轻柔提示音（Web Audio API 合成，零外部音频依赖）
   */
  playAlertSound: function() {
    if (!NativeBridge._isNotifEnabled('sound', true)) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = NativeBridge._audioCtx || (NativeBridge._audioCtx = new AudioCtx());
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(function() {});
      }
      const now = ctx.currentTime;
      [660, 880].forEach(function(freq, idx) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.12);
        gain.gain.setValueAtTime(0.001, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.12 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.24);
      });
    } catch (_) {
      // 浏览器自动播放策略拦截或不支持时静默忽略。
    }
  },

  /**
   * 新一期开奖结果提醒（受 drawAlert / sound / vibration 偏好控制）
   * @param {Object} item - 最新开奖数据项
   */
  notifyDrawResult: function(item) {
    if (!item || !NativeBridge._isNotifEnabled('drawAlert', true)) return;
    const expect = item.expect || '--';
    const codes = String(item.openCode || '').split(',');
    const te = codes.length >= 7 ? codes[6] : '';
    const msg = te ? ('第 ' + expect + ' 期已开奖，特码 ' + te) : ('第 ' + expect + ' 期已开奖');

    try {
      if (typeof Toast !== 'undefined' && typeof Toast.show === 'function') {
        Toast.show(msg);
      }
    } catch (_) {}

    NativeBridge.playAlertSound();
    NativeBridge.lightImpact();

    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Gemini 开奖提醒', { body: msg });
      }
    } catch (_) {}
  },

  /**
   * 检查本地版本更新提醒（受 notifications.marketing 偏好控制）
   * 注：远程活动推送需接入 APNs/FCM 服务端，本地仅处理版本更新提示。
   */
  checkLocalVersionNotice: function() {
    if (!NativeBridge._isNotifEnabled('marketing', false)) return;
    try {
      const version = (typeof CONFIG !== 'undefined' && CONFIG.VERSION) ? String(CONFIG.VERSION) : '';
      if (!version || typeof localStorage === 'undefined') return;
      const key = 'lastSeenAppVersion';
      const prev = localStorage.getItem(key);
      if (prev && prev !== version) {
        if (typeof Toast !== 'undefined' && typeof Toast.show === 'function') {
          Toast.show('已更新至 v' + version);
        }
        NativeBridge.playAlertSound();
      }
      localStorage.setItem(key, version);
    } catch (_) {}
  },

  /**
   * 注册原生返回键处理器（由入口层组装具体行为，平台层不感知页面业务）
   * @param {Function} handler - 返回 true 表示已消费返回键
   */
  registerNativeBackHandler: function(handler) {
    NativeBridge._nativeBackHandler = typeof handler === 'function' ? handler : null;
  },

  /**
   * 供原生层调用的返回键分发入口
   * @returns {boolean} 是否已消费返回键
   */
  handleNativeBack: function() {
    if (!NativeBridge._nativeBackHandler) return false;
    try {
      return NativeBridge._nativeBackHandler() === true;
    } catch (_) {
      return false;
    }
  },

  /**
   * 监听 Android 硬件返回键（Capacitor App 插件）。
   * 插件不可用（浏览器预览 / iOS）时静默跳过。
   */
  listenNativeBack: function() {
    if (NativeBridge._backListenerAttached) return;
    if (typeof capacitorApp === 'undefined' || !capacitorApp.App) return;
    NativeBridge._backListenerAttached = true;
    try {
      Promise.resolve(capacitorApp.App.addListener('backButton', function() {
        if (!NativeBridge.handleNativeBack()) {
          try { capacitorApp.App.exitApp(); } catch (_) {}
        }
      })).catch(function() {});
    } catch (_) {
      // 插件不可用时忽略。
    }
  },

  syncStatusBar: function(isDark) {
    try {
      if (typeof capacitorStatusBar === 'undefined' || !capacitorStatusBar.StatusBar) return;
      const StatusBar = capacitorStatusBar.StatusBar;
      const Style = capacitorStatusBar.Style;
      // Capacitor 约定：Style.Dark = 深色背景上的浅色/白色文字；Style.Light = 浅色背景上的深色文字
      Promise.resolve(StatusBar.setStyle({
        style: isDark ? Style.Dark : Style.Light
      })).catch(function() {});
    } catch (_) {
      // Web 预览没有 StatusBar 实现。
    }
  },

  initAppearance: function() {
    if (NativeBridge._appearanceInitialized || typeof document === 'undefined') return;
    NativeBridge._appearanceInitialized = true;

    const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const update = function() {
      const theme = document.documentElement.getAttribute('data-theme');
      const isDark = theme === 'dark' || (!theme && !!media && media.matches);
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
      NativeBridge.syncStatusBar(isDark);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', isDark ? '#000000' : '#F2F2F7');
    };

    if (media) {
      if (media.addEventListener) media.addEventListener('change', update);
      else if (media.addListener) media.addListener(update);
    }
    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(update);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme']
      });
    }
    update();
  }
};
