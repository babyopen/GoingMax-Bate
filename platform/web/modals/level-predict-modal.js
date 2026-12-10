/**
 * 平台层：等级预测回测弹窗（2026-07-12 用户需求）
 *   职责：弹窗 DOM 创建、显示/隐藏、内容渲染
 *   依赖：业务层 ZodiacTongJi.predictLevelBacktest
 */
const LevelPredictModal = {
  _modal: null,
  _backtestData: null,

  init: function() {
    if (LevelPredictModal._modal) return;

    LevelPredictModal._modal = document.createElement('div');
    LevelPredictModal._modal.id = 'level-predict-modal';
    LevelPredictModal._modal.style.cssText = [
      'position:fixed;top:0;left:0;right:0;bottom:0;',
      'background:rgba(0,0,0,0.45);',
      '-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);',
      'display:flex;align-items:center;justify-content:center;',
      'z-index:1001;opacity:0;visibility:hidden;',
      'transition:opacity 0.25s ease,visibility 0.25s ease;'
    ].join('');

    LevelPredictModal._modal.innerHTML = [
      '<div id="level-predict-modal-panel" style="',
        'background:var(--modal-bg,var(--card));border-radius:var(--modal-panel-radius,20px);padding:20px;',
        'width:92%;max-width:400px;max-height:85vh;',
        'overflow-y:auto;box-shadow:var(--modal-panel-shadow,0 20px 60px rgba(0,0,0,0.25));',
        '-webkit-backdrop-filter:blur(var(--modal-glass-blur,30px)) saturate(var(--modal-glass-saturate,1.8));',
        'backdrop-filter:blur(var(--modal-glass-blur,30px)) saturate(var(--modal-glass-saturate,1.8));',
        'border:0.5px solid var(--border);',
        'transform:scale(0.95) translateY(10px);',
        'transition:transform 0.3s cubic-bezier(0.34,1.56,0.64,1);',
      '">',
        '<div style="',
          'display:flex;justify-content:space-between;align-items:center;',
          'margin-bottom:16px;padding-bottom:12px;',
          'border-bottom:1px solid var(--border);',
        '">',
          '<div id="level-predict-modal-title" style="',
            'font-size:17px;font-weight:700;color:var(--text);letter-spacing:-0.01em;',
          '"></div>',
          '<button id="level-predict-modal-close" style="',
            'background:none;border:none;font-size:24px;color:var(--sub-text);',
            'cursor:pointer;padding:0;width:32px;height:32px;',
            'display:flex;align-items:center;justify-content:center;border-radius:50%;',
            '-webkit-tap-highlight-color:transparent;',
          '">×</button>',
        '</div>',
        '<div id="level-predict-modal-content"></div>',
        '<div style="',
          'display:flex;gap:12px;margin-top:20px;',
        '">',
          '<button id="level-predict-modal-confirm" style="',
            'flex:1;padding:12px;border:none;border-radius:12px;',
            'background:var(--primary-bg);color:#fff;font-size:14px;font-weight:600;cursor:pointer;',
            '-webkit-tap-highlight-color:transparent;',
          '">关闭</button>',
        '</div>',
      '</div>'
    ].join('');

    document.body.appendChild(LevelPredictModal._modal);

    // 关闭事件
    document.getElementById('level-predict-modal-close').addEventListener('click', function() {
      LevelPredictModal.hide();
    });
    document.getElementById('level-predict-modal-confirm').addEventListener('click', function() {
      LevelPredictModal.hide();
    });
    LevelPredictModal._modal.addEventListener('click', function(e) {
      if (e.target === LevelPredictModal._modal) LevelPredictModal.hide();
    });
  },

  /**
   * 显示回测弹窗
   * @param {Object} backtestData - 业务层 predictLevelBacktest 返回结果
   */
  show: function(backtestData) {
    if (!LevelPredictModal._modal) LevelPredictModal.init();

    LevelPredictModal._backtestData = backtestData;

    const titleEl = document.getElementById('level-predict-modal-title');
    const contentEl = document.getElementById('level-predict-modal-content');

    titleEl.innerText = '等级预测回测追踪';

    if (!backtestData || !backtestData.results || !backtestData.results.length) {
      contentEl.innerHTML = '<div style="padding:20px;text-align:center;color:var(--sub-text);">数据不足，至少需要 21 期历史</div>';
      LevelPredictModal._showOverlay();
      return;
    }

    let html = '';

    // 汇总卡片
    html += '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px;">';
    html += '<div style="background:var(--bg-secondary);padding:12px;border-radius:12px;text-align:center;">';
    html += '<div style="font-size:11px;color:var(--sub-text);margin-bottom:4px;">回测期数</div>';
    html += '<div style="font-size:20px;font-weight:800;color:var(--text);">' + backtestData.total + '</div>';
    html += '</div>';
    html += '<div style="background:var(--bg-secondary);padding:12px;border-radius:12px;text-align:center;">';
    html += '<div style="font-size:11px;color:var(--sub-text);margin-bottom:4px;">命中次数</div>';
    html += '<div style="font-size:20px;font-weight:800;color:var(--fg-green);">' + backtestData.hits + '</div>';
    html += '</div>';
    html += '<div style="background:var(--bg-secondary);padding:12px;border-radius:12px;text-align:center;">';
    html += '<div style="font-size:11px;color:var(--sub-text);margin-bottom:4px;">命中率</div>';
    const rateColor = backtestData.hitRate >= 50 ? 'var(--fg-green)' : backtestData.hitRate >= 33 ? 'var(--fg-orange)' : 'var(--fg-red)';
    html += '<div style="font-size:20px;font-weight:800;color:' + rateColor + ';">' + backtestData.hitRate + '%</div>';
    html += '</div>';
    html += '</div>';

    // 命中率进度条
    html += '<div style="height:6px;background:var(--border);border-radius:3px;margin-bottom:16px;overflow:hidden;">';
    html += '<div style="height:100%;width:' + backtestData.hitRate + '%;background:' + rateColor + ';border-radius:3px;"></div>';
    html += '</div>';

    // 逐期明细表格
    html += '<div style="font-size:13px;font-weight:600;color:var(--text);margin-bottom:8px;">逐期明细</div>';
    html += '<div style="max-height:360px;overflow-y:auto;">';
    html += '<table style="width:100%;border-collapse:collapse;font-size:11px;">';
    html += '<thead><tr style="background:var(--bg-secondary);position:sticky;top:0;">';
    html += '<th style="padding:6px 4px;text-align:left;color:var(--sub-text);">期号</th>';
    html += '<th style="padding:6px 4px;text-align:center;color:var(--sub-text);">号码</th>';
    html += '<th style="padding:6px 4px;text-align:center;color:var(--sub-text);">实际等级</th>';
    html += '<th style="padding:6px 4px;text-align:center;color:var(--sub-text);">漏</th>';
    html += '<th style="padding:6px 4px;text-align:left;color:var(--sub-text);">预测 Top3</th>';
    html += '<th style="padding:6px 4px;text-align:center;color:var(--sub-text);">结果</th>';
    html += '</tr></thead>';
    html += '<tbody>';

    const results = backtestData.results;
    // results 已按时间顺序（从旧到新），显示最近 50 条
    const displayList = results.length > 50 ? results.slice(results.length - 50) : results;

    displayList.forEach(function(r) {
      const rowBg = r.hit
        ? 'background:var(--hit-bg);'
        : 'background:var(--miss-bg);';
      const resultText = r.hit ? '命中' : '未中';
      const resultColor = r.hit ? 'var(--fg-green)' : 'var(--fg-red)';

      html += '<tr style="' + rowBg + '">';
      html += '<td style="padding:5px 4px;border-bottom:1px solid var(--border);color:var(--text);">' + r.expect + '</td>';
      html += '<td style="padding:5px 4px;text-align:center;font-weight:700;border-bottom:1px solid var(--border);color:var(--text);">' + (r.num < 10 ? '0' + r.num : r.num) + '</td>';
      html += '<td style="padding:5px 4px;text-align:center;border-bottom:1px solid var(--border);color:var(--text);">' + r.actualEmoji + ' ' + r.actualName + '</td>';
      html += '<td style="padding:5px 4px;text-align:center;border-bottom:1px solid var(--border);color:var(--text);">' + r.miss + '</td>';
      html += '<td style="padding:5px 4px;border-bottom:1px solid var(--border);font-size:10px;color:var(--sub-text);">' + r.top3Names.join(' / ') + '</td>';
      html += '<td style="padding:5px 4px;text-align:center;font-weight:700;color:' + resultColor + ';border-bottom:1px solid var(--border);">' + resultText + '</td>';
      html += '</tr>';
    });

    if (results.length > 50) {
      html += '<tr><td colspan="6" style="padding:8px;text-align:center;color:var(--sub-text);font-size:11px;">仅显示最近 50 条，共 ' + results.length + ' 条</td></tr>';
    }

    html += '</tbody></table>';
    html += '</div>';

    contentEl.innerHTML = html;
    LevelPredictModal._showOverlay();
  },

  _showOverlay: function() {
    LevelPredictModal._modal.style.opacity = '1';
    LevelPredictModal._modal.style.visibility = 'visible';
    LevelPredictModal._modal.querySelector('#level-predict-modal-panel').style.transform = 'scale(1) translateY(0)';
  },

  hide: function() {
    if (!LevelPredictModal._modal) return;
    LevelPredictModal._modal.style.opacity = '0';
    LevelPredictModal._modal.style.visibility = 'hidden';
    LevelPredictModal._modal.querySelector('#level-predict-modal-panel').style.transform = 'scale(0.95) translateY(10px)';
    LevelPredictModal._backtestData = null;
  }
};
