/**
 * 视图层：Giong 频率评级面板（giong panel）
 * 职责：渲染"资料页"中的"Giong标签页"，包含 12/24/36 期窗口频率评级 + 未推荐区域 + 综合分析 + 区域变动追踪
 * 依赖方向：被 business-main.js / event.js 调用
 * 拆分记录：2026-06-09 从 view-zodiac-prediction.js 拆分
 *          2026-06-09 拆分综合分析子标签页（大小/单双/五行/波色）到独立文件
 *            - view-zodiac-giong-size.js    ：大小分析子标签页
 *            - view-zodiac-giong-oddeven.js ：单双分析子标签页
 *            - view-zodiac-giong-wuxing.js  ：五行分析子标签页
 *            - view-zodiac-giong-color.js   ：波色分析子标签页
 */
const ViewZodiacGiong = {

  /**
   * 缓存最近一次频率评级结果，供事件层使用（弹出统计时按生肖定位）
   */
  _cachedFreqResult: null,

  /**
   * 缓存区域变动追踪完整记录，供弹窗打开时使用
   * v2.7.0：展开更多改为弹窗展示，不再原地展开/折叠
   */
  _cachedZoneChangeRecords: null,
  _cachedZoneChangeWindowSize: 12,
  /**
   * 缓存多窗口区域追踪完整数据，供弹窗打开时使用
   */
  _cachedZoneChangeMultiBaseRecords: null,
  _cachedZoneChangeMultiRecordMaps: null,

  /**
   * 频率评级主面板（12/24/36 期窗口的滑动 swiper）
   */
  renderFrequencyRating: function(freqResult) {
    const grid = document.getElementById('giongFreqGrid');
    if (!grid) return;

    ViewZodiacGiong._cachedFreqResult = freqResult;

    if (!freqResult) {
      grid.innerHTML = '<div class="empty-tip">数据不足（需至少12期历史数据）</div>';
      return;
    }

    const periods = [
      { key: 'p12', label: '12期窗口' },
      { key: 'p24', label: '24期窗口' },
      { key: 'p36', label: '36期窗口' }
    ];

    grid.innerHTML = ViewZodiacGiong._renderFrequencyPanels(freqResult, periods) +
      ViewZodiacGiong._renderFrequencyTabs(periods);
  },

  _renderFrequencyPanels: function(freqResult, periods) {
    const zoneOrder = ['封顶区', '降权区', '过热区', '热号区', '活跃区', '穿插区', '冷号区'];
    // 12 期窗口无"过热区/活跃区"，与业务侧 getZone12/24/36 返回集合一致
    const ZONES_12 = ['封顶区', '降权区', '热号区', '穿插区', '冷号区'];
    const zoneOrderByWindow = { 'p12': ZONES_12, 'p24': zoneOrder, 'p36': zoneOrder };
    let html = '<div class="freq-panels-container" id="freqPanelsContainer">';
    periods.forEach(function(period) {
      const zones = zoneOrderByWindow[period.key] || zoneOrder;
      html += ViewZodiacGiong._renderFrequencyPanel(freqResult[period.key], period, zones);
    });
    html += '</div>';
    return html;
  },

  _renderFrequencyPanel: function(data, period, zonesForWindow) {
    if (!data) {
      return '<div class="freq-panel" data-freq-panel="' + period.key + '" style="display:none;">' +
        '<div class="empty-tip">数据不足</div></div>';
    }
    const grouped = {};
    zonesForWindow.forEach(function(z) { grouped[z] = []; });
    data.forEach(function(item) { grouped[item.zone].push(item); });
    const display = period.key === 'p12' ? '' : ' style="display:none;"';
    let html = '<div class="freq-panel" data-freq-panel="' + period.key + '"' + display + '>';
    zonesForWindow.forEach(function(zone) {
      html += ViewZodiacGiong._renderFrequencyZone(zone, grouped[zone] || [], period.key);
    });
    html += '</div>';
    return html;
  },

  _renderFrequencyZone: function(zone, items, periodKey) {
    // 始终渲染区域标题，空区域也展示次数区间
    const winSize = parseInt(String(periodKey).replace(/\D/g, ''), 10) || 12;
    let html = '<div class="zone-section"><div class="zone-section-header">';
    html += '<span class="freq-zone-tag ' + ViewCommon.getZoneClass(zone, '') + '">' + ViewCommon.getZoneLabel(zone, winSize) + '</span>';
    html += '<span class="zone-count-badge">' + items.length + '个</span>';
    html += '</div><div class="zone-card-list">';
    items.forEach(function(item) { html += ViewZodiacGiong._renderFrequencyCard(item); });
    html += '</div></div>';
    return html;
  },

  _renderFrequencyCard: function(item) {
    const badgeClass = ViewCommon.getZoneClass(item.zone, '');
    let droppedArrow = '';
    if (item.willDrop) {
      droppedArrow = '<span class="drop-arrow">▼</span>';
    } else if (item.willDowngrade) {
      droppedArrow = '<span class="drop-arrow drop-arrow-yellow">▼</span>';
    }
    let html = '<div class="zone-zod-card" data-action="showZodiacStat" data-zodiac="' + item.zodiac + '">';
    html += '<div class="zod-card-count-badge ' + badgeClass + '">' + item.count + droppedArrow + '</div>';
    html += '<div class="zod-card-name">' + item.zodiac + '</div>';
    html += '<div class="zod-card-stats"><span class="zod-card-miss">' + item.miss + '期</span></div>';
    html += '</div>';
    return html;
  },

  _renderFrequencyTabs: function(periods) {
    let html = '<div class="freq-tabs-bar" id="freqTabsBar">';
    periods.forEach(function(period, idx) {
      const activeClass = idx === 0 ? ' active' : '';
      html += '<button class="freq-tab-btn' + activeClass + '" data-freq-key="' + period.key + '" data-action="switchFreqTab">' + period.label + '</button>';
    });
    html += '</div>';
    return html;
  },

  /**
   * 最近一期某生肖出现后，最可能的跟随生肖
   */
  renderLatestFollowStats: function(latestData) {
    const container = document.getElementById('latestFollowStatsPanel');
    if (!container) return;
    if (!latestData) {
      container.innerHTML = '';
      return;
    }

    let html = '<div class="latest-follow-card">';
    html += '<button type="button" class="latest-follow-header follow-collapse-header" data-action="toggleFollowCollapse" aria-expanded="false" aria-controls="latestFollowContent">';
    html += '<span class="latest-follow-subtitle">第' + latestData.expect + '期 <strong>' + latestData.zodiac + '</strong> 出现后的跟随情况</span>';
    html += '<span class="follow-collapse-label">展开</span>';
    html += '</button>';
    if (latestData.topFollowers && latestData.topFollowers.length > 0) {
      html += ViewZodiacGiong._renderLatestFollowContent(latestData);
    } else {
      html += '<div class="latest-follow-empty follow-collapse-content" id="latestFollowContent" hidden>暂无跟随数据</div>';
    }
    html += '</div>';
    container.innerHTML = html;
  },

  _renderLatestFollowContent: function(latestData) {
    // 复制按钮阻止冒泡，避免触发父级的回测弹窗动作
    const zodiacsTop6 = latestData.topFollowers.slice(0, 6).map(function(it){ return it.zodiac; }).join(' ');
    let html = '<div class="latest-follow-content follow-collapse-content" id="latestFollowContent" data-action="showLatestFollowBacktest" data-zodiac="' + latestData.zodiac + '" style="cursor:pointer;" hidden>';
    html += '<button type="button" class="latest-follow-copy-btn" data-action="copyZodiacTop6" data-tails="' + zodiacsTop6 + '" title="复制 Top 6 跟随生肖" aria-label="复制 Top 6 跟随生肖">';
    html += '<svg class="latest-follow-copy-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">';
    html += '<path fill="currentColor" d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z"/>';
    html += '</svg></button>';
    html += ViewZodiacGiong._renderLatestFollowChain(latestData);
    html += ViewZodiacGiong._renderLatestFollowItems(latestData.topFollowers);
    html += '</div>';
    return html;
  },

  _renderLatestFollowChain: function(latestData) {
    let html = '<div class="latest-follow-chain">';
    html += '<span class="latest-zodiac">' + latestData.zodiac + '</span>';
    latestData.topFollowers.forEach(function(item) {
      html += '<span class="follow-arrow">→</span>';
      html += '<span class="follow-zodiac">' + item.zodiac + '</span>';
    });
    html += '</div>';
    return html;
  },

  _renderLatestFollowItems: function(topFollowers) {
    let html = '<div class="latest-follow-stats">';
    topFollowers.forEach(function(item) {
      html += '<div class="latest-follow-item">';
      html += '<div class="latest-follow-name">' + item.zodiac + '</div>';
      html += '<div class="latest-follow-count">' + item.count + '次</div>';
      html += '<div class="latest-follow-percent">' + item.percentage + '%</div>';
      html += '</div>';
    });
    html += '</div>';
    return html;
  },

  /**
   * 2026-08-18 新增：生肖跟随 Top 6 回测弹窗
   * 数据源：ZodiacPrediction.runZodiacFollowBacktest(historyData)
   * 模板：复用 ViewCommon.showBacktestModal（含总测试/命中/命中率/连中 + 详情列表）
   * 命中判定：actualZodiac ∈ predictedZodiacTop6（Top 6 推荐命中）
   */
  showLatestFollowBacktestModal: function(backtestData) {
    const modalTitle = '📊 生肖跟随回测追踪';
    ViewCommon.showBacktestModal({
      modalId: 'latestFollowBacktestModal',
      title: modalTitle,
      closeBtnId: 'closeLatestFollowBacktestBtn',
      highlightColor: '#AF52DE',
      highlightTextColor: 'var(--fg-purple)',
      backtestData: backtestData,
      labels: { predicted: '预测', actual: '实际' },
      formatValue: function(item) {
        return {
          pred: item.predictedZodiacTop6 || [item.predictedZodiac],
          actual: String(item.actualZodiac)
        };
      },
      footerNote: '• 核对逻辑：每条记录对应「上一期特码生肖 → 本期（被验证期）特码生肖」是否在 Top 6 中；命中（紫色高亮）即对应成功<br>' +
        '• 每期取当期特码生肖，在其之前的历史中凑足 6 个不同跟随生肖（按频次降序）作为本期 Top 6 核对基准<br>' +
        '• 最近 ' + backtestData.recentTests + ' 期命中 <strong>' + backtestData.recentHits + '</strong> 次 (' + backtestData.recentHitRate + '%)（Top 6 命中）<br>' +
        '• 数据仅供参考，不构成投资建议'
    });
  },

  /**
   * 2026-08-18 新增：尾数跟随卡片
   * 取本期特码尾数，过去 24 期窗口内统计该尾数出现后下一期实际开出的尾数分布
   * 数据源：ZodiacPrediction.getLatestTailFollowStats(historyData)
   * 容器：#latestTailFollowPanel（位于综合分析卡片下方）
   */
  renderLatestTailFollowStats: function(tailData) {
    const container = document.getElementById('latestTailFollowPanel');
    if (!container) return;
    if (!tailData) {
      container.innerHTML = '';
      return;
    }

    let html = '<div class="tail-follow-card">';
    html += '<button type="button" class="tail-follow-header follow-collapse-header" data-action="toggleFollowCollapse" aria-expanded="false" aria-controls="tailFollowContent">';
    html += '<span class="tail-follow-subtitle">第' + tailData.expect + '期 尾数 <strong class="tail-follow-current">' + tailData.tail + '</strong> 后的跟随情况</span>';
    html += '<span class="follow-collapse-label">展开</span>';
    html += '</button>';
    if (tailData.sampleCount === 0) {
      html += '<div class="tail-follow-empty follow-collapse-content" id="tailFollowContent" hidden>过去 ' + tailData.windowSize + ' 期内未出现相同尾数，暂无跟随数据</div>';
    } else {
      html += ViewZodiacGiong._renderLatestTailFollowContent(tailData);
    }
    html += '</div>';
    container.innerHTML = html;
    ViewZodiacGiong._moveLatestTailFollowPanel(container);
  },

  _renderLatestTailFollowContent: function(tailData) {
    // 复制按钮阻止冒泡，避免触发父级的回测弹窗动作
    const tailsTop6 = tailData.topFollowers.slice(0, 6).map(function(it){ return it.tail; }).join(' ');
    let html = '<div class="tail-follow-content follow-collapse-content" id="tailFollowContent" data-action="showTailBacktest" data-tail="' + tailData.tail + '" style="cursor:pointer;" hidden>';
    html += '<button type="button" class="tail-follow-copy-btn" data-action="copyTailTop6" data-tails="' + tailsTop6 + '" title="复制 Top 6 跟随尾数" aria-label="复制 Top 6 跟随尾数">';
    html += '<svg class="tail-follow-copy-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">';
    html += '<path fill="currentColor" d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z"/>';
    html += '</svg></button>';
    html += ViewZodiacGiong._renderTailFollowChain(tailData);
    html += ViewZodiacGiong._renderTailFollowItems(tailData.topFollowers);
    html += '<div class="tail-follow-sample">样本数：' + tailData.sampleCount + ' 次跟随 · 点击查看回测</div>';
    html += '</div>';
    return html;
  },

  _renderTailFollowChain: function(tailData) {
    let html = '<div class="tail-follow-chain">';
    html += '<span class="tail-follow-current-tag">' + tailData.tail + '</span>';
    tailData.topFollowers.forEach(function(item) {
      html += '<span class="follow-arrow">→</span>';
      html += '<span class="tail-follow-target">' + item.tail + '</span>';
    });
    html += '</div>';
    return html;
  },

  _renderTailFollowItems: function(topFollowers) {
    let html = '<div class="tail-follow-stats">';
    topFollowers.forEach(function(item) {
      html += '<div class="tail-follow-item">';
      html += '<div class="tail-follow-name">' + item.tail + '</div>';
      html += '<div class="tail-follow-count">' + item.count + '次</div>';
      html += '<div class="tail-follow-percent">' + item.percentage + '%</div>';
      html += '</div>';
    });
    html += '</div>';
    return html;
  },

  _moveLatestTailFollowPanel: function(container) {
    // 固定 HTML 中综合分析在前，此处维持尾数跟随卡片在前的展示顺序
    const combinedPanel = document.getElementById('combinedAnalysisPanel');
    if (combinedPanel && combinedPanel.parentNode === container.parentNode && combinedPanel.nextElementSibling === container) {
      container.parentNode.insertBefore(container, combinedPanel);
    }
  },

  /**
   * 2026-08-18 新增：尾数跟随 Top 6 回测弹窗
   * 数据源：ZodiacPrediction.runTailBacktest(historyData, 24)
   * 模板：复用 ViewCommon.showBacktestModal（含总测试/命中/命中率/连中 + 详情列表）
   * 命中判定：actualTail ∈ predictedTailTop5（Top 6 推荐命中）
   */
  showTailBacktestModal: function(backtestData) {
    // 2026-08-18：按 currentTail 回测时，标题显示具体尾数（如"尾数 8 跟随回测"）
    // backtestData.currentTail 由业务层模式②传入
    const modalTitle = backtestData && backtestData.currentTail !== undefined
      ? '📊 尾数 ' + backtestData.currentTail + ' 跟随回测'
      : '📊 尾数跟随回测追踪';
    ViewCommon.showBacktestModal({
      modalId: 'tailBacktestModal',
      title: modalTitle,
      closeBtnId: 'closeTailBacktestBtn',
      highlightColor: '#9333EA', highlightTextColor: 'var(--fg-purple)',
      backtestData: backtestData,
      labels: { predicted: '预测', actual: '实际' },
      // 2026-08-18：弹出窗口显示 Top 6 推荐（与卡片底部 Top 6 列表对齐）
      //   - fmtVal.pred = 数组 [尾X, 尾Y, ...]，由 showBacktestModal 模板逐项渲染
      //   - 命中项用紫色高亮（#A78BFA），未命中普通色
      //   - actual 返回纯数字字符串，便于与 pred 数组元素做精确比对（p === actual）
      //     避免"尾3" vs "3" 不匹配导致命中项无法高亮
      formatValue: function(item) {
        return {
          pred: item.predictedTailTop5 || [item.predictedTail],
          actual: String(item.actualTail)
        };
      },
      footerNote: '• 核对逻辑：每条记录对应「上一期特码尾数 → 本期（被验证期）特码尾数」是否在 Top 6 中；命中（紫色高亮）即对应成功<br>' +
        '• 每期取当期特码尾数，在其之前的历史中凑足 6 个不同跟随尾数（按频次降序）作为本期 Top 6 核对基准<br>' +
        '• 最近 ' + backtestData.recentTests + ' 期命中 <strong>' + backtestData.recentHits + '</strong> 次 (' + backtestData.recentHitRate + '%)（Top 6 命中）<br>' +
        '• 数据仅供参考，不构成投资建议'
    });
  },

  /**
   * 区域综合推荐（在 Giong 面板的"区域推荐"区域）
   */
  renderZoneRecommend: function(zodiacList, nextExpect) {
    const container = document.getElementById('giongRecommendPanel');
    if (!container) return;
    if (!zodiacList || !zodiacList.length) {
      container.innerHTML = '';
      return;
    }

    let title = '区域综合推荐';
    if (nextExpect) title = '第' + nextExpect + '期推荐';
    let html = '<div class="giong-header-row">';
    html += '<div class="analysis-section-title">' + title + '</div>';
    html += '<button class="db-copy-btn" data-action="copyZodiacTop6" type="button" aria-label="复制 Giong 推荐生肖"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg></button>';
    html += '</div><div class="zodiac-static-grid">';
    zodiacList.forEach(function(item, idx) {
      html += ViewZodiacGiong._renderZoneRecommendCard(item, idx);
    });
    html += '</div>';
    container.innerHTML = html;
  },

  _renderZoneRecommendCard: function(item, idx) {
    const zodiac = Array.isArray(item) ? item[0] : item;
    const rankNum = idx + 1;
    let cardClass = '';
    if (rankNum === 1) cardClass = 'card-rank-1';
    else if (rankNum === 2) cardClass = 'card-rank-2';
    else if (rankNum === 3) cardClass = 'card-rank-3';
    else cardClass = 'card-rank-other';
    const emoji = ZodiacPrediction.getZodiacEmoji(zodiac);
    return ViewCommon.renderZodiacCardHtml(zodiac, rankNum, cardClass, emoji);
  },

  /**
   * 区域回测追踪
   */
  renderZoneBacktest: function(summary) {
    const container = document.getElementById('giongBacktestPanel');
    if (!container) return;
    if (!summary || !summary.total) {
      container.innerHTML = '<div class="empty-tip">暂无回测数据</div>';
      return;
    }
    const hitClass = ViewCommon.getRateClass(summary.hitRate);
    container.innerHTML = ViewZodiacGiong._renderZoneBacktestSummary(summary, hitClass) +
      ViewZodiacGiong._renderZoneBacktestRecords(summary.records);
  },

  _renderZoneBacktestSummary: function(summary, hitClass) {
    let html = '<div class="backtest-summary">';
    html += '<div class="backtest-summary-title">区域回测追踪（前6名）</div>';
    html += '<div class="backtest-summary-row"><div class="backtest-stat">';
    html += '<span class="backtest-stat-label">回测期数</span>';
    html += '<span class="backtest-stat-value">' + summary.total + '期</span>';
    html += '</div><div class="backtest-stat">';
    html += '<span class="backtest-stat-label">命中次数</span>';
    html += '<span class="backtest-stat-value">' + summary.hits + '次</span>';
    html += '</div><div class="backtest-stat">';
    html += '<span class="backtest-stat-label">命中率</span>';
    html += '<span class="backtest-stat-value ' + hitClass + '">' + summary.hitRate + '%</span>';
    html += '</div></div><div class="backtest-breakdown">';
    html += '<span class="backtest-breakdown-item">🥇No.1：' + summary.top1Hits + '次</span>';
    html += '<span class="backtest-breakdown-item">🥈No.2：' + summary.top2Hits + '次</span>';
    html += '<span class="backtest-breakdown-item">🥉No.3：' + summary.top3Hits + '次</span>';
    html += '</div></div>';
    return html;
  },

  _renderZoneBacktestRecords: function(records) {
    let html = '<div class="backtest-records backtest-records-inline">';
    records.slice(0, 30).forEach(function(r) {
      html += ViewZodiacGiong._renderZoneBacktestRecord(r);
    });
    html += '</div>';
    return html;
  },

  _renderZoneBacktestRecord: function(r) {
    const hitText = r.hit ? '准' : '错';
    const hitRowClass = r.hit ? 'backtest-hit' : 'backtest-miss';
    const top6Html = ViewZodiacGiong._renderZoneBacktestTop6(r);
    const actualNumRaw = r.actualTe !== undefined ? r.actualTe : (r.actualNumber !== undefined ? r.actualNumber : '');
    const actualNum = Utils.formatNum(actualNumRaw);
    let html = '<div class="backtest-record-row ' + hitRowClass + '">';
    html += '<span class="backtest-record-period">' + r.expect + '期:</span>';
    html += '<span class="backtest-record-predict">【<span class="backtest-record-zodiacs">' + top6Html + '</span>】</span>';
    html += '<span class="backtest-record-result">开:<b>' + r.actualZodiac + '</b>' + actualNum + '<span class="backtest-record-hittext">' + hitText + '</span></span>';
    html += '</div>';
    return html;
  },

  _renderZoneBacktestTop6: function(r) {
    if (r.hit && r.hitRank >= 1 && r.hitRank <= r.top6.length) {
      const hitIdx = r.hitRank - 1;
      return r.top6.map(function(z, i) {
        if (i === hitIdx) return '<span class="backtest-record-zodiac-hit">' + z + '</span>';
        return z;
      }).join('');
    }
    return r.top6.join('');
  },

  renderZoneBacktestEmpty: function() {
    const container = document.getElementById('giongBacktestPanel');
    if (!container) return;
    container.innerHTML = '<div class="empty-tip">计算中…</div>';
  },

  initFreqSwiper: function() {
    ViewCommon._createSwiper({
      wrapperId: 'freqSwiperWrapper', cardSelector: '.freq-card',
      dotsId: 'freqSwiperDots', dotClass: 'freq-swiper-dot',
      updateRef: 'ViewZodiacGiong.freqSwiperUpdate',
      dataAttr: ['data-freq-current', '0']
    });
  },

  /**
   * 综合分析（大小/单双/五行/波色 切换面板）
   * 子标签页内容由 view-zodiac-giong-size.js 等子文件挂载到 ViewZodiacGiong
   */
  renderCombinedAnalysis: function(sizeData, oddEvenData, wuxingData, colorData) {
    const container = document.getElementById('combinedAnalysisPanel');
    if (!container) return;
    if (!sizeData && !oddEvenData && !wuxingData && !colorData) {
      container.innerHTML = '';
      return;
    }

    let html = '<div class="combined-analysis-card">';
    html += ViewZodiacGiong._renderCombinedTabs();
    html += ViewZodiacGiong._renderCombinedPanels(sizeData, oddEvenData, wuxingData, colorData);
    html += '</div>';
    container.innerHTML = html;
    ViewZodiacGiong._bindCombinedTabs(container);
  },

  _renderCombinedTabs: function() {
    let html = '<div class="combined-tabs">';
    html += '<button type="button" class="combined-tab active" data-tab="size">大小</button>';
    html += '<button type="button" class="combined-tab" data-tab="oddeven">单双</button>';
    html += '<button type="button" class="combined-tab" data-tab="wuxing">五行</button>';
    html += '<button type="button" class="combined-tab" data-tab="color">波色</button>';
    html += '</div>';
    return html;
  },

  _renderCombinedPanels: function(sizeData, oddEvenData, wuxingData, colorData) {
    let html = '<div class="combined-content">';
    html += '<div class="combined-panel active" id="panel-size">';
    html += ViewZodiacGiong._renderSizeContent(sizeData) + '</div>';
    html += '<div class="combined-panel" id="panel-oddeven">';
    html += ViewZodiacGiong._renderOddEvenContent(oddEvenData) + '</div>';
    html += '<div class="combined-panel" id="panel-wuxing">';
    html += ViewZodiacGiong._renderWuxingContent(wuxingData) + '</div>';
    html += '<div class="combined-panel" id="panel-color">';
    html += ViewZodiacGiong._renderColorContent(colorData) + '</div>';
    html += '</div>';
    return html;
  },

  _bindCombinedTabs: function(container) {
    container.querySelectorAll('.combined-tab').forEach(function(tab) {
      tab.addEventListener('click', function() {
        container.querySelectorAll('.combined-tab').forEach(function(t) { t.classList.remove('active'); });
        container.querySelectorAll('.combined-panel').forEach(function(p) { p.classList.remove('active'); });
        tab.classList.add('active');
        const panelId = 'panel-' + tab.getAttribute('data-tab');
        document.getElementById(panelId).classList.add('active');
      });
    });
  },

  /**
   * 切换频率面板标签（12期/24期/36期）
   */
  switchFreqTabUI: function(freqKey) {
    document.querySelectorAll('.freq-tab-btn').forEach(function(btn) {
      btn.classList.toggle('active', btn.dataset.freqKey === freqKey);
    });
    document.querySelectorAll('.freq-panel').forEach(function(panel) {
      panel.style.display = panel.dataset.freqPanel === freqKey ? '' : 'none';
    });
  },

  /**
   * 区域变动追踪（不同窗口大小下生肖区域的变化）
   * 2026-06-09 从 view-zodiac-prediction.js 拆分时丢失的旧版本完整实现
   * 旧版本（55a01d3）行为：
   *   - 动态注入容器到 giongFreqGrid 下方
   *   - 数据不足时显示"数据不足"空状态卡片
   *   - 头部：区域变动追踪（X期）+ 变动最多 topZone/topCount
   *   - 区域统计条（sourceZoneCount 柱状图）
   *   - 变动记录列表（expect/zodiac/miss/prevZone→curZone，默认2期可展开）
   *   - 展开/折叠按钮（持久化用户偏好）
   * 数据源：ZodiacPrediction.calcZoneChangeTracking → { records, sourceZoneCount, topZone, topCount, windowSize }
   */
  renderZoneChangeTracking: function(changeData) {
    const container = ViewZodiacGiong._getZoneChangeContainer();
    if (!changeData || !changeData.records || !changeData.records.length) {
      ViewZodiacGiong._cachedZoneChangeRecords = null;
      container.innerHTML = ViewZodiacGiong._renderZoneChangeEmpty(changeData);
      return;
    }
    // 缓存完整记录供弹窗使用
    ViewZodiacGiong._cachedZoneChangeRecords = changeData.records;
    ViewZodiacGiong._cachedZoneChangeWindowSize = changeData.windowSize || 12;
    container.innerHTML = ViewZodiacGiong._renderZoneChangeContent(changeData);
  },

  _getZoneChangeContainer: function() {
    let container = document.getElementById('giongZoneChangePanel');
    if (!container) {
      container = document.createElement('div');
      container.id = 'giongZoneChangePanel';
      const freqGrid = document.getElementById('giongFreqGrid');
      if (freqGrid && freqGrid.parentNode) {
        freqGrid.parentNode.appendChild(container);
      }
    }
    return container;
  },

  _renderZoneChangeEmpty: function(changeData) {
    const wsLabel = (changeData && changeData.windowSize === 24) ? '24期' : (changeData && changeData.windowSize === 36 ? '36期' : '12期');
    return '<div class="zone-change-card zone-change-empty">' +
      '<div class="zone-change-header">' +
        '<span class="zone-change-title">区域变动追踪（' + wsLabel + '）</span>' +
      '</div>' +
      '<div class="zone-change-empty-tip">数据不足（需至少' + (changeData && changeData.windowSize || 12) + '期）</div>' +
    '</div>';
  },

  _renderZoneChangeContent: function(changeData) {
    let html = '<div class="zone-change-card">';
    html += ViewZodiacGiong._renderZoneChangeHeader(changeData);
    html += ViewZodiacGiong._renderZoneChangeStats(changeData.sourceZoneCount);
    html += ViewZodiacGiong._renderZoneChangeRecords(changeData.records);
    html += '</div>';
    return html;
  },

  _renderZoneChangeHeader: function(changeData) {
    const wsLabel = (changeData.windowSize === 24) ? '24期' : (changeData.windowSize === 36 ? '36期' : '12期');
    let html = '<div class="zone-change-header">';
    html += '<span class="zone-change-title">区域变动追踪（' + wsLabel + '）</span>';
    if (changeData.topZone && changeData.topCount > 0) {
      html += '<span class="zone-change-top-info">';
      html += '变动最多：<span class="freq-zone-tag ' + ViewCommon.getZoneClass(changeData.topZone, '') + '">' + ViewCommon.getZoneLabel(changeData.topZone, changeData.windowSize) + '</span>';
      html += '<span class="zone-change-top-count">×' + changeData.topCount + '</span></span>';
    }
    html += '</div>';
    return html;
  },

  _renderZoneChangeStats: function(sourceZoneCount) {
    const statZones = [];
    Object.keys(sourceZoneCount).forEach(function(z) {
      statZones.push({ zone: z, count: sourceZoneCount[z] });
    });
    statZones.sort(function(a, b) { return b.count - a.count; });
    const total = statZones.reduce(function(s, item) { return s + item.count; }, 0);
    let html = '<div class="zone-change-stats">';
    statZones.forEach(function(item) {
      html += ViewZodiacGiong._renderZoneChangeStatItem(item, total);
    });
    html += '</div>';
    return html;
  },

  _renderZoneChangeStatItem: function(item, total) {
    if (item.count === 0) return '';
    const pct = total > 0 ? Math.round(item.count / total * 100) : 0;
    let html = '<div class="zone-change-stat-item">';
    html += '<span class="zone-change-stat-name">' + item.zone + '</span>';
    html += '<div class="zone-change-bar-track">';
    html += '<div class="zone-change-bar-fill ' + ViewCommon.getZoneClass(item.zone, '') + '" style="width:' + pct + '%;"></div>';
    html += '</div><span class="zone-change-stat-val">' + item.count + '次</span></div>';
    return html;
  },

  _renderZoneChangeRecords: function(records) {
    const visibleCount = 2;
    let html = '<div class="zone-change-list">';
    records.forEach(function(r, idx) {
      if (idx < visibleCount) {
        html += ViewZodiacGiong._renderZoneChangeRecord(r);
      }
    });
    if (records.length > visibleCount) {
      html += ViewZodiacGiong._renderZoneChangeToggle(records.length);
    }
    html += '</div>';
    return html;
  },

  _renderZoneChangeRecord: function(r) {
    const changeClass = r.changed ? 'zone-changed' : 'zone-unchanged';
    const arrow = r.changed ? '↗' : '→';
    const missText = r.missInterval === -1 ? '首现' : '隔' + r.missInterval + '期';
    let html = '<div class="zone-change-item ' + changeClass + '">';
    html += '<span class="zone-change-expect">' + r.expect + '期</span>';
    html += '<span class="zone-change-zodiac">' + r.zodiac + '</span>';
    html += '<span class="zone-change-miss">' + missText + '</span>';
    html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(r.prevZone, '') + '">' + r.prevZone + '</span>';
    html += '<span class="zone-change-arrow">' + arrow + '</span>';
    html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(r.curZone, '') + '">' + r.curZone + '</span>';
    html += '</div>';
    return html;
  },

  _renderZoneChangeToggle: function(recordCount) {
    let html = '<div class="zone-change-toggle" data-action="toggleZoneChangeList">';
    html += '<span class="zone-change-toggle-text">展开更多（共' + recordCount + '期）</span>';
    html += '<span class="zone-change-toggle-icon">▼</span></div>';
    return html;
  },

  /**
   * 多窗口区域变动追踪（12/24/36 期组合展示：每行 期号 生肖 区域12-区域24-区域36）
   * 数据源：ZodiacPrediction.calcZoneChangeTracking(historyData, [12|24|36])
   * 容器：动态注入到 #giongZoneChangePanel 之后
   * 行为：按期号对齐三组数据，每行展示三窗口的【变动前 prevZone】所属区域拼接
   *       不展示 curZone、变动箭头、miss 等字段
   */
  renderZoneChangeTrackingMulti: function(p12Data, p24Data, p36Data) {
    const host = document.getElementById('giongZoneChangePanel');
    if (!host) return;
    const container = ViewZodiacGiong._getZoneChangeMultiContainer(host);
    container.innerHTML = ViewZodiacGiong._renderZoneChangeMultiContent(p12Data, p24Data, p36Data);
  },

  _getZoneChangeMultiContainer: function(host) {
    let container = document.getElementById('giongZoneChangePanelMulti');
    if (!container) {
      container = document.createElement('div');
      container.id = 'giongZoneChangePanelMulti';
      if (host.parentNode) {
        host.parentNode.insertBefore(container, host.nextSibling);
      }
    }
    return container;
  },

  _renderZoneChangeMultiContent: function(p12Data, p24Data, p36Data) {
    const recordMaps = ViewZodiacGiong._indexZoneChangeRecords(p12Data, p24Data, p36Data);
    const baseRecords = ViewZodiacGiong._getZoneChangeBaseRecords(p12Data, p24Data, p36Data);
    let html = '<div class="zone-change-card zone-change-multi-card">';
    html += '<div class="zone-change-header"><span class="zone-change-title">区域追踪</span></div>';
    html += '<div class="zone-change-sub-line"><span class="zone-change-top-info">每期：12/24/36期窗口【变动前】所属区域</span></div>';
    if (!baseRecords.length) {
      ViewZodiacGiong._cachedZoneChangeMultiBaseRecords = null;
      ViewZodiacGiong._cachedZoneChangeMultiRecordMaps = null;
      html += '<div class="zone-change-empty-tip">数据不足（需至少13期历史数据）</div></div>';
      return html;
    }
    // 缓存完整组合记录供弹窗使用
    ViewZodiacGiong._cachedZoneChangeMultiBaseRecords = baseRecords;
    ViewZodiacGiong._cachedZoneChangeMultiRecordMaps = recordMaps;
    html += ViewZodiacGiong._renderZoneChangeMultiStats(p12Data, p24Data, p36Data);
    html += ViewZodiacGiong._renderZoneChangeMultiList(baseRecords, recordMaps);
    html += '</div>';
    return html;
  },

  _indexZoneChangeRecords: function(p12Data, p24Data, p36Data) {
    return {
      map12: ViewZodiacGiong._indexZoneChangeWindow(p12Data),
      map24: ViewZodiacGiong._indexZoneChangeWindow(p24Data),
      map36: ViewZodiacGiong._indexZoneChangeWindow(p36Data)
    };
  },

  _indexZoneChangeWindow: function(data) {
    const map = {};
    if (data && data.records) {
      data.records.forEach(function(r) { map[r.expect] = r; });
    }
    return map;
  },

  _getZoneChangeBaseRecords: function(p12Data, p24Data, p36Data) {
    if (ViewZodiacGiong._hasZoneChangeRecords(p12Data)) return p12Data.records;
    if (ViewZodiacGiong._hasZoneChangeRecords(p24Data)) return p24Data.records;
    if (ViewZodiacGiong._hasZoneChangeRecords(p36Data)) return p36Data.records;
    return [];
  },

  _hasZoneChangeRecords: function(data) {
    return Boolean(data && data.records && data.records.length);
  },

  _renderZoneChangeMultiStats: function(p12Data, p24Data, p36Data) {
    const statsList = [
      { ws: 12, label: '12期窗口', data: p12Data },
      { ws: 24, label: '24期窗口', data: p24Data },
      { ws: 36, label: '36期窗口', data: p36Data }
    ];
    let html = '<div class="zone-change-combo-stats-section">';
    html += '<div class="zone-change-combo-stats-header" data-action="toggleComboStatsGrid">';
    html += '<span class="zone-change-combo-stats-header-text">三窗口变动统计</span>';
    html += '<span class="zone-change-combo-stats-header-icon">▼</span></div>';
    html += '<div class="zone-change-combo-stats-grid">';
    statsList.forEach(function(s) { html += ViewZodiacGiong._renderZoneChangeMultiStatsColumn(s); });
    html += '</div></div>';
    return html;
  },

  _renderZoneChangeMultiStatsColumn: function(s) {
    let html = '<div class="zone-change-combo-stats-col">';
    html += '<div class="zone-change-combo-stats-title">' + s.label + '·变动最多</div>';
    html += s.data && s.data.records && s.data.records.length
      ? ViewZodiacGiong._renderZoneChangeMultiStatsData(s.data)
      : '<div class="zone-change-empty-tip">数据不足</div>';
    html += '</div>';
    return html;
  },

  _renderZoneChangeMultiStatsData: function(data) {
    let html = '';
    if (data.topZone && data.topCount > 0) {
      html += ViewZodiacGiong._renderZoneChangeMultiStatsTop(data);
    }
    html += ViewZodiacGiong._renderZoneChangeMultiStatsBars(data, data.records.length);
    return html;
  },

  _renderZoneChangeMultiStatsTop: function(data) {
    let html = '<div class="zone-change-combo-stats-top">';
    html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(data.topZone, '') + '">' + data.topZone + '</span>';
    html += '<span class="zone-change-combo-stats-topcount">×' + data.topCount + '</span></div>';
    return html;
  },

  _renderZoneChangeMultiStatsBars: function(data, totalCount) {
    let sortedZones = [];
    const zoneCount = data.sourceZoneCount || {};
    Object.keys(zoneCount).forEach(function(z) {
      sortedZones.push({ zone: z, count: zoneCount[z] });
    });
    sortedZones = BusinessCommonSort.sortByCountDesc(sortedZones);
    let html = '<div class="zone-change-combo-stats-bars">';
    sortedZones.forEach(function(item) {
      html += ViewZodiacGiong._renderZoneChangeStatItem(item, totalCount);
    });
    html += '</div>';
    return html;
  },

  _renderZoneChangeMultiList: function(baseRecords, recordMaps) {
    const comboVisibleCount = 2;
    let html = '<div class="zone-change-combo-list">';
    baseRecords.forEach(function(r, idx) {
      if (idx < comboVisibleCount) {
        html += ViewZodiacGiong._renderZoneChangeMultiItem(r, recordMaps);
      }
    });
    if (baseRecords.length > comboVisibleCount) {
      html += ViewZodiacGiong._renderZoneChangeMultiToggle(baseRecords.length);
    }
    html += '</div>';
    return html;
  },

  _renderZoneChangeMultiItem: function(r, recordMaps) {
    const rec12 = recordMaps.map12[r.expect];
    const rec24 = recordMaps.map24[r.expect];
    const rec36 = recordMaps.map36[r.expect];
    const z12 = rec12 ? rec12.prevZone : '-';
    const z24 = rec24 ? rec24.prevZone : '-';
    const z36 = rec36 ? rec36.prevZone : '-';
    let html = '<div class="zone-change-combo-item">';
    html += '<span class="zone-change-expect">' + r.expect + '期</span>';
    html += '<span class="zone-change-zodiac">' + r.zodiac + '</span>';
    html += '<span class="zone-change-combo-zones">';
    html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(z12, '') + '">' + z12 + '</span>';
    html += '<span class="zone-change-combo-sep">-</span>';
    html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(z24, '') + '">' + z24 + '</span>';
    html += '<span class="zone-change-combo-sep">-</span>';
    html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(z36, '') + '">' + z36 + '</span>';
    html += '</span></div>';
    return html;
  },

  _renderZoneChangeMultiToggle: function(recordCount) {
    let html = '<div class="zone-change-toggle" data-action="toggleZoneChangeComboList">';
    html += '<span class="zone-change-toggle-text">展开更多（共' + recordCount + '期）</span>';
    html += '<span class="zone-change-toggle-icon">▼</span></div>';
    return html;
  },

  // 频率评级 swiper 全局引用（由 ViewCommon._createSwiper 写入）
  freqSwiperUpdate: null
};