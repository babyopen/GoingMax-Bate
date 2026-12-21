const EventBinder = {
  // ============================================================
  // 2026-07-21 变更：标签由"双击锁定"改为"长按锁定"
  // 删除自定义双击检测状态（_lastTagClick / _tagDblClickGuardUntil）
  // 改用统一的长按定时器实现
  // ============================================================

  // ============================================================
  // 2026-07-04 新增：长按检测状态（个人中心页长按 div 弹出书签菜单）
  // 2026-07-21 扩展：长按 .tag 触发锁定/解锁
  // ============================================================
  _longPressTimer: null,
  _longPressResolved: null, // { kind, el, id?, title? }
  _longPressStartX: 0,
  _longPressStartY: 0,
  _longPressTriggered: false,
  // 2026-07-21 优化：触屏笔记本同时发 touchstart + mousedown 时避免双重启动 timer
  // 计数 > 0 表示已有 touch 在握持中，mousedown 应忽略
  _touchActiveCount: 0,
  // 长按命中后 500ms 内不再触发 click（避免长按抬起触发单击选中）
  _longPressClickGuardUntil: 0,
  // 长按阈值（毫秒）
  LONG_PRESS_DURATION: 600,
  // 滑动容差（超过则取消长按，避免误触发）
  LONG_PRESS_MOVE_TOLERANCE: 12,
  // 标签点击节流（防止快速连续点击误触，单位：毫秒）
  TAG_CLICK_THROTTLE: 150,
  _lastTagClickTime: 0,
  _lastTagClickedEl: null,
  // 震动反馈开关
  _hapticEnabled: true,
  // iOS设备检测
  _isIOS: /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream,

  /**
   * 触觉震动反馈（统一入口）
   * Android: 使用系统震动API
   * iOS: 使用视觉动画替代（iOS Safari不支持navigator.vibrate）
   * @param {number|Array} pattern - 震动模式：数字=单次震动时长(ms)，数组=震动节奏如[10,30,10]
   * @param {Element} [targetEl] - 可选：触发元素，用于在iOS上添加视觉反馈
   */
  hapticFeedback: function(pattern = 10, targetEl = null) {
    if (!this._hapticEnabled) return;

    // 判断反馈强度类型
    let type = 'light';
    if (Array.isArray(pattern)) {
      type = 'heavy';
    } else if (pattern >= 15) {
      type = 'medium';
    }

    // 统一走 NativeBridge.lightImpact()：自动联动设置页「震动反馈」开关，
    // iOS / Android 真机调用 Capacitor Haptics，Web 端回退 navigator.vibrate
    if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.lightImpact === 'function') {
      NativeBridge.lightImpact();
    } else if (navigator.vibrate && !this._isIOS) {
      try {
        navigator.vibrate(pattern);
      } catch (_) {}
    }

    // 所有平台：如果传入了目标元素，添加短暂的脉冲视觉反馈
    if (targetEl) {
      targetEl.classList.add('haptic-pulse');
      setTimeout(() => {
        if (targetEl) targetEl.classList.remove('haptic-pulse');
      }, type === 'heavy' ? 200 : 120);
    }
  },

  /**
   * 初始化所有事件绑定
   */
  init: () => {
    // 注入标签点击态样式
    EventBinder._injectTagClickStyle();
    
    // 全局点击事件委托
    document.addEventListener('click', EventBinder.handleGlobalClick);
    // 2026-07-21 变更：标签由"双击锁定"改为"长按锁定"，不再监听 dblclick
    // 保留 dblclick 委托用于标记按钮清除标记（handleDoubleClick 中处理）
    document.addEventListener('dblclick', EventBinder.handleDoubleClick);
    // 键盘回车/空格事件（无障碍支持）
    document.addEventListener('keydown', EventBinder.handleKeyDown);
    // 滚动事件（已节流）
    // v2.0.9 修复：html/body 都被设为 overflow:hidden，window 永远不滚动
    // 真实滚动容器是 .page-scroll，scroll 监听必须挂到它上面
    const _pageScrollEl = document.querySelector('.page-scroll');
    if (_pageScrollEl) {
      _pageScrollEl.addEventListener('scroll', Business.handleScroll, { passive: true });
    }
    // 点击空白关闭快捷导航
    document.addEventListener('click', EventBinder.handleClickOutside);
    // 触摸事件 passive 监听（移动端滚动性能优化）
    document.addEventListener('touchstart', EventBinder.handleTouchStart, { passive: true });
    document.addEventListener('touchmove', EventBinder.handleTouchMove, { passive: true });
    document.addEventListener('touchend', EventBinder.handleTouchEnd, { passive: true });
    document.addEventListener('touchcancel', EventBinder.handleTouchEnd, { passive: true });
    // 2026-07-21 新增：桌面浏览器 mousedown/mouseup 长按路径
    // 原因：macOS 桌面浏览器不触发 touchstart，调试/桌面用户也必须能用"按住"锁定
    // 注：未使用 mouseover/mouseenter/mouseleave/hover（项目规范禁用）
    document.addEventListener('mousedown', EventBinder.handleMouseDown);
    document.addEventListener('mouseup', EventBinder.handleMouseUp);
    // 兜底：mousemove 超容差即视为离开（与 touchmove 一致）
    document.addEventListener('mousemove', EventBinder.handleMouseMove);
    // 2026-11-30 新增：系统设置页文本/下拉输入（系统事件无法用 click 委托）
    document.addEventListener('input', EventBinder.handleSettingsInput);
    document.addEventListener('change', EventBinder.handleSettingsChange);
    // 页面卸载清理
    window.addEventListener('beforeunload', Business.handlePageUnload);
    // 全局错误捕获
    window.addEventListener('error', EventBinder.handleGlobalError);
    
    // 分析页面：全维度分析选择器change事件（符合分层规范：事件层负责DOM查询）
    const analyzeSelect = document.getElementById('analyzeSelect');
    if(analyzeSelect) {
      analyzeSelect.addEventListener('change', function() {
        const customNumEl = document.getElementById('customNum');
        const domValues = {
          custom: customNumEl ? customNumEl.value.trim() : '',
          selectVal: analyzeSelect.value
        };
        Business.syncAnalyze(domValues);
      });
      analyzeSelect.addEventListener('input', function() {
        const customNumEl = document.getElementById('customNum');
        const domValues = {
          custom: customNumEl ? customNumEl.value.trim() : '',
          selectVal: analyzeSelect.value
        };
        Business.syncAnalyze(domValues);
      });
    }

    // 分析页面：自定义期数输入事件（防抖优化，符合分层规范）
    const customNum = document.getElementById('customNum');
    if(customNum) {
      const debouncedSync = Utils.debounce(() => {
        const analyzeSelectEl = document.getElementById('analyzeSelect');
        const domValues = {
          custom: customNum.value.trim(),
          selectVal: analyzeSelectEl ? analyzeSelectEl.value : '12'
        };
        Business.syncAnalyze(domValues);
      }, 300);
      customNum.addEventListener('input', function() {
        debouncedSync();
      });
    }
    
    // 弹窗键盘监听（移动端键盘弹出时调整弹窗位置）
    let resizeTimer;
    function onViewportChange() {
      if (typeof ViewFilter !== 'undefined' && ViewFilter.adjustModalPosition) {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => ViewFilter.adjustModalPosition(), 100);
      }
    }
    window.addEventListener('resize', onViewportChange);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', onViewportChange);
    }
    
    // 分析页面：特码生肖关联选择器change事件（符合分层规范：事件层负责DOM查询）
    const zodiacAnalyzeSelect = document.getElementById('zodiacAnalyzeSelect');
    if(zodiacAnalyzeSelect) {
      zodiacAnalyzeSelect.addEventListener('change', function() {
        const zodiacCustomNumEl = document.getElementById('zodiacCustomNum');
        const domValues = {
          customPeriod: zodiacCustomNumEl ? zodiacCustomNumEl.value.trim() : '',
          selectPeriodVal: zodiacAnalyzeSelect.value
        };
        Business.syncZodiacAnalyze(domValues);
      });
    }
    
    // 隐藏已废弃的号码数量选择器 + 自定义数量输入框
    const numCountSelect = document.getElementById('numCountSelect');
    if (numCountSelect) numCountSelect.style.display = 'none';
    const customNumCount = document.getElementById('customNumCount');
    if (customNumCount) customNumCount.style.display = 'none';
  },

  /**
   * 全局双击处理（标记按钮清除标记）
   * 2026-07-21 变更：标签双击锁定/解锁改为长按（见 handleTouchStart），此处不再处理 .tag
   * @param {MouseEvent} e - 双击事件
   */
  handleDoubleClick: (e) => {
    const target = e.target;
    // 标记按钮双击：清空该分组所有标记（支持多分组按钮）
    const markBtn = target.closest('.btn-mini[data-action="markGroup"]');
    if (markBtn) {
      const groupAttr = markBtn.dataset.group;
      if (groupAttr) {
        const groups = groupAttr.split(',');
        groups.forEach(g => StateManager.clearGroupMarks(g));
        Toast.show('已清除所有标记');
      }
      return;
    }
    // 标签双击锁定/解锁已迁移到长按（见 handleTouchStart），此处不处理
  },

  /**
   * 全局点击处理
   * @param {MouseEvent} e - 点击事件
   */
  handleGlobalClick: (e) => {
    const target = e.target;

    // 1. 筛选标签点击
    // 2026-07-21 变更：标签锁定/解锁由双击改为长按，此处只处理单击选中
    // 2026-08-15 优化：添加点击节流，防止快速点击误触；添加即时视觉反馈
    const tag = target.closest('.tag[data-group]');
    if(tag){
      // 长按保护窗：长按命中后 500ms 内不再响应 click，避免长按抬起触发选中
      if (Date.now() < EventBinder._longPressClickGuardUntil) {
        return;
      }
      
      // 点击节流：防止快速连续点击（150ms内重复点击同一个标签忽略）
      const now = Date.now();
      if (now - EventBinder._lastTagClickTime < EventBinder.TAG_CLICK_THROTTLE) {
        // 快速点击时，阻止事件冒泡和默认行为，避免误触其他按钮
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      
      // 确保点击的是标签本身或其子元素（如徽章），而不是标签间的空白
      // closest 已经保证了这一点，但额外检查确保元素可见
      if (tag.offsetParent === null) {
        return;
      }
      
      EventBinder._lastTagClickTime = now;
      EventBinder._lastTagClickedEl = tag;
      
      const group = tag.dataset.group;
      const value = Utils.formatTagValue(tag.dataset.value, group);
      
      // 即时视觉反馈：添加点击态class（由CSS处理，渲染更新前即可见）
      tag.classList.add('tag-clicking');
      setTimeout(() => {
        if (tag) tag.classList.remove('tag-clicking');
      }, 150);
      
      // 触觉反馈（如果可用）- iOS用音效+脉冲，Android用震动
      EventBinder.hapticFeedback(15, tag);
      
      // 使用requestAnimationFrame确保视觉反馈先渲染
      requestAnimationFrame(() => {
        StateManager.updateSelected(group, value);
      });
      return;
    }

    // 2. 排除号码点击
    const excludeTag = target.closest('.exclude-tag[data-num]');
    if(excludeTag){
      // 点击节流，防止快速连续点击误触
      const now = Date.now();
      if (now - EventBinder._lastTagClickTime < EventBinder.TAG_CLICK_THROTTLE) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      EventBinder._lastTagClickTime = now;
      
      // 即时视觉反馈
      excludeTag.classList.add('tag-clicking');
      setTimeout(() => {
        if (excludeTag) excludeTag.classList.remove('tag-clicking');
      }, 150);
      
      // 触觉反馈
      EventBinder.hapticFeedback(15, excludeTag);
      
      requestAnimationFrame(() => {
        Business.toggleExclude(Number(excludeTag.dataset.num));
      });
      return;
    }

    // 3. 快捷导航跳转
    const navTab = target.closest('.nav-tab');
    if(navTab){
      EventBinder.hapticFeedback(12, navTab);
      const navType = navTab.dataset.navType;
      if (navType === 'scroll') {
        const targetId = navTab.dataset.target;
        if (targetId) Business.scrollToModule(targetId);
      } else if (navType === 'tab') {
        const page = navTab.dataset.page;
        const tabName = navTab.dataset.tabName;
        if (page === 'analysis') {
          Business.switchAnalysisTab(tabName);
        } else if (page === 'random') {
          Business.switchZodiacTab(tabName);
        } else if (page === 'settings') {
          EventBinder._switchProfileTab(tabName);
        }
      } else if (navType === 'bookmark') {
        // 2026-08-14 新增：快捷导航栏「+书签」按钮，单击直接弹出输入框
        if (typeof ViewBookmark !== 'undefined' && ViewBookmark.showInputModal) {
          ViewBookmark.showInputModal();
        }
      }
      Business.toggleQuickNav(false);
      return;
    }

    // 4. 底部导航 tab 由 data-action="switchBottomNav" 统一处理

    // 5. 返回顶部
    if(DOM.backTopBtn && target === DOM.backTopBtn){
      Business.backToTop();
      return;
    }

    // 6. 按钮动作处理（用枚举避免硬编码错误）
    const actionBtn = target.closest('[data-action]');
    if(actionBtn){
      // 通用轻震动反馈
      EventBinder.hapticFeedback(12, actionBtn);
      
      const action = actionBtn.dataset.action;
      const group = actionBtn.dataset.group;
      const groups = group ? group.split(',') : [];
      const index = actionBtn.dataset.index;

      // 2026-12-01：主页卡片管理面板的所有交互统一分发给视图层（事件层只做调度）
      if(action.indexOf('cardMgr') === 0){
        ViewCardMgrPanel.handle(action, actionBtn);
        return;
      }

      // 2026-12-19：登录门禁与账户资料编辑统一分发给 ViewAuth
      if(action.indexOf('auth') === 0 || action.indexOf('account') === 0){
        if (typeof ViewAuth !== 'undefined' && ViewAuth.handle) {
          ViewAuth.handle(action, actionBtn);
        }
        return;
      }

      // 分组操作（符合分层规范：事件层负责DOM查询，核心层只处理数据）
      if(action === CONFIG.ACTIONS.RESET_GROUP) groups.forEach(g => StateManager.resetGroup(g));
      else if(action === CONFIG.ACTIONS.SELECT_GROUP) {
        groups.forEach(g => {
          // 兼容路径：使用 Utils.getTagValues 消除 querySelectorAll + formatTagValue 重复
          StateManager.selectGroup(g, Utils.getTagValues(g));
        });
      }
      else if(action === CONFIG.ACTIONS.INVERT_GROUP) {
        groups.forEach(g => {
          // 兼容路径：使用 Utils.getTagValues 消除 querySelectorAll + formatTagValue 重复
          StateManager.invertGroup(g, Utils.getTagValues(g));
        });
      }
      else if(action === CONFIG.ACTIONS.CLEAR_GROUP) groups.forEach(g => StateManager.clearGroup(g));
      else if(action === CONFIG.ACTIONS.MARK_GROUP) {
        // 检查是否首次点击标记按钮
        const hasShownHint = Storage.get(Storage.KEYS.MARK_HINT_SHOWN, false);
        if (!hasShownHint) {
          Toast.show('双击可清空所有标记');
          Storage.set(Storage.KEYS.MARK_HINT_SHOWN, true);
        }
        groups.forEach(g => StateManager.markGroup(g));
      }
      else if(action === CONFIG.ACTIONS.LOCK_GROUP) groups.forEach(g => StateManager.lockGroup(g));
      // 全局操作
      else if(action === CONFIG.ACTIONS.SELECT_ALL) Filter.selectAllFilters();
      else if(action === CONFIG.ACTIONS.CLEAR_ALL) Filter.clearAllFilters();
      else if(action === CONFIG.ACTIONS.SAVE_FILTER) Business.saveFilterPrompt();
      else if(action === CONFIG.ACTIONS.SAVE_ZODIAC_FILTER) Business.saveZodiacFilterPrompt();
      else if(action === CONFIG.ACTIONS.CLEAR_ALL_SAVED) Business.clearAllSavedFilters();
      // 排除号码操作
      else if(action === CONFIG.ACTIONS.INVERT_EXCLUDE) Business.invertExclude();
      else if(action === CONFIG.ACTIONS.UNDO_EXCLUDE) Business.undoExclude();
      else if(action === CONFIG.ACTIONS.CLEAR_EXCLUDE) Business.clearExclude();
      // 方案操作
      else if(action === CONFIG.ACTIONS.TOGGLE_SHOW_ALL) Business.toggleShowAllFilters();
      else if(action === CONFIG.ACTIONS.LOAD_FILTER) Business.loadFilter(Number(index));
      else if(action === CONFIG.ACTIONS.RENAME_FILTER) Business.renameFilter(Number(index));
      else if(action === CONFIG.ACTIONS.COPY_FILTER) Business.copyFilterNums(Number(index));
      else if(action === CONFIG.ACTIONS.TOP_FILTER) Business.topFilter(Number(index));
      else if(action === CONFIG.ACTIONS.LOCK_FILTER) Business.toggleLockFilter(Number(index));
      else if(action === CONFIG.ACTIONS.DELETE_FILTER) Business.deleteFilter(Number(index));
      // 2026-06-20 新增：方案分组相关 action（路由到 Business.FilterGroup.*）
      else if(action === 'addFilterGroup') {
        // 弹窗输入分组名（默认"分组一"，由 Business.FilterGroup._genDefaultName 自动取下一个序号）
        const defaultName = (typeof Business.FilterGroup === 'object') ? Business.FilterGroup._genDefaultName() : '分组一';
        GIONGBETA_INPUT_MODAL.show('新建分组', '请输入分组名称', defaultName, (val) => {
          if (!val || !val.trim()) return;
          if (typeof Business.FilterGroup === 'object' && typeof Business.FilterGroup.createGroup === 'function') {
            Business.FilterGroup.createGroup(val);
          }
        });
      }
      else if(action === 'switchFilterGroup') {
        const groupId = actionBtn.dataset.groupId;
        if (groupId && typeof Business.FilterGroup === 'object' && typeof Business.FilterGroup.switchGroup === 'function') {
          Business.FilterGroup.switchGroup(groupId);
        }
      }
      else if(action === 'renameFilterGroup') {
        const groupId = actionBtn.dataset.groupId;
        if (groupId && typeof Business.FilterGroup === 'object' && typeof Business.FilterGroup.renameGroup === 'function') {
          Business.FilterGroup.renameGroup(groupId);
        }
      }
      else if(action === 'deleteFilterGroup') {
        const groupId = actionBtn.dataset.groupId;
        if (groupId && typeof Business.FilterGroup === 'object' && typeof Business.FilterGroup.deleteGroup === 'function') {
          Business.FilterGroup.deleteGroup(groupId);
        }
      }
      else if(action === 'clearAllGroups') {
        // 2026-07-26：先弹确认窗，避免误操作（用户需求"一键清除所有分组"）
        if (typeof GIONGBETA_CONFIRM_MODAL !== 'undefined') {
          GIONGBETA_CONFIRM_MODAL.show('确定一键清除所有分组？\n仅保留默认分组，当前未保存的修改将一并丢失', (ok) => {
            if (!ok) return;
            if (typeof Business.FilterGroup === 'object' && typeof Business.FilterGroup.clearAllGroups === 'function') {
              Business.FilterGroup.clearAllGroups();
            }
          });
        } else if (typeof Business.FilterGroup === 'object' && typeof Business.FilterGroup.clearAllGroups === 'function') {
          Business.FilterGroup.clearAllGroups();
        }
      }
      // 复制主推与备选生肖（终极推荐卡片右上角按钮，DOM 顺序拼接，空格分隔）
      else if(action === 'copyMainZodiacs') {
        const card = actionBtn.closest('.db-result-container');
        if(!card) return;
        const allNames = card.querySelectorAll('#ultimateMainGrid .db-card-name, #ultimateBackupGrid .db-card-name');
        const zodiacs = Array.prototype.map.call(allNames, n => (n.textContent || '').trim()).filter(Boolean);
        if(zodiacs.length === 0){ Toast.show('暂无生肖'); return; }
        Business.copyMainZodiacs(zodiacs.join(' '));
      }
      // 复制前 6 名生肖（生肖预测 / Giong 推荐 grid 右上角按钮；Giong 与生肖预测标题行也能触发）
      // 2026-08-26 新增：兼容 data-tails 直传模式(生肖跟随卡片/尾数跟随卡片的复制按钮)
      else if(action === 'copyZodiacTop6') {
        // 优先用按钮 data-tails(新模式:渲染时已拼好,直接读取)
        const directTails = (actionBtn.getAttribute('data-tails') || '').trim();
        if(directTails){
          e.stopPropagation();
          Business.copyMainZodiacs(directTails);
          return;
        }
        // 旧模式:从 grid DOM 中查询(生肖预测 / Giong 推荐 grid)
        const trigger = actionBtn.closest('.zodiac-pred-grid, .zodiac-static-grid, .giong-header-row, .zp-header-row');
        if(!trigger) return;
        let grid = trigger;
        if(trigger.classList.contains('giong-header-row') || trigger.classList.contains('zp-header-row')){
          grid = trigger.parentElement ? trigger.parentElement.querySelector('.zodiac-pred-grid, .zodiac-static-grid') : null;
        }
        if(!grid) return;
        const names = grid.querySelectorAll('.zodiac-static-card .zodiac-static-name');
        const zodiacs = Array.prototype.map.call(names, n => (n.textContent || '').trim()).filter(Boolean).slice(0, 6);
        if(zodiacs.length === 0){ Toast.show('暂无生肖'); return; }
        Business.copyMainZodiacs(zodiacs.join(' '));
      }
      // 复制主页生肖卡片中已选生肖（视图层动态注入的按钮；数据源来自 StateManager.selected.zodiac）
      else if(action === 'copySelectedZodiacs') {
        Business.copySelectedZodiacs();
      }
      // 2026-08-26 新增：复制尾数跟随卡片 Top 6 跟随尾数（视图层按钮放在 tail-follow-content 内部）
      //   - 必须 e.stopPropagation() 阻止冒泡,避免触发父 div 的 showTailBacktest 回测弹窗
      else if(action === 'copyTailTop6') {
        e.stopPropagation();
        const tails = (actionBtn.getAttribute('data-tails') || '').trim();
        if(!tails){ Toast.show('暂无尾数'); return; }
        Business.copyMainZodiacs(tails);
      }
      // ============================================================
      // 2026-07-04 新增：书签相关 action（个人中心页）
      // ============================================================
      // 显示书签输入弹窗（双输入：标题 + URL）
      else if(action === 'showBookmarkInput') {
        if (typeof ViewBookmark !== 'undefined') {
          ViewBookmark.showInputModal();
        }
      }
      // 书签输入弹窗：取消
      else if(action === 'bookmarkInputCancel') {
        if (typeof ViewBookmark !== 'undefined') {
          ViewBookmark.hideInputModal();
        }
      }
      // 书签输入弹窗：保存并打开
      else if(action === 'bookmarkInputConfirm') {
        if (typeof ViewBookmark !== 'undefined') {
          ViewBookmark._submitInput();
        }
      }
      // 打开已保存的书签（点击列表项）
      else if(action === 'openBookmark') {
        const bookmarkId = Number(actionBtn.dataset.bookmarkId);
        const bookmarkList = (typeof BusinessBookmark !== 'undefined') ? BusinessBookmark.getBookmarks() : [];
        const bookmarkTarget = bookmarkList.find(function(b) { return b.id === bookmarkId; });
        if (bookmarkTarget && typeof ViewBookmark !== 'undefined') {
          ViewBookmark.openInIframe(bookmarkTarget.url, bookmarkTarget.title, bookmarkId);
          // 2026-08-14 修复：书签标签位于 #navTabs 内，点击后需收起快捷导航，避免遮挡 iframe
          if (typeof Business !== 'undefined' && Business.toggleQuickNav) {
            Business.toggleQuickNav(false);
          }
        }
      }
      // 删除书签
      else if(action === 'deleteBookmark') {
        const delId = Number(actionBtn.dataset.bookmarkId);
        if (delId && typeof ViewBookmark !== 'undefined') {
          ViewBookmark.deleteBookmarkWithConfirm(delId);
        }
      }
      // 长按书签标签菜单触发的删除（payload 存放 bookmarkId）
      else if(action === 'deleteBookmarkFromMenu') {
        const delId = Number(actionBtn.dataset.payload);
        if (delId && typeof ViewBookmark !== 'undefined') {
          ViewBookmark.closeLongPressMenu();
          ViewBookmark.deleteBookmarkWithConfirm(delId);
        }
      }
      // 关闭 iframe 容器
      else if(action === 'closeBookmarkIframe') {
        if (typeof ViewBookmark !== 'undefined') {
          ViewBookmark.closeIframe();
        }
      }
      // 在系统浏览器中打开当前书签 URL（应对禁止 iframe 嵌入或 Android WebView 拦截）
      else if(action === 'openBookmarkExternal') {
        const extUrl = (typeof ViewBookmark !== 'undefined' && ViewBookmark._currentUrl) ? ViewBookmark._currentUrl : '';
        if (extUrl && typeof window !== 'undefined' && typeof window.open === 'function') {
          window.open(extUrl, '_blank', 'noopener,noreferrer');
        }
      }
      // 2026-08-14 新增：刷新当前 iframe 页面（悬浮图标按钮触发）
      else if(action === 'refreshBookmarkIframe') {
        if (typeof ViewBookmark !== 'undefined' && ViewBookmark.refreshIframe) {
          ViewBookmark.refreshIframe();
        }
      }
      // 2026-11-30 新增：浏览器页 hero 卡「刷新」按钮，重新读取并渲染书签列表
      else if(action === 'refreshBrowserBookmarks') {
        if (typeof ViewBookmark !== 'undefined' && ViewBookmark.refreshBrowserList) {
          ViewBookmark.refreshBrowserList();
        }
      }
      // 关闭长按菜单
      else if(action === 'closeLongPressMenu') {
        if (typeof ViewBookmark !== 'undefined') {
          ViewBookmark.closeLongPressMenu();
        }
      }
      // 特码明细：展开/收起折叠区（默认仅展示前 20 条）
      else if(action === 'togglePredrawRecent') {
        const list = actionBtn.previousElementSibling;
        if (!list || !list.classList.contains('tj-predraw-recent-collapsed')) return;
        const collapsed = list.dataset.collapsed === '1';
        if (collapsed) {
          list.style.display = '';
          list.dataset.collapsed = '0';
          const hiddenCount = list.querySelectorAll('.tj-predraw-item').length;
          actionBtn.textContent = '收起剩余 ' + hiddenCount + ' 期';
        } else {
          list.style.display = 'none';
          list.dataset.collapsed = '1';
          const hiddenCount = list.querySelectorAll('.tj-predraw-item').length;
          actionBtn.textContent = '展开剩余 ' + hiddenCount + ' 期';
        }
      }
      // 等级预测回测弹窗（2026-07-12 用户需求）
      else if(action === 'openLevelBacktest') {
        const state = StateManager._state;
        const historyData = BusinessCommonData.ensureHistoryData(state);
        if (historyData && historyData.length) {
          const backtestData = ZodiacPrediction.predictLevelBacktestV2(historyData);
          LevelPredictModal.show(backtestData);
        }
      }
      // 精选特码回测弹窗-复制预测号码（2026-07-14 新增）
      else if(action === 'copyPredictNums') {
        const nums = target.getAttribute('data-predict-nums') || '';
        if (nums) {
          Utils.copyToClipboard(nums, { successMsg: '预测号码已复制' });
        }
      }
      // 导航操作
      else if(action === CONFIG.ACTIONS.SWITCH_NAV) EventBinder._handleBottomNav(Number(index));
      // ============================================================
      // 2026-11-30 新增：系统设置页 action
      // ============================================================
      else if(action === 'settingsToggle') {
        const settingPath = actionBtn.dataset.setting;
        const nextVal = BusinessSettings.getValue(settingPath) !== true;
        BusinessSettings.update(settingPath, nextVal);
        // 2026-11-30：开关类控件点击即确认并保存，不再需要二次确认
        const committed = BusinessSettings.commitField(settingPath);
        ViewSettings.onDraftChanged();
        if(!committed.ok) {
          Toast.show(committed.message);
        } else if(settingPath === 'notifications.drawAlert' && typeof NativeBridge !== 'undefined') {
          if(nextVal && typeof NativeBridge.ensureNotificationPermission === 'function') {
            NativeBridge.ensureNotificationPermission(true).then(function(granted) {
              Toast.show(granted ? '已开启手机系统通知提醒' : '未获通知权限，请在系统设置中开启');
            });
          } else if(!nextVal && typeof NativeBridge.cancelAllLocalNotifications === 'function') {
            NativeBridge.cancelAllLocalNotifications();
          }
        }
      }
      else if(action === 'settingsSave') EventBinder._saveSettings();
      else if(action === 'settingsDiscard') {
        BusinessSettings.discard();
        ViewSettings.onDraftChanged();
        Toast.show('已撤销未保存的修改');
      }
      else if(action === 'settingsResetAll') EventBinder._resetSettings();
      else if(action === 'settingsCheckUpdate') {
        if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.checkForUpdate === 'function') {
          NativeBridge.checkForUpdate();
        }
      }
      // 2026-12-09：自定义背景图片上传 / 清除
      else if(action === 'settingsUploadBgImage') EventBinder._uploadBgImage();
      else if(action === 'settingsClearBgImage') {
        // 同上传：直接写入 _saved 并持久化，绕过 commitField 的 init() 问题
        BusinessSettings._setPath(BusinessSettings._saved, 'appearance.bgImageUrl', '');
        let written = false;
        try {
          written = Storage.set(Storage.KEYS.USER_SETTINGS, {
            version: BusinessSettings.VERSION,
            values: Utils.deepClone(BusinessSettings._saved)
          });
        } catch(e) {
          console.error('清除背景图片失败', e);
        }
        BusinessSettings._setPath(BusinessSettings._draft, 'appearance.bgImageUrl', '');
        ViewSettings.applyAppearance(BusinessSettings.getSaved());
        ViewSettings.refreshValues();
        if(written) Toast.show('已清除自定义背景图片');
        else Toast.show('清除失败，请稍后重试');
      }
      // 底部导航右侧圆形按钮：打开独立「发现」页面并旋转图标
      else if(action === 'openBrowserPage') {
        NativeBridge.lightImpact();
        if (typeof ViewFilter !== 'undefined' && ViewFilter.openBrowserPage) {
          ViewFilter.openBrowserPage();
        }
        const fab = document.getElementById('appDockFab');
        if (fab) fab.classList.toggle('spin');
      }
      // 分析页面操作
      else if(action === 'refreshHistory') Business.refreshHistory();
      else if(action === 'openLive') {
        if(typeof LiveModal !== 'undefined') LiveModal.show();
      }
      else if(action === 'syncAnalyze') {
        // 2026-06-21 架构修复：业务层禁止 DOM 操作，由 event.js 读取 DOM value 后传入 domValues
        const _customNumEl = document.getElementById('customNum');
        const _analyzeSelectEl = document.getElementById('analyzeSelect');
        Business.syncAnalyze({
          custom: _customNumEl ? _customNumEl.value.trim() : '',
          selectVal: _analyzeSelectEl ? _analyzeSelectEl.value : '12'
        });
      }
      else if(action === 'syncZodiacAnalyze') {
        // 2026-06-21 架构修复：业务层禁止 DOM 操作，由 event.js 读取 DOM value 后传入 domValues
        const _zodiacCustomNumEl = document.getElementById('zodiacCustomNum');
        const _zodiacAnalyzeSelectEl = document.getElementById('zodiacAnalyzeSelect');
        Business.syncZodiacAnalyze({
          customPeriod: _zodiacCustomNumEl ? _zodiacCustomNumEl.value.trim() : '',
          selectPeriodVal: _zodiacAnalyzeSelectEl ? _zodiacAnalyzeSelectEl.value : '36'
        });
      }
      else if(action === 'toggleDetail') Business.toggleDetail(actionBtn.dataset.target);
      else if(action === 'toggleFollowCollapse') {
        const content = document.getElementById(actionBtn.getAttribute('aria-controls'));
        if (content) {
          const willExpand = content.hidden;
          content.hidden = !willExpand;
          actionBtn.setAttribute('aria-expanded', String(willExpand));
          const label = actionBtn.querySelector('.follow-collapse-label');
          if (label) label.textContent = willExpand ? '收起' : '展开';
        }
      }
      else if(action === 'loadMoreHistory') Business.loadMoreHistory();
      else if(action === 'toggleExcludeLock') {
        // v2.0.9 架构修复：事件层读取 DOM 状态，传递给业务层（业务层禁止读取 DOM）
        const isLocked = DOM.lockExclude.checked;
        Business.toggleExcludeLock(isLocked);
      }
      // 大小回测操作
      else if(action === 'showSizeBacktest') EventBinder._showSizeBacktest();
      // 单双回测操作
      else if(action === 'showOddEvenBacktest') EventBinder._showOddEvenBacktest();
      // 五行回测操作
      else if(action === 'showWuxingBacktest') EventBinder._showWuxingBacktest();
      // 波色回测操作
      else if(action === 'showColorBacktest') EventBinder._showColorBacktest();
      // 热门号码回测操作（v2.6.0 新增）
      else if(action === 'showHotBacktest') EventBinder._showHotBacktest();
      // 2026-08-17 新增：#tailZodiacGrid 顶部"回测"按钮 + 弹窗关闭
      else if(action === 'showTailBacktest') {
        // 2026-08-18：Giong 面板的"尾数跟随卡片"已挂载到 ViewZodiacGiong，优先调用；
      // 退路保留旧路径（ViewAnalysis / ViewAnalysisZodiac）以兼容其他页面
      // 2026-08-18：统一走模式①（每期取当期特码尾数算 Top5 作为下一期核对基准），不再按 data-tail 过滤
      if(typeof ViewZodiacGiong !== 'undefined' && ViewZodiacGiong.showTailBacktestModal){
        EventBinder._showTailBacktest();
        } else if(typeof ViewAnalysis !== 'undefined' && ViewAnalysis.showTailBacktestModal){
          ViewAnalysis.showTailBacktestModal();
        } else if(typeof ViewAnalysisZodiac !== 'undefined' && ViewAnalysisZodiac.showTailBacktestModal){
          ViewAnalysisZodiac.showTailBacktestModal();
        } else {
          console.warn('[tailBacktest] showTailBacktestModal 未挂载');
        }
      }
      else if(action === 'closeTailBacktest') {
        if(typeof ViewAnalysis !== 'undefined' && ViewAnalysis.closeTailBacktestModal){
          ViewAnalysis.closeTailBacktestModal();
        } else if(typeof ViewAnalysisZodiac !== 'undefined' && ViewAnalysisZodiac.closeTailBacktestModal){
          ViewAnalysisZodiac.closeTailBacktestModal();
        }
      }
      // 2026-08-18 新增：生肖跟随回测追踪弹窗（#latestFollowStatsPanel 点击触发）
      else if(action === 'showLatestFollowBacktest') {
        EventBinder._showLatestFollowBacktest();
      }
      // 未推荐生肖 - 查看来源弹窗
      else if(action === 'showUnrecSources') ViewZodiacUltimate.showUnrecSourcesModal();
      else if(action === 'batchSelectGroup') ViewFilter.showBatchModal(group);
      else if(action === 'closeBatchModal') ViewFilter.closeBatchModal();
      else if(action === 'confirmBatchSelect') ViewFilter.confirmBatchSelect();
      else if(action === 'toggleCollapse') {
        const header = actionBtn.closest('.card-header.collapsible');
        if(header){
          const targetId = header.dataset.target;
          const body = targetId ? document.getElementById(targetId) : header.nextElementSibling;
          if(body && body.classList.contains('card-body')){
            const isCollapsed = header.classList.toggle('collapsed');
            body.classList.toggle('collapsed', isCollapsed);
          }
        }
      }
      else if(action === 'toggleScoreCards') {
        const cards = document.getElementById('swScoreCards');
        if (!cards) return;
        const isExpanded = cards.classList.toggle('expanded');
        actionBtn.textContent = isExpanded
          ? '收起'
          : '展开全部（共' + cards.querySelectorAll('.sw-score-card').length + '个生肖）';
        actionBtn.dataset.expanded = isExpanded ? 'true' : 'false';
      }
      // 回测追踪展开/折叠
      else if(action === 'toggleBacktestSection') {
        const section = document.getElementById('mainBacktestSection');
        if (!section) return;
        const contents = section.querySelectorAll('.sw-backtest-content');
        const isExpanded = section.classList.toggle('expanded');
        contents.forEach(function(c) {
          c.style.display = isExpanded ? '' : 'none';
        });
        const btn = actionBtn.querySelector('svg');
        if (btn) {
          btn.style.transform = isExpanded ? 'rotate(180deg)' : '';
        }
      }
      else if(action === 'showBacktestDetail') {
        ViewZodiacUltimate.toggleBacktestDetailModal(true);
      }
      else if(action === 'closeBacktestDetail') {
        ViewZodiacUltimate.toggleBacktestDetailModal(false);
      }
      // v2.4.1：最不可能出现 - 36 期回测记录弹窗（冗余处理，视图层也注册了 click）
      // 视图层 addEventListener 会触发 show；这里也提供事件委托入口，确保架构合规
      else if(action === 'open-backtrack') {
        if (typeof ViewImpossible !== 'undefined' && ViewImpossible._openBacktrackModal) {
          ViewImpossible._openBacktrackModal();
        }
      }
      // TongJi 生肖表头排序（2026-06-20 用户需求：表头点击升序降序）
      //   - 业务层计算下一排序方向并触发视图重渲染
      //   - 此处提到 if-else 链之前优先匹配（确保不被其它分支吞掉）
      if(action === 'zodiac-tongji-sort') {
        // 阻止冒泡到外层可能的 click 拦截（iOS Safari 触屏场景）
        e.preventDefault();
        e.stopPropagation();
        const sortKey = actionBtn.dataset.sortKey;
        if (sortKey && Business && Business.toggleZodiacTongjiSort) {
          Business.toggleZodiacTongjiSort(sortKey);
        }
        return;
      }
      // 区域变动追踪：打开弹窗展示完整记录
      else if(action === 'toggleZoneChangeList') {
        if (!ViewZodiacGiong._cachedZoneChangeRecords) return;
        ZoneChangeModal.show(
          ViewZodiacGiong._cachedZoneChangeRecords,
          ViewZodiacGiong._cachedZoneChangeWindowSize
        );
      }
      // 多窗口组合列表：打开弹窗展示完整记录
      else if(action === 'toggleZoneChangeComboList') {
        if (!ViewZodiacGiong._cachedZoneChangeMultiBaseRecords) return;
        ZoneChangeModal.showCombo(
          ViewZodiacGiong._cachedZoneChangeMultiBaseRecords,
          ViewZodiacGiong._cachedZoneChangeMultiRecordMaps
        );
      }
      // 多窗口组合统计区折叠/展开（默认折叠，只显示 header）
      else if(action === 'toggleComboStatsGrid') {
        const statsSection = actionBtn.closest('.zone-change-combo-stats-section');
        if (!statsSection) return;
        statsSection.classList.toggle('expanded');
      }
      else if(action === 'showZodiacStat') {
        const zodiac = actionBtn.dataset.zodiac;
        if (zodiac && ViewZodiacGiong._cachedFreqResult) {
          const freqResult = ViewZodiacGiong._cachedFreqResult;
          let data = null;
          const periods = ['p12', 'p24', 'p36'];
          for (let i = 0; i < periods.length; i++) {
            const periodData = freqResult[periods[i]];
            if (periodData) {
              for (let j = 0; j < periodData.length; j++) {
                if (periodData[j].zodiac === zodiac) {
                  data = periodData[j];
                  break;
                }
              }
              if (data) break;
            }
          }
          
          let missHistory = null;
          let followStats = null;
          const state = StateManager._state;
          const historyData = state.analysis.historyData;
          if (historyData && historyData.length) {
            missHistory = ZodiacPrediction.calcZodiacMissHistory(historyData, zodiac);
            followStats = ZodiacPrediction.calcZodiacFollowers(historyData, zodiac, 4, 20);
          }
          
          if (data) {
            ZodiacStatModal.show(zodiac, data, freqResult, missHistory, followStats);
          }
        }
      }
      else if(action === 'switchFreqCard') {
        const freqIndex = Number(actionBtn.dataset.freqIndex);
        if (ViewZodiacGiong.freqSwiperUpdate) {
          ViewZodiacGiong.freqSwiperUpdate(freqIndex);
        }
      }
      else if(action === 'switchFreqTab') {
        const freqKey = actionBtn.dataset.freqKey;
        EventBinder._handleSwitchFreqTab(freqKey);
      }
      else if(action === 'switchPredCard') {
        const predIndex = Number(actionBtn.dataset.predIndex);
        if (ViewZodiacPredict.predSwiperUpdate) {
          ViewZodiacPredict.predSwiperUpdate(predIndex);
        }
      }
      else if(action === 'switchPredTab') {
        const predTab = actionBtn.dataset.predTab;
        ViewZodiacPredict.switchPredTabUI(predTab);
      }
      else if(action === 'showOverlap') {
        ViewFilter.showOverlapModal();
      }
      return;
    }

    // 7. 分析标签页切换
    const analysisTabBtn = target.closest('.analysis-tab-btn[data-analysis-tab]');
    if(analysisTabBtn){
      EventBinder.hapticFeedback(12, analysisTabBtn);
      Business.switchAnalysisTab(analysisTabBtn.dataset.analysisTab);
      return;
    }

    // 8. 加载更多历史
    const loadMoreBtn = target.closest('#loadMore');
    if(loadMoreBtn){
      EventBinder.hapticFeedback(12, loadMoreBtn);
      Business.loadMoreHistory();
      return;
    }

    // 8.1 精选推荐回测（#zodiacFinalNum 点击）
    const finalNumEl = target.closest('#zodiacFinalNum');
    if(finalNumEl){
      EventBinder.hapticFeedback([10, 30, 10], finalNumEl);
      EventBinder._showFinalBacktest();
      return;
    }

    // 9. 资料页标签切换
    const zodiacTabBtn = target.closest('.zodiac-tab-btn[data-zodiac-tab]');
    if(zodiacTabBtn){
      EventBinder.hapticFeedback(12, zodiacTabBtn);
      Business.switchZodiacTab(zodiacTabBtn.dataset.zodiacTab);
      return;
    }

    // 9.1 我的页面标签切换
    const profileTabBtn = target.closest('.zodiac-tab-btn[data-profile-tab]');
    if(profileTabBtn){
      EventBinder.hapticFeedback(12, profileTabBtn);
      EventBinder._switchProfileTab(profileTabBtn.dataset.profileTab);
      return;
    }
  },

  /**
   * 键盘事件处理（无障碍支持，回车/空格触发可交互元素）
   * @param {KeyboardEvent} e - 键盘事件
   */
  handleKeyDown: (e) => {
    // 仅处理回车和空格
    if(e.key !== 'Enter' && e.key !== ' ') return;
    
    const target = e.target;
    // 可交互元素
    const isInteractive = target.matches('.tag, .exclude-tag, .btn-mini, .btn-line, .nav-tab, .app-dock-tab, .app-dock-fab, .back-top-btn, .filter-expand, .filter-item-btns button');
    
    if(isInteractive){
      e.preventDefault();
      target.click();
    }
  },

  /**
   * 点击空白关闭快捷导航
   * 2026-08-14 增强：
   *   - 原逻辑：仅 #quickNav 外点击才收起
   *   - 增强后：#quickNav 内点击非业务元素（容器空白处/padding）也收起
   *     业务元素（.nav-tab / .bookmark-tag）由各自 handler 自行决定是否收起
   * @param {MouseEvent} e - 点击事件
   */
  handleClickOutside: (e) => {
    const target = e.target;
    if (!DOM.quickNav || !DOM.quickNav.classList.contains('expanded')) return;
    // 1) 底部导航右侧圆形按钮：跳过
    if (target.closest('.app-dock-fab')) return;
    // 2) 底部导航栏按钮：跳过（由 switchBottomNav 中的 setTimeout 控制展开/收起）
    if (target.closest('.app-dock-tab')) return;
    // 3) #quickNav 外：收起
    if (!DOM.quickNav.contains(target)) {
      Business.toggleQuickNav(false);
      return;
    }
    // 4) #quickNav 内：判断是否为"业务元素"，非业务元素（容器空白/padding）则收起
    const isBusinessEl = target.closest('.nav-tab, .bookmark-tag, .bookmark-tag-list, [data-no-collapse]');
    if (!isBusinessEl) {
      Business.toggleQuickNav(false);
    }
  },

  /**
   * 全局错误捕获
   * @param {ErrorEvent} e - 错误事件
   */
  handleGlobalError: (e) => {
    console.error('全局错误', e.error);
    Toast.show('页面出现异常，请刷新重试');
  },

  // ============================================================
  // 2026-07-26 重构：6 个回测方法提取为通用 _runBacktest + _runGiongBacktest
  // 原 6 个方法（~200 行）→ 1 个通用方法 + 1 个 Giong 快捷方法 + 6 个一行调用（~70 行）
  // ============================================================

  /**
   * 通用回测执行器（6 个回测方法的公共逻辑）
   * @param {Object} config - 配置对象
   *   - run: function(historyData, analyzeLimit, state) → backtestData
   *   - show: function(backtestData, state, historyData) → void
   *   - errorLabel: string 错误日志标签
   *   - minData: number|function(state) 最小数据期数（默认 10）
   *   - onBeforeShow: function(backtestData, state, historyData) → void（可选）
   */
  _runBacktest: function(config) {
    try {
      const state = StateManager._state;
      const historyData = state.analysis.historyData;
      const analyzeLimit = state.analysis.analyzeLimit || 12;
      const minData = typeof config.minData === 'function'
        ? config.minData(state)
        : (config.minData != null ? config.minData : 10);

      if (!historyData || !historyData.length) {
        Toast.show('暂无历史数据');
        return;
      }

      if (historyData.length < minData) {
        Toast.show('数据不足（需至少' + minData + '期，当前仅' + historyData.length + '期）');
        return;
      }

      const backtestData = config.run(historyData, analyzeLimit, state);
      if (!backtestData) {
        Toast.show('回测执行失败，请重试');
        return;
      }

      if (config.onBeforeShow) {
        config.onBeforeShow(backtestData, state, historyData);
      }

      config.show(backtestData, state, historyData);
    } catch (e) {
      console.error(config.errorLabel + '出错:', e);
      Toast.show('回测计算出错，请重试');
    }
  },

  /**
   * Giong 回测快捷方法（Size / OddEven / Wuxing / Color 四个共用）
   * 约定：ZodiacPrediction.run{Name}Backtest(historyData, 24) + ViewZodiacGiong.show{Name}BacktestModal(data)
   * @param {string} name - 回测名称（Size / OddEven / Wuxing / Color）
   * @param {string} errorLabel - 错误日志标签
   */
  _runGiongBacktest: function(name, errorLabel) {
    EventBinder._runBacktest({
      run: function(hd) { return ZodiacPrediction['run' + name + 'Backtest'](hd, 24); },
      show: function(data) { ViewZodiacGiong['show' + name + 'BacktestModal'](data); },
      errorLabel: errorLabel
    });
  },

  _showSizeBacktest: function() { EventBinder._runGiongBacktest('Size', '大小回测'); },
  _showOddEvenBacktest: function() { EventBinder._runGiongBacktest('OddEven', '单双回测'); },
  _showWuxingBacktest: function() { EventBinder._runGiongBacktest('Wuxing', '五行回测'); },
  _showColorBacktest: function() { EventBinder._runGiongBacktest('Color', '波色回测'); },
  // 2026-08-18 新增：尾数跟随 Top 5 回测（#latestTailFollowPanel 点击触发）
  // 2026-08-18 调整：统一走"全量 Top5 推荐回测"模式（模式①）
  //   - 用户最新需求：每期取当期特码尾数 → 在该期之前的历史凑足 5 个不同跟随尾数（按频次降序）作为本期 Top 5 核对基准
  //   - 命中判定 = 下一期实际特码尾数 ∈ 本期 Top 5
  //   - 不再按 data-tail 走"按尾数过滤"模式（模式②），保证弹窗每行 Top5 按每期动态计算
  _showTailBacktest: function() {
    EventBinder._runBacktest({
      run: function(hd) { return ZodiacPrediction.runTailBacktest(hd, null, null); },
      show: function(data) { ViewZodiacGiong.showTailBacktestModal(data); },
      // 模式①（全量）需 ≥ 2 期（offset 1 到 end）
      minData: 2,
      errorLabel: '尾数跟随回测'
    });
  },
  // 2026-08-18 新增：生肖跟随 Top 4 回测（#latestFollowStatsPanel 点击触发）
  //   模式①：每期取当期特码生肖 → 在该期之前的历史凑足 4 个不同跟随生肖（按频次降序）作为本期 Top 4 核对基准
  //   命中判定 = 下一期实际特码生肖 ∈ 本期 Top 4
  _showLatestFollowBacktest: function() {
    EventBinder._runBacktest({
      run: function(hd) { return ZodiacPrediction.runZodiacFollowBacktest(hd); },
      show: function(data) { ViewZodiacGiong.showLatestFollowBacktestModal(data); },
      minData: 2,
      errorLabel: '生肖跟随回测'
    });
  },

  /**
   * 显示热门号码回测弹窗（v2.6.0 新增）
   * 算法与 calcFullAnalysis 中 numCount TOP5 逻辑完全一致
   */
  _showHotBacktest: function() {
    EventBinder._runBacktest({
      run: function(hd, analyzeLimit) { return BusinessHotBacktest.runBacktest(hd, 24, analyzeLimit); },
      show: function(data) { ViewAnalysis.showHotBacktestModal(data); },
      onBeforeShow: function(data, state) { data.windowSize = state.analysis.analyzeLimit || 12; },
      minData: function(state) { return (state.analysis.analyzeLimit || 12) + 1; },
      errorLabel: '热门号码回测'
    });
  },

  /**
   * 显示精选推荐 6 肖回测弹窗（点击 #zodiacFinalNum 触发）
   */
  _showFinalBacktest: function() {
    EventBinder._runBacktest({
      run: function(hd, analyzeLimit) { return ZodiacPrediction.runFinalZodiacBacktest(hd, 36, analyzeLimit); },
      show: function(data, _state, hd) {
        let nextPredictText = '';
        let nextExpect = 0;
        try {
          if (hd[0] && hd[0].expect) { nextExpect = Number(hd[0].expect) + 1; }
          const zodiacData = Business.calcZodiacAnalysis();
          if (zodiacData) { nextPredictText = Business.renderZodiacFinalNums(zodiacData); }
        } catch(_e) { /* 预测获取失败不影响回测弹窗展示 */ }
        ViewAnalysis.showFinalBacktestModal(data, nextPredictText, nextExpect);
      },
      minData: function(state) { return (state.analysis.analyzeLimit || 12) + 1; },
      errorLabel: '精选六肖回测'
    });
  },

  // ============================================================
  // 2026-11-30 新增：系统设置页事件处理
  // 分层说明：事件层读取 DOM/输入值，业务层校验与持久化，视图层渲染反馈
  // ============================================================

  /**
   * 保存设置：校验失败时定位到首个错误字段并提示
   */
  _saveSettings: function() {
    if(typeof BusinessSettings === 'undefined' || typeof ViewSettings === 'undefined') return;
    const result = BusinessSettings.save();
    if(!result.ok) {
      ViewSettings.setFieldErrors(result.errors || []);
      if(result.errors && result.errors.length > 0) {
        ViewSettings.focusField(result.errors[0].path);
      }
      Toast.show(result.message || '请检查设置内容');
      return;
    }
    ViewSettings.onSaved();
    Toast.show(result.message || '设置已保存');
  },

  /**
   * 一键恢复全部默认设置（二次确认）
   */
  _resetSettings: function() {
    if(typeof BusinessSettings === 'undefined' || typeof ViewSettings === 'undefined') return;
    GIONGBETA_CONFIRM_MODAL.show('确定恢复默认偏好设置？\n账号登录信息与个人资料将被保留', function(ok) {
      if(!ok) return;
      const result = BusinessSettings.restoreDefaults();
      ViewSettings.onSaved();
      Toast.show(result.ok ? '已恢复默认偏好设置' : result.message);
    });
  },

  /**
   * 本地上传背景图片：通过隐藏的 <input type="file"> 读取为 dataURL 写入设置
   * 为避免重复创建 DOM，使用一次性 file input + change 监听
   */
  _uploadBgImage: function() {
    if(typeof BusinessSettings === 'undefined' || typeof ViewSettings === 'undefined') return;
    // 复用同一个 file input，避免每次都 new
    let input = document.getElementById('bgImageFileInput');
    if(!input) {
      input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.id = 'bgImageFileInput';
      input.style.display = 'none';
      document.body.appendChild(input);
    }
    // 复用同一 input：先移除上次监听再绑定，避免 addEventListener 累积重复触发
    if(input._bgImageChangeHandler) input.removeEventListener('change', input._bgImageChangeHandler);
    input._bgImageChangeHandler = function() {
      const file = input.files && input.files[0];
      input.value = ''; // 清空以便下次能选同一文件
      if(!file) return;
      // 限制大小：1.5MB 以内，避免 localStorage 溢出（一般 ~5MB 上限）
      if(file.size > 1.5 * 1024 * 1024) {
        Toast.show('图片过大，请选择 1.5MB 以内的图片');
        return;
      }
      const reader = new FileReader();
      reader.onload = function() {
        const dataUrl = String(reader.result || '');
        // 直接写入 _saved（绕过 commitField 的 init() 重置草稿问题）
        // commitField 内部会先 init() 把 _draft 重置为 _saved，导致读取不到刚 update 的新值
        BusinessSettings._setPath(BusinessSettings._saved, 'appearance.bgImageUrl', dataUrl);
        if(BusinessSettings._getPath(BusinessSettings._saved, 'appearance.bgGradient') !== 'custom') {
          BusinessSettings._setPath(BusinessSettings._saved, 'appearance.bgGradient', 'custom');
        }
        // 持久化
        let written = false;
        try {
          written = Storage.set(Storage.KEYS.USER_SETTINGS, {
            version: BusinessSettings.VERSION,
            values: Utils.deepClone(BusinessSettings._saved)
          });
        } catch(e) {
          console.error('背景图片保存失败', e);
        }
        // 同步草稿，保持一致
        BusinessSettings._setPath(BusinessSettings._draft, 'appearance.bgImageUrl', dataUrl);
        BusinessSettings._setPath(BusinessSettings._draft, 'appearance.bgGradient', 'custom');
        ViewSettings.applyAppearance(BusinessSettings.getSaved());
        ViewSettings.refreshValues();
        Toast.show(written ? '背景图片已更新' : '保存失败，存储空间可能已满');
      };
      reader.onerror = function() {
        Toast.show('图片读取失败，请重试');
      };
      reader.readAsDataURL(file);
    };
    input.addEventListener('change', input._bgImageChangeHandler);
    input.click();
  },

  /**
   * 底部导航切换：设置页存在未保存修改时二次确认
   * @param {number} index - 目标页面索引
   */
  _handleBottomNav: function(index) {
    NativeBridge.lightImpact();
    Business.switchBottomNav(index);
  },

  /**
   * 设置页输入框输入（input 事件）
   * @param {InputEvent} e - 输入事件
   */
  handleSettingsInput: function(e) {
    const input = e.target && e.target.closest ? e.target.closest('[data-setting-input]') : null;
    if(!input) return;
    const path = input.dataset.settingInput;
    BusinessSettings.update(path, input.value);
    ViewSettings.onFieldInput(path);
  },

  /**
   * 设置页输入框失焦/下拉确认（change 事件）
   * @param {Event} e - change 事件
   */
  handleSettingsChange: function(e) {
    const input = e.target && e.target.closest ? e.target.closest('[data-setting-input]') : null;
    if(!input) return;
    const path = input.dataset.settingInput;
    BusinessSettings.update(path, input.value);
    ViewSettings.onFieldInput(path);
    const result = BusinessSettings.validateField(path);
    ViewSettings.setFieldError(path, result.ok ? '' : result.message);
    // 所有设置项变更即保存（开关、选项、文本输入均无需二次点底部保存条）
    if(result.ok) {
      const committed = BusinessSettings.commitField(path);
      ViewSettings.onDraftChanged();
      if(!committed.ok) Toast.show(committed.message);
    }
  },

  /**
   * 我的页面标签切换（委托 ViewProfile 渲染）
   * @param {string} tab - 标签名称：mine
   */
  _switchProfileTab: function(tab) {
    // 委托视图层渲染（与 ViewProfile.switchProfileTabUI 行为一致）
    if (typeof ViewProfile !== 'undefined' && ViewProfile.switchProfileTabUI) {
      ViewProfile.switchProfileTabUI(tab);
    }
    // 2026-11-30：「我的」页为空白预留页，书签功能已迁移至圆形按钮的浏览器页
    // 记录『我的』页面当前子 tab（用于再次进入『我的』时恢复）
    Storage.saveLastTab('settings', tab);
  },

  /**
   * 切换频率Tab（UI 立即响应，区域变动追踪重计算做防抖避免快速切换浪费）
   * @param {string} freqKey - 频率key（p12/p24/p36）
   */
  _handleSwitchFreqTab: function(freqKey) {
    // UI 切换立即执行，用户感知零延迟
    ViewZodiacGiong.switchFreqTabUI(freqKey);
    // 重计算用防抖，避免快速来回切换
    EventBinder._renderZoneChangeDebounced(freqKey);
  },

  /**
   * 渲染区域变动追踪（防抖，200ms 内多次切换只算最后一次）
   * @param {string} freqKey - 频率key（p12/p24/p36）
   */
  _renderZoneChangeDebounced: Utils.debounce(function(freqKey) {
    const wSize = parseInt(freqKey.replace('p', '')) || 12;
    const historyData = StateManager._state.analysis.historyData;
    const zoneChangeData = ZodiacPrediction.calcZoneChangeTracking(historyData, wSize);
    ViewZodiacGiong.renderZoneChangeTracking(zoneChangeData);
  }, 200),

  // ============================================================
  // 2026-07-04 新增：长按检测（个人中心页长按 div 弹出书签菜单）
  // 严格遵守分层规范：
  //   ❌ 禁止渲染代码 → 长按触发后调用 ViewBookmark.showLongPressMenu
  //   ❌ 禁止鼠标事件 → 使用 touchstart/touchmove/touchend
  // ============================================================

  /**
   * 触摸开始：判定是否触发长按检测
   * 架构修复：所有 DOM 查询委托给 ViewBookmark（event.js 禁止获取 DOM 元素）
   * 2026-07-04 更新：resolveLongPressTarget 返回 { kind, el, id?, title? }
   * 2026-07-21 扩展：长按 .tag 触发锁定/解锁（替代原双击）
   * 2026-07-21 重构：抽出 _startLongPress 统一入口，桌面 mousedown 复用同一逻辑
   */
  handleTouchStart: function(e) {
    const touch = e.touches && e.touches[0];
    if (!touch) return;
    EventBinder._touchActiveCount++;
    EventBinder._startLongPress(e.target, touch.clientX, touch.clientY);
  },

  /**
   * 触摸移动：超过容差取消长按（避免误触）
   */
  handleTouchMove: function(e) {
    EventBinder._maybeCancelLongPress(e.touches && e.touches[0]);
  },

  /**
   * 触摸结束/取消：清理长按定时器
   * 2026-07-21 优化：减计数（用于触屏笔记本双发场景）
   */
  handleTouchEnd: function() {
    if (EventBinder._touchActiveCount > 0) EventBinder._touchActiveCount--;
    EventBinder._clearLongPress();
  },

  /**
   * 鼠标按下：桌面浏览器长按路径（2026-07-21 新增）
   * 2026-07-21 优化：触屏笔记本同时发 touchstart + mousedown 时跳过 mousedown，避免双 timer 冲突
   */
  handleMouseDown: function(e) {
    if (e.button !== undefined && e.button !== 0) return; // 仅左键
    if (EventBinder._touchActiveCount > 0) return; // 触屏已在握持中，忽略鼠标事件
    EventBinder._startLongPress(e.target, e.clientX, e.clientY);
  },

  /**
   * 鼠标松开：清理长按定时器（长按命中由 _startLongPress 内的 timer 自行处理）
   */
  handleMouseUp: function() {
    EventBinder._clearLongPress();
  },

  /**
   * 鼠标移动（仅用于检测拖出原位置）
   * 2026-07-21 新增：避免按在 .tag 上拖到 .tag 外松开后还被判定为长按
   * 注：项目禁用 mouseover/mouseenter/mouseleave/hover，但 mousemove 不在禁用名单
   */
  handleMouseMove: function(e) {
    EventBinder._maybeCancelLongPress({ clientX: e.clientX, clientY: e.clientY });
  },

  /**
   * 统一长按启动入口（触屏/桌面共用）
   * 2026-07-21 新增
   * @param {Element} target - 触发元素
   * @param {number} clientX - 起始 clientX
   * @param {number} clientY - 起始 clientY
   */
  _startLongPress: function(target, clientX, clientY) {
    // 1) 优先判定书签/个人中心长按菜单（保持原有行为）
    let resolved = null;
    if (typeof ViewBookmark !== 'undefined') {
      resolved = ViewBookmark.resolveLongPressTarget(target);
    }

    // 2) 其次判定筛选标签长按锁定（2026-07-21 新增）
    //    与 handleGlobalClick 中 .tag 单击选中互不冲突：
    //    - 长按命中后通过 _longPressClickGuardUntil 保护窗跳过后续 click
    //    - 短按（未到 600ms 抬起）走原单击选中逻辑
    const tag = target && typeof target.closest === 'function'
      ? target.closest('.tag[data-group]')
      : null;
    if (tag && (!resolved || !resolved.el)) {
      // 不在按钮/输入框内才响应
      if (!target.closest('button, input, textarea, iframe, [data-no-longpress]')) {
        const group = tag.dataset.group;
        const value = Utils.formatTagValue(tag.dataset.value, group);
        resolved = { kind: 'tag', el: tag, group: group, value: value };
      }
    }

    if (!resolved || !resolved.el) return;

    EventBinder._clearLongPress();
    EventBinder._longPressResolved = resolved;
    EventBinder._longPressStartX = clientX;
    EventBinder._longPressStartY = clientY;
    EventBinder._longPressTriggered = false;

    EventBinder._longPressTimer = setTimeout(function() {
      // 二次校验：目标元素必须仍在 DOM 中
      if (!EventBinder._longPressResolved) return;
      if (!EventBinder._longPressResolved.el || !document.body.contains(EventBinder._longPressResolved.el)) return;

      EventBinder._longPressTriggered = true;

      // 按 kind 分发：书签/面板 → ViewBookmark；标签 → toggleTagLock
      const r = EventBinder._longPressResolved;
      // 触觉反馈（长按使用较强震动模式，iOS用双音效+强脉冲）
      EventBinder.hapticFeedback(r.kind === 'tag' ? [10, 30, 10] : 15, r.el);
      if (r.kind === 'tag') {
        // 长按锁定标签时添加强脉冲class
        if (r.el) r.el.classList.add('haptic-pulse', 'heavy');
        setTimeout(() => {
          if (r.el) r.el.classList.remove('haptic-pulse', 'heavy');
        }, 250);
        StateManager.toggleTagLock(r.group, r.value);
      } else if (typeof ViewBookmark !== 'undefined') {
        ViewBookmark.triggerLongPressMenu(r);
      }
      // 设置 500ms 保护窗：期间内 click 处理跳过选中，避免长按抬起后触发选中
      EventBinder._longPressClickGuardUntil = Date.now() + 500;
    }, EventBinder.LONG_PRESS_DURATION);
  },

  /**
   * 移动检测（touch/mouse 共用）：超过容差取消长按
   */
  _maybeCancelLongPress: function(point) {
    if (!EventBinder._longPressTimer) return;
    if (!point) return;
    const dx = Math.abs(point.clientX - EventBinder._longPressStartX);
    const dy = Math.abs(point.clientY - EventBinder._longPressStartY);
    if (dx > EventBinder.LONG_PRESS_MOVE_TOLERANCE || dy > EventBinder.LONG_PRESS_MOVE_TOLERANCE) {
      EventBinder._clearLongPress();
    }
  },

  /**
   * 清理长按定时器与状态
   * 2026-07-21 优化：清理 _longPressResolved 等引用，避免悬空旧节点引用
   */
  _clearLongPress: function() {
    if (EventBinder._longPressTimer) {
      clearTimeout(EventBinder._longPressTimer);
      EventBinder._longPressTimer = null;
    }
    EventBinder._longPressResolved = null;
    EventBinder._longPressStartX = 0;
    EventBinder._longPressStartY = 0;
    EventBinder._longPressTriggered = false;
  },

  /**
   * 注入标签点击态样式（避免修改只读的style.css）
   */
  _injectTagClickStyle: function() {
    if (document.getElementById('tag-click-style')) return;
    const style = document.createElement('style');
    style.id = 'tag-click-style';
    style.textContent = `
      .tag.tag-clicking,
      .exclude-tag.tag-clicking {
        transform: scale(0.92) !important;
        opacity: 0.7 !important;
        transition: transform 0.1s ease, opacity 0.1s ease !important;
      }
      .tag,
      .exclude-tag {
        transition: transform 0.15s ease, opacity 0.15s ease, background-color 0.15s ease;
        -webkit-tap-highlight-color: transparent;
        user-select: none;
        -webkit-user-select: none;
        touch-action: manipulation;
      }
      .tag .mark-badge {
        pointer-events: none;
      }
      /* iOS触觉脉冲动画 */
      .haptic-pulse {
        animation: hapticPulse 0.15s ease-out;
      }
      @keyframes hapticPulse {
        0% { transform: scale(1); }
        50% { transform: scale(0.9); }
        100% { transform: scale(1); }
      }
      .haptic-pulse.heavy {
        animation: hapticPulseHeavy 0.25s ease-out;
      }
      @keyframes hapticPulseHeavy {
        0% { transform: scale(1); }
        30% { transform: scale(0.85); }
        60% { transform: scale(1.05); }
        100% { transform: scale(1); }
      }
    `;
    document.head.appendChild(style);
  }
};
