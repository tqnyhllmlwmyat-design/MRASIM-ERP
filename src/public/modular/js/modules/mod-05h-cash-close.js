(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P5 = global.MRASIM_P5;
  if (!API || !P5) return;

  const STYLE_ID = 'mrasim-mod-05h-style';
  const SCREEN_ID = 'cash-close';

  const DENOMINATIONS = {
    YER: [1000, 500, 250, 200, 100, 50, 20, 10, 5],
    SAR: [500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.25],
    USD: [100, 50, 20, 10, 5, 2, 1, 0.25]
  };

  const OP_KIND_LABELS = {
    OPENING_BALANCE: 'رصيد افتتاحي',
    CUSTOMER_PAY: 'تحصيل عميل',
    DEPOSIT_IN: 'استلام تأمين',
    APPLY_UNAPPLIED: 'تطبيق رصيد عميل',
    DIRECT_EXPENSE: 'مصروف مباشر',
    CUSTOMER_REFUND: 'استرداد عميل',
    DEPOSIT_REFUND: 'رد تأمين',
    DEPOSIT_DEDUCT: 'استقطاع ضرر',
    SUPPLIER_PAYOUT: 'صرف مورد',
    SUPPLIER_ADVANCE: 'مقدم مورد',
    SUPPLIER_ACCRUAL: 'استحقاق مورد',
    STAFF_ADVANCE: 'صرف عهدة موظف',
    STAFF_SETTLEMENT: 'تسوية عهدة',
    INTERNAL_TRANSFER: 'تحويل داخلي',
    CASH_SHORT_OVER: 'تسوية فرق جرد (5310)',
    REVERSAL: 'قيد عكسي',
    MANUAL_ADJUST: 'قيد يدوي'
  };

  const state = {
    tab: 'ready',
    search: '',
    currencyFilter: 'ALL',
    lastCtx: null,
    lastRoot: null
  };

  // =========================================================================
  // 1. Scoped Styles (m5h- prefix only)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      .m5h-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m5h-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
      .m5h-title-box { display: flex; flex-direction: column; gap: 3px; }
      .m5h-title { font-size: 20px; font-weight: 800; color: var(--text, #0f172a); margin: 0; }
      .m5h-subtitle { font-size: 12.5px; color: var(--text-muted, #64748b); }
      .m5h-header-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

      .m5h-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
      .m5h-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m5h-kpi-label { font-size: 12px; font-weight: 700; color: var(--text-muted, #64748b); display: flex; align-items: center; justify-content: space-between; }
      .m5h-kpi-val { font-size: 22px; font-weight: 800; color: var(--text, #0f172a); line-height: 1.2; }
      .m5h-kpi-sub { font-size: 11.5px; color: var(--text-muted, #64748b); }
      .m5h-kpi-chips { display: flex; flex-wrap: wrap; gap: 6px; }

      .m5h-chip { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: #f1f5f9; color: #0f172a; border: 1px solid #e2e8f0; }
      .m5h-chip-yer { background: #eff6ff; color: #1d4ed8; border-color: #bfdbfe; }
      .m5h-chip-sar { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
      .m5h-chip-usd { background: #fefce8; color: #a16207; border-color: #fde68a; }
      .m5h-chip-err { background: #fef2f2; color: #991b1b; border-color: #fecaca; }

      .m5h-tabs { display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--border, #e2e8f0); padding-bottom: 8px; }
      .m5h-tab { border: 1px solid var(--border, #e2e8f0); background: var(--surface, #fff); color: var(--text-muted, #475569); border-radius: 10px; padding: 8px 14px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; font-family: inherit; transition: .15s; }
      .m5h-tab:hover { background: #f8fafc; color: #0f172a; }
      .m5h-tab.m5h-tab-active { background: var(--primary, #1e40af); color: #fff; border-color: var(--primary, #1e40af); }
      .m5h-tab-badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: rgba(15,23,42,.08); }
      .m5h-tab.m5h-tab-active .m5h-tab-badge { background: rgba(255,255,255,.22); color: #fff; }
      .m5h-tab-badge-warn { background: #fef3c7; color: #92400e; }

      .m5h-toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 11px 14px; }
      .m5h-search { flex: 1 1 220px; min-width: 180px; border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 12px; font-size: 13px; font-family: inherit; background: #fff; color: #0f172a; }
      .m5h-search:focus { outline: none; border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,.12); }

      .m5h-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; overflow: hidden; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m5h-card-head { padding: 12px 16px; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
      .m5h-card-title { font-size: 14px; font-weight: 800; color: #0f172a; margin: 0; }
      .m5h-table-wrap { width: 100%; overflow-x: auto; }
      .m5h-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      .m5h-table th { text-align: right; padding: 10px 12px; background: #f8fafc; color: #475569; font-weight: 700; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
      .m5h-table td { padding: 10px 12px; border-bottom: 1px solid #f1f5f9; color: #0f172a; vertical-align: middle; }
      .m5h-table tbody tr:hover { background: #f8fafc; }
      .m5h-ltr { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; display: inline-block; }
      .m5h-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
      .m5h-num-neg { color: #b91c1c; font-weight: 800; }
      .m5h-num-pos { color: #15803d; font-weight: 800; }
      .m5h-num-zero { color: #475569; font-weight: 700; }
      .m5h-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }

      /* Wizard */
      .m5h-wiz { display: flex; flex-direction: column; gap: 14px; }
      .m5h-wiz-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
      .m5h-field { display: flex; flex-direction: column; gap: 5px; }
      .m5h-label { font-size: 12px; font-weight: 700; color: #334155; }
      .m5h-input, .m5h-textarea { border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 11px; font-size: 13px; font-family: inherit; color: #0f172a; background: #fff; width: 100%; box-sizing: border-box; }
      .m5h-textarea { min-height: 70px; resize: vertical; }
      .m5h-switch-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 13px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; }
      .m5h-switch-info { display: flex; flex-direction: column; gap: 2px; }
      .m5h-switch-title { font-size: 13px; font-weight: 700; color: #0f172a; }
      .m5h-switch-desc { font-size: 11.5px; color: #64748b; }
      .m5h-toggle { position: relative; width: 44px; height: 24px; border-radius: 999px; background: #cbd5e1; border: none; cursor: pointer; transition: .18s; flex-shrink: 0; }
      .m5h-toggle.m5h-on { background: #1e40af; }
      .m5h-toggle::after { content: ''; position: absolute; top: 3px; right: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: .18s; box-shadow: 0 1px 2px rgba(0,0,0,.2); }
      .m5h-toggle.m5h-on::after { right: 23px; }

      .m5h-mode-tabs { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden; background: #f8fafc; }
      .m5h-mode-btn { border: none; background: transparent; padding: 6px 14px; font-size: 12px; font-weight: 700; color: #475569; cursor: pointer; font-family: inherit; }
      .m5h-mode-btn.m5h-mode-active { background: #1e40af; color: #fff; }

      .m5h-denom-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; padding: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; }
      .m5h-denom-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; background: #fff; border: 1px solid #e2e8f0; border-radius: 9px; padding: 6px 8px; }
      .m5h-denom-val { font-size: 12px; font-weight: 800; color: #1e40af; min-width: 44px; }
      .m5h-denom-qty { width: 64px; border: 1px solid #cbd5e1; border-radius: 7px; padding: 4px 6px; font-size: 12.5px; text-align: center; font-family: inherit; }

      .m5h-recon-box { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 8px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 12px; }
      .m5h-recon-item { display: flex; flex-direction: column; gap: 3px; background: #fff; border: 1px solid #e2e8f0; border-radius: 9px; padding: 8px 10px; }
      .m5h-recon-lbl { font-size: 11px; color: #64748b; font-weight: 700; }
      .m5h-recon-num { font-size: 14px; font-weight: 800; color: #0f172a; }
      .m5h-recon-item.m5h-recon-hl { background: #eff6ff; border-color: #bfdbfe; }
      .m5h-recon-item.m5h-recon-err { background: #fef2f2; border-color: #fecaca; }
      .m5h-recon-item.m5h-recon-ok { background: #f0fdf4; border-color: #bbf7d0; }

      /* Print Additions */
      .m5h-print-recon { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 12px 0; }
      .m5h-print-rbox { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
      .m5h-print-rbox-lbl { font-size: 11px; color: #475569; font-weight: 700; margin-bottom: 3px; }
      .m5h-print-rbox-val { font-size: 13.5px; font-weight: 800; color: #0f172a; }
      .m5h-print-var-row { background: #fef2f2 !important; font-weight: 700; }
      .m5h-print-var-box { margin: 10px 0; padding: 9px 12px; border: 1px solid #fca5a5; background: #fef2f2; border-radius: 8px; font-size: 12px; color: #7f1d1d; }
      .m5h-print-var-box.m5h-ok-box { border-color: #86efac; background: #f0fdf4; color: #14532d; }
      .m5h-print-dual-sig { display: grid; grid-template-columns: repeat(2, 1fr); gap: 24px; margin-top: 24px; padding-top: 14px; border-top: 1px dashed #94a3b8; font-size: 12px; text-align: center; }
      .m5h-print-sig-name { font-weight: 800; color: #0f172a; margin-top: 4px; }
      .m5h-print-sig-role { font-size: 11px; color: #64748b; }
      .m5h-print-sig-line { margin-top: 30px; border-top: 1px solid #475569; padding-top: 4px; font-weight: 700; }
    `;
    document.head.appendChild(st);
  }

  // =========================================================================
  // 2. Helpers
  // =========================================================================
  const esc = P5.util.esc;
  const fmt = (v, c) => P5.money.fmt(v, c);
  const fmtSigned = (v, c) => P5.money.fmtSigned(v, c);

  function getDb() { return API.db.getAll(); }
  function getCloses() {
    const db = getDb();
    return Array.isArray(db.cash_closes) ? db.cash_closes : [];
  }
  function getDocs() {
    const db = getDb();
    return Array.isArray(db.documents) ? db.documents : [];
  }

  function effectiveBranch(ctx) {
    return P5.util.resolveEffectiveBranch(ctx || state.lastCtx, '');
  }

  function filterByBranch(rows, branchId) {
    if (!branchId || branchId === 'ALL') return rows;
    return rows.filter(r => r.unit_id === branchId);
  }

  function datePart(iso) {
    return iso ? String(iso).slice(0, 10) : '';
  }

  function toFromIso(dateStr) {
    if (!dateStr) return '';
    return dateStr.length === 10 ? (dateStr + 'T00:00:00Z') : dateStr;
  }

  function toToIso(dateStr) {
    if (!dateStr) return '';
    return dateStr.length === 10 ? (dateStr + 'T23:59:59Z') : dateStr;
  }

  function nextCloseId(unitId) {
    const bCode = P5.util.getBranchCode(unitId);
    const yr = new Date().getFullYear();
    const stem = `CC-${bCode}-${yr}-`;
    let maxSeq = 0;
    getCloses().forEach(c => {
      const id = String(c.id || '');
      if (id.startsWith(stem)) {
        const n = parseInt(id.slice(stem.length), 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    });
    return stem + String(maxSeq + 1).padStart(3, '0');
  }

  function nextApprovalId() {
    let maxSeq = 500;
    getCloses().forEach(c => {
      const m = String(c.approval_id || '').match(/^AP-(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxSeq) maxSeq = n;
      }
    });
    return 'AP-' + (maxSeq + 1);
  }

  function computePeriodFigures(accountId, fromDate, toDate) {
    const stmt = P5.ledger.accountStatement(accountId, fromDate, toDate);
    return {
      opening: stmt.opening || 0,
      inflows: stmt.total_dr || 0,
      outflows: stmt.total_cr || 0,
      expected: P5.money.sub(P5.money.add(stmt.opening || 0, stmt.total_dr || 0), stmt.total_cr || 0),
      rows: stmt.rows || [],
      account: stmt.account
    };
  }

  function rerender() {
    if (state.lastRoot) render(state.lastRoot, state.lastCtx);
  }

  function getLastClosedForAccount(accountId) {
    const closed = getCloses()
      .filter(c => c.account_id === accountId && c.state === 'CLOSED')
      .sort((a, b) => String(b.period_to || '').localeCompare(String(a.period_to || '')));
    return closed[0] || null;
  }

  // =========================================================================
  // 3. KPI Computations (Strictly Currency-Isolated)
  // =========================================================================
  function computeKpis(branchId) {
    const allCloses = filterByBranch(getCloses(), branchId);
    const pending = allCloses.filter(c => c.state === 'PENDING_APPROVAL');
    const closed = allCloses.filter(c => c.state === 'CLOSED');
    const cashAccounts = filterByBranch(P5.accounts.list({ kind: 'CASH' }), branchId);

    // Net variance per currency from posted 5310 ledger entries OR closed records
    const db = getDb();
    const entries = Array.isArray(db.ledger_entries) ? db.ledger_entries : [];
    const varianceByCurr = { YER: 0, SAR: 0, USD: 0 };
    const unitSet = new Set(cashAccounts.map(a => a.unit_id));

    entries.forEach(e => {
      if (e.account_kind !== 'CASH_SHORT_OVER') return;
      if (branchId && branchId !== 'ALL' && e.unit_id !== branchId) return;
      if (branchId === 'ALL' && unitSet.size && !unitSet.has(e.unit_id) && e.unit_id) {
        // still include valid branch entries
      }
      const c = String(e.currency_code || 'YER').toUpperCase();
      if (!(c in varianceByCurr)) varianceByCurr[c] = 0;
      // Debit 5310 = shortage (negative impact on cash), Credit 5310 = overage (positive impact on cash)
      const u = P5.money.toUnits(e.amount);
      varianceByCurr[c] += (e.direction === 'DEBIT' ? -u : u);
    });

    const netVar = {};
    Object.keys(varianceByCurr).forEach(c => {
      netVar[c] = P5.money.fromUnits(varianceByCurr[c]);
    });

    // Pending variance preview per currency (for awareness)
    const pendingVar = {};
    pending.forEach(p => {
      const c = p.currency_code || 'YER';
      pendingVar[c] = P5.money.add(pendingVar[c] || 0, p.variance || 0);
    });

    // Locked cash boxes
    const lockedBoxIds = new Set();
    P5.periodLock.getClosedRanges().forEach(r => {
      const acc = P5.accounts.get(r.account_id);
      if (!acc || acc.account_kind !== 'CASH') return;
      if (branchId && branchId !== 'ALL' && acc.unit_id !== branchId) return;
      lockedBoxIds.add(acc.id);
    });

    return {
      pendingCount: pending.length,
      closedCount: closed.length,
      netVar,
      pendingVar,
      lockedBoxesCount: lockedBoxIds.size,
      totalCashBoxes: cashAccounts.length
    };
  }

  function renderCurrencyVarianceChips(map) {
    const currs = P5.currency.SUPPORTED;
    return `<div class="m5h-kpi-chips">${currs.map(c => {
      const val = map[c] || 0;
      const cls = P5.money.toUnits(val) < 0 ? 'm5h-chip-err' : (c === 'YER' ? 'm5h-chip-yer' : (c === 'SAR' ? 'm5h-chip-sar' : 'm5h-chip-usd'));
      return `<span class="m5h-chip ${cls}"><span class="m5h-ltr">${esc(fmtSigned(val, c))}</span></span>`;
    }).join('')}</div>`;
  }

  // =========================================================================
  // 4. Print Template (Fixed A4 Arabic CASH_STATEMENT)
  // =========================================================================
  function openCashStatementPrint(rec) {
    if (!rec) return;
    const acc = P5.accounts.get(rec.account_id);
    const fromDate = datePart(rec.period_from);
    const toDate = datePart(rec.period_to);
    const stmt = P5.ledger.accountStatement(rec.account_id, fromDate, toDate);
    const curr = rec.currency_code || (acc ? acc.currency_code : 'YER');
    const docNo = rec.document_no || rec.id;
    const branchName = P5.util.getBranchName(rec.unit_id);

    const opening = rec.opening_balance != null ? rec.opening_balance : stmt.opening;
    const inflows = rec.period_inflows != null ? rec.period_inflows : stmt.total_dr;
    const outflows = rec.period_outflows != null ? rec.period_outflows : stmt.total_cr;
    const expected = rec.expected_balance != null ? rec.expected_balance : P5.money.sub(P5.money.add(opening, inflows), outflows);
    const counted = rec.counted_amount != null ? rec.counted_amount : expected;
    const variance = rec.variance != null ? rec.variance : P5.money.sub(counted, expected);
    const varUnits = P5.money.toUnits(variance);

    const summaryHtml = `
      <div class="m5h-print-recon">
        <div class="m5h-print-rbox">
          <div class="m5h-print-rbox-lbl">الرصيد الافتتاحي</div>
          <div class="m5h-print-rbox-val"><span class="m5h-ltr">${esc(fmt(opening, curr))}</span></div>
        </div>
        <div class="m5h-print-rbox">
          <div class="m5h-print-rbox-lbl">إجمالي الوارد (مدين +)</div>
          <div class="m5h-print-rbox-val" style="color:#15803d;"><span class="m5h-ltr">+${esc(fmt(inflows, curr))}</span></div>
        </div>
        <div class="m5h-print-rbox">
          <div class="m5h-print-rbox-lbl">إجمالي الصادر (دائن -)</div>
          <div class="m5h-print-rbox-val" style="color:#b91c1c;"><span class="m5h-ltr">-${esc(fmt(outflows, curr))}</span></div>
        </div>
        <div class="m5h-print-rbox">
          <div class="m5h-print-rbox-lbl">الرصيد الدفتري المتوقع</div>
          <div class="m5h-print-rbox-val"><span class="m5h-ltr">${esc(fmt(expected, curr))}</span></div>
        </div>
        <div class="m5h-print-rbox" style="background:#eff6ff;border-color:#bfdbfe;">
          <div class="m5h-print-rbox-lbl">الجرد الفعلي المعدود</div>
          <div class="m5h-print-rbox-val" style="color:#1e40af;"><span class="m5h-ltr">${esc(fmt(counted, curr))}</span></div>
        </div>
        <div class="m5h-print-rbox" style="${varUnits !== 0 ? 'background:#fef2f2;border-color:#fca5a5;' : 'background:#f0fdf4;border-color:#86efac;'}">
          <div class="m5h-print-rbox-lbl">فرق الجرد (5310)</div>
          <div class="m5h-print-rbox-val" style="color:${varUnits < 0 ? '#991b1b' : (varUnits > 0 ? '#92400e' : '#166534')};"><span class="m5h-ltr">${esc(fmtSigned(variance, curr))}</span></div>
        </div>
      </div>
      ${varUnits !== 0 ? `
        <div class="m5h-print-var-box">
          <strong>تسوية فرق جرد الصندوق (حساب 5310 — فروق جرد الصناديق):</strong>
          ${varUnits < 0
            ? `عجز نقدي بمبلغ <span class="m5h-ltr">${esc(fmt(Math.abs(variance), curr))}</span> — القيد التلقائي: مدين 5310 / دائن ${esc(acc ? acc.account_code : rec.account_id)}`
            : `زيادة نقدية بمبلغ <span class="m5h-ltr">${esc(fmt(Math.abs(variance), curr))}</span> — القيد التلقائي: مدين ${esc(acc ? acc.account_code : rec.account_id)} / دائن 5310`}
          ${rec.variance_journal_id ? ` · مرجع القيد: <span class="m5h-ltr">${esc(rec.variance_journal_id)}</span>` : ''}
          ${rec.reason ? `<div style="margin-top:4px;"><strong>السبب الموثق:</strong> ${esc(rec.reason)}</div>` : ''}
        </div>
      ` : `
        <div class="m5h-print-var-box m5h-ok-box">
          <strong>نتيجة المطابقة:</strong> الصندوق مطابق تماماً للرصيد الدفتري — لا يوجد فرق جرد (5310 = 0).
          ${rec.reason ? ` (${esc(rec.reason)})` : ''}
        </div>
      `}
      <div style="font-size:12px;font-weight:800;margin:12px 0 6px;color:#0f172a;">كشف حركات الصندوق التفصيلي خلال الفترة (${esc(fromDate)} ← ${esc(toDate)}) — ${stmt.rows.length} حركة</div>
    `;

    // Build full ledger rows
    const tableRows = stmt.rows.map(r => {
      const dt = datePart(r.posted_at);
      const isDr = r.direction === 'DEBIT';
      const opLbl = OP_KIND_LABELS[r.op_kind] || r.op_kind || '—';
      const isVar = r.op_kind === 'CASH_SHORT_OVER';
      return [
        `<span class="m5a-ltr">${esc(dt)}</span>`,
        `<span class="m5a-ltr m5h-mono">${esc(r.journal_id || r.operation_id || '—')}</span>`,
        isVar ? `<strong>${esc(opLbl)}</strong>` : esc(opLbl),
        esc(r.description || '—'),
        isDr ? `<span class="m5a-ltr" style="color:#15803d;font-weight:700;">${esc(fmt(r.amount, curr))}</span>` : '—',
        !isDr ? `<span class="m5a-ltr" style="color:#b91c1c;font-weight:700;">${esc(fmt(r.amount, curr))}</span>` : '—',
        `<span class="m5a-ltr" style="font-weight:700;">${esc(fmt(r.running_balance, curr))}</span>`
      ];
    });

    // Append explicit 5310 variance line if not already present inside stmt.rows
    const hasVarRow = stmt.rows.some(r => r.op_kind === 'CASH_SHORT_OVER' && (!rec.variance_journal_id || r.journal_id === rec.variance_journal_id));
    if (varUnits !== 0 && !hasVarRow) {
      const isShort = varUnits < 0;
      tableRows.push([
        `<span class="m5a-ltr">${esc(toDate)}</span>`,
        `<span class="m5a-ltr m5h-mono">${esc(rec.variance_journal_id || '5310-AUTO')}</span>`,
        `<strong style="color:#991b1b;">فرق جرد (5310)</strong>`,
        `<strong>${isShort ? 'عجز نقدي (مدين 5310 / دائن الصندوق)' : 'زيادة نقدية (مدين الصندوق / دائن 5310)'}</strong>${rec.reason ? ' — ' + esc(rec.reason) : ''}`,
        !isShort ? `<span class="m5a-ltr" style="color:#15803d;font-weight:800;">${esc(fmt(Math.abs(variance), curr))}</span>` : '—',
        isShort ? `<span class="m5a-ltr" style="color:#b91c1c;font-weight:800;">${esc(fmt(Math.abs(variance), curr))}</span>` : '—',
        `<span class="m5a-ltr" style="font-weight:800;">${esc(fmt(counted, curr))}</span>`
      ]);
    }

    const db = getDb();
    const orgName = (db.org && db.org.legal_name) || 'مؤسسة مراسيم للقاعات والمناسبات';
    const cashierName = P5.util.getUserName(rec.maker_user_id);
    const reviewerName = rec.reviewer_user_id ? P5.util.getUserName(rec.reviewer_user_id) : '— (بانتظار الاعتماد)';
    const cols = ['التاريخ', 'مرجع القيد', 'نوع العملية', 'البيان', 'وارد (مدين)', 'صادر (دائن)', 'الرصيد التراكمي'];

    const html = `
      <div class="m5a-print-sheet">
        <div class="m5a-print-head">
          <div>
            <h2 class="m5a-print-title">كشف إقفال صندوق رسمي (CASH STATEMENT)</h2>
            <div style="font-size:12px;color:#475569;">${esc(orgName)} · ${esc(branchName)}</div>
          </div>
          <div style="text-align:left;font-size:12px;">
            <div><strong>رقم الكشف:</strong> <span class="m5a-ltr">${esc(docNo)}</span></div>
            <div><strong>رمز الإقفال:</strong> <span class="m5a-ltr">${esc(rec.id)}</span></div>
            <div><strong>تاريخ الإصدار:</strong> <span class="m5a-ltr">${esc(datePart(rec.decided_at || rec.created_at || P5.util.todayIso()))}</span></div>
            <div><strong>العملة:</strong> ${esc(curr)} (${esc(P5.currency.LABELS[curr] || curr)})</div>
          </div>
        </div>
        <div class="m5a-print-meta">
          <div><strong>الصندوق النقدي:</strong> ${esc(acc ? acc.account_name : rec.account_id)}</div>
          <div><strong>رمز الحساب:</strong> <span class="m5a-ltr">${esc(acc ? acc.account_code : rec.account_id)}</span></div>
          <div><strong>الفترة المغلقة:</strong> <span class="m5a-ltr">${esc(fromDate)}</span> ← <span class="m5a-ltr">${esc(toDate)}</span></div>
          <div><strong>الحالة / القفل:</strong> ${rec.state === 'CLOSED' ? 'معتمد ومغلق (قفل V46.3 فعّال 409)' : 'بانتظار الاعتماد (Four-Eyes)'} · ${rec.blind_mode ? 'جرد أعمى' : 'جرد ظاهر'}</div>
        </div>
        ${summaryHtml}
        <table class="m5a-table" style="border:1px solid #cbd5e1;">
          <thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>
            ${tableRows.length ? tableRows.map(r => `<tr>${r.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')
              : `<tr><td colspan="${cols.length}" style="text-align:center;color:#64748b;padding:18px;">لا توجد حركات مسجلة في هذه الفترة</td></tr>`}
          </tbody>
        </table>
        <div style="margin-top:10px;font-size:11px;color:#475569;">
          ملاحظة رقابية: هذا الكشف الصادر (CS-*) يفعّل قفل الفترة (V46.3 Period Lock) ويمنع أي ترحيل أو عكس قيد بأثر رجعي داخل نطاق [${esc(fromDate)} ← ${esc(toDate)}].
        </div>
        <div class="m5h-print-dual-sig">
          <div>
            <div class="m5h-print-sig-role">الطرف الأول — أمين الصندوق / المُعدّ (Maker)</div>
            <div class="m5h-print-sig-name">${esc(cashierName)}</div>
            <div class="m5h-print-sig-line">التوقيع والختم</div>
          </div>
          <div>
            <div class="m5h-print-sig-role">الطرف الثاني — المراجع المستقل (Independent Reviewer)</div>
            <div class="m5h-print-sig-name">${esc(reviewerName)}</div>
            <div class="m5h-print-sig-line">التوقيع والختم</div>
          </div>
        </div>
      </div>
    `;

    P5.print.printHtml(html, `كشف إقفال الصندوق — ${docNo}`);
  }

  // =========================================================================
  // 5. Blind / Counted Cash-Close Wizard
  // =========================================================================
  function openCloseWizard(preselectedAccountId) {
    const branchId = effectiveBranch();
    const cashAccounts = P5.accounts.list({ kind: 'CASH', unit_id: branchId === 'ALL' ? undefined : branchId, activeOnly: true });
    if (!cashAccounts.length) {
      P5.ui.toast('لا توجد صناديق نقدية نشطة متاحة ضمن نطاق الفرع الحالي.', 'warn');
      return;
    }

    const defaultAcc = cashAccounts.find(a => a.id === preselectedAccountId) || cashAccounts[0];
    const lastClosed = getLastClosedForAccount(defaultAcc.id);
    const defaultFrom = lastClosed ? nextDayIso(datePart(lastClosed.period_to)) : P5.util.todayIso();
    const defaultTo = P5.util.todayIso();

    const wiz = {
      accountId: defaultAcc.id,
      fromDate: defaultFrom,
      toDate: defaultTo,
      blindMode: true,
      revealed: false,
      countMode: 'manual', // 'manual' | 'denom'
      manualAmount: '',
      denomCounts: {},
      reason: ''
    };

    const ddOpts = cashAccounts.map(a => ({
      value: a.id,
      label: `${a.account_name}`,
      meta: `${a.account_code} · ${a.currency_code}`
    }));

    const modal = P5.ui.openModal({
      title: 'معالج إقفال الصندوق (جرد أعمى / محسوب)',
      size: 'lg',
      bodyHtml: `<div class="m5h-wiz" id="m5hWizBody"></div>`,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn" id="m5hWizRevealBtn" style="display:none;">كشف الرصيد الدفتري ومقارنة الفارق</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5hWizSubmitBtn">إرسال طلب الإقفال للاعتماد (Four-Eyes)</button>
      `,
      onMount(el, close) {
        const bodyEl = el.querySelector('#m5hWizBody');
        const revealBtn = el.querySelector('#m5hWizRevealBtn');
        const submitBtn = el.querySelector('#m5hWizSubmitBtn');

        function currentAcc() {
          return P5.accounts.get(wiz.accountId) || defaultAcc;
        }

        function currentCounted() {
          const acc = currentAcc();
          const curr = acc.currency_code || 'YER';
          if (wiz.countMode === 'denom') {
            const denoms = DENOMINATIONS[curr] || DENOMINATIONS.YER;
            let totalU = 0;
            denoms.forEach(d => {
              const q = parseInt(wiz.denomCounts[String(d)] || '0', 10);
              if (Number.isFinite(q) && q > 0) {
                totalU += P5.money.toUnits(d) * q;
              }
            });
            return { hasValue: totalU > 0 || Object.values(wiz.denomCounts).some(v => v !== '' && v != null), amount: P5.money.fromUnits(totalU) };
          }
          const raw = String(wiz.manualAmount || '').trim();
          if (raw === '') return { hasValue: false, amount: 0 };
          const u = P5.money.toUnits(raw);
          if (!Number.isFinite(u) || u < 0) return { hasValue: false, amount: NaN };
          return { hasValue: true, amount: P5.money.fromUnits(u) };
        }

        function renderWiz() {
          const acc = currentAcc();
          const curr = acc.currency_code || 'YER';
          const fromIso = toFromIso(wiz.fromDate);
          const toIso = toToIso(wiz.toDate);
          const invalidRange = !wiz.fromDate || !wiz.toDate || wiz.fromDate > wiz.toDate;
          const overlap = invalidRange ? { ok: true } : P5.periodLock.hasOverlap(acc.id, fromIso, toIso);
          const figs = invalidRange ? { opening: 0, inflows: 0, outflows: 0, expected: 0, rows: [] } : computePeriodFigures(acc.id, wiz.fromDate, wiz.toDate);
          const cnt = currentCounted();
          const variance = cnt.hasValue && Number.isFinite(cnt.amount) ? P5.money.sub(cnt.amount, figs.expected) : 0;
          const varUnits = P5.money.toUnits(variance);
          const showExpected = !wiz.blindMode || wiz.revealed;

          const denoms = DENOMINATIONS[curr] || DENOMINATIONS.YER;

          bodyEl.innerHTML = `
            <div class="m5h-wiz-grid">
              <div class="m5h-field" style="grid-column: span 1;">
                <label class="m5h-label">الصندوق النقدي (CASH)</label>
                ${P5.ui.ddHtml('wizAccount', ddOpts, wiz.accountId, 'اختر الصندوق...')}
              </div>
              <div class="m5h-field">
                <label class="m5h-label">من تاريخ</label>
                <input type="date" class="m5h-input" id="m5hWizFrom" value="${esc(wiz.fromDate)}" />
              </div>
              <div class="m5h-field">
                <label class="m5h-label">إلى تاريخ</label>
                <input type="date" class="m5h-input" id="m5hWizTo" value="${esc(wiz.toDate)}" />
              </div>
            </div>

            ${invalidRange ? `<div class="m5a-banner m5a-banner-err">⚠ نطاق الفترة غير صالح: تأكد أن تاريخ البداية قبل أو يساوي تاريخ النهاية.</div>` : ''}
            ${!invalidRange && !overlap.ok ? `<div class="m5a-banner m5a-banner-err">🔒 تعارض فترة (409): ${esc(overlap.error)}</div>` : ''}
            ${!invalidRange && overlap.ok ? `<div class="m5a-banner m5a-banner-ok">✓ الفترة متاحة للإقفال — عدد الحركات المسجلة: <strong>${figs.rows.length}</strong> حركة (${esc(curr)}).</div>` : ''}

            <div class="m5h-switch-row">
              <div class="m5h-switch-info">
                <div class="m5h-switch-title">وضع الجرد الأعمى (Blind Count)</div>
                <div class="m5h-switch-desc">يُخفي الرصيد الدفتري المتوقع حتى يُدخل أمين الصندوق الجرد الفعلي لضمان النزاهة الرقابية.</div>
              </div>
              <button type="button" class="m5h-toggle ${wiz.blindMode ? 'm5h-on' : ''}" id="m5hBlindToggle" aria-label="تبديل وضع الجرد الأعمى"></button>
            </div>

            <div class="m5h-field">
              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
                <label class="m5h-label">إدخال الجرد الفعلي (${esc(curr)})</label>
                <div class="m5h-mode-tabs">
                  <button type="button" class="m5h-mode-btn ${wiz.countMode === 'manual' ? 'm5h-mode-active' : ''}" data-cmode="manual">إدخال يدوي</button>
                  <button type="button" class="m5h-mode-btn ${wiz.countMode === 'denom' ? 'm5h-mode-active' : ''}" data-cmode="denom">حاسبة الفئات النقدية</button>
                </div>
              </div>

              ${wiz.countMode === 'manual' ? `
                <input type="number" step="0.01" min="0" class="m5h-input m5h-ltr" id="m5hManualAmt" placeholder="أدخل المبلغ الفعلي المعدود (${esc(curr)})" value="${esc(wiz.manualAmount)}" />
              ` : `
                <div class="m5h-denom-grid">
                  ${denoms.map(d => {
                    const q = wiz.denomCounts[String(d)] || '';
                    return `
                      <div class="m5h-denom-row">
                        <span class="m5h-denom-val m5h-ltr">${esc(d)}</span>
                        <span style="font-size:11px;color:#64748b;">×</span>
                        <input type="number" min="0" step="1" class="m5h-denom-qty m5h-ltr" data-denom="${esc(d)}" value="${esc(q)}" placeholder="0" />
                      </div>
                    `;
                  }).join('')}
                </div>
                <div style="font-size:12.5px;font-weight:800;color:#1e40af;margin-top:4px;">
                  إجمالي الفئات المعدودة: <span class="m5h-ltr">${esc(fmt(cnt.amount || 0, curr))}</span>
                </div>
              `}
            </div>

            <div class="m5h-recon-box" id="m5hReconBox">
              <div class="m5h-recon-item">
                <span class="m5h-recon-lbl">الرصيد الافتتاحي</span>
                <span class="m5h-recon-num m5h-ltr">${showExpected ? esc(fmt(figs.opening, curr)) : '••••••'}</span>
              </div>
              <div class="m5h-recon-item">
                <span class="m5h-recon-lbl">الوارد (+)</span>
                <span class="m5h-recon-num m5h-ltr" style="color:#15803d;">${showExpected ? '+' + esc(fmt(figs.inflows, curr)) : '••••••'}</span>
              </div>
              <div class="m5h-recon-item">
                <span class="m5h-recon-lbl">الصادر (-)</span>
                <span class="m5h-recon-num m5h-ltr" style="color:#b91c1c;">${showExpected ? '-' + esc(fmt(figs.outflows, curr)) : '••••••'}</span>
              </div>
              <div class="m5h-recon-item m5h-recon-hl">
                <span class="m5h-recon-lbl">الرصيد المتوقع</span>
                <span class="m5h-recon-num m5h-ltr">${showExpected ? esc(fmt(figs.expected, curr)) : 'مخفي (جرد أعمى)'}</span>
              </div>
              <div class="m5h-recon-item">
                <span class="m5h-recon-lbl">الجرد الفعلي</span>
                <span class="m5h-recon-num m5h-ltr">${cnt.hasValue && Number.isFinite(cnt.amount) ? esc(fmt(cnt.amount, curr)) : '—'}</span>
              </div>
              <div class="m5h-recon-item ${showExpected && cnt.hasValue ? (varUnits !== 0 ? 'm5h-recon-err' : 'm5h-recon-ok') : ''}">
                <span class="m5h-recon-lbl">الفرق (فعلي - متوقع)</span>
                <span class="m5h-recon-num m5h-ltr">${showExpected && cnt.hasValue ? esc(fmtSigned(variance, curr)) : '—'}</span>
              </div>
            </div>

            ${showExpected && cnt.hasValue && varUnits !== 0 ? `
              <div class="m5a-banner ${varUnits < 0 ? 'm5a-banner-err' : 'm5a-banner-warn'}">
                <div>
                  <strong>تنبيه فرق جرد (${varUnits < 0 ? 'عجز نقدي' : 'زيادة نقدية'}):</strong>
                  <span class="m5h-ltr">${esc(fmtSigned(variance, curr))}</span>.
                  عند اعتماد المراجع المستقل سيتم ترحيل قيد تلقائي إلى حساب <strong>5310 (فروق جرد الصناديق)</strong>:
                  ${varUnits < 0 ? 'مدين 5310 / دائن الصندوق' : 'مدين الصندوق / دائن 5310'}.
                  <div style="margin-top:3px;"><strong>توضيح السبب إلزامي قبل الإرسال (422).</strong></div>
                </div>
              </div>
            ` : ''}

            <div class="m5h-field">
              <label class="m5h-label">ملاحظات / سبب الفرق ${showExpected && cnt.hasValue && varUnits !== 0 ? '<span style="color:#dc2626;">* (إلزامي)</span>' : '(اختياري)'}</label>
              <textarea class="m5h-textarea" id="m5hWizReason" placeholder="اذكر سبب العجز/الزيادة أو ملاحظات الجرد والتسليم...">${esc(wiz.reason)}</textarea>
            </div>
          `;

          // Update footer buttons
          if (revealBtn) {
            revealBtn.style.display = (wiz.blindMode && !wiz.revealed) ? 'inline-flex' : 'none';
            revealBtn.disabled = !cnt.hasValue || !Number.isFinite(cnt.amount) || invalidRange;
          }
          if (submitBtn) {
            submitBtn.disabled = invalidRange || !overlap.ok || !cnt.hasValue || !Number.isFinite(cnt.amount);
          }

          // Bind dropdown
          P5.ui.bindDropdowns(bodyEl, (id, val) => {
            if (id === 'wizAccount') {
              wiz.accountId = val;
              wiz.denomCounts = {};
              wiz.revealed = false;
              const lc = getLastClosedForAccount(val);
              if (lc) wiz.fromDate = nextDayIso(datePart(lc.period_to));
              renderWiz();
            }
          });

          const fIn = bodyEl.querySelector('#m5hWizFrom');
          const tIn = bodyEl.querySelector('#m5hWizTo');
          if (fIn) fIn.addEventListener('change', (e) => { wiz.fromDate = e.target.value; renderWiz(); });
          if (tIn) tIn.addEventListener('change', (e) => { wiz.toDate = e.target.value; renderWiz(); });

          const bTog = bodyEl.querySelector('#m5hBlindToggle');
          if (bTog) bTog.addEventListener('click', () => {
            wiz.blindMode = !wiz.blindMode;
            if (!wiz.blindMode) wiz.revealed = true;
            renderWiz();
          });

          bodyEl.querySelectorAll('[data-cmode]').forEach(btn => {
            btn.addEventListener('click', () => {
              wiz.countMode = btn.getAttribute('data-cmode');
              renderWiz();
            });
          });

          const mAmt = bodyEl.querySelector('#m5hManualAmt');
          if (mAmt) mAmt.addEventListener('input', (e) => {
            wiz.manualAmount = e.target.value;
            updateDynamicSummary();
          });

          bodyEl.querySelectorAll('[data-denom]').forEach(inp => {
            inp.addEventListener('input', (e) => {
              const d = inp.getAttribute('data-denom');
              wiz.denomCounts[d] = e.target.value;
              updateDynamicSummary();
            });
          });

          const rArea = bodyEl.querySelector('#m5hWizReason');
          if (rArea) rArea.addEventListener('input', (e) => { wiz.reason = e.target.value; });
        }

        function updateDynamicSummary() {
          const acc = currentAcc();
          const curr = acc.currency_code || 'YER';
          const invalidRange = !wiz.fromDate || !wiz.toDate || wiz.fromDate > wiz.toDate;
          const overlap = invalidRange ? { ok: true } : P5.periodLock.hasOverlap(acc.id, toFromIso(wiz.fromDate), toToIso(wiz.toDate));
          const figs = invalidRange ? { opening: 0, inflows: 0, outflows: 0, expected: 0 } : computePeriodFigures(acc.id, wiz.fromDate, wiz.toDate);
          const cnt = currentCounted();
          if (revealBtn) revealBtn.disabled = !cnt.hasValue || !Number.isFinite(cnt.amount) || invalidRange;
          if (submitBtn) submitBtn.disabled = invalidRange || !overlap.ok || !cnt.hasValue || !Number.isFinite(cnt.amount);
          const recon = bodyEl.querySelector('#m5hReconBox');
          if (recon) {
            const showExpected = !wiz.blindMode || wiz.revealed;
            const variance = cnt.hasValue && Number.isFinite(cnt.amount) ? P5.money.sub(cnt.amount, figs.expected) : 0;
            const varUnits = P5.money.toUnits(variance);
            const items = recon.querySelectorAll('.m5h-recon-item');
            if (items[4]) items[4].querySelector('.m5h-recon-num').textContent = cnt.hasValue && Number.isFinite(cnt.amount) ? fmt(cnt.amount, curr) : '—';
            if (items[5]) {
              items[5].className = 'm5h-recon-item ' + (showExpected && cnt.hasValue ? (varUnits !== 0 ? 'm5h-recon-err' : 'm5h-recon-ok') : '');
              items[5].querySelector('.m5h-recon-num').textContent = showExpected && cnt.hasValue ? fmtSigned(variance, curr) : '—';
            }
          }
          if (wiz.countMode === 'denom') {
            const lbl = bodyEl.querySelector('.m5h-denom-grid + div .m5h-ltr');
            if (lbl) lbl.textContent = fmt(cnt.amount || 0, curr);
          }
        }

        if (revealBtn) {
          revealBtn.addEventListener('click', () => {
            const cnt = currentCounted();
            if (!cnt.hasValue || !Number.isFinite(cnt.amount)) {
              P5.ui.toast('أدخل الجرد الفعلي أولاً لكشف الرصيد المتوقع.', 'warn');
              return;
            }
            wiz.revealed = true;
            renderWiz();
          });
        }

        if (submitBtn) {
          submitBtn.addEventListener('click', () => {
            const acc = currentAcc();
            const curr = acc.currency_code || 'YER';
            const fromIso = toFromIso(wiz.fromDate);
            const toIso = toToIso(wiz.toDate);
            if (!wiz.fromDate || !wiz.toDate || wiz.fromDate > wiz.toDate) {
              P5.ui.toast('نطاق الفترة غير صالح (422).', 'error');
              return;
            }
            const overlap = P5.periodLock.hasOverlap(acc.id, fromIso, toIso);
            if (!overlap.ok) {
              P5.ui.toast(`تعارض (409): ${overlap.error}`, 'error');
              return;
            }
            const cnt = currentCounted();
            if (!cnt.hasValue || !Number.isFinite(cnt.amount)) {
              P5.ui.toast('يرجى إدخال مبلغ الجرد الفعلي الصحيح (422).', 'error');
              return;
            }
            const figs = computePeriodFigures(acc.id, wiz.fromDate, wiz.toDate);
            const variance = P5.money.sub(cnt.amount, figs.expected);
            const varUnits = P5.money.toUnits(variance);

            // Reveal automatically if blind and there is variance without reason
            if (wiz.blindMode && !wiz.revealed) {
              wiz.revealed = true;
              renderWiz();
              if (varUnits !== 0) {
                P5.ui.toast(`تم كشف الفارق (${fmtSigned(variance, curr)}) — يرجى توثيق سبب الفرق ثم الإرسال (422).`, 'warn');
                return;
              }
            }

            if (varUnits !== 0 && !String(wiz.reason || '').trim()) {
              P5.ui.toast('سبب الفرق إلزامي عند وجود عجز أو زيادة نقدية (422).', 'error');
              return;
            }

            const actor = P5.util.currentActor();
            const newId = nextCloseId(acc.unit_id);
            const approvalId = nextApprovalId();
            const record = {
              id: newId,
              approval_id: approvalId,
              unit_id: acc.unit_id,
              account_id: acc.id,
              currency_code: curr,
              period_from: fromIso,
              period_to: toIso,
              opening_balance: figs.opening,
              period_inflows: figs.inflows,
              period_outflows: figs.outflows,
              expected_balance: figs.expected,
              counted_amount: cnt.amount,
              variance,
              state: 'PENDING_APPROVAL',
              blind_mode: !!wiz.blindMode,
              maker_user_id: actor.userId,
              reviewer_user_id: null,
              created_at: P5.util.nowIso(),
              reason: String(wiz.reason || '').trim() || 'جرد مطابق'
            };

            const list = getCloses().slice();
            list.unshift(record);
            API.db.set('cash_closes', list);

            P5.util.logAudit('cash_close.submitted', 'cash_close', newId, {
              account_id: acc.id,
              currency_code: curr,
              variance,
              approval_id: approvalId
            });
            P5.util.pushNotification(
              `طلب إقفال صندوق بانتظار الاعتماد (${newId})`,
              `${acc.account_name} · ${wiz.fromDate} ← ${wiz.toDate} · الفرق: ${fmtSigned(variance, curr)}`,
              varUnits !== 0 ? 'warning' : 'info',
              SCREEN_ID
            );

            close();
            state.tab = 'pending';
            P5.ui.toast(`تم إرسال طلب الإقفال ${newId} (${approvalId}) للاعتماد المستقل.`, 'success');
            rerender();
          });
        }

        renderWiz();
      }
    });
    return modal;
  }

  function nextDayIso(dateStr) {
    if (!dateStr) return P5.util.todayIso();
    const d = new Date(dateStr + 'T00:00:00Z');
    if (Number.isNaN(d.getTime())) return P5.util.todayIso();
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }

  // =========================================================================
  // 6. Four-Eyes Review & Approval (Auto-post 5310 Variance Journal)
  // =========================================================================
  function openReviewModal(closeId) {
    const rec = getCloses().find(c => c.id === closeId);
    if (!rec) return;
    const acc = P5.accounts.get(rec.account_id);
    const curr = rec.currency_code || 'YER';
    const varUnits = P5.money.toUnits(rec.variance || 0);
    const sodCheck = P5.sod.assertReviewer(rec);
    const overlap = P5.periodLock.hasOverlap(rec.account_id, rec.period_from, rec.period_to, rec.id);

    P5.ui.openModal({
      title: `مراجعة واعتماد إقفال الصندوق — ${rec.id}`,
      size: 'lg',
      bodyHtml: `
        <div class="m5h-wiz">
          ${!sodCheck.ok ? `<div class="m5a-banner m5a-banner-err">🚫 منع فصل المهام (403 SoD): ${esc(sodCheck.error)} — صانع الطلب: ${esc(P5.util.getUserName(rec.maker_user_id))}</div>` : ''}
          ${!overlap.ok ? `<div class="m5a-banner m5a-banner-err">🔒 تعارض فترة (409): ${esc(overlap.error)}</div>` : ''}
          <div class="m5h-recon-box">
            <div class="m5h-recon-item"><span class="m5h-recon-lbl">الصندوق</span><span class="m5h-recon-num" style="font-size:12.5px;">${esc(acc ? acc.account_name : rec.account_id)}</span></div>
            <div class="m5h-recon-item"><span class="m5h-recon-lbl">رقم الموافقة</span><span class="m5h-recon-num m5h-ltr">${esc(rec.approval_id || '—')}</span></div>
            <div class="m5h-recon-item"><span class="m5h-recon-lbl">الرصيد المتوقع</span><span class="m5h-recon-num m5h-ltr">${esc(fmt(rec.expected_balance, curr))}</span></div>
            <div class="m5h-recon-item m5h-recon-hl"><span class="m5h-recon-lbl">الجرد الفعلي</span><span class="m5h-recon-num m5h-ltr">${esc(fmt(rec.counted_amount, curr))}</span></div>
            <div class="m5h-recon-item ${varUnits !== 0 ? 'm5h-recon-err' : 'm5h-recon-ok'}"><span class="m5h-recon-lbl">فرق الجرد (5310)</span><span class="m5h-recon-num m5h-ltr">${esc(fmtSigned(rec.variance, curr))}</span></div>
          </div>
          ${varUnits !== 0 ? `
            <div class="m5a-banner ${varUnits < 0 ? 'm5a-banner-err' : 'm5a-banner-warn'}">
              <div>
                <strong>سيتم تلقائياً عند الاعتماد ترحيل قيد فرق جرد (5310 CASH_SHORT_OVER):</strong><br/>
                ${varUnits < 0
                  ? `مدين: حساب 5310 (${esc(curr)}) بمبلغ <span class="m5h-ltr">${esc(fmt(Math.abs(rec.variance), curr))}</span> / دائن: ${esc(acc ? acc.account_code : rec.account_id)}`
                  : `مدين: ${esc(acc ? acc.account_code : rec.account_id)} بمبلغ <span class="m5h-ltr">${esc(fmt(Math.abs(rec.variance), curr))}</span> / دائن: حساب 5310 (${esc(curr)})`}
                <div style="margin-top:4px;font-size:11.5px;">يتضمن إصدار الكشف تفعيل قفل الفترة V46.3 (409) لمنع الترحيل بأثر رجعي.</div>
              </div>
            </div>
          ` : `
            <div class="m5a-banner m5a-banner-ok">✓ لا يوجد فرق جرد — سيتم إصدار كشف CS-* وتفعيل قفل الفترة V46.3 (409) مباشرة.</div>
          `}
          <div style="font-size:12.5px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;">
            <div><strong>الفترة:</strong> <span class="m5h-ltr">${esc(datePart(rec.period_from))}</span> ← <span class="m5h-ltr">${esc(datePart(rec.period_to))}</span></div>
            <div><strong>أمين الصندوق (Maker):</strong> ${esc(P5.util.getUserName(rec.maker_user_id))}</div>
            <div><strong>سبب / ملاحظات:</strong> ${esc(rec.reason || '—')}</div>
          </div>
          <div class="m5h-field">
            <label class="m5h-label">ملاحظة المراجع المستقل (إلزامية عند الرفض)</label>
            <textarea class="m5h-textarea" id="m5hRevNote" placeholder="اكتب ملاحظة الاعتماد أو سبب الرفض..."></textarea>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>
        <button type="button" class="m5a-btn m5a-btn-danger" id="m5hRejectBtn" ${!sodCheck.ok ? 'disabled' : ''}>رفض الطلب</button>
        <button type="button" class="m5a-btn m5a-btn-success" id="m5hApproveBtn" ${(!sodCheck.ok || !overlap.ok) ? 'disabled' : ''}>اعتماد وإصدار كشف الإقفال</button>
      `,
      onMount(el, close) {
        const approveBtn = el.querySelector('#m5hApproveBtn');
        const rejectBtn = el.querySelector('#m5hRejectBtn');
        const noteEl = el.querySelector('#m5hRevNote');

        if (approveBtn) {
          approveBtn.addEventListener('click', () => {
            const note = noteEl ? String(noteEl.value || '').trim() : '';
            const res = approveCashClose(rec.id, note);
            if (!res.ok) {
              P5.ui.toast(`تعذر الاعتماد (${res.code || 400}): ${res.error}`, 'error');
              return;
            }
            close();
            state.tab = 'issued';
            P5.ui.toast(`تم اعتماد الإقفال وإصدار الكشف ${res.document_no}${res.variance_journal_id ? ' وترحيل قيد 5310 (' + res.variance_journal_id + ')' : ''}.`, 'success');
            rerender();
          });
        }

        if (rejectBtn) {
          rejectBtn.addEventListener('click', () => {
            const note = noteEl ? String(noteEl.value || '').trim() : '';
            if (!note) {
              P5.ui.toast('يرجى كتابة سبب رفض الطلب (422).', 'error');
              return;
            }
            const res = rejectCashClose(rec.id, note);
            if (!res.ok) {
              P5.ui.toast(`تعذر الرفض (${res.code || 400}): ${res.error}`, 'error');
              return;
            }
            close();
            P5.ui.toast(`تم رفض طلب الإقفال ${rec.id}.`, 'info');
            rerender();
          });
        }
      }
    });
  }

  function approveCashClose(closeId, reviewerNote) {
    const closes = getCloses().slice();
    const idx = closes.findIndex(c => c.id === closeId);
    if (idx < 0) return { ok: false, code: 404, error: 'طلب الإقفال غير موجود.' };
    const rec = closes[idx];
    if (rec.state !== 'PENDING_APPROVAL') return { ok: false, code: 409, error: `الطلب ليس في حالة انتظار الاعتماد (${rec.state}).` };

    // 1. Strict Four-Eyes SoD Check (403)
    const sodCheck = P5.sod.assertReviewer(rec);
    if (!sodCheck.ok) return sodCheck;

    // 2. Re-check period overlap (409)
    const overlap = P5.periodLock.hasOverlap(rec.account_id, rec.period_from, rec.period_to, rec.id);
    if (!overlap.ok) return overlap;

    const actor = P5.util.currentActor();
    const curr = rec.currency_code || 'YER';
    const varUnits = P5.money.toUnits(rec.variance || 0);
    let varianceJournalId = null;

    // 3. Atomic V46.3 Auto-Post 5310 Variance Journal if variance !== 0
    if (varUnits !== 0) {
      const absVar = P5.money.fromUnits(Math.abs(varUnits));
      const varAcc = P5.accounts.ensureSystemAccount(rec.unit_id, 'CASH_SHORT_OVER', curr);
      const isShort = varUnits < 0;
      const lines = isShort
        ? [
            { account_id: varAcc.id, direction: 'DEBIT', amount: absVar, description: `عجز نقدي عند إقفال ${rec.id}: ${rec.reason || ''}` },
            { account_id: rec.account_id, direction: 'CREDIT', amount: absVar, description: `تسوية عجز نقدي ${rec.id}` }
          ]
        : [
            { account_id: rec.account_id, direction: 'DEBIT', amount: absVar, description: `تسوية زيادة نقدية ${rec.id}` },
            { account_id: varAcc.id, direction: 'CREDIT', amount: absVar, description: `زيادة نقدية عند إقفال ${rec.id}: ${rec.reason || ''}` }
          ];

      const jRes = P5.ledger.postJournal({
        operation_id: rec.id,
        op_kind: 'CASH_SHORT_OVER',
        unit_id: rec.unit_id,
        currency_code: curr,
        posted_at: rec.period_to,
        idempotency_key: `CASHCLOSE-VAR-${rec.id}`,
        bypassPeriodLock: true,
        description: `تسوية فرق جرد صندوق (${rec.id})`,
        actor,
        lines
      });
      if (!jRes.ok) return jRes;
      varianceJournalId = jRes.journal_id;
    }

    // 4. Issue official CASH_STATEMENT document (CS-*) -> activates V46.3 backdated posting lock (409)
    const docNo = P5.ops.nextDocNo('CS', rec.unit_id);
    const decidedAt = P5.util.nowIso();
    closes[idx] = Object.assign({}, rec, {
      state: 'CLOSED',
      document_no: docNo,
      reviewer_user_id: actor.userId,
      decided_at: decidedAt,
      reviewer_note: reviewerNote || '',
      variance_journal_id: varianceJournalId
    });
    API.db.set('cash_closes', closes);

    const docs = getDocs().slice();
    docs.unshift({
      id: `DOC-${docNo}`,
      unit_id: rec.unit_id,
      doc_kind: 'CASH_STATEMENT',
      document_no: docNo,
      state: 'ISSUED',
      statement_account_id: rec.account_id,
      statement_from: rec.period_from,
      statement_to: rec.period_to,
      currency_code: curr,
      total_amount: rec.counted_amount,
      issued_at: decidedAt,
      close_id: rec.id,
      row_version: 1
    });
    API.db.set('documents', docs);

    P5.util.logAudit('cash_close.approved', 'cash_close', rec.id, {
      document_no: docNo,
      variance: rec.variance,
      variance_journal_id: varianceJournalId,
      reviewer_user_id: actor.userId
    });
    P5.util.pushNotification(
      `تم اعتماد إقفال الصندوق وإصدار ${docNo}`,
      `تم تفعيل قفل الفترة V46.3 (${datePart(rec.period_from)} ← ${datePart(rec.period_to)})${varianceJournalId ? ' وترحيل قيد 5310.' : '.'}`,
      'success',
      SCREEN_ID
    );

    return { ok: true, document_no: docNo, variance_journal_id: varianceJournalId };
  }

  function rejectCashClose(closeId, reason) {
    const closes = getCloses().slice();
    const idx = closes.findIndex(c => c.id === closeId);
    if (idx < 0) return { ok: false, code: 404, error: 'طلب الإقفال غير موجود.' };
    const rec = closes[idx];
    const sodCheck = P5.sod.assertReviewer(rec);
    if (!sodCheck.ok) return sodCheck;
    const actor = P5.util.currentActor();
    closes[idx] = Object.assign({}, rec, {
      state: 'REJECTED',
      reviewer_user_id: actor.userId,
      decided_at: P5.util.nowIso(),
      reviewer_note: reason
    });
    API.db.set('cash_closes', closes);
    P5.util.logAudit('cash_close.rejected', 'cash_close', rec.id, { reason, reviewer_user_id: actor.userId });
    return { ok: true };
  }

  // =========================================================================
  // 7. Tab Renderers
  // =========================================================================
  function matchesFilter(text, curr) {
    if (state.currencyFilter !== 'ALL' && String(curr || '').toUpperCase() !== state.currencyFilter) return false;
    const q = P5.util.normalizeArabic(state.search);
    if (!q) return true;
    return P5.util.normalizeArabic(text).includes(q);
  }

  function renderReadyTab(branchId) {
    const boxes = filterByBranch(P5.accounts.list({ kind: 'CASH' }), branchId)
      .filter(a => matchesFilter(`${a.account_code} ${a.account_name} ${a.unit_id}`, a.currency_code));

    if (!boxes.length) {
      return `<div class="m5a-empty">لا توجد صناديق نقدية مطابقة لعوامل التصفية الحالية.</div>`;
    }

    const rowsHtml = boxes.map(a => {
      const bal = P5.accounts.getBalance(a.id);
      const last = getLastClosedForAccount(a.id);
      const lockRanges = P5.periodLock.getClosedRanges(a.id);
      const pending = getCloses().find(c => c.account_id === a.id && c.state === 'PENDING_APPROVAL');
      return `
        <tr>
          <td><span class="m5h-ltr m5h-mono">${esc(a.account_code)}</span></td>
          <td><strong>${esc(a.account_name)}</strong><div style="font-size:11px;color:#64748b;">${esc(a.display_reference || '—')}</div></td>
          <td>${esc(P5.util.getBranchName(a.unit_id))}</td>
          <td><span class="m5h-chip ${a.currency_code === 'YER' ? 'm5h-chip-yer' : (a.currency_code === 'SAR' ? 'm5h-chip-sar' : 'm5h-chip-usd')}">${esc(a.currency_code)}</span></td>
          <td><strong><span class="m5h-ltr">${esc(fmt(bal, a.currency_code))}</span></strong></td>
          <td>${last ? `<span class="m5h-ltr" style="font-size:12px;">${esc(datePart(last.period_from))} ← ${esc(datePart(last.period_to))}</span><div style="font-size:11px;color:#166534;">${esc(last.document_no || last.id)}</div>` : '<span style="color:#64748b;">لم يُقفل بعد</span>'}</td>
          <td>
            ${lockRanges.length ? P5.ui.badge(`مقفل (${lockRanges.length})`, 'info') : P5.ui.badge('مفتوح', 'muted')}
            ${pending ? ' ' + P5.ui.badge(`طلب جارٍ (${pending.id})`, 'warn') : ''}
          </td>
          <td>
            <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-start-close="${esc(a.id)}">بدء جرد وإقفال</button>
          </td>
        </tr>
      `;
    }).join('');

    return `
      <div class="m5h-table-wrap">
        <table class="m5h-table">
          <thead>
            <tr>
              <th>رمز الحساب</th>
              <th>اسم الصندوق</th>
              <th>الفرع</th>
              <th>العملة</th>
              <th>الرصيد الدفتري</th>
              <th>آخر فترة مغلقة</th>
              <th>حالة القفل</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  function renderPendingTab(branchId) {
    const items = filterByBranch(getCloses().filter(c => c.state === 'PENDING_APPROVAL'), branchId)
      .filter(c => {
        const acc = P5.accounts.get(c.account_id);
        return matchesFilter(`${c.id} ${c.approval_id || ''} ${acc ? acc.account_name : ''} ${c.reason || ''}`, c.currency_code);
      });

    if (!items.length) {
      return `<div class="m5a-empty">لا توجد طلبات إقفال بانتظار الاعتماد (Four-Eyes) حالياً.</div>`;
    }

    const rowsHtml = items.map(c => {
      const acc = P5.accounts.get(c.account_id);
      const varUnits = P5.money.toUnits(c.variance || 0);
      const varCls = varUnits < 0 ? 'm5h-num-neg' : (varUnits > 0 ? 'm5h-num-pos' : 'm5h-num-zero');
      return `
        <tr>
          <td>
            <strong><span class="m5h-ltr">${esc(c.id)}</span></strong>
            ${c.approval_id ? `<div>${P5.ui.badge(c.approval_id, 'warn')}</div>` : ''}
          </td>
          <td><strong>${esc(acc ? acc.account_name : c.account_id)}</strong><div style="font-size:11px;color:#64748b;">${esc(P5.util.getBranchName(c.unit_id))}</div></td>
          <td><span class="m5h-ltr" style="font-size:12px;">${esc(datePart(c.period_from))} ← ${esc(datePart(c.period_to))}</span></td>
          <td><span class="m5h-ltr">${esc(fmt(c.expected_balance, c.currency_code))}</span></td>
          <td><strong><span class="m5h-ltr">${esc(fmt(c.counted_amount, c.currency_code))}</span></strong></td>
          <td>
            <span class="m5h-ltr ${varCls}">${esc(fmtSigned(c.variance, c.currency_code))}</span>
            ${varUnits !== 0 ? `<div style="font-size:11px;color:#991b1b;">${varUnits < 0 ? 'عجز — يتطلب 5310' : 'زيادة — يتطلب 5310'}</div>` : ''}
          </td>
          <td style="max-width:210px;font-size:12px;color:#334155;">${esc(c.reason || '—')}</td>
          <td>${esc(P5.util.getUserName(c.maker_user_id))}</td>
          <td>
            <div class="m5h-actions">
              <button type="button" class="m5a-btn m5a-btn-success m5a-btn-sm" data-review-close="${esc(c.id)}">مراجعة واعتماد</button>
              <button type="button" class="m5a-btn m5a-btn-sm" data-print-close="${esc(c.id)}">معاينة A4</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    return `
      <div class="m5h-table-wrap">
        <table class="m5h-table">
          <thead>
            <tr>
              <th>الرمز / الموافقة</th>
              <th>الصندوق</th>
              <th>الفترة</th>
              <th>المتوقع</th>
              <th>الفعلي المعدود</th>
              <th>فرق الجرد (5310)</th>
              <th>السبب / الملاحظات</th>
              <th>أمين الصندوق</th>
              <th>إجراءات</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  function renderIssuedTab(branchId) {
    const items = filterByBranch(getCloses().filter(c => c.state === 'CLOSED'), branchId)
      .filter(c => {
        const acc = P5.accounts.get(c.account_id);
        return matchesFilter(`${c.id} ${c.document_no || ''} ${acc ? acc.account_name : ''} ${c.reason || ''}`, c.currency_code);
      });

    if (!items.length) {
      return `<div class="m5a-empty">لا توجد كشوف إقفال صادرة (CS-*) مطابقة لعوامل التصفية.</div>`;
    }

    const rowsHtml = items.map(c => {
      const acc = P5.accounts.get(c.account_id);
      const varUnits = P5.money.toUnits(c.variance || 0);
      const varCls = varUnits < 0 ? 'm5h-num-neg' : (varUnits > 0 ? 'm5h-num-pos' : 'm5h-num-zero');
      return `
        <tr>
          <td>
            <strong><span class="m5h-ltr">${esc(c.document_no || c.id)}</span></strong>
            <div style="font-size:11px;color:#64748b;" class="m5h-ltr">${esc(c.id)}</div>
          </td>
          <td><strong>${esc(acc ? acc.account_name : c.account_id)}</strong><div style="font-size:11px;color:#64748b;">${esc(P5.util.getBranchName(c.unit_id))}</div></td>
          <td><span class="m5h-ltr" style="font-size:12px;">${esc(datePart(c.period_from))} ← ${esc(datePart(c.period_to))}</span></td>
          <td><span class="m5h-ltr">${esc(fmt(c.opening_balance, c.currency_code))}</span></td>
          <td><span class="m5h-ltr" style="color:#15803d;">+${esc(fmt(c.period_inflows, c.currency_code))}</span></td>
          <td><span class="m5h-ltr" style="color:#b91c1c;">-${esc(fmt(c.period_outflows, c.currency_code))}</span></td>
          <td><strong><span class="m5h-ltr">${esc(fmt(c.counted_amount, c.currency_code))}</span></strong></td>
          <td>
            <span class="m5h-ltr ${varCls}">${esc(fmtSigned(c.variance, c.currency_code))}</span>
            ${c.variance_journal_id ? `<div style="font-size:10.5px;color:#475569;" class="m5h-ltr">${esc(c.variance_journal_id)}</div>` : ''}
          </td>
          <td>${P5.ui.badge('مغلق V46.3 (409)', 'ok')}</td>
          <td>
            <div class="m5h-actions">
              <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-print-close="${esc(c.id)}">طباعة A4</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    return `
      <div class="m5h-table-wrap">
        <table class="m5h-table">
          <thead>
            <tr>
              <th>رقم الكشف (CS-*)</th>
              <th>الصندوق</th>
              <th>الفترة المغلقة</th>
              <th>افتتاحي</th>
              <th>وارد</th>
              <th>صادر</th>
              <th>الجرد المعتمد</th>
              <th>الفرق (5310)</th>
              <th>الحالة</th>
              <th>طباعة</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  // =========================================================================
  // 8. Main Screen Renderer
  // =========================================================================
  function render(root, ctx) {
    injectStyles();
    if (!root) return;
    state.lastRoot = root;
    state.lastCtx = ctx || state.lastCtx;

    const branchId = effectiveBranch(ctx);
    const kpis = computeKpis(branchId);
    const allCloses = filterByBranch(getCloses(), branchId);
    const readyCount = filterByBranch(P5.accounts.list({ kind: 'CASH' }), branchId).length;
    const pendingCount = allCloses.filter(c => c.state === 'PENDING_APPROVAL').length;
    const issuedCount = allCloses.filter(c => c.state === 'CLOSED').length;

    const currOpts = [
      { value: 'ALL', label: 'جميع العملات' },
      { value: 'YER', label: 'YER — ريال يمني' },
      { value: 'SAR', label: 'SAR — ريال سعودي' },
      { value: 'USD', label: 'USD — دولار أمريكي' }
    ];

    let tabHtml = '';
    if (state.tab === 'ready') tabHtml = renderReadyTab(branchId);
    else if (state.tab === 'pending') tabHtml = renderPendingTab(branchId);
    else tabHtml = renderIssuedTab(branchId);

    root.innerHTML = `
      <div class="m5h-wrap">
        <div class="m5h-header">
          <div class="m5h-title-box">
            <h1 class="m5h-title">إقفال اليومية والصناديق</h1>
            <div class="m5h-subtitle">الجرد الأعمى والمحسوب · اعتماد Four-Eyes · ترحيل تلقائي لفروق 5310 · قفل الفترات المغلقة V46.3 (409)</div>
          </div>
          <div class="m5h-header-actions">
            <button type="button" class="m5a-btn m5a-btn-primary" id="m5hNewCloseBtn">+ بدء إقفال صندوق جديد</button>
          </div>
        </div>

        <div class="m5h-kpis">
          <div class="m5h-kpi">
            <div class="m5h-kpi-label"><span>طلبات إقفال بانتظار الاعتماد</span><span>Four-Eyes</span></div>
            <div class="m5h-kpi-val m5h-ltr">${kpis.pendingCount}</div>
            <div class="m5h-kpi-sub">${kpis.pendingCount ? 'تتطلب مراجعاً مستقلاً (403)' : 'لا توجد طلبات معلقة'}</div>
          </div>
          <div class="m5h-kpi">
            <div class="m5h-kpi-label"><span>كشوف الإقفال الصادرة</span><span>CS-*</span></div>
            <div class="m5h-kpi-val m5h-ltr">${kpis.closedCount}</div>
            <div class="m5h-kpi-sub">مؤمّنة بقفل الفترات V46.3 (409)</div>
          </div>
          <div class="m5h-kpi">
            <div class="m5h-kpi-label"><span>صافي فروق الصناديق (5310)</span><span>معزول بالعملة</span></div>
            ${renderCurrencyVarianceChips(kpis.netVar)}
            <div class="m5h-kpi-sub">القيود المرحلة على حساب 5310 (لا تُجمع عبر العملات)</div>
          </div>
          <div class="m5h-kpi">
            <div class="m5h-kpi-label"><span>الصناديق ذات الفترات المغلقة</span><span>CASH</span></div>
            <div class="m5h-kpi-val m5h-ltr">${kpis.lockedBoxesCount} / ${kpis.totalCashBoxes}</div>
            <div class="m5h-kpi-sub">إجمالي الصناديق النقدية ضمن النطاق</div>
          </div>
        </div>

        <div class="m5h-tabs" role="tablist">
          <button type="button" class="m5h-tab ${state.tab === 'ready' ? 'm5h-tab-active' : ''}" data-m5h-tab="ready">
            الصناديق الجاهزة للإقفال <span class="m5h-tab-badge">${readyCount}</span>
          </button>
          <button type="button" class="m5h-tab ${state.tab === 'pending' ? 'm5h-tab-active' : ''}" data-m5h-tab="pending">
            طلبات بانتظار الاعتماد (Four-Eyes) <span class="m5h-tab-badge ${pendingCount ? 'm5h-tab-badge-warn' : ''}">${pendingCount}</span>
          </button>
          <button type="button" class="m5h-tab ${state.tab === 'issued' ? 'm5h-tab-active' : ''}" data-m5h-tab="issued">
            كشوف الإقفال الصادرة (CS-*) <span class="m5h-tab-badge">${issuedCount}</span>
          </button>
        </div>

        <div class="m5h-toolbar">
          <input type="text" class="m5h-search" id="m5hSearch" placeholder="بحث برقم الكشف، الصندوق، رمز الموافقة (AP-501)، أو السبب..." value="${esc(state.search)}" />
          ${P5.ui.ddHtml('currFilter', currOpts, state.currencyFilter, 'العملة')}
          <button type="button" class="m5a-btn" id="m5hRefreshBtn">تحديث</button>
        </div>

        <div class="m5h-card">
          ${tabHtml}
        </div>
      </div>
    `;

    // Bind events
    const newBtn = root.querySelector('#m5hNewCloseBtn');
    if (newBtn) newBtn.addEventListener('click', () => openCloseWizard());

    const refBtn = root.querySelector('#m5hRefreshBtn');
    if (refBtn) refBtn.addEventListener('click', rerender);

    const searchIn = root.querySelector('#m5hSearch');
    if (searchIn) searchIn.addEventListener('input', (e) => {
      state.search = e.target.value;
      const card = root.querySelector('.m5h-card');
      if (card) {
        if (state.tab === 'ready') card.innerHTML = renderReadyTab(branchId);
        else if (state.tab === 'pending') card.innerHTML = renderPendingTab(branchId);
        else card.innerHTML = renderIssuedTab(branchId);
        bindTableActions(card);
      }
    });

    P5.ui.bindDropdowns(root, (id, val) => {
      if (id === 'currFilter') {
        state.currencyFilter = val;
        rerender();
      }
    });

    root.querySelectorAll('[data-m5h-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.tab = btn.getAttribute('data-m5h-tab');
        rerender();
      });
    });

    bindTableActions(root);
  }

  function bindTableActions(scope) {
    if (!scope) return;
    scope.querySelectorAll('[data-start-close]').forEach(btn => {
      btn.addEventListener('click', () => openCloseWizard(btn.getAttribute('data-start-close')));
    });
    scope.querySelectorAll('[data-review-close]').forEach(btn => {
      btn.addEventListener('click', () => openReviewModal(btn.getAttribute('data-review-close')));
    });
    scope.querySelectorAll('[data-print-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        const rec = getCloses().find(c => c.id === btn.getAttribute('data-print-close'));
        if (rec) openCashStatementPrint(rec);
      });
    });
  }

  API.registerScreen(SCREEN_ID, render);
})(window);
