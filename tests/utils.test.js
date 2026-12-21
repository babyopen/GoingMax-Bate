/**
 * core/utils.js 核心工具与映射加速单测（node:test，零依赖）
 * 运行：npm test
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

function loadUtils() {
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
  return {
    CONFIG: vm.runInContext('CONFIG', ctx),
    Utils: vm.runInContext('Utils', ctx)
  };
}

test('1-49 波色与五行慢路径/Map 加速路径完全一致', () => {
  const { Utils } = loadUtils();
  Utils.prewarmNumMaps();
  for (let n = 1; n <= 49; n++) {
    assert.strictEqual(Utils.getColorNameFast(n), Utils.getColorName(n), `号码 ${n} 波色不一致`);
    assert.strictEqual(Utils.getWuxingFast(n), Utils.getWuxing(n), `号码 ${n} 五行不一致`);
  }
});

test('calcMiss 与 getRangeCategory 边界计算准确', () => {
  const { Utils } = loadUtils();
  const list = [
    { expect: '2026010' },
    { expect: '2026008' },
    { expect: '2026005' }
  ];
  assert.strictEqual(Utils.calcMiss(0, 3, 2026010, list), 0);
  assert.strictEqual(Utils.calcMiss(2, 3, 2026010, list), 5);
  assert.strictEqual(Utils.calcMiss(-1, 3, 2026010, list), 3);

  assert.strictEqual(Utils.getRangeCategory(1), '1-9');
  assert.strictEqual(Utils.getRangeCategory(9), '1-9');
  assert.strictEqual(Utils.getRangeCategory(10), '10-19');
  assert.strictEqual(Utils.getRangeCategory(29), '20-29');
  assert.strictEqual(Utils.getRangeCategory(39), '30-39');
  assert.strictEqual(Utils.getRangeCategory(49), '40-49');
});

test('escapeHtml 与方案命名去重/递增', () => {
  const { Utils } = loadUtils();
  assert.strictEqual(Utils.escapeHtml('<script>"a"&\'b\'</script>'), '&lt;script&gt;&quot;a&quot;&amp;&#39;b&#39;&lt;/script&gt;');
  assert.strictEqual(Utils.escapeHtml(null), '');

  const existing = [{ name: '方案1' }, { name: '方案3' }, { name: '方案1 (2)' }];
  assert.strictEqual(Utils.ensureUniqueName('新方案', existing), '新方案');
  assert.strictEqual(Utils.ensureUniqueName('方案1', existing), '方案1 (3)');
  assert.strictEqual(Utils.ensureUniqueName('方案1', existing, 0), '方案1');
  assert.strictEqual(Utils.nextDefaultName(existing), '方案4');
});

test('Validator.validateHistoryData 与 validateNumber 校验规则', () => {
  const { Utils } = loadUtils();
  assert.strictEqual(Utils.Validator.validateHistoryData(null).valid, false);
  assert.strictEqual(Utils.Validator.validateHistoryData([]).valid, false);

  const mixed = [
    { expect: '2026001', openCode: '1,2,3,4,5,6,7' },
    { expect: '', openCode: '1,2,3,4,5,6,7' },
    { expect: '2026002', openCode: '1,2,3' }
  ];
  const res = Utils.Validator.validateHistoryData(mixed);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.data.length, 1);

  assert.strictEqual(Utils.Validator.validateNumber(1).valid, true);
  assert.strictEqual(Utils.Validator.validateNumber(49).valid, true);
  assert.strictEqual(Utils.Validator.validateNumber(0).valid, false);
  assert.strictEqual(Utils.Validator.validateNumber(50).valid, false);
  assert.strictEqual(Utils.Validator.validateNumber('abc').valid, false);
});
