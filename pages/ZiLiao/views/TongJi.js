/**
 * 视图层：资料页 - TongJi 标签页
 * @namespace ViewZodiacTongJi
 * 职责：仅渲染 TongJi 面板内容，不做业务计算
 * 调用方向：被 Business.switchZodiacTab 触发
 * 依赖：ViewCommon（全局）、ZodiacTongJi（业务层）/ ZodiacPrediction（兼容路径）
 *
 * 面板结构：
 *   1) 生肖统计表（生肖 / 出现次数 / 出现概率 / 平均间隔 / 最大间隔 / 最小间隔 / 当前遗漏）
 *   2) 号码冷热等级表（等级 / 区间 / 号码数 / 占比 / 代表号码）
 */
const ViewZodiacTongJi = {

  /**
   * 号码 → 波色（红/蓝/绿）查表
   * 2026-06-25 用户需求：号码 chip 底色改为对应波色
   * @param {number} num - 1~49 整数
   * @returns {'red'|'blue'|'green'|''} 波色英文标识，无匹配返回空串
   */
  _getWaveOfNum: function(num) {
    const cmap = (typeof CONFIG !== 'undefined' && CONFIG.COLOR_MAP) || {};
    for (const color in cmap) {
      if (Object.prototype.hasOwnProperty.call(cmap, color) && cmap[color].indexOf(num) >= 0) {
        // color 是中文'红/蓝/绿'，映射到英文用于 data-wave
        const nameMap = { '红': 'red', '蓝': 'blue', '绿': 'green' };
        return nameMap[color] || '';
      }
    }
    return '';
  },

  /**
   * 渲染 TongJi 面板到 #zodiacTongJiPanel（幂等）
   * @param {Object} [stats] - 业务层计算结果，可选
   *   {
   *     zodiac: { total, totalAppearances, rows: [...] },
   *     numLevel: { total, levels: [...], totalMiss }
   *   }
   * @param {Object} [sort] - 当前排序状态 { key, dir }，可选（2026-06-20 用户需求）
   */
  render: function(stats, sort) {
    const panel = document.getElementById('zodiacTongJiPanel');
    if (!panel) return;

    // 已注入则跳过
    if (document.getElementById('zodiacTongJiCard')) {
      // 若已存在但又传入了新数据，则只更新内容（保证切换 tab 后数据是新的）
      if (stats) {
        ViewZodiacTongJi._update(stats, sort);
      }
      return;
    }

    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'zodiacTongJiCard';

    if (!stats) {
      card.innerHTML =
        '<div class="card-body">' +
          '<div class="empty-tip">暂无历史数据，请先刷新数据</div>' +
        '</div>';
      panel.appendChild(card);
      return;
    }

    card.innerHTML = ViewZodiacTongJi._renderContent(stats, sort);
    panel.appendChild(card);
  },

  _renderContent: function(stats, sort) {
    return '<div class="card-body">' +
      ViewZodiacTongJi._renderZodiacTable(stats.zodiac, sort) +
      ViewZodiacTongJi._renderNumLevelTable(stats.numLevel) +
      ViewZodiacTongJi._renderPreDrawLevelTable(stats.preDraw, stats.preDrawPredict, stats.preDrawPredictBacktest) +
    '</div>';
  },

  /**
   * 已渲染后用新数据刷新内容
   */
  _update: function(stats, sort) {
    const body = document.querySelector('#zodiacTongJiCard .card-body');
    if (!body) return;
    body.innerHTML = ViewZodiacTongJi._renderContent(stats, sort);
  },

  /**
   * 切换到 TongJi 标签时由 event.js / Business 调用
   */
  show: function() {
    this.render();
  },

  // ============================================================
  // 内部渲染方法
  // ============================================================

  /**
   * 渲染生肖统计表
   * @param {Object} zodiacStats - 业务层计算的生肖统计
   * @param {Object} [sort]      - 当前排序状态 { key, dir }（2026-06-20 用户需求）
   *   - key 与 th data-sort-key 一致
   *   - dir ∈ {'asc', 'desc', null}
   * 视图层调用业务层纯函数 sortZodiacRows 进行排序，不修改入参
   */
  _renderZodiacTable: function(zodiacStats, sort) {
    let html = '<div class="tj-section"><div class="tj-section-title">生肖统计</div>';
    if (!zodiacStats || !zodiacStats.rows || !zodiacStats.rows.length) {
      html += '<div class="empty-tip">数据不足</div></div>';
      return html;
    }
    const rows = ViewZodiacTongJi._getSortedZodiacRows(zodiacStats.rows, sort);
    html += ViewZodiacTongJi._renderZodiacTableHeader(sort);
    html += ViewZodiacTongJi._renderZodiacTableRows(rows);
    html += '<div class="tj-zodiac-footer">';
    html += '共 ' + zodiacStats.total + ' 期数据，12 生肖合计出现 ' + zodiacStats.totalAppearances + ' 次';
    html += '</div></div>';
    return html;
  },

  _getSortedZodiacRows: function(rows, sort) {
    const sortKey = sort && sort.key;
    const sortDir = sort && sort.dir;
    if (sortKey && typeof ZodiacPrediction !== 'undefined' && ZodiacPrediction.sortZodiacRows) {
      return ZodiacPrediction.sortZodiacRows(rows, sortKey, sortDir);
    }
    return rows;
  },

  _renderZodiacTableHeader: function(sort) {
    let html = '<div class="tj-zodiac-table-wrap"><table class="tj-zodiac-table"><thead><tr>';
    html += '<th class="tj-th-zod">生肖</th>';
    html += ViewZodiacTongJi._renderZodiacSortTh(sort, 'count', '次数');
    html += ViewZodiacTongJi._renderZodiacSortTh(sort, 'percent', '概率');
    html += ViewZodiacTongJi._renderZodiacSortTh(sort, 'avgInterval', '间隔');
    html += ViewZodiacTongJi._renderZodiacSortTh(sort, 'maxInterval', '间隔↑');
    html += ViewZodiacTongJi._renderZodiacSortTh(sort, 'minInterval', '间隔↓');
    html += ViewZodiacTongJi._renderZodiacSortTh(sort, 'currentMiss', '遗漏');
    html += '</tr></thead>';
    return html;
  },

  _renderZodiacSortTh: function(sort, key, label, extraCls) {
    const cls = 'tj-th-num tj-th-sortable' + (extraCls ? ' ' + extraCls : '');
    return '<th class="' + cls + '" data-action="zodiac-tongji-sort" data-sort-key="' + key + '">' +
      '<span class="tj-th-label">' + label + '</span>' +
      ViewZodiacTongJi._renderZodiacSortIcon(sort, key) +
      '</th>';
  },

  _renderZodiacSortIcon: function(sort, key) {
    const sortKey = sort && sort.key;
    const sortDir = sort && sort.dir;
    if (sortKey !== key) return '<span class="tj-sort-icon">↕</span>';
    return sortDir === 'desc'
      ? '<span class="tj-sort-icon tj-sort-icon-active">▼</span>'
      : '<span class="tj-sort-icon tj-sort-icon-active">▲</span>';
  },

  _renderZodiacTableRows: function(rows) {
    let html = '<tbody>';
    rows.forEach(function(r) { html += ViewZodiacTongJi._renderZodiacRow(r); });
    html += '</tbody></table></div>';
    return html;
  },

  _renderZodiacRow: function(r) {
    const missCls = r.currentMiss >= 30 ? 'tj-cell-warn' : '';
    let html = '<tr>';
    html += '<td class="tj-td-zod"><span class="tj-zod-name">' + r.zodiac + '</span></td>';
    html += '<td class="tj-td-num">' + r.count + '</td>';
    html += '<td class="tj-td-num">' + r.percent + '%</td>';
    html += '<td class="tj-td-num">' + r.avgInterval + '</td>';
    html += '<td class="tj-td-num">' + r.maxInterval + '</td>';
    html += '<td class="tj-td-num">' + r.minInterval + '</td>';
    html += '<td class="tj-td-num ' + missCls + '">' + r.currentMiss + '</td>';
    html += '</tr>';
    return html;
  },

  /**
   * 渲染号码冷热等级表
   */
  _renderNumLevelTable: function(numStats) {
    let html = '<div class="tj-section"><div class="tj-section-title">号码冷热等级</div>';
    if (!numStats || !numStats.levels || !numStats.levels.length) {
      html += '<div class="empty-tip">数据不足</div></div>';
      return html;
    }

    html += '<div class="tj-level-table-wrap"><table class="tj-level-table"><thead><tr>';
    html += '<th class="tj-th-level">等级</th>';
    html += '<th class="tj-th-range">区间</th>';
    html += '<th class="tj-th-num">号码数</th>';
    html += '<th class="tj-th-num">占比</th>';
    html += '</tr></thead><tbody>';
    html += ViewZodiacTongJi._renderNumLevelRows(numStats.levels);
    html += '<div class="tj-level-footer">';
    html += '基于最近 ' + (numStats.historyLength || 0) + ' 期数据（共 ' + numStats.total + ' 个号码）';
    html += '</div></div>';
    return html;
  },

  _renderNumLevelRows: function(levels) {
    let html = '';
    levels.forEach(function(lv) { html += ViewZodiacTongJi._renderNumLevelItem(lv); });
    html += '</tbody></table></div>';
    return html;
  },

  _renderNumLevelItem: function(lv) {
    const levelCls = 'tj-level-' + lv.key;
    let html = '<tr class="tj-row-main ' + levelCls + '">';
    html += '<td class="tj-td-level"><span class="tj-level-tag ' + levelCls + '">' +
      lv.emoji + ' ' + lv.name + '</span></td>';
    html += '<td class="tj-td-range">' + lv.rangeText + '</td>';
    html += '<td class="tj-td-num">' + lv.count + '</td>';
    html += '<td class="tj-td-num">' + lv.percent + '%</td></tr>';
    html += '<tr class="tj-row-rep ' + levelCls + '"><td class="tj-td-rep" colspan="4">';
    if (lv.nums.length) {
      html += ViewZodiacTongJi._renderNumLevelChips(lv.nums, levelCls);
    } else {
      html += '<span class="tj-num-empty">—</span>';
    }
    html += '</td></tr>';
    return html;
  },

  _renderNumLevelChips: function(nums, levelCls) {
    let html = '<div class="tj-num-chips">';
    nums.forEach(function(n) { html += ViewZodiacTongJi._renderNumLevelChip(n, levelCls); });
    html += '</div>';
    return html;
  },

  _renderNumLevelChip: function(n, levelCls) {
    const numStr = n < 10 ? '0' + n : '' + n;
    const wave = ViewZodiacTongJi._getWaveOfNum(n);
    const waveAttr = wave ? ' data-wave="' + wave + '"' : '';
    return '<span class="tj-num-chip ' + levelCls + '"' + waveAttr + '>' + numStr + '</span>';
  },

  /**
   * 渲染"特码开出前的等级位置"区块（2026-06-24 用户需求）
   *   - 上半：6 等级次数 / 占比 / 平均遗漏（复用 .tj-level-table 视觉）
   *   - 下半：最近 20 期明细（期号 / 特码 / 箭头 / 等级 tag / 漏 N 期）
   *
   * 依赖业务层：stats.preDraw 由 ZodiacTongJi.calcPreDrawLevelHistory 计算
   *           stats.preDrawPredict 由 ZodiacTongJi.predictNextLevel 计算（2026-07-12）
   */
  _renderPreDrawLevelTable: function(preStats, predictStats, backtestStats) {
    let html = '<div class="tj-section"><div class="tj-section-title">特码开出前等级分布</div>';
    if (!preStats || !preStats.levels || !preStats.levels.length) {
      html += '<div class="empty-tip">数据不足</div></div>';
      return html;
    }
    html += ViewZodiacTongJi._renderPreDrawDistribution(preStats.levels);
    html += ViewZodiacTongJi._renderPreDrawPredict(predictStats, backtestStats);
    html += ViewZodiacTongJi._renderPreDrawRecords(preStats.records || []);
    html += '<div class="tj-level-footer">';
    html += '基于最近 ' + preStats.historyLength + ' 期数据（共 ' + preStats.total + ' 条记录）';
    html += '</div></div>';
    return html;
  },

  _renderPreDrawDistribution: function(levels) {
    let html = '<div class="tj-level-table-wrap"><table class="tj-level-table"><thead><tr>';
    html += '<th class="tj-th-level">等级</th>';
    html += '<th class="tj-th-num">次数</th>';
    html += '<th class="tj-th-num">占比</th>';
    html += '<th class="tj-th-num">平均遗漏</th>';
    html += '</tr></thead><tbody>';
    levels.forEach(function(lv) { html += ViewZodiacTongJi._renderPreDrawDistributionRow(lv); });
    html += '</tbody></table></div>';
    return html;
  },

  _renderPreDrawDistributionRow: function(lv) {
    const levelCls = 'tj-level-' + lv.key;
    const avgMissText = lv.count > 0 ? lv.avgMiss : '—';
    let html = '<tr class="tj-row-main ' + levelCls + '">';
    html += '<td class="tj-td-level"><span class="tj-level-tag ' + levelCls + '">' +
      lv.emoji + ' ' + lv.name + '</span></td>';
    html += '<td class="tj-td-num">' + lv.count + '</td>';
    html += '<td class="tj-td-num">' + lv.percent + '%</td>';
    html += '<td class="tj-td-num">' + avgMissText + '</td></tr>';
    return html;
  },

  _renderPreDrawRecords: function(recent) {
    const PREVIEW_COUNT = 20;
    const visibleList = recent.slice(0, PREVIEW_COUNT);
    const hiddenList = recent.slice(PREVIEW_COUNT);
    let html = '<div class="tj-predraw-recent-title">完整明细（共 ' + recent.length + ' 期）</div>';
    html += '<div class="tj-predraw-recent-list">';
    visibleList.forEach(function(r) { html += ViewZodiacTongJi._renderPreDrawRecord(r); });
    if (hiddenList.length > 0) {
      html += ViewZodiacTongJi._renderPreDrawHiddenRecords(hiddenList);
    }
    html += '</div>';
    return html;
  },

  _renderPreDrawHiddenRecords: function(hiddenList) {
    let html = '<div class="tj-predraw-recent-collapsed" data-collapsed="1" style="display:none">';
    hiddenList.forEach(function(r) { html += ViewZodiacTongJi._renderPreDrawRecord(r); });
    html += '</div>';
    html += '<button type="button" class="tj-predraw-toggle-btn" data-action="togglePredrawRecent">展开剩余 ' + hiddenList.length + ' 期</button>';
    return html;
  },

  _renderPreDrawRecord: function(r) {
    const levelCls = 'tj-level-' + r.level;
    const numStr = r.num < 10 ? '0' + r.num : '' + r.num;
    let html = '<div class="tj-predraw-item">';
    html += '<span class="tj-predraw-expect">' + r.expect + '</span>';
    html += '<span class="tj-predraw-num">' + numStr + '</span>';
    html += '<span class="tj-predraw-arrow">←</span>';
    html += '<span class="tj-level-tag ' + levelCls + '">' + r.levelEmoji + ' ' + r.levelName + '</span>';
    html += '<span class="tj-predraw-miss">漏 ' + r.miss + ' 期</span></div>';
    return html;
  },

  /**
   * 渲染"下一期推荐等级 Top3"预测卡（2026-07-12 用户需求）
   *   - 由 4 因子加权评分（频率 30% + 活跃度 20% + 近期窗口 30% + 回归 20%）
   *   - 取分数 Top3，按分数从高到低展示
   *
   * 依赖业务层：predictStats 由 ZodiacTongJi.predictNextLevel 计算
   *
   * @param {Object} predictStats - 业务层返回的预测结果
   * @returns {string} 渲染好的 HTML 片段（空字符串表示数据不足）
   */
  _renderPreDrawPredict: function(predictStats, backtestStats) {
    if (!predictStats || !predictStats.top3 || !predictStats.top3.length) {
      return '';
    }
    let html = '<div class="tj-pre-predict"><div class="tj-pre-predict-head">';
    html += '<span class="tj-pre-predict-title">下一期等级预测 · 推荐 3 个</span>';
    html += '<span class="tj-pre-predict-sub">号码驱动+等级聚合 V2</span></div>';
    html += ViewZodiacTongJi._renderPreDrawPredictList(predictStats.top3);
    html += ViewZodiacTongJi._renderPreDrawPredictFooter(predictStats, backtestStats);
    html += '</div>';
    return html;
  },

  _renderPreDrawPredictList: function(top3) {
    const rankNames = ['gold', 'silver', 'bronze'];
    let html = '<div class="tj-pre-predict-list" data-action="openLevelBacktest">';
    for (let i = 0; i < top3.length; i++) {
      html += ViewZodiacTongJi._renderPreDrawPredictCard(top3[i], i + 1, rankNames[i] || '');
    }
    html += '</div>';
    return html;
  },

  _renderPreDrawPredictCard: function(lv, rank, rankCls) {
    const levelCls = 'tj-level-' + lv.key;
    const barPct = Math.min(100, Math.max(0, lv.score));
    let html = '<div class="tj-pre-predict-card tj-rank-' + rankCls + '">';
    html += '<div class="tj-pre-predict-card-top">';
    html += '<span class="tj-pre-predict-rank">TOP ' + rank + '</span></div>';
    html += '<div class="tj-pre-predict-card-body"><div class="tj-pre-predict-level">';
    html += '<span class="tj-level-tag ' + levelCls + '">' + lv.emoji + ' ' + lv.name + '</span></div>';
    html += '<div class="tj-pre-predict-score-wrap">';
    html += '<span class="tj-pre-predict-score">' + lv.score + '</span>';
    html += '<span class="tj-pre-predict-score-unit">分</span></div>';
    html += '<div class="tj-pre-predict-bar-track">';
    html += '<div class="tj-pre-predict-bar-fill" style="width:' + barPct + '%"></div></div>';
    html += '<div class="tj-pre-predict-meta">';
    html += '<span class="tj-pre-predict-meta-item">占比 ' + lv.freq + '%</span>';
    html += '<span class="tj-pre-predict-meta-div">|</span>';
    html += '<span class="tj-pre-predict-meta-item">均漏 ' + lv.avgMiss.toFixed(1) + '</span>';
    html += '</div></div></div>';
    return html;
  },

  _renderPreDrawPredictFooter: function(predictStats, backtestStats) {
    let html = '<div class="tj-pre-predict-footer">';
    html += '基于最近 ' + (predictStats.historyLength || 0) + ' 期 · 共 ' +
      (predictStats.total || 0) + ' 条记录';
    if (backtestStats && backtestStats.total > 0) {
      html += ViewZodiacTongJi._renderPreDrawBacktestSummary(backtestStats);
    }
    html += '</div>';
    return html;
  },

  _renderPreDrawBacktestSummary: function(backtestStats) {
    const rateColor = backtestStats.hitRate >= 50 ? '#34c759' : backtestStats.hitRate >= 33 ? '#ff9500' : '#ff3b30';
    return ' · <span style="font-weight:700;color:' + rateColor + ';">回测命中 ' +
      backtestStats.hits + '/' + backtestStats.total + '（' + backtestStats.hitRate + '%）</span>';
  }
};
