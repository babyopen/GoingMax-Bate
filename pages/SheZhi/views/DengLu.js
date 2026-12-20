/**
 * 视图层：登录门禁页 + 账户资料编辑弹窗
 * @namespace ViewAuth
 *
 * 职责：
 *   1) 未登录时显示全屏毛玻璃登录门禁页
 *      - 本地模式（CONFIG.AUTH_MODE='local'）：邮箱 + 密码，首次登录自动在本机建号
 *      - 云端模式（'supabase'）：邮箱 / 手机号 + 密码，支持注册切换
 *   2) 提供 Apple 账户风格的设置页卡片头像同步与编辑弹窗
 *   3) 头像图片支持本地选择并通过 canvas 压缩为 256×256 JPEG dataURL
 *
 * 红线：不做业务校验/网络请求（委托 BusinessAuth），事件统一经 event.js 调度
 */
const ViewAuth = {
  GATE_ID: 'authGate',
  MODAL_ID: 'accountEditModal',

  _mode: 'email', // 'email' | 'phone'（仅云端模式使用）
  _isSignUp: false, // 仅云端模式使用
  _busy: false,
  _draftAvatarUrl: '',
  _draftAvatarShape: 'circle',

  /** 挂载登录门禁 DOM（幂等） */
  mountGate: () => {
    let gate = document.getElementById(ViewAuth.GATE_ID);
    if (!gate) {
      gate = document.createElement('div');
      gate.id = ViewAuth.GATE_ID;
      gate.className = 'auth-gate hidden';
      gate.setAttribute('role', 'dialog');
      gate.setAttribute('aria-modal', 'true');
      gate.setAttribute('aria-label', '账号登录');
      document.body.appendChild(gate);
    }
    ViewAuth.renderGate();
    return gate;
  },

  /** 显示 / 隐藏登录门禁 */
  showGate: (show) => {
    const gate = ViewAuth.mountGate();
    gate.classList.toggle('hidden', !show);
    if (show) {
      ViewAuth.renderGate();
    }
  },

  /** 渲染登录门禁内容 */
  renderGate: () => {
    const gate = document.getElementById(ViewAuth.GATE_ID);
    if (!gate) return;
    const local = BusinessAuth.isLocalMode();
    gate.innerHTML = '<div class="auth-gate-card">'
      + ViewAuth._brandHtml(local)
      + '<div class="auth-gate-form">'
      + [
        local ? ViewAuth._localBannerHtml() : ViewAuth._configBannerHtml(),
        local ? '' : ViewAuth._modeSegmentHtml(),
        ViewAuth._identifierFieldHtml(local),
        ViewAuth._passwordFieldHtml(),
        '<div class="auth-error" id="authErrorMsg" role="alert"></div>',
        ViewAuth._submitButtonHtml(),
        local ? '' : ViewAuth._switchRowHtml()
      ].join('')
      + '</div>'
      + '</div>';
  },

  /** 品牌区（标题 / 副标题） */
  _brandHtml: (local) => {
    const title = (local || !ViewAuth._isSignUp) ? '登录 MiniMax' : '创建 MiniMax 账号';
    const sub = local
      ? '账号仅保存在本机，不上传云端'
      : (ViewAuth._isSignUp ? '使用邮箱或手机号注册后即可使用' : '登录后即可使用全部功能并同步资料');
    return '<div class="auth-brand">'
      + '<div class="auth-brand-icon" aria-hidden="true">M</div>'
      + '<h1 class="auth-brand-title">' + Utils.escapeHtml(title) + '</h1>'
      + '<p class="auth-brand-sub">' + Utils.escapeHtml(sub) + '</p>'
      + '</div>';
  },

  /** 本地模式提示条 */
  _localBannerHtml: () => {
    return '<div class="auth-config-banner">'
      + '本地登录模式：账号仅保存在本机，首次登录自动创建。'
      + '</div>';
  },

  /** 未配置 Supabase 时的提示条（仅云端模式） */
  _configBannerHtml: () => {
    if (BusinessAuth.isConfigured()) return '';
    return '<div class="auth-config-banner">'
      + '尚未填入 Supabase 配置：请在 <code>core/config.js</code> 的 '
      + '<code>CONFIG.SUPABASE</code> 中填写 <code>URL</code> 与 <code>ANON_KEY</code>。'
      + '</div>';
  },

  /** 邮箱 / 手机号切换段（仅云端模式） */
  _modeSegmentHtml: () => {
    const isPhone = ViewAuth._mode === 'phone';
    return '<div class="auth-seg" role="tablist" aria-label="登录方式">'
      + '<button type="button" class="auth-seg-btn' + (!isPhone ? ' active' : '') + '" data-action="authSwitchMode" data-mode="email">邮箱</button>'
      + '<button type="button" class="auth-seg-btn' + (isPhone ? ' active' : '') + '" data-action="authSwitchMode" data-mode="phone">手机号</button>'
      + '</div>';
  },

  /** 账号输入框 */
  _identifierFieldHtml: (local) => {
    const cfg = ViewAuth._identifierCfg(local);
    const nicknameField = ViewAuth._showNicknameField(local) ? ViewAuth._nicknameFieldHtml() : '';
    return nicknameField
      + '<label class="auth-field">'
      + '<span class="auth-field-label">' + cfg.label + '</span>'
      + '<input class="auth-input" id="authIdentifierInput" type="' + cfg.type + '" placeholder="' + cfg.placeholder + '"'
      + ' autocomplete="' + cfg.autocomplete + '" inputmode="' + cfg.inputMode + '"'
      + ' autocapitalize="' + cfg.autocapitalize + '" autocorrect="off" spellcheck="false">'
      + '</label>';
  },

  /** 账号输入框配置（本地模式固定邮箱；云端模式按邮箱/手机号切换） */
  _identifierCfg: (local) => {
    const isPhone = !local && ViewAuth._mode === 'phone';
    return {
      isPhone: isPhone,
      label: isPhone ? '手机号（含区号）' : '邮箱地址',
      placeholder: isPhone ? '例如 +85361234567 或 +8613800138000' : 'you@example.com',
      type: isPhone ? 'tel' : 'email',
      autocomplete: isPhone ? 'tel' : 'email',
      // 移动端输入属性：邮箱禁止自动大写/自动纠错，避免登录失败
      inputMode: isPhone ? 'tel' : 'email',
      autocapitalize: isPhone ? 'off' : 'none'
    };
  },

  /** 是否展示昵称输入框（仅云端模式注册态） */
  _showNicknameField: (local) => !local && ViewAuth._isSignUp,

  /** 昵称输入框（仅云端模式注册态） */
  _nicknameFieldHtml: () => {
    return '<label class="auth-field">'
      + '<span class="auth-field-label">昵称（可选）</span>'
      + '<input class="auth-input" id="authNicknameInput" type="text" maxlength="20" placeholder="例如：Open Baby" autocomplete="nickname">'
      + '</label>';
  },

  /** 密码输入框 */
  _passwordFieldHtml: () => {
    const local = BusinessAuth.isLocalMode();
    const placeholder = (local || ViewAuth._isSignUp) ? '至少 8 位字符' : '请输入密码';
    const autocomplete = (local || ViewAuth._isSignUp) ? 'new-password' : 'current-password';
    return '<label class="auth-field">'
      + '<span class="auth-field-label">密码</span>'
      + '<input class="auth-input" id="authPasswordInput" type="password" placeholder="' + placeholder + '"'
      + ' autocomplete="' + autocomplete + '" autocapitalize="none" autocorrect="off" spellcheck="false">'
      + '</label>';
  },

  /** 提交按钮 */
  _submitButtonHtml: () => {
    return '<button type="button" class="auth-submit-btn" data-action="authSubmit"'
      + (ViewAuth._busy ? ' disabled' : '') + '>' + Utils.escapeHtml(ViewAuth._submitLabel()) + '</button>';
  },

  /** 登录 / 注册切换行（仅云端模式） */
  _switchRowHtml: () => {
    return '<div class="auth-switch-row">'
      + (ViewAuth._isSignUp ? '已有账号？' : '还没有账号？')
      + '<button type="button" class="auth-switch-link" data-action="authToggleSignUp">'
      + (ViewAuth._isSignUp ? '返回登录' : '立即注册')
      + '</button>'
      + '</div>';
  },

  /** 设置错误提示 */
  setError: (msg) => {
    const el = document.getElementById('authErrorMsg');
    if (el) el.textContent = msg || '';
  },

  /** 切换邮箱 / 手机号模式 */
  switchMode: (mode) => {
    ViewAuth._mode = mode === 'phone' ? 'phone' : 'email';
    ViewAuth.renderGate();
  },

  /** 切换登录 / 注册 */
  toggleSignUp: () => {
    ViewAuth._isSignUp = !ViewAuth._isSignUp;
    ViewAuth.renderGate();
  },

  /** 提交按钮文案 */
  _submitLabel: () => {
    if (ViewAuth._busy) return ViewAuth._isSignUp ? '正在注册…' : '正在登录…';
    return ViewAuth._isSignUp ? '注册并进入' : '登录';
  },

  /** 读取表单值 */
  _readField: (id) => {
    const el = document.getElementById(id);
    return el ? el.value : '';
  },

  /** 更新提交按钮状态 */
  _setSubmitState: () => {
    const btn = document.querySelector('#authGate .auth-submit-btn');
    if (!btn) return;
    btn.disabled = ViewAuth._busy;
    btn.textContent = ViewAuth._submitLabel();
  },

  /** 提交登录 / 注册 */
  submit: async () => {
    if (ViewAuth._busy) return;
    const identifier = ViewAuth._readField('authIdentifierInput');
    const password = ViewAuth._readField('authPasswordInput');
    const nickname = ViewAuth._readField('authNicknameInput');
    const isSignUp = !BusinessAuth.isLocalMode() && ViewAuth._isSignUp;

    ViewAuth._busy = true;
    ViewAuth.setError('');
    ViewAuth._setSubmitState();

    const res = isSignUp
      ? await BusinessAuth.signUp({ mode: ViewAuth._mode, identifier, password, nickname })
      : await BusinessAuth.signInWithPassword({ mode: ViewAuth._mode, identifier, password });

    ViewAuth._busy = false;
    ViewAuth._setSubmitState();

    if (!res.ok) {
      ViewAuth.setError(res.error || '操作失败');
      return;
    }
    ViewAuth._handleAuthSuccess(res, isSignUp);
  },

  /** 认证成功后的处理 */
  _handleAuthSuccess: (res, isSignUp) => {
    if (res.needsConfirm) {
      Toast.show(res.message || '请查收确认消息后登录');
      ViewAuth._isSignUp = false;
      ViewAuth.renderGate();
      return;
    }

    ViewAuth.showGate(false);
    if (typeof ViewSettings !== 'undefined' && ViewSettings.refreshAccountCard) {
      ViewSettings.refreshAccountCard();
    }
    Toast.show(ViewAuth._successToast(res, isSignUp));
  },

  /** 登录成功提示文案 */
  _successToast: (res, isSignUp) => {
    if (BusinessAuth.isLocalMode()) {
      return res.created ? '已在本机创建账号，欢迎使用' : '欢迎回来';
    }
    return isSignUp ? '注册并登录成功' : '欢迎回来';
  },

  /** 打开账号资料编辑弹窗 */
  openEditor: () => {
    const profile = BusinessAuth.getDisplayProfile();
    ViewAuth._draftAvatarUrl = profile.avatarUrl || '';
    ViewAuth._draftAvatarShape = profile.avatarShape || 'circle';

    let modal = document.getElementById(ViewAuth.MODAL_ID);
    if (!modal) {
      modal = document.createElement('div');
      modal.id = ViewAuth.MODAL_ID;
      modal.className = 'account-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', '编辑账号资料');
      document.body.appendChild(modal);
    }

    modal.innerHTML = ViewAuth._editorHtml(profile);
    ViewAuth._bindShapeSelect();
    modal.classList.add('active');
  },

  /** 资料弹窗整体结构 */
  _editorHtml: (profile) => {
    return '<div class="account-modal-box">'
      + ViewAuth._editorHeadHtml()
      + '<div class="account-modal-body">'
      + ViewAuth._editorAvatarHtml(profile)
      + ViewAuth._editorFieldsHtml(profile)
      + '</div>'
      + ViewAuth._editorFootHtml()
      + '</div>';
  },

  /** 资料弹窗头部 */
  _editorHeadHtml: () => {
    return '<div class="account-modal-head">'
      + '<h3>账号与个人资料</h3>'
      + '<button type="button" class="card-mgr-close" data-action="accountCloseEditor" aria-label="关闭">✕</button>'
      + '</div>';
  },

  /** 资料弹窗头像区 */
  _editorAvatarHtml: (profile) => {
    const avatarInner = ViewAuth._draftAvatarUrl
      ? '<img src="' + Utils.escapeHtml(ViewAuth._draftAvatarUrl) + '" alt="头像预览">'
      : Utils.escapeHtml(profile.initial);
    return '<div class="account-avatar-editor">'
      + '<div class="apple-avatar' + (ViewAuth._draftAvatarShape === 'rounded' ? ' rounded' : '') + '" id="accountAvatarPreview">' + avatarInner + '</div>'
      + '<div class="account-avatar-actions">'
      + '<button type="button" class="btn-mini" data-action="accountUploadAvatar"><i class="fa-solid fa-upload" aria-hidden="true"></i> 上传头像</button>'
      + '<button type="button" class="btn-mini" data-action="accountClearAvatar"><i class="fa-solid fa-xmark" aria-hidden="true"></i> 移除</button>'
      + '</div>'
      + '</div>'
      + '<div class="account-readonly-id">当前登录账号：' + Utils.escapeHtml(profile.identifier || '未绑定') + '</div>';
  },

  /** 资料弹窗表单区 */
  _editorFieldsHtml: (profile) => {
    const modeOptions = BusinessAuth.DISPLAY_MODES.map(m => (
      '<option value="' + m.value + '"' + (profile.displayMode === m.value ? ' selected' : '') + '>'
      + Utils.escapeHtml(m.label) + '</option>'
    )).join('');
    const shapeOptions = BusinessAuth.AVATAR_SHAPES.map(s => (
      '<option value="' + s.value + '"' + (ViewAuth._draftAvatarShape === s.value ? ' selected' : '') + '>'
      + Utils.escapeHtml(s.label) + '</option>'
    )).join('');

    return ViewAuth._editorField('昵称',
      '<input class="auth-input" id="accountNicknameInput" type="text" maxlength="20" value="' + Utils.escapeHtml(profile.nickname) + '">')
      + ViewAuth._editorField('头像样式',
        '<select class="account-select" id="accountAvatarShapeSelect" data-action-change="accountPreviewShape">' + shapeOptions + '</select>')
      + ViewAuth._editorField('副标题展示方式',
        '<select class="account-select" id="accountDisplayModeSelect">' + modeOptions + '</select>')
      + ViewAuth._editorField('账户标签文案',
        '<input class="auth-input" id="accountLabelInput" type="text" maxlength="24" placeholder="例如：MiniMax 账户" value="' + Utils.escapeHtml(profile.accountLabel) + '">')
      + ViewAuth._editorField('自定义副标题 / 个性签名',
        '<input class="auth-input" id="accountBioInput" type="text" maxlength="48" placeholder="选填，展示在昵称下方" value="' + Utils.escapeHtml(profile.customBio) + '">');
  },

  /** 资料弹窗单个字段 */
  _editorField: (label, controlHtml) => {
    return '<label class="auth-field" style="margin-bottom:0">'
      + '<span class="auth-field-label">' + Utils.escapeHtml(label) + '</span>'
      + controlHtml
      + '</label>';
  },

  /** 资料弹窗底部按钮 */
  _editorFootHtml: () => {
    const submitLabel = BusinessAuth.isLocalMode() ? '保存到本机' : '保存并同步';
    return '<div class="account-modal-foot">'
      + '<button type="button" class="btn account-btn-danger" data-action="accountSignOut">退出登录</button>'
      + '<button type="button" class="btn account-btn-ghost" data-action="accountCloseEditor">取消</button>'
      + '<button type="button" class="btn account-btn-primary" data-action="accountSaveProfile">' + submitLabel + '</button>'
      + '</div>';
  },

  /** 绑定头像样式下拉框 */
  _bindShapeSelect: () => {
    const shapeSel = document.getElementById('accountAvatarShapeSelect');
    if (!shapeSel) return;
    shapeSel.addEventListener('change', () => {
      ViewAuth._draftAvatarShape = shapeSel.value === 'rounded' ? 'rounded' : 'circle';
      ViewAuth._updateAvatarPreview();
    });
  },

  /** 关闭资料编辑弹窗 */
  closeEditor: () => {
    const modal = document.getElementById(ViewAuth.MODAL_ID);
    if (modal) modal.classList.remove('active');
  },

  /** 刷新编辑弹窗内头像预览 */
  _updateAvatarPreview: () => {
    const el = document.getElementById('accountAvatarPreview');
    if (!el) return;
    el.classList.toggle('rounded', ViewAuth._draftAvatarShape === 'rounded');
    if (ViewAuth._draftAvatarUrl) {
      el.innerHTML = '<img src="' + Utils.escapeHtml(ViewAuth._draftAvatarUrl) + '" alt="头像预览">';
      return;
    }
    const nick = ViewAuth._readField('accountNicknameInput');
    const fallback = BusinessAuth.getDisplayProfile().initial;
    el.textContent = nick.trim() ? nick.trim().slice(0, 1).toUpperCase() : fallback;
  },

  /** 选择并压缩本地头像图片 */
  uploadAvatar: () => {
    const input = ViewAuth._ensureFileInput();
    // 复用同一 input：先移除上次监听再绑定，避免 addEventListener 累积重复触发
    if (input._avatarChangeHandler) input.removeEventListener('change', input._avatarChangeHandler);
    input._avatarChangeHandler = () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        Toast.show('请选择 5MB 以内的图片');
        return;
      }
      ViewAuth._readAvatarFile(file);
    };
    input.addEventListener('change', input._avatarChangeHandler);
    input.click();
  },

  /** 获取（必要时创建）头像文件选择控件 */
  _ensureFileInput: () => {
    let input = document.getElementById('accountAvatarFileInput');
    if (!input) {
      input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.id = 'accountAvatarFileInput';
      input.style.display = 'none';
      document.body.appendChild(input);
    }
    return input;
  },

  /** 读取头像文件并压缩 */
  _readAvatarFile: (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        ViewAuth._draftAvatarUrl = ViewAuth._compressAvatar(img);
        ViewAuth._updateAvatarPreview();
      };
      img.onerror = () => Toast.show('无法读取该图片，请换一张');
      img.src = String(reader.result || '');
    };
    reader.onerror = () => Toast.show('图片读取失败');
    reader.readAsDataURL(file);
  },

  /** 压缩头像为 256×256 JPEG dataURL */
  _compressAvatar: (img) => {
    const maxSize = 256;
    const canvas = document.createElement('canvas');
    const ratio = Math.min(img.width, img.height) || 1;
    const sx = (img.width - ratio) / 2;
    const sy = (img.height - ratio) / 2;
    canvas.width = maxSize;
    canvas.height = maxSize;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, sy, ratio, ratio, 0, 0, maxSize, maxSize);
    return canvas.toDataURL('image/jpeg', 0.82);
  },

  /** 移除自定义头像 */
  clearAvatar: () => {
    ViewAuth._draftAvatarUrl = '';
    ViewAuth._updateAvatarPreview();
  },

  /** 保存资料（本地模式写入本机账号表，云端模式同步到 user_metadata） */
  saveProfile: async () => {
    const res = await BusinessAuth.updateProfile({
      nickname: ViewAuth._readField('accountNicknameInput'),
      displayMode: ViewAuth._readField('accountDisplayModeSelect'),
      accountLabel: ViewAuth._readField('accountLabelInput'),
      customBio: ViewAuth._readField('accountBioInput'),
      avatarShape: ViewAuth._readField('accountAvatarShapeSelect') === 'rounded' ? 'rounded' : 'circle',
      avatarUrl: ViewAuth._draftAvatarUrl
    });

    if (!res.ok) {
      Toast.show(res.error || '保存失败');
      return;
    }

    ViewAuth.closeEditor();
    if (typeof ViewSettings !== 'undefined' && ViewSettings.refreshAccountCard) {
      ViewSettings.refreshAccountCard();
    }
    Toast.show(res.message || '资料已保存');
  },

  /** 退出登录确认 */
  confirmSignOut: () => {
    GIONGBETA_CONFIRM_MODAL.show('确定退出当前账号？退出后需重新登录才能使用', async (ok) => {
      if (!ok) return;
      ViewAuth.closeEditor();
      await BusinessAuth.signOut();
      ViewAuth._isSignUp = false;
      ViewAuth.showGate(true);
      Toast.show('已退出登录');
    });
  },

  /** action 统一分发 */
  handle: (action, el) => {
    if (action.indexOf('auth') === 0) {
      ViewAuth._handleGateAction(action, el);
    } else if (action.indexOf('account') === 0) {
      ViewAuth._handleAccountAction(action);
    }
  },

  /** 登录门禁相关动作 */
  _handleGateAction: (action, el) => {
    if (action === 'authSwitchMode') ViewAuth.switchMode(el.getAttribute('data-mode'));
    else if (action === 'authToggleSignUp') ViewAuth.toggleSignUp();
    else if (action === 'authSubmit') ViewAuth.submit();
  },

  /** 账号资料相关动作 */
  _handleAccountAction: (action) => {
    if (action === 'accountOpenEditor') ViewAuth.openEditor();
    else if (action === 'accountCloseEditor') ViewAuth.closeEditor();
    else if (action === 'accountUploadAvatar') ViewAuth.uploadAvatar();
    else if (action === 'accountClearAvatar') ViewAuth.clearAvatar();
    else if (action === 'accountSaveProfile') ViewAuth.saveProfile();
    else if (action === 'accountSignOut') ViewAuth.confirmSignOut();
  }
};

window.ViewAuth = ViewAuth;
