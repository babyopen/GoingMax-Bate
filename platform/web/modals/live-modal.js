/**
 * 【平台层】直播弹窗组件
 * 职责：显示直播视频流弹窗，支持多线路切换（HLS m3u8 / FLV）
 * 依赖方向：平台层，被视图层/事件层调用
 */
const LiveModal = {
  _modal: null,
  _video: null,
  _hlsPlayer: null,
  _flvPlayer: null,
  _closeBtn: null,
  _hlsLoaded: false,
  _flvLoaded: false,
  _checkTimer: null,
  _countdownTimer: null,
  _currentLine: 'hls',

  /**
   * 直播线路配置
   * hls: HLS(m3u8)，走 hls.js，兼容性最好（含 iOS Safari 原生播放）
   * flv: FLV，走 flv.js(MSE)，Android/桌面可用，iOS Safari 不支持 MSE 需降级
   */
  LINES: {
    hls: {
      key: 'hls',
      label: '线路一',
      url: 'https://live-macaujc.com/live/livestream/new.m3u8',
      type: 'hls'
    },
    flv: {
      key: 'flv',
      label: '线路二',
      url: 'https://live-macaujc.com/live/livestream/new.flv',
      type: 'flv'
    }
  },

  init: function() {
    if (this._modal) return;

    this._modal = document.createElement('div');
    this._modal.id = 'live-modal';
    this._modal.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.85);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
      opacity: 0;
      visibility: hidden;
      transition: all 0.3s ease;
    `;

    this._modal.innerHTML = `
      <div style="
        position: relative;
        width: 90%;
        max-width: 800px;
        background: #000;
        border-radius: 12px;
        overflow: hidden;
        transform: scale(0.9);
        transition: transform 0.3s ease;
      ">
        <div style="
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          padding: 12px 16px;
          background: rgba(0,0,0,0.8);
          color: #fff;
        ">
          <div style="display:flex;align-items:center;gap:10px;flex:1;min-width:0;">
            <span style="font-size: 16px; font-weight: 600;flex-shrink:0;">直播</span>
            <div id="live-modal-line-switch" role="tablist" aria-label="直播线路切换" style="
              display:flex;
              gap:4px;
              padding:3px;
              background: rgba(255,255,255,0.12);
              border-radius:999px;
              min-width:0;
            ">
              <button class="live-line-btn" data-line="hls" role="tab" aria-selected="true" style="
                padding:5px 14px;
                border:none;
                border-radius:999px;
                background: rgba(255,255,255,0.9);
                color:#000;
                font-size:13px;
                font-weight:600;
                cursor:pointer;
                white-space:nowrap;
                transition: background 0.2s, color 0.2s;
              ">线路一</button>
              <button class="live-line-btn" data-line="flv" role="tab" aria-selected="false" style="
                padding:5px 14px;
                border:none;
                border-radius:999px;
                background: transparent;
                color: rgba(255,255,255,0.85);
                font-size:13px;
                font-weight:600;
                cursor:pointer;
                white-space:nowrap;
                transition: background 0.2s, color 0.2s;
              ">线路二</button>
            </div>
          </div>
          <button id="live-modal-close" style="
            background: none;
            border: none;
            color: #fff;
            font-size: 24px;
            cursor: pointer;
            padding: 0;
            width: 32px;
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 50%;
            transition: background 0.2s;
            flex-shrink:0;
          ">×</button>
        </div>
        <div id="live-modal-video-container" style="position: relative; width: 100%; padding-top: 56.25%; background: #000; overflow: hidden;">
          <video id="live-modal-video" style="
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            object-fit: contain;
            background: #000;
          " controls autoplay muted playsinline webkit-playsinline></video>
          <div id="live-modal-offline" style="
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            display: none;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            background: #000;
            color: #fff;
            font-size: 18px;
            text-align: center;
            padding: 20px;
            box-sizing: border-box;
          ">
            <div style="font-size: 15px; line-height: 1.8; color: rgba(255,255,255,0.8);">
              直播时间为每晚 <span style="color: #ff4757; font-weight: 700; font-size: 18px;">21:30 - 21:38</span>
            </div>
            <div id="live-modal-countdown" style="margin-top: 16px; font-size: 13px; color: rgba(255,255,255,0.6);"></div>
            <button id="live-modal-refresh" style="
              margin-top: 16px;
              padding: 8px 24px;
              background: var(--primary, #007AFF);
              color: #fff;
              border: none;
              border-radius: 6px;
              font-size: 14px;
              cursor: pointer;
            ">立即刷新</button>
          </div>
          <div id="live-modal-loading" style="
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            display: none;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            background: rgba(0,0,0,0.7);
            color: #fff;
            font-size: 14px;
            text-align: center;
          ">
            <div style="margin-bottom: 8px;">加载中...</div>
          </div>
          <div id="live-modal-error" style="
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            display: none;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            background: rgba(0,0,0,0.8);
            color: #ff6b6b;
            font-size: 14px;
            text-align: center;
            padding: 20px;
            box-sizing: border-box;
          ">
            <div id="live-modal-error-text" style="margin-bottom: 8px;">直播加载失败</div>
            <button id="live-modal-retry" style="
              padding: 8px 20px;
              background: var(--primary, #007AFF);
              color: #fff;
              border: none;
              border-radius: 6px;
              font-size: 14px;
              cursor: pointer;
            ">重试</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(this._modal);

    this._video = document.getElementById('live-modal-video');
    this._videoContainer = document.getElementById('live-modal-video-container');
    this._closeBtn = document.getElementById('live-modal-close');
    this._loadingEl = document.getElementById('live-modal-loading');
    this._errorEl = document.getElementById('live-modal-error');
    this._errorTextEl = document.getElementById('live-modal-error-text');
    this._offlineEl = document.getElementById('live-modal-offline');
    this._countdownEl = document.getElementById('live-modal-countdown');
    this._retryBtn = document.getElementById('live-modal-retry');
    this._refreshBtn = document.getElementById('live-modal-refresh');
    this._lineSwitchEl = document.getElementById('live-modal-line-switch');
    this._lineBtns = Array.from(this._lineSwitchEl.querySelectorAll('.live-line-btn'));

    this._closeBtn.addEventListener('click', () => this.hide());
    this._retryBtn.addEventListener('click', () => this._playLive());
    this._refreshBtn.addEventListener('click', () => this._playLive());

    // 线路切换：组件自身生命周期行为，由组件自管（同文件既有绑定方式）
    this._lineBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.switchLine(btn.dataset.line);
      });
    });

    this._modal.addEventListener('click', (e) => {
      if (e.target === this._modal) {
        this.hide();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this._modal.style.visibility === 'visible') {
        this.hide();
      }
    });
  },

  /**
   * 加载 hls.js（线路一依赖）
   * 2026-12-12：改用本地化 vendor/hls.min.js，消除外网 CDN 依赖
   */
  _loadHlsJs: function() {
    return new Promise((resolve, reject) => {
      if (typeof Hls !== 'undefined') {
        this._hlsLoaded = true;
        resolve();
        return;
      }

      if (this._hlsLoading) {
        this._hlsLoading.then(resolve).catch(reject);
        return;
      }

      this._hlsLoading = new Promise((res, rej) => {
        const script = document.createElement('script');
        script.src = 'vendor/hls.min.js';
        script.onload = () => {
          this._hlsLoaded = true;
          res();
          resolve();
        };
        script.onerror = () => {
          rej(new Error('hls.js 加载失败'));
          reject(new Error('hls.js 加载失败'));
        };
        document.head.appendChild(script);
      });
    });
  },

  /**
   * 加载 flv.js（线路二依赖）
   * 2026-12-12：本地化 vendor/flv.min.js，按需加载（仅切换到线路二时才请求）
   */
  _loadFlvJs: function() {
    return new Promise((resolve, reject) => {
      if (typeof flvjs !== 'undefined') {
        this._flvLoaded = true;
        resolve();
        return;
      }

      if (this._flvLoading) {
        this._flvLoading.then(resolve).catch(reject);
        return;
      }

      this._flvLoading = new Promise((res, rej) => {
        const script = document.createElement('script');
        script.src = 'vendor/flv.min.js';
        script.onload = () => {
          this._flvLoaded = true;
          res();
          resolve();
        };
        script.onerror = () => {
          rej(new Error('flv.js 加载失败'));
          reject(new Error('flv.js 加载失败'));
        };
        document.head.appendChild(script);
      });
    });
  },

  /**
   * 切换直播线路
   * @param {string} lineKey - 'hls' | 'flv'
   */
  switchLine: function(lineKey) {
    if (!this.LINES[lineKey] || lineKey === this._currentLine) return;
    this._currentLine = lineKey;
    this._updateLineButtons();
    // 切线后立即按新线路重播（离线时段则仅更新倒计时界面）
    this._playLive();
  },

  /**
   * 同步线路按钮的选中态（胶囊分段控件）
   */
  _updateLineButtons: function() {
    if (!this._lineBtns) return;
    this._lineBtns.forEach((btn) => {
      const active = btn.dataset.line === this._currentLine;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.style.background = active ? 'rgba(255,255,255,0.9)' : 'transparent';
      btn.style.color = active ? '#000' : 'rgba(255,255,255,0.85)';
    });
  },

  _showLoading: function() {
    if (this._loadingEl) this._loadingEl.style.display = 'flex';
    if (this._errorEl) this._errorEl.style.display = 'none';
    if (this._offlineEl) this._offlineEl.style.display = 'none';
  },

  _hideLoading: function() {
    if (this._loadingEl) this._loadingEl.style.display = 'none';
  },

  /**
   * 显示错误态
   * @param {string} [message] - 自定义提示文案
   */
  _showError: function(message) {
    this._hideLoading();
    this._hideOffline();
    if (this._errorTextEl) {
      this._errorTextEl.textContent = message || '直播加载失败';
    }
    if (this._errorEl) this._errorEl.style.display = 'flex';
  },

  _showOffline: function() {
    this._hideLoading();
    if (this._errorEl) this._errorEl.style.display = 'none';
    if (this._offlineEl) this._offlineEl.style.display = 'flex';
    this._startCheckTimer();
  },

  _hideOffline: function() {
    if (this._offlineEl) this._offlineEl.style.display = 'none';
    this._stopCheckTimer();
  },

  _startCheckTimer: function() {
    this._stopCheckTimer();
    this._updateCountdown();
    this._checkTimer = setInterval(() => {
      this._updateCountdown();
      if (this._isLiveTime()) {
        this._playLive();
      }
    }, 30000);
    this._countdownTimer = setInterval(() => {
      this._updateCountdown();
    }, 1000);
  },

  _stopCheckTimer: function() {
    if (this._checkTimer) {
      clearInterval(this._checkTimer);
      this._checkTimer = null;
    }
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
  },

  _updateCountdown: function() {
    if (!this._countdownEl) return;
    const now = new Date();
    // 2026-12-12：直播窗口相对真实开奖时刻偏移（CONFIG.LIVE_WINDOW）
    // 平台层不直接引用 Business，防御式读取；读取不到回退硬编码 21:30-21:38
    const tod = this._getDrawTimeOfDay();
    const windowCfg = (typeof CONFIG !== 'undefined' && CONFIG.LIVE_WINDOW) || null;

    let targetStart, liveStartMinutes, liveEndMinutes;
    if (tod && windowCfg) {
      const baseMinutes = tod.hour * 60 + tod.minute;
      liveStartMinutes = baseMinutes + windowCfg.START_OFFSET_MIN;
      liveEndMinutes = baseMinutes + windowCfg.END_OFFSET_MIN;
      targetStart = new Date(now);
      targetStart.setHours(tod.hour, tod.minute, 0, 0);
      targetStart.setMinutes(targetStart.getMinutes() + windowCfg.START_OFFSET_MIN);
    } else {
      liveStartMinutes = 21 * 60 + 30;
      liveEndMinutes = 21 * 60 + 38;
      targetStart = new Date(now);
      targetStart.setHours(21, 30, 0, 0);
    }

    let targetTime;
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    if (currentMinutes < liveStartMinutes) {
      targetTime = targetStart;
    } else if (currentMinutes > liveEndMinutes) {
      targetTime = new Date(targetStart);
      targetTime.setDate(targetTime.getDate() + 1);
    } else {
      this._countdownEl.textContent = '直播中...';
      return;
    }

    const diff = targetTime - now;
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);

    let timeText = '';
    if (hours > 0) {
      timeText = `距离直播开始还有 ${hours}小时${minutes}分${seconds}秒`;
    } else {
      timeText = `距离直播开始还有 ${minutes}分${seconds}秒`;
    }
    this._countdownEl.textContent = timeText + '自动刷新';
  },

  _isLiveTime: function() {
    const now = new Date();
    const tod = this._getDrawTimeOfDay();
    const windowCfg = (typeof CONFIG !== 'undefined' && CONFIG.LIVE_WINDOW) || null;

    let startMin, endMin;
    if (tod && windowCfg) {
      const baseMinutes = tod.hour * 60 + tod.minute;
      startMin = baseMinutes + windowCfg.START_OFFSET_MIN;
      endMin = baseMinutes + windowCfg.END_OFFSET_MIN;
    } else {
      // 回退硬编码窗口 21:30-21:38
      startMin = 21 * 60 + 30;
      endMin = 21 * 60 + 38;
    }
    const totalMinutes = now.getHours() * 60 + now.getMinutes();
    return totalMinutes >= startMin && totalMinutes <= endMin;
  },

  /**
   * 防御式读取真实开奖时刻（时分秒）
   * 平台层不直接依赖 Business，因此 typeof 检查 + try/catch 兜底
   * @returns {{hour:number,minute:number,second:number}|null}
   */
  _getDrawTimeOfDay: function() {
    try {
      if (typeof Business !== 'undefined' && typeof Business.getDrawTimeOfDay === 'function') {
        return Business.getDrawTimeOfDay();
      }
    } catch (e) {
      // 读取失败时静默回退硬编码
    }
    return null;
  },

  /**
   * 按当前线路播放直播
   */
  _playLive: function() {
    if (!this._isLiveTime()) {
      this._showOffline();
      return;
    }

    this._hideOffline();
    this._showLoading();
    this._destroyPlayer();

    const line = this.LINES[this._currentLine];
    if (line.type === 'flv') {
      this._playFlvLine(line);
    } else {
      this._playHlsLine(line);
    }
  },

  /**
   * 线路一：HLS(m3u8) 播放
   * 优先 hls.js；不支持时回退浏览器原生 HLS（iOS Safari）
   */
  _playHlsLine: function(line) {
    this._loadHlsJs().then(() => {
      if (Hls.isSupported()) {
        this._hlsPlayer = new Hls({
          enableWorker: false,
          lowLatencyMode: true,
          liveSyncDurationCount: 3
        });

        this._hlsPlayer.loadSource(line.url);
        this._hlsPlayer.attachMedia(this._video);

        this._hlsPlayer.on(Hls.Events.ERROR, (event, data) => {
          if (data.fatal) {
            this._showError();
          }
        });

        this._hlsPlayer.on(Hls.Events.MANIFEST_PARSED, () => {
          this._hideLoading();
          this._video.play().catch(() => {});
        });

        setTimeout(() => {
          this._hideLoading();
        }, 8000);
      } else if (this._video.canPlayType('application/vnd.apple.mpegurl')) {
        this._video.src = line.url;
        this._video.addEventListener('loadedmetadata', () => {
          this._hideLoading();
          this._video.play().catch(() => {});
        });
        this._video.addEventListener('error', () => {
          this._showError();
        });
        this._hideLoading();
      } else {
        this._showError();
      }
    }).catch(() => {
      this._showError();
    });
  },

  /**
   * 线路二：FLV 播放（flv.js，基于 MSE）
   * iOS Safari 不支持 MSE，需提示切换线路
   */
  _playFlvLine: function(line) {
    this._loadFlvJs().then(() => {
      if (!flvjs.isSupported()) {
        this._showError('当前设备不支持 FLV 播放，请切换线路一');
        return;
      }

      this._flvPlayer = flvjs.createPlayer({
        type: 'flv',
        url: line.url,
        isLive: true,
        hasAudio: true,
        hasVideo: true,
        cors: true
      }, {
        enableWorker: false,
        enableStashBuffer: false,
        stashInitialSize: 128,
        autoCleanupSourceBuffer: true
      });

      this._flvPlayer.attachMediaElement(this._video);
      this._flvPlayer.load();

      this._flvPlayer.on(flvjs.Events.ERROR, () => {
        this._showError();
      });

      this._flvPlayer.on(flvjs.Events.MEDIA_INFO, () => {
        this._hideLoading();
        this._video.play().catch(() => {});
      });

      setTimeout(() => {
        this._hideLoading();
      }, 8000);
    }).catch(() => {
      this._showError('播放器加载失败，请切换线路一');
    });
  },

  _destroyPlayer: function() {
    if (this._hlsPlayer) {
      try {
        this._hlsPlayer.stopLoad();
        this._hlsPlayer.destroy();
      } catch(e) {}
      this._hlsPlayer = null;
    }
    if (this._flvPlayer) {
      try {
        this._flvPlayer.pause();
        this._flvPlayer.unload();
        this._flvPlayer.detachMediaElement();
        this._flvPlayer.destroy();
      } catch(e) {}
      this._flvPlayer = null;
    }
    if (this._video) {
      try {
        this._video.pause();
        this._video.removeAttribute('src');
        this._video.load();
      } catch(e) {}
    }
  },

  show: function() {
    if (!this._modal) {
      this.init();
    }

    this._modal.style.opacity = '1';
    this._modal.style.visibility = 'visible';
    this._modal.querySelector('div').style.transform = 'scale(1)';
    // 同步线路按钮选中态（首次打开或上次切换后重新进入）
    this._updateLineButtons();

    setTimeout(() => {
      this._playLive();
    }, 300);
  },

  hide: function() {
    if (!this._modal) return;

    this._stopCheckTimer();
    this._modal.style.opacity = '0';
    this._modal.style.visibility = 'hidden';
    this._modal.querySelector('div').style.transform = 'scale(0.9)';

    setTimeout(() => {
      this._destroyPlayer();
    }, 300);
  }
};

window.LiveModal = LiveModal;
