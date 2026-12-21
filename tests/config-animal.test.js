/**
 * 家禽/野兽口径一致性回归测试（node:test，零依赖）
 * 运行：npm test
 * 确保 CONFIG.JIAQIN/YESHOU 与 CONFIG.ANALYSIS.HOME_ZODIAC/WILD_ZODIAC
 * 共享同一 6/6 数据源，避免主页筛选与分析统计对「鼠/兔」归类冲突。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

function loadConfigAndUtils() {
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
    fs.readFileSync(path.join(root, 'data/data-query.js'), 'utf8'),
    ctx
  );
  return ctx;
}

test('JIAQIN/YESHOU 与 ANALYSIS.HOME_ZODIAC/WILD_ZODIAC 共享同一 6/6 数据源', () => {
  const ctx = loadConfigAndUtils();
  const cfg = vm.runInContext('CONFIG', ctx);

  assert.strictEqual(cfg.JIAQIN, cfg.ANALYSIS.HOME_ZODIAC);
  assert.strictEqual(cfg.YESHOU, cfg.ANALYSIS.WILD_ZODIAC);
  assert.deepStrictEqual([...cfg.JIAQIN], ['马', '牛', '羊', '鸡', '狗', '猪']);
  assert.deepStrictEqual([...cfg.YESHOU], ['鼠', '虎', '兔', '龙', '蛇', '猴']);

  // 12 生肖互斥且完整覆盖
  const all = new Set([...cfg.JIAQIN, ...cfg.YESHOU]);
  assert.strictEqual(cfg.JIAQIN.length + cfg.YESHOU.length, 12);
  assert.strictEqual(all.size, 12);
});

test('12 生肖在 DataQuery.getNumAttrs 与 Utils.SpecialCalculator.getSpecial 中归类完全一致', () => {
  const ctx = loadConfigAndUtils();
  ctx.StateManager = {
    _state: {
      zodiacCycle: ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪']
    }
  };

  const DataQuery = vm.runInContext('DataQuery', ctx);
  const Utils = vm.runInContext('Utils', ctx);

  for (let num = 1; num <= 12; num++) {
    const attrs = DataQuery.getNumAttrs(num);
    const special = Utils.SpecialCalculator.getSpecial({
      expect: `20260${String(num).padStart(2, '0')}`,
      openCode: `1,2,3,4,5,6,${num}`,
      zodiac: `鼠,牛,虎,兔,龙,蛇,${attrs.zodiac}`
    });

    assert.strictEqual(
      special.animal,
      attrs.type,
      `生肖「${attrs.zodiac}」归类不一致：DataQuery=${attrs.type}, SpecialCalculator=${special.animal}`
    );
  }
});
