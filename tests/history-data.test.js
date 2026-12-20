/**
 * 历史数据清洗/合并/刷新回归测试（node:test，零依赖）
 * 运行：npm test
 * 覆盖 2026-12-20 止血批：白名单清洗防注入、跨年合并防丢、错误不覆盖缓存。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

// ---- 加载 business-analysis-page.js 所需的全局桩 ----
global.CONFIG = {
  API: { HISTORY: 'https://example.invalid/y/' },
  ANALYSIS: {
    ZODIAC_ALL: ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'],
    ZODIAC_TRAD_TO_SIMP: { '龍': '龙', '馬': '马', '雞': '鸡', '豬': '猪' }
  },
  COLOR_NAME_TO_EN: { '红': 'red', '蓝': 'blue', '绿': 'green' }
};
global.Utils = { getColorName: () => '红', getWuxing: () => '金' };
global.CommonCache = { throttle: (f) => f, debounce: (f) => f };

let cacheData = [];
let savedCache = null;
let fetchImpl = null;
global.Storage = {
  getHistoryCache: () => ({ data: cacheData, timestamp: 1 }),
  saveHistoryCache: (d) => { savedCache = d; cacheData = d; },
  shouldRefetchHistory: () => true,
  getHistoryFetchMeta: () => null,
  saveHistoryFetchMeta: () => true
};
global.StateManager = {
  _state: { analysis: { historyData: [], showCount: 20 } },
  setState: (p) => { global.StateManager._state.analysis = p.analysis; }
};
global.BusinessCommonData = {
  getHistoryData: (s) => s.analysis.historyData,
  invalidateAnalysisCache: () => {}
};
global.ViewAnalysis = { showHistoryLoading: () => {}, showHistoryError: () => {}, updateLoadMoreBtn: () => {} };
global.Toast = { show: () => {} };
global.fetch = (...a) => fetchImpl(...a);
global.Business = {
  getColor: () => 'red',
  renderZodiacPrediction: () => {}, initZodiacBacktest: () => {}, initGiongTab: () => {},
  renderLatest: () => {}, renderHistory: () => {}, renderFullAnalysis: () => {}, renderZodiacAnalysis: () => {}
};
eval(fs.readFileSync(path.join(root, 'business/main/business-analysis-page.js'), 'utf8'));
const Biz = global.Business;
const sanitize = Biz._sanitizeHistoryItem;

test('合法数据被规范化：波色重推导、繁转简、多余字段丢弃', () => {
  assert.deepStrictEqual(
    sanitize({
      expect: '2026350', openCode: '1,2,3,4,5,6,49',
      wave: 'blue,blue,blue,blue,blue,blue,blue',
      zodiac: '龍,馬,雞,豬,鼠,牛,虎', openTime: '2026-12-20 21:32:32', evil: '<script>'
    }),
    {
      expect: '2026350', openCode: '01,02,03,04,05,06,49',
      wave: 'red,red,red,red,red,red,red', zodiac: '龙,马,鸡,猪,鼠,牛,虎',
      openTime: '2026-12-20 21:32:32'
    }
  );
});

test('注入与非法数据整条拒绝', () => {
  assert.strictEqual(sanitize({ expect: '2026<img>', openCode: '1,2,3,4,5,6,7' }), null);
  assert.strictEqual(sanitize({ expect: '2026350', openCode: '1,2,3,4,5,6,<svg>' }), null);
  assert.strictEqual(sanitize({ expect: '2026350', openCode: '1,2,3,4,5,6,6' }), null, '重复号码');
  assert.strictEqual(sanitize({ expect: '2026350', openCode: '1,2,3,4,5,6,50' }), null, '越界号码');
  assert.strictEqual(sanitize({ expect: '2026350', openCode: '1,2,3,4,5,6' }), null, '号码不足 7 个');
  assert.strictEqual(sanitize(null), null);
});

test('脏生肖置空、脏 openTime 丢弃', () => {
  const item = sanitize({
    expect: '2026350', openCode: '1,2,3,4,5,6,7',
    zodiac: '<img src=x>,牛,虎,兔,龙,蛇,马', openTime: 'x" onerror="1'
  });
  assert.strictEqual(item.zodiac, ',牛,虎,兔,龙,蛇,马');
  assert.ok(!('openTime' in item));
});

test('跨年合并保留旧数据，同期待新数据优先', () => {
  const merged = Biz._mergeHistoryLists(
    [{ expect: '2025365', openCode: '1,2,3,4,5,6,7' }, { expect: '2025364', openCode: '1,2,3,4,5,6,8' }],
    [{ expect: '2026001', openCode: '1,2,3,4,5,6,9' }, { expect: '2025365', openCode: '1,2,3,4,5,6,10' }]
  );
  assert.deepStrictEqual(merged.map((i) => i.expect), ['2026001', '2025365', '2025364']);
  assert.ok(merged[1].openCode.endsWith(',10'));
});

test('buildBall 纵深白名单：原始字符串不进 HTML', () => {
  const ball = Biz.buildBall('<svg onload=1>', 'red" onclick="x', '<img>');
  assert.ok(!ball.includes('<svg') && !ball.includes('onclick') && !ball.includes('<img'));
});

test('refreshHistory 跨年合并并落盘', async () => {
  cacheData = [
    { expect: '2025365', openCode: '01,02,03,04,05,06,07', wave: 'red,red,red,red,red,red,red', zodiac: '鼠,牛,虎,兔,龙,蛇,马' },
    { expect: '2025364', openCode: '01,02,03,04,05,06,08', wave: 'red,red,red,red,red,red,red', zodiac: '鼠,牛,虎,兔,龙,蛇,马' }
  ];
  global.StateManager._state.analysis.historyData = cacheData.slice();
  savedCache = null;
  fetchImpl = async () => ({
    ok: true, status: 200, headers: { get: () => null },
    json: async () => ({ data: [{ expect: '2026001', openCode: '1,2,3,4,5,6,9', zodiac: '鼠,牛,虎,兔,龙,蛇,马' }] })
  });
  await Biz.refreshHistory(true);
  assert.deepStrictEqual(savedCache.map((i) => i.expect), ['2026001', '2025365', '2025364']);
});

test('refreshHistory 在 HTTP 错误/脏数据/格式异常时不覆盖旧数据', async () => {
  const before = global.StateManager._state.analysis.historyData.map((i) => i.expect);
  savedCache = null;
  fetchImpl = async () => ({ ok: false, status: 500, headers: { get: () => null }, json: async () => ({}) });
  await Biz.refreshHistory(true);
  assert.strictEqual(savedCache, null, 'HTTP 500 不落盘');

  fetchImpl = async () => ({
    ok: true, status: 200, headers: { get: () => null },
    json: async () => ({ data: [{ expect: 'x<img>', openCode: '1,2,3,4,5,6,7' }] })
  });
  await Biz.refreshHistory(true);
  assert.deepStrictEqual(global.StateManager._state.analysis.historyData.map((i) => i.expect), before, '全脏数据保留旧数据');

  fetchImpl = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ nope: 1 }) });
  await Biz.refreshHistory(true);
  assert.deepStrictEqual(global.StateManager._state.analysis.historyData.map((i) => i.expect), before, '格式异常保留旧数据');
});
