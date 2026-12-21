/**
 * 滑动窗口预测算法（BusinessSlidingWindow）单测（node:test，零依赖）
 * 运行：npm test
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

function loadSlidingWindow() {
  const ctx = vm.createContext({
    console,
    Date,
    Math,
    Object,
    Array,
    Number,
    String,
    Map,
    Set,
    RegExp,
    JSON,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'core/config.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'core/utils.js'), 'utf8'), ctx);
  vm.runInContext(
    fs.readFileSync(path.join(root, 'pages/ZiLiao/business/business-sliding-window.js'), 'utf8'),
    ctx
  );
  return vm.runInContext('BusinessSlidingWindow', ctx);
}

function makeHistory(zodiacs) {
  return zodiacs.map((z, idx) => ({
    expect: String(2026001 + idx),
    openCode: '1,2,3,4,5,6,7',
    zodiac: `鼠,牛,虎,兔,龙,蛇,${z}`
  }));
}

test('convertHistoryToZodiacSequence 按期号升序转换并过滤非法项', () => {
  const sw = loadSlidingWindow();
  const seq = sw.convertHistoryToZodiacSequence([
    { expect: '2026003', zodiac: '鼠,牛,虎,兔,龙,蛇,龍' },
    { expect: '0', zodiac: '鼠,牛,虎,兔,龙,蛇,鼠' },
    { expect: '2026001', zodiac: '鼠,牛,虎,兔,龙,蛇,馬' },
    { expect: '2026002', zodiac: '鼠,牛,虎,兔,龙,蛇,无效' }
  ]);
  // 通过 JSON 序列化消除 vm 上下文与宿主 realm 的原型链差异
  assert.deepStrictEqual(JSON.parse(JSON.stringify(seq)), [
    { period: 2026001, shengxiao: '马' },
    { period: 2026003, shengxiao: '龙' }
  ]);
});

test('calculateWindows 与 getMissPeriods 窗口计数与遗漏期数准确', () => {
  const sw = loadSlidingWindow();
  // 40 期：前 4 期为「龙」，后 36 期按 12 生肖循环 3 轮（每个在 36 期出现 3 次，24 期 2 次，12 期 1 次，6 期：最后 6 个各 1 次）
  const cycle = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];
  const seq = [];
  for (let i = 0; i < 4; i++) seq.push({ period: 1 + i, shengxiao: '龙' });
  for (let i = 0; i < 36; i++) seq.push({ period: 5 + i, shengxiao: cycle[i % 12] });

  const win = sw.calculateWindows(seq);
  // 「龙」前 4 期不在最近 36 期窗口内，因此 36 期仍为 3 次
  assert.strictEqual(win.window36['龙'], 3);
  assert.strictEqual(win.window24['龙'], 2);
  assert.strictEqual(win.window12['龙'], 1);
  assert.strictEqual(win.window11['龙'], 1);
  assert.strictEqual(win.window6['龙'], 0);
  assert.strictEqual(win.window6['猪'], 1);

  assert.strictEqual(sw.getMissPeriods('猪', seq), 0);
  assert.strictEqual(sw.getMissPeriods('鼠', seq), 11);
  assert.strictEqual(sw.getMissPeriods('不存在', seq), 40);
});

test('区域划分 getZone6/12/24/36 与趋势/节奏识别边界', () => {
  const sw = loadSlidingWindow();
  assert.strictEqual(sw.getZone6(0), '短冷号');
  assert.strictEqual(sw.getZone6(1), '短穿插');
  assert.strictEqual(sw.getZone6(2), '短热号');
  assert.strictEqual(sw.getZone6(3), '短过热');

  assert.strictEqual(sw.getZone12(4), '封顶区');
  assert.strictEqual(sw.getZone24(5), '过热区');
  assert.strictEqual(sw.getZone36(7), '过热区');

  assert.strictEqual(sw.detectTrend(3, 4, 2, 2).trend, 'HEATING');
  assert.strictEqual(sw.detectTrend(0, 0, 5, 7).trend, 'COOLING');
  assert.strictEqual(sw.detectTrend(1, 2, 4, 6).trend, 'HOT');
  assert.strictEqual(sw.detectTrend(0, 0, 1, 1).trend, 'COLD');

  assert.strictEqual(sw.detectRecentRhythm([{ shengxiao: '鼠' }]).pattern, 'STEADY');
  assert.strictEqual(
    sw.detectRecentRhythm([{ shengxiao: '虎' }, { shengxiao: '马' }, { shengxiao: '马' }]).pattern,
    'CONSECUTIVE_2'
  );
  assert.strictEqual(
    sw.detectRecentRhythm([{ shengxiao: '马' }, { shengxiao: '马' }, { shengxiao: '马' }]).pattern,
    'CONSECUTIVE_3'
  );
  assert.strictEqual(
    sw.detectRecentRhythm(['鼠', '牛', '虎', '兔', '龙', '蛇'].map((s) => ({ shengxiao: s }))).pattern,
    'ALL_DIFFERENT'
  );
});

test('predict 数据不足返回 null；满足 12 期返回确定性 12 生肖评分', () => {
  const sw = loadSlidingWindow();
  assert.strictEqual(sw.predict(makeHistory(['鼠', '牛', '虎'])), null);

  const history = makeHistory([
    '鼠', '牛', '虎', '兔', '龙', '蛇',
    '马', '羊', '猴', '鸡', '狗', '猪',
    '鼠', '牛', '虎', '兔', '龙', '蛇'
  ]);
  const res = sw.predict(history, {
    crossResult: { excluded: ['鼠'], downweighted: [], downweightFactor: 0, rule2Triggered: false }
  });
  assert.ok(res && Array.isArray(res.allScores));
  assert.strictEqual(res.allScores.length, 12);
  // 分数降序排列
  for (let i = 1; i < res.allScores.length; i++) {
    assert.ok(res.allScores[i - 1].score >= res.allScores[i].score);
  }
});
