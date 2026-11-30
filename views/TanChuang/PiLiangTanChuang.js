/**
 * 视图层：批量选择弹窗（拆分自 view-filter.js，2026-06-05）
 * @namespace ViewBatchModal
 * 包含：adjustModalPosition / showBatchModal / closeBatchModal / confirmBatchSelect
 * 依赖：Toast / StateManager / CONFIG / Utils
 *
 * 拆分原则（只新增不破坏）：
 * - 原 ViewFilter.xxx() 调用方式完全保留（通过文件末尾的 Object.assign 挂载）
 * - _batchTargetGroups 状态从 view-filter.js 搬入此处（仅 batch-modal 相关）
 * - 内部实现保持与拆分前等价（含之前接入的 SPLIT_TOKEN_REGEX / isValidLotteryNum /
 *   mergeUnique / getTagValues / StateManager._setSelected 等兼容路径）
 */
const ViewBatchModal = {
  /**
   * 批量选择弹窗相关状态
   */
  _batchTargetGroups: [],

  /**
   * 调整弹窗位置（避开键盘）
   */
  adjustModalPosition: () => {
    const modal = document.getElementById('batchModal');
    const container = modal?.querySelector('.batch-modal-content');
    const input = document.getElementById('batchModalInput');
    if (!modal?.classList.contains('show')) return;
    if (!container || !input) return;

    const viewportHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const inputRect = input.getBoundingClientRect();
    const inputBottom = inputRect.bottom;

    if (inputBottom > viewportHeight - 20) {
      const offset = inputBottom - (viewportHeight - 20);
      const maxOffset = container.offsetHeight * 0.6;
      const translateY = -Math.min(offset, maxOffset);
      container.style.transform = `translateY(${translateY}px)`;
    } else {
      container.style.transform = 'translateY(0)';
    }
  },

  _groupNames: {
    'num': '号码选择',
    'zodiac': '生肖',
    'color,colorsx': '波色',
    'type': '属性',
    'element': '五行',
    'head': '头数',
    'tail': '尾数',
    'sum': '尾合',
    'bs,sumOdd,sumSize,tailSize': '大小',
    'hot': '热号',
    'exclude': '号码排除'
  },

  _groupPlaceholders: {
    'num': '例如：01 02 03 或 1-5',
    'zodiac': '例如：马 牛 虎 或 龙 蛇',
    'color,colorsx': '例如：红 蓝 绿 或 红单 蓝双',
    'type': '例如：家禽 野兽',
    'element': '例如：金 木 水 火 土',
    'head': '例如：0 1 2 3 4',
    'tail': '例如：0 1 2 3 4 5 6 7 8 9',
    'sum': '例如：01 02 03 04 05',
    'bs,sumOdd,sumSize,tailSize': '例如：大单 小双 合单 合大',
    'hot': '例如：热号 温号 冷号',
    'exclude': '例如：1 2 3 或 01-10'
  },

  _setModalText: (title, hint, input) => {
    const group = ViewFilter._batchTargetGroups[0];
    const groupName = ViewBatchModal._groupNames[group] || '选择';
    const isExclude = group === 'exclude';
    if (title) title.textContent = isExclude ? `批量${groupName}` : `批量选择${groupName}`;
    if (hint) hint.textContent = isExclude ? '输入要排除的号码，支持多种分隔符' : '输入要选择的名称，支持多种分隔符';
    input.placeholder = isExclude ? ViewBatchModal._groupPlaceholders.exclude :
      (ViewBatchModal._groupPlaceholders[group] || '例如：马 牛 虎');
  },

  /**
   * 显示批量选择弹窗
   * @param {string} groups - 逗号分隔的组名
   */
  showBatchModal: (groups) => {
    const modal = document.getElementById('batchModal');
    const input = document.getElementById('batchModalInput');
    const title = document.getElementById('batchModalTitle');
    const hint = modal?.querySelector('.batch-modal-hint');
    const container = modal?.querySelector('.batch-modal-content');
    if (!modal || !input) return;
    ViewFilter._batchTargetGroups = groups ? groups.split(',') : [];
    ViewBatchModal._setModalText(title, hint, input);
    modal.classList.add('show');
    if (container) container.style.transform = 'translateY(0)';
    input.value = '';
    setTimeout(() => {
      input.focus();
      setTimeout(() => ViewFilter.adjustModalPosition(), 150);
    }, 100);
  },

  /**
   * 关闭批量选择弹窗
   */
  closeBatchModal: () => {
    const modal = document.getElementById('batchModal');
    const input = document.getElementById('batchModalInput');
    const container = modal?.querySelector('.batch-modal-content');
    if (input) input.blur();
    if (modal) modal.classList.remove('show');
    if (container) container.style.transform = 'translateY(0)';
  },

  _getExcludeNumbers: (raw) => {
    const nums = raw.split(Utils.SPLIT_TOKEN_REGEX).map(Number).filter(Utils.isValidLotteryNum);
    const _rawNums = (raw.match(/\d+/g) || []).map(Number).filter(Utils.isValidLotteryNum);
    Utils.mergeUnique(nums, _rawNums).forEach(n => {
      if (!nums.includes(n)) nums.push(n);
    });
    return nums;
  },

  _confirmExclude: (raw) => {
    const nums = ViewBatchModal._getExcludeNumbers(raw);
    if (nums.length === 0) {
      Toast.show('请输入有效的号码(1-49)');
      return;
    }
    const state = StateManager._state;
    if (state.lockExclude) {
      ViewFilter.closeBatchModal();
      Toast.show('已锁定排除号码');
      return;
    }
    const newExcluded = [...state.excluded];
    const newHistory = [...state.excludeHistory];
    let count = 0;
    nums.forEach(num => {
      if (!newExcluded.includes(num)) { newExcluded.push(num); newHistory.push([num, 'in']); count++; }
    });
    StateManager.setState({ excluded: newExcluded, excludeHistory: newHistory });
    ViewFilter.closeBatchModal();
    Toast.show(`已排除 ${count} 个号码`);
  },

  _appendNumberNames: (names, raw) => {
    const isFirstGroupNum = CONFIG.NUMBER_GROUPS.includes(ViewFilter._batchTargetGroups[0]);
    if (!isFirstGroupNum) return;
    const extraNumStrs = (raw.match(/\d+/g) || [])
      .map(n => String(Number(n)))
      .filter(n => { const num = Number(n); return num >= 1 && num <= 49; });
    Utils.mergeUnique(names, extraNumStrs).forEach(n => {
      if (!names.includes(n)) names.push(n);
    });
  },

  _getMatchedValues: (group, names) => {
    const allTagValues = Utils.getTagValues(group);
    const lockedSet = new Set(StateManager._state.locked[group] || []);
    const isNumGroup = CONFIG.NUMBER_GROUPS.includes(group);
    return allTagValues.filter(v => {
      if (lockedSet.has(v)) return false;
      if (isNumGroup) {
        const numVal = Number(v);
        return names.some(n => {
          const targetNum = Number(n);
          return !isNaN(targetNum) && targetNum === numVal;
        });
      }
      return names.some(n => v.includes(n) || n.includes(v));
    });
  },

  _selectGroups: (names) => {
    let totalMatched = 0;
    ViewFilter._batchTargetGroups.forEach(group => {
      const matched = ViewBatchModal._getMatchedValues(group, names);
      totalMatched = matched.length;
      StateManager._setSelected(group, matched);
    });
    return totalMatched;
  },

  _getAllTagValues: () => {
    const allTagValues = [];
    ViewFilter._batchTargetGroups.forEach(group => {
      Utils.getTagValues(group).forEach(val => allTagValues.push(String(val)));
    });
    return allTagValues;
  },

  _isNameMatched: (nameStr, allTagValues) => {
    return allTagValues.some(tagVal =>
      tagVal.includes(nameStr) || nameStr.includes(tagVal) ||
      (CONFIG.NUMBER_GROUPS.includes(ViewFilter._batchTargetGroups[0]) && Number(nameStr) === Number(tagVal))
    );
  },

  _getUnmatchedNames: (names) => {
    const allTagValues = ViewBatchModal._getAllTagValues();
    const unmatchedNames = [];
    names.forEach(name => {
      const nameStr = String(name).trim();
      if (!ViewBatchModal._isNameMatched(nameStr, allTagValues) && nameStr) {
        unmatchedNames.push(nameStr);
      }
    });
    return unmatchedNames;
  },

  _removeNumericUnmatched: (unmatchedNames) => {
    if (CONFIG.NUMBER_GROUPS.includes(ViewFilter._batchTargetGroups[0])) return;
    for (let i = unmatchedNames.length - 1; i >= 0; i--) {
      if (/^\d+$/.test(unmatchedNames[i])) unmatchedNames.splice(i, 1);
    }
  },

  _confirmTagSelect: (raw) => {
    const names = raw.split(Utils.SPLIT_TOKEN_REGEX).filter(Boolean);
    if (names.length === 0) {
      Toast.show('未识别到有效名称');
      return;
    }
    ViewBatchModal._appendNumberNames(names, raw);
    const totalMatched = ViewBatchModal._selectGroups(names);
    const unmatchedNames = ViewBatchModal._getUnmatchedNames(names);
    ViewBatchModal._removeNumericUnmatched(unmatchedNames);
    ViewFilter.closeBatchModal();
    if (unmatchedNames.length > 0) {
      Toast.show(`已选择 ${totalMatched} 个，无法识别：${unmatchedNames.join(', ')}`);
    } else {
      Toast.show(`已选择 ${names.length} 个名称`);
    }
  },

  /**
   * 确认批量选择
   */
  confirmBatchSelect: () => {
    const input = document.getElementById('batchModalInput');
    if (!input) return;
    const raw = input.value.trim();
    if (!raw) {
      Toast.show('请输入要选择的名称');
      return;
    }
    const groups = ViewFilter._batchTargetGroups;
    if (groups.length === 1 && groups[0] === 'exclude') {
      ViewBatchModal._confirmExclude(raw);
      return;
    }
    ViewBatchModal._confirmTagSelect(raw);
  }
};

// 兼容路径：挂载到 ViewFilter，使 event.js 中 ViewFilter.xxx() 调用不变
if (typeof ViewFilter !== 'undefined' && ViewFilter) {
  Object.assign(ViewFilter, ViewBatchModal);
}
