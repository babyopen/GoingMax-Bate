/**
 * 视图层：设置页 — 主页卡片管理面板
 * @namespace ViewCardMgrPanel
 *
 * 职责：
 *   - 在设置页渲染卡片列表（显隐开关 / 排序 / 编辑 / 删除）
 *   - 提供添加 / 编辑自定义卡片表单（名称 / 分组 / 6 按钮 / 标签与号码映射）
 *   - 号码选择支持快捷预设 + 手动勾选 1-49
 *   - 所有交互通过 data-action 委托，由 event.js 统一调度到 ViewCardMgrPanel.handle
 *
 * 红线：不做业务计算（校验 / 号码映射 / 持久化由业务层负责）
 * 依赖方向：视图层 → 业务层 (BusinessCardManager) → 主页视图 (ViewCardManager)
 */
const ViewCardMgrPanel = {
  ROOT_ID: 'cardMgrRoot',
  LIST_ID: 'cardMgrList',
  MODAL_ID: 'cardMgrModal',
  NUM_MODAL_ID: 'cardMgrNumModal',

  _draft: null, // 编辑中的卡片草稿
  _numTagIdx: null, // 正在编辑号码的标签索引
  _numSet: null, // 号码编辑临时集合 Set<number>
  _collapsed: true, // 管理面板默认折叠，避免设置页被长列表占用首屏

  /** 挂载到设置页容器（在设置列表之前插入管理模块） */
  mount: (container) => {
    if (!container) return;
    let root = document.getElementById(ViewCardMgrPanel.ROOT_ID);
    if (root) root.remove();
    root = document.createElement('div');
    root.id = ViewCardMgrPanel.ROOT_ID;
    root.className = 'card-mgr';
    const list = document.getElementById(ViewCardMgrPanel.LIST_ID);
    if (list) list.remove();
    ViewCardMgrPanel._insertRoot(root, container);
    ViewCardMgrPanel.renderRoot();
    ViewCardMgrPanel.renderList();
    ViewCardMgrPanel.ensureModals();
  },

  /**
   * @private
   * 把管理面板插入设置页：优先放在「账号设置」分组之后，其次设置内容区顶部，最后追加到容器
   * @param {HTMLElement} root - 管理面板根节点
   * @param {HTMLElement} container - 设置页容器
   */
  _insertRoot: (root, container) => {
    const sections = container.querySelector('.settings-sections');
    const accountSection = sections && sections.querySelector('[aria-labelledby="settings-section-account"]');
    if (sections && accountSection) {
      sections.insertBefore(root, accountSection.nextSibling);
      return;
    }
    if (sections && sections.parentNode) {
      sections.parentNode.insertBefore(root, sections);
      return;
    }
    const body = container.querySelector('[data-settings-body]');
    if (body) body.insertBefore(root, body.firstChild);
    else container.appendChild(root);
  },

  /** 渲染模块头部容器（折叠条 + 展开后的说明与新建按钮） */
  renderRoot: () => {
    const root = document.getElementById(ViewCardMgrPanel.ROOT_ID);
    if (!root) return;
    // 幂等渲染：每次重建前清空 root 内所有旧节点，避免 toggleCollapsed / _refreshHome
    // 等路径反复调用本函数时在已有 root 上叠加重复 head + list
    root.innerHTML = '';
    root.classList.toggle('collapsed', ViewCardMgrPanel._collapsed);

    const head = document.createElement('div');
    head.className = 'card-mgr-head';
    head.appendChild(ViewCardMgrPanel._buildToggleBtn());

    // 展开后才显示说明与“新建卡片”按钮，折叠态只保留一行标题
    if (!ViewCardMgrPanel._collapsed) {
      ViewCardMgrPanel._appendExpandedExtras(head);
    }

    root.appendChild(head);
    const list = document.createElement('div');
    list.className = 'card-mgr-list';
    list.id = ViewCardMgrPanel.LIST_ID;
    root.appendChild(list);
  },

  /** 展开态头部附加内容：说明文字 + 新建卡片按钮 */
  _appendExpandedExtras: (head) => {
    const desc = document.createElement('p');
    desc.className = 'card-mgr-desc';
    desc.textContent = '控制主页卡片显示与排序，或添加自定义卡片';
    head.appendChild(desc);
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-primary btn-sm';
    addBtn.setAttribute('data-action', 'cardMgrOpenEditor');
    addBtn.setAttribute('data-id', '');
    addBtn.textContent = '+ 新建卡片';
    head.appendChild(addBtn);
  },

  /** 折叠 / 展开按钮（标题行，右侧箭头） */
  _buildToggleBtn: () => {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'card-mgr-toggle';
    toggle.setAttribute('data-action', 'cardMgrToggleCollapsed');
    toggle.setAttribute('aria-expanded', String(!ViewCardMgrPanel._collapsed));
    toggle.setAttribute('aria-controls', ViewCardMgrPanel.LIST_ID);

    const titleWrap = document.createElement('span');
    titleWrap.className = 'card-mgr-toggle-text';
    const title = document.createElement('span');
    title.className = 'card-mgr-toggle-title';
    title.textContent = '主页卡片管理';
    const arrow = document.createElement('span');
    arrow.className = 'card-mgr-toggle-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '▾';
    titleWrap.appendChild(title);
    titleWrap.appendChild(arrow);
    toggle.appendChild(titleWrap);
    return toggle;
  },

  /** 渲染卡片列表 */
  renderList: () => {
    const list = document.getElementById(ViewCardMgrPanel.LIST_ID);
    if (!list) return;
    list.innerHTML = '';
    BusinessCardManager.init();
    BusinessCardManager.getCards().forEach(card => {
      list.appendChild(ViewCardMgrPanel._buildItem(card));
    });
  },

  /** 构建单个列表项 */
  _buildItem: (card) => {
    const item = document.createElement('div');
    item.className = 'card-mgr-item';
    item.setAttribute('data-id', card.id);

    const main = document.createElement('div');
    main.className = 'card-mgr-item-main';
    const name = document.createElement('span');
    name.className = 'card-mgr-name';
    name.textContent = card.name;
    main.appendChild(name);
    const badge = document.createElement('span');
    badge.className = 'card-mgr-badge' + (card.type === 'custom' ? ' badge-custom' : '');
    badge.textContent = card.type === 'custom' ? '自定义' : '内置';
    main.appendChild(badge);
    item.appendChild(main);

    const actions = document.createElement('div');
    actions.className = 'card-mgr-item-actions';
    actions.appendChild(ViewCardMgrPanel._buildSwitch(card));
    actions.appendChild(ViewCardMgrPanel._buildIconBtn('cardMgrMoveUp', card.id, '↑', '上移'));
    actions.appendChild(ViewCardMgrPanel._buildIconBtn('cardMgrMoveDown', card.id, '↓', '下移'));
    if (card.type === 'custom') {
      actions.appendChild(ViewCardMgrPanel._buildIconBtn('cardMgrEdit', card.id, '✎', '编辑'));
      actions.appendChild(ViewCardMgrPanel._buildIconBtn('cardMgrDelete', card.id, '✕', '删除'));
    }
    item.appendChild(actions);
    return item;
  },

  /** 显隐开关 */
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
  _buildIconBtn: (action, id, text, title) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card-mgr-iconbtn';
    btn.setAttribute('data-action', action);
    btn.setAttribute('data-id', id);
    btn.setAttribute('title', title);
    btn.setAttribute('aria-label', title);
    btn.textContent = text;
    return btn;
  },

  /** 确保弹层 DOM 存在 */
  ensureModals: () => {
    ViewCardMgrPanel._ensureModal(ViewCardMgrPanel.MODAL_ID, 'card-mgr-modal');
    ViewCardMgrPanel._ensureModal(ViewCardMgrPanel.NUM_MODAL_ID, 'card-mgr-modal');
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

  /** 渲染编辑表单 */
  _renderEditor: () => {
    const modal = document.getElementById(ViewCardMgrPanel.MODAL_ID);
    if (!modal || !ViewCardMgrPanel._draft) return;
    const d = ViewCardMgrPanel._draft;
    const title = d.id ? '编辑卡片' : '新建卡片';
    let html = '<div class="card-mgr-modal-box">';
    html += '<div class="card-mgr-modal-head"><h3>' + Utils.escapeHtml(title) + '</h3>';
    html += '<button type="button" class="card-mgr-close" data-action="cardMgrCancel" aria-label="关闭">✕</button></div>';
    html += '<div class="card-mgr-form">';
    html += '<label class="cmf-field"><span>卡片名称</span><input id="cmf-name" maxlength="12" value="' + Utils.escapeHtml(d.name) + '"></label>';
    html += '<label class="cmf-field"><span>分组标识</span><input id="cmf-group" value="' + Utils.escapeHtml(d.group) + '"><em>唯一，勿与内置重复</em></label>';
    html += '<fieldset class="cmf-fieldset"><legend>显示按钮（可多选）</legend><div class="cmf-btns">';
    BusinessCardManager.BUTTON_DEFS.forEach(def => {
      const on = d.buttons && d.buttons[def.key];
      html += '<label class="cmf-btn-check"><input type="checkbox" data-action="cardMgrToggleBtn" data-key="' + def.key + '"' + (on ? ' checked' : '') + '><span>' + def.label + '</span></label>';
    });
    html += '</div></fieldset>';
    html += '<fieldset class="cmf-fieldset"><legend>标签与号码</legend>';
    html += '<div class="cmf-tags" id="cmf-tags"></div>';
    html += '<button type="button" class="btn btn-ghost btn-sm" data-action="cardMgrAddTag">+ 添加标签</button>';
    html += '</fieldset></div>';
    html += '<div class="card-mgr-modal-foot"><button type="button" class="btn btn-ghost" data-action="cardMgrCancel">取消</button>';
    html += '<button type="button" class="btn btn-primary" data-action="cardMgrSave">保存</button></div>';
    html += '</div>';
    modal.innerHTML = html;
    ViewCardMgrPanel._renderTags();
  },

  /** 渲染标签编辑行（重绘前先把已输入的标签值同步回草稿，避免丢失） */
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

  /** 切换号码勾选 */
  toggleNum: (num) => {
    if (!ViewCardMgrPanel._numSet) ViewCardMgrPanel._numSet = new Set();
    const n = Number(num);
    if (ViewCardMgrPanel._numSet.has(n)) ViewCardMgrPanel._numSet.delete(n);
    else ViewCardMgrPanel._numSet.add(n);
    const btn = document.querySelector('#' + ViewCardMgrPanel.NUM_MODAL_ID + ' [data-num="' + n + '"]');
    if (btn) btn.classList.toggle('on');
    ViewCardMgrPanel._updateNumCount();
  },

  /** 应用快捷预设（合并到当前选择） */
  applyPreset: (presetKey) => {
    if (!ViewCardMgrPanel._numSet) ViewCardMgrPanel._numSet = new Set();
    BusinessCardManager.getPresetNums(presetKey).forEach(n => ViewCardMgrPanel._numSet.add(n));
    ViewCardMgrPanel._renderNumGrid();
  },

  /** 确认号码，写回草稿标签 */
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
  },

  cancelNums: () => {
    ViewCardMgrPanel._numSet = null;
    ViewCardMgrPanel._numTagIdx = null;
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.NUM_MODAL_ID, false);
  },

  /** 切换草稿按钮配置 */
  toggleBtn: (key) => {
    const d = ViewCardMgrPanel._draft;
    if (!d || !d.buttons) return;
    d.buttons[key] = !d.buttons[key];
  },

  /** 草稿添加空标签 */
  addTag: () => {
    const d = ViewCardMgrPanel._draft;
    if (!d) return;
    d.tags.push({ value: '', label: '', nums: [] });
    ViewCardMgrPanel._renderTags();
  },

  /** 草稿删除标签 */
  removeTag: (idx) => {
    const d = ViewCardMgrPanel._draft;
    if (!d || !d.tags[idx]) return;
    d.tags.splice(idx, 1);
    ViewCardMgrPanel._renderTags();
  },

  /** 保存卡片（新增或更新）：标签值从 DOM 读取，号码取自草稿 */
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
      Toast.show(result.message);
      return;
    }
    ViewCardMgrPanel._draft = null;
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.MODAL_ID, false);
    ViewCardMgrPanel._refreshHome(true);
    Toast.show('已保存');
  },

  /** 从 DOM 收集标签值，号码取自草稿对应索引 */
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

  /** 列表 + 主页统一刷新（withRender 时重算筛选结果） */
  _refreshHome: (withRender) => {
    ViewCardMgrPanel.renderList();
    ViewCardManager.applyToHome();
    if (withRender) Render.renderAll();
  },

  cancelEditor: () => {
    ViewCardMgrPanel._draft = null;
    ViewCardMgrPanel._showModal(ViewCardMgrPanel.MODAL_ID, false);
  },

  /** 折叠 / 展开管理面板 */
  toggleCollapsed: () => {
    ViewCardMgrPanel._collapsed = !ViewCardMgrPanel._collapsed;
    ViewCardMgrPanel.renderRoot();
    if (!ViewCardMgrPanel._collapsed) {
      ViewCardMgrPanel.renderList();
    }
  },

  /** action → 处理函数映射（替代大 switch，降低圈复杂度） */
  _handlers: {
    cardMgrToggleCollapsed: () => ViewCardMgrPanel.toggleCollapsed(),
    cardMgrOpenEditor: (el) => ViewCardMgrPanel.openEditor(el.getAttribute('data-id') || ''),
    cardMgrToggleVisible: (el) => {
      BusinessCardManager.toggleVisible(el.getAttribute('data-id'));
      ViewCardMgrPanel._refreshHome(true);
    },
    cardMgrMoveUp: (el) => {
      BusinessCardManager.moveCard(el.getAttribute('data-id'), -1);
      ViewCardMgrPanel._refreshHome(false);
    },
    cardMgrMoveDown: (el) => {
      BusinessCardManager.moveCard(el.getAttribute('data-id'), 1);
      ViewCardMgrPanel._refreshHome(false);
    },
    cardMgrEdit: (el) => ViewCardMgrPanel.openEditor(el.getAttribute('data-id')),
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

  /** 统一事件分发（由 event.js 调用） */
  handle: (action, el) => {
    const fn = ViewCardMgrPanel._handlers[action];
    if (typeof fn === 'function') fn(el);
  },

  /** 弹层显隐 */
  _showModal: (id, show) => {
    const m = document.getElementById(id);
    if (m) m.classList.toggle('active', show);
  }
};

window.ViewCardMgrPanel = ViewCardMgrPanel;
