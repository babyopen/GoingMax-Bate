/**
 * 业务层：号码排除 + 重叠号码计算
 * 拆分自 business-main.js（2026-12-09）
 * 依赖：StateManager、Toast、Filter
 */
'use strict';

Object.assign(Business, {
  // ====================== 排除号码相关 ======================
  /**
   * 切换号码排除状态
   * @param {number} num - 号码
   */
  toggleExclude: (num) => {
    const state = StateManager._state;
    if(state.lockExclude) return;

    const newExcluded = [...state.excluded];
    const newHistory = [...state.excludeHistory];

    if(newExcluded.includes(num)){
      newHistory.push([num, 'out']);
      const index = newExcluded.indexOf(num);
      newExcluded.splice(index, 1);
    } else {
      newHistory.push([num, 'in']);
      newExcluded.push(num);
    }

    StateManager.setState({ excluded: newExcluded, excludeHistory: newHistory });
  },

  /**
   * 反选排除号码（已排除的恢复，未排除的排除）
   */
  invertExclude: () => {
    const state = StateManager._state;
    if(state.lockExclude) return;

    const allNums = Array.from({length: 49}, (_, i) => i + 1);
    const newExcluded = [];
    const newHistory = [...state.excludeHistory];

    allNums.forEach(num => {
      const isCurrentlyExcluded = state.excluded.includes(num);
      if(!isCurrentlyExcluded){
        // 当前未排除的，现在排除
        newExcluded.push(num);
        newHistory.push([num, 'in']);
      } else {
        // 当前已排除的，现在恢复
        newHistory.push([num, 'out']);
      }
    });

    StateManager.setState({ excluded: newExcluded, excludeHistory: newHistory });
    Toast.show(`已反选，当前排除 ${newExcluded.length} 个号码`);
  },

  /**
   * 撤销上一次排除操作
   */
  undoExclude: () => {
    const state = StateManager._state;
    if(state.lockExclude || !state.excludeHistory.length) return;

    const newHistory = [...state.excludeHistory];
    const [num, act] = newHistory.pop();
    const newExcluded = [...state.excluded];

    act === 'in' 
      ? newExcluded.splice(newExcluded.indexOf(num), 1)
      : newExcluded.push(num);

    StateManager.setState({ excluded: newExcluded, excludeHistory: newHistory });
  },

  /**
   * 清空所有排除号码
   */
  clearExclude: () => {
    const state = StateManager._state;
    if(state.lockExclude) return;
    StateManager.setState({ excluded: [], excludeHistory: [] });
    Toast.show('已清空所有排除号码');
  },

  /**
   * 切换排除锁定状态
   * v2.0.9 架构修复：参数 isLocked 由事件层传入，业务层不再直接读取 DOM
   * @param {boolean} isLocked - 是否锁定（由事件层从 DOM 读取后传入）
   */
  toggleExcludeLock: (isLocked) => {
    StateManager.setState({ lockExclude: !!isLocked }, false);
    Toast.show(isLocked ? '已锁定排除号码' : '已解锁排除号码');
  },
  /**
   * 计算所有保存方案中的重叠号码
   * @returns {Object} { overlapNums: Array<{num, s, color, zodiac, count: number, schemes: string[]}>, totalSchemes: number }
   */
  calcOverlapNumbers: () => {
    const state = StateManager._state;
    const savedFilters = state.savedFilters;
    
    if (!savedFilters || savedFilters.length === 0) {
      return { overlapNums: [], totalSchemes: 0 };
    }

    const numMap = {};
    
    savedFilters.forEach((scheme) => {
      // 修复重叠一致性：每个方案使用各自的 locked，互不干扰
      const filteredList = Filter.getFilteredList(scheme.selected, scheme.excluded, scheme.locked || {});
      
      filteredList.forEach(item => {
        const numKey = item.num;
        if (!numMap[numKey]) {
          numMap[numKey] = {
            num: item.num,
            s: item.s,
            color: item.color,
            zodiac: item.zodiac,
            count: 0,
            schemes: []
          };
        }
        numMap[numKey].count++;
        numMap[numKey].schemes.push(scheme.name);
      });
    });

    const overlapNums = Object.values(numMap)
      .filter(item => item.count > 1)
      .sort((a, b) => b.count - a.count);

    return { overlapNums, totalSchemes: savedFilters.length };
  },

  /**
   * 按重叠次数分组号码（2026-06-21 架构修复）
   * 从 view-overlap-modal.js 抽取到业务层，视图层只负责渲染
   * @param {Array} overlapNums - calcOverlapNumbers() 返回的 overlapNums
   * @returns {Object} { groupedNums: { [count]: Array }, sortedCounts: number[] }
   */
  groupOverlapNums: (overlapNums) => {
    const groupedNums = {};
    overlapNums.forEach(item => {
      const count = item.count;
      if (!groupedNums[count]) groupedNums[count] = [];
      groupedNums[count].push(item);
    });
    const sortedCounts = Object.keys(groupedNums)
      .map(Number)
      .sort((a, b) => b - a);
    return { groupedNums, sortedCounts };
  },
});
