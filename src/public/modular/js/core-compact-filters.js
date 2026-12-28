/* ==========================================================================
   MRASIM ERP — Unified Compact Search & Filter Enhancer (All 49 Screens)
   Non-destructive DOM enhancer: moves stacked filter dropdowns into a clean
   floating popover / mobile bottom sheet while preserving 100% of listeners.
   ========================================================================== */
(function () {
  'use strict';

  const TOOLBAR_SEL = [
    '.m1a-toolbar', '.m1b-toolbar', '.m2a-toolbar', '.m2b-toolbar', '.m2c-toolbar',
    '.m3a-toolbar', '.m4b-filters', '.m4c-filters', '.m4c-toolbar', '.m4d-filters',
    '.m4d-toolbar', '.m4e-filter-bar', '.m4g-filters', '.m4g-toolbar', '.m4h-filters',
    '.m5a-toolbar', '.m5c-toolbar', '.m5f-filters', '.m5g-toolbar', '.m5h-toolbar',
    '.m6a-toolbar', '.m6b-filters', '.m6d-filters', '.m6f-filters'
  ].join(',');

  const FILTER_CONTROL_SEL = [
    '.m2a-select', '.m3a-dd', '.m4a-dd', '.m5a-dd', '.m5j-dd', '.m6a-dd',
    '[class*="-cselect"]', '[class*="-dd-wrap"]', '[class*="-filter-dd"]'
  ].join(',');

  let sharedBackdrop = null;
  let openPopover = null;
  let openBtn = null;
  let rafPending = false;

  function ensureBackdrop() {
    if (sharedBackdrop && document.body.contains(sharedBackdrop)) return sharedBackdrop;
    sharedBackdrop = document.createElement('div');
    sharedBackdrop.className = 'cf-backdrop';
    sharedBackdrop.addEventListener('click', closeActivePopover);
    document.body.appendChild(sharedBackdrop);
    return sharedBackdrop;
  }

  function closeActivePopover() {
    if (openPopover) openPopover.classList.remove('is-open');
    if (openBtn) {
      openBtn.classList.remove('is-open');
      openBtn.setAttribute('aria-expanded', 'false');
    }
    if (sharedBackdrop) sharedBackdrop.classList.remove('is-open');
    openPopover = null;
    openBtn = null;
  }

  function countActiveFilters(grid) {
    let active = 0;
    const btns = grid.querySelectorAll('button');
    btns.forEach(function (b) {
      const t = (b.textContent || '').trim();
      if (!t) return;
      const isAll = /^(الكل|جميع|كل\s|الجميع|بدون|افتراضي)/.test(t) || /:\s*(الكل|الجميع|جميع)/.test(t);
      if (!isAll && (b.className.indexOf('dd-btn') !== -1 || b.classList.contains('m2a-select-trigger'))) active += 1;
    });
    return active;
  }

  function isSearchNode(el) {
    const cls = (el.className || '').toString().toLowerCase();
    if (cls.indexOf('search') !== -1) return true;
    if (el.tagName === 'INPUT' && (el.type === 'text' || el.type === 'search')) return true;
    return false;
  }

  function isFilterNode(el) {
    if (!el || el.nodeType !== 1) return false;
    if (isSearchNode(el)) return false;
    if (el.classList.contains('cf-trigger-wrap')) return false;
    if (el.matches(FILTER_CONTROL_SEL)) return true;
    // Detect date range / filter wrapper containing dropdowns or date inputs
    if (el.querySelector && el.querySelector(FILTER_CONTROL_SEL) && !el.querySelector('input[type="search"], [class*="search"]')) {
      const cls = (el.className || '').toString().toLowerCase();
      if (cls.indexOf('toolbar-left') === -1 && cls.indexOf('toolbar-right') === -1 && cls.indexOf('actions') === -1) {
        return true;
      }
    }
    if (el.tagName === 'INPUT' && el.type === 'date') return true;
    return false;
  }

  function collectFilterControls(toolbar) {
    const found = [];
    // Check direct children and inside -toolbar-left / -toolbar-right wrappers
    const scanContainers = [toolbar];
    toolbar.querySelectorAll('[class*="toolbar-left"], [class*="toolbar-right"]').forEach(function (sub) {
      if (sub.parentElement === toolbar) scanContainers.push(sub);
    });

    scanContainers.forEach(function (container) {
      Array.from(container.children).forEach(function (child) {
        if (isFilterNode(child) && found.indexOf(child) === -1) {
          found.push(child);
        }
      });
    });
    return found;
  }

  function enhanceToolbar(toolbar) {
    if (!toolbar || toolbar.dataset.cfEnhanced === '1') return;
    if (toolbar.closest('.cf-popover')) return;

    const filterNodes = collectFilterControls(toolbar);
    if (filterNodes.length === 0) {
      toolbar.dataset.cfEnhanced = '1';
      return;
    }

    toolbar.dataset.cfEnhanced = '1';

    const wrap = document.createElement('div');
    wrap.className = 'cf-trigger-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cf-trigger-btn';
    btn.setAttribute('aria-expanded', 'false');

    const iconSpan = document.createElement('span');
    iconSpan.textContent = '⫶';
    iconSpan.setAttribute('aria-hidden', 'true');

    const labelSpan = document.createElement('span');
    labelSpan.textContent = 'تصفية وفرز';

    const badgeSpan = document.createElement('span');
    badgeSpan.className = 'cf-badge';
    badgeSpan.textContent = String(filterNodes.length);

    btn.append(iconSpan, labelSpan, badgeSpan);

    const popover = document.createElement('div');
    popover.className = 'cf-popover';
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', 'خيارات التصفية والفرز');

    const head = document.createElement('div');
    head.className = 'cf-popover-head';
    const title = document.createElement('span');
    title.className = 'cf-popover-title';
    title.textContent = 'تصفية وفرز النتائج (' + filterNodes.length + ')';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cf-popover-close';
    closeBtn.setAttribute('aria-label', 'إغلاق');
    closeBtn.textContent = '×';
    head.append(title, closeBtn);

    const grid = document.createElement('div');
    grid.className = 'cf-popover-grid';

    // Move live DOM nodes (preserves 100% of module event listeners!)
    filterNodes.forEach(function (node) {
      grid.appendChild(node);
    });

    const foot = document.createElement('div');
    foot.className = 'cf-popover-foot';
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'cf-done-btn';
    doneBtn.textContent = 'عرض النتائج';
    foot.appendChild(doneBtn);

    popover.append(head, grid, foot);
    wrap.append(btn, popover);

    function refreshBadge() {
      const active = countActiveFilters(grid);
      if (active > 0) {
        btn.classList.add('has-active');
        badgeSpan.textContent = String(active);
      } else {
        btn.classList.remove('has-active');
        badgeSpan.textContent = String(filterNodes.length);
      }
    }

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      const willOpen = !popover.classList.contains('is-open');
      closeActivePopover();
      if (willOpen) {
        refreshBadge();
        popover.classList.add('is-open');
        btn.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
        openPopover = popover;
        openBtn = btn;
        if (window.innerWidth <= 960) {
          ensureBackdrop().classList.add('is-open');
        }
      }
    });

    closeBtn.addEventListener('click', closeActivePopover);
    doneBtn.addEventListener('click', function () {
      refreshBadge();
      closeActivePopover();
    });
    grid.addEventListener('click', function () {
      setTimeout(refreshBadge, 60);
    });

    // Place the compact trigger right after search input if present, else at start of toolbar
    const searchEl = toolbar.querySelector('[class*="search"]');
    if (searchEl && searchEl.parentElement === toolbar && searchEl.nextSibling) {
      toolbar.insertBefore(wrap, searchEl.nextSibling);
    } else if (searchEl && searchEl.parentElement === toolbar) {
      toolbar.appendChild(wrap);
    } else {
      toolbar.insertBefore(wrap, toolbar.firstChild);
    }

    refreshBadge();
  }

  function scan() {
    rafPending = false;
    if (openPopover && !openPopover.isConnected) closeActivePopover();
    const mount = document.getElementById('screenMount') || document.body;
    if (!mount) return;
    mount.querySelectorAll(TOOLBAR_SEL).forEach(enhanceToolbar);
  }

  function scheduleScan() {
    if (rafPending) return;
    rafPending = true;
    window.requestAnimationFrame(scan);
  }

  document.addEventListener('click', function (e) {
    if (openPopover && !openPopover.contains(e.target) && openBtn && !openBtn.contains(e.target)) {
      closeActivePopover();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeActivePopover();
  });

  function init() {
    scan();
    const target = document.getElementById('screenMount') || document.body;
    if (target && typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver(scheduleScan);
      obs.observe(target, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
