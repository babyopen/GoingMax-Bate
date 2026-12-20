/**
 * 方案分组旧数据迁移回归测试（node:test，零依赖）
 * 覆盖 2026-12-20 止血批：旧版无分组方案迁入默认分组、防复活、全新用户。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
let store = {};
global.Storage = {
  KEYS: { FILTER_GROUPS: 'filterGroups', CURRENT_GROUP_ID: 'currentGroupId', SAVED_FILTERS: 'savedFilters' },
  get: (k, d) => (k in store ? store[k] : d),
  set: (k, v) => { store[k] = v; return true; },
  remove: (k) => { delete store[k]; }
};
global.StateManager = {
  _state: {},
  setState: (patch) => Object.assign(global.StateManager._state, patch)
};
global.Utils = { deepClone: (o) => JSON.parse(JSON.stringify(o)) };
global.Render = { renderAll: () => {}, renderFilterList: () => {} };
global.Toast = { show: () => {} };
global.Business = {};
eval(fs.readFileSync(path.join(root, 'pages/ZhuYe/business/business-filter-group.js'), 'utf8'));
const FilterGroup = global.Business.FilterGroup;
const legacy = [{ name: '旧方案A' }, { name: '旧方案B' }];

test('旧版无分组用户：方案迁入默认分组并落盘', () => {
  store = {};
  global.StateManager._state = { savedFilters: legacy.slice(), filterGroups: [], currentGroupId: null };
  FilterGroup.loadGroupsFromStorage();
  assert.strictEqual(global.StateManager._state.filterGroups[0].name, '默认');
  assert.deepStrictEqual(global.StateManager._state.filterGroups[0].savedFilters, legacy);
  assert.deepStrictEqual(store.filterGroups[0].savedFilters, legacy, '迁移立即落盘');
});

test('已升级被空默认分组遮住：方案被救回', () => {
  store = { filterGroups: [{ id: 'g_default', name: '默认', savedFilters: [] }], currentGroupId: 'g_default' };
  global.StateManager._state = { savedFilters: legacy.slice(), filterGroups: [], currentGroupId: null };
  FilterGroup.loadGroupsFromStorage();
  assert.deepStrictEqual(global.StateManager._state.filterGroups[0].savedFilters, legacy);
});

test('分组用户已有方案：不迁移、不复活、激活分组不变', () => {
  store = {
    filterGroups: [
      { id: 'g_default', name: '默认', savedFilters: [] },
      { id: 'g2', name: '分组一', savedFilters: [{ name: '现方案' }] }
    ],
    currentGroupId: 'g2'
  };
  global.StateManager._state = { savedFilters: legacy.slice(), filterGroups: [], currentGroupId: null };
  FilterGroup.loadGroupsFromStorage();
  assert.deepStrictEqual(global.StateManager._state.filterGroups[0].savedFilters, []);
  assert.strictEqual(global.StateManager._state.currentGroupId, 'g2');
});

test('全新用户：默认分组为空', () => {
  store = {};
  global.StateManager._state = { savedFilters: [], filterGroups: [], currentGroupId: null };
  FilterGroup.loadGroupsFromStorage();
  assert.deepStrictEqual(global.StateManager._state.filterGroups[0].savedFilters, []);
});
