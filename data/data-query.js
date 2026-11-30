const DataQuery = {
  /**
   * 缓存：号码到所有属性的映射
   * @private
   */
  _numToAttrMap: null,
  
  /**
   * 缓存：属性到号码的反向映射
   * @private
   */
  _attrToNumMap: null,

  /**
   * 初始化数据查询模块（预计算所有映射关系）
   */
  init: () => {
    if(DataQuery._numToAttrMap && DataQuery._attrToNumMap) {
      return;
    }
    
    DataQuery._numToAttrMap = {};
    DataQuery._attrToNumMap = {
      zodiac: {},
      color: {},
      element: {},
      type: {},
      head: {},
      tail: {},
      sum: {},
      sumOdd: {},
      sumSize: {},
      tailSize: {},
      bs: {},
      colorsx: {}
    };
    
    for(let num = 1; num <= 49; num++) {
      const attrs = DataQuery.getNumAttrs(num);
      DataQuery._numToAttrMap[num] = attrs;
      
      Object.keys(attrs).forEach(key => {
        if(DataQuery._attrToNumMap[key]) {
          if(!DataQuery._attrToNumMap[key][attrs[key]]) {
            DataQuery._attrToNumMap[key][attrs[key]] = [];
          }
          DataQuery._attrToNumMap[key][attrs[key]].push(num);
        }
      });
    }
  },

  /**
   * 获取单个号码的所有属性
   * @param {number} num - 号码 (1-49)
   * @returns {Object} 包含所有属性的对象
   */
  getNumAttrs: (num) => {
    num = Number(num);
    const s = Utils.formatNum(num);
    const head = Math.floor(num / 10);
    const tail = num % 10;
    const sum = head + tail;
    const sumOdd = sum % 2 === 1 ? '合单' : '合双';
    const sumSize = sum >= 7 ? '合大' : '合小';
    const tailSize = tail >= 5 ? '尾大' : '尾小';
    const big = num >= 25 ? '大' : '小';
    const odd = num % 2 === 1 ? '单' : '双';
    const bs = big + odd;
    
    const color = Utils.getColorName(num);
    const element = Utils.getWuxing(num);
    
    const type = CONFIG.JIAQIN.includes(DataQuery._getZodiacByNum(num)) ? '家禽' : '野兽';
    
    return {
      num,
      s,
      color,
      element,
      zodiac: DataQuery._getZodiacByNum(num),
      type,
      head,
      tail,
      sum,
      sumOdd,
      sumSize,
      tailSize,
      big,
      odd,
      bs,
      colorsx: color + odd
    };
  },

  /**
   * 根据号码获取生肖（私有辅助方法）
   * @private
   * @param {number} num - 号码
   * @returns {string} 生肖
   */
  _getZodiacByNum: (num) => {
    const state = StateManager._state;
    if(state.zodiacCycle && state.zodiacCycle.length === 12) {
      return state.zodiacCycle[(num - 1) % 12];
    }
    const fallbackCycle = ['鼠','牛','虎','兔','龙','蛇','马','羊','猴','鸡','狗','猪'];
    return fallbackCycle[(num - 1) % 12];
  },

  /**
   * 通过属性获取号码列表
   * @param {string} attrType - 属性类型 (zodiac/color/element/type/head/tail/sum/bs/colorsx)
   * @param {string|number} attrValue - 属性值
   * @returns {Array<number>} 号码列表
   */
  getNumsByAttr: (attrType, attrValue) => {
    DataQuery.init();
    if(!DataQuery._attrToNumMap[attrType]) {
      return [];
    }
    return DataQuery._attrToNumMap[attrType][attrValue] || [];
  },

  /**
   * 2026-12-01 新增：注册自定义属性→号码映射（主页自定义卡片用）
   * 自定义卡片标签选中后，筛选逻辑通过 getNumsByAttr(group, value) 取号码集合
   * @param {string} group - 自定义分组名（须与卡片 data-group 一致）
   * @param {Object} valueToNums - { 标签值: [1..49 号码] }
   */
  registerCustomAttrMap: (group, valueToNums) => {
    DataQuery.init();
    if (!group || !valueToNums || typeof valueToNums !== 'object') return;
    const map = {};
    Object.keys(valueToNums).forEach(function(v) {
      const nums = valueToNums[v];
      if (Array.isArray(nums)) {
        const clean = nums.filter(function(n) {
          return typeof n === 'number' && n >= 1 && n <= 49;
        });
        if (clean.length) map[String(v)] = clean;
      }
    });
    DataQuery._attrToNumMap[group] = map;
  },

  /**
   * 2026-12-01 新增：移除自定义属性映射
   * @param {string} group - 自定义分组名
   */
  removeCustomAttrMap: (group) => {
    if (DataQuery._attrToNumMap) delete DataQuery._attrToNumMap[group];
  },

  /**
   * 批量查询：通过多个属性获取交集号码
   * @param {Object} conditions - 查询条件对象 {zodiac: '鼠', color: '红', ...}
   * @returns {Array<number>} 符合所有条件的号码列表
   */
  getNumsByConditions: (conditions) => {
    DataQuery.init();
    let result = Array.from({length: 49}, (_, i) => i + 1);
    
    Object.keys(conditions).forEach(attrType => {
      const attrValue = conditions[attrType];
      const nums = DataQuery.getNumsByAttr(attrType, attrValue);
      result = result.filter(n => nums.includes(n));
    });
    
    return result;
  },

  /**
   * 检查号码是否符合某个属性
   * @param {number} num - 号码
   * @param {string} attrType - 属性类型
   * @param {string|number} attrValue - 属性值
   * @returns {boolean}
   */
  checkNumAttr: (num, attrType, attrValue) => {
    const attrs = DataQuery.getNumAttrs(num);
    return attrs[attrType] === attrValue;
  },

  /**
   * 获取两个号码的所有共同属性
   * @param {number} num1 - 号码1
   * @param {number} num2 - 号码2
   * @returns {Array<string>} 共同属性列表
   */
  getCommonAttrs: (num1, num2) => {
    const attrs1 = DataQuery.getNumAttrs(num1);
    const attrs2 = DataQuery.getNumAttrs(num2);
    const common = [];

    ['zodiac', 'color', 'element', 'type', 'big', 'odd', 'bs', 'colorsx'].forEach(key => {
      if(attrs1[key] === attrs2[key]) {
        common.push(key);
      }
    });

    return common;
  },

  // ============================================================
  // 增量计算工具（2026-06-09 性能优化）
  // ============================================================

  /**
   * 历史数据快照（用于增量计算）
   * @private
   */
  _historySnapshot: {
    length: 0,
    lastExpect: null,
    lastTimestamp: 0
  },

  /**
   * 检查历史数据是否变化（性能优化：避免重复计算）
   * @param {Array} historyData - 当前历史数据
   * @returns {boolean} true 表示数据有变化，需要重新计算
   */
  hasHistoryChanged: (historyData) => {
    if (!Array.isArray(historyData)) return false;
    const snap = DataQuery._historySnapshot;
    const lastItem = historyData[historyData.length - 1];
    const lastExpect = lastItem ? (lastItem.expect || '') : null;
    return snap.length !== historyData.length || snap.lastExpect !== lastExpect;
  },

  /**
   * 更新历史数据快照
   * @param {Array} historyData - 当前历史数据
   */
  updateHistorySnapshot: (historyData) => {
    if (!Array.isArray(historyData)) return;
    const lastItem = historyData[historyData.length - 1];
    DataQuery._historySnapshot = {
      length: historyData.length,
      lastExpect: lastItem ? (lastItem.expect || '') : null,
      lastTimestamp: Date.now()
    };
  },

  /**
   * 增量计算工具：基于上次结果 + 新增数据计算
   * @param {Array} oldData - 旧数据
   * @param {Array} newData - 新数据
   * @param {Object} cachedStats - 上次统计结果
   * @param {Function} reducer - 归约函数 (item, stats) => void
   * @returns {Object} 新的统计结果
   */
  incrementalReduce: (oldData, newData, cachedStats, reducer) => {
    const stats = cachedStats || {};
    if (!Array.isArray(newData)) return stats;
    for (let i = 0; i < newData.length; i++) {
      reducer(newData[i], stats);
    }
    return stats;
  }
};
