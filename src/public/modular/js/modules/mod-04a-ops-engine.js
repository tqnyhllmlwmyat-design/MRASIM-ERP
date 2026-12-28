/*
 * MRASIM ERP — Phase 4 Module 04A: Operations & Suppliers Shared Engine
 * Namespace: window.MRASIM_P4 | CSS Prefix: m4a- | Style ID: #mrasim-mod-04a-style
 * Serves: mod-04b..mod-04h (Screens #12-#18)
 * Build 46 Rules + V46.3 Upgrades | Zero native controls | Strict YER/SAR/USD isolation
 */
(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  if (!API || !REG) return;
  if (global.MRASIM_P4 && global.MRASIM_P4.version === '46.4.0') return;

  const STYLE_ID = 'mrasim-mod-04a-style';
  const SEED_VERSION = '46.4.0';
  const MAX_AUDIT_EVENTS = 500;
  const MAX_WO_LINES = 120;

  /* =========================================================================
   * 1. SCOPED SHARED STYLES (m4a-* only, z-index 300-349, zero unscoped .is-*)
   * ========================================================================= */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m4a-wrap { display: flex; flex-direction: column; gap: 14px; }
      .m4a-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m4a-kpi-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 10px; }
      .m4a-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
      .m4a-kpi-label { font-size: 12px; color: var(--text-muted, #64748b); font-weight: 600; }
      .m4a-kpi-val { font-size: 20px; font-weight: 800; color: var(--text, #0f172a); font-variant-numeric: tabular-nums; }
      .m4a-kpi-sub { font-size: 11px; color: var(--text-muted, #64748b); }
      .m4a-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; justify-content: space-between; }
      .m4a-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; flex: 1; min-width: 240px; }
      .m4a-input, .m4a-textarea { border: 1px solid var(--border, #cbd5e1); border-radius: 9px; padding: 7px 11px; font-size: 13px; background: var(--surface, #fff); color: var(--text, #0f172a); font-family: inherit; outline: none; transition: border-color .15s; }
      .m4a-input:focus, .m4a-textarea:focus { border-color: var(--primary, #1e3a8a); box-shadow: 0 0 0 3px rgba(30,58,138,.12); }
      .m4a-textarea { width: 100%; min-height: 74px; resize: vertical; }
      .m4a-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 13px; border-radius: 9px; font-size: 12.5px; font-weight: 700; cursor: pointer; border: 1px solid var(--border, #cbd5e1); background: var(--surface, #fff); color: var(--text, #0f172a); font-family: inherit; transition: all .15s; white-space: nowrap; }
      .m4a-btn:hover:not(:disabled) { background: var(--surface-alt, #f8fafc); border-color: #94a3b8; }
      .m4a-btn:disabled { opacity: .5; cursor: not-allowed; }
      .m4a-btn.is-primary { background: var(--primary, #1e3a8a); color: #fff; border-color: var(--primary, #1e3a8a); }
      .m4a-btn.is-primary:hover:not(:disabled) { filter: brightness(1.08); }
      .m4a-btn.is-success { background: #15803d; color: #fff; border-color: #15803d; }
      .m4a-btn.is-danger { background: #b91c1c; color: #fff; border-color: #b91c1c; }
      .m4a-btn.is-warn { background: #b45309; color: #fff; border-color: #b45309; }
      .m4a-btn.is-ghost { background: transparent; border-color: transparent; color: var(--text-muted, #475569); }
      .m4a-btn.is-sm { padding: 4px 9px; font-size: 11.5px; border-radius: 7px; }
      .m4a-badge { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; white-space: nowrap; border: 1px solid transparent; }
      .m4a-badge.is-ok { background: #dcfce7; color: #166534; border-color: #bbf7d0; }
      .m4a-badge.is-warn { background: #fef3c7; color: #92400e; border-color: #fde68a; }
      .m4a-badge.is-danger { background: #fee2e2; color: #991b1b; border-color: #fecaca; }
      .m4a-badge.is-info { background: #dbeafe; color: #1e40af; border-color: #bfdbfe; }
      .m4a-badge.is-muted { background: #f1f5f9; color: #475569; border-color: #e2e8f0; }
      .m4a-badge.is-purple { background: #f3e8ff; color: #6b21a8; border-color: #e9d5ff; }
      .m4a-tabs { display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--border, #e2e8f0); padding-bottom: 8px; }
      .m4a-tab { padding: 6px 13px; border-radius: 8px; font-size: 12.5px; font-weight: 700; cursor: pointer; border: 1px solid transparent; background: transparent; color: var(--text-muted, #475569); font-family: inherit; }
      .m4a-tab.is-active { background: var(--primary, #1e3a8a); color: #fff; }
      .m4a-table-wrap { width: 100%; overflow-x: auto; border: 1px solid var(--border, #e2e8f0); border-radius: 11px; }
      .m4a-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      .m4a-table th { background: var(--surface-alt, #f8fafc); color: var(--text-muted, #475569); font-weight: 700; text-align: right; padding: 9px 11px; border-bottom: 1px solid var(--border, #e2e8f0); white-space: nowrap; }
      .m4a-table td { padding: 9px 11px; border-bottom: 1px solid var(--border, #f1f5f9); vertical-align: middle; }
      .m4a-table tr:last-child td { border-bottom: none; }
      .m4a-table tr:hover td { background: rgba(241,245,249,.55); }
      .m4a-ltr { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; display: inline-block; }
      .m4a-curr-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m4a-curr-chip { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 3px 9px; font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; direction: ltr; }
      .m4a-progress { height: 7px; border-radius: 999px; background: #e2e8f0; overflow: hidden; width: 100%; }
      .m4a-progress-fill { height: 100%; border-radius: 999px; background: #1e3a8a; transition: width .2s; }
      .m4a-progress-fill.is-ok { background: #16a34a; }
      .m4a-progress-fill.is-warn { background: #d97706; }
      .m4a-progress-fill.is-danger { background: #dc2626; }
      .m4a-empty { text-align: center; padding: 28px 16px; color: var(--text-muted, #64748b); font-size: 13px; }
      .m4a-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 11px; }
      .m4a-field { display: flex; flex-direction: column; gap: 4px; }
      .m4a-field.is-full { grid-column: 1 / -1; }
      .m4a-field label { font-size: 12px; font-weight: 700; color: var(--text, #334155); }
      .m4a-banner { padding: 10px 13px; border-radius: 10px; font-size: 12.5px; display: flex; align-items: center; justify-content: space-between; gap: 10px; border: 1px solid #fde68a; background: #fffbeb; color: #92400e; }
      .m4a-banner.is-danger { border-color: #fecaca; background: #fef2f2; color: #991b1b; }
      .m4a-banner.is-ok { border-color: #bbf7d0; background: #f0fdf4; color: #166534; }
      .m4a-gate-list { display: flex; flex-direction: column; gap: 8px; }
      .m4a-gate-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; border-radius: 10px; border: 1px solid var(--border, #e2e8f0); background: var(--surface-alt, #f8fafc); }
      .m4a-gate-row.is-pass { border-color: #bbf7d0; background: #f0fdf4; }
      .m4a-gate-row.is-block { border-color: #fecaca; background: #fef2f2; }
      /* Fallback custom dropdown, kebab & modal (z-index 300-340) */
      .m4a-dd { position: relative; display: inline-block; min-width: 150px; }
      .m4a-dd-btn { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 11px; border: 1px solid var(--border, #cbd5e1); border-radius: 9px; background: var(--surface, #fff); color: var(--text, #0f172a); font-size: 12.5px; font-family: inherit; cursor: pointer; }
      .m4a-dd-menu { position: absolute; top: calc(100% + 4px); right: 0; min-width: 100%; max-height: 240px; overflow-y: auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; box-shadow: 0 12px 28px rgba(15,23,42,.14); z-index: 305; display: none; padding: 4px; }
      .m4a-dd.is-open .m4a-dd-menu { display: block; }
      .m4a-dd-item { width: 100%; text-align: right; padding: 7px 10px; border: none; background: transparent; border-radius: 7px; font-size: 12.5px; cursor: pointer; font-family: inherit; color: #0f172a; }
      .m4a-dd-item:hover, .m4a-dd-item.is-selected { background: #eff6ff; color: #1e3a8a; font-weight: 700; }
      #m4aKebabFloat { position: fixed; z-index: 315; min-width: 190px; background: #fff; border: 1px solid #cbd5e1; border-radius: 11px; box-shadow: 0 14px 32px rgba(15,23,42,.18); padding: 5px; display: none; }
      #m4aKebabFloat.is-open { display: block; }
      .m4a-kebab-item { width: 100%; text-align: right; padding: 7px 10px; border: none; background: transparent; border-radius: 7px; font-size: 12.5px; cursor: pointer; font-family: inherit; display: flex; align-items: center; justify-content: space-between; gap: 8px; color: #0f172a; }
      .m4a-kebab-item:hover:not(:disabled) { background: #f1f5f9; }
      .m4a-kebab-item.is-danger { color: #b91c1c; }
      .m4a-kebab-item:disabled { opacity: .45; cursor: not-allowed; }
      .m4a-modal-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.48); z-index: 330; display: flex; align-items: center; justify-content: center; padding: 16px; }
      .m4a-modal-box { background: #fff; border-radius: 16px; width: 100%; max-width: 660px; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 24px 48px rgba(15,23,42,.24); }
      .m4a-modal-box.is-sm { max-width: 440px; }
      .m4a-modal-box.is-lg { max-width: 860px; }
      .m4a-modal-head { padding: 14px 18px; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .m4a-modal-body { padding: 16px 18px; overflow-y: auto; flex: 1; }
      .m4a-modal-err { color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 8px 11px; font-size: 12.5px; margin-bottom: 10px; display: none; }
      .m4a-modal-err.is-show { display: block; }
      .m4a-modal-foot { padding: 12px 18px; border-top: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: flex-end; gap: 8px; background: #f8fafc; }
      @media (max-width: 720px) {
        .m4a-form-grid { grid-template-columns: 1fr; }
      }
      @media print {
        body.m4a-printing > *:not(#m4aPrintMount) { display: none !important; }
        #m4aPrintMount { display: block !important; direction: rtl; font-family: inherit; color: #0f172a; padding: 14mm; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. CORE UTILITIES & DELEGATION TO MRASIM_P3 (with safe fallbacks)
   * ========================================================================= */
  const P3 = () => global.MRASIM_P3 || null;

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function uid(prefix) {
    return (prefix || 'P4') + '-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  }
  function nowIso() { return new Date().toISOString(); }
  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function normalizeArabic(s) {
    if (REG && typeof REG.normalizeArabic === 'function') return REG.normalizeArabic(s);
    return String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/[\u064B-\u0652]/g, '').trim();
  }
  function formatMoney(amount, currency) {
    const p3 = P3();
    if (p3 && p3.util && typeof p3.util.formatMoney === 'function') return p3.util.formatMoney(amount, currency);
    const num = Number(amount || 0);
    return num.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + (currency || 'YER');
  }
  function addDaysIso(days, hour, min) {
    const p3 = P3();
    if (p3 && p3.util && typeof p3.util.addDaysIso === 'function') return p3.util.addDaysIso(days, hour, min);
    const d = new Date();
    d.setDate(d.getDate() + (days || 0));
    d.setHours(hour != null ? hour : 17, min || 0, 0, 0);
    return d.toISOString();
  }
  function addHoursIso(hours) {
    const d = new Date(Date.now() + (hours || 0) * 3600000);
    return d.toISOString();
  }
  function getBranches() {
    const p3 = P3();
    if (p3 && p3.util && typeof p3.util.getBranches === 'function') return p3.util.getBranches();
    const units = API.db.get('org_units');
    const brs = units.filter(u => u && (u.unit_kind === 'BRANCH' || u.parent_id !== null || /^BR-/.test(u.id)));
    return brs.length ? brs : (REG.BRANCHES || []);
  }
  function getBranchName(id) {
    if (!id || id === 'ALL') return 'جميع الفروع';
    if (id === 'ORG-ROOT') return 'الإدارة العامة';
    const found = API.db.get('org_units').find(u => u.id === id) || (REG.BRANCHES || []).find(b => b.id === id);
    return found ? (found.display_name || found.name || id) : id;
  }
  function getUsers() { return API.db.get('users'); }
  function getUserName(id) {
    if (!id) return 'غير محدد';
    const u = API.db.get('users').find(x => x.id === id);
    return u ? (u.display_name || u.name || id) : id;
  }
  function getSuppliers() { return API.db.get('suppliers'); }
  function getSupplierName(id) {
    if (!id) return '—';
    const s = API.db.get('suppliers').find(x => x.id === id);
    return s ? (s.supplier_name || s.name || id) : id;
  }
  function getBookings() {
    return API.db.get('bookings').filter(b => b && b.booking_no && b.event_title);
  }
  function getBooking(id) {
    return API.db.get('bookings').find(b => b && b.id === id) || null;
  }
  function isSuppliersEnabled() {
    const db = API.db.getAll();
    if (db && db.meta && db.meta.modulesEnabled && db.meta.modulesEnabled.suppliers === false) return false;
    if (db && db.org && db.org.booking_policy && db.org.booking_policy.modules && db.org.booking_policy.modules.suppliers === false) return false;
    return true;
  }
  function currentActor() {
    const st = API.getState();
    const roleId = st.roleId || 'OWNER';
    const users = API.db.get('users');
    const roleMap = {
      OWNER: 'USR-OWNER-01',
      BOOKINGS: 'USR-BOOK-01',
      OPERATIONS: 'USR-OPS-01',
      FINANCE: 'USR-FIN-01',
      REVIEWER: 'USR-REV-01',
      INSPECTOR: 'USR-INS-01'
    };
    const preferredId = roleMap[roleId];
    const u = users.find(x => x.id === preferredId) || users.find(x => x.role_id === roleId);
    return {
      roleId,
      userId: u ? u.id : ('ROLE-' + roleId),
      userName: u ? (u.display_name || u.name) : roleId,
      branchId: st.branchId || 'ALL'
    };
  }
  function groupByCurrency(rows, amountFn, currFn) {
    const map = {};
    (rows || []).forEach(r => {
      const c = (currFn ? currFn(r) : (r.currency_code || r.currency)) || 'YER';
      const val = Number(amountFn ? amountFn(r) : (r.amount || 0)) || 0;
      map[c] = round2((map[c] || 0) + val);
    });
    return map;
  }
  function renderCurrencyChips(map) {
    const keys = Object.keys(map || {}).filter(k => map[k] !== 0);
    if (!keys.length) return '<span class="m4a-curr-chip">0 YER</span>';
    return '<div class="m4a-curr-chips">' + keys.map(k =>
      `<span class="m4a-curr-chip">${esc(formatMoney(map[k], k))}</span>`
    ).join('') + '</div>';
  }

  /* =========================================================================
   * 3. AUDIT (500 CAP) & NOTIFICATIONS
   * ========================================================================= */
  function logAudit(action, target, summary, meta) {
    const actor = currentActor();
    let list = API.db.get('audit_events').slice();
    const ev = {
      id: uid('AUD'),
      action: String(action || 'OPS_EVENT'),
      target: String(target || ''),
      summary: String(summary || ''),
      actor_role: actor.roleId,
      actor_id: actor.userId,
      actor_name: actor.userName,
      branch_id: actor.branchId,
      created_at: nowIso(),
      meta: meta || {}
    };
    list.unshift(ev);
    if (list.length > MAX_AUDIT_EVENTS) list = list.slice(0, MAX_AUDIT_EVENTS);
    if (!meta || meta.persist !== false) {
      API.db.set('audit_events', list);
    }
    return ev;
  }

  function pushNotification(payload) {
    const p3 = P3();
    if (p3 && typeof p3.pushNotification === 'function') return p3.pushNotification(payload);
    let list = API.db.get('notifications').slice();
    const rec = Object.assign({
      id: uid('NTF'),
      category: 'OPS',
      title: 'إشعار تشغيل',
      body: '',
      severity: 'INFO',
      read: false,
      created_at: nowIso()
    }, payload || {});
    list.unshift(rec);
    if (list.length > 120) list = list.slice(0, 120);
    API.db.set('notifications', list);
    return rec;
  }

  function syncTopbarBell() {
    const p3 = P3();
    if (p3 && typeof p3.syncTopbarBell === 'function') p3.syncTopbarBell();
  }

  /* =========================================================================
   * 4. UI PRIMITIVES (DELEGATED TO MRASIM_P3.ui + SELF-CONTAINED FALLBACKS)
   * ========================================================================= */
  let kebabEl = null;
  function closeFallbackKebab() {
    if (kebabEl) kebabEl.classList.remove('is-open');
  }
  function fallbackDropdownHtml(id, options, value, placeholder) {
    const opts = options || [];
    const cur = opts.find(o => String(o.value) === String(value));
    const label = cur ? cur.label : (placeholder || 'اختر...');
    return `
      <div class="m4a-dd" data-m4a-dd="${esc(id)}" data-m4a-current="${esc(value == null ? '' : value)}">
        <button type="button" class="m4a-dd-btn">
          <span class="m4a-dd-label">${esc(label)}</span>
          <span>▾</span>
        </button>
        <div class="m4a-dd-menu">
          ${opts.map(o => `<button type="button" class="m4a-dd-item${String(o.value) === String(value) ? ' is-selected' : ''}" data-m4a-val="${esc(o.value)}">${esc(o.label)}</button>`).join('')}
        </div>
      </div>`;
  }
  function fallbackBindDropdowns(root, handlers) {
    if (!root) return;
    root.querySelectorAll('.m4a-dd').forEach(dd => {
      const id = dd.getAttribute('data-m4a-dd');
      const btn = dd.querySelector('.m4a-dd-btn');
      if (!btn || btn.dataset.m4aBound) return;
      btn.dataset.m4aBound = '1';
      btn.addEventListener('click', ev => {
        ev.stopPropagation();
        const wasOpen = dd.classList.contains('is-open');
        document.querySelectorAll('.m4a-dd.is-open').forEach(x => x.classList.remove('is-open'));
        if (!wasOpen) dd.classList.add('is-open');
      });
      dd.querySelectorAll('.m4a-dd-item').forEach(item => {
        item.addEventListener('click', ev => {
          ev.stopPropagation();
          const val = item.getAttribute('data-m4a-val');
          dd.setAttribute('data-m4a-current', val);
          const lbl = dd.querySelector('.m4a-dd-label');
          if (lbl) lbl.textContent = item.textContent;
          dd.querySelectorAll('.m4a-dd-item').forEach(x => x.classList.remove('is-selected'));
          item.classList.add('is-selected');
          dd.classList.remove('is-open');
          if (handlers && typeof handlers[id] === 'function') handlers[id](val);
        });
      });
    });
  }
  function fallbackKebab(anchorBtn, items) {
    if (!kebabEl) {
      kebabEl = document.createElement('div');
      kebabEl.id = 'm4aKebabFloat';
      document.body.appendChild(kebabEl);
    }
    kebabEl.innerHTML = '';
    (items || []).forEach(it => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'm4a-kebab-item' + (it.danger ? ' is-danger' : '');
      b.disabled = !!it.disabled;
      b.innerHTML = `<span>${esc(it.label)}</span>${it.hint ? `<span style="font-size:11px;opacity:.65">${esc(it.hint)}</span>` : ''}`;
      b.addEventListener('click', () => {
        closeFallbackKebab();
        if (typeof it.onClick === 'function') it.onClick();
      });
      kebabEl.appendChild(b);
    });
    const rect = anchorBtn.getBoundingClientRect();
    kebabEl.classList.add('is-open');
    const top = Math.min(window.innerHeight - kebabEl.offsetHeight - 10, rect.bottom + 6);
    const left = Math.max(10, Math.min(window.innerWidth - kebabEl.offsetWidth - 10, rect.left));
    kebabEl.style.top = Math.max(10, top) + 'px';
    kebabEl.style.left = left + 'px';
  }
  function fallbackModal(opts) {
    const backdrop = document.createElement('div');
    backdrop.className = 'm4a-modal-backdrop';
    const sz = opts.size === 'sm' ? ' is-sm' : (opts.size === 'lg' ? ' is-lg' : '');
    backdrop.innerHTML = `
      <div class="m4a-modal-box${sz}">
        <div class="m4a-modal-head">
          <div style="font-weight:800;font-size:15px">${esc(opts.title || '')}</div>
          <button type="button" class="m4a-btn is-sm is-ghost" data-m4a-close>✕</button>
        </div>
        <div class="m4a-modal-body">
          <div class="m4a-modal-err" data-m4a-err></div>
          <div data-m4a-content>${opts.bodyHtml || ''}</div>
        </div>
        <div class="m4a-modal-foot" data-m4a-foot></div>
      </div>`;
    document.body.appendChild(backdrop);
    const errEl = backdrop.querySelector('[data-m4a-err]');
    const footEl = backdrop.querySelector('[data-m4a-foot]');
    const close = () => {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
    };
    const setError = msg => {
      errEl.textContent = msg || '';
      errEl.classList.toggle('is-show', !!msg);
    };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
    backdrop.querySelector('[data-m4a-close]').addEventListener('click', close);
    (opts.actions || []).forEach(a => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'm4a-btn' + (a.primary ? ' is-primary' : '') + (a.danger ? ' is-danger' : '');
      btn.textContent = a.label || 'إجراء';
      btn.addEventListener('click', () => {
        if (typeof a.onClick === 'function') a.onClick({ el: backdrop, root: backdrop, setError, close });
        else close();
      });
      footEl.appendChild(btn);
    });
    return { el: backdrop, root: backdrop, setError, close };
  }
  function fallbackConfirmDialog(opts) {
    return new Promise(resolve => {
      let settled = false;
      const done = v => { if (!settled) { settled = true; resolve(v); } };
      fallbackModal({
        title: (opts && opts.title) || 'تأكيد الإجراء',
        size: 'sm',
        bodyHtml: `<p style="margin:0;font-size:13.5px;line-height:1.7">${esc((opts && opts.message) || '')}</p>`,
        actions: [
          { label: (opts && opts.cancelLabel) || 'إلغاء', onClick: ({ close }) => { close(); done(false); } },
          { label: (opts && opts.confirmLabel) || 'تأكيد', primary: !(opts && opts.danger), danger: !!(opts && opts.danger), onClick: ({ close }) => { close(); done(true); } }
        ]
      });
    });
  }

  const ui = {
    dropdownHtml(id, options, value, placeholder) {
      const p3 = P3();
      if (p3 && p3.ui && typeof p3.ui.dropdownHtml === 'function') return p3.ui.dropdownHtml(id, options, value, placeholder);
      return fallbackDropdownHtml(id, options, value, placeholder);
    },
    bindDropdowns(root, handlers) {
      const p3 = P3();
      if (p3 && p3.ui && typeof p3.ui.bindDropdowns === 'function') p3.ui.bindDropdowns(root, handlers);
      fallbackBindDropdowns(root, handlers);
    },
    getDropdownValue(root, id) {
      if (!root) return '';
      const el = root.querySelector(`[data-m3a-dd="${id}"]`) || root.querySelector(`[data-m4a-dd="${id}"]`);
      if (!el) return '';
      return el.getAttribute('data-m3a-current') || el.getAttribute('data-m4a-current') || '';
    },
    modal(opts) {
      const p3 = P3();
      if (p3 && p3.ui && typeof p3.ui.modal === 'function') return p3.ui.modal(opts);
      return fallbackModal(opts);
    },
    confirmDialog(opts) {
      const p3 = P3();
      if (p3 && p3.ui && typeof p3.ui.confirmDialog === 'function') return p3.ui.confirmDialog(opts);
      return fallbackConfirmDialog(opts);
    },
    kebab(anchorBtn, items) {
      const p3 = P3();
      if (p3 && p3.ui && typeof p3.ui.kebab === 'function') return p3.ui.kebab(anchorBtn, items);
      return fallbackKebab(anchorBtn, items);
    },
    closeKebab() {
      const p3 = P3();
      if (p3 && p3.ui && typeof p3.ui.closeKebab === 'function') p3.ui.closeKebab();
      closeFallbackKebab();
    },
    printHtml(title, innerHtml) {
      let mount = document.getElementById('m4aPrintMount');
      if (!mount) {
        mount = document.createElement('div');
        mount.id = 'm4aPrintMount';
        mount.style.display = 'none';
        document.body.appendChild(mount);
      }
      mount.innerHTML = innerHtml;
      document.body.classList.add('m4a-printing');
      const cleanup = () => {
        document.body.classList.remove('m4a-printing');
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      try { window.print(); } catch (e) { cleanup(); }
      setTimeout(cleanup, 1200);
    }
  };

  /* Register global click/scroll listeners ONCE at boot */
  if (!global.__MRASIM_P4_BOOT_LISTENERS__) {
    global.__MRASIM_P4_BOOT_LISTENERS__ = true;
    document.addEventListener('click', e => {
      if (!e.target.closest('.m4a-dd')) {
        document.querySelectorAll('.m4a-dd.is-open').forEach(x => x.classList.remove('is-open'));
      }
      if (!e.target.closest('#m4aKebabFloat') && !e.target.closest('[data-m4-kebab]')) {
        closeFallbackKebab();
      }
    });
    window.addEventListener('scroll', () => { closeFallbackKebab(); }, true);
  }

  /* =========================================================================
   * 5. CONSTANTS & YEMENI OPERATIONS UTILITIES
   * ========================================================================= */
  const CURRENCIES = ['YER', 'SAR', 'USD'];

  const WO_STATES = {
    DRAFT: { label: 'مسودة', cls: 'is-muted' },
    ISSUED: { label: 'صادر للمورد', cls: 'is-info' },
    ASSIGNED: { label: 'مكلّف', cls: 'is-info' },
    ACCEPTED: { label: 'مقبول من المورد', cls: 'is-info' },
    DECLINED: { label: 'مرفوض من المورد', cls: 'is-danger' },
    IN_PROGRESS: { label: 'قيد التنفيذ', cls: 'is-warn' },
    SUBMITTED: { label: 'بانتظار الاستلام', cls: 'is-purple' },
    PART_ACCEPTED: { label: 'مقبول جزئياً', cls: 'is-warn' },
    DELIVERED: { label: 'مُسلّم بالكامل', cls: 'is-ok' },
    RETURNED: { label: 'مُعاد للتصحيح', cls: 'is-danger' },
    CLOSED: { label: 'مغلق', cls: 'is-ok' },
    CANCELLED: { label: 'ملغي', cls: 'is-muted' }
  };

  const TASK_STATES = {
    TODO: { label: 'جديدة', cls: 'is-muted' },
    IN_PROGRESS: { label: 'قيد التنفيذ', cls: 'is-info' },
    BLOCKED: { label: 'معلّقة / عائق', cls: 'is-danger' },
    DONE: { label: 'مكتملة', cls: 'is-ok' },
    CANCELLED: { label: 'ملغاة', cls: 'is-muted' }
  };

  const DEPARTMENTS = [
    { id: 'HOSPITALITY', label: 'ضيافة وبوفيه' },
    { id: 'SOUND_LIGHT', label: 'صوتيات وإضاءة' },
    { id: 'HVAC_POWER', label: 'تكييف وكهرباء ومولدات' },
    { id: 'SECURITY', label: 'أمن ومواقف واستقبال' },
    { id: 'CLEANING', label: 'نظافة وتعقيم' },
    { id: 'KOSHA_DECOR', label: 'تجهيز كوشة وزهور' }
  ];

  const SUPPLIER_CATEGORIES = [
    { id: 'CATERING', label: 'ضيافة وبوفيه' },
    { id: 'AUDIO_VISUAL', label: 'صوتيات وإضاءة وشاشات' },
    { id: 'FLOWERS_KOSHA', label: 'زهور وكوشات وديكور' },
    { id: 'SECURITY_VALET', label: 'أمن وحراسة وتنظيم مواقف' },
    { id: 'PHOTO_VIDEO', label: 'تصوير وإخراج فني' }
  ];

  const CHANNELS = [
    { id: 'KURAIMI', label: 'بنك الكريمي للتمويل الأصغر', kind: 'BANK' },
    { id: 'YKB', label: 'بنك اليمن والكويت', kind: 'BANK' },
    { id: 'JEEB', label: 'محفظة جيب', kind: 'WALLET' },
    { id: 'FLOUSK', label: 'محفظة فلوسك', kind: 'WALLET' },
    { id: 'CASH', label: 'نقدي (خزينة الفرع)', kind: 'CASH' }
  ];

  function getChannelLabel(id) {
    const c = CHANNELS.find(x => x.id === id);
    return c ? c.label : (id || '—');
  }
  function getDepartmentLabel(id) {
    const d = DEPARTMENTS.find(x => x.id === id);
    return d ? d.label : (id || '—');
  }
  function getCategoryLabel(id) {
    const c = SUPPLIER_CATEGORIES.find(x => x.id === id);
    return c ? c.label : (id || '—');
  }

  function validateYemenPhone(raw) {
    const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
    if (!cleaned) return { valid: false, e164: null, kind: null, error: 'أدخل رقم هاتف يمني صحيح (+967).' };
    let norm = cleaned;
    if (norm.startsWith('00967')) norm = '+967' + norm.slice(5);
    else if (norm.startsWith('967')) norm = '+' + norm;
    else if (norm.startsWith('0') && norm.length >= 9 && norm.length <= 10) norm = '+967' + norm.slice(1);
    else if (/^7[01378]\d{7}$/.test(norm)) norm = '+967' + norm;

    if (/^\+9677[01378]\d{7}$/.test(norm)) return { valid: true, e164: norm, kind: 'MOBILE' };
    if (/^\+967[1-7]\d{6,7}$/.test(norm)) return { valid: true, e164: norm, kind: 'LANDLINE' };
    return { valid: false, e164: null, kind: null, error: 'صيغة رقم الهاتف اليمني غير صالحة (مثال: +967771234567).' };
  }

  function maskPayoutChannel(channelId, rawValue) {
    if (channelId === 'CASH') return 'صرف نقدي عبر خزينة الفرع المعتمدة';
    const clean = String(rawValue || '').replace(/\s+/g, '');
    if (!clean) return '•••• ••••';
    const tail = clean.length >= 4 ? clean.slice(-4) : clean.slice(-2);
    const ch = CHANNELS.find(x => x.id === channelId);
    if (ch && ch.kind === 'WALLET') return '••••••' + tail;
    return '•••• •••• ' + tail;
  }

  function hashRef(raw) {
    const p3 = P3();
    if (p3 && typeof p3.computeSealHash === 'function') return p3.computeSealHash(String(raw || ''));
    const s = String(raw || '');
    let h1 = 0x811c9dc5, h2 = 0xdeadbeef;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 2654435761) >>> 0;
    }
    const hex = (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).repeat(4);
    return 'SHA256-' + hex.slice(0, 32).toUpperCase();
  }

  function getSlaStatus(dueAtIso, opts) {
    if (!dueAtIso) return { status: 'ON_TRACK', deltaMs: 0, label: 'بدون موعد محدد', badgeCls: 'is-muted' };
    const dueMs = new Date(dueAtIso).getTime();
    if (isNaN(dueMs)) return { status: 'ON_TRACK', deltaMs: 0, label: '—', badgeCls: 'is-muted' };
    const deltaMs = dueMs - Date.now();
    const absMin = Math.floor(Math.abs(deltaMs) / 60000);
    const hrs = Math.floor(absMin / 60);
    const mins = absMin % 60;
    const dur = hrs > 0 ? `${hrs} س ${mins} د` : `${mins} د`;
    const dueSoonMs = ((opts && opts.dueSoonHours) || 4) * 3600000;
    if (deltaMs < 0) return { status: 'OVERDUE', deltaMs, label: `متأخر ${dur}`, badgeCls: 'is-danger' };
    if (deltaMs <= dueSoonMs) return { status: 'DUE_SOON', deltaMs, label: `متبقي ${dur}`, badgeCls: 'is-warn' };
    return { status: 'ON_TRACK', deltaMs, label: `متبقي ${dur}`, badgeCls: 'is-ok' };
  }

  function scoreSupplierSla(supplierId) {
    const wos = API.db.get('work_orders').filter(w =>
      w && w.work_kind === 'SUPPLIER_ORDER' && w.supplier_id === supplierId && !['DRAFT', 'CANCELLED'].includes(w.state)
    );
    const bens = API.db.get('beneficiaries').filter(b => b && b.owner_kind === 'SUPPLIER' && b.owner_id === supplierId && b.state === 'ACTIVE');
    const hasVerifiedBen = bens.length > 0;
    if (!wos.length) {
      return { score: null, grade: 'NEW', completedCount: 0, onTimePct: 0, qualityPct: 0, declineRatePct: 0, hasVerifiedBeneficiary: hasVerifiedBen };
    }
    const declined = wos.filter(w => w.state === 'DECLINED').length;
    const completed = wos.filter(w => ['DELIVERED', 'CLOSED', 'PART_ACCEPTED'].includes(w.state));
    const onTime = completed.filter(w => !w.due_at || !w.delivered_at || new Date(w.delivered_at) <= new Date(w.due_at)).length;
    const onTimePct = completed.length ? Math.round((onTime / completed.length) * 100) : 90;

    const allLines = API.db.get('work_order_lines').filter(l => wos.some(w => w.id === l.work_order_id));
    const ordSum = allLines.reduce((a, l) => a + Number(l.quantity_ordered || 0), 0);
    const accSum = allLines.reduce((a, l) => a + Number(l.accepted_quantity || 0), 0);
    const qualityPct = ordSum > 0 ? Math.min(100, Math.round((accSum / ordSum) * 100)) : 95;
    const declineRatePct = Math.round((declined / wos.length) * 100);

    const score = Math.min(100, Math.round(
      (onTimePct * 0.40) + (qualityPct * 0.35) + ((100 - declineRatePct) * 0.15) + (hasVerifiedBen ? 10 : 0)
    ));
    const grade = score >= 90 ? 'A' : (score >= 78 ? 'B' : (score >= 65 ? 'C' : 'D'));
    return { score, grade, completedCount: completed.length, onTimePct, qualityPct, declineRatePct, hasVerifiedBeneficiary: hasVerifiedBen };
  }

  /* =========================================================================
   * 6. EVENT BUS & CROSS-SCREEN DEEP-LINKING
   * ========================================================================= */
  const busListeners = {};
  let pendingNav = null;

  const bus = {
    on(eventName, fn) {
      if (!busListeners[eventName]) busListeners[eventName] = [];
      busListeners[eventName].push(fn);
      return () => {
        busListeners[eventName] = (busListeners[eventName] || []).filter(x => x !== fn);
      };
    },
    emit(eventName, detail) {
      (busListeners[eventName] || []).forEach(fn => { try { fn(detail); } catch (e) {} });
    }
  };

  const OPS_PAGES = new Set(['events-schedule', 'internal-tasks', 'work-orders', 'readiness-handover', 'event-closure', 'suppliers', 'beneficiaries']);
  const nav = {
    openScreen(screenId, filterState) {
      pendingNav = { screenId, filterState: Object.assign({}, filterState || {}), ts: Date.now() };
      const wsId = OPS_PAGES.has(screenId) ? 'operations' : 'daily-bookings';
      API.setState({ workspaceId: wsId, pageId: screenId });
      bus.emit('ops:nav', pendingNav);
    },
    consumeNavFilter(screenId) {
      if (pendingNav && pendingNav.screenId === screenId) {
        const f = pendingNav.filterState;
        pendingNav = null;
        return f;
      }
      return null;
    },
    peekNavFilter(screenId) {
      return (pendingNav && pendingNav.screenId === screenId) ? pendingNav.filterState : null;
    }
  };

  /* =========================================================================
   * 7. CORE OPERATIONS ENGINE (Build 46 Exact Rules + 403/409/422 Guards)
   * ========================================================================= */
  function workRecalculate(woId, opts) {
    const o = Object.assign({ persist: true, autoTransition: true }, opts || {});
    const wos = API.db.get('work_orders').slice();
    const idx = wos.findIndex(w => w && w.id === woId);
    if (idx === -1) return { ok: false, code: 404, error: 'أمر العمل غير موجود.' };

    const wo = Object.assign({}, wos[idx]);
    const allLines = API.db.get('work_order_lines').slice();
    const lines = allLines.filter(l => l && l.work_order_id === woId);

    if (lines.length > MAX_WO_LINES) {
      return { ok: false, code: 422, error: 'أدخل من بند واحد إلى 120 بند عمل.' };
    }

    let orderedTotal = 0, submittedTotal = 0, acceptedTotal = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const qOrd = Number(l.quantity_ordered != null ? l.quantity_ordered : (l.qty || 1));
      const qSub = Number(l.submitted_quantity || 0);
      const qAcc = Number(l.accepted_quantity || 0);
      const unitCost = Number(l.agreed_unit_cost != null ? l.agreed_unit_cost : (l.unit_price || 0));

      if (qOrd < 0 || unitCost < 0 || qSub < 0 || qAcc < 0 || qAcc > qSub || qSub > qOrd) {
        return { ok: false, code: 422, error: 'خلل في كميات البند: يجب أن يتحقق 0 ≤ المقبول ≤ المسلّم ≤ المطلوب.' };
      }
      l.quantity_ordered = qOrd;
      l.submitted_quantity = qSub;
      l.accepted_quantity = qAcc;
      l.agreed_unit_cost = unitCost;
      l.line_total = round2(qOrd * unitCost);
      l.submitted_total = round2(qSub * unitCost);
      l.accepted_total = round2(qAcc * unitCost);
      orderedTotal = round2(orderedTotal + l.line_total);
      submittedTotal = round2(submittedTotal + l.submitted_total);
      acceptedTotal = round2(acceptedTotal + l.accepted_total);
    }

    const advLimit = Number(wo.advance_limit || 0);
    if (advLimit < 0) return { ok: false, code: 422, error: 'حد المقدّم يجب أن يكون صفراً أو أكبر.' };
    if (wo.work_kind === 'SUPPLIER_ORDER' && orderedTotal > 0 && advLimit > orderedTotal) {
      return { ok: false, code: 422, error: 'حد المقدّم يتجاوز القيمة المتفق عليها للأمر.' };
    }
    if (wo.work_kind === 'SUPPLIER_ORDER' && advLimit > 0 && !String(wo.advance_condition || '').trim()) {
      return { ok: false, code: 422, error: 'أدخل شرط صرف الدفعة المقدمة عند تحديد حد المقدّم.' };
    }

    const prevState = wo.state;
    wo.agreed_amount = orderedTotal;
    wo.total_amount = orderedTotal;
    wo.submitted_amount = submittedTotal;
    wo.accepted_amount = acceptedTotal;

    if (o.autoTransition && wo.work_kind === 'SUPPLIER_ORDER' && !['DRAFT', 'ISSUED', 'DECLINED', 'CANCELLED', 'CLOSED'].includes(wo.state)) {
      const hasLines = lines.length > 0;
      const allAcc = hasLines && lines.every(l => l.quantity_ordered > 0 && l.accepted_quantity === l.quantity_ordered);
      const anyAcc = hasLines && lines.some(l => l.accepted_quantity > 0);
      const anySub = hasLines && lines.some(l => l.submitted_quantity > 0);
      if (allAcc) wo.state = 'DELIVERED';
      else if (anyAcc) wo.state = 'PART_ACCEPTED';
      else if (anySub) wo.state = 'SUBMITTED';
    }

    wo.row_version = Number(wo.row_version || 1) + 1;
    wo.updated_at = nowIso();
    wos[idx] = wo;

    if (o.persist) {
      API.db.set('work_order_lines', allLines);
      API.db.set('work_orders', wos);
      logAudit('WO_RECALCULATED', wo.id, `إعادة احتساب أمر العمل ${wo.id} (${formatMoney(orderedTotal, wo.currency_code)})`, { from: prevState, to: wo.state });
      bus.emit('ops:wo-updated', { woId: wo.id, bookingId: wo.booking_id, state: wo.state });
    }
    return {
      ok: true,
      code: 200,
      wo,
      lines,
      totals: {
        line_count: lines.length,
        ordered_total: orderedTotal,
        submitted_total: submittedTotal,
        accepted_total: acceptedTotal,
        advance_limit: advLimit,
        currency_code: wo.currency_code || 'YER'
      },
      transition: prevState !== wo.state ? { from: prevState, to: wo.state } : null
    };
  }

  function checkLine(woId, lineId, result, note) {
    if (!['PASS', 'FAIL', 'NA'].includes(result)) {
      return { ok: false, code: 422, error: 'نتيجة الفحص غير صالحة (PASS / FAIL / NA).' };
    }
    if ((result === 'FAIL' || result === 'NA') && !String(note || '').trim()) {
      return { ok: false, code: 422, error: 'الملاحظة إلزامية عند تسجيل فشل (FAIL) أو غير منطبق (NA).' };
    }
    const lines = API.db.get('work_order_lines').slice();
    const idx = lines.findIndex(l => l && l.id === lineId && l.work_order_id === woId);
    if (idx === -1) return { ok: false, code: 404, error: 'بند الفحص غير موجود.' };

    const line = Object.assign({}, lines[idx]);
    line.check_result = result;
    line.note = String(note || '').trim();
    line.state = result === 'FAIL' ? 'RETURNED' : 'ACCEPTED';
    line.checked_at = nowIso();
    line.checked_by = currentActor().userId;
    lines[idx] = line;
    API.db.set('work_order_lines', lines);

    // Sync parent WO state for READINESS_CHECK / HANDOVER_CHECK
    const wos = API.db.get('work_orders').slice();
    const wIdx = wos.findIndex(w => w && w.id === woId);
    if (wIdx !== -1) {
      const siblingLines = lines.filter(l => l.work_order_id === woId && l.line_kind === 'CHECK_ITEM');
      const anyFail = siblingLines.some(l => l.check_result === 'FAIL' && l.state !== 'ACCEPTED');
      const allDone = siblingLines.length > 0 && siblingLines.every(l => l.state === 'ACCEPTED' || l.state === 'CLOSED');
      wos[wIdx] = Object.assign({}, wos[wIdx], {
        state: anyFail ? 'RETURNED' : (allDone ? 'CLOSED' : 'IN_PROGRESS'),
        row_version: Number(wos[wIdx].row_version || 1) + 1,
        updated_at: nowIso()
      });
      API.db.set('work_orders', wos);
    }

    logAudit('WO_CHECK_LINE', lineId, `تحديث بند الفحص ${line.description || lineId} إلى ${result}`);
    bus.emit('ops:wo-updated', { woId, state: wIdx !== -1 ? wos[wIdx].state : '' });
    return { ok: true, code: 200, line };
  }

  function evaluateBookingGates(bookingId, stage) {
    const b = getBooking(bookingId);
    const stg = stage === 'START' ? 'START' : 'CLOSE';
    if (!b) {
      return { canProceed: false, stage: stg, bookingId, bookingState: null, blockers: [{ gateId: 'G-00', code: 'NOT_FOUND', message: 'الحجز غير موجود.', refIds: [] }], warnings: [], gates: [], summary: 'الحجز غير موجود.' };
    }

    const wos = API.db.get('work_orders').filter(w => w && w.booking_id === bookingId);
    const lines = API.db.get('work_order_lines');
    const tasks = API.db.get('internal_tasks').filter(t => t && t.booking_id === bookingId);
    const approvals = API.db.get('approvals').filter(a => a && a.state === 'PENDING');
    const complaints = API.db.get('complaints').filter(c => c && c.booking_id === bookingId);

    const gates = [];
    const blockers = [];
    const warnings = [];

    // G-01: READINESS_CHECK (for START) or HANDOVER_CHECK (for CLOSE)
    if (stg === 'START') {
      const rWos = wos.filter(w => w.work_kind === 'READINESS_CHECK' && w.state !== 'CANCELLED');
      const rLines = lines.filter(l => rWos.some(w => w.id === l.work_order_id) && l.line_kind === 'CHECK_ITEM' && l.is_required !== false);
      const incomplete = rLines.filter(l => !(
        (l.state === 'ACCEPTED' || l.state === 'CLOSED') && (l.check_result === 'PASS' || l.check_result === 'NA')
      ));
      const hasException = API.db.get('approvals').some(a =>
        a.decision_kind === 'CHECK_EXCEPTION' && a.state === 'APPROVED' && (a.entity_ref === bookingId || a.target_id === bookingId) && a.scope === 'START'
      );
      const passed = (rWos.length > 0 && incomplete.length === 0) || hasException;
      const g1 = {
        id: 'G-01',
        label: 'فحص الجاهزية قبل البدء (READINESS_CHECK)',
        status: passed ? 'PASS' : 'BLOCK',
        required: true,
        detail: passed
          ? (hasException ? 'مُجاز باستثناء معتمد' : `مكتمل (${rLines.length}/${rLines.length} بنود إلزامية)`)
          : (rWos.length === 0 ? 'لا يوجد محضر فحص جاهزية لهذا الحجز.' : `توجد ${incomplete.length} بنود جاهزية غير مكتملة أو راسبة.`),
        refIds: rWos.map(w => w.id)
      };
      gates.push(g1);
      if (!passed) blockers.push({ gateId: 'G-01', code: 'READINESS_INCOMPLETE', message: 'أكمل فحص الجاهزية المطلوب قبل بدء المناسبة.', refIds: g1.refIds });
    } else {
      const hWos = wos.filter(w => w.work_kind === 'HANDOVER_CHECK' && w.state !== 'CANCELLED');
      const hLines = lines.filter(l => hWos.some(w => w.id === l.work_order_id) && l.line_kind === 'CHECK_ITEM' && l.is_required !== false);
      const incomplete = hLines.filter(l => !(
        (l.state === 'ACCEPTED' || l.state === 'CLOSED') && (l.check_result === 'PASS' || l.check_result === 'NA')
      ));
      const hasException = API.db.get('approvals').some(a =>
        a.decision_kind === 'CHECK_EXCEPTION' && a.state === 'APPROVED' && (a.entity_ref === bookingId || a.target_id === bookingId) && a.scope === 'CLOSE'
      );
      const passed = (hWos.length > 0 && incomplete.length === 0) || hasException;
      const g1 = {
        id: 'G-01',
        label: 'فحص التسليم والاستلام بعد الحفل (HANDOVER_CHECK)',
        status: passed ? 'PASS' : 'BLOCK',
        required: true,
        detail: passed
          ? (hasException ? 'مُجاز باستثناء إقفال معتمد' : `مكتمل (${hLines.length}/${hLines.length} بنود تسليم)`)
          : (hWos.length === 0 ? 'لم يُنشأ محضر فحص التسليم بعد.' : `توجد ${incomplete.length} بنود تسليم غير مكتملة أو راسبة.`),
        refIds: hWos.map(w => w.id)
      };
      gates.push(g1);
      if (!passed) blockers.push({ gateId: 'G-01', code: 'HANDOVER_INCOMPLETE', message: 'أكمل فحص التسليم المطلوب أو سجّل اعتماد استثناء.', refIds: g1.refIds });
    }

    // G-02: SUPPLIER_ORDER completion
    const supWos = wos.filter(w => w.work_kind === 'SUPPLIER_ORDER' && !['CANCELLED', 'DECLINED'].includes(w.state));
    const openSup = supWos.filter(w => !['DELIVERED', 'CLOSED'].includes(w.state));
    if (stg === 'START') {
      const g2 = {
        id: 'G-02',
        label: 'أوامر العمل للموردين (SUPPLIER_ORDER)',
        status: openSup.length ? 'WARN' : 'PASS',
        required: false,
        detail: supWos.length ? `${supWos.length - openSup.length}/${supWos.length} منجزة (${openSup.length} قيد المتابعة)` : 'لا توجد أوامر موردين مرتبطة',
        refIds: openSup.map(w => w.id)
      };
      gates.push(g2);
      if (openSup.length) warnings.push({ gateId: 'G-02', code: 'SUPPLIER_OPEN', message: `توجد ${openSup.length} أوامر موردين قيد التنفيذ.`, refIds: g2.refIds });
    } else {
      const passed = openSup.length === 0;
      const g2 = {
        id: 'G-02',
        label: 'إغلاق أو استلام أوامر الموردين (SUPPLIER_ORDER)',
        status: passed ? 'PASS' : 'BLOCK',
        required: true,
        detail: passed ? `جميع أوامر الموردين مستلمة/مغلقة (${supWos.length})` : `توجد ${openSup.length} أوامر موردين مفتوحة (${openSup.map(w => w.id).join('، ')}).`,
        refIds: openSup.map(w => w.id)
      };
      gates.push(g2);
      if (!passed) blockers.push({ gateId: 'G-02', code: 'SUPPLIER_ORDER_OPEN', message: 'أكمل أعمال الموردين أو أغلق أوامرهم قبل إقفال المناسبة.', refIds: g2.refIds });
    }

    // G-03: INTERNAL_TASK required_for_closure
    const reqTasks = tasks.filter(t => t.required_for_closure !== false);
    const openTasks = reqTasks.filter(t => !['DONE', 'CANCELLED'].includes(t.state));
    if (stg === 'START') {
      const g3 = {
        id: 'G-03',
        label: 'المهام الداخلية للفريق (INTERNAL_TASK)',
        status: openTasks.length ? 'WARN' : 'PASS',
        required: false,
        detail: openTasks.length ? `${openTasks.length} مهام داخلية قيد الإنجاز` : 'جميع المهام الداخلية منجزة',
        refIds: openTasks.map(t => t.id)
      };
      gates.push(g3);
      if (openTasks.length) warnings.push({ gateId: 'G-03', code: 'TASKS_OPEN', message: `توجد ${openTasks.length} مهام داخلية مفتوحة.`, refIds: g3.refIds });
    } else {
      const passed = openTasks.length === 0;
      const g3 = {
        id: 'G-03',
        label: 'إتمام المهام الداخلية الإلزامية للإقفال',
        status: passed ? 'PASS' : 'BLOCK',
        required: true,
        detail: passed ? `جميع المهام الإلزامية مكتملة (${reqTasks.length})` : `توجد ${openTasks.length} مهام داخلية إلزامية غير مكتملة.`,
        refIds: openTasks.map(t => t.id)
      };
      gates.push(g3);
      if (!passed) blockers.push({ gateId: 'G-03', code: 'INTERNAL_TASKS_OPEN', message: 'أغلق المهام الداخلية الإلزامية قبل إقفال المناسبة.', refIds: g3.refIds });
    }

    // G-04: Pending Approvals (DELIVERY_ACCEPT / CHECK_EXCEPTION) linked to this booking
    const woIds = new Set(wos.map(w => w.id));
    const pendingOpsAppr = approvals.filter(a =>
      ['DELIVERY_ACCEPT', 'CHECK_EXCEPTION'].includes(a.decision_kind) &&
      (a.booking_id === bookingId || a.entity_ref === bookingId || woIds.has(a.entity_ref) || woIds.has(a.target_id))
    );
    const g4Pass = pendingOpsAppr.length === 0;
    const g4 = {
      id: 'G-04',
      label: 'الاعتمادات المعلّقة (استلام توريد / استثناء فحص)',
      status: g4Pass ? 'PASS' : (stg === 'CLOSE' ? 'BLOCK' : 'WARN'),
      required: stg === 'CLOSE',
      detail: g4Pass ? 'لا توجد اعتمادات تشغيلية معلّقة' : `يوجد ${pendingOpsAppr.length} طلب اعتماد معلّق (${pendingOpsAppr.map(a => a.id).join('، ')}).`,
      refIds: pendingOpsAppr.map(a => a.id)
    };
    gates.push(g4);
    if (!g4Pass && stg === 'CLOSE') {
      blockers.push({ gateId: 'G-04', code: 'PENDING_APPROVALS', message: 'بتّ في طلبات الاعتماد والاستثناء المعلّقة قبل الإقفال.', refIds: g4.refIds });
    }

    // G-05: Open CRITICAL COMPLAINT (in work_orders OR complaints table)
    const openCritWos = wos.filter(w => w.work_kind === 'COMPLAINT' && w.severity === 'CRITICAL' && !['CLOSED', 'CANCELLED', 'RESOLVED'].includes(w.state));
    const openCritCmp = complaints.filter(c => c.severity === 'CRITICAL' && !['CLOSED', 'RESOLVED', 'CANCELLED'].includes(c.state));
    const critRefs = openCritWos.map(w => w.id).concat(openCritCmp.map(c => c.id));
    const g5Pass = critRefs.length === 0;
    const g5 = {
      id: 'G-05',
      label: 'خلو المناسبة من الشكاوى الحرجة المفتوحة (CRITICAL)',
      status: g5Pass ? 'PASS' : 'BLOCK',
      required: true,
      detail: g5Pass ? 'لا توجد شكاوى حرجة مفتوحة' : `توجد شكاوى حرجة غير مغلقة (${critRefs.join('، ')}).`,
      refIds: critRefs
    };
    gates.push(g5);
    if (!g5Pass) {
      blockers.push({ gateId: 'G-05', code: 'CRITICAL_COMPLAINT_OPEN', message: 'توجد شكوى حرجة مفتوحة تمنع الانتقال التشغيلي.', refIds: critRefs });
    }

    const canProceed = blockers.length === 0;
    const summary = canProceed
      ? (stg === 'START' ? 'جميع بوابات بدء التشغيل مكتملة وجاهزة.' : 'جميع بوابات الإقفال الخمس مكتملة (5/5).')
      : `توجد ${blockers.length} عوائق تمنع ${stg === 'START' ? 'بدء التشغيل' : 'إقفال المناسبة'}.`;

    return { canProceed, stage: stg, bookingId, bookingState: b.state, blockers, warnings, gates, summary };
  }

  function transitionBookingOps(bookingId, action, opts) {
    const o = opts || {};
    const bookings = API.db.get('bookings').slice();
    const idx = bookings.findIndex(b => b && b.id === bookingId);
    if (idx === -1) return { ok: false, code: 404, error: 'الحجز غير موجود.' };

    const b = Object.assign({}, bookings[idx]);
    if (o.expectedRowVersion != null && Number(b.row_version || 1) !== Number(o.expectedRowVersion)) {
      return { ok: false, code: 409, error: 'تعارض 409: تغيّرت نسخة السجل. حدّث الصفحة ثم أعد المحاولة.' };
    }

    if (action === 'booking.start') {
      if (!API.can('operations') && !API.can('inspect')) {
        return { ok: false, code: 403, error: 'خطأ 403: لا تملك صلاحية بدء تشغيل المناسبة.' };
      }
      if (b.state !== 'CONFIRMED') {
        return { ok: false, code: 409, error: 'تعارض 409: لا يمكن بدء التشغيل إلا من حالة مؤكد (CONFIRMED).' };
      }
      const gateReport = evaluateBookingGates(bookingId, 'START');
      if (!gateReport.canProceed) {
        return { ok: false, code: 409, error: gateReport.blockers[0].message, gateReport };
      }
      b.state = 'IN_PROGRESS';
      b.started_at = nowIso();
      b.row_version = Number(b.row_version || 1) + 1;
      bookings[idx] = b;
      API.db.set('bookings', bookings);
      logAudit('BOOKING_STARTED', b.booking_no, `بدء تشغيل المناسبة ${b.booking_no} (${b.event_title})`);
      pushNotification({ category: 'OPS', title: `بدء تشغيل ${b.booking_no}`, body: `تم تحويل ${b.event_title} إلى قيد التشغيل بعد اجتياز الجاهزية.`, linkPageId: 'events-schedule', refId: b.id, unitId: b.unit_id });
      bus.emit('ops:booking-transitioned', { bookingId: b.id, action, from: 'CONFIRMED', to: 'IN_PROGRESS' });
      return { ok: true, code: 200, booking: b, gateReport };
    }

    if (action === 'booking.close') {
      if (!API.can('operations')) {
        return { ok: false, code: 403, error: 'خطأ 403: لا تملك صلاحية إقفال المناسبة.' };
      }
      if (b.state !== 'IN_PROGRESS') {
        return { ok: false, code: 409, error: 'تعارض 409: لا يمكن إقفال المناسبة إلا من حالة قيد التشغيل (IN_PROGRESS).' };
      }
      const gateReport = evaluateBookingGates(bookingId, 'CLOSE');
      if (!gateReport.canProceed) {
        return { ok: false, code: 409, error: 'أكمل أعمال المناسبة وفحص التسليم أو سجّل اعتماد استثناء.', gateReport };
      }

      // Compute currency-isolated financial settlement & revenue recognition handoff
      const bCurr = b.currency_code || b.currency || 'YER';
      const wos = API.db.get('work_orders').filter(w => w && w.booking_id === bookingId);
      const woIds = new Set(wos.map(w => w.id));
      const dmgLines = API.db.get('work_order_lines').filter(l => l && woIds.has(l.work_order_id) && l.line_kind === 'DAMAGE');
      const damageByCurrency = groupByCurrency(dmgLines, l => Number(l.line_total || (Number(l.quantity_ordered || 1) * Number(l.agreed_unit_cost || 0))), l => {
        const w = wos.find(x => x.id === l.work_order_id);
        return l.currency_code || (w && w.currency_code) || bCurr;
      });
      const totalsByCurrency = {};
      totalsByCurrency[bCurr] = {
        revenue_amount: round2(Number(b.total_amount || 0)),
        deposit_applied: round2(Number(b.deposit_paid || 0)),
        damage_deduction: round2(damageByCurrency[bCurr] || 0)
      };
      Object.keys(damageByCurrency).forEach(c => {
        if (!totalsByCurrency[c]) {
          totalsByCurrency[c] = { revenue_amount: 0, deposit_applied: 0, damage_deduction: round2(damageByCurrency[c]) };
        }
      });

      const handoffEvent = {
        event_id: uid('REV'),
        event_type: 'finance.revenue_recognition.handoff',
        idempotency_key: 'REVREC-' + b.id + '-' + bCurr,
        booking_id: b.id,
        booking_no: b.booking_no,
        unit_id: b.unit_id,
        entry_template: 'PREPAID_REVENUE -> REVENUE',
        debit_account: 'PREPAID_REVENUE',
        credit_account: 'REVENUE',
        totalsByCurrency,
        emitted_at: nowIso(),
        actor_role: currentActor().roleId
      };

      b.state = 'CLOSED';
      b.closed_at = nowIso();
      b.closure_notes = String(o.notes || '').trim();
      b.row_version = Number(b.row_version || 1) + 1;
      bookings[idx] = b;
      API.db.set('bookings', bookings);

      // Persist formal Closure Certificate in documents (idempotent by booking_id)
      const docs = API.db.get('documents').slice();
      const certId = 'DOC-CLS-' + b.id;
      if (!docs.some(d => d && d.id === certId)) {
        const gatesSnap = {};
        gateReport.gates.forEach(g => { gatesSnap[g.id] = g.status; });
        docs.unshift({
          id: certId,
          doc_kind: 'CLOSURE_CERTIFICATE',
          doc_no: 'CC-' + b.booking_no,
          unit_id: b.unit_id,
          booking_id: b.id,
          booking_no: b.booking_no,
          customer_id: b.customer_id,
          currency_code: bCurr,
          total_amount: Number(b.total_amount || 0),
          gates_snapshot: gatesSnap,
          phase5_handoff: handoffEvent,
          notes: b.closure_notes,
          state: 'ISSUED',
          issued_by: currentActor().userId,
          issued_at: nowIso(),
          row_version: 1
        });
        API.db.set('documents', docs);
      }

      logAudit('finance.revenue_recognition.handoff', b.booking_no, `إقفال ${b.booking_no} وإصدار تسليم الاعتراف بالإيراد للمرحلة الخامسة`, handoffEvent);
      try { global.dispatchEvent(new CustomEvent('mrasim:finance-handoff', { detail: handoffEvent })); } catch (e) {}
      bus.emit('finance.revenue_recognition.handoff', handoffEvent);
      bus.emit('ops:booking-transitioned', { bookingId: b.id, action, from: 'IN_PROGRESS', to: 'CLOSED' });
      pushNotification({ category: 'FINANCE', title: `شهادة إقفال ${b.booking_no}`, body: `تم إقفال ${b.event_title} وترحيل تسليم الإيراد للمالية.`, linkPageId: 'event-closure', refId: b.id, unitId: b.unit_id });
      return { ok: true, code: 200, booking: b, gateReport, handoffEvent };
    }

    return { ok: false, code: 422, error: 'إجراء انتقال تشغيلي غير مدعوم.' };
  }

  /* =========================================================================
   * 8. FOUR-EYES APPROVAL ENGINE (DELIVERY_ACCEPT / CHECK_EXCEPTION / BENEFICIARY_CHANGE)
   * ========================================================================= */
  function requestApproval(kind, target, payload) {
    if (!['DELIVERY_ACCEPT', 'CHECK_EXCEPTION', 'BENEFICIARY_CHANGE'].includes(kind)) {
      return { ok: false, code: 422, error: 'نوع الاعتماد غير مدعوم.' };
    }
    const p = Object.assign({}, payload || {});
    if (kind === 'CHECK_EXCEPTION' && (p.check_result === 'PARTIAL' || p.decision === 'PARTIAL')) {
      return { ok: false, code: 422, error: 'اختر اعتماد الاستثناء أو رفضه أو إعادته.' };
    }

    const actor = currentActor();
    const sanitized = Object.assign({}, p);
    if (kind === 'BENEFICIARY_CHANGE') {
      const ch = p.channel_id || 'KURAIMI';
      const rawAcc = String(p.raw_account || '');
      sanitized.account_mask = maskPayoutChannel(ch, rawAcc);
      sanitized.account_hash = hashRef(ch + '|' + rawAcc + '|' + (p.holder_name || ''));
      delete sanitized.raw_account; // NEVER store raw account digits
    }

    const approvals = API.db.get('approvals').slice();
    const rec = {
      id: uid('AP4'),
      unit_id: (target && target.unit_id) || actor.branchId || 'BR-SAN',
      decision_kind: kind,
      entity_type: (target && target.entity_type) || 'WORK_ORDER',
      entity_ref: (target && target.entity_ref) || (target && target.entity_id) || '',
      target_id: (target && target.entity_id) || '',
      booking_id: (target && target.booking_id) || p.booking_id || null,
      scope: p.scope || null,
      title: p.title || kind,
      amount: round2(Number(p.amount || 0)),
      currency_code: p.currency_code || 'YER',
      maker_user_id: actor.userId,
      maker_role: actor.roleId,
      maker_name: actor.userName,
      reviewer_role: kind === 'BENEFICIARY_CHANGE' ? 'FINANCE' : 'REVIEWER',
      separate_maker: true,
      state: 'PENDING',
      note: String(p.note || '').trim(),
      payload: sanitized,
      subject_digest: hashRef(kind + '|' + ((target && target.entity_id) || '') + '|' + JSON.stringify(sanitized)),
      row_version: 1,
      created_at: nowIso()
    };

    approvals.unshift(rec);
    API.db.set('approvals', approvals);
    logAudit('APPROVAL_REQUESTED', rec.id, `طلب اعتماد ${kind}: ${rec.title}`);
    pushNotification({ category: 'APPROVAL', title: `طلب اعتماد جديد (${rec.id})`, body: rec.title, linkPageId: kind === 'BENEFICIARY_CHANGE' ? 'beneficiaries' : 'approvals', refId: rec.id, unitId: rec.unit_id });
    bus.emit('ops:approval-requested', rec);
    return { ok: true, code: 200, approval: rec };
  }

  function decideApproval(approvalId, decision, opts) {
    const o = opts || {};
    const approvals = API.db.get('approvals').slice();
    const idx = approvals.findIndex(a => a && a.id === approvalId);
    if (idx === -1) return { ok: false, code: 404, error: 'طلب الاعتماد غير موجود.' };

    const rec = Object.assign({}, approvals[idx]);
    if (rec.state !== 'PENDING') {
      return { ok: false, code: 409, error: 'تم البت في هذا الطلب مسبقاً.' };
    }
    if (o.expectedRowVersion != null && Number(rec.row_version || 1) !== Number(o.expectedRowVersion)) {
      return { ok: false, code: 409, error: rec.decision_kind === 'BENEFICIARY_CHANGE' ? 'تغيرت بيانات طلب المستفيد.' : 'تعارض 409: تغيّرت نسخة طلب الاعتماد.' };
    }

    // Strict CHECK_EXCEPTION decision validation (reject PARTIAL with 422)
    if (rec.decision_kind === 'CHECK_EXCEPTION' && !['APPROVED', 'REJECTED', 'RETURNED'].includes(decision)) {
      return { ok: false, code: 422, error: 'اختر اعتماد الاستثناء أو رفضه أو إعادته.' };
    }
    if (!['APPROVED', 'PARTIAL', 'REJECTED', 'RETURNED'].includes(decision)) {
      return { ok: false, code: 422, error: 'قرار الاعتماد غير صالح.' };
    }
    if ((decision === 'REJECTED' || decision === 'RETURNED') && !String(o.note || '').trim()) {
      return { ok: false, code: 422, error: 'أدخل سبب الرفض أو الإعادة.' };
    }

    // Four-eyes RBAC + maker !== reviewer enforcement (403)
    const actor = currentActor();
    const canReview = API.can('approve') || (rec.decision_kind === 'DELIVERY_ACCEPT' && API.can('inspect'));
    const sameMaker = rec.separate_maker !== false && (
      (rec.maker_user_id && rec.maker_user_id === actor.userId) ||
      (rec.maker_role && rec.maker_role === actor.roleId && actor.roleId !== 'OWNER')
    );
    if (!canReview || sameMaker) {
      const msg = rec.decision_kind === 'BENEFICIARY_CHANGE'
        ? 'يتطلب تغيير المستفيد موافقة مستخدم آخر.'
        : 'يتطلب الطلب مراجعًا مستقلًا ومخوّلًا.';
      return { ok: false, code: 403, error: msg };
    }

    // Apply domain side effects
    if (rec.decision_kind === 'DELIVERY_ACCEPT' && (decision === 'APPROVED' || decision === 'PARTIAL')) {
      const woId = rec.target_id || rec.entity_ref;
      const lines = API.db.get('work_order_lines').slice();
      const targetLines = lines.filter(l => l && l.work_order_id === woId);
      const customAccepted = o.acceptedByLine || null;

      for (let i = 0; i < targetLines.length; i++) {
        const l = targetLines[i];
        const qOrd = Number(l.quantity_ordered || 0);
        const qSub = Number(l.submitted_quantity || 0);
        const nextAcc = customAccepted && customAccepted[l.id] != null
          ? Number(customAccepted[l.id])
          : (decision === 'APPROVED' ? qSub : Number(l.accepted_quantity || 0));

        if (nextAcc > qSub || nextAcc > qOrd || nextAcc < 0) {
          return { ok: false, code: 409, error: 'الكمية المقبولة تتجاوز المقدّم أو المتبقي من البند.' };
        }
        if (decision === 'PARTIAL' && qSub > 0 && nextAcc >= qSub && targetLines.length === 1) {
          return { ok: false, code: 422, error: 'للجزئي اختر كمية أقل من الكمية المقدّمة.' };
        }
        l.accepted_quantity = nextAcc;
        l.state = nextAcc === qOrd ? 'ACCEPTED' : (nextAcc > 0 ? 'PART_ACCEPTED' : l.state);
      }
      API.db.set('work_order_lines', lines);
      const recalc = workRecalculate(woId, { persist: true, autoTransition: true });
      if (!recalc.ok) return recalc;
    }

    if (rec.decision_kind === 'CHECK_EXCEPTION' && decision === 'APPROVED') {
      const lines = API.db.get('work_order_lines').slice();
      const lIdx = lines.findIndex(l => l && (l.id === rec.target_id || l.id === rec.entity_ref));
      if (lIdx !== -1) {
        lines[lIdx] = Object.assign({}, lines[lIdx], {
          state: 'ACCEPTED',
          check_result: 'NA',
          exception_approval_id: rec.id,
          note: (lines[lIdx].note ? lines[lIdx].note + ' | ' : '') + 'معتمد باستثناء: ' + (o.note || 'موافقة المراجع')
        });
        API.db.set('work_order_lines', lines);
      }
    }

    if (rec.decision_kind === 'BENEFICIARY_CHANGE') {
      const bens = API.db.get('beneficiaries').slice();
      const bIdx = bens.findIndex(x => x && (x.id === rec.target_id || x.id === rec.entity_ref));
      if (bIdx !== -1) {
        if (decision === 'APPROVED') {
          const pl = rec.payload || {};
          bens[bIdx] = Object.assign({}, bens[bIdx], {
            channel_id: pl.channel_id || bens[bIdx].channel_id,
            channel_name: getChannelLabel(pl.channel_id || bens[bIdx].channel_id),
            holder_name: pl.holder_name || bens[bIdx].holder_name,
            account_mask: pl.account_mask || bens[bIdx].account_mask,
            account_hash: pl.account_hash || bens[bIdx].account_hash,
            currency_code: pl.currency_code || bens[bIdx].currency_code,
            beneficiary_version: Number(bens[bIdx].beneficiary_version || 1) + 1,
            beneficiary_verified_at: nowIso(),
            verified_by: actor.userId,
            state: 'ACTIVE',
            pending_change: null
          });
        } else {
          bens[bIdx] = Object.assign({}, bens[bIdx], {
            state: bens[bIdx].beneficiary_verified_at ? 'ACTIVE' : 'REJECTED',
            pending_change: null
          });
        }
        API.db.set('beneficiaries', bens);
      }
    }

    rec.state = decision === 'PARTIAL' ? 'APPROVED' : decision;
    rec.decision_detail = decision;
    rec.decided_by_user_id = actor.userId;
    rec.decided_by_role = actor.roleId;
    rec.decided_by_name = actor.userName;
    rec.decision_note = String(o.note || '').trim();
    rec.decided_at = nowIso();
    rec.row_version = Number(rec.row_version || 1) + 1;
    approvals[idx] = rec;
    API.db.set('approvals', approvals);

    logAudit('APPROVAL_' + decision, rec.id, `قرار ${decision} على ${rec.decision_kind} (${rec.title})`);
    bus.emit('ops:approval-decided', { approvalId: rec.id, kind: rec.decision_kind, decision, targetId: rec.target_id });
    return { ok: true, code: 200, approval: rec };
  }

  function setDefaultBeneficiary(benId) {
    const bens = API.db.get('beneficiaries').slice();
    const target = bens.find(b => b && b.id === benId);
    if (!target) return { ok: false, code: 404, error: 'حساب المستفيد غير موجود.' };
    if (target.state !== 'ACTIVE') return { ok: false, code: 409, error: 'لا يمكن تعيين حساب غير معتمد كافتراضي.' };
    bens.forEach(b => {
      if (b && b.owner_kind === target.owner_kind && b.owner_id === target.owner_id && b.currency_code === target.currency_code) {
        b.is_default = (b.id === benId);
      }
    });
    API.db.set('beneficiaries', bens);
    logAudit('BENEFICIARY_DEFAULT_SET', benId, `تعيين ${benId} كحساب صرف افتراضي بعملة ${target.currency_code}`);
    return { ok: true, code: 200, beneficiary: target };
  }

  /* =========================================================================
   * 9. IDEMPOTENT UNIFIED YEMENI SEED HYDRATION (Zero Orphan Foreign Keys)
   * ========================================================================= */
  function mergeById(existing, incoming, enrichFn) {
    const list = Array.isArray(existing) ? existing.slice() : [];
    const map = new Map(list.map((r, i) => [r && r.id, i]));
    incoming.forEach(item => {
      if (!map.has(item.id)) {
        list.push(item);
        map.set(item.id, list.length - 1);
      } else if (typeof enrichFn === 'function') {
        const i = map.get(item.id);
        list[i] = enrichFn(list[i], item);
      }
    });
    return list;
  }

  function hydratePhase4Seed() {
    if (window.MRASIM_PRODUCTION_SQL) return;
    const db = API.db.getAll();
    if (db && db.meta && db.meta.phase4SeedVersion === SEED_VERSION && API.db.get('beneficiaries').length > 0) {
      return;
    }

    // 1. Ensure operational users exist alongside Mod 1B users
    const opsUsers = [
      { id: 'USR-OPS-01', display_name: 'طارق الهمداني', email_normalized: 'tareq.ops@mrasim-erp.com', phone_e164: '+967774100201', role_id: 'OPERATIONS', unit_id: 'BR-SAN', state: 'ACTIVE' },
      { id: 'USR-REV-01', display_name: 'نبيل العبسي', email_normalized: 'nabil.rev@mrasim-erp.com', phone_e164: '+967775100301', role_id: 'REVIEWER', unit_id: 'ORG-ROOT', state: 'ACTIVE' },
      { id: 'USR-INS-01', display_name: 'فؤاد الصلاحي', email_normalized: 'fouad.ins@mrasim-erp.com', phone_e164: '+967776100401', role_id: 'INSPECTOR', unit_id: 'BR-ADN', state: 'ACTIVE' }
    ];
    API.db.set('users', mergeById(API.db.get('users'), opsUsers));

    // 2. Suppliers — preserve mod-02b SUP-01 & SUP-02 keys while enriching + adding 3 Yemeni suppliers
    const seedSuppliers = [
      { id: 'SUP-01', code: 'SUP-CAT-01', supplier_code: 'SUP-CAT-01', name: 'مؤسسة الذوق الملكي للضيافة', supplier_name: 'مؤسسة الذوق الملكي للضيافة', category_id: 'CATERING', managing_unit_id: 'BR-SAN', city: 'صنعاء', phone_e164: '+967771400101', contact_person: 'عادل قحطان', currency_code: 'YER', payment_terms_days: 7, portal_enabled: true, state: 'ACTIVE', row_version: 2 },
      { id: 'SUP-02', code: 'SUP-AUD-02', supplier_code: 'SUP-AUD-02', name: 'أضواء الخليج للصوتيات والإضاءة', supplier_name: 'أضواء الخليج للصوتيات والإضاءة', category_id: 'AUDIO_VISUAL', managing_unit_id: 'BR-ADN', city: 'عدن', phone_e164: '+967712500202', contact_person: 'سامي باوزير', currency_code: 'YER', payment_terms_days: 10, portal_enabled: true, state: 'ACTIVE', row_version: 2 },
      { id: 'SUP-03', code: 'SUP-FLR-03', supplier_code: 'SUP-FLR-03', name: 'بستان الياسمين لتنسيق الزهور والكوشات', supplier_name: 'بستان الياسمين لتنسيق الزهور والكوشات', category_id: 'FLOWERS_KOSHA', managing_unit_id: 'BR-SAN', city: 'صنعاء', phone_e164: '+967773600303', contact_person: 'أمل الأصبحي', currency_code: 'SAR', payment_terms_days: 5, portal_enabled: false, state: 'ACTIVE', row_version: 1 },
      { id: 'SUP-04', code: 'SUP-LED-04', supplier_code: 'SUP-LED-04', name: 'دار الإبداع للإنارة والشاشات المسرحية', supplier_name: 'دار الإبداع للإنارة والشاشات المسرحية', category_id: 'AUDIO_VISUAL', managing_unit_id: 'BR-ADN', city: 'عدن', phone_e164: '+967735700404', contact_person: 'مروان العولقي', currency_code: 'USD', payment_terms_days: 14, portal_enabled: true, state: 'ACTIVE', row_version: 1 },
      { id: 'SUP-05', code: 'SUP-SEC-05', supplier_code: 'SUP-SEC-05', name: 'درع السعيدة للحراسات وتنظيم المواقف', supplier_name: 'درع السعيدة للحراسات وتنظيم المواقف', category_id: 'SECURITY_VALET', managing_unit_id: 'BR-TAZ', city: 'تعز', phone_e164: '+967777800505', contact_person: 'وضاح المقطري', currency_code: 'SAR', payment_terms_days: 7, portal_enabled: false, state: 'ACTIVE', row_version: 1 }
    ];
    API.db.set('suppliers', mergeById(API.db.get('suppliers'), seedSuppliers, (cur, inc) => Object.assign({}, inc, cur, {
      supplier_code: cur.supplier_code || cur.code || inc.supplier_code,
      supplier_name: cur.supplier_name || cur.name || inc.supplier_name,
      category_id: cur.category_id || inc.category_id,
      phone_e164: cur.phone_e164 || inc.phone_e164,
      contact_person: cur.contact_person || inc.contact_person,
      currency_code: cur.currency_code || inc.currency_code,
      city: cur.city || inc.city
    })));

    // 3. Beneficiaries (masked only — zero raw account numbers!)
    const seedBens = [
      { id: 'BEN-001', owner_kind: 'SUPPLIER', owner_id: 'SUP-01', owner_name: 'مؤسسة الذوق الملكي للضيافة', unit_id: 'BR-SAN', currency_code: 'YER', channel_id: 'KURAIMI', channel_name: getChannelLabel('KURAIMI'), holder_name: 'مؤسسة الذوق الملكي للضيافة', account_mask: maskPayoutChannel('KURAIMI', '1200458910'), account_hash: hashRef('KURAIMI|1200458910'), is_default: true, beneficiary_version: 2, beneficiary_verified_at: addDaysIso(-12, 10, 0), state: 'ACTIVE' },
      { id: 'BEN-002', owner_kind: 'SUPPLIER', owner_id: 'SUP-01', owner_name: 'مؤسسة الذوق الملكي للضيافة', unit_id: 'BR-SAN', currency_code: 'SAR', channel_id: 'YKB', channel_name: getChannelLabel('YKB'), holder_name: 'مؤسسة الذوق الملكي للضيافة', account_mask: maskPayoutChannel('YKB', '8842019022'), account_hash: hashRef('YKB|8842019022'), is_default: true, beneficiary_version: 1, beneficiary_verified_at: addDaysIso(-10, 11, 0), state: 'ACTIVE' },
      { id: 'BEN-003', owner_kind: 'SUPPLIER', owner_id: 'SUP-02', owner_name: 'أضواء الخليج للصوتيات والإضاءة', unit_id: 'BR-ADN', currency_code: 'YER', channel_id: 'JEEB', channel_name: getChannelLabel('JEEB'), holder_name: 'سامي باوزير — أضواء الخليج', account_mask: maskPayoutChannel('JEEB', '712500202'), account_hash: hashRef('JEEB|712500202'), is_default: true, beneficiary_version: 1, beneficiary_verified_at: addDaysIso(-8, 12, 0), state: 'ACTIVE' },
      { id: 'BEN-004', owner_kind: 'SUPPLIER', owner_id: 'SUP-03', owner_name: 'بستان الياسمين لتنسيق الزهور والكوشات', unit_id: 'BR-SAN', currency_code: 'SAR', channel_id: 'KURAIMI', channel_name: getChannelLabel('KURAIMI'), holder_name: 'بستان الياسمين للديكور', account_mask: maskPayoutChannel('KURAIMI', '3009124455'), account_hash: hashRef('KURAIMI|3009124455'), is_default: false, beneficiary_version: 1, beneficiary_verified_at: null, state: 'PENDING_APPROVAL', pending_change: { from_channel: 'محفظة فلوسك', from_mask: '••••••0303', from_currency: 'YER', to_channel: 'بنك الكريمي للتمويل الأصغر', to_mask: '•••• •••• 4455', to_currency: 'SAR', approval_id: 'AP-401' } },
      { id: 'BEN-005', owner_kind: 'SUPPLIER', owner_id: 'SUP-04', owner_name: 'دار الإبداع للإنارة والشاشات المسرحية', unit_id: 'BR-ADN', currency_code: 'USD', channel_id: 'YKB', channel_name: getChannelLabel('YKB'), holder_name: 'دار الإبداع للإنارة', account_mask: maskPayoutChannel('YKB', '5521094411'), account_hash: hashRef('YKB|5521094411'), is_default: true, beneficiary_version: 1, beneficiary_verified_at: addDaysIso(-6, 9, 0), state: 'ACTIVE' },
      { id: 'BEN-006', owner_kind: 'SUPPLIER', owner_id: 'SUP-05', owner_name: 'درع السعيدة للحراسات وتنظيم المواقف', unit_id: 'BR-TAZ', currency_code: 'SAR', channel_id: 'CASH', channel_name: getChannelLabel('CASH'), holder_name: 'وضاح المقطري — درع السعيدة', account_mask: maskPayoutChannel('CASH', ''), account_hash: hashRef('CASH|SUP-05'), is_default: true, beneficiary_version: 1, beneficiary_verified_at: addDaysIso(-5, 14, 0), state: 'ACTIVE' },
      { id: 'BEN-007', owner_kind: 'OWNER', owner_id: 'USR-OWNER-01', owner_name: 'أسامة دماج (المالك)', unit_id: 'ORG-ROOT', currency_code: 'USD', channel_id: 'YKB', channel_name: getChannelLabel('YKB'), holder_name: 'أسامة دماج', account_mask: maskPayoutChannel('YKB', '0001997781'), account_hash: hashRef('YKB|0001997781'), is_default: true, beneficiary_version: 3, beneficiary_verified_at: addDaysIso(-20, 10, 0), state: 'ACTIVE' },
      { id: 'BEN-008', owner_kind: 'STAFF', owner_id: 'USR-OPS-01', owner_name: 'طارق الهمداني', unit_id: 'BR-SAN', currency_code: 'YER', channel_id: 'FLOUSK', channel_name: getChannelLabel('FLOUSK'), holder_name: 'طارق الهمداني', account_mask: maskPayoutChannel('FLOUSK', '774100201'), account_hash: hashRef('FLOUSK|774100201'), is_default: true, beneficiary_version: 1, beneficiary_verified_at: addDaysIso(-9, 10, 0), state: 'ACTIVE' },
      { id: 'BEN-009', owner_kind: 'STAFF', owner_id: 'USR-INS-01', owner_name: 'فؤاد الصلاحي', unit_id: 'BR-ADN', currency_code: 'YER', channel_id: 'JEEB', channel_name: getChannelLabel('JEEB'), holder_name: 'فؤاد الصلاحي', account_mask: maskPayoutChannel('JEEB', '776100401'), account_hash: hashRef('JEEB|776100401'), is_default: true, beneficiary_version: 1, beneficiary_verified_at: addDaysIso(-7, 10, 0), state: 'ACTIVE' }
    ];
    API.db.set('beneficiaries', mergeById(API.db.get('beneficiaries'), seedBens));

    // 4. Internal Tasks linked to real Phase 3 bookings
    const seedTasks = [
      { id: 'TSK-401', booking_id: 'BKG-2026-301', booking_no: 'BK-SAN-2601', unit_id: 'BR-SAN', department: 'CLEANING', title: 'تنظيف وتعقيم القاعة الملكية قبل البروفة', assignee_user_id: 'USR-OPS-01', priority: 'HIGH', required_for_closure: true, due_at: addHoursIso(2), state: 'DONE', checklist: [{ id: 'CHK-1', text: 'تنظيف السجاد والمنصة', done: true }, { id: 'CHK-2', text: 'تعقيم دورات المياه والمداخل', done: true }] },
      { id: 'TSK-402', booking_id: 'BKG-2026-301', booking_no: 'BK-SAN-2601', unit_id: 'BR-SAN', department: 'HVAC_POWER', title: 'فحص المولد الاحتياطي والتكييف المركزي', assignee_user_id: 'USR-INS-01', priority: 'CRITICAL', required_for_closure: true, due_at: addHoursIso(1.5), state: 'IN_PROGRESS', checklist: [{ id: 'CHK-3', text: 'اختبار التحويل التلقائي ATS', done: true }, { id: 'CHK-4', text: 'قياس حرارة القاعة الرئيسية', done: false }] },
      { id: 'TSK-403', booking_id: 'BKG-2026-304', booking_no: 'BK-ADN-2601', unit_id: 'BR-ADN', department: 'HOSPITALITY', title: 'تجهيز ركن الضيافة النسائي والشاي العدني', assignee_user_id: 'USR-OPS-01', priority: 'CRITICAL', required_for_closure: true, due_at: addHoursIso(-1), state: 'IN_PROGRESS', checklist: [{ id: 'CHK-5', text: 'ترتيب طاولات الضيافة', done: true }, { id: 'CHK-6', text: 'تسليم سخانات الشاي والقهوة', done: false }] },
      { id: 'TSK-404', booking_id: 'BKG-2026-304', booking_no: 'BK-ADN-2601', unit_id: 'BR-ADN', department: 'SOUND_LIGHT', title: 'اختبار الميكروفونات اللاسلكية وإضاءة المسرح', assignee_user_id: 'USR-INS-01', priority: 'NORMAL', required_for_closure: true, due_at: addHoursIso(3), state: 'DONE', checklist: [{ id: 'CHK-7', text: 'موازنة مستوى الصوت', done: true }] },
      { id: 'TSK-405', booking_id: 'BKG-2026-304', booking_no: 'BK-ADN-2601', unit_id: 'BR-ADN', department: 'SECURITY', title: 'تأمين البوابة الرئيسية وتنظيم دخول الضيوف', assignee_user_id: 'USR-OPS-01', priority: 'NORMAL', required_for_closure: false, due_at: addHoursIso(4), state: 'TODO', checklist: [] },
      { id: 'TSK-406', booking_id: 'BKG-2026-305', booking_no: 'BK-TAZ-2601', unit_id: 'BR-TAZ', department: 'KOSHA_DECOR', title: 'تجهيز الكوشة والإضاءة المحيطية لقاعة اللؤلؤة', assignee_user_id: 'USR-INS-01', priority: 'HIGH', required_for_closure: true, due_at: addDaysIso(3, 14, 0), state: 'DONE', checklist: [{ id: 'CHK-8', text: 'اعتماد توزيع الزهور', done: true }] },
      { id: 'TSK-407', booking_id: 'BKG-2026-308', booking_no: 'BK-TAZ-2602', unit_id: 'BR-TAZ', department: 'CLEANING', title: 'جرد واستلام القاعة وإغلاق المناسبة', assignee_user_id: 'USR-OPS-01', priority: 'NORMAL', required_for_closure: true, due_at: addDaysIso(-3, 22, 0), state: 'DONE', checklist: [] }
    ];
    API.db.set('internal_tasks', mergeById(API.db.get('internal_tasks'), seedTasks));

    // 5. Work Orders (normalizing WO-SUP-401 from mod-01a cleanly!)
    const seedWos = [
      { id: 'WO-SUP-401', unit_id: 'BR-SAN', booking_id: 'BKG-2026-301', booking_no: 'BK-SAN-2601', work_kind: 'SUPPLIER_ORDER', supplier_id: 'SUP-01', title: 'تكليف مورد الضيافة والبوفيه — حفل زفاف آل المتوكل', currency_code: 'YER', agreed_amount: 350000, total_amount: 350000, submitted_amount: 0, accepted_amount: 0, advance_limit: 100000, advance_condition: 'بعد تأكيد قائمة الطعام قبل الحفل بـ 48 ساعة', due_at: addHoursIso(5), severity: 'NORMAL', state: 'ASSIGNED', created_by: 'USR-OPS-01', row_version: 2 },
      { id: 'WO-RDY-402', unit_id: 'BR-SAN', booking_id: 'BKG-2026-301', booking_no: 'BK-SAN-2601', work_kind: 'READINESS_CHECK', supplier_id: null, title: 'فحص جاهزية القاعة الملكية — حفل آل المتوكل', currency_code: 'YER', agreed_amount: 0, total_amount: 0, due_at: addHoursIso(2), severity: 'NORMAL', state: 'IN_PROGRESS', created_by: 'USR-OPS-01', row_version: 1 },
      { id: 'WO-SUP-403', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', booking_no: 'BK-ADN-2601', work_kind: 'SUPPLIER_ORDER', supplier_id: 'SUP-02', title: 'تشغيل الصوتيات والإضاءة المسرحية — حفل د. سارة', currency_code: 'YER', agreed_amount: 225000, total_amount: 225000, submitted_amount: 225000, accepted_amount: 0, advance_limit: 75000, advance_condition: 'عند تركيب المسرح والاختبار', delivery_proof: 'محضر استلام موقع #DP-403', due_at: addHoursIso(1), severity: 'NORMAL', state: 'SUBMITTED', created_by: 'USR-OPS-01', row_version: 2 },
      { id: 'WO-SUP-404', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', booking_no: 'BK-ADN-2601', work_kind: 'SUPPLIER_ORDER', supplier_id: 'SUP-04', title: 'تركيب شاشات LED وإضاءة محيطية — قاعة الخليج', currency_code: 'USD', agreed_amount: 480, total_amount: 480, submitted_amount: 0, accepted_amount: 0, advance_limit: 150, advance_condition: 'دفعة حجز معدات الشاشات', due_at: addHoursIso(3), severity: 'NORMAL', state: 'IN_PROGRESS', created_by: 'USR-OPS-01', row_version: 1 },
      { id: 'WO-HND-405', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', booking_no: 'BK-ADN-2601', work_kind: 'HANDOVER_CHECK', supplier_id: null, title: 'محضر استلام وتسليم قاعة الخليج وفحص الأضرار', currency_code: 'YER', agreed_amount: 45000, total_amount: 45000, due_at: addHoursIso(4), severity: 'HIGH', state: 'RETURNED', created_by: 'USR-INS-01', row_version: 1 },
      { id: 'WO-CMP-406', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', booking_no: 'BK-ADN-2601', work_kind: 'COMPLAINT', complaint_id: 'CMP-2026-0043', supplier_id: null, title: 'أمر عمل شكوى حرجة: تأخر تجهيز ركن الضيافة النسائي', currency_code: 'YER', agreed_amount: 0, total_amount: 0, due_at: addHoursIso(-0.5), severity: 'CRITICAL', state: 'IN_PROGRESS', created_by: 'USR-OPS-01', row_version: 1 },
      { id: 'WO-SUP-407', unit_id: 'BR-TAZ', booking_id: 'BKG-2026-305', booking_no: 'BK-TAZ-2601', work_kind: 'SUPPLIER_ORDER', supplier_id: 'SUP-05', title: 'تأمين بوابات وتنظيم مواقف السيارات — زفاف آل الشرعبي', currency_code: 'SAR', agreed_amount: 1800, total_amount: 1800, submitted_amount: 1800, accepted_amount: 1800, advance_limit: 500, advance_condition: 'تأمين طاقم الحراسة', due_at: addDaysIso(4, 15, 0), delivered_at: addDaysIso(3, 18, 0), severity: 'NORMAL', state: 'CLOSED', created_by: 'USR-OPS-01', row_version: 2 },
      { id: 'WO-RDY-408', unit_id: 'BR-TAZ', booking_id: 'BKG-2026-305', booking_no: 'BK-TAZ-2601', work_kind: 'READINESS_CHECK', supplier_id: null, title: 'فحص جاهزية قاعة اللؤلؤة — زفاف آل الشرعبي', currency_code: 'SAR', agreed_amount: 0, total_amount: 0, due_at: addDaysIso(4, 14, 0), severity: 'NORMAL', state: 'CLOSED', created_by: 'USR-INS-01', row_version: 2 }
    ];
    API.db.set('work_orders', mergeById(API.db.get('work_orders'), seedWos, (cur, inc) => Object.assign({}, inc, cur, {
      booking_id: cur.booking_id || inc.booking_id,
      booking_no: cur.booking_no || inc.booking_no,
      supplier_id: cur.supplier_id !== undefined ? cur.supplier_id : inc.supplier_id,
      currency_code: cur.currency_code || inc.currency_code,
      agreed_amount: cur.agreed_amount != null ? cur.agreed_amount : inc.agreed_amount,
      total_amount: cur.total_amount != null ? cur.total_amount : inc.total_amount,
      advance_limit: cur.advance_limit != null ? cur.advance_limit : inc.advance_limit,
      advance_condition: cur.advance_condition || inc.advance_condition
    })));

    // 6. Work Order Lines
    const seedLines = [
      { id: 'WOL-401', work_order_id: 'WO-SUP-401', line_kind: 'SERVICE', description: 'بوفيه ولائم يمنية مفتوح (100 ضيف إضافي)', quantity_ordered: 1, submitted_quantity: 0, accepted_quantity: 0, agreed_unit_cost: 350000, line_total: 350000, currency_code: 'YER', is_required: true, state: 'OPEN' },
      { id: 'WOL-402', work_order_id: 'WO-RDY-402', line_kind: 'CHECK_ITEM', description: 'فحص نظافة القاعة والمقاعد والمنصة الرئيسية', quantity_ordered: 1, submitted_quantity: 1, accepted_quantity: 1, agreed_unit_cost: 0, line_total: 0, is_required: true, check_result: 'PASS', note: 'القاعة نظيفة وجاهزة تماماً', state: 'ACCEPTED' },
      { id: 'WOL-403', work_order_id: 'WO-RDY-402', line_kind: 'CHECK_ITEM', description: 'اختبار المولد الاحتياطي والتكييف المركزي', quantity_ordered: 1, submitted_quantity: 0, accepted_quantity: 0, agreed_unit_cost: 0, line_total: 0, is_required: true, check_result: 'FAIL', note: 'انخفاض ضغط غاز التكييف في الجناح الشرقي — قيد المعالجة', state: 'RETURNED' },
      { id: 'WOL-404', work_order_id: 'WO-SUP-403', line_kind: 'SERVICE', description: 'تشغيل نظام صوتيات وإضاءة مسرحية (5 ساعات)', quantity_ordered: 5, submitted_quantity: 5, accepted_quantity: 0, agreed_unit_cost: 45000, line_total: 225000, currency_code: 'YER', is_required: true, state: 'SUBMITTED' },
      { id: 'WOL-405', work_order_id: 'WO-SUP-404', line_kind: 'MATERIAL', description: 'تأجير وتشغيل شاشات LED مسرحية (4 وحدات)', quantity_ordered: 4, submitted_quantity: 0, accepted_quantity: 0, agreed_unit_cost: 120, line_total: 480, currency_code: 'USD', is_required: true, state: 'IN_PROGRESS' },
      { id: 'WOL-406', work_order_id: 'WO-HND-405', line_kind: 'CHECK_ITEM', description: 'جرد طاولات ومقاعد قاعة الخليج', quantity_ordered: 1, submitted_quantity: 1, accepted_quantity: 1, agreed_unit_cost: 0, line_total: 0, is_required: true, check_result: 'PASS', note: 'العدد مطابق 100%', state: 'ACCEPTED' },
      { id: 'WOL-407', work_order_id: 'WO-HND-405', line_kind: 'CHECK_ITEM', description: 'فحص سلامة طاولات كبار الشخصيات VIP', quantity_ordered: 1, submitted_quantity: 0, accepted_quantity: 0, agreed_unit_cost: 0, line_total: 0, is_required: true, check_result: 'FAIL', note: 'تأخر الفحص بسبب استمرار مغادرة الضيوف — طلب استثناء قيد المراجعة', state: 'RETURNED' },
      { id: 'WOL-408', work_order_id: 'WO-HND-405', line_kind: 'DAMAGE', description: 'كسر لوح زجاجي لركن الضيافة + تلف غطائي طاولة', quantity_ordered: 1, submitted_quantity: 1, accepted_quantity: 1, agreed_unit_cost: 45000, line_total: 45000, currency_code: 'YER', is_required: false, note: 'يُخصم من مبلغ التأمين عند التسوية', state: 'ACCEPTED' },
      { id: 'WOL-409', work_order_id: 'WO-SUP-407', line_kind: 'SERVICE', description: 'طاقم حراسة وتنظيم مواقف (6 أفراد)', quantity_ordered: 6, submitted_quantity: 6, accepted_quantity: 6, agreed_unit_cost: 300, line_total: 1800, currency_code: 'SAR', is_required: true, state: 'CLOSED' },
      { id: 'WOL-410', work_order_id: 'WO-RDY-408', line_kind: 'CHECK_ITEM', description: 'جاهزية قاعة اللؤلؤة والكهرباء والصوتيات', quantity_ordered: 1, submitted_quantity: 1, accepted_quantity: 1, agreed_unit_cost: 0, line_total: 0, is_required: true, check_result: 'PASS', note: 'مكتمل بالكامل', state: 'ACCEPTED' }
    ];
    API.db.set('work_order_lines', mergeById(API.db.get('work_order_lines'), seedLines));

    // 7. Phase 4 Approvals (Four-Eyes pending queue)
    const seedApprovals = [
      {
        id: 'AP-401', unit_id: 'BR-SAN', decision_kind: 'BENEFICIARY_CHANGE', entity_type: 'BENEFICIARY', entity_ref: 'BEN-004', target_id: 'BEN-004',
        title: 'اعتماد تغيير حساب مورد الزهور (بستان الياسمين) إلى الكريمي SAR', amount: 0, currency_code: 'SAR',
        maker_user_id: 'USR-OPS-01', maker_role: 'OPERATIONS', maker_name: 'طارق الهمداني', reviewer_role: 'FINANCE', separate_maker: true, state: 'PENDING',
        note: 'طلب المورد تحويل مستحقات الكوشات بالريال السعودي؛ بانتظار اعتماد المالية أو المراجع.',
        payload: { channel_id: 'KURAIMI', holder_name: 'بستان الياسمين للديكور', account_mask: '•••• •••• 4455', account_hash: hashRef('KURAIMI|3009124455'), currency_code: 'SAR', from_channel: 'محفظة فلوسك', from_mask: '••••••0303', from_currency: 'YER' },
        row_version: 1, created_at: addHoursIso(-3)
      },
      {
        id: 'AP-402', unit_id: 'BR-ADN', decision_kind: 'DELIVERY_ACCEPT', entity_type: 'WORK_ORDER', entity_ref: 'WO-SUP-403', target_id: 'WO-SUP-403', booking_id: 'BKG-2026-304',
        title: 'قبول تسليم أمر العمل WO-SUP-403 (صوتيات قاعة الخليج)', amount: 225000, currency_code: 'YER',
        maker_user_id: 'USR-OPS-01', maker_role: 'OPERATIONS', maker_name: 'طارق الهمداني', reviewer_role: 'REVIEWER', separate_maker: true, state: 'PENDING',
        note: 'تم إرفاق محضر الاستلام الموقع #DP-403 لكمية 5 ساعات.',
        payload: { delivery_proof: 'محضر استلام موقع #DP-403', submitted_qty: 5 },
        row_version: 1, created_at: addHoursIso(-2)
      },
      {
        id: 'AP-403', unit_id: 'BR-ADN', decision_kind: 'CHECK_EXCEPTION', entity_type: 'WORK_ORDER_LINE', entity_ref: 'WOL-407', target_id: 'WOL-407', booking_id: 'BKG-2026-304',
        title: 'طلب استثناء فحص بند طاولات VIP في محضر التسليم WO-HND-405', amount: 0, currency_code: 'YER',
        maker_user_id: 'USR-INS-01', maker_role: 'OPERATIONS', maker_name: 'فؤاد الصلاحي', reviewer_role: 'REVIEWER', separate_maker: true, state: 'PENDING',
        note: 'طلب استثناء لتأخر فحص طاولات VIP بسبب تمديد الحفل.',
        payload: { work_order_id: 'WO-HND-405', check_result: 'FAIL' },
        row_version: 1, created_at: addHoursIso(-1)
      }
    ];
    API.db.set('approvals', mergeById(API.db.get('approvals'), seedApprovals));

    // 8. Closure Certificate for already-CLOSED BKG-2026-308
    const seedDocs = [
      {
        id: 'DOC-CLS-BKG-2026-308', doc_kind: 'CLOSURE_CERTIFICATE', doc_no: 'CC-BK-TAZ-2602', unit_id: 'BR-TAZ',
        booking_id: 'BKG-2026-308', booking_no: 'BK-TAZ-2602', customer_id: 'CLI-102', currency_code: 'SAR', total_amount: 12000,
        gates_snapshot: { 'G-01': 'PASS', 'G-02': 'PASS', 'G-03': 'PASS', 'G-04': 'PASS', 'G-05': 'PASS' },
        phase5_handoff: {
          event_id: 'REV-308', event_type: 'finance.revenue_recognition.handoff', idempotency_key: 'REVREC-BKG-2026-308-SAR',
          booking_id: 'BKG-2026-308', booking_no: 'BK-TAZ-2602', entry_template: 'PREPAID_REVENUE -> REVENUE',
          totalsByCurrency: { SAR: { revenue_amount: 12000, deposit_applied: 12000, damage_deduction: 0 } },
          emitted_at: addDaysIso(-3, 23, 0)
        },
        state: 'ISSUED', issued_by: 'USR-OWNER-01', issued_at: addDaysIso(-3, 23, 0), row_version: 1
      }
    ];
    API.db.set('documents', mergeById(API.db.get('documents'), seedDocs));

    // Mark seed hydrated
    const fresh = API.db.getAll();
    if (fresh && fresh.meta) {
      fresh.meta.phase4SeedVersion = SEED_VERSION;
      API.db.replaceAll(fresh);
    }
  }

  injectStyles();
  hydratePhase4Seed();

  global.MRASIM_P4 = {
    version: SEED_VERSION,
    ui,
    util: {
      esc, uid, nowIso, round2, normalizeArabic, formatMoney, addDaysIso, addHoursIso,
      getBranches, getBranchName, getUsers, getUserName, getSuppliers, getSupplierName,
      getBookings, getBooking, isSuppliersEnabled, currentActor, groupByCurrency, renderCurrencyChips
    },
    constants: { CURRENCIES, WO_STATES, TASK_STATES, DEPARTMENTS, SUPPLIER_CATEGORIES, CHANNELS, MAX_WO_LINES },
    yemen: { getChannelLabel, getDepartmentLabel, getCategoryLabel, validateYemenPhone, maskPayoutChannel, hashRef, getSlaStatus, scoreSupplierSla },
    ops: { workRecalculate, checkLine, evaluateBookingGates, transitionBookingOps, requestApproval, decideApproval, setDefaultBeneficiary },
    logAudit,
    pushNotification,
    syncTopbarBell,
    nav,
    bus,
    hydratePhase4Seed
  };
})(window);
