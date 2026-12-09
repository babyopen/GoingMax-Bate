/**
 * 业务层：资料页 —— 生肖预测、生肖回测、Giong 算法、终极算法、TongJi 统计
 * 拆分自 business-main.js（2026-12-09）
 * 依赖：StateManager、BusinessCommonData、ViewZodiacPredict、ZodiacPrediction、BusinessGiong
 */
'use strict';

Object.assign(Business, {
  initZodiacPrediction: () => {
    // 2026-06-24 完整迁移：使用 BusinessCommonData.ensureHistoryData
    BusinessCommonData.ensureHistoryData();
    Business.renderZodiacPrediction();
    Business.initZodiacBacktest();
  },

  renderZodiacPrediction: () => {
    const state = StateManager._state;
    const historyData = BusinessCommonData.getHistoryData(state);
    if (!historyData || !historyData.length) {
      ViewZodiacPredict.renderEmpty();
      return;
    }
    const result = ZodiacPrediction.calcContinuousScores(historyData);
    // 保存 v1 推荐结果到状态（仅前 6 名，与卡片展示一致）
    if (result && result.cards && result.cards.length) {
      StateManager._state.analysis.v1Recommend = result.cards.slice(0, 6);
    }
    ViewZodiacPredict.renderPrediction(result);
  },

  initZodiacBacktest: () => {
    const state = StateManager._state;
    const historyData = BusinessCommonData.getHistoryData(state);
    if (!historyData || !historyData.length) {
      ViewZodiacPredict.renderBacktest(null);
      return;
    }
    ViewZodiacPredict.renderBacktestEmpty();
    // v2.0.9：改用 requestIdleCallback 替代 setTimeout，浏览器空闲时执行，不打断滚动
    _scheduleIdle(function() {
      const result = ZodiacPrediction.runBacktest(historyData);
      ViewZodiacPredict.renderBacktest(result);
    });
  },

  switchZodiacTab: (tab) => {
    ViewCommon.switchZodiacPanel(tab);
    if (tab === 'main') Business.initMainTab();
    if (tab === 'predict') Business.renderZodiacPrediction();
    if (tab === 'giong') Business.initGiongTab();
    if (tab === 'ultimate') Business.initUltimateAlgorithm();
    if (tab === 'tongji' && typeof ViewZodiacTongJi !== 'undefined' && ViewZodiacTongJi.render) {
      Business.initTongJiTab();
    }
    // 记录『资料』页面当前子 tab（用于再次进入『资料』时恢复）
    Storage.saveLastTab('random', tab);
  },

  /**
   * 初始化 TongJi 标签页（2026-06-20 新增）
   * 流程：加载历史数据 → 调业务层计算 → 交由视图层渲染
   */
  initTongJiTab: () => {
    const state = StateManager._state;
    const historyData = BusinessCommonData.ensureHistoryData(state);
    if (!historyData || !historyData.length) {
      ViewZodiacTongJi.render(null);
      return;
    }

    const zodiacStats = ZodiacPrediction.calcZodiacTongJiStats(historyData);
    const numLevelStats = ZodiacPrediction.calcNumLevelStats(historyData);
    // 2026-06-24 用户需求：每期"特码开出前"的等级分布
    const preDrawStats = ZodiacPrediction.calcPreDrawLevelHistory(historyData);
    // 2026-07-12 用户需求：下一期可能开出的等级 Top3
    const preDrawPredictStats = ZodiacPrediction.predictNextLevelV2(historyData);
    // 2026-08-15 V2回测：号码驱动+等级聚合+自适应加权，目标命中率90%+
    const preDrawPredictBacktest = ZodiacPrediction.predictLevelBacktestV2(historyData);
    // 缓存 stats，供排序切换时重渲染（2026-06-20 用户需求：表头点击升序降序）
    const stats = {
      zodiac: zodiacStats,
      numLevel: numLevelStats,
      preDraw: preDrawStats,
      preDrawPredict: preDrawPredictStats,
      preDrawPredictBacktest: preDrawPredictBacktest
    };
    if (typeof ZodiacPrediction.setStats === 'function') {
      ZodiacPrediction.setStats(stats);
    }
    ViewZodiacTongJi.render(stats, ZodiacPrediction.getSort());
  },

  /**
   * 切换 TongJi 生肖表头排序（2026-06-20 用户需求）
   *  流程：计算下一排序方向 → 更新 _sort → 用 _stats 重渲染
   *  兜底：若 _stats 未初始化（极少见），主动 initTongJiTab 后再排序
   */
  toggleZodiacTongjiSort: (key) => {
    if (!key) return;
    // 兜底：_stats 缺失时主动初始化一次
    if (!ZodiacPrediction._stats && typeof Business.initTongJiTab === 'function') {
      Business.initTongJiTab();
      if (!ZodiacPrediction._stats) return;
    }
    const next = ZodiacPrediction.computeNextSort(key);
    ZodiacPrediction._sort = next;
    try {
      ViewZodiacTongJi.render(ZodiacPrediction._stats, next);
    } catch (err) {
      // 2026-06-20 增强调试：打印完整堆栈 + 关键变量，便于定位 render 失败根因
      if (typeof console !== 'undefined' && console.error) {
        console.error(
          '[toggleZodiacTongjiSort] render error',
          '\n  key:', key,
          '\n  next:', JSON.stringify(next),
          '\n  hasStats:', !!ZodiacPrediction._stats,
          '\n  statsKeys:', ZodiacPrediction._stats ? Object.keys(ZodiacPrediction._stats) : null,
          '\n  hasView:', typeof ViewZodiacTongJi,
          '\n  hasViewRender:', typeof (ViewZodiacTongJi && ViewZodiacTongJi.render),
          '\n  err:', err && err.message,
          '\n  stack:', err && err.stack
        );
      }
      // render 抛错时回退到完整重新初始化（避免 UI 卡死）
      try { Business.initTongJiTab(); } catch (e2) { /* 静默兜底 */ }
    }
  },

  /**
   * 初始化主推标签页（滑动窗口预测算法）
   */
  initMainTab: () => {
    // 2026-06-24 完整迁移：使用 BusinessCommonData.getDataWithTimestamp / ensureHistoryData
    const state = StateManager._state;
    const data = BusinessCommonData.getDataWithTimestamp(state);
    let historyData = data.historyData;
    let cacheTimestamp = data.timestamp;

    // 尝试加载缓存
    if (!historyData || !historyData.length) {
      Business.loadHistoryCache();
      const retry = BusinessCommonData.getDataWithTimestamp();
      historyData = retry.historyData;
      cacheTimestamp = retry.timestamp;
    }

    if (!historyData || !historyData.length) {
      ViewZodiacMain.renderSlidingWindowPrediction(null, null, null);
      ViewSlidingWindowHistory.renderEmpty();
      return;
    }

    // 数据陈旧检测：超过24小时未更新则提示用户
    const now = Date.now();
    const ageMs = cacheTimestamp > 0 ? (now - cacheTimestamp) : 0;
    const ageHours = ageMs > 0 ? Math.floor(ageMs / (60 * 60 * 1000)) : null;

    // [V1.4.2 优化] 一次性获取交叉排除完整结果，避免 predict 内部重复调用 collectAllRecommend
    const crossResult = BusinessCrossExclusion.collectAllRecommend(historyData);

    // 调用滑动窗口预测算法（传入完整 crossResult）
    const result = BusinessSlidingWindow._predictWithLRU(historyData, { crossResult: crossResult });
    ViewZodiacMain.renderSlidingWindowPrediction(result, cacheTimestamp, ageHours);

    // 回测追踪：基于历史 N 期模拟预测，与实际开奖比对
    // 2026-06-25 适配：runBacktestEnrichedWithCache 在 bcdd524 精简时被移除，
    //                   暂退回 runBacktest（仅 records）。signalStats 功能后续按需恢复。
    const backtestRecords = BusinessSlidingWindowHistory.runBacktest(historyData, 30);
    const pendingPrediction = {
      nextExpect: result.nextExpect,
      candidates: result.candidates
    };
    ViewSlidingWindowHistory.render(backtestRecords, pendingPrediction);
  },

  initGiongTab: () => {
    // 2026-06-24 完整迁移：使用 BusinessCommonData.ensureHistoryData
    const historyData = BusinessCommonData.ensureHistoryData();
    if (!historyData || !historyData.length) return;

    const freqResult = ZodiacPrediction.calcFrequencyRating(historyData);
    ViewZodiacGiong.renderFrequencyRating(freqResult);

    // 2026-06-21 性能优化：一次性预计算 recentSpecials（前 12 期），后续 4 个 stats 函数复用
    // 节省 ~48 次 Utils.SpecialCalculator.getSpecial 调用（4 函数 × 12 期）
    const recentSpecials = BusinessCommonSpecials.precompute(historyData.slice(0, 12));

    const latestFollowStats = ZodiacPrediction.getLatestFollowStats(historyData, 4, 20);
    ViewZodiacGiong.renderLatestFollowStats(latestFollowStats);

    const latestSizeStats = ZodiacPrediction.getLatestSizeStats(historyData, 12, recentSpecials);
    const latestOddEvenStats = ZodiacPrediction.getLatestOddEvenStats(historyData, 12, recentSpecials);
    const latestWuxingStats = ZodiacPrediction.getLatestWuxingStats(historyData, 12, recentSpecials);
    const latestColorStats = ZodiacPrediction.getLatestColorStats(historyData, 12, recentSpecials);

    ViewZodiacGiong.renderCombinedAnalysis(latestSizeStats, latestOddEvenStats, latestWuxingStats, latestColorStats);

    // 2026-08-18 新增：尾数跟随卡片（本期特码尾数 → 过去不限期数，凑足 5 个不同尾数即停）
    const latestTailFollowStats = ZodiacPrediction.getLatestTailFollowStats(historyData);
    ViewZodiacGiong.renderLatestTailFollowStats(latestTailFollowStats);

    const patternResult = ZodiacPrediction.analyzeZonePatterns(historyData);

    if (freqResult && patternResult) {
      const recommend = ZodiacPrediction.getZoneRecommend(historyData, freqResult, patternResult);
      const nextExpect = (Number(historyData[0].expect || 0) + 1) || '';
      ViewZodiacGiong.renderZoneRecommend(recommend, nextExpect);
    }

    ViewZodiacGiong.renderZoneBacktestEmpty();
    // v2.0.9：改用 requestIdleCallback 替代 setTimeout，浏览器空闲时执行，不打断滚动
    _scheduleIdle(function() {
      const zoneBt = ZodiacPrediction.runZoneBacktest(historyData);
      if (zoneBt) ViewZodiacGiong.renderZoneBacktest(zoneBt);
    });

    // 区域变动追踪
    const zoneChangeData = ZodiacPrediction.calcZoneChangeTracking(historyData, 12);
    ViewZodiacGiong.renderZoneChangeTracking(zoneChangeData);

    // 多窗口区域变动追踪（12/24/36 期三列并排）
    const zoneChangeP12 = ZodiacPrediction.calcZoneChangeTracking(historyData, 12);
    const zoneChangeP24 = ZodiacPrediction.calcZoneChangeTracking(historyData, 24);
    const zoneChangeP36 = ZodiacPrediction.calcZoneChangeTracking(historyData, 36);
    ViewZodiacGiong.renderZoneChangeTrackingMulti(zoneChangeP12, zoneChangeP24, zoneChangeP36);

    // v2.1.0 新增：最不可能出现 卡片（基于最近 24 期 4 维加权评分）
    // 走 JS 动态加载链：ViewExclude.ensureImpossibleLoaded 引导 view-impossible.js，
    // view-impossible.js 内部再加载 business-impossible.js。完成后按需渲染，异步失败兜底。
    // v2.1.0 同时支持回测：传入第三参数=回测最近 N 期（默认 10）。
    if (typeof ViewExclude !== 'undefined' && typeof ViewExclude.ensureImpossibleLoaded === 'function') {
      const window24Specials = BusinessCommonSpecials.precompute(historyData.slice(0, 24));
      ViewExclude.ensureImpossibleLoaded()
        .then(function() {
          if (typeof ViewImpossible !== 'undefined' && typeof ViewImpossible.render === 'function') {
            ViewImpossible.render(historyData, window24Specials, 36);
          }
        })
        .catch(function(err) {
          // 静默失败：仅在控制台记录，不阻塞其他渲染
          if (typeof console !== 'undefined') console.warn('[Business] 最不可能出现 卡片加载失败:', err);
        });
    }

    // 2026-06-21 架构修复：用业务层标志代替 DOM 查询，避免业务层违规使用 document
    Business._giongCardsRendered = true;
  },

  initUltimateAlgorithm: () => {
    const state = StateManager._state;
    let historyData = BusinessCommonData.getHistoryData(state);
    // 缓存优化：若终极算法标签页已经渲染过且历史数据未变化，则跳过重复渲染
    // 避免重复点击底部导航按钮时整页闪烁
    if (Business._ultimateInitialized && historyData.length) {
      const cachedExpect = Business._ultimateCachedExpect;
      const currentExpect = historyData[0] ? historyData[0].expect : null;
      if (cachedExpect === currentExpect) {
        return;
      }
    }
    Business._ultimateInitialized = true;
    historyData = BusinessCommonData.ensureHistoryData(state);
    if (!historyData || !historyData.length) {
      ViewZodiacUltimate.renderUltimateAlgorithm(null);
      ViewZodiacUltimate.renderUltimateBacktestEmpty();
      return;
    }

    const ultimateHistory = BusinessUltimate.historyDataToUltimateFormat(historyData);
    if (!ultimateHistory || !ultimateHistory.length) {
      ViewZodiacUltimate.renderUltimateAlgorithm(null);
      ViewZodiacUltimate.renderUltimateBacktestEmpty();
      return;
    }

    const report = BusinessUltimate.generateFullReport(ultimateHistory);
    const nextExpect = Number(historyData[0].expect || 0) + 1;
    const numbers = report.numbers ? (report.numbers.mainNumbers || report.numbers.transitionNumbers || []) : [];

    if (numbers.length > 0) {
      BusinessUltimate.saveRecommendHistory(nextExpect, numbers);
    }

    ViewZodiacUltimate.renderUltimateAlgorithm({
      report: report,
      nextExpect: nextExpect,
      numbers: BusinessUltimate.formatNumbersToDisplay(numbers),
      alternative: report.numbers ? BusinessUltimate.formatNumbersToDisplay(report.numbers.alternativeNumbers || []) : [],
      adaptiveInfo: BusinessUltimate.getAdaptiveState()
    });
    // 记录当前已渲染的期号，用于缓存判断
    Business._ultimateCachedExpect = historyData[0].expect;

    // 渲染未推荐生肖卡片（直接从三个推荐源 DOM 中读取，不依赖业务层）
    // 兜底：若 v2 卡片尚未渲染（如用户直接进入终极 tab），先触发一次
    // 2026-06-21 架构修复：用业务层 _giongCardsRendered 标志代替 DOM 查询
    if (!Business._giongCardsRendered) {
      Business.initGiongTab();
    }
    ViewZodiacUltimate.renderUnrecommendedZodiacs(null);

    if (ultimateHistory.length >= 25) {
      ViewZodiacUltimate.renderUltimateBacktestEmpty();
      const currentBackupCount = (report.numbers && report.numbers.alternativeNumbers) ? report.numbers.alternativeNumbers.length : (BusinessUltimate.getAdaptiveState().currentBackupCount || 3);
      // v2.0.9：改用 requestIdleCallback 替代 setTimeout，浏览器空闲时执行，不打断滚动
      _scheduleIdle(function() {
        const btSummary = BusinessUltimate.runBacktest(ultimateHistory);
        if (btSummary) ViewZodiacUltimate.renderUltimateBacktest(btSummary, currentBackupCount);
      });
    } else {
      ViewZodiacUltimate.renderUltimateBacktestEmpty();
    }
  },

  _deduplicateByExpect: (records) => {
    if (!records || !Array.isArray(records) || records.length <= 1) return records || [];

    const seen = {};
    const unique = [];

    for (let i = records.length - 1; i >= 0; i--) {
      const record = records[i];
      const key = record.expect || ('time_' + record.predictTime);
      if (!seen[key]) {
        seen[key] = true;
        unique.unshift(record);
      }
    }

    return unique;
  },

  _cleanInvalidRecords: (records, latestExpect) => {
    if (!records || !records.length || !latestExpect) return records;

    const latestNum = Number(latestExpect);

    records.forEach(function(record) {
      if (!record.expect) return;

      const recordExpect = Number(record.expect);
      if (isNaN(recordExpect)) return;

      if (recordExpect > latestNum && record.actualResult !== null) {
        record.actualResult = null;
        record.isHit = null;
        record.hitType = null;
      }
    });

    return records;
  },

  saveGiongBacktestRecord: (giongData, currentNum, expect) => {
    if (!giongData || giongData.insufficient) return;

    let mainPredictions = giongData.mergedResult ? giongData.mergedResult.main.map(function(item) { return item.zodiac; }) : [];
    let backupPredictions = giongData.mergedResult ? giongData.mergedResult.backup.map(function(item) { return item.zodiac; }) : [];

    if (mainPredictions.length === 0) {
      const newMain = giongData.newResult.main.map(function(item) { return item.zodiac; });
      const newBackup = giongData.newResult.backup.map(function(item) { return item.zodiac; });
      mainPredictions = newMain;
      backupPredictions = newBackup;
    }

    let records = Storage.getGiongBacktestRecords();
    records = Business._deduplicateByExpect(records);
    records = Business._cleanInvalidRecords(records, expect);

    if (expect && currentNum >= 1 && currentNum <= 12) {
      const prevExpect = String(Number(expect) - 1);
      const prevIndex = records.findIndex(function(r) {
        return r.expect === prevExpect && r.actualResult === null;
      });
      if (prevIndex !== -1) {
        const prevRecord = records[prevIndex];
        prevRecord.actualResult = currentNum;
        const mainHit = prevRecord.mainPredictions.indexOf(BusinessGiong._toZodiac(currentNum)) !== -1;
        const backupHit = prevRecord.backupPredictions.indexOf(BusinessGiong._toZodiac(currentNum)) !== -1;
        if (mainHit) {
          prevRecord.isHit = true;
          prevRecord.hitType = 'main';
        } else if (backupHit) {
          prevRecord.isHit = true;
          prevRecord.hitType = 'backup';
        } else {
          prevRecord.isHit = false;
          prevRecord.hitType = null;
        }
      }
    }

    if (expect) {
      const existingIndex = records.findIndex(function(r) { return r.expect === expect; });
      if (existingIndex !== -1) {
        const exist = records[existingIndex];
        const sameMain = JSON.stringify(exist.mainPredictions) === JSON.stringify(mainPredictions);
        const sameBackup = JSON.stringify(exist.backupPredictions) === JSON.stringify(backupPredictions);
        if (!sameMain || !sameBackup) {
          exist.mainPredictions = mainPredictions.slice();
          exist.backupPredictions = backupPredictions.slice();
          exist.currentNum = currentNum;
        }
        Storage.saveGiongBacktestRecords(records);
        return;
      }
    } else {
      if (records.length > 0 && currentNum >= 1 && currentNum <= 12) {
        const last = records[0];
        if (last.actualResult === null) {
          last.actualResult = currentNum;
          const mh = last.mainPredictions.indexOf(BusinessGiong._toZodiac(currentNum)) !== -1;
          const bh = last.backupPredictions.indexOf(BusinessGiong._toZodiac(currentNum)) !== -1;
          if (mh) { last.isHit = true; last.hitType = 'main'; }
          else if (bh) { last.isHit = true; last.hitType = 'backup'; }
          else { last.isHit = false; last.hitType = null; }
        }
        Storage.saveGiongBacktestRecords(records);
        return;
      }
    }

    const now = new Date();
    const newRecord = {
      id: now.getTime(),
      predictTime: now.toISOString(),
      expect: expect || '',
      mainPredictions: mainPredictions.slice(),
      backupPredictions: backupPredictions.slice(),
      currentNum: currentNum,
      actualResult: null,
      isHit: null,
      hitType: null
    };

    records.unshift(newRecord);
    if (records.length > 50) records = records.slice(0, 50);
    Storage.saveGiongBacktestRecords(records);
  },

  calculateGiongBacktestStats: (latestExpect) => {
    let records = Storage.getGiongBacktestRecords();
    records = Business._deduplicateByExpect(records);
    records = Business._cleanInvalidRecords(records, latestExpect);
    if (latestExpect) Storage.saveGiongBacktestRecords(records);

    const stats = {
      totalRecords: records.length,
      hitCount: 0,
      mainHitCount: 0,
      backupHitCount: 0,
      missCount: 0,
      pendingCount: 0,
      recentRecords: [],
      consecutiveHits: 0,
      maxConsecutiveHits: 0,
      hitRate: '0.0'
    };

    const validRecords = records.filter(function(r) { return r.isHit !== null; });
    stats.pendingCount = records.length - validRecords.length;

    validRecords.forEach(function(record) {
      if (record.isHit) {
        stats.hitCount++;
        if (record.hitType === 'main') stats.mainHitCount++;
        else if (record.hitType === 'backup') stats.backupHitCount++;
      } else {
        stats.missCount++;
      }
    });

    let tempConsecutive = 0;
    for (let i = validRecords.length - 1; i >= 0; i--) {
      if (validRecords[i].isHit) {
        tempConsecutive++;
        if (tempConsecutive > stats.maxConsecutiveHits) stats.maxConsecutiveHits = tempConsecutive;
      } else {
        tempConsecutive = 0;
      }
    }

    for (let j = 0; j < validRecords.length; j++) {
      if (validRecords[j].isHit) stats.consecutiveHits++;
      else break;
    }

    if (validRecords.length > 0) {
      stats.hitRate = ((stats.hitCount / validRecords.length) * 100).toFixed(1);
    }

    stats.recentRecords = records.slice(0, 8).map(function(r) {
      return {
        id: r.id,
        predictTime: r.predictTime,
        expect: r.expect || '',
        mainPredictions: r.mainPredictions,
        backupPredictions: r.backupPredictions,
        actualResult: r.actualResult ? BusinessGiong._toZodiac(r.actualResult) : null,
        isHit: r.isHit,
        hitType: r.hitType
      };
    });

    return stats;
  }
});
