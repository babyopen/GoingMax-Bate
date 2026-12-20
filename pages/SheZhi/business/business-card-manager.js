/**
 * 业务层：主页卡片管理（配置模型 / CRUD / 排序 / 持久化 / 运行时注入）
 * @namespace BusinessCardManager
 *
 * 职责：
 *   1) 内置卡片（9 个）定义 + 显隐 / 排序 / 按钮配置持久化
 *   2) 自定义卡片 CRUD（名称 / group / 6 按钮 / 标签与号码映射）
 *   3) 把自定义卡片的 group→号码映射注入 DataQuery，并注册 group 到 StateManager
 *   4) 不操作 DOM（DOM 应用由视图层 ViewCardManager / ViewCardMgrPanel 负责）
 *
 * 红线：禁止 DOM 操作（document / querySelector / innerHTML 均不可用）
 * 依赖方向：业务层 → data (DataQuery) / core (Storage/StateManager/Utils/CONFIG)
 */
const BusinessCardManager = {
  VERSION: 1,

  /** 6 个操作按钮定义（顺序即主页渲染顺序） */
  BUTTON_DEFS: [
    { key: 'lock', label: '锁定', icon: 'fa-lock', action: 'lockGroup' },
    { key: 'mark', label: '标记', icon: 'fa-bookmark', action: 'markGroup' },
    { key: 'select', label: '全选', icon: 'fa-circle-check', action: 'selectGroup' },
    { key: 'invert', label: '反选', icon: 'fa-arrow-rotate-left', action: 'invertGroup' },
    { key: 'batch', label: '批量选择', icon: 'fa-list-check', action: 'batchSelectGroup' },
    { key: 'clear', label: '清除', icon: 'fa-xmark', action: 'clearGroup', red: true }
  ],

  /** 内置可管理卡片（DOM 已在 index.html，只管理显隐 / 排序） */
  BUILTIN_CARDS: [
    { id: 'zodiac', name: '生肖', group: 'zodiac', order: 0 },
    { id: 'color', name: '波色', group: 'color,colorsx', order: 1 },
    { id: 'type', name: '属性', group: 'type', order: 2 },
    { id: 'element', name: '五行', group: 'element', order: 3 },
    { id: 'head', name: '头数', group: 'head', order: 4 },
    { id: 'tail', name: '尾数', group: 'tail', order: 5 },
    { id: 'sum', name: '尾合', group: 'sum', order: 6 },
    { id: 'bs', name: '大小', group: 'bs,sumOdd,sumSize,tailSize', order: 7 },
    { id: 'num', name: '号码选择', group: 'num', order: 8 }
  ],

  /** 内置 group 名集合（自定义 group 不得重名） */
  BUILTIN_GROUPS: ['zodiac', 'color', 'colorsx', 'type', 'element', 'head', 'tail',
    'sum', 'sumOdd', 'sumSize', 'tailSize', 'bs', 'hot', 'num'],

  /** 快捷预设：男肖 / 女肖 / 家肖 / 野肖 / 波色 / 五行 → 号码集合 */
  PRESETS: [
    { key: 'maleZodiac', label: '男肖', zodiacs: ['鼠', '虎', '龙', '马', '猴', '狗'] },
    { key: 'femaleZodiac', label: '女肖', zodiacs: ['牛', '兔', '蛇', '羊', '鸡', '猪'] },
    { key: 'jiaXiao', label: '家肖', zodiacs: ['马', '牛', '羊', '鸡', '狗', '猪'] },
    { key: 'yeXiao', label: '野肖', zodiacs: ['鼠', '虎', '兔', '龙', '蛇', '猴'] },
    { key: 'red', label: '红波' },
    { key: 'blue', label: '蓝波' },
    { key: 'green', label: '绿波' },
    { key: 'jin', label: '金' },
    { key: 'mu', label: '木' },
    { key: 'shui', label: '水' },
    { key: 'huo', label: '火' },
    { key: 'tu', label: '土' }
  ],

  _cards: null,
  _initialized: false,
  _registeredGroups: [],

  /** 初始化：加载存储 + 注入运行时（幂等） */
  init: () => {
    if (BusinessCardManager._initialized) return;
    BusinessCardManager._cards = BusinessCardManager._load();
    BusinessCardManager._initialized = true;
    BusinessCardManager.applyToRuntime();
  },

  /** 稳定归一化卡片 order 为连续 0..n-1 */
  _normalizeOrder: (list) => {
    const target = Array.isArray(list) ? list : BusinessCardManager._cards;
    if (!Array.isArray(target)) return [];
    const ranked = target.map((card, idx) => ({ card, idx }));
    ranked.sort((a, b) => {
      const oa = typeof a.card.order === 'number' && !isNaN(a.card.order) ? a.card.order : a.idx;
      const ob = typeof b.card.order === 'number' && !isNaN(b.card.order) ? b.card.order : b.idx;
      if (oa !== ob) return oa - ob;
      if (a.idx !== b.idx) return a.idx - b.idx;
      return String(a.card.id || '').localeCompare(String(b.card.id || ''));
    });
    const normalized = ranked.map((entry, idx) => {
      entry.card.order = idx;
      return entry.card;
    });
    if (target === BusinessCardManager._cards) {
      BusinessCardManager._cards = normalized;
    }
    return normalized;
  },

  /** 获取全部卡片（按 order 升序，稳定排序） */
  getCards: () => {
    BusinessCardManager.init();
    return BusinessCardManager._cards.slice().sort((a, b) => {
      const oa = typeof a.order === 'number' && !isNaN(a.order) ? a.order : 0;
      const ob = typeof b.order === 'number' && !isNaN(b.order) ? b.order : 0;
      if (oa !== ob) return oa - ob;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  },

  /** 获取可见卡片（按 order 升序） */
  getVisibleCards: () => BusinessCardManager.getCards().filter(c => c.visible !== false),

  /** @param {string} id */
  getCard: (id) => {
    BusinessCardManager.init();
    return BusinessCardManager._cards.find(c => c.id === id) || null;
  },

  /** 切换卡片显隐（内置 / 自定义通用）；隐藏时同步清理该卡片残留的已选条件 */
  toggleVisible: (id) => {
    const card = BusinessCardManager.getCard(id);
    if (!card) return { ok: false, clearedCount: 0 };
    const willShow = card.visible === false;
    card.visible = willShow;
    let clearedCount = 0;
    if (!willShow) {
      clearedCount = BusinessCardManager.clearCardState(card);
    }
    BusinessCardManager._save();
    BusinessCardManager.applyToRuntime();
    return { ok: true, visible: willShow, clearedCount };
  },

  /** 清理指定卡片对应的选中/锁定/标记状态（支持多分组逗号分隔） */
  clearCardState: (card) => {
    if (!card || !card.group) return 0;
    const s = StateManager._state;
    const groups = String(card.group).split(',').map(g => g.trim()).filter(Boolean);
    let cleared = 0;
    groups.forEach(g => {
      if (Array.isArray(s.selected && s.selected[g]) && s.selected[g].length > 0) {
        cleared += s.selected[g].length;
        s.selected[g] = [];
      }
      if (s.locked && g in s.locked) delete s.locked[g];
      if (s.marked && g in s.marked) delete s.marked[g];
      if (s.markCount && g in s.markCount) delete s.markCount[g];
    });
    return cleared;
  },

  /** 更新内置卡片的操作按钮显隐配置 */
  updateBuiltinButtons: (id, buttons) => {
    BusinessCardManager.init();
    const card = BusinessCardManager._cards.find(c => c.id === id);
    if (!card || card.type !== 'builtin') return { ok: false, message: '内置卡片不存在' };
    card.buttons = Object.assign(
      { lock: true, mark: true, select: true, invert: true, batch: true, clear: true },
      buttons || {}
    );
    BusinessCardManager._save();
    return { ok: true, card };
  },

  /** 一键恢复内置卡片默认顺序、显隐与按钮配置（保留自定义卡片并排在末尾） */
  resetToDefault: () => {
    BusinessCardManager.init();
    const builtinMap = {};
    BusinessCardManager.BUILTIN_CARDS.forEach(def => { builtinMap[def.id] = def; });
    const nextBuiltins = BusinessCardManager.BUILTIN_CARDS.map(def => ({
      id: def.id,
      name: def.name,
      type: 'builtin',
      group: def.group,
      order: def.order,
      visible: true
    }));
    const customs = BusinessCardManager._cards
      .filter(c => c.type === 'custom' && !builtinMap[c.id])
      .sort((a, b) => a.order - b.order)
      .map((c, idx) => Object.assign({}, c, { order: nextBuiltins.length + idx }));
    BusinessCardManager._cards = nextBuiltins.concat(customs);
    BusinessCardManager._save();
    BusinessCardManager.applyToRuntime();
    return { ok: true, count: nextBuiltins.length };
  },

  /** 调整顺序：direction -1 上移 / +1 下移（重排并归一化连续 order，避免重复 order 导致交换失效） */
  moveCard: (id, direction) => {
    const list = BusinessCardManager._normalizeOrder(BusinessCardManager.getCards());
    const idx = list.findIndex(c => c.id === id);
    if (idx < 0) return false;
    const target = idx + direction;
    if (target < 0 || target >= list.length) return false;
    const moved = list.splice(idx, 1)[0];
    list.splice(target, 0, moved);
    list.forEach((c, i) => { c.order = i; });
    BusinessCardManager._cards = list;
    BusinessCardManager._save();
    BusinessCardManager.applyToRuntime();
    return true;
  },

  /** 生成唯一自定义 group 名 */
  generateGroup: () => 'custom_' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36),

  /** 生成唯一自定义卡片 id */
  generateId: () => 'card_' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36),

  /**
   * 校验卡片数据
   * @param {Object} card - 待校验卡片
   * @param {string|null} excludeId - 编辑时排除自身 id
   * @returns {{ ok: boolean, message: string }}
   */
  validateCard: (card, excludeId) => {
    if (!card || typeof card !== 'object') return { ok: false, message: '卡片数据无效' };
    const name = String(card.name || '').trim();
    if (!name) return { ok: false, message: '卡片名称不能为空' };
    if (name.length > 12) return { ok: false, message: '卡片名称最多 12 个字符' };
    const group = String(card.group || '').trim();
    if (!group) return { ok: false, message: '分组标识不能为空' };
    if (BusinessCardManager.BUILTIN_GROUPS.indexOf(group) >= 0) {
      return { ok: false, message: '分组标识与系统内置冲突，请更换' };
    }
    BusinessCardManager.init();
    const dup = BusinessCardManager._cards.find(c => c.group === group && c.id !== excludeId);
    if (dup) return { ok: false, message: '分组标识已存在，请更换' };
    const tags = Array.isArray(card.tags) ? card.tags : [];
    if (tags.length === 0) return { ok: false, message: '至少添加一个标签' };
    const seen = {};
    for (let i = 0; i < tags.length; i++) {
      const t = tags[i];
      const v = String(t && t.value != null ? t.value : '').trim();
      if (!v) return { ok: false, message: '标签值不能为空' };
      if (seen[v]) return { ok: false, message: '标签值重复：' + v };
      seen[v] = true;
      const nums = Array.isArray(t.nums) ? t.nums : [];
      if (nums.length === 0) return { ok: false, message: '标签「' + v + '」未关联号码' };
    }
    return { ok: true, message: '' };
  },

  /** 新增自定义卡片 */
  addCustomCard: (card) => {
    BusinessCardManager.init();
    const clean = BusinessCardManager._normalizeCustomCard(card);
    const check = BusinessCardManager.validateCard(clean, null);
    if (!check.ok) return { ok: false, message: check.message };
    clean.id = BusinessCardManager.generateId();
    clean.type = 'custom';
    clean.order = BusinessCardManager._nextOrder();
    BusinessCardManager._cards.push(clean);
    BusinessCardManager._save();
    BusinessCardManager.applyToRuntime();
    return { ok: true, card: clean };
  },

  /** 更新自定义卡片 */
  updateCustomCard: (id, patch) => {
    BusinessCardManager.init();
    const idx = BusinessCardManager._cards.findIndex(c => c.id === id);
    if (idx < 0) return { ok: false, message: '卡片不存在' };
    const old = BusinessCardManager._cards[idx];
    if (old.type !== 'custom') return { ok: false, message: '内置卡片不可编辑' };
    const merged = Object.assign({}, old, patch);
    const clean = BusinessCardManager._normalizeCustomCard(merged);
    const check = BusinessCardManager.validateCard(clean, id);
    if (!check.ok) return { ok: false, message: check.message };
    clean.id = old.id;
    clean.type = 'custom';
    clean.order = old.order;
    BusinessCardManager._cards[idx] = clean;
    BusinessCardManager._save();
    BusinessCardManager.applyToRuntime();
    return { ok: true, card: clean };
  },

  /** 删除自定义卡片 */
  deleteCustomCard: (id) => {
    BusinessCardManager.init();
    const idx = BusinessCardManager._cards.findIndex(c => c.id === id);
    if (idx < 0) return false;
    const card = BusinessCardManager._cards[idx];
    if (card.type !== 'custom') return false;
    BusinessCardManager._cards.splice(idx, 1);
    BusinessCardManager._normalizeOrder();
    DataQuery.removeCustomAttrMap(card.group);
    BusinessCardManager._registeredGroups = BusinessCardManager._registeredGroups.filter(g => g !== card.group);
    BusinessCardManager._save();
    BusinessCardManager.applyToRuntime();
    return true;
  },

  /** 快捷预设 → 号码数组（升序） */
  getPresetNums: (presetKey) => {
    const p = BusinessCardManager.PRESETS.find(x => x.key === presetKey);
    if (!p) return [];
    if (p.zodiacs) {
      const set = new Set();
      p.zodiacs.forEach(z => {
        const arr = (CONFIG.ZODIAC_TO_NUM && CONFIG.ZODIAC_TO_NUM[z]) || [];
        arr.forEach(n => set.add(Number(n)));
      });
      return Array.from(set).sort((a, b) => a - b);
    }
    const colorName = { red: '红', blue: '蓝', green: '绿' }[presetKey];
    const elemName = { jin: '金', mu: '木', shui: '水', huo: '火', tu: '土' }[presetKey];
    let arr = [];
    if (colorName && CONFIG.COLOR_MAP && CONFIG.COLOR_MAP[colorName]) {
      arr = CONFIG.COLOR_MAP[colorName];
    } else if (elemName && CONFIG.ELEMENT_MAP && CONFIG.ELEMENT_MAP[elemName]) {
      arr = CONFIG.ELEMENT_MAP[elemName];
    }
    return arr.slice().map(n => Number(n)).sort((a, b) => a - b);
  },

  /** 应用到运行时：注册 state group + 注入 DataQuery 号码映射（无 DOM） */
  applyToRuntime: () => {
    BusinessCardManager.init();
    BusinessCardManager._registeredGroups.forEach(g => DataQuery.removeCustomAttrMap(g));
    BusinessCardManager._registeredGroups = [];
    BusinessCardManager._cards.forEach(card => {
      if (card.type !== 'custom') return;
      StateManager.ensureGroup(card.group);
      const valueToNums = {};
      (card.tags || []).forEach(t => {
        const v = String(t.value);
        const nums = (Array.isArray(t.nums) ? t.nums : [])
          .map(n => Number(n))
          .filter(n => n >= 1 && n <= 49);
        if (nums.length) valueToNums[v] = nums;
      });
      DataQuery.registerCustomAttrMap(card.group, valueToNums);
      BusinessCardManager._registeredGroups.push(card.group);
    });
    // 清理已不存在的自定义 group 的运行时状态，避免残留选中 / 锁定影响筛选结果
    BusinessCardManager._cleanupOrphanGroups();
  },

  /** 清理 state 中不属于任何当前卡片的自定义 group（无 DOM） */
  _cleanupOrphanGroups: () => {
    const valid = new Set(BusinessCardManager.BUILTIN_GROUPS);
    BusinessCardManager._cards.forEach(c => valid.add(c.group));
    const s = StateManager._state;
    ['selected', 'locked', 'marked', 'markCount'].forEach(key => {
      const obj = s[key];
      if (!obj || typeof obj !== 'object') return;
      Object.keys(obj).forEach(g => { if (!valid.has(g)) delete obj[g]; });
    });
  },

  // ===== private =====

  _nextOrder: () => {
    let max = -1;
    BusinessCardManager._cards.forEach(c => { if (c.order > max) max = c.order; });
    return max + 1;
  },

  _normalizeCustomCard: (card) => {
    const buttons = Object.assign(
      { lock: false, mark: false, select: false, invert: false, batch: false, clear: true },
      card.buttons || {}
    );
    const tags = (Array.isArray(card.tags) ? card.tags : [])
      .map(t => ({
        value: String(t && t.value != null ? t.value : '').trim(),
        label: String(t && t.label != null ? t.label : (t && t.value ? t.value : '')).trim(),
        nums: (Array.isArray(t && t.nums) ? t.nums : [])
          .map(n => Number(n))
          .filter(n => n >= 1 && n <= 49)
      }))
      .filter(t => t.value);
    return {
      name: String(card.name || '').trim().slice(0, 12),
      group: String(card.group || '').trim(),
      visible: card.visible !== false,
      buttons: buttons,
      tags: tags
    };
  },

  _save: () => Storage.set(Storage.KEYS.HOME_CARDS, {
    version: BusinessCardManager.VERSION,
    cards: BusinessCardManager._cards
  }),

  _load: () => {
    const raw = Storage.get(Storage.KEYS.HOME_CARDS, null);
    const stored = (raw && Array.isArray(raw.cards)) ? raw.cards : [];
    const byId = {};
    stored.forEach(c => { if (c && c.id) byId[c.id] = c; });

    const cards = [];
    BusinessCardManager.BUILTIN_CARDS.forEach(def => {
      const saved = byId[def.id];
      const item = {
        id: def.id,
        name: def.name,
        type: 'builtin',
        group: def.group,
        order: saved && typeof saved.order === 'number' ? saved.order : def.order,
        visible: saved ? saved.visible !== false : true
      };
      if (saved && saved.buttons && typeof saved.buttons === 'object') {
        item.buttons = Object.assign(
          { lock: true, mark: true, select: true, invert: true, batch: true, clear: true },
          saved.buttons
        );
      }
      cards.push(item);
    });
    stored.forEach(c => {
      if (!c || c.type !== 'custom' || !c.id) return;
      if (BusinessCardManager.BUILTIN_CARDS.some(d => d.id === c.id)) return;
      const normalized = BusinessCardManager._normalizeCustomCard(c);
      cards.push({
        id: c.id,
        name: normalized.name,
        type: 'custom',
        group: normalized.group,
        order: typeof c.order === 'number' ? c.order : cards.length,
        visible: c.visible !== false,
        buttons: normalized.buttons,
        tags: normalized.tags
      });
    });
    return BusinessCardManager._normalizeOrder(cards);
  }
};

window.BusinessCardManager = BusinessCardManager;
