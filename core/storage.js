const Storage = {
  /**
   * 存储key常量
   * @readonly
   * @enum {string}
   */
  KEYS: Object.freeze({
    SAVED_FILTERS: 'savedFilters',
    DATA_VERSION: 'dataVersion',
    HISTORY_DATA: 'historyData',
    HISTORY_TIMESTAMP: 'historyTimestamp',
    ZODIAC_BACKTEST: 'zodiacBacktest',
    GIONG_BACKTEST_RECORDS: 'giongBacktestRecords',
    MARK_HINT_SHOWN: 'markHintShown',
    // 当前主页临时筛选状态（新增：用于后台返回/页面刷新后恢复未保存的筛选）
    CURRENT_FILTER: 'currentFilter',
    // 2026-06-20 新增：方案分组相关存储
    //   FILTER_GROUPS: 分组列表（含每分组的完整快照：savedFilters/selected/excluded/locked/marked/markCount/excludeHistory/lockExclude/showAllFilters）
    //   CURRENT_GROUP_ID: 当前激活分组 ID
    FILTER_GROUPS: 'filterGroups',
    CURRENT_GROUP_ID: 'currentGroupId',
    // 2026-07-04 新增：用户书签（个人中心页长按 div 添加的外部网址收藏）
    //   结构: [{ id: number, title: string, url: string, createdAt: number }, ...]
    BOOKMARKS: 'userBookmarks',
    // 注：页面子标签记忆（profile/analysis/random）改由 TAB_MEMORY 配置表管理，见下方
    // v2.7.0 新增：历史数据 fetch 元数据（避免每秒 fetch 浪费带宽）
    //   结构: { lastFetchTime: number, lastEtag: string|null, lastLatestExpect: number, lastSuccess: boolean }
    HISTORY_FETCH_META: 'historyFetchMeta',
    // 2026-11-30 新增：系统设置（分类设置项快照）
    //   结构: { version: number, values: { account/notifications/privacy/appearance/locale/general } }
    USER_SETTINGS: 'userSettings',
    // 2026-12-01 新增：主页卡片管理配置
    //   结构: { version: number, cards: [{ id, name, type, group, visible, order, buttons, tags }] }
    HOME_CARDS: 'homeCards',
    // 2026-12-19 新增：Supabase 登录会话
    AUTH_SESSION: 'authSession',
    // 2026-12-20 新增：本地登录账号表（本地模式下自建账号，密码仅做哈希后存本机）
    //   结构: { version: number, accounts: [{ id, email, passwordHash, createdAt, nickname }] }
    LOCAL_ACCOUNTS: 'localAccounts'
  }),

  /**
   * 内存兜底存储（隐私模式下localStorage不可用时使用）
   * @private
   */
  _memoryStorage: {},

  /**
   * localStorage可用性缓存，避免重复检测
   * @private
   */
  _storageAvailable: null,

  /**
   * 检测localStorage是否可用
   * @returns {boolean} 是否可用
   */
  isLocalStorageAvailable: () => {
    if(Storage._storageAvailable !== null) return Storage._storageAvailable;
    try {
      const testKey = '__test__';
      localStorage.setItem(testKey, testKey);
      localStorage.removeItem(testKey);
      Storage._storageAvailable = true;
      return true;
    } catch(e) {
      Storage._storageAvailable = false;
      return false;
    }
  },

  /**
   * 获取存储数据
   * @param {string} key - 存储key
   * @param {any} defaultValue - 默认值
   * @returns {any} 存储的值
   */
  get: (key, defaultValue = null) => {
    try {
      if(Storage.isLocalStorageAvailable()){
        const value = localStorage.getItem(key);
        return value ? JSON.parse(value) : defaultValue;
      } else {
        return Storage._memoryStorage[key] || defaultValue;
      }
    } catch(e) {
      console.error('存储读取失败', e);
      return defaultValue;
    }
  },

  /**
   * 批量读取多个 key（启动期一次性 localStorage.getItem + JSON.parse，2026-07-04 新增）
   * 用途：把 initApp 启动链路 8 次分散 getItem 合并为 1 次遍历，避免 8× 的 IPC 反序列化抖动
   * 设计：
   *   - 仅供启动期 prefetch 链路调用
   *   - 返回 Object<key, value>，缺失/解析失败使用 defaultValue
   *   - 不修改任何 STATE/KES/St，回退到裸 Storage.get 完全等价
   * @param {Object} map - { key1: defaultValue1, key2: defaultValue2, ... }
   * @returns {Object} 解析后的键值对
   */
  getMany: (map) => {
    const out = {};
    if (!map || typeof map !== 'object') return out;
    const keys = Object.keys(map);
    if (keys.length === 0) return out;
    const canLS = Storage.isLocalStorageAvailable();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const def = map[k];
      try {
        if (canLS) {
          const raw = localStorage.getItem(k);
          out[k] = raw ? JSON.parse(raw) : def;
        } else {
          out[k] = (k in Storage._memoryStorage) ? Storage._memoryStorage[k] : def;
        }
      } catch (_) {
        out[k] = def;
      }
    }
    return out;
  },

  /**
   * 写入存储数据
   * @param {string} key - 存储key
   * @param {any} value - 要存储的值
   * @returns {boolean} 是否成功
   */
  set: (key, value) => {
    try {
      const serialized = JSON.stringify(value);
      if(Storage.isLocalStorageAvailable()){
        localStorage.setItem(key, serialized);
      } else {
        Storage._memoryStorage[key] = value;
      }
      return true;
    } catch(e) {
      console.error('存储写入失败', e);
      Toast.show('保存失败，存储空间可能已满');
      return false;
    }
  },

  /**
   * 移除存储数据
   * @param {string} key - 存储key
   * @returns {boolean} 是否成功
   */
  remove: (key) => {
    try {
      if(Storage.isLocalStorageAvailable()){
        localStorage.removeItem(key);
      } else {
        delete Storage._memoryStorage[key];
      }
      return true;
    } catch(e) {
      console.error('存储移除失败', e);
      return false;
    }
  },

  /**
   * 加载并校验保存的方案
   * @returns {Array} 合法的方案列表
   */
  loadSavedFilters: () => {
    // 数据版本校验
    const savedVersion = Storage.get(Storage.KEYS.DATA_VERSION, 0);
    if(savedVersion < CONFIG.DATA_VERSION){
      // 后续可添加数据迁移逻辑
      Storage.set(Storage.KEYS.DATA_VERSION, CONFIG.DATA_VERSION);
    }

    const rawList = Storage.get(Storage.KEYS.SAVED_FILTERS, []);
    const validList = Array.isArray(rawList) ? rawList.filter(Utils.validateFilterItem) : [];
    StateManager.setState({ savedFilters: validList }, false);
    return validList;
  },

  /**
   * 保存方案到本地
   * @param {Object} filterItem - 方案对象
   * @returns {boolean} 是否成功
   */
  saveFilter: (filterItem) => {
    const state = StateManager._state;
    const newList = [filterItem, ...state.savedFilters];
    const success = Storage.set(Storage.KEYS.SAVED_FILTERS, newList);
    if(success) StateManager.setState({ savedFilters: newList });
    return success;
  },

  /**
   * 获取缓存的历史数据
   * @returns {Object|null} { data: Array, timestamp: number }
   */
  getHistoryCache: () => {
    const data = Storage.get(Storage.KEYS.HISTORY_DATA, null);
    const timestamp = Storage.get(Storage.KEYS.HISTORY_TIMESTAMP, 0);
    if(data && Array.isArray(data) && data.length > 0) {
      return { data, timestamp };
    }
    return null;
  },

  /**
   * 保存历史数据到缓存
   * @param {Array} data - 历史数据数组
   */
  saveHistoryCache: (data) => {
    Storage.set(Storage.KEYS.HISTORY_DATA, data);
    Storage.set(Storage.KEYS.HISTORY_TIMESTAMP, Date.now());
  },

  // ============================================================
  // v2.7.0 新增：fetch 元数据存储
  //   目的：避免短时间内重复 fetch 同一 URL，并支持 ETag/Last-Modified 协商
  // ============================================================

  /**
   * 获取历史数据 fetch 元数据
   * @returns {{ lastFetchTime: number, lastEtag: string|null, lastLatestExpect: number, lastSuccess: boolean }|null}
   */
  getHistoryFetchMeta: () => {
    return Storage.get(Storage.KEYS.HISTORY_FETCH_META, null);
  },

  /**
   * 保存历史数据 fetch 元数据
   * @param {Object} meta - 元数据对象
   */
  saveHistoryFetchMeta: (meta) => {
    if(!meta || typeof meta !== 'object') return false;
    return Storage.set(Storage.KEYS.HISTORY_FETCH_META, {
      lastFetchTime: meta.lastFetchTime || Date.now(),
      lastEtag: meta.lastEtag || null,
      lastLatestExpect: meta.lastLatestExpect || 0,
      lastSuccess: !!meta.lastSuccess
    });
  },

  /**
   * 检查是否需要重新 fetch（最小间隔 30 秒，避免短时间内重复请求）
   * @param {number} minIntervalMs - 最小间隔（默认 30000ms = 30s）
   * @returns {boolean} true 表示可以 fetch
   */
  shouldRefetchHistory: (minIntervalMs = 30000) => {
    const meta = Storage.getHistoryFetchMeta();
    if(!meta) return true;
    const elapsed = Date.now() - (meta.lastFetchTime || 0);
    return elapsed >= minIntervalMs;
  },

  getGiongBacktestRecords: () => {
    return Storage.get(Storage.KEYS.GIONG_BACKTEST_RECORDS, []);
  },

  saveGiongBacktestRecords: (records) => {
    return Storage.set(Storage.KEYS.GIONG_BACKTEST_RECORDS, records);
  },

  // ============================================================
  // 新增：当前主页临时筛选状态持久化（2026-06-07）
  // 用途：解决"后台返回/页面刷新后丢失未保存的筛选"问题
  // 设计：与 SAVED_FILTERS（已命名方案）相互独立，互不干扰
  // ============================================================

  /**
   * 保存当前主页临时筛选状态到 localStorage
   * @param {Object} payload - 包含 selected/excluded/locked/marked/markCount/excludeHistory 的对象
   * @returns {boolean} 是否成功
   */
  saveCurrentFilter: (payload) => {
    if(!payload || typeof payload !== 'object') return false;
    // 只持久化白名单字段，避免写入临时定时器/分析状态
    const safe = {
      selected: payload.selected || {},
      excluded: Array.isArray(payload.excluded) ? payload.excluded : [],
      locked: payload.locked || {},
      marked: payload.marked || {},
      markCount: payload.markCount || {},
      excludeHistory: Array.isArray(payload.excludeHistory) ? payload.excludeHistory : [],
      lockExclude: !!payload.lockExclude,
      showAllFilters: !!payload.showAllFilters,
      _ts: Date.now()
    };
    return Storage.set(Storage.KEYS.CURRENT_FILTER, safe);
  },

  /**
   * 加载并校验当前主页临时筛选状态
   * @returns {Object|null} 合法的状态对象；无缓存/校验失败返回 null
   */
  loadCurrentFilter: () => {
    const raw = Storage.get(Storage.KEYS.CURRENT_FILTER, null);
    if(!raw || typeof raw !== 'object') return null;

    // 7 天过期自动失效，避免历史脏数据长期生效
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
    if(raw._ts && (Date.now() - raw._ts) > SEVEN_DAYS) {
      Storage.remove(Storage.KEYS.CURRENT_FILTER);
      return null;
    }

    // 字段校验
    const rawSelected = (raw.selected && typeof raw.selected === 'object') ? raw.selected : {};
    const safe = {
      selected: {},
      excluded: Array.isArray(raw.excluded) ? raw.excluded : [],
      locked: (raw.locked && typeof raw.locked === 'object') ? raw.locked : {},
      marked: (raw.marked && typeof raw.marked === 'object') ? raw.marked : {},
      markCount: (raw.markCount && typeof raw.markCount === 'object') ? raw.markCount : {},
      excludeHistory: Array.isArray(raw.excludeHistory) ? raw.excludeHistory : [],
      lockExclude: !!raw.lockExclude,
      showAllFilters: !!raw.showAllFilters,
      _ts: raw._ts || Date.now()
    };

    // 兜底：内置 group 缺失补空数组
    const expectedGroups = ['zodiac','color','colorsx','type','element','head','tail','sum','sumOdd','sumSize','tailSize','bs','hot','num'];
    expectedGroups.forEach(g => {
      safe.selected[g] = Array.isArray(rawSelected[g]) ? rawSelected[g] : [];
    });
    // 2026-12-01：保留自定义卡片 group 的选中状态（不在白名单中的 key，仅接受数组值）
    Object.keys(rawSelected).forEach(g => {
      if(expectedGroups.indexOf(g) < 0 && Array.isArray(rawSelected[g])) {
        safe.selected[g] = rawSelected[g];
      }
    });

    return safe;
  },

  /**
   * 清除当前主页临时筛选状态缓存
   * @returns {boolean} 是否成功
   */
  clearCurrentFilter: () => {
    return Storage.remove(Storage.KEYS.CURRENT_FILTER);
  },

  // ============================================================
  // 新增：页面离开时子标签记忆（2026-06-08）
  // 用途：在『我的/广播/资料』页面切换到任意子标签后离开到其他页面，
  //       再次回到时还原离开时的 tab；首次进入使用各页面默认
  // 设计：TAB_MEMORY 配置驱动，新增页面只需添加配置项
  // ============================================================
  TAB_MEMORY: Object.freeze({
    profile: {
      key: 'profileLastTab',
      default: 'mine',
      valid: ['mine']
    },
    analysis: {
      key: 'analysisLastTab',
      default: 'history',
      valid: ['history', 'analysis', 'zodiac']
    },
    random: {
      key: 'randomLastTab',
      default: 'ultimate',
      // 注意：『主推』(main) 是从快捷导航进入的（顶部 tab 栏未列出），但需要支持记忆
      // 2026-08-14 新增：tongji 资料统计标签页（用户需求"切换其他页面后再次点击资料保留 TongJi 页"）
      valid: ['main', 'ultimate', 'predict', 'giong', 'tongji']
    }
  }),

  /**
   * 获取指定页面上次的子标签
   * @param {string} pageName - profile / analysis / random
   * @returns {string|null} 合法子标签；未配置返回 null
   */
  getLastTab: (pageName) => {
    const conf = Storage.TAB_MEMORY[pageName];
    if (!conf) return null;
    const v = Storage.get(conf.key, conf.default);
    return conf.valid.indexOf(v) >= 0 ? v : conf.default;
  },

  /**
   * 保存指定页面当前子标签
   * @param {string} pageName - profile / analysis / random
   * @param {string} tab - 当前 tab
   * @returns {boolean} 是否成功；未配置或非法值返回 false
   */
  saveLastTab: (pageName, tab) => {
    const conf = Storage.TAB_MEMORY[pageName];
    if (!conf) return false;
    if (conf.valid.indexOf(tab) < 0) return false;
    return Storage.set(conf.key, tab);
  },

  // ============================================================
  // 新增：用户书签（2026-07-04）
  // 用途：个人中心页长按 div 弹出的菜单「输入网址跳转」会保存到书签
  //       便于后续在个人中心内一键重新打开该网址
  // 结构: [{ id: number, title: string, url: string, createdAt: number }, ...]
  // ============================================================

  /**
   * 默认预置书签（首次启动无本地记录时自动写入）
   * @readonly
   */
  DEFAULT_BOOKMARKS: Object.freeze([
    Object.freeze({
      id: 1,
      title: '官方网站',
      url: 'https://macaujc.com/',
      createdAt: 0
    })
  ]),

  /**
   * 加载并校验书签列表（首次未初始化时写入默认书签）
   * @returns {Array} 合法的书签数组（最新在前）
   */
  loadBookmarks: () => {
    const raw = Storage.get(Storage.KEYS.BOOKMARKS, null);
    if (raw === null) {
      const defaults = Storage.DEFAULT_BOOKMARKS.map(item => ({
        id: item.id,
        title: item.title,
        url: item.url,
        createdAt: item.createdAt
      }));
      Storage.saveBookmarks(defaults);
      return defaults;
    }
    if (!Array.isArray(raw)) return [];
    return raw.filter(item => {
      return item && typeof item === 'object'
        && typeof item.id === 'number'
        && typeof item.title === 'string'
        && typeof item.url === 'string'
        && typeof item.createdAt === 'number';
    });
  },

  /**
   * 保存书签列表（覆盖式）
   * @param {Array} list - 完整书签列表
   * @returns {boolean} 是否成功
   */
  saveBookmarks: (list) => {
    if (!Array.isArray(list)) return false;
    return Storage.set(Storage.KEYS.BOOKMARKS, list);
  },

  /**
   * 添加一个书签
   * @param {Object} item - { title, url }
   * @returns {Object|null} 新书签对象；校验失败返回 null
   */
  addBookmark: (item) => {
    if (!item || typeof item !== 'object') return null;
    const title = (item.title || '').trim();
    const url = (item.url || '').trim();
    if (!title || !url) return null;
    const bookmark = {
      id: Date.now(),
      title: title,
      url: url,
      createdAt: Date.now()
    };
    const list = Storage.loadBookmarks();
    list.unshift(bookmark);
    const ok = Storage.saveBookmarks(list);
    return ok ? bookmark : null;
  },

  /**
   * 删除指定 id 的书签
   * @param {number} id - 书签 id
   * @returns {boolean} 是否删除成功
   */
  removeBookmark: (id) => {
    const list = Storage.loadBookmarks();
    const next = list.filter(b => b.id !== id);
    if (next.length === list.length) return false;
    return Storage.saveBookmarks(next);
  }
};
