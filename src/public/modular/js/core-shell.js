(function (global) {
  'use strict';

  const ICONS = global.MRASIM_ICONS;
  const REG = global.MRASIM_REGISTRY;
  const API = global.MRASIM;
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function getRole() {
    const st = API.getState();
    return REG.ROLES.find(r => r.id === st.roleId) || REG.ROLES[0];
  }

  function getBranch() {
    const st = API.getState();
    return REG.BRANCHES.find(b => b.id === st.branchId) || REG.BRANCHES[0];
  }

  function isFeatureEnabled(flag) {
    if (!flag) return true;
    const db = API.db.getAll();
    const metaFlag = db && db.meta && db.meta.modulesEnabled ? db.meta.modulesEnabled[flag] : undefined;
    if (metaFlag === false) return false;
    const orgMod = db && db.org && db.org.booking_policy && db.org.booking_policy.modules;
    if (orgMod && orgMod[flag] === false) return false;
    return true;
  }

  function canAccessPage(page, role) {
    if (page.capability && API.hasCapability && !API.hasCapability(page.capability)) return false;
    return isFeatureEnabled(page.featureFlag) && REG.hasPermission(role, page.perm);
  }

  function getWorkspaceAccessibleCount(ws, role) {
    let count = 0;
    ws.sections.forEach(sec => sec.pages.forEach(p => { if (canAccessPage(p, role)) count++; }));
    return count;
  }

  function getWorkspaceTotalCount(ws) {
    return ws.sections.reduce((acc, s) => acc + s.pages.length, 0);
  }

  function getTotalScreenCount() {
    return REG.WORKSPACES.reduce((acc, w) => acc + getWorkspaceTotalCount(w), 0);
  }

  function findPageContext(pageId) {
    for (const ws of REG.WORKSPACES) {
      for (const sec of ws.sections) {
        for (const p of sec.pages) {
          if (p.id === pageId) return { ws, sec, page: p };
        }
      }
    }
    const ws = REG.WORKSPACES[0];
    return { ws, sec: ws.sections[0], page: ws.sections[0].pages[0] };
  }

  function getFirstAccessibleInWorkspace(ws, role) {
    for (const sec of ws.sections) {
      for (const p of sec.pages) {
        if (canAccessPage(p, role)) return p;
      }
    }
    return null;
  }

  function getFirstAccessibleGlobal(role) {
    for (const ws of REG.WORKSPACES) {
      const p = getFirstAccessibleInWorkspace(ws, role);
      if (p) return { ws, page: p };
    }
    return null;
  }

  function matchesSmartSearch(page, sec, ws, rawQuery) {
    const q = REG.normalizeArabic(rawQuery);
    if (!q) return true;
    const kw = (page.keywords || []).join(' ');
    const hay = REG.normalizeArabic(`${page.num} ${page.title} ${sec.title} ${ws.title} ${Array.isArray(page.perm) ? page.perm.join(' | ') : page.perm} ${page.route} ${page.id} ${kw}`);
    const tokens = q.split(' ').filter(Boolean);
    return tokens.every(tok => hay.includes(tok));
  }

  async function initShell() {
    try { await API.db.load(); }
    catch (error) {
      document.getElementById('appShell').hidden = true;
      const notice=document.createElement('section');
      notice.setAttribute('role','alert');
      notice.textContent=error.message;
      const link=document.createElement('a');
      link.href='./index.php#/login?mode=staff&next=modular';
      link.textContent='العودة إلى تسجيل الدخول';
      notice.append(document.createElement('br'),link); document.body.append(notice);
      return;
    }
    const appShell = document.getElementById('appShell');
    const topbar = appShell.querySelector('.topbar');
    if (topbar) {
      const updateTopbarHeight = () => document.documentElement.style.setProperty(
        '--mrasim-topbar-visible-height', `${Math.ceil(topbar.getBoundingClientRect().height)}px`
      );
      updateTopbarHeight();
      if (typeof global.ResizeObserver === 'function') {
        new global.ResizeObserver(updateTopbarHeight).observe(topbar);
      } else {
        global.addEventListener('resize', updateTopbarHeight);
      }
    }
    const wsTrigger = document.getElementById('wsTrigger');
    const wsTriggerIcon = document.getElementById('wsTriggerIcon');
    const wsTriggerTitle = document.getElementById('wsTriggerTitle');
    const wsQuickBar = document.getElementById('wsQuickBar');
    const wsPopover = document.getElementById('wsPopover');
    const sidebarNav = document.getElementById('sidebarNav');
    const breadcrumb = document.getElementById('breadcrumb');
    const screenBadges = document.getElementById('screenBadges');
    const screenTitle = document.getElementById('screenTitle');
    const screenSubtitle = document.getElementById('screenSubtitle');
    const screenMount = document.getElementById('screenMount');
    const screenActions = document.getElementById('screenActions');
    const collapseBtn = document.getElementById('collapseBtn');
    const collapseIcon = document.getElementById('collapseIcon');
    const mobileMenuBtn = document.getElementById('mobileMenuBtn');
    const drawerBackdrop = document.getElementById('drawerBackdrop');
    const branchBtn = document.getElementById('branchBtn');
    const branchLabel = document.getElementById('branchLabel');
    const branchMenu = document.getElementById('branchMenu');
    const roleBtn = document.getElementById('roleBtn');
    const roleLabel = document.getElementById('roleLabel');
    const roleMenu = document.getElementById('roleMenu');
    const notifBtn = document.getElementById('notifBtn');
    const notifMenu = document.getElementById('notifMenu');
    const quickNewBookingBtn = document.getElementById('quickNewBookingBtn');
    const topApprovalsBtn = document.getElementById('topApprovalsBtn');
    const topReportsBtn = document.getElementById('topReportsBtn');
    const topReadinessBtn = document.getElementById('topReadinessBtn');
    const readinessLabel = document.getElementById('readinessLabel');
    const readinessModal = document.getElementById('readinessModal');
    const readinessBody = document.getElementById('readinessBody');
    const allScreensModal = document.getElementById('allScreensModal');
    const allScreensSub = document.getElementById('allScreensSub');
    const dirSearchInput = document.getElementById('dirSearchInput');
    const dirFilterChips = document.getElementById('dirFilterChips');
    const dirModalBody = document.getElementById('dirModalBody');
    const quickJumpModal = document.getElementById('quickJumpModal');
    const quickJumpInput = document.getElementById('quickJumpInput');
    const quickJumpBody = document.getElementById('quickJumpBody');
    const floatingTooltip = document.getElementById('floatingTooltip');
    const envSubLabel = document.getElementById('envSubLabel');

    function closeAllMenus() {
      wsPopover.classList.remove('is-open');
      wsTrigger.classList.remove('is-open');
      wsTrigger.setAttribute('aria-expanded', 'false');
      branchMenu.classList.remove('is-open');
      branchBtn.classList.remove('is-open');
      roleMenu.classList.remove('is-open');
      roleBtn.classList.remove('is-open');
      notifMenu.classList.remove('is-open');
    }

    function renderSidebar() {
      const st = API.getState();
      const role = getRole();
      const activeWs = REG.WORKSPACES.find(w => w.id === st.workspaceId) || REG.WORKSPACES[0];

      wsTriggerIcon.innerHTML = ICONS[activeWs.icon] || ICONS.calendar;
      wsTriggerTitle.textContent = activeWs.title;
      wsTrigger.setAttribute('data-tooltip', 'مساحة العمل: ' + activeWs.title);

      wsQuickBar.innerHTML = REG.WORKSPACES.map(ws => {
        const accessible = getWorkspaceAccessibleCount(ws, role);
        const isActive = ws.id === activeWs.id;
        const isDisabled = accessible === 0;
        return `
          <button
            type="button"
            class="ws-quick-btn ${isActive ? 'is-active' : ''} ${isDisabled ? 'is-disabled' : ''}"
            data-ws-switch="${ws.id}"
            title="${ws.title} (${accessible} شاشة)"
            ${isDisabled ? 'disabled' : ''}
          >
            ${ICONS[ws.icon]}
          </button>
        `;
      }).join('');

      wsPopover.innerHTML = REG.WORKSPACES.map(ws => {
        const accessible = getWorkspaceAccessibleCount(ws, role);
        const total = getWorkspaceTotalCount(ws);
        const isActive = ws.id === activeWs.id;
        const isDisabled = accessible === 0;
        const countText = accessible === total
          ? `${total} شاشة · ${ws.cadence}`
          : `${accessible} من ${total} شاشة متاحة لدورك`;
        return `
          <button
            type="button"
            class="ws-option ${isActive ? 'is-active' : ''} ${isDisabled ? 'is-disabled' : ''}"
            data-ws-switch="${ws.id}"
            ${isDisabled ? 'disabled' : ''}
          >
            <span class="ws-option-icon">${ICONS[ws.icon]}</span>
            <span class="ws-option-info">
              <span class="ws-option-title">${ws.title}</span>
              <span class="ws-option-count">${countText}</span>
            </span>
          </button>
        `;
      }).join('');

      if (screenActions) screenActions.innerHTML = '';
      if (role.id === 'SUPPLIER') {
        sidebarNav.innerHTML = `
          <div style="padding: 18px 10px; text-align: center; color: var(--sidebar-text-muted); font-size: 12px; line-height: 1.7;">
            دور المورد مقيّد ببوابة الموردين الخارجية فقط ولا يملك وصولاً لشاشات الإدارة.
          </div>
        `;
        return;
      }

      // Sidebar renders Small Section Title + Divider + Clean Page Rows (NO confusing 01..49 numbers for end users)
      const sectionsHtml = activeWs.sections.map(sec => {
        const visiblePages = sec.pages.filter(p => canAccessPage(p, role));
        if (visiblePages.length === 0) return '';
        const pagesHtml = visiblePages.map(p => {
          const isActive = p.id === st.pageId;
          const hasModule = Boolean(REG.getScreenHandler(p.id));
          return `
            <button
              type="button"
              class="nav-page-btn ${isActive ? 'is-active' : ''}"
              data-page-id="${p.id}"
              data-tooltip="${sec.title} · ${p.title}"
            >
              <span class="nav-page-icon">${ICONS[p.icon] || ICONS.fileText}</span>
              <span class="nav-page-title">${p.title}</span>
              ${hasModule ? '<span class="nav-page-status"><span class="mod-dot" title="حزمة مركّبة"></span></span>' : ''}
            </button>
          `;
        }).join('');

        return `
          <div class="nav-section">
            <div class="nav-section-label">
              <span>${sec.title}</span>
              <span class="nav-section-count">${visiblePages.length}</span>
            </div>
            <div class="nav-section-divider" aria-hidden="true"></div>
            <div class="nav-pages-list">${pagesHtml}</div>
          </div>
        `;
      }).join('');

      sidebarNav.innerHTML = sectionsHtml || `
        <div style="padding: 18px 10px; text-align: center; color: var(--sidebar-text-muted); font-size: 12px;">
          لا توجد شاشات متاحة في هذه المساحة للدور الحالي.
        </div>
      `;
    }

    function renderTopControls() {
      const currentBranch = getBranch();
      const currentRole = getRole();
      const readiness = API.db.getReadiness();

      // Permission-aware global topbar shortcuts
      quickNewBookingBtn.style.display = REG.hasPermission(currentRole, 'bookings') ? 'inline-flex' : 'none';
      topApprovalsBtn.style.display = REG.hasPermission(currentRole, 'approve') ? 'inline-flex' : 'none';
      topReportsBtn.style.display = REG.hasPermission(currentRole, 'reports') ? 'inline-flex' : 'none';
      topReadinessBtn.style.display = currentRole.id === 'OWNER' ? 'inline-flex' : 'none';
      readinessLabel.textContent = `الجاهزية ${readiness.completedCount}/${readiness.total}`;

      branchLabel.textContent = currentBranch.label;
      branchMenu.innerHTML = `
        <div class="top-menu-header">تبديل الفرع النشط</div>
        ${REG.BRANCHES.map(b => `
          <button type="button" class="top-menu-item ${b.id === currentBranch.id ? 'is-active' : ''}" data-branch-id="${b.id}">
            <span>${esc(b.label)}</span>
            <span class="menu-subtag">${esc(b.code)}</span>
          </button>
        `).join('')}
      `;

      roleLabel.textContent = currentRole.label;
      roleMenu.innerHTML = `
        <div class="top-menu-header">محاكاة دور الصلاحيات (RBAC)</div>
        ${REG.ROLES.map(r => `
          <button type="button" class="top-menu-item ${r.id === currentRole.id ? 'is-active' : ''}" data-role-id="${r.id}">
            <span style="display:flex;flex-direction:column;gap:1px;">
              <span>${esc(r.label)}</span>
              <span style="font-size:10.5px;font-weight:500;color:var(--ink-400);">${esc(r.desc)}</span>
            </span>
            <span class="menu-subtag">${r.id}</span>
          </button>
        `).join('')}
      `;
    }

    function renderMainStage() {
      const st = API.getState();
      const role = getRole();
      const branch = getBranch();

      if (role.id === 'SUPPLIER') {
        breadcrumb.innerHTML = `
          <span class="crumb-link">مراسيم</span>
          <span class="crumb-sep">/</span>
          <span class="crumb-current">بوابة المورد المقيدة</span>
        `;
        screenBadges.innerHTML = `
          <span class="pill pill-gold">دور: ${esc(role.label)}</span>
          <span class="pill pill-neutral">صلاحية: portal فقط</span>
        `;
        screenTitle.textContent = 'وصول مقيد — بوابة الموردين';
        screenSubtitle.textContent = 'وفق قواعد العزل الأمني، يقتصر دور المورد على بوابة الموردين ولا يُسمح له بدخول شاشات لوحة الإدارة.';
        screenMount.innerHTML = `
          <section class="shell-canvas">
            <div class="blueprint-inner">
              <div class="blueprint-icon">${ICONS.lock}</div>
              <div class="blueprint-title">تم تطبيق قيد العزل الأمني بنجاح</div>
              <p class="blueprint-desc">يمكنك التبديل إلى أي دور إداري من الشريط العلوي لمعاينة تصفية الشاشات الهرمية الحية.</p>
            </div>
          </section>
        `;
        return;
      }

      const ctx = findPageContext(st.pageId);

      breadcrumb.innerHTML = `
        <button type="button" class="crumb-link breadcrumb-hide-sm" id="crumbWs">${ctx.ws.title}</button>
        <span class="crumb-sep breadcrumb-hide-sm">/</span>
        <span class="crumb-current">${ctx.page.title}</span>
      `;

      const handler = REG.getScreenHandler(ctx.page.id);
      screenBadges.innerHTML = `
        <span class="pill pill-emerald">${ctx.ws.title}</span>
        <span class="pill pill-neutral">${ctx.sec.title}</span>
        <span class="pill pill-gold">${esc(role.label)} · ${esc(branch.code)}</span>
        ${handler ? '<span class="pill pill-emerald">حزمة مفعّلة</span>' : ''}
      `;
      screenTitle.textContent = ctx.page.title;
      screenSubtitle.textContent = ctx.page.subtitle;

      if (handler) {
        screenMount.innerHTML = '';
        handler(screenMount, { workspace: ctx.ws, section: ctx.sec, page: ctx.page, role, branch, api: API, actionsSlot: screenActions });
        return;
      }

      const tablesStr = (ctx.page.tables || []).join(', ');
      screenMount.innerHTML = `
        <section class="shell-canvas">
          <div class="blueprint-inner">
            <div class="blueprint-icon">${ICONS[ctx.page.icon] || ICONS.fileText}</div>
            <div class="blueprint-title">منطقة تركيب الحزمة — ${ctx.page.title}</div>
            <p class="blueprint-desc">
              هذه الشاشة مسجّلة ومربوطة بالكامل بنواة مراسيم v1.2.4 وعقد البيانات المشترك. عند فك حزمة القسم فوق مجلد النظام ستُفعّل تلقائياً داخل هذه المساحة دون تعديل النواة.
            </p>
            <div class="blueprint-meta-row">
              <span class="meta-chip">معرّف التركيب: <code>${ctx.page.id}</code></span>
              <span class="meta-chip">الصلاحية: <code>${Array.isArray(ctx.page.perm) ? ctx.page.perm.join(' | ') : ctx.page.perm}</code></span>
              ${tablesStr ? `<span class="meta-chip">الجداول المشتركة: <code>${tablesStr}</code></span>` : ''}
            </div>
          </div>
        </section>
      `;
    }

    function renderReadinessModal() {
      const r = API.db.getReadiness();
      const pct = Math.round((r.completedCount / r.total) * 100);
      readinessBody.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700;">
            <span>اكتمال جاهزية التشغيل الأساسي</span>
            <span style="color:var(--emerald-800);">${r.completedCount} من ${r.total} (${pct}%)</span>
          </div>
          <div class="readiness-progress-bar">
            <div class="readiness-progress-fill" style="width:${pct}%;"></div>
          </div>
        </div>
        <div class="readiness-list">
          ${r.steps.map(s => `
            <div class="readiness-step ${s.done ? 'is-done' : ''}">
              <div class="readiness-step-right">
                <span class="readiness-step-num">${s.done ? '✓' : s.step}</span>
                <div style="display:flex;flex-direction:column;gap:2px;">
                  <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
                    <span style="font-size:13.5px;font-weight:800;color:var(--ink-900);">${s.title}</span>
                    <span class="pill ${s.required ? 'pill-gold' : 'pill-neutral'}" style="font-size:10.5px;padding:1px 8px;">${s.required ? 'إلزامي للبدء' : 'اختياري'}</span>
                  </div>
                  <span style="font-size:12px;color:var(--ink-500);">${s.desc}</span>
                </div>
              </div>
              <button type="button" class="btn ${s.done ? 'btn-outline' : 'btn-primary'}" style="height:33px;font-size:12px;padding:0 12px;" data-jump-ws="${s.wsId}" data-jump-page="${s.pageId}">
                ${s.done ? 'مراجعة' : 'تجهيز الآن'}
              </button>
            </div>
          `).join('')}
        </div>
      `;
    }

    function renderCollapseState() {
      const st = API.getState();
      appShell.classList.toggle('is-collapsed', st.collapsed);
      collapseIcon.style.transform = st.collapsed ? 'rotate(180deg)' : 'rotate(0deg)';
    }

    let renderedPageId = null;
    function renderAll() {
      const nextPageId = API.getState().pageId;
      const pageChanged = nextPageId !== renderedPageId;
      renderedPageId = nextPageId;
      renderCollapseState();
      renderSidebar();
      renderTopControls();
      renderMainStage();
      // A new screen starts at its own header; same-page edits preserve scroll.
      if (pageChanged) global.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      const total = getTotalScreenCount();
      const mounted = REG.listMountedScreens().length;
      if (allScreensSub) {
        allScreensSub.textContent = `${REG.WORKSPACES.length} مساحات عمل · ${total} شاشة مستقلة (${mounted} مفعّلة بالحزم)`;
      }
      if (envSubLabel) {
        const modeText = API.getState().serverMode === 'mysql' ? 'MySQL' : 'SQLite';
        envSubLabel.textContent = `${modeText} (${mounted}/${total})`;
      }
    }

    function renderDirectoryModal() {
      const st = API.getState();
      const role = getRole();
      const q = (dirSearchInput.value || '').trim();
      const total = getTotalScreenCount();

      dirFilterChips.innerHTML = [
        { id: 'ALL', label: `الكل (${total})` },
        ...REG.WORKSPACES.map(w => ({ id: w.id, label: w.shortTitle }))
      ].map(chip => `
        <button type="button" class="filter-chip ${st.dirFilterWs === chip.id ? 'is-active' : ''}" data-dir-filter="${chip.id}">
          ${chip.label}
        </button>
      `).join('');

      const groupsHtml = REG.WORKSPACES
        .filter(ws => st.dirFilterWs === 'ALL' || ws.id === st.dirFilterWs)
        .map(ws => {
          const cards = [];
          ws.sections.forEach(sec => {
            sec.pages.forEach(p => {
              if (matchesSmartSearch(p, sec, ws, q)) {
                const allowed = canAccessPage(p, role);
                const isCurrent = p.id === st.pageId && role.id !== 'SUPPLIER';
                cards.push(`
                  <button
                    type="button"
                    class="dir-card ${isCurrent ? 'is-current' : ''} ${!allowed ? 'is-locked' : ''}"
                    data-jump-ws="${ws.id}"
                    data-jump-page="${p.id}"
                    ${!allowed ? 'disabled' : ''}
                  >
                    <span class="dir-num">${p.num}</span>
                    <span class="dir-info">
                      <span class="dir-name">${p.title}</span>
                      <span class="dir-sec">${sec.title} · ${Array.isArray(p.perm) ? p.perm.join(' | ') : p.perm}</span>
                    </span>
                  </button>
                `);
              }
            });
          });
          if (!cards.length) return '';
          return `
            <div class="dir-ws-group">
              <div class="dir-ws-title">
                <span>${ICONS[ws.icon]}</span>
                <span>${ws.title}</span>
                <span style="font-size:11px;font-weight:600;color:var(--ink-400);">(${cards.length}) · ${ws.cadence}</span>
              </div>
              <div class="dir-grid">${cards.join('')}</div>
            </div>
          `;
        }).join('');

      dirModalBody.innerHTML = groupsHtml || `
        <div style="padding: 36px 12px; text-align: center; color: var(--ink-500); font-size: 13px;">
          لا توجد شاشات مطابقة لبحثك.
        </div>
      `;
    }

    function renderQuickJump() {
      const role = getRole();
      const q = (quickJumpInput.value || '').trim();
      const rows = [];
      REG.WORKSPACES.forEach(ws => {
        ws.sections.forEach(sec => {
          sec.pages.forEach(p => {
            if (!canAccessPage(p, role)) return;
            if (matchesSmartSearch(p, sec, ws, q)) {
              rows.push(`
                <button type="button" class="quick-row" data-jump-ws="${ws.id}" data-jump-page="${p.id}">
                  <span class="quick-row-right">
                    <span class="dir-num">${p.num}</span>
                    <span style="font-size:13px;font-weight:700;color:var(--ink-900);">${p.title}</span>
                  </span>
                  <span style="font-size:11.5px;color:var(--ink-400);">${ws.shortTitle} · ${sec.title}</span>
                </button>
              `);
            }
          });
        });
      });

      quickJumpBody.innerHTML = rows.length
        ? `<div class="quick-list">${rows.join('')}</div>`
        : `<div style="padding: 28px; text-align: center; color: var(--ink-500); font-size: 13px;">لا توجد نتائج مطابقة لدورك الحالي.</div>`;
    }

    function switchWorkspace(wsId) {
      const st = API.getState();
      const role = getRole();
      const ws = REG.WORKSPACES.find(w => w.id === wsId);
      if (!ws) return;

      // Remember last visited page inside this workspace if still accessible
      const rememberedId = st.lastPageByWorkspace && st.lastPageByWorkspace[ws.id];
      let targetPage = null;
      if (rememberedId) {
        const ctx = findPageContext(rememberedId);
        if (ctx.ws.id === ws.id && canAccessPage(ctx.page, role)) {
          targetPage = ctx.page;
        }
      }
      if (!targetPage) targetPage = getFirstAccessibleInWorkspace(ws, role);
      if (!targetPage) {
        API.toast('لا توجد شاشات متاحة لدورك في هذه المساحة');
        return;
      }
      closeAllMenus();
      API.setState({ workspaceId: ws.id, pageId: targetPage.id });
    }

    function selectPage(pageId, wsId) {
      const ctx = findPageContext(pageId);
      if (ctx.page.id !== pageId || !canAccessPage(ctx.page, getRole())) { API.toast('هذه الشاشة غير متاحة ضمن صلاحياتك.'); return; }
      const patch = { pageId: ctx.page.id, workspaceId: ctx.ws.id };
      appShell.classList.remove('is-mobile-open');
      drawerBackdrop.classList.remove('is-open');
      allScreensModal.classList.remove('is-open');
      quickJumpModal.classList.remove('is-open');
      readinessModal.classList.remove('is-open');
      API.setState(patch);
    }

    function switchRole(roleId) {
      const role = REG.ROLES.find(r => r.id === roleId) || REG.ROLES[0];
      const patch = { roleId: role.id };
      // Role-specific default landing page for optimal UX
      if (role.id !== 'SUPPLIER' && role.defaultPage && role.defaultWs) {
        patch.workspaceId = role.defaultWs;
        patch.pageId = role.defaultPage;
      } else if (role.id !== 'SUPPLIER') {
        const fb = getFirstAccessibleGlobal(role);
        if (fb) {
          patch.workspaceId = fb.ws.id;
          patch.pageId = fb.page.id;
        }
      }
      closeAllMenus();
      API.setState(patch);
      API.toast('تم تفعيل دور: ' + role.label);
    }

    function exportKernelJson() {
      const payload = {
        system: 'MRASIM ERP Core Kernel',
        version: '1.2.4',
        schemaContract: 'Build46-Unified-v1',
        exportedAt: new Date().toISOString(),
        activeBranch: getBranch(),
        activeRole: getRole().id,
        capabilities: API.getState().capabilities,
        mountedModules: REG.listMountedScreens(),
        totalWorkspaces: REG.WORKSPACES.length,
        totalScreens: getTotalScreenCount(),
        workspaces: REG.WORKSPACES.map(ws => ({
          id: ws.id,
          title: ws.title,
          cadence: ws.cadence,
          sections: ws.sections.map(sec => ({
            title: sec.title,
            pages: sec.pages.map(p => ({
              num: p.num, id: p.id, title: p.title, route: p.route, permission: p.perm, tables: p.tables || []
            }))
          }))
        }))
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mrasim-core-kernel-v1.2.4.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      API.toast('تم تصدير خريطة النواة v1.2.4 (JSON) بنجاح');
    }
    API.exportSchema = exportKernelJson;

    // Event bindings
    wsTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !wsPopover.classList.contains('is-open');
      closeAllMenus();
      if (willOpen) {
        wsPopover.classList.add('is-open');
        wsTrigger.classList.add('is-open');
        wsTrigger.setAttribute('aria-expanded', 'true');
      }
    });

    document.getElementById('workspaceBlock').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ws-switch]');
      if (!btn || btn.disabled) return;
      e.stopPropagation();
      switchWorkspace(btn.getAttribute('data-ws-switch'));
    });

    sidebarNav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-page-id]');
      if (!btn) return;
      selectPage(btn.getAttribute('data-page-id'));
    });

    collapseBtn.addEventListener('click', () => {
      closeAllMenus();
      floatingTooltip.style.display = 'none';
      API.setState({ collapsed: !API.getState().collapsed });
    });

    mobileMenuBtn.addEventListener('click', () => {
      appShell.classList.add('is-mobile-open');
      drawerBackdrop.classList.add('is-open');
    });

    drawerBackdrop.addEventListener('click', () => {
      appShell.classList.remove('is-mobile-open');
      drawerBackdrop.classList.remove('is-open');
    });

    breadcrumb.addEventListener('click', (e) => {
      if (e.target.id === 'crumbWs') {
        e.stopPropagation();
        wsPopover.classList.add('is-open');
        wsTrigger.classList.add('is-open');
        wsTrigger.setAttribute('aria-expanded', 'true');
      } else if (e.target.id === 'crumbRoot') {
        allScreensModal.classList.add('is-open');
        renderDirectoryModal();
      }
    });

    // Global cross-workspace topbar actions
    quickNewBookingBtn.addEventListener('click', () => {
      selectPage('bookings-list', 'daily-bookings');
      API.toast('جاهز لتسجيل حجز جديد — سيتم تفعيل النموذج مع حزمة الحجوزات');
    });

    topApprovalsBtn.addEventListener('click', () => selectPage('approvals', 'daily-bookings'));
    topReportsBtn.addEventListener('click', () => selectPage('reports', 'finance'));

    topReadinessBtn.addEventListener('click', () => {
      closeAllMenus();
      renderReadinessModal();
      readinessModal.classList.add('is-open');
    });

    document.getElementById('closeReadinessBtn').addEventListener('click', () => {
      readinessModal.classList.remove('is-open');
    });

    readinessModal.addEventListener('click', (e) => {
      if (e.target === readinessModal) readinessModal.classList.remove('is-open');
    });

    readinessBody.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-jump-page]');
      if (!btn) return;
      selectPage(btn.getAttribute('data-jump-page'), btn.getAttribute('data-jump-ws'));
    });

    branchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !branchMenu.classList.contains('is-open');
      closeAllMenus();
      if (willOpen) {
        branchMenu.classList.add('is-open');
        branchBtn.classList.add('is-open');
      }
    });

    branchMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-branch-id]');
      if (!item) return;
      closeAllMenus();
      API.setState({ branchId: item.getAttribute('data-branch-id') });
      API.toast('تم التبديل إلى: ' + getBranch().label);
    });

    roleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !roleMenu.classList.contains('is-open');
      closeAllMenus();
      if (willOpen) {
        roleMenu.classList.add('is-open');
        roleBtn.classList.add('is-open');
      }
    });

    roleMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-role-id]');
      if (!item) return;
      switchRole(item.getAttribute('data-role-id'));
    });

    notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !notifMenu.classList.contains('is-open');
      closeAllMenus();
      if (willOpen) notifMenu.classList.add('is-open');
    });

    document.getElementById('allScreensBtn').addEventListener('click', () => {
      closeAllMenus();
      allScreensModal.classList.add('is-open');
      renderDirectoryModal();
      dirSearchInput.focus();
    });

    document.getElementById('closeAllScreensBtn').addEventListener('click', () => {
      allScreensModal.classList.remove('is-open');
    });

    allScreensModal.addEventListener('click', (e) => {
      if (e.target === allScreensModal) allScreensModal.classList.remove('is-open');
    });

    dirSearchInput.addEventListener('input', renderDirectoryModal);

    dirFilterChips.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-dir-filter]');
      if (!chip) return;
      API.setState({ dirFilterWs: chip.getAttribute('data-dir-filter') });
      renderDirectoryModal();
    });

    dirModalBody.addEventListener('click', (e) => {
      const card = e.target.closest('[data-jump-page]');
      if (!card || card.disabled) return;
      selectPage(card.getAttribute('data-jump-page'), card.getAttribute('data-jump-ws'));
    });

    document.getElementById('quickJumpBtn').addEventListener('click', () => {
      closeAllMenus();
      quickJumpInput.value = '';
      quickJumpModal.classList.add('is-open');
      renderQuickJump();
      quickJumpInput.focus();
    });

    document.getElementById('closeQuickJumpBtn').addEventListener('click', () => {
      quickJumpModal.classList.remove('is-open');
    });

    quickJumpModal.addEventListener('click', (e) => {
      if (e.target === quickJumpModal) quickJumpModal.classList.remove('is-open');
    });

    quickJumpInput.addEventListener('input', renderQuickJump);

    quickJumpBody.addEventListener('click', (e) => {
      const row = e.target.closest('[data-jump-page]');
      if (!row) return;
      selectPage(row.getAttribute('data-jump-page'), row.getAttribute('data-jump-ws'));
    });

    // exportSchemaBtn removed from page header in v1.2.4; callable via MRASIM.exportSchema()

    document.getElementById('sidebar').addEventListener('mouseover', (e) => {
      if (!API.getState().collapsed || window.innerWidth <= 960) return;
      const target = e.target.closest('[data-tooltip]');
      if (!target) {
        floatingTooltip.style.display = 'none';
        return;
      }
      const rect = target.getBoundingClientRect();
      floatingTooltip.textContent = target.getAttribute('data-tooltip');
      floatingTooltip.style.display = 'block';
      const tipW = floatingTooltip.offsetWidth;
      floatingTooltip.style.top = `${rect.top + rect.height / 2 - floatingTooltip.offsetHeight / 2}px`;
      floatingTooltip.style.left = `${rect.left - tipW - 10}px`;
    });

    document.getElementById('sidebar').addEventListener('mouseleave', () => {
      floatingTooltip.style.display = 'none';
    });

    document.addEventListener('click', closeAllMenus);

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        closeAllMenus();
        quickJumpInput.value = '';
        quickJumpModal.classList.add('is-open');
        renderQuickJump();
        quickJumpInput.focus();
      } else if (e.key === 'Escape') {
        closeAllMenus();
        allScreensModal.classList.remove('is-open');
        quickJumpModal.classList.remove('is-open');
        readinessModal.classList.remove('is-open');
        appShell.classList.remove('is-mobile-open');
        drawerBackdrop.classList.remove('is-open');
      }
    });

    API.subscribe(renderAll);
    renderAll();

    global.MRASIM_SHELL = {navigate(id) {
      const ctx=findPageContext(id);
      if (ctx.page.id===id && canAccessPage(ctx.page,getRole())) selectPage(id,ctx.ws.id);
    }};
    appShell.dataset.sqlReady = 'true';

  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initShell);
  } else {
    initShell();
  }
})(window);
