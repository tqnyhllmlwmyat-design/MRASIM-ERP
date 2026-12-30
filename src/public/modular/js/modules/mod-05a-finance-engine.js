(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  if (!API || !REG) return;
  if (global.MRASIM_P5 && global.MRASIM_P5.version === '5.0.0') return;

  const STYLE_ID = 'mrasim-mod-05a-style';
  const SEED_VERSION = '5.0.0';
  const SCALE = 10000;
  const FIN_MONEY_MAX = 999999999999999; // 99,999,999,999.9999 in 10,000ths
  const SUPPORTED_CURRENCIES = ['YER-OLD', 'YER-NEW', 'SAR', 'USD'];
  const CURRENCY_LABELS = { 'YER-OLD': 'ريال يمني قديم', 'YER-NEW': 'ريال يمني جديد', SAR: 'ريال سعودي', USD: 'دولار أمريكي' };
  const FIN_RESERVED = ['AWAITING_APPROVAL', 'APPROVED', 'EXECUTION_PENDING', 'VERIFIED', 'POSTED'];
  const REVERSIBLE_KINDS = [
    'CUSTOMER_PAY', 'DEPOSIT_IN', 'APPLY_UNAPPLIED', 'DIRECT_EXPENSE',
    'CUSTOMER_REFUND', 'DEPOSIT_REFUND', 'DEPOSIT_DEDUCT',
    'SUPPLIER_PAYOUT', 'SUPPLIER_ADVANCE', 'ADVANCE_OFFSET',
    'INTERNAL_TRANSFER','STAFF_ADVANCE','STAFF_SETTLEMENT','MANUAL_ADJUST','OPENING_BALANCE'
  ];

  // =========================================================================
  // 1. Scoped CSS (m5a- prefix only, z-index band 350-399)
  // =========================================================================
  function injectBaseStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      .m5a-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m5a-ltr { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; display: inline-block; }
      .m5a-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
      .m5a-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m5a-kpi-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m5a-kpi-label { font-size: 12px; font-weight: 700; color: var(--text-muted, #64748b); }
      .m5a-kpi-val { font-size: 20px; font-weight: 800; color: var(--text, #0f172a); line-height: 1.25; }
      .m5a-kpi-sub { font-size: 11.5px; color: var(--text-muted, #64748b); }
      .m5a-curr-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m5a-curr-chip { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #f1f5f9; color: #0f172a; border: 1px solid #e2e8f0; }
      .m5a-curr-chip.m5a-c-yer { background: #eff6ff; color: #1d4ed8; border-color: #bfdbfe; }
      .m5a-curr-chip.m5a-c-sar { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
      .m5a-curr-chip.m5a-c-usd { background: #fefce8; color: #a16207; border-color: #fde68a; }
      .m5a-tabs { display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--border, #e2e8f0); padding-bottom: 8px; }
      .m5a-tab { border: 1px solid var(--border, #e2e8f0); background: var(--surface, #fff); color: var(--text-muted, #475569); border-radius: 10px; padding: 7px 14px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; transition: .15s; font-family: inherit; }
      .m5a-tab:hover { background: #f8fafc; color: #0f172a; }
      .m5a-tab.m5a-tab-active { background: var(--primary, #1e40af); color: #fff; border-color: var(--primary, #1e40af); }
      .m5a-tab-count { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: rgba(15,23,42,.08); }
      .m5a-tab.m5a-tab-active .m5a-tab-count { background: rgba(255,255,255,.22); color: #fff; }
      .m5a-toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 12px 14px; }
      .m5a-search { flex: 1 1 220px; min-width: 180px; border: 1px solid var(--border, #cbd5e1); border-radius: 10px; padding: 8px 12px; font-size: 13px; font-family: inherit; background: #fff; color: #0f172a; }
      .m5a-search:focus { outline: none; border-color: var(--primary, #2563eb); box-shadow: 0 0 0 3px rgba(37,99,235,.12); }
      .m5a-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; overflow: hidden; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m5a-card-head { padding: 12px 16px; border-bottom: 1px solid var(--border, #e2e8f0); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
      .m5a-card-title { font-size: 14px; font-weight: 800; color: var(--text, #0f172a); margin: 0; }
      .m5a-table-wrap { width: 100%; overflow-x: auto; }
      .m5a-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      .m5a-table th { text-align: right; padding: 10px 12px; background: #f8fafc; color: #475569; font-weight: 700; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
      .m5a-table td { padding: 10px 12px; border-bottom: 1px solid #f1f5f9; color: #0f172a; vertical-align: middle; }
      .m5a-table tbody tr:hover { background: #f8fafc; }
      .m5a-badge { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; white-space: nowrap; }
      .m5a-b-ok { background: #dcfce7; color: #166534; }
      .m5a-b-warn { background: #fef3c7; color: #92400e; }
      .m5a-b-err { background: #fee2e2; color: #991b1b; }
      .m5a-b-info { background: #dbeafe; color: #1e40af; }
      .m5a-b-muted { background: #f1f5f9; color: #475569; }
      .m5a-btn { border: 1px solid var(--border, #cbd5e1); background: #fff; color: #0f172a; border-radius: 10px; padding: 7px 13px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; font-family: inherit; transition: .15s; white-space: nowrap; }
      .m5a-btn:hover { background: #f8fafc; }
      .m5a-btn:disabled { opacity: .48; cursor: not-allowed; }
      .m5a-btn-primary { background: var(--primary, #1e40af); color: #fff; border-color: var(--primary, #1e40af); }
      .m5a-btn-primary:hover { background: #1d4ed8; }
      .m5a-btn-success { background: #15803d; color: #fff; border-color: #15803d; }
      .m5a-btn-danger { background: #dc2626; color: #fff; border-color: #dc2626; }
      .m5a-btn-sm { padding: 4px 10px; font-size: 11.5px; border-radius: 8px; }
      .m5a-kebab-btn { border: 1px solid #e2e8f0; background: #fff; color: #334155; width: 30px; height: 30px; border-radius: 8px; cursor: pointer; font-size: 16px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; }
      .m5a-kebab-btn:hover { background: #f1f5f9; }
      /* Custom Dropdown (z-index 355) */
      .m5a-dd { position: relative; display: inline-block; min-width: 150px; }
      .m5a-dd-btn { width: 100%; border: 1px solid var(--border, #cbd5e1); background: #fff; color: #0f172a; border-radius: 10px; padding: 8px 11px; font-size: 12.5px; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-family: inherit; text-align: right; }
      .m5a-dd-menu { display: none; position: absolute; top: calc(100% + 4px); right: 0; min-width: 100%; max-height: 240px; overflow-y: auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; box-shadow: 0 12px 28px rgba(15,23,42,.14); z-index: 355; padding: 5px; }
      .m5a-dd.m5a-dd-open .m5a-dd-menu { display: block; }
      .m5a-dd-opt { width: 100%; border: none; background: transparent; text-align: right; padding: 7px 10px; border-radius: 8px; font-size: 12.5px; font-family: inherit; color: #0f172a; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m5a-dd-opt:hover { background: #f1f5f9; }
      .m5a-dd-opt.m5a-dd-selected { background: #eff6ff; color: #1d4ed8; font-weight: 700; }
      .m5a-dd-opt:disabled { opacity: .45; cursor: not-allowed; }
      /* Floating Kebab (z-index 365) */
      #m5aKebabFloat { position: fixed; z-index: 365; min-width: 210px; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; box-shadow: 0 16px 36px rgba(15,23,42,.18); padding: 6px; display: none; direction: rtl; }
      #m5aKebabFloat.m5a-kb-open { display: block; }
      .m5a-kb-item { width: 100%; border: none; background: transparent; text-align: right; padding: 8px 10px; border-radius: 8px; font-size: 12.5px; font-weight: 600; font-family: inherit; color: #0f172a; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m5a-kb-item:hover { background: #f1f5f9; }
      .m5a-kb-item.m5a-kb-danger { color: #b91c1c; }
      .m5a-kb-item:disabled { opacity: .45; cursor: not-allowed; }
      /* Slide-over Drawer (z-index 375) */
      .m5a-drawer-bd { position: fixed; inset: 0; background: rgba(15,23,42,.45); z-index: 375; display: flex; justify-content: flex-end; direction: rtl; }
      .m5a-drawer { width: min(620px, 96vw); height: 100%; background: #fff; box-shadow: -12px 0 36px rgba(15,23,42,.22); display: flex; flex-direction: column; overflow: hidden; }
      .m5a-drawer-head { padding: 14px 18px; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .m5a-drawer-body { padding: 16px 18px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 14px; }
      .m5a-drawer-foot { padding: 12px 18px; border-top: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: flex-end; gap: 8px; background: #f8fafc; }
      /* Modal (z-index 385) */
      .m5a-modal-bd { position: fixed; inset: 0; background: rgba(15,23,42,.52); z-index: 385; display: flex; align-items: center; justify-content: center; padding: 16px; direction: rtl; }
      .m5a-modal { width: min(720px, 96vw); max-height: 90vh; background: #fff; border-radius: 16px; box-shadow: 0 24px 54px rgba(15,23,42,.28); display: flex; flex-direction: column; overflow: hidden; }
      .m5a-modal.m5a-modal-sm { width: min(460px, 95vw); }
      .m5a-modal.m5a-modal-lg { width: min(920px, 97vw); }
      .m5a-modal-head { padding: 14px 18px; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .m5a-modal-body { padding: 16px 18px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 14px; }
      .m5a-modal-foot { padding: 12px 18px; border-top: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: flex-end; gap: 8px; background: #f8fafc; }
      /* Form elements */
      .m5a-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
      .m5a-field { display: flex; flex-direction: column; gap: 5px; }
      .m5a-label { font-size: 12px; font-weight: 700; color: #334155; }
      .m5a-input, .m5a-textarea { border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 11px; font-size: 13px; font-family: inherit; color: #0f172a; background: #fff; width: 100%; box-sizing: border-box; }
      .m5a-textarea { min-height: 76px; resize: vertical; }
      .m5a-banner { padding: 10px 14px; border-radius: 12px; font-size: 12.5px; font-weight: 600; display: flex; align-items: flex-start; gap: 8px; line-height: 1.5; }
      .m5a-banner-info { background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; }
      .m5a-banner-warn { background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }
      .m5a-banner-err { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
      .m5a-banner-ok { background: #f0fdf4; color: #166534; border: 1px solid #bbf7d0; }
      .m5a-empty { padding: 36px 20px; text-align: center; color: #64748b; font-size: 13px; }
      /* Print Container (z-index 395) */
      #m5aPrintMount { display: none; }
      @media print {
        @page { size: A4 portrait; margin: 12mm; }
        body.m5a-printing > *:not(#m5aPrintMount) { display: none !important; }
        body.m5a-printing #m5aPrintMount { display: block !important; direction: rtl; font-family: 'Cairo', Tahoma, Arial, sans-serif; color: #0f172a; }
      }
      .m5a-print-sheet { background: #fff; color: #0f172a; direction: rtl; padding: 18px; border: 1px solid #cbd5e1; border-radius: 10px; }
      .m5a-print-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 14px; gap: 12px; }
      .m5a-print-title { font-size: 18px; font-weight: 800; margin: 0 0 4px 0; }
      .m5a-print-meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 14px; font-size: 12px; background: #f8fafc; padding: 10px 12px; border-radius: 8px; border: 1px solid #e2e8f0; }
      .m5a-print-sigs { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 14px; margin-top: 26px; padding-top: 12px; border-top: 1px dashed #94a3b8; text-align: center; font-size: 12px; }
      .m5a-print-sig-line { margin-top: 28px; border-top: 1px solid #475569; padding-top: 4px; font-weight: 700; }
    `;
    document.head.appendChild(st);
  }

  // =========================================================================
  // 2. Utilities & Bus
  // =========================================================================
  const listeners = {};
  const bus = {
    on(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
    off(evt, fn) { if (!listeners[evt]) return; listeners[evt] = listeners[evt].filter(x => x !== fn); },
    emit(evt, payload) { (listeners[evt] || []).forEach(fn => { try { fn(payload); } catch (_) {} }); }
  };

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return (prefix || 'FIN') + '-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  }

  function nowIso() { return new Date().toISOString(); }
  function todayIso() { return new Date().toISOString().slice(0, 10); }

  function normalizeArabic(s) {
    if (REG && typeof REG.normalizeArabic === 'function') return REG.normalizeArabic(s || '');
    return String(s || '').toLowerCase()
      .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/[\u064B-\u065F]/g, '').trim();
  }

  function resolveEffectiveBranch(ctx, localBranch) {
    if (localBranch && localBranch !== '') return localBranch;
    const st = API.getState ? API.getState() : {};
    if (st && st.branchId === 'ALL') return 'ALL';
    if (ctx && ctx.branch) {
      const bId = typeof ctx.branch === 'object' ? ctx.branch.id : ctx.branch;
      if (bId && bId !== 'ALL') return bId;
    }
    return (st && st.branchId) ? st.branchId : 'ALL';
  }

  function currentActor() {
    const m=API.db.getAll().meta||{},st=API.getState();
    return {userId:m.actorUserId,userName:m.actorName,name:m.actorName,roleId:st.roleId,role:{id:st.roleId,perms:m.permissions||[]},branchId:st.branchId,permissions:m.permissions||[]};
  }

  function hasPerm(perm) {
    const actor = currentActor();
    return REG.hasPermission(actor.role, perm);
  }

  function getBranches() {
    const db = API.db.getAll();
    if (Array.isArray(db.org_units) && db.org_units.length) return db.org_units;
    return (REG.BRANCHES || []).filter(b => b.id !== 'ALL').map(b => ({ id: b.id, code: b.code || b.id, name: b.label }));
  }

  function getBranchName(unitId) {
    if (!unitId || unitId === 'ALL') return 'جميع الفروع';
    const b = getBranches().find(x => x.id === unitId);
    return b ? (b.name || b.label || unitId) : unitId;
  }

  function getBranchCode(unitId) {
    const b = getBranches().find(x => x.id === unitId);
    if (b && b.code) return String(b.code).replace(/^BR-/, '').toUpperCase();
    return String(unitId || 'GEN').replace(/^BR-/, '').toUpperCase();
  }

  function getUsers() {
    const db = API.db.getAll();
    return Array.isArray(db.users) ? db.users : [];
  }

  function getUserName(userId) {
    if (!userId) return '—';
    const u = getUsers().find(x => x.id === userId);
    if (u) return u.full_name || u.name || userId;
    const map = {
      'USR-OWNER-01': 'م. أسامة دمج (المالك)',
      'USR-FIN-01': 'أ. طارق السقاف (المحاسب)',
      'USR-REV-01': 'أ. نادية العولقي (المراجع المستقل)',
      'USR-OPS-01': 'م. خالد المقطري (العمليات)',
      'USR-INS-01': 'م. هيثم الشيباني (التفتيش)',
      'USR-PAY-01': 'أ. سامي البعداني (أمين الصندوق)'
    };
    return map[userId] || userId;
  }

  function logAudit(action, entityType, entityId, details) {
    if(API.getState().serverMode!=='demo')return;
    const actor = currentActor();
    const db = API.db.getAll();
    const list = Array.isArray(db.audit_events) ? db.audit_events.slice() : [];
    list.unshift({
      id: uid('AUD'),
      at: nowIso(),
      actor_id: actor.userId,
      actor_name: actor.name,
      actor_role: actor.roleId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      details: details || {}
    });
    API.db.set('audit_events', list.slice(0, 500));
  }

  function pushNotification(title, body, severity, linkPage) {
    if(API.getState().serverMode!=='demo')return;
    const db = API.db.getAll();
    const list = Array.isArray(db.notifications) ? db.notifications.slice() : [];
    list.unshift({
      id: uid('NTF'),
      title,
      body: body || '',
      severity: severity || 'info',
      pageId: linkPage || null,
      read: false,
      created_at: nowIso()
    });
    API.db.set('notifications', list.slice(0, 120));
  }

  function nav(pageId, params) {
    if (params) global.__MRASIM_P5_NAV_PARAMS__ = Object.assign({ pageId, ts: Date.now() }, params);
    if (typeof API.navigate === 'function') API.navigate(pageId);
    else if (typeof API.setState === 'function') API.setState({ activePageId: pageId, activeWorkspaceId: 'finance' });
  }

  function consumeNavParams(pageId) {
    const p = global.__MRASIM_P5_NAV_PARAMS__;
    if (p && p.pageId === pageId) {
      global.__MRASIM_P5_NAV_PARAMS__ = null;
      return p;
    }
    return null;
  }

  // =========================================================================
  // 3. Exact Fixed-Point Money Engine (DECIMAL(20,4), scale 10000, Half-Up)
  // =========================================================================
  const money = {
    SCALE,
    FIN_MONEY_MAX,
    toUnits(val) {
      if (val == null || val === '') return 0;
      if (typeof val==='number' && !Number.isFinite(val)) return NaN;
      const raw=String(val).replace(/,/g,'').trim();
      const match=/^([+-]?)(\d+)(?:\.(\d+))?$/.exec(raw);
      if(!match)return NaN;
      const frac=match[3]||'';
      let u=BigInt(match[2])*BigInt(SCALE)+BigInt((frac+'0000').slice(0,4));
      if((frac[4]||'0')>='5')u++;
      return u>BigInt(FIN_MONEY_MAX)?NaN:(match[1]==='-'?-1:1)*Number(u);
    },
    fromUnits(units) {
      const u=Number(units);
      return Number.isSafeInteger(u)&&Math.abs(u)<=FIN_MONEY_MAX?u/SCALE:NaN;
    },
    add(a,b) { return this.fromUnits(this.toUnits(a)+this.toUnits(b)); },
    sub(a,b) { return this.fromUnits(this.toUnits(a)-this.toUnits(b)); },
    mul(a,b) {
      const ua=this.toUnits(a),ub=this.toUnits(b);
      if(!Number.isSafeInteger(ua)||!Number.isSafeInteger(ub))return NaN;
      const sign=(ua<0?-1:1)*(ub<0?-1:1), scale=BigInt(SCALE);
      const q=(BigInt(Math.abs(ua))*BigInt(Math.abs(ub))+scale/2n)/scale;
      return q>BigInt(FIN_MONEY_MAX)?NaN:this.fromUnits(sign*Number(q));
    },
    divHalfUp(a,b) {
      const ua=this.toUnits(a),ub=this.toUnits(b);
      if(!Number.isSafeInteger(ua)||!Number.isSafeInteger(ub)||!ub)return NaN;
      const sign=(ua<0?-1:1)*(ub<0?-1:1),den=BigInt(Math.abs(ub));
      const q=(BigInt(Math.abs(ua))*BigInt(SCALE)+den/2n)/den;
      return q>BigInt(FIN_MONEY_MAX)?NaN:this.fromUnits(sign*Number(q));
    },
    round2(v) { return Math.round((Number(v) || 0) * 100) / 100; },
    isValidPositive(v) {
      const u = this.toUnits(v);
      return Number.isFinite(u) && u > 0 && u <= FIN_MONEY_MAX;
    },
    fmt(val, curr) {
      const n = this.fromUnits(this.toUnits(val));
      const decimals = curr === 'YER-OLD' && Math.abs(n - Math.round(n)) < 0.001 ? 0 : 2;
      const str = n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
      return curr ? `${str} ${curr}` : str;
    },
    fmtSigned(val, curr) {
      const n = this.fromUnits(this.toUnits(val));
      const prefix = n > 0 ? '+' : '';
      return prefix + this.fmt(n, curr);
    }
  };

  // =========================================================================
  // 4. Multi-Currency Isolation (NEVER sum across YER / SAR / USD)
  // =========================================================================
  const currency = {
    SUPPORTED: SUPPORTED_CURRENCIES,
    LABELS: CURRENCY_LABELS,
    isSupported(c) { return SUPPORTED_CURRENCIES.includes(String(c || '').toUpperCase()); },
    assertSame(a, b, msg) {
      const ca = String(a || '').toUpperCase();
      const cb = String(b || '').toUpperCase();
      if (!ca || !cb || ca !== cb) {
        return { ok: false, code: 422, error: msg || `عملة الحركة (${ca}) تختلف عن عملة الأصل (${cb}) — يمنع خلط العملات.` };
      }
      return { ok: true };
    },
    groupByCurrency(rows, amountFn, currFn) {
      const map = {};
      (rows || []).forEach(r => {
        const c = String(currFn ? currFn(r) : (r.currency_code || r.settlement_currency || 'YER-OLD')).toUpperCase();
        const u = money.toUnits(amountFn ? amountFn(r) : (r.settlement_amount != null ? r.settlement_amount : r.amount));
        if (!Number.isFinite(u)) return;
        map[c] = (map[c] || 0) + u;
      });
      const out = {};
      Object.keys(map).forEach(c => { out[c] = money.fromUnits(map[c]); });
      return out;
    },
    renderChips(map, emptyText) {
      const keys = SUPPORTED_CURRENCIES.filter(c => map && map[c] != null && money.toUnits(map[c]) !== 0);
      if (!keys.length) return `<span class="m5a-curr-chip">${esc(emptyText || '0')}</span>`;
      return `<div class="m5a-curr-chips">${keys.map(c => {
        const cls = c === 'YER-OLD' ? 'm5a-c-yer' : (c === 'SAR' ? 'm5a-c-sar' : 'm5a-c-usd');
        return `<span class="m5a-curr-chip ${cls}"><span class="m5a-ltr">${esc(money.fmt(map[c], c))}</span></span>`;
      }).join('')}</div>`;
    }
  };

  // =========================================================================
  // 5. Chart of Accounts (16 Build 46 Kinds + 3 V46.3 Extensions)
  // =========================================================================
  const COA_KINDS = {
    CASH:                { code: '1010', ar: 'الصندوق النقدي', type: 'ASSET', normal: 'DEBIT', treasury: true },
    BANK:                { code: '1020', ar: 'الحساب البنكي', type: 'ASSET', normal: 'DEBIT', treasury: true },
    WALLET:              { code: '1030', ar: 'المحفظة الإلكترونية', type: 'ASSET', normal: 'DEBIT', treasury: true },
    GATEWAY_CLEARING:    { code: '1040', ar: 'تسوية بوابات الدفع', type: 'ASSET', normal: 'DEBIT', treasury: false },
    GATEWAY_CONNECTION:  { code: '1045', ar: 'ربط بوابة الدفع', type: 'META', normal: 'DEBIT', treasury: false },
    RECEIVABLE:          { code: '1110', ar: 'ذمم العملاء المدينة', type: 'ASSET', normal: 'DEBIT', treasury: false },
    SUPPLIER_ADVANCE:    { code: '1310', ar: 'مقدمات الموردين', type: 'ASSET', normal: 'DEBIT', treasury: false },
    STAFF_ADVANCE:       { code: '1320', ar: 'عُهد وسلف الموظفين', type: 'ASSET', normal: 'DEBIT', treasury: false },
    PREPAID_REVENUE:     { code: '2110', ar: 'إيرادات مؤجلة (غير محققة)', type: 'LIABILITY', normal: 'CREDIT', treasury: false },
    DEPOSIT_LIABILITY:   { code: '2120', ar: 'تأمينات التلفيات المحتجزة', type: 'LIABILITY', normal: 'CREDIT', treasury: false },
    CUSTOMER_FUNDS_HELD: { code: '2130', ar: 'أرصدة عملاء غير مطبقة', type: 'LIABILITY', normal: 'CREDIT', treasury: false },
    SUPPLIER_PAYABLE:    { code: '2210', ar: 'ذمم ومستحقات الموردين', type: 'LIABILITY', normal: 'CREDIT', treasury: false },
    OPENING_EQUITY:      { code: '3010', ar: 'الأرصدة الافتتاحية وحقوق الملكية', type: 'EQUITY', normal: 'CREDIT', treasury: false },
    REVENUE:             { code: '4110', ar: 'إيرادات القاعات والمناسبات المحققة', type: 'REVENUE', normal: 'CREDIT', treasury: false },
    DAMAGE_RECOVERY:     { code: '4210', ar: 'تعويضات الأضرار المستقطعة', type: 'REVENUE', normal: 'CREDIT', treasury: false },
    SUPPLIER_COST:       { code: '5110', ar: 'تكاليف خدمات الموردين', type: 'EXPENSE', normal: 'DEBIT', treasury: false },
    OPERATING_EXPENSE:   { code: '5210', ar: 'المصروفات التشغيلية المباشرة', type: 'EXPENSE', normal: 'DEBIT', treasury: false },
    CASH_SHORT_OVER:     { code: '5310', ar: 'فروق جرد الصناديق (عجز / زيادة)', type: 'EXPENSE', normal: 'DEBIT', treasury: false },
    COLLECTION_FEE:      { code: '5410', ar: 'رسوم التحصيل والبنوك', type: 'EXPENSE', normal: 'DEBIT', treasury: false },
    FX_BRIDGE:           { code: '9010', ar: 'حساب وسيط العملات', type: 'META', normal: 'DEBIT', treasury: false }
  };

  const coa = {
    KINDS: COA_KINDS,
    getMeta(kind) { return COA_KINDS[kind] || { code: '9999', ar: kind, type: 'OTHER', normal: 'DEBIT', treasury: false }; },
    isTreasury(kind) { return !!(COA_KINDS[kind] && COA_KINDS[kind].treasury); }
  };

  // =========================================================================
  // 6. Period Lock (V46.3 Backdated Posting Lock on Closed CASH_STATEMENT)
  // =========================================================================
  const periodLock = {
    getClosedRanges(accountId) {
      const db = API.db.getAll();
      const closes = Array.isArray(db.cash_closes) ? db.cash_closes : [];
      const docs = Array.isArray(db.documents) ? db.documents : [];
      const out = [];
      closes.forEach(c => {
        if (c.state === 'CLOSED' && (!accountId || c.account_id === accountId)) {
          out.push({ id: c.id, doc_no: c.document_no || c.id, account_id: c.account_id, from: c.period_from, to: c.period_to, currency_code: c.currency_code });
        }
      });
      docs.forEach(d => {
        if (d.doc_kind === 'CASH_STATEMENT' && d.state === 'ISSUED' && (!accountId || d.statement_account_id === accountId)) {
          if (!out.some(x => x.doc_no === d.document_no && x.account_id === d.statement_account_id)) {
            out.push({ id: d.id, doc_no: d.document_no || d.id, account_id: d.statement_account_id, from: d.statement_from, to: d.statement_to, currency_code: d.currency_code });
          }
        }
      });
      return out;
    },
    isLocked(accountId, isoDateOrTs) {
      if (!accountId || !isoDateOrTs) return null;
      const ts=(value,end=false)=>Date.parse(String(value).length===10?value+(end?'T23:59:59.999Z':'T00:00:00Z'):String(value).replace(' ','T')+(String(value).endsWith('Z')||/[+-]\d\d:\d\d$/.test(String(value))?'':'Z'));
      const t=ts(isoDateOrTs);
      const ranges = this.getClosedRanges(accountId);
      for (const r of ranges) {
        if (r.from && r.to && t >= ts(r.from) && t <= ts(r.to,true)) return r;
      }
      return null;
    },
    assertOpen(accountIds, isoDateOrTs) {
      const ids = Array.isArray(accountIds) ? accountIds : [accountIds];
      for (const aid of ids) {
        const hit = this.isLocked(aid, isoDateOrTs);
        if (hit) {
          return {
            ok: false,
            code: 409,
            error: `الفترة مغلقة بكشف إقفال صندوق معتمد (${hit.doc_no}: ${hit.from.slice(0, 10)} → ${hit.to.slice(0, 10)}) ولا يمكن الترحيل إليها بأثر رجعي.`
          };
        }
      }
      return { ok: true };
    },
    hasOverlap(accountId, fromIso, toIso, excludeCloseId) {
      const db = API.db.getAll();
      const ranges = this.getClosedRanges(accountId);
      for (const r of ranges) {
        if (r.id === excludeCloseId) continue;
        if (r.from < toIso && r.to > fromIso) {
          return { ok: false, code: 409, error: `تتداخل الفترة مع كشف صندوق صادر (${r.doc_no}).` };
        }
      }
      const closes = Array.isArray(db.cash_closes) ? db.cash_closes : [];
      for (const c of closes) {
        if (c.id === excludeCloseId) continue;
        if (c.account_id === accountId && c.state === 'PENDING_APPROVAL') {
          if (c.period_from < toIso && c.period_to > fromIso) {
            return { ok: false, code: 409, error: `تتداخل الفترة مع طلب إقفال صندوق جارٍ (${c.id}).` };
          }
        }
      }
      return { ok: true };
    }
  };

  // =========================================================================
  // 7. Accounts & V46.3 Same-Currency Balance Guard (ALL Outflows)
  // =========================================================================
  const accounts = {
    list(filter) {
      const db = API.db.getAll();
      let rows = Array.isArray(db.financial_accounts) ? db.financial_accounts : [];
      if (filter) {
        if (filter.unit_id && filter.unit_id !== 'ALL') rows = rows.filter(a => a.unit_id === filter.unit_id);
        if (filter.currency_code && filter.currency_code !== 'ALL') rows = rows.filter(a => a.currency_code === filter.currency_code);
        if (filter.treasuryOnly) rows = rows.filter(a => coa.isTreasury(a.account_kind));
        if (filter.kind && filter.kind !== 'ALL') rows = rows.filter(a => a.account_kind === filter.kind);
        if (filter.activeOnly) rows = rows.filter(a => a.state === 'ACTIVE');
      }
      return rows;
    },
    get(accountId) {
      return this.list().find(a => a.id === accountId) || null;
    },
    ensureSystemAccount(unitId, kind, curr) {
      const db = API.db.getAll();
      const list = Array.isArray(db.financial_accounts) ? db.financial_accounts.slice() : [];
      const u = unitId || 'BR-SAN';
      const c = String(curr || 'YER-OLD').toUpperCase();
      let acc = list.find(a => a.unit_id === u && a.account_kind === kind && a.currency_code === c);
      if (acc) return acc;
      const meta = coa.getMeta(kind);
      const bCode = getBranchCode(u);
      acc = {
        id: `ACC-${kind.slice(0, 4)}-${bCode}-${c}`,
        unit_id: u,
        account_code: `${meta.code}-${bCode}-${c}`,
        account_name: `${meta.ar} — ${getBranchName(u)} (${c})`,
        account_kind: kind,
        currency_code: c,
        state: 'ACTIVE',
        display_reference: '',
        row_version: 1,
        created_at: nowIso()
      };
      list.push(acc);
      API.db.set('financial_accounts', list);
      return acc;
    },
    getBalance(accountId, upToIso) {
      const acc = this.get(accountId);
      if (!acc) return 0;
      const db = API.db.getAll();
      const entries = Array.isArray(db.ledger_entries) ? db.ledger_entries : [];
      const normal = coa.getMeta(acc.account_kind).normal;
      let dr = 0, cr = 0;
      for (const e of entries) {
        if (e.account_id !== accountId) continue;
        if (upToIso && String(e.posted_at || e.created_at || '') > upToIso) continue;
        const u = money.toUnits(e.amount);
        if (e.direction === 'DEBIT') dr += u;
        else if (e.direction === 'CREDIT') cr += u;
      }
      return money.fromUnits(normal === 'DEBIT' ? (dr - cr) : (cr - dr));
    },
    getReservedOutflow(accountId) {
      const db = API.db.getAll();
      const ops = Array.isArray(db.financial_operations) ? db.financial_operations : [];
      const outflowKinds = ['DIRECT_EXPENSE', 'SUPPLIER_PAYOUT', 'SUPPLIER_ADVANCE', 'STAFF_ADVANCE', 'CUSTOMER_REFUND', 'DEPOSIT_REFUND', 'INTERNAL_TRANSFER'];
      let sum = 0;
      for (const op of ops) {
        if (op.fund_account_id !== accountId) continue;
        if (!outflowKinds.includes(op.op_kind)) continue;
        if (op.state === 'AWAITING_APPROVAL' || op.state === 'APPROVED' || op.state === 'EXECUTION_PENDING') {
          sum += money.toUnits(op.settlement_amount != null ? op.settlement_amount : op.amount);
        }
      }
      return money.fromUnits(sum);
    },
    getAvailableBalance(accountId) {
      return money.sub(this.getBalance(accountId), this.getReservedOutflow(accountId));
    },
    assertSufficientBalance(accountId, curr, amount) {
      const acc = this.get(accountId);
      if (!acc) return { ok: false, code: 409, error: 'حساب الصرف/الخزينة غير موجود.' };
      if (acc.state !== 'ACTIVE') return { ok: false, code: 409, error: `الحساب (${acc.account_code}) غير نشط (${acc.state}).` };
      const cCheck = currency.assertSame(acc.currency_code, curr, `عملة الحساب (${acc.currency_code}) لا تطابق عملة الصرف (${curr}).`);
      if (!cCheck.ok) return cCheck;
      const avail = this.getAvailableBalance(accountId);
      if (money.toUnits(amount) > money.toUnits(avail)) {
        return {
          ok: false,
          code: 409,
          error: `رصيد الحساب (${acc.account_code}) بعملة ${acc.currency_code} غير كافٍ: المطلوب ${money.fmt(amount, acc.currency_code)} والمتاح ${money.fmt(avail, acc.currency_code)}.`
        };
      }
      return { ok: true, available: avail };
    }
  };

  // =========================================================================
  // 8. 3-Party Segregation of Duties (SoD) & Subject Digest
  // =========================================================================
  const sod = {
    computeDigest(payload) {
      const str = JSON.stringify(payload || {});
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return 'DIG-' + (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
    },
    assertVerifyActor(op, actor) {
      const a = actor || currentActor();
      if (!hasPerm('approve')) return { ok: false, code: 403, error: 'تحتاج صلاحية المراجعة والاعتماد (approve).' };
      if (op && (op.created_actor === a.userId || op.maker_user_id === a.userId)) {
        return { ok: false, code: 403, error: 'يجب أن يطابق القبض مستخدم مستقل عن مسجّله.' };
      }
      return { ok: true };
    },
    assertReviewer(record, actor) {
      const a = actor || currentActor();
      if (!hasPerm('approve')) return { ok: false, code: 403, error: 'يتطلب الطلب مراجعًا مستقلًا ومخوّلًا.' };
      const makerId = record && (record.requested_by_user_id || record.maker_user_id || record.created_actor);
      if (makerId && makerId === a.userId) {
        return { ok: false, code: 403, error: 'يتطلب الطلب مراجعًا مستقلًا ومخوّلًا.' };
      }
      return { ok: true };
    },
    assertExecutor(record, actor) {
      const a = actor || currentActor();
      if (!hasPerm('pay')) return { ok: false, code: 403, error: 'يتطلب التنفيذ صلاحية الصرف المالي (pay).' };
      const makerId = record && (record.requested_by_user_id || record.maker_user_id || record.created_actor);
      const revId = record && (record.decided_by_user_id || record.reviewer_user_id);
      if ((makerId && makerId === a.userId) || (revId && revId === a.userId)) {
        return { ok: false, code: 403, error: 'يتطلب التنفيذ مستخدمًا مستقلًا عن مقدم الطلب ومراجعه.' };
      }
      return { ok: true };
    }
  };

  // =========================================================================
  // 9. Double-Entry Ledger Engine (ΣDR === ΣCR per currency, Immutable)
  // =========================================================================
  const ledger = {
    postJournal(spec) {
      const lines = Array.isArray(spec.lines) ? spec.lines : [];
      if (lines.length < 2) return { ok: false, code: 422, error: 'يجب أن يتكون القيد المحاسبي من سطرين على الأقل.' };
      const curr = String(spec.currency_code || '').toUpperCase();
      if (!currency.isSupported(curr)) return { ok: false, code: 422, error: 'رمز العملة غير صالح.' };

      const db = API.db.getAll();
      const existing = Array.isArray(db.ledger_entries) ? db.ledger_entries : [];
      if (spec.idempotency_key && existing.some(e => e.idempotency_key === spec.idempotency_key)) {
        return { ok: true, idempotent: true, journal_id: existing.find(e => e.idempotency_key === spec.idempotency_key).journal_id };
      }

      const postDate = spec.posted_at || nowIso();
      if (!spec.bypassPeriodLock) {
        const lockCheck = periodLock.assertOpen(lines.map(l => l.account_id), postDate);
        if (!lockCheck.ok) return lockCheck;
      }

      let sumDr = 0, sumCr = 0;
      for (const l of lines) {
        const acc = accounts.get(l.account_id);
        if (!acc) return { ok: false, code: 409, error: `حساب القيد غير موجود (${l.account_id}).` };
        if (acc.currency_code !== curr) {
          return { ok: false, code: 422, error: `عملة الحساب (${acc.currency_code}) لا تطابق عملة القيد (${curr}).` };
        }
        if (!money.isValidPositive(l.amount)) {
          return { ok: false, code: 422, error: 'مبلغ سطر القيد يجب أن يكون موجباً وضمن الحد المسموح.' };
        }
        const u = money.toUnits(l.amount);
        if (l.direction === 'DEBIT') sumDr += u;
        else if (l.direction === 'CREDIT') sumCr += u;
        else return { ok: false, code: 422, error: 'اتجاه سطر القيد يجب أن يكون DEBIT أو CREDIT.' };
      }

      if (sumDr !== sumCr || sumDr <= 0) {
        return { ok: false, code: 409, error: `تعذر تثبيت قيد غير متوازن: المدين ${money.fmt(money.fromUnits(sumDr), curr)} ≠ الدائن ${money.fmt(money.fromUnits(sumCr), curr)}.` };
      }

      const actor = spec.actor || currentActor();
      const journalId = spec.journal_id || uid('JRN');
      const nextEntries = existing.slice();
      lines.forEach((l, idx) => {
        const acc = accounts.get(l.account_id);
        nextEntries.push({
          id: uid('LE'),
          journal_id: journalId,
          operation_id: spec.operation_id || journalId,
          op_kind: spec.op_kind || 'MANUAL_ADJUST',
          unit_id: spec.unit_id || acc.unit_id,
          booking_id: spec.booking_id || null,
          line_no: idx + 1,
          account_id: acc.id,
          account_code: acc.account_code,
          account_name: acc.account_name,
          account_kind: acc.account_kind,
          direction: l.direction,
          amount: money.fromUnits(money.toUnits(l.amount)),
          currency_code: curr,
          description: l.description || spec.description || '',
          idempotency_key: spec.idempotency_key || null,
          posted_at: postDate,
          created_at: postDate,
          created_actor: actor.userId
        });
      });

      API.db.set('ledger_entries', nextEntries);
      bus.emit('ledger:posted', { journal_id: journalId, currency_code: curr, amount: money.fromUnits(sumDr) });
      return { ok: true, journal_id: journalId, total: money.fromUnits(sumDr), currency_code: curr };
    },

    reverseJournal(sourceOpId, reason, actor) {
      const db = API.db.getAll();
      const entries = (Array.isArray(db.ledger_entries) ? db.ledger_entries : []).filter(e => e.operation_id === sourceOpId || e.journal_id === sourceOpId);
      if (!entries.length) return { ok: false, code: 409, error: 'لم يتم العثور على قيود مصدر صالحة للعكس.' };
      const opKind = entries[0].op_kind;
      if (!REVERSIBLE_KINDS.includes(opKind)) {
        return { ok: false, code: 422, error: `لا يمكن عكس حركة من نوع (${opKind}) — استخدم إشعاراً دائناً أو تسوية رسمية.` };
      }
      const ops = Array.isArray(db.financial_operations) ? db.financial_operations : [];
      if (ops.some(o => o.op_kind === 'REVERSAL' && o.source_op_id === sourceOpId && FIN_RESERVED.includes(o.state))) {
        return { ok: false, code: 409, error: 'الحركة الأصلية مرتبطة بطلب عكس أو قيد عكسي بالفعل.' };
      }
      // Check period lock on original entries' date AND current date
      const origLock = periodLock.assertOpen(entries.map(e => e.account_id), entries[0].posted_at);
      if (!origLock.ok) return origLock;

      const flipped = entries.map(e => ({
        account_id: e.account_id,
        direction: e.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT',
        amount: e.amount,
        description: `عكس: ${reason || e.description || sourceOpId}`
      }));
      return this.postJournal({
        operation_id: uid('REV'),
        op_kind: 'REVERSAL',
        unit_id: entries[0].unit_id,
        booking_id: entries[0].booking_id,
        currency_code: entries[0].currency_code,
        description: `عكس قيد ${sourceOpId}: ${reason || ''}`,
        lines: flipped,
        actor
      });
    },

    getJournals(filter) {
      const db = API.db.getAll();
      let entries = Array.isArray(db.ledger_entries) ? db.ledger_entries : [];
      if (filter) {
        if (filter.unit_id && filter.unit_id !== 'ALL') entries = entries.filter(e => e.unit_id === filter.unit_id);
        if (filter.currency_code && filter.currency_code !== 'ALL') entries = entries.filter(e => e.currency_code === filter.currency_code);
        if (filter.op_kind && filter.op_kind !== 'ALL') entries = entries.filter(e => e.op_kind === filter.op_kind);
        if (filter.from) entries = entries.filter(e => String(e.posted_at || '').slice(0, 10) >= filter.from);
        if (filter.to) entries = entries.filter(e => String(e.posted_at || '').slice(0, 10) <= filter.to);
      }
      const map = new Map();
      entries.forEach(e => {
        const jid = e.journal_id || e.operation_id;
        if (!map.has(jid)) {
          map.set(jid, {
            journal_id: jid,
            operation_id: e.operation_id,
            op_kind: e.op_kind,
            unit_id: e.unit_id,
            booking_id: e.booking_id,
            currency_code: e.currency_code,
            posted_at: e.posted_at || e.created_at,
            created_actor: e.created_actor,
            lines: [],
            total_dr: 0,
            total_cr: 0
          });
        }
        const g = map.get(jid);
        g.lines.push(e);
        if (e.direction === 'DEBIT') g.total_dr = money.add(g.total_dr, e.amount);
        else g.total_cr = money.add(g.total_cr, e.amount);
      });
      return Array.from(map.values()).sort((a, b) => String(b.posted_at || '').localeCompare(String(a.posted_at || '')));
    },

    trialBalance(opts) {
      const curr = String((opts && opts.currency_code) || 'YER-OLD').toUpperCase();
      const unitId = (opts && opts.unit_id) || 'ALL';
      const from = opts && opts.from;
      const to = opts && opts.to;
      const db = API.db.getAll();
      const entries = (Array.isArray(db.ledger_entries) ? db.ledger_entries : []).filter(e => {
        if (e.currency_code !== curr) return false;
        if (unitId !== 'ALL' && e.unit_id !== unitId) return false;
        return true;
      });
      const accMap = new Map();
      accounts.list({ unit_id: unitId, currency_code: curr }).forEach(a => {
        accMap.set(a.id, {
          account_id: a.id, account_code: a.account_code, account_name: a.account_name,
          account_kind: a.account_kind, unit_id: a.unit_id, currency_code: curr,
          opening_dr: 0, opening_cr: 0, period_dr: 0, period_cr: 0, closing_dr: 0, closing_cr: 0
        });
      });
      entries.forEach(e => {
        if (!accMap.has(e.account_id)) {
          accMap.set(e.account_id, {
            account_id: e.account_id, account_code: e.account_code || e.account_id,
            account_name: e.account_name || e.account_id, account_kind: e.account_kind || 'OTHER',
            unit_id: e.unit_id, currency_code: curr,
            opening_dr: 0, opening_cr: 0, period_dr: 0, period_cr: 0, closing_dr: 0, closing_cr: 0
          });
        }
        const row = accMap.get(e.account_id);
        const dt = String(e.posted_at || '').slice(0, 10);
        const u = money.toUnits(e.amount);
        if (from && dt < from) {
          if (e.direction === 'DEBIT') row.opening_dr += u;
          else row.opening_cr += u;
        } else if (!to || dt <= to) {
          if (e.direction === 'DEBIT') row.period_dr += u;
          else row.period_cr += u;
        }
      });
      let totDr = 0, totCr = 0, rawDr = 0, rawCr = 0;
      const rows = [];
      accMap.forEach(r => {
        const sumDr = r.opening_dr + r.period_dr;
        const sumCr = r.opening_cr + r.period_cr;
        if (sumDr === 0 && sumCr === 0) return;
        rawDr += sumDr;
        rawCr += sumCr;
        const net = sumDr - sumCr;
        const cDr = net > 0 ? net : 0;
        const cCr = net < 0 ? Math.abs(net) : 0;
        totDr += cDr;
        totCr += cCr;
        rows.push({
          account_id: r.account_id, account_code: r.account_code, account_name: r.account_name,
          account_kind: r.account_kind, unit_id: r.unit_id, currency_code: curr,
          opening_dr: money.fromUnits(r.opening_dr), opening_cr: money.fromUnits(r.opening_cr),
          period_dr: money.fromUnits(r.period_dr), period_cr: money.fromUnits(r.period_cr),
          total_dr: money.fromUnits(sumDr), total_cr: money.fromUnits(sumCr),
          closing_dr: money.fromUnits(cDr), closing_cr: money.fromUnits(cCr)
        });
      });
      rows.sort((a, b) => String(a.account_code).localeCompare(String(b.account_code)));
      return {
        currency_code: curr,
        unit_id: unitId,
        rows,
        raw_dr: money.fromUnits(rawDr),
        raw_cr: money.fromUnits(rawCr),
        closing_dr: money.fromUnits(totDr),
        closing_cr: money.fromUnits(totCr),
        diff: money.fromUnits(rawDr - rawCr),
        balanced: rawDr === rawCr && totDr === totCr
      };
    },

    accountStatement(accountId, from, to) {
      const acc = accounts.get(accountId);
      if (!acc) return { account: null, opening: 0, closing: 0, total_dr: 0, total_cr: 0, rows: [] };
      const db = API.db.getAll();
      const normal = coa.getMeta(acc.account_kind).normal;
      const all = (Array.isArray(db.ledger_entries) ? db.ledger_entries : [])
        .filter(e => e.account_id === accountId)
        .sort((a, b) => String(a.posted_at || '').localeCompare(String(b.posted_at || '')));
      let openingU = 0, drU = 0, crU = 0;
      const rows = [];
      all.forEach(e => {
        const dt = String(e.posted_at || '').slice(0, 10);
        const u = money.toUnits(e.amount);
        const signed = (e.direction === 'DEBIT' ? 1 : -1) * (normal === 'DEBIT' ? 1 : -1) * u;
        if (from && dt < from) {
          openingU += signed;
          return;
        }
        if (to && dt > to) return;
        if (e.direction === 'DEBIT') drU += u;
        else crU += u;
        const prev = rows.length ? money.toUnits(rows[rows.length - 1].running_balance) : openingU;
        const lock = periodLock.isLocked(accountId, e.posted_at);
        rows.push(Object.assign({}, e, {
          running_balance: money.fromUnits(prev + signed),
          locked_doc_no: lock ? lock.doc_no : null
        }));
      });
      const closingU = rows.length ? money.toUnits(rows[rows.length - 1].running_balance) : openingU;
      return {
        account: acc,
        opening: money.fromUnits(openingU),
        total_dr: money.fromUnits(drU),
        total_cr: money.fromUnits(crU),
        closing: money.fromUnits(closingU),
        rows
      };
    }
  };

  // =========================================================================
  // 10. Operations, Document Numbering & Phase 4 Handoff Helpers
  // =========================================================================
  const ops = {
    FIN_RESERVED,
    REVERSIBLE_KINDS,
    nextDocNo(prefix, unitId) {
      const db = API.db.getAll();
      const docs = Array.isArray(db.documents) ? db.documents : [];
      const bCode = getBranchCode(unitId);
      const yr = new Date().getFullYear();
      const stem = `${prefix}-${bCode}-${yr}-`;
      let maxSeq = 0;
      docs.forEach(d => {
        const no = String(d.document_no || '');
        if (no.startsWith(stem)) {
          const n = parseInt(no.slice(stem.length), 10);
          if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
        }
      });
      return stem + String(maxSeq + 1).padStart(6, '0');
    },
    invoiceDue(invoiceId) {
      const db = API.db.getAll();
      const doc = (db.documents || []).find(d => d.id === invoiceId);
      if (!doc) return { invoiced: 0, credited: 0, paid: 0, due: 0, recognized: false };
      const allOps = Array.isArray(db.financial_operations) ? db.financial_operations : [];
      const credited = allOps
        .filter(o => o.op_kind === 'CREDIT_ADJUST' && o.invoice_id === invoiceId && o.state === 'POSTED')
        .reduce((s, o) => money.add(s, o.settlement_amount || o.amount), 0);
      const paid = allOps
        .filter(o => (o.op_kind === 'CUSTOMER_PAY' || o.op_kind === 'APPLY_UNAPPLIED') && o.invoice_id === invoiceId && o.effect_bucket === 'RECEIVABLE' && o.state === 'POSTED')
        .reduce((s, o) => money.add(s, o.settlement_amount || o.amount), 0);
      const refunded = allOps
        .filter(o => o.op_kind === 'CUSTOMER_REFUND' && o.invoice_id === invoiceId && o.effect_bucket === 'RECEIVABLE' && o.state === 'POSTED')
        .reduce((s, o) => money.add(s, o.settlement_amount || o.amount), 0);
      const recognized = allOps.some(o => o.op_kind === 'REVENUE_RECOGNIZE' && (o.invoice_id === invoiceId || o.booking_id === doc.booking_id) && o.state === 'POSTED');
      const netPaid = money.sub(paid, refunded);
      const due = Math.max(0, money.sub(money.sub(doc.total_amount || 0, credited), netPaid));
      return { invoiced: doc.total_amount || 0, credited, paid: netPaid, due, recognized };
    },
    sourceRemaining(sourceOpId) {
      const db = API.db.getAll();
      const allOps = Array.isArray(db.financial_operations) ? db.financial_operations : [];
      const src = allOps.find(o => o.id === sourceOpId);
      if (!src || src.state !== 'POSTED') return 0;
      const used = allOps
        .filter(o => (o.source_op_id === sourceOpId || o.advance_source_id === sourceOpId) && o.op_kind !== 'REVERSAL' && FIN_RESERVED.includes(o.state))
        .reduce((s, o) => money.add(s, o.settlement_amount || o.amount), 0);
      return Math.max(0, money.sub(src.settlement_amount || src.amount, used));
    }
  };

  const handoff = {
    getApprovedDamages(bookingId) {
      const db = API.db.getAll();
      const wos = (db.work_orders || []).filter(w => w.work_kind === 'HANDOVER_CHECK' && w.state !== 'CANCELLED' && (!bookingId || w.booking_id === bookingId));
      const woIds = new Set(wos.map(w => w.id));
      return (db.work_order_lines || []).filter(l => woIds.has(l.work_order_id) && l.line_kind === 'DAMAGE' && (l.state === 'ACCEPTED' || l.state === 'CLOSED'));
    },
    getAcceptedSupplierOrders(unitId) {
      const db = API.db.getAll();
      return (db.work_orders || []).filter(w => w.work_kind === 'SUPPLIER_ORDER' && (!unitId || unitId === 'ALL' || w.unit_id === unitId));
    },
    getVerifiedBeneficiary(ownerKind, ownerId, curr) {
      const db = API.db.getAll();
      const list = (db.beneficiaries || []).filter(b =>
        b.owner_kind === ownerKind &&
        b.owner_id === ownerId &&
        (!curr || b.currency_code === curr)
      );
      const active = list.find(b => b.state === 'ACTIVE' && b.beneficiary_verified_at);
      return { active: active || null, pending: list.find(b => b.state === 'PENDING_APPROVAL') || null, all: list };
    },
    consumeClosureHandoff(payload) {
      if (!payload || !payload.booking_id) return;
      const totals = payload.totalsByCurrency || {};
      Object.keys(totals).forEach(curr => {
        const t = totals[curr];
        if (!t || !money.isValidPositive(t.revenue_amount)) return;
        const unitId = payload.unit_id || 'BR-TAZ';
        const prevAcc = accounts.ensureSystemAccount(unitId, 'PREPAID_REVENUE', curr);
        const revAcc = accounts.ensureSystemAccount(unitId, 'REVENUE', curr);
        const key = payload.idempotency_key || `REVREC-${payload.booking_id}-${curr}`;
        const res = ledger.postJournal({
          operation_id: uid('REVREC'),
          op_kind: 'REVENUE_RECOGNIZE',
          unit_id: unitId,
          booking_id: payload.booking_id,
          currency_code: curr,
          idempotency_key: key,
          description: `اعتراف تلقائي بالإيراد بعد إغلاق المناسبة ${payload.booking_id}`,
          lines: [
            { account_id: prevAcc.id, direction: 'DEBIT', amount: t.revenue_amount, description: 'إقفال الإيراد المؤجل' },
            { account_id: revAcc.id, direction: 'CREDIT', amount: t.revenue_amount, description: 'إثبات إيراد المناسبة المحقق' }
          ]
        });
        if (res.ok && !res.idempotent) {
          const db = API.db.getAll();
          const allOps = Array.isArray(db.financial_operations) ? db.financial_operations.slice() : [];
          allOps.unshift({
            id: uid('OP-REV'),
            unit_id: unitId,
            booking_id: payload.booking_id,
            op_kind: 'REVENUE_RECOGNIZE',
            state: 'POSTED',
            channel: 'INTERNAL',
            settlement_amount: t.revenue_amount,
            settlement_currency: curr,
            effect_bucket: 'REVENUE',
            posted_at: nowIso(),
            created_actor: currentActor().userId,
            row_version: 1
          });
          API.db.set('financial_operations', allOps);
          logAudit('finance.revenue_recognized', 'booking', payload.booking_id, { curr, amount: t.revenue_amount, key });
        }
      });
    },
    initListeners() {
      if (global.__MRASIM_P5_BOOT_LISTENERS__) return;
      global.__MRASIM_P5_BOOT_LISTENERS__ = true;
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('mrasim:finance-handoff', (e) => {
          if (e && e.detail) handoff.consumeClosureHandoff(e.detail);
        });
      }
      if (global.MRASIM_P4 && global.MRASIM_P4.bus && typeof global.MRASIM_P4.bus.on === 'function') {
        global.MRASIM_P4.bus.on('finance.revenue_recognition.handoff', (detail) => handoff.consumeClosureHandoff(detail));
      }
    }
  };

  // =========================================================================
  // 11. Scoped A4 Arabic Print Renderer
  // =========================================================================
  const print = {
    renderVoucherHtml(cfg) {
      const db = API.db.getAll();
      const orgName = (db.org && db.org.legal_name) || 'مؤسسة مراسيم للقاعات والمناسبات';
      const metaRows = (cfg.meta || []).map(m => `<div><strong>${esc(m.label)}:</strong> ${esc(m.value)}</div>`).join('');
      const cols = cfg.columns || [];
      const rows = cfg.rows || [];
      const sigs = cfg.signatures || ['المُعدّ (المحاسب)', 'المراجع المستقل', 'المنفّذ / أمين الصندوق'];
      return `
        <div class="m5a-print-sheet">
          <div class="m5a-print-head">
            <div>
              <h2 class="m5a-print-title">${esc(cfg.title || 'سند مالي رسمي')}</h2>
              <div style="font-size:12px;color:#475569;">${esc(orgName)} ${cfg.branch ? '· ' + esc(cfg.branch) : ''}</div>
            </div>
            <div style="text-align:left;font-size:12px;">
              <div><strong>المرجع:</strong> <span class="m5a-ltr">${esc(cfg.docNo || '—')}</span></div>
              <div><strong>التاريخ:</strong> <span class="m5a-ltr">${esc(cfg.date || todayIso())}</span></div>
              ${cfg.currency ? `<div><strong>العملة:</strong> ${esc(cfg.currency)}</div>` : ''}
            </div>
          </div>
          ${metaRows ? `<div class="m5a-print-meta">${metaRows}</div>` : ''}
          ${cfg.summaryHtml || ''}
          ${cols.length ? `
            <table class="m5a-table" style="border:1px solid #cbd5e1;margin-top:10px;">
              <thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
              <tbody>
                ${rows.length ? rows.map(r => `<tr>${r.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')
                  : `<tr><td colspan="${cols.length}" style="text-align:center;color:#64748b;">لا توجد أسطر</td></tr>`}
              </tbody>
            </table>` : ''}
          ${cfg.footerNote ? `<div style="margin-top:12px;font-size:12px;color:#334155;">${esc(cfg.footerNote)}</div>` : ''}
          <div class="m5a-print-sigs">
            ${sigs.map(s => `<div><div>${esc(s)}</div><div class="m5a-print-sig-line">التوقيع والختم</div></div>`).join('')}
          </div>
        </div>
      `;
    },
    printHtml(html, previewTitle) {
      if (typeof document === 'undefined') return;
      ui.openModal({
        title: previewTitle || 'معاينة الطباعة الرسمية (A4)',
        size: 'lg',
        bodyHtml: html,
        footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إغلاق</button><button type="button" class="m5a-btn m5a-btn-primary" id="m5aDoPrintBtn">🖨️ طباعة A4</button>`,
        onMount(el) {
          const btn = el.querySelector('#m5aDoPrintBtn');
          if (btn) btn.addEventListener('click', () => {
            let mount = document.getElementById('m5aPrintMount');
            if (!mount) {
              mount = document.createElement('div');
              mount.id = 'm5aPrintMount';
              document.body.appendChild(mount);
            }
            mount.innerHTML = html;
            document.body.classList.add('m5a-printing');
            setTimeout(() => {
              if (typeof window.print === 'function') window.print();
              setTimeout(() => document.body.classList.remove('m5a-printing'), 400);
            }, 60);
          });
        }
      });
    }
  };

  // =========================================================================
  // 12. Custom UI Kit (Zero native dropdowns or browser dialogs)
  // =========================================================================
  const ui = {
    toast(msg, kind) {
      if (typeof API.toast === 'function') { API.toast(msg, kind); return; }
      const t = typeof document !== 'undefined' && document.getElementById('toast');
      if (t) {
        t.textContent = msg;
        t.classList.add('is-visible');
        setTimeout(() => t.classList.remove('is-visible'), 3200);
      }
    },
    ddHtml(id, options, selectedValue, placeholder) {
      const sel = (options || []).find(o => String(o.value) === String(selectedValue));
      const label = sel ? sel.label : (placeholder || 'اختر...');
      return `
        <div class="m5a-dd" data-m5a-dd="${esc(id)}" data-value="${esc(selectedValue == null ? '' : selectedValue)}">
          <button type="button" class="m5a-dd-btn">
            <span class="m5a-dd-lbl">${esc(label)}</span>
            <span aria-hidden="true">▾</span>
          </button>
          <div class="m5a-dd-menu" role="listbox">
            ${(options || []).map(o => `
              <button type="button" class="m5a-dd-opt ${String(o.value) === String(selectedValue) ? 'm5a-dd-selected' : ''}"
                data-opt-val="${esc(o.value)}" ${o.disabled ? 'disabled' : ''}>
                <span>${esc(o.label)}</span>
                ${o.meta ? `<span style="font-size:11px;color:#64748b;">${esc(o.meta)}</span>` : ''}
              </button>
            `).join('')}
          </div>
        </div>
      `;
    },
    bindDropdowns(root, onChange) {
      if (!root) return;
      root.querySelectorAll('.m5a-dd').forEach(dd => {
        const id = dd.getAttribute('data-m5a-dd');
        const btn = dd.querySelector('.m5a-dd-btn');
        if (btn) {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const wasOpen = dd.classList.contains('m5a-dd-open');
            document.querySelectorAll('.m5a-dd.m5a-dd-open').forEach(x => x.classList.remove('m5a-dd-open'));
            if (!wasOpen) dd.classList.add('m5a-dd-open');
          });
        }
        dd.querySelectorAll('.m5a-dd-opt').forEach(opt => {
          opt.addEventListener('click', (e) => {
            e.stopPropagation();
            if (opt.disabled) return;
            const val = opt.getAttribute('data-opt-val');
            dd.setAttribute('data-value', val);
            const lbl = dd.querySelector('.m5a-dd-lbl');
            if (lbl) lbl.textContent = opt.querySelector('span').textContent;
            dd.querySelectorAll('.m5a-dd-opt').forEach(x => x.classList.remove('m5a-dd-selected'));
            opt.classList.add('m5a-dd-selected');
            dd.classList.remove('m5a-dd-open');
            if (onChange) onChange(id, val, dd);
          });
        });
      });
    },
    closeKebab() {
      const el = typeof document !== 'undefined' && document.getElementById('m5aKebabFloat');
      if (el) el.classList.remove('m5a-kb-open');
    },
    openKebab(anchorEl, items) {
      if (typeof document === 'undefined') return;
      let el = document.getElementById('m5aKebabFloat');
      if (!el) {
        el = document.createElement('div');
        el.id = 'm5aKebabFloat';
        document.body.appendChild(el);
      }
      el.innerHTML = (items || []).map((it, i) => `
        <button type="button" class="m5a-kb-item ${it.danger ? 'm5a-kb-danger' : ''}" data-kb-idx="${i}" ${it.disabled ? 'disabled' : ''} title="${esc(it.title || '')}">
          <span>${esc(it.label)}</span>
        </button>
      `).join('');
      const rect = anchorEl.getBoundingClientRect();
      el.classList.add('m5a-kb-open');
      const top = Math.min(window.innerHeight - el.offsetHeight - 12, rect.bottom + 6);
      const left = Math.max(12, Math.min(window.innerWidth - el.offsetWidth - 12, rect.left));
      el.style.top = Math.max(12, top) + 'px';
      el.style.left = left + 'px';
      el.querySelectorAll('[data-kb-idx]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(btn.getAttribute('data-kb-idx'));
          ui.closeKebab();
          if (items[idx] && typeof items[idx].onClick === 'function') items[idx].onClick();
        });
      });
    },
    openModal(cfg) {
      if (typeof document === 'undefined') return null;
      const bd = document.createElement('div');
      bd.className = 'm5a-modal-bd';
      const sizeCls = cfg.size === 'sm' ? 'm5a-modal-sm' : (cfg.size === 'lg' ? 'm5a-modal-lg' : '');
      bd.innerHTML = `
        <div class="m5a-modal ${sizeCls}" role="dialog" aria-modal="true">
          <div class="m5a-modal-head">
            <h3 class="m5a-card-title">${esc(cfg.title || '')}</h3>
            <button type="button" class="m5a-btn m5a-btn-sm" data-m5a-close>✕</button>
          </div>
          <div class="m5a-modal-body">${cfg.bodyHtml || ''}</div>
          ${cfg.footerHtml ? `<div class="m5a-modal-foot">${cfg.footerHtml}</div>` : ''}
        </div>
      `;
      const close = () => { if (bd.parentNode) bd.parentNode.removeChild(bd); };
      bd.addEventListener('click', (e) => { if (e.target === bd || e.target.closest('[data-m5a-close]')) close(); });
      document.body.appendChild(bd);
      if (typeof cfg.onMount === 'function') cfg.onMount(bd, close);
      return { el: bd, close };
    },
    openDrawer(cfg) {
      if (typeof document === 'undefined') return null;
      const bd = document.createElement('div');
      bd.className = 'm5a-drawer-bd';
      bd.innerHTML = `
        <div class="m5a-drawer" role="dialog" aria-modal="true">
          <div class="m5a-drawer-head">
            <h3 class="m5a-card-title">${esc(cfg.title || '')}</h3>
            <button type="button" class="m5a-btn m5a-btn-sm" data-m5a-close>✕</button>
          </div>
          <div class="m5a-drawer-body">${cfg.bodyHtml || ''}</div>
          ${cfg.footerHtml ? `<div class="m5a-drawer-foot">${cfg.footerHtml}</div>` : ''}
        </div>
      `;
      const close = () => { if (bd.parentNode) bd.parentNode.removeChild(bd); };
      bd.addEventListener('click', (e) => { if (e.target === bd || e.target.closest('[data-m5a-close]')) close(); });
      document.body.appendChild(bd);
      if (typeof cfg.onMount === 'function') cfg.onMount(bd, close);
      return { el: bd, close };
    },
    confirmDialog(cfg) {
      return ui.openModal({
        title: cfg.title || 'تأكيد الإجراء',
        size: 'sm',
        bodyHtml: `<p style="margin:0;font-size:13px;line-height:1.6;">${esc(cfg.message || '')}</p>`,
        footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إلغاء</button><button type="button" class="m5a-btn ${cfg.danger ? 'm5a-btn-danger' : 'm5a-btn-primary'}" id="m5aCfOk">${esc(cfg.okLabel || 'تأكيد')}</button>`,
        onMount(el, close) {
          const ok = el.querySelector('#m5aCfOk');
          if (ok) ok.addEventListener('click', () => { close(); if (cfg.onConfirm) cfg.onConfirm(); });
        }
      });
    },
    badge(text, tone) {
      const cls = tone === 'ok' ? 'm5a-b-ok' : (tone === 'warn' ? 'm5a-b-warn' : (tone === 'err' ? 'm5a-b-err' : (tone === 'info' ? 'm5a-b-info' : 'm5a-b-muted')));
      return `<span class="m5a-badge ${cls}">${esc(text)}</span>`;
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('click', () => {
      document.querySelectorAll('.m5a-dd.m5a-dd-open').forEach(x => x.classList.remove('m5a-dd-open'));
      ui.closeKebab();
    });
  }

  // =========================================================================
  // 13. Unified Balanced Yemeni Financial Seed (23 Journals, 54 Rows, Diff = 0)
  // =========================================================================
  function hydratePhase5Seed() {
    if (window.MRASIM_PRODUCTION_SQL) return;
    const db = API.db.getAll();
    if (db.meta && db.meta.phase5SeedVersion === SEED_VERSION && Array.isArray(db.ledger_entries) && db.ledger_entries.length >= 40) {
      return;
    }

    const seedAccounts = [
      // Treasury Accounts (8 across BR-SAN, BR-ADN, BR-TAZ in YER, SAR, USD)
      { id: 'ACC-CASH-SAN-YER', unit_id: 'BR-SAN', account_code: '1010-SAN-YER', account_name: 'صندوق فرع صنعاء (ريال يمني)', account_kind: 'CASH', currency_code: 'YER-OLD', state: 'ACTIVE', display_reference: 'خزينة رئيسية - صنعاء', row_version: 1 },
      { id: 'ACC-BANK-SAN-YER', unit_id: 'BR-SAN', account_code: '1020-SAN-YER', account_name: 'بنك الكريمي - فرع صنعاء (YER)', account_kind: 'BANK', currency_code: 'YER-OLD', state: 'ACTIVE', display_reference: 'KRM-••••-1104', row_version: 1 },
      { id: 'ACC-BANK-SAN-USD', unit_id: 'BR-SAN', account_code: '1020-SAN-USD', account_name: 'بنك اليمن والكويت - صنعاء (USD)', account_kind: 'BANK', currency_code: 'USD', state: 'ACTIVE', display_reference: 'YKB-••••-8821', row_version: 1 },
      { id: 'ACC-CASH-ADN-YER', unit_id: 'BR-ADN', account_code: '1010-ADN-YER', account_name: 'صندوق فرع عدن (ريال يمني)', account_kind: 'CASH', currency_code: 'YER-OLD', state: 'ACTIVE', display_reference: 'خزينة رئيسية - عدن', row_version: 1 },
      { id: 'ACC-BANK-ADN-YER', unit_id: 'BR-ADN', account_code: '1020-ADN-YER', account_name: 'بنك الكريمي - فرع عدن (YER)', account_kind: 'BANK', currency_code: 'YER-OLD', state: 'ACTIVE', display_reference: 'KRM-••••-2209', row_version: 1 },
      { id: 'ACC-BANK-ADN-USD', unit_id: 'BR-ADN', account_code: '1020-ADN-USD', account_name: 'بنك اليمن والكويت - عدن (USD)', account_kind: 'BANK', currency_code: 'USD', state: 'ACTIVE', display_reference: 'YKB-••••-7740', row_version: 1 },
      { id: 'ACC-CASH-TAZ-SAR', unit_id: 'BR-TAZ', account_code: '1010-TAZ-SAR', account_name: 'صندوق فرع تعز (ريال سعودي)', account_kind: 'CASH', currency_code: 'SAR', state: 'ACTIVE', display_reference: 'خزينة رئيسية - تعز', row_version: 1 },
      { id: 'ACC-BANK-TAZ-SAR', unit_id: 'BR-TAZ', account_code: '1020-TAZ-SAR', account_name: 'بنك الكريمي - فرع تعز (SAR)', account_kind: 'BANK', currency_code: 'SAR', state: 'ACTIVE', display_reference: 'KRM-••••-3318', row_version: 1 },
      // Control & GL Sub-Accounts
      { id: 'ACC-RECV-SAN-YER', unit_id: 'BR-SAN', account_code: '1110-SAN-YER', account_name: 'ذمم العملاء - صنعاء (YER)', account_kind: 'RECEIVABLE', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-RECV-ADN-YER', unit_id: 'BR-ADN', account_code: '1110-ADN-YER', account_name: 'ذمم العملاء - عدن (YER)', account_kind: 'RECEIVABLE', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-RECV-TAZ-SAR', unit_id: 'BR-TAZ', account_code: '1110-TAZ-SAR', account_name: 'ذمم العملاء - تعز (SAR)', account_kind: 'RECEIVABLE', currency_code: 'SAR', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-PREV-SAN-YER', unit_id: 'BR-SAN', account_code: '2110-SAN-YER', account_name: 'إيرادات مؤجلة - صنعاء (YER)', account_kind: 'PREPAID_REVENUE', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-PREV-ADN-YER', unit_id: 'BR-ADN', account_code: '2110-ADN-YER', account_name: 'إيرادات مؤجلة - عدن (YER)', account_kind: 'PREPAID_REVENUE', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-PREV-TAZ-SAR', unit_id: 'BR-TAZ', account_code: '2110-TAZ-SAR', account_name: 'إيرادات مؤجلة - تعز (SAR)', account_kind: 'PREPAID_REVENUE', currency_code: 'SAR', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-REV-TAZ-SAR',  unit_id: 'BR-TAZ', account_code: '4110-TAZ-SAR', account_name: 'إيرادات محققة - تعز (SAR)', account_kind: 'REVENUE', currency_code: 'SAR', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-DEPL-ADN-YER', unit_id: 'BR-ADN', account_code: '2120-ADN-YER', account_name: 'تأمينات التلفيات - عدن (YER)', account_kind: 'DEPOSIT_LIABILITY', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-DMGR-ADN-YER', unit_id: 'BR-ADN', account_code: '4210-ADN-YER', account_name: 'تعويضات الأضرار - عدن (YER)', account_kind: 'DAMAGE_RECOVERY', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-HELD-SAN-USD', unit_id: 'BR-SAN', account_code: '2130-SAN-USD', account_name: 'أرصدة عملاء غير مطبقة - صنعاء (USD)', account_kind: 'CUSTOMER_FUNDS_HELD', currency_code: 'USD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-SUPC-ADN-YER', unit_id: 'BR-ADN', account_code: '5110-ADN-YER', account_name: 'تكاليف موردين - عدن (YER)', account_kind: 'SUPPLIER_COST', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-SUPP-ADN-YER', unit_id: 'BR-ADN', account_code: '2210-ADN-YER', account_name: 'ذمم موردين - عدن (YER)', account_kind: 'SUPPLIER_PAYABLE', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-SUPC-TAZ-SAR', unit_id: 'BR-TAZ', account_code: '5110-TAZ-SAR', account_name: 'تكاليف موردين - تعز (SAR)', account_kind: 'SUPPLIER_COST', currency_code: 'SAR', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-SUPP-TAZ-SAR', unit_id: 'BR-TAZ', account_code: '2210-TAZ-SAR', account_name: 'ذمم موردين - تعز (SAR)', account_kind: 'SUPPLIER_PAYABLE', currency_code: 'SAR', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-SUAD-ADN-USD', unit_id: 'BR-ADN', account_code: '1310-ADN-USD', account_name: 'مقدمات موردين - عدن (USD)', account_kind: 'SUPPLIER_ADVANCE', currency_code: 'USD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-SADV-SAN-YER', unit_id: 'BR-SAN', account_code: '1320-SAN-YER', account_name: 'عُهد وسلف الموظفين - صنعاء (YER)', account_kind: 'STAFF_ADVANCE', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-SADV-ADN-YER', unit_id: 'BR-ADN', account_code: '1320-ADN-YER', account_name: 'عُهد وسلف الموظفين - عدن (YER)', account_kind: 'STAFF_ADVANCE', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-OPEX-SAN-YER', unit_id: 'BR-SAN', account_code: '5210-SAN-YER', account_name: 'مصروفات تشغيلية - صنعاء (YER)', account_kind: 'OPERATING_EXPENSE', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-OVSH-ADN-YER', unit_id: 'BR-ADN', account_code: '5310-ADN-YER', account_name: 'فروق جرد الصناديق - عدن (YER)', account_kind: 'CASH_SHORT_OVER', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-EQUITY-SAN-YER', unit_id: 'BR-SAN', account_code: '3010-SAN-YER', account_name: 'أرصدة افتتاحية - صنعاء (YER)', account_kind: 'OPENING_EQUITY', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-EQUITY-ADN-YER', unit_id: 'BR-ADN', account_code: '3010-ADN-YER', account_name: 'أرصدة افتتاحية - عدن (YER)', account_kind: 'OPENING_EQUITY', currency_code: 'YER-OLD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-EQUITY-TAZ-SAR', unit_id: 'BR-TAZ', account_code: '3010-TAZ-SAR', account_name: 'أرصدة افتتاحية - تعز (SAR)', account_kind: 'OPENING_EQUITY', currency_code: 'SAR', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-EQUITY-SAN-USD', unit_id: 'BR-SAN', account_code: '3010-SAN-USD', account_name: 'أرصدة افتتاحية - صنعاء (USD)', account_kind: 'OPENING_EQUITY', currency_code: 'USD', state: 'ACTIVE', row_version: 1 },
      { id: 'ACC-EQUITY-ADN-USD', unit_id: 'BR-ADN', account_code: '3010-ADN-USD', account_name: 'أرصدة افتتاحية - عدن (USD)', account_kind: 'OPENING_EQUITY', currency_code: 'USD', state: 'ACTIVE', row_version: 1 }
    ];

    const existingAccs = Array.isArray(db.financial_accounts) ? db.financial_accounts.slice() : [];
    seedAccounts.forEach(sa => {
      if (!existingAccs.some(x => x.id === sa.id)) existingAccs.push(sa);
    });
    API.db.set('financial_accounts', existingAccs);

    // Seed Documents (Invoices, Receipts, Closed Cash Statement)
    const seedDocs = [
      { id: 'DOC-INV-301', unit_id: 'BR-SAN', booking_id: 'BKG-2026-301', doc_kind: 'INVOICE', document_no: 'INV-SAN-2026-000001', state: 'ISSUED', currency_code: 'YER-OLD', total_amount: 2150000, issued_at: '2026-12-18T10:00:00Z', due_at: '2026-12-30', revision_no: 1, row_version: 1, party_snapshot: { name: 'آل المتوكل' } },
      { id: 'DOC-INV-304', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', doc_kind: 'INVOICE', document_no: 'INV-ADN-2026-000001', state: 'ISSUED', currency_code: 'YER-OLD', total_amount: 1620000, issued_at: '2026-12-19T10:00:00Z', due_at: '2026-12-28', revision_no: 1, row_version: 1, party_snapshot: { name: 'د. سارة الحميري' } },
      { id: 'DOC-INV-305', unit_id: 'BR-TAZ', booking_id: 'BKG-2026-305', doc_kind: 'INVOICE', document_no: 'INV-TAZ-2026-000001', state: 'ISSUED', currency_code: 'SAR', total_amount: 16800, issued_at: '2026-12-20T10:00:00Z', due_at: '2027-01-05', revision_no: 1, row_version: 1, party_snapshot: { name: 'أ. عبدالرحمن الشرعبي' } },
      { id: 'DOC-INV-308', unit_id: 'BR-TAZ', booking_id: 'BKG-2026-308', doc_kind: 'INVOICE', document_no: 'INV-TAZ-2026-000002', state: 'ISSUED', currency_code: 'SAR', total_amount: 12000, issued_at: '2026-12-15T10:00:00Z', due_at: '2026-12-22', revision_no: 1, row_version: 1, party_snapshot: { name: 'أ. عبدالرحمن الشرعبي' } },
      { id: 'DOC-CS-SAN-2026-001', unit_id: 'BR-SAN', doc_kind: 'CASH_STATEMENT', document_no: 'CS-SAN-2026-000001', state: 'ISSUED', statement_account_id: 'ACC-CASH-SAN-YER', statement_from: '2026-12-20T00:00:00Z', statement_to: '2026-12-25T23:59:59Z', currency_code: 'YER-OLD', total_amount: 2290000, issued_at: '2026-12-26T08:00:00Z', row_version: 1 }
    ];
    const existingDocs = Array.isArray(db.documents) ? db.documents.slice() : [];
    seedDocs.forEach(sd => { if (!existingDocs.some(x => x.id === sd.id)) existingDocs.push(sd); });
    API.db.set('documents', existingDocs);

    // Seed Cash Closes (1 Closed Period + 1 Pending Close with -5,000 YER variance)
    const seedCloses = [
      {
        id: 'CC-SAN-2026-001', document_no: 'CS-SAN-2026-000001', unit_id: 'BR-SAN', account_id: 'ACC-CASH-SAN-YER',
        currency_code: 'YER-OLD', period_from: '2026-12-20T00:00:00Z', period_to: '2026-12-25T23:59:59Z',
        opening_balance: 2500000, period_inflows: 15000, period_outflows: 225000, expected_balance: 2290000,
        counted_amount: 2290000, variance: 0, state: 'CLOSED', blind_mode: true,
        maker_user_id: 'USR-FIN-01', reviewer_user_id: 'USR-REV-01', decided_at: '2026-12-26T08:00:00Z', reason: 'إقفال أسبوعي مطابق تماماً'
      },
      {
        id: 'CC-ADN-2026-002', approval_id: 'AP-501', unit_id: 'BR-ADN', account_id: 'ACC-CASH-ADN-YER',
        currency_code: 'YER-OLD', period_from: '2026-12-26T00:00:00Z', period_to: '2026-12-27T23:59:59Z',
        opening_balance: 1200000, period_inflows: 200000, period_outflows: 120000, expected_balance: 1280000,
        counted_amount: 1275000, variance: -5000, state: 'PENDING_APPROVAL', blind_mode: true,
        maker_user_id: 'USR-FIN-01', reviewer_user_id: null, created_at: '2026-12-28T09:00:00Z',
        reason: 'عجز نقدي طفيف (5,000 ريال) بانتظار المراجعة وترحيل قيد 5310.'
      }
    ];
    API.db.set('cash_closes', seedCloses);

    // Seed Staff Advances (1 Settled + 1 Active)
    const seedAdvances = [
      {
        id: 'ADV-2026-501', voucher_no: 'AV-SAN-2026-000001', settlement_no: 'STV-SAN-2026-000001',
        unit_id: 'BR-SAN', custodian_user_id: 'USR-OPS-01', custodian_name: 'م. خالد المقطري',
        fund_account_id: 'ACC-CASH-SAN-YER', currency_code: 'YER-OLD', channel: 'CASH',
        amount: 80000, settled_expense_amount: 65000, cash_return_amount: 15000, cash_topup_amount: 0, remaining_amount: 0,
        state: 'SETTLED', purpose: 'مشتريات ضيافة وتجهيزات طارئة لصالة صنعاء',
        issued_at: '2026-12-21T09:00:00Z', due_date: '2026-12-26', settled_at: '2026-12-24T14:00:00Z',
        maker_user_id: 'USR-FIN-01', reviewer_user_id: 'USR-REV-01', executor_user_id: 'USR-PAY-01'
      },
      {
        id: 'ADV-2026-502', voucher_no: 'AV-ADN-2026-000001', settlement_no: null,
        unit_id: 'BR-ADN', custodian_user_id: 'USR-INS-01', custodian_name: 'م. هيثم الشيباني',
        fund_account_id: 'ACC-CASH-ADN-YER', currency_code: 'YER-OLD', channel: 'CASH',
        amount: 120000, settled_expense_amount: 0, cash_return_amount: 0, cash_topup_amount: 0, remaining_amount: 120000,
        state: 'ACTIVE', purpose: 'عهدة نقل ومستلزمات فحص الجاهزية - فرع عدن',
        issued_at: '2026-12-26T10:30:00Z', due_date: '2027-01-03', settled_at: null,
        maker_user_id: 'USR-FIN-01', reviewer_user_id: 'USR-REV-01', executor_user_id: 'USR-PAY-01'
      }
    ];
    API.db.set('staff_advances', seedAdvances);

    // Seed Financial Operations (Receipts, Deposits, Accruals, Expenses, Pending 3-Party SoD Payout OP-PAY-501)
    const seedOps = [
      { id: 'OP-PAY-301', unit_id: 'BR-SAN', booking_id: 'BKG-2026-301', invoice_id: 'DOC-INV-301', op_kind: 'CUSTOMER_PAY', state: 'POSTED', channel: 'BANK', channel_account_id: 'ACC-BANK-SAN-YER', fund_account_id: 'ACC-BANK-SAN-YER', settlement_amount: 600000, settlement_currency: 'YER-OLD', payment_purpose: 'INSTALLMENT', effect_bucket: 'RECEIVABLE', external_reference: 'KRM-301-881', voucher_no: 'RC-SAN-2026-000001', posted_at: '2026-12-19T11:00:00Z', created_actor: 'USR-FIN-01', verified_by: 'USR-REV-01', row_version: 1 },
      { id: 'OP-PAY-304', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', invoice_id: 'DOC-INV-304', op_kind: 'CUSTOMER_PAY', state: 'POSTED', channel: 'BANK', channel_account_id: 'ACC-BANK-ADN-YER', fund_account_id: 'ACC-BANK-ADN-YER', settlement_amount: 1620000, settlement_currency: 'YER-OLD', payment_purpose: 'INSTALLMENT', effect_bucket: 'RECEIVABLE', external_reference: 'KRM-304-902', voucher_no: 'RC-ADN-2026-000001', posted_at: '2026-12-20T12:00:00Z', created_actor: 'USR-FIN-01', verified_by: 'USR-REV-01', row_version: 1 },
      { id: 'OP-DEP-304', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', invoice_id: null, op_kind: 'DEPOSIT_IN', state: 'POSTED', channel: 'CASH', channel_account_id: 'ACC-CASH-ADN-YER', fund_account_id: 'ACC-CASH-ADN-YER', settlement_amount: 200000, settlement_currency: 'YER-OLD', payment_purpose: 'SECURITY', effect_bucket: 'DEPOSIT', external_reference: 'CSH-DEP-304', voucher_no: 'DR-ADN-2026-000001', posted_at: '2026-12-26T09:30:00Z', created_actor: 'USR-FIN-01', verified_by: 'USR-REV-01', row_version: 1 },
      { id: 'OP-DDT-304', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', source_op_id: 'OP-DEP-304', op_kind: 'DEPOSIT_DEDUCT', state: 'POSTED', channel: 'INTERNAL', settlement_amount: 45000, settlement_currency: 'YER-OLD', effect_bucket: 'DEPOSIT', damage_line_id: 'WOL-408', damage_proof_ref: 'PRF-WOL-408-IMG', posted_at: '2026-12-27T15:00:00Z', created_actor: 'USR-FIN-01', decided_by_user_id: 'USR-REV-01', executed_by_user_id: 'USR-PAY-01', row_version: 1 },
      { id: 'OP-PAY-308', unit_id: 'BR-TAZ', booking_id: 'BKG-2026-308', invoice_id: 'DOC-INV-308', op_kind: 'CUSTOMER_PAY', state: 'POSTED', channel: 'BANK', channel_account_id: 'ACC-BANK-TAZ-SAR', fund_account_id: 'ACC-BANK-TAZ-SAR', settlement_amount: 12000, settlement_currency: 'SAR', payment_purpose: 'INSTALLMENT', effect_bucket: 'RECEIVABLE', external_reference: 'KRM-308-774', voucher_no: 'RC-TAZ-2026-000001', posted_at: '2026-12-16T10:00:00Z', created_actor: 'USR-FIN-01', verified_by: 'USR-REV-01', row_version: 1 },
      { id: 'OP-REV-308', unit_id: 'BR-TAZ', booking_id: 'BKG-2026-308', invoice_id: 'DOC-INV-308', op_kind: 'REVENUE_RECOGNIZE', state: 'POSTED', channel: 'INTERNAL', settlement_amount: 12000, settlement_currency: 'SAR', effect_bucket: 'REVENUE', posted_at: '2026-12-22T18:00:00Z', created_actor: 'USR-OPS-01', row_version: 1 },
      { id: 'OP-PAY-305', unit_id: 'BR-TAZ', booking_id: 'BKG-2026-305', invoice_id: 'DOC-INV-305', op_kind: 'CUSTOMER_PAY', state: 'POSTED', channel: 'BANK', channel_account_id: 'ACC-BANK-TAZ-SAR', fund_account_id: 'ACC-BANK-TAZ-SAR', settlement_amount: 8000, settlement_currency: 'SAR', payment_purpose: 'INSTALLMENT', effect_bucket: 'RECEIVABLE', external_reference: 'KRM-305-441', voucher_no: 'RC-TAZ-2026-000002', posted_at: '2026-12-21T13:00:00Z', created_actor: 'USR-FIN-01', verified_by: 'USR-REV-01', row_version: 1 },
      { id: 'OP-PAY-302', unit_id: 'BR-SAN', booking_id: 'BKG-2026-302', invoice_id: null, op_kind: 'CUSTOMER_PAY', state: 'POSTED', channel: 'BANK', channel_account_id: 'ACC-BANK-SAN-USD', fund_account_id: 'ACC-BANK-SAN-USD', settlement_amount: 1500, settlement_currency: 'USD', payment_purpose: 'BOOKING_ADVANCE', effect_bucket: 'UNAPPLIED', external_reference: 'YKB-302-119', voucher_no: 'RC-SAN-2026-000002', posted_at: '2026-12-23T11:30:00Z', created_actor: 'USR-FIN-01', verified_by: 'USR-REV-01', row_version: 1 },
      { id: 'OP-ACC-403', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', supplier_id: 'SUP-02', work_order_id: 'WO-SUP-403', op_kind: 'SUPPLIER_ACCRUAL', state: 'POSTED', channel: 'INTERNAL', settlement_amount: 225000, settlement_currency: 'YER-OLD', effect_bucket: 'SUPPLIER_PAYABLE', posted_at: '2026-12-26T16:00:00Z', created_actor: 'USR-INS-01', row_version: 1 },
      { id: 'OP-PAY-501', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', supplier_id: 'SUP-02', work_order_id: 'WO-SUP-403', source_op_id: 'OP-ACC-403', beneficiary_id: 'BEN-003', beneficiary_mask: '••••••0202', op_kind: 'SUPPLIER_PAYOUT', state: 'APPROVED', channel: 'BANK', channel_account_id: 'ACC-BANK-ADN-YER', fund_account_id: 'ACC-BANK-ADN-YER', settlement_amount: 225000, settlement_currency: 'YER-OLD', effect_bucket: 'SUPPLIER_PAYABLE', requested_by_user_id: 'USR-FIN-01', decided_by_user_id: 'USR-REV-01', approval_id: 'AP-502', created_actor: 'USR-FIN-01', posted_at: null, row_version: 2 },
      { id: 'OP-ACC-407', unit_id: 'BR-TAZ', booking_id: 'BKG-2026-305', supplier_id: 'SUP-05', work_order_id: 'WO-SUP-407', op_kind: 'SUPPLIER_ACCRUAL', state: 'POSTED', channel: 'INTERNAL', settlement_amount: 1800, settlement_currency: 'SAR', effect_bucket: 'SUPPLIER_PAYABLE', posted_at: '2026-12-23T15:00:00Z', created_actor: 'USR-INS-01', row_version: 1 },
      { id: 'OP-PAY-407', unit_id: 'BR-TAZ', booking_id: 'BKG-2026-305', supplier_id: 'SUP-05', work_order_id: 'WO-SUP-407', source_op_id: 'OP-ACC-407', beneficiary_id: 'BEN-006', beneficiary_mask: 'نقدي - تعز', op_kind: 'SUPPLIER_PAYOUT', state: 'POSTED', channel: 'CASH', channel_account_id: 'ACC-CASH-TAZ-SAR', fund_account_id: 'ACC-CASH-TAZ-SAR', settlement_amount: 1800, settlement_currency: 'SAR', effect_bucket: 'SUPPLIER_PAYABLE', voucher_no: 'SV-TAZ-2026-000001', external_reference: 'SV-407-CASH', requested_by_user_id: 'USR-FIN-01', decided_by_user_id: 'USR-REV-01', executed_by_user_id: 'USR-PAY-01', posted_at: '2026-12-24T11:00:00Z', created_actor: 'USR-FIN-01', row_version: 3 },
      { id: 'OP-SADV-404', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', supplier_id: 'SUP-04', work_order_id: 'WO-SUP-404', beneficiary_id: 'BEN-005', beneficiary_mask: 'YKB-••••-5501', op_kind: 'SUPPLIER_ADVANCE', state: 'POSTED', channel: 'BANK', channel_account_id: 'ACC-BANK-ADN-USD', fund_account_id: 'ACC-BANK-ADN-USD', settlement_amount: 150, settlement_currency: 'USD', effect_bucket: 'SUPPLIER_ADVANCE', voucher_no: 'SV-ADN-2026-000001', external_reference: 'YKB-ADV-404', requested_by_user_id: 'USR-FIN-01', decided_by_user_id: 'USR-REV-01', executed_by_user_id: 'USR-PAY-01', posted_at: '2026-12-25T10:00:00Z', created_actor: 'USR-FIN-01', row_version: 3 },
      { id: 'OP-EXP-501', unit_id: 'BR-SAN', booking_id: null, op_kind: 'DIRECT_EXPENSE', state: 'POSTED', channel: 'CASH', channel_account_id: 'ACC-CASH-SAN-YER', fund_account_id: 'ACC-CASH-SAN-YER', settlement_amount: 145000, settlement_currency: 'YER-OLD', expense_category: 'FUEL', effect_bucket: 'EXPENSE', voucher_no: 'PV-SAN-2026-000001', external_reference: 'PV-FUEL-501', description: 'ديزل مولدات الكهرباء - فرع صنعاء (فترة مقفلة)', requested_by_user_id: 'USR-FIN-01', decided_by_user_id: 'USR-REV-01', executed_by_user_id: 'USR-PAY-01', posted_at: '2026-12-22T12:00:00Z', created_actor: 'USR-FIN-01', row_version: 3 }
    ];
    API.db.set('financial_operations', seedOps);

    // Seed 23 Mathematically Balanced Journals (54 rows: YER=18,585,000 | SAR=114,400 | USD=29,650)
    API.db.set('ledger_entries', []);
    const seedJournals = [
      { id: 'JRN-OPN-YER', op: 'OPENING_BALANCE', unit: 'BR-SAN', curr: 'YER-OLD', at: '2026-12-01T00:00:00Z', lines: [['ACC-CASH-SAN-YER','DEBIT',2500000,'رصيد افتتاحي صندوق صنعاء'],['ACC-BANK-SAN-YER','DEBIT',5000000,'رصيد افتتاحي بنك صنعاء'],['ACC-CASH-ADN-YER','DEBIT',1200000,'رصيد افتتاحي صندوق عدن'],['ACC-BANK-ADN-YER','DEBIT',3000000,'رصيد افتتاحي بنك عدن'],['ACC-EQUITY-SAN-YER','CREDIT',7500000,'أرصدة افتتاحية صنعاء'],['ACC-EQUITY-ADN-YER','CREDIT',4200000,'أرصدة افتتاحية عدن']] },
      { id: 'JRN-INV-301', op: 'INVOICE_ISSUE', unit: 'BR-SAN', bkg: 'BKG-2026-301', curr: 'YER-OLD', at: '2026-12-18T10:00:00Z', lines: [['ACC-RECV-SAN-YER','DEBIT',2150000,'فاتورة BKG-2026-301'],['ACC-PREV-SAN-YER','CREDIT',2150000,'إيراد مؤجل BKG-2026-301']] },
      { id: 'JRN-PAY-301', op: 'CUSTOMER_PAY', unit: 'BR-SAN', bkg: 'BKG-2026-301', curr: 'YER-OLD', at: '2026-12-19T11:00:00Z', lines: [['ACC-BANK-SAN-YER','DEBIT',600000,'قبض RC-SAN-2026-000001'],['ACC-RECV-SAN-YER','CREDIT',600000,'سداد ذمم BKG-2026-301']] },
      { id: 'JRN-INV-304', op: 'INVOICE_ISSUE', unit: 'BR-ADN', bkg: 'BKG-2026-304', curr: 'YER-OLD', at: '2026-12-19T10:00:00Z', lines: [['ACC-RECV-ADN-YER','DEBIT',1620000,'فاتورة BKG-2026-304'],['ACC-PREV-ADN-YER','CREDIT',1620000,'إيراد مؤجل BKG-2026-304']] },
      { id: 'JRN-PAY-304', op: 'CUSTOMER_PAY', unit: 'BR-ADN', bkg: 'BKG-2026-304', curr: 'YER-OLD', at: '2026-12-20T12:00:00Z', lines: [['ACC-BANK-ADN-YER','DEBIT',1620000,'قبض RC-ADN-2026-000001'],['ACC-RECV-ADN-YER','CREDIT',1620000,'سداد ذمم BKG-2026-304']] },
      { id: 'JRN-DEP-304', op: 'DEPOSIT_IN', unit: 'BR-ADN', bkg: 'BKG-2026-304', curr: 'YER-OLD', at: '2026-12-26T09:30:00Z', lines: [['ACC-CASH-ADN-YER','DEBIT',200000,'تأمين تلفيات DR-ADN-2026-000001'],['ACC-DEPL-ADN-YER','CREDIT',200000,'التزام تأمين BKG-2026-304']] },
      { id: 'JRN-DDT-304', op: 'DEPOSIT_DEDUCT', unit: 'BR-ADN', bkg: 'BKG-2026-304', curr: 'YER-OLD', at: '2026-12-27T15:00:00Z', lines: [['ACC-DEPL-ADN-YER','DEBIT',45000,'استقطاع ضرر WOL-408'],['ACC-DMGR-ADN-YER','CREDIT',45000,'تعويض أضرار BKG-2026-304']] },
      { id: 'JRN-ACC-403', op: 'SUPPLIER_ACCRUAL', unit: 'BR-ADN', bkg: 'BKG-2026-304', curr: 'YER-OLD', at: '2026-12-26T16:00:00Z', lines: [['ACC-SUPC-ADN-YER','DEBIT',225000,'استحقاق WO-SUP-403'],['ACC-SUPP-ADN-YER','CREDIT',225000,'ذمة المورد SUP-02']] },
      { id: 'JRN-ADV-501', op: 'STAFF_ADVANCE', unit: 'BR-SAN', curr: 'YER-OLD', at: '2026-12-21T09:00:00Z', lines: [['ACC-SADV-SAN-YER','DEBIT',80000,'صرف عهدة ADV-2026-501'],['ACC-CASH-SAN-YER','CREDIT',80000,'خروج نقدي صندوق صنعاء']] },
      { id: 'JRN-SET-501', op: 'STAFF_SETTLEMENT', unit: 'BR-SAN', curr: 'YER-OLD', at: '2026-12-24T14:00:00Z', lines: [['ACC-OPEX-SAN-YER','DEBIT',65000,'مصروف تسوية ADV-2026-501'],['ACC-CASH-SAN-YER','DEBIT',15000,'رد فائض عهدة للصندوق'],['ACC-SADV-SAN-YER','CREDIT',80000,'إقفال عهدة ADV-2026-501']] },
      { id: 'JRN-ADV-502', op: 'STAFF_ADVANCE', unit: 'BR-ADN', curr: 'YER-OLD', at: '2026-12-26T10:30:00Z', lines: [['ACC-SADV-ADN-YER','DEBIT',120000,'صرف عهدة ADV-2026-502'],['ACC-CASH-ADN-YER','CREDIT',120000,'خروج نقدي صندوق عدن']] },
      { id: 'JRN-EXP-501', op: 'DIRECT_EXPENSE', unit: 'BR-SAN', curr: 'YER-OLD', at: '2026-12-22T12:00:00Z', lines: [['ACC-OPEX-SAN-YER','DEBIT',145000,'مصروف ديزل مولدات PV-SAN-2026-000001'],['ACC-CASH-SAN-YER','CREDIT',145000,'صرف نقدي صندوق صنعاء']] },
      // SAR
      { id: 'JRN-OPN-SAR', op: 'OPENING_BALANCE', unit: 'BR-TAZ', curr: 'SAR', at: '2026-12-01T00:00:00Z', lines: [['ACC-CASH-TAZ-SAR','DEBIT',15000,'رصيد افتتاحي صندوق تعز'],['ACC-BANK-TAZ-SAR','DEBIT',35000,'رصيد افتتاحي بنك تعز'],['ACC-EQUITY-TAZ-SAR','CREDIT',50000,'أرصدة افتتاحية تعز']] },
      { id: 'JRN-INV-308', op: 'INVOICE_ISSUE', unit: 'BR-TAZ', bkg: 'BKG-2026-308', curr: 'SAR', at: '2026-12-15T10:00:00Z', lines: [['ACC-RECV-TAZ-SAR','DEBIT',12000,'فاتورة BKG-2026-308'],['ACC-PREV-TAZ-SAR','CREDIT',12000,'إيراد مؤجل BKG-2026-308']] },
      { id: 'JRN-PAY-308', op: 'CUSTOMER_PAY', unit: 'BR-TAZ', bkg: 'BKG-2026-308', curr: 'SAR', at: '2026-12-16T10:00:00Z', lines: [['ACC-BANK-TAZ-SAR','DEBIT',12000,'قبض RC-TAZ-2026-000001'],['ACC-RECV-TAZ-SAR','CREDIT',12000,'سداد ذمم BKG-2026-308']] },
      { id: 'JRN-REV-308', op: 'REVENUE_RECOGNIZE', unit: 'BR-TAZ', bkg: 'BKG-2026-308', curr: 'SAR', at: '2026-12-22T18:00:00Z', idem: 'REVREC-BKG-2026-308-SAR', lines: [['ACC-PREV-TAZ-SAR','DEBIT',12000,'إقفال إيراد مؤجل DOC-CLS-BKG-2026-308'],['ACC-REV-TAZ-SAR','CREDIT',12000,'اعتراف إيراد محقق BKG-2026-308']] },
      { id: 'JRN-INV-305', op: 'INVOICE_ISSUE', unit: 'BR-TAZ', bkg: 'BKG-2026-305', curr: 'SAR', at: '2026-12-20T10:00:00Z', lines: [['ACC-RECV-TAZ-SAR','DEBIT',16800,'فاتورة BKG-2026-305'],['ACC-PREV-TAZ-SAR','CREDIT',16800,'إيراد مؤجل BKG-2026-305']] },
      { id: 'JRN-PAY-305', op: 'CUSTOMER_PAY', unit: 'BR-TAZ', bkg: 'BKG-2026-305', curr: 'SAR', at: '2026-12-21T13:00:00Z', lines: [['ACC-BANK-TAZ-SAR','DEBIT',8000,'قبض RC-TAZ-2026-000002'],['ACC-RECV-TAZ-SAR','CREDIT',8000,'سداد جزئي BKG-2026-305']] },
      { id: 'JRN-ACC-407', op: 'SUPPLIER_ACCRUAL', unit: 'BR-TAZ', bkg: 'BKG-2026-305', curr: 'SAR', at: '2026-12-23T15:00:00Z', lines: [['ACC-SUPC-TAZ-SAR','DEBIT',1800,'استحقاق WO-SUP-407'],['ACC-SUPP-TAZ-SAR','CREDIT',1800,'ذمة المورد SUP-05']] },
      { id: 'JRN-PAY-407', op: 'SUPPLIER_PAYOUT', unit: 'BR-TAZ', bkg: 'BKG-2026-305', curr: 'SAR', at: '2026-12-24T11:00:00Z', lines: [['ACC-SUPP-TAZ-SAR','DEBIT',1800,'صرف SV-TAZ-2026-000001'],['ACC-CASH-TAZ-SAR','CREDIT',1800,'صرف نقدي صندوق تعز']] },
      // USD
      { id: 'JRN-OPN-USD', op: 'OPENING_BALANCE', unit: 'BR-SAN', curr: 'USD', at: '2026-12-01T00:00:00Z', lines: [['ACC-BANK-SAN-USD','DEBIT',20000,'رصيد افتتاحي بنك صنعاء USD'],['ACC-BANK-ADN-USD','DEBIT',8000,'رصيد افتتاحي بنك عدن USD'],['ACC-EQUITY-SAN-USD','CREDIT',20000,'أرصدة افتتاحية صنعاء USD'],['ACC-EQUITY-ADN-USD','CREDIT',8000,'أرصدة افتتاحية عدن USD']] },
      { id: 'JRN-PAY-302', op: 'CUSTOMER_PAY', unit: 'BR-SAN', bkg: 'BKG-2026-302', curr: 'USD', at: '2026-12-23T11:30:00Z', lines: [['ACC-BANK-SAN-USD','DEBIT',1500,'عربون BKG-2026-302'],['ACC-HELD-SAN-USD','CREDIT',1500,'رصيد غير مطبق BKG-2026-302']] },
      { id: 'JRN-SADV-404', op: 'SUPPLIER_ADVANCE', unit: 'BR-ADN', bkg: 'BKG-2026-304', curr: 'USD', at: '2026-12-25T10:00:00Z', lines: [['ACC-SUAD-ADN-USD','DEBIT',150,'مقدم مورد WO-SUP-404'],['ACC-BANK-ADN-USD','CREDIT',150,'حوالة بنك عدن USD']] }
    ];

    seedJournals.forEach(j => {
      ledger.postJournal({
        journal_id: j.id,
        operation_id: j.id,
        op_kind: j.op,
        unit_id: j.unit,
        booking_id: j.bkg || null,
        currency_code: j.curr,
        posted_at: j.at,
        idempotency_key: j.idem || ('SEED-' + j.id),
        bypassPeriodLock: true,
        actor: { userId: 'USR-FIN-01' },
        lines: j.lines.map(l => ({ account_id: l[0], direction: l[1], amount: l[2], description: l[3] }))
      });
    });

    const curMeta = Object.assign({}, API.db.getAll().meta || {}, { phase5SeedVersion: SEED_VERSION });
    API.db.set('meta', curMeta);
  }

  injectBaseStyles();
  hydratePhase5Seed();
  handoff.initListeners();

  global.MRASIM_P5 = {
    version: '5.0.0',
    money,
    currency,
    coa,
    accounts,
    periodLock,
    sod,
    ledger,
    ops,
    handoff,
    print,
    ui,
    util: {
      esc, uid, nowIso, todayIso, normalizeArabic, resolveEffectiveBranch,
      currentActor, hasPerm, getBranches, getBranchName, getBranchCode,
      getUsers, getUserName, logAudit, pushNotification, nav, consumeNavParams, bus
    },
    hydratePhase5Seed
  };
})(window);
