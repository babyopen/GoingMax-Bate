const Filter = {
  /**
   * 通用筛选函数
   * @param {Object|null} selected - 选中的筛选条件
   * @param {Array|null} excluded - 排除的号码
   * @param {Object|null} locked   - 锁定的标签条件（不传则用当前 state.locked，兼容老方案）
   * @returns {Array} 筛选后的号码列表
   */
  getFilteredList: (selected = null, excluded = null, locked = null) => {
    try {
      const state = StateManager._state;
      const targetSelected = selected || state.selected;
      const targetExcluded = excluded || state.excluded;
      // 修复：传入方案的 locked 时使用方案的锁定；未传则 fallback 到当前 state.locked（兼容老数据/全局筛选）
      const targetLocked = (locked && typeof locked === 'object') ? locked : state.locked;
      const numList = state.numList;

      // 2026-12-01：预计算自定义 group 的选中/锁定号码并集
      //   内置属性（zodiac/color/...）存在于 item 上，直接比较 item[group]
      //   自定义卡片的 group 不在 item 属性中，需通过 DataQuery 映射取号码集合
      const sample = numList[0] || {};
      const customSelectedSets = {};
      const customLockedSets = {};
      for (const group in targetSelected) {
        if (!targetSelected[group].length || group in sample) continue;
        const set = new Set();
        targetSelected[group].forEach(function(v) {
          DataQuery.getNumsByAttr(group, v).forEach(function(n) { set.add(n); });
        });
        customSelectedSets[group] = set;
      }
      for (const group in targetLocked) {
        if (!targetLocked[group].length || group in sample) continue;
        const set = new Set();
        targetLocked[group].forEach(function(v) {
          DataQuery.getNumsByAttr(group, v).forEach(function(n) { set.add(n); });
        });
        customLockedSets[group] = set;
      }

      return numList.filter(item => {
        // 排除号码
        if(targetExcluded.includes(item.num)) return false;
        // 锁定标签对应的号码也排除
        for(const group in targetLocked){
          if(!targetLocked[group].length) continue;
          if(customLockedSets[group]) {
            if(customLockedSets[group].has(item.num)) return false;
          } else if(targetLocked[group].includes(item[group])) {
            return false;
          }
        }
        // 遍历所有筛选条件
        for(const group in targetSelected){
          if(!targetSelected[group].length) continue;
          if(customSelectedSets[group]) {
            if(!customSelectedSets[group].has(item.num)) return false;
          } else if(!targetSelected[group].includes(item[group])) {
            return false;
          }
        }
        return true;
      });
    } catch(e) {
      console.error('筛选失败', e);
      return [];
    }
  },

  /**
   * 全选所有筛选条件（防抖优化）
   */
  selectAllFilters: Utils.debounce(() => {
    const state = StateManager._state;
    Object.keys(state.selected).forEach(group => StateManager.selectGroup(group));
    Toast.show('已全选所有筛选条件');
  }, CONFIG.CLICK_DEBOUNCE_DELAY),

  /**
   * 清除所有筛选条件（防抖优化）
   */
  clearAllFilters: Utils.debounce(() => {
    const state = StateManager._state;
    Object.keys(state.selected).forEach(group => StateManager.resetGroup(group));
    StateManager.setState({
      excluded: [],
      excludeHistory: [],
      lockExclude: false,
      marked: {},
      locked: {},
      markCount: {}
    });
    // 更新复选框
    DOM.lockExclude.checked = false;
    Toast.show('已清除所有筛选与排除条件');
  }, CONFIG.CLICK_DEBOUNCE_DELAY)
};
