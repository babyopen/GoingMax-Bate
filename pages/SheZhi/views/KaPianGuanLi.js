/**
 * 视图层：设置页 — 主页卡片管理面板
 * @namespace ViewCardMgrPanel
 *
 * 职责：
 *   - 以与设置页一致的 .ios-section / .ios-card 毛玻璃风格渲染折叠管理面板
 *   - 支持内置/自定义卡片显隐开关（隐藏时清空残留筛选）、排序（首尾禁用箭头）
 *   - 支持内置卡片自定义 6 个操作按钮显隐
 *   - 支持一键恢复默认顺序/显隐/按钮配置（保留自定义卡片）
 *   - 自定义卡片编辑器：高级分组标识折叠、内联错误提示、快捷预设 + 1-49 选号
 */
const ViewCardMgrPanel = {
  ROOT_ID: 'cardMgrRoot',
  LIST_ID: 'cardMgrList',
  MODAL_ID: 'cardMgrModal',
  NUM_MODAL_ID: 'cardMgrNumModal',
  BUILTIN_MODAL_ID: 'cardMgrBuiltinModal',

  _draft: null,
  _builtinDraft: null,
  _numTagIdx: null,
  _numSet: null,
  _collapsed: true,

  /** 挂载到设置页容器（紧跟「账号设置」分组之后） */
  mount: (container) => {
    if (!container) return;
    const oldRoot = document.getElementById(ViewCardMgrPanel.ROOT_ID);
    if (oldRoot) oldRoot.remove();
    const oldList = document.getElementById(ViewCardMgrPanel.LIST_ID);
    if (oldList) oldList.remove();

    const section = document.createElement('section');
    section.id = ViewCardMgrPanel.ROOT_ID;
    section.className = 'ios-section card-mgr-section';
    section.setAttribute('aria-labelledby', 'settings-section-cards');

    ViewCardMgrPanel._insertSection(container, section);
    ViewCardMgrPanel.renderRoot();
    ViewCardMgrPanel.renderList();
    ViewCardMgrPanel.ensureModals();
  },

  /** 把管理面板插入设置页：优先紧跟「账号设置」分组之后 */
  _insertSection: (container, section) => {
    const sections = container.querySelector('.settings-sections');
    const accountSection = sections && sections.querySelector('[aria-labelledby="settings-section-account"]');
    if (sections && accountSection) {
      sections.insertBefore(section, accountSection.nextSibling);
    } else if (sections && sections.parentNode) {
      sections.parentNode.insertBefore(section, sections);
    } else {
      const body = container.querySelector('[data-settings-body]');
      if (body) body.insertBefore(section, body.firstChild);
      else container.appendChild(section);
    }
  },

  /** 渲染分组头 + 毛玻璃卡片容器 */
  renderRoot: () => {
    const section = document.getElementById(ViewCardMgrPanel.ROOT_ID);
    if (!section) return;
    section.innerHTML = '';
    section.classList.toggle('collapsed', ViewCardMgrPanel._collapsed);

    const head = document.createElement('div');
    head.className = 'ios-section-head';
    head.innerHTML = '<h2 class="ios-section-title" id="settings-section-cards">主页卡片管理</h2>'
      + '<p class="ios-section-desc">控制主页卡片显示、排序、按钮与自定义卡片</p>';
    section.appendChild(head);

    const card = document.createElement('div');
    card.className = 'ios-card card-mgr';
    card.classList.toggle('collapsed', ViewCardMgrPanel._collapsed);

    card.appendChild(ViewCardMgrPanel._buildToggleBtn());

    if (!ViewCardMgrPanel._collapsed) {
      card.appendChild(ViewCardMgrPanel._buildToolbar());
    }

    const list = document.createElement('div');
    list.className = 'card-mgr-list';
    list.id = ViewCardMgrPanel.LIST_ID;
    card.appendChild(list);

    section.appendChild(card);
  },

  /** 折叠 / 展开标题行（左侧图标 + 文字，右侧显示计数摘要 + 右对齐箭头） */
  _buildToggleBtn: () => {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'card-mgr-toggle';
    toggle.setAttribute('data-action', 'cardMgrToggleCollapsed');
    toggle.setAttribute('aria-expanded', String(!ViewCardMgrPanel._collapsed));
    toggle.setAttribute('aria-controls', ViewCardMgrPanel.LIST_ID);

    const icon = document.createElement('span');
    icon.className = 'ios-icon';
    icon.style.color = '#007AFF';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<i class="fa-solid fa-sliders"></i>';

    const title = document.createElement('span');
    title.className = 'card-mgr-toggle-title';
    title.textContent = ViewCardMgrPanel._collapsed ? '展开管理主页卡片' : '收起管理面板';

    const summary = document.createElement('span');
    summary.className = 'card-mgr-summary';
    summary.id = 'cardMgrSummary';
    summary.textContent = ViewCardMgrPanel._formatSummary();

    const arrow = document.createElement('i');
    arrow.className = 'fa-solid fa-chevron-down card-mgr-toggle-arrow';
    arrow.setAttribute('aria-hidden', 'true');

    toggle.append(icon, title, summary, arrow);
    return toggle;
  },

  /** 生成显示计数摘要文案 */
  _formatSummary: () => {
    BusinessCardManager.init();
    const cards = BusinessCardManager.getCards();
    const total = cards.length;
    const hidden = cards.filter(c => c.visible === false).length;
    const shown = total - hidden;
    return hidden > 0 ? (shown + '/' + total + ' 显示 · ' + hidden + ' 已隐藏') : (total + '/' + total + ' 显示中');
  },

  /** 刷新折叠条右侧计数摘要 */
  _updateSummary: () => {
    const el = document.getElementById('cardMgrSummary');
    if (el) el.textContent = ViewCardMgrPanel._formatSummary();
  },

  /** 展开态操作栏：新建卡片 + 恢复默认 */
  _buildToolbar: () => {
    const bar = document.createElement('div');
    bar.className = 'card-mgr-toolbar';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-primary btn-sm';
    addBtn.setAttribute('data-action', 'cardMgrOpenEditor');
    addBtn.setAttribute('data-id', '');
    addBtn.textContent = '+ 新建卡片';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn btn-ghost btn-sm';
    resetBtn.setAttribute('data-action', 'cardMgrResetDefaults');
    resetBtn.textContent = '恢复默认';

    bar.appendChild(addBtn);
    bar.appendChild(resetBtn);
    return bar;
  },

  /** 渲染卡片列表 */
  renderList: () => {
    const list = document.getElementById(ViewCardMgrPanel.LIST_ID);
    if (!list) return;
    list.innerHTML = '';
    BusinessCardManager.init();
    const cards = BusinessCardManager.getCards();
    cards.forEach((card, idx) => {
      list.appendChild(ViewCardMgrPanel._buildItem(card, idx, cards.length));
    });
    ViewCardMgrPanel._updateSummary();
  },

  /** 构建单个列表项 */
  _buildItem: (card, idx, total) => {
    const item = document.createElement('div');
    item.className = 'card-mgr-item' + (card.visible === false ? ' is-hidden' : '');
    item.setAttribute('data-id', card.id);

    const main = document.createElement('div');
    main.className = 'card-mgr-item-main';
    const name = document.createElement('span');
    name.className = 'card-mgr-name';
    name.textContent = card.name;
    const badge = document.createElement('span');
    badge.className = 'card-mgr-badge' + (card.type === 'custom' ? ' badge-custom' : '');
    badge.textContent = card.type === 'custom' ? '自定义' : '内置';
    main.append(name, badge);
    item.append(main, ViewCardMgrPanel._buildItemActions(card, idx, total));
    return item;
  },

  /** 构建列表项右侧操作区（开关 + 排序 + 编辑/删除） */
  _buildItemActions: (card, idx, total) => {
    const actions = document.createElement('div');
    actions.className = 'card-mgr-item-actions';
    actions.append(
      ViewCardMgrPanel._buildSwitch(card),
      ViewCardMgrPanel._buildIconBtn('cardMgrMoveUp', card.id, '↑', '上移', idx === 0),
      ViewCardMgrPanel._buildIconBtn('cardMgrMoveDown', card.id, '↓', '下移', idx === total - 1)
    );
    if (card.type === 'custom') {
      actions.appendChild(ViewCardMgrPanel._buildIconBtn('cardMgrEdit', card.id, '✎', '编辑'));
      actions.appendChild(ViewCardMgrPanel._buildIconBtn('cardMgrDelete', card.id, '✕', '删除'));
    } else {
      actions.appendChild(ViewCardMgrPanel._buildIconBtn('cardMgrEditBuiltin', card.id, '✎', '自定义按钮'));
    }
    return actions;
  },

  /** 显隐开关（iOS 绿色） */
  _buildSwitch: (card) => {
    const label = document.createElement('label');
    label.className = 'switch switch-sm';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('data-action', 'cardMgrToggleVisible');
    input.setAttribute('data-id', card.id);
    input.checked = card.visible !== false;
    const slider = document.createElement('span');
    slider.className = 'slider';
    label.appendChild(input);
    label.appendChild(slider);
    return label;
  },

  /** 图标按钮 */
  _buildIconBtn: (action, id, text, title, disabled) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card-mgr-iconbtn';
    btn.setAttribute('data-action', action);
    btn.setAttribute('data-id', id);
    btn.setAttribute('title', title);
    btn.setAttribute('aria-label', title);
    if (disabled) btn.disabled = true;
    btn.textContent = text;
    return btn;
  },

  /** 确保弹层 DOM 存在 */
  ensureModals: () => {
    ViewCardMgrPanel._ensureModal(ViewCardMgrPanel.MODAL_ID, 'card-mgr-modal');
    ViewCardMgrPanel._ensureModal(ViewCardMgrPanel.NUM_MODAL_ID, 'card-mgr-modal');
    ViewCardMgrPanel._ensureModal(ViewCardMgrPanel.BUILTIN_MODAL_ID, 'card-mgr-modal');
  },

  _ensureModal: (id, cls) => {
    let m = document.getElementById(id);
    if (m) return m;
    m = document.createElement('div');
    m.id = id;
    m.className = cls;
    document.body.appendChild(m);
    return m;
  },

  /** 打开内置卡片按钮自定义弹窗 */
  openBuiltinEditor: (id) => {
    const card = BusinessCardManager.getCard(id);
    if (!card || card.type !== 'builtin') return;
    ViewCardMgrPanel._builtinDraft = {
      id: card.id,
      name: card.name,
      buttons: Object.assign(
        { lock: true, mark: true, select: true, invert: true, batch: true, clear: true },
        card.buttons || {}
      )
    };
    const modal = document.getElementById(ViewCardMgrPanel.BUILTIN_MODAL_ID);
    if (!modal) return;
    let html = '<div class="card-mgr-modal-box">';
    html += '<div class="card-mgr-modal-head"><h3>「' + Utils.escapeHtml(card.name) + '」操作按钮</h3>';
    html += '<button type="button" class="card-mgr-close" data-action="cardMgrCancelBuiltin" aria-label="关闭">✕</button></div>';
    html += '<div class="card-mgr-form"><fieldset class="cmf-fieldset"><legend>选择在主页卡片右上角显示的按钮</legend><div class="cmf-btns">';
    BusinessCardManager.BUTTON_DEFS.forEach(def => {
      const on = ViewCardMgrPanel._builtinDraft.buttons[def.key] !== false;
      html += '<label class="cmf-btn-check"><input type="checkbox" data-action="cardMgrToggleBuiltinBtn" data-key="' + def.key + '"' + (on ? ' checked' : '') + '><span>' + def.label + '</span></label>';
    });
    html += '</div></fieldset></div>';
    html += '<div class="card-mgr-modal-foot"><button type="button" class="btn btn-ghost" data-action="cardMgrCancelBuiltin">取消</button>';
    html += '<button type="button" class="btn btn-primary" data-action="cardMgrSaveBuiltin">保存</button></div>';
    html += '</div>';
    modal.innerHTML = html;
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.BUILTIN_MODAL_ID, true);
  },

  toggleBuiltinBtn: (key) => {
    if (!ViewCardMgrPanel._builtinDraft) return;
    ViewCardMgrPanel._builtinDraft.buttons[key] = !ViewCardMgrPanel._builtinDraft.buttons[key];
  },

  saveBuiltinEditor: () => {
    const d = ViewCardMgrPanel._builtinDraft;
    if (!d) return;
    const res = BusinessCardManager.updateBuiltinButtons(d.id, d.buttons);
    if (!res.ok) {
      Toast.show(res.message || '保存失败');
      return;
    }
    ViewCardMgrPanel._builtinDraft = null;
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.BUILTIN_MODAL_ID, false);
    ViewCardManager.applyToHome();
    Toast.show('已更新「' + d.name + '」按钮');
  },

  cancelBuiltinEditor: () => {
    ViewCardMgrPanel._builtinDraft = null;
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.BUILTIN_MODAL_ID, false);
  },

  /** 打开编辑弹层：id 为空 = 新增 */
  openEditor: (id) => {
    const card = id ? BusinessCardManager.getCard(id) : null;
    if (id && (!card || card.type !== 'custom')) return;
    ViewCardMgrPanel._draft = card
      ? JSON.parse(JSON.stringify(card))
      : { name: '', group: BusinessCardManager.generateGroup(),
          buttons: { lock: true, mark: true, select: true, invert: true, batch: false, clear: true },
          tags: [] };
    ViewCardMgrPanel._renderEditor();
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.MODAL_ID, true);
  },

  /** 渲染编辑表单（分组标识收进高级设置，新增内联错误条） */
  _renderEditor: () => {
    const modal = document.getElementById(ViewCardMgrPanel.MODAL_ID);
    if (!modal || !ViewCardMgrPanel._draft) return;
    const d = ViewCardMgrPanel._draft;
    const title = d.id ? '编辑卡片' : '新建卡片';
    let html = '<div class="card-mgr-modal-box">';
    html += '<div class="card-mgr-modal-head"><h3>' + Utils.escapeHtml(title) + '</h3>';
    html += '<button type="button" class="card-mgr-close" data-action="cardMgrCancel" aria-label="关闭">✕</button></div>';
    html += '<div class="card-mgr-form">';
    html += '<label class="cmf-field"><span>卡片名称</span><input id="cmf-name" maxlength="12" placeholder="例如：家野特选" value="' + Utils.escapeHtml(d.name) + '"></label>';
    html += '<fieldset class="cmf-fieldset"><legend>显示按钮（可多选）</legend><div class="cmf-btns">';
    BusinessCardManager.BUTTON_DEFS.forEach(def => {
      const on = d.buttons && d.buttons[def.key];
      html += '<label class="cmf-btn-check"><input type="checkbox" data-action="cardMgrToggleBtn" data-key="' + def.key + '"' + (on ? ' checked' : '') + '><span>' + def.label + '</span></label>';
    });
    html += '</div></fieldset><fieldset class="cmf-fieldset"><legend>标签与号码</legend>';
    html += '<div class="cmf-tags" id="cmf-tags"></div>';
    html += '<button type="button" class="btn btn-ghost btn-sm" data-action="cardMgrAddTag">+ 添加标签</button></fieldset>';
    html += '<details class="cmf-advanced"><summary>高级设置（分组标识）</summary>';
    html += '<label class="cmf-field" style="margin-top:8px"><span>分组标识</span><input id="cmf-group" value="' + Utils.escapeHtml(d.group) + '"><em>系统自动生成，一般无需修改</em></label>';
    html += '</details>';
    html += '<div class="cmf-error" id="cmf-error" role="alert"></div>';
    html += '</div>';
    html += '<div class="card-mgr-modal-foot"><button type="button" class="btn btn-ghost" data-action="cardMgrCancel">取消</button>';
    html += '<button type="button" class="btn btn-primary" data-action="cardMgrSave">保存</button></div>';
    html += '</div>';
    modal.innerHTML = html;
    ViewCardMgrPanel._renderTags();
  },

  _setEditorError: (msg) => {
    const el = document.getElementById('cmf-error');
    if (el) el.textContent = msg || '';
  },

  /** 渲染标签编辑行（重绘前同步输入值回草稿） */
  _renderTags: () => {
    const box = document.getElementById('cmf-tags');
    if (!box || !ViewCardMgrPanel._draft) return;
    box.querySelectorAll('.cmf-tag-value').forEach((inp, i) => {
      if (ViewCardMgrPanel._draft.tags[i]) {
        ViewCardMgrPanel._draft.tags[i].value = String(inp.value || '');
      }
    });
    box.innerHTML = '';
    ViewCardMgrPanel._draft.tags.forEach((tag, idx) => {
      box.appendChild(ViewCardMgrPanel._buildTagRow(tag, idx));
    });
  },

  /** 构建单个标签编辑行 */
  _buildTagRow: (tag, idx) => {
    const row = document.createElement('div');
    row.className = 'cmf-tag-row';
    row.setAttribute('data-idx', String(idx));
    const valInput = document.createElement('input');
    valInput.type = 'text';
    valInput.placeholder = '标签值';
    valInput.value = tag.value;
    valInput.className = 'cmf-tag-value';
    valInput.setAttribute('data-idx', String(idx));
    const numBtn = document.createElement('button');
    numBtn.type = 'button';
    numBtn.className = 'btn btn-ghost btn-sm';
    numBtn.setAttribute('data-action', 'cardMgrOpenNums');
    numBtn.setAttribute('data-idx', String(idx));
    numBtn.textContent = '选号 (' + (tag.nums ? tag.nums.length : 0) + ')';
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'card-mgr-iconbtn';
    del.setAttribute('data-action', 'cardMgrRemoveTag');
    del.setAttribute('data-idx', String(idx));
    del.setAttribute('title', '删除标签');
    del.textContent = '✕';
    row.appendChild(valInput);
    row.appendChild(numBtn);
    row.appendChild(del);
    return row;
  },

  /** 打开号码选择弹层 */
  openNums: (tagIdx) => {
    const draft = ViewCardMgrPanel._draft;
    if (!draft || !draft.tags[tagIdx]) return;
    ViewCardMgrPanel._numTagIdx = tagIdx;
    ViewCardMgrPanel._numSet = new Set(draft.tags[tagIdx].nums || []);
    ViewCardMgrPanel._renderNumModal();
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.NUM_MODAL_ID, true);
  },

  /** 渲染号码选择弹层 */
  _renderNumModal: () => {
    const modal = document.getElementById(ViewCardMgrPanel.NUM_MODAL_ID);
    if (!modal) return;
    let html = '<div class="card-mgr-modal-box"><div class="card-mgr-modal-head"><h3>选择关联号码</h3>';
    html += '<button type="button" class="card-mgr-close" data-action="cardMgrCancelNums" aria-label="关闭">✕</button></div>';
    html += '<div class="card-mgr-presets"><span>快捷预设：</span>';
    BusinessCardManager.PRESETS.forEach(p => {
      html += '<button type="button" class="btn btn-ghost btn-xs" data-action="cardMgrApplyPreset" data-preset="' + p.key + '">' + Utils.escapeHtml(p.label) + '</button>';
    });
    html += '</div><div class="card-mgr-numgrid" id="cmf-numgrid"></div>';
    html += '<div class="card-mgr-modal-foot"><span class="cmf-num-count">已选 0 个</span>';
    html += '<button type="button" class="btn btn-ghost" data-action="cardMgrCancelNums">取消</button>';
    html += '<button type="button" class="btn btn-primary" data-action="cardMgrConfirmNums">确定</button></div></div>';
    modal.innerHTML = html;
    ViewCardMgrPanel._renderNumGrid();
  },

  /** 渲染 1-49 号码网格 */
  _renderNumGrid: () => {
    const grid = document.getElementById('cmf-numgrid');
    if (!grid) return;
    grid.innerHTML = '';
    const set = ViewCardMgrPanel._numSet || new Set();
    for (let n = 1; n <= 49; n++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmf-num' + (set.has(n) ? ' on' : '');
      btn.setAttribute('data-action', 'cardMgrToggleNum');
      btn.setAttribute('data-num', String(n));
      btn.textContent = String(n);
      grid.appendChild(btn);
    }
    ViewCardMgrPanel._updateNumCount();
  },

  _updateNumCount: () => {
    const el = document.querySelector('#' + ViewCardMgrPanel.NUM_MODAL_ID + ' .cmf-num-count');
    if (el) el.textContent = '已选 ' + (ViewCardMgrPanel._numSet ? ViewCardMgrPanel._numSet.size : 0) + ' 个';
  },

  toggleNum: (num) => {
    if (!ViewCardMgrPanel._numSet) ViewCardMgrPanel._numSet = new Set();
    const n = Number(num);
    if (ViewCardMgrPanel._numSet.has(n)) ViewCardMgrPanel._numSet.delete(n);
    else ViewCardMgrPanel._numSet.add(n);
    const btn = document.querySelector('#' + ViewCardMgrPanel.NUM_MODAL_ID + ' [data-num="' + n + '"]');
    if (btn) btn.classList.toggle('on');
    ViewCardMgrPanel._updateNumCount();
  },

  applyPreset: (presetKey) => {
    if (!ViewCardMgrPanel._numSet) ViewCardMgrPanel._numSet = new Set();
    const before = ViewCardMgrPanel._numSet.size;
    BusinessCardManager.getPresetNums(presetKey).forEach(n => ViewCardMgrPanel._numSet.add(n));
    const added = ViewCardMgrPanel._numSet.size - before;
    ViewCardMgrPanel._renderNumGrid();
    if (added > 0) Toast.show('已追加 ' + added + ' 个号码');
  },

  confirmNums: () => {
    const draft = ViewCardMgrPanel._draft;
    const idx = ViewCardMgrPanel._numTagIdx;
    if (draft && draft.tags[idx] && ViewCardMgrPanel._numSet) {
      draft.tags[idx].nums = Array.from(ViewCardMgrPanel._numSet).sort((a, b) => a - b);
    }
    ViewCardMgrPanel._numSet = null;
    ViewCardMgrPanel._numTagIdx = null;
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.NUM_MODAL_ID, false);
    ViewCardMgrPanel._renderTags();
    ViewCardMgrPanel._setEditorError('');
  },

  cancelNums: () => {
    ViewCardMgrPanel._numSet = null;
    ViewCardMgrPanel._numTagIdx = null;
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.NUM_MODAL_ID, false);
  },

  toggleBtn: (key) => {
    const d = ViewCardMgrPanel._draft;
    if (!d || !d.buttons) return;
    d.buttons[key] = !d.buttons[key];
  },

  addTag: () => {
    const d = ViewCardMgrPanel._draft;
    if (!d) return;
    d.tags.push({ value: '', label: '', nums: [] });
    ViewCardMgrPanel._renderTags();
    ViewCardMgrPanel._setEditorError('');
  },

  removeTag: (idx) => {
    const d = ViewCardMgrPanel._draft;
    if (!d || !d.tags[idx]) return;
    d.tags.splice(idx, 1);
    ViewCardMgrPanel._renderTags();
  },

  save: () => {
    const d = ViewCardMgrPanel._draft;
    if (!d) return;
    const nameEl = document.getElementById('cmf-name');
    const groupEl = document.getElementById('cmf-group');
    const patch = {
      name: nameEl ? nameEl.value : d.name,
      group: (groupEl && groupEl.value.trim()) ? groupEl.value.trim() : d.group,
      buttons: d.buttons,
      tags: ViewCardMgrPanel._collectTagsFromDom(d)
    };
    const result = d.id
      ? BusinessCardManager.updateCustomCard(d.id, patch)
      : BusinessCardManager.addCustomCard(patch);
    if (!result.ok) {
      ViewCardMgrPanel._setEditorError(result.message);
      return;
    }
    ViewCardMgrPanel._draft = null;
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.MODAL_ID, false);
    ViewCardMgrPanel._refreshHome(true);
    Toast.show('已保存');
  },

  _collectTagsFromDom: (d) => {
    const inputs = document.querySelectorAll('#cmf-tags .cmf-tag-value');
    const tags = [];
    inputs.forEach((inp, i) => {
      const draftTag = (d.tags && d.tags[i]) ? d.tags[i] : { nums: [] };
      const v = String(inp.value || '').trim();
      tags.push({ value: v, label: v, nums: draftTag.nums || [] });
    });
    return tags;
  },

  _refreshHome: (withRender) => {
    ViewCardMgrPanel.renderList();
    ViewCardManager.applyToHome();
    if (withRender) Render.renderAll();
  },

  cancelEditor: () => {
    ViewCardMgrPanel._draft = null;
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.MODAL_ID, false);
  },

  toggleCollapsed: () => {
    ViewCardMgrPanel._collapsed = !ViewCardMgrPanel._collapsed;
    ViewCardMgrPanel.renderRoot();
    if (!ViewCardMgrPanel._collapsed) {
      ViewCardMgrPanel.renderList();
    }
  },

  resetDefaults: () => {
    GIONGBETA_CONFIRM_MODAL.show('确定恢复所有内置卡片的默认顺序、显示状态与操作按钮？\n自定义卡片将被保留', (ok) => {
      if (!ok) return;
      BusinessCardManager.resetToDefault();
      ViewCardMgrPanel._refreshHome(true);
      Toast.show('已恢复内置卡片默认配置');
    });
  },

  _handlers: {
    cardMgrToggleCollapsed: () => ViewCardMgrPanel.toggleCollapsed(),
    cardMgrOpenEditor: (el) => ViewCardMgrPanel.openEditor(el.getAttribute('data-id') || ''),
    cardMgrResetDefaults: () => ViewCardMgrPanel.resetDefaults(),
    cardMgrToggleVisible: (el) => {
      const id = el.getAttribute('data-id');
      const card = BusinessCardManager.getCard(id);
      const res = BusinessCardManager.toggleVisible(id);
      ViewCardMgrPanel._refreshHome(true);
      if (res && !res.visible && res.clearedCount > 0 && card) {
        Toast.show('已隐藏「' + card.name + '」并清除 ' + res.clearedCount + ' 个已选条件');
      }
    },
    cardMgrMoveUp: (el) => {
      if (BusinessCardManager.moveCard(el.getAttribute('data-id'), -1)) {
        ViewCardMgrPanel._refreshHome(false);
      }
    },
    cardMgrMoveDown: (el) => {
      if (BusinessCardManager.moveCard(el.getAttribute('data-id'), 1)) {
        ViewCardMgrPanel._refreshHome(false);
      }
    },
    cardMgrEdit: (el) => ViewCardMgrPanel.openEditor(el.getAttribute('data-id')),
    cardMgrEditBuiltin: (el) => ViewCardMgrPanel.openBuiltinEditor(el.getAttribute('data-id')),
    cardMgrToggleBuiltinBtn: (el) => ViewCardMgrPanel.toggleBuiltinBtn(el.getAttribute('data-key')),
    cardMgrSaveBuiltin: () => ViewCardMgrPanel.saveBuiltinEditor(),
    cardMgrCancelBuiltin: () => ViewCardMgrPanel.cancelBuiltinEditor(),
    cardMgrDelete: (el) => {
      const id = el.getAttribute('data-id');
      GIONGBETA_CONFIRM_MODAL.show('确定删除该自定义卡片？', (ok) => {
        if (!ok) return;
        BusinessCardManager.deleteCustomCard(id);
        ViewCardMgrPanel._refreshHome(true);
      });
    },
    cardMgrAddTag: () => ViewCardMgrPanel.addTag(),
    cardMgrRemoveTag: (el) => ViewCardMgrPanel.removeTag(Number(el.getAttribute('data-idx'))),
    cardMgrOpenNums: (el) => ViewCardMgrPanel.openNums(Number(el.getAttribute('data-idx'))),
    cardMgrToggleNum: (el) => ViewCardMgrPanel.toggleNum(el.getAttribute('data-num')),
    cardMgrApplyPreset: (el) => ViewCardMgrPanel.applyPreset(el.getAttribute('data-preset')),
    cardMgrConfirmNums: () => ViewCardMgrPanel.confirmNums(),
    cardMgrCancelNums: () => ViewCardMgrPanel.cancelNums(),
    cardMgrToggleBtn: (el) => ViewCardMgrPanel.toggleBtn(el.getAttribute('data-key')),
    cardMgrSave: () => ViewCardMgrPanel.save(),
    cardMgrCancel: () => ViewCardMgrPanel.cancelEditor()
  },

  handle: (action, el) => {
    const fn = ViewCardMgrPanel._handlers[action];
    if (typeof fn === 'function') fn(el);
  },

  _showModal: (id, show) => {
    const m = document.getElementById(id);
    if (m) m.classList.toggle('active', show);
  }
};

window.ViewCardMgrPanel = ViewCardMgrPanel;
