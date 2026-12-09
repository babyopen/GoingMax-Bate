/**
 * 视图层：系统设置页渲染（iOS 分组列表布局）
 * @namespace ViewSettings
 *
 * 职责：根据 BusinessSettings 的 schema 生成设置页 DOM，处理实时主题应用、
 *       未保存状态栏、字段错误提示与头像同步。
 * 红线：不做业务计算、不绑定事件（统一由 event.js 通过 data-action 委托）
 * 依赖方向：视图层 → 业务层 → core
 */
const ViewSettings = {
  HOST_ID: 'profileMinePanel',

  /**
   * 设置项图标与底色（仅演示数据，保持 iOS 设置列表的彩色图标观感）
   */
  FIELD_STYLES: {
    'account.publicProfile': { icon: 'fa-solid fa-id-badge', color: '#FF9500' },
    'notifications.drawAlert': { icon: 'fa-solid fa-bell', color: '#FF3B30' },
    'notifications.sound': { icon: 'fa-solid fa-volume-high', color: '#FF2D55' },
    'notifications.vibration': { icon: 'fa-solid fa-mobile-screen', color: '#AF52DE' },
    'notifications.marketing': { icon: 'fa-solid fa-bullhorn', color: '#007AFF' },
    'privacy.hideExcluded': { icon: 'fa-solid fa-eye-slash', color: '#5856D6' },
    'privacy.blurBackground': { icon: 'fa-solid fa-circle-half-stroke', color: '#5AC8FA' },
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
    ViewSettings.refreshChrome();
    // 2026-12-01：挂载主页卡片管理面板（设置页内独立模块）
    ViewCardMgrPanel.mount(host);
  },

  /**
   * 草稿变化后同步界面（值、头像、状态栏、主题）
   */
  onDraftChanged: function() {
    ViewSettings.refreshValues();
    ViewSettings.refreshChrome();
    ViewSettings.applyAppearance(BusinessSettings.getDraft());
  },

  /**
   * 输入过程中的轻量刷新（不重建输入框，避免光标跳动）
   * @param {string} path - 设置项路径
   */
  onFieldInput: function(path) {
    ViewSettings.refreshChrome();
    ViewSettings.applyAppearance(BusinessSettings.getDraft());
    if(path === 'account.nickname') ViewSettings._syncAvatar();
    ViewSettings.setFieldError(path, '');
  },

  /**
   * 保存成功后同步界面
   */
  onSaved: function() {
    ViewSettings.refreshValues();
    ViewSettings.refreshChrome();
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
   * 刷新未保存状态栏
   */
  refreshChrome: function() {
    const dirty = BusinessSettings.isDirty();
    const bar = document.querySelector('[data-settings-savebar]');
    if(!bar) return;
    bar.classList.toggle('show', dirty);
    const text = bar.querySelector('[data-savebar-text]');
    if(text) text.textContent = '有 ' + BusinessSettings.getDirtyCount() + ' 项未保存的修改';
  },

  /**
   * 应用外观设置（主题 / 强调色 / 字号）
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
      // 自定义图片模式：url 优先，附加半透明白/黑蒙版保证前景文字可读性
      const url = String(bgImageUrl || '').trim();
      if(url) {
        // 通过实际 --bg 颜色亮度判断深/浅色主题（覆盖系统深色自动检测）
        // 计算 --bg 的相对亮度，< 0.5 视为深色
        const bgColor = getComputedStyle(root).getPropertyValue('--bg').trim();
        const isDark = ViewSettings._isDarkColor(bgColor);
        // 深色主题用深色蒙版（0.35），浅色用浅色蒙版（0.25）——保证文字对比度 ≥ 4.5:1 同时让图片清晰可见
        const overlay = isDark ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.25)';
        root.setAttribute('data-app-bg', 'custom');
        root.style.setProperty('--app-bg',
          'linear-gradient(' + overlay + ',' + overlay + '),'
          + 'url("' + url.replace(/"/g, '\\"') + '") center/cover no-repeat fixed');
        return;
      }
      // 无 URL 时回退到纯色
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
        return false; // 无法识别时默认按浅色处理
      }
    }
    // 相对亮度（W3C 简化版）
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
      + ViewSettings._buildResetSectionHtml()
      + '</div></div>'
      + ViewSettings._buildSaveBarHtml()
      + '</div>';
  },

  /**
   * @private
   * @param {Object} category - 分类定义
   * @returns {string} 分组卡片 HTML
   */
  _buildSectionHtml: function(category) {
    if(category.id === 'account') return ViewSettings._buildAccountSectionHtml(category);
    const rows = BusinessSettings.getFields(category.id).map(function(field) {
      return ViewSettings._buildRowHtml(field);
    }).join('');
    return '<section class="ios-section" aria-labelledby="settings-section-' + category.id + '">'
      + ViewSettings._buildSectionHeaderHtml(category)
      + '<div class="ios-card">' + rows + '</div></section>';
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
   * @private
   * @param {Object} category - 账号分类定义
   * @returns {string} 账号卡片（头像 + 昵称/邮箱 + 其余账号设置）
   */
  _buildAccountSectionHtml: function(category) {
    const rows = BusinessSettings.getFields('account').filter(function(field) {
      return field.path !== 'account.nickname' && field.path !== 'account.email';
    }).map(function(field) {
      return ViewSettings._buildRowHtml(field);
    }).join('');
    return '<section class="ios-section" aria-labelledby="settings-section-account">'
      + ViewSettings._buildSectionHeaderHtml(category)
      + '<div class="ios-card">'
      + ViewSettings._buildHeroHtml()
      + rows
      + '</div></section>';
  },

  /**
   * @private
   * @returns {string} 个人资料主行
   */
  _buildHeroHtml: function() {
    const name = String(BusinessSettings.getValue('account.nickname') || '');
    const email = String(BusinessSettings.getValue('account.email') || '');
    const initial = name.trim() ? name.trim().slice(0, 1) : '访';
    return '<div class="ios-row ios-row--hero">'
      + '<div class="ios-avatar" data-settings-avatar aria-hidden="true">'
      + Utils.escapeHtml(initial) + '</div>'
      + '<div class="ios-hero-info">'
      + '<label class="ios-hero-field"><span class="ios-hero-label">昵称</span>'
      + '<input class="ios-hero-name" type="text" value="' + Utils.escapeHtml(name) + '"'
      + ' placeholder="点击设置昵称" maxlength="20" autocomplete="off"'
      + ' data-setting-input="account.nickname" aria-label="昵称">'
      + '<span class="ios-field-error" data-error-for="account.nickname" role="alert"></span></label>'
      + '<label class="ios-hero-field"><span class="ios-hero-label">邮箱</span>'
      + '<input class="ios-hero-mail" type="email" value="' + Utils.escapeHtml(email) + '"'
      + ' placeholder="添加邮箱，用于接收通知" maxlength="64" autocomplete="off"'
      + ' data-setting-input="account.email" aria-label="邮箱">'
      + '<span class="ios-field-error" data-error-for="account.email" role="alert"></span></label>'
      + '</div></div>';
  },

  /**
   * @private
   * @returns {string} 恢复默认分组
   */
  _buildResetSectionHtml: function() {
    return '<section class="ios-section ios-section--reset"><div class="ios-card">'
      + '<button type="button" class="ios-row ios-row--danger" data-action="settingsResetAll">'
      + '恢复所有设置</button>'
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
        row += '<div class="ios-row ios-row--action">'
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
  _buildSaveBarHtml: function() {
    return '<div class="settings-savebar" data-settings-savebar role="status">'
      + '<span class="settings-savebar-text" data-savebar-text>有未保存的修改</span>'
      + '<button type="button" class="settings-btn ghost" data-action="settingsDiscard">撤销</button>'
      + '<button type="button" class="settings-btn primary" data-action="settingsSave">保存</button>'
      + '</div>';
  },

  /**
   * @private
   */
  _syncAvatar: function() {
    const avatar = document.querySelector('[data-settings-avatar]');
    if(!avatar) return;
    const name = String(BusinessSettings.getValue('account.nickname') || '').trim();
    avatar.textContent = name ? name.slice(0, 1) : '访';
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
