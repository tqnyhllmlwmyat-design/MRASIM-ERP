/*
 * MRASIM ERP — Phase 4 Module 04F: Event Closure & Certificate Issuance
 * Screen ID: event-closure | CSS Prefix: m4f- | Style ID: #mrasim-mod-04f-style
 * Build 46 + V46.3 Rules | Zero native selects | Zero browser dialogs | Strict YER/SAR/USD isolation
 */
(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P4 = global.MRASIM_P4;
  if (!API || !P4) return;

  const STYLE_ID = 'mrasim-mod-04f-style';
  const SCREEN_ID = 'event-closure';

  const TAB_DEFS = [
    { id: 'IN_PROGRESS', label: 'قيد التشغيل (IN_PROGRESS)' },
    { id: 'CONFIRMED', label: 'مؤكدة (CONFIRMED)' },
    { id: 'CLOSED', label: 'مغلقة (CLOSED)' }
  ];

  const state = {
    activeTab: 'IN_PROGRESS',
    selectedBookingId: null,
    searchQuery: '',
    closureNotes: '',
    banner: null // { kind: 'ok'|'danger'|'warn', code: number|null, message: string, details: string[] }
  };

  /* =========================================================================
   * 1. SCOPED STYLES (m4f-* prefix only, zero unscoped state selectors)
   * ========================================================================= */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m4f-wrap { display: flex; flex-direction: column; gap: 14px; direction: rtl; }
      .m4f-kpi-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 10px; }
      .m4f-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 13px; padding: 12px 14px; display: flex; flex-direction: column; gap: 5px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m4f-kpi-lbl { font-size: 11.5px; font-weight: 700; color: var(--text-muted, #64748b); }
      .m4f-kpi-num { font-size: 22px; font-weight: 800; color: var(--text, #0f172a); font-variant-numeric: tabular-nums; line-height: 1.2; }
      .m4f-kpi.m4f-accent-ok { border-inline-start: 4px solid #16a34a; }
      .m4f-kpi.m4f-accent-warn { border-inline-start: 4px solid #d97706; }
      .m4f-kpi.m4f-accent-danger { border-inline-start: 4px solid #dc2626; }
      .m4f-kpi.m4f-accent-info { border-inline-start: 4px solid #1e3a8a; }
      .m4f-kpi-sub { font-size: 11px; color: var(--text-muted, #64748b); }

      .m4f-grid { display: grid; grid-template-columns: minmax(290px, 340px) minmax(0, 1fr); gap: 14px; align-items: start; }
      .m4f-panel { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; box-shadow: 0 1px 3px rgba(15,23,42,.04); display: flex; flex-direction: column; gap: 12px; }
      .m4f-panel-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--border, #f1f5f9); padding-bottom: 9px; }
      .m4f-panel-title { font-size: 14px; font-weight: 800; color: var(--text, #0f172a); margin: 0; }
      .m4f-panel-sub { font-size: 11.5px; color: var(--text-muted, #64748b); }

      .m4f-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
      .m4f-tab { flex: 1 1 auto; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 6px 9px; border-radius: 9px; font-size: 11.5px; font-weight: 700; border: 1px solid var(--border, #e2e8f0); background: var(--surface-alt, #f8fafc); color: var(--text-muted, #475569); cursor: pointer; font-family: inherit; transition: all .15s; white-space: nowrap; }
      .m4f-tab:hover { border-color: #94a3b8; color: var(--text, #0f172a); }
      .m4f-tab.is-active { background: var(--primary, #1e3a8a); color: #fff; border-color: var(--primary, #1e3a8a); }
      .m4f-tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; font-size: 10.5px; background: rgba(15,23,42,.08); font-variant-numeric: tabular-nums; }
      .m4f-tab.is-active .m4f-tab-count { background: rgba(255,255,255,.22); color: #fff; }

      .m4f-search { width: 100%; border: 1px solid var(--border, #cbd5e1); border-radius: 9px; padding: 7px 11px; font-size: 12.5px; font-family: inherit; background: var(--surface, #fff); color: var(--text, #0f172a); outline: none; box-sizing: border-box; }
      .m4f-search:focus { border-color: var(--primary, #1e3a8a); box-shadow: 0 0 0 3px rgba(30,58,138,.12); }

      .m4f-list { display: flex; flex-direction: column; gap: 8px; max-height: 68vh; overflow-y: auto; padding-inline-end: 2px; }
      .m4f-item { width: 100%; text-align: right; border: 1px solid var(--border, #e2e8f0); background: var(--surface-alt, #f8fafc); border-radius: 11px; padding: 10px 12px; cursor: pointer; font-family: inherit; display: flex; flex-direction: column; gap: 5px; transition: all .15s; color: var(--text, #0f172a); }
      .m4f-item:hover { border-color: #94a3b8; background: #f1f5f9; }
      .m4f-item.is-selected { border-color: var(--primary, #1e3a8a); background: #eff6ff; box-shadow: 0 0 0 2px rgba(30,58,138,.12); }
      .m4f-item-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m4f-item-no { font-size: 11.5px; font-weight: 800; color: var(--primary, #1e3a8a); direction: ltr; unicode-bidi: embed; }
      .m4f-item-title { font-size: 13px; font-weight: 700; color: var(--text, #0f172a); line-height: 1.4; }
      .m4f-item-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; font-size: 11px; color: var(--text-muted, #64748b); }

      .m4f-detail { display: flex; flex-direction: column; gap: 14px; }
      .m4f-hero { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .m4f-hero-title { font-size: 17px; font-weight: 800; color: var(--text, #0f172a); margin: 0 0 4px 0; }
      .m4f-hero-meta { display: flex; flex-wrap: wrap; gap: 10px; font-size: 12px; color: var(--text-muted, #475569); }
      .m4f-badges { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }

      .m4f-banner { padding: 10px 13px; border-radius: 10px; font-size: 12.5px; display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; border: 1px solid #fde68a; background: #fffbeb; color: #92400e; }
      .m4f-banner.is-ok { border-color: #bbf7d0; background: #f0fdf4; color: #166534; }
      .m4f-banner.is-danger { border-color: #fecaca; background: #fef2f2; color: #991b1b; }
      .m4f-banner-msg { font-weight: 700; line-height: 1.5; }
      .m4f-banner-sub { font-size: 11.5px; font-weight: 500; margin-top: 2px; opacity: .9; }

      .m4f-gates { display: flex; flex-direction: column; gap: 8px; }
      .m4f-gate { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 11px; border: 1px solid var(--border, #e2e8f0); background: var(--surface-alt, #f8fafc); }
      .m4f-gate.is-pass { border-color: #bbf7d0; background: #f0fdf4; }
      .m4f-gate.is-block { border-color: #fecaca; background: #fef2f2; }
      .m4f-gate.is-warn { border-color: #fde68a; background: #fffbeb; }
      .m4f-gate-main { display: flex; flex-direction: column; gap: 3px; flex: 1 1 260px; }
      .m4f-gate-title { font-size: 13px; font-weight: 800; color: var(--text, #0f172a); display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .m4f-gate-code { font-size: 11px; font-weight: 800; padding: 1px 7px; border-radius: 6px; background: rgba(15,23,42,.08); direction: ltr; unicode-bidi: embed; }
      .m4f-gate-detail { font-size: 12px; color: var(--text-muted, #475569); line-height: 1.5; }
      .m4f-gate-side { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }

      .m4f-progress-bar { height: 8px; border-radius: 999px; background: #e2e8f0; overflow: hidden; }
      .m4f-progress-fill { height: 100%; border-radius: 999px; background: #16a34a; transition: width .2s; }
      .m4f-progress-fill.is-warn { background: #d97706; }
      .m4f-progress-fill.is-danger { background: #dc2626; }

      .m4f-settle-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
      .m4f-curr-card { border: 1px solid var(--border, #cbd5e1); border-radius: 11px; padding: 11px 13px; background: var(--surface-alt, #f8fafc); display: flex; flex-direction: column; gap: 7px; }
      .m4f-curr-head { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px dashed #cbd5e1; padding-bottom: 5px; }
      .m4f-curr-code { font-size: 12.5px; font-weight: 800; color: var(--primary, #1e3a8a); direction: ltr; }
      .m4f-curr-row { display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: var(--text-muted, #475569); }
      .m4f-curr-row strong { color: var(--text, #0f172a); font-variant-numeric: tabular-nums; direction: ltr; unicode-bidi: embed; }
      .m4f-curr-row.m4f-net { border-top: 1px solid #cbd5e1; padding-top: 6px; margin-top: 2px; font-size: 13px; font-weight: 800; color: var(--text, #0f172a); }

      .m4f-handoff { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px dashed #94a3b8; background: #f8fafc; font-size: 12px; }
      .m4f-handoff.is-emitted { border-style: solid; border-color: #86efac; background: #f0fdf4; }
      .m4f-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; direction: ltr; unicode-bidi: embed; font-size: 11.5px; background: rgba(15,23,42,.06); padding: 2px 6px; border-radius: 5px; }

      .m4f-appr-list { display: flex; flex-direction: column; gap: 8px; }
      .m4f-appr-row { border: 1px solid var(--border, #e2e8f0); border-radius: 10px; padding: 10px 12px; background: #fff; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
      .m4f-appr-info { flex: 1 1 240px; display: flex; flex-direction: column; gap: 3px; font-size: 12px; }

      .m4f-cert { border: 2px solid #1e3a8a; border-radius: 14px; padding: 16px; background: linear-gradient(180deg, #f8fafc 0%, #ffffff 42%); display: flex; flex-direction: column; gap: 12px; }
      .m4f-cert-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; border-bottom: 2px solid #e2e8f0; padding-bottom: 10px; }
      .m4f-cert-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; font-size: 12px; }
      .m4f-cert-kv { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 9px; padding: 8px 10px; display: flex; flex-direction: column; gap: 2px; }
      .m4f-cert-k { font-size: 11px; color: #64748b; font-weight: 600; }
      .m4f-cert-v { font-size: 12.5px; color: #0f172a; font-weight: 800; }

      .m4f-close-bar { display: flex; flex-direction: column; gap: 10px; }
      .m4f-close-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
      .m4f-empty { text-align: center; padding: 28px 16px; color: var(--text-muted, #64748b); font-size: 13px; border: 1px dashed var(--border, #cbd5e1); border-radius: 12px; background: var(--surface-alt, #f8fafc); }
      .m4f-dmg-list { display: flex; flex-direction: column; gap: 5px; font-size: 12px; }
      .m4f-dmg-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 8px; border-radius: 7px; background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; }

      @media (max-width: 960px) {
        .m4f-grid { grid-template-columns: 1fr; }
        .m4f-list { max-height: 300px; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. DATA & DOMAIN HELPERS
   * ========================================================================= */
  function esc(v) { return P4.util.esc(v); }
  function round2(n) { return P4.util.round2(n); }
  function fmtMoney(amount, currency) { return P4.util.formatMoney(amount, currency); }

  function fmtDateAr(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    try {
      return d.toLocaleString('ar-YE', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return d.toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function getScopedBookings() {
    const branchId = (API.getState() || {}).branchId || 'ALL';
    return P4.util.getBookings().filter(b => {
      if (!b) return false;
      if (branchId && branchId !== 'ALL' && b.unit_id && b.unit_id !== branchId) return false;
      return true;
    });
  }

  function getClosureCertificate(bookingId) {
    const docs = API.db.get('documents') || [];
    return docs.find(d => d && d.doc_kind === 'CLOSURE_CERTIFICATE' && d.booking_id === bookingId) || null;
  }

  function getCustomerName(customerId) {
    if (!customerId) return 'عميل غير محدد';
    const list = API.db.get('customers') || [];
    const c = list.find(x => x && x.id === customerId);
    return c ? (c.name || c.full_name || c.display_name || customerId) : customerId;
  }

  function getHallName(b) {
    if (b.hall_name) return b.hall_name;
    if (b.asset_name) return b.asset_name;
    const assets = API.db.get('assets') || [];
    const a = assets.find(x => x && x.id === (b.asset_id || b.hall_id));
    return a ? (a.name || a.display_name || a.title || a.id) : (b.asset_id || 'القاعة الرئيسية');
  }

  function getBookingApprovals(bookingId) {
    const all = API.db.get('approvals') || [];
    return all.filter(a => a && a.decision_kind === 'CHECK_EXCEPTION' && (
      a.booking_id === bookingId || a.entity_ref === bookingId || a.target_id === bookingId
    ));
  }

  function computeSettlementByCurrency(b) {
    const bCurr = b.currency_code || b.currency || 'YER-OLD';
    const wos = (API.db.get('work_orders') || []).filter(w => w && w.booking_id === b.id);
    const handoverWoIds = new Set(wos.filter(w => w.work_kind === 'HANDOVER_CHECK' && w.state !== 'CANCELLED').map(w => w.id));
    const dmgLines = (API.db.get('work_order_lines') || []).filter(l =>
      l && handoverWoIds.has(l.work_order_id) && l.line_kind === 'DAMAGE'
    );

    const damageByCurrency = P4.util.groupByCurrency(
      dmgLines,
      l => Number(l.line_total != null ? l.line_total : (Number(l.quantity_ordered || 1) * Number(l.agreed_unit_cost || 0))),
      l => {
        const w = wos.find(x => x.id === l.work_order_id);
        return l.currency_code || (w && w.currency_code) || bCurr;
      }
    );

    const currencies = new Set([bCurr].concat(Object.keys(damageByCurrency)));
    const rows = [];
    currencies.forEach(curr => {
      const bookingTotal = curr === bCurr ? round2(Number(b.total_amount || 0)) : 0;
      const depositPaid = curr === bCurr ? round2(Number(b.deposit_paid || 0)) : 0;
      const estimatedDamages = round2(Number(damageByCurrency[curr] || 0));
      const netBalance = round2(bookingTotal - depositPaid + estimatedDamages);
      rows.push({
        currency: curr,
        bookingTotal,
        depositPaid,
        estimatedDamages,
        netBalance,
        isBookingCurrency: curr === bCurr
      });
    });

    // Stable order: booking currency first, then YER/SAR/USD
    const order = { 'YER-OLD': 1, 'YER-NEW': 2, SAR: 3, USD: 4 };
    rows.sort((a, bRow) => {
      if (a.isBookingCurrency && !bRow.isBookingCurrency) return -1;
      if (!a.isBookingCurrency && bRow.isBookingCurrency) return 1;
      return (order[a.currency] || 9) - (order[bRow.currency] || 9);
    });

    return { bookingCurrency: bCurr, rows, damageLines: dmgLines, damageByCurrency };
  }

  function getGateJumpConfig(gateId, booking) {
    if (gateId === 'G-01') return { label: 'فتح التسليم (#15)', screen: 'readiness-handover', filter: { bookingId: booking.id, mode: 'HANDOVER' } };
    if (gateId === 'G-02') return { label: 'أوامر الموردين (#14)', screen: 'work-orders', filter: { bookingId: booking.id, kind: 'SUPPLIER_ORDER' } };
    if (gateId === 'G-03') return { label: 'المهام الداخلية (#13)', screen: 'internal-tasks', filter: { bookingId: booking.id } };
    if (gateId === 'G-04') return { label: 'الاعتمادات (#02)', screen: 'approvals', filter: { bookingId: booking.id, state: 'PENDING' } };
    if (gateId === 'G-05') return { label: 'حل أمر عمل الشكوى', screen: 'work-orders', filter: { bookingId: booking.id, kind: 'COMPLAINT' } };
    return null;
  }

  function stateBadgeHtml(st) {
    if (st === 'CLOSED') return '<span class="m4a-badge is-ok">مغلقة (CLOSED)</span>';
    if (st === 'IN_PROGRESS') return '<span class="m4a-badge is-warn">قيد التشغيل (IN_PROGRESS)</span>';
    if (st === 'CONFIRMED') return '<span class="m4a-badge is-info">مؤكدة (CONFIRMED)</span>';
    return `<span class="m4a-badge is-muted">${esc(st || '—')}</span>`;
  }

  function apprBadgeHtml(st) {
    if (st === 'APPROVED') return '<span class="m4a-badge is-ok">معتمد</span>';
    if (st === 'REJECTED') return '<span class="m4a-badge is-danger">مرفوض</span>';
    if (st === 'RETURNED') return '<span class="m4a-badge is-warn">مُعاد للمراجعة</span>';
    return '<span class="m4a-badge is-purple">معلّق (PENDING)</span>';
  }

  /* =========================================================================
   * 3. FORMAL ARABIC A4 CLOSURE CERTIFICATE HTML
   * ========================================================================= */
  function buildCertificatePrintHtml(b, cert, settlement, gateReport) {
    const handoff = (cert && cert.phase5_handoff) || null;
    const snap = (cert && cert.gates_snapshot) || {};
    const gateRows = (gateReport && gateReport.gates || []).map(g => {
      const status = snap[g.id] || g.status;
      const color = status === 'PASS' ? '#166534' : '#991b1b';
      const bg = status === 'PASS' ? '#f0fdf4' : '#fef2f2';
      return `
        <tr>
          <td style="padding:8px 10px;border:1px solid #cbd5e1;font-weight:700;direction:ltr;text-align:center;">${esc(g.id)}</td>
          <td style="padding:8px 10px;border:1px solid #cbd5e1;">${esc(g.label)}</td>
          <td style="padding:8px 10px;border:1px solid #cbd5e1;text-align:center;font-weight:800;color:${color};background:${bg};">${esc(status)}</td>
        </tr>`;
    }).join('');

    const settleRows = settlement.rows.map(r => `
      <tr>
        <td style="padding:8px 10px;border:1px solid #cbd5e1;font-weight:800;direction:ltr;text-align:center;">${esc(r.currency)}</td>
        <td style="padding:8px 10px;border:1px solid #cbd5e1;direction:ltr;text-align:left;">${esc(fmtMoney(r.bookingTotal, r.currency))}</td>
        <td style="padding:8px 10px;border:1px solid #cbd5e1;direction:ltr;text-align:left;">${esc(fmtMoney(r.depositPaid, r.currency))}</td>
        <td style="padding:8px 10px;border:1px solid #cbd5e1;direction:ltr;text-align:left;">${esc(fmtMoney(r.estimatedDamages, r.currency))}</td>
        <td style="padding:8px 10px;border:1px solid #cbd5e1;direction:ltr;text-align:left;font-weight:800;">${esc(fmtMoney(r.netBalance, r.currency))}</td>
      </tr>`).join('');

    const issuedAt = cert ? fmtDateAr(cert.issued_at) : fmtDateAr(b.closed_at);
    const issuedBy = cert ? P4.util.getUserName(cert.issued_by) : P4.util.currentActor().userName;

    return `
      <div style="direction:rtl;font-family:'Tajawal','Cairo',Tahoma,Arial,sans-serif;color:#0f172a;max-width:210mm;margin:0 auto;padding:12px;">
        <div style="border:3px double #1e3a8a;border-radius:10px;padding:20px 24px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1e3a8a;padding-bottom:14px;margin-bottom:16px;">
            <div>
              <div style="font-size:12px;color:#475569;font-weight:700;">نظام مراسم لإدارة القاعات والمناسبات — MRASIM ERP</div>
              <h1 style="margin:6px 0 4px 0;font-size:22px;color:#1e3a8a;">شهادة إقفال مناسبة وتسوية تشغيلية</h1>
              <div style="font-size:12px;color:#64748b;">الفرع: ${esc(P4.util.getBranchName(b.unit_id))}</div>
            </div>
            <div style="text-align:left;direction:ltr;font-size:12px;line-height:1.8;">
              <div><strong>DOC ID:</strong> ${esc(cert ? cert.id : ('DOC-CLS-' + b.id))}</div>
              <div><strong>Cert No:</strong> ${esc(cert ? cert.doc_no : ('CC-' + b.booking_no))}</div>
              <div><strong>Status:</strong> ISSUED</div>
            </div>
          </div>

          <table style="width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:16px;">
            <tr>
              <td style="padding:7px 10px;background:#f8fafc;border:1px solid #cbd5e1;font-weight:700;width:20%;">رقم الحجز</td>
              <td style="padding:7px 10px;border:1px solid #cbd5e1;width:30%;direction:ltr;text-align:right;">${esc(b.booking_no)}</td>
              <td style="padding:7px 10px;background:#f8fafc;border:1px solid #cbd5e1;font-weight:700;width:20%;">عنوان المناسبة</td>
              <td style="padding:7px 10px;border:1px solid #cbd5e1;width:30%;">${esc(b.event_title)}</td>
            </tr>
            <tr>
              <td style="padding:7px 10px;background:#f8fafc;border:1px solid #cbd5e1;font-weight:700;">العميل</td>
              <td style="padding:7px 10px;border:1px solid #cbd5e1;">${esc(getCustomerName(b.customer_id))}</td>
              <td style="padding:7px 10px;background:#f8fafc;border:1px solid #cbd5e1;font-weight:700;">القاعة</td>
              <td style="padding:7px 10px;border:1px solid #cbd5e1;">${esc(getHallName(b))}</td>
            </tr>
            <tr>
              <td style="padding:7px 10px;background:#f8fafc;border:1px solid #cbd5e1;font-weight:700;">تاريخ الإصدار</td>
              <td style="padding:7px 10px;border:1px solid #cbd5e1;">${esc(issuedAt)}</td>
              <td style="padding:7px 10px;background:#f8fafc;border:1px solid #cbd5e1;font-weight:700;">أُصدرت بواسطة</td>
              <td style="padding:7px 10px;border:1px solid #cbd5e1;">${esc(issuedBy)}</td>
            </tr>
          </table>

          <h2 style="font-size:14px;color:#1e3a8a;margin:12px 0 6px 0;">أولاً: نتيجة بوابات التحقق الخمس قبل الإقفال (G-01..G-05)</h2>
          <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
            <thead>
              <tr style="background:#eff6ff;">
                <th style="padding:7px 10px;border:1px solid #cbd5e1;width:70px;">البوابة</th>
                <th style="padding:7px 10px;border:1px solid #cbd5e1;text-align:right;">وصف التحقق</th>
                <th style="padding:7px 10px;border:1px solid #cbd5e1;width:90px;">الحالة</th>
              </tr>
            </thead>
            <tbody>${gateRows}</tbody>
          </table>

          <h2 style="font-size:14px;color:#1e3a8a;margin:12px 0 6px 0;">ثانياً: ملخص التسوية المالية المعزولة بالعملة</h2>
          <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
            <thead>
              <tr style="background:#eff6ff;">
                <th style="padding:7px 10px;border:1px solid #cbd5e1;">العملة</th>
                <th style="padding:7px 10px;border:1px solid #cbd5e1;text-align:left;">إجمالي الحجز</th>
                <th style="padding:7px 10px;border:1px solid #cbd5e1;text-align:left;">المدفوع / التأمين</th>
                <th style="padding:7px 10px;border:1px solid #cbd5e1;text-align:left;">تقدير الأضرار</th>
                <th style="padding:7px 10px;border:1px solid #cbd5e1;text-align:left;">صافي الرصيد</th>
              </tr>
            </thead>
            <tbody>${settleRows}</tbody>
          </table>

          <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:10px 12px;font-size:12px;margin-bottom:16px;">
            <div style="font-weight:800;color:#166534;margin-bottom:3px;">ثالثاً: تسليم الاعتراف بالإيراد للمرحلة الخامسة (PREPAID_REVENUE → REVENUE)</div>
            <div>الحالة: <strong>${handoff ? 'EMITTED' : 'READY'}</strong>${handoff ? ` | مفتاح منع التكرار: <span style="font-family:monospace;direction:ltr;display:inline-block;">${esc(handoff.idempotency_key)}</span>` : ''}</div>
          </div>

          ${(cert && cert.notes) || b.closure_notes ? `
            <div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;font-size:12px;margin-bottom:18px;">
              <strong>ملاحظات الإقفال:</strong> ${esc((cert && cert.notes) || b.closure_notes)}
            </div>` : ''}

          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-top:26px;font-size:12px;text-align:center;">
            <div style="border-top:1px solid #64748b;padding-top:8px;">مشرف التشغيل<br><span style="color:#64748b;">التوقيع والختم</span></div>
            <div style="border-top:1px solid #64748b;padding-top:8px;">المراجع المستقل<br><span style="color:#64748b;">التوقيع والختم</span></div>
            <div style="border-top:1px solid #64748b;padding-top:8px;">الإدارة المالية<br><span style="color:#64748b;">التوقيع والختم</span></div>
          </div>
        </div>
      </div>`;
  }

  /* =========================================================================
   * 4. MODALS (EXCEPTION REQUEST & FOUR-EYES DECISION)
   * ========================================================================= */
  function openExceptionModal(booking, onDone) {
    P4.ui.modal({
      title: `طلب استثناء إقفال (CHECK_EXCEPTION) — ${booking.booking_no}`,
      size: 'sm',
      bodyHtml: `
        <div class="m4a-banner" style="margin-bottom:10px;">
          <span>يخضع استثناء الإقفال (<strong class="m4a-ltr">scope: CLOSE</strong>) لرقابة العيون الأربع (مراجع مستقل ≠ المنشئ)، ولا يُقبل القرار الجزئي (<strong class="m4a-ltr">PARTIAL 422</strong>).</span>
        </div>
        <div class="m4a-field">
          <label>مبررات طلب استثناء الإقفال *</label>
          <textarea class="m4a-textarea" id="m4fExcReason" placeholder="اذكر سبب طلب استثناء الإقفال والضمانات التشغيلية..."></textarea>
        </div>
      `,
      actions: [
        { label: 'إلغاء' },
        {
          label: 'إرسال طلب الاستثناء',
          primary: true,
          onClick: async ({ el, setError, close }) => {
            const reason = String((el.querySelector('#m4fExcReason') || {}).value || '').trim();
            if (!reason) {
              setError('يرجى إدخال مبرر واضح لطلب استثناء الإقفال.');
              return;
            }
            const res = await P4.ops.requestApproval(
              'CHECK_EXCEPTION',
              {
                entity_type: 'BOOKING',
                entity_id: booking.id,
                entity_ref: booking.id,
                booking_id: booking.id,
                unit_id: booking.unit_id
              },
              {
                scope: 'CLOSE',
                booking_id: booking.id,
                title: `استثناء إقفال المناسبة ${booking.booking_no} (${booking.event_title})`,
                currency_code: booking.currency_code || booking.currency || 'YER-OLD',
                note: reason
              }
            );
            if (!res.ok) {
              setError(`خطأ ${res.code}: ${res.error}`);
              return;
            }
            state.banner = {
              kind: 'ok',
              code: 200,
              message: `تم إرسال طلب استثناء الإقفال (${res.approval.id}) بنجاح.`,
              details: ['يتطلب مراجعاً مستقلاً (مُنشئ الطلب لا يمكنه اعتماده).']
            };
            if (typeof API.toast === 'function') API.toast(`تم تسجيل طلب الاستثناء ${res.approval.id}.`);
            close();
            if (typeof onDone === 'function') onDone();
          }
        }
      ]
    });
  }

  function openDecideExceptionModal(appr, onDone) {
    let chosenDecision = 'APPROVED';
    const modal = P4.ui.modal({
      title: `البت في طلب الاستثناء — ${appr.id}`,
      size: 'sm',
      bodyHtml: `
        <div style="font-size:12.5px;margin-bottom:10px;line-height:1.6;">
          <div><strong>العنوان:</strong> ${esc(appr.title)}</div>
          <div><strong>المُنشئ:</strong> ${esc(appr.maker_name || appr.maker_role)} (<span class="m4a-ltr">${esc(appr.maker_role)}</span>)</div>
          <div><strong>المبرر:</strong> ${esc(appr.note || '—')}</div>
        </div>
        <div class="m4a-field" style="margin-bottom:10px;">
          <label>قرار المراجع المستقل (يُرفض القرار الجزئي 422)</label>
          <div style="display:flex;flex-wrap:wrap;gap:6px;" id="m4fDecChoice">
            <button type="button" class="m4a-btn is-sm is-success" data-m4f-dec="APPROVED">اعتماد (APPROVED)</button>
            <button type="button" class="m4a-btn is-sm" data-m4f-dec="REJECTED">رفض (REJECTED)</button>
            <button type="button" class="m4a-btn is-sm" data-m4f-dec="RETURNED">إعادة (RETURNED)</button>
            <button type="button" class="m4a-btn is-sm" data-m4f-dec="PARTIAL">جزئي (يُرفض 422)</button>
          </div>
        </div>
        <div class="m4a-field">
          <label>ملاحظة المراجع (إلزامية عند الرفض أو الإعادة)</label>
          <textarea class="m4a-textarea" id="m4fDecNote" placeholder="سجّل ملاحظة المراجع..."></textarea>
        </div>
      `,
      actions: [
        { label: 'إغلاق' },
        {
          label: 'تثبيت القرار',
          primary: true,
          onClick: async ({ el, setError, close }) => {
            const note = String((el.querySelector('#m4fDecNote') || {}).value || '').trim();
            const res = await P4.ops.decideApproval(appr.id, chosenDecision, {
              note,
              expectedRowVersion: appr.row_version
            });
            if (!res.ok) {
              setError(`خطأ ${res.code}: ${res.error}`);
              return;
            }
            state.banner = {
              kind: 'ok',
              code: 200,
              message: `تم تثبيت قرار ${chosenDecision} على الطلب ${appr.id}.`,
              details: []
            };
            if (typeof API.toast === 'function') API.toast(`تم تحديث الطلب ${appr.id} (${chosenDecision}).`);
            close();
            if (typeof onDone === 'function') onDone();
          }
        }
      ]
    });

    const group = modal.el.querySelector('#m4fDecChoice');
    if (group) {
      group.querySelectorAll('[data-m4f-dec]').forEach(btn => {
        btn.addEventListener('click', async () => {
          chosenDecision = btn.getAttribute('data-m4f-dec');
          group.querySelectorAll('[data-m4f-dec]').forEach(x => {
            x.classList.remove('is-success', 'is-danger', 'is-warn', 'is-primary');
          });
          if (chosenDecision === 'APPROVED') btn.classList.add('is-success');
          else if (chosenDecision === 'REJECTED') btn.classList.add('is-danger');
          else if (chosenDecision === 'RETURNED') btn.classList.add('is-warn');
          else btn.classList.add('is-primary');
        });
      });
    }
  }

  /* =========================================================================
   * 5. MAIN RENDERER
   * ========================================================================= */
  function renderEventClosure(ctx) {
    injectStyles();

    // Handle cross-screen deep-link filter once
    const navFilter = P4.nav.consumeNavFilter(SCREEN_ID);
    if (navFilter && navFilter.bookingId) {
      const targetBooking = P4.util.getBooking(navFilter.bookingId);
      if (targetBooking) {
        state.selectedBookingId = targetBooking.id;
        if (TAB_DEFS.some(t => t.id === targetBooking.state)) {
          state.activeTab = targetBooking.state;
        }
        state.banner = null;
      }
    }

    const allBookings = getScopedBookings();
    const inProgress = allBookings.filter(b => b.state === 'IN_PROGRESS');
    const confirmed = allBookings.filter(b => b.state === 'CONFIRMED');
    const closed = allBookings.filter(b => b.state === 'CLOSED');

    let readyCount = 0;
    let blockedCount = 0;
    const gateCache = new Map();
    inProgress.forEach(b => {
      const gr = P4.ops.evaluateBookingGates(b.id, 'CLOSE');
      gateCache.set(b.id, gr);
      if (gr.canProceed) readyCount++;
      else blockedCount++;
    });

    const closedWithCert = closed.filter(b => !!getClosureCertificate(b.id));
    const recognizedRevMap = P4.util.groupByCurrency(
      closed,
      b => Number(b.total_amount || 0),
      b => b.currency_code || b.currency || 'YER-OLD'
    );

    const byTab = { IN_PROGRESS: inProgress, CONFIRMED: confirmed, CLOSED: closed };
    const normQ = P4.util.normalizeArabic(state.searchQuery);
    const filteredList = (byTab[state.activeTab] || []).filter(b => {
      if (!normQ) return true;
      const hay = P4.util.normalizeArabic([b.booking_no, b.id, b.event_title, getCustomerName(b.customer_id), getHallName(b)].join(' '));
      return hay.includes(normQ);
    });

    // Ensure a valid selection exists in the active tab
    let selectedBooking = allBookings.find(b => b.id === state.selectedBookingId) || null;
    if (!selectedBooking || selectedBooking.state !== state.activeTab) {
      selectedBooking = filteredList[0] || (byTab[state.activeTab] || [])[0] || null;
      state.selectedBookingId = selectedBooking ? selectedBooking.id : null;
    }

    // Header actions
    if (ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = `
        <button type="button" class="m4a-btn is-sm" id="m4fRefreshBtn">تحديث المؤشرات</button>
        <button type="button" class="m4a-btn is-sm is-primary" id="m4fJumpHandoverBtn">التسليم والاستلام (#15)</button>
      `;
    }

    const kpiHtml = `
      <div class="m4f-kpi-strip">
        <div class="m4f-kpi m4f-accent-info">
          <div class="m4f-kpi-lbl">قيد التشغيل بانتظار الإقفال</div>
          <div class="m4f-kpi-num">${inProgress.length}</div>
          <div class="m4f-kpi-sub">حالة IN_PROGRESS</div>
        </div>
        <div class="m4f-kpi m4f-accent-ok">
          <div class="m4f-kpi-lbl">جاهزة للإقفال (5/5 خضراء)</div>
          <div class="m4f-kpi-num">${readyCount}</div>
          <div class="m4f-kpi-sub">اجتازت جميع البوابات</div>
        </div>
        <div class="m4f-kpi m4f-accent-danger">
          <div class="m4f-kpi-lbl">معلّقة بعوائق تشغيلية</div>
          <div class="m4f-kpi-num">${blockedCount}</div>
          <div class="m4f-kpi-sub">تتطلب معالجة أو استثناء</div>
        </div>
        <div class="m4f-kpi m4f-accent-warn">
          <div class="m4f-kpi-lbl">مغلقة بشهادة إقفال صادرة</div>
          <div class="m4f-kpi-num">${closedWithCert.length}</div>
          <div class="m4f-kpi-sub">إجمالي المغلقة: ${closed.length}</div>
        </div>
        <div class="m4f-kpi">
          <div class="m4f-kpi-lbl">الإيراد المعترف به (معزول بالعملة)</div>
          <div style="margin-top:2px;">${P4.util.renderCurrencyChips(recognizedRevMap)}</div>
          <div class="m4f-kpi-sub">للمناسبات المغلقة فقط</div>
        </div>
      </div>
    `;

    const tabsHtml = TAB_DEFS.map(t => {
      const cnt = (byTab[t.id] || []).length;
      const active = state.activeTab === t.id ? ' is-active' : '';
      return `<button type="button" class="m4f-tab${active}" data-m4f-tab="${t.id}"><span>${esc(t.label)}</span><span class="m4f-tab-count">${cnt}</span></button>`;
    }).join('');

    const listItemsHtml = filteredList.length ? filteredList.map(b => {
      const isSel = selectedBooking && selectedBooking.id === b.id;
      const bCurr = b.currency_code || b.currency || 'YER-OLD';
      let badge = '';
      if (b.state === 'IN_PROGRESS') {
        const gr = gateCache.get(b.id) || P4.ops.evaluateBookingGates(b.id, 'CLOSE');
        const passCnt = gr.gates.filter(g => g.status === 'PASS').length;
        badge = gr.canProceed
          ? `<span class="m4a-badge is-ok">جاهز ${passCnt}/${gr.gates.length}</span>`
          : `<span class="m4a-badge is-danger">معوّق ${passCnt}/${gr.gates.length}</span>`;
      } else if (b.state === 'CLOSED') {
        const cert = getClosureCertificate(b.id);
        badge = cert ? '<span class="m4a-badge is-ok">شهادة صادرة</span>' : '<span class="m4a-badge is-muted">مغلقة</span>';
      } else {
        badge = '<span class="m4a-badge is-info">مؤكدة</span>';
      }
      return `
        <button type="button" class="m4f-item${isSel ? ' is-selected' : ''}" data-m4f-booking="${esc(b.id)}">
          <div class="m4f-item-top">
            <span class="m4f-item-no">${esc(b.booking_no)}</span>
            ${badge}
          </div>
          <div class="m4f-item-title">${esc(b.event_title)}</div>
          <div class="m4f-item-meta">
            <span>${esc(getCustomerName(b.customer_id))}</span>
            <span class="m4a-ltr" style="font-weight:700;">${esc(fmtMoney(b.total_amount || 0, bCurr))}</span>
          </div>
        </button>`;
    }).join('') : `<div class="m4f-empty">لا توجد مناسبات مطابقة ضمن هذا التبويب.</div>`;

    let detailHtml = '';
    if (!selectedBooking) {
      detailHtml = `<div class="m4f-panel"><div class="m4f-empty">اختر مناسبة من القائمة الجانبية لعرض بوابات الإقفال والتسوية المالية.</div></div>`;
    } else {
      const b = selectedBooking;
      const gateReport = P4.ops.evaluateBookingGates(b.id, 'CLOSE');
      const passCount = gateReport.gates.filter(g => g.status === 'PASS').length;
      const totalGates = gateReport.gates.length || 5;
      const pct = Math.round((passCount / totalGates) * 100);
      const fillCls = passCount === totalGates ? '' : (passCount >= 3 ? ' is-warn' : ' is-danger');

      const settlement = computeSettlementByCurrency(b);
      const cert = getClosureCertificate(b.id);
      const handoff = (cert && cert.phase5_handoff) || null;
      const excApprovals = getBookingApprovals(b.id);

      const bannerHtml = state.banner ? `
        <div class="m4f-banner${state.banner.kind === 'ok' ? ' is-ok' : (state.banner.kind === 'danger' ? ' is-danger' : '')}">
          <div>
            <div class="m4f-banner-msg">${state.banner.code ? `<span class="m4f-mono">${state.banner.code}</span> ` : ''}${esc(state.banner.message)}</div>
            ${(state.banner.details || []).length ? `<div class="m4f-banner-sub">${state.banner.details.map(esc).join(' — ')}</div>` : ''}
          </div>
          <button type="button" class="m4a-btn is-sm is-ghost" id="m4fDismissBanner">✕</button>
        </div>` : '';

      const gatesHtml = gateReport.gates.map(g => {
        const gCls = g.status === 'PASS' ? ' is-pass' : (g.status === 'BLOCK' ? ' is-block' : ' is-warn');
        const bCls = g.status === 'PASS' ? 'is-ok' : (g.status === 'BLOCK' ? 'is-danger' : 'is-warn');
        const jump = getGateJumpConfig(g.id, b);
        const showJump = g.status !== 'PASS' && jump;
        return `
          <div class="m4f-gate${gCls}">
            <div class="m4f-gate-main">
              <div class="m4f-gate-title">
                <span class="m4f-gate-code">${esc(g.id)}</span>
                <span>${esc(g.label)}</span>
              </div>
              <div class="m4f-gate-detail">${esc(g.detail)}</div>
            </div>
            <div class="m4f-gate-side">
              <span class="m4a-badge ${bCls}">${esc(g.status)}</span>
              ${showJump ? `<button type="button" class="m4a-btn is-sm" data-m4f-jump="${esc(jump.screen)}" data-m4f-jump-filter="${esc(JSON.stringify(jump.filter))}">${esc(jump.label)} ↖</button>` : ''}
            </div>
          </div>`;
      }).join('');

      const settleCardsHtml = settlement.rows.map(r => `
        <div class="m4f-curr-card">
          <div class="m4f-curr-head">
            <span class="m4f-curr-code">${esc(r.currency)}</span>
            <span class="m4a-badge ${r.isBookingCurrency ? 'is-info' : 'is-warn'}">${r.isBookingCurrency ? 'عملة العقد' : 'أضرار بعملة منفصلة'}</span>
          </div>
          <div class="m4f-curr-row"><span>إجمالي الحجز</span><strong>${esc(fmtMoney(r.bookingTotal, r.currency))}</strong></div>
          <div class="m4f-curr-row"><span>العربون / التأمين المدفوع</span><strong>${esc(fmtMoney(r.depositPaid, r.currency))}</strong></div>
          <div class="m4f-curr-row"><span>تقدير الأضرار (HANDOVER)</span><strong>${esc(fmtMoney(r.estimatedDamages, r.currency))}</strong></div>
          <div class="m4f-curr-row m4f-net"><span>صافي الرصيد (${esc(r.currency)})</span><strong>${esc(fmtMoney(r.netBalance, r.currency))}</strong></div>
        </div>`).join('');

      const damageDetailsHtml = settlement.damageLines.length ? `
        <div class="m4f-dmg-list">
          ${settlement.damageLines.map(dl => {
            const amt = Number(dl.line_total != null ? dl.line_total : (Number(dl.quantity_ordered || 1) * Number(dl.agreed_unit_cost || 0)));
            const curr = dl.currency_code || settlement.bookingCurrency;
            return `<div class="m4f-dmg-row"><span>${esc(dl.description || dl.id)}</span><strong class="m4a-ltr">${esc(fmtMoney(amt, curr))}</strong></div>`;
          }).join('')}
        </div>` : '';

      const excRowsHtml = excApprovals.length ? excApprovals.map(a => `
        <div class="m4f-appr-row">
          <div class="m4f-appr-info">
            <div style="font-weight:800;color:#0f172a;">
              <span class="m4f-mono">${esc(a.id)}</span>
              ${esc(a.title)}
              ${a.scope ? `<span class="m4a-badge is-muted" style="margin-inline-start:4px;">scope: ${esc(a.scope)}</span>` : ''}
            </div>
            <div style="color:#475569;">المُنشئ: ${esc(a.maker_name || a.maker_role)} | المبرر: ${esc(a.note || '—')}</div>
            ${a.decision_note ? `<div style="color:#64748b;">ملاحظة المراجع: ${esc(a.decision_note)}</div>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            ${apprBadgeHtml(a.state)}
            ${a.state === 'PENDING' ? `<button type="button" class="m4a-btn is-sm is-primary" data-m4f-decide="${esc(a.id)}">قرار المراجع</button>` : ''}
          </div>
        </div>`).join('') : `<div style="font-size:12px;color:#64748b;">لا توجد طلبات استثناء (<span class="m4f-mono">CHECK_EXCEPTION</span>) مسجّلة لهذا الحجز.</div>`;

      const certHtml = b.state === 'CLOSED' ? `
        <div class="m4f-cert">
          <div class="m4f-cert-head">
            <div>
              <div style="font-size:11.5px;font-weight:700;color:#1e3a8a;">شهادة الإقفال الرسمية — A4</div>
              <h3 style="margin:2px 0 0 0;font-size:16px;font-weight:800;color:#0f172a;">${esc(cert ? cert.id : ('DOC-CLS-' + b.id))}</h3>
            </div>
            <button type="button" class="m4a-btn is-primary" id="m4fPrintCertBtn">طباعة شهادة الإقفال A4</button>
          </div>
          <div class="m4f-cert-grid">
            <div class="m4f-cert-kv"><span class="m4f-cert-k">رقم الشهادة</span><span class="m4f-cert-v m4a-ltr">${esc(cert ? cert.doc_no : ('CC-' + b.booking_no))}</span></div>
            <div class="m4f-cert-kv"><span class="m4f-cert-k">تاريخ الإصدار</span><span class="m4f-cert-v">${esc(cert ? fmtDateAr(cert.issued_at) : fmtDateAr(b.closed_at))}</span></div>
            <div class="m4f-cert-kv"><span class="m4f-cert-k">أُصدرت بواسطة</span><span class="m4f-cert-v">${esc(cert ? P4.util.getUserName(cert.issued_by) : '—')}</span></div>
            <div class="m4f-cert-kv"><span class="m4f-cert-k">حالة تسليم الإيراد</span><span class="m4f-cert-v">${handoff ? 'EMITTED' : 'READY'}</span></div>
          </div>
          ${handoff ? `<div style="font-size:11.5px;color:#475569;">مفتاح منع التكرار: <span class="m4f-mono">${esc(handoff.idempotency_key)}</span></div>` : ''}
        </div>` : '';

      const canCloseState = b.state === 'IN_PROGRESS';

      detailHtml = `
        <div class="m4f-detail">
          ${bannerHtml}

          <div class="m4f-panel">
            <div class="m4f-hero">
              <div>
                <h2 class="m4f-hero-title">${esc(b.event_title)}</h2>
                <div class="m4f-hero-meta">
                  <span>رقم الحجز: <strong class="m4a-ltr">${esc(b.booking_no)}</strong></span>
                  <span>العميل: <strong>${esc(getCustomerName(b.customer_id))}</strong></span>
                  <span>القاعة: <strong>${esc(getHallName(b))}</strong></span>
                  <span>الفرع: <strong>${esc(P4.util.getBranchName(b.unit_id))}</strong></span>
                </div>
              </div>
              <div class="m4f-badges">
                ${stateBadgeHtml(b.state)}
                <span class="m4a-badge is-muted m4a-ltr">${esc(b.currency_code || b.currency || 'YER-OLD')}</span>
              </div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:5px;font-weight:700;">
                <span>نتيجة بوابات الإقفال التلقائية (G-01..G-05)</span>
                <span class="m4a-ltr">${passCount} / ${totalGates} PASS (${pct}%)</span>
              </div>
              <div class="m4f-progress-bar"><div class="m4f-progress-fill${fillCls}" style="width:${pct}%"></div></div>
            </div>
          </div>

          ${certHtml}

          <div class="m4f-panel">
            <div class="m4f-panel-head">
              <div>
                <h3 class="m4f-panel-title">بطاقة تقييم البوابات الخمس قبل الإقفال (G-01..G-05)</h3>
                <div class="m4f-panel-sub">${esc(gateReport.summary)}</div>
              </div>
              <span class="m4a-badge ${gateReport.canProceed ? 'is-ok' : 'is-danger'}">${gateReport.canProceed ? 'جاهز للإقفال' : 'محجوب بعوائق'}</span>
            </div>
            <div class="m4f-gates">${gatesHtml}</div>
          </div>

          <div class="m4f-panel">
            <div class="m4f-panel-head">
              <div>
                <h3 class="m4f-panel-title">طلبات استثناء الإقفال (CHECK_EXCEPTION — scope: CLOSE)</h3>
                <div class="m4f-panel-sub">يتطلب مبرراً إلزامياً واعتماد مراجع مستقل (مبدأ العيون الأربع 403 — يرفض PARTIAL بـ 422)</div>
              </div>
              ${canCloseState ? `<button type="button" class="m4a-btn is-sm is-warn" id="m4fReqExcBtn">طلب استثناء إقفال</button>` : ''}
            </div>
            <div class="m4f-appr-list">${excRowsHtml}</div>
          </div>

          <div class="m4f-panel">
            <div class="m4f-panel-head">
              <div>
                <h3 class="m4f-panel-title">التسوية المالية المعزولة بالعملة وتسليم المرحلة الخامسة</h3>
                <div class="m4f-panel-sub">عزل تام بين YER و SAR و USD دون أي دمج أو تحويل عملات</div>
              </div>
            </div>
            <div class="m4f-settle-grid">${settleCardsHtml}</div>
            ${damageDetailsHtml}
            <div class="m4f-handoff${handoff ? ' is-emitted' : ''}">
              <div>
                <div style="font-weight:800;color:#0f172a;">قيد الاعتراف بالإيراد: <span class="m4f-mono">PREPAID_REVENUE → REVENUE</span></div>
                <div style="color:#475569;margin-top:3px;">
                  ${handoff
                    ? `تم الإصدار في ${esc(fmtDateAr(handoff.emitted_at))} | مفتاح منع التكرار: <span class="m4f-mono">${esc(handoff.idempotency_key)}</span>`
                    : `جاهز للإصدار فور إقفال المناسبة (مفتاح متوقع: <span class="m4f-mono">REVREC-${esc(b.id)}-${esc(settlement.bookingCurrency)}</span>)`}
                </div>
              </div>
              <span class="m4a-badge ${handoff ? 'is-ok' : 'is-info'}">${handoff ? 'EMITTED' : 'READY'}</span>
            </div>
          </div>

          ${canCloseState ? `
            <div class="m4f-panel m4f-close-bar">
              <div class="m4f-panel-head">
                <div>
                  <h3 class="m4f-panel-title">اعتماد الإقفال وإصدار شهادة المناسبة</h3>
                  <div class="m4f-panel-sub">يُنفذ عبر محرك التشغيل Build 46 مع التحقق الكامل من البوابات والصلاحيات</div>
                </div>
              </div>
              <div class="m4a-field">
                <label>ملاحظات الإقفال (اختياري)</label>
                <textarea class="m4a-textarea" id="m4fClosureNotes" placeholder="أدخل أي ملاحظات ختامية تُوثّق في شهادة الإقفال...">${esc(state.closureNotes)}</textarea>
              </div>
              <div class="m4f-close-actions">
                <span style="font-size:12px;color:${gateReport.canProceed ? '#166534' : '#991b1b'};font-weight:700;">
                  ${gateReport.canProceed ? 'جميع البوابات مستوفاة — يمكن الإقفال وإصدار الشهادة الآن.' : `تنبيه: توجد ${gateReport.blockers.length} بوابة غير مكتملة (سيظهر خطأ 409 عند محاولة الإقفال قبل معالجتها).`}
                </span>
                <button type="button" class="m4a-btn is-success" id="m4fCloseBtn">إقفال المناسبة وإصدار الشهادة</button>
              </div>
            </div>` : (b.state === 'CONFIRMED' ? `
            <div class="m4f-panel">
              <div class="m4a-banner">
                <span>هذه المناسبة في حالة <strong>مؤكدة (CONFIRMED)</strong> ولم تبدأ بعد. لا يمكن إقفالها إلا بعد تحويلها إلى قيد التشغيل (IN_PROGRESS) من جدول المناسبات (#12).</span>
                <button type="button" class="m4a-btn is-sm" id="m4fGoScheduleBtn">جدول المناسبات (#12) ↖</button>
              </div>
            </div>` : '')}
        </div>
      `;
    }

    ctx.mount.innerHTML = `
      <div class="m4f-wrap">
        ${kpiHtml}
        <div class="m4f-grid">
          <div class="m4f-panel">
            <div class="m4f-panel-head">
              <div>
                <h3 class="m4f-panel-title">سجل المناسبات</h3>
                <div class="m4f-panel-sub">اختر مناسبة لمراجعة جاهزية الإقفال</div>
              </div>
            </div>
            <div class="m4f-tabs">${tabsHtml}</div>
            <input type="search" class="m4f-search" id="m4fSearch" placeholder="بحث برقم الحجز أو العنوان أو العميل..." value="${esc(state.searchQuery)}" />
            <div class="m4f-list">${listItemsHtml}</div>
          </div>
          ${detailHtml}
        </div>
      </div>
    `;

    // Bind scoped DOM handlers (zero document/window listeners)
    const rerender = () => renderEventClosure(ctx);

    const refreshBtn = ctx.actionsSlot && ctx.actionsSlot.querySelector('#m4fRefreshBtn');
    if (refreshBtn) refreshBtn.addEventListener('click', async () => { state.banner = null; rerender(); });

    const jumpHandoverBtn = ctx.actionsSlot && ctx.actionsSlot.querySelector('#m4fJumpHandoverBtn');
    if (jumpHandoverBtn) jumpHandoverBtn.addEventListener('click', async () => {
      P4.nav.openScreen('readiness-handover', selectedBooking ? { bookingId: selectedBooking.id, mode: 'HANDOVER' } : { mode: 'HANDOVER' });
    });

    const dismissBtn = ctx.mount.querySelector('#m4fDismissBanner');
    if (dismissBtn) dismissBtn.addEventListener('click', async () => { state.banner = null; rerender(); });

    ctx.mount.querySelectorAll('[data-m4f-tab]').forEach(btn => {
      btn.addEventListener('click', async () => {
        state.activeTab = btn.getAttribute('data-m4f-tab');
        state.selectedBookingId = null;
        state.banner = null;
        rerender();
      });
    });

    const searchInput = ctx.mount.querySelector('#m4fSearch');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.searchQuery = searchInput.value;
        const pos = searchInput.selectionStart;
        rerender();
        const nextInput = ctx.mount.querySelector('#m4fSearch');
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(pos, pos); } catch (e) {}
        }
      });
    }

    ctx.mount.querySelectorAll('[data-m4f-booking]').forEach(btn => {
      btn.addEventListener('click', async () => {
        state.selectedBookingId = btn.getAttribute('data-m4f-booking');
        state.closureNotes = '';
        state.banner = null;
        rerender();
      });
    });

    ctx.mount.querySelectorAll('[data-m4f-jump]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const targetScreen = btn.getAttribute('data-m4f-jump');
        let f = {};
        try { f = JSON.parse(btn.getAttribute('data-m4f-jump-filter') || '{}'); } catch (e) {}
        P4.nav.openScreen(targetScreen, f);
      });
    });

    const goScheduleBtn = ctx.mount.querySelector('#m4fGoScheduleBtn');
    if (goScheduleBtn && selectedBooking) {
      goScheduleBtn.addEventListener('click', async () => {
        P4.nav.openScreen('events-schedule', { bookingId: selectedBooking.id });
      });
    }

    const reqExcBtn = ctx.mount.querySelector('#m4fReqExcBtn');
    if (reqExcBtn && selectedBooking) {
      reqExcBtn.addEventListener('click', () => openExceptionModal(selectedBooking, rerender));
    }

    ctx.mount.querySelectorAll('[data-m4f-decide]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-m4f-decide');
        const appr = (API.db.get('approvals') || []).find(a => a && a.id === id);
        if (appr) openDecideExceptionModal(appr, rerender);
      });
    });

    const notesEl = ctx.mount.querySelector('#m4fClosureNotes');
    if (notesEl) {
      notesEl.addEventListener('input', () => { state.closureNotes = notesEl.value; });
    }

    const closeBtn = ctx.mount.querySelector('#m4fCloseBtn');
    if (closeBtn && selectedBooking) {
      closeBtn.addEventListener('click', async () => {
        const ok = await P4.ui.confirmDialog({
          title: `تأكيد إقفال المناسبة ${selectedBooking.booking_no}`,
          message: `سيتم إقفال المناسبة "${selectedBooking.event_title}" وإصدار شهادة الإقفال الرسمية وترحيل قيد الاعتراف بالإيراد (PREPAID_REVENUE → REVENUE) للمرحلة الخامسة. هل تريد المتابعة؟`,
          confirmLabel: 'نعم، إقفال وإصدار الشهادة',
          cancelLabel: 'تراجع'
        });
        if (!ok) return;

        const res = await P4.ops.transitionBookingOps(selectedBooking.id, 'booking.close', {
          notes: state.closureNotes,
          expectedRowVersion: selectedBooking.row_version
        });
        if (!res.ok) {
          const blockerMsgs = (res.gateReport && res.gateReport.blockers || []).map(x => `${x.gateId}: ${x.message}`);
          state.banner = {
            kind: 'danger',
            code: res.code,
            message: res.error,
            details: blockerMsgs
          };
          if (typeof API.toast === 'function') API.toast(`تعذر الإقفال (${res.code}): ${res.error}`);
          rerender();
          return;
        }

        state.activeTab = 'CLOSED';
        state.selectedBookingId = res.booking.id;
        state.closureNotes = '';
        state.banner = {
          kind: 'ok',
          code: 200,
          message: `تم إقفال المناسبة ${res.booking.booking_no} وإصدار شهادة الإقفال بنجاح.`,
          details: res.handoffEvent ? [`مفتاح منع التكرار: ${res.handoffEvent.idempotency_key}`] : []
        };
        if (typeof API.toast === 'function') API.toast(`تم إقفال ${res.booking.booking_no} وإصدار الشهادة.`);
        rerender();
      });
    }

    const printBtn = ctx.mount.querySelector('#m4fPrintCertBtn');
    if (printBtn && selectedBooking) {
      printBtn.addEventListener('click', async () => {
        const cert = getClosureCertificate(selectedBooking.id);
        const settlement = computeSettlementByCurrency(selectedBooking);
        const gateReport = P4.ops.evaluateBookingGates(selectedBooking.id, 'CLOSE');
        const html = buildCertificatePrintHtml(selectedBooking, cert, settlement, gateReport);
        P4.ui.printHtml(`شهادة إقفال ${selectedBooking.booking_no}`, html);
      });
    }
  }

  API.registerScreen(SCREEN_ID, (mount, ctx) => renderEventClosure({ ...ctx, mount }));
})(window);
