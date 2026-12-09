/**
 * 视图层：主推面板（main panel，滑动窗口预测）
 * 职责：渲染"资料页"中的"主推标签页"，包含候选生肖卡片 + 评分详细表格 + 数据陈旧度提示
 * 依赖方向：被 business-main.js 调用
 * 拆分记录：2026-06-09 从 view-zodiac-prediction.js 拆分
 */
const ViewZodiacMain = {

  _showSlidingWindowEmpty: function(headerCard, candidatesCard, scoreTableCard, emptyCard) {
    if (headerCard) headerCard.style.display = 'none';
    if (candidatesCard) candidatesCard.style.display = 'none';
    if (scoreTableCard) scoreTableCard.style.display = 'none';
    if (emptyCard) {
      emptyCard.style.display = '';
      const emptyTip = document.getElementById('mainEmptyTip');
      if (emptyTip) emptyTip.textContent = '数据不足（需至少12期历史数据），请先刷新数据';
    }
  },

  _showSlidingWindowContent: function(headerCard, candidatesCard, scoreTableCard, emptyCard) {
    if (emptyCard) emptyCard.style.display = 'none';
    if (headerCard) headerCard.style.display = 'none';
    if (candidatesCard) candidatesCard.style.display = '';
    if (scoreTableCard) scoreTableCard.style.display = '';
    const titleEl = document.getElementById('mainPredictTitle');
    if (titleEl) titleEl.textContent = '';
  },

  _formatSlidingWindowTime: function(timestamp) {
    const updateTime = new Date(timestamp);
    const pad = function(n) { return n < 10 ? '0' + n : '' + n; };
    return pad(updateTime.getMonth() + 1) + '-' + pad(updateTime.getDate()) + ' ' +
      pad(updateTime.getHours()) + ':' + pad(updateTime.getMinutes());
  },

  _formatSlidingWindowAge: function(ageHours) {
    if (ageHours === null || ageHours === undefined) return '未知';
    if (ageHours < 1) return '刚刚';
    if (ageHours < 24) return Math.floor(ageHours) + '小时前';
    return Math.floor(ageHours / 24) + '天前';
  },

  _renderSlidingWindowCandidateHeader: function(data, timestamp, ageHours) {
    let timeStr = '';
    let ageText = '';
    if (timestamp && timestamp > 0) {
      timeStr = ViewZodiacMain._formatSlidingWindowTime(timestamp);
      ageText = ViewZodiacMain._formatSlidingWindowAge(ageHours);
    }
    let cardHtml = '<div class="zp-header-row">';
    cardHtml += '<span class="zp-header-period">第' + data.nextExpect + '期</span>';
    cardHtml += '<span class="sw-freshness-inline">最后更新：' + (timestamp ? timeStr : '—') + '（' + ageText + '）</span>';
    cardHtml += '<button class="db-copy-btn" data-action="copyZodiacTop6" type="button" aria-label="复制主推候选生肖"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg></button>';
    return cardHtml + '</div>';
  },

  _renderSlidingWindowCandidate: function(item, idx) {
    const rankNum = idx + 1;
    let cardClass = 'card-rank-other';
    if (rankNum === 1) cardClass = 'card-rank-1';
    else if (rankNum === 2) cardClass = 'card-rank-2';
    else if (rankNum === 3) cardClass = 'card-rank-3';
    const scoreColor = item.score >= 60 ? 'color:var(--fg-green);' : (item.score >= 30 ? 'color:var(--fg-orange);' : 'color:var(--sub-text);');
    return ViewCommon.renderZodiacCardHtml(
      item.shengxiao, rankNum, cardClass, item.emoji,
      '<div class="zodiac-static-sub" style="font-size:11px;' + scoreColor + '">评分:' + item.score + '</div>'
    );
  },

  _renderSlidingWindowCandidates: function(data, timestamp, ageHours) {
    let cardHtml = ViewZodiacMain._renderSlidingWindowCandidateHeader(data, timestamp, ageHours);
    cardHtml += '<div class="zodiac-pred-grid">';
    data.candidates.forEach(function(item, idx) {
      cardHtml += ViewZodiacMain._renderSlidingWindowCandidate(item, idx);
    });
    return cardHtml + '</div>';
  },

  _renderSlidingWindowScoreZones: function(item) {
    const zoneClass6 = ViewCommon.getZoneClass(item.zone6);
    const zoneClass12 = ViewCommon.getZoneClass(item.zone12);
    const zoneClass24 = ViewCommon.getZoneClass(item.zone24);
    const zoneClass36 = ViewCommon.getZoneClass(item.zone36);
    // 窗口区域行：4个窗口横排
    // 2026-08-14 标注每个区域次数下限：调用 ViewCommon.getZoneLabel 把区域名渲染为「区域+次数下限」
    //   例：item.zone12='冷号区' → '冷号区0'；item.zone36='穿插区' → '穿插区2'
    let html = '<div class="sw-score-card-zones">';
    html += '<div class="sw-zone-item"><span class="sw-zone-label">6期</span><span class="freq-zone-tag ' + zoneClass6 + '" style="font-size:10px;padding:0 4px;">' + ViewCommon.getZoneLabel(item.zone6, 6) + '</span></div>';
    html += '<div class="sw-zone-item"><span class="sw-zone-label">12期</span><span class="freq-zone-tag ' + zoneClass12 + '" style="font-size:10px;padding:0 4px;">' + ViewCommon.getZoneLabel(item.zone12, 12) + '</span></div>';
    html += '<div class="sw-zone-item"><span class="sw-zone-label">24期</span><span class="freq-zone-tag ' + zoneClass24 + '" style="font-size:10px;padding:0 4px;">' + ViewCommon.getZoneLabel(item.zone24, 24) + '</span></div>';
    html += '<div class="sw-zone-item"><span class="sw-zone-label">36期</span><span class="freq-zone-tag ' + zoneClass36 + '" style="font-size:10px;padding:0 4px;">' + ViewCommon.getZoneLabel(item.zone36, 36) + '</span></div>';
    return html + '</div>';
  },

  _renderSlidingWindowScoreCardHeader: function(item, nameClass, scoreStyle) {
    let html = '<div class="sw-score-card-header">';
    html += '<span class="sw-score-card-name' + nameClass + '">' + item.shengxiao + '</span>';
    if (item.signals && item.signals.length > 0) {
      html += '<div class="sw-score-card-signals">' + item.signals.join('；') + '</div>';
    }
    html += '<span class="sw-score-card-score" style="' + scoreStyle + '">' + item.score + '</span>';
    html += '<span class="sw-score-card-miss">' + (item.miss !== undefined ? '遗漏' + item.miss + '期' : '—') + '</span>';
    return html + '</div>';
  },

  _renderSlidingWindowScoreCard: function(item, idx, candidates) {
    const isTop6 = candidates.some(function(c) { return c.shengxiao === item.shengxiao; });
    const scoreStyle = item.score >= 60 ? 'color:var(--fg-green);' : (item.score >= 30 ? 'color:var(--fg-orange);' : 'color:var(--sub-text);');
    const top6Class = isTop6 ? ' sw-score-card-top6' : '';
    // 默认只展示第1张，其余折叠
    const collapsed = idx > 0 ? ' sw-score-card-collapsed' : '';
    const zoneClass36 = ViewCommon.getZoneClass(item.zone36);
    // 判断生肖冷热（以 36 期区域为准）
    const isHot = ['zone-peak', 'zone-high', 'zone-ovht', 'zone-mid', 'zone-active'].indexOf(zoneClass36) >= 0;
    const nameClass = isHot ? ' sw-zone-hot' : ' sw-zone-cold';
    let html = '<div class="sw-score-card' + top6Class + collapsed + '">';
    html += ViewZodiacMain._renderSlidingWindowScoreCardHeader(item, nameClass, scoreStyle);
    html += ViewZodiacMain._renderSlidingWindowScoreZones(item);
    return html + '</div>';
  },

  _renderSlidingWindowScoreTable: function(data) {
    let cardHtml = '<div class="sw-score-cards" id="swScoreCards">';
    const allScores = data.allScores || [];
    allScores.forEach(function(item, idx) {
      cardHtml += ViewZodiacMain._renderSlidingWindowScoreCard(item, idx, data.candidates);
    });
    cardHtml += '<div class="sw-score-toggle-wrap">';
    cardHtml += '<button class="sw-score-toggle-btn" data-action="toggleScoreCards" data-expanded="false">';
    cardHtml += '展开全部（共' + allScores.length + '个生肖）';
    cardHtml += '</button></div></div>';
    return cardHtml;
  },

  /**
   * 渲染主推标签页：滑动窗口预测结果
   * @param {Object} data - BusinessSlidingWindow.predict() 的返回结果
   * @param {number} [timestamp] - 数据缓存时间戳（毫秒）
   * @param {number|null} [ageHours] - 缓存年龄（小时）
   */
  renderSlidingWindowPrediction: function(data, timestamp, ageHours) {
    const headerCard = document.getElementById('mainPredictHeaderCard');
    const candidatesCard = document.getElementById('mainCandidatesCard');
    const scoreTableCard = document.getElementById('mainScoreTableCard');
    const emptyCard = document.getElementById('mainEmptyCard');

    if (!data || !data.candidates || !data.candidates.length) {
      ViewZodiacMain._showSlidingWindowEmpty(headerCard, candidatesCard, scoreTableCard, emptyCard);
      return;
    }

    ViewZodiacMain._showSlidingWindowContent(headerCard, candidatesCard, scoreTableCard, emptyCard);

    const candidatesGrid = document.getElementById('mainCandidatesGrid');
    if (candidatesGrid) {
      candidatesGrid.innerHTML = ViewZodiacMain._renderSlidingWindowCandidates(data, timestamp, ageHours);
    }

    const scoreTable = document.getElementById('mainScoreTable');
    if (scoreTable) {
      scoreTable.innerHTML = ViewZodiacMain._renderSlidingWindowScoreTable(data);
    }
  },

};
