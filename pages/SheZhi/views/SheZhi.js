/**
 * 视图层：系统设置页渲染（iOS 分组列表布局）
 * @namespace ViewSettings
 *
 * 职责：根据 BusinessSettings 的 schema 生成设置页 DOM，处理实时主题应用、
 *       背景图片按需显示、预留项折叠、关于版本信息、字段错误提示与账号卡片同步。
 * 红线：不做业务计算、不绑定事件（统一由 event.js 通过 data-action 委托）
 * 依赖方向：视图层 → 业务层 → core
 */
const ViewSettings = {
  HOST_ID: 'profileMinePanel',

  /** 尚未接入真实逻辑的预留设置项（集中折叠到底部，保持主列表清爽） */
  RESERVED_PATHS: [
    'privacy.shareStats',
    'locale.timezone',
    'locale.dateFormat',
    'general.autoRefresh',
    'general.refreshInterval'
  ],

  /**
   * 设置项图标与底色（均在本地 fontawesome.css 子集内）
   */
  FIELD_STYLES: {
    'notifications.drawAlert': { icon: 'fa-solid fa-bell', color: '#FF3B30' },
    'notifications.sound': { icon: 'fa-solid fa-volume-high', color: '#FF2D55' },
    'notifications.vibration': { icon: 'fa-solid fa-mobile-screen', color: '#AF52DE' },
    'notifications.marketing': { icon: 'fa-solid fa-bullhorn', color: '#007AFF' },
    'privacy.hideExcluded': { icon: 'fa-solid fa-eye-slash', color: '#5856D6' },
    'privacy.blurBackground': { icon: 'fa-solid fa-lock', color: '#5AC8FA' },
    'privacy.shareStats': { icon: 'fa-solid fa-chart-simple', color: '#34C759' },
    'privacy.keepHistory': { icon: 'fa-solid fa-clock-rotate-left', color: '#FF9500' },
    'appearance.theme': { icon: 'fa-solid fa-circle-half-stroke', color: '#007AFF' },
    'appearance.accent': { icon: 'fa-solid fa-droplet', color: '#AF52DE' },
    'appearance.fontSize': { icon: 'fa-solid fa-text-height', color: '#00C7BE' },
    'appearance.bgGradient': { icon: 'fa-solid fa-palette', color: '#5AC8FA' },
    'appearance.bgImageUrl': { icon: 'fa-solid fa-image', color: '#FF9500' },
    'locale.language': { icon: 'fa-solid fa-language', color: '#007AFF' },
    'locale.timezone': { icon: 'fa-solid fa-clock', color: '#FF9500' },
    'locale.dateFormat': { icon: 'fa-solid fa-calendar', color: '#34C759' },
    'general.startPage': { icon: 'fa-solid fa-house', color: '#007AFF' },
    'general.autoRefresh': { icon: 'fa-solid fa-arrows-rotate', color: '#34C759' },
    'general.refreshInterval': { icon: 'fa-solid fa-stopwatch', color: '#FF9500' },
    'general.reduceMotion': { icon: 'fa-solid fa-wind', color: '#AF52DE' }
  },

  /** 折叠分组标题图标颜色 */
  SECTION_COLORS: {
    notifications: '#FF3B30',
    privacy: '#5856D6',
    appearance: '#AF52DE',
    locale: '#007AFF',
    general: '#34C759'
  },

  /**
   * 挂载设置页（幂等）
   */
  mount: function() {
    const host = document.getElementById(ViewSettings.HOST_ID);
    if(!host || host.dataset.settingsMounted === '1') return;
    BusinessSettings.init();
    host.dataset.settingsMounted = '1';
    host.classList.add('settings-panel-root');
    host.innerHTML = ViewSettings._buildShellHtml();
    ViewSettings.applyAppearance(BusinessSettings.getDraft());
    // 2026-12-01：挂载主页卡片管理面板（设置页内独立模块）
    ViewCardMgrPanel.mount(host);
  },

  /**
   * 草稿变化后同步界面（值、头像、主题、背景图输入行显隐）
   */
  onDraftChanged: function() {
    ViewSettings.refreshValues();
    ViewSettings.applyAppearance(BusinessSettings.getDraft());
  },

  /**
   * 输入过程中的轻量刷新（不重建输入框，避免光标跳动）
   * @param {string} path - 设置项路径
   */
  onFieldInput: function(path) {
    ViewSettings.applyAppearance(BusinessSettings.getDraft());
    if(path === 'account.nickname') ViewSettings._syncAvatar();
    ViewSettings.setFieldError(path, '');
  },

  /**
   * 保存成功后同步界面
   */
  onSaved: function() {
    ViewSettings.refreshValues();
    ViewSettings.setFieldErrors([]);
    ViewSettings.applyAppearance(BusinessSettings.getSaved());
  },

  /**
   * 将草稿值同步到已渲染控件
   */
  refreshValues: function() {
    BusinessSettings.getFields().forEach(function(field) {
      ViewSettings._syncControl(field);
    });
    ViewSettings._syncAvatar();
  },

  /**
   * 应用外观设置（主题 / 强调色 / 字号 / 背景模式）
   * @param {Object} values - 设置快照
   */
  applyAppearance: function(values) {
    const appearance = (values && values.appearance) ? values.appearance : {};
    const root = document.documentElement;
    if(appearance.theme === 'light' || appearance.theme === 'dark') {
      root.setAttribute('data-theme', appearance.theme);
    } else {
      root.removeAttribute('data-theme');
    }
    // 应用底色渐变方案：none 时移除属性回退到纯色 --bg
    ViewSettings._applyBgGradient(appearance.bgGradient, appearance.bgImageUrl);
    ViewSettings._syncBgImageRowVisibility(appearance.bgGradient);
    const host = document.getElementById(ViewSettings.HOST_ID);
    if(!host) return;
    host.dataset.accent = appearance.accent || 'blue';
    host.dataset.fontScale = appearance.fontSize || 'md';
  },

  /**
   * @private
   * @param {string} bgGradient - 渐变方案 id（none/cool/warm/morandi/sakura/ocean/custom）
   * @param {string} bgImageUrl - 自定义图片 URL（仅 custom 模式使用）
   */
  _applyBgGradient: function(bgGradient, bgImageUrl) {
    const root = document.documentElement;
    if(bgGradient === 'custom') {
      const url = String(bgImageUrl || '').trim();
      if(url) {
        const bgColor = getComputedStyle(root).getPropertyValue('--bg').trim();
        const isDark = ViewSettings._isDarkColor(bgColor);
        const overlay = isDark ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.25)';
        root.setAttribute('data-app-bg', 'custom');
        root.style.setProperty('--app-bg',
          'linear-gradient(' + overlay + ',' + overlay + '),'
          + 'url("' + url.replace(/"/g, '\\"') + '") center/cover no-repeat fixed');
        return;
      }
      root.removeAttribute('data-app-bg');
      root.style.removeProperty('--app-bg');
      return;
    }
    root.style.removeProperty('--app-bg');
    if(bgGradient && bgGradient !== 'none') {
      root.setAttribute('data-app-bg', bgGradient);
    } else {
      root.removeAttribute('data-app-bg');
    }
  },

  /**
   * @private
   * 根据背景模式按需显示自定义背景图片输入与上传行
   * @param {string} bgGradient - 当前渐变模式
   */
  _syncBgImageRowVisibility: function(bgGradient) {
    const show = bgGradient === 'custom';
    document.querySelectorAll('[data-bg-image-row="1"]').forEach(function(el) {
      el.hidden = !show;
    });
  },

  /**
   * @private
   * 根据 CSS 颜色值判断是否为深色（用于选择蒙版色）
   * 支持 #RGB / #RRGGBB / rgb(r,g,b) 格式
   * @param {string} color - CSS 颜色值
   * @returns {boolean} 是否为深色（亮度 < 0.5）
   */
  _isDarkColor: function(color) {
    let r = 0; let g = 0; let b = 0;
    const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
    if(hexMatch) {
      let hex = hexMatch[1];
      if(hex.length === 3) hex = hex.split('').map(c => c + c).join('');
      r = parseInt(hex.substr(0, 2), 16);
      g = parseInt(hex.substr(2, 2), 16);
      b = parseInt(hex.substr(4, 2), 16);
    } else {
      const rgbMatch = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(color.trim());
      if(rgbMatch) {
        r = parseInt(rgbMatch[1], 10);
        g = parseInt(rgbMatch[2], 10);
        b = parseInt(rgbMatch[3], 10);
      } else {
        return false;
      }
    }
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return luminance < 0.5;
  },

  /**
   * 展示单个字段错误
   * @param {string} path - 设置项路径
   * @param {string} message - 错误文案，空字符串表示清除
   */
  setFieldError: function(path, message) {
    const node = document.querySelector('[data-error-for="' + path + '"]');
    if(node) node.textContent = message || '';
    const input = document.querySelector('[data-setting-input="' + path + '"]');
    if(input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
  },

  /**
   * 批量展示校验错误
   * @param {Array} errors - [{ path, message }]
   */
  setFieldErrors: function(errors) {
    document.querySelectorAll('[data-error-for]').forEach(function(node) {
      node.textContent = '';
    });
    document.querySelectorAll('[data-setting-input]').forEach(function(input) {
      input.setAttribute('aria-invalid', 'false');
    });
    (errors || []).forEach(function(err) {
      ViewSettings.setFieldError(err.path, err.message);
    });
  },

  /**
   * 定位并聚焦首个错误字段
   * @param {string} path - 设置项路径
   */
  focusField: function(path) {
    const input = document.querySelector('[data-setting-input="' + path + '"]');
    if(!input) return;
    const details = input.closest('details');
    if(details) details.open = true;
    input.scrollIntoView({ block: 'center' });
    input.focus({ preventScroll: true });
  },

  /**
   * @private
   * @returns {string} 页面骨架 HTML
   */
  _buildShellHtml: function() {
    const sections = BusinessSettings.getCategories().map(function(category) {
      return ViewSettings._buildSectionHtml(category);
    }).join('');
    return '<div class="settings-shell">'
      + '<div class="settings-scroll" data-settings-body>'
      + '<header class="settings-header"><h1 class="settings-title">设置</h1>'
      + '<p class="settings-subtitle">管理账号、外观与使用偏好</p></header>'
      + '<div class="settings-sections">'
      + sections
      + ViewSettings._buildReservedSectionHtml()
      + ViewSettings._buildAboutSectionHtml()
      + ViewSettings._buildResetSectionHtml()
      + '</div></div>'
      + '</div>';
  },

  /**
   * @private
   * @param {Object} category - 分类定义
   * @returns {string} 分组卡片 HTML（跳过尚未启用的预留项，集中收进底部折叠区）
   */
  _buildSectionHtml: function(category) {
    if(category.id === 'account') return ViewSettings._buildAccountSectionHtml(category);
    const fields = BusinessSettings.getFields(category.id).filter(function(field) {
      return ViewSettings.RESERVED_PATHS.indexOf(field.path) < 0;
    });
    if(!fields.length) return '';
    const rows = fields.map(function(field) {
      return ViewSettings._buildRowHtml(field);
    }).join('');
    const color = ViewSettings.SECTION_COLORS[category.id] || '#8E8E93';
    const icon = category.icon || 'fa-solid fa-gear';
    return '<section class="ios-section" aria-labelledby="settings-section-' + category.id + '">'
      + '<div class="ios-card">'
      + '<details class="ios-reserved-details">'
      + '<summary class="ios-reserved-summary" id="settings-section-' + category.id + '">'
      + '<span class="ios-icon" style="color:' + color + '" aria-hidden="true"><i class="' + Utils.escapeHtml(icon) + '"></i></span>'
      + '<span class="ios-row-content">'
      + '<span class="ios-label">' + Utils.escapeHtml(category.label) + '</span>'
      + '<span class="ios-description">' + Utils.escapeHtml(category.desc) + '</span>'
      + '</span>'
      + '<i class="fa-solid fa-chevron-down ios-reserved-arrow" aria-hidden="true"></i>'
      + '</summary>'
      + '<div class="ios-reserved-body">' + rows + '</div>'
      + '</details></div></section>';
  },

  /**
   * @private
   * @returns {string} 尚未启用的预留功能折叠分组
   */
  _buildReservedSectionHtml: function() {
    const fields = ViewSettings.RESERVED_PATHS.map(function(path) {
      return BusinessSettings.getField(path);
    }).filter(Boolean);
    if(!fields.length) return '';
    const rows = fields.map(function(field) {
      return ViewSettings._buildRowHtml(field);
    }).join('');
    return '<section class="ios-section" aria-labelledby="settings-section-reserved">'
      + '<div class="ios-card">'
      + '<details class="ios-reserved-details">'
      + '<summary class="ios-reserved-summary" id="settings-section-reserved">'
      + '<span class="ios-icon" style="color:#8E8E93" aria-hidden="true"><i class="fa-solid fa-gear"></i></span>'
      + '<span class="ios-row-content">'
      + '<span class="ios-label">预留选项（尚未启用）</span>'
      + '<span class="ios-description">含匿名统计、时区、日期格式、自动刷新等 ' + fields.length + ' 项</span>'
      + '</span>'
      + '<i class="fa-solid fa-chevron-down ios-reserved-arrow" aria-hidden="true"></i>'
      + '</summary>'
      + '<div class="ios-reserved-body">' + rows + '</div>'
      + '</details></div></section>';
  },

  /**
   * @private
   * @returns {string} 关于与版本信息分组
   */
  _buildAboutSectionHtml: function() {
    const version = (typeof CONFIG !== 'undefined' && CONFIG.VERSION) ? CONFIG.VERSION : '';
    const label = version ? ('v' + version) : '未知版本';
    return '<section class="ios-section" aria-labelledby="settings-section-about">'
      + '<div class="ios-section-head">'
      + '<h2 class="ios-section-title" id="settings-section-about">关于</h2></div>'
      + '<div class="ios-card">'
      + '<div class="ios-row">'
      + '<span class="ios-icon" style="color:#8E8E93" aria-hidden="true"><i class="fa-solid fa-circle-check"></i></span>'
      + '<div class="ios-row-content">'
      + '<span class="ios-label">MiniMax</span>'
      + '<span class="ios-description">当前应用版本</span>'
      + '</div>'
      + '<span class="ios-about-value">' + Utils.escapeHtml(label) + '</span>'
      + '</div>'
      + '<button type="button" class="ios-row ios-row--link" data-action="settingsCheckUpdate" aria-label="检查应用更新">'
      + '<span class="ios-icon" style="color:#007AFF" aria-hidden="true"><i class="fa-solid fa-arrows-rotate"></i></span>'
      + '<div class="ios-row-content">'
      + '<span class="ios-label">检查更新</span>'
      + '<span class="ios-description">从 GitHub Releases 检查最新版本</span>'
      + '</div>'
      + '<i class="fa-solid fa-chevron-down ios-row-arrow" aria-hidden="true"></i>'
      + '</button>'
      + '</div></section>';
  },

  /**
   * @private
   * @param {Object} category - 分类定义
   * @returns {string} 分组标题 HTML
   */
  _buildSectionHeaderHtml: function(category) {
    return '<div class="ios-section-head">'
      + '<h2 class="ios-section-title" id="settings-section-' + category.id + '">'
      + Utils.escapeHtml(category.label) + '</h2>'
      + '<p class="ios-section-desc">' + Utils.escapeHtml(category.desc) + '</p></div>';
  },

  /**
   * 刷新账号设置顶部卡片（登录、退出、编辑资料后调用）
   */
  refreshAccountCard: function() {
    const hero = document.querySelector('[data-settings-account-hero]');
    if (!hero) return;
    hero.outerHTML = ViewSettings._buildHeroHtml();
  },

  /**
   * @private
   * @param {Object} category - 账号分类定义
   * @returns {string} 账号卡片（仅保留 Apple 账户风格主行；退出登录位于编辑弹窗）
   */
  _buildAccountSectionHtml: function() {
    return '<section class="ios-section" aria-label="账号设置">'
      + '<div class="ios-card">'
      + ViewSettings._buildHeroHtml()
      + '</div></section>';
  },

  /**
   * @private
   * @returns {string} Apple 账户风格个人资料主行
   */
  _buildHeroHtml: function() {
    const profile = (typeof BusinessAuth !== 'undefined' && BusinessAuth.getDisplayProfile)
      ? BusinessAuth.getDisplayProfile()
      : {
          nickname: String(BusinessSettings.getValue('account.nickname') || '访客用户'),
          subtitle: String(BusinessSettings.getValue('account.email') || 'MiniMax 账户'),
          avatarUrl: '',
          avatarShape: 'circle',
          initial: '访'
        };
    const avatarInner = profile.avatarUrl
      ? '<img src="' + Utils.escapeHtml(profile.avatarUrl) + '" alt="用户头像">'
      : Utils.escapeHtml(profile.initial || '访');
    const shapeClass = profile.avatarShape === 'rounded' ? ' rounded' : '';
    return '<button type="button" class="ios-row ios-row--apple-account" data-action="accountOpenEditor" data-settings-account-hero aria-label="编辑账号与个人资料">'
      + '<div class="apple-avatar' + shapeClass + '" data-settings-avatar aria-hidden="true">'
      + avatarInner + '</div>'
      + '<div class="apple-account-meta">'
      + '<span class="apple-account-name">' + Utils.escapeHtml(profile.nickname) + '</span>'
      + '<span class="apple-account-sub">' + Utils.escapeHtml(profile.subtitle) + '</span>'
      + '</div>'
      + '<i class="fa-solid fa-chevron-down apple-account-chevron" aria-hidden="true"></i>'
      + '</button>';
  },

  /**
   * @private
   * @returns {string} 恢复默认分组
   */
  _buildResetSectionHtml: function() {
    return '<section class="ios-section ios-section--reset"><div class="ios-card">'
      + '<button type="button" class="ios-row ios-row--danger" data-action="settingsResetAll">'
      + '恢复默认偏好设置</button>'
      + '</div></section>';
  },

  /**
   * @private
   * @param {Object} field - 设置项定义
   * @returns {string} 设置行 HTML
   */
  _buildRowHtml: function(field) {
    if(field.type === 'switch') return ViewSettings._buildSwitchRow(field);
    if(field.type === 'text' || field.type === 'email') {
      let row = ViewSettings._buildTextRow(field);
      if(field.path === 'appearance.bgImageUrl') {
        const showCustom = BusinessSettings.getValue('appearance.bgGradient') === 'custom';
        const hiddenAttr = showCustom ? '' : ' hidden';
        row = row.replace('<div class="ios-row ios-row--value">', '<div class="ios-row ios-row--value" data-bg-image-row="1"' + hiddenAttr + '>');
        row += '<div class="ios-row ios-row--action" data-bg-image-row="1"' + hiddenAttr + '>'
          + '<span class="ios-row-spacer"></span>'
          + '<button type="button" class="btn-mini" data-action="settingsUploadBgImage" aria-label="从本地上传背景图片">'
          + '<i class="fa-solid fa-upload" aria-hidden="true"></i> 上传图片</button>'
          + '<button type="button" class="btn-mini" data-action="settingsClearBgImage" aria-label="清除自定义背景图片">'
          + '<i class="fa-solid fa-xmark" aria-hidden="true"></i> 清除</button>'
          + '</div>';
      }
      return row;
    }
    return ViewSettings._buildValueRow(field);
  },

  /**
   * @private
   * @param {Object} field - 开关类设置项
   */
  _buildSwitchRow: function(field) {
    const checked = BusinessSettings.getValue(field.path) === true;
    return '<div class="ios-row">'
      + ViewSettings._buildIconHtml(field)
      + ViewSettings._buildFieldContentHtml(field)
      + '<button type="button" class="ios-switch" role="switch"'
      + ' aria-checked="' + (checked ? 'true' : 'false') + '"'
      + ' aria-label="' + Utils.escapeHtml(field.label) + '"'
      + ' aria-describedby="settings-desc-' + field.path + '"'
      + ' data-action="settingsToggle" data-setting="' + field.path + '">'
      + '<span class="ios-switch-thumb"></span></button>'
      + '</div>';
  },

  /**
   * @private
   * @param {Object} field - 选项类设置项（分段 / 下拉统一渲染为右侧取值行）
   */
  _buildValueRow: function(field) {
    const value = BusinessSettings.getValue(field.path);
    const options = (field.options || []).map(function(option) {
      const selected = option.value === value ? ' selected' : '';
      return '<option value="' + Utils.escapeHtml(option.value) + '"' + selected + '>'
        + Utils.escapeHtml(option.label) + '</option>';
    }).join('');
    return '<div class="ios-row ios-row--value">'
      + ViewSettings._buildIconHtml(field)
      + ViewSettings._buildFieldContentHtml(field)
      + '<div class="ios-select-wrap">'
      + '<select class="ios-select" data-setting-input="' + field.path + '"'
      + ' aria-label="' + Utils.escapeHtml(field.label) + '"'
      + ' aria-describedby="settings-desc-' + field.path + '">' + options + '</select>'
      + '<i class="fa-solid fa-chevron-down ios-chevron" aria-hidden="true"></i></div>'
      + '</div>';
  },

  /**
   * @private
   * @param {Object} field - 文本 / 邮箱设置项
   */
  _buildTextRow: function(field) {
    const value = String(BusinessSettings.getValue(field.path) || '');
    const type = field.type === 'email' ? 'email' : 'text';
    return '<div class="ios-row ios-row--value">'
      + ViewSettings._buildIconHtml(field)
      + ViewSettings._buildFieldContentHtml(field)
      + '<input class="ios-inline-input" type="' + type + '"'
      + ' value="' + Utils.escapeHtml(value) + '"'
      + ' placeholder="' + Utils.escapeHtml(field.placeholder || '') + '"'
      + ' maxlength="' + (field.maxLength || 200) + '"'
      + ' data-setting-input="' + field.path + '" autocomplete="off"'
      + ' aria-label="' + Utils.escapeHtml(field.label) + '"'
      + ' aria-describedby="settings-desc-' + field.path + '">'
      + '<span class="ios-field-error" data-error-for="' + field.path + '" role="alert"></span>'
      + '</div>';
  },

  /**
   * @private
   * @param {Object} field - 设置项定义
   * @returns {string} 字段标签与说明 HTML
   */
  _buildFieldContentHtml: function(field) {
    return '<div class="ios-row-content">'
      + '<span class="ios-label">' + Utils.escapeHtml(field.label) + '</span>'
      + '<span class="ios-description" id="settings-desc-' + field.path + '">'
      + Utils.escapeHtml(field.desc) + '</span></div>';
  },

  /**
   * @private
   * @param {Object} field - 设置项定义
   */
  _buildIconHtml: function(field) {
    const style = ViewSettings._fieldStyle(field.path);
    return '<span class="ios-icon" style="color:' + style.color + '" aria-hidden="true">'
      + '<i class="' + style.icon + '"></i></span>';
  },

  /**
   * @private
   * @param {string} path - 设置项路径
   */
  _fieldStyle: function(path) {
    return ViewSettings.FIELD_STYLES[path] || { icon: 'fa-solid fa-gear', color: '#8E8E93' };
  },

  /**
   * @private
   */
  _syncAvatar: function() {
    // 复用完整的账号卡片渲染，避免 textContent 覆盖用户上传的头像图片
    ViewSettings.refreshAccountCard();
  },

  /**
   * @private
   * @param {Object} field - 设置项定义
   */
  _syncControl: function(field) {
    const value = BusinessSettings.getValue(field.path);
    if(field.type === 'switch') {
      const switchEl = document.querySelector('[data-setting="' + field.path + '"]');
      if(switchEl) switchEl.setAttribute('aria-checked', value === true ? 'true' : 'false');
      return;
    }
    const input = document.querySelector('[data-setting-input="' + field.path + '"]');
    if(input && document.activeElement !== input) input.value = String(value || '');
  }
};

window.ViewSettings = ViewSettings;
