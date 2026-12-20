/**
 * 业务层：广播/分析页面 —— 历史记录加载、全维度统计、生肖关联分析、倒计时、自动刷新
 * 拆分自 business-main.js（2026-12-09）
 * 依赖：StateManager、Storage、BusinessCommonData、ViewAnalysis、ViewZodiacPredict、CommonCache、Filter
 */
'use strict';

Object.assign(Business, {
  /**
   * 加载历史记录缓存
   * 2026-07-04 性能优化：拆分为"数据写入"和"视图渲染"两段，启动期只执行数据写入，
   *   视图渲染（renderHistory / renderFullAnalysis / renderZodiacAnalysis 等 8 个调用）
   *   延迟到首次进入分析页/资料页时按需执行，详见 Business.renderHistoryViews()
   */
  loadHistoryCache: () => {
    Business._applyHistoryCacheToState();
    // 2026-07-04：不主动触发 8 个 render，改为首次进入分析页按需渲染
  },

  /**
   * 严格校验并清洗一条远程/缓存历史数据（防脏数据与 HTML 注入，2026-12-20 止血批）
   * 白名单规则：期号纯数字；7 个号码均为 1-49 整数且不重复；
   * 波色不信任接口，按号码重新推导；生肖只保留合法生肖（繁转简），其余置空；
   * openTime 只保留标准日期时间格式。任一核心字段不合格整条丢弃。
   * @param {Object} item - 原始数据项
   * @returns {Object|null} 清洗后的 { expect, openCode, wave, zodiac, openTime? }
   */
  _sanitizeHistoryItem: (item) => {
    if(!item || typeof item !== 'object') return null;
    const expect = String(item.expect == null ? '' : item.expect).trim();
    if(!/^\d{1,12}$/.test(expect)) return null;
    const rawCodes = String(item.openCode || '').split(',');
    if(rawCodes.length !== 7) return null;
    const nums = [];
    for(let i = 0; i < rawCodes.length; i++) {
      const s = rawCodes[i].trim();
      if(!/^\d{1,2}$/.test(s)) return null;
      const n = Number(s);
      if(n < 1 || n > 49 || nums.indexOf(n) !== -1) return null;
      nums.push(n);
    }
    const tradMap = (CONFIG.ANALYSIS && CONFIG.ANALYSIS.ZODIAC_TRAD_TO_SIMP) || {};
    const zodAll = (CONFIG.ANALYSIS && CONFIG.ANALYSIS.ZODIAC_ALL) || [];
    const rawZod = String(item.zodiac || '').split(',');
    const zod = nums.map((_, i) => {
      const raw = String(rawZod[i] || '').trim();
      const z = tradMap[raw] || raw;
      return zodAll.indexOf(z) !== -1 ? z : '';
    });
    const clean = {
      expect: expect,
      openCode: nums.map(n => String(n).padStart(2, '0')).join(','),
      wave: nums.map(n => Business.getColor(n)).join(','),
      zodiac: zod.join(',')
    };
    const openTime = String(item.openTime || '').trim();
    if(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(openTime)) clean.openTime = openTime;
    return clean;
  },

  /**
   * 清洗历史数据列表：逐条校验、按期号去重、降序排列、封顶保留最近 1000 期
   * @param {Array} list - 原始列表
   * @returns {Array} 清洗后的列表（[0] 最新）
   */
  _sanitizeHistoryList: (list) => {
    if(!Array.isArray(list)) return [];
    const map = new Map();
    list.forEach(item => {
      const clean = Business._sanitizeHistoryItem(item);
      if(clean) map.set(Number(clean.expect), clean);
    });
    return Array.from(map.values())
      .sort((a, b) => Number(b.expect) - Number(a.expect))
      .slice(0, 1000);
  },

  /**
   * 合并新旧历史数据（防跨年整表覆盖丢数据，2026-12-20 止血批）
   * 以期号为键合并，后传入的列表优先；结果清洗、降序、封顶 1000 期。
   * @param {...Array} lists - 旧到新排列的列表
   * @returns {Array} 合并后的列表
   */
  _mergeHistoryLists: (...lists) => {
    const map = new Map();
    lists.forEach(list => {
      Business._sanitizeHistoryList(list).forEach(item => {
        map.set(Number(item.expect), item);
      });
    });
    return Array.from(map.values())
      .sort((a, b) => Number(b.expect) - Number(a.expect))
      .slice(0, 1000);
  },

  /**
   * 仅把 historyCache 写入 state（数据层，无 DOM），不渲染任何视图
   * 2026-07-04 新增：把 loadHistoryCache 的"渲染"职责剥离，缩短启动同步链路
   * @private
   */
  _applyHistoryCacheToState: () => {
    const cache = Storage.getHistoryCache();
    const currentHistoryData = BusinessCommonData.getHistoryData(StateManager._state);
    const currentLatestExpect = currentHistoryData.length ? Number(currentHistoryData[0].expect || 0) : 0;
    // 缓存同样过白名单清洗；发现脏数据时回写清洗结果，避免每次启动重复渲染脏数据
    const cleanCache = cache ? Business._sanitizeHistoryList(cache.data) : [];
    if(cache && cleanCache.length !== cache.data.length) {
      Storage.saveHistoryCache(cleanCache);
    }
    const cacheLatestExpect = cleanCache.length ? Number(cleanCache[0].expect || 0) : 0;

    if(cleanCache.length > 0 && cacheLatestExpect > currentLatestExpect) {
      const newAnalysis = {
        ...StateManager._state.analysis,
        historyData: cleanCache,
        historyTimestamp: cache.timestamp || 0
      };
      // v2.7.0 性能优化：historyData 引用变更，必须清空分析快照缓存
      BusinessCommonData.invalidateAnalysisCache();
      StateManager.setState({ analysis: newAnalysis }, false);
    }
  },

  /**
   * 完整渲染分析/资料页视图（视图层，仅在用户首次进入分析或资料页时调用）
   * 2026-07-04 新增：把原本写在 loadHistoryCache 中的 8 个 render 调用抽出来
   *   当 historyData 已在 state 时调用一次即可。空数据时初始化空状态视图。
   * 设计：
   *   - 调用前会先确保 state.analysis.historyData 已就位（由 _applyHistoryCacheToState 或 refreshHistory 完成）
   *   - 用户首次进入分析页（handleBottomNavClick index=1）会触发完整渲染
   *   - 用户首次进入资料页（index=2）则只渲染资料相关视图，避免重复渲染分析页
   */
  renderHistoryViews: (scope) => {
    const data = BusinessCommonData.getHistoryData(StateManager._state);
    const latest = data && data.length ? data[0] : null;

    // 主页/分析页需要：最新开奖 + 历史记录 + 全维度 + 生肖关联 + 生肖预测 + 回测 + Giong + TongJi
    // 资料页需要：生肖预测 + 回测 + Giong + TongJi
    const wantAnalysis = scope === 'all' || scope === 'analysis' || scope === undefined;
    const wantRandom = scope === 'all' || scope === 'random';

    if (wantAnalysis) {
      if (latest) Business.renderLatest(latest);
      Business.renderHistory();
      Business.renderFullAnalysis();
      Business.renderZodiacAnalysis();
    }
    if (wantRandom || wantAnalysis) {
      // 生肖预测 / 回测 / Giong / TongJi 在资料页与广播页共用同一份缓存
      Business.renderZodiacPrediction();
      Business.initZodiacBacktest();
      Business.initGiongTab();
      if (typeof Business.initTongJiTab === 'function') {
        Business.initTongJiTab();
      }
    }
    ViewAnalysis.updateLoadMoreBtn(
      data.length > StateManager._state.analysis.showCount
    );
  },

  /**
   * 初始化分析页面
   */
  initAnalysisPage: () => {
    Business.loadHistoryCache();
    // 2026-07-04 性能优化：首次进入分析页补齐一次视图渲染（启动期不再同步渲染）
    Business.renderHistoryViews('analysis');
    const state = StateManager._state;
    if(BusinessCommonData.getHistoryData(state).length === 0) {
      Business.refreshHistory();
    }
    Business.startCountdown();
    Business.startAutoRefresh();
  },

  /**
   * 刷新历史数据
   * @param {boolean} silentUpdate - 是否静默更新（不显示loading）
   */
  refreshHistory: async (silentUpdate = false) => {
    const state = StateManager._state;
    const cache = Storage.getHistoryCache();
    const cleanCache = cache ? Business._sanitizeHistoryList(cache.data) : [];
    const cacheLatestExpect = cleanCache.length ? Number(cleanCache[0].expect || 0) : 0;
    const currentHistoryData = BusinessCommonData.getHistoryData(state);
    const currentLatestExpect = currentHistoryData.length ? Number(currentHistoryData[0].expect || 0) : 0;

    // v2.7.0 性能优化：fetch 节流（30 秒内不重复请求）
    //   - 数据未变时返回 toast（不静默，避免用户疑惑"按钮没反应"）
    //   - silentUpdate=true（autoRefresh / 静默刷新）时即使间隔不到也允许继续
    if(!silentUpdate && !Storage.shouldRefetchHistory()) {
      const meta = Storage.getHistoryFetchMeta();
      if(meta && meta.lastLatestExpect <= currentLatestExpect) {
        if(!silentUpdate) Toast.show('已是最新数据');
        return;
      }
    }

    if(!silentUpdate) ViewAnalysis.showHistoryLoading();

    try {
      const year = new Date().getFullYear();
      // 网络请求超时控制（弱网环境避免无限等待）
      const abortController = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      const timeoutId = abortController ? setTimeout(() => abortController.abort(), 10000) : null;
      // v2.7.0 优化：传递 ETag 让服务器判定 304（节省带宽）
      const fetchMeta = Storage.getHistoryFetchMeta();
      const requestHeaders = {};
      if(fetchMeta && fetchMeta.lastEtag) requestHeaders['If-None-Match'] = fetchMeta.lastEtag;
      const res = await fetch(CONFIG.API.HISTORY + year, {
        signal: abortController ? abortController.signal : undefined,
        headers: requestHeaders
      });
      if(timeoutId) clearTimeout(timeoutId);
      // v2.7.0 优化：304 Not Modified 直接返回缓存
      if(res.status === 304) {
        Storage.saveHistoryFetchMeta({
          lastFetchTime: Date.now(),
          lastEtag: fetchMeta && fetchMeta.lastEtag,
          lastLatestExpect: cacheLatestExpect,
          lastSuccess: true
        });
        if(!silentUpdate) Toast.show('已是最新数据（304）');
        return;
      }
      // HTTP 错误直接走 catch 兜底缓存，不把错误响应当数据解析（2026-12-20 止血批）
      if(!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if(!data || !Array.isArray(data.data)) throw new Error('历史数据格式异常');
      // v2.7.0 优化：保存 ETag
      const etag = res.headers && res.headers.get ? res.headers.get('ETag') : null;

      // 白名单清洗 + 与缓存/当前数据按期号合并（跨年不丢旧数据；全脏数据时保留旧数据不覆盖）
      const sortedData = Business._sanitizeHistoryList(data.data);
      const mergedData = Business._mergeHistoryLists(cleanCache, currentHistoryData, sortedData);
      const newLatestExpect = sortedData.length ? Number(sortedData[0].expect || 0) : 0;
      const mergedLatestExpect = mergedData.length ? Number(mergedData[0].expect || 0) : 0;
      const currentClean = Business._sanitizeHistoryList(currentHistoryData);
      const mergedChanged = JSON.stringify(mergedData) !== JSON.stringify(currentClean);
      // v2.7.0 优化：写入 fetch 元数据
      Storage.saveHistoryFetchMeta({
        lastFetchTime: Date.now(),
        lastEtag: etag,
        lastLatestExpect: mergedLatestExpect,
        lastSuccess: true
      });

      if(mergedChanged && mergedData.length > 0) {
        const now = Date.now();
        Storage.saveHistoryCache(mergedData);
        const newAnalysis = {
          ...StateManager._state.analysis,
          historyData: mergedData,
          historyTimestamp: now
        };
        // v2.7.0 性能优化：historyData 引用变更，必须清空分析快照缓存
        BusinessCommonData.invalidateAnalysisCache();
        StateManager.setState({ analysis: newAnalysis }, false);
        Business.renderZodiacPrediction();
        Business.initZodiacBacktest();
        Business.initGiongTab();
        const latestItem = mergedData[0];
        if(latestItem) Business.renderLatest(latestItem);
        Business.renderHistory();
        Business.renderFullAnalysis();
        Business.renderZodiacAnalysis();
        // 仅当已有旧期数且检测到更新期号时触发开奖提醒（避免首次空缓存冷启动误报）
        if(currentLatestExpect > 0 && newLatestExpect > currentLatestExpect && latestItem && typeof NativeBridge !== 'undefined' && typeof NativeBridge.notifyDrawResult === 'function') {
          NativeBridge.notifyDrawResult(latestItem);
        }
        if(!silentUpdate) Toast.show('数据加载成功');
      } else if(cacheLatestExpect > currentLatestExpect) {
        const newAnalysis = {
          ...state.analysis,
          historyData: cleanCache,
          historyTimestamp: cache.timestamp || 0
        };
        // v2.7.0 性能优化：historyData 引用变更，必须清空分析快照缓存
        BusinessCommonData.invalidateAnalysisCache();
        StateManager.setState({ analysis: newAnalysis }, false);
        Business.renderZodiacPrediction();
        Business.initZodiacBacktest();
        Business.initGiongTab();
        const latestItem2 = cleanCache[0];
        if(latestItem2) Business.renderLatest(latestItem2);
        Business.renderHistory();
        Business.renderFullAnalysis();
        Business.renderZodiacAnalysis();
        if(!silentUpdate) Toast.show('已加载缓存最新数据');
      } else {
        if(!silentUpdate) Toast.show('已是最新数据');
      }
    } catch(e) {
      // v2.7.0 优化：记录失败时间，避免短时间内疯狂重试
      Storage.saveHistoryFetchMeta({
        lastFetchTime: Date.now(),
        lastEtag: null,
        lastLatestExpect: 0,
        lastSuccess: false
      });
      if(cacheLatestExpect > currentLatestExpect) {
        const newAnalysis = { ...state.analysis, historyData: cleanCache };
        // v2.7.0 性能优化：historyData 引用变更，必须清空分析快照缓存
        BusinessCommonData.invalidateAnalysisCache();
        StateManager.setState({ analysis: newAnalysis }, false);
        Business.renderZodiacPrediction();
        Business.initZodiacBacktest();
        Business.initGiongTab();
        const latestItem3 = cleanCache[0];
        if(latestItem3) Business.renderLatest(latestItem3);
        Business.renderHistory();
        Business.renderFullAnalysis();
        Business.renderZodiacAnalysis();
        if(!silentUpdate) Toast.show('使用缓存数据（网络不可用）');
      } else {
        if(!silentUpdate) {
          ViewAnalysis.showHistoryError();
          Toast.show('数据加载失败');
        }
      }
    }

    ViewAnalysis.updateLoadMoreBtn(
      BusinessCommonData.getHistoryData(StateManager._state).length > StateManager._state.analysis.showCount
    );
  },

  /**
   * 获取特码信息
   * @param {Object} item - 历史数据项
   * @returns {Object} 特码信息
   */
  /**
   * 获取特码信息
   * 兼容路径：getSpecial 包装层已删除（2026-06-05 重构，统一使用 Utils.SpecialCalculator.getSpecial）
   * 旧包装层为 (item) => Utils.SpecialCalculator.getSpecial(item)，无逻辑增值
   * 现调用方全部直接使用 Utils.SpecialCalculator.getSpecial(item)
   * （business-main.js 内部 10 处调用已统一替换）
   */

  /**
   * 获取五行
   * @param {number} n - 号码
   * @returns {string} 五行
   */
  getColor: (n) => {
    const colorName = Utils.getColorName(n);
    return CONFIG.COLOR_NAME_TO_EN[colorName] || 'red';
  },

  getColorName: (n) => {
    return Utils.getColorName(n);
  },

  getWuxing: (n) => {
    return Utils.getWuxing(n);
  },

  /**
   * 获取生肖等级
   * @param {number} count - 出现次数
   * @param {number} miss - 遗漏期数
   * @param {number} total - 总期数
   * @returns {Object} 等级信息
   */
  getZodiacLevel: (count, miss, total) => {
    const avgCount = total / 12;
    if(count >= avgCount * 1.5 && miss <= 3) return { cls: 'hot', text: '热' };
    if(count <= avgCount * 0.5 || miss >= 8) return { cls: 'cold', text: '冷' };
    return { cls: 'warm', text: '温' };
  },

  /**
   * 渲染最新开奖
   * @param {Object} item - 最新数据项
   */
  renderLatest: (item) => {
    if(!item) return;
    // 2026-06-21 通用化：复用 Utils.parseCodeArr
    const codeArr = Utils.parseCodeArr(item);
    const s = BusinessCommonSpecials.getOne(item);
    const zodArr = s.fullZodArr;

    let html = '';
    for(let i = 0; i < 6; i++) {
      const num = Number(codeArr[i]);
      html += Business.buildBall(codeArr[i], Business.getColor(num), zodArr[i]);
    }
    html += '<div class="ball-sep">+</div>' + Business.buildBall(codeArr[6], s.wave, zodArr[6]);

    const expectText = /^\d{1,12}$/.test(String(item.expect || '')) ? String(item.expect) : '--';
    ViewAnalysis.renderLatest({ ballsHtml: html, expect: expectText });
  },

  /**
   * 构建球元素
   * @param {string} num - 号码
   * @param {string} color - 颜色
   * @param {string} zodiac - 生肖
   * @returns {string} HTML字符串
   */
  buildBall: (num, color, zodiac) => {
    // 2026-07-26：通过号码 → 五行映射，显示 "生肖/五行" 格式（如：09/金）
    //   使用用户提供的五行表（1-49 五行对应，2026-07-26 终版）：
    //     金: 4,5,12,13,26,27,34,35,42,43
    //     木: 8,9,16,17,24,25,38,39,46,47
    //     水: 1,14,15,22,23,30,31,44,45
    //     火: 2,3,10,11,18,19,32,33,40,41,48,49
    //     土: 6,7,20,21,28,29,36,37
    const NUM_WUXING = Business._NUM_WUXING || (Business._NUM_WUXING = {
      '金': [4,5,12,13,26,27,34,35,42,43],
      '木': [8,9,16,17,24,25,38,39,46,47],
      '水': [1,14,15,22,23,30,31,44,45],
      '火': [2,3,10,11,18,19,32,33,40,41,48,49],
      '土': [6,7,20,21,28,29,36,37]
    });
    const n = Number(num);
    let wuxing = '';
    for (const wx in NUM_WUXING) {
      if (NUM_WUXING[wx].indexOf(n) !== -1) { wuxing = wx; break; }
    }
    // 纵深防御：拼 HTML 前再过一遍白名单，不透传任何原始字符串（2026-12-20 止血批）
    const numText = (Number.isInteger(n) && n >= 1 && n <= 49) ? String(n).padStart(2, '0') : '--';
    const colorText = ['red', 'blue', 'green'].indexOf(color) !== -1 ? color : Business.getColor(n);
    const zodAll = (CONFIG.ANALYSIS && CONFIG.ANALYSIS.ZODIAC_ALL) || [];
    const zodText = zodAll.indexOf(zodiac) !== -1 ? zodiac : '-';
    const zodiacLabel = wuxing ? (zodText + '/' + wuxing) : zodText;
    return `
    <div class="ball-item">
      <div class="ball ${colorText}">${numText}</div>
      <div class="ball-zodiac">${zodiacLabel}</div>
    </div>`;
  },

  /**
   * 渲染历史记录
   */
  renderHistory: () => {
    const state = StateManager._state;
    const list = BusinessCommonData.getHistoryData(state).slice(0, state.analysis.showCount);

    if(!list.length) {
      ViewAnalysis.renderHistory({ isEmpty: true });
      return;
    }

    const historyHtml = list.map(item => {
      // 2026-06-21 通用化：复用 Utils.parseCodeArr
      const codeArr = Utils.parseCodeArr(item);
      const waveArr = (item.wave || 'red,red,red,red,red,red,red').split(',');
      const s = BusinessCommonSpecials.getOne(item);
      const zodArr = s.fullZodArr;
      let balls = '';
      for(let i = 0; i < 6; i++) balls += Business.buildBall(codeArr[i], waveArr[i], zodArr[i]);
      balls += '<div class="ball-sep">+</div>' + Business.buildBall(codeArr[6], waveArr[6], zodArr[6]);
      const expectText = /^\d{1,12}$/.test(String(item.expect || '')) ? String(item.expect) : '--';
      return '<div class="history-item"><div class="history-expect">第' + expectText + '期</div><div class="ball-group">' + balls + '</div></div>';
    }).join('');

    const loadMoreVisible = state.analysis.showCount < BusinessCommonData.getHistoryData(state).length;
    ViewAnalysis.renderHistory({ historyHtml: historyHtml, isEmpty: false, loadMoreVisible: loadMoreVisible });
  },

  /**
   * 计算全维度分析
   * v2.7.0 性能优化：基于 BusinessCommonData.getOrComputeSnapshot 实现按需缓存
   *   - 同一次 historyData + analyzeLimit 下，结果直接复用，省掉 49 个号码 × 多次循环
   *   - 数据指纹基于 (length + firstExpect + lastExpect) 检测内容是否变化
   * @returns {Object} 分析数据
   */
  calcFullAnalysis: () => {
    const state = StateManager._state;
    const { historyData, analyzeLimit } = state.analysis;
    if(!historyData.length) return null;

    // v2.7.0：缓存层 — 同一次刷新周期内 calcFullAnalysis / calcZodiacAnalysis 共享 specials
    return BusinessCommonData.getOrComputeSnapshot('full', historyData, analyzeLimit, function(slice, list) {
      const total = list.length;
      const latestExpect = historyData[0]?.expect || 0;

      const singleDouble = { '单': 0, '双': 0 };
      const bigSmall = { '大': 0, '小': 0 };
      const range = { '1-9': 0, '10-19': 0, '20-29': 0, '30-39': 0, '40-49': 0 };
      const head = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
      const tail = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
      const color = { '红': 0, '蓝': 0, '绿': 0 };
      const wuxing = { '金': 0, '木': 0, '水': 0, '火': 0, '土': 0 };
      const animal = { '家禽': 0, '野兽': 0 };
      const zodiac = {};
      CONFIG.ANALYSIS.ZODIAC_ALL.forEach(z => zodiac[z] = 0);
      const numCount = {};
      for(let i = 1; i <= 49; i++) numCount[CommonString.formatNum(i)] = 0;

      const lastAppearIdx = {};
      for(let i = 1; i <= 49; i++) lastAppearIdx[i] = -1;

      const lastAppearSD = { '单': -1, '双': -1 };
      const lastAppearBS = { '大': -1, '小': -1 };
      const lastAppearRange = { '1-9': -1, '10-19': -1, '20-29': -1, '30-39': -1, '40-49': -1 };
      const lastAppearHead = { 0: -1, 1: -1, 2: -1, 3: -1, 4: -1 };
      const lastAppearTail = { 0: -1, 1: -1, 2: -1, 3: -1, 4: -1, 5: -1, 6: -1, 7: -1, 8: -1, 9: -1 };
      const lastAppearColor = { '红': -1, '蓝': -1, '绿': -1 };
      const lastAppearWuxing = { '金': -1, '木': -1, '水': -1, '火': -1, '土': -1 };
      const lastAppearAnimal = { '家禽': -1, '野兽': -1 };
      const lastAppearZod = {};
      CONFIG.ANALYSIS.ZODIAC_ALL.forEach(z => lastAppearZod[z] = -1);

      // v2.7.0：复用预计算的 specials 列表（避免重复调用 getOne）
      for(let idx = 0; idx < list.length; idx++) {
        const s = BusinessCommonSpecials.getOne(list[idx]);
        s.odd ? singleDouble['单']++ : singleDouble['双']++;
        s.big ? bigSmall['大']++ : bigSmall['小']++;
        const rangeKey = Utils.getRangeCategory(s.te);
        range[rangeKey]++;
        head[s.head]++;
        tail[s.tail]++;
        color[s.colorName]++;
        wuxing[s.wuxing]++;
        animal[s.animal]++;
        if(CONFIG.ANALYSIS.ZODIAC_ALL.includes(s.zod)) zodiac[s.zod]++;
        numCount[CommonString.formatNum(s.te)]++;

        if(lastAppearIdx[s.te] === -1) lastAppearIdx[s.te] = idx;
        if(s.odd && lastAppearSD['单'] === -1) lastAppearSD['单'] = idx;
        else if(!s.odd && lastAppearSD['双'] === -1) lastAppearSD['双'] = idx;
        if(s.big && lastAppearBS['大'] === -1) lastAppearBS['大'] = idx;
        else if(!s.big && lastAppearBS['小'] === -1) lastAppearBS['小'] = idx;
        if(lastAppearRange[rangeKey] === -1) lastAppearRange[rangeKey] = idx;
        if(lastAppearHead[s.head] === -1) lastAppearHead[s.head] = idx;
        if(lastAppearTail[s.tail] === -1) lastAppearTail[s.tail] = idx;
        if(lastAppearColor[s.colorName] === -1) lastAppearColor[s.colorName] = idx;
        if(lastAppearWuxing[s.wuxing] === -1) lastAppearWuxing[s.wuxing] = idx;
        if(lastAppearAnimal[s.animal] === -1) lastAppearAnimal[s.animal] = idx;
        if(CONFIG.ANALYSIS.ZODIAC_ALL.includes(s.zod) && lastAppearZod[s.zod] === -1) {
          lastAppearZod[s.zod] = idx;
        }
      }

      const sdMiss = { '单': Utils.calcMiss(lastAppearSD['单'], total, latestExpect, list), '双': Utils.calcMiss(lastAppearSD['双'], total, latestExpect, list) };
      const bsMiss = { '大': Utils.calcMiss(lastAppearBS['大'], total, latestExpect, list), '小': Utils.calcMiss(lastAppearBS['小'], total, latestExpect, list) };
      const rangeMiss = {
        '1-9': Utils.calcMiss(lastAppearRange['1-9'], total, latestExpect, list),
        '10-19': Utils.calcMiss(lastAppearRange['10-19'], total, latestExpect, list),
        '20-29': Utils.calcMiss(lastAppearRange['20-29'], total, latestExpect, list),
        '30-39': Utils.calcMiss(lastAppearRange['30-39'], total, latestExpect, list),
        '40-49': Utils.calcMiss(lastAppearRange['40-49'], total, latestExpect, list)
      };
      const headMiss = {
        0: Utils.calcMiss(lastAppearHead[0], total, latestExpect, list),
        1: Utils.calcMiss(lastAppearHead[1], total, latestExpect, list),
        2: Utils.calcMiss(lastAppearHead[2], total, latestExpect, list),
        3: Utils.calcMiss(lastAppearHead[3], total, latestExpect, list),
        4: Utils.calcMiss(lastAppearHead[4], total, latestExpect, list)
      };
      const tailMiss = {};
      for(let t = 0; t <= 9; t++) tailMiss[t] = Utils.calcMiss(lastAppearTail[t], total, latestExpect, list);
      const colorMiss = { '红': Utils.calcMiss(lastAppearColor['红'], total, latestExpect, list), '蓝': Utils.calcMiss(lastAppearColor['蓝'], total, latestExpect, list), '绿': Utils.calcMiss(lastAppearColor['绿'], total, latestExpect, list) };
      const wuxingMiss = {
        '金': Utils.calcMiss(lastAppearWuxing['金'], total, latestExpect, list),
        '木': Utils.calcMiss(lastAppearWuxing['木'], total, latestExpect, list),
        '水': Utils.calcMiss(lastAppearWuxing['水'], total, latestExpect, list),
        '火': Utils.calcMiss(lastAppearWuxing['火'], total, latestExpect, list),
        '土': Utils.calcMiss(lastAppearWuxing['土'], total, latestExpect, list)
      };
      const animalMiss = { '家禽': Utils.calcMiss(lastAppearAnimal['家禽'], total, latestExpect, list), '野兽': Utils.calcMiss(lastAppearAnimal['野兽'], total, latestExpect, list) };
      const zodiacMiss = {};
      CONFIG.ANALYSIS.ZODIAC_ALL.forEach(z => zodiacMiss[z] = Utils.calcMiss(lastAppearZod[z], total, latestExpect, list));

      let totalMissSum = 0, maxMiss = 0, hot = 0, warm = 0, cold = 0;
      const allMiss = [];
      for(let m = 1; m <= 49; m++) {
        const miss = Utils.calcMiss(lastAppearIdx[m], total, latestExpect, list);
        allMiss.push(miss);
        totalMissSum += miss;
        if(miss > maxMiss) maxMiss = miss;
        if(miss <= 3) hot++;
        else if(miss <= 9) warm++;
        else cold++;
      }
      const avgMiss = (totalMissSum / 49).toFixed(1);
      const curMaxMiss = Math.max(...allMiss);

      let curStreak = 1, maxStreak = 1, current = 1;
      if(list.length >= 2) {
        const firstS = BusinessCommonSpecials.getOne(list[0]);
        const firstShape = `${firstS.odd}_${firstS.big}`;
        for(let i = 1; i < list.length; i++) {
          const s = BusinessCommonSpecials.getOne(list[i]);
          const shape = `${s.odd}_${s.big}`;
          if(shape === firstShape) curStreak++;
          else break;
        }
        let prevShape = firstShape;
        for(let i = 1; i < list.length; i++) {
          const s = BusinessCommonSpecials.getOne(list[i]);
          const shape = `${s.odd}_${s.big}`;
          if(shape === prevShape) {
            current++;
            if(current > maxStreak) maxStreak = current;
          } else {
            current = 1;
            prevShape = shape;
          }
        }
      }

      const hotSD = Object.entries(singleDouble).sort((a, b) => b[1] - a[1])[0];
      const hotBS = Object.entries(bigSmall).sort((a, b) => b[1] - a[1])[0];
      const hotHead = Object.entries(head).sort((a, b) => b[1] - a[1])[0];
      const hotTail = Object.entries(tail).sort((a, b) => b[1] - a[1])[0];
      const hotColor = Object.entries(color).sort((a, b) => b[1] - a[1])[0];
      const hotWx = Object.entries(wuxing).sort((a, b) => b[1] - a[1])[0];
      // 2026-06-21 通用化：复用 Utils.getTopN
      const hotZod = Utils.getTopN(zodiac, 3, undefined, '、');
      const hotAni = Object.entries(animal).sort((a, b) => b[1] - a[1])[0];
      const hotNum = Utils.getTopN(numCount, 5, undefined, ' ');

      return {
        historyData: historyData, // v2.7.0：透传 historyData 供 renderZodiacFinalNums 复用
        total, singleDouble, bigSmall, range, head, tail, color, wuxing, animal, zodiac, numCount,
        hotSD, hotBS, hotHead, hotTail, hotColor, hotWx, hotZod, hotAni, hotNum,
        miss: { curMaxMiss, avgMiss, maxMiss, hot, warm, cold },
        streak: { curStreak, maxStreak },
        sdMiss, bsMiss, rangeMiss, headMiss, tailMiss, colorMiss, wuxingMiss, animalMiss, zodiacMiss
      };
    });
  },

  /**
   * 渲染全维度分析
   */
  renderFullAnalysis: () => {
    const data = Business.calcFullAnalysis();
    if(!data) {
      ViewAnalysis.renderFullAnalysis(null);
      return;
    }

    // v2.7.0 性能优化：精选特码用 BusinessCommonData 快照缓存，
    //   - 之前：每次 renderFullAnalysis 都调 runFinalZodiacBacktest（49 号码 × 8 维评分）
    //   - 现在：先检查 'finalRecommend' 缓存命中；命中则直接复用，未命中再计算并缓存
    const cachedRecommend = BusinessCommonData.getOrComputeSnapshot('finalRecommend', data.historyData, data.analyzeLimit, function() {
      const _backtestResult = ZodiacPrediction.runFinalZodiacBacktest(data.historyData, 1, data.analyzeLimit);
      return (_backtestResult && _backtestResult.results && _backtestResult.results[0])
        ? _backtestResult.results[0]
        : null;
    });
    Business._cachedFinalRecommend = cachedRecommend;

    const rankKeys = ['singleDoubleRank', 'bigSmallRank', 'rangeRank', 'headRank', 'tailRank', 'colorRank', 'wuxingRank', 'animalRank', 'zodiacRank'];
    const rankDataObjs = [data.singleDouble, data.bigSmall, data.range, data.head, data.tail, data.color, data.wuxing, data.animal, data.zodiac];
    const rankMissMaps = [data.sdMiss, data.bsMiss, data.rangeMiss, data.headMiss, data.tailMiss, data.colorMiss, data.wuxingMiss, data.animalMiss, data.zodiacMiss];
    const rankHtmls = {};
    rankKeys.forEach(function(k, i) {
      rankHtmls[k] = ViewAnalysis.buildRankHtml(rankDataObjs[i], data.total, rankMissMaps[i]);
    });

    ViewAnalysis.renderFullAnalysis({
      hotSD: data.hotSD[0] + ' / ' + data.hotBS[0],
      hotZodiac: data.hotZod,
      hotHT: data.hotHead[0] + '头 / ' + data.hotTail[0] + '尾',
      hotCW: data.hotColor[0] + ' / ' + data.hotWx[0],
      hotMiss: '热:' + data.miss.hot + ' 温:' + data.miss.warm + ' 冷:' + data.miss.cold + ' | 最大遗漏:' + data.miss.maxMiss + '期',
      odd: data.singleDouble['单'], even: data.singleDouble['双'],
      big: data.bigSmall['大'], small: data.bigSmall['小'],
      r1: data.range['1-9'], r2: data.range['10-19'], r3: data.range['20-29'], r4: data.range['30-39'], r5: data.range['40-49'],
      h0: data.head[0], h1: data.head[1], h2: data.head[2], h3: data.head[3], h4: data.head[4],
      cRed: data.color['红'], cBlue: data.color['蓝'], cGreen: data.color['绿'],
      wJin: data.wuxing['金'], wMu: data.wuxing['木'], wShui: data.wuxing['水'], wHuo: data.wuxing['火'], wTu: data.wuxing['土'],
      aniHome: data.animal['家禽'], aniWild: data.animal['野兽'],
      _hotShape2: Business.getTopHot(Object.entries(data.singleDouble).concat(Object.entries(data.bigSmall))),
      _hotRange2: Business.getTopHot(Object.entries(data.range)),
      _hotHead2: Business.getTopHot(Object.entries(data.head)),
      _hotTail2: Business.getTopHot(Object.entries(data.tail)),
      _hotColor2: Business.getTopHot(Object.entries(data.color)),
      _hotWuxing2: Business.getTopHot(Object.entries(data.wuxing)),
      _hotAnimal: Business.getTopHot(Object.entries(data.animal)),
      _hotZodiac2: Utils.getTopN(data.zodiac, 5, function(i) { return i[0] + '(' + i[1] + ')'; }, ' '),
      hotNum: data.hotNum,
      missCur: data.miss.curMaxMiss, missAvg: data.miss.avgMiss, missMax: data.miss.maxMiss,
      missHot: data.miss.hot, missWarm: data.miss.warm, missCold: data.miss.cold,
      hotColdTip: '热:' + data.miss.hot + ' 温:' + data.miss.warm + ' 冷:' + data.miss.cold,
      streakCur: data.streak.curStreak, streakMax: data.streak.maxStreak,
      streakTip: '当前:' + data.streak.curStreak + '期 最长:' + data.streak.maxStreak + '期',
      tailArr: data.tail,
      rankHtmls: rankHtmls,
      zodiacMiss: data.zodiacMiss
    });
  },

  /**
   * 获取热门值
   * @param {Array} arr - 数组
   * @param {number} limit - 限制数量
   * @returns {string} 热门值字符串
   */
  getTopHot: (arr, limit = 2) => {
    return arr.sort((a, b) => b[1] - a[1]).slice(0, limit).map(i => i[0]).join(' / ');
  },

  /**
   * 计算生肖关联分析
   * v2.7.0 性能优化：基于 BusinessCommonData.getOrComputeSnapshot 实现按需缓存
   *   - 同一次刷新周期内只算一次，renderZodiacAnalysis 多次触发不重复扫描
   *   - 与 calcFullAnalysis 共享 specials 预计算（在 getOrComputeSnapshot 内部已做）
   * @returns {Object} 分析数据
   */
  calcZodiacAnalysis: () => {
    const state = StateManager._state;
    const { historyData, analyzeLimit } = state.analysis;
    if(!historyData.length || historyData.length < 2) return null;

    return BusinessCommonData.getOrComputeSnapshot('zodiac', historyData, analyzeLimit, function(slice, list) {
      const total = list.length;
      const avgExpect = total / 12;
      const latestExpect = historyData[0]?.expect || 0;

      const zodCount = {};
      const lastAppearIdx = {};
      CONFIG.ANALYSIS.ZODIAC_ALL.forEach(z => { zodCount[z] = 0; lastAppearIdx[z] = -1; });
      const tailZodMap = {};
      for(let t = 0; t <= 9; t++) tailZodMap[t] = {};
      // 2026-08-17 新增：尾数-生肖逐期命中明细（供 #tailZodiacGrid 回测弹窗使用）
      const tailZodHistory = [];
      const followMap = {};

      // v2.7.0：复用 getOrComputeSnapshot 预计算的 specials（避免 list.forEach 中重复调 getOne）
      for(let idx = 0; idx < list.length; idx++) {
        const s = BusinessCommonSpecials.getOne(list[idx]);
        if(CONFIG.ANALYSIS.ZODIAC_ALL.includes(s.zod)) {
          zodCount[s.zod]++;
          if(lastAppearIdx[s.zod] === -1) lastAppearIdx[s.zod] = idx;
        }
        if(CONFIG.ANALYSIS.ZODIAC_ALL.includes(s.zod)) {
          tailZodMap[s.tail][s.zod] = (tailZodMap[s.tail][s.zod] || 0) + 1;
          tailZodHistory.push({ expect: list[idx].expect, tail: s.tail, zod: s.zod });
        }
      }

      for(let i = 1; i < list.length; i++) {
        const preZod = BusinessCommonSpecials.getOne(list[i-1]).zod;
        const curZod = BusinessCommonSpecials.getOne(list[i]).zod;
        if(CONFIG.ANALYSIS.ZODIAC_ALL.includes(preZod) && CONFIG.ANALYSIS.ZODIAC_ALL.includes(curZod)) {
          if(!followMap[preZod]) followMap[preZod] = {};
          followMap[preZod][curZod] = (followMap[preZod][curZod] || 0) + 1;
        }
      }

      const zodMiss = {};
      const zodAvgMiss = {};
      CONFIG.ANALYSIS.ZODIAC_ALL.forEach(z => {
        zodMiss[z] = Utils.calcMiss(lastAppearIdx[z], total, latestExpect, list);
        zodAvgMiss[z] = zodCount[z] > 0 ? (total / zodCount[z]).toFixed(1) : total;
      });

      const topZod = Object.entries(zodCount).sort((a, b) => b[1] - a[1]);
      const topTail = Array.from({ length: 10 }, (_, t) => ({
        t, sum: Object.values(tailZodMap[t]).reduce((a, b) => a + b, 0)
      })).sort((a, b) => b.sum - a.sum);

      return { list, total, avgExpect, zodCount, zodMiss, zodAvgMiss, tailZodMap, tailZodHistory, followMap, topZod, topTail };
    });
  },

  /**
   * 渲染生肖关联分析
   */
  renderZodiacAnalysis: () => {
    const data = Business.calcZodiacAnalysis();

    if(!data) {
      ViewAnalysis.renderZodiacAnalysis(null);
      return;
    }

    const combo1 = '1. 首选：尾' + (data.topTail[0]?.t ?? '-') + ' + ' + (data.topZod[0]?.[0] ?? '-') + '（出现' + (data.topZod[0]?.[1] ?? 0) + '次）';
    const combo2 = '2. 次选：尾' + (data.topTail[1]?.t ?? '-') + ' + ' + (data.topZod[1]?.[0] ?? '-') + '（出现' + (data.topZod[1]?.[1] ?? 0) + '次）';
    const combo3 = '3. 备选：尾' + (data.topTail[2]?.t ?? '-') + ' + ' + (data.topZod[2]?.[0] ?? '-') + '（出现' + (data.topZod[2]?.[1] ?? 0) + '次）';

    // 2026-08-17 变更：#tailZodiacGrid 卡片按"次数从大到小"排列，0次垫底
    let tailZodiacHtml = '';
    const tailZodiacItems = [];
    for(let t = 0; t <= 9; t++) {
      const arr = Object.entries(data.tailZodMap[t]).sort((a, b) => b[1] - a[1]);
      const topZ = arr.length ? arr[0][0] : '-';
      const cnt = arr.length ? arr[0][1] : 0;
      tailZodiacItems.push({ t, topZ, cnt });
    }
    tailZodiacItems.sort((a, b) => {
      if (a.cnt === 0 && b.cnt === 0) return a.t - b.t;
      if (a.cnt === 0) return 1;
      if (b.cnt === 0) return -1;
      if (b.cnt !== a.cnt) return b.cnt - a.cnt;
      return a.t - b.t;
    });
    tailZodiacItems.forEach(item => {
      // 2026-08-17 变更：仅 #tailZodiacGrid / #zodiacTotalGrid 改二档：有次数=蓝，无次数=红
      const cls = item.cnt > 0 ? 'has' : 'none';
      tailZodiacHtml += '<div class="data-item-z ' + cls + '">尾' + item.t + '<br>' + item.topZ + '<br>' + item.cnt + '次</div>';
    });

    let followTableHtml = '<tr><th>上期生肖</th><th>首选(次数)</th><th>次选(次数)</th><th>排除生肖</th></tr>';
    const followKeys = Object.keys(data.followMap).slice(0, 4);
    followKeys.forEach(k => {
      const arr = Object.entries(data.followMap[k]).sort((a, b) => b[1] - a[1]);
      const first = arr[0] ? arr[0][0] + '(' + arr[0][1] + ')' : '-';
      const second = arr[1] ? arr[1][0] + '(' + arr[1][1] + ')' : '-';
      const exclude = CONFIG.ANALYSIS.ZODIAC_ALL.filter(z => !arr.some(x => x[0] === z)).slice(0, 2).join('、');
      followTableHtml += '<tr><td>' + k + '</td><td>' + first + '</td><td>' + second + '</td><td>' + (exclude || '-') + '</td></tr>';
    });

    // 2026-08-17 变更：#zodiacTotalGrid 卡片按"次数从大到小"排列，0次垫底
    let zodiacTotalHtml = '';
    const zodiacTotalItems = [];
    CONFIG.ANALYSIS.ZODIAC_ALL.forEach(z => {
      zodiacTotalItems.push({ z, cnt: data.zodCount[z], miss: data.zodMiss[z] });
    });
    zodiacTotalItems.sort((a, b) => {
      if (a.cnt === 0 && b.cnt === 0) return 0;
      if (a.cnt === 0) return 1;
      if (b.cnt === 0) return -1;
      if (b.cnt !== a.cnt) return b.cnt - a.cnt;
      return 0;
    });
    zodiacTotalItems.forEach(item => {
      const rate = ((item.cnt / data.total) * 100).toFixed(0) + '%';
      // 2026-08-17 变更：仅 #tailZodiacGrid / #zodiacTotalGrid 改二档：有次数=蓝，无次数=红
      const cls = item.cnt > 0 ? 'has' : 'none';
      zodiacTotalHtml += '<div class="data-item-z ' + cls + '">' + item.z + '<br>' + item.cnt + '次/' + rate + '<br>遗' + item.miss + '</div>';
    });

    let zodiacMissHtml = '';
    const missSort = Object.entries(data.zodMiss).sort((a, b) => b[1] - a[1]).slice(0, 3);
    missSort.forEach(function(entry) {
      const z = entry[0], m = entry[1];
      const avgMiss = data.zodAvgMiss[z];
      const tag = m > avgMiss ? '超平均' : '';
      zodiacMissHtml += '<div class="data-item-z cold">' + z + '<br>遗' + m + '期<br>' + tag + '</div>';
    });

    ViewAnalysis.renderZodiacAnalysis({
      combo1, combo2, combo3,
      tailZodiacHtml, followTableHtml, zodiacTotalHtml, zodiacMissHtml,
      finalNums: Business.renderZodiacFinalNums(data),
      tailBacktestHtml: Business.buildTailBacktest(data)
    });
  },

  /**
   * 2026-08-17 新增：构建 #tailZodiacGrid 回测弹窗 HTML（逐期追踪）
   * 每期一行：期号 + 当期号码 + 6+1 生肖 + 核对是否命中"尾N+生肖"目标组合
   * @param {Object} data - calcZodiacAnalysis 返回值（含 list / tailZodMap）
   * @returns {string} 回测弹窗 HTML
   */
  buildTailBacktest: (data) => {
    if(!data || !data.list || !data.tailZodMap) return '';

    // 逐期渲染：每期展示"带次数的尾数集合" + 当期实际特码号码，判定当期尾数是否在集合内
    // 2026-08-17 变更：仅回测"带次数的尾数"（历史命中表非空的尾数）对应的期

    // 预先计算"带次数的尾数集合"（按 0-9 升序）
    const activeTails = [];
    for(let t = 0; t <= 9; t++) {
      const map = data.tailZodMap[t] || {};
      const totalCnt = Object.values(map).reduce((a, b) => a + b, 0);
      if(totalCnt > 0) activeTails.push(t);
    }
    const activeTailsStr = activeTails.join(' ');

    let html = '';
    data.list.forEach(item => {
      const s = BusinessCommonSpecials.getOne(item);
      if(!s) return;
      const expect = item.expect;
      const tail = s.tail;
      // 2026-08-17 变更：显示当期实际特码号码（而非尾数）
      const teNum = s.te !== undefined ? Utils.formatNum(Number(s.te)) : '?';

      // 仅展示"带次数的尾数"对应的期（即历史中该尾数有命中记录）
      const tailMap = data.tailZodMap[tail] || {};
      const tailTotalCnt = Object.values(tailMap).reduce((a, b) => a + b, 0);
      if(tailTotalCnt === 0) return;

      // 判定：当期尾数是否在"带次数的尾数集合"内
      const isHit = activeTails.indexOf(tail) >= 0;

      const hitCls = isHit ? 'tail-backtest-hit-ok' : 'tail-backtest-hit-no';
      const hitText = isHit ? '命中' : '未中';
      const targetText = activeTailsStr + '｜特码 ' + teNum;

      html += '<div class="tail-backtest-period-row ' + hitCls + '">';
      html += '<span class="tail-backtest-period-label">' + (/^\d{1,12}$/.test(String(expect || '')) ? String(expect) : '--') + '期</span>';
      html += '<span class="tail-backtest-period-target">' + targetText + '</span>';
      html += '<span class="tail-backtest-period-flag">' + hitText + '</span>';
      html += '</div>';
    });

    if(!html) {
      html = '<div class="tail-backtest-empty">暂无数据</div>';
    }
    return html;
  },

  /**
   * 精选特码 8 维加权打分核心（v3.0 优化，供实时推荐 + 回测共用）
   * 算法说明：基于近期窗口特码的头/尾/波色/五行统计热度，再结合
   *          "上期开出生肖→下期常跟生肖"的跟随规律，以及
   *          邻号关联、特码惯性、冷热反弹三个新维度，对 1-49
   *          每个号码进行加权打分，按分数降序推荐。
   *
   * v3.0 优化（2026-07-26）：
   *   - 频次比例加权：热头/热尾/波色/五行从二元评分改为比例加权，热门项获得更高分
   *   - 新增邻号维度(W=1.0)：上期特码 ±1 邻号关联
   *   - 新增惯性维度(W=0.5)：上期特码本身连续出现概率
   *   - 新增冷热维度(W=1.0)：遗漏超过平均值的号码反弹潜力
   *   - 权重重新分配：FOLLOW 3→2.5, HEAD 2→1.5, TAIL 2→1.5, COLOR 1.5→1.0, WUXING 1.5→1.0
   * @param {Array} list - 历史数据（[0] 最新，[1] 次新，…）
   * @param {number} targetCount - 推荐数量
   * @param {Array} followZodiacs - 跟随生肖（外部传入，回测可动态计算）
   * @returns {Object} { numbers: number[], candidateNums: [{num, score}] }
   */
  _calcFinalZodiacRecommend: (list, targetCount, followZodiacs, windowSize) => {
    if(!list || list.length === 0) return { numbers: [], candidateNums: [] };

    // ========== 1. 号码→生肖 映射（修复 #2：原版只用 list[0] 一期，缺失号码全靠固定公式
    //    (num-1)%12 兜底，导致 42/49 个号码生肖值相同→评分聚集→退化为按号码大小排序。
    //    现改为：在 RECENT_N 期窗口内对每个号码投票，取出现最频繁的生肖作为该号码生肖映射）==========
    const RECENT_N = windowSize || 12;
    const recentListForMap = list.slice(0, Math.min(RECENT_N, list.length));
    const numZodiacVotes = {}; // { num: { zodiac: count } }
    recentListForMap.forEach(item => {
      const codeArr = (item.openCode || '').split(',');
      const zodArr = Utils.parseZodiacArr(item);
      codeArr.forEach((num, idx) => {
        const numVal = Number(num);
        const zodVal = zodArr[idx];
        if(numVal && zodVal) {
          if(!numZodiacVotes[numVal]) numZodiacVotes[numVal] = {};
          numZodiacVotes[numVal][zodVal] = (numZodiacVotes[numVal][zodVal] || 0) + 1;
        }
      });
    });
    // 取每个号码得票最高的生肖
    const numZodiacMap = new Map();
    Object.keys(numZodiacVotes).forEach(numStr => {
      const num = Number(numStr);
      const votes = numZodiacVotes[num];
      const bestZod = Object.entries(votes)
        .sort((a, b) => b[1] - a[1])[0][0];
      numZodiacMap.set(num, bestZod);
    });

    // ========== 2. 1-49 号码 → 波色 / 五行 反查表 ==========
    const numColorMap = {};
    const numWuxingMap = {};
    for(let n = 1; n <= 49; n++) {
      numColorMap[n] = Utils.getColorName(n);
      numWuxingMap[n] = Utils.getWuxing(n);
    }

    // ========== 3. 近期N期 头/尾/波色/五行 频次统计 ==========
    // 2026-07-14 优化：窗口期数可调，默认 12 期。改为 24 期可观察更长趋势。
    const recentList = list.slice(0, Math.min(RECENT_N, list.length));
    const headCount = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
    const tailCount = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
    const colorCount = { '红': 0, '蓝': 0, '绿': 0 };
    const wuxingCount = { '金': 0, '木': 0, '水': 0, '火': 0, '土': 0 };
    recentList.forEach(item => {
      const s = BusinessCommonSpecials.getOne(item);
      // 修复 #3：边界保护 - 特码为 0 或空时跳过，防止 NaN/Undefined 污染统计
      if(!s || !s.te || s.te < 1) return;
      headCount[s.head] = (headCount[s.head] || 0) + 1;
      tailCount[s.tail] = (tailCount[s.tail] || 0) + 1;
      // 修复 #3：颜色/五行仅统计合法值，避免无意义 key 污染 topN 结果
      if(['红','蓝','绿'].includes(s.colorName)) {
        colorCount[s.colorName] = (colorCount[s.colorName] || 0) + 1;
      }
      if(['金','木','水','火','土'].includes(s.wuxing)) {
        wuxingCount[s.wuxing] = (wuxingCount[s.wuxing] || 0) + 1;
      }
    });

    // ========== 4. 提取热头/热尾/热色/热五行 TOP ==========
    // v2.6.9 清理：topHeads/topTails/topColors/topWuxing 暂未使用，移除避免 ESLint 警告
    // 修复 #8：topFollowZodiacs 长度兜底去重，限制最多 3 个合法生肖，防止外部传入错误数据导致权重过度放大
    const zodiacAll = (CONFIG && CONFIG.ANALYSIS && CONFIG.ANALYSIS.ZODIAC_ALL) || [];
    const topFollowZodiacs = Array.isArray(followZodiacs)
      ? Array.from(new Set(followZodiacs.filter(z => zodiacAll.includes(z)))).slice(0, 3)
      : [];

    // ========== 4.5 频次总和（用于比例加权）==========
    const headTotal = Object.values(headCount).reduce((a, b) => a + b, 0) || 1;
    const tailTotal = Object.values(tailCount).reduce((a, b) => a + b, 0) || 1;
    const colorTotal = Object.values(colorCount).reduce((a, b) => a + b, 0) || 1;
    const wuxingTotal = Object.values(wuxingCount).reduce((a, b) => a + b, 0) || 1;

    // ========== 4.6 号码遗漏统计（用于冷热加权）==========
    const numMissCount = {}; // { num: 遗漏期数 }
    for (let n = 1; n <= 49; n++) {
      numMissCount[n] = recentList.length; // 默认全遗漏
    }
    for (let ri = 0; ri < recentList.length; ri++) {
      const s = BusinessCommonSpecials.getOne(recentList[ri]);
      if (s && s.te >= 1 && s.te <= 49) {
        if (numMissCount[s.te] === recentList.length) {
          numMissCount[s.te] = ri; // 距离最近一期的期数（0=最新一期，越大越久远）
        }
      }
    }
    // 计算平均遗漏
    let missTotal = 0;
    for (let mn = 1; mn <= 49; mn++) { missTotal += numMissCount[mn]; }
    const avgMiss = missTotal / 49;

    // ========== 4.7 邻号 & 惯性计算 ==========
    // 上期特码（list[0] 的特码）
    const lastSpecial = BusinessCommonSpecials.getOne(list[0]);
    const lastTe = lastSpecial && lastSpecial.te ? lastSpecial.te : 0;
    // 邻号集合：±1（边界裁剪）
    const neighborSet = new Set();
    if (lastTe >= 1 && lastTe <= 49) {
      if (lastTe > 1) neighborSet.add(lastTe - 1);
      if (lastTe < 49) neighborSet.add(lastTe + 1);
    }

    // ========== 5. 1-49 号码 8 维加权打分 ==========
    // v3.0 权重设计（满分 10）：
    //   跟随生肖 2.5 —— 最强信号（"上期开X→下期常跟Y"）
    //   头数 1.5     —— 位置信号（比例加权）
    //   尾数 1.5     —— 位置信号（比例加权）
    //   波色 1.0     —— 属性信号（比例加权）
    //   五行 1.0     —— 属性信号（比例加权）
    //   邻号 1.0     —— 上期特码 ±1 邻号关联
    //   惯性 0.5     —— 上期特码本身连续出现
    //   冷热 1.0     —— 遗漏超过平均值的号码反弹潜力
    const W_FOLLOW = 2.5, W_HEAD = 1.5, W_TAIL = 1.5, W_COLOR = 1.0, W_WUXING = 1.0;
    const W_NEIGHBOR = 1.0, W_INERTIA = 0.5, W_MISS = 1.0;
    // 比例放大因子：让热门项获得 0.5~3.0 倍的得分区间
    const RATIO_BOOST = 3;

    const candidateNums = [];
    for(let num = 1; num <= 49; num++) {
      // 优先使用窗口投票结果，兜底用公式计算（确保所有49个号码都能参与评分）
      const zod = numZodiacMap.get(num) || (ZodiacPrediction && ZodiacPrediction.ZODIAC_ORDER ? ZodiacPrediction.ZODIAC_ORDER[(num - 1) % 12] : '');
      const head = (typeof num === 'number' && num >= 1 && num <= 49) ? Math.floor(num / 10) : -1;
      const tail = (typeof num === 'number' && num >= 1 && num <= 49) ? num % 10 : -1;
      const color = numColorMap[num];
      const wx = numWuxingMap[num];

      let score = 0;
      let dimFollow = 0, dimHead = 0, dimTail = 0, dimColor = 0, dimWuxing = 0;
      let dimNeighbor = 0, dimInertia = 0, dimMiss = 0;

      // 跟随生肖（TOP3 内按比例加权）
      if(zod && topFollowZodiacs.includes(zod)) {
        const idx = topFollowZodiacs.indexOf(zod);
        dimFollow = W_FOLLOW * (1.0 - idx * 0.15); // No.1=2.5, No.2=2.13, No.3=1.75
        score += dimFollow;
      }

      // 头数（比例加权，所有头数都有分）
      if(head >= 0 && headTotal > 0) {
        dimHead = W_HEAD * (headCount[head] / headTotal) * RATIO_BOOST;
        score += dimHead;
      }

      // 尾数（比例加权，所有尾数都有分）
      if(tail >= 0 && tailTotal > 0) {
        dimTail = W_TAIL * (tailCount[tail] / tailTotal) * RATIO_BOOST;
        score += dimTail;
      }

      // 波色（比例加权）
      if(color && colorTotal > 0 && colorCount[color] !== undefined) {
        dimColor = W_COLOR * (colorCount[color] / colorTotal) * RATIO_BOOST;
        score += dimColor;
      }

      // 五行（比例加权）
      if(wx && wuxingTotal > 0 && wuxingCount[wx] !== undefined) {
        dimWuxing = W_WUXING * (wuxingCount[wx] / wuxingTotal) * RATIO_BOOST;
        score += dimWuxing;
      }

      // 邻号维度（v3.0 新增）
      if(neighborSet.has(num)) {
        dimNeighbor = W_NEIGHBOR;
        score += dimNeighbor;
      }

      // 惯性维度（v3.0 新增）：上期特码本身
      if(num === lastTe) {
        dimInertia = W_INERTIA;
        score += dimInertia;
      }

      // 冷热维度（v3.0 新增）：遗漏超过平均值的号码反弹潜力
      if(numMissCount[num] > avgMiss) {
        const missRatio = numMissCount[num] / Math.max(avgMiss, 1);
        dimMiss = W_MISS * Math.min(missRatio, 2.0); // 上限 2 倍
        score += dimMiss;
      }

      candidateNums.push({
        num, score,
        dims: { follow: dimFollow, head: dimHead, tail: dimTail, color: dimColor, wuxing: dimWuxing, neighbor: dimNeighbor, inertia: dimInertia, miss: dimMiss }
      });
    }

    // ========== 6. 排序 + 选取 + 补位 ==========
    const primary = candidateNums.filter(c => c.score > 0)
      .sort((a, b) => b.score - a.score || a.num - b.num);
    const fallback = candidateNums.filter(c => c.score === 0)
      .sort((a, b) => a.num - b.num);

    const numbers = primary.slice(0, targetCount).map(c => c.num);

    if(numbers.length < targetCount) {
      const fillNums = fallback.map(c => c.num)
        .filter(n => !numbers.includes(n))
        .slice(0, targetCount - numbers.length);
      numbers.push(...fillNums);
    }

    if(numbers.length < targetCount) {
      const historyFill = [...new Set(list.map(item => BusinessCommonSpecials.getOne(item).te))]
        .filter(num => !numbers.includes(num))
        .slice(0, targetCount - numbers.length);
      numbers.push(...historyFill);
    }

    // 返回完整候选列表（包含分数）用于排序展示
    return { numbers, candidateNums };
  },

  /**
   * 渲染生肖精选号码（v2 5维加权算法 - 实时推荐）
   * @param {Object} data - 分析数据（由 calcZodiacAnalysis 提供）
   * @returns {string} 推荐号码字符串
   */
  renderZodiacFinalNums: (data) => {
    // v3.1.0 优化：直接复用 renderFullAnalysis 预计算的回测结果（offset=0）
    //   - 避免重复调用 _calcFinalZodiacRecommend（节省约 30% 计算量）
    //   - 保证"精选特码"展示与"点击弹窗→下期预测"100% 一致
    const cached = Business._cachedFinalRecommend;
    if (cached && cached.recommendedNums && cached.recommendedNums.length) {
      const displayNums = cached.recommendedNums.map(function(item) {
        return typeof item === 'object' ? item.num : item;
      });
      const finalFormatNums = displayNums.map(num => CommonString.formatNum(num));
      return '✅ 精选特码：' + (finalFormatNums.join(' ') || '无');
    }

    // 兜底：缓存缺失时（如独立调用），回退到独立计算（保证功能可用）
    const latestItem = data.list && data.list[0];
    let topFollowZodiacs = [];
    if(latestItem) {
      const zodArr = Utils.parseZodiacArr(latestItem);
      const latestZodiac = zodArr[6] || '';
      if(latestZodiac && data.followMap && data.followMap[latestZodiac]) {
        topFollowZodiacs = Object.entries(data.followMap[latestZodiac])
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(e => e[0]);
      }
    }

    const result = Business._calcFinalZodiacRecommend(data.list, 36, topFollowZodiacs, 24);
    const scoredNums = (result.numbers || []).map(num => {
      const candidate = (result.candidateNums || []).find(c => c.num === num);
      return { num, score: candidate ? candidate.score : 0 };
    }).sort((a, b) => b.score - a.score || a.num - b.num);

    const displayItems = scoredNums.slice(5);
    const finalFormatNums = displayItems.map(item => CommonString.formatNum(item.num));
    return '✅ 精选特码：' + (finalFormatNums.join(' ') || '无');
  },

  /**
   * 同步全维度分析
   * @param {Object} [domValues] - 可选：从事件层传入的DOM值对象（符合分层规范）
   */
  syncAnalyze: (domValues) => {
    // v2.0.8 修复：业务层禁止 DOM 操作，强制要求事件层传入 domValues
    // 若未传则使用默认值（兜底行为兼容）
    const custom = (domValues && domValues.custom) || '';
    const selectVal = (domValues && domValues.selectVal) || '12';
    const historyData = BusinessCommonData.getHistoryData(StateManager._state);

    let newLimit;
    if(custom && !isNaN(custom) && custom > 0) {
      newLimit = Number(custom);
    } else if(selectVal === 'all') {
      const currentYear = new Date().getFullYear();
      const yearData = historyData.filter(item => {
        const expect = item.expect || '';
        return String(expect).startsWith(String(currentYear));
      });
      newLimit = yearData.length;
    } else {
      newLimit = Number(selectVal);
    }

    const newAnalysis = { ...StateManager._state.analysis, analyzeLimit: newLimit };
    // v2.7.0 性能优化：analyzeLimit 变化时只让 'full' 缓存失效（避免影响 zodiac）
    BusinessCommonData.invalidateAnalysisCacheByKey('full');
    StateManager.setState({ analysis: newAnalysis }, false);

    ViewAnalysis.syncSelectors({ zodiacAnalyzeSelect: selectVal, zodiacCustomNum: custom });

    Business.renderFullAnalysis();
    Business.renderZodiacAnalysis();
  },

  /**
   * 同步生肖关联分析
   * @param {Object} [domValues] - 可选：从事件层传入的DOM值对象（符合分层规范）
   */
  syncZodiacAnalyze: (domValues) => {
    // v2.0.8 修复：业务层禁止 DOM 操作，强制要求事件层传入 domValues
    const customPeriod = (domValues && domValues.customPeriod) || '';
    const selectPeriodVal = (domValues && domValues.selectPeriodVal) || '36';
    const historyData = BusinessCommonData.getHistoryData(StateManager._state);

    let newLimit;
    if(customPeriod && !isNaN(customPeriod) && customPeriod > 0) {
      newLimit = Number(customPeriod);
    } else if(selectPeriodVal === 'all') {
      const currentYear = new Date().getFullYear();
      const yearData = historyData.filter(item => {
        const expect = item.expect || '';
        return String(expect).startsWith(String(currentYear));
      });
      newLimit = yearData.length;
    } else {
      newLimit = Number(selectPeriodVal);
    }

    const newAnalysis = { ...StateManager._state.analysis, analyzeLimit: newLimit };
    // v2.7.0 性能优化：analyzeLimit 变化时让 'full' 和 'zodiac' 缓存都失效
    BusinessCommonData.invalidateAnalysisCacheByKey('full');
    BusinessCommonData.invalidateAnalysisCacheByKey('zodiac');
    StateManager.setState({ analysis: newAnalysis }, false);

    ViewAnalysis.syncSelectors({
      analyzeSelect: selectPeriodVal,
      customNum: customPeriod
    });

    Business.renderFullAnalysis();
    Business.renderZodiacAnalysis();
  },

  /**
   * 切换详情显示
   * @param {string} targetId - 目标元素ID
   */
  toggleDetail: (targetId) => {
    ViewAnalysis.toggleDetail(targetId);
  },

  /**
   * 切换分析标签页
   * @param {string} tab - 标签名
   */
  switchAnalysisTab: (tab) => {
    ViewAnalysis.switchTabUI(tab);
    const newAnalysis = { ...StateManager._state.analysis, currentTab: tab };
    StateManager.setState({ analysis: newAnalysis }, false);
    // 记录『广播』页面当前子 tab（用于再次进入『广播』时恢复）
    Storage.saveLastTab('analysis', tab);
  },

  /**
   * 加载更多历史
   */
  loadMoreHistory: () => {
    const state = StateManager._state;
    const newShowCount = state.analysis.showCount + 30;
    const newAnalysis = { ...state.analysis, showCount: newShowCount };
    StateManager.setState({ analysis: newAnalysis }, false);
    Business.renderHistory();
    ViewAnalysis.updateLoadMoreBtn(newShowCount < BusinessCommonData.getHistoryData(StateManager._state).length);
  },

  /**
   * 开始倒计时（使用统一定时器管理器）
   * v2.0.9 优化：只在秒数变化时调用 updateCountdown（避免每秒固定 DOM 写入）
   *   原版每秒都调用一次 updateCountdown，在低端机上与滚动争抢主线程
   *   优化后：定时器仍每秒触发，但内部对比上次字符串，相同则跳过 DOM 更新
   *   配合新增的 _lastCountdownText 缓存
   */
  startCountdown: () => {
    const state = StateManager._state;
    if(state.analysis.countdownTimer) {
      clearInterval(state.analysis.countdownTimer);
      CommonCache.TimerManager.clearInterval('countdown');
    }

    const timer = CommonCache.TimerManager.setInterval('countdown', () => {
      const now = new Date();
      // 2026-12-12：开奖时刻改由 live2 接口提供，接口不可用时回退硬编码 21:32:32
      const target = Business.getNextDrawTime(now);
      if(!target) return;
      const diff = target - now;
      const h = String(Math.floor(diff / 3600000)).padStart(2, '0');
      const m = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
      const s = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
      const text = h + ':' + m + ':' + s;
      // v2.0.9：仅在文本变化时调用 DOM 更新，省掉 59/60 次重复写入
      if(text !== Business._lastCountdownText) {
        Business._lastCountdownText = text;
        ViewAnalysis.updateCountdown(text);
      }
    }, 1000);

    const newAnalysis = { ...state.analysis, countdownTimer: timer };
    StateManager.setState({ analysis: newAnalysis }, false);
  },

  /**
   * 获取下一次开奖时刻
   * 优先使用 live2 接口返回的真实开奖时刻，接口不可用时回退硬编码 21:32:32
   * @param {Date} [now] - 当前时间（便于测试注入）
   * @returns {Date|null} 下一次开奖时刻
   */
  getNextDrawTime: (now) => {
    const base = now || new Date();
    const tod = Business.getDrawTimeOfDay();
    if(tod) {
      const target = BusinessCommonData.getNextDrawTime(tod, base);
      if(target) return target;
    }
    // 回退：接口不可用时保持原有硬编码行为
    const fallback = new Date(base);
    fallback.setHours(21, 32, 32, 0);
    if(base > fallback) fallback.setDate(fallback.getDate() + 1);
    return fallback;
  },

  /**
   * 获取当前生效的开奖时刻（时分秒）
   * @returns {{hour:number,minute:number,second:number}|null}
   */
  getDrawTimeOfDay: () => {
    const state = StateManager._state;
    return (state && state.analysis && state.analysis.drawTimeOfDay) || null;
  },

  /**
   * 拉取真实开奖时刻并写入 state（2026-12-12 新增）
   * 主备域名自动切换；失败时保留原有硬编码行为，不影响功能
   * @returns {Promise<boolean>} 是否成功获取
   */
  syncDrawTime: async () => {
    try {
      const res = await BusinessCommonData.fetchLiveLatest();
      if(!res.ok || !res.item) {
        console.warn('[Business.syncDrawTime] 获取开奖时刻失败，回退默认时刻:', res.error);
        return false;
      }
      const tod = BusinessCommonData.parseOpenTimeOfDay(res.item.openTime);
      if(!tod) {
        console.warn('[Business.syncDrawTime] openTime 解析失败:', res.item.openTime);
        return false;
      }
      const state = StateManager._state;
      const newAnalysis = {
        ...state.analysis,
        drawTimeOfDay: tod,
        drawTimeFetchedAt: Date.now()
      };
      StateManager.setState({ analysis: newAnalysis }, false);
      // 倒计时目标时刻可能变化，重启以立即生效
      Business.startCountdown();
      return true;
    } catch(e) {
      console.warn('[Business.syncDrawTime] 异常:', e);
      return false;
    }
  },

  /**
   * 检查是否在开奖时间
   * 2026-12-12：优先按 live2 接口的真实开奖时刻判断，接口不可用时回退硬编码 21:32-21:40
   * @returns {boolean} 是否在开奖时间
   */
  isInDrawTime: () => {
    const now = new Date();
    const tod = Business.getDrawTimeOfDay();
    if(tod) {
      // 开奖时刻 ±8 分钟视为开奖时段（与原有 21:32-21:40 窗口接近）
      return BusinessCommonData.isInDrawWindow(tod, 8, now);
    }
    const h = now.getHours();
    const m = now.getMinutes();
    return h === 21 && m >= 32 && m <= 40;
  },

  /**
   * 开始自动刷新（使用统一定时器管理器）
   */
  startAutoRefresh: () => {
    const state = StateManager._state;
    if(state.analysis.autoRefreshTimer) {
      clearInterval(state.analysis.autoRefreshTimer);
      CommonCache.TimerManager.clearInterval('autoRefresh');
    }

    const newTimer = CommonCache.TimerManager.setInterval('autoRefresh', () => {
      if(Business.isInDrawTime()) {
        Business.refreshHistory();
      } else {
        CommonCache.TimerManager.clearInterval('autoRefresh');
        const newAnalysis = {
          ...StateManager._state.analysis,
          autoRefreshTimer: null
        };
        StateManager.setState({ analysis: newAnalysis }, false);
      }
    }, 20000);

    const newAnalysis = {
      ...state.analysis,
      autoRefreshTimer: newTimer
    };
    StateManager.setState({ analysis: newAnalysis }, false);
  },

  /**
   * 检查开奖时间循环（使用统一定时器管理器）
   */
  checkDrawTimeLoop: () => {
    const state = StateManager._state;
    if(state.analysis.drawTimeLoopTimer) {
      clearInterval(state.analysis.drawTimeLoopTimer);
      CommonCache.TimerManager.clearInterval('drawTimeLoop');
    }

    const timer = CommonCache.TimerManager.setInterval('drawTimeLoop', () => {
      if(Business.isInDrawTime() && !StateManager._state.analysis.autoRefreshTimer) {
        Business.startAutoRefresh();
      }
    }, 60000);

    const newAnalysis = { ...state.analysis, drawTimeLoopTimer: timer };
    StateManager.setState({ analysis: newAnalysis }, false);
  },

  /**
   * 滚动到指定模块
   * @param {string} targetId - 模块ID
   */
  scrollToModule: (targetId) => {
    ViewFilter.scrollToModule(targetId);
    Business.toggleQuickNav(false);
  },

  /** @param {boolean|null} [isOpen] - true 展开，false 收起，null 反转 */
  toggleQuickNav: (isOpen = null) => BusinessQuickNav.toggle(isOpen),

  /** @returns {boolean} 快捷导航栏是否展开 */
  isQuickNavExpanded: () => BusinessQuickNav.isExpanded(),

  /**
   * 返回顶部
   */
  backToTop: () => {
    ViewFilter.backToTop();
  },

  /**
   * 滚动事件处理（已节流优化）
   */
  handleScroll: CommonCache.throttle(() => {
    const scrollTop = ViewFilter.getScrollTop();
    // v2.0.9 修复：统一使用 TimerManager 管理定时器，避免内存泄漏
    CommonCache.TimerManager.clearTimeout('backTopHide');

    if(scrollTop > CONFIG.BACK_TOP_THRESHOLD){
      ViewFilter.toggleBackTopBtn(true);
      CommonCache.TimerManager.setTimeout('backTopHide', () => {
        ViewFilter.toggleBackTopBtn(false);
      }, CONFIG.SCROLL_HIDE_DELAY);
    } else {
      ViewFilter.toggleBackTopBtn(false);
    }
  }, CONFIG.SCROLL_THROTTLE_DELAY),

  /**
   * 页面卸载清理，避免内存泄漏（使用统一定时器管理器）
   */
  handlePageUnload: () => {
    StateManager.clearAllTimers();
    CommonCache.TimerManager.clearAll(); // 清理所有通过TimerManager管理的定时器
    ViewFilter.cleanupPageEvents(Business.handleScroll, Business.handlePageUnload);
  },
});
