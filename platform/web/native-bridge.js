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

  /**
   * 获取原生本地通知插件实例（Web 预览不可用时返回 null）
   * @private
   */
  _getLocalNotifications: function() {
    try {
      if (typeof capacitorLocalNotifications !== 'undefined' && capacitorLocalNotifications.LocalNotifications) {
        return capacitorLocalNotifications.LocalNotifications;
      }
    } catch (_) {}
    return null;
  },

  /**
   * 检查或请求系统通知权限（兼容原生 LocalNotifications 与浏览器 Notification）
   * @param {boolean} [interactive=false] - true 时主动弹出授权提示框
   * @returns {Promise<boolean>} 是否已授权
   */
  ensureNotificationPermission: function(interactive) {
    const plugin = NativeBridge._getLocalNotifications();
    if (plugin) {
      return Promise.resolve(plugin.checkPermissions())
        .then(function(res) {
          if (res && res.display === 'granted') return true;
          if (!interactive) return false;
          return Promise.resolve(plugin.requestPermissions()).then(function(next) {
            return !!(next && next.display === 'granted');
          });
        })
        .catch(function() { return false; });
    }
    if (typeof Notification !== 'undefined') {
      if (Notification.permission === 'granted') return Promise.resolve(true);
      if (interactive && typeof Notification.requestPermission === 'function') {
        return Promise.resolve(Notification.requestPermission())
          .then(function(p) { return p === 'granted'; })
          .catch(function() { return false; });
      }
    }
    return Promise.resolve(false);
  },

  /**
   * 发送手机本地系统通知（尊重 sound 偏好）
   * @param {string} title - 通知标题
   * @param {string} body - 通知内容
   */
  sendLocalNotification: function(title, body) {
    const plugin = NativeBridge._getLocalNotifications();
    if (plugin) {
      NativeBridge.ensureNotificationPermission(false).then(function(granted) {
        if (!granted) return;
        const id = Math.floor(Date.now() % 2147483000);
        const item = {
          id: id,
          title: String(title || 'MiniMax'),
          body: String(body || ''),
          schedule: { at: new Date(Date.now() + 200) }
        };
        if (!NativeBridge._isNotifEnabled('sound', true)) {
          item.sound = '';
        }
        Promise.resolve(plugin.schedule({ notifications: [item] })).catch(function() {});
      });
      return;
    }
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(String(title || 'MiniMax'), { body: String(body || '') });
      }
    } catch (_) {}
  },

  /**
   * 取消已排程的本地通知（关闭开奖提醒开关时调用）
   */
  cancelAllLocalNotifications: function() {
    const plugin = NativeBridge._getLocalNotifications();
    if (!plugin) return;
    Promise.resolve(plugin.getPending())
      .then(function(res) {
        const list = (res && Array.isArray(res.notifications)) ? res.notifications : [];
        if (list.length > 0) {
          return plugin.cancel({ notifications: list.map(function(n) { return { id: n.id }; }) });
        }
      })
      .catch(function() {});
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
    NativeBridge.sendLocalNotification('MiniMax 开奖提醒', msg);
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
   * 比较两个语义化版本号（a > b 返回 1，a < b 返回 -1，相等返回 0）
   * @private
   */
  _compareVersions: function(a, b) {
    const pa = String(a || '').replace(/^v/i, '').split('.').map(function(n) { return parseInt(n, 10) || 0; });
    const pb = String(b || '').replace(/^v/i, '').split('.').map(function(n) { return parseInt(n, 10) || 0; });
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const na = pa[i] || 0;
      const nb = pb[i] || 0;
      if (na > nb) return 1;
      if (na < nb) return -1;
    }
    return 0;
  },

  /**
   * 获取热更新插件实例（Web 预览不可用时返回 null）
   * @private
   */
  _getUpdater: function() {
    try {
      if (typeof window !== 'undefined' && window.capacitorCapacitorUpdater && window.capacitorCapacitorUpdater.CapacitorUpdater) {
        return window.capacitorCapacitorUpdater.CapacitorUpdater;
      }
    } catch (_) {}
    return null;
  },

  /**
   * 启动完成通知热更新插件当前版本正常运行（防止被自动回滚）
   */
  notifyAppReady: function() {
    const updater = NativeBridge._getUpdater();
    if (!updater || typeof updater.notifyAppReady !== 'function') return;
    try {
      Promise.resolve(updater.notifyAppReady()).catch(function() {});
    } catch (_) {}
  },

  /**
   * 从 GitHub Release 资产中提取热更新包的 SHA-256 校验和
   * 优先使用 API 返回的 asset.digest（sha256:...），否则回退下载同名 .sha256 文件
   * @private
   */
  _resolveWebAssetChecksum: function(webAsset, assets) {
    if (webAsset && typeof webAsset.digest === 'string') {
      const match = /^sha256:([0-9a-f]{64})$/i.exec(webAsset.digest.trim());
      if (match) return Promise.resolve(match[1].toLowerCase());
    }
    const shaName = (webAsset && webAsset.name) ? (webAsset.name + '.sha256') : '';
    const shaAsset = shaName && Array.isArray(assets)
      ? assets.find(function(a) { return a && a.name === shaName; })
      : null;
    if (shaAsset && shaAsset.browser_download_url && typeof fetch === 'function') {
      return fetch(shaAsset.browser_download_url)
        .then(function(res) { return res.ok ? res.text() : ''; })
        .then(function(text) {
          const match = /([0-9a-f]{64})/i.exec(String(text || ''));
          return match ? match[1].toLowerCase() : '';
        })
        .catch(function() { return ''; });
    }
    return Promise.resolve('');
  },

  /**
   * 下载并立即应用 Web 热更新包（iOS / Android 均支持免重装更新）
   * @private
   */
  _applyHotUpdate: function(updater, webAsset, assets, version, showToast) {
    const url = webAsset && webAsset.browser_download_url;
    showToast('正在下载热更新 v' + version + '...');
    return NativeBridge._resolveWebAssetChecksum(webAsset, assets)
      .then(function(checksum) {
        if (!checksum) {
          throw new Error('缺少 SHA-256 校验和');
        }
        return updater.download({ url: url, version: version, checksum: checksum });
      })
      .then(function(bundle) {
        showToast('正在应用更新...');
        return updater.set(bundle);
      })
      .catch(function(err) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[Update] 热更新失败:', err);
        }
        const reason = err && err.message ? String(err.message).trim() : '';
        const shortReason = reason.length > 80 ? reason.slice(0, 80) + '...' : reason;
        showToast(shortReason ? ('热更新失败：' + shortReason) : '热更新失败，请稍后重试或前往发布页下载');
      });
  },

  /**
   * 处理发现新版本后的更新动作（原生端有 web-bundle.zip 时优先热更新）
   * @private
   */
  _handleNewRelease: function(release, current, latest, showToast) {
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const webAsset = assets.find(function(a) { return a && /web-bundle\.zip$/i.test(a.name || ''); });
    const updater = NativeBridge._getUpdater();
    if (updater && webAsset && webAsset.browser_download_url) {
      const tip = '发现新版本 v' + latest + '（当前 v' + current + '）\n是否直接在 App 内热更新？（无需重新安装）';
      const runOta = function() {
        NativeBridge._applyHotUpdate(updater, webAsset, assets, latest, showToast);
      };
      if (typeof GIONGBETA_CONFIRM_MODAL !== 'undefined' && typeof GIONGBETA_CONFIRM_MODAL.show === 'function') {
        GIONGBETA_CONFIRM_MODAL.show(tip, function(ok) { if (ok) runOta(); });
      } else {
        runOta();
      }
      return { hasUpdate: true, mode: 'ota', current: current, latest: latest, url: webAsset.browser_download_url };
    }
    const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');
    const apkAsset = assets.find(function(a) { return a && /\.apk$/i.test(a.name || ''); });
    const downloadUrl = (isAndroid && apkAsset && apkAsset.browser_download_url)
      ? apkAsset.browser_download_url
      : (release.html_url || '');
    const tip = isAndroid && apkAsset
      ? ('发现新版本 v' + latest + '（当前 v' + current + '）\n是否立即下载 Android 安装包？')
      : ('发现新版本 v' + latest + '（当前 v' + current + '）\n是否打开发布页下载？');
    const openDownload = function() {
      if (downloadUrl && typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(downloadUrl, '_blank', 'noopener,noreferrer');
      }
    };
    if (typeof GIONGBETA_CONFIRM_MODAL !== 'undefined' && typeof GIONGBETA_CONFIRM_MODAL.show === 'function') {
      GIONGBETA_CONFIRM_MODAL.show(tip, function(ok) { if (ok) openDownload(); });
    } else {
      showToast('发现新版本 v' + latest);
      openDownload();
    }
    return { hasUpdate: true, mode: 'download', current: current, latest: latest, url: downloadUrl };
  },

  /**
   * 从配置的 Release API 地址检查应用更新（CONFIG.UPDATE_API_URL）
   * 原生端若检测到 web-bundle.zip 则直接热更新；否则回退为 APK 下载或打开 Release 页
   */
  checkForUpdate: function() {
    const current = (typeof CONFIG !== 'undefined' && CONFIG.VERSION) ? String(CONFIG.VERSION) : '0.0.0';
    const apiUrl = (typeof CONFIG !== 'undefined' && CONFIG.UPDATE_API_URL) ? String(CONFIG.UPDATE_API_URL).trim() : '';
    const showToast = function(msg) {
      if (typeof Toast !== 'undefined' && typeof Toast.show === 'function') Toast.show(msg);
    };
    if (!apiUrl) {
      showToast('尚未配置更新源地址（CONFIG.UPDATE_API_URL）');
      return Promise.resolve(null);
    }
    if (typeof fetch !== 'function') {
      showToast('当前环境不支持在线检查更新');
      return Promise.resolve(null);
    }
    showToast('正在检查更新...');
    return fetch(apiUrl)
      .then(function(res) {
        if (res.status === 404) { showToast('暂未找到已发布的版本（或仓库为私有）'); return null; }
        if (res.status === 403) { showToast('请求受限（可能触发 GitHub API 限流），请稍后再试'); return null; }
        if (!res.ok) { showToast('检查更新失败（HTTP ' + res.status + '）'); return null; }
        return res.json();
      })
      .then(function(release) {
        if (!release) return null;
        const latest = String(release.tag_name || '').replace(/^v/i, '').trim();
        if (!latest || NativeBridge._compareVersions(latest, current) <= 0) {
          showToast('当前已是最新版本 v' + current);
          return { hasUpdate: false, current: current, latest: latest || current };
        }
        return NativeBridge._handleNewRelease(release, current, latest, showToast);
      })
      .catch(function(err) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[Update] 检查更新失败:', err);
        }
        showToast('检查更新失败，请检查网络或代理设置');
        return null;
      });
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

  _resolveTopSafeColor: function(isDark) {
    try {
      const root = document.documentElement;
      const styles = window.getComputedStyle(root);
      const appBg = (styles.getPropertyValue('--app-bg') || '').trim();
      const match = appBg.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/);
      if (match && match[0]) return match[0];
      const bg = (styles.getPropertyValue('--bg') || '').trim();
      const bgMatch = bg.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/);
      if (bgMatch && bgMatch[0]) return bgMatch[0];
    } catch (_) {}
    return isDark ? '#000000' : '#F2F2F7';
  },

  _toHexColor: function(color, fallback) {
    const val = String(color || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(val)) return val;
    const shortHex = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(val);
    if (shortHex) return '#' + shortHex[1] + shortHex[1] + shortHex[2] + shortHex[2] + shortHex[3] + shortHex[3];
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(val);
    if (rgb) {
      const hex = [rgb[1], rgb[2], rgb[3]].map(function(n) {
        return Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0');
      }).join('');
      return '#' + hex;
    }
    return fallback;
  },

  syncStatusBar: function(isDark, bgColor) {
    try {
      if (typeof capacitorStatusBar === 'undefined' || !capacitorStatusBar.StatusBar) return;
      const StatusBar = capacitorStatusBar.StatusBar;
      const Style = capacitorStatusBar.Style;
      if (typeof StatusBar.setOverlaysWebView === 'function') {
        Promise.resolve(StatusBar.setOverlaysWebView({ overlay: true })).catch(function() {});
      }
      // Capacitor 约定：Style.Dark = 深色背景上的浅色/白色文字；Style.Light = 浅色背景上的深色文字
      Promise.resolve(StatusBar.setStyle({
        style: isDark ? Style.Dark : Style.Light
      })).catch(function() {});
      if (bgColor && typeof StatusBar.setBackgroundColor === 'function') {
        const hex = NativeBridge._toHexColor(bgColor, isDark ? '#000000' : '#F2F2F7');
        Promise.resolve(StatusBar.setBackgroundColor({ color: hex })).catch(function() {});
      }
    } catch (_) {
      // Web 预览没有 StatusBar 实现。
    }
  },

  initAppearance: function() {
    if (NativeBridge._appearanceInitialized || typeof document === 'undefined') return;
    NativeBridge._appearanceInitialized = true;

    const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const update = function() {
      const root = document.documentElement;
      const theme = root.getAttribute('data-theme');
      const isDark = theme === 'dark' || (!theme && !!media && media.matches);
      root.style.colorScheme = isDark ? 'dark' : 'light';
      const topColor = NativeBridge._resolveTopSafeColor(isDark);
      NativeBridge.syncStatusBar(isDark, topColor);
      const metas = document.querySelectorAll('meta[name="theme-color"]');
      metas.forEach(function(meta) {
        meta.setAttribute('content', topColor);
      });
    };

    if (media) {
      if (media.addEventListener) media.addEventListener('change', update);
      else if (media.addListener) media.addListener(update);
    }
    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(update);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme', 'data-app-bg', 'style']
      });
    }
    update();
  }
};
