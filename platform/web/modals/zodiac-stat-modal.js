const ZodiacStatModal = {
  _modal: null,
  _currentData: null,

  init: () => {
    if (ZodiacStatModal._modal) return;

    ZodiacStatModal._modal = document.createElement('div');
    ZodiacStatModal._modal.id = 'zodiac-stat-modal';
    ZodiacStatModal._modal.style.cssText = `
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

    ZodiacStatModal._modal.innerHTML = `
      <div id="zodiac-stat-panel" style="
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
          <div id="zodiac-stat-title" style="
            font-size: 18px;
            font-weight: 600;
            color: var(--text);
            letter-spacing: -0.01em;
          "></div>
          <button id="zodiac-stat-close" style="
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
        <div id="zodiac-stat-content"></div>
        <div style="
          display: flex;
          gap: 12px;
          margin-top: 20px;
        ">
          <button id="zodiac-stat-confirm" style="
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

    document.body.appendChild(ZodiacStatModal._modal);

    document.getElementById('zodiac-stat-close').addEventListener('click', () => {
      ZodiacStatModal.hide();
    });

    document.getElementById('zodiac-stat-confirm').addEventListener('click', () => {
      ZodiacStatModal.hide();
    });

    ZodiacStatModal._modal.addEventListener('click', (e) => {
      if (e.target === ZodiacStatModal._modal) {
        ZodiacStatModal.hide();
      }
    });
  },

  show: (zodiac, data, freqResult, missHistory, followStats) => {
    if (!ZodiacStatModal._modal) {
      ZodiacStatModal.init();
    }

    ZodiacStatModal._currentData = { zodiac, data, freqResult, missHistory, followStats };

    const titleEl = document.getElementById('zodiac-stat-title');
    const contentEl = document.getElementById('zodiac-stat-content');

    titleEl.innerText = zodiac + ' - 遗漏值统计';

    let html = '';

    const zoneLabels = {
      '封顶区': '🔥 封顶区',
      '降权区': '🔶 降权区',
      '过热区': '🟠 过热区',
      '热号区': '🟡 热号区',
      '活跃区': '🟢 活跃区',
      '穿插区': '🔵 穿插区',
      '冷号区': '⚪ 冷号区'
    };

    // 公共样式片段（避免重复硬编码）
    const cardBg = 'background:var(--bg-secondary);padding:12px;border-radius:12px;';
    const labelCls = 'font-size:12px;color:var(--sub-text);margin-bottom:4px;';
    const valueCls = 'font-size:14px;font-weight:600;color:var(--text);';
    const sectionTitle = 'font-size:14px;color:var(--text);margin-bottom:12px;font-weight:600;';

    html += '<div style="margin-bottom: 20px;">';
    html += '<div style="' + sectionTitle + '">当前状态</div>';
    html += '<div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px;">';

    html += '<div style="' + cardBg + '">';
    html += '<div style="' + labelCls + '">所属区域</div>';
    html += '<div style="' + valueCls + '">' + (zoneLabels[data.zone] || data.zone) + '</div>';
    html += '</div>';

    html += '<div style="' + cardBg + '">';
    html += '<div style="' + labelCls + '">当前遗漏</div>';
    html += '<div style="' + valueCls + '">' + data.miss + '期</div>';
    html += '</div>';

    html += '<div style="' + cardBg + '">';
    html += '<div style="' + labelCls + '">窗口出现次数</div>';
    html += '<div style="' + valueCls + '">' + data.count + '次</div>';
    html += '</div>';

    html += '<div style="' + cardBg + '">';
    html += '<div style="' + labelCls + '">降级预警</div>';
    html += '<div style="' + valueCls + '">' + (data.willDrop ? '⚠️ 会降级' : '✅ 稳定') + '</div>';
    html += '</div>';

    html += '</div>';
    html += '</div>';

    if (freqResult) {
      html += '<div style="margin-bottom: 20px;">';
      html += '<div style="' + sectionTitle + '">各窗口统计</div>';

      const periods = [
        { key: 'p12', label: '12期窗口' },
        { key: 'p24', label: '24期窗口' },
        { key: 'p36', label: '36期窗口' }
      ];

      periods.forEach(function(period) {
        const periodData = freqResult[period.key];
        let item = null;

        if (periodData) {
          periodData.forEach(function(d) {
            if (d.zodiac === zodiac) {
              item = d;
              return false;
            }
          });
        }

        html += '<div style="' + cardBg + 'margin-bottom:10px;">';
        html += '<div style="font-size:13px;font-weight:600;margin-bottom:8px;color:var(--text);">' + period.label + '</div>';

        if (item) {
          html += '<div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; font-size: 12px; color: var(--text);">';
          html += '<div><span style="color:var(--sub-text);">出现:</span> <span>' + item.count + '次</span></div>';
          html += '<div><span style="color:var(--sub-text);">区域:</span> <span>' + (zoneLabels[item.zone] || item.zone) + '</span></div>';
          html += '<div><span style="color:var(--sub-text);">遗漏:</span> <span>' + item.miss + '期</span></div>';
          html += '<div><span style="color:var(--sub-text);">状态:</span> <span>' + (item.willDrop ? '将降级' : '稳定') + '</span></div>';
          html += '</div>';
        } else {
          html += '<div style="color:var(--sub-text); font-size: 12px;">数据不足</div>';
        }

        html += '</div>';
      });

      html += '</div>';
    }

    if (missHistory) {
      html += '<div style="margin-bottom: 20px;">';
      html += '<div style="' + sectionTitle + '">往期遗漏统计</div>';

      html += '<div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 12px;">';

      html += '<div style="' + cardBg + '">';
      html += '<div style="' + labelCls + '">历史出现</div>';
      html += '<div style="' + valueCls + '">' + missHistory.totalAppearances + '次</div>';
      html += '</div>';

      html += '<div style="' + cardBg + '">';
      html += '<div style="' + labelCls + '">平均间隔</div>';
      html += '<div style="' + valueCls + '">' + missHistory.avgInterval + '期</div>';
      html += '</div>';

      html += '<div style="' + cardBg + '">';
      html += '<div style="' + labelCls + '">最大间隔</div>';
      html += '<div style="' + valueCls + '">' + missHistory.maxInterval + '期</div>';
      html += '</div>';

      html += '<div style="' + cardBg + '">';
      html += '<div style="' + labelCls + '">最小间隔</div>';
      html += '<div style="' + valueCls + '">' + missHistory.minInterval + '期</div>';
      html += '</div>';

      html += '</div>';

      if (missHistory.lastAppear && missHistory.firstAppear) {
        html += '<div style="' + cardBg + 'margin-bottom: 12px;">';
        html += '<div style="font-size:13px;font-weight:600;margin-bottom:8px;color:var(--text);">出现期号</div>';
        html += '<div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; font-size: 12px; color: var(--text);">';
        html += '<div><span style="color:var(--sub-text);">首次出现:</span> <span>第' + missHistory.firstAppear + '期</span></div>';
        html += '<div><span style="color:var(--sub-text);">最近出现:</span> <span>第' + missHistory.lastAppear + '期</span></div>';
        html += '</div>';
        html += '</div>';
      }

      html += '<div style="' + cardBg + 'margin-bottom: 12px;">';
      html += '<div style="font-size:13px;font-weight:600;margin-bottom:8px;color:var(--text);">间隔分布</div>';
      html += '<div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; font-size: 11px; color: var(--text);">';

      const distLabels = {
        '0-5期': '🔵 0-5期',
        '6-10期': '🟡 6-10期',
        '11-20期': '🟠 11-20期',
        '21-30期': '🟠 21-30期',
        '31期以上': '🔴 31期以上'
      };

      for (const key in missHistory.intervalDistribution) {
        const count = missHistory.intervalDistribution[key];
        html += '<div style="display: flex; justify-content: space-between; padding: 4px 0;">';
        html += '<span>' + distLabels[key] + '</span>';
        html += '<span style="font-weight: 600;">' + count + '次</span>';
        html += '</div>';
      }

      html += '</div>';
      html += '</div>';
      html += '</div>';

      if (missHistory.recentAppearances && missHistory.recentAppearances.length > 1) {
        html += '<div style="' + cardBg + '">';
        html += '<div style="font-size:13px;font-weight:600;margin-bottom:8px;color:var(--text);">近期出现间隔</div>';

        const maxDisplay = Math.min(missHistory.recentAppearances.length - 1, 10);

        html += '<div style="display: grid; gap: 4px;">';

        for (let row = 0; row < Math.ceil(maxDisplay / 5); row++) {
          html += '<div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px;">';

          for (let i = 0; i < 5; i++) {
            const idx = row * 5 + i;
            if (idx >= maxDisplay) break;

            const interval = missHistory.intervals[idx];
            const appear = missHistory.recentAppearances[idx + 1];

            if (interval !== undefined && appear) {
              html += '<div style="padding: 6px; background: rgba(0,122,255,0.1); border-radius: 6px; text-align: center; font-size: 10px;">';
              html += '<div style="font-weight: 600; color: var(--fg-ios-blue); margin-bottom: 2px;">' + interval + '期</div>';
              html += '<div style="color: var(--sub-text); font-size: 9px;">第' + appear.expect + '期</div>';
              html += '</div>';
            }
          }

          html += '</div>';
        }

        html += '</div>';
        html += '</div>';
      }
    }

    if (followStats) {
      html += '<div style="margin-bottom: 20px;">';
      html += '<div style="' + sectionTitle + '">跟随统计（追踪最近' + followStats.targetAppearCount + '次出现）</div>';

      html += '<div style="' + cardBg + 'margin-bottom: 12px;">';
      html += '<div style="font-size:13px;font-weight:600;margin-bottom:8px;color:var(--text);">🐾 跟随排行榜（前12名）</div>';
      html += '<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;">';

      const rankEmojis = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟', '①', '⑫'];

      followStats.topFollowers.forEach(function(item, idx) {
        if (item.count > 0) {
          html += '<div style="padding: 6px; background: rgba(0,122,255,0.08); border-radius: 6px; text-align: center;">';
          html += '<div style="font-size: 10px; margin-bottom: 2px;">' + rankEmojis[idx] + '</div>';
          html += '<div style="font-size: 12px; font-weight: 600; color: var(--text);">' + item.zodiac + '</div>';
          html += '<div style="font-size: 11px; color: var(--fg-ios-blue);">' + item.count + '次</div>';
          html += '<div style="font-size: 10px; color: var(--sub-text);">' + item.percentage + '%</div>';
          html += '</div>';
        }
      });

      html += '</div>';
      html += '</div>';

      if (followStats.followRecords && followStats.followRecords.length > 0) {
        html += '<div style="' + cardBg + '">';
        html += '<div style="font-size:13px;font-weight:600;margin-bottom:8px;color:var(--text);">📋 最近10次出现后的走势</div>';

        followStats.followRecords.forEach(function(record) {
          html += '<div style="margin-bottom: 8px; padding: 6px; background: var(--bg-secondary); border-radius: 6px;">';
          html += '<div style="font-size: 11px; color: var(--sub-text); margin-bottom: 4px;">第' + record.expect + '期</div>';

          if (record.chain && record.chain.length > 0) {
            html += '<div style="display: flex; align-items: center; gap: 4px; flex-wrap: wrap;">';

            record.chain.forEach(function(item) {
              html += '<div style="padding: 3px 6px; background: rgba(0,122,255,0.12); border-radius: 4px; font-size: 11px;">';
              html += '<span style="font-weight: 600; color: var(--text);">' + item.zodiac + '</span>';
              html += '</div>';

              if (item.interval < record.chain.length) {
                html += '<span style="color: var(--sub-text); font-size: 10px;">→</span>';
              }
            });

            html += '</div>';
          } else {
            html += '<div style="font-size: 11px; color: var(--sub-text);">无后续数据</div>';
          }

          html += '</div>';
        });

        html += '</div>';
      }

      html += '</div>';
    }

    contentEl.innerHTML = html;

    ZodiacStatModal._modal.style.opacity = '1';
    ZodiacStatModal._modal.style.visibility = 'visible';
    ZodiacStatModal._modal.querySelector('#zodiac-stat-panel').style.transform = 'scale(1) translateY(0)';
  },

  hide: () => {
    if (!ZodiacStatModal._modal) return;

    ZodiacStatModal._modal.style.opacity = '0';
    ZodiacStatModal._modal.style.visibility = 'hidden';
    ZodiacStatModal._modal.querySelector('#zodiac-stat-panel').style.transform = 'scale(0.95) translateY(10px)';
    ZodiacStatModal._currentData = null;
  }
};
