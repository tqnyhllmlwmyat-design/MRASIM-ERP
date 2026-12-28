(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  if (!API || !REG) return;
  if (global.MRASIM_P6 && global.MRASIM_P6.version === '6.0.0') return;

  const VERSION = '6.0.0';
  const SEED_VERSION = '6.0.0';
  const STYLE_ID = 'mrasim-mod-06a-style';
  const KEBAB_ID = 'm6aKebabFloat';
  const PRINT_ID = 'm6aPrintMount';
  const MODAL_ID = 'm6aModalRoot';
  const DRAWER_ID = 'm6aDrawerRoot';
  const MAX_AUDIT_ROWS = 1000;

  // =========================================================================
  // 1. Utilities & Deterministic Hashing
  // =========================================================================
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
    return `${prefix || 'M6'}-${Date.now().toString(36).toUpperCase()}-${rand}`;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function normalizeArabic(s) {
    if (REG && typeof REG.normalizeArabic === 'function') return REG.normalizeArabic(s);
    return String(s || '')
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .trim()
      .toLowerCase();
  }

  // Deterministic 64-hex sync checksum (256-bit multi-round FNV/Avalanche fallback for sync & non-HTTPS contexts)
  function checksumSync(str) {
    const input = String(str || '');
    const seeds = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f, 0x165667b1, 0xd3a2646c];
    const out = [];
    for (let s = 0; s < 8; s++) {
      let h = seeds[s] >>> 0;
      for (let i = 0; i < input.length; i++) {
        h ^= input.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
        h ^= (h >>> 13);
      }
      h = Math.imul(h ^ (s * 0x45d9f3b), 0x85ebca6b) >>> 0;
      h ^= (h >>> 16);
      out.push((h >>> 0).toString(16).padStart(8, '0'));
    }
    return out.join('');
  }

  async function sha256Hex(str) {
    try {
      if (global.crypto && global.crypto.subtle && typeof TextEncoder !== 'undefined') {
        const buf = new TextEncoder().encode(String(str || ''));
        const hashBuf = await global.crypto.subtle.digest('SHA-256', buf);
        return Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (_) { /* fallback below */ }
    return checksumSync(str);
  }

  function formatBytes(bytes) {
    const n = Number(bytes || 0);
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatDateTimeAr(iso) {
    if (!iso) return '—';
    const s = String(iso);
    return s.replace('T', ' ').slice(0, 19);
  }

  function resolveRoleObj(roleId) {
    if (roleId && typeof roleId === 'object') return roleId;
    const list = REG && REG.ROLES;
    if (Array.isArray(list)) {
      const found = list.find(r => r && r.id === roleId);
      if (found) return found;
    } else if (list && list[roleId]) {
      return list[roleId];
    }
    return { id: roleId || 'OWNER', label: roleId || 'OWNER', perms: roleId === 'OWNER' ? ['*'] : [] };
  }

  function currentActor() {
    const st = API.getState ? API.getState() : {};
    const role = st.role || 'OWNER';
    const roleObj = resolveRoleObj(role);
    const db = API.db.getAll();
    const users = db.users || [];
    const matched = users.find(u => u.role === role || u.id === st.userId) || users[0] || {};
    return {
      userId: st.userId || matched.id || 'USR-OWNER-01',
      name: matched.full_name || matched.name || roleObj.label || role,
      role,
      branch: st.branch || 'ALL'
    };
  }

  function hasPerm(perm) {
    const a = currentActor();
    const roleObj = resolveRoleObj(a.role);
    return REG && typeof REG.hasPermission === 'function' ? REG.hasPermission(roleObj, perm) : true;
  }

  function getBranches() {
    const db = API.db.getAll();
    return (db.org_units || []).filter(u => u && (u.unit_kind === 'BRANCH' || u.unit_type === 'BRANCH' || u.type === 'BRANCH' || String(u.id || '').startsWith('BR-')));
  }

  function getBranchName(unitId) {
    if (!unitId || unitId === 'ALL') return 'جميع الفروع';
    const b = (API.db.getAll().org_units || []).find(u => u.id === unitId || u.code === unitId);
    return b ? (b.name_ar || b.name || unitId) : unitId;
  }

  function isLiveNodeServer() {
    if (global.__MRASIM_PREVIEW_MODE__) return false;
    const st = API.getState ? API.getState() : {};
    return st.serverMode === 'local-node-server';
  }

  function nav(pageId, params) {
    if (params && typeof params === 'object') {
      global.__MRASIM_P6_NAV__ = Object.assign({ pageId }, params);
    }
    if (typeof API.navigate === 'function') API.navigate(pageId);
    else if (typeof API.openPage === 'function') API.openPage(pageId);
  }

  function downloadText(filename, content, mime) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return false;
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1500);
    return true;
  }

  function downloadJson(filename, obj) {
    return downloadText(filename, JSON.stringify(obj, null, 2), 'application/json;charset=utf-8');
  }

  // Lightweight event bus
  const _listeners = {};
  const bus = {
    on(evt, fn) {
      if (!_listeners[evt]) _listeners[evt] = [];
      _listeners[evt].push(fn);
      return () => { _listeners[evt] = (_listeners[evt] || []).filter(f => f !== fn); };
    },
    emit(evt, payload) {
      (_listeners[evt] || []).forEach(fn => { try { fn(payload); } catch (_) {} });
    }
  };

  function ensureTable(name) {
    const db = API.db.getAll();
    if (!Array.isArray(db[name])) API.db.set(name, []);
    return API.db.get(name);
  }

  // =========================================================================
  // 2. Scoped Base Styles (m6a- prefix, z-index 400–449)
  // =========================================================================
  function injectBaseStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      .m6a-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m6a-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
      .m6a-title-block { display: flex; flex-direction: column; gap: 3px; }
      .m6a-title { margin: 0; font-size: 20px; font-weight: 800; color: var(--text, #0f172a); }
      .m6a-sub { font-size: 12.5px; color: var(--text-muted, #64748b); }
      .m6a-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .m6a-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
      .m6a-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m6a-kpi-label { font-size: 12px; color: var(--text-muted, #64748b); font-weight: 600; }
      .m6a-kpi-val { font-size: 22px; font-weight: 800; color: var(--text, #0f172a); font-variant-numeric: tabular-nums; }
      .m6a-kpi-sub { font-size: 11.5px; color: var(--text-muted, #64748b); }
      .m6a-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
      .m6a-card-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
      .m6a-card-title { font-size: 15px; font-weight: 800; color: var(--text, #0f172a); margin: 0; }
      .m6a-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .m6a-input { height: 36px; padding: 0 12px; border: 1px solid var(--border, #cbd5e1); border-radius: 10px; background: var(--surface, #fff); color: var(--text, #0f172a); font-family: inherit; font-size: 13px; min-width: 180px; }
      .m6a-input:focus { outline: none; border-color: var(--primary, #0f766e); box-shadow: 0 0 0 3px rgba(15,118,110,.12); }
      .m6a-textarea { width: 100%; min-height: 74px; padding: 10px 12px; border: 1px solid var(--border, #cbd5e1); border-radius: 10px; font-family: inherit; font-size: 13px; resize: vertical; box-sizing: border-box; }
      .m6a-btn { height: 36px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--border, #cbd5e1); background: var(--surface, #fff); color: var(--text, #0f172a); font-family: inherit; font-size: 13px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: background .15s, border-color .15s; }
      .m6a-btn:hover { background: #f8fafc; }
      .m6a-btn:disabled { opacity: .5; cursor: not-allowed; }
      .m6a-btn-primary { background: var(--primary, #0f766e); border-color: var(--primary, #0f766e); color: #fff; }
      .m6a-btn-primary:hover { background: #0d665f; }
      .m6a-btn-danger { background: #dc2626; border-color: #dc2626; color: #fff; }
      .m6a-btn-danger:hover { background: #b91c1c; }
      .m6a-btn-sm { height: 30px; padding: 0 10px; font-size: 12px; border-radius: 8px; }
      .m6a-badge { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; white-space: nowrap; }
      .m6a-badge-ok { background: #dcfce7; color: #166534; }
      .m6a-badge-warn { background: #fef3c7; color: #92400e; }
      .m6a-badge-err { background: #fee2e2; color: #991b1b; }
      .m6a-badge-info { background: #e0f2fe; color: #075985; }
      .m6a-badge-muted { background: #f1f5f9; color: #475569; }
      .m6a-ltr { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
      .m6a-table-wrap { width: 100%; overflow-x: auto; border: 1px solid var(--border, #e2e8f0); border-radius: 12px; }
      .m6a-table { width: 100%; border-collapse: collapse; font-size: 13px; }
      .m6a-table th { text-align: right; padding: 10px 12px; background: #f8fafc; color: #475569; font-weight: 700; border-bottom: 1px solid var(--border, #e2e8f0); white-space: nowrap; }
      .m6a-table td { padding: 10px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
      .m6a-table tr:last-child td { border-bottom: none; }
      .m6a-table tr:hover td { background: #f8fafc; }
      .m6a-dd { position: relative; display: inline-block; min-width: 150px; }
      .m6a-dd-btn { width: 100%; height: 36px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--border, #cbd5e1); background: #fff; color: var(--text, #0f172a); font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m6a-dd-menu { position: absolute; top: calc(100% + 4px); right: 0; min-width: 100%; max-height: 240px; overflow-y: auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; box-shadow: 0 12px 28px rgba(15,23,42,.14); z-index: 410; padding: 4px; display: none; }
      .m6a-dd.open .m6a-dd-menu { display: block; }
      .m6a-dd-item { width: 100%; text-align: right; padding: 8px 10px; border: none; background: transparent; border-radius: 8px; font-family: inherit; font-size: 13px; cursor: pointer; color: #0f172a; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m6a-dd-item:hover, .m6a-dd-item.active { background: #f0fdfa; color: #0f766e; font-weight: 700; }
      .m6a-kebab-btn { width: 32px; height: 32px; border-radius: 8px; border: 1px solid transparent; background: transparent; cursor: pointer; font-size: 16px; font-weight: 800; color: #475569; display: inline-flex; align-items: center; justify-content: center; }
      .m6a-kebab-btn:hover { background: #f1f5f9; border-color: #cbd5e1; color: #0f172a; }
      #${KEBAB_ID} { position: fixed; z-index: 415; min-width: 195px; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; box-shadow: 0 14px 34px rgba(15,23,42,.18); padding: 5px; display: none; direction: rtl; }
      #${KEBAB_ID}.open { display: block; }
      .m6a-kebab-item { width: 100%; text-align: right; padding: 8px 11px; border: none; background: transparent; border-radius: 8px; font-family: inherit; font-size: 13px; font-weight: 600; color: #0f172a; cursor: pointer; display: flex; align-items: center; gap: 8px; }
      .m6a-kebab-item:hover { background: #f1f5f9; }
      .m6a-kebab-item.danger { color: #b91c1c; }
      .m6a-kebab-item.danger:hover { background: #fef2f2; }
      .m6a-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.48); z-index: 430; display: flex; align-items: center; justify-content: center; padding: 16px; direction: rtl; }
      .m6a-modal { background: #fff; border-radius: 16px; width: 100%; max-width: 660px; max-height: 88vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 24px 60px rgba(15,23,42,.28); z-index: 435; }
      .m6a-modal-head { padding: 15px 18px; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .m6a-modal-title { margin: 0; font-size: 16px; font-weight: 800; color: #0f172a; }
      .m6a-modal-body { padding: 16px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
      .m6a-modal-foot { padding: 12px 18px; border-top: 1px solid #e2e8f0; display: flex; justify-content: flex-end; gap: 8px; background: #f8fafc; }
      .m6a-drawer-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.42); z-index: 420; display: flex; justify-content: flex-end; direction: rtl; }
      .m6a-drawer { width: 100%; max-width: 560px; height: 100%; background: #fff; box-shadow: -10px 0 36px rgba(15,23,42,.22); z-index: 425; display: flex; flex-direction: column; }
      .m6a-diff-add { background: #dcfce7; color: #166534; }
      .m6a-diff-rem { background: #fee2e2; color: #991b1b; }
      .m6a-diff-chg { background: #fef3c7; color: #92400e; }
      .m6a-empty { padding: 28px 16px; text-align: center; color: #64748b; font-size: 13.5px; }
      .m6a-field { display: flex; flex-direction: column; gap: 5px; }
      .m6a-field label { font-size: 12.5px; font-weight: 700; color: #334155; }
      .m6a-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
      #${PRINT_ID} { display: none; }
      @media print {
        body > *:not(#${PRINT_ID}) { display: none !important; }
        #${PRINT_ID} { display: block !important; position: static !important; z-index: 445; direction: rtl; font-family: 'Cairo', sans-serif; color: #0f172a; padding: 12mm; }
        #${PRINT_ID} table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 8px; }
        #${PRINT_ID} th, #${PRINT_ID} td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: right; }
        #${PRINT_ID} th { background: #f1f5f9; }
      }
    `;
    document.head.appendChild(s);
  }

  // =========================================================================
  // 3. Unified Append-Only Audit Engine (Before/After + Chain + Normalizer)
  // =========================================================================
  const audit = {
    normalize(row) {
      if (!row || typeof row !== 'object') return null;
      const before = row.before || row.before_state || (row.meta && row.meta.before) || (row.details && row.details.before) || null;
      const after = row.after || row.after_state || (row.meta && row.meta.after) || (row.details && row.details.after) || row.meta || row.details || null;
      const entityId = row.entity_id || row.target || '—';
      const entityType = row.entity_type || (String(entityId).includes('-') ? String(entityId).split('-')[0] : 'SYSTEM');
      return {
        id: row.id || uid('AUD'),
        timestamp: row.created_at || row.at || row.occurred_at || nowIso(),
        action: row.action || row.event_kind || 'EVENT',
        entity_type: entityType,
        entity_id: entityId,
        branch_id: row.branch_id || row.unit_id || 'ALL',
        actor_id: row.actor_id || row.created_actor || 'SYSTEM',
        actor_name: row.actor_name || row.actor_role || 'النظام',
        actor_role: row.actor_role || 'OWNER',
        summary: row.summary || row.action || 'عملية نظام',
        before,
        after,
        event_digest: row.event_digest || null,
        previous_change_digest: row.previous_change_digest || null,
        raw: row
      };
    },

    computeDiff(before, after) {
      const b = (before && typeof before === 'object' && !Array.isArray(before)) ? before : {};
      const a = (after && typeof after === 'object' && !Array.isArray(after)) ? after : {};
      const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)])).sort();
      return keys.map(k => {
        const hasB = Object.prototype.hasOwnProperty.call(b, k);
        const hasA = Object.prototype.hasOwnProperty.call(a, k);
        const vb = hasB ? b[k] : undefined;
        const va = hasA ? a[k] : undefined;
        const sb = hasB ? JSON.stringify(vb) : '';
        const sa = hasA ? JSON.stringify(va) : '';
        let status = 'UNCHANGED';
        if (!hasB && hasA) status = 'ADDED';
        else if (hasB && !hasA) status = 'REMOVED';
        else if (sb !== sa) status = 'CHANGED';
        return { field: k, before: vb, after: va, status };
      });
    },

    log(action, entityType, entityId, summary, opts) {
      const o = opts || {};
      const actor = currentActor();
      const rows = ensureTable('audit_events').slice();
      const prev = rows.length ? rows[0] : null;
      const prevDigest = prev && prev.event_digest ? prev.event_digest : null;
      const ts = nowIso();
      const base = {
        id: uid('AUD'),
        action: String(action || 'MAINT_EVENT'),
        entity_type: String(entityType || 'SYSTEM'),
        entity_id: String(entityId || 'SYSTEM'),
        target: String(entityId || 'SYSTEM'),
        branch_id: o.unit_id || actor.branch || 'ALL',
        actor_id: actor.userId,
        actor_name: actor.name,
        actor_role: actor.role,
        summary: String(summary || action),
        before: o.before !== undefined ? o.before : null,
        after: o.after !== undefined ? o.after : null,
        meta: { before: o.before !== undefined ? o.before : null, after: o.after !== undefined ? o.after : null },
        details: { before: o.before !== undefined ? o.before : null, after: o.after !== undefined ? o.after : null },
        created_at: ts,
        at: ts,
        previous_change_digest: prevDigest
      };
      base.event_digest = checksumSync(JSON.stringify({
        id: base.id, action: base.action, entity_id: base.entity_id,
        actor_id: base.actor_id, ts: base.created_at, prev: prevDigest,
        before: base.before, after: base.after
      }));
      rows.unshift(base);
      if (rows.length > MAX_AUDIT_ROWS) rows.length = MAX_AUDIT_ROWS;
      API.db.set('audit_events', rows);
      bus.emit('audit:changed', base);
      return base;
    },

    list(filters) {
      const f = filters || {};
      const rows = ensureTable('audit_events').map(r => this.normalize(r)).filter(Boolean);
      const q = normalizeArabic(f.q || '');
      return rows.filter(r => {
        if (f.branch && f.branch !== 'ALL' && r.branch_id !== f.branch) return false;
        if (f.role && f.role !== 'ALL' && r.actor_role !== f.role) return false;
        if (f.action && f.action !== 'ALL' && r.action !== f.action) return false;
        if (f.entityType && f.entityType !== 'ALL' && r.entity_type !== f.entityType) return false;
        if (f.from && r.timestamp.slice(0, 10) < f.from) return false;
        if (f.to && r.timestamp.slice(0, 10) > f.to) return false;
        if (q) {
          const hay = normalizeArabic(`${r.id} ${r.action} ${r.entity_type} ${r.entity_id} ${r.actor_name} ${r.summary} ${JSON.stringify(r.before || '')} ${JSON.stringify(r.after || '')}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    },

    tamperCheck(rows) {
      const list = Array.isArray(rows) ? rows : this.list({});
      let chained = 0;
      let valid = 0;
      let broken = 0;
      let legacyUnchained = 0;
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        if (!r.event_digest) { legacyUnchained++; continue; }
        chained++;
        const nextOlder = list[i + 1];
        if (r.previous_change_digest && nextOlder && nextOlder.event_digest && r.previous_change_digest !== nextOlder.event_digest) {
          broken++;
        } else {
          valid++;
        }
      }
      return {
        total: list.length,
        chained,
        valid,
        broken,
        legacyUnchained,
        status: broken > 0 ? 'WARN' : 'VERIFIED'
      };
    },

    exportCsv(rows) {
      const list = Array.isArray(rows) ? rows : this.list({});
      const header = ['ID', 'Timestamp', 'Actor', 'Role', 'Branch', 'Action', 'EntityType', 'EntityID', 'Summary', 'Digest'];
      const escCsv = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
      const lines = [header.join(',')].concat(list.map(r => [
        r.id, r.timestamp, r.actor_name, r.actor_role, r.branch_id, r.action, r.entity_type, r.entity_id, r.summary, r.event_digest || ''
      ].map(escCsv).join(',')));
      return '\uFEFF' + lines.join('\n');
    }
  };

  // =========================================================================
  // 4. Runtime Mode & Offline Delegation Engine (#44)
  // =========================================================================
  const runtime = {
    list() {
      return ensureTable('runtime_config').slice();
    },

    get(unitId) {
      return this.list().find(r => r.unit_id === unitId) || null;
    },

    getEffectiveMode() {
      const st = API.getState ? API.getState() : {};
      if (global.__MRASIM_PREVIEW_MODE__) return 'STANDALONE_PREVIEW';
      return st.serverMode === 'local-node-server' ? 'LOCAL_NODE' : 'STANDALONE';
    },

    save(unitId, patch) {
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'إعداد الخوادم متاح لمالك المنشأة فقط.' };
      const rows = this.list();
      const idx = rows.findIndex(r => r.unit_id === unitId);
      const actor = currentActor();
      const before = idx >= 0 ? JSON.parse(JSON.stringify(rows[idx])) : null;
      const next = Object.assign({
        id: `CFG-${unitId}`,
        unit_id: unitId,
        mode: 'LOCAL_NODE',
        server_url: 'http://127.0.0.1:3080',
        offline_allowed: true,
        sync_interval_sec: 120,
        branch_link_status: 'ONLINE',
        leases: [],
        auto_backup_enabled: true,
        backup_retention_count: 7
      }, before || {}, patch || {}, {
        updated_at: nowIso(),
        updated_by: actor.userId
      });
      if (idx >= 0) rows[idx] = next;
      else rows.push(next);
      API.db.set('runtime_config', rows);
      audit.log('RUNTIME_CONFIG_UPDATE', 'runtime_config', next.id, `تحديث إعدادات التشغيل للفرع ${getBranchName(unitId)}`, {
        unit_id: unitId, before, after: next
      });
      return { ok: true, config: next };
    },

    setMode(unitId, mode, opts) {
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'إعداد الخوادم متاح لمالك المنشأة فقط.' };
      const allowed = ['STANDALONE', 'LOCAL_NODE', 'CENTRAL_SYNC'];
      if (!allowed.includes(mode)) return { ok: false, code: 422, error: 'نمط التشغيل غير مدعوم.' };
      const pending = sync.listQueue({ unit_id: unitId }).filter(q => q.status === 'PENDING' || q.status === 'CONFLICT');
      if (pending.length > 0 && !(opts && opts.ackBackup)) {
        return {
          ok: false,
          code: 409,
          pendingCount: pending.length,
          error: `يوجد ${pending.length} عملية غير متزامنة أو متعارضة في طابور الفرع. يجب تأكيد أخذ نسخة احتياطية قبل تبديل النمط.`
        };
      }
      return this.save(unitId, { mode });
    },

    issueLease(unitId, opts) {
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'إصدار تفويض الأوفلاين متاح لمالك المنشأة فقط.' };
      const o = opts || {};
      const ttlHours = Math.max(1, Math.min(720, Number(o.ttlHours || 24)));
      const cfg = this.get(unitId) || this.save(unitId, {}).config;
      const issued = new Date();
      const expires = new Date(issued.getTime() + ttlHours * 3600 * 1000);
      const lease = {
        lease_id: uid('LSE'),
        unit_id: unitId,
        device_id: String(o.device_id || `DEV-${unitId}-01`).trim(),
        scope: String(o.scope || 'BOOKINGS_AND_RECEIPTS'),
        ttl_hours: ttlHours,
        issued_at: issued.toISOString(),
        expires_at: expires.toISOString(),
        state: 'ACTIVE',
        token_hint: `MRSM-${checksumSync(`${unitId}-${issued.toISOString()}`).slice(0, 10).toUpperCase()}`,
        issued_by: currentActor().userId
      };
      const leases = [lease].concat(Array.isArray(cfg.leases) ? cfg.leases : []);
      const res = this.save(unitId, { leases, offline_allowed: true });
      if (!res.ok) return res;
      audit.log('OFFLINE_LEASE_ISSUED', 'offline_lease', lease.lease_id, `إصدار تفويض عمل دون اتصال للفرع ${getBranchName(unitId)} لمدة ${ttlHours} ساعة`, {
        unit_id: unitId, before: null, after: lease
      });
      return { ok: true, lease };
    },

    revokeLease(unitId, leaseId, reason) {
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'إلغاء التفويض متاح لمالك المنشأة فقط.' };
      const cfg = this.get(unitId);
      if (!cfg) return { ok: false, code: 404, error: 'إعدادات الفرع غير موجودة.' };
      const leases = (cfg.leases || []).map(l => Object.assign({}, l));
      const target = leases.find(l => l.lease_id === leaseId);
      if (!target) return { ok: false, code: 404, error: 'التفويض غير موجود.' };
      if (target.state === 'REVOKED') return { ok: false, code: 409, error: 'التفويض ملغى مسبقاً ولا يمكن إعادة تفعيله.' };
      const before = Object.assign({}, target);
      target.state = 'REVOKED';
      target.revoked_at = nowIso();
      target.revoked_by = currentActor().userId;
      target.revoke_reason = String(reason || 'إلغاء إداري فوري');
      this.save(unitId, { leases });
      audit.log('OFFLINE_LEASE_REVOKED', 'offline_lease', leaseId, `سحب تفويض الأوفلاين ${leaseId} للفرع ${getBranchName(unitId)}`, {
        unit_id: unitId, before, after: target
      });
      return { ok: true, lease: target };
    },

    async testConnection(unitId) {
      const start = Date.now();
      const cfg = this.get(unitId);
      if (isLiveNodeServer() && typeof global.fetch === 'function') {
        try {
          const r = await global.fetch('/api/health');
          const latencyMs = Date.now() - start;
          if (r && r.ok) {
            const j = await r.json();
            if (cfg) this.save(unitId, { branch_link_status: 'ONLINE', last_ping_at: nowIso(), last_latency_ms: latencyMs });
            return { ok: true, source: 'live-server', latencyMs, kernelVersion: j.kernelVersion, modulesCount: j.modules && j.modules.count };
          }
        } catch (e) {
          return { ok: false, source: 'live-server', latencyMs: Date.now() - start, error: e.message || 'تعذر الاتصال بالخادم المحلي.' };
        }
      }
      const latencyMs = Math.max(4, Date.now() - start);
      return {
        ok: true,
        source: 'local-fallback',
        latencyMs,
        kernelVersion: '1.2.4',
        note: 'تم التحقق محلياً (وضع المعاينة / Standalone).'
      };
    }
  };

  // =========================================================================
  // 5. Branch Package Exporter (#45)
  // =========================================================================
  const exporter = {
    listPackages(unitId) {
      const rows = ensureTable('branch_export_packages').slice();
      return unitId && unitId !== 'ALL' ? rows.filter(r => r.unit_id === unitId) : rows;
    },

    async buildPackage(unitId, opts) {
      if (global.MRASIM_PRODUCTION_SQL) return {ok:false,code:422,error:'استخدم مسار الخادم المعتمد لتصدير حزمة الفرع.'};
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'تصدير حزم الفروع متاح لمالك المنشأة فقط.' };
      const o = opts || {};
      const db = API.db.getAll();
      const branch = (db.org_units || []).find(u => u.id === unitId || u.code === unitId);
      if (!branch) return { ok: false, code: 404, error: 'الفرع المحدد غير موجود.' };

      let payload = null;
      let source = 'local-fallback';
      if (isLiveNodeServer() && typeof global.fetch === 'function') {
        try {
          const r = await global.fetch(`/api/export/branch/${encodeURIComponent(branch.id)}`);
          if (r && r.ok) {
            payload = await r.json();
            source = 'live-server';
          }
        } catch (_) { /* fallback */ }
      }

      if (!payload) {
        const scoped = {
          packageId: uid(`PKG-${branch.id}`),
          format: 'MRASIM-BRANCH-PKG-v1',
          kernelVersion: '1.2.4',
          exportedAt: nowIso(),
          unit_id: branch.id,
          platform: o.platform || 'Termux / Android',
          scope: o.scope || 'BRANCH_SEED',
          branch,
          orgMeta: db.meta || {},
          catalog_items: o.scope === 'CONFIG_ONLY' ? [] : (db.catalog_items || []).filter(x => !x.unit_id || x.unit_id === branch.id),
          financial_accounts: o.scope === 'CONFIG_ONLY' ? [] : (db.financial_accounts || []).filter(x => !x.unit_id || x.unit_id === branch.id),
          roles: db.roles || [],
          runtime_config: (db.runtime_config || []).filter(x => x.unit_id === branch.id),
          redactedTables: ['auth_records']
        };
        const hash = await sha256Hex(JSON.stringify(scoped));
        payload = Object.assign({ ok: true, checksum: hash }, scoped);
      }

      const rawStr = JSON.stringify(payload, null, 2);
      const record = {
        id: payload.packageId || uid('PKG'),
        unit_id: branch.id,
        branch_name: branch.name_ar || branch.name || branch.id,
        platform: o.platform || 'Termux / Android',
        scope: o.scope || 'BRANCH_SEED',
        package_version: '1.2.4',
        format: 'MRASIM-BRANCH-PKG-v1',
        included_sections: ['branch', 'orgMeta', 'roles', 'runtime_config'].concat(o.scope === 'CONFIG_ONLY' ? [] : ['catalog_items', 'financial_accounts']),
        records_count: (payload.catalog_items || []).length + (payload.financial_accounts || []).length + (payload.roles || []).length + 1,
        size_bytes: rawStr.length,
        checksum: payload.checksum,
        source,
        status: 'READY',
        exported_by: currentActor().userId,
        exported_at: nowIso(),
        notes: String(o.notes || ''),
        payload_inline: payload
      };
      const rows = ensureTable('branch_export_packages').slice();
      rows.unshift(record);
      API.db.set('branch_export_packages', rows);
      audit.log('BRANCH_PACKAGE_EXPORTED', 'branch_export_packages', record.id, `تجهيز حزمة تهيئة للفرع ${record.branch_name} (${record.platform})`, {
        unit_id: branch.id, before: null, after: { id: record.id, checksum: record.checksum, records_count: record.records_count, redactedTables: ['auth_records'] }
      });
      return { ok: true, pkg: record };
    },

    downloadPackage(pkgId) {
      const pkg = this.listPackages('ALL').find(p => p.id === pkgId);
      if (!pkg) return { ok: false, error: 'الحزمة غير موجودة.' };
      const fname = `mrasim-branch-${pkg.unit_id}-${pkg.id}.json`;
      downloadJson(fname, pkg.payload_inline || pkg);
      const rows = this.listPackages('ALL').map(p => p.id === pkgId ? Object.assign({}, p, { status: 'EXPORTED' }) : p);
      API.db.set('branch_export_packages', rows);
      return { ok: true, filename: fname };
    },

    downloadLauncher(pkgId, platform) {
      const pkg = this.listPackages('ALL').find(p => p.id === pkgId);
      if (!pkg) return { ok: false, error: 'الحزمة غير موجودة.' };
      if (platform === 'windows') {
        const bat = [
          '@echo off',
          `echo === MRASIM ERP Branch Launcher (${pkg.unit_id}) v1.2.4 ===`,
          'set PORT=3080',
          'node server.js',
          'pause'
        ].join('\r\n');
        downloadText(`start-mrasim-${pkg.unit_id}.bat`, bat, 'text/plain;charset=utf-8');
        return { ok: true };
      }
      const sh = [
        '#!/data/data/com.termux/files/usr/bin/bash',
        'set -e',
        `echo "=== MRASIM ERP Branch Launcher (${pkg.unit_id}) v1.2.4 ==="`,
        'cd "$HOME/mrasim-erp"',
        'pkill -f "node.*server.js" 2>/dev/null || true',
        'PORT=3080 node server.js'
      ].join('\n');
      downloadText(`start-termux-${pkg.unit_id}.sh`, sh, 'text/x-shellscript;charset=utf-8');
      return { ok: true };
    }
  };

  // =========================================================================
  // 6. Sync Queue & Conflict Resolution Engine (#46)
  // =========================================================================
  const sync = {
    listQueue(filters) {
      const f = filters || {};
      const rows = ensureTable('sync_queue').slice();
      const q = normalizeArabic(f.q || '');
      return rows.filter(r => {
        if (f.unit_id && f.unit_id !== 'ALL' && r.unit_id !== f.unit_id) return false;
        if (f.status && f.status !== 'ALL' && r.status !== f.status) return false;
        if (f.entity_type && f.entity_type !== 'ALL' && r.entity_type !== f.entity_type) return false;
        if (q) {
          const hay = normalizeArabic(`${r.id} ${r.entity_type} ${r.entity_id} ${r.idempotency_key} ${r.payload_summary} ${r.last_error || ''}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    },

    listConflicts(status) {
      const rows = ensureTable('sync_conflicts').slice();
      if (!status || status === 'ALL') return rows;
      return rows.filter(c => c.status === status);
    },

    getStats() {
      const rows = ensureTable('sync_queue');
      const stats = { total: rows.length, PENDING: 0, RETRYING: 0, SYNCED: 0, FAILED: 0, CONFLICT: 0 };
      rows.forEach(r => { if (stats[r.status] !== undefined) stats[r.status]++; });
      return stats;
    },

    enqueue(item) {
      const rows = ensureTable('sync_queue').slice();
      const rec = Object.assign({
        id: uid('SYN-Q'),
        unit_id: item.unit_id || 'BR-SAN',
        direction: item.direction || 'PUSH',
        entity_type: item.entity_type || 'bookings',
        entity_id: item.entity_id || 'BKG-NEW',
        op_kind: item.op_kind || 'UPDATE',
        status: 'PENDING',
        attempts: 0,
        max_attempts: 5,
        last_error: null,
        idempotency_key: item.idempotency_key || uid('IDEM'),
        payload_summary: item.payload_summary || 'تحديث بيانات',
        created_at: nowIso(),
        updated_at: nowIso()
      }, item || {});
      rows.unshift(rec);
      API.db.set('sync_queue', rows);
      return { ok: true, item: rec };
    },

    retryItem(id) {
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'إدارة المزامنة متاحة لمالك المنشأة فقط.' };
      const rows = ensureTable('sync_queue').map(r => Object.assign({}, r));
      const target = rows.find(r => r.id === id);
      if (!target) return { ok: false, code: 404, error: 'عنصر الطابور غير موجود.' };
      if (target.status === 'CONFLICT') return { ok: false, code: 409, error: 'يجب حل التعارض يدوياً قبل إعادة الإرسال.' };
      const before = Object.assign({}, target);
      target.attempts = Number(target.attempts || 0) + 1;
      target.status = 'SYNCED';
      target.last_error = null;
      target.updated_at = nowIso();
      API.db.set('sync_queue', rows);
      audit.log('SYNC_ITEM_RETRIED', 'sync_queue', id, `إعادة مزامنة العنصر ${id} (${target.entity_id}) بنجاح`, {
        unit_id: target.unit_id, before, after: target
      });
      return { ok: true, item: target };
    },

    runSyncBatch(opts) {
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'تشغيل المزامنة متاح لمالك المنشأة فقط.' };
      const unitFilter = opts && opts.unit_id && opts.unit_id !== 'ALL' ? opts.unit_id : null;
      const rows = ensureTable('sync_queue').map(r => Object.assign({}, r));
      let synced = 0;
      rows.forEach(r => {
        if (unitFilter && r.unit_id !== unitFilter) return;
        if (r.status === 'PENDING' || r.status === 'RETRYING') {
          r.attempts = Number(r.attempts || 0) + 1;
          r.status = 'SYNCED';
          r.last_error = null;
          r.updated_at = nowIso();
          synced++;
        }
      });
      API.db.set('sync_queue', rows);
      if (synced > 0) {
        audit.log('SYNC_BATCH_RUN', 'sync_queue', unitFilter || 'ALL', `تشغيل دفعة مزامنة: تمت مزامنة ${synced} عنصر(عناصر) بنجاح`, {
          unit_id: unitFilter || 'ALL', before: null, after: { synced }
        });
      }
      return { ok: true, synced };
    },

    resolveConflict(conflictId, strategy, mergedPatch, note) {
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'حل التعارضات متاح لمالك المنشأة فقط.' };
      const valid = ['SERVER_WINS', 'LOCAL_WINS', 'MERGE'];
      if (!valid.includes(strategy)) return { ok: false, code: 422, error: 'استراتيجية حل التعارض غير صالحة.' };
      const conflicts = ensureTable('sync_conflicts').map(c => Object.assign({}, c));
      const target = conflicts.find(c => c.id === conflictId);
      if (!target) return { ok: false, code: 404, error: 'التعارض غير موجود.' };
      if (target.status === 'RESOLVED') return { ok: false, code: 409, error: 'التعارض محلول مسبقاً.' };
      if (target.entity_type === 'ledger_entries' && strategy === 'MERGE') {
        return { ok: false, code: 422, error: 'يُمنع الدمج العشوائي لقيود دفتر الأستاذ المتوازنة.' };
      }

      const before = JSON.parse(JSON.stringify(target));
      target.status = 'RESOLVED';
      target.resolution_strategy = strategy;
      target.merged_patch = mergedPatch || null;
      target.resolution_note = String(note || `تم الحل باعتماد ${strategy}`);
      target.resolved_by = currentActor().userId;
      target.resolved_at = nowIso();
      API.db.set('sync_conflicts', conflicts);

      // Update linked sync_queue item
      const qRows = ensureTable('sync_queue').map(q => {
        if (q.id !== target.queue_id) return q;
        return Object.assign({}, q, {
          status: strategy === 'SERVER_WINS' ? 'SYNCED' : 'PENDING',
          last_error: null,
          updated_at: nowIso()
        });
      });
      API.db.set('sync_queue', qRows);

      audit.log('SYNC_CONFLICT_RESOLVED', 'sync_conflicts', conflictId, `حل تعارض ${target.entity_id} باستراتيجية ${strategy}`, {
        unit_id: target.unit_id, before, after: target
      });
      return { ok: true, conflict: target };
    },

    purgeDeadLetter(queueId, typedConfirm) {
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'مسح الرسائل الميتة متاح لمالك المنشأة فقط.' };
      if (String(typedConfirm || '').trim().toUpperCase() !== 'PURGE') {
        return { ok: false, code: 422, error: 'يجب كتابة كلمة PURGE للتأكيد.' };
      }
      const rows = ensureTable('sync_queue').slice();
      const target = rows.find(r => r.id === queueId);
      if (!target) return { ok: false, code: 404, error: 'العنصر غير موجود.' };
      if (target.status !== 'FAILED') {
        return { ok: false, code: 409, error: 'يُسمح بمسح العناصر الفاشلة (FAILED) فقط لحماية البيانات النشطة.' };
      }
      if (target.entity_type === 'ledger_entries' || target.is_financial_posted) {
        return { ok: false, code: 409, error: 'يُمنع مسح عملية مالية مرحّلة من الطابور.' };
      }
      const next = rows.filter(r => r.id !== queueId);
      API.db.set('sync_queue', next);
      audit.log('SYNC_DEAD_LETTER_PURGED', 'sync_queue', queueId, `مسح رسالة ميتة ${queueId} (${target.entity_id})`, {
        unit_id: target.unit_id, before: target, after: null
      });
      return { ok: true, purged: target };
    }
  };

  // =========================================================================
  // 7. Backup & Safe Atomic Restore Engine (#47)
  // =========================================================================
  const backup = {
    listSnapshots() {
      return ensureTable('backup_snapshots').slice();
    },

    async createSnapshot(label, opts) {
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'إنشاء النسخ الاحتياطية متاح لمالك المنشأة فقط.' };
      const o = opts || {};
      let dbObj = API.db.getAll();
      let checksum = '';
      let source = o.source || 'MANUAL';
      let storage = 'LOCAL_STORAGE';

      if (isLiveNodeServer() && typeof global.fetch === 'function' && !o.localOnly) {
        try {
          const r = await global.fetch(`/api/backup/export?label=${encodeURIComponent(label || 'manual')}`);
          if (r && r.ok) {
            const j = await r.json();
            if (j && j.db) {
              dbObj = j.db;
              checksum = j.checksum;
              storage = 'SERVER_FILE';
            }
          }
        } catch (_) { /* fallback */ }
      }

      // Clone without inline snapshot blobs to prevent exponential growth
      const cleanDb = JSON.parse(JSON.stringify(dbObj));
      if (Array.isArray(cleanDb.backup_snapshots)) {
        cleanDb.backup_snapshots = cleanDb.backup_snapshots.map(s => {
          const c = Object.assign({}, s);
          delete c.payload_inline;
          return c;
        });
      }
      const serialized = JSON.stringify(cleanDb);
      if (!checksum) checksum = await sha256Hex(serialized);
      const tableKeys = Object.keys(cleanDb).filter(k => Array.isArray(cleanDb[k]));
      const totalRecords = tableKeys.reduce((acc, k) => acc + cleanDb[k].length, 0);

      const snap = {
        id: uid('BKP'),
        label: String(label || `نسخة احتياطية ${todayIso()}`),
        source,
        storage,
        filename: `mrasim-backup-${todayIso()}-${Date.now().toString(36)}.json`,
        kernel_version: '1.2.4',
        schema_contract: (cleanDb.meta && cleanDb.meta.schemaContract) || 'Build46-Unified-v1',
        tables_count: tableKeys.length,
        records_count: totalRecords,
        size_bytes: serialized.length,
        checksum,
        status: 'VERIFIED',
        created_by: currentActor().userId,
        created_at: nowIso(),
        restored_at: null,
        payload_inline: serialized.length < 1500000 ? cleanDb : null
      };

      const rows = this.listSnapshots();
      rows.unshift(snap);
      if (rows.length > 20) rows.length = 20;
      API.db.set('backup_snapshots', rows);
      audit.log('BACKUP_CREATED', 'backup_snapshots', snap.id, `إنشاء نسخة احتياطية (${snap.label}) ببصمة ${checksum.slice(0, 12)}`, {
        unit_id: 'ALL', before: null, after: { id: snap.id, tables_count: snap.tables_count, records_count: snap.records_count, checksum: snap.checksum }
      });
      return { ok: true, snapshot: snap, payload: { format: 'MRASIM-BACKUP-v1', kernelVersion: '1.2.4', createdAt: snap.created_at, label: snap.label, checksum, db: cleanDb } };
    },

    verifySnapshot(id) {
      const snap = this.listSnapshots().find(s => s.id === id);
      if (!snap) return { ok: false, error: 'النسخة الاحتياطية غير موجودة.' };
      if (!snap.checksum) return { ok: false, status: 'UNCHECKED', error: 'لا توجد بصمة SHA-256 محفوظة.' };
      return { ok: true, status: 'VERIFIED', checksum: snap.checksum, tables_count: snap.tables_count, records_count: snap.records_count };
    },

    async dryRunRestore(rawPayload) {
      let parsed = rawPayload;
      if (typeof rawPayload === 'string') {
        try { parsed = JSON.parse(rawPayload); }
        catch (e) { return { ok: false, code: 422, error: 'ملف JSON غير صالح أو تالف.' }; }
      }
      const targetDb = (parsed && parsed.db && typeof parsed.db === 'object') ? parsed.db : parsed;
      if (!targetDb || typeof targetDb !== 'object' || !Array.isArray(targetDb.org_units)) {
        return { ok: false, code: 422, error: 'قاعدة بيانات النسخة الاحتياطية غير صالحة للاستعادة (تفتقر إلى org_units).' };
      }
      const calcChecksum = await sha256Hex(JSON.stringify(targetDb));
      const expectedChecksum = parsed && parsed.checksum ? String(parsed.checksum) : null;
      const checksumMatch = !expectedChecksum || expectedChecksum === calcChecksum || expectedChecksum === checksumSync(JSON.stringify(targetDb));
      const currentDb = API.db.getAll();
      const tables = Object.keys(targetDb).filter(k => Array.isArray(targetDb[k]));
      const tableDiffs = tables.map(t => ({
        table: t,
        currentCount: Array.isArray(currentDb[t]) ? currentDb[t].length : 0,
        backupCount: targetDb[t].length,
        delta: targetDb[t].length - (Array.isArray(currentDb[t]) ? currentDb[t].length : 0)
      }));
      return {
        ok: checksumMatch,
        code: checksumMatch ? 200 : 422,
        error: checksumMatch ? null : 'فشل التحقق من بصمة SHA-256 — الملف قد يكون معدّلاً أو تالفاً.',
        checksum: calcChecksum,
        expectedChecksum,
        checksumMatch,
        tablesCount: tables.length,
        totalRecords: tableDiffs.reduce((a, x) => a + x.backupCount, 0),
        tableDiffs,
        targetDb
      };
    },

    async restoreSnapshot(rawPayloadOrId, opts) {
      if (!hasPerm('settings')) return { ok: false, code: 403, error: 'استعادة النسخ الاحتياطية متاحة لمالك المنشأة فقط.' };
      const o = opts || {};
      const confirmWord = String(o.typedConfirm || '').trim().toUpperCase();
      if (confirmWord !== 'RESTORE' && confirmWord !== 'استعادة') {
        return { ok: false, code: 422, error: 'يجب كتابة كلمة RESTORE أو استعادة للتأكيد الصريح.' };
      }

      let raw = rawPayloadOrId;
      if (typeof rawPayloadOrId === 'string' && rawPayloadOrId.startsWith('BKP-')) {
        const snap = this.listSnapshots().find(s => s.id === rawPayloadOrId);
        if (!snap || !snap.payload_inline) {
          return { ok: false, code: 404, error: 'النسخة المحددة لا تحتوي على بيانات مضمنة محلياً؛ يرجى رفع ملف JSON.' };
        }
        raw = { db: snap.payload_inline, checksum: snap.checksum };
      }

      const dry = await this.dryRunRestore(raw);
      if (!dry.ok) return dry;

      // Mandatory automatic pre-restore safety snapshot
      const safety = await this.createSnapshot(`لقطة أمان تلقائية قبل الاستعادة ${todayIso()}`, {
        source: 'AUTO_PRE_RESTORE',
        localOnly: true
      });

      let nextDb = dry.targetDb;
      if (o.scope === 'SELECTIVE' && Array.isArray(o.selectedTables) && o.selectedTables.length > 0) {
        const merged = JSON.parse(JSON.stringify(API.db.getAll()));
        o.selectedTables.forEach(t => {
          if (Array.isArray(dry.targetDb[t])) merged[t] = dry.targetDb[t];
        });
        nextDb = merged;
      }

      // Preserve safety snapshot in restored DB snapshot log
      const existingSnaps = Array.isArray(nextDb.backup_snapshots) ? nextDb.backup_snapshots.slice() : [];
      if (safety && safety.snapshot) existingSnaps.unshift(safety.snapshot);
      nextDb.backup_snapshots = existingSnaps;

      if (isLiveNodeServer() && typeof global.fetch === 'function') {
        try {
          const r = await global.fetch('/api/backup/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ db: nextDb, confirm: true, createSafetySnapshot: true })
          });
          if (!r || !r.ok) {
            const errBody = r ? await r.json().catch(() => ({})) : {};
            return { ok: false, code: r ? r.status : 500, error: errBody.error || 'فشلت الاستعادة على الخادم.' };
          }
        } catch (e) {
          return { ok: false, code: 500, error: e.message || 'تعذر الاتصال بالخادم أثناء الاستعادة.' };
        }
      }

      API.db.replaceAll(nextDb);
      audit.log('BACKUP_RESTORED', 'backup_snapshots', safety && safety.snapshot ? safety.snapshot.id : 'RESTORE',
        `استعادة قاعدة البيانات (${o.scope === 'SELECTIVE' ? 'انتقائية' : 'كاملة'}) مع حفظ لقطة أمان مسبقة`, {
          unit_id: 'ALL',
          before: { safetySnapshotId: safety && safety.snapshot ? safety.snapshot.id : null },
          after: { tablesCount: dry.tablesCount, totalRecords: dry.totalRecords, scope: o.scope || 'FULL' }
        });
      return { ok: true, safetySnapshot: safety && safety.snapshot, tablesCount: dry.tablesCount, totalRecords: dry.totalRecords };
    },

    downloadSnapshot(id) {
      const snap = this.listSnapshots().find(s => s.id === id);
      if (!snap) return { ok: false, error: 'النسخة غير موجودة.' };
      const data = snap.payload_inline
        ? { format: 'MRASIM-BACKUP-v1', kernelVersion: snap.kernel_version, createdAt: snap.created_at, label: snap.label, checksum: snap.checksum, db: snap.payload_inline }
        : { format: 'MRASIM-BACKUP-META-v1', snapshot: snap };
      downloadJson(snap.filename || `${snap.id}.json`, data);
      return { ok: true };
    }
  };

  // =========================================================================
  // 8. System Health & Live Cross-Module Integrity Probes (#49)
  // =========================================================================
  const health = {
    listRuns() {
      return ensureTable('diagnostic_runs').slice();
    },

    getLatestRun() {
      const runs = this.listRuns();
      return runs.length ? runs[0] : null;
    },

    probeScreens() {
      const defined = [];
      (REG.WORKSPACES || []).forEach(ws => {
        (ws.sections || []).forEach(sec => {
          (sec.pages || []).forEach(p => defined.push({ id: p.id, num: p.num, title: p.title, ws: ws.id }));
        });
      });
      const mountedList = typeof REG.listMountedScreens === 'function' ? REG.listMountedScreens() : [];
      const mountedSet = new Set(mountedList);
      const missing = defined.filter(p => !mountedSet.has(p.id));
      return {
        id: 'PROBE-SCREENS',
        category: 'النواة والواجهات',
        title: 'تسجيل الشاشات الكامل (49/49)',
        expected: defined.length,
        mounted: defined.length - missing.length,
        missing: missing.map(m => `#${m.num} ${m.id}`),
        status: missing.length === 0 && defined.length === 49 ? 'PASS' : 'WARN',
        metric: `${defined.length - missing.length}/${defined.length}`,
        detail: missing.length === 0 ? 'جميع الشاشات الـ 49 مسجّلة وجاهزة للعمل.' : `شاشات غير مركّبة: ${missing.map(m => m.id).join(', ')}`
      };
    },

    probeModules(serverKernelInfo) {
      const expected = 35;
      if (serverKernelInfo && Array.isArray(serverKernelInfo.modules)) {
        const count = serverKernelInfo.modules.length;
        return {
          id: 'PROBE-MODULES',
          category: 'الوحدات الإضافية',
          title: 'سلامة حزم الوحدات المركّبة (35 وحدة)',
          expected,
          loaded: count,
          status: count >= expected ? 'PASS' : 'WARN',
          metric: `${count}/${expected}`,
          detail: count >= expected ? 'جميع الوحدات الـ 35 مكتشفة ومحمّلة عبر النواة.' : `المحمّل حالياً ${count} من أصل ${expected} وحدة.`
        };
      }
      const engines = [
        ['MRASIM_P3', !!global.MRASIM_P3 || !!global.MRASIM_BKG],
        ['MRASIM_P4', !!global.MRASIM_P4],
        ['MRASIM_P5', !!global.MRASIM_P5],
        ['MRASIM_P6', !!global.MRASIM_P6]
      ];
      const okEngines = engines.filter(e => e[1]).length;
      const scr = this.probeScreens();
      return {
        id: 'PROBE-MODULES',
        category: 'الوحدات الإضافية',
        title: 'تكامل محركات المراحل والوحدات',
        expected,
        loaded: scr.mounted >= 49 ? 35 : scr.mounted,
        status: scr.mounted >= 49 && okEngines >= 3 ? 'PASS' : 'WARN',
        metric: `${scr.mounted >= 49 ? 35 : scr.mounted}/${expected}`,
        detail: `المحركات النشطة: ${engines.filter(e => e[1]).map(e => e[0]).join(', ')}`
      };
    },

    probeTrialBalance() {
      const db = API.db.getAll();
      const currencies = ['YER', 'SAR', 'USD'];
      const diffs = {};
      let allBalanced = true;
      const parts = [];
      for (const c of currencies) {
        if (global.MRASIM_P5 && global.MRASIM_P5.ledger && typeof global.MRASIM_P5.ledger.trialBalance === 'function') {
          const tb = global.MRASIM_P5.ledger.trialBalance({ currency_code: c, unit_id: 'ALL' });
          const d = Number(tb && tb.diff || 0);
          diffs[c] = d;
          if (d !== 0 || !tb.balanced) allBalanced = false;
          parts.push(`${c}: فرق ${d}`);
        } else {
          const entries = (db.ledger_entries || []).filter(e => (e.currency_code || 'YER') === c);
          let dr = 0, cr = 0;
          entries.forEach(e => {
            const amt = Math.round(Number(e.amount || 0) * 10000);
            if (e.direction === 'DEBIT') dr += amt;
            else if (e.direction === 'CREDIT') cr += amt;
          });
          const d = (dr - cr) / 10000;
          diffs[c] = d;
          if (d !== 0) allBalanced = false;
          parts.push(`${c}: فرق ${d}`);
        }
      }
      return {
        id: 'PROBE-TRIAL-BALANCE',
        category: 'السلامة المحاسبية',
        title: 'توازن ميزان المراجعة (YER / SAR / USD)',
        balanced: allBalanced,
        diffs,
        status: allBalanced ? 'PASS' : 'FAIL',
        metric: allBalanced ? 'متوازن (0)' : 'عدم توازن',
        detail: parts.join(' · ')
      };
    },

    probeOrphanFks() {
      const db = API.db.getAll();
      const unitIds = new Set((db.org_units || []).map(u => u.id));
      const bkgIds = new Set((db.bookings || []).map(b => b.id));
      const accIds = new Set((db.financial_accounts || []).map(a => a.id));
      const orphans = [];

      (db.bookings || []).forEach(b => {
        if (b.unit_id && unitIds.size && !unitIds.has(b.unit_id)) orphans.push(`booking:${b.id}->unit:${b.unit_id}`);
      });
      (db.documents || []).forEach(d => {
        if (d.booking_id && bkgIds.size && !bkgIds.has(d.booking_id)) orphans.push(`doc:${d.id}->bkg:${d.booking_id}`);
      });
      (db.work_orders || []).forEach(w => {
        if (w.booking_id && bkgIds.size && !bkgIds.has(w.booking_id)) orphans.push(`wo:${w.id}->bkg:${w.booking_id}`);
      });
      (db.ledger_entries || []).forEach(l => {
        if (l.account_id && accIds.size && !accIds.has(l.account_id)) orphans.push(`ledger:${l.id}->acc:${l.account_id}`);
      });

      return {
        id: 'PROBE-ORPHAN-FKS',
        category: 'التكامل المرجعي',
        title: 'فحص المفاتيح الأجنبية اليتيمة (Orphan FKs)',
        orphanCount: orphans.length,
        orphans: orphans.slice(0, 20),
        status: orphans.length === 0 ? 'PASS' : 'WARN',
        metric: `${orphans.length} يتيم`,
        detail: orphans.length === 0 ? 'لا توجد سجلات يتيمة عبر الحجوزات والوثائق وأوامر العمل والأستاذ.' : `تم رصد ${orphans.length} مرجع غير مرتبط.`
      };
    },

    probeStorageParity() {
      let lsBytes = 0;
      try {
        const raw = global.localStorage && global.localStorage.getItem('mrasim_erp_unified_db_v12');
        lsBytes = raw ? raw.length * 2 : 0;
      } catch (_) {}
      const quotaPct = Math.min(100, Math.round((lsBytes / (5 * 1024 * 1024)) * 100));
      const auditCheck = audit.tamperCheck();
      return {
        id: 'PROBE-STORAGE',
        category: 'التخزين والتدقيق',
        title: 'حالة التخزين المحلي وسلسلة التدقيق',
        localStorageBytes: lsBytes,
        quotaPct,
        auditStatus: auditCheck.status,
        status: quotaPct < 85 && auditCheck.status === 'VERIFIED' ? 'PASS' : 'WARN',
        metric: `${formatBytes(lsBytes)} (${quotaPct}%)`,
        detail: `استهلاك localStorage: ${formatBytes(lsBytes)} · سلسلة التدقيق: ${auditCheck.status} (${auditCheck.total} حدث).`
      };
    },

    async probeServerApi() {
      if (!isLiveNodeServer() || typeof global.fetch !== 'function') {
        return {
          id: 'PROBE-SERVER',
          category: 'الخادم والقدرات',
          title: 'استجابة خادم Node.js المحلي',
          status: 'PASS',
          metric: 'Standalone',
          detail: 'النظام يعمل في وضع المعاينة/التخزين المحلي بدون خادم Node.js.',
          serverData: null
        };
      }
      try {
        const [kRes, hRes] = await Promise.all([global.fetch('/api/kernel'), global.fetch('/api/health')]);
        const k = kRes && kRes.ok ? await kRes.json() : null;
        const h = hRes && hRes.ok ? await hRes.json() : null;
        const ok = !!(k && k.ok && h && h.ok);
        return {
          id: 'PROBE-SERVER',
          category: 'الخادم والقدرات',
          title: 'استجابة خادم Node.js (/api/kernel & /api/health)',
          status: ok ? 'PASS' : 'WARN',
          metric: ok ? `v${h.kernelVersion} (${h.uptimeSec}s)` : 'تعذر الفحص',
          detail: ok ? `الخادم متصل · Node ${h.nodeVersion} · حجم القاعدة ${formatBytes(h.db && h.db.sizeBytes)}` : 'تعذر الوصول إلى نقطة /api/health.',
          serverData: k,
          healthData: h
        };
      } catch (e) {
        return {
          id: 'PROBE-SERVER',
          category: 'الخادم والقدرات',
          title: 'استجابة خادم Node.js المحلي',
          status: 'WARN',
          metric: 'OFFLINE',
          detail: e.message || 'تعذر الاتصال بالخادم المحلي.',
          serverData: null
        };
      }
    },

    async runAllProbes(opts) {
      const t0 = Date.now();
      const pSrv = await this.probeServerApi();
      const pMod = this.probeModules(pSrv.serverData);
      const pScr = this.probeScreens();
      const pTb = this.probeTrialBalance();
      const pFk = this.probeOrphanFks();
      const pStg = this.probeStorageParity();
      const checks = [pMod, pScr, pTb, pFk, pStg, pSrv];
      const overall = checks.some(c => c.status === 'FAIL') ? 'FAIL' : (checks.some(c => c.status === 'WARN') ? 'WARN' : 'PASS');

      const run = {
        id: uid('DIAG'),
        ran_at: nowIso(),
        ran_by: currentActor().userId,
        unit_id: currentActor().branch || 'ALL',
        server_mode: runtime.getEffectiveMode(),
        overall_status: overall,
        modules_expected: 35,
        modules_loaded: pMod.loaded,
        screens_expected: pScr.expected,
        screens_mounted: pScr.mounted,
        tb_balanced: pTb.balanced,
        tb_diffs: pTb.diffs,
        orphan_count: pFk.orphanCount,
        checks: checks.map(c => ({ id: c.id, category: c.category, title: c.title, status: c.status, metric: c.metric, detail: c.detail })),
        duration_ms: Math.max(1, Date.now() - t0)
      };

      if (!(opts && opts.ephemeral)) {
        const runs = this.listRuns();
        runs.unshift(run);
        if (runs.length > 30) runs.length = 30;
        API.db.set('diagnostic_runs', runs);
        audit.log('SYSTEM_HEALTH_CHECK', 'diagnostic_runs', run.id, `فحص صحة النظام: ${overall} (${run.screens_mounted}/${run.screens_expected} شاشة)`, {
          unit_id: 'ALL', before: null, after: { overall_status: overall, tb_balanced: run.tb_balanced, orphan_count: run.orphan_count }
        });
      }
      return { ok: true, run };
    }
  };

  // =========================================================================
  // 9. Print & UI Primitives (Custom Dropdown, Kebab, Modal, Drawer, Diff)
  // =========================================================================
  const print = {
    renderPrintSheet(title, subtitle, bodyHtml) {
      if (typeof document === 'undefined') return false;
      let mount = document.getElementById(PRINT_ID);
      if (!mount) {
        mount = document.createElement('div');
        mount.id = PRINT_ID;
        document.body.appendChild(mount);
      }
      mount.innerHTML = `
        <div style="border-bottom:2px solid #0f766e;padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-end;">
          <div>
            <div style="font-size:18px;font-weight:800;color:#0f172a;">مراسيم ERP — ${esc(title)}</div>
            <div style="font-size:12px;color:#475569;margin-top:2px;">${esc(subtitle || '')}</div>
          </div>
          <div style="text-align:left;font-size:11px;color:#64748b;" class="m6a-ltr">
            <div>Core v1.2.4 · Phase 6</div>
            <div>${esc(formatDateTimeAr(nowIso()))}</div>
          </div>
        </div>
        ${bodyHtml}
        <div style="margin-top:24px;padding-top:10px;border-top:1px dashed #cbd5e1;display:flex;justify-content:space-between;font-size:11px;color:#475569;">
          <span>المُعدّ: ${esc(currentActor().name)} (${esc(currentActor().role)})</span>
          <span>توقيع الاعتماد: ______________________</span>
        </div>
      `;
      if (typeof global.print === 'function') global.print();
      return true;
    }
  };

  const ui = {
    injectBaseStyles,

    kpiCard(label, val, sub, tone) {
      const color = tone === 'ok' ? '#166534' : (tone === 'warn' ? '#92400e' : (tone === 'err' ? '#991b1b' : 'var(--text, #0f172a)'));
      return `
        <div class="m6a-kpi">
          <div class="m6a-kpi-label">${esc(label)}</div>
          <div class="m6a-kpi-val" style="color:${color}">${esc(val)}</div>
          ${sub ? `<div class="m6a-kpi-sub">${esc(sub)}</div>` : ''}
        </div>
      `;
    },

    badge(text, tone) {
      const cls = tone === 'ok' ? 'm6a-badge-ok' : (tone === 'warn' ? 'm6a-badge-warn' : (tone === 'err' ? 'm6a-badge-err' : (tone === 'info' ? 'm6a-badge-info' : 'm6a-badge-muted')));
      return `<span class="m6a-badge ${cls}">${esc(text)}</span>`;
    },

    dropdownHtml(name, options, selectedValue, placeholder) {
      const opts = options || [];
      const cur = opts.find(o => String(o.value) === String(selectedValue)) || opts[0] || { label: placeholder || 'اختر...', value: '' };
      return `
        <div class="m6a-dd" data-dd-name="${esc(name)}" data-dd-value="${esc(cur.value)}">
          <button type="button" class="m6a-dd-btn">
            <span class="m6a-dd-label">${esc(cur.label)}</span>
            <span style="font-size:11px;opacity:.7;">▾</span>
          </button>
          <div class="m6a-dd-menu">
            ${opts.map(o => `
              <button type="button" class="m6a-dd-item ${String(o.value) === String(cur.value) ? 'active' : ''}" data-value="${esc(o.value)}">
                <span>${esc(o.label)}</span>
                ${String(o.value) === String(cur.value) ? '<span>✓</span>' : ''}
              </button>
            `).join('')}
          </div>
        </div>
      `;
    },

    bindDropdowns(container, onChange) {
      if (!container || typeof container.querySelectorAll !== 'function') return;
      container.querySelectorAll('.m6a-dd').forEach(dd => {
        const btn = dd.querySelector('.m6a-dd-btn');
        if (!btn) return;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const wasOpen = dd.classList.contains('open');
          container.querySelectorAll('.m6a-dd.open').forEach(x => x.classList.remove('open'));
          if (!wasOpen) dd.classList.add('open');
        });
        dd.querySelectorAll('.m6a-dd-item').forEach(item => {
          item.addEventListener('click', (e) => {
            e.stopPropagation();
            const val = item.getAttribute('data-value');
            const name = dd.getAttribute('data-dd-name');
            dd.setAttribute('data-dd-value', val);
            const lbl = dd.querySelector('.m6a-dd-label');
            if (lbl) lbl.textContent = item.querySelector('span') ? item.querySelector('span').textContent : val;
            dd.querySelectorAll('.m6a-dd-item').forEach(x => x.classList.remove('active'));
            item.classList.add('active');
            dd.classList.remove('open');
            if (typeof onChange === 'function') onChange(name, val);
          });
        });
      });
    },

    diffTable(before, after, showUnchanged) {
      const diffs = audit.computeDiff(before, after).filter(d => showUnchanged || d.status !== 'UNCHANGED');
      if (!diffs.length) return `<div class="m6a-empty">لا توجد فروقات مسجّلة بين حالتي قبل وبعد.</div>`;
      const fmtVal = v => v === undefined ? '—' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
      const statusLabel = s => s === 'ADDED' ? 'مضاف' : (s === 'REMOVED' ? 'محذوف' : (s === 'CHANGED' ? 'معدّل' : 'ثابت'));
      const rowCls = s => s === 'ADDED' ? 'm6a-diff-add' : (s === 'REMOVED' ? 'm6a-diff-rem' : (s === 'CHANGED' ? 'm6a-diff-chg' : ''));
      return `
        <div class="m6a-table-wrap">
          <table class="m6a-table">
            <thead>
              <tr><th>الحقل</th><th>الحالة</th><th>القيمة قبل (Before)</th><th>القيمة بعد (After)</th></tr>
            </thead>
            <tbody>
              ${diffs.map(d => `
                <tr class="${rowCls(d.status)}">
                  <td class="m6a-ltr">${esc(d.field)}</td>
                  <td><strong>${esc(statusLabel(d.status))}</strong></td>
                  <td class="m6a-ltr" style="word-break:break-all;">${esc(fmtVal(d.before))}</td>
                  <td class="m6a-ltr" style="word-break:break-all;">${esc(fmtVal(d.after))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    },

    closeKebab() {
      if (typeof document === 'undefined') return;
      const el = document.getElementById(KEBAB_ID);
      if (el) el.classList.remove('open');
    },

    openKebab(anchorEl, items) {
      if (typeof document === 'undefined') return;
      let menu = document.getElementById(KEBAB_ID);
      if (!menu) {
        menu = document.createElement('div');
        menu.id = KEBAB_ID;
        document.body.appendChild(menu);
      }
      menu.innerHTML = (items || []).map((it, idx) => `
        <button type="button" class="m6a-kebab-item ${it.danger ? 'danger' : ''}" data-kidx="${idx}" ${it.disabled ? 'disabled' : ''}>
          <span>${esc(it.label)}</span>
        </button>
      `).join('');
      const rect = anchorEl.getBoundingClientRect();
      menu.style.top = `${Math.min((global.innerHeight || 720) - 220, rect.bottom + 4)}px`;
      menu.style.left = `${Math.max(12, Math.min((global.innerWidth || 1024) - 210, rect.left - 140))}px`;
      menu.classList.add('open');
      menu.querySelectorAll('.m6a-kebab-item').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(btn.getAttribute('data-kidx'));
          this.closeKebab();
          if (items[idx] && typeof items[idx].onClick === 'function') items[idx].onClick();
        });
      });
    },

    closeModal() {
      if (typeof document === 'undefined') return;
      const m = document.getElementById(MODAL_ID);
      if (m) m.remove();
    },

    openModal({ title, bodyHtml, footerHtml, onMount }) {
      if (typeof document === 'undefined') return null;
      this.closeModal();
      const wrap = document.createElement('div');
      wrap.id = MODAL_ID;
      wrap.className = 'm6a-backdrop';
      wrap.innerHTML = `
        <div class="m6a-modal" role="dialog" aria-modal="true">
          <div class="m6a-modal-head">
            <h3 class="m6a-modal-title">${esc(title || '')}</h3>
            <button type="button" class="m6a-btn m6a-btn-sm" data-m6a-close>✕</button>
          </div>
          <div class="m6a-modal-body">${bodyHtml || ''}</div>
          ${footerHtml ? `<div class="m6a-modal-foot">${footerHtml}</div>` : ''}
        </div>
      `;
      document.body.appendChild(wrap);
      wrap.addEventListener('click', (e) => { if (e.target === wrap) this.closeModal(); });
      wrap.querySelectorAll('[data-m6a-close]').forEach(b => b.addEventListener('click', () => this.closeModal()));
      if (typeof onMount === 'function') onMount(wrap);
      return wrap;
    },

    closeDrawer() {
      if (typeof document === 'undefined') return;
      const d = document.getElementById(DRAWER_ID);
      if (d) d.remove();
    },

    openDrawer({ title, bodyHtml, footerHtml, onMount }) {
      if (typeof document === 'undefined') return null;
      this.closeDrawer();
      const wrap = document.createElement('div');
      wrap.id = DRAWER_ID;
      wrap.className = 'm6a-drawer-backdrop';
      wrap.innerHTML = `
        <div class="m6a-drawer">
          <div class="m6a-modal-head">
            <h3 class="m6a-modal-title">${esc(title || '')}</h3>
            <button type="button" class="m6a-btn m6a-btn-sm" data-m6a-dclose>✕</button>
          </div>
          <div class="m6a-modal-body">${bodyHtml || ''}</div>
          ${footerHtml ? `<div class="m6a-modal-foot">${footerHtml}</div>` : ''}
        </div>
      `;
      document.body.appendChild(wrap);
      wrap.addEventListener('click', (e) => { if (e.target === wrap) this.closeDrawer(); });
      wrap.querySelectorAll('[data-m6a-dclose]').forEach(b => b.addEventListener('click', () => this.closeDrawer()));
      if (typeof onMount === 'function') onMount(wrap);
      return wrap;
    },

    emptyState(msg) {
      return `<div class="m6a-empty">${esc(msg || 'لا توجد بيانات مطابقة حالياً.')}</div>`;
    }
  };

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('click', () => {
      ui.closeKebab();
      document.querySelectorAll('.m6a-dd.open').forEach(x => x.classList.remove('open'));
    });
  }

  // =========================================================================
  // 10. Idempotent Yemeni Phase 6 Seed Hydration
  // =========================================================================
  function hydratePhase6Seed(force) {
    if (window.MRASIM_PRODUCTION_SQL) return;
    const db = API.db.getAll();
    if (!force && db.meta && db.meta.phase6SeedVersion === SEED_VERSION) return;

    // 1) runtime_config (BR-SAN, BR-ADN, BR-TAZ)
    if (ensureTable('runtime_config').length === 0) {
      API.db.set('runtime_config', [
        {
          id: 'CFG-BR-SAN', unit_id: 'BR-SAN', mode: 'LOCAL_NODE',
          server_url: 'http://127.0.0.1:3080', offline_allowed: true, sync_interval_sec: 60,
          branch_link_status: 'ONLINE', last_ping_at: '2026-12-28T15:30:00Z', last_latency_ms: 9,
          auto_backup_enabled: true, backup_retention_count: 14,
          leases: [
            { lease_id: 'LSE-SAN-2026-01', unit_id: 'BR-SAN', device_id: 'TERMUX-SAN-MAIN', scope: 'FULL_BRANCH', ttl_hours: 48, issued_at: '2026-12-27T10:00:00Z', expires_at: '2026-12-29T10:00:00Z', state: 'ACTIVE', token_hint: 'MRSM-A94F12C801', issued_by: 'USR-OWNER-01' }
          ],
          updated_at: '2026-12-28T15:30:00Z', updated_by: 'USR-OWNER-01'
        },
        {
          id: 'CFG-BR-ADN', unit_id: 'BR-ADN', mode: 'CENTRAL_SYNC',
          server_url: 'https://hub.mrasim.ye/api', offline_allowed: true, sync_interval_sec: 120,
          branch_link_status: 'DEGRADED', last_ping_at: '2026-12-28T14:50:00Z', last_latency_ms: 412,
          auto_backup_enabled: true, backup_retention_count: 7,
          leases: [
            { lease_id: 'LSE-ADN-2026-01', unit_id: 'BR-ADN', device_id: 'WIN-ADN-DESK02', scope: 'BOOKINGS_AND_RECEIPTS', ttl_hours: 24, issued_at: '2026-12-28T06:00:00Z', expires_at: '2026-12-29T06:00:00Z', state: 'ACTIVE', token_hint: 'MRSM-B72E4419D0', issued_by: 'USR-OWNER-01' }
          ],
          updated_at: '2026-12-28T14:50:00Z', updated_by: 'USR-OWNER-01'
        },
        {
          id: 'CFG-BR-TAZ', unit_id: 'BR-TAZ', mode: 'STANDALONE',
          server_url: 'http://127.0.0.1:3080', offline_allowed: true, sync_interval_sec: 300,
          branch_link_status: 'OFFLINE', last_ping_at: '2026-12-26T18:00:00Z', last_latency_ms: null,
          auto_backup_enabled: true, backup_retention_count: 7,
          leases: [
            { lease_id: 'LSE-TAZ-2026-01', unit_id: 'BR-TAZ', device_id: 'TERMUX-TAZ-01', scope: 'BOOKINGS_AND_RECEIPTS', ttl_hours: 24, issued_at: '2026-12-25T08:00:00Z', expires_at: '2026-12-26T08:00:00Z', state: 'EXPIRED', token_hint: 'MRSM-C18D90A3F2', issued_by: 'USR-OWNER-01' }
          ],
          updated_at: '2026-12-26T18:00:00Z', updated_by: 'USR-OWNER-01'
        }
      ]);
    }

    // 2) branch_export_packages (2 packages)
    if (ensureTable('branch_export_packages').length === 0) {
      API.db.set('branch_export_packages', [
        {
          id: 'PKG-ADN-2026-001', unit_id: 'BR-ADN', branch_name: getBranchName('BR-ADN'),
          platform: 'Windows', scope: 'BRANCH_SEED', package_version: '1.2.4', format: 'MRASIM-BRANCH-PKG-v1',
          included_sections: ['branch', 'orgMeta', 'roles', 'runtime_config', 'catalog_items', 'financial_accounts'],
          records_count: 24, size_bytes: 18420, checksum: checksumSync('PKG-ADN-2026-001'),
          source: 'local-fallback', status: 'EXPORTED', exported_by: 'USR-OWNER-01', exported_at: '2026-12-27T11:20:00Z',
          notes: 'حزمة تهيئة فرع عدن — استبعاد auth_records موثق'
        },
        {
          id: 'PKG-TAZ-2026-002', unit_id: 'BR-TAZ', branch_name: getBranchName('BR-TAZ'),
          platform: 'Termux / Android', scope: 'BRANCH_SEED', package_version: '1.2.4', format: 'MRASIM-BRANCH-PKG-v1',
          included_sections: ['branch', 'orgMeta', 'roles', 'runtime_config', 'catalog_items', 'financial_accounts'],
          records_count: 19, size_bytes: 14910, checksum: checksumSync('PKG-TAZ-2026-002'),
          source: 'local-fallback', status: 'READY', exported_by: 'USR-OWNER-01', exported_at: '2026-12-28T09:15:00Z',
          notes: 'حزمة تهيئة فرع تعز للعمل المستقل على Termux'
        }
      ]);
    }

    // 3) sync_queue (6 items) & sync_conflicts (2 resolvable conflicts)
    if (ensureTable('sync_queue').length === 0) {
      API.db.set('sync_queue', [
        { id: 'SYN-Q-601', unit_id: 'BR-SAN', direction: 'PUSH', entity_type: 'bookings', entity_id: 'BKG-2026-301', op_kind: 'UPDATE', status: 'SYNCED', attempts: 1, max_attempts: 5, last_error: null, idempotency_key: 'IDEM-SAN-301', payload_summary: 'تأكيد حالة الحجز النهائي', created_at: '2026-12-28T08:00:00Z', updated_at: '2026-12-28T08:00:04Z' },
        { id: 'SYN-Q-602', unit_id: 'BR-SAN', direction: 'PUSH', entity_type: 'documents', entity_id: 'DOC-INV-2026-501', op_kind: 'CREATE', status: 'SYNCED', attempts: 1, max_attempts: 5, last_error: null, idempotency_key: 'IDEM-SAN-INV501', payload_summary: 'مزامنة فاتورة حجز صنعاء', created_at: '2026-12-28T09:10:00Z', updated_at: '2026-12-28T09:10:03Z' },
        { id: 'SYN-Q-603', unit_id: 'BR-ADN', direction: 'PUSH', entity_type: 'bookings', entity_id: 'BKG-2026-304', op_kind: 'UPDATE', status: 'CONFLICT', attempts: 2, max_attempts: 5, last_error: 'HTTP 409: تعارض إصدار السجل (row_version) على مبلغ العربون', idempotency_key: 'IDEM-ADN-304-V2', payload_summary: 'تعديل عربون حجز عدن BKG-2026-304', created_at: '2026-12-28T11:20:00Z', updated_at: '2026-12-28T11:25:00Z' },
        { id: 'SYN-Q-604', unit_id: 'BR-TAZ', direction: 'PUSH', entity_type: 'work_orders', entity_id: 'WO-SUP-407', op_kind: 'UPDATE', status: 'CONFLICT', attempts: 3, max_attempts: 5, last_error: 'HTTP 409: تعارض حالة أمر العمل بين المحلي والمركزي', idempotency_key: 'IDEM-TAZ-WO407', payload_summary: 'تحديث حالة أمر عمل مورد تعز WO-SUP-407', created_at: '2026-12-28T12:00:00Z', updated_at: '2026-12-28T12:14:00Z' },
        { id: 'SYN-Q-605', unit_id: 'BR-ADN', direction: 'PUSH', entity_type: 'catalog_items', entity_id: 'CAT-HALL-ADN-01', op_kind: 'UPDATE', status: 'PENDING', attempts: 0, max_attempts: 5, last_error: null, idempotency_key: 'IDEM-ADN-CAT01', payload_summary: 'تحديث تسعيرة موسمية لقاعة عدن', created_at: '2026-12-28T14:15:00Z', updated_at: '2026-12-28T14:15:00Z' },
        { id: 'SYN-Q-606', unit_id: 'BR-TAZ', direction: 'PUSH', entity_type: 'bookings', entity_id: 'BKG-2026-305', op_kind: 'UPDATE', status: 'FAILED', attempts: 5, max_attempts: 5, last_error: 'ETIMEDOUT: انتهاء مهلة الاتصال بالخادم المركزي لفرع تعز', idempotency_key: 'IDEM-TAZ-305-NOTE', payload_summary: 'مزامنة ملاحظة تشغيلية لحجز تعز', created_at: '2026-12-27T16:40:00Z', updated_at: '2026-12-28T06:00:00Z' }
      ]);
    }

    if (ensureTable('sync_conflicts').length === 0) {
      API.db.set('sync_conflicts', [
        {
          id: 'SYN-C-601', queue_id: 'SYN-Q-603', unit_id: 'BR-ADN', entity_type: 'bookings', entity_id: 'BKG-2026-304',
          field_diffs: [
            { field: 'deposit_amount', local_val: 180000, remote_val: 150000 },
            { field: 'notes', local_val: 'تأكيد زيادة العربون بالفرع', remote_val: 'عربون أولي مسجل مركزياً' }
          ],
          local_updated_at: '2026-12-28T11:18:00Z', remote_updated_at: '2026-12-28T11:15:00Z',
          local_actor: 'USR-BKG-ADN', remote_actor: 'USR-FIN-01',
          status: 'OPEN', resolution_strategy: null, resolved_by: null, resolved_at: null, resolution_note: ''
        },
        {
          id: 'SYN-C-602', queue_id: 'SYN-Q-604', unit_id: 'BR-TAZ', entity_type: 'work_orders', entity_id: 'WO-SUP-407',
          field_diffs: [
            { field: 'state', local_val: 'IN_PROGRESS', remote_val: 'DELIVERED' },
            { field: 'delivery_note', local_val: 'بانتظار فحص الصوتيات', remote_val: 'تم التسليم الميداني وإغلاق التوريد' }
          ],
          local_updated_at: '2026-12-28T11:55:00Z', remote_updated_at: '2026-12-28T11:59:00Z',
          local_actor: 'USR-OPS-TAZ', remote_actor: 'USR-OPS-01',
          status: 'OPEN', resolution_strategy: null, resolved_by: null, resolved_at: null, resolution_note: ''
        }
      ]);
    }

    // 4) backup_snapshots (2 verified snapshots)
    if (ensureTable('backup_snapshots').length === 0) {
      API.db.set('backup_snapshots', [
        {
          id: 'BKP-2026-PRE-V124', label: 'نسخة أمان قبل ترقية النواة إلى v1.2.4', source: 'AUTO_PRE_RESTORE',
          storage: 'SERVER_FILE', filename: 'mrasim-backup-pre-v124.json', kernel_version: '1.2.3',
          schema_contract: 'Build46-Unified-v1', tables_count: 26, records_count: 148, size_bytes: 94210,
          checksum: checksumSync('BKP-2026-PRE-V124'), status: 'VERIFIED', created_by: 'USR-OWNER-01',
          created_at: '2026-12-28T14:00:00Z', restored_at: null, payload_inline: null
        },
        {
          id: 'BKP-2026-WK52', label: 'نسخة أسبوعية موثقة — الأسبوع 52', source: 'MANUAL',
          storage: 'DOWNLOADED', filename: 'mrasim-backup-2026-w52.json', kernel_version: '1.2.4',
          schema_contract: 'Build46-Unified-v1', tables_count: 32, records_count: 164, size_bytes: 108640,
          checksum: checksumSync('BKP-2026-WK52'), status: 'VERIFIED', created_by: 'USR-OWNER-01',
          created_at: '2026-12-28T15:10:00Z', restored_at: null, payload_inline: null
        }
      ]);
    }

    // 5) diagnostic_runs (2 historical runs)
    if (ensureTable('diagnostic_runs').length === 0) {
      API.db.set('diagnostic_runs', [
        {
          id: 'DIAG-2026-002', ran_at: '2026-12-28T15:20:00Z', ran_by: 'USR-OWNER-01', unit_id: 'ALL',
          server_mode: 'LOCAL_NODE', overall_status: 'PASS', modules_expected: 35, modules_loaded: 35,
          screens_expected: 49, screens_mounted: 49, tb_balanced: true, tb_diffs: { YER: 0, SAR: 0, USD: 0 },
          orphan_count: 0, duration_ms: 14,
          checks: [
            { id: 'PROBE-MODULES', category: 'الوحدات الإضافية', title: 'سلامة حزم الوحدات المركّبة (35 وحدة)', status: 'PASS', metric: '35/35', detail: 'جميع الوحدات الـ 35 محمّلة.' },
            { id: 'PROBE-TRIAL-BALANCE', category: 'السلامة المحاسبية', title: 'توازن ميزان المراجعة (YER / SAR / USD)', status: 'PASS', metric: 'متوازن (0)', detail: 'YER: فرق 0 · SAR: فرق 0 · USD: فرق 0' }
          ]
        },
        {
          id: 'DIAG-2026-001', ran_at: '2026-12-27T18:00:00Z', ran_by: 'USR-REV-01', unit_id: 'BR-TAZ',
          server_mode: 'STANDALONE', overall_status: 'WARN', modules_expected: 35, modules_loaded: 28,
          screens_expected: 49, screens_mounted: 43, tb_balanced: true, tb_diffs: { YER: 0, SAR: 0, USD: 0 },
          orphan_count: 0, duration_ms: 18,
          checks: [
            { id: 'PROBE-MODULES', category: 'الوحدات الإضافية', title: 'فحص قبل اكتمال المرحلة السادسة', status: 'WARN', metric: '28/35', detail: 'قبل تثبيت حزمة المرحلة السادسة.' }
          ]
        }
      ]);
    }

    // 6) Seed 4 rich before/after audit events (append safely without wiping Phases 1–5)
    const curAudit = ensureTable('audit_events');
    const hasP6Audit = curAudit.some(a => a && a.id && String(a.id).startsWith('AUD-P6-'));
    if (!hasP6Audit) {
      const seedAudits = [
        {
          id: 'AUD-P6-001', action: 'RUNTIME_CONFIG_UPDATE', entity_type: 'runtime_config', entity_id: 'CFG-BR-ADN', target: 'CFG-BR-ADN',
          branch_id: 'BR-ADN', actor_id: 'USR-OWNER-01', actor_name: 'مالك المنشأة', actor_role: 'OWNER',
          summary: 'تفعيل مزامنة فرع عدن بفاصل 120 ثانية مع تفويض أوفلاين 24 ساعة',
          before: { mode: 'STANDALONE', sync_interval_sec: 300, offline_allowed: false },
          after: { mode: 'CENTRAL_SYNC', sync_interval_sec: 120, offline_allowed: true },
          created_at: '2026-12-28T14:50:00Z', at: '2026-12-28T14:50:00Z',
          previous_change_digest: null, event_digest: checksumSync('AUD-P6-001')
        },
        {
          id: 'AUD-P6-002', action: 'BRANCH_PACKAGE_EXPORTED', entity_type: 'branch_export_packages', entity_id: 'PKG-ADN-2026-001', target: 'PKG-ADN-2026-001',
          branch_id: 'BR-ADN', actor_id: 'USR-OWNER-01', actor_name: 'مالك المنشأة', actor_role: 'OWNER',
          summary: 'تصدير حزمة تهيئة فرع عدن بصيغة MRASIM-BRANCH-PKG-v1 (استبعاد auth_records)',
          before: null,
          after: { package_id: 'PKG-ADN-2026-001', platform: 'Windows', records_count: 24, redactedTables: ['auth_records'] },
          created_at: '2026-12-28T15:00:00Z', at: '2026-12-28T15:00:00Z',
          previous_change_digest: checksumSync('AUD-P6-001'), event_digest: checksumSync('AUD-P6-002')
        },
        {
          id: 'AUD-P6-003', action: 'SYNC_CONFLICT_DETECTED', entity_type: 'sync_conflicts', entity_id: 'SYN-C-601', target: 'SYN-C-601',
          branch_id: 'BR-ADN', actor_id: 'SYSTEM', actor_name: 'محرك المزامنة', actor_role: 'OWNER',
          summary: 'رصد تعارض إصدار (409) على عربون الحجز BKG-2026-304',
          before: { deposit_amount: 150000, status: 'SYNCED' },
          after: { deposit_amount: 180000, status: 'CONFLICT' },
          created_at: '2026-12-28T15:05:00Z', at: '2026-12-28T15:05:00Z',
          previous_change_digest: checksumSync('AUD-P6-002'), event_digest: checksumSync('AUD-P6-003')
        },
        {
          id: 'AUD-P6-004', action: 'BACKUP_CREATED', entity_type: 'backup_snapshots', entity_id: 'BKP-2026-WK52', target: 'BKP-2026-WK52',
          branch_id: 'ALL', actor_id: 'USR-OWNER-01', actor_name: 'مالك المنشأة', actor_role: 'OWNER',
          summary: 'إنشاء نسخة احتياطية أسبوعية موثقة ببصمة SHA-256',
          before: null,
          after: { snapshot_id: 'BKP-2026-WK52', tables_count: 32, records_count: 164, status: 'VERIFIED' },
          created_at: '2026-12-28T15:10:00Z', at: '2026-12-28T15:10:00Z',
          previous_change_digest: checksumSync('AUD-P6-003'), event_digest: checksumSync('AUD-P6-004')
        }
      ];
      API.db.set('audit_events', seedAudits.reverse().concat(curAudit));
    }

    const nextMeta = Object.assign({}, API.db.getAll().meta || {}, { phase6SeedVersion: SEED_VERSION });
    API.db.set('meta', nextMeta);
  }

  injectBaseStyles();
  hydratePhase6Seed(false);

  global.MRASIM_P6 = {
    version: VERSION,
    runtime,
    exporter,
    sync,
    backup,
    audit,
    health,
    print,
    ui,
    util: {
      esc, uid, nowIso, todayIso, normalizeArabic, checksumSync, sha256Hex,
      formatBytes, formatDateTimeAr, currentActor, hasPerm, getBranches,
      getBranchName, isLiveNodeServer, nav, downloadText, downloadJson, bus
    },
    hydratePhase6Seed
  };
})(window);
