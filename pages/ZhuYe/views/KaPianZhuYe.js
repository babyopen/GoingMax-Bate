/**
 * 视图层：主页卡片应用（显隐 / 排序 / 自定义卡片渲染）
 * @namespace ViewCardManager
 *
 * 职责：读取 BusinessCardManager 配置，把结果应用到主页 #filterPage
 *   - 内置卡片：控制 display + CSS order（DOM 已在 index.html，不重建）
 *   - 自定义卡片：动态生成符合 data-group / data-action 约定的 DOM，
 *     复用现有事件委托（标签点击 / 6 按钮）自动生效
 *
 * 红线：不做业务计算（号码映射 / 排序规则由业务层提供）
 * 依赖方向：视图层 → 业务层 (BusinessCardManager) / platform (Render)
 */
const ViewCardManager = {
  CUSTOM_ATTR: 'data-card-type',

  /** 应用卡片配置到主页（显隐 / 排序 / 自定义卡片渲染） */
  applyToHome: () => {
    const page = document.getElementById('filterPage');
    if (!page) return;
    if (page.style.display === 'block') page.style.display = 'flex';
    BusinessCardManager.init();
    const cards = BusinessCardManager.getCards();
    ViewCardManager._applyBuiltin(cards);
    ViewCardManager._renderCustom(page, cards);
  },

  /** 内置卡片：显隐 + 排序 + 可选按钮显隐覆盖 */
  _applyBuiltin: (cards) => {
    cards.forEach(card => {
      if (card.type !== 'builtin') return;
      const el = document.getElementById('mod-' + card.id);
      if (!el) return;
      el.style.display = card.visible === false ? 'none' : '';
      el.style.order = String(card.order);
      if (card.buttons && typeof card.buttons === 'object') {
        BusinessCardManager.BUTTON_DEFS.forEach(def => {
          const btn = el.querySelector('.card-header [data-action="' + def.action + '"]');
          if (!btn) return;
          btn.style.display = card.buttons[def.key] === false ? 'none' : '';
        });
      } else {
        BusinessCardManager.BUTTON_DEFS.forEach(def => {
          const btn = el.querySelector('.card-header [data-action="' + def.action + '"]');
          if (btn) btn.style.display = '';
        });
      }
    });
  },

  /** 自定义卡片：移除旧 DOM，重建当前可见的自定义卡片 */
  _renderCustom: (page, cards) => {
    page.querySelectorAll('[' + ViewCardManager.CUSTOM_ATTR + '="custom"]')
      .forEach(el => el.remove());
    cards.filter(c => c.type === 'custom' && c.visible !== false)
      .forEach(card => page.appendChild(ViewCardManager._buildCard(card)));
    // 自定义卡片是新 DOM，标签 / 锁定按钮缓存需失效，由调用方随后 Render.renderAll 统一重建
    Render._tagByGroupCacheInvalid = true;
    Render._lockBtnCacheInvalid = true;
  },

  /** 构建单个自定义卡片 DOM */
  _buildCard: (card) => {
    const wrap = document.createElement('div');
    wrap.className = 'card';
    wrap.id = 'mod-' + card.id;
    wrap.setAttribute(ViewCardManager.CUSTOM_ATTR, 'custom');
    wrap.style.order = String(card.order);
    wrap.appendChild(ViewCardManager._buildHeader(card));
    wrap.appendChild(ViewCardManager._buildBody(card));
    return wrap;
  },

  /** 卡片头部：标题 + 操作按钮组 */
  _buildHeader: (card) => {
    const header = document.createElement('div');
    header.className = 'card-header';
    const h2 = document.createElement('h2');
    h2.textContent = card.name;
    header.appendChild(h2);
    const group = document.createElement('div');
    group.className = 'btn-group icon-btn-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', card.name + '操作');
    BusinessCardManager.BUTTON_DEFS.forEach(def => {
      if (!card.buttons || !card.buttons[def.key]) return;
      group.appendChild(ViewCardManager._buildBtn(card, def));
    });
    header.appendChild(group);
    return header;
  },

  /** 单个操作按钮 */
  _buildBtn: (card, def) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-mini btn-icon' + (def.red ? ' btn-icon-red' : '');
    btn.setAttribute('data-action', def.action);
    btn.setAttribute('data-group', card.group);
    btn.setAttribute('title', def.label);
    btn.setAttribute('aria-label', def.label);
    btn.innerHTML = '<i class="fa-solid ' + def.icon + '"></i>';
    return btn;
  },

  /** 卡片主体：标签容器 */
  _buildBody: (card) => {
    const body = document.createElement('div');
    body.className = 'card-body';
    const tags = document.createElement('div');
    tags.className = 'tags';
    tags.setAttribute('data-group', card.group);
    tags.setAttribute('role', 'group');
    tags.setAttribute('aria-label', card.name + '选项');
    (card.tags || []).forEach(t => {
      const tag = document.createElement('div');
      tag.className = 'tag';
      tag.setAttribute('data-value', String(t.value));
      tag.setAttribute('data-group', card.group);
      tag.textContent = t.label || t.value;
      tags.appendChild(tag);
    });
    body.appendChild(tags);
    return body;
  }
};

window.ViewCardManager = ViewCardManager;
