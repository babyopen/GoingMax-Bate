/**
 * 视图层：分析页 - 生肖关联分析标签页
 * 职责：渲染生肖关联分析、精选特码回测弹窗
 * 依赖方向：被 business/ 调用，仅做 DOM 渲染
 * 拆分记录：2026-06-09 从 view-analysis.js 拆分
 */
const ViewAnalysisZodiac = {

  /**
   * 渲染生肖关联分析（接收预处理的渲染数据）
   */
  renderZodiacAnalysis: function(renderData) {
    const zodiacEmptyTip = document.getElementById('zodiacEmptyTip');
    const zodiacContent = document.getElementById('zodiacContent');

    if(!renderData) {
      if(zodiacEmptyTip) zodiacEmptyTip.style.display = 'block';
      if(zodiacContent) zodiacContent.style.display = 'none';
      return;
    }

    if(zodiacEmptyTip) zodiacEmptyTip.style.display = 'none';
    if(zodiacContent) zodiacContent.style.display = 'block';
    ViewAnalysisZodiac._renderZodiacFields(renderData);
    ViewAnalysisZodiac._tailBacktestHtml = renderData.tailBacktestHtml || '';
    ViewAnalysisZodiac._moveZodiacFinalNum();
  },

  _setText: function(id, value) {
    const el = document.getElementById(id);
    if(el) el.innerText = value || '';
  },

  _setHtml: function(id, value) {
    const el = document.getElementById(id);
    if(el) el.innerHTML = value || '';
  },

  _renderZodiacFields: function(renderData) {
    ViewAnalysisZodiac._setText('combo1', renderData.combo1);
    ViewAnalysisZodiac._setText('combo2', renderData.combo2);
    ViewAnalysisZodiac._setText('combo3', renderData.combo3);
    ViewAnalysisZodiac._setHtml('tailZodiacGrid', renderData.tailZodiacHtml);
    ViewAnalysisZodiac._setHtml('zodiacFollowTable', renderData.followTableHtml);
    ViewAnalysisZodiac._setHtml('zodiacTotalGrid', renderData.zodiacTotalHtml);
    ViewAnalysisZodiac._setHtml('zodiacMissGrid', renderData.zodiacMissHtml);
    ViewAnalysisZodiac._setText('zodiacFinalNum', renderData.finalNums);
  },

  _moveZodiacFinalNum: function() {
    const zodiacFinalNum = document.getElementById('zodiacFinalNum');
    const coreConclusion = document.querySelector('.core-conclusion');
    if (zodiacFinalNum && coreConclusion && coreConclusion.parentNode &&
        coreConclusion.compareDocumentPosition(zodiacFinalNum) & Node.DOCUMENT_POSITION_FOLLOWING) {
      coreConclusion.parentNode.insertBefore(zodiacFinalNum, coreConclusion);
    }
  },

  /**
   * 2026-08-17 新增：打开 #tailZodiacGrid 回测弹窗
   * 显示每个有次数的"尾数-生肖"组合的具体命中期号
   */
  _tailBacktestHtml: '',

  showTailBacktestModal: function() {
    const modal = document.getElementById('tailBacktestModal');
    if(!modal) return;
    const body = ViewAnalysisZodiac._tailBacktestHtml || '<div class="tail-backtest-empty">暂无数据，请先同步分析</div>';
    let html = '';
    html += '<div class="tail-backtest-overlay" data-action="closeTailBacktest"></div>';
    html += '<div class="tail-backtest-content">';
    html += '<div class="tail-backtest-header">';
    html += '<h3>📊 尾数-生肖回测记录</h3>';
    html += '<span class="tail-backtest-close" data-action="closeTailBacktest">✕</span>';
    html += '</div>';
    html += '<div class="tail-backtest-body">' + body + '</div>';
    html += '</div>';
    modal.innerHTML = html;
    modal.style.display = 'block';
  },

  closeTailBacktestModal: function() {
    const modal = document.getElementById('tailBacktestModal');
    if(modal) modal.style.display = 'none';
  },

  /**
   * 显示精选推荐号码 5 维算法回测弹窗（图片式排版）
   */
  showFinalBacktestModal: function(backtestData, nextPredictText, nextExpect) {
    if (!backtestData || !backtestData.details) return;
    const existing = document.getElementById('finalBacktestModal');
    if (existing) existing.remove();
    ViewAnalysisZodiac._ensureFinalBacktestAnimations();

    const overlay = document.createElement('div');
    overlay.id = 'finalBacktestModal';
    overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:var(--modal-overlay-bg,rgba(0,0,0,0.45));-webkit-backdrop-filter:blur(var(--modal-overlay-blur,8px));backdrop-filter:blur(var(--modal-overlay-blur,8px));display:flex;align-items:center;justify-content:center;z-index:10000;padding:16px;opacity:0;animation:fadeIn 0.25s ease forwards;';
    overlay.innerHTML = ViewAnalysisZodiac._buildFinalBacktestHtml(backtestData, nextPredictText, nextExpect);
    document.body.appendChild(overlay);
    ViewAnalysisZodiac._bindFinalBacktestClose(overlay);
  },

  _buildFinalBacktestHtml: function(backtestData, nextPredictText, nextExpect) {
    return ViewAnalysisZodiac._buildFinalBacktestHeaderHtml(backtestData)
      + ViewAnalysisZodiac._buildFinalStreakHtml(backtestData.currentStreak)
      + ViewAnalysisZodiac._buildNextPredictHtml(nextPredictText, nextExpect, backtestData.details)
      + ViewAnalysisZodiac._buildFinalBacktestDetailsHtml(backtestData)
      + ViewAnalysisZodiac._buildFinalBacktestFooterHtml(backtestData);
  },

  _buildFinalBacktestHeaderHtml: function(backtestData) {
    let html = '<div style="background:var(--modal-bg,var(--card));border-radius:var(--modal-panel-radius,20px);width:100%;max-width:420px;max-height:86vh;overflow-y:auto;padding:18px;box-shadow:var(--modal-panel-shadow,0 20px 60px rgba(0,0,0,0.25));-webkit-backdrop-filter:blur(var(--modal-glass-blur,30px)) saturate(var(--modal-glass-saturate,1.8));backdrop-filter:blur(var(--modal-glass-blur,30px)) saturate(var(--modal-glass-saturate,1.8));transform:scale(0.95);animation:scaleIn 0.25s ease forwards;">';
    html += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid rgba(128,128,128,0.18);">';
    html += '<h3 style="font-size:16px;font-weight:700;color:var(--text);margin:0;">📜 精选特码回测记录</h3>';
    html += '<button id="closeFinalBacktestBtn" style="background:none;border:none;font-size:24px;color:var(--sub-text);cursor:pointer;padding:4px 8px;line-height:1;">&times;</button>';
    html += '</div>';
    html += '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;">';
    html += '<div style="background:var(--bg-secondary);padding:10px;border-radius:10px;text-align:center;">';
    html += '<div style="font-size:11px;color:var(--sub-text);margin-bottom:4px;">回测期数</div>';
    html += '<div style="font-size:18px;font-weight:700;color:var(--text);">' + backtestData.totalTests + '</div>';
    html += '</div>';
    html += '<div style="background:rgba(48,209,88,0.12);padding:10px;border-radius:10px;text-align:center;">';
    html += '<div style="font-size:11px;color:var(--sub-text);margin-bottom:4px;">号码命中</div>';
    html += '<div style="font-size:18px;font-weight:700;color:var(--fg-green);">' + backtestData.totalHits + '</div>';
    html += '</div>';
    html += '<div style="background:rgba(10,132,255,0.12);padding:10px;border-radius:10px;text-align:center;">';
    html += '<div style="font-size:11px;color:var(--sub-text);margin-bottom:4px;">命中率</div>';
    html += '<div style="font-size:18px;font-weight:700;color:var(--fg-ios-blue);">' + backtestData.totalHitRate + '%</div>';
    html += '</div>';
    html += '</div>';
    return html;
  },

  _buildFinalStreakHtml: function(currentStreak) {
    let html = '';
    if (currentStreak > 0) {
      html += '<div style="background:linear-gradient(135deg, rgba(255,159,10,0.15), rgba(255,159,10,0.06));border-left:3px solid var(--fg-orange);padding:8px 12px;border-radius:8px;margin-bottom:12px;">';
      html += '<div style="font-size:12px;color:var(--sub-text);">当前号码连中</div>';
      html += '<div style="font-size:18px;font-weight:700;color:var(--fg-orange);">' + currentStreak + ' 期 🔥</div>';
      html += '</div>';
    }
    return html;
  },

  _buildNextPredictHtml: function(nextPredictText, nextExpect, details) {
    if (!nextPredictText) return '';
    const pureNums = nextPredictText.replace('✅ 精选特码：', '').trim();
    const predictNumsArr = pureNums.split(' ').filter(Boolean);
    const nextExpLabel = ViewAnalysisZodiac._getNextExpectLabel(nextExpect, details);
    const predictNumsHtml = predictNumsArr.map(function(n) {
      return '<span style="color:var(--fg-ios-blue);">' + Utils.formatNum(Number(n)) + '</span>';
    }).join(' ');
    let html = '<div style="background:linear-gradient(135deg, rgba(10,132,255,0.10), rgba(10,132,255,0.04));border:1px solid rgba(10,132,255,0.25);border-radius:10px;padding:10px 12px;margin-bottom:12px;">';
    html += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">';
    html += '<div style="font-size:13px;font-weight:700;color:var(--fg-ios-blue);">🔮 下期预测 · ' + nextExpLabel + '期</div>';
    html += '<button data-action="copyPredictNums" data-predict-nums="' + pureNums.replace(/"/g, '&quot;') + '" style="background:rgba(10,132,255,0.15);border:none;color:var(--fg-ios-blue);font-size:10px;padding:2px 8px;border-radius:4px;cursor:pointer;white-space:nowrap;">📋 复制</button>';
    html += '</div>';
    html += '<div style="font-size:13px;line-height:1.7;">';
    html += '<span style="color:var(--text);">【</span>';
    html += '<span style="letter-spacing:1px;">' + predictNumsHtml + '</span>';
    html += '<span style="color:var(--text);">】</span>';
    html += '<span style="color:var(--text);margin-left:6px;">开:</span>';
    html += '<span style="color:var(--text);font-weight:700;">—</span>';
    html += '<span style="color:#fff;background:var(--primary-bg);padding:1px 6px;border-radius:4px;font-size:11px;font-weight:700;margin-left:6px;">待开奖</span>';
    html += '</div></div>';
    return html;
  },

  _getNextExpectLabel: function(nextExpect, details) {
    if (nextExpect) return String(nextExpect);
    if (details && details[0] && details[0].expect) {
      return String(Number(details[0].expect) + 1);
    }
    return '';
  },

  _buildFinalBacktestDetailsHtml: function(backtestData) {
    let html = '<div style="background:var(--bg-secondary);border:1px solid var(--border);border-radius:8px;overflow:hidden;margin-bottom:12px;">';
    html += '<div style="background:var(--card);padding:8px 10px;font-size:12px;font-weight:700;color:var(--text);border-bottom:1px solid var(--border);">';
    html += '📋 近期 ' + backtestData.recentTests + ' 期回测明细（红字=算法25推荐，灰字=随机补足5个，蓝字=命中）';
    html += '</div>';
    html += '<div style="max-height:46vh;overflow-y:auto;padding:2px 0;">';
    backtestData.details.forEach(function(item) {
      html += ViewAnalysisZodiac._buildFinalBacktestDetailItem(item);
    });
    html += '</div></div>';
    return html;
  },

  _buildFinalBacktestDetailItem: function(item) {
    const hitTag = item.isHit ? '<span style="color:#fff;background:var(--green-btn-bg);padding:1px 6px;border-radius:4px;font-size:11px;font-weight:700;margin-left:4px;">准</span>'
                              : '<span style="color:#fff;background:var(--danger);padding:1px 6px;border-radius:4px;font-size:11px;font-weight:700;margin-left:4px;">错</span>';
    const actualNumStr = Utils.formatNum(item.actualNumber || 0);
    const numsHtml = ViewAnalysisZodiac._buildFinalRecommendedNumsHtml(item);
    let html = '<div style="display:flex;align-items:center;flex-wrap:wrap;padding:7px 10px;border-bottom:1px solid var(--border);font-size:13px;line-height:1.6;">';
    html += '<span style="font-weight:700;color:var(--text);min-width:60px;">' + item.expect + '期</span>';
    html += '<span style="color:var(--text);margin:0 2px;">【</span>';
    html += '<span style="letter-spacing:1px;">' + numsHtml + '</span>';
    html += '<span style="color:var(--text);margin:0 2px;">】</span>';
    html += '<span style="color:var(--text);">开:</span>';
    html += '<span style="color:var(--fg-ios-blue);font-weight:700;">' + actualNumStr + '</span>';
    html += hitTag;
    html += '</div>';
    return html;
  },

  _buildFinalRecommendedNumsHtml: function(item) {
    return (item.recommendedNums || []).map(function(item2) {
      const n = typeof item2 === 'object' ? item2.num : item2;
      const isRandom = typeof item2 === 'object' && item2.isRandom === true;
      const ns = Utils.formatNum(n);
      if (n === item.actualNumber) {
        return '<span style="color:var(--fg-ios-blue);font-weight:700;">' + ns + '</span>';
      }
      if (isRandom) {
        return '<span style="color:var(--sub-text);">' + ns + '</span>';
      }
      return '<span style="color:var(--fg-red);">' + ns + '</span>';
    }).join(' ');
  },

  _buildFinalBacktestFooterHtml: function(backtestData) {
    let html = '<div style="background:var(--bg-secondary);padding:10px 12px;border-radius:8px;font-size:11px;color:var(--sub-text);line-height:1.6;">';
    html += '• 算法：每期用其前 12 期窗口跑 5 维加权打分（头/尾/色/五行 + 跟随生肖）<br>';
    html += '• 展示 25 个算法推荐号 + 5 个从 1-49 随机补足号，共 30 个 vs 实际特码判定<br>';
    html += '• 最近 ' + backtestData.recentTests + ' 期命中 <strong style="color:var(--fg-green);">' + backtestData.recentHits + '</strong> 次 (' + backtestData.recentHitRate + '%)<br>';
    html += '• 数据仅供参考，不构成投资建议';
    html += '</div></div>';
    return html;
  },

  _ensureFinalBacktestAnimations: function() {
    if (document.getElementById('finalBacktestAnimations')) return;
    const styleEl = document.createElement('style');
    styleEl.id = 'finalBacktestAnimations';
    styleEl.textContent = '@keyframes fadeIn{from{opacity:0}to{opacity:1}}@keyframes scaleIn{from{transform:scale(0.95)}to{transform:scale(1)}}@keyframes fadeOut{from{opacity:1}to{opacity:0}}';
    document.head.appendChild(styleEl);
  },

  _bindFinalBacktestClose: function(overlay) {
    const closeHandler = function() {
      overlay.style.animation = 'fadeOut 0.2s ease forwards';
      setTimeout(function() { overlay.remove(); }, 200);
    };
    const closeBtn = document.getElementById('closeFinalBacktestBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeHandler);
    overlay.addEventListener('click', function(e) {
      if (e.target === overlay) closeHandler();
    });
  }

};

// 挂载到 ViewAnalysis 以保持外部 API 兼容
if (typeof ViewAnalysis !== 'undefined') {
  ViewAnalysis.renderZodiacAnalysis = ViewAnalysisZodiac.renderZodiacAnalysis;
  ViewAnalysis.showFinalBacktestModal = ViewAnalysisZodiac.showFinalBacktestModal;
  // 2026-08-17 新增：#tailZodiacGrid 回测弹窗
  ViewAnalysis.showTailBacktestModal = ViewAnalysisZodiac.showTailBacktestModal;
  ViewAnalysis.closeTailBacktestModal = ViewAnalysisZodiac.closeTailBacktestModal;
}
