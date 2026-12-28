(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  const P5 = global.MRASIM_P5;
  if (!API || !REG || !P5) return;

  const STYLE_ID = 'mrasim-mod-05i-style';
  const SCREEN_ID = 'general-ledger';

  const { esc, uid, nowIso, todayIso, normalizeArabic, resolveEffectiveBranch, currentActor, getBranches, getBranchName, getUserName, logAudit, pushNotification, consumeNavParams, bus } = P5.util;
  const { money, currency, coa, accounts, periodLock, sod, ledger, print, ui } = P5;

  const OP_KIND_LABELS = {
    OPENING_BALANCE: 'رصيد افتتاحي',
    INVOICE_ISSUE: 'إصدار فاتورة',
    CUSTOMER_PAY: 'تحصيل عميل',
    DEPOSIT_IN: 'استلام تأمين',
    APPLY_UNAPPLIED: 'تطبيق رصيد عميل',
    REVENUE_RECOGNIZE: 'اعتراف بالإيراد',
    DEPOSIT_DEDUCT: 'استقطاع من تأمين',
    DEPOSIT_REFUND: 'استرداد تأمين',
    CUSTOMER_REFUND: 'استرداد لعميل',
    DIRECT_EXPENSE: 'مصروف مباشر',
    SUPPLIER_ACCRUAL: 'استحقاق مورد',
    SUPPLIER_PAYOUT: 'صرف لمورد',
    SUPPLIER_ADVANCE: 'دفعة مقدمة لمورد',
    ADVANCE_OFFSET: 'مقاصة دفعة مورد',
    INTERNAL_TRANSFER: 'تحويل داخلي',
    STAFF_ADVANCE: 'صرف عهدة موظف',
    STAFF_SETTLEMENT: 'تسوية عهدة موظف',
    CASH_SHORT_OVER: 'تسوية فروق جرد',
    CREDIT_ADJUST: 'إشعار دائن',
    MANUAL_ADJUST: 'قيد تسوية يدوي',
    REVERSAL: 'قيد عكسي'
  };

  const COA_GROUPS = [
    { type: 'ASSET',     label: 'الأصول',           short: 'أصل',    tone: 'info' },
    { type: 'LIABILITY', label: 'الالتزامات',       short: 'التزام', tone: 'warn' },
    { type: 'EQUITY',    label: 'حقوق الملكية',     short: 'ملكية',  tone: 'ok' },
    { type: 'REVENUE',   label: 'الإيرادات',        short: 'إيراد',  tone: 'ok' },
    { type: 'EXPENSE',   label: 'المصروفات',        short: 'مصروف',  tone: 'err' },
    { type: 'META',      label: 'حسابات وسيطة',     short: 'وسيط',   tone: 'muted' },
    { type: 'OTHER',     label: 'حسابات أخرى',      short: 'أخرى',   tone: 'muted' }
  ];

  // =========================================================================
  // 1. Scoped CSS (m5i- prefix)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      .m5i-wrap { direction: rtl; display: flex; flex-direction: column; gap: 14px; }
      .m5i-topbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 12px 16px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m5i-topbar-left { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
      .m5i-topbar-right { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .m5i-title-block { display: flex; flex-direction: column; gap: 2px; }
      .m5i-title { font-size: 16px; font-weight: 800; color: var(--text, #0f172a); margin: 0; }
      .m5i-subtitle { font-size: 11.5px; color: var(--text-muted, #64748b); }
      .m5i-curr-pills { display: inline-flex; align-items: center; gap: 4px; background: #f1f5f9; padding: 4px; border-radius: 12px; border: 1px solid #e2e8f0; }
      .m5i-curr-pill { border: none; background: transparent; color: #475569; padding: 6px 14px; border-radius: 9px; font-size: 12.5px; font-weight: 800; cursor: pointer; font-family: inherit; transition: .15s; display: inline-flex; align-items: center; gap: 6px; }
      .m5i-curr-pill:hover { color: #0f172a; background: rgba(255,255,255,.65); }
      .m5i-curr-pill.is-active { background: #fff; color: #0f172a; box-shadow: 0 1px 3px rgba(15,23,42,.12); }
      .m5i-curr-pill.is-active.c-YER { color: #1d4ed8; }
      .m5i-curr-pill.is-active.c-SAR { color: #047857; }
      .m5i-curr-pill.is-active.c-USD { color: #a16207; }
      .m5i-integrity { display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; border: 1px solid transparent; white-space: nowrap; }
      .m5i-integrity.is-ok { background: #dcfce7; color: #166534; border-color: #86efac; }
      .m5i-integrity.is-err { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
      .m5i-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
      .m5i-integrity.is-ok .m5i-dot { background: #16a34a; }
      .m5i-integrity.is-err .m5i-dot { background: #dc2626; }
      .m5i-num { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12.2px; }
      .m5i-group-head { background: #f8fafc; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; padding: 9px 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; font-weight: 800; font-size: 13px; color: #1e293b; }
      .m5i-group-head:first-child { border-top: none; }
      .m5i-group-left { display: flex; align-items: center; gap: 8px; }
      .m5i-row-drill { cursor: pointer; transition: background .12s; }
      .m5i-row-drill:hover { background: #eff6ff !important; }
      .m5i-jrn-row { cursor: pointer; }
      .m5i-jrn-expand-btn { border: 1px solid #e2e8f0; background: #fff; color: #334155; width: 26px; height: 26px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; font-size: 11px; transition: transform .15s; }
      .m5i-jrn-expand-btn.is-open { transform: rotate(180deg); background: #eff6ff; color: #1d4ed8; border-color: #bfdbfe; }
      .m5i-jrn-subrow td { background: #f8fafc !important; padding: 0 !important; border-bottom: 1px solid #e2e8f0; }
      .m5i-jrn-lines { padding: 10px 16px 12px 16px; }
      .m5i-jrn-lines table { width: 100%; border-collapse: collapse; font-size: 12px; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
      .m5i-jrn-lines th { background: #f1f5f9; color: #475569; padding: 7px 10px; text-align: right; font-weight: 700; border-bottom: 1px solid #e2e8f0; }
      .m5i-jrn-lines td { padding: 7px 10px; border-bottom: 1px solid #f1f5f9; }
      .m5i-jrn-lines tr:last-child td { border-bottom: none; }
      .m5i-tfoot td, .m5i-tfoot th { background: #f1f5f9 !important; font-weight: 800; color: #0f172a; border-top: 2px solid #cbd5e1 !important; border-bottom: none !important; padding: 10px 12px; }
      .m5i-tb-super th { text-align: center !important; background: #e2e8f0 !important; color: #1e293b !important; border-left: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; padding: 7px 10px; font-size: 12px; }
      .m5i-tb-border { border-left: 1px solid #e2e8f0; }
      .m5i-dr { color: #1d4ed8; font-weight: 700; }
      .m5i-cr { color: #047857; font-weight: 700; }
      .m5i-zero { color: #94a3b8; }
      .m5i-chips-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m5i-lock-chip { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
      .m5i-filter-pills { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m5i-pill-btn { border: 1px solid #cbd5e1; background: #fff; color: #475569; border-radius: 999px; padding: 4px 12px; font-size: 12px; font-weight: 700; cursor: pointer; font-family: inherit; transition: .12s; }
      .m5i-pill-btn:hover { background: #f8fafc; color: #0f172a; }
      .m5i-pill-btn.is-active { background: #1e40af; color: #fff; border-color: #1e40af; }
      .m5i-date-input { border: 1px solid #cbd5e1; border-radius: 10px; padding: 7px 10px; font-size: 12.5px; font-family: inherit; color: #0f172a; background: #fff; }
      .m5i-line-editor { display: flex; flex-direction: column; gap: 8px; }
      .m5i-line-row { display: grid; grid-template-columns: minmax(190px, 2fr) 115px minmax(110px, 1fr) minmax(130px, 1.4fr) 36px; gap: 8px; align-items: center; padding: 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; }
      @media (max-width: 760px) { .m5i-line-row { grid-template-columns: 1fr 1fr; } }
      .m5i-dir-toggle { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #cbd5e1; border-radius: 9px; overflow: hidden; background: #fff; }
      .m5i-dir-btn { border: none; background: transparent; padding: 6px 4px; font-size: 11.5px; font-weight: 800; cursor: pointer; font-family: inherit; color: #64748b; }
      .m5i-dir-btn.is-dr { background: #dbeafe; color: #1e40af; }
      .m5i-dir-btn.is-cr { background: #d1fae5; color: #065f46; }
      .m5i-balance-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; border-radius: 12px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 12.5px; font-weight: 700; }
      .m5i-balance-bar.is-ok { background: #f0fdf4; border-color: #86efac; color: #166534; }
      .m5i-balance-bar.is-err { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }
      .m5i-kv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; background: #f8fafc; padding: 12px; border-radius: 12px; border: 1px solid #e2e8f0; font-size: 12.5px; }
      .m5i-kv-label { font-size: 11px; color: #64748b; font-weight: 700; }
      .m5i-kv-val { font-weight: 800; color: #0f172a; margin-top: 2px; }
      .m5i-summary-strip { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; padding: 10px 14px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 12px; color: #334155; }
    `;
    document.head.appendChild(st);
  }

  // =========================================================================
  // 2. Module State & Helpers
  // =========================================================================
  const state = {
    activeTab: 'coa',
    currency: 'YER',
    journalFilter: {
      branch: '',
      currency: 'ALL',
      opKind: 'ALL',
      search: '',
      from: '',
      to: ''
    },
    expandedJournals: new Set(),
    tbFilter: {
      from: '',
      to: '',
      hideZero: true
    },
    stmt: {
      accountId: '',
      from: '2026-12-01',
      to: todayIso()
    },
    manualFilter: 'ALL'
  };

  function opLabel(kind) {
    return OP_KIND_LABELS[kind] || kind || '—';
  }

  function fmtNum(val, curr) {
    const n = money.fromUnits(money.toUnits(val));
    const decimals = curr === 'YER' && Math.abs(n - Math.round(n)) < 0.001 ? 0 : 2;
    return n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  function fmtCell(val, curr, cls) {
    const u = money.toUnits(val);
    if (!u) return `<span class="m5i-num m5i-zero">—</span>`;
    return `<span class="m5i-num ${cls || ''}">${esc(fmtNum(val, curr))}</span>`;
  }

  function shortDate(iso) {
    if (!iso) return '—';
    return String(iso).slice(0, 10);
  }

  function getManualAndReversalOps() {
    const db = API.db.getAll();
    const list = Array.isArray(db.financial_operations) ? db.financial_operations : [];
    return list
      .filter(o => o.op_kind === 'MANUAL_ADJUST' || o.op_kind === 'REVERSAL')
      .sort((a, b) => String(b.created_at || b.posted_at || '').localeCompare(String(a.created_at || a.posted_at || '')));
  }

  function hasActiveOrPendingReversal(journalId) {
    const db = API.db.getAll();
    const list = Array.isArray(db.financial_operations) ? db.financial_operations : [];
    return list.some(o =>
      o.op_kind === 'REVERSAL' &&
      o.source_op_id === journalId &&
      (o.state === 'PENDING_APPROVAL' || o.state === 'AWAITING_APPROVAL' || o.state === 'APPROVED' || o.state === 'POSTED')
    );
  }

  function isReversibleKind(opKind) {
    return Array.isArray(P5.ops.REVERSIBLE_KINDS) && P5.ops.REVERSIBLE_KINDS.includes(opKind);
  }

  function ensureStmtAccount(curr, branchId) {
    const list = accounts.list({ unit_id: branchId, currency_code: curr });
    if (state.stmt.accountId && list.some(a => a.id === state.stmt.accountId)) {
      return state.stmt.accountId;
    }
    const allInCurr = accounts.list({ currency_code: curr });
    if (state.stmt.accountId && allInCurr.some(a => a.id === state.stmt.accountId)) {
      return state.stmt.accountId;
    }
    const first = list[0] || allInCurr[0] || null;
    state.stmt.accountId = first ? first.id : '';
    return state.stmt.accountId;
  }

  function buildBranchOptions(includeAll) {
    const out = [];
    if (includeAll) out.push({ value: 'ALL', label: 'جميع الفروع' });
    getBranches().forEach(b => {
      out.push({ value: b.id, label: b.name || b.label || b.id, meta: b.code || '' });
    });
    return out;
  }

  function buildAccountOptions(curr, unitId) {
    const list = accounts.list({ currency_code: curr, unit_id: unitId || 'ALL' });
    return list
      .slice()
      .sort((a, b) => String(a.account_code).localeCompare(String(b.account_code)))
      .map(a => ({
        value: a.id,
        label: `${a.account_code} — ${a.account_name}`,
        meta: a.currency_code
      }));
  }

  // =========================================================================
  // 3. Official A4 Arabic Print Helpers
  // =========================================================================
  function printJournalVoucher(journal) {
    if (!journal) return;
    const rows = (journal.lines || []).map((l, idx) => [
      `<span class="m5i-num">${idx + 1}</span>`,
      `<span class="m5i-num">${esc(l.account_code || l.account_id)}</span>`,
      esc(l.account_name || l.account_id),
      esc(l.description || '—'),
      l.direction === 'DEBIT' ? `<span class="m5i-num m5i-dr">${esc(money.fmt(l.amount, journal.currency_code))}</span>` : '<span class="m5i-zero">—</span>',
      l.direction === 'CREDIT' ? `<span class="m5i-num m5i-cr">${esc(money.fmt(l.amount, journal.currency_code))}</span>` : '<span class="m5i-zero">—</span>'
    ]);
    rows.push([
      '',
      '',
      '<strong>الإجمالي</strong>',
      journal.total_dr === journal.total_cr ? '<span style="color:#166534;font-weight:700;">متوازن (ΣDR = ΣCR)</span>' : '<span style="color:#991b1b;font-weight:700;">غير متوازن</span>',
      `<strong class="m5i-num">${esc(money.fmt(journal.total_dr, journal.currency_code))}</strong>`,
      `<strong class="m5i-num">${esc(money.fmt(journal.total_cr, journal.currency_code))}</strong>`
    ]);
    const html = print.renderVoucherHtml({
      title: `سند قيد يومية رسمي — ${opLabel(journal.op_kind)}`,
      branch: getBranchName(journal.unit_id),
      docNo: journal.journal_id,
      date: shortDate(journal.posted_at),
      currency: `${journal.currency_code} (${currency.LABELS[journal.currency_code] || ''})`,
      meta: [
        { label: 'رقم العملية', value: journal.operation_id || journal.journal_id },
        { label: 'نوع العملية', value: opLabel(journal.op_kind) },
        { label: 'الفرع', value: getBranchName(journal.unit_id) },
        { label: 'رقم الحجز', value: journal.booking_id || '—' },
        { label: 'المُعدّ', value: getUserName(journal.created_actor) },
        { label: 'تاريخ الترحيل', value: shortDate(journal.posted_at) }
      ],
      columns: ['#', 'رمز الحساب', 'اسم الحساب', 'البيان', 'مدين (DR)', 'دائن (CR)'],
      rows,
      footerNote: 'صدر هذا القيد آلياً من دفتر الأستاذ العام غير القابل للتعديل (Immutable Double-Entry Ledger).',
      signatures: ['المُعدّ (المحاسب)', 'المراجع المستقل', 'المدير المالي / المالك']
    });
    print.printHtml(html, `معاينة طباعة قيد يومية — ${journal.journal_id}`);
  }

  function printTrialBalance(tb) {
    if (!tb) return;
    const rows = (tb.rows || []).map(r => [
      `<div><strong class="m5i-num">${esc(r.account_code)}</strong> — ${esc(r.account_name)}</div>`,
      fmtCell(r.opening_dr, tb.currency_code),
      fmtCell(r.opening_cr, tb.currency_code),
      fmtCell(r.period_dr, tb.currency_code, 'm5i-dr'),
      fmtCell(r.period_cr, tb.currency_code, 'm5i-cr'),
      fmtCell(r.closing_dr, tb.currency_code, 'm5i-dr'),
      fmtCell(r.closing_cr, tb.currency_code, 'm5i-cr')
    ]);
    const openDrSum = (tb.rows || []).reduce((s, r) => money.add(s, r.opening_dr), 0);
    const openCrSum = (tb.rows || []).reduce((s, r) => money.add(s, r.opening_cr), 0);
    const perDrSum = (tb.rows || []).reduce((s, r) => money.add(s, r.period_dr), 0);
    const perCrSum = (tb.rows || []).reduce((s, r) => money.add(s, r.period_cr), 0);
    rows.push([
      '<strong>الإجماليات (ΣDR / ΣCR)</strong>',
      `<strong class="m5i-num">${esc(fmtNum(openDrSum, tb.currency_code))}</strong>`,
      `<strong class="m5i-num">${esc(fmtNum(openCrSum, tb.currency_code))}</strong>`,
      `<strong class="m5i-num m5i-dr">${esc(fmtNum(perDrSum, tb.currency_code))}</strong>`,
      `<strong class="m5i-num m5i-cr">${esc(fmtNum(perCrSum, tb.currency_code))}</strong>`,
      `<strong class="m5i-num m5i-dr">${esc(fmtNum(tb.closing_dr, tb.currency_code))}</strong>`,
      `<strong class="m5i-num m5i-cr">${esc(fmtNum(tb.closing_cr, tb.currency_code))}</strong>`
    ]);
    const summaryHtml = `
      <div class="m5a-banner ${tb.balanced ? 'm5a-banner-ok' : 'm5a-banner-err'}" style="margin-bottom:10px;">
        ${tb.balanced
          ? `✓ ميزان المراجعة متوازن تماماً بعملة ${esc(tb.currency_code)}: إجمالي المدين (${esc(money.fmt(tb.raw_dr, tb.currency_code))}) = إجمالي الدائن (${esc(money.fmt(tb.raw_cr, tb.currency_code))})`
          : `⚠ ميزان المراجعة غير متوازن! الفرق: ${esc(money.fmt(tb.diff, tb.currency_code))}`}
      </div>
    `;
    const html = print.renderVoucherHtml({
      title: `ميزان المراجعة (6 أعمدة) — ${tb.currency_code}`,
      branch: getBranchName(tb.unit_id),
      docNo: `TB-${tb.currency_code}-${todayIso()}`,
      date: todayIso(),
      currency: `${tb.currency_code} (${currency.LABELS[tb.currency_code] || ''})`,
      meta: [
        { label: 'النطاق / الفرع', value: getBranchName(tb.unit_id) },
        { label: 'الفترة من', value: state.tbFilter.from || 'بداية السجل' },
        { label: 'الفترة إلى', value: state.tbFilter.to || todayIso() },
        { label: 'عدد الحسابات', value: String((tb.rows || []).length) }
      ],
      summaryHtml,
      columns: ['الحساب', 'أول مدين', 'أول دائن', 'حركة مدين', 'حركة دائن', 'ختامي مدين', 'ختامي دائن'],
      rows,
      footerNote: 'ميزان مراجعة أحادي العملة وفق قاعدة منع خلط العملات في النظام المحاسبي.',
      signatures: ['المحاسب المالي', 'المراجع المستقل', 'المدير العام / المالك']
    });
    print.printHtml(html, `معاينة طباعة ميزان المراجعة — ${tb.currency_code}`);
  }

  function printAccountStatement(stmt, from, to) {
    if (!stmt || !stmt.account) return;
    const acc = stmt.account;
    const rows = (stmt.rows || []).map(r => [
      `<span class="m5i-num">${esc(shortDate(r.posted_at))}</span>`,
      `<span class="m5i-num">${esc(r.journal_id)}</span>`,
      esc(opLabel(r.op_kind)),
      esc(r.description || '—'),
      r.direction === 'DEBIT' ? `<span class="m5i-num m5i-dr">${esc(fmtNum(r.amount, acc.currency_code))}</span>` : '<span class="m5i-zero">—</span>',
      r.direction === 'CREDIT' ? `<span class="m5i-num m5i-cr">${esc(fmtNum(r.amount, acc.currency_code))}</span>` : '<span class="m5i-zero">—</span>',
      `<strong class="m5i-num">${esc(fmtNum(r.running_balance, acc.currency_code))}</strong>`
    ]);
    const summaryHtml = `
      <div class="m5i-kv-grid" style="margin-bottom:10px;">
        <div><div class="m5i-kv-label">الرصيد الافتتاحي</div><div class="m5i-kv-val m5i-num">${esc(money.fmt(stmt.opening, acc.currency_code))}</div></div>
        <div><div class="m5i-kv-label">إجمالي المدين</div><div class="m5i-kv-val m5i-num m5i-dr">${esc(money.fmt(stmt.total_dr, acc.currency_code))}</div></div>
        <div><div class="m5i-kv-label">إجمالي الدائن</div><div class="m5i-kv-val m5i-num m5i-cr">${esc(money.fmt(stmt.total_cr, acc.currency_code))}</div></div>
        <div><div class="m5i-kv-label">الرصيد الختامي</div><div class="m5i-kv-val m5i-num">${esc(money.fmt(stmt.closing, acc.currency_code))}</div></div>
      </div>
    `;
    const html = print.renderVoucherHtml({
      title: `كشف حساب تفصيلي — ${acc.account_name}`,
      branch: getBranchName(acc.unit_id),
      docNo: `STMT-${acc.account_code}`,
      date: todayIso(),
      currency: `${acc.currency_code} (${currency.LABELS[acc.currency_code] || ''})`,
      meta: [
        { label: 'رمز الحساب', value: acc.account_code },
        { label: 'طبيعة الحساب', value: coa.getMeta(acc.account_kind).normal === 'DEBIT' ? 'مدين' : 'دائن' },
        { label: 'من تاريخ', value: from || 'بداية السجل' },
        { label: 'إلى تاريخ', value: to || todayIso() }
      ],
      summaryHtml,
      columns: ['التاريخ', 'رقم القيد', 'نوع العملية', 'البيان', 'مدين', 'دائن', 'الرصيد التراكمي'],
      rows,
      footerNote: 'كشف حساب رسمي مستخرج من دفتر الأستاذ العام.',
      signatures: ['المحاسب', 'المراجع المستقل', 'المدير المالي']
    });
    print.printHtml(html, `معاينة طباعة كشف حساب — ${acc.account_code}`);
  }

  // =========================================================================
  // 4. Modals & Drawers (Manual Adjusting Journal & Reversal Workflows)
  // =========================================================================
  function openManualJournalModal(onDone) {
    const draft = {
      currency: state.currency || 'YER',
      unit_id: (resolveEffectiveBranch(null, '') !== 'ALL' ? resolveEffectiveBranch(null, '') : (getBranches()[0] && getBranches()[0].id)) || 'BR-SAN',
      posted_date: todayIso(),
      reason: '',
      lines: [
        { account_id: '', direction: 'DEBIT', amount: '', description: '' },
        { account_id: '', direction: 'CREDIT', amount: '', description: '' }
      ]
    };

    const modal = ui.openModal({
      title: 'إنشاء قيد تسوية يدوي (مسار الاعتماد الرباعي)',
      size: 'lg',
      bodyHtml: `<div id="m5iManualFormRoot" style="display:flex;flex-direction:column;gap:12px;"></div>`,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5iManualSubmitBtn">رفع للمراجعة والاعتماد</button>
      `,
      onMount(el, close) {
        const formRoot = el.querySelector('#m5iManualFormRoot');
        const submitBtn = el.querySelector('#m5iManualSubmitBtn');

        function calcTotals() {
          let dr = 0, cr = 0;
          draft.lines.forEach(l => {
            const u = money.toUnits(l.amount);
            if (!Number.isFinite(u) || u <= 0) return;
            if (l.direction === 'DEBIT') dr += u;
            else cr += u;
          });
          return { dr, cr, balanced: dr > 0 && dr === cr, diff: dr - cr };
        }

        function updateBalanceBar() {
          const bar = formRoot.querySelector('#m5iManualBalBar');
          if (!bar) return;
          const t = calcTotals();
          bar.className = 'm5i-balance-bar ' + (t.balanced ? 'is-ok' : 'is-err');
          bar.innerHTML = `
            <div style="display:flex;gap:14px;flex-wrap:wrap;">
              <span>إجمالي المدين: <span class="m5i-num">${esc(money.fmt(money.fromUnits(t.dr), draft.currency))}</span></span>
              <span>إجمالي الدائن: <span class="m5i-num">${esc(money.fmt(money.fromUnits(t.cr), draft.currency))}</span></span>
              <span>الفرق: <span class="m5i-num">${esc(money.fmt(money.fromUnits(t.diff), draft.currency))}</span></span>
            </div>
            <div>${t.balanced ? '✓ متوازن وجاهز للرفع' : '⚠ غير متوازن (422)'}</div>
          `;
        }

        function renderForm(errMsg) {
          const accOpts = buildAccountOptions(draft.currency, 'ALL');
          const brOpts = buildBranchOptions(false);
          const currOpts = currency.SUPPORTED.map(c => ({ value: c, label: `${c} — ${currency.LABELS[c]}` }));

          formRoot.innerHTML = `
            <div id="m5iManualErr">${errMsg ? `<div class="m5a-banner m5a-banner-err">${esc(errMsg)}</div>` : ''}</div>
            <div class="m5a-banner m5a-banner-info">
              🔒 يخضع القيد اليدوي لضوابط: سطران على الأقل، عملة واحدة فقط (422)، توازن ΣDR = ΣCR (422)، سبب إلزامي (422)، عدم وجود فترة صندوق مقفلة (409)، واعتماد مراجع مستقل Four-Eyes (403) قبل الترحيل.
            </div>
            <div class="m5a-grid-2" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr));">
              <div class="m5a-field">
                <label class="m5a-label">العملة (أحادية القيد)</label>
                ${ui.ddHtml('manual_curr', currOpts, draft.currency)}
              </div>
              <div class="m5a-field">
                <label class="m5a-label">الفرع</label>
                ${ui.ddHtml('manual_branch', brOpts, draft.unit_id)}
              </div>
              <div class="m5a-field">
                <label class="m5a-label">تاريخ القيد المحاسبي</label>
                <input type="date" class="m5a-input" id="m5iManualDate" value="${esc(draft.posted_date)}" />
              </div>
            </div>
            <div class="m5a-field">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <label class="m5a-label">أسطر القيد (${draft.lines.length} أسطر — بعملة ${esc(draft.currency)} فقط)</label>
                <button type="button" class="m5a-btn m5a-btn-sm" id="m5iAddLineBtn">+ إضافة سطر</button>
              </div>
              <div class="m5i-line-editor">
                ${draft.lines.map((l, idx) => `
                  <div class="m5i-line-row" data-line-idx="${idx}">
                    ${ui.ddHtml('line_acc_' + idx, accOpts, l.account_id, 'اختر حساباً...')}
                    <div class="m5i-dir-toggle">
                      <button type="button" class="m5i-dir-btn ${l.direction === 'DEBIT' ? 'is-dr' : ''}" data-set-dir="DEBIT" data-idx="${idx}">مدين</button>
                      <button type="button" class="m5i-dir-btn ${l.direction === 'CREDIT' ? 'is-cr' : ''}" data-set-dir="CREDIT" data-idx="${idx}">دائن</button>
                    </div>
                    <input type="number" step="0.01" min="0" class="m5a-input m5i-num" data-amt-idx="${idx}" placeholder="المبلغ" value="${esc(l.amount)}" />
                    <input type="text" class="m5a-input" data-desc-idx="${idx}" placeholder="بيان السطر..." value="${esc(l.description)}" />
                    <button type="button" class="m5a-btn m5a-btn-sm m5a-btn-danger" data-rm-idx="${idx}" ${draft.lines.length <= 2 ? 'disabled' : ''} title="حذف السطر">✕</button>
                  </div>
                `).join('')}
              </div>
            </div>
            <div id="m5iManualBalBar"></div>
            <div class="m5a-field">
              <label class="m5a-label">سبب القيد والتسوية والمرجع المستندي (إلزامي)</label>
              <textarea class="m5a-textarea" id="m5iManualReason" placeholder="مثال: تسوية فرق صرف أو تصحيح توجيه حساب وفق محضر رقم...">${esc(draft.reason)}</textarea>
            </div>
          `;

          updateBalanceBar();

          ui.bindDropdowns(formRoot, (id, val) => {
            if (id === 'manual_curr') {
              draft.currency = val;
              draft.lines.forEach(l => { l.account_id = ''; });
              renderForm('');
            } else if (id === 'manual_branch') {
              draft.unit_id = val;
            } else if (id.startsWith('line_acc_')) {
              const i = Number(id.slice('line_acc_'.length));
              if (draft.lines[i]) draft.lines[i].account_id = val;
            }
          });

          const dateInp = formRoot.querySelector('#m5iManualDate');
          if (dateInp) dateInp.addEventListener('change', () => { draft.posted_date = dateInp.value; });

          const reasonInp = formRoot.querySelector('#m5iManualReason');
          if (reasonInp) reasonInp.addEventListener('input', () => { draft.reason = reasonInp.value; });

          formRoot.querySelectorAll('[data-set-dir]').forEach(btn => {
            btn.addEventListener('click', () => {
              const idx = Number(btn.getAttribute('data-idx'));
              const dir = btn.getAttribute('data-set-dir');
              if (draft.lines[idx]) {
                draft.lines[idx].direction = dir;
                renderForm('');
              }
            });
          });

          formRoot.querySelectorAll('[data-amt-idx]').forEach(inp => {
            inp.addEventListener('input', () => {
              const idx = Number(inp.getAttribute('data-amt-idx'));
              if (draft.lines[idx]) {
                draft.lines[idx].amount = inp.value;
                updateBalanceBar();
              }
            });
          });

          formRoot.querySelectorAll('[data-desc-idx]').forEach(inp => {
            inp.addEventListener('input', () => {
              const idx = Number(inp.getAttribute('data-desc-idx'));
              if (draft.lines[idx]) draft.lines[idx].description = inp.value;
            });
          });

          formRoot.querySelectorAll('[data-rm-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
              const idx = Number(btn.getAttribute('data-rm-idx'));
              if (draft.lines.length > 2) {
                draft.lines.splice(idx, 1);
                renderForm('');
              }
            });
          });

          const addBtn = formRoot.querySelector('#m5iAddLineBtn');
          if (addBtn) addBtn.addEventListener('click', () => {
            draft.lines.push({ account_id: '', direction: 'DEBIT', amount: '', description: '' });
            renderForm('');
          });
        }

        renderForm('');

        if (submitBtn) submitBtn.addEventListener('click', () => {
          const reason = String(draft.reason || '').trim();
          if (reason.length < 5) {
            renderForm('422 — سبب القيد والتسوية إلزامي (5 أحرف على الأقل).');
            return;
          }
          if (draft.lines.length < 2) {
            renderForm('422 — يجب أن يتكون القيد من سطرين على الأقل.');
            return;
          }
          const normalizedLines = [];
          for (let i = 0; i < draft.lines.length; i++) {
            const l = draft.lines[i];
            const acc = accounts.get(l.account_id);
            if (!acc) {
              renderForm(`422 — يرجى اختيار الحساب في السطر رقم ${i + 1}.`);
              return;
            }
            const cCheck = currency.assertSame(acc.currency_code, draft.currency, `422 — السطر ${i + 1}: عملة الحساب (${acc.currency_code}) لا تطابق عملة القيد (${draft.currency}).`);
            if (!cCheck.ok) {
              renderForm(cCheck.error);
              return;
            }
            if (!money.isValidPositive(l.amount)) {
              renderForm(`422 — السطر ${i + 1}: المبلغ يجب أن يكون رقماً موجباً.`);
              return;
            }
            normalizedLines.push({
              account_id: acc.id,
              account_code: acc.account_code,
              account_name: acc.account_name,
              direction: l.direction,
              amount: money.fromUnits(money.toUnits(l.amount)),
              description: String(l.description || '').trim() || reason
            });
          }

          const totals = calcTotals();
          if (!totals.balanced) {
            renderForm(`422 — القيد غير متوازن: المدين ${money.fmt(money.fromUnits(totals.dr), draft.currency)} ≠ الدائن ${money.fmt(money.fromUnits(totals.cr), draft.currency)}.`);
            return;
          }

          const postTs = (draft.posted_date || todayIso()) + 'T12:00:00Z';
          const lockCheck = periodLock.assertOpen(normalizedLines.map(x => x.account_id), postTs);
          if (!lockCheck.ok) {
            renderForm(`409 — ${lockCheck.error}`);
            return;
          }

          const actor = currentActor();
          const reqId = uid('MAN');
          const opRecord = {
            id: reqId,
            unit_id: draft.unit_id,
            op_kind: 'MANUAL_ADJUST',
            state: 'PENDING_APPROVAL',
            channel: 'INTERNAL',
            settlement_currency: draft.currency,
            settlement_amount: money.fromUnits(totals.dr),
            posted_date: draft.posted_date || todayIso(),
            reason,
            description: reason,
            lines: normalizedLines,
            subject_digest: sod.computeDigest({ reqId, curr: draft.currency, total: money.fromUnits(totals.dr), lines: normalizedLines }),
            requested_by_user_id: actor.userId,
            requested_by_name: actor.name,
            created_actor: actor.userId,
            created_at: nowIso(),
            row_version: 1
          };

          const db = API.db.getAll();
          const allOps = Array.isArray(db.financial_operations) ? db.financial_operations.slice() : [];
          allOps.unshift(opRecord);
          API.db.set('financial_operations', allOps);
          logAudit('finance.manual_journal.requested', 'financial_operation', reqId, { currency: draft.currency, amount: opRecord.settlement_amount, lines: normalizedLines.length });
          pushNotification('طلب قيد تسوية يدوي جديد', `${reqId} بانتظار المراجعة المستقلة (${money.fmt(opRecord.settlement_amount, draft.currency)})`, 'info', SCREEN_ID);
          ui.toast(`تم رفع طلب القيد اليدوي ${reqId} للمراجعة المستقلة (Four-Eyes).`, 'success');
          close();
          if (onDone) onDone();
        });
      }
    });
    return modal;
  }

  function openReversalModal(presetJournalId, onDone) {
    const allJournals = ledger.getJournals({});
    const reversibleOptions = allJournals
      .filter(j => isReversibleKind(j.op_kind) && !hasActiveOrPendingReversal(j.journal_id))
      .map(j => ({
        value: j.journal_id,
        label: `${j.journal_id} — ${opLabel(j.op_kind)} (${money.fmt(j.total_dr, j.currency_code)})`,
        meta: shortDate(j.posted_at)
      }));

    let selectedJid = presetJournalId || (reversibleOptions[0] && reversibleOptions[0].value) || '';
    let reason = '';

    ui.openModal({
      title: 'طلب قيد عكسي (Reversal Workflow)',
      size: 'md',
      bodyHtml: `<div id="m5iRevRoot" style="display:flex;flex-direction:column;gap:12px;"></div>`,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-danger" id="m5iRevSubmitBtn" ${!reversibleOptions.length ? 'disabled' : ''}>رفع طلب القيد العكسي</button>
      `,
      onMount(el, close) {
        const root = el.querySelector('#m5iRevRoot');
        const btn = el.querySelector('#m5iRevSubmitBtn');

        function renderRev(errMsg) {
          const target = allJournals.find(j => j.journal_id === selectedJid) || null;
          root.innerHTML = `
            ${errMsg ? `<div class="m5a-banner m5a-banner-err">${esc(errMsg)}</div>` : ''}
            <div class="m5a-banner m5a-banner-warn">
              ↩ يقوم القيد العكسي بعكس اتجاه جميع الأسطر (DR ⇄ CR) في قيد جديد غير قابل للتعديل بعد اعتماد المراجع المستقل. لا يمكن عكس القيود الافتتاحية أو الفواتير أو الفترات المقفلة.
            </div>
            ${reversibleOptions.length ? `
              <div class="m5a-field">
                <label class="m5a-label">القيد الأصلي المراد عكسه</label>
                ${ui.ddHtml('rev_jid', reversibleOptions, selectedJid)}
              </div>
            ` : `<div class="m5a-empty">لا توجد قيود قابلة للعكس حالياً.</div>`}
            ${target ? `
              <div class="m5a-card">
                <div class="m5a-card-head" style="padding:9px 12px;">
                  <span style="font-size:12.5px;font-weight:800;">معاينة الأسطر بعد العكس (${esc(target.journal_id)})</span>
                  ${ui.badge(money.fmt(target.total_dr, target.currency_code), 'info')}
                </div>
                <div class="m5a-table-wrap">
                  <table class="m5a-table" style="font-size:12px;">
                    <thead><tr><th>الحساب</th><th>الأصلي</th><th>بعد العكس</th><th>المبلغ</th></tr></thead>
                    <tbody>
                      ${target.lines.map(l => `
                        <tr>
                          <td><span class="m5i-num">${esc(l.account_code)}</span> — ${esc(l.account_name)}</td>
                          <td>${l.direction === 'DEBIT' ? 'مدين' : 'دائن'}</td>
                          <td><strong class="${l.direction === 'DEBIT' ? 'm5i-cr' : 'm5i-dr'}">${l.direction === 'DEBIT' ? 'دائن' : 'مدين'}</strong></td>
                          <td class="m5i-num">${esc(money.fmt(l.amount, target.currency_code))}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            ` : ''}
            <div class="m5a-field">
              <label class="m5a-label">سبب طلب العكس (إلزامي)</label>
              <textarea class="m5a-textarea" id="m5iRevReason" placeholder="اذكر سبب إلغاء/عكس القيد الأصلي...">${esc(reason)}</textarea>
            </div>
          `;
          ui.bindDropdowns(root, (id, val) => {
            if (id === 'rev_jid') { selectedJid = val; renderRev(''); }
          });
          const rInp = root.querySelector('#m5iRevReason');
          if (rInp) rInp.addEventListener('input', () => { reason = rInp.value; });
        }

        renderRev('');

        if (btn) btn.addEventListener('click', () => {
          const target = allJournals.find(j => j.journal_id === selectedJid);
          if (!target) { renderRev('422 — يرجى اختيار القيد الأصلي.'); return; }
          if (!isReversibleKind(target.op_kind)) { renderRev(`422 — نوع العملية (${target.op_kind}) غير قابل للعكس.`); return; }
          if (hasActiveOrPendingReversal(target.journal_id)) { renderRev('409 — يوجد طلب عكس أو قيد عكسي مرتبط بهذا القيد بالفعل.'); return; }
          if (String(reason || '').trim().length < 5) { renderRev('422 — يرجى إدخال سبب العكس (5 أحرف على الأقل).'); return; }
          const lockCheck = periodLock.assertOpen(target.lines.map(l => l.account_id), target.posted_at);
          if (!lockCheck.ok) { renderRev(`409 — ${lockCheck.error}`); return; }

          const actor = currentActor();
          const reqId = uid('RVQ');
          const opRecord = {
            id: reqId,
            unit_id: target.unit_id,
            booking_id: target.booking_id || null,
            source_op_id: target.journal_id,
            source_op_kind: target.op_kind,
            op_kind: 'REVERSAL',
            state: 'PENDING_APPROVAL',
            channel: 'INTERNAL',
            settlement_currency: target.currency_code,
            settlement_amount: target.total_dr,
            posted_date: todayIso(),
            reason: String(reason).trim(),
            description: `طلب قيد عكسي للقيد ${target.journal_id}: ${String(reason).trim()}`,
            lines: target.lines.map(l => ({
              account_id: l.account_id,
              account_code: l.account_code,
              account_name: l.account_name,
              direction: l.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT',
              amount: l.amount,
              description: `عكس: ${String(reason).trim()}`
            })),
            subject_digest: sod.computeDigest({ reqId, source: target.journal_id, curr: target.currency_code, amount: target.total_dr }),
            requested_by_user_id: actor.userId,
            requested_by_name: actor.name,
            created_actor: actor.userId,
            created_at: nowIso(),
            row_version: 1
          };

          const db = API.db.getAll();
          const allOps = Array.isArray(db.financial_operations) ? db.financial_operations.slice() : [];
          allOps.unshift(opRecord);
          API.db.set('financial_operations', allOps);
          logAudit('finance.reversal.requested', 'financial_operation', reqId, { source_journal: target.journal_id, currency: target.currency_code, amount: target.total_dr });
          pushNotification('طلب قيد عكسي بانتظار المراجعة', `${reqId} لعكس ${target.journal_id}`, 'warning', SCREEN_ID);
          ui.toast(`تم رفع طلب القيد العكسي ${reqId} للمراجعة المستقلة.`, 'success');
          close();
          if (onDone) onDone();
        });
      }
    });
  }

  function openRequestDrawer(op, onAction) {
    if (!op) return;
    const isManual = op.op_kind === 'MANUAL_ADJUST';
    const reviewCheck = sod.assertReviewer(op);
    const lines = Array.isArray(op.lines) ? op.lines : [];

    ui.openDrawer({
      title: `${isManual ? 'تفاصيل قيد التسوية اليدوي' : 'تفاصيل طلب القيد العكسي'} — ${op.id}`,
      bodyHtml: `
        <div class="m5i-kv-grid">
          <div><div class="m5i-kv-label">الحالة</div><div class="m5i-kv-val">${ui.badge(op.state === 'PENDING_APPROVAL' ? 'بانتظار المراجعة' : (op.state === 'POSTED' ? 'مرحّل' : 'مرفوض'), op.state === 'POSTED' ? 'ok' : (op.state === 'REJECTED' ? 'err' : 'warn'))}</div></div>
          <div><div class="m5i-kv-label">المبلغ / العملة</div><div class="m5i-kv-val m5i-num">${esc(money.fmt(op.settlement_amount, op.settlement_currency))}</div></div>
          <div><div class="m5i-kv-label">الفرع</div><div class="m5i-kv-val">${esc(getBranchName(op.unit_id))}</div></div>
          <div><div class="m5i-kv-label">تاريخ القيد</div><div class="m5i-kv-val m5i-num">${esc(op.posted_date || shortDate(op.created_at))}</div></div>
          <div><div class="m5i-kv-label">مقدم الطلب (Maker)</div><div class="m5i-kv-val">${esc(op.requested_by_name || getUserName(op.requested_by_user_id))}</div></div>
          <div><div class="m5i-kv-label">بصمة التدقيق (Digest)</div><div class="m5i-kv-val m5i-num">${esc(op.subject_digest || '—')}</div></div>
        </div>
        ${op.source_op_id ? `<div class="m5a-banner m5a-banner-info">القيد الأصلي المراد عكسه: <strong class="m5i-num">${esc(op.source_op_id)}</strong></div>` : ''}
        <div class="m5a-field">
          <label class="m5a-label">السبب والمبرر</label>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px;font-size:12.5px;">${esc(op.reason || op.description || '—')}</div>
        </div>
        <div class="m5a-card">
          <div class="m5a-card-head" style="padding:10px 12px;"><span style="font-size:12.5px;font-weight:800;">أسطر القيد (${lines.length})</span></div>
          <div class="m5a-table-wrap">
            <table class="m5a-table" style="font-size:12px;">
              <thead><tr><th>الحساب</th><th>الاتجاه</th><th>المبلغ</th><th>البيان</th></tr></thead>
              <tbody>
                ${lines.map(l => `
                  <tr>
                    <td><span class="m5i-num">${esc(l.account_code || l.account_id)}</span> — ${esc(l.account_name || l.account_id)}</td>
                    <td>${l.direction === 'DEBIT' ? '<span class="m5i-dr">مدين</span>' : '<span class="m5i-cr">دائن</span>'}</td>
                    <td class="m5i-num">${esc(money.fmt(l.amount, op.settlement_currency))}</td>
                    <td>${esc(l.description || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
        ${op.state === 'PENDING_APPROVAL' && !reviewCheck.ok ? `<div class="m5a-banner m5a-banner-warn">🔒 Four-Eyes (403): ${esc(reviewCheck.error)} — غيّر الدور إلى المراجع المستقل (REVIEWER) أو مستخدم مختلف للاعتماد.</div>` : ''}
        ${op.journal_id ? `<div class="m5a-banner m5a-banner-ok">✓ تم الترحيل بنجاح برقم قيد: <strong class="m5i-num">${esc(op.journal_id)}</strong> · المعتمد: ${esc(op.decided_by_name || getUserName(op.decided_by_user_id))}</div>` : ''}
        ${op.state === 'REJECTED' ? `<div class="m5a-banner m5a-banner-err">✕ تم الرفض من قبل ${esc(op.decided_by_name || getUserName(op.decided_by_user_id))}: ${esc(op.decision_note || '—')}</div>` : ''}
      `,
      footerHtml: op.state === 'PENDING_APPROVAL' ? `
        <button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>
        <button type="button" class="m5a-btn m5a-btn-danger" id="m5iDrwRejectBtn" ${!reviewCheck.ok ? 'disabled' : ''}>رفض</button>
        <button type="button" class="m5a-btn m5a-btn-success" id="m5iDrwApproveBtn" ${!reviewCheck.ok ? 'disabled' : ''}>اعتماد وترحيل</button>
      ` : `<button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>`,
      onMount(el, close) {
        const appBtn = el.querySelector('#m5iDrwApproveBtn');
        if (appBtn) appBtn.addEventListener('click', () => {
          const ok = approveRequest(op.id);
          if (ok) { close(); if (onAction) onAction(); }
        });
        const rejBtn = el.querySelector('#m5iDrwRejectBtn');
        if (rejBtn) rejBtn.addEventListener('click', () => {
          openRejectModal(op.id, () => { close(); if (onAction) onAction(); });
        });
      }
    });
  }

  function approveRequest(reqId) {
    const db = API.db.getAll();
    const allOps = Array.isArray(db.financial_operations) ? db.financial_operations.slice() : [];
    const idx = allOps.findIndex(o => o.id === reqId);
    if (idx < 0) { ui.toast('الطلب غير موجود.', 'error'); return false; }
    const op = allOps[idx];
    if (op.state !== 'PENDING_APPROVAL') { ui.toast('تمت معالجة هذا الطلب مسبقاً.', 'warning'); return false; }

    const actor = currentActor();
    const reviewCheck = sod.assertReviewer(op, actor);
    if (!reviewCheck.ok) {
      ui.toast(`403 — ${reviewCheck.error}`, 'error');
      return false;
    }

    let postRes;
    if (op.op_kind === 'MANUAL_ADJUST') {
      postRes = ledger.postJournal({
        operation_id: op.id,
        op_kind: 'MANUAL_ADJUST',
        unit_id: op.unit_id,
        currency_code: op.settlement_currency,
        posted_at: (op.posted_date || todayIso()) + 'T12:00:00Z',
        description: op.reason || op.description,
        idempotency_key: 'MANUAL-' + op.id,
        lines: op.lines,
        actor
      });
    } else {
      postRes = ledger.reverseJournal(op.source_op_id, op.reason, actor);
    }

    if (!postRes || !postRes.ok) {
      ui.toast(`${(postRes && postRes.code) || 409} — ${(postRes && postRes.error) || 'تعذر ترحيل القيد.'}`, 'error');
      return false;
    }

    allOps[idx] = Object.assign({}, op, {
      state: 'POSTED',
      journal_id: postRes.journal_id,
      decided_by_user_id: actor.userId,
      decided_by_name: actor.name,
      decided_at: nowIso(),
      posted_at: nowIso(),
      row_version: (op.row_version || 1) + 1
    });
    API.db.set('financial_operations', allOps);
    logAudit(op.op_kind === 'MANUAL_ADJUST' ? 'finance.manual_journal.posted' : 'finance.reversal.posted', 'financial_operation', op.id, { journal_id: postRes.journal_id, currency: op.settlement_currency, amount: op.settlement_amount });
    pushNotification('تم اعتماد وترحيل القيد', `${postRes.journal_id} (${money.fmt(op.settlement_amount, op.settlement_currency)})`, 'success', SCREEN_ID);
    ui.toast(`تم اعتماد وترحيل القيد بنجاح: ${postRes.journal_id}`, 'success');
    return true;
  }

  function openRejectModal(reqId, onDone) {
    let note = '';
    ui.openModal({
      title: `رفض الطلب ${reqId}`,
      size: 'sm',
      bodyHtml: `
        <div class="m5a-field">
          <label class="m5a-label">سبب الرفض (إلزامي)</label>
          <textarea class="m5a-textarea" id="m5iRejNote" placeholder="اذكر سبب رفض الطلب..."></textarea>
        </div>
      `,
      footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إلغاء</button><button type="button" class="m5a-btn m5a-btn-danger" id="m5iRejOkBtn">تأكيد الرفض</button>`,
      onMount(el, close) {
        const inp = el.querySelector('#m5iRejNote');
        if (inp) inp.addEventListener('input', () => { note = inp.value; });
        const okBtn = el.querySelector('#m5iRejOkBtn');
        if (okBtn) okBtn.addEventListener('click', () => {
          const db = API.db.getAll();
          const allOps = Array.isArray(db.financial_operations) ? db.financial_operations.slice() : [];
          const idx = allOps.findIndex(o => o.id === reqId);
          if (idx < 0) { close(); return; }
          const actor = currentActor();
          const rc = sod.assertReviewer(allOps[idx], actor);
          if (!rc.ok) { ui.toast(`403 — ${rc.error}`, 'error'); return; }
          if (String(note).trim().length < 3) { ui.toast('يرجى إدخال سبب الرفض.', 'warning'); return; }
          allOps[idx] = Object.assign({}, allOps[idx], {
            state: 'REJECTED',
            decided_by_user_id: actor.userId,
            decided_by_name: actor.name,
            decided_at: nowIso(),
            decision_note: String(note).trim(),
            row_version: (allOps[idx].row_version || 1) + 1
          });
          API.db.set('financial_operations', allOps);
          logAudit('finance.ledger_request.rejected', 'financial_operation', reqId, { note: String(note).trim() });
          ui.toast(`تم رفض الطلب ${reqId}.`, 'info');
          close();
          if (onDone) onDone();
        });
      }
    });
  }

  // =========================================================================
  // 5. Tab Renderers
  // =========================================================================
  function renderCoaTab(branchId) {
    const curr = state.currency;
    const accList = accounts.list({ unit_id: branchId, currency_code: curr });
    const groupsHtml = COA_GROUPS.map(g => {
      const items = accList
        .filter(a => (coa.getMeta(a.account_kind).type || 'OTHER') === g.type)
        .sort((a, b) => String(a.account_code).localeCompare(String(b.account_code)));
      if (!items.length) return '';
      const groupSumU = items.reduce((s, a) => s + money.toUnits(accounts.getBalance(a.id)), 0);
      const groupSum = money.fromUnits(groupSumU);
      return `
        <div>
          <div class="m5i-group-head">
            <div class="m5i-group-left">
              ${ui.badge(g.short, g.tone)}
              <span>${esc(g.label)}</span>
              <span class="m5a-badge m5a-b-muted">${items.length}</span>
            </div>
            <div class="m5i-num">${esc(money.fmt(groupSum, curr))}</div>
          </div>
          <div class="m5a-table-wrap">
            <table class="m5a-table">
              <thead>
                <tr>
                  <th>الرمز</th>
                  <th>اسم الحساب</th>
                  <th>الفرع</th>
                  <th>الطبيعة</th>
                  <th>الرصيد الحي (${esc(curr)})</th>
                  <th>الإجراء</th>
                </tr>
              </thead>
              <tbody>
                ${items.map(a => {
                  const meta = coa.getMeta(a.account_kind);
                  const bal = accounts.getBalance(a.id);
                  const locked = periodLock.getClosedRanges(a.id);
                  return `
                    <tr>
                      <td><strong class="m5i-num">${esc(a.account_code)}</strong></td>
                      <td>
                        <div style="font-weight:700;">${esc(a.account_name)}</div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;font-size:11px;color:#64748b;">
                          <span>${esc(meta.ar)}</span>
                          ${meta.treasury ? ui.badge('خزينة', 'info') : ''}
                          ${locked.length ? `<span class="m5i-lock-chip">🔒 ${locked.length} فترة مقفلة</span>` : ''}
                        </div>
                      </td>
                      <td>${esc(getBranchName(a.unit_id))}</td>
                      <td>${meta.normal === 'DEBIT' ? '<span class="m5i-dr">مدين</span>' : '<span class="m5i-cr">دائن</span>'}</td>
                      <td><strong class="m5i-num ${money.toUnits(bal) < 0 ? 'm5i-cr' : ''}">${esc(money.fmt(bal, curr))}</strong></td>
                      <td>
                        <button type="button" class="m5a-btn m5a-btn-sm m5a-btn-primary" data-drill-acc="${esc(a.id)}">كشف حساب</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="m5a-card">
        <div class="m5a-card-head">
          <div>
            <h3 class="m5a-card-title">شجرة الحسابات — عرض أحادي العملة (${esc(curr)})</h3>
            <div class="m5i-subtitle">الفرع: ${esc(getBranchName(branchId))} · إجمالي الحسابات: ${accList.length}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${ui.badge(`${curr} — ${currency.LABELS[curr] || ''}`, curr === 'YER' ? 'info' : (curr === 'SAR' ? 'ok' : 'warn'))}
          </div>
        </div>
        ${groupsHtml || `<div class="m5a-empty">لا توجد حسابات بعملة ${esc(curr)} في هذا النطاق.</div>`}
      </div>
    `;
  }

  function renderJournalsTab(branchId) {
    const f = state.journalFilter;
    const effBranch = f.branch || branchId || 'ALL';
    const rawJournals = ledger.getJournals({
      unit_id: effBranch,
      currency_code: f.currency,
      op_kind: f.opKind,
      from: f.from,
      to: f.to
    });
    const q = normalizeArabic(f.search || '');
    const journals = q ? rawJournals.filter(j => {
      const hay = normalizeArabic([
        j.journal_id, j.operation_id, j.booking_id, j.op_kind, opLabel(j.op_kind),
        ...(j.lines || []).map(l => `${l.account_code} ${l.account_name} ${l.description}`)
      ].join(' '));
      return hay.includes(q);
    }) : rawJournals;

    const branchOpts = buildBranchOptions(true);
    const currOpts = [
      { value: 'ALL', label: 'كل العملات' },
      ...currency.SUPPORTED.map(c => ({ value: c, label: c }))
    ];
    const kindOpts = [
      { value: 'ALL', label: 'كل أنواع العمليات' },
      ...Object.keys(OP_KIND_LABELS).map(k => ({ value: k, label: OP_KIND_LABELS[k] }))
    ];

    const totalsByCurr = {};
    journals.forEach(j => {
      if (!totalsByCurr[j.currency_code]) totalsByCurr[j.currency_code] = 0;
      totalsByCurr[j.currency_code] = money.add(totalsByCurr[j.currency_code], j.total_dr);
    });

    return `
      <div class="m5a-toolbar">
        <input type="text" class="m5a-search" id="m5iJrnSearch" placeholder="بحث برقم القيد، الحجز، رمز أو اسم الحساب، أو البيان..." value="${esc(f.search)}" />
        ${ui.ddHtml('jrn_branch', branchOpts, effBranch, 'الفرع')}
        ${ui.ddHtml('jrn_curr', currOpts, f.currency, 'العملة')}
        ${ui.ddHtml('jrn_kind', kindOpts, f.opKind, 'نوع العملية')}
        <input type="date" class="m5i-date-input" id="m5iJrnFrom" value="${esc(f.from)}" title="من تاريخ" />
        <input type="date" class="m5i-date-input" id="m5iJrnTo" value="${esc(f.to)}" title="إلى تاريخ" />
        <button type="button" class="m5a-btn m5a-btn-sm" id="m5iJrnResetBtn">إعادة تعيين</button>
      </div>
      <div class="m5a-card">
        <div class="m5a-card-head">
          <div>
            <h3 class="m5a-card-title">القيود اليومية المجمّعة (حسب Journal ID)</h3>
            <div class="m5i-subtitle">انقر على أي قيد لتوسيع أو طي أسطر المدين والدائن.</div>
          </div>
          <div>${currency.renderChips(totalsByCurr, 'لا توجد قيود')}</div>
        </div>
        <div class="m5a-table-wrap">
          <table class="m5a-table">
            <thead>
              <tr>
                <th style="width:38px;"></th>
                <th>رقم القيد</th>
                <th>التاريخ</th>
                <th>النوع</th>
                <th>الفرع / الحجز</th>
                <th>الأسطر</th>
                <th>إجمالي القيد</th>
                <th>التوازن</th>
                <th style="width:46px;"></th>
              </tr>
            </thead>
            <tbody>
              ${journals.length ? journals.map(j => {
                const isOpen = state.expandedJournals.has(j.journal_id);
                const balanced = money.toUnits(j.total_dr) === money.toUnits(j.total_cr);
                const reversed = hasActiveOrPendingReversal(j.journal_id);
                return `
                  <tr class="m5i-jrn-row" data-toggle-jrn="${esc(j.journal_id)}">
                    <td>
                      <button type="button" class="m5i-jrn-expand-btn ${isOpen ? 'is-open' : ''}" data-toggle-jrn="${esc(j.journal_id)}" aria-label="توسيع">▾</button>
                    </td>
                    <td>
                      <strong class="m5i-num">${esc(j.journal_id)}</strong>
                      ${j.operation_id && j.operation_id !== j.journal_id ? `<div class="m5i-num" style="font-size:10.5px;color:#64748b;">${esc(j.operation_id)}</div>` : ''}
                    </td>
                    <td class="m5i-num">${esc(shortDate(j.posted_at))}</td>
                    <td>
                      ${ui.badge(opLabel(j.op_kind), j.op_kind === 'REVERSAL' ? 'err' : (j.op_kind === 'MANUAL_ADJUST' ? 'warn' : 'info'))}
                      ${reversed ? `<div style="margin-top:3px;">${ui.badge('مرتبط بعكس', 'muted')}</div>` : ''}
                    </td>
                    <td>
                      <div>${esc(getBranchName(j.unit_id))}</div>
                      ${j.booking_id ? `<div class="m5i-num" style="font-size:11px;color:#64748b;">${esc(j.booking_id)}</div>` : ''}
                    </td>
                    <td><span class="m5a-badge m5a-b-muted">${(j.lines || []).length} أسطر</span></td>
                    <td><strong class="m5i-num">${esc(money.fmt(j.total_dr, j.currency_code))}</strong></td>
                    <td>${balanced ? ui.badge('متوازن', 'ok') : ui.badge('غير متوازن', 'err')}</td>
                    <td>
                      <button type="button" class="m5a-kebab-btn" data-jrn-kebab="${esc(j.journal_id)}" title="إجراءات القيد">⋮</button>
                    </td>
                  </tr>
                  ${isOpen ? `
                    <tr class="m5i-jrn-subrow">
                      <td colspan="9">
                        <div class="m5i-jrn-lines">
                          <table>
                            <thead>
                              <tr>
                                <th style="width:40px;">#</th>
                                <th>رمز الحساب</th>
                                <th>اسم الحساب</th>
                                <th>البيان</th>
                                <th>مدين (DR)</th>
                                <th>دائن (CR)</th>
                              </tr>
                            </thead>
                            <tbody>
                              ${(j.lines || []).map((l, idx) => `
                                <tr>
                                  <td class="m5i-num">${idx + 1}</td>
                                  <td class="m5i-num">${esc(l.account_code || l.account_id)}</td>
                                  <td>
                                    <button type="button" class="m5a-btn m5a-btn-sm" style="padding:2px 8px;border:none;background:transparent;color:#1d4ed8;text-decoration:underline;" data-drill-acc="${esc(l.account_id)}">${esc(l.account_name || l.account_id)}</button>
                                  </td>
                                  <td>${esc(l.description || '—')}</td>
                                  <td>${l.direction === 'DEBIT' ? `<span class="m5i-num m5i-dr">${esc(fmtNum(l.amount, j.currency_code))}</span>` : '<span class="m5i-zero">—</span>'}</td>
                                  <td>${l.direction === 'CREDIT' ? `<span class="m5i-num m5i-cr">${esc(fmtNum(l.amount, j.currency_code))}</span>` : '<span class="m5i-zero">—</span>'}</td>
                                </tr>
                              `).join('')}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  ` : ''}
                `;
              }).join('') : `<tr><td colspan="9"><div class="m5a-empty">لا توجد قيود يومية تطابق معايير البحث.</div></td></tr>`}
            </tbody>
          </table>
        </div>
        <div class="m5i-summary-strip">
          <span>عدد القيود المعروضة: <strong>${journals.length}</strong></span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="m5a-btn m5a-btn-sm" id="m5iExpandAllBtn">توسيع الكل</button>
            <button type="button" class="m5a-btn m5a-btn-sm" id="m5iCollapseAllBtn">طي الكل</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderTrialBalanceTab(branchId) {
    const curr = state.currency;
    const tb = ledger.trialBalance({
      currency_code: curr,
      unit_id: branchId,
      from: state.tbFilter.from || undefined,
      to: state.tbFilter.to || undefined
    });
    const rows = tb.rows || [];
    const openDrSum = rows.reduce((s, r) => money.add(s, r.opening_dr), 0);
    const openCrSum = rows.reduce((s, r) => money.add(s, r.opening_cr), 0);
    const perDrSum = rows.reduce((s, r) => money.add(s, r.period_dr), 0);
    const perCrSum = rows.reduce((s, r) => money.add(s, r.period_cr), 0);

    return `
      <div class="m5a-toolbar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span style="font-size:12.5px;font-weight:700;color:#334155;">الفترة:</span>
          <input type="date" class="m5i-date-input" id="m5iTbFrom" value="${esc(state.tbFilter.from)}" />
          <span style="font-size:12px;color:#64748b;">إلى</span>
          <input type="date" class="m5i-date-input" id="m5iTbTo" value="${esc(state.tbFilter.to)}" />
          <button type="button" class="m5a-btn m5a-btn-sm" id="m5iTbResetBtn">كامل السجل</button>
        </div>
        <div style="margin-right:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" id="m5iTbPrintBtn">🖨️ طباعة ميزان المراجعة A4</button>
        </div>
      </div>
      <div class="m5a-card">
        <div class="m5a-card-head">
          <div>
            <h3 class="m5a-card-title">ميزان المراجعة (6 أعمدة) — بعملة ${esc(curr)} فقط</h3>
            <div class="m5i-subtitle">الفرع: ${esc(getBranchName(branchId))} · انقر على أي حساب لفتح كشف الحساب التفصيلي.</div>
          </div>
          <div>
            ${tb.balanced
              ? ui.badge(`✓ متوازن: ${money.fmt(tb.raw_dr, curr)}`, 'ok')
              : ui.badge(`⚠ فرق: ${money.fmt(tb.diff, curr)}`, 'err')}
          </div>
        </div>
        <div class="m5a-table-wrap">
          <table class="m5a-table">
            <thead>
              <tr class="m5i-tb-super">
                <th rowspan="2" style="text-align:right;vertical-align:middle;">الحساب (الرمز / الاسم)</th>
                <th colspan="2" class="m5i-tb-border">الرصيد الافتتاحي</th>
                <th colspan="2" class="m5i-tb-border">حركة الفترة</th>
                <th colspan="2" class="m5i-tb-border">الرصيد الختامي</th>
              </tr>
              <tr>
                <th class="m5i-tb-border">مدين</th>
                <th>دائن</th>
                <th class="m5i-tb-border">مدين</th>
                <th>دائن</th>
                <th class="m5i-tb-border">مدين</th>
                <th>دائن</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length ? rows.map(r => `
                <tr class="m5i-row-drill" data-drill-acc="${esc(r.account_id)}">
                  <td>
                    <strong class="m5i-num">${esc(r.account_code)}</strong>
                    <div style="font-size:12px;color:#334155;">${esc(r.account_name)}</div>
                  </td>
                  <td class="m5i-tb-border">${fmtCell(r.opening_dr, curr)}</td>
                  <td>${fmtCell(r.opening_cr, curr)}</td>
                  <td class="m5i-tb-border">${fmtCell(r.period_dr, curr, 'm5i-dr')}</td>
                  <td>${fmtCell(r.period_cr, curr, 'm5i-cr')}</td>
                  <td class="m5i-tb-border">${fmtCell(r.closing_dr, curr, 'm5i-dr')}</td>
                  <td>${fmtCell(r.closing_cr, curr, 'm5i-cr')}</td>
                </tr>
              `).join('') : `<tr><td colspan="7"><div class="m5a-empty">لا توجد حركات محاسبية بعملة ${esc(curr)} في هذا النطاق.</div></td></tr>`}
            </tbody>
            <tfoot class="m5i-tfoot">
              <tr>
                <td>الإجمالي (${rows.length} حساب)</td>
                <td class="m5i-tb-border m5i-num">${esc(fmtNum(openDrSum, curr))}</td>
                <td class="m5i-num">${esc(fmtNum(openCrSum, curr))}</td>
                <td class="m5i-tb-border m5i-num m5i-dr">${esc(fmtNum(perDrSum, curr))}</td>
                <td class="m5i-num m5i-cr">${esc(fmtNum(perCrSum, curr))}</td>
                <td class="m5i-tb-border m5i-num m5i-dr">${esc(fmtNum(tb.closing_dr, curr))}</td>
                <td class="m5i-num m5i-cr">${esc(fmtNum(tb.closing_cr, curr))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div class="m5i-summary-strip">
          <span>فحص التوازن الشامل (ΣDR === ΣCR): <strong>${tb.balanced ? '✓ متوازن (الفرق 0)' : '✗ غير متوازن (الفرق ' + esc(money.fmt(tb.diff, curr)) + ')'}</strong></span>
          <span class="m5i-num">ΣDR: ${esc(money.fmt(tb.raw_dr, curr))} | ΣCR: ${esc(money.fmt(tb.raw_cr, curr))}</span>
        </div>
      </div>
    `;
  }

  function renderAccountLedgerTab(branchId) {
    const curr = state.currency;
    const accId = ensureStmtAccount(curr, branchId);
    const accOpts = buildAccountOptions(curr, 'ALL');
    const stmt = accId ? ledger.accountStatement(accId, state.stmt.from || undefined, state.stmt.to || undefined) : { account: null, opening: 0, total_dr: 0, total_cr: 0, closing: 0, rows: [] };
    const acc = stmt.account;
    const locks = acc ? periodLock.getClosedRanges(acc.id) : [];

    return `
      <div class="m5a-toolbar">
        <div style="flex:1 1 280px;min-width:240px;">
          ${ui.ddHtml('stmt_acc', accOpts, accId, 'اختر الحساب...')}
        </div>
        <input type="date" class="m5i-date-input" id="m5iStmtFrom" value="${esc(state.stmt.from)}" title="من تاريخ" />
        <input type="date" class="m5i-date-input" id="m5iStmtTo" value="${esc(state.stmt.to)}" title="إلى تاريخ" />
        <button type="button" class="m5a-btn m5a-btn-sm" id="m5iStmtAllTimeBtn">كامل السجل</button>
        <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" id="m5iStmtPrintBtn" ${!acc ? 'disabled' : ''}>🖨️ طباعة كشف حساب A4</button>
      </div>
      ${locks.length ? `
        <div class="m5i-chips-row">
          <span style="font-size:12px;font-weight:700;color:#92400e;">فترات صندوق مقفلة (يمنع الترحيل إليها بأثر رجعي):</span>
          ${locks.map(l => `<span class="m5i-lock-chip">🔒 ${esc(l.doc_no)} (${esc(shortDate(l.from))} → ${esc(shortDate(l.to))})</span>`).join('')}
        </div>
      ` : ''}
      <div class="m5a-kpis">
        <div class="m5a-kpi">
          <div class="m5a-kpi-label">الرصيد الافتتاحي</div>
          <div class="m5a-kpi-val m5i-num">${esc(acc ? money.fmt(stmt.opening, acc.currency_code) : '0')}</div>
          <div class="m5a-kpi-sub">${acc ? esc(coa.getMeta(acc.account_kind).normal === 'DEBIT' ? 'طبيعة مدينة' : 'طبيعة دائنة') : '—'}</div>
        </div>
        <div class="m5a-kpi">
          <div class="m5a-kpi-label">إجمالي المدين (DR)</div>
          <div class="m5a-kpi-val m5i-num m5i-dr">${esc(acc ? money.fmt(stmt.total_dr, acc.currency_code) : '0')}</div>
          <div class="m5a-kpi-sub">خلال الفترة المحددة</div>
        </div>
        <div class="m5a-kpi">
          <div class="m5a-kpi-label">إجمالي الدائن (CR)</div>
          <div class="m5a-kpi-val m5i-num m5i-cr">${esc(acc ? money.fmt(stmt.total_cr, acc.currency_code) : '0')}</div>
          <div class="m5a-kpi-sub">خلال الفترة المحددة</div>
        </div>
        <div class="m5a-kpi">
          <div class="m5a-kpi-label">الرصيد الختامي</div>
          <div class="m5a-kpi-val m5i-num">${esc(acc ? money.fmt(stmt.closing, acc.currency_code) : '0')}</div>
          <div class="m5a-kpi-sub">${stmt.rows.length} حركة مسجلة</div>
        </div>
      </div>
      <div class="m5a-card">
        <div class="m5a-card-head">
          <div>
            <h3 class="m5a-card-title">${acc ? `كشف حساب تفصيلي: ${esc(acc.account_name)}` : 'كشف حساب تفصيلي'}</h3>
            <div class="m5i-subtitle">${acc ? `${esc(acc.account_code)} · ${esc(getBranchName(acc.unit_id))} · ${esc(acc.currency_code)}` : 'اختر حساباً من القائمة أعلاه'}</div>
          </div>
        </div>
        <div class="m5a-table-wrap">
          <table class="m5a-table">
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>رقم القيد</th>
                <th>نوع العملية</th>
                <th>البيان</th>
                <th>مدين (DR)</th>
                <th>دائن (CR)</th>
                <th>الرصيد التراكمي</th>
                <th>حالة الفترة</th>
              </tr>
            </thead>
            <tbody>
              ${acc ? `
                <tr style="background:#f8fafc;font-weight:700;">
                  <td colspan="6">الرصيد الافتتاحي قبل ${esc(state.stmt.from || 'بداية السجل')}</td>
                  <td class="m5i-num">${esc(fmtNum(stmt.opening, acc.currency_code))}</td>
                  <td>—</td>
                </tr>
              ` : ''}
              ${stmt.rows.length ? stmt.rows.map(r => `
                <tr>
                  <td class="m5i-num">${esc(shortDate(r.posted_at))}</td>
                  <td><strong class="m5i-num">${esc(r.journal_id)}</strong></td>
                  <td>${ui.badge(opLabel(r.op_kind), 'info')}</td>
                  <td>${esc(r.description || '—')}</td>
                  <td>${r.direction === 'DEBIT' ? `<span class="m5i-num m5i-dr">${esc(fmtNum(r.amount, acc.currency_code))}</span>` : '<span class="m5i-zero">—</span>'}</td>
                  <td>${r.direction === 'CREDIT' ? `<span class="m5i-num m5i-cr">${esc(fmtNum(r.amount, acc.currency_code))}</span>` : '<span class="m5i-zero">—</span>'}</td>
                  <td><strong class="m5i-num">${esc(fmtNum(r.running_balance, acc.currency_code))}</strong></td>
                  <td>${r.locked_doc_no ? `<span class="m5i-lock-chip">🔒 ${esc(r.locked_doc_no)}</span>` : ui.badge('مفتوحة', 'ok')}</td>
                </tr>
              `).join('') : `<tr><td colspan="8"><div class="m5a-empty">لا توجد حركات لهذا الحساب ضمن الفترة المحددة.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderManualTab() {
    const allReqs = getManualAndReversalOps();
    const pendingCount = allReqs.filter(o => o.state === 'PENDING_APPROVAL').length;
    const postedCount = allReqs.filter(o => o.state === 'POSTED').length;
    const rejectedCount = allReqs.filter(o => o.state === 'REJECTED').length;

    const filtered = state.manualFilter === 'ALL' ? allReqs : allReqs.filter(o => o.state === state.manualFilter);
    const actor = currentActor();

    return `
      <div class="m5a-banner m5a-banner-info">
        🛡️ ضوابط المراجعة الرباعية (Four-Eyes): لا يجوز لمنشئ القيد اليدوي أو طلب العكس اعتماده بنفسه (HTTP 403 عبر <code>P5.sod.assertReviewer</code>). الدور النشط حالياً: <strong>${esc(actor.name)} (${esc(actor.roleId)})</strong>.
      </div>
      <div class="m5a-toolbar" style="justify-content:space-between;">
        <div class="m5i-filter-pills">
          <button type="button" class="m5i-pill-btn ${state.manualFilter === 'ALL' ? 'is-active' : ''}" data-mf="ALL">الكل (${allReqs.length})</button>
          <button type="button" class="m5i-pill-btn ${state.manualFilter === 'PENDING_APPROVAL' ? 'is-active' : ''}" data-mf="PENDING_APPROVAL">بانتظار المراجعة (${pendingCount})</button>
          <button type="button" class="m5i-pill-btn ${state.manualFilter === 'POSTED' ? 'is-active' : ''}" data-mf="POSTED">مرحّل (${postedCount})</button>
          <button type="button" class="m5i-pill-btn ${state.manualFilter === 'REJECTED' ? 'is-active' : ''}" data-mf="REJECTED">مرفوض (${rejectedCount})</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="m5a-btn m5a-btn-danger" id="m5iNewReversalBtn">↩ طلب قيد عكسي</button>
          <button type="button" class="m5a-btn m5a-btn-primary" id="m5iNewManualBtn">+ قيد تسوية يدوي جديد</button>
        </div>
      </div>
      <div class="m5a-card">
        <div class="m5a-card-head">
          <h3 class="m5a-card-title">طابور اعتماد القيود اليدوية والعكسية (Four-Eyes Queue)</h3>
        </div>
        <div class="m5a-table-wrap">
          <table class="m5a-table">
            <thead>
              <tr>
                <th>رقم الطلب</th>
                <th>النوع</th>
                <th>التاريخ</th>
                <th>المبلغ / العملة</th>
                <th>السبب / المرجع</th>
                <th>مقدم الطلب</th>
                <th>الحالة</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length ? filtered.map(op => {
                const rc = sod.assertReviewer(op, actor);
                const stateBadge = op.state === 'POSTED'
                  ? ui.badge('مرحّل', 'ok')
                  : (op.state === 'REJECTED' ? ui.badge('مرفوض', 'err') : ui.badge('بانتظار المراجعة', 'warn'));
                return `
                  <tr>
                    <td>
                      <strong class="m5i-num">${esc(op.id)}</strong>
                      ${op.journal_id ? `<div class="m5i-num" style="font-size:10.5px;color:#166534;">${esc(op.journal_id)}</div>` : ''}
                    </td>
                    <td>
                      ${ui.badge(op.op_kind === 'MANUAL_ADJUST' ? 'قيد يدوي' : 'قيد عكسي', op.op_kind === 'MANUAL_ADJUST' ? 'info' : 'err')}
                      ${op.source_op_id ? `<div class="m5i-num" style="font-size:10.5px;color:#64748b;">عكس: ${esc(op.source_op_id)}</div>` : ''}
                    </td>
                    <td class="m5i-num">${esc(op.posted_date || shortDate(op.created_at))}</td>
                    <td><strong class="m5i-num">${esc(money.fmt(op.settlement_amount, op.settlement_currency))}</strong></td>
                    <td style="max-width:240px;">${esc(op.reason || op.description || '—')}</td>
                    <td>${esc(op.requested_by_name || getUserName(op.requested_by_user_id))}</td>
                    <td>${stateBadge}</td>
                    <td>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        <button type="button" class="m5a-btn m5a-btn-sm" data-view-req="${esc(op.id)}">معاينة</button>
                        ${op.state === 'PENDING_APPROVAL' ? `
                          <button type="button" class="m5a-btn m5a-btn-sm m5a-btn-success" data-approve-req="${esc(op.id)}" ${!rc.ok ? `title="${esc(rc.error)}"` : ''}>اعتماد</button>
                        ` : ''}
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="8"><div class="m5a-empty">لا توجد طلبات قيود يدوية أو عكسية حالياً. يمكنك إنشاء قيد تسوية يدوي أو طلب قيد عكسي من الأزرار أعلاه.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 6. Main Screen Render
  // =========================================================================
  function render(container, ctx) {
    if (!container) return;
    injectStyles();

    const navParams = consumeNavParams(SCREEN_ID);
    if (navParams) {
      if (navParams.tab) state.activeTab = navParams.tab;
      if (navParams.currency && currency.isSupported(navParams.currency)) state.currency = navParams.currency;
      if (navParams.accountId) {
        state.stmt.accountId = navParams.accountId;
        state.activeTab = 'account-ledger';
      }
    }

    const branchId = resolveEffectiveBranch(ctx, '');
    const tbLive = ledger.trialBalance({ currency_code: state.currency, unit_id: branchId });
    const allJournalsCount = ledger.getJournals({ unit_id: branchId }).length;
    const pendingManualCount = getManualAndReversalOps().filter(o => o.state === 'PENDING_APPROVAL').length;
    const coaCount = accounts.list({ unit_id: branchId, currency_code: state.currency }).length;

    let bodyHtml = '';
    if (state.activeTab === 'coa') bodyHtml = renderCoaTab(branchId);
    else if (state.activeTab === 'journals') bodyHtml = renderJournalsTab(branchId);
    else if (state.activeTab === 'trial-balance') bodyHtml = renderTrialBalanceTab(branchId);
    else if (state.activeTab === 'account-ledger') bodyHtml = renderAccountLedgerTab(branchId);
    else if (state.activeTab === 'manual') bodyHtml = renderManualTab();

    container.innerHTML = `
      <div class="m5i-wrap">
        <div class="m5i-topbar">
          <div class="m5i-topbar-left">
            <div class="m5i-title-block">
              <h2 class="m5i-title">دفتر الأستاذ والقيود (General Ledger)</h2>
              <div class="m5i-subtitle">قيد مزدوج غير قابل للتعديل · عزل صارم للعملات · الفرع: ${esc(getBranchName(branchId))}</div>
            </div>
          </div>
          <div class="m5i-topbar-right">
            <div class="m5i-curr-pills" role="group" aria-label="اختيار العملة">
              ${currency.SUPPORTED.map(c => `
                <button type="button" class="m5i-curr-pill c-${c} ${state.currency === c ? 'is-active' : ''}" data-set-curr="${c}">
                  ${c}
                </button>
              `).join('')}
            </div>
            <span class="m5i-integrity ${tbLive.balanced ? 'is-ok' : 'is-err'}" title="التحقق الحي من توازن ΣDR === ΣCR لعملة ${esc(state.currency)}">
              <span class="m5i-dot"></span>
              <span>${tbLive.balanced ? 'متوازن' : 'غير متوازن'}</span>
              <span class="m5i-num">(${esc(state.currency)}: ΣDR = ${esc(fmtNum(tbLive.raw_dr, state.currency))})</span>
            </span>
          </div>
        </div>

        <div class="m5a-tabs" role="tablist">
          <button type="button" class="m5a-tab ${state.activeTab === 'coa' ? 'm5a-tab-active' : ''}" data-tab="coa">
            شجرة الحسابات (COA) <span class="m5a-tab-count">${coaCount}</span>
          </button>
          <button type="button" class="m5a-tab ${state.activeTab === 'journals' ? 'm5a-tab-active' : ''}" data-tab="journals">
            القيود اليومية <span class="m5a-tab-count">${allJournalsCount}</span>
          </button>
          <button type="button" class="m5a-tab ${state.activeTab === 'trial-balance' ? 'm5a-tab-active' : ''}" data-tab="trial-balance">
            ميزان المراجعة <span class="m5a-tab-count">${tbLive.rows.length}</span>
          </button>
          <button type="button" class="m5a-tab ${state.activeTab === 'account-ledger' ? 'm5a-tab-active' : ''}" data-tab="account-ledger">
            كشف حساب تفصيلي
          </button>
          <button type="button" class="m5a-tab ${state.activeTab === 'manual' ? 'm5a-tab-active' : ''}" data-tab="manual">
            القيود اليدوية والتسويات ${pendingManualCount ? `<span class="m5a-tab-count">${pendingManualCount}</span>` : ''}
          </button>
        </div>

        <div id="m5iTabBody">${bodyHtml}</div>
      </div>
    `;

    const rerender = () => render(container, ctx);

    // Topbar currency pills
    container.querySelectorAll('[data-set-curr]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.currency = btn.getAttribute('data-set-curr');
        ensureStmtAccount(state.currency, branchId);
        rerender();
      });
    });

    // Main tabs
    container.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.getAttribute('data-tab');
        rerender();
      });
    });

    // Account drill-down buttons / rows (COA, Journals lines, Trial Balance)
    container.querySelectorAll('[data-drill-acc]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const aid = el.getAttribute('data-drill-acc');
        const acc = accounts.get(aid);
        if (acc && currency.isSupported(acc.currency_code)) state.currency = acc.currency_code;
        state.stmt.accountId = aid;
        state.activeTab = 'account-ledger';
        rerender();
      });
    });

    // Bind custom dropdowns inside tab body
    ui.bindDropdowns(container, (id, val) => {
      if (id === 'jrn_branch') { state.journalFilter.branch = val; rerender(); }
      else if (id === 'jrn_curr') { state.journalFilter.currency = val; rerender(); }
      else if (id === 'jrn_kind') { state.journalFilter.opKind = val; rerender(); }
      else if (id === 'stmt_acc') { state.stmt.accountId = val; rerender(); }
    });

    // Journals tab events
    const jrnSearch = container.querySelector('#m5iJrnSearch');
    if (jrnSearch) {
      let t = null;
      jrnSearch.addEventListener('input', () => {
        state.journalFilter.search = jrnSearch.value;
        clearTimeout(t);
        t = setTimeout(() => {
          const pos = jrnSearch.selectionStart;
          rerender();
          const nxt = container.querySelector('#m5iJrnSearch');
          if (nxt) { nxt.focus(); try { nxt.setSelectionRange(pos, pos); } catch (_) {} }
        }, 220);
      });
    }
    const jrnFrom = container.querySelector('#m5iJrnFrom');
    if (jrnFrom) jrnFrom.addEventListener('change', () => { state.journalFilter.from = jrnFrom.value; rerender(); });
    const jrnTo = container.querySelector('#m5iJrnTo');
    if (jrnTo) jrnTo.addEventListener('change', () => { state.journalFilter.to = jrnTo.value; rerender(); });
    const jrnReset = container.querySelector('#m5iJrnResetBtn');
    if (jrnReset) jrnReset.addEventListener('click', () => {
      state.journalFilter = { branch: '', currency: 'ALL', opKind: 'ALL', search: '', from: '', to: '' };
      rerender();
    });

    container.querySelectorAll('[data-toggle-jrn]').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-jrn-kebab]') || e.target.closest('[data-drill-acc]')) return;
        e.stopPropagation();
        const jid = el.getAttribute('data-toggle-jrn');
        if (state.expandedJournals.has(jid)) state.expandedJournals.delete(jid);
        else state.expandedJournals.add(jid);
        rerender();
      });
    });

    container.querySelectorAll('[data-jrn-kebab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const jid = btn.getAttribute('data-jrn-kebab');
        const jrn = ledger.getJournals({}).find(x => x.journal_id === jid);
        if (!jrn) return;
        const canRev = isReversibleKind(jrn.op_kind) && !hasActiveOrPendingReversal(jrn.journal_id);
        ui.openKebab(btn, [
          {
            label: state.expandedJournals.has(jid) ? 'طي أسطر القيد' : 'توسيع أسطر القيد',
            onClick: () => {
              if (state.expandedJournals.has(jid)) state.expandedJournals.delete(jid);
              else state.expandedJournals.add(jid);
              rerender();
            }
          },
          {
            label: '🖨️ طباعة قيد يومية A4',
            onClick: () => printJournalVoucher(jrn)
          },
          {
            label: '↩ طلب قيد عكسي',
            danger: true,
            disabled: !canRev,
            title: !isReversibleKind(jrn.op_kind) ? `نوع العملية (${jrn.op_kind}) غير قابل للعكس` : (hasActiveOrPendingReversal(jrn.journal_id) ? 'مرتبط بطلب عكس أو قيد عكسي بالفعل' : ''),
            onClick: () => openReversalModal(jrn.journal_id, rerender)
          }
        ]);
      });
    });

    const expAll = container.querySelector('#m5iExpandAllBtn');
    if (expAll) expAll.addEventListener('click', () => {
      ledger.getJournals({}).forEach(j => state.expandedJournals.add(j.journal_id));
      rerender();
    });
    const colAll = container.querySelector('#m5iCollapseAllBtn');
    if (colAll) colAll.addEventListener('click', () => {
      state.expandedJournals.clear();
      rerender();
    });

    // Trial Balance tab events
    const tbFrom = container.querySelector('#m5iTbFrom');
    if (tbFrom) tbFrom.addEventListener('change', () => { state.tbFilter.from = tbFrom.value; rerender(); });
    const tbTo = container.querySelector('#m5iTbTo');
    if (tbTo) tbTo.addEventListener('change', () => { state.tbFilter.to = tbTo.value; rerender(); });
    const tbReset = container.querySelector('#m5iTbResetBtn');
    if (tbReset) tbReset.addEventListener('click', () => { state.tbFilter.from = ''; state.tbFilter.to = ''; rerender(); });
    const tbPrint = container.querySelector('#m5iTbPrintBtn');
    if (tbPrint) tbPrint.addEventListener('click', () => printTrialBalance(tbLive));

    // Account Ledger tab events
    const stmtFrom = container.querySelector('#m5iStmtFrom');
    if (stmtFrom) stmtFrom.addEventListener('change', () => { state.stmt.from = stmtFrom.value; rerender(); });
    const stmtTo = container.querySelector('#m5iStmtTo');
    if (stmtTo) stmtTo.addEventListener('change', () => { state.stmt.to = stmtTo.value; rerender(); });
    const stmtAll = container.querySelector('#m5iStmtAllTimeBtn');
    if (stmtAll) stmtAll.addEventListener('click', () => { state.stmt.from = ''; state.stmt.to = ''; rerender(); });
    const stmtPrint = container.querySelector('#m5iStmtPrintBtn');
    if (stmtPrint) stmtPrint.addEventListener('click', () => {
      const aid = ensureStmtAccount(state.currency, branchId);
      const st = ledger.accountStatement(aid, state.stmt.from || undefined, state.stmt.to || undefined);
      printAccountStatement(st, state.stmt.from, state.stmt.to);
    });

    // Manual & Reversal tab events
    container.querySelectorAll('[data-mf]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.manualFilter = btn.getAttribute('data-mf');
        rerender();
      });
    });
    const newManual = container.querySelector('#m5iNewManualBtn');
    if (newManual) newManual.addEventListener('click', () => openManualJournalModal(rerender));
    const newRev = container.querySelector('#m5iNewReversalBtn');
    if (newRev) newRev.addEventListener('click', () => openReversalModal('', rerender));

    container.querySelectorAll('[data-view-req]').forEach(btn => {
      btn.addEventListener('click', () => {
        const op = getManualAndReversalOps().find(x => x.id === btn.getAttribute('data-view-req'));
        openRequestDrawer(op, rerender);
      });
    });
    container.querySelectorAll('[data-approve-req]').forEach(btn => {
      btn.addEventListener('click', () => {
        const ok = approveRequest(btn.getAttribute('data-approve-req'));
        if (ok) rerender();
      });
    });
  }

  // Subscribe to ledger posts so integrity updates smoothly if another module posts while screen is mounted
  if (bus && typeof bus.on === 'function') {
    bus.on('ledger:posted', () => {
      // Passive hook; next render reflects updated ledger_entries
    });
  }

  API.registerScreen(SCREEN_ID, render);
})(window);
