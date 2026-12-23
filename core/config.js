// 【核心层】常量、配置、枚举、映射表（禁止函数）
// 只读禁止修改：新增映射需确保与原有数据结构完全一致
// 2026-06-09 重构：整合所有基础映射（生肖/五行/波色/大小/单双/头尾/家禽野兽/阴阳/六合）

// ============================================================
// 基础数据变量（供 CONFIG 内部引用，不暴露给外部）
// ============================================================

// 生肖 Emoji 映射（12 生肖 → emoji）
const _ZODIAC_EMOJI = Object.freeze({
  '鼠': '🐭', '牛': '🐂', '虎': '🐯', '兔': '🐰',
  '龙': '🐉', '蛇': '🐍', '马': '🐴', '羊': '🐑',
  '猴': '🐵', '鸡': '🐔', '狗': '🐶', '猪': '🐷'
});

// 阴阳映射（奇数=阳，偶数=阴）
const _YIN_YANG = Object.freeze({
  1:'阳',2:'阴',3:'阳',4:'阴',5:'阳',6:'阴',7:'阳',8:'阴',9:'阳',10:'阴',
  11:'阳',12:'阴',13:'阳',14:'阴',15:'阳',16:'阴',17:'阳',18:'阴',19:'阳',20:'阴',
  21:'阳',22:'阴',23:'阳',24:'阴',25:'阳',26:'阴',27:'阳',28:'阴',29:'阳',30:'阴',
  31:'阳',32:'阴',33:'阳',34:'阴',35:'阳',36:'阴',37:'阳',38:'阴',39:'阳',40:'阴',
  41:'阳',42:'阴',43:'阳',44:'阴',45:'阳',46:'阴',47:'阳',48:'阴',49:'阳'
});

// 六合映射（生肖 → 六合地支）
const _LIUHE = Object.freeze({
  '鼠':'酉','牛':'申','虎':'亥','兔':'戌','龙':'卯','蛇':'辰',
  '马':'丑','羊':'子','猴':'巳','鸡':'寅','狗':'未','猪':'午'
});

// 家禽 / 野兽单一数据源（传统 6/6 口径，供 CONFIG.JIAQIN/YESHOU 与 CONFIG.ANALYSIS 共用）
const _JIAQIN = Object.freeze(['马','牛','羊','鸡','狗','猪']);
const _YESHOU = Object.freeze(['鼠','虎','兔','龙','蛇','猴']);

// 春节公历日期表（2025-2030，单一数据源，供生肖映射与 CONFIG.SPRING_FESTIVAL 共用）
const _SPRING_FESTIVAL = Object.freeze({
  2025:'2025-01-29',2026:'2026-02-17',2027:'2027-02-06',
  2028:'2028-01-26',2029:'2029-02-13',2030:'2030-02-03'
});

// 号码 → 生肖映射源数据（1-49，按当前日期与春节表自动按农历年轮换）
const _NUM_TO_ZODIAC_DATA = Object.freeze((function() {
  const zodiacOrder = ['鼠','牛','虎','兔','龙','蛇','马','羊','猴','鸡','狗','猪'];
  const now = new Date();
  const y = now.getFullYear();
  const sfStr = _SPRING_FESTIVAL[y];
  let lunarYear = y;
  if (sfStr) {
    const parts = sfStr.split('-').map(Number);
    const sfDate = new Date(parts[0], parts[1] - 1, parts[2]);
    if (now < sfDate) lunarYear = y - 1;
  }
  // 2020 年为鼠年（索引 0）
  const yearIdx = ((lunarYear - 2020) % 12 + 12) % 12;
  const map = {};
  for (let i = 1; i <= 49; i++) {
    map[i] = zodiacOrder[(yearIdx - ((i - 1) % 12) + 12) % 12];
  }
  return map;
})());

// 生肖 → 号码映射（从 _NUM_TO_ZODIAC_DATA 反向构建）
const _ZODIAC_TO_NUM = Object.freeze((function() {
  const map = {};
  const all = ['鼠','牛','虎','兔','龙','蛇','马','羊','猴','鸡','狗','猪'];
  all.forEach(function(z) { map[z] = []; });
  for (let i = 1; i <= 49; i++) {
    const z = _NUM_TO_ZODIAC_DATA[i];
    if (z && map[z]) map[z].push(i);
  }
  all.forEach(function(z) { map[z] = Object.freeze(map[z]); });
  return Object.freeze(map);
})());

// 头映射（0-4 头）
const _HEAD_MAP = Object.freeze((function() {
  const m = {};
  for (let i = 1; i <= 49; i++) { m[i] = Math.floor(i / 10); }
  return Object.freeze(m);
})());

// 尾映射（0-9 尾）
const _TAIL_MAP = Object.freeze((function() {
  const m = {};
  for (let i = 1; i <= 49; i++) { m[i] = i % 10; }
  return Object.freeze(m);
})());

// ============================================================
// CONFIG 主对象（只读常量）
// ============================================================
const CONFIG = Object.freeze({
  VERSION: '2.8.17',
  DATA_VERSION: 1,
  API: Object.freeze({
    HISTORY: 'https://history.macaumarksix.com/history/macaujc2/y/',
    // 2026-12-12 新增：最新开奖实时接口（提供真实开奖时刻 openTime）
    // 主备两个域名：macaumarksix.com 为官方主域，history 子域为可用备源
    LIVE2: Object.freeze([
      'https://macaumarksix.com/api/live2',
      'https://history.macaumarksix.com/api/live2'
    ])
  }),
  // 应用更新检查接口（GitHub 最新 Release）
  UPDATE_API_URL: 'https://api.github.com/repos/babyopen/GoingMax-Bate/releases/latest',
  // 2026-12-20 新增：认证模式
  //   'local'    = 本地登录（账号仅保存在本机，不上传云端）
  //   'supabase' = Supabase 云端登录（需同时填入下方 SUPABASE 配置）
  AUTH_MODE: 'local',
  // 2026-12-19 新增：Supabase Auth 配置（请填入你的项目 URL 与 anon public key）
  SUPABASE: Object.freeze({
    URL: '',
    ANON_KEY: ''
  }),
  // 2026-12-12 新增：直播时段相对开奖时刻的偏移（分钟）
  //   实际开奖时刻来自 LIVE2 接口的 openTime，此处定义直播窗口的相对关系
  LIVE_WINDOW: Object.freeze({
    // 直播开始 = 开奖时刻前 2 分钟
    START_OFFSET_MIN: -2,
    // 直播结束 = 开奖时刻后 6 分钟
    END_OFFSET_MIN: 6
  }),
  TOAST_DURATION: 2000,
  SCROLL_HIDE_DELAY: 1500,
  SCROLL_THROTTLE_DELAY: 100,
  CLICK_DEBOUNCE_DELAY: 50,
  ANIM_NORMAL: 300,
  BACK_TOP_THRESHOLD: 300,
  TOP_OFFSET: 240,
  PREVIEW_MAX_COUNT: 8,
  MAX_SAVE_COUNT: 30,

  // ========== 生肖基础配置 ==========
  ZODIAC_BASE: Object.freeze({
    '子':'鼠','丑':'牛','寅':'虎','卯':'兔','辰':'龙','巳':'蛇',
    '午':'马','未':'羊','申':'猴','酉':'鸡','戌':'狗','亥':'猪'
  }),
  EARTHLY_BRANCHES: Object.freeze(['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥']),
  SPRING_FESTIVAL: _SPRING_FESTIVAL,

  // ========== 分类配置 ==========
  JIAQIN: _JIAQIN,
  YESHOU: _YESHOU,
  NUMBER_GROUPS: Object.freeze(['head','tail','sum','num']),

  // ========== 号码映射（全局统一来源） ==========
  NUM_TO_ZODIAC: _NUM_TO_ZODIAC_DATA,
  ZODIAC_TO_NUM: _ZODIAC_TO_NUM,
  ZODIAC_EMOJI: _ZODIAC_EMOJI,

  // ========== 号码属性映射 ==========
  COLOR_MAP: Object.freeze({
    '红':[1,2,7,8,12,13,18,19,23,24,29,30,34,35,40,45,46],
    '蓝':[3,4,9,10,14,15,20,25,26,31,36,37,41,42,47,48],
    '绿':[5,6,11,16,17,21,22,27,28,32,33,38,39,43,44,49]
  }),
  // 波色中文名 → 英文映射
  COLOR_NAME_TO_EN: Object.freeze({ '红':'red', '蓝':'blue', '绿':'green' }),
  ELEMENT_MAP: Object.freeze({
    '金':[4,5,12,13,26,27,34,35,42,43],
    '木':[8,9,16,17,24,25,38,39,46,47],
    '水':[1,14,15,22,23,30,31,44,45],
    '火':[2,3,10,11,18,19,32,33,40,41,48,49],
    '土':[6,7,20,21,28,29,36,37]
  }),
  BIG_RANGE: Object.freeze([25,49]),
  SMALL_RANGE: Object.freeze([1,24]),
  HEAD_MAP: _HEAD_MAP,
  TAIL_MAP: _TAIL_MAP,
  YIN_YANG_MAP: _YIN_YANG,
  LIUHE_MAP: _LIUHE,

  // ========== 分析模块配置 ==========
  ANALYSIS: Object.freeze({
    ZODIAC_ALL: Object.freeze(['鼠','牛','虎','兔','龙','蛇','马','羊','猴','鸡','狗','猪']),
    HOME_ZODIAC: _JIAQIN,
    WILD_ZODIAC: _YESHOU,
    ZODIAC_TRAD_TO_SIMP: Object.freeze({
      '鼠':'鼠','牛':'牛','虎':'虎','兔':'兔',
      '龍':'龙','龙':'龙','蛇':'蛇','馬':'马','马':'马',
      '羊':'羊','猴':'猴','雞':'鸡','鸡':'鸡','狗':'狗',
      '豬':'猪','猪':'猪'
    }),
    DEFAULT_PERIOD: 30,
    DEFAULT_SHOW_COUNT: 20
  }),

  // ========== 动作枚举 ==========
  ACTIONS: Object.freeze({
    RESET_GROUP:'resetGroup', SELECT_GROUP:'selectGroup', INVERT_GROUP:'invertGroup',
    CLEAR_GROUP:'clearGroup', MARK_GROUP:'markGroup', LOCK_GROUP:'lockGroup',
    SELECT_ALL:'selectAllFilters', CLEAR_ALL:'clearAllFilters', SAVE_FILTER:'saveFilterPrompt',
    SAVE_ZODIAC_FILTER:'saveZodiacFilterPrompt',
    CLEAR_ALL_SAVED:'clearAllSavedFilters', INVERT_EXCLUDE:'invertExclude', UNDO_EXCLUDE:'undoExclude',
    BATCH_EXCLUDE:'batchExcludePrompt', CLEAR_EXCLUDE:'clearExclude',
    TOGGLE_SHOW_ALL:'toggleShowAllFilters', LOAD_FILTER:'loadFilter', RENAME_FILTER:'renameFilter',
    COPY_FILTER:'copyFilterNums', TOP_FILTER:'topFilter', DELETE_FILTER:'deleteFilter',
    LOCK_FILTER:'toggleLockFilter',
    SWITCH_NAV:'switchBottomNav'
  }),

  // ========== 分区阈值配置 ==========
  ZONE_THRESHOLDS: Object.freeze({
    12: Object.freeze([4,3,2,1,0,0,0]),
    24: Object.freeze([8,6,5,4,3,2,0]),
    36: Object.freeze([12,9,7,5,3,2,0])
  })
});
