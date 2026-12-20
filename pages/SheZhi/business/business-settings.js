/**
 * 业务层：系统设置（配置模型 / 校验 / 持久化）
 * @namespace BusinessSettings
 *
 * 职责：
 *   1) 定义设置分类与设置项 schema（含默认值、选项、校验规则）
 *   2) 维护 draft（编辑中）与 saved（已保存）两份快照，支持脏检查
 *   3) 保存、撤销、恢复默认、按分类恢复
 *   4) 预留 registerCategory / registerItem 扩展接口
 *
 * 红线：禁止任何 DOM 操作（document / querySelector / innerHTML 均不可用）
 * 依赖方向：业务层 → data / core
 */
const BusinessSettings = {
  /** 本地存储数据结构版本（字段不兼容时用于迁移） */
  VERSION: 1,

  /**
   * 设置分类（可扩展，registerCategory 会追加）
   * icon 使用 FontAwesome class，由视图层渲染
   */
  CATEGORIES: [
    { id: 'account', label: '账号设置', icon: 'fa-solid fa-user', desc: '管理个人资料与账号展示方式' },
    { id: 'notifications', label: '通知偏好', icon: 'fa-solid fa-bell', desc: '选择希望接收的提醒方式' },
    { id: 'privacy', label: '隐私安全', icon: 'fa-solid fa-shield-halved', desc: '控制数据展示与本地存储行为' },
    { id: 'appearance', label: '外观主题', icon: 'fa-solid fa-palette', desc: '调整主题、强调色与字号，修改即时预览' },
    { id: 'locale', label: '语言地区', icon: 'fa-solid fa-globe', desc: '设置语言、时区与日期格式' },
    { id: 'general', label: '通用偏好', icon: 'fa-solid fa-sliders', desc: '启动行为与数据刷新策略' }
  ],

  /**
   * 设置项 schema
   * path      唯一路径（分类.字段）
   * type      switch / segmented / select / text / email
   * default   默认值
   * options   segmented / select 的选项 [{ value, label }]
   * validate  仅保存时执行的业务校验，返回空字符串表示通过
   */
  _FIELDS: [
    {
      path: 'account.nickname', category: 'account', type: 'text',
      label: '昵称', desc: '展示在个人资料中的名称', default: '访客用户',
      placeholder: '请输入昵称', maxLength: 20,
      validate: function(value) {
        const text = String(value || '').trim();
        if(!text) return '昵称不能为空';
        if(text.length < 2 || text.length > 20) return '昵称长度需为 2-20 个字符';
        return '';
      }
    },
    {
      path: 'account.email', category: 'account', type: 'email',
      label: '邮箱', desc: '用于接收重要通知，可留空', default: '',
      placeholder: 'you@example.com', maxLength: 64,
      validate: function(value) {
        const text = String(value || '').trim();
        if(!text) return '';
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ? '' : '请输入有效的邮箱地址';
      }
    },
    {
      path: 'notifications.drawAlert', category: 'notifications', type: 'switch',
      label: '开奖结果提醒', desc: '新一期开奖后弹出提醒（浏览器已授权时同步发系统通知）', default: true
    },
    {
      path: 'notifications.sound', category: 'notifications', type: 'switch',
      label: '提示音', desc: '开奖与更新提醒时播放轻柔提示音', default: true
    },
    {
      path: 'notifications.vibration', category: 'notifications', type: 'switch',
      label: '震动反馈', desc: '底部导航与提醒时提供触觉反馈', default: true
    },
    {
      path: 'notifications.marketing', category: 'notifications', type: 'switch',
      label: '活动与更新推送', desc: '开启后提示本地版本更新（远程推送需接入 APNs/FCM）', default: false
    },
    {
      path: 'privacy.hideExcluded', category: 'privacy', type: 'switch',
      label: '隐藏已排除号码', desc: '主页筛选结果中不展示已排除号码', default: false
    },
    {
      path: 'privacy.blurBackground', category: 'privacy', type: 'switch',
      label: '后台模糊内容', desc: '应用切到后台时模糊页面内容', default: false
    },
    {
      path: 'privacy.shareStats', category: 'privacy', type: 'switch',
      label: '匿名使用统计', desc: '预留：允许收集匿名使用数据以改进体验（尚未启用）', default: true
    },
    {
      path: 'privacy.keepHistory', category: 'privacy', type: 'switch',
      label: '保留本地历史记录', desc: '关闭后将停止写入新的本地历史缓存', default: true
    },
    {
      path: 'appearance.theme', category: 'appearance', type: 'segmented',
      label: '主题模式', desc: '跟随系统或手动指定明暗主题', default: 'system',
      options: [
        { value: 'system', label: '跟随系统' },
        { value: 'light', label: '浅色' },
        { value: 'dark', label: '深色' }
      ]
    },
    {
      path: 'appearance.accent', category: 'appearance', type: 'segmented',
      label: '强调色', desc: '仅作用于设置页内按钮与高亮', default: 'blue',
      options: [
        { value: 'blue', label: '蓝色' },
        { value: 'green', label: '绿色' },
        { value: 'purple', label: '紫色' }
      ]
    },
    {
      path: 'appearance.fontSize', category: 'appearance', type: 'segmented',
      label: '字号', desc: '调整设置页文字大小', default: 'md',
      options: [
        { value: 'sm', label: '小' },
        { value: 'md', label: '标准' },
        { value: 'lg', label: '大' }
      ]
    },
    {
      path: 'appearance.bgGradient', category: 'appearance', type: 'segmented',
      label: '底色渐变', desc: '为整个应用背景选择柔和渐变方案（默认保持纯色）', default: 'none',
      options: [
        { value: 'none', label: '纯色' },
        { value: 'cool', label: '冷色调' },
        { value: 'warm', label: '暖色调' },
        { value: 'morandi', label: '莫兰迪' },
        { value: 'sakura', label: '樱花粉' },
        { value: 'ocean', label: '海洋蓝' },
        { value: 'custom', label: '自定义图片' }
      ]
    },
    {
      path: 'appearance.bgImageUrl', category: 'appearance', type: 'text',
      label: '自定义背景图片 URL', desc: '支持网络图片地址（http/https）或留空后通过下方「上传图片」按钮从本机选择',
      default: '',
      // 上传上限为 1.5MB 图片，base64 后约 2,097,152 字符；上限必须覆盖它，
      // 否则刷新时 _loadSaved 的 _isValidValue 会判定非法并回退为空，背景图丢失
      placeholder: 'https://example.com/image.jpg', maxLength: 2200000,
      validate: function(value) {
        const text = String(value || '').trim();
        if(!text) return '';
        // 允许 http/https URL 或 data:base64（本地上传产物）
        if(/^https?:\/\//i.test(text)) return '';
        if(/^data:image\//i.test(text)) return '';
        return '仅支持 http(s) 图片 URL 或本地图片数据';
      }
    },
    {
      path: 'locale.language', category: 'locale', type: 'select',
      label: '语言', desc: '界面示例文案使用的语言', default: 'zh-CN',
      options: [
        { value: 'zh-CN', label: '简体中文' },
        { value: 'zh-TW', label: '繁體中文' },
        { value: 'en', label: 'English' }
      ]
    },
    {
      path: 'locale.timezone', category: 'locale', type: 'select',
      label: '时区', desc: '预留：开奖时间与日期按此时区展示（尚未启用）', default: 'Asia/Shanghai',
      options: [
        { value: 'Asia/Shanghai', label: '中国标准时间 (UTC+8)' },
        { value: 'Asia/Hong_Kong', label: '香港时间 (UTC+8)' },
        { value: 'Asia/Taipei', label: '台北时间 (UTC+8)' },
        { value: 'UTC', label: '协调世界时 (UTC)' }
      ]
    },
    {
      path: 'locale.dateFormat', category: 'locale', type: 'segmented',
      label: '日期格式', desc: '预留：选择日期展示格式（尚未启用）', default: 'YYYY-MM-DD',
      options: [
        { value: 'YYYY-MM-DD', label: '2026-11-30' },
        { value: 'DD/MM/YYYY', label: '30/11/2026' },
        { value: 'MM/DD/YYYY', label: '11/30/2026' }
      ]
    },
    {
      path: 'general.startPage', category: 'general', type: 'segmented',
      label: '启动页面', desc: '打开应用时默认进入的页面', default: 'filter',
      options: [
        { value: 'filter', label: '主页' },
        { value: 'analysis', label: '广播' },
        { value: 'random', label: '资料' }
      ]
    },
    {
      path: 'general.autoRefresh', category: 'general', type: 'switch',
      label: '自动刷新', desc: '预留：定时获取最新开奖数据（尚未启用）', default: true
    },
    {
      path: 'general.refreshInterval', category: 'general', type: 'select',
      label: '刷新间隔', desc: '预留：自动刷新时两请求之间的间隔（尚未启用）', default: '30',
      options: [
        { value: '15', label: '15 秒' },
        { value: '30', label: '30 秒' },
        { value: '60', label: '60 秒' }
      ]
    },
    {
      path: 'general.reduceMotion', category: 'general', type: 'switch',
      label: '减少动态效果', desc: '降低过渡与动画强度', default: false
    }
  ],

  _draft: null,
  _saved: null,
  _initialized: false,

  /**
   * 初始化：加载已保存设置并生成草稿（幂等）
   * @returns {Object} 草稿快照
   */
  init: () => {
    if(BusinessSettings._initialized) return BusinessSettings._draft;
    BusinessSettings._saved = BusinessSettings._loadSaved();
    BusinessSettings._draft = Utils.deepClone(BusinessSettings._saved);
    BusinessSettings._initialized = true;
    return BusinessSettings._draft;
  },

  /**
   * @returns {Array} 分类列表副本
   */
  getCategories: () => BusinessSettings.CATEGORIES.slice(),

  /**
   * @param {string} [categoryId] - 分类 id，缺省返回全部
   * @returns {Array} 设置项列表
   */
  getFields: (categoryId) => {
    if(!categoryId) return BusinessSettings._FIELDS.slice();
    return BusinessSettings._FIELDS.filter(function(field) {
      return field.category === categoryId;
    });
  },

  /**
   * @param {string} path - 设置项路径
   * @returns {Object|null} 设置项定义
   */
  getField: (path) => {
    for(let i = 0; i < BusinessSettings._FIELDS.length; i++) {
      if(BusinessSettings._FIELDS[i].path === path) return BusinessSettings._FIELDS[i];
    }
    return null;
  },

  /**
   * @returns {Object} 当前草稿
   */
  getDraft: () => BusinessSettings.init(),

  /**
   * @returns {Object} 已保存快照
   */
  getSaved: () => {
    BusinessSettings.init();
    return BusinessSettings._saved;
  },

  /**
   * @param {string} path - 设置项路径
   * @returns {any} 草稿中的值
   */
  getValue: (path) => BusinessSettings._getPath(BusinessSettings.init(), path),

  /**
   * @param {string} path - 设置项路径
   * @param {string} value - 选项值
   * @returns {string} 选项展示文案
   */
  getOptionLabel: (path, value) => {
    const field = BusinessSettings.getField(path);
    if(!field || !field.options) return String(value == null ? '' : value);
    for(let i = 0; i < field.options.length; i++) {
      if(field.options[i].value === value) return field.options[i].label;
    }
    return String(value == null ? '' : value);
  },

  /**
   * 更新草稿中的单个设置项
   * @param {string} path - 设置项路径
   * @param {any} rawValue - 原始值
   * @returns {boolean} 是否更新成功
   */
  update: (path, rawValue) => {
    const field = BusinessSettings.getField(path);
    if(!field) return false;
    if(!BusinessSettings._isValidValue(field, rawValue)) return false;
    BusinessSettings.init();
    BusinessSettings._setPath(BusinessSettings._draft, path, BusinessSettings._normalize(field, rawValue));
    return true;
  },

  /**
   * 校验单个设置项
   * @param {string} path - 设置项路径
   * @returns {{ ok: boolean, message: string }}
   */
  validateField: (path) => {
    const field = BusinessSettings.getField(path);
    if(!field) return { ok: true, message: '' };
    if(typeof field.validate !== 'function') return { ok: true, message: '' };
    const message = field.validate(BusinessSettings.getValue(path)) || '';
    return { ok: !message, message: message };
  },

  /**
   * 校验全部设置项
   * @returns {{ ok: boolean, errors: Array }}
   */
  validateAll: () => {
    const errors = [];
    BusinessSettings._FIELDS.forEach(function(field) {
      const result = BusinessSettings.validateField(field.path);
      if(!result.ok) {
        errors.push({ path: field.path, category: field.category, message: result.message });
      }
    });
    return { ok: errors.length === 0, errors: errors };
  },

  /**
   * @returns {boolean} 草稿与已保存是否存在差异
   */
  isDirty: () => {
    BusinessSettings.init();
    return JSON.stringify(BusinessSettings._draft) !== JSON.stringify(BusinessSettings._saved);
  },

  /**
   * @returns {number} 未保存的设置项数量
   */
  getDirtyCount: () => {
    BusinessSettings.init();
    let count = 0;
    BusinessSettings._FIELDS.forEach(function(field) {
      const draftValue = BusinessSettings._getPath(BusinessSettings._draft, field.path);
      const savedValue = BusinessSettings._getPath(BusinessSettings._saved, field.path);
      if(draftValue !== savedValue) count++;
    });
    return count;
  },

  /**
   * @returns {Array<string>} 存在未保存修改的分类 id
   */
  getDirtyCategoryIds: () => {
    BusinessSettings.init();
    const ids = [];
    BusinessSettings._FIELDS.forEach(function(field) {
      const draftValue = BusinessSettings._getPath(BusinessSettings._draft, field.path);
      const savedValue = BusinessSettings._getPath(BusinessSettings._saved, field.path);
      if(draftValue !== savedValue && ids.indexOf(field.category) < 0) ids.push(field.category);
    });
    return ids;
  },

  /**
   * 保存草稿（先校验，再写本地存储）
   * @returns {{ ok: boolean, message: string, errors: Array }}
   */
  save: () => {
    const check = BusinessSettings.validateAll();
    if(!check.ok) {
      return { ok: false, message: check.errors[0].message, errors: check.errors };
    }
    const payload = {
      version: BusinessSettings.VERSION,
      values: Utils.deepClone(BusinessSettings._draft)
    };
    let written = false;
    try {
      written = Storage.set(Storage.KEYS.USER_SETTINGS, payload);
    } catch(e) {
      console.error('设置保存失败', e);
    }
    if(!written) {
      return { ok: false, message: '保存失败，请检查浏览器存储空间后重试', errors: [] };
    }
    BusinessSettings._saved = Utils.deepClone(BusinessSettings._draft);
    return { ok: true, message: '设置已保存', errors: [] };
  },

  /**
   * 立即提交单个设置项（开关 / 选项类控件使用）
   * 只校验并写入该项，其他未保存的草稿仍保持待保存状态
   * @param {string} path - 设置项路径
   * @returns {{ ok: boolean, message: string }}
   */
  commitField: (path) => {
    const field = BusinessSettings.getField(path);
    if(!field) return { ok: false, message: '设置项不存在' };
    const check = BusinessSettings.validateField(path);
    if(!check.ok) return { ok: false, message: check.message };
    BusinessSettings.init();
    const previous = Utils.deepClone(BusinessSettings._getPath(BusinessSettings._saved, path));
    const nextValue = Utils.deepClone(BusinessSettings._getPath(BusinessSettings._draft, path));
    BusinessSettings._setPath(BusinessSettings._saved, path, nextValue);
    let written = false;
    try {
      written = Storage.set(Storage.KEYS.USER_SETTINGS, {
        version: BusinessSettings.VERSION,
        values: Utils.deepClone(BusinessSettings._saved)
      });
    } catch(e) {
      console.error('设置自动保存失败', e);
    }
    if(!written) {
      // 回滚已写入的 _saved，并同步回滚 _draft，避免草稿与已保存快照不一致
      // 导致 isDirty() 为 true、状态栏残留"未保存"提示
      BusinessSettings._setPath(BusinessSettings._saved, path, previous);
      BusinessSettings._setPath(BusinessSettings._draft, path, previous);
      return { ok: false, message: '自动保存失败，请稍后重试' };
    }
    return { ok: true, message: '' };
  },

  /**
   * 撤销全部未保存修改
   * @returns {boolean} 是否执行
   */
  discard: () => {
    BusinessSettings.init();
    BusinessSettings._draft = Utils.deepClone(BusinessSettings._saved);
    return true;
  },

  /**
   * 将指定分类恢复为默认值（仅草稿，需保存后生效）
   * @param {string} categoryId - 分类 id
   * @returns {number} 恢复的设置项数量
   */
  resetCategory: (categoryId) => {
    BusinessSettings.init();
    let changed = 0;
    BusinessSettings._FIELDS.forEach(function(field) {
      if(field.category !== categoryId) return;
      const current = BusinessSettings._getPath(BusinessSettings._draft, field.path);
      if(current !== field.default) {
        BusinessSettings._setPath(BusinessSettings._draft, field.path, Utils.deepClone(field.default));
        changed++;
      }
    });
    return changed;
  },

  /**
   * 一键恢复全部默认值并立即保存
   * @returns {{ ok: boolean, message: string }}
   */
  restoreDefaults: () => {
    BusinessSettings.init();
    const defaults = BusinessSettings.buildDefaults();
    // 保留当前账号资料字段，恢复默认仅重置应用偏好
    if (BusinessSettings._saved && BusinessSettings._saved.account) {
      defaults.account = Utils.deepClone(BusinessSettings._saved.account);
    }
    let written = false;
    try {
      written = Storage.set(Storage.KEYS.USER_SETTINGS, {
        version: BusinessSettings.VERSION,
        values: defaults
      });
    } catch(e) {
      console.error('恢复默认设置失败', e);
    }
    if(!written) {
      return { ok: false, message: '恢复失败，请稍后重试' };
    }
    BusinessSettings._saved = Utils.deepClone(defaults);
    BusinessSettings._draft = Utils.deepClone(defaults);
    return { ok: true, message: '已恢复默认设置' };
  },

  /**
   * 扩展接口：注册新的设置分类
   * @param {{ id: string, label: string, icon?: string, desc?: string }} category - 分类定义
   * @returns {boolean} 是否注册成功
   */
  registerCategory: (category) => {
    if(!category || typeof category.id !== 'string' || !category.id) return false;
    if(!category.label) return false;
    if(BusinessSettings._getCategory(category.id)) return false;
    BusinessSettings.CATEGORIES.push({
      id: category.id,
      label: category.label,
      icon: category.icon || 'fa-solid fa-gear',
      desc: category.desc || ''
    });
    return true;
  },

  /**
   * 扩展接口：注册新的设置项（默认值会同步写入草稿与已保存快照）
   * @param {Object} field - 设置项定义，需包含 path / category / type / label / default
   * @returns {boolean} 是否注册成功
   */
  registerItem: (field) => {
    if(!field || typeof field.path !== 'string' || field.path.indexOf('.') < 0) return false;
    if(!field.label || !field.type) return false;
    if(!BusinessSettings._getCategory(field.category)) return false;
    if(BusinessSettings.getField(field.path)) return false;
    BusinessSettings._FIELDS.push(field);
    if(BusinessSettings._initialized) {
      const defaultClone = Utils.deepClone(field.default);
      BusinessSettings._setPath(BusinessSettings._draft, field.path, defaultClone);
      BusinessSettings._setPath(BusinessSettings._saved, field.path, Utils.deepClone(field.default));
    }
    return true;
  },

  /**
   * @returns {Object} 全部默认值
   */
  buildDefaults: () => {
    const values = {};
    BusinessSettings._FIELDS.forEach(function(field) {
      BusinessSettings._setPath(values, field.path, Utils.deepClone(field.default));
    });
    return values;
  },

  /**
   * 读取并校验本地设置，非法值回退默认值
   * @private
   * @returns {Object} 已保存快照
   */
  _loadSaved: () => {
    const defaults = BusinessSettings.buildDefaults();
    let raw = null;
    try {
      raw = Storage.get(Storage.KEYS.USER_SETTINGS, null);
    } catch(e) {
      console.warn('设置读取失败，使用默认值', e);
    }
    if(!raw || typeof raw !== 'object' || !raw.values || typeof raw.values !== 'object') {
      return defaults;
    }
    BusinessSettings._FIELDS.forEach(function(field) {
      const value = BusinessSettings._getPath(raw.values, field.path);
      if(BusinessSettings._isValidValue(field, value)) {
        BusinessSettings._setPath(defaults, field.path, BusinessSettings._normalize(field, value));
      }
    });
    return defaults;
  },

  /**
   * @private
   * @param {string} categoryId - 分类 id
   * @returns {Object|null}
   */
  _getCategory: (categoryId) => {
    for(let i = 0; i < BusinessSettings.CATEGORIES.length; i++) {
      if(BusinessSettings.CATEGORIES[i].id === categoryId) return BusinessSettings.CATEGORIES[i];
    }
    return null;
  },

  /**
   * @private
   * @param {Object} field - 设置项定义
   * @param {any} value - 待校验值
   * @returns {boolean}
   */
  _isValidValue: (field, value) => {
    if(field.type === 'switch') return typeof value === 'boolean';
    if(field.type === 'text' || field.type === 'email') {
      return typeof value === 'string' && value.length <= (field.maxLength || 200);
    }
    if(field.type === 'segmented' || field.type === 'select') {
      return !!BusinessSettings._getOption(field, value);
    }
    return false;
  },

  /**
   * @private
   * @param {Object} field - 设置项定义
   * @param {any} value - 合法值
   * @returns {any} 规范化后的值
   */
  _normalize: (field, value) => {
    if(field.type === 'switch') return value === true;
    if(field.type === 'text' || field.type === 'email') {
      return String(value).slice(0, field.maxLength || 200);
    }
    const option = BusinessSettings._getOption(field, value);
    return option ? option.value : field.default;
  },

  /**
   * @private
   * @param {Object} field - 设置项定义
   * @param {any} value - 选项值
   * @returns {Object|null}
   */
  _getOption: (field, value) => {
    if(!field.options) return null;
    for(let i = 0; i < field.options.length; i++) {
      if(field.options[i].value === value) return field.options[i];
    }
    return null;
  },

  /**
   * @private
   */
  _getPath: (target, path) => {
    const parts = path.split('.');
    let current = target;
    for(let i = 0; i < parts.length; i++) {
      if(current === null || typeof current !== 'object') return undefined;
      current = current[parts[i]];
    }
    return current;
  },

  /**
   * @private
   */
  _setPath: (target, path, value) => {
    const parts = path.split('.');
    let current = target;
    for(let i = 0; i < parts.length - 1; i++) {
      if(!current[parts[i]] || typeof current[parts[i]] !== 'object') current[parts[i]] = {};
      current = current[parts[i]];
    }
    current[parts[parts.length - 1]] = value;
  }
};

window.BusinessSettings = BusinessSettings;
