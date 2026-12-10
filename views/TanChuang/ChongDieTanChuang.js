/**
 * 视图层：重叠号码弹窗（拆分自 view-filter.js，2026-06-05）
 * @namespace ViewOverlapModal
 * 包含：showOverlapModal
 * 依赖：Business.calcOverlapNumbers / Toast
 *
 * 拆分原则（只新增不破坏）：
 * - 原 ViewFilter.showOverlapModal() 调用方式完全保留（通过文件末尾的 Object.assign 挂载）
 * - 内部实现保持与拆分前等价（动态创建 modal、复制按钮处理等）
 *
 * 2026-12-09：全面统一设计变量
 * - 移除内联注入的 `@media (prefers-color-scheme: dark)` 样式块，
 *   改用 var(--card) / var(--text) / var(--sub-text) / var(--border) 等令牌，
 *   与 platform/web/modals 下的弹窗保持一致。
 */
const ViewOverlapModal = {
  _createModal: (overlapData) => {
    const modal = document.createElement('div');
    modal.id = 'overlapModal';
    modal.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.45);
      -webkit-backdrop-filter: blur(8px);
      backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      opacity: 0;
      visibility: hidden;
      transition: opacity 0.25s ease, visibility 0.25s ease;
    `;
    modal.innerHTML = ViewOverlapModal._getModalHtml(overlapData);
    return modal;
  },

  _getModalHtml: (overlapData) => `
      <div id="overlapModalPanel" style="
        background: var(--modal-bg, var(--card));
        border-radius: var(--modal-panel-radius, 20px);
        padding: 24px;
        width: 90%;
        max-width: 400px;
        max-height: 80vh;
        box-shadow: var(--modal-panel-shadow, 0 20px 60px rgba(0, 0, 0, 0.25));
        -webkit-backdrop-filter: blur(var(--modal-glass-blur, 30px)) saturate(var(--modal-glass-saturate, 1.8));
        backdrop-filter: blur(var(--modal-glass-blur, 30px)) saturate(var(--modal-glass-saturate, 1.8));
        border: 0.5px solid var(--border);
        transform: scale(0.95) translateY(10px);
        transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
        overflow: hidden;
        display: flex;
        flex-direction: column;
      ">
        ${ViewOverlapModal._getModalHeaderHtml(overlapData)}
        <div style="
          flex: 1;
          overflow-y: auto;
          padding: 8px 0;
        ">
          <div id="overlapContent"></div>
        </div>
        ${ViewOverlapModal._getModalFooterHtml()}
      </div>
    `,

  _getModalHeaderHtml: (overlapData) => `
        <div style="
          font-size: 16px;
          font-weight: 600;
          color: var(--text);
          margin-bottom: 16px;
          text-align: center;
        ">重叠号码 <span style="font-size: 12px; color: var(--sub-text); font-weight: normal;">(共${overlapData.overlapNums.length}个)</span></div>
        <div style="
          font-size: 12px;
          color: var(--sub-text);
          margin-bottom: 12px;
          text-align: center;
        ">基于${overlapData.totalSchemes}个方案计算</div>
    `,

  _getModalFooterHtml: () => `
        <div style="
          display: flex;
          gap: 12px;
          margin-top: 20px;
        ">
          <button id="overlapCloseBtn" style="
            flex: 1;
            padding: 12px;
            border: none;
            border-radius: 12px;
            background: var(--primary-bg);
            color: #fff;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
          ">关闭</button>
        </div>
    `,

  _renderContent: (content, groupedNums, sortedCounts) => {
    content.innerHTML = sortedCounts.map(count => {
      return ViewOverlapModal._renderGroup(count, groupedNums[count]);
    }).join('');
  },

  _renderGroup: (count, nums) => {
    const numStr = nums.map(item => item.s).join(' ');
    return `<div style="margin-bottom: 16px; padding: 12px; background: var(--bg-secondary); border-radius: 12px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <div style="font-size: 13px; font-weight: 600; color: var(--fg-ios-blue);">${count}次 (${nums.length}个号码)</div>
        <button class="copy-nums-btn" data-nums="${numStr}" style="padding: 4px 10px; border: none; border-radius: 6px; background: var(--primary-bg); color: #fff; font-size: 11px; cursor: pointer;">复制</button>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 6px;">
        ${nums.map(item => ViewOverlapModal._renderNumber(item)).join('')}
      </div>
    </div>`;
  },

  _renderNumber: (item) => {
    const color = item.color === '红' ? 'var(--miss)' : item.color === '蓝' ? 'var(--blue)' : 'var(--green)';
    return `
          <div style="display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 6px; background: var(--card); border: 1px solid var(--border); border-radius: 6px;">
            <div style="
              width: 24px;
              height: 24px;
              border-radius: 50%;
              display: flex;
              align-items: center;
              justify-content: center;
              background: ${color};
              color: #fff;
              font-size: 11px;
              font-weight: bold;
            ">${item.s}</div>
            <div style="font-size: 10px; color: var(--sub-text);">${item.zodiac}</div>
          </div>
        `;
  },

  _showModal: (modal) => {
    setTimeout(() => {
      modal.style.opacity = '1';
      modal.style.visibility = 'visible';
      modal.querySelector('#overlapModalPanel').style.transform = 'scale(1) translateY(0)';
    }, 10);
  },

  _closeModal: (modal) => {
    modal.style.opacity = '0';
    modal.style.visibility = 'hidden';
    modal.querySelector('#overlapModalPanel').style.transform = 'scale(0.95) translateY(10px)';
    setTimeout(() => ViewOverlapModal._removeModal(modal), 300);
  },

  _removeModal: (modal) => {
    if (modal.parentNode) {
      modal.parentNode.removeChild(modal);
    }
  },

  _bindModalEvents: (modal) => {
    const closeModal = () => ViewOverlapModal._closeModal(modal);
    modal.querySelector('#overlapCloseBtn').addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    modal.querySelectorAll('.copy-nums-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const nums = btn.dataset.nums;
        Utils.copyToClipboard(nums, { successMsg: `已复制: ${nums}` });
      });
    });
  },

  /**
   * 显示重叠号码弹窗
   */
  showOverlapModal: () => {
    const overlapData = Business.calcOverlapNumbers();
    if (overlapData.totalSchemes === 0) {
      Toast.show('暂无保存的方案');
      return;
    }
    if (overlapData.overlapNums.length === 0) {
      Toast.show('没有重叠的号码');
      return;
    }
    const { groupedNums, sortedCounts } = Business.groupOverlapNums(overlapData.overlapNums);
    const modal = ViewOverlapModal._createModal(overlapData);
    document.body.appendChild(modal);
    ViewOverlapModal._renderContent(modal.querySelector('#overlapContent'), groupedNums, sortedCounts);
    ViewOverlapModal._showModal(modal);
    ViewOverlapModal._bindModalEvents(modal);
  }
};

// 兼容路径：挂载到 ViewFilter，使 event.js 中 ViewFilter.showOverlapModal() 调用不变
if (typeof ViewFilter !== 'undefined' && ViewFilter) {
  Object.assign(ViewFilter, ViewOverlapModal);
}
