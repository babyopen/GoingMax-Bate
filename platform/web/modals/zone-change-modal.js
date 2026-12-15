/**
 * 平台层：区域变动追踪完整记录弹窗
 * 职责：展示单窗口区域变动追踪 / 多窗口区域追踪的全部记录（默认卡片仅显示前 2 条）
 * 复用：行样式 .zone-change-item / .zone-change-combo-item / .zone-change-zone-tag 等，由 card.css 提供
 * 触发：event.js 中 data-action="toggleZoneChangeList" / "toggleZoneChangeComboList" 调用 show / showCombo
 */
const ZoneChangeModal = {
  _modal: null,

  init: function() {
    if (ZoneChangeModal._modal) return;

    const modal = document.createElement('div');
    modal.id = 'zone-change-modal';
    modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:var(--overlay);display:flex;align-items:center;justify-content:center;z-index:1001;opacity:0;visibility:hidden;transition:opacity 0.3s ease;backdrop-filter:blur(var(--lg-blur)) saturate(var(--lg-saturate));-webkit-backdrop-filter:blur(var(--lg-blur)) saturate(var(--lg-saturate));';

    const panel = document.createElement('div');
    panel.style.cssText = 'position:relative;background:var(--lg-bg);border-radius:20px;padding:20px;width:90%;max-width:380px;max-height:82vh;display:flex;flex-direction:column;box-shadow:var(--lg-inset-highlight),var(--lg-inset-shadow),var(--lg-outer-shadow);transform:scale(0.95);transition:transform 0.3s cubic-bezier(0.34,1.56,0.64,1);overflow:hidden;border:0.5px solid var(--lg-border);backdrop-filter:blur(var(--lg-blur)) saturate(var(--lg-saturate));-webkit-backdrop-filter:blur(var(--lg-blur)) saturate(var(--lg-saturate));';

    // iOS 27 高光渐变叠加层（顶部亮 -> 透明，模拟玻璃反光）
    const specular = document.createElement('div');
    specular.style.cssText = 'position:absolute;top:0;left:0;right:0;height:60%;background:var(--lg-specular);pointer-events:none;border-radius:20px 20px 0 0;';
    panel.appendChild(specular);

    const header = document.createElement('div');
    header.style.cssText = 'position:relative;z-index:1;display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding-bottom:12px;border-bottom:0.5px solid var(--lg-border);';

    const title = document.createElement('div');
    title.id = 'zone-change-modal-title';
    title.style.cssText = 'font-size:15px;font-weight:600;color:var(--text);letter-spacing:-0.01em;';

    const closeBtn = document.createElement('button');
    closeBtn.id = 'zone-change-modal-close';
    closeBtn.textContent = '×';
    closeBtn.style.cssText = 'background:none;border:none;font-size:24px;color:var(--sub-text);cursor:pointer;padding:0;width:32px;height:32px;display:flex;align-items:center;justify-content:center;line-height:1;border-radius:50%;transition:background 0.15s ease,color 0.15s ease,transform 0.15s ease;';

    header.appendChild(title);
    header.appendChild(closeBtn);

    const body = document.createElement('div');
    body.id = 'zone-change-modal-body';
    body.style.cssText = 'position:relative;z-index:1;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:6px;scrollbar-width:thin;scrollbar-color:var(--border) transparent;padding:0 2px;';

    panel.appendChild(header);
    panel.appendChild(body);
    modal.appendChild(panel);
    document.body.appendChild(modal);

    ZoneChangeModal._modal = modal;

    closeBtn.addEventListener('click', function() {
      ZoneChangeModal.hide();
    });

    closeBtn.addEventListener('touchstart', function() {
      closeBtn.style.background = 'var(--border)';
      closeBtn.style.color = 'var(--text)';
      closeBtn.style.transform = 'scale(0.88)';
    }, { passive: true });

    closeBtn.addEventListener('touchend', function() {
      closeBtn.style.background = 'none';
      closeBtn.style.color = 'var(--sub-text)';
      closeBtn.style.transform = 'scale(1)';
    });

    modal.addEventListener('click', function(e) {
      if (e.target === modal) {
        ZoneChangeModal.hide();
      }
    });
  },

  show: function(records, windowSize) {
    if (!records || !records.length) return;
    ZoneChangeModal.init();

    const wsLabel = (windowSize === 24) ? '24期' : (windowSize === 36 ? '36期' : '12期');
    document.getElementById('zone-change-modal-title').textContent = '区域变动追踪（' + wsLabel + ' · 共' + records.length + '期）';

    let html = '<div style="display:flex;align-items:center;gap:6px;padding:8px;border-bottom:0.5px solid var(--lg-border);margin-bottom:4px;font-size:10px;color:var(--sub-text);font-weight:500;background:var(--lg-header-bg);border-radius:8px;">';
    html += '<span style="min-width:40px;">期号</span>';
    html += '<span style="min-width:24px;">生肖</span>';
    html += '<span>间隔</span>';
    html += '<span style="margin-left:auto;">原区域 → 新区域</span>';
    html += '</div>';

    records.forEach(function(r) {
      const changeClass = r.changed ? 'zone-changed' : 'zone-unchanged';
      const arrow = r.changed ? '↗' : '→';
      const missText = r.missInterval === -1 ? '首现' : '隔' + r.missInterval + '期';
      const rowCardStyle = r.changed ? 'background:var(--lg-row-bg);border:0.5px solid var(--lg-row-border);' : 'background:transparent;border:0.5px solid transparent;';
      html += '<div class="zone-change-item ' + changeClass + '" style="border-radius:8px;padding:8px;' + rowCardStyle + '">';
      html += '<span class="zone-change-expect">' + r.expect + '期</span>';
      html += '<span class="zone-change-zodiac">' + r.zodiac + '</span>';
      html += '<span class="zone-change-miss">' + missText + '</span>';
      html += '<span style="flex:1;"></span>';
      html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(r.prevZone, '') + '">' + r.prevZone + '</span>';
      html += '<span class="zone-change-arrow">' + arrow + '</span>';
      html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(r.curZone, '') + '">' + r.curZone + '</span>';
      html += '</div>';
    });

    document.getElementById('zone-change-modal-body').innerHTML = html;

    ZoneChangeModal._modal.style.opacity = '1';
    ZoneChangeModal._modal.style.visibility = 'visible';
    ZoneChangeModal._modal.querySelector('div').style.transform = 'scale(1)';
  },

  /**
   * 展示多窗口区域追踪完整记录（12/24/36 三窗口 prevZone）
   * @param {Array} baseRecords - 基础记录数组（含 expect / zodiac）
   * @param {Object} recordMaps - { map12, map24, map36 } 按 expect 索引的 prevZone
   */
  showCombo: function(baseRecords, recordMaps) {
    if (!baseRecords || !baseRecords.length || !recordMaps) return;
    ZoneChangeModal.init();

    document.getElementById('zone-change-modal-title').textContent = '区域追踪（12-24-36 · 共' + baseRecords.length + '期）';

    let html = '<div style="display:flex;align-items:center;gap:6px;padding:8px;border-bottom:0.5px solid var(--lg-border);margin-bottom:4px;font-size:10px;color:var(--sub-text);font-weight:500;background:var(--lg-header-bg);border-radius:8px;">';
    html += '<span style="min-width:60px;">期号</span>';
    html += '<span style="min-width:24px;">生肖</span>';
    html += '<span style="margin-left:auto;">12期 - 24期 - 36期</span>';
    html += '</div>';

    baseRecords.forEach(function(r) {
      const rec12 = recordMaps.map12[r.expect];
      const rec24 = recordMaps.map24[r.expect];
      const rec36 = recordMaps.map36[r.expect];
      const z12 = rec12 ? rec12.prevZone : '-';
      const z24 = rec24 ? rec24.prevZone : '-';
      const z36 = rec36 ? rec36.prevZone : '-';
      html += '<div class="zone-change-combo-item" style="background:var(--lg-row-bg);border-radius:8px;padding:8px;border:0.5px solid var(--lg-row-border);">';
      html += '<span class="zone-change-expect">' + r.expect + '期</span>';
      html += '<span class="zone-change-zodiac">' + r.zodiac + '</span>';
      html += '<span class="zone-change-combo-zones">';
      html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(z12, '') + '">' + z12 + '</span>';
      html += '<span class="zone-change-combo-sep">-</span>';
      html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(z24, '') + '">' + z24 + '</span>';
      html += '<span class="zone-change-combo-sep">-</span>';
      html += '<span class="zone-change-zone-tag ' + ViewCommon.getZoneClass(z36, '') + '">' + z36 + '</span>';
      html += '</span></div>';
    });

    document.getElementById('zone-change-modal-body').innerHTML = html;

    ZoneChangeModal._modal.style.opacity = '1';
    ZoneChangeModal._modal.style.visibility = 'visible';
    ZoneChangeModal._modal.querySelector('div').style.transform = 'scale(1)';
  },

  hide: function() {
    if (!ZoneChangeModal._modal) return;
    ZoneChangeModal._modal.style.opacity = '0';
    ZoneChangeModal._modal.style.visibility = 'hidden';
    ZoneChangeModal._modal.querySelector('div').style.transform = 'scale(0.95)';
  }
};
