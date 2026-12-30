(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P5 = global.MRASIM_P5;
  if (!API || !P5) return;

  const STYLE_ID = 'mrasim-mod-05j-style';
  const PAGE_ID = 'reports';
  const MAX_RANGE_DAYS = 366;
  const BRANCH_IDS = ['BR-SAN', 'BR-ADN', 'BR-TAZ'];

  const { money, currency, accounts, ledger, ops, handoff, print, ui, util } = P5;
  const { esc, todayIso, resolveEffectiveBranch, getBranchName, logAudit, nav, consumeNavParams } = util;

  // =========================================================================
  // 1. Scoped Styles (m5j- prefix only)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      .m5j-wrap { direction: rtl; display: flex; flex-direction: column; gap: 14px; color: var(--text, #0f172a); }
      .m5j-ltr { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; display: inline-block; }
      .m5j-header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
      .m5j-title-box { display: flex; flex-direction: column; gap: 3px; }
      .m5j-title { margin: 0; font-size: 20px; font-weight: 800; color: var(--text, #0f172a); }
      .m5j-sub { font-size: 12.5px; color: var(--text-muted, #64748b); }
      .m5j-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

      .m5j-controls { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 12px 14px; display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m5j-ctrl-group { display: flex; flex-direction: column; gap: 5px; min-width: 150px; }
      .m5j-ctrl-lbl { font-size: 11.5px; font-weight: 700; color: var(--text-muted, #475569); }
      .m5j-date-input { border: 1px solid var(--border, #cbd5e1); border-radius: 10px; padding: 7px 10px; font-size: 12.5px; font-family: inherit; background: #fff; color: #0f172a; height: 36px; box-sizing: border-box; direction: ltr; }
      .m5j-date-input:focus { outline: none; border-color: var(--primary, #2563eb); box-shadow: 0 0 0 3px rgba(37,99,235,.12); }

      /* Custom Dropdown (no native elements) */
      .m5j-dd { position: relative; display: inline-block; min-width: 165px; }
      .m5j-dd-btn { width: 100%; height: 36px; border: 1px solid var(--border, #cbd5e1); background: #fff; color: #0f172a; border-radius: 10px; padding: 0 11px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-family: inherit; text-align: right; }
      .m5j-dd-btn:hover { background: #f8fafc; }
      .m5j-dd-menu { display: none; position: absolute; top: calc(100% + 4px); right: 0; min-width: 100%; max-height: 240px; overflow-y: auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; box-shadow: 0 12px 28px rgba(15,23,42,.14); z-index: 358; padding: 5px; }
      .m5j-dd.m5j-dd-open .m5j-dd-menu { display: block; }
      .m5j-dd-opt { width: 100%; border: none; background: transparent; text-align: right; padding: 7px 10px; border-radius: 8px; font-size: 12.5px; font-weight: 600; font-family: inherit; color: #0f172a; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m5j-dd-opt:hover { background: #f1f5f9; }
      .m5j-dd-opt.m5j-dd-selected { background: #eff6ff; color: #1d4ed8; font-weight: 800; }

      .m5j-btn { height: 36px; border: 1px solid var(--border, #cbd5e1); background: #fff; color: #0f172a; border-radius: 10px; padding: 0 13px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; font-family: inherit; transition: .15s; white-space: nowrap; }
      .m5j-btn:hover { background: #f8fafc; }
      .m5j-btn-primary { background: var(--primary, #1e40af); color: #fff; border-color: var(--primary, #1e40af); }
      .m5j-btn-primary:hover { background: #1d4ed8; }
      .m5j-btn-success { background: #15803d; color: #fff; border-color: #15803d; }
      .m5j-btn-success:hover { background: #166534; }
      .m5j-btn-sm { height: 30px; padding: 0 10px; font-size: 11.5px; border-radius: 8px; }

      .m5j-stamp { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; border: 1px solid transparent; }
      .m5j-stamp-ok { background: #dcfce7; color: #166534; border-color: #bbf7d0; }
      .m5j-stamp-err { background: #fee2e2; color: #991b1b; border-color: #fecaca; }

      .m5j-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(195px, 1fr)); gap: 12px; }
      .m5j-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 13px 15px; display: flex; flex-direction: column; gap: 6px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m5j-kpi-label { font-size: 11.5px; font-weight: 700; color: var(--text-muted, #64748b); }
      .m5j-kpi-val { font-size: 19px; font-weight: 800; color: var(--text, #0f172a); line-height: 1.25; }
      .m5j-kpi-sub { font-size: 11px; color: var(--text-muted, #64748b); }
      .m5j-kpi-pos { color: #166534; }
      .m5j-kpi-neg { color: #991b1b; }
      .m5j-kpi-info { color: #1e40af; }
      .m5j-kpi-warn { color: #92400e; }

      .m5j-tabs { display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--border, #e2e8f0); padding-bottom: 8px; }
      .m5j-tab { border: 1px solid var(--border, #e2e8f0); background: var(--surface, #fff); color: var(--text-muted, #475569); border-radius: 10px; padding: 7px 13px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; transition: .15s; font-family: inherit; }
      .m5j-tab:hover { background: #f8fafc; color: #0f172a; }
      .m5j-tab.m5j-tab-active { background: var(--primary, #1e40af); color: #fff; border-color: var(--primary, #1e40af); }
      .m5j-tab-badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: rgba(15,23,42,.08); }
      .m5j-tab.m5j-tab-active .m5j-tab-badge { background: rgba(255,255,255,.22); color: #fff; }

      .m5j-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; overflow: hidden; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m5j-card-head { padding: 12px 16px; border-bottom: 1px solid var(--border, #e2e8f0); display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
      .m5j-card-title { margin: 0; font-size: 14px; font-weight: 800; color: var(--text, #0f172a); }
      .m5j-card-body { padding: 14px 16px; }
      .m5j-table-wrap { width: 100%; overflow-x: auto; }
      .m5j-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      .m5j-table th { text-align: right; padding: 10px 12px; background: #f8fafc; color: #475569; font-weight: 700; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
      .m5j-table td { padding: 9px 12px; border-bottom: 1px solid #f1f5f9; color: #0f172a; vertical-align: middle; }
      .m5j-table tbody tr:hover { background: #f8fafc; }
      .m5j-table tr.m5j-row-sec td { background: #f1f5f9; font-weight: 800; color: #1e293b; }
      .m5j-table tr.m5j-row-total td { background: #eff6ff; font-weight: 800; color: #1e3a8a; border-top: 2px solid #bfdbfe; border-bottom: 2px solid #bfdbfe; }
      .m5j-table tr.m5j-row-info td { background: #fffbeb; color: #92400e; font-weight: 700; }
      .m5j-table tr.m5j-row-blocked td { background: #fef2f2; }

      .m5j-num { text-align: left; direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .m5j-badge { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap; }
      .m5j-b-ok { background: #dcfce7; color: #166534; }
      .m5j-b-warn { background: #fef3c7; color: #92400e; }
      .m5j-b-err { background: #fee2e2; color: #991b1b; }
      .m5j-b-info { background: #dbeafe; color: #1e40af; }
      .m5j-b-muted { background: #f1f5f9; color: #475569; }

      .m5j-banner { padding: 10px 14px; border-radius: 12px; font-size: 12.5px; font-weight: 700; display: flex; align-items: flex-start; gap: 8px; line-height: 1.5; }
      .m5j-banner-err { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
      .m5j-banner-warn { background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }
      .m5j-banner-ok { background: #f0fdf4; color: #166534; border: 1px solid #bbf7d0; }
      .m5j-banner-info { background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; }

      .m5j-grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
      .m5j-br-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 8px; }
      .m5j-br-head { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; }
      .m5j-br-row { display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; }
      .m5j-empty { padding: 34px 16px; text-align: center; color: #64748b; font-size: 13px; }
      .m5j-bar-track { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin-top: 4px; }
      .m5j-bar-fill { height: 100%; border-radius: 999px; }

      /* Print Pack Helpers */
      .m5j-print-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
      .m5j-print-kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
      .m5j-print-kpi-l { font-size: 11px; color: #475569; font-weight: 700; }
      .m5j-print-kpi-v { font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 3px; }
      .m5j-print-tb-stamp { margin-top: 12px; padding: 10px 12px; border-radius: 8px; border: 1.5px solid #166534; background: #f0fdf4; color: #166534; font-size: 12px; font-weight: 700; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
      .m5j-print-tb-stamp.m5j-err { border-color: #991b1b; background: #fef2f2; color: #991b1b; }
    `;
    document.head.appendChild(st);
  }

  // =========================================================================
  // 2. Module State
  // =========================================================================
  const state = {
    currency: 'YER-OLD',
    branchLocal: '',
    from: '2026-12-01',
    to: todayIso() > '2026-12-31' ? todayIso() : '2026-12-31',
    activeTab: 'pnl', // pnl | cashflow | ar_aging | ap_aging | branch_perf | profitability
    rangeError: null
  };

  // =========================================================================
  // 3. Date & Export Helpers
  // =========================================================================
  function parseDateUtc(iso) {
    if (!iso || typeof iso !== 'string') return null;
    const d = String(iso).slice(0, 10);
    const parts = d.split('-');
    if (parts.length !== 3) return null;
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const day = parseInt(parts[2], 10);
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(day)) return null;
    return Date.UTC(y, m - 1, day);
  }

  function diffDays(fromIso, toIso) {
    const a = parseDateUtc(fromIso);
    const b = parseDateUtc(toIso);
    if (a == null || b == null) return NaN;
    return Math.round((b - a) / 86400000);
  }

  function validateDateRange(fromIso, toIso) {
    const d = diffDays(fromIso, toIso);
    if (!Number.isFinite(d)) {
      return { ok: false, code: 422, error: 'صيغة تاريخ البداية أو النهاية غير صالحة (422).' };
    }
    if (d < 0) {
      return { ok: false, code: 422, error: 'تاريخ البداية لا يمكن أن يكون بعد تاريخ النهاية (422).' };
    }
    if (d > MAX_RANGE_DAYS) {
      return {
        ok: false,
        code: 422,
        error: `تجاوز النطاق الزمني الحد الأقصى المسموح (${MAX_RANGE_DAYS} يوماً). النطاق المطلوب: ${d} يوماً — يرجى تضييق الفترة (HTTP 422).`
      };
    }
    return { ok: true, days: d + 1 };
  }

  // Formula-injection sanitization for spreadsheet exports
  function csvCell(val) {
    let s = String(val == null ? '' : val);
    if (/^[\s\u0000-\u001f\u007f\ufeff]*[=+\-@]/.test(s)||/^[\u0000-\u001f\u007f]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function downloadFile(filename, content, mimeType) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  function toCsvString(headers, rows) {
    const lines = [headers.map(csvCell).join(',')];
    rows.forEach(r => lines.push(r.map(csvCell).join(',')));
    return '\uFEFF' + lines.join('\r\n');
  }

  function sumUnitsByKinds(entries, kinds, sideMode) {
    // sideMode: 'CREDIT_NORMAL' => cr - dr, 'DEBIT_NORMAL' => dr - cr
    let total = 0;
    const set = new Set(Array.isArray(kinds) ? kinds : [kinds]);
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (!set.has(e.account_kind)) continue;
      const u = money.toUnits(e.amount);
      if (!Number.isFinite(u)) continue;
      if (sideMode === 'CREDIT_NORMAL') {
        total += e.direction === 'CREDIT' ? u : -u;
      } else {
        total += e.direction === 'DEBIT' ? u : -u;
      }
    }
    return total;
  }

  function getDbArrays() {
    const db = API.db.getAll() || {};
    return {
      entries: Array.isArray(db.ledger_entries) ? db.ledger_entries : [],
      ops: Array.isArray(db.financial_operations) ? db.financial_operations : [],
      docs: Array.isArray(db.documents) ? db.documents : [],
      bookings: Array.isArray(db.bookings) ? db.bookings : [],
      workOrders: Array.isArray(db.work_orders) ? db.work_orders : [],
      workOrderLines: Array.isArray(db.work_order_lines) ? db.work_order_lines : [],
      beneficiaries: Array.isArray(db.beneficiaries) ? db.beneficiaries : [],
      suppliers: Array.isArray(db.suppliers) ? db.suppliers : [],
      accounts: Array.isArray(db.financial_accounts) ? db.financial_accounts : []
    };
  }

  function inUnit(unitId, effBranch) {
    return effBranch === 'ALL' || unitId === effBranch;
  }

  function inPeriod(iso, fromIso, toIso) {
    const dt = String(iso || '').slice(0, 10);
    if (!dt) return false;
    return (!fromIso || dt >= fromIso) && (!toIso || dt <= toIso);
  }

  function beforePeriod(iso, fromIso) {
    const dt = String(iso || '').slice(0, 10);
    if (!dt || !fromIso) return false;
    return dt < fromIso;
  }

  function upToPeriod(iso, toIso) {
    const dt = String(iso || '').slice(0, 10);
    if (!dt) return false;
    return !toIso || dt <= toIso;
  }

  function fmtNum(val, curr) {
    return `<span class="m5j-ltr">${esc(money.fmt(val, curr))}</span>`;
  }

  function fmtSignedNum(val, curr) {
    return `<span class="m5j-ltr">${esc(money.fmtSigned(val, curr))}</span>`;
  }

  function pct(partUnits, totalUnits) {
    if (!totalUnits || totalUnits <= 0) return '0.0%';
    const ratio = (partUnits * 100) / totalUnits;
    return (Math.round(ratio * 10) / 10).toFixed(1) + '%';
  }

  // =========================================================================
  // 4. Live Financial Computation Engines (Strict Integer Units via P5.money)
  // =========================================================================

  // (a) P&L — Income Statement
  function computePnL(data, curr, effBranch, fromIso, toIso) {
    const periodEntries = data.entries.filter(e =>
      e.currency_code === curr &&
      inUnit(e.unit_id, effBranch) &&
      inPeriod(e.posted_at || e.created_at, fromIso, toIso)
    );
    const upToEntries = data.entries.filter(e =>
      e.currency_code === curr &&
      inUnit(e.unit_id, effBranch) &&
      upToPeriod(e.posted_at || e.created_at, toIso)
    );

    const revU = sumUnitsByKinds(periodEntries, 'REVENUE', 'CREDIT_NORMAL');
    const dmgU = sumUnitsByKinds(periodEntries, 'DAMAGE_RECOVERY', 'CREDIT_NORMAL');
    const totalIncomeU = revU + dmgU;

    const supCostU = sumUnitsByKinds(periodEntries, 'SUPPLIER_COST', 'DEBIT_NORMAL');
    const opexU = sumUnitsByKinds(periodEntries, 'OPERATING_EXPENSE', 'DEBIT_NORMAL');
    const shortOverU = sumUnitsByKinds(periodEntries, 'CASH_SHORT_OVER', 'DEBIT_NORMAL');
    const collFeeU = sumUnitsByKinds(periodEntries, 'COLLECTION_FEE', 'DEBIT_NORMAL');
    const totalExpCoreU = supCostU + opexU + shortOverU;
    const netProfitU = totalIncomeU - totalExpCoreU;

    // Informational only — Deferred Revenue (Liability 2110) as of period end
    const prepaidClosingU = sumUnitsByKinds(upToEntries, 'PREPAID_REVENUE', 'CREDIT_NORMAL');
    const prepaidPeriodMovementU = sumUnitsByKinds(periodEntries, 'PREPAID_REVENUE', 'CREDIT_NORMAL');

    return {
      currency_code: curr,
      unit_id: effBranch,
      revenue: money.fromUnits(revU),
      damage_recovery: money.fromUnits(dmgU),
      total_income: money.fromUnits(totalIncomeU),
      supplier_cost: money.fromUnits(supCostU),
      operating_expense: money.fromUnits(opexU),
      cash_short_over: money.fromUnits(shortOverU),
      collection_fee: money.fromUnits(collFeeU),
      total_expenses: money.fromUnits(totalExpCoreU),
      net_profit: money.fromUnits(netProfitU),
      margin_pct: totalIncomeU > 0 ? pct(netProfitU, totalIncomeU) : '0.0%',
      prepaid_closing: money.fromUnits(prepaidClosingU),
      prepaid_movement: money.fromUnits(prepaidPeriodMovementU),
      _units: { revU, dmgU, totalIncomeU, supCostU, opexU, shortOverU, totalExpCoreU, netProfitU, prepaidClosingU }
    };
  }

  // (b) Cash Flow Summary (reconciled against CASH / BANK accounts)
  function computeCashFlow(data, curr, effBranch, fromIso, toIso) {
    const cashAccs = accounts.list({ unit_id: effBranch, currency_code: curr })
      .filter(a => a.account_kind === 'CASH' || a.account_kind === 'BANK');
    const cashAccIds = new Set(cashAccs.map(a => a.id));

    let openingU = 0;
    let inflowsU = 0;
    let outflowsU = 0;
    const byKind = {}; // op_kind -> { inflowU, outflowU }
    const accDetails = [];

    const relevantEntries = data.entries.filter(e =>
      e.currency_code === curr && cashAccIds.has(e.account_id)
    );

    const perAcc = new Map();
    cashAccs.forEach(a => perAcc.set(a.id, { account: a, openingU: 0, inflowsU: 0, outflowsU: 0 }));

    relevantEntries.forEach(e => {
      const dt = String(e.posted_at || e.created_at || '');
      const u = money.toUnits(e.amount);
      if (!Number.isFinite(u)) return;
      const bucket = perAcc.get(e.account_id);
      if (!bucket) return;
      if (beforePeriod(dt, fromIso)) {
        const delta = e.direction === 'DEBIT' ? u : -u;
        openingU += delta;
        bucket.openingU += delta;
      } else if (inPeriod(dt, fromIso, toIso)) {
        const k = e.op_kind || 'OTHER';
        if (!byKind[k]) byKind[k] = { op_kind: k, inflowU: 0, outflowU: 0 };
        if (e.direction === 'DEBIT') {
          inflowsU += u;
          bucket.inflowsU += u;
          byKind[k].inflowU += u;
        } else {
          outflowsU += u;
          bucket.outflowsU += u;
          byKind[k].outflowU += u;
        }
      }
    });

    const closingU = openingU + inflowsU - outflowsU;
    let ledgerBalU = 0;
    const endCutoff = toIso ? (toIso + 'T23:59:59Z') : undefined;

    perAcc.forEach(b => {
      const calcCloseU = b.openingU + b.inflowsU - b.outflowsU;
      const accBalU = money.toUnits(accounts.getBalance(b.account.id, endCutoff));
      ledgerBalU += accBalU;
      accDetails.push({
        account_id: b.account.id,
        account_code: b.account.account_code,
        account_name: b.account.account_name,
        account_kind: b.account.account_kind,
        unit_id: b.account.unit_id,
        opening: money.fromUnits(b.openingU),
        inflows: money.fromUnits(b.inflowsU),
        outflows: money.fromUnits(b.outflowsU),
        closing: money.fromUnits(calcCloseU),
        ledger_balance: money.fromUnits(accBalU),
        diff: money.fromUnits(calcCloseU - accBalU),
        reconciled: calcCloseU === accBalU
      });
    });

    const diffU = closingU - ledgerBalU;
    const breakdown = Object.keys(byKind).map(k => ({
      op_kind: k,
      inflow: money.fromUnits(byKind[k].inflowU),
      outflow: money.fromUnits(byKind[k].outflowU),
      net: money.fromUnits(byKind[k].inflowU - byKind[k].outflowU)
    }));

    return {
      currency_code: curr,
      unit_id: effBranch,
      opening: money.fromUnits(openingU),
      inflows: money.fromUnits(inflowsU),
      outflows: money.fromUnits(outflowsU),
      net_change: money.fromUnits(inflowsU - outflowsU),
      closing: money.fromUnits(closingU),
      ledger_balance: money.fromUnits(ledgerBalU),
      diff: money.fromUnits(diffU),
      reconciled: diffU === 0,
      accounts: accDetails,
      breakdown,
      _units: { openingU, inflowsU, outflowsU, closingU, ledgerBalU, diffU }
    };
  }

  // (c) AR & Deposits Aging (0-30 / 31-60 / 61-90 / 90+)
  function computeArAging(data, curr, effBranch, toIso) {
    const asOfMs = parseDateUtc(toIso) || parseDateUtc(todayIso());
    const invoices = data.docs.filter(d =>
      d.doc_kind === 'INVOICE' &&
      d.state !== 'CANCELLED' &&
      d.state !== 'VOID' &&
      d.currency_code === curr &&
      inUnit(d.unit_id, effBranch)
    );

    const rows = [];
    const bucketsU = { b0_30: 0, b31_60: 0, b61_90: 0, b90p: 0 };
    let totInvU = 0, totPaidU = 0, totDueU = 0, totUnappU = 0, totDepHeldU = 0;

    const seenBookings = new Set();

    // Helper: compute unapplied & deposit held for a booking in curr
    function bookingExtra(bkgId) {
      let unappInU = 0, unappUsedU = 0, depInU = 0, depDeductU = 0, depRefU = 0;
      data.ops.forEach(o => {
        if (o.booking_id !== bkgId || o.state !== 'POSTED') return;
        const c = String(o.settlement_currency || o.currency_code || '').toUpperCase();
        if (c !== curr) return;
        const u = money.toUnits(o.settlement_amount != null ? o.settlement_amount : o.amount);
        if (o.op_kind === 'CUSTOMER_PAY' && o.effect_bucket === 'UNAPPLIED') unappInU += u;
        if (o.op_kind === 'APPLY_UNAPPLIED') unappUsedU += u;
        if (o.op_kind === 'DEPOSIT_IN') depInU += u;
        if (o.op_kind === 'DEPOSIT_DEDUCT') depDeductU += u;
        if (o.op_kind === 'DEPOSIT_REFUND') depRefU += u;
      });
      return {
        unappliedU: Math.max(0, unappInU - unappUsedU),
        depositHeldU: Math.max(0, depInU - depDeductU - depRefU)
      };
    }

    function bucketOf(days) {
      if (days <= 30) return { key: 'b0_30', label: '0–30 يوم', tone: 'ok' };
      if (days <= 60) return { key: 'b31_60', label: '31–60 يوم', tone: 'info' };
      if (days <= 90) return { key: 'b61_90', label: '61–90 يوم', tone: 'warn' };
      return { key: 'b90p', label: '+90 يوم', tone: 'err' };
    }

    invoices.forEach(inv => {
      const calc = ops.invoiceDue(inv.id);
      const invU = money.toUnits(calc.invoiced);
      const paidU = money.toUnits(calc.paid);
      const dueU = money.toUnits(calc.due);
      const bkg = data.bookings.find(b => b.id === inv.booking_id);
      const refDate = inv.due_at || inv.issued_at || toIso;
      const refMs = parseDateUtc(refDate) || asOfMs;
      const ageDays = Math.max(0, Math.round((asOfMs - refMs) / 86400000));
      const bkt = bucketOf(ageDays);

      const extra = inv.booking_id ? bookingExtra(inv.booking_id) : { unappliedU: 0, depositHeldU: 0 };
      if (inv.booking_id) seenBookings.add(inv.booking_id);

      totInvU += invU;
      totPaidU += paidU;
      totDueU += dueU;
      totUnappU += extra.unappliedU;
      totDepHeldU += extra.depositHeldU;
      if (dueU > 0) bucketsU[bkt.key] += dueU;

      rows.push({
        document_no: inv.document_no || inv.id,
        booking_id: inv.booking_id || '—',
        unit_id: inv.unit_id,
        customer_name: (inv.party_snapshot && inv.party_snapshot.name) || (bkg && bkg.customer_name) || '—',
        issued_at: String(inv.issued_at || '').slice(0, 10) || '—',
        due_at: String(inv.due_at || '').slice(0, 10) || '—',
        age_days: ageDays,
        bucket: bkt.label,
        bucket_tone: dueU > 0 ? bkt.tone : 'muted',
        invoiced: money.fromUnits(invU),
        paid: money.fromUnits(paidU),
        due: money.fromUnits(dueU),
        unapplied: money.fromUnits(extra.unappliedU),
        deposit_held: money.fromUnits(extra.depositHeldU),
        recognized: calc.recognized
      });
    });

    // Also include bookings with unapplied funds or deposits held in curr that have no invoice yet
    const extraBkgIds = new Set();
    data.ops.forEach(o => {
      if (!o.booking_id || seenBookings.has(o.booking_id) || o.state !== 'POSTED') return;
      if (!inUnit(o.unit_id, effBranch)) return;
      const c = String(o.settlement_currency || o.currency_code || '').toUpperCase();
      if (c !== curr) return;
      if ((o.op_kind === 'CUSTOMER_PAY' && o.effect_bucket === 'UNAPPLIED') || o.op_kind === 'DEPOSIT_IN') {
        extraBkgIds.add(o.booking_id);
      }
    });

    extraBkgIds.forEach(bkgId => {
      const extra = bookingExtra(bkgId);
      if (extra.unappliedU === 0 && extra.depositHeldU === 0) return;
      const bkg = data.bookings.find(b => b.id === bkgId);
      const unitId = (bkg && bkg.unit_id) || (data.ops.find(o => o.booking_id === bkgId) || {}).unit_id || 'BR-SAN';
      totUnappU += extra.unappliedU;
      totDepHeldU += extra.depositHeldU;
      rows.push({
        document_no: 'بدون فاتورة بعد',
        booking_id: bkgId,
        unit_id: unitId,
        customer_name: (bkg && bkg.customer_name) || bkgId,
        issued_at: bkg ? String(bkg.created_at || '').slice(0, 10) : '—',
        due_at: '—',
        age_days: 0,
        bucket: '0–30 يوم',
        bucket_tone: 'info',
        invoiced: 0,
        paid: 0,
        due: 0,
        unapplied: money.fromUnits(extra.unappliedU),
        deposit_held: money.fromUnits(extra.depositHeldU),
        recognized: false
      });
    });

    return {
      currency_code: curr,
      rows,
      totals: {
        invoiced: money.fromUnits(totInvU),
        paid: money.fromUnits(totPaidU),
        due: money.fromUnits(totDueU),
        unapplied: money.fromUnits(totUnappU),
        deposit_held: money.fromUnits(totDepHeldU)
      },
      buckets: {
        b0_30: money.fromUnits(bucketsU.b0_30),
        b31_60: money.fromUnits(bucketsU.b31_60),
        b61_90: money.fromUnits(bucketsU.b61_90),
        b90p: money.fromUnits(bucketsU.b90p)
      },
      _units: { totInvU, totPaidU, totDueU, totUnappU, totDepHeldU, bucketsU }
    };
  }

  // (d) AP Aging (Supplier Payables + Beneficiary Status Badge)
  function computeApAging(data, curr, effBranch) {
    const supIds = new Set();
    data.ops.forEach(o => {
      if (!o.supplier_id) return;
      if (!inUnit(o.unit_id, effBranch)) return;
      const c = String(o.settlement_currency || o.currency_code || '').toUpperCase();
      if (c === curr) supIds.add(o.supplier_id);
    });
    data.workOrders.forEach(w => {
      if (w.work_kind === 'SUPPLIER_ORDER' && w.supplier_id && w.currency_code === curr && inUnit(w.unit_id, effBranch)) {
        supIds.add(w.supplier_id);
      }
    });
    // Always surface any supplier with a blocked/pending beneficiary (like BEN-004) in the selected currency/branch
    data.beneficiaries.forEach(b => {
      if (b.owner_kind === 'SUPPLIER' && b.currency_code === curr && inUnit(b.unit_id, effBranch)) {
        if (b.id === 'BEN-004' || b.state === 'PENDING_APPROVAL' || b.state === 'SUSPENDED' || b.state === 'BLOCKED') {
          supIds.add(b.owner_id);
        }
      }
    });

    const rows = [];
    let totAccU = 0, totPaidU = 0, totOffU = 0, totNetU = 0, totAdvU = 0, totPendU = 0;

    supIds.forEach(supId => {
      const sup = data.suppliers.find(s => s.id === supId);
      let accU = 0, paidU = 0, offU = 0, advInU = 0, pendPayU = 0;
      let unitId = (sup && sup.managing_unit_id) || effBranch;

      data.ops.forEach(o => {
        if (o.supplier_id !== supId) return;
        const c = String(o.settlement_currency || o.currency_code || '').toUpperCase();
        if (c !== curr) return;
        if (!inUnit(o.unit_id, effBranch)) return;
        unitId = o.unit_id || unitId;
        const u = money.toUnits(o.settlement_amount != null ? o.settlement_amount : o.amount);
        if (o.op_kind === 'SUPPLIER_ACCRUAL' && o.state === 'POSTED') accU += u;
        if (o.op_kind === 'SUPPLIER_PAYOUT' && o.state === 'POSTED') paidU += u;
        if (o.op_kind === 'SUPPLIER_PAYOUT' && (o.state === 'AWAITING_APPROVAL' || o.state === 'APPROVED' || o.state === 'EXECUTION_PENDING')) pendPayU += u;
        if (o.op_kind === 'ADVANCE_OFFSET' && o.state === 'POSTED') offU += u;
        if (o.op_kind === 'SUPPLIER_ADVANCE' && o.state === 'POSTED') advInU += u;
      });

      const netPayableU = Math.max(0, accU - paidU - offU);
      const openAdvU = Math.max(0, advInU - offU);

      // Beneficiary check (strictly flags BEN-004 and unverified/pending beneficiaries)
      const benInfo = handoff.getVerifiedBeneficiary('SUPPLIER', supId, curr);
      const benList = data.beneficiaries.filter(b => b.owner_kind === 'SUPPLIER' && b.owner_id === supId);
      const ben004 = benList.find(b => b.id === 'BEN-004');
      let benBadge = { id: '—', text: 'غير مسجّل', tone: 'muted', blocked: false };
      if (ben004 && ben004.state !== 'ACTIVE') {
        benBadge = { id: 'BEN-004', text: 'موقوف — بانتظار الاعتماد (BEN-004)', tone: 'err', blocked: true };
      } else if (benInfo.pending) {
        benBadge = { id: benInfo.pending.id, text: `بانتظار الاعتماد (${benInfo.pending.id})`, tone: 'err', blocked: true };
      } else if (benInfo.active) {
        benBadge = { id: benInfo.active.id, text: `موثّق ونشط (${benInfo.active.id})`, tone: 'ok', blocked: false };
      } else if (benList.some(b => b.state === 'SUSPENDED' || b.state === 'BLOCKED')) {
        const blk = benList.find(b => b.state === 'SUSPENDED' || b.state === 'BLOCKED');
        benBadge = { id: blk.id, text: `موقوف (${blk.id})`, tone: 'err', blocked: true };
      }

      totAccU += accU;
      totPaidU += paidU;
      totOffU += offU;
      totNetU += netPayableU;
      totAdvU += openAdvU;
      totPendU += pendPayU;

      rows.push({
        supplier_id: supId,
        supplier_name: (sup && (sup.name || sup.supplier_name)) || supId,
        unit_id: unitId === 'ALL' ? '—' : unitId,
        accrued: money.fromUnits(accU),
        paid: money.fromUnits(paidU),
        offset: money.fromUnits(offU),
        pending_payout: money.fromUnits(pendPayU),
        net_payable: money.fromUnits(netPayableU),
        open_advances: money.fromUnits(openAdvU),
        ben_id: benBadge.id,
        ben_text: benBadge.text,
        ben_tone: benBadge.tone,
        ben_blocked: benBadge.blocked
      });
    });

    rows.sort((a, b) => (b.ben_blocked ? 1 : 0) - (a.ben_blocked ? 1 : 0) || b.net_payable - a.net_payable);

    return {
      currency_code: curr,
      rows,
      totals: {
        accrued: money.fromUnits(totAccU),
        paid: money.fromUnits(totPaidU),
        offset: money.fromUnits(totOffU),
        pending_payout: money.fromUnits(totPendU),
        net_payable: money.fromUnits(totNetU),
        open_advances: money.fromUnits(totAdvU)
      },
      _units: { totAccU, totPaidU, totOffU, totNetU, totAdvU, totPendU }
    };
  }

  // (e) Branch Performance (BR-SAN vs BR-ADN vs BR-TAZ side-by-side)
  function computeBranchPerformance(data, curr, fromIso, toIso) {
    const branches = BRANCH_IDS.map(bId => {
      const pnl = computePnL(data, curr, bId, fromIso, toIso);
      const cf = computeCashFlow(data, curr, bId, fromIso, toIso);
      const bkgCount = data.bookings.filter(b => b.unit_id === bId && b.currency_code === curr).length;
      const totalBkgAllCurr = data.bookings.filter(b => b.unit_id === bId).length;
      return {
        unit_id: bId,
        branch_name: getBranchName(bId),
        bookings_curr: bkgCount,
        bookings_total: totalBkgAllCurr,
        recognized_revenue: pnl.total_income,
        deferred_revenue: pnl.prepaid_closing,
        costs: pnl.total_expenses,
        net_profit: pnl.net_profit,
        margin_pct: pnl.margin_pct,
        cash_balance: cf.ledger_balance,
        reconciled: cf.reconciled
      };
    });
    return { currency_code: curr, branches };
  }

  // (f) Booking Profitability (Phase 3 + Phase 4 + Phase 5)
  function computeBookingProfitability(data, curr, effBranch) {
    const bkgs = data.bookings.filter(b =>
      b.currency_code === curr && inUnit(b.unit_id, effBranch)
    );

    const rows = [];
    let totContractU = 0, totInvoicedU = 0, totRevU = 0, totCostU = 0, totDmgU = 0, totProfitU = 0;

    bkgs.forEach(b => {
      const contractU = money.toUnits(b.total_amount || b.effective_price || 0);
      const invs = data.docs.filter(d => d.doc_kind === 'INVOICE' && d.booking_id === b.id && d.currency_code === curr && d.state !== 'CANCELLED');
      const invoicedU = invs.reduce((s, d) => s + money.toUnits(d.total_amount || 0), 0);

      // Phase 4: Supplier Work Orders & Damages
      const wos = data.workOrders.filter(w => w.work_kind === 'SUPPLIER_ORDER' && w.booking_id === b.id && w.currency_code === curr && w.state !== 'CANCELLED');
      const woCostU = wos.reduce((s, w) => s + money.toUnits(w.accepted_amount > 0 ? w.accepted_amount : (w.agreed_amount || w.total_amount || 0)), 0);
      const dmgLines = handoff.getApprovedDamages(b.id).filter(l => !l.currency_code || l.currency_code === curr);
      const dmgU = dmgLines.reduce((s, l) => s + money.toUnits(l.amount || l.line_total || l.estimated_cost || 0), 0);

      // Phase 5: Recognized Revenue & Posted Supplier Payouts / Accruals
      const p5RevEntries = data.entries.filter(e => e.booking_id === b.id && e.currency_code === curr);
      const p5RevU = sumUnitsByKinds(p5RevEntries, 'REVENUE', 'CREDIT_NORMAL');
      const p5DmgU = sumUnitsByKinds(p5RevEntries, 'DAMAGE_RECOVERY', 'CREDIT_NORMAL');
      const p5SupCostU = sumUnitsByKinds(p5RevEntries, 'SUPPLIER_COST', 'DEBIT_NORMAL');
      const p5PaidOutU = data.ops
        .filter(o => o.booking_id === b.id && o.settlement_currency === curr && o.op_kind === 'SUPPLIER_PAYOUT' && o.state === 'POSTED')
        .reduce((s, o) => s + money.toUnits(o.settlement_amount || o.amount), 0);

      const isClosed = b.state === 'CLOSED' || p5RevU > 0;
      const effectiveRevU = isClosed ? (p5RevU > 0 ? p5RevU : (invoicedU > 0 ? invoicedU : contractU)) : (invoicedU > 0 ? invoicedU : contractU);
      const effectiveDmgU = p5DmgU > 0 ? p5DmgU : dmgU;
      const effectiveCostU = Math.max(p5SupCostU, woCostU);
      const grossProfitU = (effectiveRevU + effectiveDmgU) - effectiveCostU;
      const marginStr = (effectiveRevU + effectiveDmgU) > 0 ? pct(grossProfitU, effectiveRevU + effectiveDmgU) : '0.0%';

      totContractU += contractU;
      totInvoicedU += invoicedU;
      totRevU += p5RevU;
      totCostU += effectiveCostU;
      totDmgU += effectiveDmgU;
      totProfitU += grossProfitU;

      rows.push({
        booking_id: b.id,
        booking_no: b.booking_no || b.id,
        unit_id: b.unit_id,
        customer_name: b.customer_name || '—',
        status_label: isClosed ? 'محقق CLOSED' : 'مؤجل OPEN',
        is_closed: isClosed,
        contract: money.fromUnits(contractU),
        invoiced: money.fromUnits(invoicedU),
        recognized_rev: money.fromUnits(p5RevU),
        supplier_cost: money.fromUnits(effectiveCostU),
        supplier_paid: money.fromUnits(p5PaidOutU),
        damage_recovery: money.fromUnits(effectiveDmgU),
        gross_profit: money.fromUnits(grossProfitU),
        margin_pct: marginStr
      });
    });

    return {
      currency_code: curr,
      rows,
      totals: {
        contract: money.fromUnits(totContractU),
        invoiced: money.fromUnits(totInvoicedU),
        recognized_rev: money.fromUnits(totRevU),
        supplier_cost: money.fromUnits(totCostU),
        damage_recovery: money.fromUnits(totDmgU),
        gross_profit: money.fromUnits(totProfitU)
      }
    };
  }

  // =========================================================================
  // 5. Render Helpers for Each Tab + Export Dataset Builder
  // =========================================================================
  function getActiveReportBundle(data, effBranch) {
    const curr = state.currency;
    const pnl = computePnL(data, curr, effBranch, state.from, state.to);
    const cf = computeCashFlow(data, curr, effBranch, state.from, state.to);
    const ar = computeArAging(data, curr, effBranch, state.to);
    const ap = computeApAging(data, curr, effBranch);
    const br = computeBranchPerformance(data, curr, state.from, state.to);
    const pr = computeBookingProfitability(data, curr, effBranch);
    const tb = ledger.trialBalance({ currency_code: curr, unit_id: effBranch, from: state.from, to: state.to });
    return { pnl, cf, ar, ap, br, pr, tb };
  }

  function buildExportPayload(bundle, effBranch) {
    const curr = state.currency;
    const tab = state.activeTab;
    if (tab === 'pnl') {
      const p = bundle.pnl;
      return {
        title: 'قائمة الدخل (P&L)',
        slug: 'pnl',
        headers: ['البند', 'المبلغ', 'العملة', 'التصنيف'],
        rows: [
          ['إيرادات القاعات والمناسبات المحققة (4110)', p.revenue, curr, 'إيراد'],
          ['تعويضات الأضرار المستقطعة (4210)', p.damage_recovery, curr, 'إيراد'],
          ['إجمالي الدخل التشغيلي', p.total_income, curr, 'إجمالي'],
          ['تكاليف خدمات الموردين (5110)', p.supplier_cost, curr, 'مصروف'],
          ['المصروفات التشغيلية المباشرة (5210)', p.operating_expense, curr, 'مصروف'],
          ['فروق جرد الصناديق (5310)', p.cash_short_over, curr, 'مصروف'],
          ['إجمالي التكاليف والمصروفات', p.total_expenses, curr, 'إجمالي'],
          ['صافي الربح / (الخسارة)', p.net_profit, curr, 'صافي'],
          ['معلومة خارج قائمة الدخل: إيرادات مؤجلة غير محققة (2110)', p.prepaid_closing, curr, 'التزام']
        ],
        rawJson: p
      };
    }
    if (tab === 'cashflow') {
      const c = bundle.cf;
      return {
        title: 'ملخص التدفقات النقدية (Cash Flow)',
        slug: 'cashflow',
        headers: ['رمز الحساب', 'اسم الحساب', 'الفرع', 'الرصيد الافتتاحي', 'التدفقات الداخلة', 'التدفقات الخارجة', 'الرصيد الختامي', 'رصيد الأستاذ', 'الفرق'],
        rows: c.accounts.map(a => [a.account_code, a.account_name, a.unit_id, a.opening, a.inflows, a.outflows, a.closing, a.ledger_balance, a.diff]),
        rawJson: c
      };
    }
    if (tab === 'ar_aging') {
      return {
        title: 'أعمار الذمم وتأمينات العملاء (AR Aging)',
        slug: 'ar-aging',
        headers: ['رقم الفاتورة', 'الحجز', 'الفرع', 'العميل', 'الاستحقاق', 'الأيام', 'الشريحة', 'المفوتر', 'المدفوع', 'المستحق', 'غير المطبق', 'التأمين المحتجز'],
        rows: bundle.ar.rows.map(r => [r.document_no, r.booking_id, r.unit_id, r.customer_name, r.due_at, r.age_days, r.bucket, r.invoiced, r.paid, r.due, r.unapplied, r.deposit_held]),
        rawJson: bundle.ar
      };
    }
    if (tab === 'ap_aging') {
      return {
        title: 'أعمار مستحقات الموردين (AP Aging)',
        slug: 'ap-aging',
        headers: ['رمز المورد', 'اسم المورد', 'الفرع', 'المستحق (استحقاق)', 'المدفوع', 'المقاصة', 'صافي المستحق', 'مقدمات مفتوحة', 'قيد الاعتماد', 'حالة المستفيد'],
        rows: bundle.ap.rows.map(r => [r.supplier_id, r.supplier_name, r.unit_id, r.accrued, r.paid, r.offset, r.net_payable, r.open_advances, r.pending_payout, r.ben_text]),
        rawJson: bundle.ap
      };
    }
    if (tab === 'branch_perf') {
      return {
        title: 'أداء الفروع (Branch Performance)',
        slug: 'branch-performance',
        headers: ['الفرع', 'عدد الحجوزات (العملة)', 'الإيراد المحقق', 'الإيراد المؤجل', 'التكاليف والمصروفات', 'صافي الربح', 'هامش الربح', 'رصيد النقد والبنك'],
        rows: bundle.br.branches.map(b => [b.branch_name, b.bookings_curr, b.recognized_revenue, b.deferred_revenue, b.costs, b.net_profit, b.margin_pct, b.cash_balance]),
        rawJson: bundle.br
      };
    }
    return {
      title: 'ربحية الحجز المتكاملة (Booking Profitability)',
      slug: 'booking-profitability',
      headers: ['رقم الحجز', 'الفرع', 'العميل', 'الحالة', 'العقد', 'المفوتر', 'الإيراد المحقق', 'تكاليف الموردين', 'تعويضات الأضرار', 'مجمل الربح', 'هامش الربح'],
      rows: bundle.pr.rows.map(r => [r.booking_no, r.unit_id, r.customer_name, r.status_label, r.contract, r.invoiced, r.recognized_rev, r.supplier_cost, r.damage_recovery, r.gross_profit, r.margin_pct]),
      rawJson: Object.assign({ unit_id: effBranch }, bundle.pr)
    };
  }

  function renderActiveTabHtml(bundle) {
    const curr = state.currency;
    const tab = state.activeTab;

    // (a) P&L
    if (tab === 'pnl') {
      const p = bundle.pnl;
      const profitTone = p._units.netProfitU >= 0 ? 'm5j-kpi-pos' : 'm5j-kpi-neg';
      return `
        <div class="m5j-card">
          <div class="m5j-card-head">
            <h3 class="m5j-card-title">قائمة الدخل (P&amp;L) — بعملة ${esc(curr)}</h3>
            <span class="m5j-badge ${p._units.netProfitU >= 0 ? 'm5j-b-ok' : 'm5j-b-err'}">هامش الصافي: <span class="m5j-ltr">${esc(p.margin_pct)}</span></span>
          </div>
          <div class="m5j-table-wrap">
            <table class="m5j-table">
              <thead><tr><th>رمز الحساب</th><th>البند المحاسبي</th><th style="text-align:left;">المبلغ (${esc(curr)})</th><th>ملاحظات</th></tr></thead>
              <tbody>
                <tr class="m5j-row-sec"><td colspan="4">أولاً: الإيرادات والدخل التشغيلي المحقق</td></tr>
                <tr><td class="m5j-ltr">4110</td><td>إيرادات القاعات والمناسبات المحققة (REVENUE)</td><td class="m5j-num">${fmtNum(p.revenue, curr)}</td><td>تُثبت عند إغلاق المناسبة فقط</td></tr>
                <tr><td class="m5j-ltr">4210</td><td>تعويضات الأضرار المستقطعة (DAMAGE_RECOVERY)</td><td class="m5j-num">${fmtNum(p.damage_recovery, curr)}</td><td>مستقطعة من تأمين التلفيات</td></tr>
                <tr class="m5j-row-total"><td colspan="2">إجمالي الدخل المحقق</td><td class="m5j-num">${fmtNum(p.total_income, curr)}</td><td>REVENUE + DAMAGE_RECOVERY</td></tr>

                <tr class="m5j-row-sec"><td colspan="4">ثانياً: التكاليف والمصروفات التشغيلية</td></tr>
                <tr><td class="m5j-ltr">5110</td><td>تكاليف خدمات الموردين (SUPPLIER_COST)</td><td class="m5j-num">${fmtNum(p.supplier_cost, curr)}</td><td>استحقاقات أوامر العمل المعتمدة</td></tr>
                <tr><td class="m5j-ltr">5210</td><td>المصروفات التشغيلية المباشرة (OPERATING_EXPENSE)</td><td class="m5j-num">${fmtNum(p.operating_expense, curr)}</td><td>سندات الصرف وتسوية العُهد</td></tr>
                <tr><td class="m5j-ltr">5310</td><td>فروق جرد الصناديق (CASH_SHORT_OVER)</td><td class="m5j-num">${fmtNum(p.cash_short_over, curr)}</td><td>عجز / زيادة إقفالات الصندوق</td></tr>
                <tr class="m5j-row-total"><td colspan="2">إجمالي التكاليف والمصروفات</td><td class="m5j-num">${fmtNum(p.total_expenses, curr)}</td><td>SUPPLIER_COST + OPEX + SHORT/OVER</td></tr>

                <tr class="m5j-row-total">
                  <td colspan="2" style="font-size:14px;">صافي الربح / (الخسارة) للفترة</td>
                  <td class="m5j-num ${profitTone}" style="font-size:14px;">${fmtSignedNum(p.net_profit, curr)}</td>
                  <td>${p._units.netProfitU >= 0 ? 'فترة رابحة' : 'خسارة تشغيلية / لم تُغلق المناسبات بعد'}</td>
                </tr>

                <tr class="m5j-row-info">
                  <td class="m5j-ltr">2110</td>
                  <td>معلومة خارج قائمة الدخل — الإيرادات المؤجلة (PREPAID_REVENUE)</td>
                  <td class="m5j-num">${fmtNum(p.prepaid_closing, curr)}</td>
                  <td>التزام غير محقق لا يدخل في صافي الربح حتى إغلاق المناسبة</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // (b) Cash Flow
    if (tab === 'cashflow') {
      const c = bundle.cf;
      return `
        <div class="m5j-card">
          <div class="m5j-card-head">
            <h3 class="m5j-card-title">ملخص التدفقات النقدية (Cash Flow) — بعملة ${esc(curr)}</h3>
            <span class="m5j-badge ${c.reconciled ? 'm5j-b-ok' : 'm5j-b-err'}">
              ${c.reconciled ? '✓ مطابق لأرصدة الصناديق والبنوك' : '✕ يوجد فرق تسوية: ' + money.fmt(c.diff, curr)}
            </span>
          </div>
          <div class="m5j-card-body" style="padding-bottom:8px;">
            <div class="m5j-kpis">
              <div class="m5j-kpi"><div class="m5j-kpi-label">الرصيد الافتتاحي</div><div class="m5j-kpi-val">${fmtNum(c.opening, curr)}</div><div class="m5j-kpi-sub">قبل ${esc(state.from)}</div></div>
              <div class="m5j-kpi"><div class="m5j-kpi-label">إجمالي التدفقات الداخلة (+)</div><div class="m5j-kpi-val m5j-kpi-pos">${fmtNum(c.inflows, curr)}</div><div class="m5j-kpi-sub">مقبوضات وتأمينات وردّ عُهد</div></div>
              <div class="m5j-kpi"><div class="m5j-kpi-label">إجمالي التدفقات الخارجة (−)</div><div class="m5j-kpi-val m5j-kpi-neg">${fmtNum(c.outflows, curr)}</div><div class="m5j-kpi-sub">مصروفات ومستحقات وسُلف</div></div>
              <div class="m5j-kpi"><div class="m5j-kpi-label">الرصيد الختامي (مطابق للأستاذ)</div><div class="m5j-kpi-val m5j-kpi-info">${fmtNum(c.closing, curr)}</div><div class="m5j-kpi-sub">الأستاذ العام: ${fmtNum(c.ledger_balance, curr)}</div></div>
            </div>
          </div>
          <div class="m5j-table-wrap">
            <table class="m5j-table">
              <thead><tr><th>رمز الحساب</th><th>اسم الحساب النقدي / البنكي</th><th>النوع</th><th style="text-align:left;">افتتاحي</th><th style="text-align:left;">داخل</th><th style="text-align:left;">خارج</th><th style="text-align:left;">ختامي</th><th style="text-align:left;">الأستاذ</th><th>المطابقة</th></tr></thead>
              <tbody>
                ${c.accounts.length ? c.accounts.map(a => `
                  <tr>
                    <td class="m5j-ltr">${esc(a.account_code)}</td>
                    <td>${esc(a.account_name)}</td>
                    <td><span class="m5j-badge m5j-b-info">${a.account_kind === 'CASH' ? 'صندوق' : 'بنك'}</span></td>
                    <td class="m5j-num">${fmtNum(a.opening, curr)}</td>
                    <td class="m5j-num m5j-kpi-pos">${fmtNum(a.inflows, curr)}</td>
                    <td class="m5j-num m5j-kpi-neg">${fmtNum(a.outflows, curr)}</td>
                    <td class="m5j-num"><strong>${fmtNum(a.closing, curr)}</strong></td>
                    <td class="m5j-num">${fmtNum(a.ledger_balance, curr)}</td>
                    <td><span class="m5j-badge ${a.reconciled ? 'm5j-b-ok' : 'm5j-b-err'}">${a.reconciled ? 'مطابق' : 'فرق'}</span></td>
                  </tr>
                `).join('') : `<tr><td colspan="9" class="m5j-empty">لا توجد حسابات نقدية أو بنكية لهذه العملة والفرع.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // (c) AR & Deposits Aging
    if (tab === 'ar_aging') {
      const ar = bundle.ar;
      return `
        <div class="m5j-card">
          <div class="m5j-card-head">
            <h3 class="m5j-card-title">أعمار الذمم وتأمينات العملاء (AR &amp; Deposits Aging) — بعملة ${esc(curr)}</h3>
            <span class="m5j-badge m5j-b-info">تاريخ القياس: <span class="m5j-ltr">${esc(state.to)}</span></span>
          </div>
          <div class="m5j-card-body" style="padding-bottom:8px;">
            <div class="m5j-kpis">
              <div class="m5j-kpi"><div class="m5j-kpi-label">0–30 يوم</div><div class="m5j-kpi-val m5j-kpi-pos">${fmtNum(ar.buckets.b0_30, curr)}</div></div>
              <div class="m5j-kpi"><div class="m5j-kpi-label">31–60 يوم</div><div class="m5j-kpi-val m5j-kpi-info">${fmtNum(ar.buckets.b31_60, curr)}</div></div>
              <div class="m5j-kpi"><div class="m5j-kpi-label">61–90 يوم</div><div class="m5j-kpi-val m5j-kpi-warn">${fmtNum(ar.buckets.b61_90, curr)}</div></div>
              <div class="m5j-kpi"><div class="m5j-kpi-label">+90 يوم</div><div class="m5j-kpi-val m5j-kpi-neg">${fmtNum(ar.buckets.b90p, curr)}</div></div>
            </div>
          </div>
          <div class="m5j-table-wrap">
            <table class="m5j-table">
              <thead><tr><th>الفاتورة</th><th>الحجز</th><th>العميل</th><th>الاستحقاق</th><th>الشريحة</th><th style="text-align:left;">المفوتر</th><th style="text-align:left;">المدفوع</th><th style="text-align:left;">المستحق</th><th style="text-align:left;">غير مطبق</th><th style="text-align:left;">تأمين محتجز</th></tr></thead>
              <tbody>
                ${ar.rows.length ? ar.rows.map(r => `
                  <tr>
                    <td class="m5j-ltr">${esc(r.document_no)}</td>
                    <td class="m5j-ltr">${esc(r.booking_id)}</td>
                    <td>${esc(r.customer_name)}</td>
                    <td class="m5j-ltr">${esc(r.due_at)}</td>
                    <td><span class="m5j-badge m5j-b-${esc(r.bucket_tone)}">${esc(r.bucket)} (${r.age_days}ي)</span></td>
                    <td class="m5j-num">${fmtNum(r.invoiced, curr)}</td>
                    <td class="m5j-num m5j-kpi-pos">${fmtNum(r.paid, curr)}</td>
                    <td class="m5j-num ${r.due > 0 ? 'm5j-kpi-neg' : ''}"><strong>${fmtNum(r.due, curr)}</strong></td>
                    <td class="m5j-num m5j-kpi-info">${fmtNum(r.unapplied, curr)}</td>
                    <td class="m5j-num m5j-kpi-warn">${fmtNum(r.deposit_held, curr)}</td>
                  </tr>
                `).join('') : `<tr><td colspan="10" class="m5j-empty">لا توجد ذمم أو تأمينات عملاء بهذه العملة.</td></tr>`}
                ${ar.rows.length ? `
                  <tr class="m5j-row-total">
                    <td colspan="5">الإجمالي (${ar.rows.length} سجل)</td>
                    <td class="m5j-num">${fmtNum(ar.totals.invoiced, curr)}</td>
                    <td class="m5j-num">${fmtNum(ar.totals.paid, curr)}</td>
                    <td class="m5j-num">${fmtNum(ar.totals.due, curr)}</td>
                    <td class="m5j-num">${fmtNum(ar.totals.unapplied, curr)}</td>
                    <td class="m5j-num">${fmtNum(ar.totals.deposit_held, curr)}</td>
                  </tr>
                ` : ''}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // (d) AP Aging
    if (tab === 'ap_aging') {
      const ap = bundle.ap;
      const blockedCount = ap.rows.filter(r => r.ben_blocked).length;
      return `
        ${blockedCount > 0 ? `<div class="m5j-banner m5j-banner-err">⚠ تنبيه رقابة مالية: يوجد <strong>${blockedCount}</strong> مستفيد/مورد بحساب بنكي موقوف أو بانتظار الاعتماد (مثل BEN-004). يُمنع الصرف حتى اعتماد التغيير عبر الرقابة الرباعية.</div>` : ''}
        <div class="m5j-card">
          <div class="m5j-card-head">
            <h3 class="m5j-card-title">أعمار مستحقات الموردين (AP Aging) — بعملة ${esc(curr)}</h3>
            <span class="m5j-badge ${blockedCount > 0 ? 'm5j-b-err' : 'm5j-b-ok'}">موقوف/معلق: ${blockedCount}</span>
          </div>
          <div class="m5j-table-wrap">
            <table class="m5j-table">
              <thead><tr><th>المورد</th><th>الفرع</th><th style="text-align:left;">الاستحقاق</th><th style="text-align:left;">المدفوع</th><th style="text-align:left;">المقاصة</th><th style="text-align:left;">صافي المستحق</th><th style="text-align:left;">مقدمات مفتوحة</th><th style="text-align:left;">قيد الصرف</th><th>حالة المستفيد</th></tr></thead>
              <tbody>
                ${ap.rows.length ? ap.rows.map(r => `
                  <tr class="${r.ben_blocked ? 'm5j-row-blocked' : ''}">
                    <td><strong>${esc(r.supplier_name)}</strong><div class="m5j-ltr" style="font-size:11px;color:#64748b;">${esc(r.supplier_id)}</div></td>
                    <td>${esc(getBranchName(r.unit_id))}</td>
                    <td class="m5j-num">${fmtNum(r.accrued, curr)}</td>
                    <td class="m5j-num m5j-kpi-pos">${fmtNum(r.paid, curr)}</td>
                    <td class="m5j-num">${fmtNum(r.offset, curr)}</td>
                    <td class="m5j-num ${r.net_payable > 0 ? 'm5j-kpi-neg' : ''}"><strong>${fmtNum(r.net_payable, curr)}</strong></td>
                    <td class="m5j-num m5j-kpi-info">${fmtNum(r.open_advances, curr)}</td>
                    <td class="m5j-num m5j-kpi-warn">${fmtNum(r.pending_payout, curr)}</td>
                    <td><span class="m5j-badge m5j-b-${esc(r.ben_tone)}">${r.ben_blocked ? '⛔ ' : '✓ '}${esc(r.ben_text)}</span></td>
                  </tr>
                `).join('') : `<tr><td colspan="9" class="m5j-empty">لا توجد مستحقات أو مقدمات موردين بهذه العملة.</td></tr>`}
                ${ap.rows.length ? `
                  <tr class="m5j-row-total">
                    <td colspan="2">الإجمالي</td>
                    <td class="m5j-num">${fmtNum(ap.totals.accrued, curr)}</td>
                    <td class="m5j-num">${fmtNum(ap.totals.paid, curr)}</td>
                    <td class="m5j-num">${fmtNum(ap.totals.offset, curr)}</td>
                    <td class="m5j-num">${fmtNum(ap.totals.net_payable, curr)}</td>
                    <td class="m5j-num">${fmtNum(ap.totals.open_advances, curr)}</td>
                    <td class="m5j-num">${fmtNum(ap.totals.pending_payout, curr)}</td>
                    <td>—</td>
                  </tr>
                ` : ''}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // (e) Branch Performance
    if (tab === 'branch_perf') {
      const br = bundle.br;
      const maxCash = Math.max(1, ...br.branches.map(b => money.toUnits(b.cash_balance)));
      return `
        <div class="m5j-grid-3">
          ${br.branches.map(b => {
            const w = Math.max(2, Math.min(100, Math.round((Math.max(0, money.toUnits(b.cash_balance)) * 100) / maxCash)));
            return `
              <div class="m5j-br-card">
                <div class="m5j-br-head">
                  <strong>${esc(b.branch_name)}</strong>
                  <span class="m5j-badge m5j-b-muted m5j-ltr">${esc(b.unit_id)}</span>
                </div>
                <div class="m5j-br-row"><span>عدد الحجوزات (${esc(curr)})</span><strong>${b.bookings_curr} <span style="font-size:11px;color:#64748b;">(من ${b.bookings_total})</span></strong></div>
                <div class="m5j-br-row"><span>الإيراد المحقق</span><strong class="m5j-kpi-pos">${fmtNum(b.recognized_revenue, curr)}</strong></div>
                <div class="m5j-br-row"><span>الإيراد المؤجل (التزام)</span><strong class="m5j-kpi-warn">${fmtNum(b.deferred_revenue, curr)}</strong></div>
                <div class="m5j-br-row"><span>التكاليف والمصروفات</span><strong class="m5j-kpi-neg">${fmtNum(b.costs, curr)}</strong></div>
                <div class="m5j-br-row" style="border-top:1px dashed #cbd5e1;padding-top:6px;"><span>صافي الربح / الهامش</span><strong>${fmtSignedNum(b.net_profit, curr)} (${esc(b.margin_pct)})</strong></div>
                <div>
                  <div class="m5j-br-row"><span>رصيد النقد والبنك</span><strong class="m5j-kpi-info">${fmtNum(b.cash_balance, curr)}</strong></div>
                  <div class="m5j-bar-track"><div class="m5j-bar-fill" style="width:${w}%;background:#2563eb;"></div></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
        <div class="m5j-card">
          <div class="m5j-card-head"><h3 class="m5j-card-title">مقارنة أداء الفروع جنباً إلى جنب — بعملة ${esc(curr)}</h3></div>
          <div class="m5j-table-wrap">
            <table class="m5j-table">
              <thead><tr><th>الفرع</th><th>الحجوزات (${esc(curr)})</th><th style="text-align:left;">الإيراد المحقق</th><th style="text-align:left;">الإيراد المؤجل</th><th style="text-align:left;">التكاليف</th><th style="text-align:left;">صافي الربح</th><th>الهامش</th><th style="text-align:left;">الرصيد النقدي والبنكي</th></tr></thead>
              <tbody>
                ${br.branches.map(b => `
                  <tr>
                    <td><strong>${esc(b.branch_name)}</strong> <span class="m5j-ltr" style="font-size:11px;color:#64748b;">(${esc(b.unit_id)})</span></td>
                    <td>${b.bookings_curr}</td>
                    <td class="m5j-num m5j-kpi-pos">${fmtNum(b.recognized_revenue, curr)}</td>
                    <td class="m5j-num m5j-kpi-warn">${fmtNum(b.deferred_revenue, curr)}</td>
                    <td class="m5j-num m5j-kpi-neg">${fmtNum(b.costs, curr)}</td>
                    <td class="m5j-num"><strong>${fmtSignedNum(b.net_profit, curr)}</strong></td>
                    <td><span class="m5j-ltr">${esc(b.margin_pct)}</span></td>
                    <td class="m5j-num m5j-kpi-info"><strong>${fmtNum(b.cash_balance, curr)}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // (f) Booking Profitability
    const pr = bundle.pr;
    return `
      <div class="m5j-card">
        <div class="m5j-card-head">
          <h3 class="m5j-card-title">ربحية الحجز المتكاملة (المرحلة 3 + 4 + 5) — بعملة ${esc(curr)}</h3>
          <span class="m5j-badge m5j-b-info">إجمالي الحجوزات: ${pr.rows.length}</span>
        </div>
        <div class="m5j-table-wrap">
          <table class="m5j-table">
            <thead><tr><th>الحجز</th><th>العميل</th><th>الحالة</th><th style="text-align:left;">العقد</th><th style="text-align:left;">المفوتر</th><th style="text-align:left;">الإيراد المحقق</th><th style="text-align:left;">تكلفة الموردين</th><th style="text-align:left;">تعويض أضرار</th><th style="text-align:left;">مجمل الربح</th><th>الهامش</th></tr></thead>
            <tbody>
              ${pr.rows.length ? pr.rows.map(r => `
                <tr>
                  <td><strong class="m5j-ltr">${esc(r.booking_no)}</strong><div class="m5j-ltr" style="font-size:11px;color:#64748b;">${esc(r.booking_id)}</div></td>
                  <td>${esc(r.customer_name)}</td>
                  <td><span class="m5j-badge ${r.is_closed ? 'm5j-b-ok' : 'm5j-b-warn'}">${esc(r.status_label)}</span></td>
                  <td class="m5j-num">${fmtNum(r.contract, curr)}</td>
                  <td class="m5j-num">${fmtNum(r.invoiced, curr)}</td>
                  <td class="m5j-num m5j-kpi-pos">${fmtNum(r.recognized_rev, curr)}</td>
                  <td class="m5j-num m5j-kpi-neg">${fmtNum(r.supplier_cost, curr)}</td>
                  <td class="m5j-num m5j-kpi-info">${fmtNum(r.damage_recovery, curr)}</td>
                  <td class="m5j-num ${r.gross_profit >= 0 ? 'm5j-kpi-pos' : 'm5j-kpi-neg'}"><strong>${fmtSignedNum(r.gross_profit, curr)}</strong></td>
                  <td><span class="m5j-ltr">${esc(r.margin_pct)}</span></td>
                </tr>
              `).join('') : `<tr><td colspan="10" class="m5j-empty">لا توجد حجوزات مطابقة لهذه العملة والفرع.</td></tr>`}
              ${pr.rows.length ? `
                <tr class="m5j-row-total">
                  <td colspan="3">الإجمالي</td>
                  <td class="m5j-num">${fmtNum(pr.totals.contract, curr)}</td>
                  <td class="m5j-num">${fmtNum(pr.totals.invoiced, curr)}</td>
                  <td class="m5j-num">${fmtNum(pr.totals.recognized_rev, curr)}</td>
                  <td class="m5j-num">${fmtNum(pr.totals.supplier_cost, curr)}</td>
                  <td class="m5j-num">${fmtNum(pr.totals.damage_recovery, curr)}</td>
                  <td class="m5j-num">${fmtSignedNum(pr.totals.gross_profit, curr)}</td>
                  <td>—</td>
                </tr>
              ` : ''}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 6. A4 Executive Print Pack
  // =========================================================================
  function openExecutivePrintPack(bundle, effBranch) {
    const curr = state.currency;
    const exp = buildExportPayload(bundle, effBranch);
    const p = bundle.pnl;
    const c = bundle.cf;
    const tb = bundle.tb;

    const kpiSummaryHtml = `
      <div class="m5j-print-kpis">
        <div class="m5j-print-kpi"><div class="m5j-print-kpi-l">الدخل المحقق (P&amp;L)</div><div class="m5j-print-kpi-v">${fmtNum(p.total_income, curr)}</div></div>
        <div class="m5j-print-kpi"><div class="m5j-print-kpi-l">إجمالي المصروفات والتكاليف</div><div class="m5j-print-kpi-v">${fmtNum(p.total_expenses, curr)}</div></div>
        <div class="m5j-print-kpi"><div class="m5j-print-kpi-l">صافي الربح / (الخسارة)</div><div class="m5j-print-kpi-v">${fmtSignedNum(p.net_profit, curr)}</div></div>
        <div class="m5j-print-kpi"><div class="m5j-print-kpi-l">إيرادات مؤجلة (معلومة 2110)</div><div class="m5j-print-kpi-v">${fmtNum(p.prepaid_closing, curr)}</div></div>
        <div class="m5j-print-kpi"><div class="m5j-print-kpi-l">رصيد النقد والبنك الختامي</div><div class="m5j-print-kpi-v">${fmtNum(c.ledger_balance, curr)}</div></div>
        <div class="m5j-print-kpi"><div class="m5j-print-kpi-l">صافي مستحقات الموردين</div><div class="m5j-print-kpi-v">${fmtNum(bundle.ap.totals.net_payable, curr)}</div></div>
      </div>
    `;

    const tbStampHtml = `
      <div class="m5j-print-tb-stamp ${tb.balanced ? '' : 'm5j-err'}">
        <span>${tb.balanced ? '✓ ختم سلامة ميزان المراجعة: متوازن بالكامل (ΣDR === ΣCR)' : '✕ تحذير: ميزان المراجعة غير متوازن'}</span>
        <span class="m5j-ltr">ΣDR: ${esc(money.fmt(tb.raw_dr, curr))} | ΣCR: ${esc(money.fmt(tb.raw_cr, curr))} | Diff: ${esc(money.fmt(tb.diff, curr))}</span>
      </div>
    `;

    const html = print.renderVoucherHtml({
      title: `الحزمة التنفيذية للتقارير — ${exp.title}`,
      docNo: `RPT-${effBranch}-${curr}-${todayIso().replace(/-/g, '')}`,
      branch: getBranchName(effBranch),
      date: todayIso(),
      currency: curr,
      meta: [
        { label: 'الفترة الزمنية', value: `${state.from} إلى ${state.to}` },
        { label: 'نطاق الفروع', value: getBranchName(effBranch) },
        { label: 'عملة التقرير (معزولة)', value: `${curr} (${currency.LABELS[curr] || curr})` },
        { label: 'حالة مطابقة التدفق النقدي', value: c.reconciled ? 'مطابق لأرصدة الأستاذ العام' : `فرق ${money.fmt(c.diff, curr)}` }
      ],
      summaryHtml: kpiSummaryHtml,
      columns: exp.headers,
      rows: exp.rows.map(r => r.map(cell => esc(typeof cell === 'number' ? money.fmt(cell, curr) : cell))),
      footerNote: `تم استخراج هذا التقرير آلياً من دفتر الأستاذ المزدوج دون خلط عملات.`,
      signatures: ['المحاسب المسؤول', 'المراجع المستقل', 'الإدارة التنفيذية / المالك']
    }) + tbStampHtml;

    print.printHtml(html, `حزمة الطباعة التنفيذية A4 — ${exp.title}`);
    logAudit('report.printed', 'report', exp.slug, { currency: curr, branch: effBranch, from: state.from, to: state.to });
  }

  // =========================================================================
  // 7. Custom Dropdown HTML Helper (No native form drop-downs)
  // =========================================================================
  function ddHtml(id, options, selectedValue) {
    const sel = options.find(o => String(o.value) === String(selectedValue)) || options[0];
    return `
      <div class="m5j-dd" data-m5j-dd="${esc(id)}" data-value="${esc(selectedValue)}">
        <button type="button" class="m5j-dd-btn">
          <span class="m5j-dd-lbl">${esc(sel ? sel.label : 'اختر...')}</span>
          <span aria-hidden="true">▾</span>
        </button>
        <div class="m5j-dd-menu" role="listbox">
          ${options.map(o => `
            <button type="button" class="m5j-dd-opt ${String(o.value) === String(selectedValue) ? 'm5j-dd-selected' : ''}" data-opt-val="${esc(o.value)}">
              <span>${esc(o.label)}</span>
              ${o.meta ? `<span style="font-size:11px;color:#64748b;">${esc(o.meta)}</span>` : ''}
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 8. Main Screen Renderer (#27 reports)
  // =========================================================================
  function render(container, ctx) {
    injectStyles();
    if (!container) return;

    const params = consumeNavParams(PAGE_ID);
    if (params) {
      if (params.tab) state.activeTab = params.tab;
      if (params.currency && currency.isSupported(params.currency)) state.currency = params.currency;
      if (params.branch) state.branchLocal = params.branch;
    }

    const effBranch = resolveEffectiveBranch(ctx, state.branchLocal);
    const rangeCheck = validateDateRange(state.from, state.to);
    state.rangeError = rangeCheck.ok ? null : rangeCheck.error;

    const data = getDbArrays();
    const bundle = getActiveReportBundle(data, effBranch);
    const curr = state.currency;
    const tb = bundle.tb;

    const tabs = [
      { id: 'pnl', label: 'قائمة الدخل (P&L)', count: '4110–5310' },
      { id: 'cashflow', label: 'التدفقات النقدية', count: bundle.cf.accounts.length },
      { id: 'ar_aging', label: 'أعمار الذمم والتأمينات', count: bundle.ar.rows.length },
      { id: 'ap_aging', label: 'أعمار الموردين', count: bundle.ap.rows.length },
      { id: 'branch_perf', label: 'أداء الفروع', count: 3 },
      { id: 'profitability', label: 'ربحية الحجز المتكاملة', count: bundle.pr.rows.length }
    ];

    const currOpts = [
      { value: 'YER-OLD', label: 'ريال يمني قديم (YER-OLD)' }, { value: 'YER-NEW', label: 'ريال يمني جديد (YER-NEW)' },
      { value: 'SAR', label: 'ريال سعودي (SAR)', meta: 'SAR' },
      { value: 'USD', label: 'دولار أمريكي (USD)', meta: 'USD' }
    ];

    const branchOpts = [
      { value: 'ALL', label: 'جميع الفروع', meta: 'ALL' },
      { value: 'BR-SAN', label: getBranchName('BR-SAN'), meta: 'BR-SAN' },
      { value: 'BR-ADN', label: getBranchName('BR-ADN'), meta: 'BR-ADN' },
      { value: 'BR-TAZ', label: getBranchName('BR-TAZ'), meta: 'BR-TAZ' }
    ];

    container.innerHTML = `
      <div class="m5j-wrap" id="m5jRoot">
        <div class="m5j-header">
          <div class="m5j-title-box">
            <h1 class="m5j-title">مركز التقارير العام</h1>
            <div class="m5j-sub">تقارير مالية وتشغيلية حية من دفتر الأستاذ المزدوج — عزل صارم للعملات (لا تُجمع عملتان أبداً)</div>
          </div>
          <div class="m5j-actions">
            <span class="m5j-stamp ${tb.balanced ? 'm5j-stamp-ok' : 'm5j-stamp-err'}">
              ${tb.balanced ? '✓ ميزان المراجعة متوازن (Diff = 0)' : '✕ فرق في ميزان المراجعة'}
            </span>
          </div>
        </div>

        <div class="m5j-controls">
          <div class="m5j-ctrl-group">
            <label class="m5j-ctrl-lbl">العملة (أحادية صارمة)</label>
            ${ddHtml('currency', currOpts, state.currency)}
          </div>
          <div class="m5j-ctrl-group">
            <label class="m5j-ctrl-lbl">الفرع</label>
            ${ddHtml('branch', branchOpts, effBranch)}
          </div>
          <div class="m5j-ctrl-group">
            <label class="m5j-ctrl-lbl">من تاريخ</label>
            <input type="date" class="m5j-date-input" id="m5jFromDate" value="${esc(state.from)}" />
          </div>
          <div class="m5j-ctrl-group">
            <label class="m5j-ctrl-lbl">إلى تاريخ (حد 366 يوماً)</label>
            <input type="date" class="m5j-date-input" id="m5jToDate" value="${esc(state.to)}" />
          </div>
          <div class="m5j-actions" style="margin-right:auto;">
            <button type="button" class="m5j-btn m5j-btn-success" id="m5jExportCsvBtn">⬇ تصدير CSV</button>
            <button type="button" class="m5j-btn" id="m5jExportJsonBtn">⬇ تصدير JSON</button>
            <button type="button" class="m5j-btn m5j-btn-primary" id="m5jPrintPackBtn">🖨️ حزمة A4 التنفيذية</button>
          </div>
        </div>

        ${state.rangeError ? `<div class="m5j-banner m5j-banner-err">⚠ ${esc(state.rangeError)}</div>` : ''}

        <div class="m5j-kpis">
          <div class="m5j-kpi">
            <div class="m5j-kpi-label">صافي الربح / (الخسارة)</div>
            <div class="m5j-kpi-val ${bundle.pnl._units.netProfitU >= 0 ? 'm5j-kpi-pos' : 'm5j-kpi-neg'}">${fmtSignedNum(bundle.pnl.net_profit, curr)}</div>
            <div class="m5j-kpi-sub">الدخل المحقق: ${fmtNum(bundle.pnl.total_income, curr)}</div>
          </div>
          <div class="m5j-kpi">
            <div class="m5j-kpi-label">الإيرادات المؤجلة (2110 — معلومة)</div>
            <div class="m5j-kpi-val m5j-kpi-warn">${fmtNum(bundle.pnl.prepaid_closing, curr)}</div>
            <div class="m5j-kpi-sub">التزام غير محقق خارج الأرباح</div>
          </div>
          <div class="m5j-kpi">
            <div class="m5j-kpi-label">رصيد النقد والبنك</div>
            <div class="m5j-kpi-val m5j-kpi-info">${fmtNum(bundle.cf.ledger_balance, curr)}</div>
            <div class="m5j-kpi-sub">${bundle.cf.reconciled ? '✓ مطابق للتدفقات النقدية' : '✕ يتطلب مراجعة'}</div>
          </div>
          <div class="m5j-kpi">
            <div class="m5j-kpi-label">ذمم العملاء المستحقة</div>
            <div class="m5j-kpi-val m5j-kpi-neg">${fmtNum(bundle.ar.totals.due, curr)}</div>
            <div class="m5j-kpi-sub">تأمينات محتجزة: ${fmtNum(bundle.ar.totals.deposit_held, curr)}</div>
          </div>
          <div class="m5j-kpi">
            <div class="m5j-kpi-label">صافي مستحقات الموردين</div>
            <div class="m5j-kpi-val">${fmtNum(bundle.ap.totals.net_payable, curr)}</div>
            <div class="m5j-kpi-sub">مقدمات مفتوحة: ${fmtNum(bundle.ap.totals.open_advances, curr)}</div>
          </div>
        </div>

        <div class="m5j-tabs" role="tablist">
          ${tabs.map(t => `
            <button type="button" class="m5j-tab ${state.activeTab === t.id ? 'm5j-tab-active' : ''}" data-m5j-tab="${esc(t.id)}">
              <span>${esc(t.label)}</span>
              <span class="m5j-tab-badge m5j-ltr">${esc(t.count)}</span>
            </button>
          `).join('')}
        </div>

        <div id="m5jTabPanel">${renderActiveTabHtml(bundle)}</div>
      </div>
    `;

    // Bind dropdowns
    const root = container.querySelector('#m5jRoot');
    if (root) {
      root.querySelectorAll('.m5j-dd').forEach(dd => {
        const ddId = dd.getAttribute('data-m5j-dd');
        const btn = dd.querySelector('.m5j-dd-btn');
        if (btn) {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const open = dd.classList.contains('m5j-dd-open');
            root.querySelectorAll('.m5j-dd.m5j-dd-open').forEach(x => x.classList.remove('m5j-dd-open'));
            if (!open) dd.classList.add('m5j-dd-open');
          });
        }
        dd.querySelectorAll('.m5j-dd-opt').forEach(opt => {
          opt.addEventListener('click', (e) => {
            e.stopPropagation();
            const val = opt.getAttribute('data-opt-val');
            dd.classList.remove('m5j-dd-open');
            if (ddId === 'currency') state.currency = val;
            else if (ddId === 'branch') state.branchLocal = val;
            render(container, ctx);
          });
        });
      });
    }

    // Bind Date Inputs with 366-day max guard
    const fromEl = container.querySelector('#m5jFromDate');
    const toEl = container.querySelector('#m5jToDate');
    function handleDateChange() {
      const f = fromEl ? fromEl.value : state.from;
      const t = toEl ? toEl.value : state.to;
      const chk = validateDateRange(f, t);
      state.from = f;
      state.to = t;
      if (!chk.ok) {
        ui.toast(chk.error, 'error');
      }
      render(container, ctx);
    }
    if (fromEl) fromEl.addEventListener('change', handleDateChange);
    if (toEl) toEl.addEventListener('change', handleDateChange);

    // Bind Tabs
    container.querySelectorAll('[data-m5j-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.getAttribute('data-m5j-tab');
        render(container, ctx);
      });
    });

    // Bind Export CSV (UTF-8 BOM + Formula-Injection Sanitization)
    const csvBtn = container.querySelector('#m5jExportCsvBtn');
    if (csvBtn) {
      csvBtn.addEventListener('click', () => {
        if (state.rangeError) { ui.toast(state.rangeError, 'error'); return; }
        const exp = buildExportPayload(bundle, effBranch);
        const csvContent = toCsvString(exp.headers, exp.rows);
        downloadFile(`mrasim-${exp.slug}-${curr}-${todayIso()}.csv`, csvContent, 'text/csv;charset=utf-8;');
        logAudit('report.exported_csv', 'report', exp.slug, { currency: curr, branch: effBranch });
        ui.toast(`تم تصدير تقرير ${exp.title} بصيغة CSV (UTF-8 BOM).`, 'success');
      });
    }

    // Bind Export JSON
    const jsonBtn = container.querySelector('#m5jExportJsonBtn');
    if (jsonBtn) {
      jsonBtn.addEventListener('click', () => {
        if (state.rangeError) { ui.toast(state.rangeError, 'error'); return; }
        const exp = buildExportPayload(bundle, effBranch);
        const payload = JSON.stringify({
          meta: { report: exp.slug, title: exp.title, currency: curr, branch: effBranch, from: state.from, to: state.to, generated_at: new Date().toISOString() },
          trial_balance_balanced: tb.balanced,
          data: exp.rawJson
        }, null, 2);
        downloadFile(`mrasim-${exp.slug}-${curr}-${todayIso()}.json`, payload, 'application/json;charset=utf-8;');
        logAudit('report.exported_json', 'report', exp.slug, { currency: curr, branch: effBranch });
        ui.toast(`تم تصدير تقرير ${exp.title} بصيغة JSON.`, 'success');
      });
    }

    // Bind A4 Executive Print Pack
    const printBtn = container.querySelector('#m5jPrintPackBtn');
    if (printBtn) {
      printBtn.addEventListener('click', () => {
        if (state.rangeError) { ui.toast(state.rangeError, 'error'); return; }
        openExecutivePrintPack(bundle, effBranch);
      });
    }

    // Suppress unused helper lint warning if any
    if (typeof nav !== 'function') void 0;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', () => {
      document.querySelectorAll('.m5j-dd.m5j-dd-open').forEach(x => x.classList.remove('m5j-dd-open'));
    });
  }

  // =========================================================================
  // 9. Register Screen #27 reports
  // =========================================================================
  API.registerScreen(PAGE_ID, render);
})(window);
