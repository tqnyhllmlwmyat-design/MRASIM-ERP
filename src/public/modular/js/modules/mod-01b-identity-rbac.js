(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  if (!API || !REG) return;

  /* =========================================================================
   * 1. SCOPED STYLESHEET (Catalog V46.3 Craft Harmonized with Core v1.2.1)
   * ========================================================================= */
  const STYLE_ID = 'mrasim-mod-01b-style';
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m1b-wrap { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 100%; }
      .m1b-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      .m1b-kpi {
        position: relative; background: var(--surface); border: 1px solid var(--border);
        border-radius: 10px; padding: 11px 14px; box-shadow: var(--shadow-sm);
        display: flex; flex-direction: column; gap: 3px; min-width: 0; overflow: hidden;
      }
      .m1b-kpi::before { content: ""; position: absolute; top: 0; right: 0; left: 0; height: 3px; background: var(--emerald-700); }
      .m1b-kpi.is-gold::before { background: var(--gold-500); }
      .m1b-kpi.is-ok::before { background: #198754; }
      .m1b-kpi.is-warn::before { background: #c58a17; }
      .m1b-kpi.is-info::before { background: #1d6fa5; }
      .m1b-kpi-label { font-size: 11.5px; color: var(--ink-500); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .m1b-kpi-val { font-size: 20px; font-weight: 800; color: var(--emerald-900); font-variant-numeric: tabular-nums; line-height: 1.25; }
      .m1b-kpi-meta { font-size: 11px; color: var(--ink-500); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

      .m1b-toolbar {
        background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
        padding: 10px 12px; display: flex; align-items: center; justify-content: space-between;
        gap: 10px; flex-wrap: wrap; box-shadow: var(--shadow-sm);
      }
      .m1b-toolbar-right, .m1b-toolbar-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .m1b-toolbar-right { flex: 1; min-width: 240px; }
      .m1b-search-box { position: relative; flex: 1; min-width: 190px; max-width: 340px; }
      .m1b-search-box input {
        width: 100%; height: 36px; padding: 0 34px 0 12px; border-radius: 9px;
        background: #f5f9f7; border: 1.5px solid #b6cabf; color: #081813;
        font-size: 12.5px; font-weight: 600; outline: none; transition: all 150ms ease;
      }
      .m1b-search-box input::placeholder { color: #8aa298; font-weight: 400; }
      .m1b-search-box input:focus { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.14); }
      .m1b-search-icon { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); color: #6b847a; pointer-events: none; display: inline-flex; }

      .m1b-panel { background: var(--surface); border: 1px solid var(--border); border-radius: 13px; box-shadow: var(--shadow-sm); overflow: hidden; min-width: 0; }
      .m1b-table-wrap { width: 100%; overflow-x: hidden; border-radius: 12px; }
      .m1b-table { width: 100%; border-collapse: collapse; table-layout: auto; font-size: 12px; }
      .m1b-table th {
        padding: 9px 10px; font-size: 11px; font-weight: 800; color: var(--ink-700);
        background: var(--surface-subtle); border-bottom: 1px solid var(--border);
        text-align: right; white-space: nowrap;
      }
      .m1b-table td { padding: 8px 10px; border-bottom: 1px solid #edf2ee; vertical-align: middle; color: var(--ink-900); }
      .m1b-table tbody tr { transition: background 120ms ease; }
      .m1b-table tbody tr:hover { background: #eef6f2; }
      .m1b-cell-main { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .m1b-cell-text { min-width: 0; overflow: hidden; display: flex; flex-direction: column; gap: 1px; }
      .m1b-cell-name { font-size: 12.5px; font-weight: 800; color: var(--emerald-900); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 210px; }
      .m1b-cell-sub { font-size: 11px; color: var(--ink-500); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 220px; }
      .m1b-code-chip {
        display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 6px;
        background: var(--emerald-50); border: 1px solid #cde0d6; color: var(--emerald-900);
        font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; font-weight: 800; white-space: nowrap;
      }
      .m1b-mono { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; direction: ltr; text-align: left; }
      .m1b-badge-ok { background: #e6f6ee; color: #136c42; border: 1px solid #b4e2cb; }
      .m1b-badge-warn { background: #fdf5e4; color: #946200; border: 1px solid #edd39c; }
      .m1b-badge-err { background: #fdecec; color: #b42318; border: 1px solid #f5bcbc; }
      .m1b-badge-info { background: #e8f3fb; color: #155a8a; border: 1px solid #bad8f0; }

      /* Permission Matrix Chips */
      .m1b-perm-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
      .m1b-perm-chip {
        display: flex; align-items: center; justify-content: space-between; gap: 6px;
        padding: 7px 10px; border-radius: 8px; border: 1.5px solid #cbd9d2; background: #f6faf8;
        font-size: 11.5px; font-weight: 700; color: var(--ink-700); text-align: right; transition: all 130ms ease;
      }
      .m1b-perm-chip:hover:not(:disabled) { border-color: var(--emerald-600); background: #eef6f2; }
      .m1b-perm-chip.is-on { background: var(--emerald-800); border-color: var(--emerald-900); color: #ffffff; }
      .m1b-perm-chip.is-on .m1b-perm-code { color: var(--gold-400); }
      .m1b-perm-code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 10px; color: var(--ink-400); }

      /* Invite Link Box */
      .m1b-invite-box {
        background: var(--gold-100); border: 1px solid var(--gold-border); border-radius: 10px;
        padding: 11px 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }

      /* Form Controls & Custom Select (V46.3) */
      .m1b-fg-12 { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 11px 12px; align-items: start; }
      .m1b-c-4 { grid-column: span 4; }
      .m1b-c-6 { grid-column: span 6; }
      .m1b-c-12 { grid-column: span 12; }
      .m1b-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
      .m1b-label { font-size: 12px; font-weight: 800; color: #0c3529; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .m1b-req { color: var(--danger-700); margin-right: 2px; }
      .m1b-hint { font-size: 10.5px; font-weight: 600; color: #6b847a; }
      .m1b-input, .m1b-textarea {
        width: 100%; border-radius: 8px; background: #f5f9f7; border: 1.5px solid #b6cabf;
        color: #081813; font-size: 12.5px; font-weight: 600; outline: none;
        box-shadow: inset 0 1px 2px rgba(13,47,38,0.06); transition: all 150ms ease;
      }
      .m1b-input { height: 37px; padding: 0 11px; }
      .m1b-textarea { padding: 8px 11px; min-height: 70px; resize: vertical; line-height: 1.55; }
      .m1b-input:focus, .m1b-textarea:focus { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.16); }
      .m1b-input::placeholder, .m1b-textarea::placeholder { color: #8aa298; font-weight: 400; }
      .m1b-input[readonly], .m1b-input[disabled] { background: #edf2ef; color: #4e665c; cursor: not-allowed; }

      .m1b-select { position: relative; width: 100%; }
      .m1b-select-trigger {
        width: 100%; height: 37px; padding: 0 11px; border-radius: 8px;
        background: #f5f9f7; border: 1.5px solid #b6cabf; color: #081813;
        font-size: 12.5px; font-weight: 700; display: flex; align-items: center;
        justify-content: space-between; gap: 8px; text-align: right;
      }
      .m1b-select.is-open .m1b-select-trigger { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.16); }
      .m1b-select-trigger:disabled { background: #edf2ef; color: #5b7167; cursor: not-allowed; }
      .m1b-select-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .m1b-select-caret { font-size: 11px; color: var(--emerald-800); transition: transform 150ms ease; }
      .m1b-select.is-open .m1b-select-caret { transform: rotate(180deg); }
      .m1b-select-menu {
        position: absolute; top: calc(100% + 5px); right: 0; min-width: 100%; max-width: 340px;
        max-height: 240px; overflow-y: auto; z-index: 250; display: none; flex-direction: column; gap: 2px;
        background: #ffffff; border: 1px solid var(--border-strong); border-radius: 10px; padding: 5px;
        box-shadow: 0 14px 36px rgba(9, 33, 27, 0.2), 0 0 0 1px rgba(13, 47, 38, 0.1);
      }
      .m1b-select.is-open .m1b-select-menu { display: flex; }
      .m1b-select-opt {
        width: 100%; padding: 8px 10px; border-radius: 7px; text-align: right;
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        font-size: 12.5px; font-weight: 700; color: var(--ink-900);
      }
      .m1b-select-opt:hover { background: var(--emerald-50); color: var(--emerald-800); }
      .m1b-select-opt.is-selected { background: var(--emerald-100); color: var(--emerald-900); }
      .m1b-select-opt-sub { font-size: 10.5px; font-weight: 600; color: var(--ink-500); display: block; }

      /* Kebab & Smart Modal */
      .m1b-kebab-btn {
        width: 28px; height: 28px; border-radius: 7px; border: 1px solid var(--border-strong);
        background: #ffffff; color: var(--emerald-900); display: inline-flex; align-items: center; justify-content: center;
      }
      .m1b-kebab-btn:hover, .m1b-kebab-btn.is-open { background: var(--emerald-800); border-color: var(--emerald-900); color: var(--gold-400); }
      .m1b-kebab-float {
        position: fixed; z-index: 270; display: none; flex-direction: column; gap: 3px;
        min-width: 185px; padding: 6px; background: #ffffff; border: 1px solid var(--border-strong);
        border-radius: 10px; box-shadow: 0 14px 36px rgba(9, 33, 27, 0.22), 0 0 0 1px rgba(13, 47, 38, 0.1);
      }
      .m1b-kebab-float.is-open { display: flex; }
      .m1b-kebab-item {
        width: 100%; padding: 7px 10px; border-radius: 7px; font-size: 12px; font-weight: 700;
        color: var(--ink-900); display: flex; align-items: center; gap: 8px; text-align: right;
      }
      .m1b-kebab-item:hover { background: var(--emerald-50); color: var(--emerald-800); }
      .m1b-kebab-item.is-gold:hover { background: var(--gold-100); color: #7a580e; }
      .m1b-kebab-item.is-danger { color: var(--danger-700); }
      .m1b-kebab-item.is-danger:hover { background: var(--danger-100); }

      .m1b-modal-backdrop {
        position: fixed; inset: 0; background: rgba(7, 25, 20, 0.62); backdrop-filter: blur(3px);
        z-index: 230; display: none; align-items: center; justify-content: center; padding: 16px;
      }
      .m1b-modal-backdrop.is-open { display: flex; }
      .m1b-modal-win {
        width: 100%; max-width: 780px; max-height: calc(100dvh - 34px); background: #ffffff;
        border-radius: 13px; border: 1px solid rgba(197, 159, 99, 0.52);
        box-shadow: 0 22px 60px rgba(7, 25, 20, 0.36); display: flex; flex-direction: column; overflow: hidden;
      }
      .m1b-modal-win.is-sm { max-width: 520px; }
      .m1b-modal-win.is-shake { animation: m1bShake 280ms ease; }
      .m1b-modal-head {
        padding: 13px 18px; background: linear-gradient(90deg, #081e18, #0d2f26 50%, #144235);
        color: #f7fbf9; display: flex; align-items: center; justify-content: space-between; gap: 12px;
      }
      .m1b-modal-head h3 { font-size: 15px; font-weight: 800; margin: 0; }
      .m1b-modal-head-sub { font-size: 11px; color: #c7ddd3; font-weight: 600; }
      .m1b-modal-x {
        width: 30px; height: 30px; border-radius: 8px; background: rgba(255,255,255,0.1);
        color: #ffffff; border: 1px solid rgba(255,255,255,0.18); display: inline-flex; align-items: center; justify-content: center; font-size: 16px;
      }
      .m1b-modal-body { padding: 16px 18px; overflow-y: auto; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 13px; }
      .m1b-modal-foot {
        padding: 11px 18px; border-top: 1px solid var(--border); background: var(--surface-subtle);
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }
      .m1b-err-banner {
        display: none; background: var(--danger-100); border: 1px solid #f5bcbc; color: var(--danger-700);
        border-radius: 9px; padding: 10px 13px; font-size: 12.5px; font-weight: 700; line-height: 1.55;
      }
      .m1b-err-banner.is-show { display: block; }
      .m1b-dirty-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--gold-500); display: inline-block; }

      @keyframes m1bShake {
        0%, 100% { transform: translateX(0); }
        25% { transform: translateX(-6px); }
        50% { transform: translateX(6px); }
        75% { transform: translateX(-3px); }
      }
      @media (max-width: 1120px) {
        .m1b-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .m1b-perm-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .m1b-cell-name, .m1b-cell-sub { max-width: 155px; }
      }
      @media (max-width: 720px) {
        .m1b-c-4, .m1b-c-6 { grid-column: span 12; }
        .m1b-perm-grid { grid-template-columns: 1fr; }
        .m1b-hide-sm { display: none; }
      }
      @media (max-width: 520px) {
        .m1b-kpi-grid { grid-template-columns: 1fr; }
        .m1b-hide-xs { display: none; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. BUILD 46 PERMISSIONS CATALOG, VALIDATORS & DB HYDRATION
   * ========================================================================= */
  const PERM_CATALOG = [
    { code: 'org', label: 'المنشأة والفروع' },
    { code: 'users', label: 'إدارة المستخدمين' },
    { code: 'roles', label: 'الأدوار والإسنادات' },
    { code: 'catalog', label: 'الكتالوج والنشر' },
    { code: 'bookings', label: 'طلبات الحجز' },
    { code: 'confirm', label: 'تأكيد الحجوزات' },
    { code: 'documents', label: 'الوثائق' },
    { code: 'operations', label: 'تشغيل المناسبات' },
    { code: 'inspect', label: 'الفحص والاستلام' },
    { code: 'suppliers', label: 'إدارة الموردين' },
    { code: 'finance', label: 'تسجيل الحركات المالية' },
    { code: 'approve', label: 'الاعتماد' },
    { code: 'pay', label: 'تنفيذ الصرف' },
    { code: 'reports', label: 'التقارير' },
    { code: 'audit', label: 'سجل التدقيق' },
    { code: 'settings', label: 'الإعدادات والنسخ' },
    { code: 'portal', label: 'بوابة المورد' }
  ];
  const VALID_PERMS = new Set(PERM_CATALOG.map(p => p.code));

  const CURRENT_USER_ID = 'USR-OWNER-01'; // Simulates logged-in Owner for self-suspend guard

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function nowIso() { return new Date().toISOString(); }
  function uid(prefix) { return prefix + '-' + Math.random().toString(16).slice(2, 8).toUpperCase(); }

  function validateLabel(val, maxLen, required) {
    const s = String(val == null ? '' : val).trim();
    if (!s) {
      if (required) throw new Error(`أدخل نصاً صالحاً لا يتجاوز ${maxLen} حرفاً.`);
      return '';
    }
    if (s.length > maxLen || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)) {
      throw new Error(`أدخل نصاً صالحاً لا يتجاوز ${maxLen} حرفاً.`);
    }
    return s;
  }

  function validateRoleCode(raw) {
    let code = String(raw == null ? '' : raw).trim().toUpperCase();
    if (!code) code = 'RL-' + Math.random().toString(16).slice(2, 8).toUpperCase();
    if (code.length > 31 || !/^[A-Z0-9]{1,12}[A-Z0-9_-]{0,19}$/.test(code)) {
      throw new Error('الرمز يتطلب أحرفًا لاتينية أو أرقامًا.');
    }
    return code;
  }

  function normalizeInviteEmail(raw) {
    let s = String(raw == null ? '' : raw).trim().toLowerCase();
    if (!s || s.length > 254) throw new Error('أدخل عنوان بريد إلكتروني صالحاً.');
    if (/^[a-z0-9][a-z0-9_.-]{2,63}$/.test(s)) {
      s = s + '@local.mrasim.invalid';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) {
      throw new Error('أدخل عنوان بريد إلكتروني صالحاً.');
    }
    return s;
  }

  function normalizePhone(raw) {
    let s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    s = s.replace(/[ ()-]/g, '');
    if (/^7\d{8}$/.test(s)) s = '+967' + s;
    if (!/^\+[1-9]\d{7,14}$/.test(s)) {
      throw new Error('أدخل رقم هاتف صالحاً مع رمز الدولة.');
    }
    return s;
  }

  function isSuppliersModuleEnabled() {
    const db = API.db.getAll();
    const org = (db.org_units || []).find(u => u.unit_kind === 'ORG');
    if (org && org.booking_policy && org.booking_policy.modules && typeof org.booking_policy.modules.suppliers === 'boolean') {
      return org.booking_policy.modules.suppliers;
    }
    return !(db.meta && db.meta.modulesEnabled && db.meta.modulesEnabled.suppliers === false);
  }

  function isCustomersModuleEnabled() {
    const db = API.db.getAll();
    const org = (db.org_units || []).find(u => u.unit_kind === 'ORG');
    if (org && org.booking_policy && org.booking_policy.modules && typeof org.booking_policy.modules.customers === 'boolean') {
      return org.booking_policy.modules.customers;
    }
    return !(db.meta && db.meta.modulesEnabled && db.meta.modulesEnabled.customers === false);
  }

  function getUnitsList() {
    const units = API.db.get('org_units');
    return units.map(u => ({
      id: u.id,
      kind: u.unit_kind || (u.parent_id ? 'BRANCH' : 'ORG'),
      code: u.unit_code || u.code || u.id,
      name: u.display_name || u.name || u.id,
      state: u.state || u.status || 'ACTIVE'
    }));
  }

  function logAudit(action, target, summary) {
    const db = API.db.getAll();
    const list = Array.isArray(db.audit_events) ? db.audit_events : [];
    list.unshift({
      id: 'AUD-' + Date.now().toString(36).toUpperCase(),
      action, target, summary,
      actor_role: API.getState().roleId,
      created_at: nowIso()
    });
    db.audit_events = list.slice(0, 40);
  }

  function hydrateMod1BData() {
    if (window.MRASIM_PRODUCTION_SQL) return;
    const db = API.db.getAll();
    let changed = false;

    if (!Array.isArray(db.roles) || db.roles.length === 0) {
      db.roles = [
        { id: 'RL-OWNER', role_code: 'OWNER', label: 'مالك المنشأة', audience: 'STAFF', scope_allowed: 'WITH_SUBTREE', unit_kind_allowed: 'ORG', seat_limit: 2, state: 'ACTIVE', is_protected: 1, description: 'صلاحية شاملة محمية على مستوى المنشأة والفروع.', row_version: 1 },
        { id: 'RL-BOOK', role_code: 'BOOKINGS_MGR', label: 'مسؤول الحجوزات والاستقبال', audience: 'STAFF', scope_allowed: 'WITH_SUBTREE', unit_kind_allowed: 'BOTH', seat_limit: 5, state: 'ACTIVE', is_protected: 0, description: 'إدارة التقويم والحجوزات والعملاء وعروض الأسعار.', row_version: 1 },
        { id: 'RL-FIN', role_code: 'FINANCE_OFF', label: 'المحاسب والخزينة', audience: 'STAFF', scope_allowed: 'UNIT_ONLY', unit_kind_allowed: 'BRANCH', seat_limit: 1, state: 'ACTIVE', is_protected: 0, description: 'تسجيل الفواتير وسندات القبض والصرف ضمن الفرع فقط (مقعد واحد لاختبار حارس المقاعد).', row_version: 1 },
        { id: 'RL-SUP', role_code: 'SUPPLIER_PORTAL', label: 'حساب بوابة المورد', audience: 'SUPPLIER', scope_allowed: 'UNIT_ONLY', unit_kind_allowed: 'BOTH', seat_limit: 20, state: 'ACTIVE', is_protected: 0, description: 'وصول معزول لبوابة الموردين لمتابعة أوامر العمل والتكليفات فقط.', row_version: 1 }
      ];
      changed = true;
    }

    if (!Array.isArray(db.role_permissions) || db.role_permissions.length === 0) {
      const rp = [];
      const addPerms = (roleId, codes) => codes.forEach(c => rp.push({ id: uid('RP'), role_id: roleId, permission_code: c, state: 'ENABLED' }));
      addPerms('RL-OWNER', PERM_CATALOG.filter(p => p.code !== 'portal').map(p => p.code));
      addPerms('RL-BOOK', ['catalog', 'bookings', 'confirm', 'documents']);
      addPerms('RL-FIN', ['finance', 'approve', 'pay', 'reports', 'documents']);
      addPerms('RL-SUP', ['portal']);
      db.role_permissions = rp;
      changed = true;
    }

    if (!Array.isArray(db.suppliers) || db.suppliers.length === 0) {
      db.suppliers = [
        { id: 'SUP-01', code: 'SUP-CAT-01', name: 'مؤسسة الذوق الملكي للضيافة', state: 'ACTIVE', managing_unit_id: 'BR-SAN' },
        { id: 'SUP-02', code: 'SUP-AUD-02', name: 'أضواء الخليج للصوتيات والإضاءة', state: 'ACTIVE', managing_unit_id: 'BR-ADN' }
      ];
      changed = true;
    }

    if (!Array.isArray(db.users) || db.users.length === 0) {
      db.users = [
        { id: CURRENT_USER_ID, display_name: 'أسامة دماج (المالك)', email_normalized: 'osama@mrasim-erp.com', phone_e164: '+967770001001', state: 'ACTIVE', auth_epoch: 1, row_version: 1, created_at: nowIso() },
        { id: 'USR-BOOK-01', display_name: 'خالد الشيباني', email_normalized: 'khaled@mrasim-erp.com', phone_e164: '+967771234501', state: 'ACTIVE', auth_epoch: 1, row_version: 1, created_at: nowIso() },
        { id: 'USR-FIN-01', display_name: 'سارة العريقي', email_normalized: 'sara.fin@mrasim-erp.com', phone_e164: '+967772345602', state: 'ACTIVE', auth_epoch: 1, row_version: 1, created_at: nowIso() },
        { id: 'USR-INV-01', display_name: 'ماجد المقطري', email_normalized: 'majed.ops@local.mrasim.invalid', phone_e164: '+967773456703', state: 'INVITED', auth_epoch: 1, row_version: 1, created_at: nowIso() }
      ];
      changed = true;
    }

    if (!Array.isArray(db.role_grants) || db.role_grants.length === 0) {
      const units = getUnitsList();
      const orgUnit = units.find(u => u.kind === 'ORG') || units[0];
      const brSan = units.find(u => u.id === 'BR-SAN') || units[0];
      db.role_grants = [
        { id: 'GR-OWNER-01', user_id: CURRENT_USER_ID, role_id: 'RL-OWNER', unit_id: orgUnit ? orgUnit.id : 'ORG-ROOT', audience: 'STAFF', supplier_id: null, scope_mode: 'SUBTREE', seat_no: 1, valid_from: nowIso(), valid_to: null, state: 'ACTIVE', reason: 'التأسيس الأولي للمالك', row_version: 1 },
        { id: 'GR-BOOK-01', user_id: 'USR-BOOK-01', role_id: 'RL-BOOK', unit_id: brSan ? brSan.id : 'BR-SAN', audience: 'STAFF', supplier_id: null, scope_mode: 'SUBTREE', seat_no: 1, valid_from: nowIso(), valid_to: null, state: 'ACTIVE', reason: 'مسؤول استقبال صنعاء وفروعها', row_version: 1 },
        { id: 'GR-FIN-01', user_id: 'USR-FIN-01', role_id: 'RL-FIN', unit_id: brSan ? brSan.id : 'BR-SAN', audience: 'STAFF', supplier_id: null, scope_mode: 'UNIT', seat_no: 1, valid_from: nowIso(), valid_to: null, state: 'ACTIVE', reason: 'محاسب فرع صنعاء (يشغل المقعد 1/1)', row_version: 1 },
        { id: 'GR-INV-01', user_id: 'USR-INV-01', role_id: 'RL-BOOK', unit_id: brSan ? brSan.id : 'BR-SAN', audience: 'STAFF', supplier_id: null, scope_mode: 'UNIT', seat_no: 2, valid_from: nowIso(), valid_to: null, state: 'PENDING', reason: 'إسناد معلق بانتظار قبول الدعوة', row_version: 1 }
      ];
      changed = true;
    }

    if (changed) API.db.replaceAll(db);
  }

  function getEnabledRolePerms(roleId) {
    return API.db.get('role_permissions')
      .filter(rp => rp.role_id === roleId && rp.state === 'ENABLED')
      .map(rp => rp.permission_code);
  }

  function countActiveRoleSeats(roleId, unitId) {
    const now = nowIso();
    return API.db.get('role_grants').filter(g =>
      g.role_id === roleId &&
      (!unitId || g.unit_id === unitId) &&
      g.state === 'ACTIVE' &&
      (!g.valid_to || g.valid_to > now)
    ).length;
  }

  /* =========================================================================
   * 3. SHARED UI PRIMITIVES (Custom Select, Singleton Kebab, Smart Modal)
   * ========================================================================= */
  const KEBAB_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
  const SEARCH_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

  let kebabEl = document.getElementById('m1bKebabFloat');
  if (!kebabEl) {
    kebabEl = document.createElement('div');
    kebabEl.id = 'm1bKebabFloat';
    kebabEl.className = 'm1b-kebab-float';
    kebabEl.setAttribute('role', 'menu');
    document.body.appendChild(kebabEl);
  }
  let activeKebabBtn = null;

  function closePopovers() {
    document.querySelectorAll('.m1b-select.is-open').forEach(el => el.classList.remove('is-open'));
    if (kebabEl) kebabEl.classList.remove('is-open');
    if (activeKebabBtn) { activeKebabBtn.classList.remove('is-open'); activeKebabBtn = null; }
  }
  document.addEventListener('click', closePopovers);
  window.addEventListener('scroll', closePopovers, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePopovers(); });

  function openKebab(anchorBtn, actions) {
    if (activeKebabBtn === anchorBtn && kebabEl.classList.contains('is-open')) { closePopovers(); return; }
    closePopovers();
    kebabEl.innerHTML = '';
    actions.forEach(act => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'm1b-kebab-item ' + (act.cls || '');
      btn.innerHTML = `<span>${act.icon || '•'}</span><span>${esc(act.label)}</span>`;
      btn.addEventListener('click', (ev) => { ev.stopPropagation(); closePopovers(); act.onClick(); });
      kebabEl.appendChild(btn);
    });
    kebabEl.classList.add('is-open');
    anchorBtn.classList.add('is-open');
    activeKebabBtn = anchorBtn;

    const r = anchorBtn.getBoundingClientRect();
    const mw = kebabEl.offsetWidth || 185;
    const mh = kebabEl.offsetHeight || 120;
    let left = r.right + 6;
    if (left + mw > window.innerWidth - 10) left = r.left - mw - 6;
    if (left < 10) left = 10;
    let top = Math.max(10, Math.min(window.innerHeight - mh - 10, r.top + (r.height - mh) / 2));
    kebabEl.style.left = left + 'px';
    kebabEl.style.top = top + 'px';
  }

  function createSelect({ options, value, placeholder, disabled, onChange }) {
    const wrap = document.createElement('div');
    wrap.className = 'm1b-select';
    const current = options.find(o => String(o.value) === String(value));
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'm1b-select-trigger';
    trigger.disabled = Boolean(disabled);
    trigger.innerHTML = `<span class="m1b-select-label">${esc(current ? current.label : (placeholder || 'اختر...'))}</span><span class="m1b-select-caret">▾</span>`;

    const menu = document.createElement('div');
    menu.className = 'm1b-select-menu';
    options.forEach(opt => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'm1b-select-opt' + (String(opt.value) === String(value) ? ' is-selected' : '');
      item.innerHTML = `<span><span>${esc(opt.label)}</span>${opt.sub ? `<span class="m1b-select-opt-sub">${esc(opt.sub)}</span>` : ''}</span>${String(opt.value) === String(value) ? '<span style="color:var(--emerald-700);">✓</span>' : ''}`;
      item.addEventListener('click', (ev) => {
        ev.stopPropagation();
        wrap.classList.remove('is-open');
        if (onChange) onChange(opt.value, opt);
      });
      menu.appendChild(item);
    });
    trigger.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const wasOpen = wrap.classList.contains('is-open');
      closePopovers();
      if (!wasOpen) wrap.classList.add('is-open');
    });
    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    return wrap;
  }

  let modalBackdrop = document.getElementById('m1bSmartModal');
  if (!modalBackdrop) {
    modalBackdrop = document.createElement('div');
    modalBackdrop.id = 'm1bSmartModal';
    modalBackdrop.className = 'm1b-modal-backdrop';
    document.body.appendChild(modalBackdrop);
  }
  let modalState = { dirty: false, isCreateEmpty: null };

  function closeModal() {
    modalBackdrop.classList.remove('is-open');
    modalBackdrop.innerHTML = '';
    modalState = { dirty: false, isCreateEmpty: null };
  }

  modalBackdrop.addEventListener('click', (ev) => {
    if (ev.target !== modalBackdrop) return;
    const canCloseClean = !modalState.dirty || (typeof modalState.isCreateEmpty === 'function' && modalState.isCreateEmpty());
    if (canCloseClean) {
      closeModal();
    } else {
      const win = modalBackdrop.querySelector('.m1b-modal-win');
      if (win) { win.classList.remove('is-shake'); void win.offsetWidth; win.classList.add('is-shake'); }
      API.toast('النافذة تحتوي على بيانات غير محفوظة — استخدم زر الإلغاء أو الحفظ.');
    }
  });

  function openModal({ title, subtitle, compact, renderBody, onSubmit, submitLabel, isCreateEmpty }) {
    modalState = { dirty: false, isCreateEmpty: isCreateEmpty || null };
    modalBackdrop.innerHTML = `
      <div class="m1b-modal-win ${compact ? 'is-sm' : ''}" role="dialog" aria-modal="true">
        <div class="m1b-modal-head">
          <div>
            <h3>${esc(title)}</h3>
            ${subtitle ? `<div class="m1b-modal-head-sub">${esc(subtitle)}</div>` : ''}
          </div>
          <button type="button" class="m1b-modal-x" id="m1bMClose">×</button>
        </div>
        <div class="m1b-modal-body" id="m1bMBody">
          <div class="m1b-err-banner" id="m1bMErr"></div>
        </div>
        <div class="m1b-modal-foot">
          <span class="m1b-hint" id="m1bMHint">النقر خارج النافذة يغلقها تلقائياً طالما لم تُعدّل البيانات.</span>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" class="btn btn-outline" id="m1bMCancel" style="height:35px;">إلغاء</button>
            ${onSubmit ? `<button type="button" class="btn btn-primary" id="m1bMSave" style="height:35px;">${esc(submitLabel || 'حفظ')}</button>` : ''}
          </div>
        </div>
      </div>
    `;
    const bodyEl = modalBackdrop.querySelector('#m1bMBody');
    const errEl = modalBackdrop.querySelector('#m1bMErr');
    const hintEl = modalBackdrop.querySelector('#m1bMHint');
    const markDirty = () => {
      modalState.dirty = true;
      if (hintEl) hintEl.innerHTML = '<span class="m1b-dirty-dot"></span> تعديلات غير محفوظة — الإغلاق الخارجي محمي.';
    };
    const showErr = (msg) => { errEl.textContent = msg; errEl.classList.add('is-show'); bodyEl.scrollTop = 0; API.toast(msg); };

    renderBody(bodyEl, { markDirty, showErr });

    modalBackdrop.querySelector('#m1bMClose').addEventListener('click', closeModal);
    modalBackdrop.querySelector('#m1bMCancel').addEventListener('click', closeModal);
    const saveBtn = modalBackdrop.querySelector('#m1bMSave');
    if (saveBtn && onSubmit) {
      saveBtn.addEventListener('click', () => {
        errEl.classList.remove('is-show');
        try { onSubmit({ close: closeModal, showErr }); } catch (err) { showErr(err.message || 'تعذّر الحفظ.'); }
      });
    }
    modalBackdrop.classList.add('is-open');
  }

  function copyTextSafe(txt) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(() => {});
      } else {
        const ta = document.createElement('textarea');
        ta.value = txt; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); document.body.removeChild(ta);
      }
      API.toast('تم نسخ رابط الدعوة إلى الحافظة.');
    } catch (e) { API.toast('رابط الدعوة جاهز للنسخ.'); }
  }

  /* =========================================================================
   * 4. SCREEN 4: roles (الأدوار والصلاحيات)
   * ========================================================================= */
  const rolesUi = { q: '', audience: 'ALL' };

  function openRoleModal(existing, onDone) {
    if (existing && existing.is_protected) {
      API.toast('دور مالك المنشأة محمي.');
      return;
    }
    const isEdit = Boolean(existing);
    const form = isEdit ? {
      label: existing.label,
      role_code: existing.role_code,
      audience: existing.audience,
      scope_allowed: existing.scope_allowed,
      unit_kind_allowed: existing.unit_kind_allowed,
      seat_limit: existing.seat_limit != null ? String(existing.seat_limit) : '',
      state: existing.state,
      description: existing.description || '',
      perms: new Set(getEnabledRolePerms(existing.id))
    } : {
      label: '',
      role_code: '',
      audience: 'STAFF',
      scope_allowed: 'UNIT_ONLY',
      unit_kind_allowed: 'BOTH',
      seat_limit: '',
      state: 'ACTIVE',
      description: '',
      perms: new Set(['bookings'])
    };

    openModal({
      title: isEdit ? `تعديل الدور وأذوناته · ${existing.role_code}` : 'إضافة دور وظيفي جديد',
      subtitle: 'توزيع الصلاحيات الـ 17 وقواعد النطاق وحد المقاعد وفق Build 46.',
      submitLabel: isEdit ? 'حفظ التعديلات' : 'إنشاء الدور',
      isCreateEmpty: () => !isEdit && !form.label.trim() && !form.role_code.trim() && !form.description.trim(),
      renderBody: (bodyEl, { markDirty }) => {
        const grid = document.createElement('div');
        grid.className = 'm1b-fg-12';
        grid.innerHTML = `
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>اسم الدور<span class="m1b-req">*</span></span><span class="m1b-hint">حتى 120 حرفاً</span></label>
            <input type="text" class="m1b-input" id="rf_label" maxlength="120" value="${esc(form.label)}" placeholder="مثال: مشرف تشغيل المناسبات" />
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>رمز الدور<span class="m1b-req">*</span></span><span class="m1b-hint">${isEdit ? 'ثابت بعد الإنشاء' : 'أحرف لاتينية وأرقام'}</span></label>
            <input type="text" class="m1b-input m1b-mono" id="rf_code" maxlength="31" value="${esc(form.role_code)}" placeholder="OPS_SUPERVISOR" ${isEdit ? 'readonly' : ''} />
          </div>
          <div class="m1b-field m1b-c-4">
            <label class="m1b-label"><span>الجمهور</span></label>
            <div id="rf_aud_m"></div>
          </div>
          <div class="m1b-field m1b-c-4">
            <label class="m1b-label"><span>النطاق المسموح</span></label>
            <div id="rf_scope_m"></div>
          </div>
          <div class="m1b-field m1b-c-4">
            <label class="m1b-label"><span>نوع الوحدة</span></label>
            <div id="rf_kind_m"></div>
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>حد المقاعد</span><span class="m1b-hint">1 إلى 1000 (فارغ = مفتوح)</span></label>
            <input type="number" class="m1b-input m1b-mono" id="rf_seat" min="1" max="1000" step="1" value="${esc(form.seat_limit)}" placeholder="مفتوحة" />
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>حالة الدور</span></label>
            <div id="rf_state_m"></div>
          </div>
          <div class="m1b-field m1b-c-12">
            <label class="m1b-label"><span>مسؤولية الدور</span><span class="m1b-hint">حتى 500 حرف</span></label>
            <textarea class="m1b-textarea" id="rf_desc" maxlength="500" placeholder="وصف مختصر لنطاق مسؤولية هذا الدور...">${esc(form.description)}</textarea>
          </div>
          <div class="m1b-field m1b-c-12">
            <label class="m1b-label"><span>أذونات الدور (17 صلاحية)</span><span class="m1b-hint" id="rf_perm_count">${form.perms.size} محددة</span></label>
            <div class="m1b-perm-grid" id="rf_perm_grid"></div>
          </div>
        `;
        bodyEl.appendChild(grid);

        const renderSelects = () => {
          const m1 = grid.querySelector('#rf_aud_m'); m1.innerHTML = '';
          m1.appendChild(createSelect({
            options: [{ value: 'STAFF', label: 'موظفون (STAFF)' }, { value: 'SUPPLIER', label: 'موردون (SUPPLIER)' }],
            value: form.audience, disabled: isEdit,
            onChange: (v) => {
              form.audience = v;
              if (v === 'SUPPLIER') form.perms = new Set(['portal']);
              markDirty(); renderSelects(); renderPerms();
            }
          }));
          const m2 = grid.querySelector('#rf_scope_m'); m2.innerHTML = '';
          m2.appendChild(createSelect({
            options: [{ value: 'UNIT_ONLY', label: 'الوحدة فقط' }, { value: 'WITH_SUBTREE', label: 'السماح بالوحدات التابعة' }],
            value: form.scope_allowed,
            onChange: (v) => { form.scope_allowed = v; markDirty(); renderSelects(); }
          }));
          const m3 = grid.querySelector('#rf_kind_m'); m3.innerHTML = '';
          m3.appendChild(createSelect({
            options: [{ value: 'BOTH', label: 'المنشأة والفروع' }, { value: 'ORG', label: 'المنشأة فقط' }, { value: 'BRANCH', label: 'الفروع فقط' }],
            value: form.unit_kind_allowed,
            onChange: (v) => { form.unit_kind_allowed = v; markDirty(); renderSelects(); }
          }));
          const m4 = grid.querySelector('#rf_state_m'); m4.innerHTML = '';
          m4.appendChild(createSelect({
            options: [{ value: 'ACTIVE', label: 'نشط' }, { value: 'DISABLED', label: 'معطّل' }, { value: 'ARCHIVED', label: 'مؤرشف' }],
            value: form.state,
            onChange: (v) => { form.state = v; markDirty(); renderSelects(); }
          }));
        };

        const renderPerms = () => {
          const pg = grid.querySelector('#rf_perm_grid');
          grid.querySelector('#rf_perm_count').textContent = `${form.perms.size} محددة`;
          pg.innerHTML = PERM_CATALOG.map(p => `
            <button type="button" class="m1b-perm-chip ${form.perms.has(p.code) ? 'is-on' : ''}" data-pcode="${p.code}">
              <span>${esc(p.label)}</span>
              <span class="m1b-perm-code">${p.code}</span>
            </button>
          `).join('');
          pg.querySelectorAll('[data-pcode]').forEach(btn => {
            btn.addEventListener('click', () => {
              const c = btn.getAttribute('data-pcode');
              if (form.perms.has(c)) form.perms.delete(c); else form.perms.add(c);
              markDirty(); renderPerms();
            });
          });
        };

        renderSelects();
        renderPerms();
        [['rf_label', 'label'], ['rf_code', 'role_code'], ['rf_seat', 'seat_limit'], ['rf_desc', 'description']].forEach(([id, k]) => {
          const el = grid.querySelector('#' + id);
          if (el) el.addEventListener('input', () => { form[k] = el.value; markDirty(); });
        });
      },
      onSubmit: ({ close }) => {
        const db = API.db.getAll();
        const label = validateLabel(form.label, 120, true);
        const desc = validateLabel(form.description, 500, false);
        let seatLimit = null;
        if (String(form.seat_limit).trim() !== '') {
          if (!/^\d+$/.test(String(form.seat_limit).trim())) throw new Error('القيمة العددية خارج النطاق المسموح.');
          seatLimit = parseInt(form.seat_limit, 10);
          if (seatLimit < 1 || seatLimit > 1000) throw new Error('القيمة العددية خارج النطاق المسموح.');
        }

        const permsArr = Array.from(form.perms);
        if (permsArr.some(c => !VALID_PERMS.has(c))) throw new Error('الأذونات المحددة غير صالحة.');
        if (form.audience === 'SUPPLIER') {
          if (!isSuppliersModuleEnabled()) throw new Error('وحدة الموردين غير مفعلة؛ استخدم التنفيذ الداخلي.');
          if (permsArr.some(c => c !== 'portal')) throw new Error('إذن المورد مقصور على حسابه.');
        }

        let roleId;
        if (isEdit) {
          const target = db.roles.find(r => r.id === existing.id);
          if (!target) throw new Error('الدور غير موجود.');
          if (target.is_protected) throw new Error('دور مالك المنشأة محمي.');
          target.label = label;
          target.scope_allowed = form.scope_allowed;
          target.unit_kind_allowed = form.unit_kind_allowed;
          target.seat_limit = seatLimit;
          target.state = form.state;
          target.description = desc;
          target.row_version = (target.row_version || 1) + 1;
          roleId = target.id;
          logAudit('role.save', target.role_code, `تحديث الدور «${label}» (${permsArr.length} أذونات)`);
        } else {
          const code = validateRoleCode(form.role_code);
          if (db.roles.some(r => r.role_code.toUpperCase() === code)) throw new Error('رمز الدور مستخدم مسبقاً.');
          roleId = uid('RL');
          db.roles.push({
            id: roleId, role_code: code, label, audience: form.audience,
            scope_allowed: form.scope_allowed, unit_kind_allowed: form.unit_kind_allowed,
            seat_limit: seatLimit, state: form.state, is_protected: 0, description: desc, row_version: 1
          });
          logAudit('role.save', code, `إنشاء دور جديد «${label}»`);
        }

        // Sync role_permissions
        db.role_permissions = (db.role_permissions || []).filter(rp => rp.role_id !== roleId);
        permsArr.forEach(c => db.role_permissions.push({ id: uid('RP'), role_id: roleId, permission_code: c, state: 'ENABLED' }));

        API.db.replaceAll(db);
        close();
        API.toast('تم حفظ الدور وأذوناته بنجاح.');
        if (onDone) onDone();
      }
    });
  }

  function renderRoles(container, ctx) {
    hydrateMod1BData();
    const roles = API.db.get('roles');
    const canManage = API.can('roles');
    const supEnabled = isSuppliersModuleEnabled();

    if (ctx && ctx.actionsSlot && canManage) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = '+ إضافة دور';
      btn.addEventListener('click', () => openRoleModal(null, () => renderRoles(container, ctx)));
      ctx.actionsSlot.appendChild(btn);
    }

    const activeCount = roles.filter(r => r.state === 'ACTIVE').length;
    const staffCount = roles.filter(r => r.audience === 'STAFF').length;
    const supCount = roles.filter(r => r.audience === 'SUPPLIER').length;
    const activeGrantsTotal = API.db.get('role_grants').filter(g => g.state === 'ACTIVE').length;

    container.innerHTML = `
      <div class="m1b-wrap">
        <div class="m1b-kpi-grid">
          <div class="m1b-kpi">
            <span class="m1b-kpi-label">إجمالي الأدوار</span>
            <span class="m1b-kpi-val">${roles.length}</span>
            <span class="m1b-kpi-meta">${staffCount} للموظفين · ${supCount} للموردين</span>
          </div>
          <div class="m1b-kpi is-ok">
            <span class="m1b-kpi-label">الأدوار النشطة</span>
            <span class="m1b-kpi-val">${activeCount}</span>
            <span class="m1b-kpi-meta">متاحة للإسناد الفوري</span>
          </div>
          <div class="m1b-kpi is-gold">
            <span class="m1b-kpi-label">كتالوج الأذونات</span>
            <span class="m1b-kpi-val">${PERM_CATALOG.length}</span>
            <span class="m1b-kpi-meta">صلاحية معتمدة (بما فيها portal)</span>
          </div>
          <div class="m1b-kpi is-info">
            <span class="m1b-kpi-label">المقاعد المشغولة حالياً</span>
            <span class="m1b-kpi-val">${activeGrantsTotal}</span>
            <span class="m1b-kpi-meta">عبر جميع الوحدات والفروع</span>
          </div>
        </div>

        <div class="m1b-toolbar">
          <div class="m1b-toolbar-right">
            <div class="m1b-search-box">
              <span class="m1b-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m1bRoleSearch" value="${esc(rolesUi.q)}" placeholder="بحث باسم الدور أو الرمز أو الوصف..." />
            </div>
            <div id="m1bRoleAudFilter" style="width:175px;"></div>
          </div>
          <div class="m1b-toolbar-left">
            ${!ctx?.actionsSlot && canManage ? '<button type="button" class="btn btn-primary" id="m1bRoleAddFallback" style="height:36px;">+ إضافة دور</button>' : ''}
          </div>
        </div>

        <div class="m1b-panel">
          <div class="m1b-table-wrap">
            <table class="m1b-table">
              <thead>
                <tr>
                  <th>الدور والرمز</th>
                  <th>الجمهور</th>
                  <th class="m1b-hide-sm">النطاق والوحدة</th>
                  <th class="m1b-hide-xs">الأذونات</th>
                  <th>المقاعد</th>
                  <th>الحالة</th>
                  <th style="width:42px;text-align:center;"></th>
                </tr>
              </thead>
              <tbody id="m1bRolesTbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    const audOpts = [{ value: 'ALL', label: 'كل الجمهور' }, { value: 'STAFF', label: 'موظفون فقط' }];
    if (supEnabled) audOpts.push({ value: 'SUPPLIER', label: 'موردون فقط' });
    container.querySelector('#m1bRoleAudFilter').appendChild(createSelect({
      options: audOpts, value: rolesUi.audience,
      onChange: (v) => { rolesUi.audience = v; renderRows(); }
    }));

    const addFb = container.querySelector('#m1bRoleAddFallback');
    if (addFb) addFb.addEventListener('click', () => openRoleModal(null, () => renderRoles(container, ctx)));

    const searchInp = container.querySelector('#m1bRoleSearch');
    searchInp.addEventListener('input', () => { rolesUi.q = searchInp.value; renderRows(); });

    function renderRows() {
      const qN = REG.normalizeArabic(rolesUi.q);
      const list = roles.filter(r => {
        if (rolesUi.audience !== 'ALL' && r.audience !== rolesUi.audience) return false;
        if (!qN) return true;
        return REG.normalizeArabic(`${r.label} ${r.role_code} ${r.description || ''}`).includes(qN);
      });
      const tbody = container.querySelector('#m1bRolesTbody');
      tbody.innerHTML = list.length ? list.map(r => {
        const perms = getEnabledRolePerms(r.id);
        const usedSeats = countActiveRoleSeats(r.id);
        const stCls = r.state === 'ACTIVE' ? 'm1b-badge-ok' : r.state === 'DISABLED' ? 'm1b-badge-warn' : 'm1b-badge-err';
        const stLbl = r.state === 'ACTIVE' ? 'نشط' : r.state === 'DISABLED' ? 'معطّل' : 'مؤرشف';
        const scopeLbl = r.scope_allowed === 'WITH_SUBTREE' ? 'يشمل الفروع' : 'الوحدة فقط';
        const kindLbl = r.unit_kind_allowed === 'ORG' ? 'المنشأة' : r.unit_kind_allowed === 'BRANCH' ? 'فروع' : 'الكل';
        return `
          <tr>
            <td>
              <div class="m1b-cell-main">
                <span class="m1b-code-chip">${esc(r.role_code)}</span>
                <div class="m1b-cell-text">
                  <span class="m1b-cell-name">${esc(r.label)} ${r.is_protected ? '🔒' : ''}</span>
                  <span class="m1b-cell-sub">${esc(r.description || '—')}</span>
                </div>
              </div>
            </td>
            <td><span class="pill ${r.audience === 'SUPPLIER' ? 'pill-gold' : 'pill-emerald'}">${r.audience === 'SUPPLIER' ? 'موردون' : 'موظفون'}</span></td>
            <td class="m1b-hide-sm"><span style="font-size:11.5px;font-weight:700;color:var(--ink-700);">${scopeLbl} · ${kindLbl}</span></td>
            <td class="m1b-hide-xs"><span class="pill m1b-badge-info">${perms.length} أذونات</span></td>
            <td><span class="pill pill-neutral" style="font-variant-numeric:tabular-nums;">${usedSeats} / ${r.seat_limit != null ? r.seat_limit : '∞'}</span></td>
            <td><span class="pill ${stCls}">${stLbl}</span></td>
            <td style="text-align:center;">
              ${canManage ? `<button type="button" class="m1b-kebab-btn" data-rk="${esc(r.id)}">${KEBAB_SVG}</button>` : '—'}
            </td>
          </tr>
        `;
      }).join('') : '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--ink-500);font-weight:700;">لا توجد أدوار مطابقة.</td></tr>';

      tbody.querySelectorAll('[data-rk]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const role = roles.find(x => x.id === btn.getAttribute('data-rk'));
          if (!role) return;
          openKebab(btn, [
            { icon: '✎', label: role.is_protected ? 'اختبار حماية دور المالك (403)' : 'تعديل الدور والأذونات', cls: 'is-gold', onClick: () => openRoleModal(role, () => renderRoles(container, ctx)) },
            { icon: '⇄', label: 'عرض إسنادات هذا الدور', onClick: () => API.setState({ workspaceId: 'foundation', pageId: 'role-grants' }) }
          ]);
        });
      });
    }
    renderRows();
  }

  /* =========================================================================
   * 5. SCREEN 5: users (المستخدمون والحسابات والدعوات)
   * ========================================================================= */
  const usersUi = { q: '', state: 'ALL', lastInviteLink: '' };

  function openInviteModal(onDone) {
    const units = getUnitsList().filter(u => u.state !== 'ARCHIVED');
    const roles = API.db.get('roles').filter(r => r.state === 'ACTIVE' && !r.is_protected && (isSuppliersModuleEnabled() || r.audience !== 'SUPPLIER'));
    const suppliers = API.db.get('suppliers').filter(s => s.state === 'ACTIVE');

    const form = {
      display_name: '',
      email: '',
      phone: '',
      unit_id: units[0] ? units[0].id : '',
      role_id: roles[0] ? roles[0].id : '',
      supplier_id: suppliers[0] ? suppliers[0].id : '',
      scope_mode: 'UNIT'
    };

    openModal({
      title: 'دعوة مستخدم جديد (auth.invite)',
      subtitle: 'إنشاء حساب بحالة INVITED مع رابط تفعيل صالح 48 ساعة وإسناد مبدئي PENDING.',
      submitLabel: 'إنشاء دعوة',
      isCreateEmpty: () => !form.display_name.trim() && !form.email.trim() && !form.phone.trim(),
      renderBody: (bodyEl, { markDirty }) => {
        const grid = document.createElement('div');
        grid.className = 'm1b-fg-12';
        grid.innerHTML = `
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>الاسم الكامل<span class="m1b-req">*</span></span><span class="m1b-hint">حتى 160 حرفاً</span></label>
            <input type="text" class="m1b-input" id="inv_name" maxlength="160" placeholder="مثال: عبد الله السقاف" />
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>البريد أو اسم المستخدم<span class="m1b-req">*</span></span><span class="m1b-hint">يقبل اسماً مختصراً أو بريداً</span></label>
            <input type="text" class="m1b-input m1b-mono" id="inv_email" maxlength="254" placeholder="abdullah أو user@domain.com" />
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>رقم الهاتف (اختياري)</span><span class="m1b-hint">9 أرقام تبدأ بـ 7 تُضاف لها +967</span></label>
            <input type="tel" class="m1b-input m1b-mono" id="inv_phone" maxlength="32" placeholder="771234567" />
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>الوحدة / الفرع<span class="m1b-req">*</span></span></label>
            <div id="inv_unit_m"></div>
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>الدور المبدئي</span><span class="m1b-hint">يُنشأ بحالة PENDING</span></label>
            <div id="inv_role_m"></div>
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>النطاق</span></label>
            <div id="inv_scope_m"></div>
          </div>
          <div class="m1b-field m1b-c-12" id="inv_sup_wrap" style="display:none;">
            <label class="m1b-label"><span>ملف المورد<span class="m1b-req">*</span></span></label>
            <div id="inv_sup_m"></div>
          </div>
        `;
        bodyEl.appendChild(grid);

        const renderSelects = () => {
          const selectedRole = roles.find(r => r.id === form.role_id);
          grid.querySelector('#inv_sup_wrap').style.display = (selectedRole && selectedRole.audience === 'SUPPLIER') ? 'flex' : 'none';

          const m1 = grid.querySelector('#inv_unit_m'); m1.innerHTML = '';
          m1.appendChild(createSelect({
            options: units.map(u => ({ value: u.id, label: u.name, sub: u.code })),
            value: form.unit_id, onChange: (v) => { form.unit_id = v; markDirty(); renderSelects(); }
          }));
          const m2 = grid.querySelector('#inv_role_m'); m2.innerHTML = '';
          m2.appendChild(createSelect({
            options: [{ value: '', label: 'بدون دور (عميل فقط)' }, ...roles.map(r => ({ value: r.id, label: r.label, sub: r.role_code }))],
            value: form.role_id, onChange: (v) => { form.role_id = v; markDirty(); renderSelects(); }
          }));
          const m3 = grid.querySelector('#inv_scope_m'); m3.innerHTML = '';
          m3.appendChild(createSelect({
            options: [{ value: 'UNIT', label: 'الوحدة فقط' }, { value: 'SUBTREE', label: 'الوحدة وفروعها' }],
            value: form.scope_mode, onChange: (v) => { form.scope_mode = v; markDirty(); renderSelects(); }
          }));
          const m4 = grid.querySelector('#inv_sup_m'); m4.innerHTML = '';
          m4.appendChild(createSelect({
            options: suppliers.map(s => ({ value: s.id, label: s.name, sub: s.code })),
            value: form.supplier_id, onChange: (v) => { form.supplier_id = v; markDirty(); renderSelects(); }
          }));
        };
        renderSelects();
        [['inv_name', 'display_name'], ['inv_email', 'email'], ['inv_phone', 'phone']].forEach(([id, k]) => {
          grid.querySelector('#' + id).addEventListener('input', (ev) => { form[k] = ev.target.value; markDirty(); });
        });
      },
      onSubmit: ({ close }) => {
        const db = API.db.getAll();
        const displayName = validateLabel(form.display_name, 160, true);
        const emailNorm = normalizeInviteEmail(form.email);
        const phoneE164 = normalizePhone(form.phone);

        const existingUser = db.users.find(u => u.email_normalized && u.email_normalized.toLowerCase() === emailNorm);
        if (existingUser && existingUser.state !== 'INVITED') {
          throw new Error('الحساب مسجل؛ استخدم إسناد الدور من إدارة المستخدمين.');
        }
        if (!form.role_id && !isCustomersModuleEnabled()) {
          throw new Error('بوابة العملاء غير مفعلة.');
        }

        const unit = getUnitsList().find(u => u.id === form.unit_id);
        let role = null;
        if (form.role_id) {
          role = db.roles.find(r => r.id === form.role_id);
          if (!role || role.state !== 'ACTIVE') throw new Error('الدور غير متاح لنطاق هذا الفرع.');
          if (role.unit_kind_allowed !== 'BOTH' && unit && role.unit_kind_allowed !== unit.kind) {
            throw new Error('الدور غير متاح لنطاق هذا الفرع.');
          }
          if (form.scope_mode === 'SUBTREE' && role.scope_allowed !== 'WITH_SUBTREE') {
            throw new Error('الدور غير متاح لنطاق هذا الفرع.');
          }
          if (role.audience === 'SUPPLIER') {
            if (!isSuppliersModuleEnabled()) throw new Error('وحدة الموردين غير مفعلة؛ استخدم التنفيذ الداخلي.');
            const sup = (db.suppliers || []).find(s => s.id === form.supplier_id && s.state === 'ACTIVE');
            if (!sup) throw new Error('المورد غير نشط.');
          }
          if (role.seat_limit != null) {
            const occupied = (db.role_grants || []).filter(g =>
              g.role_id === role.id && g.unit_id === form.unit_id && (g.state === 'ACTIVE' || g.state === 'PENDING')
            ).length;
            if (occupied >= role.seat_limit) throw new Error('جميع مقاعد الدور مشغولة.');
          }
        }

        const userId = existingUser ? existingUser.id : uid('USR');
        if (!existingUser) {
          db.users.push({
            id: userId, display_name: displayName, email_normalized: emailNorm,
            phone_e164: phoneE164 || null, state: 'INVITED', auth_epoch: 1, row_version: 1, created_at: nowIso()
          });
        }
        const token = 'inv_' + Math.random().toString(36).slice(2, 12);
        const expiresAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
        db.auth_records = db.auth_records || [];
        db.auth_records.push({
          id: uid('AUT'), user_id: userId, credential_kind: 'PASSWORD_RESET',
          issuer_key: 'INVITE', state: 'ACTIVE', expires_at: expiresAt, token_preview: token
        });

        if (role) {
          const used = (db.role_grants || []).filter(g => g.role_id === role.id && g.unit_id === form.unit_id && g.state !== 'REVOKED').length;
          db.role_grants.push({
            id: uid('GR'), user_id: userId, role_id: role.id, unit_id: form.unit_id,
            audience: role.audience, supplier_id: role.audience === 'SUPPLIER' ? form.supplier_id : null,
            scope_mode: form.scope_mode, seat_no: used + 1, valid_from: nowIso(), valid_to: null,
            state: 'PENDING', reason: 'إسناد تلقائي مع الدعوة', row_version: 1
          });
        }

        usersUi.lastInviteLink = `https://mrasim.local/invite?token=${token}`;
        logAudit('auth.invite', emailNorm, `إرسال دعوة (48 ساعة) للمستخدم «${displayName}»`);
        API.db.replaceAll(db);
        close();
        API.toast('تم إنشاء الدعوة وإصدار رابط التفعيل (48 ساعة).');
        if (onDone) onDone();
      }
    });
  }

  function openUserStateModal(user, onDone) {
    const form = { state: user.state === 'INVITED' ? 'ACTIVE' : user.state };
    openModal({
      title: `تعديل حالة الحساب · ${user.display_name}`,
      subtitle: 'تغيير حالة المستخدم يرفع auth_epoch تلقائياً لإبطال الجلسات النشطة.',
      compact: true,
      submitLabel: 'حفظ الحالة',
      isCreateEmpty: () => form.state === user.state,
      renderBody: (bodyEl, { markDirty }) => {
        const box = document.createElement('div');
        box.className = 'm1b-field';
        box.innerHTML = `<label class="m1b-label"><span>الحالة الجديدة</span></label><div id="us_state_m"></div>`;
        bodyEl.appendChild(box);
        const renderSel = () => {
          const m = box.querySelector('#us_state_m'); m.innerHTML = '';
          m.appendChild(createSelect({
            options: [
              { value: 'ACTIVE', label: 'نشط (ACTIVE)', sub: 'يسمح بتسجيل الدخول والعمل' },
              { value: 'SUSPENDED', label: 'معلّق (SUSPENDED)', sub: 'إيقاف فوري وإبطال كل الجلسات' },
              { value: 'ARCHIVED', label: 'مؤرشف (ARCHIVED)', sub: 'أرشفة الحساب نهائياً' }
            ],
            value: form.state,
            onChange: (v) => { form.state = v; markDirty(); renderSel(); }
          }));
        };
        renderSel();
      },
      onSubmit: ({ close }) => {
        const db = API.db.getAll();
        const target = db.users.find(u => u.id === user.id);
        if (!target) throw new Error('الحساب غير متاح.');
        if (target.id === CURRENT_USER_ID) {
          throw new Error('راجع حالة حسابك من إعدادات الحساب.');
        }
        const activeGrants = (db.role_grants || []).filter(g => g.user_id === target.id && g.state === 'ACTIVE');
        if (activeGrants.length === 0) {
          throw new Error('لا يمكن تعديل الحالة العامة لحساب خارج فريق المنشأة.');
        }
        const hasProtected = activeGrants.some(g => {
          const r = (db.roles || []).find(x => x.id === g.role_id);
          return r && r.is_protected;
        });
        if (hasProtected) {
          throw new Error('الحساب يمتلك إسنادًا إداريًا محميًا أو خارجيًا.');
        }
        target.state = form.state;
        target.auth_epoch = (target.auth_epoch || 1) + 1;
        target.row_version = (target.row_version || 1) + 1;
        logAudit('user.state', target.email_normalized, `تغيير حالة «${target.display_name}» إلى ${form.state} (epoch #${target.auth_epoch})`);
        API.db.replaceAll(db);
        close();
        API.toast(`تم تحديث حالة الحساب وإبطال الجلسات السابقة (epoch #${target.auth_epoch}).`);
        if (onDone) onDone();
      }
    });
  }

  function simulateAcceptInvite(user, onDone) {
    const db = API.db.getAll();
    const target = db.users.find(u => u.id === user.id);
    if (!target || target.state !== 'INVITED') return;
    target.state = 'ACTIVE';
    target.email_verified_at = nowIso();
    let activated = 0;
    (db.role_grants || []).forEach(g => {
      if (g.user_id === target.id && g.state === 'PENDING') { g.state = 'ACTIVE'; activated++; }
    });
    (db.auth_records || []).forEach(a => {
      if (a.user_id === target.id && a.issuer_key === 'INVITE' && a.state === 'ACTIVE') { a.state = 'CONSUMED'; a.used_at = nowIso(); }
    });
    logAudit('auth.invite.accept', target.email_normalized, `تفعيل حساب «${target.display_name}» وتنشيط ${activated} إسناد معلق`);
    API.db.replaceAll(db);
    API.toast(`تم قبول الدعوة وتفعيل الحساب (${activated} إسناد نشط).`);
    if (onDone) onDone();
  }

  function renderUsers(container, ctx) {
    hydrateMod1BData();
    const users = API.db.get('users');
    const grants = API.db.get('role_grants');
    const roles = API.db.get('roles');
    const canManage = API.can('users');

    if (ctx && ctx.actionsSlot && canManage) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = '+ دعوة مستخدم';
      btn.addEventListener('click', () => openInviteModal(() => renderUsers(container, ctx)));
      ctx.actionsSlot.appendChild(btn);
    }

    const activeCount = users.filter(u => u.state === 'ACTIVE').length;
    const invitedCount = users.filter(u => u.state === 'INVITED').length;
    const suspArch = users.filter(u => u.state === 'SUSPENDED' || u.state === 'ARCHIVED').length;

    container.innerHTML = `
      <div class="m1b-wrap">
        <div class="m1b-kpi-grid">
          <div class="m1b-kpi"><span class="m1b-kpi-label">إجمالي الحسابات</span><span class="m1b-kpi-val">${users.length}</span><span class="m1b-kpi-meta">فريق الإدارة والموردون</span></div>
          <div class="m1b-kpi is-ok"><span class="m1b-kpi-label">الحسابات النشطة</span><span class="m1b-kpi-val">${activeCount}</span><span class="m1b-kpi-meta">جلسات مفعّلة</span></div>
          <div class="m1b-kpi is-gold"><span class="m1b-kpi-label">دعوات بانتظار القبول</span><span class="m1b-kpi-val">${invitedCount}</span><span class="m1b-kpi-meta">صلاحية الرابط 48 ساعة</span></div>
          <div class="m1b-kpi is-warn"><span class="m1b-kpi-label">معلّقة أو مؤرشفة</span><span class="m1b-kpi-val">${suspArch}</span><span class="m1b-kpi-meta">تخضع لرفع auth_epoch</span></div>
        </div>

        ${usersUi.lastInviteLink ? `
          <div class="m1b-invite-box">
            <div style="display:flex;flex-direction:column;gap:2px;">
              <span style="font-size:12.5px;font-weight:800;color:#6e500f;">آخر رابط دعوة صادر (صالح 48 ساعة)</span>
              <span class="m1b-mono" style="font-size:11.5px;color:#081813;">${esc(usersUi.lastInviteLink)}</span>
            </div>
            <button type="button" class="btn btn-outline" id="m1bCopyInvBtn" style="height:33px;font-size:12px;">نسخ الرابط</button>
          </div>
        ` : ''}

        <div class="m1b-toolbar">
          <div class="m1b-toolbar-right">
            <div class="m1b-search-box">
              <span class="m1b-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m1bUserSearch" value="${esc(usersUi.q)}" placeholder="بحث بالاسم، البريد، أو رقم الهاتف..." />
            </div>
            <div id="m1bUserStateFilter" style="width:175px;"></div>
          </div>
          <div class="m1b-toolbar-left">
            ${!ctx?.actionsSlot && canManage ? '<button type="button" class="btn btn-primary" id="m1bUserAddFb" style="height:36px;">+ دعوة مستخدم</button>' : ''}
          </div>
        </div>

        <div class="m1b-panel">
          <div class="m1b-table-wrap">
            <table class="m1b-table">
              <thead>
                <tr>
                  <th>المستخدم والبريد</th>
                  <th class="m1b-hide-xs">الهاتف</th>
                  <th class="m1b-hide-sm">الإسنادات الحالية</th>
                  <th>الحالة</th>
                  <th class="m1b-hide-sm">الجلسة</th>
                  <th style="width:42px;text-align:center;"></th>
                </tr>
              </thead>
              <tbody id="m1bUsersTbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    const copyBtn = container.querySelector('#m1bCopyInvBtn');
    if (copyBtn) copyBtn.addEventListener('click', () => copyTextSafe(usersUi.lastInviteLink));

    const fbBtn = container.querySelector('#m1bUserAddFb');
    if (fbBtn) fbBtn.addEventListener('click', () => openInviteModal(() => renderUsers(container, ctx)));

    container.querySelector('#m1bUserStateFilter').appendChild(createSelect({
      options: [
        { value: 'ALL', label: 'كل الحالات' },
        { value: 'ACTIVE', label: 'نشط' },
        { value: 'INVITED', label: 'مدعو' },
        { value: 'SUSPENDED', label: 'معلّق' },
        { value: 'ARCHIVED', label: 'مؤرشف' }
      ],
      value: usersUi.state,
      onChange: (v) => { usersUi.state = v; renderRows(); }
    }));

    const searchInp = container.querySelector('#m1bUserSearch');
    searchInp.addEventListener('input', () => { usersUi.q = searchInp.value; renderRows(); });

    function renderRows() {
      const qN = REG.normalizeArabic(usersUi.q);
      const list = users.filter(u => {
        if (usersUi.state !== 'ALL' && u.state !== usersUi.state) return false;
        if (!qN) return true;
        return REG.normalizeArabic(`${u.display_name} ${u.email_normalized || ''} ${u.phone_e164 || ''}`).includes(qN);
      });
      const tbody = container.querySelector('#m1bUsersTbody');
      tbody.innerHTML = list.length ? list.map(u => {
        const uGrants = grants.filter(g => g.user_id === u.id && g.state !== 'REVOKED');
        const grantLabels = uGrants.map(g => {
          const r = roles.find(x => x.id === g.role_id);
          return r ? r.label : g.role_id;
        }).slice(0, 2).join(' · ') || 'بدون إسناد';
        const stMap = {
          ACTIVE: ['نشط', 'm1b-badge-ok'],
          INVITED: ['مدعو', 'pill-gold'],
          SUSPENDED: ['معلّق', 'm1b-badge-warn'],
          ARCHIVED: ['مؤرشف', 'm1b-badge-err']
        };
        const [stLbl, stCls] = stMap[u.state] || ['نشط', 'm1b-badge-ok'];
        return `
          <tr>
            <td>
              <div class="m1b-cell-text">
                <span class="m1b-cell-name">${esc(u.display_name)} ${u.id === CURRENT_USER_ID ? '<span class="pill pill-gold" style="font-size:10px;padding:1px 6px;">أنت</span>' : ''}</span>
                <span class="m1b-cell-sub m1b-mono" style="text-align:right;">${esc(u.email_normalized || '—')}</span>
              </div>
            </td>
            <td class="m1b-hide-xs"><span class="m1b-mono" style="font-size:11.5px;color:var(--ink-700);">${esc(u.phone_e164 || '—')}</span></td>
            <td class="m1b-hide-sm"><span style="font-size:11.5px;font-weight:700;color:var(--ink-700);">${esc(grantLabels)}</span></td>
            <td><span class="pill ${stCls}">${stLbl}</span></td>
            <td class="m1b-hide-sm"><span class="m1b-code-chip">epoch #${esc(u.auth_epoch || 1)}</span></td>
            <td style="text-align:center;">
              ${canManage ? `<button type="button" class="m1b-kebab-btn" data-uk="${esc(u.id)}">${KEBAB_SVG}</button>` : '—'}
            </td>
          </tr>
        `;
      }).join('') : '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--ink-500);font-weight:700;">لا توجد حسابات مطابقة.</td></tr>';

      tbody.querySelectorAll('[data-uk]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const user = users.find(x => x.id === btn.getAttribute('data-uk'));
          if (!user) return;
          const acts = [];
          if (user.state === 'INVITED') {
            acts.push({ icon: '✓', label: 'تفعيل الدعوة (قبول تجريبي)', cls: 'is-gold', onClick: () => simulateAcceptInvite(user, () => renderUsers(container, ctx)) });
          }
          acts.push({ icon: '⚙', label: 'تعديل حالة الحساب (user.state)', onClick: () => openUserStateModal(user, () => renderUsers(container, ctx)) });
          acts.push({ icon: '🔑', label: 'إدارة إسنادات المستخدم', onClick: () => API.setState({ workspaceId: 'foundation', pageId: 'role-grants' }) });
          openKebab(btn, acts);
        });
      });
    }
    renderRows();
  }

  /* =========================================================================
   * 6. SCREEN 6: role-grants (تعيين الصلاحيات ونطاق الفروع والمقاعد)
   * ========================================================================= */
  const grantsUi = { q: '', state: 'ALL' };

  function openGrantModal(onDone) {
    const users = API.db.get('users').filter(u => u.state === 'ACTIVE' || u.state === 'INVITED');
    const roles = API.db.get('roles').filter(r => r.state === 'ACTIVE' && !r.is_protected);
    const units = getUnitsList().filter(u => u.state !== 'ARCHIVED');
    const suppliers = API.db.get('suppliers');

    const form = {
      user_id: users[1] ? users[1].id : (users[0] ? users[0].id : ''),
      role_id: roles[0] ? roles[0].id : '',
      unit_id: units.find(u => u.kind === 'BRANCH')?.id || (units[0] ? units[0].id : ''),
      scope_mode: 'UNIT',
      supplier_id: suppliers[0] ? suppliers[0].id : '',
      expiry_preset: 'NONE',
      reason: ''
    };

    const EXPIRY_OPTS = [
      { value: 'NONE', label: 'دائم (بدون تاريخ انتهاء)' },
      { value: '7D', label: 'تفويض مؤقت — 7 أيام' },
      { value: '30D', label: 'تفويض مؤقت — 30 يوماً' },
      { value: '90D', label: 'تفويض فصلي — 90 يوماً' },
      { value: 'PAST_TEST', label: 'تاريخ سابق (اختبار حارس 422)' }
    ];

    openModal({
      title: 'إسناد صلاحية ونطاق فرع (grant.save)',
      subtitle: 'تخصيص دور لمستخدم ضمن وحدة محددة مع فحص المقاعد والتكرار ونطاق الفروع.',
      submitLabel: 'اعتماد الإسناد',
      isCreateEmpty: () => !form.reason.trim() && form.expiry_preset === 'NONE',
      renderBody: (bodyEl, { markDirty }) => {
        const grid = document.createElement('div');
        grid.className = 'm1b-fg-12';
        grid.innerHTML = `
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>المستخدم<span class="m1b-req">*</span></span></label>
            <div id="gf_user_m"></div>
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>الدور الوظيفي<span class="m1b-req">*</span></span></label>
            <div id="gf_role_m"></div>
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>الوحدة / الفرع<span class="m1b-req">*</span></span></label>
            <div id="gf_unit_m"></div>
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>نطاق الصلاحية<span class="m1b-req">*</span></span></label>
            <div id="gf_scope_m"></div>
          </div>
          <div class="m1b-field m1b-c-6" id="gf_sup_wrap" style="display:none;">
            <label class="m1b-label"><span>المورد المرتبط<span class="m1b-req">*</span></span></label>
            <div id="gf_sup_m"></div>
          </div>
          <div class="m1b-field m1b-c-6">
            <label class="m1b-label"><span>صلاحية التفويض (valid_to)</span></label>
            <div id="gf_exp_m"></div>
          </div>
          <div class="m1b-field m1b-c-12">
            <label class="m1b-label"><span>سبب الإسناد</span><span class="m1b-hint">حتى 500 حرف</span></label>
            <textarea class="m1b-textarea" id="gf_reason" maxlength="500" placeholder="مثال: تكليف بإدارة مالية فرع عدن خلال موسم الأعياد..."></textarea>
          </div>
        `;
        bodyEl.appendChild(grid);

        const renderSelects = () => {
          const selRole = roles.find(r => r.id === form.role_id);
          grid.querySelector('#gf_sup_wrap').style.display = (selRole && selRole.audience === 'SUPPLIER') ? 'flex' : 'none';

          const m1 = grid.querySelector('#gf_user_m'); m1.innerHTML = '';
          m1.appendChild(createSelect({
            options: users.map(u => ({ value: u.id, label: u.display_name, sub: u.email_normalized })),
            value: form.user_id, onChange: (v) => { form.user_id = v; markDirty(); renderSelects(); }
          }));
          const m2 = grid.querySelector('#gf_role_m'); m2.innerHTML = '';
          m2.appendChild(createSelect({
            options: roles.map(r => ({ value: r.id, label: r.label, sub: `${r.role_code} · مقاعد: ${r.seat_limit != null ? r.seat_limit : '∞'}` })),
            value: form.role_id, onChange: (v) => { form.role_id = v; markDirty(); renderSelects(); }
          }));
          const m3 = grid.querySelector('#gf_unit_m'); m3.innerHTML = '';
          m3.appendChild(createSelect({
            options: units.map(u => ({ value: u.id, label: u.name, sub: `${u.code} (${u.kind})` })),
            value: form.unit_id, onChange: (v) => { form.unit_id = v; markDirty(); renderSelects(); }
          }));
          const m4 = grid.querySelector('#gf_scope_m'); m4.innerHTML = '';
          m4.appendChild(createSelect({
            options: [{ value: 'UNIT', label: 'الوحدة فقط (UNIT)' }, { value: 'SUBTREE', label: 'الوحدة وفروعها (SUBTREE)' }],
            value: form.scope_mode, onChange: (v) => { form.scope_mode = v; markDirty(); renderSelects(); }
          }));
          const m5 = grid.querySelector('#gf_sup_m'); m5.innerHTML = '';
          m5.appendChild(createSelect({
            options: suppliers.map(s => ({ value: s.id, label: s.name, sub: s.code })),
            value: form.supplier_id, onChange: (v) => { form.supplier_id = v; markDirty(); renderSelects(); }
          }));
          const m6 = grid.querySelector('#gf_exp_m'); m6.innerHTML = '';
          m6.appendChild(createSelect({
            options: EXPIRY_OPTS, value: form.expiry_preset,
            onChange: (v) => { form.expiry_preset = v; markDirty(); renderSelects(); }
          }));
        };
        renderSelects();
        grid.querySelector('#gf_reason').addEventListener('input', (ev) => { form.reason = ev.target.value; markDirty(); });
      },
      onSubmit: ({ close }) => {
        const db = API.db.getAll();
        const user = db.users.find(u => u.id === form.user_id);
        if (!user || !['ACTIVE', 'INVITED'].includes(user.state)) throw new Error('الحساب غير متاح للإسناد.');
        const role = db.roles.find(r => r.id === form.role_id);
        const unit = getUnitsList().find(u => u.id === form.unit_id);
        if (!role || role.state !== 'ACTIVE' || role.is_protected || !unit || (role.unit_kind_allowed !== 'BOTH' && role.unit_kind_allowed !== unit.kind)) {
          throw new Error('الدور غير متاح لهذه الوحدة.');
        }
        if (role.audience === 'SUPPLIER') {
          if (!isSuppliersModuleEnabled()) throw new Error('وحدة الموردين غير مفعلة؛ استخدم التنفيذ الداخلي.');
          if (!form.supplier_id) throw new Error('اختر ملف المورد المرتبط بالدور.');
        }
        if (form.scope_mode === 'SUBTREE' && role.scope_allowed !== 'WITH_SUBTREE') {
          throw new Error('الدور يجيز نطاق الوحدة فقط.');
        }

        let validTo = null;
        if (form.expiry_preset === 'PAST_TEST') {
          validTo = new Date(Date.now() - 86400000).toISOString();
        } else if (form.expiry_preset === '7D') {
          validTo = new Date(Date.now() + 7 * 86400000).toISOString();
        } else if (form.expiry_preset === '30D') {
          validTo = new Date(Date.now() + 30 * 86400000).toISOString();
        } else if (form.expiry_preset === '90D') {
          validTo = new Date(Date.now() + 90 * 86400000).toISOString();
        }
        if (validTo && validTo <= nowIso()) {
          throw new Error('انتهاء التفويض يجب أن يكون في المستقبل.');
        }

        const supId = role.audience === 'SUPPLIER' ? form.supplier_id : null;
        const dup = (db.role_grants || []).some(g =>
          g.state === 'ACTIVE' && g.role_id === role.id && g.unit_id === unit.id && g.user_id === user.id && (g.supplier_id || null) === supId
        );
        if (dup) throw new Error('لدى الحساب إسناد فعال بهذا الدور والنطاق.');

        const activeOnUnit = countActiveRoleSeats(role.id, unit.id);
        if (role.seat_limit != null && activeOnUnit >= role.seat_limit) {
          throw new Error('تم بلوغ عدد المقاعد المحدد.');
        }

        const reason = validateLabel(form.reason, 500, false);
        db.role_grants.push({
          id: uid('GR'), user_id: user.id, role_id: role.id, unit_id: unit.id,
          audience: role.audience, supplier_id: supId, scope_mode: form.scope_mode,
          seat_no: activeOnUnit + 1, valid_from: nowIso(), valid_to: validTo,
          state: 'ACTIVE', reason, row_version: 1
        });
        logAudit('grant.save', role.role_code, `إسناد «${role.label}» إلى «${user.display_name}» في ${unit.name} (مقعد #${activeOnUnit + 1})`);
        API.db.replaceAll(db);
        close();
        API.toast('تم اعتماد إسناد الصلاحية بنجاح.');
        if (onDone) onDone();
      }
    });
  }

  function revokeGrant(grant, container, ctx) {
    const db = API.db.getAll();
    const target = db.role_grants.find(g => g.id === grant.id);
    if (!target) return;
    const role = db.roles.find(r => r.id === target.role_id);
    if (role && role.is_protected) {
      API.toast('إسناد المالك محمي.');
      return;
    }
    target.state = 'REVOKED';
    target.row_version = (target.row_version || 1) + 1;
    logAudit('grant.revoke', target.id, `سحب إسناد الدور ${role ? role.role_code : target.role_id}`);
    API.db.replaceAll(db);
    API.toast('تم سحب الإسناد بنجاح وتحرير المقعد.');
    renderRoleGrants(container, ctx);
  }

  function renderRoleGrants(container, ctx) {
    hydrateMod1BData();
    const grants = API.db.get('role_grants');
    const users = API.db.get('users');
    const roles = API.db.get('roles');
    const units = getUnitsList();
    const canManage = API.can('roles');

    if (ctx && ctx.actionsSlot && canManage) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = '+ إسناد صلاحية';
      btn.addEventListener('click', () => openGrantModal(() => renderRoleGrants(container, ctx)));
      ctx.actionsSlot.appendChild(btn);
    }

    const activeC = grants.filter(g => g.state === 'ACTIVE').length;
    const pendC = grants.filter(g => g.state === 'PENDING').length;
    const revC = grants.filter(g => g.state === 'REVOKED').length;

    container.innerHTML = `
      <div class="m1b-wrap">
        <div class="m1b-kpi-grid">
          <div class="m1b-kpi"><span class="m1b-kpi-label">إجمالي الإسنادات</span><span class="m1b-kpi-val">${grants.length}</span><span class="m1b-kpi-meta">مرتبطة بالمستخدمين والفروع</span></div>
          <div class="m1b-kpi is-ok"><span class="m1b-kpi-label">الإسنادات النشطة</span><span class="m1b-kpi-val">${activeC}</span><span class="m1b-kpi-meta">مقاعد محجوزة فعلياً</span></div>
          <div class="m1b-kpi is-gold"><span class="m1b-kpi-label">بانتظار القبول (PENDING)</span><span class="m1b-kpi-val">${pendC}</span><span class="m1b-kpi-meta">تُفعّل فور قبول الدعوة</span></div>
          <div class="m1b-kpi is-warn"><span class="m1b-kpi-label">المسحوبة (REVOKED)</span><span class="m1b-kpi-val">${revC}</span><span class="m1b-kpi-meta">محفوظة لأغراض التدقيق</span></div>
        </div>

        <div class="m1b-toolbar">
          <div class="m1b-toolbar-right">
            <div class="m1b-search-box">
              <span class="m1b-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m1bGrantSearch" value="${esc(grantsUi.q)}" placeholder="بحث باسم المستخدم، الدور، أو الفرع..." />
            </div>
            <div id="m1bGrantStateFilter" style="width:175px;"></div>
          </div>
          <div class="m1b-toolbar-left">
            ${!ctx?.actionsSlot && canManage ? '<button type="button" class="btn btn-primary" id="m1bGrantAddFb" style="height:36px;">+ إسناد صلاحية</button>' : ''}
          </div>
        </div>

        <div class="m1b-panel">
          <div class="m1b-table-wrap">
            <table class="m1b-table">
              <thead>
                <tr>
                  <th>المستخدم والدور</th>
                  <th>الوحدة والنطاق</th>
                  <th class="m1b-hide-xs">المقعد</th>
                  <th class="m1b-hide-sm">الانتهاء</th>
                  <th>الحالة</th>
                  <th style="width:42px;text-align:center;"></th>
                </tr>
              </thead>
              <tbody id="m1bGrantsTbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    const fb = container.querySelector('#m1bGrantAddFb');
    if (fb) fb.addEventListener('click', () => openGrantModal(() => renderRoleGrants(container, ctx)));

    container.querySelector('#m1bGrantStateFilter').appendChild(createSelect({
      options: [
        { value: 'ALL', label: 'كل الحالات' },
        { value: 'ACTIVE', label: 'نشط' },
        { value: 'PENDING', label: 'بانتظار' },
        { value: 'REVOKED', label: 'مسحوب' }
      ],
      value: grantsUi.state,
      onChange: (v) => { grantsUi.state = v; renderRows(); }
    }));

    const searchInp = container.querySelector('#m1bGrantSearch');
    searchInp.addEventListener('input', () => { grantsUi.q = searchInp.value; renderRows(); });

    function renderRows() {
      const qN = REG.normalizeArabic(grantsUi.q);
      const list = grants.filter(g => {
        if (grantsUi.state !== 'ALL' && g.state !== grantsUi.state) return false;
        const u = users.find(x => x.id === g.user_id);
        const r = roles.find(x => x.id === g.role_id);
        const un = units.find(x => x.id === g.unit_id);
        if (!qN) return true;
        return REG.normalizeArabic(`${u?.display_name || ''} ${r?.label || ''} ${r?.role_code || ''} ${un?.name || ''}`).includes(qN);
      });
      const tbody = container.querySelector('#m1bGrantsTbody');
      tbody.innerHTML = list.length ? list.map(g => {
        const u = users.find(x => x.id === g.user_id);
        const r = roles.find(x => x.id === g.role_id);
        const un = units.find(x => x.id === g.unit_id);
        const stMap = { ACTIVE: ['نشط', 'm1b-badge-ok'], PENDING: ['بانتظار', 'pill-gold'], REVOKED: ['مسحوب', 'm1b-badge-err'] };
        const [stLbl, stCls] = stMap[g.state] || ['نشط', 'm1b-badge-ok'];
        const expStr = g.valid_to ? String(g.valid_to).slice(0, 10) : 'دائم';
        return `
          <tr>
            <td>
              <div class="m1b-cell-text">
                <span class="m1b-cell-name">${esc(u ? u.display_name : g.user_id)}</span>
                <span class="m1b-cell-sub">${esc(r ? r.label : g.role_id)} ${r && r.is_protected ? '🔒' : ''}</span>
              </div>
            </td>
            <td>
              <div class="m1b-cell-text">
                <span style="font-size:12px;font-weight:700;color:var(--ink-900);">${esc(un ? un.name : g.unit_id)}</span>
                <span class="m1b-cell-sub">${g.scope_mode === 'SUBTREE' ? 'الوحدة وفروعها (SUBTREE)' : 'الوحدة فقط (UNIT)'}</span>
              </div>
            </td>
            <td class="m1b-hide-xs"><span class="m1b-code-chip">#${esc(g.seat_no || 1)}</span></td>
            <td class="m1b-hide-sm"><span style="font-size:11.5px;font-weight:700;color:var(--ink-700);">${esc(expStr)}</span></td>
            <td><span class="pill ${stCls}">${stLbl}</span></td>
            <td style="text-align:center;">
              ${canManage && g.state !== 'REVOKED' ? `<button type="button" class="m1b-kebab-btn" data-gk="${esc(g.id)}">${KEBAB_SVG}</button>` : '—'}
            </td>
          </tr>
        `;
      }).join('') : '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--ink-500);font-weight:700;">لا توجد إسنادات مطابقة.</td></tr>';

      tbody.querySelectorAll('[data-gk]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const grant = grants.find(x => x.id === btn.getAttribute('data-gk'));
          if (!grant) return;
          openKebab(btn, [
            { icon: '⊘', label: 'سحب الإسناد (grant.revoke)', cls: 'is-danger', onClick: () => revokeGrant(grant, container, ctx) }
          ]);
        });
      });
    }
    renderRows();
  }

  /* =========================================================================
   * 7. REGISTER PACK 1B SCREENS WITH MRASIM CORE KERNEL
   * ========================================================================= */
  hydrateMod1BData();
  API.registerScreen('roles', renderRoles);
  API.registerScreen('users', renderUsers);
  API.registerScreen('role-grants', renderRoleGrants);
})(window);
