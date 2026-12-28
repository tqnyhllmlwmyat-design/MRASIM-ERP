/* ============================================================================
 * MRASIM ERP — Module 03A: Phase 3 Shared Engine (MRASIM_P3) + Daily Monitoring
 * Screens: #01 dashboard | #02 approvals | #03 notifications
 * Namespace: m3a- | Style ID: mrasim-mod-03a-style
 * Standards: Build 46 Guards + Catalog V46.3 UI (custom controls only, zero native dialogs)
 * ============================================================================ */
(function (global) {
  'use strict';

  var API = global.MRASIM;
  var REG = global.MRASIM_REGISTRY;
  if (!API || !REG) return;

  /* --------------------------------------------------------------------------
   * 1. SCOPED STYLES (#mrasim-mod-03a-style)
   * -------------------------------------------------------------------------- */
  function ensureStyles() {
    if (document.getElementById('mrasim-mod-03a-style')) return;
    var css = [
      '.m3a-wrap{display:flex;flex-direction:column;gap:18px;direction:rtl;}',
      '.m3a-kpi-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;}',
      '@media(max-width:1100px){.m3a-kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr));}}',
      '@media(max-width:600px){.m3a-kpi-grid{grid-template-columns:1fr;}}',
      '.m3a-kpi{background:#fff;border:1px solid var(--border,#e5e2d9);border-radius:16px;padding:16px 18px;display:flex;flex-direction:column;gap:8px;position:relative;overflow:hidden;box-shadow:0 2px 10px rgba(12,47,39,.04);}',
      '.m3a-kpi::before{content:"";position:absolute;top:0;right:0;left:0;height:3px;background:var(--m3a-accent,#153d34);}',
      '.m3a-kpi-top{display:flex;align-items:center;justify-content:space-between;gap:8px;}',
      '.m3a-kpi-label{font-size:12.5px;font-weight:700;color:#52615c;}',
      '.m3a-kpi-val{font-size:24px;font-weight:800;color:#0c2f27;font-variant-numeric:tabular-nums;line-height:1.2;}',
      '.m3a-kpi-sub{font-size:11.5px;color:#6c7a75;display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.m3a-cur-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;}',
      '@media(max-width:900px){.m3a-cur-grid{grid-template-columns:1fr;}}',
      '.m3a-cur-card{background:linear-gradient(135deg,#0c2f27 0%,#153d34 100%);color:#fffdf9;border-radius:16px;padding:16px 18px;border:1px solid rgba(185,147,91,.35);display:flex;flex-direction:column;gap:8px;}',
      '.m3a-cur-head{display:flex;align-items:center;justify-content:space-between;font-size:12px;color:#d7bb87;font-weight:700;}',
      '.m3a-cur-amt{font-size:22px;font-weight:800;font-variant-numeric:tabular-nums;letter-spacing:.2px;}',
      '.m3a-cur-meta{display:flex;justify-content:space-between;font-size:11.5px;color:rgba(255,253,249,.8);border-top:1px solid rgba(255,255,255,.12);padding-top:8px;}',
      '.m3a-card{background:#fff;border:1px solid var(--border,#e5e2d9);border-radius:16px;padding:16px 18px;box-shadow:0 2px 10px rgba(12,47,39,.04);}',
      '.m3a-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;flex-wrap:wrap;}',
      '.m3a-card-title{font-size:15px;font-weight:800;color:#0c2f27;display:flex;align-items:center;gap:8px;}',
      '.m3a-split{display:grid;grid-template-columns:1.45fr 1fr;gap:16px;align-items:start;}',
      '@media(max-width:1040px){.m3a-split{grid-template-columns:1fr;}}',
      '.m3a-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}',
      '.m3a-search{flex:1;min-width:200px;position:relative;}',
      '.m3a-search input{width:100%;height:38px;border:1px solid #d9d5c8;border-radius:11px;padding:0 14px 0 36px;font-family:inherit;font-size:13px;background:#fffdf9;color:#122822;outline:none;}',
      '.m3a-search input:focus{border-color:#153d34;box-shadow:0 0 0 3px rgba(21,61,52,.1);}',
      '.m3a-chips{display:flex;align-items:center;gap:7px;flex-wrap:wrap;}',
      '.m3a-chip{height:32px;padding:0 12px;border-radius:999px;border:1px solid #dcd7c8;background:#faf8f2;color:#344842;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:all .15s;}',
      '.m3a-chip:hover{border-color:#153d34;color:#0c2f27;}',
      '.m3a-chip.is-active{background:#0c2f27;color:#fffdf9;border-color:#0c2f27;}',
      '.m3a-chip-cnt{background:rgba(0,0,0,.08);padding:1px 7px;border-radius:999px;font-size:11px;}',
      '.m3a-chip.is-active .m3a-chip-cnt{background:rgba(215,187,135,.28);color:#f4dfba;}',
      '.m3a-btn{height:36px;padding:0 14px;border-radius:10px;border:1px solid transparent;font-family:inherit;font-size:12.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:all .15s;white-space:nowrap;}',
      '.m3a-btn-primary{background:#153d34;color:#fffdf9;}',
      '.m3a-btn-primary:hover{background:#0c2f27;}',
      '.m3a-btn-gold{background:#b9935b;color:#fffdf9;}',
      '.m3a-btn-gold:hover{background:#9f7b45;}',
      '.m3a-btn-ghost{background:#f7f5ee;color:#153d34;border-color:#dfd9c9;}',
      '.m3a-btn-ghost:hover{background:#efeadd;}',
      '.m3a-btn-danger{background:#fff1f0;color:#b42318;border-color:#fecdca;}',
      '.m3a-btn-danger:hover{background:#fee4e2;}',
      '.m3a-btn:disabled{opacity:.48;cursor:not-allowed;}',
      '.m3a-badge{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;white-space:nowrap;}',
      '.m3a-b-ok{background:#e7f6ee;color:#0e6245;}',
      '.m3a-b-warn{background:#fef5e4;color:#9a5b08;}',
      '.m3a-b-danger{background:#fdecec;color:#b42318;}',
      '.m3a-b-info{background:#eaf2fb;color:#184e8b;}',
      '.m3a-b-muted{background:#f1f0eb;color:#52615c;}',
      '.m3a-b-gold{background:#f9f1e1;color:#825d22;border:1px solid rgba(185,147,91,.35);}',
      '.m3a-table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;}',
      '.m3a-table th{text-align:right;font-size:12px;font-weight:700;color:#586863;padding:10px 10px;border-bottom:1px solid #e7e3d8;background:#fbfaf6;}',
      '.m3a-table td{padding:11px 10px;border-bottom:1px solid #f0ede4;font-size:12.5px;color:#152923;vertical-align:middle;word-wrap:break-word;}',
      '.m3a-table tr:last-child td{border-bottom:none;}',
      '.m3a-table tbody tr:hover td{background:#fcfbf7;}',
      '.m3a-kebab-btn{width:30px;height:30px;border-radius:8px;border:1px solid #e2ddd0;background:#fff;color:#2c403a;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;font-size:16px;font-weight:800;}',
      '.m3a-kebab-btn:hover{background:#f3f0e6;border-color:#153d34;}',
      '#m3aKebabFloat{position:fixed;z-index:280;min-width:190px;background:#fff;border:1px solid #ddd8c8;border-radius:12px;box-shadow:0 12px 32px rgba(12,47,39,.18);padding:6px;display:none;direction:rtl;}',
      '#m3aKebabFloat.is-open{display:flex;flex-direction:column;gap:2px;}',
      '.m3a-kitem{border:none;background:transparent;text-align:right;padding:8px 10px;border-radius:8px;font-family:inherit;font-size:12.5px;font-weight:700;color:#1a3029;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;}',
      '.m3a-kitem:hover{background:#f5f2e8;}',
      '.m3a-kitem.is-danger{color:#b42318;}',
      '.m3a-kitem.is-danger:hover{background:#fff1f0;}',
      '.m3a-kitem:disabled{opacity:.42;cursor:not-allowed;}',
      '.m3a-dd{position:relative;width:100%;}',
      '.m3a-dd-btn{width:100%;height:38px;border:1px solid #d9d5c8;border-radius:10px;background:#fffdf9;padding:0 12px;font-family:inherit;font-size:12.5px;font-weight:600;color:#122822;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;text-align:right;}',
      '.m3a-dd-btn:hover{border-color:#153d34;}',
      '.m3a-dd-menu{position:absolute;top:calc(100% + 4px);right:0;left:0;z-index:295;background:#fff;border:1px solid #d9d5c8;border-radius:11px;box-shadow:0 12px 28px rgba(12,47,39,.16);max-height:240px;overflow:auto;padding:5px;display:none;}',
      '.m3a-dd.is-open .m3a-dd-menu{display:block;}',
      '.m3a-dd-opt{width:100%;border:none;background:transparent;text-align:right;padding:8px 10px;border-radius:8px;font-family:inherit;font-size:12.5px;color:#162c25;cursor:pointer;display:flex;flex-direction:column;gap:2px;}',
      '.m3a-dd-opt:hover{background:#f4f1e7;}',
      '.m3a-dd-opt.is-selected{background:#e7f3ee;color:#0c2f27;font-weight:800;}',
      '.m3a-dd-opt-sub{font-size:11px;color:#6c7a75;font-weight:500;}',
      '.m3a-modal-backdrop{position:fixed;inset:0;z-index:285;background:rgba(10,28,23,.52);backdrop-filter:blur(2px);display:none;align-items:center;justify-content:center;padding:16px;direction:rtl;}',
      '.m3a-modal-backdrop.is-open{display:flex;}',
      '.m3a-modal{background:#fff;border-radius:18px;width:100%;max-width:640px;max-height:90vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(10,28,23,.28);border:1px solid #e4dfd2;}',
      '.m3a-modal.is-lg{max-width:820px;}',
      '.m3a-modal.is-sm{max-width:440px;}',
      '.m3a-modal-head{padding:15px 20px;background:#fbfaf6;border-bottom:1px solid #ece8dc;display:flex;align-items:center;justify-content:space-between;gap:12px;}',
      '.m3a-modal-title{font-size:15.5px;font-weight:800;color:#0c2f27;}',
      '.m3a-modal-sub{font-size:12px;color:#62726c;margin-top:2px;}',
      '.m3a-modal-body{padding:18px 20px;overflow:auto;display:flex;flex-direction:column;gap:14px;}',
      '.m3a-modal-foot{padding:12px 20px;background:#fbfaf6;border-top:1px solid #ece8dc;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}',
      '.m3a-fgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;}',
      '@media(max-width:640px){.m3a-fgrid{grid-template-columns:1fr;}}',
      '.m3a-field{display:flex;flex-direction:column;gap:5px;}',
      '.m3a-field.is-full{grid-column:1 / -1;}',
      '.m3a-field label{font-size:12px;font-weight:700;color:#2e443d;}',
      '.m3a-input,.m3a-textarea{width:100%;border:1px solid #d9d5c8;border-radius:10px;padding:8px 11px;font-family:inherit;font-size:13px;background:#fffdf9;color:#122822;outline:none;}',
      '.m3a-input{height:38px;}',
      '.m3a-textarea{min-height:76px;resize:vertical;}',
      '.m3a-input:focus,.m3a-textarea:focus{border-color:#153d34;box-shadow:0 0 0 3px rgba(21,61,52,.1);}',
      '.m3a-err{background:#fff1f0;border:1px solid #fecdca;color:#b42318;border-radius:10px;padding:9px 12px;font-size:12.5px;font-weight:700;display:none;}',
      '.m3a-err.is-show{display:block;}',
      '.m3a-sched-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 12px;border:1px solid #ece8dc;border-radius:12px;background:#fdfcf9;margin-bottom:8px;}',
      '.m3a-sched-item:last-child{margin-bottom:0;}',
      '.m3a-notif-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid #ece8dc;border-radius:12px;background:#fff;margin-bottom:8px;transition:background .15s;}',
      '.m3a-notif-row.is-unread{background:#f5fbf8;border-color:#b8decb;}',
      '.m3a-notif-dot{width:9px;height:9px;border-radius:999px;background:#153d34;margin-top:6px;flex-shrink:0;}',
      '.m3a-bell-badge{position:absolute;top:-4px;left:-4px;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#c93b2b;color:#fff;font-size:10.5px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;pointer-events:none;box-shadow:0 2px 6px rgba(201,59,43,.4);}',
      '.m3a-empty{text-align:center;padding:32px 16px;color:#6c7a75;font-size:13px;}',
      '.m3a-4eyes-lock{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:8px;background:#fff4e5;border:1px solid #f5cf93;color:#8c4a06;font-size:11.5px;font-weight:700;}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'mrasim-mod-03a-style';
    st.textContent = css;
    document.head.appendChild(st);
  }

  /* --------------------------------------------------------------------------
   * 2. CORE UTILITIES & BUILD 46 ALGORITHMS
   * -------------------------------------------------------------------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return (prefix || 'ID') + '-' + Date.now().toString(36).toUpperCase().slice(-5) + '-' + Math.floor(100 + Math.random() * 899);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function formatMoney(amount, currency) {
    var num = Number(amount || 0);
    var cur = currency || 'YER';
    return num.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + cur;
  }

  function normalizeArabic(s) {
    if (REG && typeof REG.normalizeArabic === 'function') return REG.normalizeArabic(s);
    return String(s || '').trim().toLowerCase();
  }

  function parseLocalDt(str) {
    if (!str) return null;
    var s = String(str).trim().replace(' ', 'T');
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00:00';
    else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) s += ':00';
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }

  function toLocalDtStr(dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    if (isNaN(d.getTime())) return '';
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function addDaysIso(days, hour, minute) {
    var d = new Date();
    d.setDate(d.getDate() + (days || 0));
    d.setHours(hour == null ? 17 : hour, minute == null ? 0 : minute, 0, 0);
    return toLocalDtStr(d);
  }

  function addHoursIso(hours) {
    var d = new Date(Date.now() + (hours || 0) * 3600000);
    return d.toISOString();
  }

  var SHIFTS = [
    { id: 'MORNING', label: 'صباحي', start: '08:00', end: '13:00', badge: '08:00 – 13:00' },
    { id: 'AFTERNOON', label: 'مقيل', start: '13:00', end: '17:00', badge: '13:00 – 17:00' },
    { id: 'EVENING', label: 'مسائي', start: '17:00', end: '23:30', badge: '17:00 – 23:30' }
  ];

  var BOOKING_STATES = {
    DRAFT: { label: 'مسودة', cls: 'm3a-b-muted' },
    UNDER_REVIEW: { label: 'قيد المراجعة', cls: 'm3a-b-info' },
    AWAITING_ALTERNATIVE: { label: 'بانتظار رد البديل', cls: 'm3a-b-warn' },
    ON_HOLD: { label: 'احتفاظ مؤقت', cls: 'm3a-b-gold' },
    CONFIRMED: { label: 'مؤكد', cls: 'm3a-b-ok' },
    IN_PROGRESS: { label: 'قيد التشغيل', cls: 'm3a-b-info' },
    CLOSED: { label: 'مكتمل ومغلق', cls: 'm3a-b-ok' },
    CANCELLED: { label: 'ملغى', cls: 'm3a-b-danger' },
    UNAVAILABLE: { label: 'غير متاح', cls: 'm3a-b-muted' }
  };

  function getShiftMeta(shiftId) {
    for (var i = 0; i < SHIFTS.length; i++) if (SHIFTS[i].id === shiftId) return SHIFTS[i];
    return SHIFTS[2];
  }

  function getBranches() {
    var units = API.db.get('org_units') || [];
    var out = units.filter(function (u) {
      return u && (u.unit_kind === 'BRANCH' || (!u.unit_kind && u.id !== 'ORG-ROOT'));
    });
    return out.length ? out : [
      { id: 'BR-SAN', name: 'الفرع الرئيسي - صنعاء' },
      { id: 'BR-ADN', name: 'فرع عدن - كريتر' },
      { id: 'BR-TAZ', name: 'فرع تعز - الحوبان' }
    ];
  }

  function getBranchName(unitId) {
    if (!unitId || unitId === 'ALL') return 'جميع الفروع';
    var list = getBranches();
    for (var i = 0; i < list.length; i++) if (list[i].id === unitId) return list[i].name;
    return unitId;
  }

  function getCatalogItems(filter) {
    var items = API.db.get('catalog_items') || [];
    if (!filter) return items;
    return items.filter(function (it) {
      if (filter.branchId && filter.branchId !== 'ALL' && it.unit_id !== filter.branchId) return false;
      if (filter.kind && it.item_kind !== filter.kind) return false;
      if (filter.kinds && filter.kinds.indexOf(it.item_kind) === -1) return false;
      if (filter.activeOnly && it.state && it.state !== 'ACTIVE') return false;
      return true;
    });
  }

  function getCustomers(filter) {
    var rows = API.db.get('customers') || [];
    if (!filter) return rows;
    var q = filter.q ? normalizeArabic(filter.q) : '';
    return rows.filter(function (c) {
      if (filter.branchId && filter.branchId !== 'ALL' && c.unit_id !== filter.branchId) return false;
      if (filter.segment && filter.segment !== 'ALL' && c.segment !== filter.segment) return false;
      if (q) {
        var hay = normalizeArabic([c.name, c.phone_e164, c.company_name, c.id].join(' '));
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  /* Build 46 Pricing Resolver — mirrors mod-02c (Booking.php:717-738) */
  function resolveEffectivePrice(itemOrId, localDtStr) {
    var item = typeof itemOrId === 'string'
      ? (getCatalogItems().find(function (x) { return x.id === itemOrId || x.item_code === itemOrId; }) || null)
      : itemOrId;
    if (!item) return { base: 0, effective: 0, winner: null, matching: [], currency: 'YER' };
    var base = Number(item.base_price || 0);
    var cur = item.currency_code || 'YER';
    var dt = parseLocalDt(localDtStr) || new Date();
    var rules = (item.price_rules && Array.isArray(item.price_rules.rules)) ? item.price_rules.rules : [];
    var matching = [];
    var winner = null;
    var bestPriority = -Infinity;
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i] || {};
      var win = r.effective_window || r;
      var fromD = parseLocalDt(win.from);
      var toD = parseLocalDt(win.to);
      if (!fromD || !toD) continue;
      if (dt.getTime() >= fromD.getTime() && dt.getTime() < toD.getTime()) {
        matching.push({ rule: r, idx: i });
        var prio = Number(r.priority || 0);
        if (prio > bestPriority) {
          bestPriority = prio;
          winner = r;
        }
      }
    }
    var effective = winner ? Number(winner.unit_price || base) : base;
    return { base: base, effective: effective, winner: winner, matching: matching, currency: cur };
  }

  function quotePriceBreakdown(params) {
    var p = params || {};
    var res = resolveEffectivePrice(p.itemId, p.startDt);
    var units = Math.max(1, Number(p.units || 1));
    var subtotal = res.effective * units;
    var addonsTotal = 0;
    var addonDetails = [];
    var addons = Array.isArray(p.addons) ? p.addons : [];
    for (var i = 0; i < addons.length; i++) {
      var a = addons[i];
      var aItem = getCatalogItems().find(function (x) { return x.id === a.itemId; });
      if (!aItem) continue;
      var aPrice = resolveEffectivePrice(aItem, p.startDt).effective;
      var qty = Math.max(1, Number(a.qty || 1));
      var lineTotal = aPrice * qty;
      addonsTotal += lineTotal;
      addonDetails.push({ item_id: aItem.id, name: aItem.name, qty: qty, unit_price: aPrice, total: lineTotal });
    }
    var discPct = Math.max(0, Math.min(100, Number(p.discountPct || 0)));
    var gross = subtotal + addonsTotal;
    var discount = Math.round(gross * (discPct / 100));
    return {
      base: res.base,
      effectiveUnit: res.effective,
      subtotal: subtotal,
      addonsTotal: addonsTotal,
      addonDetails: addonDetails,
      discount: discount,
      discountPct: discPct,
      total: Math.max(0, gross - discount),
      currency: res.currency,
      appliedRule: res.winner
    };
  }

  /* Build 46 Hierarchical Ancestor/Descendant Overlap + Setup/Cleanup Buffers */
  function getRelatedItemIds(itemId) {
    var all = getCatalogItems();
    var map = {};
    for (var i = 0; i < all.length; i++) map[all[i].id] = all[i];
    var ids = {};
    if (!itemId) return ids;
    ids[itemId] = true;
    // Walk ancestors
    var curr = map[itemId];
    var guard = 0;
    while (curr && curr.parent_id && guard++ < 10) {
      ids[curr.parent_id] = true;
      curr = map[curr.parent_id];
    }
    // Walk descendants
    var queue = [itemId];
    guard = 0;
    while (queue.length && guard++ < 40) {
      var pid = queue.shift();
      for (var j = 0; j < all.length; j++) {
        if (all[j].parent_id === pid && !ids[all[j].id]) {
          ids[all[j].id] = true;
          queue.push(all[j].id);
        }
      }
    }
    return ids;
  }

  function checkOverlap(params) {
    var p = params || {};
    var item = getCatalogItems().find(function (x) { return x.id === p.itemId; });
    var startD = parseLocalDt(p.startDt);
    var endD = parseLocalDt(p.endDt);
    if (!startD || !endD || endD <= startD) {
      return { ok: false, error: 'نهاية الفترة يجب أن تكون بعد بدايتها.', effectiveStart: p.startDt, effectiveEnd: p.endDt, conflicts: [] };
    }
    var useBuf = p.includeBuffers !== false;
    var prepBlocks = item && item.attributes && item.attributes.prep_blocks_calendar === false ? false : true;
    var setupMin = (useBuf && prepBlocks && item) ? Number(item.setup_minutes || 0) : 0;
    var cleanupMin = (useBuf && prepBlocks && item) ? Number(item.cleanup_minutes || 0) : 0;
    var busyFrom = new Date(startD.getTime() - setupMin * 60000);
    var busyTo = new Date(endD.getTime() + cleanupMin * 60000);
    var related = getRelatedItemIds(p.itemId);
    var nowMs = Date.now();
    var conflicts = [];

    // 1. Check active blocking bookings (CONFIRMED, IN_PROGRESS, or unexpired ON_HOLD)
    var bookings = API.db.get('bookings') || [];
    for (var i = 0; i < bookings.length; i++) {
      var b = bookings[i];
      if (!b || b.id === p.excludeBookingId) continue;
      var blocking = (b.state === 'CONFIRMED' || b.state === 'IN_PROGRESS') ||
        (b.state === 'ON_HOLD' && (!b.hold_expires_at || new Date(b.hold_expires_at).getTime() > nowMs));
      if (!blocking) continue;
      if (!related[b.item_id]) continue;
      var bItem = getCatalogItems().find(function (x) { return x.id === b.item_id; });
      var bSetup = (bItem && bItem.setup_minutes) ? Number(bItem.setup_minutes) : 0;
      var bClean = (bItem && bItem.cleanup_minutes) ? Number(bItem.cleanup_minutes) : 0;
      var bFrom = parseLocalDt(b.event_start_at);
      var bTo = parseLocalDt(b.event_end_at);
      if (!bFrom || !bTo) continue;
      var bBusyFrom = new Date(bFrom.getTime() - bSetup * 60000);
      var bBusyTo = new Date(bTo.getTime() + bClean * 60000);
      if (bBusyFrom < busyTo && bBusyTo > busyFrom) {
        var isHierarchy = b.item_id !== p.itemId;
        var isBufferOnly = !(bFrom < endD && bTo > startD);
        conflicts.push({
          type: isHierarchy ? 'PARENT_CHILD' : (b.state === 'ON_HOLD' ? 'HOLD' : 'BOOKING'),
          id: b.id,
          code: b.booking_no || b.id,
          title: (b.customer_name || 'حجز قائم') + (isHierarchy ? ' (تعارض هرمي قاعة/قسم)' : '') + (isBufferOnly ? ' (تعارض مهلة تجهيز/تنظيف)' : ''),
          start: b.event_start_at,
          end: b.event_end_at,
          state: b.state
        });
      }
    }

    // 2. Check active calendar_blocks (BLACKOUT)
    var blocks = API.db.get('calendar_blocks') || [];
    for (var k = 0; k < blocks.length; k++) {
      var blk = blocks[k];
      if (!blk || blk.id === p.excludeBlockId || blk.state !== 'ACTIVE') continue;
      var matchResource = (blk.scope === 'BRANCH' && item && blk.unit_id === item.unit_id) || related[blk.item_id];
      if (!matchResource) continue;
      var blkFrom = parseLocalDt(blk.start_at);
      var blkTo = parseLocalDt(blk.end_at);
      if (!blkFrom || !blkTo) continue;
      if (blkFrom < busyTo && blkTo > busyFrom) {
        conflicts.push({
          type: 'BLOCK',
          id: blk.id,
          code: blk.id,
          title: 'حظر تشغيلي: ' + (blk.reason || blk.block_type || 'صيانة'),
          start: blk.start_at,
          end: blk.end_at,
          state: 'BLACKOUT'
        });
      }
    }

    return {
      ok: conflicts.length === 0,
      error: conflicts.length ? 'الفترة تتعارض مع إشغال قائم أو مهلة تجهيز وتنظيف.' : null,
      effectiveStart: toLocalDtStr(busyFrom),
      effectiveEnd: toLocalDtStr(busyTo),
      setupMinutes: setupMin,
      cleanupMinutes: cleanupMin,
      conflicts: conflicts
    };
  }

  function suggestAlternatives(params) {
    var p = params || {};
    var origItem = getCatalogItems().find(function (x) { return x.id === p.itemId; });
    var startD = parseLocalDt(p.startDt) || new Date();
    var endD = parseLocalDt(p.endDt) || new Date(startD.getTime() + 5 * 3600000);
    var durMs = Math.max(3600000, endD.getTime() - startD.getTime());
    var origPrice = origItem ? resolveEffectivePrice(origItem, p.startDt).effective : 0;
    var results = [];
    var branchId = p.branchId || (origItem ? origItem.unit_id : 'BR-SAN');

    // 1. Same hall on +1..+3 days
    if (origItem) {
      for (var d = 1; d <= 3; d++) {
        var ns = new Date(startD.getTime() + d * 86400000);
        var ne = new Date(ns.getTime() + durMs);
        var nsStr = toLocalDtStr(ns);
        var neStr = toLocalDtStr(ne);
        if (checkOverlap({ itemId: origItem.id, startDt: nsStr, endDt: neStr, excludeBookingId: p.excludeBookingId }).ok) {
          var pr = resolveEffectivePrice(origItem, nsStr);
          results.push({
            itemId: origItem.id,
            itemName: origItem.name,
            startDt: nsStr,
            endDt: neStr,
            price: pr.effective,
            delta: pr.effective - origPrice,
            currency: pr.currency,
            reason: 'نفس القاعة · يوم بديل (+' + d + ' يوم)'
          });
        }
      }
    }

    // 2. Alternative halls/sections in same branch at same time
    var candidates = getCatalogItems({ branchId: branchId, activeOnly: true }).filter(function (x) {
      return (x.item_kind === 'HALL' || x.item_kind === 'HALL_SECTION') && x.id !== p.itemId;
    });
    for (var i = 0; i < candidates.length && results.length < 5; i++) {
      var cand = candidates[i];
      if (p.guestCount && cand.capacity && Number(cand.capacity) < Number(p.guestCount)) continue;
      if (checkOverlap({ itemId: cand.id, startDt: p.startDt, endDt: p.endDt, excludeBookingId: p.excludeBookingId }).ok) {
        var cpr = resolveEffectivePrice(cand, p.startDt);
        results.push({
          itemId: cand.id,
          itemName: cand.name,
          startDt: p.startDt,
          endDt: p.endDt,
          price: cpr.effective,
          delta: cpr.effective - origPrice,
          currency: cpr.currency,
          reason: 'قاعة/قسم بديل في نفس الموعد'
        });
      }
    }
    return results.slice(0, 5);
  }

  function sweepExpiredHolds(opts) {
    var bookings = API.db.get('bookings') || [];
    var nowMs = Date.now();
    var expiredIds = [];
    var changed = false;
    var next = bookings.map(function (b) {
      if (b && b.state === 'ON_HOLD' && b.hold_expires_at && new Date(b.hold_expires_at).getTime() <= nowMs) {
        changed = true;
        expiredIds.push(b.id);
        return Object.assign({}, b, {
          state: 'UNDER_REVIEW',
          hold_expired_flag: true,
          row_version: Number(b.row_version || 1) + 1,
          updated_at: nowIso()
        });
      }
      return b;
    });
    if (changed) {
      API.db.set('bookings', next);
      expiredIds.forEach(function (id) {
        logAudit('HOLD_EXPIRED_REVERT', id, 'انتهت مهلة الاحتفاظ وأُعيد الحجز تلقائياً إلى قيد المراجعة (Build 46)', { persist: true });
      });
      if (!opts || !opts.silent) {
        API.toast('تم تحرير ' + expiredIds.length + ' احتفاظ منتهي الصلاحية تلقائياً.');
      }
    }
    return { expiredCount: expiredIds.length, expiredIds: expiredIds };
  }

  function getHoldCountdown(expiresAtIso) {
    if (!expiresAtIso) return { ms: 0, expired: true, urgent: true, label: 'غير محدد' };
    var ms = new Date(expiresAtIso).getTime() - Date.now();
    if (ms <= 0) return { ms: 0, expired: true, urgent: true, label: 'منتهي الصلاحية' };
    var totalMin = Math.floor(ms / 60000);
    var hrs = Math.floor(totalMin / 60);
    var mins = totalMin % 60;
    var label = hrs > 0 ? ('متبقي ' + hrs + ' س ' + mins + ' د') : ('متبقي ' + mins + ' دقيقة');
    return { ms: ms, expired: false, urgent: hrs < 4, warn: hrs >= 4 && hrs < 24, label: label };
  }

  function computeSealHash(payload) {
    var str = typeof payload === 'string' ? payload : JSON.stringify(payload);
    var h1 = 0x811c9dc5, h2 = 0x01000193, h3 = 0x9e3779b9, h4 = 0x85ebca6b;
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 2246822519) >>> 0;
      h3 = Math.imul(h3 ^ (c * 31), 3266489917) >>> 0;
      h4 = Math.imul(h4 ^ (c ^ 0x5a), 668265263) >>> 0;
    }
    var hex = function (n) { return ('00000000' + (n >>> 0).toString(16)).slice(-8); };
    return (hex(h1) + hex(h2) + hex(h3) + hex(h4) + hex(h1 ^ h3) + hex(h2 ^ h4) + hex(h1 ^ h2) + hex(h3 ^ h4)).toUpperCase();
  }

  function logAudit(action, target, summary, meta) {
    var st = API.getState();
    var db = API.db.getAll();
    var list = Array.isArray(db.audit_events) ? db.audit_events.slice() : [];
    var ev = {
      id: uid('AUD'),
      action: action,
      target: target || '-',
      summary: summary || action,
      actor_role: st.roleId || 'OWNER',
      branch_id: st.branchId || 'BR-SAN',
      created_at: nowIso(),
      meta: meta && meta.after ? meta.after : undefined
    };
    list.unshift(ev);
    if (list.length > 200) list = list.slice(0, 200);
    if (!meta || meta.persist !== false) {
      API.db.set('audit_events', list);
    }
    return ev;
  }

  function pushNotification(payload) {
    var p = payload || {};
    var list = (API.db.get('notifications') || []).slice();
    var item = {
      id: uid('NTF'),
      category: p.category || 'BOOKING',
      title: p.title || 'تنبيه نظام مراسيم',
      body: p.body || '',
      severity: p.severity || 'info',
      target_role: p.targetRole || 'ANY',
      link_page_id: p.linkPageId || 'dashboard',
      ref_id: p.refId || '',
      unit_id: p.unitId || API.getState().branchId || 'BR-SAN',
      read_at: null,
      created_at: nowIso()
    };
    list.unshift(item);
    if (list.length > 120) list = list.slice(0, 120);
    API.db.set('notifications', list);
    syncTopbarBell();
    return item;
  }

  /* --------------------------------------------------------------------------
   * 3. SHARED UI KIT (CUSTOM DROPDOWN, FLOATING KEBAB, DIRTY-TRACKED SMART MODAL)
   * -------------------------------------------------------------------------- */
  var kebabEl = null;
  function ensureKebab() {
    if (kebabEl) return kebabEl;
    kebabEl = document.getElementById('m3aKebabFloat');
    if (!kebabEl) {
      kebabEl = document.createElement('div');
      kebabEl.id = 'm3aKebabFloat';
      document.body.appendChild(kebabEl);
    }
    return kebabEl;
  }

  function closeKebab() {
    var el = ensureKebab();
    el.classList.remove('is-open');
    el.innerHTML = '';
  }

  function openKebab(anchorBtn, items) {
    var el = ensureKebab();
    el.innerHTML = '';
    (items || []).forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'm3a-kitem' + (it.danger ? ' is-danger' : '');
      b.disabled = !!it.disabled;
      b.innerHTML = '<span>' + esc(it.label) + '</span>' + (it.hint ? '<span style="font-size:11px;opacity:.65">' + esc(it.hint) + '</span>' : '');
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        closeKebab();
        if (typeof it.onClick === 'function') it.onClick();
      });
      el.appendChild(b);
    });
    el.classList.add('is-open');
    var rect = anchorBtn.getBoundingClientRect();
    var mW = el.offsetWidth || 200;
    var mH = el.offsetHeight || 160;
    var top = rect.bottom + 6;
    if (top + mH > window.innerHeight - 10) top = Math.max(10, rect.top - mH - 6);
    var left = rect.left;
    if (left + mW > window.innerWidth - 10) left = Math.max(10, window.innerWidth - mW - 10);
    if (left < 10) left = 10;
    el.style.top = top + 'px';
    el.style.left = left + 'px';
  }

  function renderDropdownHtml(id, options, value, placeholder) {
    var selected = null;
    for (var i = 0; i < options.length; i++) if (String(options[i].value) === String(value)) selected = options[i];
    var label = selected ? selected.label : (placeholder || 'اختر...');
    var optsHtml = options.map(function (o) {
      var isSel = String(o.value) === String(value);
      return '<button type="button" class="m3a-dd-opt' + (isSel ? ' is-selected' : '') + '" data-m3a-val="' + esc(o.value) + '">' +
        '<span>' + esc(o.label) + '</span>' +
        (o.sub ? '<span class="m3a-dd-opt-sub">' + esc(o.sub) + '</span>' : '') +
        '</button>';
    }).join('');
    return '<div class="m3a-dd" data-m3a-dd="' + esc(id) + '" data-m3a-current="' + esc(value == null ? '' : value) + '">' +
      '<button type="button" class="m3a-dd-btn"><span class="m3a-dd-lbl">' + esc(label) + '</span><span style="opacity:.6">▾</span></button>' +
      '<div class="m3a-dd-menu">' + optsHtml + '</div></div>';
  }

  function bindDropdowns(root, handlers) {
    var dds = root.querySelectorAll('.m3a-dd');
    dds.forEach(function (dd) {
      var key = dd.getAttribute('data-m3a-dd');
      var btn = dd.querySelector('.m3a-dd-btn');
      var lbl = dd.querySelector('.m3a-dd-lbl');
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var wasOpen = dd.classList.contains('is-open');
        document.querySelectorAll('.m3a-dd.is-open').forEach(function (o) { o.classList.remove('is-open'); });
        if (!wasOpen) dd.classList.add('is-open');
      });
      dd.querySelectorAll('.m3a-dd-opt').forEach(function (opt) {
        opt.addEventListener('click', function (e) {
          e.stopPropagation();
          var val = opt.getAttribute('data-m3a-val');
          dd.setAttribute('data-m3a-current', val);
          lbl.textContent = opt.querySelector('span').textContent;
          dd.querySelectorAll('.m3a-dd-opt').forEach(function (o) { o.classList.remove('is-selected'); });
          opt.classList.add('is-selected');
          dd.classList.remove('is-open');
          dd.dispatchEvent(new CustomEvent('m3a-change', { bubbles: true, detail: { key: key, value: val } }));
          if (handlers && typeof handlers[key] === 'function') handlers[key](val);
        });
      });
    });
  }

  function snapshotFormState(el) {
    var parts = [];
    el.querySelectorAll('input,textarea').forEach(function (inp) {
      parts.push((inp.name || inp.id || '') + '=' + (inp.type === 'checkbox' ? inp.checked : inp.value));
    });
    el.querySelectorAll('.m3a-dd').forEach(function (dd) {
      parts.push((dd.getAttribute('data-m3a-dd') || '') + '=' + (dd.getAttribute('data-m3a-current') || ''));
    });
    return parts.join('|');
  }

  function openConfirmModal(opts) {
    return new Promise(function (resolve) {
      var bd = document.createElement('div');
      bd.className = 'm3a-modal-backdrop is-open';
      bd.style.zIndex = '310';
      bd.innerHTML =
        '<div class="m3a-modal is-sm">' +
          '<div class="m3a-modal-head"><div class="m3a-modal-title">' + esc(opts.title || 'تأكيد الإجراء') + '</div></div>' +
          '<div class="m3a-modal-body"><div style="font-size:13.5px;color:#273b35;line-height:1.65;">' + esc(opts.message || '') + '</div></div>' +
          '<div class="m3a-modal-foot">' +
            '<button type="button" class="m3a-btn m3a-btn-ghost" data-act="cancel">' + esc(opts.cancelLabel || 'تراجع') + '</button>' +
            '<button type="button" class="m3a-btn ' + (opts.danger ? 'm3a-btn-danger' : 'm3a-btn-primary') + '" data-act="ok">' + esc(opts.confirmLabel || 'تأكيد') + '</button>' +
          '</div>' +
        '</div>';
      function done(val) {
        if (bd.parentNode) bd.parentNode.removeChild(bd);
        resolve(val);
      }
      bd.querySelector('[data-act="cancel"]').addEventListener('click', function () { done(false); });
      bd.querySelector('[data-act="ok"]').addEventListener('click', function () { done(true); });
      bd.addEventListener('click', function (e) { if (e.target === bd) done(false); });
      document.body.appendChild(bd);
    });
  }

  function openSmartModal(opts) {
    var bd = document.createElement('div');
    bd.className = 'm3a-modal-backdrop is-open';
    var sizeCls = opts.size === 'lg' ? ' is-lg' : (opts.size === 'sm' ? ' is-sm' : '');
    bd.innerHTML =
      '<div class="m3a-modal' + sizeCls + '">' +
        '<div class="m3a-modal-head">' +
          '<div><div class="m3a-modal-title">' + esc(opts.title || '') + '</div>' +
          (opts.subtitle ? '<div class="m3a-modal-sub">' + esc(opts.subtitle) + '</div>' : '') + '</div>' +
          '<button type="button" class="m3a-kebab-btn" data-m3a-close aria-label="إغلاق">×</button>' +
        '</div>' +
        '<div class="m3a-modal-body">' +
          '<div class="m3a-err" data-m3a-err></div>' +
          (opts.bodyHtml || '') +
        '</div>' +
        '<div class="m3a-modal-foot">' +
          '<div style="font-size:11.5px;color:#6c7a75;" data-m3a-dirty-hint></div>' +
          '<div style="display:flex;gap:8px;align-items:center;" data-m3a-actions></div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(bd);
    var bodyEl = bd.querySelector('.m3a-modal-body');
    var errEl = bd.querySelector('[data-m3a-err]');
    var dirtyHint = bd.querySelector('[data-m3a-dirty-hint]');
    var actBox = bd.querySelector('[data-m3a-actions]');
    var initialSnap = '';
    var saved = false;

    function setError(msg) {
      if (!msg) { errEl.classList.remove('is-show'); errEl.textContent = ''; return; }
      errEl.textContent = msg;
      errEl.classList.add('is-show');
    }

    function isDirty() {
      if (saved || opts.trackDirty === false) return false;
      return snapshotFormState(bodyEl) !== initialSnap;
    }

    function forceClose() {
      document.removeEventListener('keydown', onEsc);
      if (bd.parentNode) bd.parentNode.removeChild(bd);
      if (typeof opts.onClose === 'function') opts.onClose();
    }

    function requestClose() {
      if (isDirty()) {
        openConfirmModal({
          title: 'تغييرات غير محفوظة',
          message: 'لديك تعديلات غير محفوظة داخل هذه النافذة. هل تريد تجاهلها والإغلاق؟',
          confirmLabel: 'تجاهل وإغلاق',
          cancelLabel: 'متابعة التعديل',
          danger: true
        }).then(function (ok) { if (ok) forceClose(); });
      } else {
        forceClose();
      }
    }

    function onEsc(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
      }
    }
    document.addEventListener('keydown', onEsc);

    bd.querySelector('[data-m3a-close]').addEventListener('click', requestClose);
    bd.addEventListener('click', function (e) { if (e.target === bd) requestClose(); });

    (opts.actions || []).forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'm3a-btn ' + (a.variant === 'primary' ? 'm3a-btn-primary' : a.variant === 'gold' ? 'm3a-btn-gold' : a.variant === 'danger' ? 'm3a-btn-danger' : 'm3a-btn-ghost');
      b.textContent = a.label;
      b.addEventListener('click', function () {
        setError('');
        if (typeof a.onClick === 'function') {
          var res = a.onClick({ el: bodyEl, root: bd, setError: setError, close: function () { saved = true; forceClose(); } });
          if (res === true) { saved = true; forceClose(); }
        }
      });
      actBox.appendChild(b);
    });

    if (typeof opts.onMount === 'function') opts.onMount(bodyEl, { setError: setError, close: function () { saved = true; forceClose(); } });
    initialSnap = snapshotFormState(bodyEl);
    bodyEl.addEventListener('input', function () {
      dirtyHint.textContent = isDirty() ? '• توجد تعديلات غير محفوظة' : '';
    });
    bodyEl.addEventListener('m3a-change', function () {
      dirtyHint.textContent = isDirty() ? '• توجد تعديلات غير محفوظة' : '';
    });

    return { el: bodyEl, close: forceClose, setError: setError };
  }

  /* Global close handlers scoped strictly to m3a */
  document.addEventListener('click', function (e) {
    if (!e.target.closest('#m3aKebabFloat') && !e.target.closest('.m3a-kebab-btn')) closeKebab();
    if (!e.target.closest('.m3a-dd')) {
      document.querySelectorAll('.m3a-dd.is-open').forEach(function (o) { o.classList.remove('is-open'); });
    }
  });
  window.addEventListener('scroll', closeKebab, true);

  /* --------------------------------------------------------------------------
   * 4. IDEMPOTENT PHASE 3 SEED HYDRATION
   * -------------------------------------------------------------------------- */
  function mergeById(existing, seeds) {
    var arr = Array.isArray(existing) ? existing.slice() : [];
    var map = {};
    arr.forEach(function (x) { if (x && x.id) map[x.id] = true; });
    var added = false;
    seeds.forEach(function (s) {
      if (!map[s.id]) { arr.push(s); added = true; }
    });
    return { rows: arr, added: added };
  }

  function hydrateMod3Data() {
    if (window.MRASIM_PRODUCTION_SQL) return;
    var db = API.db.getAll();
    var touched = false;

    var seedCustomers = [
      { id: 'CLI-101', unit_id: 'BR-SAN', name: 'مؤسسة النور للتجارة والاستثمار', segment: 'CORPORATE', company_name: 'مؤسسة النور', national_id_or_cr: 'CR-SAN-44210', phone_e164: '+967771234567', preferred_currency: 'USD', tags: ['مؤتمرات', 'دفع منتظم'], crm_notes: 'عميل مؤسسي دائم لفعاليات إطلاق المنتجات.', created_at: '2026-10-12T09:00:00Z', row_version: 1 },
      { id: 'CLI-102', unit_id: 'BR-TAZ', name: 'أ. عبدالرحمن سيف الشرعبي', segment: 'VIP', company_name: '', national_id_or_cr: 'ID-TAZ-99012', phone_e164: '+967735889102', preferred_currency: 'SAR', tags: ['VIP', 'زفاف ملكي'], crm_notes: 'يفضل باقات الضيافة الفاخرة وتنسيق الورود الطبيعية.', created_at: '2026-11-02T11:30:00Z', row_version: 1 },
      { id: 'CLI-103', unit_id: 'BR-ADN', name: 'د. سارة علي الحميري', segment: 'REGULAR', company_name: '', national_id_or_cr: 'ID-ADN-55180', phone_e164: '+967712456789', preferred_currency: 'YER', tags: ['حفل خطوبة'], crm_notes: 'التواصل عبر واتساب في الفترة المسائية.', created_at: '2026-11-18T14:15:00Z', row_version: 1 },
      { id: 'CLI-104', unit_id: 'BR-SAN', name: 'شركة سبأ للاتصالات (قسم الفعاليات)', segment: 'CORPORATE', company_name: 'سبأ للاتصالات', national_id_or_cr: 'CR-SAN-11092', phone_e164: '+967777600321', preferred_currency: 'USD', tags: ['شركات', 'سنوي'], crm_notes: 'تتطلب فواتير رسمية وختم عقد رقمي قبل 7 أيام.', created_at: '2026-11-25T08:40:00Z', row_version: 1 },
      { id: 'CLI-105', unit_id: 'BR-SAN', name: 'آل المتوكل – صنعاء', segment: 'VIP', company_name: '', national_id_or_cr: 'ID-SAN-77310', phone_e164: '+967770112233', preferred_currency: 'YER', tags: ['VIP', 'أعراس'], crm_notes: 'حجز متكرر للقاعة الملكية الكبرى في المواسم.', created_at: '2026-12-01T10:00:00Z', row_version: 1 },
      { id: 'CLI-106', unit_id: 'BR-ADN', name: 'مريم عبدالله باوزير', segment: 'REGULAR', company_name: '', national_id_or_cr: 'ID-ADN-66201', phone_e164: '+967733445566', preferred_currency: 'YER', tags: ['تخرج'], crm_notes: 'حفل تخرج عائلي - فرع عدن.', created_at: '2026-12-10T16:00:00Z', row_version: 1 }
    ];

    var seedBookings = [
      { id: 'BKG-2026-301', booking_no: 'BK-SAN-2601', unit_id: 'BR-SAN', item_id: 'HL-SAN-001', item_name: 'القاعة الملكية الكبرى – صنعاء', customer_id: 'CLI-105', customer_name: 'آل المتوكل – صنعاء', customer_phone: '+967770112233', event_title: 'حفل زفاف آل المتوكل', event_start_at: addDaysIso(0, 17, 0), event_end_at: addDaysIso(0, 23, 30), shift_id: 'EVENING', expected_guests: 480, state: 'CONFIRMED', source_channel: 'DESK', base_price: 1800000, effective_price: 1800000, total_amount: 2150000, deposit_required: 600000, deposit_paid: 600000, currency_code: 'YER', applied_rule_name: '', row_version: 2, created_at: '2026-12-20T09:00:00Z' },
      { id: 'BKG-2026-302', booking_no: 'BK-SAN-2602', unit_id: 'BR-SAN', item_id: 'HL-SAN-001', item_name: 'القاعة الملكية الكبرى – صنعاء', customer_id: 'CLI-101', customer_name: 'مؤسسة النور للتجارة والاستثمار', customer_phone: '+967771234567', event_title: 'المؤتمر السنوي لمؤسسة النور', event_start_at: addDaysIso(2, 8, 0), event_end_at: addDaysIso(2, 13, 0), shift_id: 'MORNING', expected_guests: 320, state: 'ON_HOLD', hold_expires_at: addHoursIso(3), hold_renewals: 0, source_channel: 'WEB', base_price: 4500, effective_price: 4500, total_amount: 4500, deposit_required: 1500, deposit_paid: 0, currency_code: 'USD', applied_rule_name: '', row_version: 1, created_at: '2026-12-26T10:15:00Z' },
      { id: 'BKG-2026-303', booking_no: 'BK-SAN-2603', unit_id: 'BR-SAN', item_id: 'SEC-SAN-001', item_name: 'جناح كبار الشخصيات VIP', customer_id: 'CLI-104', customer_name: 'شركة سبأ للاتصالات (قسم الفعاليات)', customer_phone: '+967777600321', event_title: 'لقاء الشركاء التنفيذي', event_start_at: addDaysIso(3, 13, 0), event_end_at: addDaysIso(3, 17, 0), shift_id: 'AFTERNOON', expected_guests: 90, state: 'ON_HOLD', hold_expires_at: addHoursIso(28), hold_renewals: 1, source_channel: 'PHONE', base_price: 2200, effective_price: 2200, total_amount: 2200, deposit_required: 700, deposit_paid: 0, currency_code: 'USD', applied_rule_name: '', row_version: 1, created_at: '2026-12-26T14:00:00Z' },
      { id: 'BKG-2026-304', booking_no: 'BK-ADN-2601', unit_id: 'BR-ADN', item_id: 'HL-ADN-001', item_name: 'قاعة الخليج الكبرى – عدن', customer_id: 'CLI-103', customer_name: 'د. سارة علي الحميري', customer_phone: '+967712456789', event_title: 'حفل خطوبة د. سارة الحميري', event_start_at: addDaysIso(0, 13, 0), event_end_at: addDaysIso(0, 17, 0), shift_id: 'AFTERNOON', expected_guests: 260, state: 'IN_PROGRESS', source_channel: 'DESK', base_price: 1450000, effective_price: 1450000, total_amount: 1620000, deposit_required: 500000, deposit_paid: 1620000, currency_code: 'YER', applied_rule_name: '', row_version: 3, created_at: '2026-12-15T12:00:00Z' },
      { id: 'BKG-2026-305', booking_no: 'BK-TAZ-2601', unit_id: 'BR-TAZ', item_id: 'HL-TAZ-001', item_name: 'قاعة اللؤلؤة – تعز الحوبان', customer_id: 'CLI-102', customer_name: 'أ. عبدالرحمن سيف الشرعبي', customer_phone: '+967735889102', event_title: 'حفل زفاف آل الشرعبي', event_start_at: addDaysIso(4, 17, 0), event_end_at: addDaysIso(4, 23, 30), shift_id: 'EVENING', expected_guests: 410, state: 'CONFIRMED', source_channel: 'DESK', base_price: 14500, effective_price: 14500, total_amount: 16800, deposit_required: 5000, deposit_paid: 8000, currency_code: 'SAR', applied_rule_name: '', row_version: 2, created_at: '2026-12-18T11:00:00Z' },
      { id: 'BKG-2026-306', booking_no: 'BK-SAN-2604', unit_id: 'BR-SAN', item_id: 'HL-SAN-001', item_name: 'القاعة الملكية الكبرى – صنعاء', customer_id: 'CLI-105', customer_name: 'آل المتوكل – صنعاء', customer_phone: '+967770112233', event_title: 'أمسية عيد الفطر العائلية', event_start_at: '2027-03-14T17:00', event_end_at: '2027-03-14T23:30', shift_id: 'EVENING', expected_guests: 420, state: 'UNDER_REVIEW', source_channel: 'WEB', base_price: 1800000, effective_price: 2450000, total_amount: 2450000, deposit_required: 800000, deposit_paid: 0, currency_code: 'YER', applied_rule_name: 'موسم عيد الفطر', row_version: 1, created_at: '2026-12-27T09:30:00Z' },
      { id: 'BKG-2026-307', booking_no: 'BK-ADN-2602', unit_id: 'BR-ADN', item_id: 'HL-ADN-001', item_name: 'قاعة الخليج الكبرى – عدن', customer_id: 'CLI-106', customer_name: 'مريم عبدالله باوزير', customer_phone: '+967733445566', event_title: 'حفل تخرج كلية الطب', event_start_at: addDaysIso(5, 17, 0), event_end_at: addDaysIso(5, 23, 0), shift_id: 'EVENING', expected_guests: 280, state: 'AWAITING_ALTERNATIVE', alt_offer: { item_id: 'HL-ADN-001', item_name: 'قاعة الخليج الكبرى – عدن', start_at: addDaysIso(6, 17, 0), end_at: addDaysIso(6, 23, 0), expires_at: addHoursIso(18), status: 'PENDING' }, source_channel: 'PHONE', base_price: 1450000, effective_price: 1450000, total_amount: 1450000, deposit_required: 400000, deposit_paid: 0, currency_code: 'YER', row_version: 2, created_at: '2026-12-25T15:00:00Z' },
      { id: 'BKG-2026-308', booking_no: 'BK-TAZ-2602', unit_id: 'BR-TAZ', item_id: 'HL-TAZ-001', item_name: 'قاعة اللؤلؤة – تعز الحوبان', customer_id: 'CLI-102', customer_name: 'أ. عبدالرحمن سيف الشرعبي', customer_phone: '+967735889102', event_title: 'مأدبة عشاء تجارية', event_start_at: addDaysIso(-4, 17, 0), event_end_at: addDaysIso(-4, 23, 0), shift_id: 'EVENING', expected_guests: 200, state: 'CLOSED', source_channel: 'DESK', base_price: 12000, effective_price: 12000, total_amount: 12000, deposit_required: 4000, deposit_paid: 12000, currency_code: 'SAR', row_version: 4, created_at: '2026-12-05T08:00:00Z' }
    ];

    var seedBlocks = [
      { id: 'BLK-SAN-001', unit_id: 'BR-SAN', scope: 'RESOURCE', item_id: 'HL-SAN-001', item_name: 'القاعة الملكية الكبرى – صنعاء', block_type: 'MAINTENANCE', start_at: addDaysIso(1, 8, 0), end_at: addDaysIso(1, 13, 0), reason: 'صيانة دورية لمنظومة التكييف المركزي والإضاءة', state: 'ACTIVE', created_by: 'OPS-MGR', row_version: 1, created_at: '2026-12-26T08:00:00Z' },
      { id: 'BLK-ADN-001', unit_id: 'BR-ADN', scope: 'RESOURCE', item_id: 'HL-ADN-001', item_name: 'قاعة الخليج الكبرى – عدن', block_type: 'PRIVATE_OWNER_USE', start_at: addDaysIso(7, 17, 0), end_at: addDaysIso(7, 23, 30), reason: 'استضافة رسمية خاصة بإدارة المجموعة', state: 'ACTIVE', created_by: 'OWNER', row_version: 1, created_at: '2026-12-25T10:00:00Z' },
      { id: 'BLK-TAZ-001', unit_id: 'BR-TAZ', scope: 'BRANCH', item_id: '', item_name: 'كامل فرع تعز - الحوبان', block_type: 'HOLIDAY', start_at: addDaysIso(10, 8, 0), end_at: addDaysIso(10, 17, 0), reason: 'جرد سنوي وتجهيز موسم الأعراس', state: 'ACTIVE', created_by: 'BRANCH-MGR', row_version: 1, created_at: '2026-12-24T11:00:00Z' },
      { id: 'BLK-SAN-002', unit_id: 'BR-SAN', scope: 'RESOURCE', item_id: 'SEC-SAN-001', item_name: 'جناح كبار الشخصيات VIP', block_type: 'MAINTENANCE', start_at: addDaysIso(-2, 8, 0), end_at: addDaysIso(-2, 12, 0), reason: 'فحص نظام الصوتيات اللاسلكية', state: 'RELEASED', release_reason: 'اكتملت الصيانة قبل الموعد بساعتين', released_at: addDaysIso(-2, 10, 30), created_by: 'OPS-MGR', row_version: 2, created_at: '2026-12-22T09:00:00Z' }
    ];

    var seedApprovals = [
      { id: 'AP-301', unit_id: 'BR-SAN', decision_kind: 'BOOKING_DECISION', entity_ref: 'BK-SAN-2604', title: 'اعتماد تأكيد حجز موسم عيد الفطر (آل المتوكل)', amount: 2450000, currency_code: 'YER', maker_role: 'RECEPTION', maker_name: 'سالم النجار (الاستقبال)', reviewer_role: 'OWNER', step_no: 1, total_steps: 1, separate_maker: true, state: 'PENDING', note: 'تم التحقق من التوفر والسعر الموسمي 2C (أولوية 10).', row_version: 1, created_at: '2026-12-27T10:00:00Z' },
      { id: 'AP-302', unit_id: 'BR-SAN', decision_kind: 'BOOKING_DECISION', entity_ref: 'BK-SAN-2602', title: 'تجاوز نسبة العربون لمؤتمر مؤسسة النور', amount: 4500, currency_code: 'USD', maker_role: 'OWNER', maker_name: 'المالك (أنت المنشئ)', reviewer_role: 'FINANCE', step_no: 1, total_steps: 2, separate_maker: true, state: 'PENDING', note: 'يتطلب مراجعاً مستقلاً عن المنشئ حسب قاعدة الرقابة الثنائية Build 46.', row_version: 1, created_at: '2026-12-27T12:20:00Z' },
      { id: 'AP-303', unit_id: 'BR-TAZ', decision_kind: 'QUOTE_ACCEPT', entity_ref: 'QT-2026-0112', title: 'اعتماد خصم VIP بنسبة 5% على عرض آل الشرعبي', amount: 16800, currency_code: 'SAR', maker_role: 'RECEPTION', maker_name: 'نادية الحمادي (مبيعات تعز)', reviewer_role: 'OWNER', step_no: 1, total_steps: 1, separate_maker: true, state: 'PENDING', note: 'عميل VIP متكرر بـ 3 حجوزات خلال العام.', row_version: 1, created_at: '2026-12-27T14:45:00Z' },
      { id: 'AP-304', unit_id: 'BR-ADN', decision_kind: 'FINANCIAL_APPROVAL', entity_ref: 'BK-ADN-2601', title: 'رد جزء من تأمين الأضرار بعد الحفل', amount: 150000, currency_code: 'YER', maker_role: 'FINANCE', maker_name: 'خالد باذيب (المالية)', reviewer_role: 'OWNER', step_no: 1, total_steps: 1, separate_maker: true, state: 'RETURNED', decision_reason: 'يرجى إرفاق محضر تسليم القاعة أولاً.', row_version: 2, created_at: '2026-12-25T16:10:00Z' }
    ];

    var seedNotifs = [
      { id: 'NTF-301', category: 'HOLD', title: 'احتفاظ يقترب من الانتهاء (أقل من 3 ساعات)', body: 'الحجز BK-SAN-2602 (مؤسسة النور) على القاعة الملكية تنتهي مهلة احتفاظه قريباً.', severity: 'danger', link_page_id: 'holds-alternatives', ref_id: 'BKG-2026-302', unit_id: 'BR-SAN', read_at: null, created_at: addHoursIso(-1) },
      { id: 'NTF-302', category: 'APPROVAL', title: 'طلب اعتماد حجز موسمي بانتظار قرارك', body: 'طلب AP-301 لحجز آل المتوكل في موسم عيد الفطر بمبلغ 2,450,000 YER.', severity: 'warn', link_page_id: 'approvals', ref_id: 'AP-301', unit_id: 'BR-SAN', read_at: null, created_at: addHoursIso(-2) },
      { id: 'NTF-303', category: 'COMPLAINT', title: 'شكوى حرجة مفتوحة (SLA 15 دقيقة)', body: 'تم تسجيل الشكوى CMP-2026-0043 على فرع عدن وتحتاج استجابة فورية.', severity: 'danger', link_page_id: 'complaints', ref_id: 'CMP-2026-0043', unit_id: 'BR-ADN', read_at: null, created_at: addHoursIso(-0.5) },
      { id: 'NTF-304', category: 'CONTRACT', title: 'تم توقيع وختم العقد CT-2026-0088 رقمياً', body: 'عقد أ. عبدالرحمن الشرعبي أصبح غير قابل للتعديل ومختوماً بالبصمة الرقمية.', severity: 'ok', link_page_id: 'contracts', ref_id: 'DOC-CT-0088', unit_id: 'BR-TAZ', read_at: addHoursIso(-5), created_at: addHoursIso(-6) },
      { id: 'NTF-305', category: 'BOOKING', title: 'موعد بديل بانتظار رد العميل', body: 'تم إرسال عرض موعد بديل لحجز حفل تخرج كلية الطب (BK-ADN-2602).', severity: 'info', link_page_id: 'holds-alternatives', ref_id: 'BKG-2026-307', unit_id: 'BR-ADN', read_at: null, created_at: addHoursIso(-4) }
    ];

    var seedComplaints = [
      { id: 'CMP-2026-0041', ticket_no: 'CMP-2026-0041', unit_id: 'BR-TAZ', booking_id: 'BKG-2026-305', booking_no: 'BK-TAZ-2601', customer_id: 'CLI-102', customer_name: 'أ. عبدالرحمن سيف الشرعبي', category: 'تكييف وكهرباء', severity: 'HIGH', title: 'طلب فحص قدرة المولد الاحتياطي قبل الزفاف', description: 'العميل يطلب تأكيد جاهزية التكييف والمولد الاحتياطي لعدد 410 ضيف.', state: 'INVESTIGATING', owner_name: 'مدير تشغيل الحوبان', due_at: addHoursIso(8), root_cause: '', resolution_summary: '', compensation: 'NONE', row_version: 2, created_at: addHoursIso(-4) },
      { id: 'CMP-2026-0042', ticket_no: 'CMP-2026-0042', unit_id: 'BR-SAN', booking_id: 'BKG-2026-301', booking_no: 'BK-SAN-2601', customer_id: 'CLI-105', customer_name: 'آل المتوكل – صنعاء', category: 'صوتيات', severity: 'MEDIUM', title: 'ملاحظة على الميكروفون اللاسلكي أثناء البروفة', description: 'تقطع خفيف في الميكروفون الثاني أثناء التجهيز.', state: 'RESOLVED', owner_name: 'مهندس الصوت – صنعاء', due_at: addHoursIso(16), root_cause: 'بطارية جهاز الاستقبال وتردد متداخل', resolution_summary: 'تم استبدال وحدة الاستقبال واختبار التغطية بالكامل.', compensation: 'NONE', row_version: 3, created_at: addHoursIso(-20) },
      { id: 'CMP-2026-0043', ticket_no: 'CMP-2026-0043', unit_id: 'BR-ADN', booking_id: 'BKG-2026-304', booking_no: 'BK-ADN-2601', customer_id: 'CLI-103', customer_name: 'د. سارة علي الحميري', category: 'ضيافة', severity: 'CRITICAL', title: 'تأخر تجهيز ركن الضيافة النسائي قبل بدء الحفل', description: 'يتطلب تدخل فوري من مشرف الضيافة قبل وصول الضيوف.', state: 'OPEN', owner_name: 'مدير فرع عدن', due_at: addHoursIso(1.5), root_cause: '', resolution_summary: '', compensation: 'NONE', row_version: 1, created_at: addHoursIso(-0.5) }
    ];

    var seal1 = computeSealHash({ doc_no: 'CT-2026-0088', rev: 1, booking_no: 'BK-TAZ-2601', amount: 16800, currency: 'SAR', signer: 'عبدالرحمن سيف الشرعبي' });
    var seal2 = computeSealHash({ doc_no: 'CT-2026-0089', rev: 2, booking_no: 'BK-SAN-2601', amount: 2150000, currency: 'YER', signer: 'ممثل آل المتوكل' });

    var seedDocs = [
      { id: 'DOC-QT-0112-V1', doc_kind: 'QUOTE', doc_no: 'QT-2026-0112', group_id: 'GRP-QT-0112', version: 1, unit_id: 'BR-SAN', booking_id: 'BKG-2026-306', booking_no: 'BK-SAN-2604', customer_id: 'CLI-105', customer_name: 'آل المتوكل – صنعاء', currency_code: 'YER', subtotal: 2450000, discount_pct: 0, total_amount: 2450000, valid_until: addDaysIso(7, 23, 59).slice(0, 10), state: 'SUPERSEDED', seasonal_rule_name: 'موسم عيد الفطر', notes: 'الإصدار الأول قبل إضافة خدمات التصوير والضيافة.', row_version: 2, created_at: '2026-12-26T09:00:00Z' },
      { id: 'DOC-QT-0112-V2', doc_kind: 'QUOTE', doc_no: 'QT-2026-0112', group_id: 'GRP-QT-0112', version: 2, parent_doc_id: 'DOC-QT-0112-V1', unit_id: 'BR-SAN', booking_id: 'BKG-2026-306', booking_no: 'BK-SAN-2604', customer_id: 'CLI-105', customer_name: 'آل المتوكل – صنعاء', currency_code: 'YER', subtotal: 2800000, discount_pct: 5, total_amount: 2660000, valid_until: addDaysIso(10, 23, 59).slice(0, 10), state: 'APPROVED', seasonal_rule_name: 'موسم عيد الفطر', notes: 'شامل باقة الضيافة الملكية مع خصم VIP 5%.', row_version: 1, created_at: '2026-12-27T11:00:00Z' },
      { id: 'DOC-QT-0113-V1', doc_kind: 'QUOTE', doc_no: 'QT-2026-0113', group_id: 'GRP-QT-0113', version: 1, unit_id: 'BR-SAN', booking_id: 'BKG-2026-302', booking_no: 'BK-SAN-2602', customer_id: 'CLI-101', customer_name: 'مؤسسة النور للتجارة والاستثمار', currency_code: 'USD', subtotal: 4500, discount_pct: 0, total_amount: 4500, valid_until: addDaysIso(5, 23, 59).slice(0, 10), state: 'SENT', seasonal_rule_name: '', notes: 'عرض سعر مؤتمر صباحي شامل أجهزة العرض والترجمة.', row_version: 1, created_at: '2026-12-27T13:00:00Z' },
      { id: 'DOC-CT-0088', doc_kind: 'CONTRACT', doc_no: 'CT-2026-0088', group_id: 'GRP-CT-0088', version: 1, unit_id: 'BR-TAZ', booking_id: 'BKG-2026-305', booking_no: 'BK-TAZ-2601', customer_id: 'CLI-102', customer_name: 'أ. عبدالرحمن سيف الشرعبي', currency_code: 'SAR', subtotal: 16800, discount_pct: 0, total_amount: 16800, deposit_amount: 5000, state: 'SIGNED', signer_name: 'عبدالرحمن سيف الشرعبي', signer_id_no: 'ID-TAZ-99012', signed_at: '2026-12-19T15:30:00Z', seal_hash: seal1, seal_short: seal1.slice(0, 12), terms_text: 'يلتزم الطرف الأول بتجهيز القاعة قبل الموعد بساعتين، ويلتزم الطرف الثاني بسداد المتبقي قبل المناسبة بـ 48 ساعة. لا يُرد العربون عند الإلغاء خلال أقل من 7 أيام.', row_version: 2, created_at: '2026-12-19T14:00:00Z' },
      { id: 'DOC-CT-0089-R1', doc_kind: 'CONTRACT', doc_no: 'CT-2026-0089', group_id: 'GRP-CT-0089', version: 1, unit_id: 'BR-SAN', booking_id: 'BKG-2026-301', booking_no: 'BK-SAN-2601', customer_id: 'CLI-105', customer_name: 'آل المتوكل – صنعاء', currency_code: 'YER', subtotal: 1800000, discount_pct: 0, total_amount: 1800000, deposit_amount: 500000, state: 'SUPERSEDED', signer_name: 'ممثل آل المتوكل', signer_id_no: 'ID-SAN-77310', signed_at: '2026-12-20T12:00:00Z', seal_hash: computeSealHash('CT-2026-0089-R1'), seal_short: 'A4B8C1D2E3F4', terms_text: 'عقد القاعة الملكية الأساسي قبل ملحق إضافة الضيافة.', row_version: 2, created_at: '2026-12-20T10:00:00Z' },
      { id: 'DOC-CT-0089-R2', doc_kind: 'CONTRACT', doc_no: 'CT-2026-0089', group_id: 'GRP-CT-0089', version: 2, supersedes_id: 'DOC-CT-0089-R1', unit_id: 'BR-SAN', booking_id: 'BKG-2026-301', booking_no: 'BK-SAN-2601', customer_id: 'CLI-105', customer_name: 'آل المتوكل – صنعاء', currency_code: 'YER', subtotal: 2150000, discount_pct: 0, total_amount: 2150000, deposit_amount: 600000, state: 'SIGNED', signer_name: 'ممثل آل المتوكل', signer_id_no: 'ID-SAN-77310', signed_at: '2026-12-21T16:00:00Z', seal_hash: seal2, seal_short: seal2.slice(0, 12), terms_text: 'ملحق عقد محدث يشمل القاعة الملكية الكبرى + 200 مقعد إضافي وباقة الضيافة. يُلغي الإصدار 1 تلقائياً.', row_version: 2, created_at: '2026-12-21T15:00:00Z' }
    ];

    var seedLines = [
      { id: 'DL-1', document_id: 'DOC-QT-0112-V2', item_id: 'HL-SAN-001', description: 'القاعة الملكية الكبرى – صنعاء (موسم عيد الفطر)', qty: 1, base_price: 1800000, unit_price: 2450000, total: 2450000 },
      { id: 'DL-2', document_id: 'DOC-QT-0112-V2', item_id: 'SRV-CATER-01', description: 'باقة الضيافة الملكية وتنسيق الكوشة', qty: 1, base_price: 350000, unit_price: 350000, total: 350000 },
      { id: 'DL-3', document_id: 'DOC-CT-0088', item_id: 'HL-TAZ-001', description: 'قاعة اللؤلؤة – تعز الحوبان (مسائي)', qty: 1, base_price: 14500, unit_price: 14500, total: 14500 },
      { id: 'DL-4', document_id: 'DOC-CT-0088', item_id: 'SRV-VIP-TAZ', description: 'تجهيز كوشة وورود طبيعية وإضاءة خاصة', qty: 1, base_price: 2300, unit_price: 2300, total: 2300 }
    ];

    var tables = [
      ['customers', seedCustomers],
      ['bookings', seedBookings],
      ['calendar_blocks', seedBlocks],
      ['approvals', seedApprovals],
      ['notifications', seedNotifs],
      ['complaints', seedComplaints],
      ['documents', seedDocs],
      ['document_lines', seedLines]
    ];

    var nextDb = Object.assign({}, db);
    tables.forEach(function (pair) {
      var res = mergeById(db[pair[0]], pair[1]);
      if (res.added) {
        nextDb[pair[0]] = res.rows;
        touched = true;
      }
    });
    if (touched) API.db.replaceAll(nextDb);
  }

  /* --------------------------------------------------------------------------
   * 5. LIVE QUICK-BOOKING WIZARD (SHARED BY TOPBAR, CALENDAR, CUSTOMERS, LIST)
   * -------------------------------------------------------------------------- */
  function openQuickBookingModal(prefill) {
    var pf = prefill || {};
    var st = API.getState();
    var branches = getBranches();
    var initBranch = pf.unit_id || (st.branchId && st.branchId !== 'ALL' ? st.branchId : branches[0].id);
    var halls = getCatalogItems({ branchId: initBranch, activeOnly: true }).filter(function (x) {
      return x.item_kind === 'HALL' || x.item_kind === 'HALL_SECTION';
    });
    if (!halls.length) halls = getCatalogItems({ activeOnly: true }).filter(function (x) { return x.item_kind === 'HALL' || x.item_kind === 'HALL_SECTION'; });
    var initItem = pf.item_id || (halls[0] ? halls[0].id : '');
    var initDate = pf.date || addDaysIso(1, 17, 0).slice(0, 10);
    var initShift = pf.shift_id || 'EVENING';
    var customers = getCustomers();
    var initCust = pf.customer_id || (customers[0] ? customers[0].id : '');
    var initState = pf.state || 'ON_HOLD';

    var bodyHtml =
      '<div class="m3a-fgrid">' +
        '<div class="m3a-field"><label>الفرع</label>' +
          renderDropdownHtml('qb_branch', branches.map(function (b) { return { value: b.id, label: b.name }; }), initBranch) +
        '</div>' +
        '<div class="m3a-field"><label>القاعة / القسم</label><div id="m3aQbItemSlot"></div></div>' +
        '<div class="m3a-field"><label>تاريخ المناسبة</label><input type="date" class="m3a-input" id="m3aQbDate" value="' + esc(initDate) + '"></div>' +
        '<div class="m3a-field"><label>الفترة الزمنية (اليمن)</label>' +
          renderDropdownHtml('qb_shift', SHIFTS.map(function (s) { return { value: s.id, label: s.label + ' (' + s.badge + ')' }; }), initShift) +
        '</div>' +
        '<div class="m3a-field"><label>العميل</label>' +
          renderDropdownHtml('qb_customer', customers.map(function (c) { return { value: c.id, label: c.name, sub: c.phone_e164 + ' · ' + c.segment }; }), initCust) +
        '</div>' +
        '<div class="m3a-field"><label>عدد الضيوف المتوقع</label><input type="number" min="10" max="5000" class="m3a-input" id="m3aQbGuests" value="' + esc(pf.expected_guests || 250) + '"></div>' +
        '<div class="m3a-field is-full"><label>عنوان المناسبة</label><input type="text" class="m3a-input" id="m3aQbTitle" placeholder="مثال: حفل زفاف أو مؤتمر رسمي" value="' + esc(pf.event_title || '') + '"></div>' +
        '<div class="m3a-field"><label>حالة الحفظ الأولية</label>' +
          renderDropdownHtml('qb_state', [
            { value: 'UNDER_REVIEW', label: 'طلب قيد المراجعة (UNDER_REVIEW)' },
            { value: 'ON_HOLD', label: 'احتفاظ مؤقت 24 ساعة (ON_HOLD)' },
            { value: 'DRAFT', label: 'مسودة حجز (DRAFT)' }
          ], initState) +
        '</div>' +
        '<div class="m3a-field"><label>العربون المطلوب</label><input type="number" min="0" class="m3a-input" id="m3aQbDeposit" value="500000"></div>' +
      '</div>' +
      '<div id="m3aQbLiveBox" style="background:#f8f6ef;border:1px solid #e3decb;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;"></div>';

    var selBranch = initBranch, selItem = initItem, selShift = initShift, selCust = initCust, selState = initState;

    openSmartModal({
      title: 'إنشاء حجز جديد (محرك الإتاحة والتسعير الفوري)',
      subtitle: 'يتحقق تلقائياً من التعارض الهرمي ومهلة التجهيز والتنظيف وقواعد التسعير الموسمي 2C',
      size: 'lg',
      bodyHtml: bodyHtml,
      onMount: function (el) {
        var itemSlot = el.querySelector('#m3aQbItemSlot');
        var liveBox = el.querySelector('#m3aQbLiveBox');
        var dateInp = el.querySelector('#m3aQbDate');
        var depInp = el.querySelector('#m3aQbDeposit');

        function renderItemDd() {
          var list = getCatalogItems({ branchId: selBranch, activeOnly: true }).filter(function (x) {
            return x.item_kind === 'HALL' || x.item_kind === 'HALL_SECTION';
          });
          if (!list.length) list = getCatalogItems({ activeOnly: true }).filter(function (x) { return x.item_kind === 'HALL' || x.item_kind === 'HALL_SECTION'; });
          if (!list.some(function (x) { return x.id === selItem; })) selItem = list[0] ? list[0].id : '';
          itemSlot.innerHTML = renderDropdownHtml('qb_item', list.map(function (it) {
            return { value: it.id, label: it.name, sub: (it.item_code || it.id) + ' · سعة ' + (it.capacity || '-') };
          }), selItem);
          bindDropdowns(itemSlot, {
            qb_item: function (v) { selItem = v; updateLivePreview(); }
          });
        }

        function updateLivePreview() {
          var sm = getShiftMeta(selShift);
          var dVal = dateInp.value || initDate;
          var startDt = dVal + 'T' + sm.start;
          var endDt = dVal + 'T' + sm.end;
          var ov = checkOverlap({ itemId: selItem, startDt: startDt, endDt: endDt });
          var pr = resolveEffectivePrice(selItem, startDt);
          var itemObj = getCatalogItems().find(function (x) { return x.id === selItem; });
          if (pr.effective > 0 && !depInp.dataset.userEdited) {
            depInp.value = Math.round(pr.effective * 0.3);
          }
          var statusHtml = ov.ok
            ? '<span class="m3a-badge m3a-b-ok">✓ الموعد متاح بالكامل (بما فيها مهلة التجهيز ' + ov.setupMinutes + 'د والتنظيف ' + ov.cleanupMinutes + 'د)</span>'
            : '<span class="m3a-badge m3a-b-danger">⚠ تعارض 409: ' + esc(ov.conflicts[0].title) + ' (' + esc(ov.conflicts[0].code) + ')</span>';
          var priceHtml = '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
            '<div><span style="font-size:12px;color:#586863;">السعر الفعّال (محرك 2C): </span><strong style="font-size:16px;color:#0c2f27;">' + esc(formatMoney(pr.effective, pr.currency)) + '</strong>' +
            (pr.winner ? ' <span class="m3a-badge m3a-b-gold">قاعدة موسمية: ' + esc(pr.winner.name) + ' (أولوية ' + esc(pr.winner.priority) + ')</span>' : ' <span class="m3a-badge m3a-b-muted">السعر الأساسي</span>') +
            '</div>' +
            (itemObj && itemObj.capacity ? '<div style="font-size:12px;color:#586863;">السعة القصوى: <strong>' + esc(itemObj.capacity) + '</strong> ضيف</div>' : '') +
            '</div>';
          liveBox.innerHTML = statusHtml + priceHtml;
        }

        depInp.addEventListener('input', function () { depInp.dataset.userEdited = '1'; });
        dateInp.addEventListener('change', updateLivePreview);
        bindDropdowns(el, {
          qb_branch: function (v) { selBranch = v; renderItemDd(); updateLivePreview(); },
          qb_shift: function (v) { selShift = v; updateLivePreview(); },
          qb_customer: function (v) { selCust = v; },
          qb_state: function (v) { selState = v; }
        });
        renderItemDd();
        updateLivePreview();
      },
      actions: [
        { label: 'إلغاء', variant: 'ghost', onClick: function (ctx) { ctx.close(); } },
        {
          label: 'حفظ الحجز الآن',
          variant: 'primary',
          onClick: function (ctx) {
            var title = (ctx.el.querySelector('#m3aQbTitle').value || '').trim();
            var dVal = ctx.el.querySelector('#m3aQbDate').value;
            var guests = Number(ctx.el.querySelector('#m3aQbGuests').value || 0);
            var dep = Number(ctx.el.querySelector('#m3aQbDeposit').value || 0);
            if (!selItem) return ctx.setError('اختر القاعة أو القسم أولاً.');
            if (!dVal) return ctx.setError('حدد تاريخ المناسبة.');
            if (guests <= 0) return ctx.setError('أدخل عدد ضيوف صحيح أكبر من صفر.');
            var itemObj = getCatalogItems().find(function (x) { return x.id === selItem; });
            if (itemObj && itemObj.capacity && guests > Number(itemObj.capacity)) {
              return ctx.setError('عدد الضيوف (' + guests + ') يتجاوز سعة القاعة (' + itemObj.capacity + ').');
            }
            var sm = getShiftMeta(selShift);
            var startDt = dVal + 'T' + sm.start;
            var endDt = dVal + 'T' + sm.end;
            if (selState === 'ON_HOLD') {
              var ov = checkOverlap({ itemId: selItem, startDt: startDt, endDt: endDt });
              if (!ov.ok) return ctx.setError(ov.error + ' (' + ov.conflicts[0].code + ')');
            }
            var cust = getCustomers().find(function (c) { return c.id === selCust; }) || { id: '', name: 'عميل مباشر', phone_e164: '' };
            var pr = resolveEffectivePrice(selItem, startDt);
            var list = (API.db.get('bookings') || []).slice();
            var num = 2605 + list.length;
            var newB = {
              id: uid('BKG'),
              booking_no: 'BK-' + selBranch.replace('BR-', '') + '-' + num,
              unit_id: selBranch,
              item_id: selItem,
              item_name: itemObj ? itemObj.name : selItem,
              customer_id: cust.id,
              customer_name: cust.name,
              customer_phone: cust.phone_e164 || '',
              event_title: title || ('مناسبة ' + cust.name),
              event_start_at: startDt,
              event_end_at: endDt,
              shift_id: selShift,
              expected_guests: guests,
              state: selState,
              hold_expires_at: selState === 'ON_HOLD' ? addHoursIso(24) : null,
              hold_renewals: 0,
              source_channel: 'DESK',
              base_price: pr.base,
              effective_price: pr.effective,
              total_amount: pr.effective,
              deposit_required: dep,
              deposit_paid: 0,
              currency_code: pr.currency,
              applied_rule_name: pr.winner ? pr.winner.name : '',
              row_version: 1,
              created_at: nowIso()
            };
            list.unshift(newB);
            API.db.set('bookings', list);
            logAudit('BOOKING_CREATED', newB.booking_no, 'إنشاء حجز جديد (' + newB.item_name + ' - ' + newB.state + ')');
            pushNotification({ category: 'BOOKING', title: 'تم إنشاء الحجز ' + newB.booking_no, body: newB.event_title + ' — ' + formatMoney(newB.total_amount, newB.currency_code), severity: 'ok', linkPageId: 'bookings-list', refId: newB.id, unitId: selBranch });
            API.toast('تم حفظ الحجز ' + newB.booking_no + ' بنجاح.');
            return true;
          }
        }
      ]
    });
  }

  /* Wire Topbar Bell & '+ حجز جديد' cleanly without stacking listeners */
  function syncTopbarBell() {
    var bell = document.getElementById('notifBtn');
    var menu = document.getElementById('notifMenu');
    if (!bell) return;
    var notifs = API.db.get('notifications') || [];
    var unread = notifs.filter(function (n) { return !n.read_at; });
    bell.style.position = 'relative';
    var badge = bell.querySelector('.m3a-bell-badge');
    if (unread.length > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'm3a-bell-badge';
        bell.appendChild(badge);
      }
      badge.textContent = unread.length > 9 ? '9+' : String(unread.length);
    } else if (badge) {
      badge.remove();
    }
    if (menu) {
      var top5 = notifs.slice(0, 5);
      menu.innerHTML =
        '<div style="padding:10px 12px;border-bottom:1px solid #ece8dc;display:flex;align-items:center;justify-content:space-between;">' +
          '<strong style="font-size:13px;color:#0c2f27;">الإشعارات (' + unread.length + ' غير مقروء)</strong>' +
          '<button type="button" class="m3a-btn m3a-btn-ghost" style="height:26px;padding:0 9px;font-size:11px;" data-m3a-open-notifs>عرض الكل</button>' +
        '</div>' +
        (top5.length ? top5.map(function (n) {
          return '<div style="padding:9px 12px;border-bottom:1px solid #f2efe6;cursor:pointer;background:' + (n.read_at ? '#fff' : '#f4fbf7') + ';" data-m3a-goto="' + esc(n.link_page_id || 'notifications') + '">' +
            '<div style="font-size:12px;font-weight:700;color:#0c2f27;">' + esc(n.title) + '</div>' +
            '<div style="font-size:11px;color:#60706a;margin-top:2px;">' + esc(n.body) + '</div>' +
          '</div>';
        }).join('') : '<div style="padding:16px;text-align:center;font-size:12px;color:#6c7a75;">لا توجد إشعارات حالياً</div>');
      var allBtn = menu.querySelector('[data-m3a-open-notifs]');
      if (allBtn) allBtn.addEventListener('click', function () {
        menu.classList.remove('is-open');
        API.setState({ workspaceId: 'daily-bookings', pageId: 'notifications' });
      });
      menu.querySelectorAll('[data-m3a-goto]').forEach(function (row) {
        row.addEventListener('click', function () {
          menu.classList.remove('is-open');
          API.setState({ workspaceId: 'daily-bookings', pageId: row.getAttribute('data-m3a-goto') });
        });
      });
    }
  }

  function wireTopbarBookingBtn() {
    var btn = document.getElementById('quickNewBookingBtn');
    if (!btn || btn.dataset.m3aWired) return;
    btn.dataset.m3aWired = '1';
    btn.addEventListener('click', function (e) {
      e.stopImmediatePropagation();
      openQuickBookingModal();
    }, true);
  }

  /* --------------------------------------------------------------------------
   * 6. SCREEN #01: EXECUTIVE DASHBOARD (dashboard)
   * -------------------------------------------------------------------------- */
  function renderDashboard(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    sweepExpiredHolds({ silent: true });
    syncTopbarBell();
    wireTopbarBookingBtn();

    ctx.actionsSlot.innerHTML =
      '<button type="button" class="m3a-btn m3a-btn-ghost" id="m3aDashCalBtn">تقويم الإتاحة</button>' +
      '<button type="button" class="m3a-btn m3a-btn-primary" id="m3aDashNewBtn">+ حجز جديد</button>';

    var st = API.getState();
    var br = st.branchId && st.branchId !== 'ALL' ? st.branchId : 'ALL';
    var bookings = (API.db.get('bookings') || []).filter(function (b) { return b && b.booking_no && b.event_title && (br === 'ALL' || b.unit_id === br); });
    var approvals = (API.db.get('approvals') || []).filter(function (a) { return br === 'ALL' || a.unit_id === br; });
    var complaints = (API.db.get('complaints') || []).filter(function (c) { return br === 'ALL' || c.unit_id === br; });

    // Strict multi-currency isolation (NEVER sum mixed currencies!)
    var curMap = {
      YER: { label: 'الريال اليمني', confirmed: 0, deposits: 0, count: 0 },
      SAR: { label: 'الريال السعودي', confirmed: 0, deposits: 0, count: 0 },
      USD: { label: 'الدولار الأمريكي', confirmed: 0, deposits: 0, count: 0 }
    };
    bookings.forEach(function (b) {
      if (b.state === 'CANCELLED' || b.state === 'UNAVAILABLE') return;
      var c = curMap[b.currency_code] ? b.currency_code : 'YER';
      curMap[c].confirmed += Number(b.total_amount || 0);
      curMap[c].deposits += Number(b.deposit_paid || 0);
      curMap[c].count += 1;
    });

    var confirmedCnt = bookings.filter(function (b) { return b.state === 'CONFIRMED' || b.state === 'IN_PROGRESS'; }).length;
    var holdCnt = bookings.filter(function (b) { return b.state === 'ON_HOLD'; }).length;
    var pendingAppr = approvals.filter(function (a) { return a.state === 'PENDING'; });
    var openComp = complaints.filter(function (c) { return c.state !== 'RESOLVED' && c.state !== 'CLOSED'; });

    var upcoming = bookings
      .filter(function (b) { return b.state !== 'CANCELLED' && b.state !== 'CLOSED'; })
      .sort(function (a, b) { return String(a.event_start_at || '').localeCompare(String(b.event_start_at || '')); })
      .slice(0, 6);

    ctx.mount.innerHTML =
      '<div class="m3a-wrap">' +
        '<div class="m3a-cur-grid">' +
          ['YER', 'SAR', 'USD'].map(function (code) {
            var info = curMap[code];
            return '<div class="m3a-cur-card">' +
              '<div class="m3a-cur-head"><span>' + esc(info.label) + ' (عزل عملة مستقل)</span><span>' + code + '</span></div>' +
              '<div class="m3a-cur-amt">' + esc(formatMoney(info.confirmed, code)) + '</div>' +
              '<div class="m3a-cur-meta"><span>المحصل كعربون/دفعات: ' + esc(formatMoney(info.deposits, code)) + '</span><span>' + info.count + ' حجز نشط</span></div>' +
            '</div>';
          }).join('') +
        '</div>' +

        '<div class="m3a-kpi-grid">' +
          '<div class="m3a-kpi" style="--m3a-accent:#0e6245">' +
            '<div class="m3a-kpi-top"><span class="m3a-kpi-label">الحجوزات المؤكدة والنشطة</span><span class="m3a-badge m3a-b-ok">مؤكد</span></div>' +
            '<div class="m3a-kpi-val">' + confirmedCnt + '</div>' +
            '<div class="m3a-kpi-sub">من إجمالي ' + bookings.length + ' حجز في النطاق المحدد</div>' +
          '</div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#b9935b">' +
            '<div class="m3a-kpi-top"><span class="m3a-kpi-label">الاحتفاظات المؤقتة السارية</span><span class="m3a-badge m3a-b-gold">ON_HOLD</span></div>' +
            '<div class="m3a-kpi-val">' + holdCnt + '</div>' +
            '<div class="m3a-kpi-sub">تُحرر تلقائياً عند انتهاء المهلة (Build 46)</div>' +
          '</div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#184e8b">' +
            '<div class="m3a-kpi-top"><span class="m3a-kpi-label">موافقات بانتظار الاعتماد</span><span class="m3a-badge m3a-b-info">رقابة ثنائية</span></div>' +
            '<div class="m3a-kpi-val">' + pendingAppr.length + '</div>' +
            '<div class="m3a-kpi-sub">تخضع لقاعدة استقلال المراجع (maker ≠ reviewer)</div>' +
          '</div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#b42318">' +
            '<div class="m3a-kpi-top"><span class="m3a-kpi-label">الشكاوى المفتوحة (SLA)</span><span class="m3a-badge m3a-b-danger">متابعة</span></div>' +
            '<div class="m3a-kpi-val">' + openComp.length + '</div>' +
            '<div class="m3a-kpi-sub">مرتبطة مباشرة بسجل الحجوزات والتشغيل</div>' +
          '</div>' +
        '</div>' +

        '<div class="m3a-split">' +
          '<div class="m3a-card">' +
            '<div class="m3a-card-head">' +
              '<div class="m3a-card-title">جدول الفعاليات والحجوزات القادمة</div>' +
              '<button type="button" class="m3a-btn m3a-btn-ghost" id="m3aDashAllBkg">سجل الحجوزات الكامل</button>' +
            '</div>' +
            (upcoming.length ? upcoming.map(function (b) {
              var stMeta = BOOKING_STATES[b.state] || { label: b.state, cls: 'm3a-b-muted' };
              var sh = getShiftMeta(b.shift_id);
              var cd = b.state === 'ON_HOLD' ? getHoldCountdown(b.hold_expires_at) : null;
              return '<div class="m3a-sched-item">' +
                '<div>' +
                  '<div style="font-weight:800;color:#0c2f27;font-size:13.5px;">' + esc(b.event_title) + ' <span style="font-size:11.5px;color:#6c7a75;font-weight:600;">(' + esc(b.booking_no) + ')</span></div>' +
                  '<div style="font-size:12px;color:#52615c;margin-top:3px;">' + esc(b.item_name) + ' · ' + esc((b.event_start_at || '').slice(0, 10)) + ' · ' + esc(sh.label) + ' · ' + esc(b.customer_name) + '</div>' +
                '</div>' +
                '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;">' +
                  '<span class="m3a-badge ' + stMeta.cls + '">' + esc(stMeta.label) + '</span>' +
                  (cd ? '<span class="m3a-badge ' + (cd.urgent ? 'm3a-b-danger' : 'm3a-b-warn') + '">' + esc(cd.label) + '</span>' : '<span style="font-size:12px;font-weight:700;color:#153d34;">' + esc(formatMoney(b.total_amount, b.currency_code)) + '</span>') +
                '</div>' +
              '</div>';
            }).join('') : '<div class="m3a-empty">لا توجد حجوزات قادمة في هذا الفرع.</div>') +
          '</div>' +

          '<div class="m3a-card">' +
            '<div class="m3a-card-head">' +
              '<div class="m3a-card-title">طابور الموافقات العاجلة</div>' +
              '<button type="button" class="m3a-btn m3a-btn-ghost" id="m3aDashApprBtn">فتح المركز</button>' +
            '</div>' +
            (pendingAppr.length ? pendingAppr.map(function (a) {
              var isSelf = a.separate_maker && a.maker_role === st.roleId;
              return '<div class="m3a-sched-item" style="flex-direction:column;align-items:stretch;gap:6px;">' +
                '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">' +
                  '<strong style="font-size:13px;color:#0c2f27;">' + esc(a.title) + '</strong>' +
                  '<span class="m3a-badge m3a-b-gold">' + esc(formatMoney(a.amount, a.currency_code)) + '</span>' +
                '</div>' +
                '<div style="font-size:11.5px;color:#586863;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
                  '<span>المنشئ: ' + esc(a.maker_name) + '</span>' +
                  (isSelf ? '<span class="m3a-4eyes-lock">🔒 محظور الاعتماد الذاتي (403)</span>' : '<span class="m3a-badge m3a-b-ok">جاهز لقرارك</span>') +
                '</div>' +
              '</div>';
            }).join('') : '<div class="m3a-empty">لا توجد طلبات اعتماد معلّقة حالياً.</div>') +
          '</div>' +
        '</div>' +
      '</div>';

    var b1 = ctx.actionsSlot.querySelector('#m3aDashNewBtn');
    if (b1) b1.addEventListener('click', function () { openQuickBookingModal(); });
    var b2 = ctx.actionsSlot.querySelector('#m3aDashCalBtn');
    if (b2) b2.addEventListener('click', function () { API.setState({ workspaceId: 'daily-bookings', pageId: 'calendar' }); });
    var b3 = ctx.mount.querySelector('#m3aDashAllBkg');
    if (b3) b3.addEventListener('click', function () { API.setState({ workspaceId: 'daily-bookings', pageId: 'bookings-list' }); });
    var b4 = ctx.mount.querySelector('#m3aDashApprBtn');
    if (b4) b4.addEventListener('click', function () { API.setState({ workspaceId: 'daily-bookings', pageId: 'approvals' }); });
  }

  /* --------------------------------------------------------------------------
   * 7. SCREEN #02: APPROVALS CENTER (approvals) — FOUR-EYES MAKER !== REVIEWER
   * -------------------------------------------------------------------------- */
  var apprFilter = 'ALL';
  var apprSearch = '';

  function renderApprovals(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    syncTopbarBell();
    ctx.actionsSlot.innerHTML = '<button type="button" class="m3a-btn m3a-btn-primary" id="m3aNewApprBtn">+ طلب اعتماد يدوي</button>';

    var st = API.getState();
    var br = st.branchId && st.branchId !== 'ALL' ? st.branchId : 'ALL';
    var all = (API.db.get('approvals') || []).filter(function (a) { return br === 'ALL' || a.unit_id === br; });

    var counts = { ALL: all.length, PENDING: 0, APPROVED: 0, RETURNED: 0, REJECTED: 0 };
    all.forEach(function (a) { if (counts[a.state] != null) counts[a.state]++; });

    var q = normalizeArabic(apprSearch);
    var rows = all.filter(function (a) {
      if (apprFilter !== 'ALL' && a.state !== apprFilter) return false;
      if (q && normalizeArabic([a.id, a.title, a.entity_ref, a.maker_name].join(' ')).indexOf(q) === -1) return false;
      return true;
    });

    var stateLabels = {
      PENDING: { t: 'بانتظار الاعتماد', c: 'm3a-b-warn' },
      APPROVED: { t: 'معتمد', c: 'm3a-b-ok' },
      RETURNED: { t: 'مُعاد للمراجعة', c: 'm3a-b-info' },
      REJECTED: { t: 'مرفوض', c: 'm3a-b-danger' }
    };

    ctx.mount.innerHTML =
      '<div class="m3a-wrap">' +
        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-chips">' +
              [['ALL', 'الكل'], ['PENDING', 'بانتظار الاعتماد'], ['APPROVED', 'معتمد'], ['RETURNED', 'مُعاد'], ['REJECTED', 'مرفوض']].map(function (p) {
                return '<button type="button" class="m3a-chip' + (apprFilter === p[0] ? ' is-active' : '') + '" data-af="' + p[0] + '">' + p[1] + '<span class="m3a-chip-cnt">' + counts[p[0]] + '</span></button>';
              }).join('') +
            '</div>' +
            '<div class="m3a-search" style="max-width:280px;"><input type="text" id="m3aApprQ" placeholder="بحث برقم الطلب أو المرجع..." value="' + esc(apprSearch) + '"></div>' +
          '</div>' +
          '<table class="m3a-table">' +
            '<thead><tr><th style="width:12%">المرجع</th><th style="width:30%">الطلب والنوع</th><th style="width:16%">المبلغ (عملة مستقلة)</th><th style="width:18%">المنشئ والرقابة</th><th style="width:14%">الحالة</th><th style="width:10%">إجراء</th></tr></thead>' +
            '<tbody>' +
            (rows.length ? rows.map(function (a) {
              var sm = stateLabels[a.state] || { t: a.state, c: 'm3a-b-muted' };
              var isSelf = a.separate_maker && a.maker_role === st.roleId;
              return '<tr>' +
                '<td><strong>' + esc(a.id) + '</strong><div style="font-size:11px;color:#6c7a75;">' + esc(a.entity_ref) + '</div></td>' +
                '<td><div style="font-weight:700;color:#0c2f27;">' + esc(a.title) + '</div><div style="font-size:11.5px;color:#6c7a75;">' + esc(a.decision_kind) + ' · خطوة ' + esc(a.step_no) + '/' + esc(a.total_steps) + '</div></td>' +
                '<td><strong>' + esc(formatMoney(a.amount, a.currency_code)) + '</strong></td>' +
                '<td><div>' + esc(a.maker_name) + '</div>' + (isSelf && a.state === 'PENDING' ? '<div class="m3a-4eyes-lock" style="margin-top:4px;">🔒 منع الاعتماد الذاتي</div>' : '') + '</td>' +
                '<td><span class="m3a-badge ' + sm.c + '">' + esc(sm.t) + '</span>' + (a.decision_reason ? '<div style="font-size:11px;color:#6c7a75;margin-top:3px;">' + esc(a.decision_reason) + '</div>' : '') + '</td>' +
                '<td><button type="button" class="m3a-kebab-btn" data-appr-kebab="' + esc(a.id) + '">⋮</button></td>' +
              '</tr>';
            }).join('') : '<tr><td colspan="6" class="m3a-empty">لا توجد طلبات مطابقة للتصفية الحالية.</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    ctx.mount.querySelectorAll('[data-af]').forEach(function (b) {
      b.addEventListener('click', function () { apprFilter = b.getAttribute('data-af'); renderApprovals(ctx); });
    });
    var qInp = ctx.mount.querySelector('#m3aApprQ');
    if (qInp) qInp.addEventListener('input', function () { apprSearch = qInp.value; renderApprovals(ctx); });

    ctx.mount.querySelectorAll('[data-appr-kebab]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var id = btn.getAttribute('data-appr-kebab');
        var item = (API.db.get('approvals') || []).find(function (x) { return x.id === id; });
        if (!item) return;
        var isSelf = item.separate_maker && item.maker_role === st.roleId;
        var canDecide = item.state === 'PENDING' && API.can('approve');
        openKebab(btn, [
          {
            label: isSelf ? '🔒 اعتماد (محظور: أنت المنشئ 403)' : '✓ فتح نافذة القرار (اعتماد / إرجاع / رفض)',
            disabled: !canDecide || isSelf,
            onClick: function () { openApprovalDecisionModal(item); }
          },
          {
            label: 'عرض التفاصيل وسجل الخطوات',
            onClick: function () {
              openSmartModal({
                title: 'تفاصيل طلب الاعتماد ' + item.id,
                subtitle: item.entity_ref + ' · ' + item.decision_kind,
                trackDirty: false,
                bodyHtml: '<div style="font-size:13px;line-height:1.8;">' +
                  '<div><strong>العنوان:</strong> ' + esc(item.title) + '</div>' +
                  '<div><strong>المبلغ:</strong> ' + esc(formatMoney(item.amount, item.currency_code)) + '</div>' +
                  '<div><strong>المنشئ:</strong> ' + esc(item.maker_name) + ' (' + esc(item.maker_role) + ')</div>' +
                  '<div><strong>الملاحظات:</strong> ' + esc(item.note || '-') + '</div>' +
                  (item.decision_reason ? '<div><strong>سبب القرار السابق:</strong> ' + esc(item.decision_reason) + '</div>' : '') +
                  '<div><strong>نسخة السجل (row_version):</strong> v' + esc(item.row_version || 1) + '</div>' +
                  '</div>',
                actions: [{ label: 'إغلاق', variant: 'primary', onClick: function (c) { c.close(); } }]
              });
            }
          }
        ]);
      });
    });

    var newBtn = ctx.actionsSlot.querySelector('#m3aNewApprBtn');
    if (newBtn) newBtn.addEventListener('click', function () {
      var selKind = 'BOOKING_DECISION', selCur = 'YER';
      openSmartModal({
        title: 'إنشاء طلب اعتماد جديد',
        subtitle: 'يخضع تلقائياً لقاعدة الرقابة الثنائية (maker ≠ reviewer)',
        bodyHtml:
          '<div class="m3a-fgrid">' +
            '<div class="m3a-field is-full"><label>عنوان الطلب</label><input type="text" class="m3a-input" id="m3aApTitle" placeholder="مثال: استثناء مهلة دفع أو خصم خاص"></div>' +
            '<div class="m3a-field"><label>نوع القرار</label>' + renderDropdownHtml('ap_kind', [
              { value: 'BOOKING_DECISION', label: 'قرار حجز (BOOKING_DECISION)' },
              { value: 'QUOTE_ACCEPT', label: 'اعتماد عرض سعر (QUOTE_ACCEPT)' },
              { value: 'FINANCIAL_APPROVAL', label: 'اعتماد مالي (FINANCIAL_APPROVAL)' },
              { value: 'CHECK_EXCEPTION', label: 'استثناء فحص جاهزية (CHECK_EXCEPTION)' }
            ], selKind) + '</div>' +
            '<div class="m3a-field"><label>المرجع (رقم حجز/وثيقة)</label><input type="text" class="m3a-input" id="m3aApRef" placeholder="BK-SAN-2601"></div>' +
            '<div class="m3a-field"><label>المبلغ</label><input type="number" min="0" class="m3a-input" id="m3aApAmt" value="100000"></div>' +
            '<div class="m3a-field"><label>العملة</label>' + renderDropdownHtml('ap_cur', [
              { value: 'YER', label: 'ريال يمني (YER)' },
              { value: 'SAR', label: 'ريال سعودي (SAR)' },
              { value: 'USD', label: 'دولار أمريكي (USD)' }
            ], selCur) + '</div>' +
            '<div class="m3a-field is-full"><label>مبرر الطلب</label><textarea class="m3a-textarea" id="m3aApNote"></textarea></div>' +
          '</div>',
        onMount: function (el) {
          bindDropdowns(el, { ap_kind: function (v) { selKind = v; }, ap_cur: function (v) { selCur = v; } });
        },
        actions: [
          { label: 'إلغاء', variant: 'ghost', onClick: function (c) { c.close(); } },
          {
            label: 'إرسال للاعتماد',
            variant: 'primary',
            onClick: function (c) {
              var title = (c.el.querySelector('#m3aApTitle').value || '').trim();
              if (!title) return c.setError('أدخل عنوان طلب الاعتماد.');
              var list = (API.db.get('approvals') || []).slice();
              var rec = {
                id: 'AP-' + (305 + list.length),
                unit_id: br === 'ALL' ? 'BR-SAN' : br,
                decision_kind: selKind,
                entity_ref: (c.el.querySelector('#m3aApRef').value || 'MANUAL').trim(),
                title: title,
                amount: Number(c.el.querySelector('#m3aApAmt').value || 0),
                currency_code: selCur,
                maker_role: st.roleId || 'OWNER',
                maker_name: 'المستخدم الحالي (' + (st.roleId || 'OWNER') + ')',
                reviewer_role: 'FINANCE',
                step_no: 1,
                total_steps: 1,
                separate_maker: true,
                state: 'PENDING',
                note: (c.el.querySelector('#m3aApNote').value || '').trim(),
                row_version: 1,
                created_at: nowIso()
              };
              list.unshift(rec);
              API.db.set('approvals', list);
              logAudit('APPROVAL_SUBMITTED', rec.id, 'إرسال طلب اعتماد جديد: ' + rec.title);
              API.toast('تم إرسال طلب الاعتماد ' + rec.id + ' (وسيتطلب مراجعاً مستقلاً).');
              return true;
            }
          }
        ]
      });
    });
  }

  function openApprovalDecisionModal(item) {
    var st = API.getState();
    if (item.separate_maker && item.maker_role === st.roleId) {
      API.toast('خطأ 403: يلزم مراجع مستقل عن المسؤول عن الطلب.');
      return;
    }
    var decision = 'APPROVED';
    openSmartModal({
      title: 'إصدار قرار اعتماد — ' + item.id,
      subtitle: item.title + ' (' + formatMoney(item.amount, item.currency_code) + ')',
      bodyHtml:
        '<div class="m3a-field"><label>القرار</label>' +
          renderDropdownHtml('dec_val', [
            { value: 'APPROVED', label: '✓ اعتماد نهائي (APPROVED)' },
            { value: 'RETURNED', label: '↩ إرجاع لاستكمال الملاحظات (RETURNED)' },
            { value: 'REJECTED', label: '✕ رفض الطلب (REJECTED)' }
          ], decision) +
        '</div>' +
        '<div class="m3a-field"><label>ملاحظة / سبب القرار (إلزامي للإرجاع والرفض)</label><textarea class="m3a-textarea" id="m3aDecReason" placeholder="اكتب سبب القرار لتوثيقه في سجل التدقيق..."></textarea></div>',
      onMount: function (el) {
        bindDropdowns(el, { dec_val: function (v) { decision = v; } });
      },
      actions: [
        { label: 'تراجع', variant: 'ghost', onClick: function (c) { c.close(); } },
        {
          label: 'تثبيت القرار',
          variant: 'primary',
          onClick: function (c) {
            var reason = (c.el.querySelector('#m3aDecReason').value || '').trim();
            if ((decision === 'RETURNED' || decision === 'REJECTED') && !reason) {
              return c.setError('يجب كتابة سبب واضح عند الإرجاع أو الرفض.');
            }
            var list = (API.db.get('approvals') || []).slice();
            var idx = list.findIndex(function (x) { return x.id === item.id; });
            if (idx === -1) return c.setError('تعذر العثور على الطلب.');
            if (Number(list[idx].row_version || 1) !== Number(item.row_version || 1)) {
              return c.setError('تعارض 409: تغيّرت نسخة السجل. حدّث الصفحة ثم أعد المحاولة.');
            }
            list[idx] = Object.assign({}, list[idx], {
              state: decision,
              decision_reason: reason || 'تم الاعتماد وفق السياسة',
              decided_by_role: st.roleId,
              decided_at: nowIso(),
              row_version: Number(list[idx].row_version || 1) + 1
            });
            API.db.set('approvals', list);
            logAudit('APPROVAL_' + decision, item.id, 'قرار اعتماد (' + decision + ') على ' + item.entity_ref);
            pushNotification({ category: 'APPROVAL', title: 'تم تحديث قرار الاعتماد ' + item.id, body: item.title + ' → ' + decision, severity: decision === 'APPROVED' ? 'ok' : 'warn', linkPageId: 'approvals', refId: item.id, unitId: item.unit_id });
            API.toast('تم تثبيت القرار على ' + item.id + ' بنجاح.');
            return true;
          }
        }
      ]
    });
  }

  /* --------------------------------------------------------------------------
   * 8. SCREEN #03: PERSONAL NOTIFICATIONS INBOX (notifications)
   * -------------------------------------------------------------------------- */
  var notifFilter = 'ALL';

  function renderNotifications(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    syncTopbarBell();
    var all = API.db.get('notifications') || [];
    var unreadCnt = all.filter(function (n) { return !n.read_at; }).length;

    ctx.actionsSlot.innerHTML =
      '<button type="button" class="m3a-btn m3a-btn-ghost" id="m3aMarkAllRead"' + (unreadCnt ? '' : ' disabled') + '>تحديد الكل كمقروء (' + unreadCnt + ')</button>';

    var rows = all.filter(function (n) {
      if (notifFilter === 'UNREAD') return !n.read_at;
      if (notifFilter !== 'ALL') return n.category === notifFilter;
      return true;
    });

    ctx.mount.innerHTML =
      '<div class="m3a-wrap">' +
        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-chips">' +
              [['ALL', 'الكل'], ['UNREAD', 'غير مقروء'], ['BOOKING', 'حجوزات'], ['HOLD', 'احتفاظات'], ['APPROVAL', 'موافقات'], ['CONTRACT', 'عقود'], ['COMPLAINT', 'شكاوى']].map(function (p) {
                var cnt = p[0] === 'ALL' ? all.length : p[0] === 'UNREAD' ? unreadCnt : all.filter(function (x) { return x.category === p[0]; }).length;
                return '<button type="button" class="m3a-chip' + (notifFilter === p[0] ? ' is-active' : '') + '" data-nf="' + p[0] + '">' + p[1] + '<span class="m3a-chip-cnt">' + cnt + '</span></button>';
              }).join('') +
            '</div>' +
          '</div>' +
          (rows.length ? rows.map(function (n) {
            var sevCls = n.severity === 'danger' ? 'm3a-b-danger' : n.severity === 'warn' ? 'm3a-b-warn' : n.severity === 'ok' ? 'm3a-b-ok' : 'm3a-b-info';
            return '<div class="m3a-notif-row' + (n.read_at ? '' : ' is-unread') + '">' +
              '<div style="display:flex;gap:10px;align-items:flex-start;">' +
                (n.read_at ? '<span style="width:9px;"></span>' : '<span class="m3a-notif-dot"></span>') +
                '<div>' +
                  '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
                    '<strong style="font-size:13.5px;color:#0c2f27;">' + esc(n.title) + '</strong>' +
                    '<span class="m3a-badge ' + sevCls + '">' + esc(n.category) + '</span>' +
                  '</div>' +
                  '<div style="font-size:12.5px;color:#4f605b;margin-top:4px;">' + esc(n.body) + '</div>' +
                  '<div style="font-size:11px;color:#7a8883;margin-top:4px;">' + esc(getBranchName(n.unit_id)) + ' · ' + esc((n.created_at || '').slice(0, 16).replace('T', ' ')) + '</div>' +
                '</div>' +
              '</div>' +
              '<div style="display:flex;gap:6px;flex-shrink:0;">' +
                (n.link_page_id ? '<button type="button" class="m3a-btn m3a-btn-ghost" data-ngoto="' + esc(n.link_page_id) + '" data-nid="' + esc(n.id) + '">فتح</button>' : '') +
                (!n.read_at ? '<button type="button" class="m3a-btn m3a-btn-primary" data-nread="' + esc(n.id) + '">تمت القراءة</button>' : '<span class="m3a-badge m3a-b-muted">مقروء</span>') +
              '</div>' +
            '</div>';
          }).join('') : '<div class="m3a-empty">لا توجد إشعارات ضمن هذا التصنيف.</div>') +
        '</div>' +
      '</div>';

    ctx.mount.querySelectorAll('[data-nf]').forEach(function (b) {
      b.addEventListener('click', function () { notifFilter = b.getAttribute('data-nf'); renderNotifications(ctx); });
    });

    function markOne(id) {
      var next = (API.db.get('notifications') || []).map(function (x) {
        return x.id === id ? Object.assign({}, x, { read_at: x.read_at || nowIso() }) : x;
      });
      API.db.set('notifications', next);
      syncTopbarBell();
    }

    ctx.mount.querySelectorAll('[data-nread]').forEach(function (b) {
      b.addEventListener('click', function () { markOne(b.getAttribute('data-nread')); });
    });
    ctx.mount.querySelectorAll('[data-ngoto]').forEach(function (b) {
      b.addEventListener('click', function () {
        markOne(b.getAttribute('data-nid'));
        API.setState({ workspaceId: 'daily-bookings', pageId: b.getAttribute('data-ngoto') });
      });
    });
    var markAllBtn = ctx.actionsSlot.querySelector('#m3aMarkAllRead');
    if (markAllBtn) markAllBtn.addEventListener('click', function () {
      var ts = nowIso();
      var next = (API.db.get('notifications') || []).map(function (x) { return x.read_at ? x : Object.assign({}, x, { read_at: ts }); });
      API.db.set('notifications', next);
      syncTopbarBell();
      API.toast('تم تحديد جميع الإشعارات كمقروءة.');
    });
  }

  /* --------------------------------------------------------------------------
   * 9. EXPORT SHARED PHASE 3 ENGINE (window.MRASIM_P3) & REGISTER SCREENS
   * -------------------------------------------------------------------------- */
  global.MRASIM_P3 = {
    version: '46.3.0',
    SHIFTS: SHIFTS,
    BOOKING_STATES: BOOKING_STATES,
    getShiftMeta: getShiftMeta,
    checkOverlap: checkOverlap,
    suggestAlternatives: suggestAlternatives,
    resolveEffectivePrice: resolveEffectivePrice,
    quotePriceBreakdown: quotePriceBreakdown,
    sweepExpiredHolds: sweepExpiredHolds,
    getHoldCountdown: getHoldCountdown,
    computeSealHash: computeSealHash,
    logAudit: logAudit,
    pushNotification: pushNotification,
    openQuickBookingModal: openQuickBookingModal,
    syncTopbarBell: syncTopbarBell,
    ui: {
      dropdownHtml: renderDropdownHtml,
      bindDropdowns: bindDropdowns,
      modal: openSmartModal,
      confirmDialog: openConfirmModal,
      kebab: openKebab,
      closeKebab: closeKebab
    },
    util: {
      esc: esc,
      uid: uid,
      nowIso: nowIso,
      toLocalDtStr: toLocalDtStr,
      parseLocalDt: parseLocalDt,
      addDaysIso: addDaysIso,
      addHoursIso: addHoursIso,
      normalizeArabic: normalizeArabic,
      formatMoney: formatMoney,
      getBranches: getBranches,
      getBranchName: getBranchName,
      getCatalogItems: getCatalogItems,
      getCustomers: getCustomers
    }
  };

  ensureStyles();
  hydrateMod3Data();
  sweepExpiredHolds({ silent: true });
  setTimeout(function () { syncTopbarBell(); wireTopbarBookingBtn(); }, 50);

  API.registerScreen('dashboard', renderDashboard);
  API.registerScreen('approvals', renderApprovals);
  API.registerScreen('notifications', renderNotifications);
})(window);
