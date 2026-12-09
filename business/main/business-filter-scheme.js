/**
 * 业务层：筛选方案管理（保存/加载/重命名/置顶/删除/锁定/展开）+ 主页临时筛选持久化
 * 拆分自 business-main.js（2026-12-09）
 * 依赖：StateManager、Render、Storage、Toast、CommonCache、ViewFilterGroup
 */
'use strict';

Object.assign(Business, {
  /**
   * 提交保存的新方案：持久化 + 渲染 + 智能重命名提示
   * @param {Object} filterItem - 完整方案对象
   * @param {string} rawName - 用户输入的原始名
   * @param {string} filterName - 去重后的最终名
   * @param {string} toastPrefix - Toast 文案前缀（如：保存成功 / 已保存生肖方案（5肖））
   */
  _commitSaveFilter: (filterItem, rawName, filterName, toastPrefix) => {
    const success = Storage.saveFilter(filterItem);
    if(!success) return;
    Render.renderFilterList();
    // 2026-06-25 修复：保存方案时同步到当前激活分组的快照，避免刷新页面后被
    //   applyGroupSnapshot(target) 覆盖为分组内旧快照导致方案"消失"。
    //   之前实现仅写入全局 SAVED_FILTERS，分组快照从不感知 savedFilters 变化。
    Business._syncFilterToActiveGroup(filterItem);
    if(filterName !== rawName){
      Toast.show(`${toastPrefix}（重名自动调整为：${filterName}）`);
    } else {
      Toast.show(toastPrefix);
    }
  },

  /**
   * 同步当前保存的方案到激活分组的快照（2026-06-25 新增）
   * 解决问题：用户保存方案后，刷新页面时被 FilterGroup.applyGroupSnapshot
   *   覆盖回分组创建时的旧快照，导致新保存的方案"消失"。
   * 设计原则：
   *   - 仅在 currentGroupId 存在时生效（未启用分组场景无副作用）
   *   - 在副本上修改再 setState，避免直接污染 s.filterGroups（防御性编程）
   *   - 调用 FilterGroup._persistGroups() 持久化到 localStorage
   * @param {Object} filterItem - 已保存的方案对象
   */
  _syncFilterToActiveGroup: (filterItem) => {
    try {
      const s = StateManager._state;
      if(!s.currentGroupId) return; // 未启用分组，无须同步
      const list = (s.filterGroups || []).slice();
      const idx = list.findIndex(g => g && g.id === s.currentGroupId);
      if(idx < 0) return;
      // 在副本上修改，避免直接污染 s.filterGroups
      const existed = Array.isArray(list[idx].savedFilters) ? list[idx].savedFilters : [];
      list[idx] = Object.assign({}, list[idx], {
        savedFilters: [Utils.deepClone(filterItem)].concat(existed)
      });
      StateManager.setState({ filterGroups: list }, false);
      // 委托 FilterGroup 持久化（保持分层：业务层 FilterGroup 拥有分组存储细节）
      if(typeof Business !== 'undefined' && Business.FilterGroup && typeof Business.FilterGroup._persistGroups === 'function'){
        Business.FilterGroup._persistGroups();
      }
    } catch(e) {
      // 仅记录错误，不影响主流程（保存方案已经成功）
      try { console.error('[Business._syncFilterToActiveGroup] 同步方案到分组失败:', e); } catch(_) {}
    }
  },

  /**
   * 保存方案弹窗
   */
  saveFilterPrompt: () => {
    const state = StateManager._state;
    if(state.savedFilters.length >= CONFIG.MAX_SAVE_COUNT){
      Toast.show(`最多只能保存${CONFIG.MAX_SAVE_COUNT}个方案`);
      return;
    }

    // P1-3: 默认名用"最大编号+1"避免与现存方案冲突
    const defaultName = Utils.nextDefaultName(state.savedFilters);
    GIONGBETA_INPUT_MODAL.show('请输入方案名称', '请输入方案名称', defaultName, (name) => {
      if(name === null) return;
      const rawName = (name.trim() || defaultName).slice(0, 20); // P1-2: 输入超长截断
      // P1-1: 智能去重（已存在同名则自动追加 " (2)" 后缀）
      const filterName = Utils.ensureUniqueName(rawName, state.savedFilters);
      const filterItem = {
        name: filterName,
        selected: Utils.deepClone(state.selected),
        excluded: Utils.deepClone(state.excluded),
        locked: Utils.deepClone(state.locked),
        lockedScheme: false
      };
      Business._commitSaveFilter(filterItem, rawName, filterName, '保存成功');
    });
  },

  /**
   * 保存生肖方案弹窗
   * 仅保存生肖卡片内的已选生肖 + 已锁定生肖 + 已标记生肖，其他筛选条件不保存
   */
  saveZodiacFilterPrompt: () => {
    const state = StateManager._state;
    if(state.savedFilters.length >= CONFIG.MAX_SAVE_COUNT){
      Toast.show(`最多只能保存${CONFIG.MAX_SAVE_COUNT}个方案`);
      return;
    }

    const selectedZodiacs = (state.selected && state.selected.zodiac) ? state.selected.zodiac : [];
    const lockedZodiacs = (state.locked && state.locked.zodiac) ? state.locked.zodiac : [];
    const markedMap = (state.marked && state.marked.zodiac) ? state.marked.zodiac : {};
    if(selectedZodiacs.length === 0 && lockedZodiacs.length === 0 && Object.keys(markedMap).length === 0){
      Toast.show('请先选择、标记或锁定生肖');
      return;
    }

    // 默认名带"生肖方案"前缀
    const count = selectedZodiacs.length + lockedZodiacs.length + Object.keys(markedMap).length;
    const defaultName = Utils.nextDefaultName(state.savedFilters, '生肖方案');
    GIONGBETA_INPUT_MODAL.show('请输入生肖方案名称', '请输入生肖方案名称', defaultName, (name) => {
      if(name === null) return;
      const rawName = (name.trim() || defaultName).slice(0, 20);
      const filterName = Utils.ensureUniqueName(rawName, state.savedFilters);
      // 仅保存 zodiac 维度的选择 / 锁定 / 标记，其他字段保持空
      const filterItem = {
        name: filterName,
        selected: { zodiac: Utils.deepClone(selectedZodiacs) },
        excluded: [],
        locked: lockedZodiacs.length > 0 ? { zodiac: Utils.deepClone(lockedZodiacs) } : {},
        marked: Object.keys(markedMap).length > 0 ? { zodiac: Utils.deepClone(markedMap) } : {},
        // 标记为生肖方案，便于加载时识别
        scope: 'zodiac',
        // 锁定方案标记（默认未锁定，避免与 state.locked 字段混淆）
        lockedScheme: false
      };
      Business._commitSaveFilter(filterItem, rawName, filterName, `已保存生肖方案（${count}肖）`);
    });
  },

  /**
   * 加载保存的方案
   * 普通方案：完整覆盖 selected/excluded/locked/marked/markCount
   * 生肖方案（scope='zodiac'）：仅合并 zodiac 维度的 selected/locked/marked，不影响其他卡片
   * @param {number} index - 方案索引
   */
  loadFilter: (index) => {
    const state = StateManager._state;
    const item = state.savedFilters[index];
    if(!item) return;

    if(item.scope === 'zodiac') {
      // 校验：生肖方案为空（已选/已锁/已标记都没有生肖数据）时拒绝加载，避免误清空当前选中
      const selectedZodiacs = (item.selected && item.selected.zodiac) || [];
      const lockedZodiacs = (item.locked && item.locked.zodiac) || [];
      const markedMap = (item.marked && item.marked.zodiac) || {};
      if(selectedZodiacs.length === 0 && lockedZodiacs.length === 0 && Object.keys(markedMap).length === 0){
        Toast.show('该生肖方案为空，无法加载');
        return;
      }

      // 生肖方案：仅更新 zodiac 维度的 selected / locked / marked，其他卡片保留
      const newSelected = { ...state.selected };
      newSelected.zodiac = Utils.deepClone(selectedZodiacs);

      const newLocked = { ...state.locked };
      if(lockedZodiacs.length > 0) {
        newLocked.zodiac = Utils.deepClone(lockedZodiacs);
      } else {
        delete newLocked.zodiac;
      }

      const newMarked = { ...state.marked };
      const newMarkCount = { ...state.markCount };
      if(Object.keys(markedMap).length > 0) {
        newMarked.zodiac = Utils.deepClone(markedMap);
        // markCount.zodiac 恢复为该组最大槽位索引 + 1，保证下次 mark 不冲突
        let maxSlot = -1;
        Object.keys(markedMap).forEach(k => {
          const slots = markedMap[k] || [];
          slots.forEach(s => { if(s > maxSlot) maxSlot = s; });
        });
        newMarkCount.zodiac = maxSlot + 1;
      } else {
        delete newMarked.zodiac;
        delete newMarkCount.zodiac;
      }

      StateManager.setState({
        selected: newSelected,
        locked: newLocked,
        marked: newMarked,
        markCount: newMarkCount
      });
      const zodiacCount = (newSelected.zodiac || []).length
        + (newLocked.zodiac || []).length
        + Object.keys(newMarked.zodiac || {}).length;
      Toast.show(`已加载生肖方案（${zodiacCount}肖）`);
    } else {
      // 普通方案：完整覆盖（与旧版行为一致）
      const newMarked = Utils.deepClone(item.marked || {});
      const newMarkCount = Utils.deepClone(item.markCount || {});
      // 旧方案可能没有 markCount，从 marked 重建（取每个分组最大槽位 + 1）
      Object.keys(newMarked).forEach(g => {
        if(typeof newMarkCount[g] !== 'number') {
          let maxSlot = -1;
          Object.keys(newMarked[g] || {}).forEach(k => {
            (newMarked[g][k] || []).forEach(s => { if(s > maxSlot) maxSlot = s; });
          });
          newMarkCount[g] = maxSlot + 1;
        }
      });
      StateManager.setState({
        selected: Utils.deepClone(item.selected),
        excluded: Utils.deepClone(item.excluded),
        locked: Utils.deepClone(item.locked || {}),
        marked: newMarked,
        markCount: newMarkCount
      });
      Toast.show('加载成功');
    }
  },

  /**
   * 复制终极推荐生肖（主推 + 备选，事件层传入已拼接的字符串）
   * @param {string} zodiacStr - 已拼接好的生肖字符串（如 "主推：xx xx 备选：xx xx"）
   */
  copyMainZodiacs: (zodiacStr) => {
    if(!zodiacStr) return;
    CommonPlatform.copyToClipboard(zodiacStr, {
      fallback: (text) => {
        GIONGBETA_INPUT_MODAL.show('复制生肖', '点击选中并复制', text, () => {});
      }
    });
  },

  /**
   * 复制主页生肖筛选已选生肖（按12生肖顺序拼接，空格分隔）
   * 数据源：StateManager._state.selected.zodiac
   */
  copySelectedZodiacs: () => {
    const state = StateManager._state;
    const selected = (state.selected && state.selected.zodiac) ? state.selected.zodiac : [];
    if(!selected || selected.length === 0){
      Toast.show('暂未选择生肖');
      return;
    }
    // 2026-06-21 通用化：复用 Utils.formatZodiacList（按12生肖固定顺序拼接）
    const zodiacStr = Utils.formatZodiacList(selected, ' ');
    Business.copyMainZodiacs(zodiacStr);
  },

  /**
   * 复制方案号码 / 生肖
   * 普通方案：复制筛选出的号码
   * 生肖方案（scope='zodiac'）：只复制已选生肖（按 12 生肖顺序拼接，空格分隔）
   * @param {number} index - 方案索引
   */
  copyFilterNums: (index) => {
    const state = StateManager._state;
    const item = state.savedFilters[index];
    if(!item) return;

    // 生肖方案：仅复制"已选"生肖，不复制已锁/已标记
    if(item.scope === 'zodiac') {
      const selected = (item.selected && item.selected.zodiac) || [];
      if(selected.length === 0){
        Toast.show('该生肖方案暂无已选生肖');
        return;
      }
      // 2026-06-21 通用化：复用 Utils.formatZodiacList
      const zodiacStr = Utils.formatZodiacList(selected, ' ');
      CommonPlatform.copyToClipboard(zodiacStr, {
        successMsg: '复制成功',
        fallback: (text) => {
          GIONGBETA_INPUT_MODAL.show('复制生肖', '点击选中并复制', text, () => {});
        }
      });
      return;
    }

    // 修复复制一致性：使用方案自带的 locked，避免受当前 state.locked 影响
    const list = Filter.getFilteredList(item.selected, item.excluded, item.locked || {});
    if(list.length === 0){
      // P2-1: 空态提示更详细（让用户知道为什么没有号码）
      const excludedCount = (item.excluded || []).length;
      if(excludedCount >= 49){
        Toast.show('该方案全部号码均已排除');
      } else if(excludedCount > 0){
        Toast.show(`该方案无符合条件的号码（已排除${excludedCount}个）`);
      } else {
        Toast.show('该方案筛选条件下无号码');
      }
      return;
    }

    const numStr = list.map(n => n.s).join(' ');
    CommonPlatform.copyToClipboard(numStr, {
      successMsg: '复制成功',
      fallback: (text) => {
        GIONGBETA_INPUT_MODAL.show('复制号码', '点击选中并复制', text, () => {});
      }
    });
  },

  /**
   * 重命名方案
   * @param {number} index - 方案索引
   */
  renameFilter: (index) => {
    const state = StateManager._state;
    const item = state.savedFilters[index];
    if(!item) return;

    GIONGBETA_INPUT_MODAL.show('修改方案名称', '请输入新名称', item.name, (newName) => {
      if(newName === null || newName.trim() === "") return;
      const rawName = newName.trim().slice(0, 20); // P1-2: 输入超长截断
      const newList = [...state.savedFilters];
      // P1-1: 重命名去重（排除自身）
      const finalName = Utils.ensureUniqueName(rawName, newList, index);
      newList[index].name = finalName;
      const success = Storage.set(Storage.KEYS.SAVED_FILTERS, newList);
      if(success){
        StateManager.setState({ savedFilters: newList }, false);
        // 2026-06-28 修复：重命名方案后同步当前激活分组的快照
        if(typeof Business !== 'undefined' && Business.FilterGroup && typeof Business.FilterGroup.syncActiveGroupSnapshot === 'function'){
          try { Business.FilterGroup.syncActiveGroupSnapshot(); } catch(_) {}
        }
        Render.renderFilterList();
        if(finalName !== rawName){
          Toast.show(`已重命名（重名自动调整为：${finalName}）`);
        } else {
          Toast.show('重命名成功');
        }
      }
    });
  },

  /**
   * 置顶方案
   * @param {number} index - 方案索引
   */
  topFilter: (index) => {
    const state = StateManager._state;
    const item = state.savedFilters[index];
    if(!item) return;

    const newList = [...state.savedFilters];
    newList.splice(index, 1);
    newList.unshift(item);
    const success = Storage.set(Storage.KEYS.SAVED_FILTERS, newList);
    
    if(success){
      StateManager.setState({ savedFilters: newList }, false);
      // 2026-06-28 修复：置顶方案后同步当前激活分组的快照
      if(typeof Business !== 'undefined' && Business.FilterGroup && typeof Business.FilterGroup.syncActiveGroupSnapshot === 'function'){
        try { Business.FilterGroup.syncActiveGroupSnapshot(); } catch(_) {}
      }
      Render.renderFilterList();
      Toast.show('置顶成功');
    }
  },

  /**
   * 删除方案
   * @param {number} index - 方案索引
   */
  deleteFilter: (index) => {
    const state = StateManager._state;
    const item = state.savedFilters[index];
    // 2026-06-20 用户需求：方案被锁定时不允许删除（与 clearAllSavedFilters 保留锁定方案的语义一致）
    if(item && item.lockedScheme){
      Toast.show('方案已锁定，请先解锁后再删除');
      return;
    }

    const doDelete = () => {
      const newList = [...StateManager._state.savedFilters];
      newList.splice(index, 1);
      const success = Storage.set(Storage.KEYS.SAVED_FILTERS, newList);
      if(success){
        StateManager.setState({ savedFilters: newList }, false);
        // 2026-06-28 修复：删除方案后同步当前激活分组的快照
        // 背景：仅更新 SAVED_FILTERS 不更新分组快照，启动时 applyGroupSnapshot 会用旧快照覆盖回来
        if(typeof Business !== 'undefined' && Business.FilterGroup && typeof Business.FilterGroup.syncActiveGroupSnapshot === 'function'){
          try { Business.FilterGroup.syncActiveGroupSnapshot(); } catch(_) {}
        }
        Render.renderFilterList();
        Toast.show('删除成功');
      }
    };

    GIONGBETA_CONFIRM_MODAL.show('确定删除该方案？', (result) => {
      if(result) doDelete();
    });
  },

  /**
   * 清空所有方案（锁定方案会被保留）
   */
  clearAllSavedFilters: () => {
    const state = StateManager._state;
    const lockedCount = state.savedFilters.filter(i => i.lockedScheme).length;
    const confirmText = lockedCount > 0
      ? `确定清空未锁定的方案？将保留${lockedCount}个锁定方案`
      : '确定清空所有方案？';

    const doClear = () => {
      const unlocked = state.savedFilters.filter(item => !item.lockedScheme);
      if(unlocked.length === state.savedFilters.length){
        // 没有锁定项：走原清空逻辑
        Storage.remove(Storage.KEYS.SAVED_FILTERS);
        StateManager.setState({ savedFilters: [] }, false);
        // 2026-06-28 修复：清空所有方案后同步当前激活分组的快照
        if(typeof Business !== 'undefined' && Business.FilterGroup && typeof Business.FilterGroup.syncActiveGroupSnapshot === 'function'){
          try { Business.FilterGroup.syncActiveGroupSnapshot(); } catch(_) {}
        }
        Render.renderFilterList();
        Toast.show('已清空所有方案');
      } else if(unlocked.length === 0){
        // 全部都被锁定
        Toast.show('所有方案都已锁定，无法清空');
      } else {
        const success = Storage.set(Storage.KEYS.SAVED_FILTERS, unlocked);
        if(success){
          StateManager.setState({ savedFilters: unlocked }, false);
          // 2026-06-28 修复：清空方案后同步当前激活分组的快照
          if(typeof Business !== 'undefined' && Business.FilterGroup && typeof Business.FilterGroup.syncActiveGroupSnapshot === 'function'){
            try { Business.FilterGroup.syncActiveGroupSnapshot(); } catch(_) {}
          }
          Render.renderFilterList();
          Toast.show(`已清空（${lockedCount}个锁定方案保留）`);
        }
      }
    };

    GIONGBETA_CONFIRM_MODAL.show(confirmText, (result) => {
      if(result) doClear();
    });
  },

  /**
   * 切换方案锁定状态（锁定后不被"清空全部"影响）
   * 状态使用独立字段 lockedScheme，避免与方案保存的分组锁定标签 item.locked 混淆
   * @param {number} index - 方案索引
   */
  toggleLockFilter: (index) => {
    const state = StateManager._state;
    const item = state.savedFilters[index];
    if(!item) return;

    const newList = [...state.savedFilters];
    newList[index] = { ...item, lockedScheme: !item.lockedScheme };
    const success = Storage.set(Storage.KEYS.SAVED_FILTERS, newList);
    if(success){
      StateManager.setState({ savedFilters: newList }, false);
      // 2026-06-28 修复：切换方案锁定后同步当前激活分组的快照
      if(typeof Business !== 'undefined' && Business.FilterGroup && typeof Business.FilterGroup.syncActiveGroupSnapshot === 'function'){
        try { Business.FilterGroup.syncActiveGroupSnapshot(); } catch(_) {}
      }
      Render.renderFilterList();
      Toast.show(newList[index].lockedScheme ? '已锁定方案' : '已解锁方案');
    }
  },

  /**
   * 切换方案列表展开/收起
   */
  toggleShowAllFilters: () => {
    const state = StateManager._state;
    StateManager.setState({ showAllFilters: !state.showAllFilters }, false);
    Render.renderFilterList();
  },
  // ============================================================
  // 新增：当前主页临时筛选状态持久化（2026-06-07）
  // 解决问题：主页筛选后切到后台，被系统杀掉进程或刷新页面后丢失未保存的筛选
  // ============================================================
  /**
   * 初始化筛选状态持久化
   *   1) 启动时从 localStorage 恢复（覆盖任何 applyGroupSnapshot 写入的分组旧快照）
   *   2) 注册 setState 钩子：所有状态变更节流（500ms）写入 localStorage
   *   3) 注册 pagehide / visibilitychange 兜底：iOS WebView 切后台时立即 flush
   *
   * 2026-06-25 修复：移除 hasAnyState 闸门
   *   原实现"仅在 state 全空时恢复"会在有分组场景失效——
   *   applyGroupSnapshot 在 initFilterPersistence 之前用分组的"创建/上次切换时"快照
   *   覆盖 state.selected，导致 hasAnyState=true，闸门常闭，currentFilter 永远不被恢复。
   *   修复后：只要 currentFilter 存在就恢复（currentFilter 总是反映 StateManager._state
   *   的最新值，且 setState 钩子保证 500ms 内写入磁盘），保证用户最新筛选状态优先。
   */
  initFilterPersistence: () => {
    // 1) 启动恢复：只要 currentFilter 存在就恢复（覆盖 applyGroupSnapshot 的旧快照）
    const cache = Storage.loadCurrentFilter();
    if(cache){
      const s = StateManager._state;
      // 合并：以默认结构为底，覆盖缓存字段
      const restored = {
        selected: { ...s.selected, ...cache.selected },
        excluded: cache.excluded,
        locked: cache.locked,
        marked: cache.marked,
        markCount: cache.markCount,
        excludeHistory: cache.excludeHistory,
        lockExclude: cache.lockExclude,
        showAllFilters: cache.showAllFilters
      };
      // 使用 needRender=false 避免初始化期重复渲染（Render.renderAll 会在 initApp 末尾被调用）
      StateManager.setState(restored, false);
      // v2.0.9 架构修复：业务层禁止直接操作 DOM，委托视图层同步
      if(typeof ViewFilterGroup !== 'undefined' && typeof ViewFilterGroup.syncLockExcludeUI === 'function'){
        ViewFilterGroup.syncLockExcludeUI(!!cache.lockExclude);
      }
    }

    // 2) 注册节流持久化钩子（500ms 合并连续点击）
    const persistDebounced = CommonCache.debounce(() => {
      const s = StateManager._state;
      Storage.saveCurrentFilter({
        selected: s.selected,
        excluded: s.excluded,
        locked: s.locked,
        marked: s.marked,
        markCount: s.markCount,
        excludeHistory: s.excludeHistory,
        lockExclude: s.lockExclude,
        showAllFilters: s.showAllFilters
      });
    }, 500);
    StateManager._persistCurrentFilter = persistDebounced;

    // 3) pagehide / visibilitychange 兜底：iOS WebView 切后台时立即 flush
    // v2.0.8 重构：将监听注册上移到 app.js（业务层禁止直接使用 window/document）
    // app.js initApp() 中的 initFilterGroupFlushPersist 已统一注册对应监听器
    const flushPersist = () => {
      try {
        const s = StateManager._state;
        Storage.saveCurrentFilter({
          selected: s.selected,
          excluded: s.excluded,
          locked: s.locked,
          marked: s.marked,
          markCount: s.markCount,
          excludeHistory: s.excludeHistory,
          lockExclude: s.lockExclude,
          showAllFilters: s.showAllFilters
        });
      } catch(_) {}
    };
    // 暴露到全局供 app.js 调用（避免重复定义 flushPersist 逻辑）
    Business._flushCurrentFilter = flushPersist;
  },
});
