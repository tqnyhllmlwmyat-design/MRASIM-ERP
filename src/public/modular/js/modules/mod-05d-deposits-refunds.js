(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  const P5 = global.MRASIM_P5;
  if (!API || !REG || !P5) return;

  const STYLE_ID = 'mrasim-mod-05d-style';
  const PAGE_ID = 'deposits-refunds';
  const U = P5.util;
  const M = P5.money;
  const C = P5.currency;
  const UI = P5.ui;
  const esc = U.esc;

  // =========================================================================
  // 1. Scoped Styles (m5d- prefix only)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      .m5d-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m5d-ltr { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; display: inline-block; }
      .m5d-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
      .m5d-title-block h2 { margin: 0; font-size: 19px; font-weight: 800; color: var(--text, #0f172a); }
      .m5d-title-block p { margin: 3px 0 0; font-size: 12.5px; color: var(--text-muted, #64748b); }
      .m5d-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

      .m5d-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(225px, 1fr)); gap: 12px; }
      .m5d-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 1px 2px rgba(15,23,42,.04); position: relative; overflow: hidden; }
      .m5d-kpi::before { content: ''; position: absolute; top: 0; right: 0; bottom: 0; width: 4px; background: var(--m5d-accent, #1e40af); }
      .m5d-kpi-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m5d-kpi-label { font-size: 12px; font-weight: 700; color: var(--text-muted, #64748b); }
      .m5d-kpi-code { font-size: 10.5px; font-weight: 700; color: #475569; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 1px 6px; }
      .m5d-kpi-sub { font-size: 11.5px; color: var(--text-muted, #64748b); }

      .m5d-legend { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; font-size: 11.5px; color: #475569; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 12px; }
      .m5d-leg-item { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; }
      .m5d-dot { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
      .m5d-dot-dmg { background: #dc2626; }
      .m5d-dot-unp { background: #d97706; }
      .m5d-dot-pnd { background: #2563eb; }
      .m5d-dot-rfd { background: #16a34a; }
      .m5d-dot-net { background: #64748b; }

      .m5d-bar-wrap { min-width: 190px; display: flex; flex-direction: column; gap: 4px; }
      .m5d-bar { width: 100%; height: 12px; background: #e2e8f0; border-radius: 999px; overflow: hidden; display: flex; }
      .m5d-seg { height: 100%; transition: width .25s ease; }
      .m5d-seg-dmg { background: #dc2626; }
      .m5d-seg-unp { background: #d97706; }
      .m5d-seg-pnd { background: #2563eb; }
      .m5d-seg-rfd { background: #16a34a; }
      .m5d-seg-net { background: #64748b; }
      .m5d-bar-meta { display: flex; justify-content: space-between; font-size: 10.5px; color: #64748b; }

      .m5d-deficit { color: #991b1b; background: #fee2e2; border: 1px solid #fecaca; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 800; display: inline-flex; align-items: center; gap: 4px; }
      .m5d-num-strong { font-weight: 800; font-size: 13px; }
      .m5d-sub-line { font-size: 11px; color: #64748b; margin-top: 2px; }
      .m5d-row-actions { display: flex; flex-wrap: nowrap; gap: 5px; align-items: center; }

      .m5d-sod-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .m5d-sod-step { border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 10px; background: #f8fafc; font-size: 11.5px; }
      .m5d-sod-step.m5d-step-done { background: #f0fdf4; border-color: #bbf7d0; color: #166534; }
      .m5d-sod-step.m5d-step-wait { background: #eff6ff; border-color: #bfdbfe; color: #1e40af; }
      .m5d-sod-step strong { display: block; margin-bottom: 3px; font-size: 12px; }

      .m5d-formula-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; }
      .m5d-f-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
      .m5d-f-row.m5d-f-total { border-top: 1px dashed #cbd5e1; padding-top: 7px; margin-top: 3px; font-weight: 800; font-size: 13.5px; }

      .m5d-curr-lock { display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 10px; font-size: 12.5px; font-weight: 800; background: #f1f5f9; border: 1px solid #cbd5e1; color: #0f172a; }
      .m5d-sig-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 26px; padding-top: 12px; border-top: 1px dashed #94a3b8; text-align: center; font-size: 11.5px; }
      .m5d-sig-line { margin-top: 28px; border-top: 1px solid #475569; padding-top: 4px; font-weight: 700; }
      .m5d-dmg-card { border: 1px solid #fecaca; background: #fff5f5; border-radius: 10px; padding: 10px 12px; font-size: 12px; display: flex; flex-direction: column; gap: 4px; }
      .m5d-err-box { margin-top: 4px; }
      @media (max-width: 720px) {
        .m5d-sod-steps { grid-template-columns: 1fr; }
        .m5d-sig-4 { grid-template-columns: repeat(2, 1fr); }
      }
    `;
    document.head.appendChild(st);
  }

  // =========================================================================
  // 2. Module State
  // =========================================================================
  const state = {
    tab: 'ledger', // 'ledger' | 'approvals' | 'damages' | 'history'
    branch: '',
    currency: 'ALL',
    status: 'ALL',
    search: ''
  };

  let activeMount = null;
  let activeCtx = null;

  // =========================================================================
  // 3. Domain Helpers & Live Calculations
  // =========================================================================
  const PENDING_STATES = ['AWAITING_APPROVAL', 'APPROVED', 'EXECUTION_PENDING'];

  function getDb() {
    return API.db.getAll() || {};
  }

  function getBookings() {
    const db = getDb();
    return Array.isArray(db.bookings) ? db.bookings : [];
  }

  function getBookingById(bookingId) {
    return getBookings().find(b => b.id === bookingId) || null;
  }

  function getOps() {
    const db = getDb();
    return Array.isArray(db.financial_operations) ? db.financial_operations : [];
  }

  function getDocs() {
    const db = getDb();
    return Array.isArray(db.documents) ? db.documents : [];
  }

  function getWorkOrders() {
    const db = getDb();
    return Array.isArray(db.work_orders) ? db.work_orders : [];
  }

  function getDamageLinesEnriched(bookingId) {
    const wos = getWorkOrders();
    const woMap = new Map(wos.map(w => [w.id, w]));
    const raw = P5.handoff.getApprovedDamages(bookingId || undefined) || [];
    const allOps = getOps();
    return raw.map(l => {
      const wo = woMap.get(l.work_order_id) || {};
      const bkgId = wo.booking_id || l.booking_id || bookingId || null;
      const bkg = bkgId ? getBookingById(bkgId) : null;
      const curr = String(l.currency_code || wo.currency_code || (bkg && bkg.currency_code) || 'YER').toUpperCase();
      const amount = Number(l.line_total != null ? l.line_total : (l.agreed_unit_cost || 0));
      const linkedDeduct = allOps.find(o => o.op_kind === 'DEPOSIT_DEDUCT' && o.damage_line_id === l.id && o.state !== 'REJECTED' && o.state !== 'CANCELLED') || null;
      const postedDeduct = allOps.find(o => o.op_kind === 'DEPOSIT_DEDUCT' && o.damage_line_id === l.id && o.state === 'POSTED') || null;
      const pendingDeduct = allOps.find(o => o.op_kind === 'DEPOSIT_DEDUCT' && o.damage_line_id === l.id && PENDING_STATES.includes(o.state)) || null;
      return {
        line: l,
        id: l.id,
        work_order_id: l.work_order_id,
        wo_title: wo.title || l.work_order_id,
        booking_id: bkgId,
        booking_no: wo.booking_no || (bkg && bkg.booking_no) || bkgId || '—',
        unit_id: wo.unit_id || (bkg && bkg.unit_id) || 'BR-ADN',
        customer_name: (bkg && bkg.customer_name) || '—',
        description: l.description || 'ضرر معتمد من محضر التسليم',
        note: l.note || '',
        currency_code: curr,
        amount: M.fromUnits(M.toUnits(amount)),
        state: l.state,
        linked_deduct: linkedDeduct,
        posted_deduct: postedDeduct,
        pending_deduct: pendingDeduct
      };
    });
  }

  function calcBookingDepositRow(bookingId, curr, unitIdHint) {
    const c = String(curr || 'YER').toUpperCase();
    const allOps = getOps();
    const bkg = getBookingById(bookingId);
    const docs = getDocs();

    const relOps = allOps.filter(o =>
      o.booking_id === bookingId &&
      String(o.settlement_currency || o.currency_code || '').toUpperCase() === c
    );

    const depositIns = relOps.filter(o => o.op_kind === 'DEPOSIT_IN' && (o.effect_bucket === 'DEPOSIT' || !o.effect_bucket) && o.state === 'POSTED');
    const deductPostedOps = relOps.filter(o => o.op_kind === 'DEPOSIT_DEDUCT' && o.state === 'POSTED');
    const deductPendingOps = relOps.filter(o => o.op_kind === 'DEPOSIT_DEDUCT' && PENDING_STATES.includes(o.state));
    const refundPostedOps = relOps.filter(o => o.op_kind === 'DEPOSIT_REFUND' && o.state === 'POSTED');
    const refundPendingOps = relOps.filter(o => o.op_kind === 'DEPOSIT_REFUND' && PENDING_STATES.includes(o.state));

    const depositInTotalU = depositIns.reduce((s, o) => s + M.toUnits(o.settlement_amount != null ? o.settlement_amount : o.amount), 0);
    const deductedPostedU = deductPostedOps.reduce((s, o) => s + M.toUnits(o.settlement_amount != null ? o.settlement_amount : o.amount), 0);
    const deductedPendingU = deductPendingOps.reduce((s, o) => s + M.toUnits(o.settlement_amount != null ? o.settlement_amount : o.amount), 0);
    const refundedPostedU = refundPostedOps.reduce((s, o) => s + M.toUnits(o.settlement_amount != null ? o.settlement_amount : o.amount), 0);
    const refundedPendingU = refundPendingOps.reduce((s, o) => s + M.toUnits(o.settlement_amount != null ? o.settlement_amount : o.amount), 0);

    // Held security deposit liability remaining on this booking & currency
    const depositHeldU = depositInTotalU - deductedPostedU - refundedPostedU;

    // Approved damages from #15 (live handoff) in this exact currency
    const allDamages = getDamageLinesEnriched(bookingId).filter(d => d.currency_code === c);
    // Unposted damages: approved lines that do NOT yet have a POSTED or active pending DEPOSIT_DEDUCT
    const unpostedDamagesList = allDamages.filter(d => !d.posted_deduct && !d.pending_deduct);
    const unpostedDamagesU = unpostedDamagesList.reduce((s, d) => s + M.toUnits(d.amount), 0);
    const totalApprovedDamagesU = allDamages.reduce((s, d) => s + M.toUnits(d.amount), 0);

    // Reserved pending = pending refunds + pending deductions (no double count with unpostedDamagesList)
    const reservedPendingU = refundedPendingU + deductedPendingU;

    // Unpaid invoice balance in this exact currency ONLY
    const relInvoices = docs.filter(d =>
      d.doc_kind === 'INVOICE' &&
      d.booking_id === bookingId &&
      d.state === 'ISSUED' &&
      String(d.currency_code || '').toUpperCase() === c
    );
    const unpaidBalanceU = relInvoices.reduce((s, inv) => {
      const due = P5.ops.invoiceDue(inv.id);
      return s + M.toUnits(due && due.due ? due.due : 0);
    }, 0);

    // Exact formula: deposit_held - reserved_pending - unposted_damages - unpaid_balance >= 0
    const rawNetU = depositHeldU - reservedPendingU - unpostedDamagesU - unpaidBalanceU;
    const hasDeficit = rawNetU < 0;
    const deficitU = hasDeficit ? Math.abs(rawNetU) : 0;
    const netRefundableU = hasDeficit ? 0 : rawNetU;

    const unitId = unitIdHint || (bkg && bkg.unit_id) || (depositIns[0] && depositIns[0].unit_id) || (allDamages[0] && allDamages[0].unit_id) || 'BR-ADN';

    return {
      key: `${bookingId}__${c}`,
      booking_id: bookingId,
      booking_no: (bkg && bkg.booking_no) || (allDamages[0] && allDamages[0].booking_no) || bookingId,
      customer_name: (bkg && bkg.customer_name) || 'عميل غير محدد',
      customer_phone: (bkg && bkg.customer_phone) || '',
      event_title: (bkg && bkg.event_title) || '—',
      hall_name: (bkg && bkg.item_name) || '—',
      unit_id: unitId,
      currency_code: c,
      deposit_in_total: M.fromUnits(depositInTotalU),
      deposit_held: M.fromUnits(depositHeldU),
      deducted_posted: M.fromUnits(deductedPostedU),
      deducted_pending: M.fromUnits(deductedPendingU),
      refunded_posted: M.fromUnits(refundedPostedU),
      refunded_pending: M.fromUnits(refundedPendingU),
      reserved_pending: M.fromUnits(reservedPendingU),
      unposted_damages: M.fromUnits(unpostedDamagesU),
      total_approved_damages: M.fromUnits(totalApprovedDamagesU),
      unpaid_balance: M.fromUnits(unpaidBalanceU),
      raw_net_refundable: M.fromUnits(rawNetU),
      net_refundable: M.fromUnits(netRefundableU),
      has_deficit: hasDeficit,
      deficit_amount: M.fromUnits(deficitU),
      deposit_ins: depositIns,
      deduct_posted_ops: deductPostedOps,
      deduct_pending_ops: deductPendingOps,
      refund_posted_ops: refundPostedOps,
      refund_pending_ops: refundPendingOps,
      damages: allDamages,
      unposted_damage_lines: unpostedDamagesList,
      invoices: relInvoices,
      primary_source_op: depositIns[0] || null
    };
  }

  function buildLedgerRows(effBranch) {
    const pairMap = new Map();
    const register = (bkgId, curr, unitId) => {
      if (!bkgId || !curr) return;
      const c = String(curr).toUpperCase();
      if (!C.isSupported(c)) return;
      const key = `${bkgId}__${c}`;
      if (!pairMap.has(key)) pairMap.set(key, { booking_id: bkgId, currency_code: c, unit_id: unitId || null });
    };

    getOps().forEach(o => {
      if (!o.booking_id) return;
      if (o.op_kind === 'DEPOSIT_IN' || o.op_kind === 'DEPOSIT_DEDUCT' || o.op_kind === 'DEPOSIT_REFUND') {
        register(o.booking_id, o.settlement_currency || o.currency_code, o.unit_id);
      }
    });

    getDamageLinesEnriched().forEach(d => {
      if (d.booking_id) register(d.booking_id, d.currency_code, d.unit_id);
    });

    const rows = [];
    pairMap.forEach(p => {
      const row = calcBookingDepositRow(p.booking_id, p.currency_code, p.unit_id);
      if (effBranch && effBranch !== 'ALL' && row.unit_id !== effBranch) return;
      rows.push(row);
    });

    rows.sort((a, b) => {
      const aAct = (a.reserved_pending > 0 || a.unposted_damages > 0 || a.has_deficit) ? 1 : 0;
      const bAct = (b.reserved_pending > 0 || b.unposted_damages > 0 || b.has_deficit) ? 1 : 0;
      if (aAct !== bAct) return bAct - aAct;
      return String(b.booking_id).localeCompare(String(a.booking_id));
    });
    return rows;
  }

  function computeKpis(effBranch, currFilter) {
    const allOps = getOps().filter(o => {
      if (effBranch && effBranch !== 'ALL' && o.unit_id !== effBranch) return false;
      if (currFilter && currFilter !== 'ALL' && String(o.settlement_currency || o.currency_code || '').toUpperCase() !== currFilter) return false;
      return true;
    });

    // Held Security Deposits (DEPOSIT_LIABILITY): DEPOSIT_IN - DEPOSIT_DEDUCT(POSTED) - DEPOSIT_REFUND(POSTED)
    const heldMap = {};
    const addMap = (map, curr, units) => {
      const c = String(curr || 'YER').toUpperCase();
      map[c] = (map[c] || 0) + units;
    };
    const dmgMap = {};
    const pendMap = {};
    const rfdMap = {};

    let pendCount = 0;
    let rfdCount = 0;
    let deductCount = 0;

    allOps.forEach(o => {
      const curr = String(o.settlement_currency || o.currency_code || 'YER').toUpperCase();
      const u = M.toUnits(o.settlement_amount != null ? o.settlement_amount : o.amount);
      if (o.op_kind === 'DEPOSIT_IN' && o.state === 'POSTED') {
        addMap(heldMap, curr, u);
      } else if (o.op_kind === 'DEPOSIT_DEDUCT' && o.state === 'POSTED') {
        addMap(heldMap, curr, -u);
        addMap(dmgMap, curr, u);
        deductCount++;
      } else if (o.op_kind === 'DEPOSIT_REFUND' && o.state === 'POSTED') {
        addMap(heldMap, curr, -u);
        addMap(rfdMap, curr, u);
        rfdCount++;
      } else if (o.op_kind === 'DEPOSIT_REFUND' && PENDING_STATES.includes(o.state)) {
        addMap(pendMap, curr, u);
        pendCount++;
      }
    });

    const finalize = (m) => {
      const out = {};
      Object.keys(m).forEach(k => { out[k] = M.fromUnits(m[k]); });
      return out;
    };

    return {
      held: finalize(heldMap),
      damages: finalize(dmgMap),
      pending: finalize(pendMap),
      refunded: finalize(rfdMap),
      pendCount,
      rfdCount,
      deductCount
    };
  }

  function opStateBadge(st) {
    const map = {
      AWAITING_APPROVAL: ['بانتظار المراجعة', 'warn'],
      APPROVED: ['معتمد (جاهز للتنفيذ)', 'info'],
      EXECUTION_PENDING: ['قيد التنفيذ', 'info'],
      POSTED: ['مُرحّل ومكتمل', 'ok'],
      REJECTED: ['مرفوض', 'err'],
      CANCELLED: ['ملغي', 'muted']
    };
    const [lbl, tone] = map[st] || [st || '—', 'muted'];
    return UI.badge(lbl, tone);
  }

  function renderStackedBar(row) {
    const dmgU = M.toUnits(row.deducted_posted) + M.toUnits(row.unposted_damages) + M.toUnits(row.deducted_pending);
    const unpU = M.toUnits(row.unpaid_balance);
    const pndU = M.toUnits(row.refunded_pending);
    const rfdU = M.toUnits(row.refunded_posted);
    const netU = M.toUnits(row.net_refundable);
    const sumParts = dmgU + unpU + pndU + rfdU + netU;
    const base = Math.max(M.toUnits(row.deposit_in_total), sumParts, 1);
    const pct = (u) => (u > 0 ? Math.max(2, Math.round((u / base) * 1000) / 10) : 0);
    const curr = row.currency_code;

    const segs = [
      { cls: 'm5d-seg-dmg', u: dmgU, lbl: 'أضرار وتلفيات' },
      { cls: 'm5d-seg-unp', u: unpU, lbl: 'رصيد غير مدفوع' },
      { cls: 'm5d-seg-pnd', u: pndU, lbl: 'استرداد قيد الاعتماد' },
      { cls: 'm5d-seg-rfd', u: rfdU, lbl: 'مسترد سابقاً' },
      { cls: 'm5d-seg-net', u: netU, lbl: 'صافي قابل للاسترداد' }
    ].filter(s => s.u > 0);

    return `
      <div class="m5d-bar-wrap">
        <div class="m5d-bar" title="توزيع التأمين — ${esc(curr)}">
          ${segs.map(s => `<div class="m5d-seg ${s.cls}" style="width:${pct(s.u)}%;" title="${esc(s.lbl)}: ${esc(M.fmt(M.fromUnits(s.u), curr))}"></div>`).join('')}
        </div>
        <div class="m5d-bar-meta">
          <span>${row.has_deficit ? `<span class="m5d-deficit">⚠ عجز تأمين ${esc(M.fmt(row.deficit_amount, curr))}</span>` : `صافي: ${esc(M.fmt(row.net_refundable, curr))}`}</span>
          <span class="m5a-ltr">${Math.round((netU / base) * 100)}%</span>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 4. Workflows: Record Deposit, Deduct Damage, Request Refund, Review/Exec
  // =========================================================================
  function rerender() {
    if (activeMount) render(activeMount, activeCtx);
  }

  function getTreasuryOptions(unitId, curr) {
    return P5.accounts.list({
      unit_id: unitId && unitId !== 'ALL' ? unitId : undefined,
      currency_code: curr,
      treasuryOnly: true,
      activeOnly: true
    }).map(a => {
      const avail = P5.accounts.getAvailableBalance(a.id);
      return {
        value: a.id,
        label: `${a.account_code} — ${a.account_name}`,
        meta: `المتاح: ${M.fmt(avail, a.currency_code)}`
      };
    });
  }

  function openRecordDepositModal(presetBookingId, presetCurr) {
    const bookings = getBookings();
    const defaultBkg = presetBookingId ? getBookingById(presetBookingId) : (bookings[0] || null);
    let selBkgId = defaultBkg ? defaultBkg.id : '';
    let selCurr = String(presetCurr || (defaultBkg && defaultBkg.currency_code) || 'YER').toUpperCase();
    let selUnit = (defaultBkg && defaultBkg.unit_id) || (state.branch && state.branch !== 'ALL' ? state.branch : 'BR-ADN');
    let accOpts = getTreasuryOptions(selUnit, selCurr);
    let selAccId = accOpts[0] ? accOpts[0].value : '';

    const bkgOpts = bookings.map(b => ({
      value: b.id,
      label: `${b.id} — ${b.customer_name || ''}`,
      meta: `${b.unit_id || ''} · ${b.currency_code || 'YER'}`
    }));

    const currOpts = C.SUPPORTED.map(c => ({ value: c, label: `${c} — ${C.LABELS[c] || c}` }));

    const bodyHtml = `
      <div class="m5a-banner m5a-banner-info">
        <span>يتم ترحيل قيد إثبات التأمين مباشرةً: <strong>مدين (الصندوق/البنك) / دائن (2120 تأمينات التلفيات المحتجزة)</strong> وإصدار سند قبض تأمين <span class="m5a-ltr">DR-*</span>.</span>
      </div>
      <div id="m5dDepErr" class="m5d-err-box"></div>
      <div class="m5a-grid-2">
        <div class="m5a-field">
          <label class="m5a-label">الحجز المرتبط</label>
          ${UI.ddHtml('dep-bkg', bkgOpts, selBkgId, 'اختر الحجز...')}
        </div>
        <div class="m5a-field">
          <label class="m5a-label">عملة التأمين (معزولة)</label>
          ${UI.ddHtml('dep-curr', currOpts, selCurr, 'اختر العملة...')}
        </div>
        <div class="m5a-field">
          <label class="m5a-label">حساب الاستلام (خزينة / بنك)</label>
          <div id="m5dDepAccWrap">${UI.ddHtml('dep-acc', accOpts, selAccId, 'لا يوجد حساب نشط بنفس العملة')}</div>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">مبلغ التأمين</label>
          <input type="number" step="0.01" min="0" class="m5a-input" id="m5dDepAmt" placeholder="مثال: 200000" value="${defaultBkg && defaultBkg.deposit_required ? esc(defaultBkg.deposit_required) : ''}">
        </div>
        <div class="m5a-field">
          <label class="m5a-label">تاريخ التحصيل</label>
          <input type="date" class="m5a-input" id="m5dDepDate" value="${U.todayIso()}">
        </div>
        <div class="m5a-field">
          <label class="m5a-label">مرجع التحصيل / الإيصال الخارجي</label>
          <input type="text" class="m5a-input" id="m5dDepRef" placeholder="مثال: CSH-DEP-304 أو رقم الحوالة">
        </div>
      </div>
      <div class="m5a-field">
        <label class="m5a-label">ملاحظات</label>
        <textarea class="m5a-textarea" id="m5dDepNote" placeholder="وصف مختصر للتأمين..."></textarea>
      </div>
    `;

    UI.openModal({
      title: 'استلام وتحصيل تأمين تلفيات (DEPOSIT_IN)',
      bodyHtml,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5dDepSaveBtn">إثبات التأمين وإصدار سند DR</button>
      `,
      onMount(el, close) {
        const refreshAccs = () => {
          accOpts = getTreasuryOptions(selUnit, selCurr);
          selAccId = accOpts[0] ? accOpts[0].value : '';
          const wrap = el.querySelector('#m5dDepAccWrap');
          if (wrap) {
            wrap.innerHTML = UI.ddHtml('dep-acc', accOpts, selAccId, 'لا يوجد حساب نشط بنفس العملة');
            UI.bindDropdowns(wrap, (id, val) => { if (id === 'dep-acc') selAccId = val; });
          }
        };

        UI.bindDropdowns(el, (id, val) => {
          if (id === 'dep-bkg') {
            selBkgId = val;
            const b = getBookingById(val);
            if (b) {
              selUnit = b.unit_id || selUnit;
              if (b.currency_code) selCurr = String(b.currency_code).toUpperCase();
              refreshAccs();
            }
          } else if (id === 'dep-curr') {
            selCurr = val;
            refreshAccs();
          } else if (id === 'dep-acc') {
            selAccId = val;
          }
        });

        const showErr = (msg) => {
          const box = el.querySelector('#m5dDepErr');
          if (box) box.innerHTML = `<div class="m5a-banner m5a-banner-err">${esc(msg)}</div>`;
        };

        el.querySelector('#m5dDepSaveBtn').addEventListener('click', () => {
          if (!selBkgId) return showErr('يرجى اختيار الحجز المرتبط.');
          if (!selAccId) return showErr(`لا يوجد حساب خزينة/بنك نشط بعملة ${selCurr} لهذا الفرع.`);
          const amt = Number(el.querySelector('#m5dDepAmt').value);
          if (!M.isValidPositive(amt)) return showErr('يرجى إدخال مبلغ تأمين موجب وصحيح.');
          const dt = el.querySelector('#m5dDepDate').value || U.todayIso();
          const postAt = dt + 'T12:00:00Z';
          const extRef = (el.querySelector('#m5dDepRef').value || '').trim();
          const note = (el.querySelector('#m5dDepNote').value || '').trim();

          const acc = P5.accounts.get(selAccId);
          const cCheck = C.assertSame(acc.currency_code, selCurr);
          if (!cCheck.ok) return showErr(cCheck.error);

          const depLiabAcc = P5.accounts.ensureSystemAccount(selUnit, 'DEPOSIT_LIABILITY', selCurr);
          const lockCheck = P5.periodLock.assertOpen([acc.id, depLiabAcc.id], postAt);
          if (!lockCheck.ok) return showErr(`HTTP ${lockCheck.code}: ${lockCheck.error}`);

          const drNo = P5.ops.nextDocNo('DR', selUnit);
          const opId = U.uid('OP-DEP');
          const actor = U.currentActor();

          const jRes = P5.ledger.postJournal({
            operation_id: opId,
            op_kind: 'DEPOSIT_IN',
            unit_id: selUnit,
            booking_id: selBkgId,
            currency_code: selCurr,
            posted_at: postAt,
            idempotency_key: `DEPIN-${opId}`,
            description: `تأمين تلفيات ${drNo} للحجز ${selBkgId}`,
            lines: [
              { account_id: acc.id, direction: 'DEBIT', amount: amt, description: `تحصيل تأمين ${drNo}` },
              { account_id: depLiabAcc.id, direction: 'CREDIT', amount: amt, description: `التزام تأمين ${selBkgId}` }
            ]
          });
          if (!jRes.ok) return showErr(`HTTP ${jRes.code}: ${jRes.error}`);

          const opsList = getOps().slice();
          opsList.unshift({
            id: opId,
            unit_id: selUnit,
            booking_id: selBkgId,
            invoice_id: null,
            op_kind: 'DEPOSIT_IN',
            state: 'POSTED',
            channel: acc.account_kind === 'CASH' ? 'CASH' : (acc.account_kind === 'WALLET' ? 'WALLET' : 'BANK'),
            channel_account_id: acc.id,
            fund_account_id: acc.id,
            settlement_amount: M.fromUnits(M.toUnits(amt)),
            settlement_currency: selCurr,
            payment_purpose: 'SECURITY',
            effect_bucket: 'DEPOSIT',
            external_reference: extRef || drNo,
            voucher_no: drNo,
            description: note || `استلام تأمين تلفيات للحجز ${selBkgId}`,
            journal_id: jRes.journal_id,
            posted_at: postAt,
            created_actor: actor.userId,
            maker_user_id: actor.userId,
            row_version: 1
          });
          API.db.set('financial_operations', opsList);

          const docsList = getDocs().slice();
          const bkg = getBookingById(selBkgId);
          docsList.unshift({
            id: U.uid('DOC-DR'),
            unit_id: selUnit,
            booking_id: selBkgId,
            doc_kind: 'DEPOSIT_RECEIPT',
            document_no: drNo,
            state: 'ISSUED',
            currency_code: selCurr,
            total_amount: M.fromUnits(M.toUnits(amt)),
            issued_at: postAt,
            party_snapshot: { name: (bkg && bkg.customer_name) || '' },
            operation_id: opId,
            row_version: 1
          });
          API.db.set('documents', docsList);

          U.logAudit('deposit.received', 'financial_operation', opId, { booking_id: selBkgId, voucher_no: drNo, amount: amt, currency_code: selCurr });
          U.pushNotification('استلام تأمين تلفيات جديد', `تم إصدار سند التأمين ${drNo} بمبلغ ${M.fmt(amt, selCurr)} للحجز ${selBkgId}.`, 'info', PAGE_ID);
          UI.toast(`تم استلام التأمين وإصدار السند ${drNo}`, 'ok');
          close();
          rerender();
        });
      }
    });
  }

  function openDeductDamageModal(bookingId, curr, damageLineId) {
    const allUnposted = getDamageLinesEnriched(bookingId || undefined).filter(d => !d.posted_deduct && !d.pending_deduct);
    const candidates = curr ? allUnposted.filter(d => d.currency_code === curr) : allUnposted;

    if (!candidates.length) {
      UI.toast('لا توجد أضرار معتمدة غير مُرحّلة متاحة للاستقطاع حالياً.', 'warn');
      return;
    }

    let selDmgId = damageLineId && candidates.some(d => d.id === damageLineId) ? damageLineId : candidates[0].id;
    const getSelDmg = () => candidates.find(d => d.id === selDmgId) || candidates[0];

    const dmgOpts = candidates.map(d => ({
      value: d.id,
      label: `${d.id} (${d.work_order_id}) — ${d.description}`,
      meta: `${M.fmt(d.amount, d.currency_code)} · ${d.booking_id}`
    }));

    const buildInfo = (d) => {
      const row = calcBookingDepositRow(d.booking_id, d.currency_code, d.unit_id);
      return `
        <div class="m5d-dmg-card">
          <div><strong>البند:</strong> <span class="m5a-ltr">${esc(d.id)}</span> / <span class="m5a-ltr">${esc(d.work_order_id)}</span> (${esc(d.state)})</div>
          <div><strong>الحجز والعميل:</strong> ${esc(d.booking_id)} — ${esc(d.customer_name)}</div>
          <div><strong>قيمة الضرر المعتمد:</strong> <span class="m5a-ltr"><strong>${esc(M.fmt(d.amount, d.currency_code))}</strong></span></div>
          <div><strong>التأمين المحتجز المتاح للخصم:</strong> <span class="m5a-ltr">${esc(M.fmt(row.deposit_held, d.currency_code))}</span></div>
        </div>
      `;
    };

    const bodyHtml = `
      <div class="m5a-banner m5a-banner-warn">
        <span>يتطلب استقطاع الضرر <strong>إرفاق مرجع إثبات الضرر (<span class="m5a-ltr">DAMAGE_PROOF</span>)</strong> ويمر بدورة <strong>رقابة ثلاثية (SoD)</strong>: طلب (Maker) ← مراجعة مستقلة (Reviewer) ← تنفيذ مستقل (Executor) لترحيل قيد <strong>مدين 2120 / دائن 4210 تعويضات الأضرار</strong>.</span>
      </div>
      <div id="m5dDmgErr" class="m5d-err-box"></div>
      <div class="m5a-field">
        <label class="m5a-label">اختر بند الضرر المعتمد من شاشة التسليم (#15)</label>
        ${UI.ddHtml('dmg-line', dmgOpts, selDmgId, 'اختر بند الضرر...')}
      </div>
      <div id="m5dDmgPreview">${buildInfo(getSelDmg())}</div>
      <div class="m5a-field">
        <label class="m5a-label">مرجع إثبات الضرر (<span class="m5a-ltr">DAMAGE_PROOF</span>) — إلزامي *</label>
        <input type="text" class="m5a-input" id="m5dDmgProof" placeholder="مثال: PRF-WOL-408-IMG أو رابط محضر مصوّر">
      </div>
      <div class="m5a-field">
        <label class="m5a-label">ملاحظات / مبررات الاستقطاع</label>
        <textarea class="m5a-textarea" id="m5dDmgNote" placeholder="تفاصيل إضافية للمراجع المستقل..."></textarea>
      </div>
    `;

    UI.openModal({
      title: 'طلب استقطاع ضرر معتمد من التأمين (DEPOSIT_DEDUCT)',
      bodyHtml,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-danger" id="m5dDmgSubmitBtn">رفع طلب الاستقطاع للمراجعة</button>
      `,
      onMount(el, close) {
        UI.bindDropdowns(el, (id, val) => {
          if (id === 'dmg-line') {
            selDmgId = val;
            const prev = el.querySelector('#m5dDmgPreview');
            if (prev) prev.innerHTML = buildInfo(getSelDmg());
          }
        });

        const showErr = (msg) => {
          const box = el.querySelector('#m5dDmgErr');
          if (box) box.innerHTML = `<div class="m5a-banner m5a-banner-err">${esc(msg)}</div>`;
        };

        el.querySelector('#m5dDmgSubmitBtn').addEventListener('click', () => {
          const d = getSelDmg();
          const proof = (el.querySelector('#m5dDmgProof').value || '').trim();
          if (!proof) {
            return showErr('HTTP 422: مرجع إثبات الضرر (DAMAGE_PROOF) إلزامي قبل تقديم طلب الاستقطاع.');
          }
          const note = (el.querySelector('#m5dDmgNote').value || '').trim();
          const row = calcBookingDepositRow(d.booking_id, d.currency_code, d.unit_id);
          if (M.toUnits(d.amount) > M.toUnits(row.deposit_held)) {
            return showErr(`HTTP 409: مبلغ الضرر (${M.fmt(d.amount, d.currency_code)}) يتجاوز التأمين المحتجز المتاح (${M.fmt(row.deposit_held, d.currency_code)}).`);
          }

          const actor = U.currentActor();
          const opId = U.uid('OP-DDT');
          const approvalId = U.uid('AP-DDT');
          const digest = P5.sod.computeDigest({
            op_kind: 'DEPOSIT_DEDUCT',
            booking_id: d.booking_id,
            damage_line_id: d.id,
            amount: d.amount,
            currency_code: d.currency_code,
            damage_proof_ref: proof
          });

          const opsList = getOps().slice();
          opsList.unshift({
            id: opId,
            approval_id: approvalId,
            unit_id: d.unit_id,
            booking_id: d.booking_id,
            work_order_id: d.work_order_id,
            source_op_id: row.primary_source_op ? row.primary_source_op.id : null,
            op_kind: 'DEPOSIT_DEDUCT',
            state: 'AWAITING_APPROVAL',
            channel: 'INTERNAL',
            settlement_amount: d.amount,
            settlement_currency: d.currency_code,
            effect_bucket: 'DEPOSIT',
            damage_line_id: d.id,
            damage_proof_ref: proof,
            description: note || `استقطاع ضرر معتمد (${d.id}): ${d.description}`,
            subject_digest: digest,
            requested_by_user_id: actor.userId,
            maker_user_id: actor.userId,
            created_actor: actor.userId,
            created_at: U.nowIso(),
            decided_by_user_id: null,
            executed_by_user_id: null,
            posted_at: null,
            row_version: 1
          });
          API.db.set('financial_operations', opsList);

          U.logAudit('deposit.deduct_requested', 'financial_operation', opId, { booking_id: d.booking_id, damage_line_id: d.id, proof, amount: d.amount, currency_code: d.currency_code });
          U.pushNotification('طلب استقطاع ضرر من التأمين', `تم رفع طلب استقطاع ${M.fmt(d.amount, d.currency_code)} للبند ${d.id} بانتظار المراجعة المستقلة.`, 'warning', PAGE_ID);
          UI.toast('تم رفع طلب استقطاع الضرر للمراجعة الرباعية (SoD)', 'ok');
          close();
          state.tab = 'approvals';
          rerender();
        });
      }
    });
  }

  function openRefundRequestModal(row) {
    if (!row || row.net_refundable <= 0) {
      UI.toast('لا يوجد صافي قابل للاسترداد لهذا الحجز بهذه العملة.', 'warn');
      return;
    }
    const curr = row.currency_code;
    const accOpts = getTreasuryOptions(row.unit_id, curr);
    let selAccId = accOpts[0] ? accOpts[0].value : '';

    const bodyHtml = `
      <div class="m5d-formula-box">
        <div class="m5d-f-row"><span>التأمين المحتجز الحالي (<span class="m5a-ltr">deposit_held</span>):</span><strong class="m5a-ltr">${esc(M.fmt(row.deposit_held, curr))}</strong></div>
        <div class="m5d-f-row"><span>− محجوز لطلبات معلقة (<span class="m5a-ltr">reserved_pending</span>):</span><span class="m5a-ltr">${esc(M.fmt(row.reserved_pending, curr))}</span></div>
        <div class="m5d-f-row"><span>− أضرار معتمدة غير مُرحّلة (<span class="m5a-ltr">unposted_damages</span>):</span><span class="m5a-ltr">${esc(M.fmt(row.unposted_damages, curr))}</span></div>
        <div class="m5d-f-row"><span>− رصيد فواتير غير مدفوع (<span class="m5a-ltr">unpaid_balance</span>):</span><span class="m5a-ltr">${esc(M.fmt(row.unpaid_balance, curr))}</span></div>
        <div class="m5d-f-row m5d-f-total"><span>= الصافي القابل للاسترداد (<span class="m5a-ltr">net_refundable</span>):</span><strong class="m5a-ltr" style="color:#15803d;">${esc(M.fmt(row.net_refundable, curr))}</strong></div>
      </div>
      <div id="m5dRfdErr" class="m5d-err-box"></div>
      <div class="m5a-grid-2">
        <div class="m5a-field">
          <label class="m5a-label">الحجز والعميل</label>
          <input type="text" class="m5a-input" value="${esc(row.booking_id + ' — ' + row.customer_name)}" readonly>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">العملة (مقفلة لمنع خلط العملات)</label>
          <div class="m5d-curr-lock">🔒 <span class="m5a-ltr">${esc(curr)}</span> — ${esc(C.LABELS[curr] || curr)}</div>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">مبلغ الاسترداد المطلوب</label>
          <input type="number" step="0.01" min="0.01" max="${esc(row.net_refundable)}" class="m5a-input" id="m5dRfdAmt" value="${esc(row.net_refundable)}">
        </div>
        <div class="m5a-field">
          <label class="m5a-label">حساب الصرف (بنفس العملة ${esc(curr)})</label>
          ${UI.ddHtml('rfd-acc', accOpts, selAccId, 'لا يوجد حساب خزينة نشط')}
        </div>
      </div>
      <div class="m5a-field">
        <label class="m5a-label">سبب / ملاحظة طلب الاسترداد</label>
        <textarea class="m5a-textarea" id="m5dRfdNote" placeholder="إرجاع صافي تأمين التلفيات بعد إتمام محضر الاستلام والتسليم..."></textarea>
      </div>
    `;

    UI.openModal({
      title: `طلب استرداد تأمين (DEPOSIT_REFUND) — ${row.booking_id}`,
      bodyHtml,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5dRfdSubmitBtn">تقديم طلب الاسترداد للمراجعة</button>
      `,
      onMount(el, close) {
        UI.bindDropdowns(el, (id, val) => { if (id === 'rfd-acc') selAccId = val; });

        const showErr = (msg) => {
          const box = el.querySelector('#m5dRfdErr');
          if (box) box.innerHTML = `<div class="m5a-banner m5a-banner-err">${esc(msg)}</div>`;
        };

        el.querySelector('#m5dRfdSubmitBtn').addEventListener('click', () => {
          const amt = Number(el.querySelector('#m5dRfdAmt').value);
          if (!M.isValidPositive(amt)) return showErr('يرجى إدخال مبلغ استرداد موجب وصحيح.');
          if (M.toUnits(amt) > M.toUnits(row.net_refundable)) {
            return showErr(`HTTP 422: مبلغ الاسترداد (${M.fmt(amt, curr)}) يتجاوز الصافي القابل للاسترداد (${M.fmt(row.net_refundable, curr)}).`);
          }
          if (!selAccId) return showErr(`HTTP 409: لا يوجد حساب صرف نشط بعملة ${curr}.`);
          const acc = P5.accounts.get(selAccId);
          const cCheck = C.assertSame(acc.currency_code, curr);
          if (!cCheck.ok) return showErr(`HTTP ${cCheck.code}: ${cCheck.error}`);

          const lockCheck = P5.periodLock.assertOpen([acc.id], U.nowIso());
          if (!lockCheck.ok) return showErr(`HTTP ${lockCheck.code}: ${lockCheck.error}`);

          const actor = U.currentActor();
          const opId = U.uid('OP-DRF');
          const approvalId = U.uid('AP-DRF');
          const note = (el.querySelector('#m5dRfdNote').value || '').trim();
          const digest = P5.sod.computeDigest({
            op_kind: 'DEPOSIT_REFUND',
            booking_id: row.booking_id,
            amount: M.fromUnits(M.toUnits(amt)),
            currency_code: curr,
            fund_account_id: acc.id
          });

          const opsList = getOps().slice();
          opsList.unshift({
            id: opId,
            approval_id: approvalId,
            unit_id: row.unit_id,
            booking_id: row.booking_id,
            source_op_id: row.primary_source_op ? row.primary_source_op.id : null,
            op_kind: 'DEPOSIT_REFUND',
            state: 'AWAITING_APPROVAL',
            channel: acc.account_kind === 'CASH' ? 'CASH' : (acc.account_kind === 'WALLET' ? 'WALLET' : 'BANK'),
            channel_account_id: acc.id,
            fund_account_id: acc.id,
            settlement_amount: M.fromUnits(M.toUnits(amt)),
            settlement_currency: curr,
            effect_bucket: 'DEPOSIT',
            description: note || `استرداد صافي تأمين التلفيات للحجز ${row.booking_id}`,
            subject_digest: digest,
            requested_by_user_id: actor.userId,
            maker_user_id: actor.userId,
            created_actor: actor.userId,
            created_at: U.nowIso(),
            decided_by_user_id: null,
            executed_by_user_id: null,
            voucher_no: null,
            posted_at: null,
            row_version: 1
          });
          API.db.set('financial_operations', opsList);

          U.logAudit('deposit.refund_requested', 'financial_operation', opId, { booking_id: row.booking_id, amount: amt, currency_code: curr, fund_account_id: acc.id });
          U.pushNotification('طلب استرداد تأمين جديد', `تم تقديم طلب استرداد ${M.fmt(amt, curr)} للحجز ${row.booking_id} بانتظار المراجعة المستقلة.`, 'info', PAGE_ID);
          UI.toast('تم تقديم طلب الاسترداد وإدخاله طابور الرقابة الرباعية (Four-Eyes)', 'ok');
          close();
          state.tab = 'approvals';
          rerender();
        });
      }
    });
  }

  function openReviewDrawer(opId) {
    const op = getOps().find(o => o.id === opId);
    if (!op) return;
    const isDeduct = op.op_kind === 'DEPOSIT_DEDUCT';
    const curr = String(op.settlement_currency || op.currency_code || 'YER').toUpperCase();
    const row = calcBookingDepositRow(op.booking_id, curr, op.unit_id);
    const acc = op.fund_account_id ? P5.accounts.get(op.fund_account_id) : null;
    const actor = U.currentActor();
    const revCheck = P5.sod.assertReviewer(op, actor);
    const execCheck = P5.sod.assertExecutor(op, actor);

    const step1Cls = 'm5d-step-done';
    const step2Cls = op.decided_by_user_id ? 'm5d-step-done' : (op.state === 'AWAITING_APPROVAL' ? 'm5d-step-wait' : '');
    const step3Cls = op.executed_by_user_id ? 'm5d-step-done' : (op.state === 'APPROVED' ? 'm5d-step-wait' : '');

    const bodyHtml = `
      <div id="m5dDrwErr" class="m5d-err-box"></div>
      <div class="m5a-card" style="padding:12px 14px;display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <strong>${isDeduct ? 'طلب استقطاع ضرر من التأمين' : 'طلب استرداد تأمين للعميل'}</strong>
          ${opStateBadge(op.state)}
        </div>
        <div style="font-size:12.5px;color:#334155;">
          <div><strong>المعرّف:</strong> <span class="m5a-ltr">${esc(op.id)}</span> · <strong>البصمة:</strong> <span class="m5a-ltr">${esc(op.subject_digest || '—')}</span></div>
          <div><strong>الحجز / العميل:</strong> ${esc(op.booking_id)} — ${esc(row.customer_name)}</div>
          <div><strong>الفرع:</strong> ${esc(U.getBranchName(op.unit_id))}</div>
          <div><strong>المبلغ والعملة:</strong> <span class="m5a-ltr"><strong>${esc(M.fmt(op.settlement_amount || op.amount, curr))}</strong></span></div>
          ${isDeduct ? `<div><strong>بند الضرر:</strong> <span class="m5a-ltr">${esc(op.damage_line_id || '—')}</span> · <strong>إثبات الضرر:</strong> <span class="m5a-ltr">${esc(op.damage_proof_ref || 'مفقود')}</span></div>` : ''}
          ${!isDeduct ? `<div><strong>حساب الصرف:</strong> ${esc(acc ? `${acc.account_code} — ${acc.account_name}` : (op.fund_account_id || '—'))}</div>` : ''}
          ${op.voucher_no ? `<div><strong>رقم السند الصادر:</strong> <span class="m5a-ltr"><strong>${esc(op.voucher_no)}</strong></span></div>` : ''}
          <div><strong>الوصف:</strong> ${esc(op.description || '—')}</div>
        </div>
      </div>

      <div class="m5d-sod-steps">
        <div class="m5d-sod-step ${step1Cls}">
          <strong>1. المُعدّ (Maker)</strong>
          <div>${esc(U.getUserName(op.requested_by_user_id || op.maker_user_id || op.created_actor))}</div>
          <div style="color:#64748b;margin-top:2px;">${esc(String(op.created_at || '').slice(0, 10) || '—')}</div>
        </div>
        <div class="m5d-sod-step ${step2Cls}">
          <strong>2. المراجع (Reviewer)</strong>
          <div>${op.decided_by_user_id ? esc(U.getUserName(op.decided_by_user_id)) : 'بانتظار مراجع مستقل'}</div>
          <div style="color:#64748b;margin-top:2px;">${op.decided_at ? esc(String(op.decided_at).slice(0, 10)) : '—'}</div>
        </div>
        <div class="m5d-sod-step ${step3Cls}">
          <strong>3. المنفّذ (Executor)</strong>
          <div>${op.executed_by_user_id ? esc(U.getUserName(op.executed_by_user_id)) : (isDeduct ? 'ترحيل قيد 2120/4210' : 'صرف وإصدار RV-*')}</div>
          <div style="color:#64748b;margin-top:2px;">${op.posted_at ? esc(String(op.posted_at).slice(0, 10)) : '—'}</div>
        </div>
      </div>

      <div class="m5a-banner m5a-banner-info">
        <span>المستخدم الحالي: <strong>${esc(actor.name)}</strong> (${esc(actor.roleId)}). ${
          op.state === 'AWAITING_APPROVAL'
            ? (revCheck.ok ? 'مؤهل للمراجعة والاعتماد المستقل.' : `غير مؤهل للمراجعة: ${esc(revCheck.error)}`)
            : op.state === 'APPROVED'
              ? (execCheck.ok ? 'مؤهل للتنفيذ المستقل والترحيل.' : `غير مؤهل للتنفيذ: ${esc(execCheck.error)}`)
              : 'الطلب مكتمل أو مغلق.'
        }</span>
      </div>

      ${op.state === 'AWAITING_APPROVAL' ? `
        <div class="m5a-field">
          <label class="m5a-label">سبب الرفض (مطلوب فقط عند الرفض)</label>
          <textarea class="m5a-textarea" id="m5dRejReason" placeholder="اكتب مبرر الرفض عند الحاجة..."></textarea>
        </div>
      ` : ''}

      ${op.state === 'APPROVED' ? `
        <div class="m5a-field">
          <label class="m5a-label">تاريخ التنفيذ / الترحيل</label>
          <input type="date" class="m5a-input" id="m5dExecDate" value="${U.todayIso()}">
        </div>
      ` : ''}
    `;

    const footerBtns = [`<button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>`];
    if (op.state === 'AWAITING_APPROVAL') {
      footerBtns.push(`<button type="button" class="m5a-btn m5a-btn-danger" id="m5dRejectBtn">رفض</button>`);
      footerBtns.push(`<button type="button" class="m5a-btn m5a-btn-primary" id="m5dApproveBtn">اعتماد المراجعة (Four-Eyes)</button>`);
    } else if (op.state === 'APPROVED') {
      footerBtns.push(`<button type="button" class="m5a-btn m5a-btn-success" id="m5dExecBtn">${isDeduct ? 'تنفيذ وترحيل الاستقطاع' : 'تنفيذ الصرف وإصدار سند RV'}</button>`);
    } else if (op.state === 'POSTED') {
      footerBtns.push(`<button type="button" class="m5a-btn m5a-btn-primary" id="m5dPrintFromDrwBtn">🖨️ طباعة مخالصة A4</button>`);
    }

    UI.openDrawer({
      title: `فصل المهام والمراجعة الرباعية — ${op.id}`,
      bodyHtml,
      footerHtml: footerBtns.join(''),
      onMount(el, close) {
        const showErr = (msg) => {
          const box = el.querySelector('#m5dDrwErr');
          if (box) box.innerHTML = `<div class="m5a-banner m5a-banner-err">${esc(msg)}</div>`;
        };

        const approveBtn = el.querySelector('#m5dApproveBtn');
        if (approveBtn) {
          approveBtn.addEventListener('click', () => {
            const curOp = getOps().find(o => o.id === opId);
            if (!curOp) return;
            const check = P5.sod.assertReviewer(curOp, U.currentActor());
            if (!check.ok) {
              UI.toast(`HTTP ${check.code}: ${check.error}`, 'err');
              return showErr(`HTTP ${check.code}: ${check.error}`);
            }
            const actorNow = U.currentActor();
            const list = getOps().map(o => {
              if (o.id !== opId) return o;
              return Object.assign({}, o, {
                state: 'APPROVED',
                decided_by_user_id: actorNow.userId,
                reviewer_user_id: actorNow.userId,
                decided_at: U.nowIso(),
                row_version: (o.row_version || 1) + 1
              });
            });
            API.db.set('financial_operations', list);
            U.logAudit('deposit.approved', 'financial_operation', opId, { op_kind: curOp.op_kind, reviewer: actorNow.userId });
            UI.toast('تم اعتماد الطلب بنجاح (المراجعة المستقلة).', 'ok');
            close();
            rerender();
          });
        }

        const rejectBtn = el.querySelector('#m5dRejectBtn');
        if (rejectBtn) {
          rejectBtn.addEventListener('click', () => {
            const curOp = getOps().find(o => o.id === opId);
            if (!curOp) return;
            const check = P5.sod.assertReviewer(curOp, U.currentActor());
            if (!check.ok) {
              UI.toast(`HTTP ${check.code}: ${check.error}`, 'err');
              return showErr(`HTTP ${check.code}: ${check.error}`);
            }
            const reason = (el.querySelector('#m5dRejReason').value || '').trim();
            if (!reason) return showErr('يرجى كتابة سبب الرفض قبل المتابعة.');
            const actorNow = U.currentActor();
            const list = getOps().map(o => {
              if (o.id !== opId) return o;
              return Object.assign({}, o, {
                state: 'REJECTED',
                decided_by_user_id: actorNow.userId,
                decided_at: U.nowIso(),
                reject_reason: reason,
                row_version: (o.row_version || 1) + 1
              });
            });
            API.db.set('financial_operations', list);
            U.logAudit('deposit.rejected', 'financial_operation', opId, { op_kind: curOp.op_kind, reason });
            UI.toast('تم رفض الطلب وتحرير المبلغ المحجوز.', 'ok');
            close();
            rerender();
          });
        }

        const execBtn = el.querySelector('#m5dExecBtn');
        if (execBtn) {
          execBtn.addEventListener('click', () => {
            const curOp = getOps().find(o => o.id === opId);
            if (!curOp) return;
            const actorNow = U.currentActor();
            const exCheck = P5.sod.assertExecutor(curOp, actorNow);
            if (!exCheck.ok) {
              UI.toast(`HTTP ${exCheck.code}: ${exCheck.error}`, 'err');
              return showErr(`HTTP ${exCheck.code}: ${exCheck.error}`);
            }

            const execDate = (el.querySelector('#m5dExecDate') && el.querySelector('#m5dExecDate').value) || U.todayIso();
            const postAt = execDate + 'T12:00:00Z';
            const opCurr = String(curOp.settlement_currency || curOp.currency_code || 'YER').toUpperCase();
            const amt = curOp.settlement_amount != null ? curOp.settlement_amount : curOp.amount;
            const depLiabAcc = P5.accounts.ensureSystemAccount(curOp.unit_id, 'DEPOSIT_LIABILITY', opCurr);

            if (curOp.op_kind === 'DEPOSIT_DEDUCT') {
              if (!curOp.damage_proof_ref) {
                return showErr('HTTP 422: مرجع إثبات الضرر (DAMAGE_PROOF) مفقود.');
              }
              const dmgRecAcc = P5.accounts.ensureSystemAccount(curOp.unit_id, 'DAMAGE_RECOVERY', opCurr);
              const lck = P5.periodLock.assertOpen([depLiabAcc.id, dmgRecAcc.id], postAt);
              if (!lck.ok) {
                UI.toast(`HTTP ${lck.code}: ${lck.error}`, 'err');
                return showErr(`HTTP ${lck.code}: ${lck.error}`);
              }
              const jRes = P5.ledger.postJournal({
                operation_id: curOp.id,
                op_kind: 'DEPOSIT_DEDUCT',
                unit_id: curOp.unit_id,
                booking_id: curOp.booking_id,
                currency_code: opCurr,
                posted_at: postAt,
                idempotency_key: `DDT-EXEC-${curOp.id}`,
                description: `استقطاع ضرر معتمد ${curOp.damage_line_id} من التأمين`,
                lines: [
                  { account_id: depLiabAcc.id, direction: 'DEBIT', amount: amt, description: `تخفيض التزام التأمين — ${curOp.damage_line_id}` },
                  { account_id: dmgRecAcc.id, direction: 'CREDIT', amount: amt, description: `تعويض أضرار — إثبات ${curOp.damage_proof_ref}` }
                ]
              });
              if (!jRes.ok) return showErr(`HTTP ${jRes.code}: ${jRes.error}`);

              const list = getOps().map(o => {
                if (o.id !== opId) return o;
                return Object.assign({}, o, {
                  state: 'POSTED',
                  executed_by_user_id: actorNow.userId,
                  journal_id: jRes.journal_id,
                  posted_at: postAt,
                  row_version: (o.row_version || 1) + 1
                });
              });
              API.db.set('financial_operations', list);
              U.logAudit('deposit.deduct_posted', 'financial_operation', opId, { booking_id: curOp.booking_id, amount: amt, currency_code: opCurr, journal_id: jRes.journal_id });
              UI.toast(`تم ترحيل استقطاع الضرر (${M.fmt(amt, opCurr)}) بنجاح.`, 'ok');
              close();
              rerender();
            } else {
              // DEPOSIT_REFUND execution
              const balCheck = P5.accounts.assertSufficientBalance(curOp.fund_account_id, opCurr, amt);
              if (!balCheck.ok) {
                UI.toast(`HTTP ${balCheck.code}: ${balCheck.error}`, 'err');
                return showErr(`HTTP ${balCheck.code}: ${balCheck.error}`);
              }
              const lck = P5.periodLock.assertOpen([curOp.fund_account_id, depLiabAcc.id], postAt);
              if (!lck.ok) {
                UI.toast(`HTTP ${lck.code}: ${lck.error}`, 'err');
                return showErr(`HTTP ${lck.code}: ${lck.error}`);
              }
              const rvNo = P5.ops.nextDocNo('RV', curOp.unit_id);
              const jRes = P5.ledger.postJournal({
                operation_id: curOp.id,
                op_kind: 'DEPOSIT_REFUND',
                unit_id: curOp.unit_id,
                booking_id: curOp.booking_id,
                currency_code: opCurr,
                posted_at: postAt,
                idempotency_key: `DRF-EXEC-${curOp.id}`,
                description: `صرف استرداد تأمين ${rvNo} للحجز ${curOp.booking_id}`,
                lines: [
                  { account_id: depLiabAcc.id, direction: 'DEBIT', amount: amt, description: `رد التزام التأمين ${rvNo}` },
                  { account_id: curOp.fund_account_id, direction: 'CREDIT', amount: amt, description: `صرف استرداد تأمين ${rvNo}` }
                ]
              });
              if (!jRes.ok) return showErr(`HTTP ${jRes.code}: ${jRes.error}`);

              const list = getOps().map(o => {
                if (o.id !== opId) return o;
                return Object.assign({}, o, {
                  state: 'POSTED',
                  executed_by_user_id: actorNow.userId,
                  voucher_no: rvNo,
                  journal_id: jRes.journal_id,
                  posted_at: postAt,
                  row_version: (o.row_version || 1) + 1
                });
              });
              API.db.set('financial_operations', list);

              const docsList = getDocs().slice();
              const bkg = getBookingById(curOp.booking_id);
              docsList.unshift({
                id: U.uid('DOC-RV'),
                unit_id: curOp.unit_id,
                booking_id: curOp.booking_id,
                doc_kind: 'REFUND_VOUCHER',
                document_no: rvNo,
                state: 'ISSUED',
                currency_code: opCurr,
                total_amount: M.fromUnits(M.toUnits(amt)),
                issued_at: postAt,
                party_snapshot: { name: (bkg && bkg.customer_name) || '' },
                operation_id: curOp.id,
                row_version: 1
              });
              API.db.set('documents', docsList);

              U.logAudit('deposit.refund_executed', 'financial_operation', opId, { booking_id: curOp.booking_id, voucher_no: rvNo, amount: amt, currency_code: opCurr });
              U.pushNotification('تنفيذ استرداد تأمين', `تم إصدار سند الاسترداد ${rvNo} بمبلغ ${M.fmt(amt, opCurr)} للحجز ${curOp.booking_id}.`, 'info', PAGE_ID);
              UI.toast(`تم تنفيذ الصرف وإصدار سند الاسترداد ${rvNo}`, 'ok');
              close();
              rerender();
            }
          });
        }

        const prBtn = el.querySelector('#m5dPrintFromDrwBtn');
        if (prBtn) {
          prBtn.addEventListener('click', () => {
            openSettlementVoucher(row, op);
          });
        }
      }
    });
  }

  function openSettlementVoucher(row, focusOp) {
    const curr = row.currency_code;
    const voucherNo = (focusOp && focusOp.voucher_no) ||
      (row.refund_posted_ops[0] && row.refund_posted_ops[0].voucher_no) ||
      (row.deposit_ins[0] && row.deposit_ins[0].voucher_no) ||
      `CLR-${row.booking_id}-${curr}`;

    const makerName = focusOp ? U.getUserName(focusOp.requested_by_user_id || focusOp.maker_user_id || focusOp.created_actor)
      : (row.deposit_ins[0] ? U.getUserName(row.deposit_ins[0].created_actor) : 'المحاسب');
    const revName = focusOp ? U.getUserName(focusOp.decided_by_user_id || focusOp.reviewer_user_id)
      : (row.deduct_posted_ops[0] ? U.getUserName(row.deduct_posted_ops[0].decided_by_user_id) : 'المراجع المستقل');
    const execName = focusOp ? U.getUserName(focusOp.executed_by_user_id)
      : (row.refund_posted_ops[0] ? U.getUserName(row.refund_posted_ops[0].executed_by_user_id) : 'أمين الصندوق');

    const tableRows = [];
    row.deposit_ins.forEach(o => {
      tableRows.push([
        esc(o.voucher_no || o.id),
        'تحصيل تأمين تلفيات (DEPOSIT_IN)',
        esc(String(o.posted_at || '').slice(0, 10)),
        `<span class="m5a-ltr">+${esc(M.fmt(o.settlement_amount || o.amount, curr))}</span>`
      ]);
    });
    row.deduct_posted_ops.forEach(o => {
      tableRows.push([
        esc(o.damage_line_id || o.id),
        `استقطاع ضرر معتمد (إثبات: ${esc(o.damage_proof_ref || '—')})`,
        esc(String(o.posted_at || '').slice(0, 10)),
        `<span class="m5a-ltr" style="color:#b91c1c;">−${esc(M.fmt(o.settlement_amount || o.amount, curr))}</span>`
      ]);
    });
    row.refund_posted_ops.forEach(o => {
      tableRows.push([
        esc(o.voucher_no || o.id),
        'صرف استرداد تأمين للعميل (DEPOSIT_REFUND)',
        esc(String(o.posted_at || '').slice(0, 10)),
        `<span class="m5a-ltr" style="color:#15803d;">−${esc(M.fmt(o.settlement_amount || o.amount, curr))}</span>`
      ]);
    });

    const summaryHtml = `
      <div class="m5d-formula-box" style="margin:10px 0;">
        <div class="m5d-f-row"><span>إجمالي التأمين المستلم (<span class="m5a-ltr">DR-*</span>):</span><strong class="m5a-ltr">${esc(M.fmt(row.deposit_in_total, curr))}</strong></div>
        <div class="m5d-f-row"><span>إجمالي المستقطع للأضرار الموثّقة:</span><span class="m5a-ltr">${esc(M.fmt(row.deducted_posted, curr))}</span></div>
        <div class="m5d-f-row"><span>إجمالي المسترد بسندات <span class="m5a-ltr">RV-*</span>:</span><span class="m5a-ltr">${esc(M.fmt(row.refunded_posted, curr))}</span></div>
        <div class="m5d-f-row"><span>أضرار معتمدة غير مُرحّلة / رصيد فاتورة غير مدفوع:</span><span class="m5a-ltr">${esc(M.fmt(M.add(row.unposted_damages, row.unpaid_balance), curr))}</span></div>
        <div class="m5d-f-row m5d-f-total"><span>الرصيد المتبقي القابل للاسترداد:</span><strong class="m5a-ltr">${row.has_deficit ? `عجز ${esc(M.fmt(row.deficit_amount, curr))}` : esc(M.fmt(row.net_refundable, curr))}</strong></div>
      </div>
    `;

    const orgName = (getDb().org && getDb().org.legal_name) || 'مؤسسة مراسيم للقاعات والمناسبات';
    const html = `
      <div class="m5a-print-sheet">
        <div class="m5a-print-head">
          <div>
            <h2 class="m5a-print-title">مخالصة تأمين وسند استرداد A4</h2>
            <div style="font-size:12px;color:#475569;">${esc(orgName)} · ${esc(U.getBranchName(row.unit_id))}</div>
          </div>
          <div style="text-align:left;font-size:12px;">
            <div><strong>المرجع:</strong> <span class="m5a-ltr">${esc(voucherNo)}</span></div>
            <div><strong>التاريخ:</strong> <span class="m5a-ltr">${esc(U.todayIso())}</span></div>
            <div><strong>العملة:</strong> <span class="m5a-ltr">${esc(curr)}</span></div>
          </div>
        </div>
        <div class="m5a-print-meta">
          <div><strong>رقم الحجز:</strong> <span class="m5a-ltr">${esc(row.booking_id)}</span> (${esc(row.booking_no)})</div>
          <div><strong>اسم العميل:</strong> ${esc(row.customer_name)}</div>
          <div><strong>المناسبة / القاعة:</strong> ${esc(row.event_title)} — ${esc(row.hall_name)}</div>
          <div><strong>رقم الهاتف:</strong> <span class="m5a-ltr">${esc(row.customer_phone || '—')}</span></div>
        </div>
        ${summaryHtml}
        <table class="m5a-table" style="border:1px solid #cbd5e1;margin-top:10px;">
          <thead><tr><th>المرجع</th><th>البيان</th><th>التاريخ</th><th>المبلغ (${esc(curr)})</th></tr></thead>
          <tbody>
            ${tableRows.length ? tableRows.map(r => `<tr>${r.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')
              : `<tr><td colspan="4" style="text-align:center;color:#64748b;">لا توجد حركات مُرحّلة بعد</td></tr>`}
          </tbody>
        </table>
        <div style="margin-top:12px;font-size:12px;color:#334155;">
          يقرّ العميل باستلام كامل صافي التأمين المستحق وفق بنود العقد ومحضر الاستلام والتسليم دون أي خلط بين العملات، وتُعدّ هذه المخالصة سارية ومعتمدة فور استكمال التوقيعات الأربعة أدناه.
        </div>
        <div class="m5d-sig-4">
          <div><div><strong>المُعدّ (Maker)</strong></div><div>${esc(makerName)}</div><div class="m5d-sig-line">التوقيع والتاريخ</div></div>
          <div><div><strong>المراجع المستقل (Reviewer)</strong></div><div>${esc(revName)}</div><div class="m5d-sig-line">التوقيع والختم</div></div>
          <div><div><strong>المنفّذ / أمين الصندوق (Executor)</strong></div><div>${esc(execName)}</div><div class="m5d-sig-line">التوقيع والختم</div></div>
          <div><div><strong>العميل / المستلم (Customer)</strong></div><div>${esc(row.customer_name)}</div><div class="m5d-sig-line">التوقيع والبصمة</div></div>
        </div>
      </div>
    `;

    P5.print.printHtml(html, `مخالصة تأمين وسند استرداد A4 — ${row.booking_id}`);
  }

  // =========================================================================
  // 5. Render Helpers (Tabs: Ledger, Approvals, Damages, History)
  // =========================================================================
  function matchesSearch(haystack, q) {
    if (!q) return true;
    return U.normalizeArabic(haystack).includes(U.normalizeArabic(q));
  }

  function renderLedgerTab(rows) {
    const filtered = rows.filter(r => {
      if (state.currency !== 'ALL' && r.currency_code !== state.currency) return false;
      if (state.status === 'DEFICIT' && !r.has_deficit) return false;
      if (state.status === 'PENDING' && r.reserved_pending <= 0) return false;
      if (state.status === 'DAMAGES' && r.unposted_damages <= 0 && r.deducted_posted <= 0) return false;
      if (state.status === 'REFUNDABLE' && r.net_refundable <= 0) return false;
      if (!matchesSearch(`${r.booking_id} ${r.booking_no} ${r.customer_name} ${r.hall_name} ${r.event_title}`, state.search)) return false;
      return true;
    });

    if (!filtered.length) {
      return `<div class="m5a-empty">لا توجد سجلات تأمين مطابقة لمعايير البحث والتصفية الحالية.</div>`;
    }

    return `
      <div class="m5a-table-wrap">
        <table class="m5a-table">
          <thead>
            <tr>
              <th>الحجز / العميل</th>
              <th>العملة</th>
              <th>التأمين المحتجز</th>
              <th>الأضرار المعتمدة</th>
              <th>رصيد غير مدفوع</th>
              <th>محجوز قيد الاعتماد</th>
              <th>مسترد (<span class="m5a-ltr">RV-*</span>)</th>
              <th>توزيع التأمين وصافي الاسترداد</th>
              <th>إجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map(r => `
              <tr>
                <td>
                  <div><strong class="m5a-ltr">${esc(r.booking_id)}</strong> · ${esc(r.customer_name)}</div>
                  <div class="m5d-sub-line">${esc(U.getBranchName(r.unit_id))} · ${esc(r.event_title)}</div>
                </td>
                <td>${UI.badge(r.currency_code, r.currency_code === 'YER' ? 'info' : (r.currency_code === 'SAR' ? 'ok' : 'warn'))}</td>
                <td>
                  <div class="m5d-num-strong m5a-ltr">${esc(M.fmt(r.deposit_held, r.currency_code))}</div>
                  <div class="m5d-sub-line">أصل: <span class="m5a-ltr">${esc(M.fmt(r.deposit_in_total, r.currency_code))}</span></div>
                </td>
                <td>
                  <div class="m5a-ltr" style="color:${r.total_approved_damages > 0 ? '#b91c1c' : '#64748b'};font-weight:700;">${esc(M.fmt(r.total_approved_damages, r.currency_code))}</div>
                  ${r.unposted_damages > 0 ? `<div class="m5d-sub-line" style="color:#b91c1c;">غير مُرحّل: ${esc(M.fmt(r.unposted_damages, r.currency_code))}</div>` : (r.deducted_posted > 0 ? `<div class="m5d-sub-line" style="color:#166534;">مُرحّل: ${esc(M.fmt(r.deducted_posted, r.currency_code))}</div>` : '')}
                </td>
                <td><span class="m5a-ltr" style="color:${r.unpaid_balance > 0 ? '#b45309' : '#64748b'};font-weight:700;">${esc(M.fmt(r.unpaid_balance, r.currency_code))}</span></td>
                <td><span class="m5a-ltr" style="color:${r.reserved_pending > 0 ? '#1d4ed8' : '#64748b'};font-weight:700;">${esc(M.fmt(r.reserved_pending, r.currency_code))}</span></td>
                <td><span class="m5a-ltr" style="color:${r.refunded_posted > 0 ? '#15803d' : '#64748b'};font-weight:700;">${esc(M.fmt(r.refunded_posted, r.currency_code))}</span></td>
                <td>${renderStackedBar(r)}</td>
                <td>
                  <div class="m5d-row-actions">
                    <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-m5d-refund="${esc(r.key)}" ${r.net_refundable <= 0 ? 'disabled title="لا يوجد صافي قابل للاسترداد"' : ''}>طلب استرداد</button>
                    <button type="button" class="m5a-kebab-btn" data-m5d-kebab="${esc(r.key)}" aria-label="إجراءات إضافية">⋮</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderApprovalsTab(effBranch) {
    const list = getOps().filter(o => {
      if (o.op_kind !== 'DEPOSIT_REFUND' && o.op_kind !== 'DEPOSIT_DEDUCT') return false;
      if (effBranch && effBranch !== 'ALL' && o.unit_id !== effBranch) return false;
      if (state.currency !== 'ALL' && String(o.settlement_currency || o.currency_code || '').toUpperCase() !== state.currency) return false;
      if (!PENDING_STATES.includes(o.state)) return false;
      return matchesSearch(`${o.id} ${o.booking_id} ${o.damage_line_id || ''} ${o.description || ''}`, state.search);
    });

    if (!list.length) {
      return `<div class="m5a-empty">لا توجد طلبات استرداد أو استقطاع أضرار معلقة بانتظار المراجعة أو التنفيذ.</div>`;
    }

    return `
      <div class="m5a-table-wrap">
        <table class="m5a-table">
          <thead>
            <tr>
              <th>الطلب والنوع</th>
              <th>الحجز / الفرع</th>
              <th>المبلغ والعملة</th>
              <th>المُعدّ / المراجع</th>
              <th>الحالة</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(o => {
              const curr = String(o.settlement_currency || o.currency_code || 'YER').toUpperCase();
              const isDeduct = o.op_kind === 'DEPOSIT_DEDUCT';
              return `
                <tr>
                  <td>
                    <div><strong class="m5a-ltr">${esc(o.id)}</strong></div>
                    <div class="m5d-sub-line">${isDeduct ? `استقطاع ضرر (${esc(o.damage_line_id || '—')})` : 'طلب استرداد تأمين (DEPOSIT_REFUND)'}</div>
                  </td>
                  <td>
                    <div><strong class="m5a-ltr">${esc(o.booking_id)}</strong></div>
                    <div class="m5d-sub-line">${esc(U.getBranchName(o.unit_id))}</div>
                  </td>
                  <td><strong class="m5a-ltr">${esc(M.fmt(o.settlement_amount || o.amount, curr))}</strong></td>
                  <td>
                    <div class="m5d-sub-line">المُعدّ: ${esc(U.getUserName(o.requested_by_user_id || o.maker_user_id || o.created_actor))}</div>
                    <div class="m5d-sub-line">المراجع: ${o.decided_by_user_id ? esc(U.getUserName(o.decided_by_user_id)) : '—'}</div>
                  </td>
                  <td>${opStateBadge(o.state)}</td>
                  <td>
                    <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-m5d-review="${esc(o.id)}">
                      ${o.state === 'AWAITING_APPROVAL' ? 'مراجعة رباعية' : 'تنفيذ مستقل'}
                    </button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderDamagesTab(effBranch) {
    const list = getDamageLinesEnriched().filter(d => {
      if (effBranch && effBranch !== 'ALL' && d.unit_id !== effBranch) return false;
      if (state.currency !== 'ALL' && d.currency_code !== state.currency) return false;
      return matchesSearch(`${d.id} ${d.work_order_id} ${d.booking_id} ${d.customer_name} ${d.description}`, state.search);
    });

    if (!list.length) {
      return `<div class="m5a-empty">لا توجد بنود أضرار معتمدة من محاضر التسليم (#15) مطابقة للتصفية.</div>`;
    }

    return `
      <div class="m5a-table-wrap">
        <table class="m5a-table">
          <thead>
            <tr>
              <th>بند الضرر / محضر التسليم</th>
              <th>الحجز / العميل</th>
              <th>الوصف</th>
              <th>قيمة الضرر</th>
              <th>حالة الاستقطاع المالي</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(d => {
              let statusHtml = UI.badge('بانتظار الاستقطاع', 'warn');
              if (d.posted_deduct) statusHtml = UI.badge('مُرحّل (4210 تعويضات)', 'ok');
              else if (d.pending_deduct) statusHtml = opStateBadge(d.pending_deduct.state);

              return `
                <tr>
                  <td>
                    <div><strong class="m5a-ltr">${esc(d.id)}</strong></div>
                    <div class="m5d-sub-line"><span class="m5a-ltr">${esc(d.work_order_id)}</span> · ${esc(d.state)}</div>
                  </td>
                  <td>
                    <div><strong class="m5a-ltr">${esc(d.booking_id)}</strong></div>
                    <div class="m5d-sub-line">${esc(d.customer_name)} · ${esc(U.getBranchName(d.unit_id))}</div>
                  </td>
                  <td>
                    <div>${esc(d.description)}</div>
                    ${d.note ? `<div class="m5d-sub-line">${esc(d.note)}</div>` : ''}
                  </td>
                  <td><strong class="m5a-ltr" style="color:#b91c1c;">${esc(M.fmt(d.amount, d.currency_code))}</strong></td>
                  <td>${statusHtml}</td>
                  <td>
                    ${d.posted_deduct ? `
                      <button type="button" class="m5a-btn m5a-btn-sm" data-m5d-review="${esc(d.posted_deduct.id)}">عرض القيد</button>
                    ` : d.pending_deduct ? `
                      <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-m5d-review="${esc(d.pending_deduct.id)}">فتح المراجعة</button>
                    ` : `
                      <button type="button" class="m5a-btn m5a-btn-danger m5a-btn-sm" data-m5d-deduct="${esc(d.id)}" data-m5d-bkg="${esc(d.booking_id)}" data-m5d-curr="${esc(d.currency_code)}">استقطاع من التأمين</button>
                    `}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderHistoryTab(effBranch) {
    const list = getOps().filter(o => {
      if (o.op_kind !== 'DEPOSIT_IN' && o.op_kind !== 'DEPOSIT_DEDUCT' && o.op_kind !== 'DEPOSIT_REFUND') return false;
      if (effBranch && effBranch !== 'ALL' && o.unit_id !== effBranch) return false;
      if (state.currency !== 'ALL' && String(o.settlement_currency || o.currency_code || '').toUpperCase() !== state.currency) return false;
      return matchesSearch(`${o.id} ${o.voucher_no || ''} ${o.booking_id || ''} ${o.damage_proof_ref || ''} ${o.description || ''}`, state.search);
    });

    if (!list.length) {
      return `<div class="m5a-empty">لا توجد حركات تأمينات أو سندات استرداد مسجّلة.</div>`;
    }

    const kindLabel = (k) => {
      if (k === 'DEPOSIT_IN') return 'قبض تأمين (DR-*)';
      if (k === 'DEPOSIT_DEDUCT') return 'استقطاع ضرر (4210)';
      if (k === 'DEPOSIT_REFUND') return 'استرداد تأمين (RV-*)';
      return k;
    };

    return `
      <div class="m5a-table-wrap">
        <table class="m5a-table">
          <thead>
            <tr>
              <th>السند / المرجع</th>
              <th>النوع</th>
              <th>الحجز</th>
              <th>المبلغ والعملة</th>
              <th>التاريخ</th>
              <th>الحالة</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(o => {
              const curr = String(o.settlement_currency || o.currency_code || 'YER').toUpperCase();
              return `
                <tr>
                  <td>
                    <div><strong class="m5a-ltr">${esc(o.voucher_no || o.id)}</strong></div>
                    <div class="m5d-sub-line">${esc(o.damage_proof_ref ? `إثبات: ${o.damage_proof_ref}` : (o.external_reference || ''))}</div>
                  </td>
                  <td>${esc(kindLabel(o.op_kind))}</td>
                  <td><strong class="m5a-ltr">${esc(o.booking_id || '—')}</strong></td>
                  <td><strong class="m5a-ltr">${esc(M.fmt(o.settlement_amount || o.amount, curr))}</strong></td>
                  <td><span class="m5a-ltr">${esc(String(o.posted_at || o.created_at || '').slice(0, 10) || '—')}</span></td>
                  <td>${opStateBadge(o.state)}</td>
                  <td>
                    <div class="m5d-row-actions">
                      <button type="button" class="m5a-btn m5a-btn-sm" data-m5d-review="${esc(o.id)}">التفاصيل</button>
                      ${o.booking_id && o.state === 'POSTED' ? `<button type="button" class="m5a-btn m5a-btn-sm" data-m5d-print-op="${esc(o.id)}">🖨️ A4</button>` : ''}
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // =========================================================================
  // 6. Main Render & Event Binding
  // =========================================================================
  function render(mount, ctx) {
    injectStyles();
    activeMount = mount;
    activeCtx = ctx || null;

    const navParams = U.consumeNavParams(PAGE_ID);
    if (navParams && navParams.tab) state.tab = navParams.tab;
    if (navParams && navParams.search) state.search = navParams.search;

    const effBranch = U.resolveEffectiveBranch(ctx, state.branch);
    const kpis = computeKpis(effBranch, state.currency);
    const rows = buildLedgerRows(effBranch);
    const rowMap = new Map(rows.map(r => [r.key, r]));

    const pendingApprovalsCount = getOps().filter(o =>
      (o.op_kind === 'DEPOSIT_REFUND' || o.op_kind === 'DEPOSIT_DEDUCT') &&
      PENDING_STATES.includes(o.state) &&
      (effBranch === 'ALL' || o.unit_id === effBranch)
    ).length;

    const unpostedDamagesCount = getDamageLinesEnriched().filter(d =>
      !d.posted_deduct && !d.pending_deduct &&
      (effBranch === 'ALL' || d.unit_id === effBranch)
    ).length;

    const branchOpts = [{ value: '', label: 'الفرع النشط (افتراضي)' }, { value: 'ALL', label: 'جميع الفروع' }]
      .concat(U.getBranches().map(b => ({ value: b.id, label: b.name || b.label || b.id })));

    const currOpts = [{ value: 'ALL', label: 'كل العملات (معزولة)' }]
      .concat(C.SUPPORTED.map(c => ({ value: c, label: `${c} — ${C.LABELS[c] || c}` })));

    const statusOpts = [
      { value: 'ALL', label: 'جميع الحالات' },
      { value: 'REFUNDABLE', label: 'قابل للاسترداد' },
      { value: 'DAMAGES', label: 'بها أضرار' },
      { value: 'PENDING', label: 'طلبات معلقة' },
      { value: 'DEFICIT', label: 'عجز تأمين' }
    ];

    let tabHtml = '';
    if (state.tab === 'ledger') tabHtml = renderLedgerTab(rows);
    else if (state.tab === 'approvals') tabHtml = renderApprovalsTab(effBranch);
    else if (state.tab === 'damages') tabHtml = renderDamagesTab(effBranch);
    else tabHtml = renderHistoryTab(effBranch);

    mount.innerHTML = `
      <div class="m5d-wrap">
        <div class="m5d-head">
          <div class="m5d-title-block">
            <h2>التأمينات والاسترداد</h2>
            <p>دفتر تأمينات التلفيات حسب الحجز والعملة، ربط حي بمحاضر الأضرار (#15)، ورقابة رباعية على الاستقطاع والاسترداد.</p>
          </div>
          <div class="m5d-actions">
            <button type="button" class="m5a-btn" id="m5dBtnDeduct">⚠ استقطاع ضرر معتمد</button>
            <button type="button" class="m5a-btn m5a-btn-primary" id="m5dBtnNewDep">+ تسجيل تأمين (DR-*)</button>
          </div>
        </div>

        <div class="m5d-kpis">
          <div class="m5d-kpi" style="--m5d-accent:#1e40af;">
            <div class="m5d-kpi-head">
              <span class="m5d-kpi-label">تأمينات التلفيات المحتجزة</span>
              <span class="m5d-kpi-code m5a-ltr">DEPOSIT_LIABILITY</span>
            </div>
            <div>${C.renderChips(kpis.held, '0')}</div>
            <div class="m5d-kpi-sub">حساب 2120 معزول لكل عملة (دون دمج)</div>
          </div>

          <div class="m5d-kpi" style="--m5d-accent:#dc2626;">
            <div class="m5d-kpi-head">
              <span class="m5d-kpi-label">المستقطع لتعويض الأضرار</span>
              <span class="m5d-kpi-code m5a-ltr">DAMAGE_RECOVERY</span>
            </div>
            <div>${C.renderChips(kpis.damages, '0')}</div>
            <div class="m5d-kpi-sub">${kpis.deductCount} عملية استقطاع مُرحّلة (حساب 4210)</div>
          </div>

          <div class="m5d-kpi" style="--m5d-accent:#2563eb;">
            <div class="m5d-kpi-head">
              <span class="m5d-kpi-label">طلبات استرداد معلقة</span>
              <span class="m5d-kpi-code">SoD</span>
            </div>
            <div>${C.renderChips(kpis.pending, '0')}</div>
            <div class="m5d-kpi-sub">${kpis.pendCount} طلب بانتظار المراجعة أو التنفيذ</div>
          </div>

          <div class="m5d-kpi" style="--m5d-accent:#16a34a;">
            <div class="m5d-kpi-head">
              <span class="m5d-kpi-label">إجمالي التأمينات المستردة</span>
              <span class="m5d-kpi-code m5a-ltr">RV-*</span>
            </div>
            <div>${C.renderChips(kpis.refunded, '0')}</div>
            <div class="m5d-kpi-sub">${kpis.rfdCount} سند استرداد صادر ومُرحّل</div>
          </div>
        </div>

        <div class="m5a-tabs" role="tablist">
          <button type="button" class="m5a-tab ${state.tab === 'ledger' ? 'm5a-tab-active' : ''}" data-m5d-tab="ledger">
            <span>دفتر التأمينات حسب الحجز</span>
            <span class="m5a-tab-count">${rows.length}</span>
          </button>
          <button type="button" class="m5a-tab ${state.tab === 'approvals' ? 'm5a-tab-active' : ''}" data-m5d-tab="approvals">
            <span>الموافقات والتنفيذ (SoD)</span>
            <span class="m5a-tab-count">${pendingApprovalsCount}</span>
          </button>
          <button type="button" class="m5a-tab ${state.tab === 'damages' ? 'm5a-tab-active' : ''}" data-m5d-tab="damages">
            <span>الأضرار المعتمدة (#15)</span>
            <span class="m5a-tab-count">${unpostedDamagesCount}</span>
          </button>
          <button type="button" class="m5a-tab ${state.tab === 'history' ? 'm5a-tab-active' : ''}" data-m5d-tab="history">
            <span>السجل والسندات</span>
          </button>
        </div>

        <div class="m5a-toolbar">
          <input type="text" class="m5a-search" id="m5dSearch" placeholder="بحث برقم الحجز، اسم العميل، بند الضرر أو السند..." value="${esc(state.search)}">
          ${UI.ddHtml('flt-branch', branchOpts, state.branch, 'الفرع النشط')}
          ${UI.ddHtml('flt-curr', currOpts, state.currency, 'كل العملات')}
          ${state.tab === 'ledger' ? UI.ddHtml('flt-status', statusOpts, state.status, 'جميع الحالات') : ''}
        </div>

        ${state.tab === 'ledger' ? `
          <div class="m5d-legend">
            <strong>مفتاح شريط التوزيع:</strong>
            <span class="m5d-leg-item"><span class="m5d-dot m5d-dot-dmg"></span>أضرار وتلفيات</span>
            <span class="m5d-leg-item"><span class="m5d-dot m5d-dot-unp"></span>رصيد غير مدفوع</span>
            <span class="m5d-leg-item"><span class="m5d-dot m5d-dot-pnd"></span>استرداد قيد الاعتماد</span>
            <span class="m5d-leg-item"><span class="m5d-dot m5d-dot-rfd"></span>مسترد (RV-*)</span>
            <span class="m5d-leg-item"><span class="m5d-dot m5d-dot-net"></span>صافي قابل للاسترداد</span>
          </div>
        ` : ''}

        <div class="m5a-card">
          ${tabHtml}
        </div>
      </div>
    `;

    // Bind top actions
    const newDepBtn = mount.querySelector('#m5dBtnNewDep');
    if (newDepBtn) newDepBtn.addEventListener('click', () => openRecordDepositModal());

    const dmgBtn = mount.querySelector('#m5dBtnDeduct');
    if (dmgBtn) dmgBtn.addEventListener('click', () => openDeductDamageModal());

    // Bind tabs
    mount.querySelectorAll('[data-m5d-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.tab = btn.getAttribute('data-m5d-tab');
        rerender();
      });
    });

    // Bind search
    const searchEl = mount.querySelector('#m5dSearch');
    if (searchEl) {
      let timer = null;
      searchEl.addEventListener('input', () => {
        state.search = searchEl.value;
        clearTimeout(timer);
        timer = setTimeout(() => {
          const card = mount.querySelector('.m5a-card');
          if (!card) return;
          if (state.tab === 'ledger') card.innerHTML = renderLedgerTab(rows);
          else if (state.tab === 'approvals') card.innerHTML = renderApprovalsTab(effBranch);
          else if (state.tab === 'damages') card.innerHTML = renderDamagesTab(effBranch);
          else card.innerHTML = renderHistoryTab(effBranch);
          bindDynamicActions(card, rowMap);
        }, 120);
      });
    }

    // Bind custom dropdowns
    UI.bindDropdowns(mount, (id, val) => {
      if (id === 'flt-branch') state.branch = val;
      else if (id === 'flt-curr') state.currency = val;
      else if (id === 'flt-status') state.status = val;
      rerender();
    });

    bindDynamicActions(mount, rowMap);
  }

  function bindDynamicActions(root, rowMap) {
    root.querySelectorAll('[data-m5d-refund]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-m5d-refund');
        const r = rowMap.get(key);
        if (r) openRefundRequestModal(r);
      });
    });

    root.querySelectorAll('[data-m5d-kebab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = btn.getAttribute('data-m5d-kebab');
        const r = rowMap.get(key);
        if (!r) return;
        const items = [
          {
            label: '➕ تسجيل دفعة تأمين إضافية (DR-*)',
            onClick: () => openRecordDepositModal(r.booking_id, r.currency_code)
          },
          {
            label: '⚠ استقطاع ضرر معتمد (#15)',
            disabled: !r.unposted_damage_lines.length,
            title: !r.unposted_damage_lines.length ? 'لا توجد أضرار معتمدة غير مُرحّلة لهذا الحجز' : '',
            onClick: () => openDeductDamageModal(r.booking_id, r.currency_code, r.unposted_damage_lines[0] && r.unposted_damage_lines[0].id)
          },
          {
            label: '↩ طلب استرداد صافي التأمين',
            disabled: r.net_refundable <= 0,
            onClick: () => openRefundRequestModal(r)
          },
          {
            label: '🖨️ مخالصة تأمين وسند استرداد A4',
            onClick: () => openSettlementVoucher(r, null)
          }
        ];
        UI.openKebab(btn, items);
      });
    });

    root.querySelectorAll('[data-m5d-review]').forEach(btn => {
      btn.addEventListener('click', () => {
        openReviewDrawer(btn.getAttribute('data-m5d-review'));
      });
    });

    root.querySelectorAll('[data-m5d-deduct]').forEach(btn => {
      btn.addEventListener('click', () => {
        openDeductDamageModal(
          btn.getAttribute('data-m5d-bkg'),
          btn.getAttribute('data-m5d-curr'),
          btn.getAttribute('data-m5d-deduct')
        );
      });
    });

    root.querySelectorAll('[data-m5d-print-op]').forEach(btn => {
      btn.addEventListener('click', () => {
        const op = getOps().find(o => o.id === btn.getAttribute('data-m5d-print-op'));
        if (!op || !op.booking_id) return;
        const curr = String(op.settlement_currency || op.currency_code || 'YER').toUpperCase();
        const r = calcBookingDepositRow(op.booking_id, curr, op.unit_id);
        openSettlementVoucher(r, op);
      });
    });
  }

  API.registerScreen(PAGE_ID, render);
})(window);
