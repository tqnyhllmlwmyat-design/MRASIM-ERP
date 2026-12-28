(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P5 = global.MRASIM_P5;
  if (!API || !P5) return;

  const STYLE_ID = 'mrasim-mod-05e-style';
  const SCREEN_ID = 'expenses-advances';

  const EXPENSE_CATEGORIES = [
    { value: 'FUEL', label: 'وقود وديزل المولدات' },
    { value: 'UTILITIES', label: 'كهرباء ومياه واتصالات' },
    { value: 'MAINTENANCE', label: 'صيانة وتشغيل القاعات' },
    { value: 'HOSPITALITY', label: 'ضيافة ومستلزمات مناسبات' },
    { value: 'TRANSPORT', label: 'نقل ومواصلات ومهام' },
    { value: 'SUPPLIES', label: 'مشتريات مكتبية وتنظيف' },
    { value: 'ADMIN', label: 'مصروفات إدارية عامة' },
    { value: 'OTHER', label: 'أخرى' }
  ];

  const CATEGORY_MAP = {};
  EXPENSE_CATEGORIES.forEach(c => { CATEGORY_MAP[c.value] = c.label; });

  const CHANNELS = [
    { value: 'CASH', label: 'صندوق نقدي (CASH)' },
    { value: 'BANK', label: 'تحويل بنكي (BANK)' },
    { value: 'WALLET', label: 'محفظة إلكترونية (WALLET)' }
  ];

  const CHANNEL_LABELS = {
    CASH: 'نقدي',
    BANK: 'بنكي',
    WALLET: 'محفظة',
    INTERNAL: 'داخلي'
  };

  const STATE_META = {
    DRAFT: { label: 'مسودة', tone: 'muted' },
    AWAITING_APPROVAL: { label: 'بانتظار الاعتماد', tone: 'warn' },
    APPROVED: { label: 'معتمد · بانتظار التنفيذ', tone: 'info' },
    EXECUTION_PENDING: { label: 'قيد التنفيذ', tone: 'info' },
    POSTED: { label: 'مرحّل ومثبت', tone: 'ok' },
    REJECTED: { label: 'مرفوض', tone: 'err' },
    CANCELLED: { label: 'ملغي', tone: 'muted' },
    ACTIVE: { label: 'مفتوحة (نشطة)', tone: 'info' },
    SETTLED: { label: 'مسوّاة ومقفلة', tone: 'ok' },
    REVERSED: { label: 'معكوسة', tone: 'err' }
  };

  const OP_KIND_LABELS = {
    DIRECT_EXPENSE: 'مصروف مباشر (PV)',
    STAFF_ADVANCE: 'سلفة / عهدة موظف (AV)',
    STAFF_SETTLEMENT: 'تسوية عهدة (STV)',
    REVERSAL: 'قيد عكسي (REV)'
  };

  // =========================================================================
  // 1. Scoped Styles (m5e- prefix only)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      .m5e-root { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m5e-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .m5e-title-wrap { display: flex; flex-direction: column; gap: 4px; }
      .m5e-title { margin: 0; font-size: 20px; font-weight: 800; color: var(--text, #0f172a); display: flex; align-items: center; gap: 8px; }
      .m5e-subtitle { margin: 0; font-size: 12.5px; color: var(--text-muted, #64748b); }
      .m5e-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .m5e-actor-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 12px; border-radius: 12px; background: #f8fafc; border: 1px solid #e2e8f0; font-size: 12px; color: #334155; }
      .m5e-actor-dot { width: 8px; height: 8px; border-radius: 999px; background: #16a34a; display: inline-block; }
      .m5e-kpi-icon { font-size: 18px; line-height: 1; }
      .m5e-kpi-warn { border-color: #fde68a; background: linear-gradient(180deg, #fffbeb 0%, #ffffff 100%); }
      .m5e-kpi-err { border-color: #fecaca; background: linear-gradient(180deg, #fef2f2 0%, #ffffff 100%); }
      .m5e-kpi-info { border-color: #bfdbfe; background: linear-gradient(180deg, #eff6ff 0%, #ffffff 100%); }
      .m5e-kpi-ok { border-color: #bbf7d0; background: linear-gradient(180deg, #f0fdf4 0%, #ffffff 100%); }
      .m5e-mono { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
      .m5e-sub-text { font-size: 11px; color: #64748b; margin-top: 2px; }
      .m5e-row-overdue { background: #fef2f2 !important; }
      .m5e-row-overdue:hover { background: #fee2e2 !important; }
      .m5e-calc-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
      .m5e-calc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
      .m5e-calc-item { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 10px; }
      .m5e-calc-lbl { font-size: 11px; color: #64748b; font-weight: 700; }
      .m5e-calc-val { font-size: 15px; font-weight: 800; color: #0f172a; margin-top: 3px; }
      .m5e-jrn-preview { border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; background: #fff; }
      .m5e-jrn-preview table { width: 100%; border-collapse: collapse; font-size: 12px; }
      .m5e-jrn-preview th { background: #f1f5f9; padding: 7px 10px; text-align: right; color: #475569; font-weight: 700; border-bottom: 1px solid #e2e8f0; }
      .m5e-jrn-preview td { padding: 7px 10px; border-bottom: 1px solid #f1f5f9; }
      .m5e-jrn-dr { color: #1d4ed8; font-weight: 700; }
      .m5e-jrn-cr { color: #047857; font-weight: 700; }
      .m5e-sod-steps { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m5e-sod-step { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 1px solid #e2e8f0; background: #f8fafc; color: #475569; font-weight: 600; }
      .m5e-sod-step.m5e-done { background: #dcfce7; border-color: #86efac; color: #166534; }
      .m5e-sod-step.m5e-curr { background: #dbeafe; border-color: #93c5fd; color: #1e40af; }
      .m5e-filter-bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
      .m5e-note-box { background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; padding: 9px 12px; font-size: 12px; color: #92400e; }
      .m5e-case-pill { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 800; }
      .m5e-case-exact { background: #dcfce7; color: #166534; }
      .m5e-case-return { background: #dbeafe; color: #1e40af; }
      .m5e-case-topup { background: #fef3c7; color: #92400e; }
      .m5e-detail-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
      .m5e-detail-cell { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 12px; }
      .m5e-detail-k { font-size: 11px; color: #64748b; font-weight: 700; }
      .m5e-detail-v { font-size: 13px; color: #0f172a; font-weight: 700; margin-top: 3px; word-break: break-word; }
      .m5e-inline-err { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; border-radius: 10px; padding: 8px 12px; font-size: 12.5px; font-weight: 700; display: none; }
      .m5e-inline-err.m5e-show { display: block; }
      .m5e-adv-card { display: flex; flex-direction: column; gap: 6px; padding: 12px; border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; }
    `;
    document.head.appendChild(st);
  }

  // =========================================================================
  // 2. Module State & Data Accessors
  // =========================================================================
  const state = {
    activeTab: 'pv', // pv | av | stv | sod
    search: '',
    currencyFilter: 'ALL',
    stateFilter: 'ALL',
    branchFilter: ''
  };

  let lastCtx = null;
  let lastContainer = null;

  function esc(v) { return P5.util.esc(v); }
  function moneyFmt(v, c) { return P5.money.fmt(v, c); }
  function todayIso() { return P5.util.todayIso(); }
  function nowIso() { return P5.util.nowIso(); }
  function uid(prefix) { return P5.util.uid(prefix); }

  function getDb() { return API.db.getAll(); }

  function getOps() {
    const db = getDb();
    return Array.isArray(db.financial_operations) ? db.financial_operations : [];
  }

  function saveOps(rows) {
    API.db.set('financial_operations', rows);
  }

  function getAdvances() {
    const db = getDb();
    return Array.isArray(db.staff_advances) ? db.staff_advances : [];
  }

  function saveAdvances(rows) {
    API.db.set('staff_advances', rows);
  }

  function getDocs() {
    const db = getDb();
    return Array.isArray(db.documents) ? db.documents : [];
  }

  function saveDocs(rows) {
    API.db.set('documents', rows);
  }

  function getJournalByOp(opId) {
    const journals = P5.ledger.getJournals({});
    return journals.find(j => j.operation_id === opId || j.journal_id === opId) || null;
  }

  function isReversedOp(opId) {
    return getOps().some(o => o.op_kind === 'REVERSAL' && o.source_op_id === opId && P5.ops.FIN_RESERVED.includes(o.state));
  }

  function isAdvanceOverdue(adv) {
    if (!adv || adv.state !== 'ACTIVE') return false;
    if (!adv.due_date) return false;
    return String(adv.due_date).slice(0, 10) < todayIso();
  }

  function stateBadge(st) {
    const meta = STATE_META[st] || { label: st || '—', tone: 'muted' };
    return P5.ui.badge(meta.label, meta.tone);
  }

  function getTreasuryAccounts(unitId, curr, channel) {
    let list = P5.accounts.list({ treasuryOnly: true, activeOnly: true });
    if (unitId && unitId !== 'ALL') list = list.filter(a => a.unit_id === unitId);
    if (curr && curr !== 'ALL') list = list.filter(a => a.currency_code === curr);
    if (channel && channel !== 'ALL') list = list.filter(a => a.account_kind === channel);
    return list;
  }

  function getBranchFilterOptions() {
    const opts = [{ value: '', label: 'حسب الفرع النشط' }, { value: 'ALL', label: 'جميع الفروع' }];
    P5.util.getBranches().forEach(b => {
      opts.push({ value: b.id, label: b.name || b.label || b.id });
    });
    return opts;
  }

  function getCurrencyFilterOptions(includeAll) {
    const opts = includeAll ? [{ value: 'ALL', label: 'كل العملات' }] : [];
    P5.currency.SUPPORTED.forEach(c => {
      opts.push({ value: c, label: `${c} — ${P5.currency.LABELS[c] || c}` });
    });
    return opts;
  }

  function getStaffCandidates() {
    const users = P5.util.getUsers();
    if (users.length) {
      return users.map(u => ({
        value: u.id,
        label: u.full_name || u.name || u.id,
        meta: u.role || u.role_id || ''
      }));
    }
    return [
      { value: 'USR-OPS-01', label: 'م. خالد المقطري (العمليات)', meta: 'OPERATIONS' },
      { value: 'USR-INS-01', label: 'م. هيثم الشيباني (التفتيش)', meta: 'INSPECTOR' },
      { value: 'USR-FIN-01', label: 'أ. طارق السقاف (المحاسب)', meta: 'FINANCE' },
      { value: 'USR-PAY-01', label: 'أ. سامي البعداني (أمين الصندوق)', meta: 'CASHIER' },
      { value: 'USR-REV-01', label: 'أ. نادية العولقي (المراجع)', meta: 'REVIEWER' }
    ];
  }

  function findAdvanceForOp(op) {
    if (!op) return null;
    const advs = getAdvances();
    return advs.find(a =>
      a.id === op.advance_id ||
      (op.voucher_no && a.voucher_no === op.voucher_no) ||
      a.operation_id === op.id
    ) || null;
  }

  function nextAdvanceId() {
    const yr = new Date().getFullYear();
    const stem = `ADV-${yr}-`;
    let maxSeq = 500;
    getAdvances().forEach(a => {
      const id = String(a.id || '');
      if (id.startsWith(stem)) {
        const n = parseInt(id.slice(stem.length), 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    });
    return stem + String(maxSeq + 1);
  }

  function recordDocument(docObj) {
    const docs = getDocs().slice();
    docs.unshift(Object.assign({
      id: uid('DOC'),
      state: 'ISSUED',
      issued_at: nowIso(),
      revision_no: 1,
      row_version: 1
    }, docObj));
    saveDocs(docs);
  }

  function rerender() {
    if (lastContainer) render(lastContainer, lastCtx);
  }

  function effectiveBranch() {
    return P5.util.resolveEffectiveBranch(lastCtx, state.branchFilter);
  }

  function matchesCommonFilter(row, searchFields) {
    const effB = effectiveBranch();
    if (effB !== 'ALL' && row.unit_id && row.unit_id !== effB) return false;
    const curr = row.currency_code || row.settlement_currency || '';
    if (state.currencyFilter !== 'ALL' && curr !== state.currencyFilter) return false;
    if (state.stateFilter !== 'ALL' && row.state !== state.stateFilter) return false;
    const q = P5.util.normalizeArabic(state.search);
    if (q) {
      const blob = P5.util.normalizeArabic(searchFields.filter(Boolean).join(' '));
      if (!blob.includes(q)) return false;
    }
    return true;
  }

  function getFilteredData() {
    const ops = getOps();
    const advs = getAdvances();

    const pvAll = ops.filter(o => o.op_kind === 'DIRECT_EXPENSE');
    const stvAll = ops.filter(o => o.op_kind === 'STAFF_SETTLEMENT');
    const sodAll = ops.filter(o =>
      (o.op_kind === 'DIRECT_EXPENSE' || o.op_kind === 'STAFF_ADVANCE') &&
      (o.state === 'AWAITING_APPROVAL' || o.state === 'APPROVED' || o.state === 'EXECUTION_PENDING')
    );

    const effB = effectiveBranch();
    const inBranch = (r) => effB === 'ALL' || !r.unit_id || r.unit_id === effB;

    const kpiPv = pvAll.filter(o => inBranch(o) && o.state === 'POSTED');
    const kpiAdvOpen = advs.filter(a => inBranch(a) && a.state === 'ACTIVE');
    const kpiSod = sodAll.filter(o => inBranch(o));
    const kpiOverdue = advs.filter(a => inBranch(a) && isAdvanceOverdue(a));

    const pvRows = pvAll
      .filter(o => matchesCommonFilter(o, [o.id, o.voucher_no, o.description, o.external_reference, CATEGORY_MAP[o.expense_category], o.payee_name, o.unit_id]))
      .sort((a, b) => String(b.posted_at || b.created_at || '').localeCompare(String(a.posted_at || a.created_at || '')));

    const advRows = advs
      .filter(a => matchesCommonFilter(a, [a.id, a.voucher_no, a.settlement_no, a.custodian_name, a.custodian_user_id, a.purpose, a.unit_id]))
      .sort((a, b) => String(b.issued_at || '').localeCompare(String(a.issued_at || '')));

    const stvRows = stvAll
      .filter(o => matchesCommonFilter(o, [o.id, o.voucher_no, o.advance_id, o.description, o.custodian_name, o.unit_id]))
      .sort((a, b) => String(b.posted_at || b.created_at || '').localeCompare(String(a.posted_at || a.created_at || '')));

    const sodRows = sodAll
      .filter(o => matchesCommonFilter(o, [o.id, o.advance_id, o.description, o.custodian_name, o.payee_name, OP_KIND_LABELS[o.op_kind], o.unit_id]))
      .sort((a, b) => String(b.created_at || b.posted_at || '').localeCompare(String(a.created_at || a.posted_at || '')));

    return {
      kpiPv, kpiAdvOpen, kpiSod, kpiOverdue,
      pvRows, advRows, stvRows, sodRows,
      counts: {
        pv: pvRows.length,
        av: advRows.length,
        stv: stvRows.length,
        sod: sodRows.length
      }
    };
  }

  // =========================================================================
  // 3. Official A4 Arabic Vouchers (PV, AV, STV) with 3-Party Signatures
  // =========================================================================
  function openExpenseVoucher(op) {
    if (!op) return;
    const acc = P5.accounts.get(op.fund_account_id);
    const curr = op.settlement_currency || 'YER';
    const amt = op.settlement_amount != null ? op.settlement_amount : op.amount;
    const jrn = getJournalByOp(op.id);
    const rows = jrn
      ? jrn.lines.map(l => [
          `<span class="m5e-mono">${esc(l.account_code)}</span>`,
          esc(l.account_name),
          l.direction === 'DEBIT' ? `<span class="m5a-ltr" style="color:#1d4ed8;font-weight:700;">${esc(moneyFmt(l.amount, curr))}</span>` : '—',
          l.direction === 'CREDIT' ? `<span class="m5a-ltr" style="color:#047857;font-weight:700;">${esc(moneyFmt(l.amount, curr))}</span>` : '—',
          esc(l.description || '')
        ])
      : [
          ['5210', 'المصروفات التشغيلية المباشرة', `<span class="m5a-ltr">${esc(moneyFmt(amt, curr))}</span>`, '—', esc(op.description || '')],
          [acc ? esc(acc.account_code) : '1010', acc ? esc(acc.account_name) : 'حساب الصرف', '—', `<span class="m5a-ltr">${esc(moneyFmt(amt, curr))}</span>`, esc(CHANNEL_LABELS[op.channel] || op.channel)]
        ];

    const html = P5.print.renderVoucherHtml({
      title: 'سند صرف مصروف مباشر (PV)',
      branch: P5.util.getBranchName(op.unit_id),
      docNo: op.voucher_no || op.id,
      date: String(op.posted_at || op.created_at || todayIso()).slice(0, 10),
      currency: curr,
      meta: [
        { label: 'رقم العملية', value: op.id },
        { label: 'الحالة', value: (STATE_META[op.state] || {}).label || op.state },
        { label: 'التصنيف', value: CATEGORY_MAP[op.expense_category] || op.expense_category || 'عام' },
        { label: 'الجهة المستفيدة', value: op.payee_name || 'مصروف تشغيلي مباشر' },
        { label: 'قناة وحساب الصرف', value: `${CHANNEL_LABELS[op.channel] || op.channel} · ${acc ? acc.account_name : op.fund_account_id}` },
        { label: 'المرجع الخارجي', value: op.external_reference || '—' },
        { label: 'معدّ الطلب (Maker)', value: P5.util.getUserName(op.requested_by_user_id || op.created_actor) },
        { label: 'المراجع المستقل (Reviewer)', value: P5.util.getUserName(op.decided_by_user_id) },
        { label: 'المنفّذ (Executor)', value: P5.util.getUserName(op.executed_by_user_id) },
        { label: 'المبلغ المصروف', value: moneyFmt(amt, curr) }
      ],
      summaryHtml: `<div class="m5a-banner m5a-banner-info" style="margin-bottom:10px;"><div><strong>البيان:</strong> ${esc(op.description || '—')}</div></div>`,
      columns: ['رمز الحساب', 'اسم الحساب', 'مدين (DR)', 'دائن (CR)', 'الوصف'],
      rows,
      footerNote: `قيد مزدوج متوازن (${curr}) — لا يُعدّ السند نهائياً إلا بعد استكمال التواقيع الثلاثة وفصل المهام (SoD).`,
      signatures: ['المُعدّ (المحاسب)', 'المراجع المستقل', 'المنفّذ / أمين الصندوق']
    });
    P5.print.printHtml(html, `سند صرف ${op.voucher_no || op.id}`);
  }

  function openAdvanceVoucher(adv) {
    if (!adv) return;
    const acc = P5.accounts.get(adv.fund_account_id);
    const curr = adv.currency_code || 'YER';
    const html = P5.print.renderVoucherHtml({
      title: 'سند صرف سلفة / عهدة موظف (AV · 1320)',
      branch: P5.util.getBranchName(adv.unit_id),
      docNo: adv.voucher_no || adv.id,
      date: String(adv.issued_at || todayIso()).slice(0, 10),
      currency: curr,
      meta: [
        { label: 'رقم العهدة', value: adv.id },
        { label: 'حالة العهدة', value: (STATE_META[adv.state] || {}).label || adv.state },
        { label: 'أمين العهدة (المستلم)', value: adv.custodian_name || P5.util.getUserName(adv.custodian_user_id) },
        { label: 'تاريخ الاستحقاق للتسوية', value: adv.due_date || '—' },
        { label: 'قناة وحساب الصرف', value: `${CHANNEL_LABELS[adv.channel] || adv.channel} · ${acc ? acc.account_name : adv.fund_account_id}` },
        { label: 'مبلغ العهدة', value: moneyFmt(adv.amount, curr) },
        { label: 'الرصيد المتبقي', value: moneyFmt(adv.remaining_amount, curr) },
        { label: 'مرجع المستفيد', value: adv.beneficiary_mask || (adv.channel === 'CASH' ? 'استلام نقدي مباشر' : '—') },
        { label: 'معدّ الطلب (Maker)', value: P5.util.getUserName(adv.maker_user_id) },
        { label: 'المراجع / المنفّذ', value: `${P5.util.getUserName(adv.reviewer_user_id)} / ${P5.util.getUserName(adv.executor_user_id)}` }
      ],
      summaryHtml: `<div class="m5a-banner m5a-banner-warn" style="margin-bottom:10px;"><div><strong>الغرض من العهدة:</strong> ${esc(adv.purpose || '—')}</div></div>`,
      columns: ['رمز الحساب', 'اسم الحساب', 'مدين (DR)', 'دائن (CR)', 'الوصف'],
      rows: [
        ['1320', 'عُهد وسلف الموظفين (STAFF_ADVANCE)', `<span class="m5a-ltr" style="color:#1d4ed8;font-weight:700;">${esc(moneyFmt(adv.amount, curr))}</span>`, '—', esc(`إثبات عهدة ${adv.id}`)],
        [acc ? esc(acc.account_code) : '1010', acc ? esc(acc.account_name) : 'حساب الخزينة', '—', `<span class="m5a-ltr" style="color:#047857;font-weight:700;">${esc(moneyFmt(adv.amount, curr))}</span>`, esc(`صرف ${adv.voucher_no || adv.id}`)]
      ],
      footerNote: 'يتعهد أمين العهدة بتسوية المبلغ بموجب فواتير رسمية أو رده نقداً إلى الصندوق قبل تاريخ الاستحقاق المحدد أعلاه.',
      signatures: ['المُعدّ (المحاسب)', 'المراجع المستقل', 'المنفّذ / أمين الصندوق']
    });
    P5.print.printHtml(html, `سند عهدة ${adv.voucher_no || adv.id}`);
  }

  function openSettlementVoucher(op, adv) {
    const linkedAdv = adv || (op && op.advance_id ? getAdvances().find(a => a.id === op.advance_id) : null);
    const curr = (op && op.settlement_currency) || (linkedAdv && linkedAdv.currency_code) || 'YER';
    const docNo = (op && op.voucher_no) || (linkedAdv && linkedAdv.settlement_no) || 'STV';
    const advAmt = linkedAdv ? linkedAdv.amount : ((op && op.advance_amount) || 0);
    const expAmt = (op && op.expense_amount != null) ? op.expense_amount : (linkedAdv ? linkedAdv.settled_expense_amount : 0);
    const retAmt = (op && op.cash_return_amount != null) ? op.cash_return_amount : (linkedAdv ? linkedAdv.cash_return_amount : 0);
    const topAmt = (op && op.cash_topup_amount != null) ? op.cash_topup_amount : (linkedAdv ? linkedAdv.cash_topup_amount : 0);
    const jrn = op ? getJournalByOp(op.id) : null;

    let rows;
    if (jrn) {
      rows = jrn.lines.map(l => [
        `<span class="m5e-mono">${esc(l.account_code)}</span>`,
        esc(l.account_name),
        l.direction === 'DEBIT' ? `<span class="m5a-ltr" style="color:#1d4ed8;font-weight:700;">${esc(moneyFmt(l.amount, curr))}</span>` : '—',
        l.direction === 'CREDIT' ? `<span class="m5a-ltr" style="color:#047857;font-weight:700;">${esc(moneyFmt(l.amount, curr))}</span>` : '—',
        esc(l.description || '')
      ]);
    } else {
      rows = [
        ['5210', 'المصروفات التشغيلية المباشرة', `<span class="m5a-ltr">${esc(moneyFmt(expAmt, curr))}</span>`, '—', 'مصروفات التسوية المؤيدة بالمستندات'],
        ['1320', 'عُهد وسلف الموظفين', '—', `<span class="m5a-ltr">${esc(moneyFmt(advAmt, curr))}</span>`, 'إقفال رصيد العهدة']
      ];
      if (P5.money.toUnits(retAmt) > 0) {
        rows.push(['1010', 'الصندوق / البنك (رد فائض)', `<span class="m5a-ltr">${esc(moneyFmt(retAmt, curr))}</span>`, '—', 'استرداد الفائض النقدي']);
      }
      if (P5.money.toUnits(topAmt) > 0) {
        rows.push(['1010', 'الصندوق / البنك (صرف فرق زيادة)', '—', `<span class="m5a-ltr">${esc(moneyFmt(topAmt, curr))}</span>`, 'تعويض فرق المصروف الفعلي']);
      }
    }

    const caseLabel = P5.money.toUnits(retAmt) > 0
      ? `رد فائض نقدي (${moneyFmt(retAmt, curr)})`
      : (P5.money.toUnits(topAmt) > 0 ? `تعويض زيادة مصروف (${moneyFmt(topAmt, curr)})` : 'مطابقة تامة (E = A)');

    const html = P5.print.renderVoucherHtml({
      title: 'سند تسوية وإقفال عهدة (STV)',
      branch: P5.util.getBranchName((op && op.unit_id) || (linkedAdv && linkedAdv.unit_id)),
      docNo,
      date: String((op && (op.posted_at || op.created_at)) || (linkedAdv && linkedAdv.settled_at) || todayIso()).slice(0, 10),
      currency: curr,
      meta: [
        { label: 'رقم العهدة المرجعي', value: (linkedAdv && linkedAdv.id) || (op && op.advance_id) || '—' },
        { label: 'سند العهدة الأصلي', value: (linkedAdv && linkedAdv.voucher_no) || '—' },
        { label: 'أمين العهدة', value: (linkedAdv && linkedAdv.custodian_name) || (op && op.custodian_name) || '—' },
        { label: 'نتيجة المطابقة', value: caseLabel },
        { label: 'مبلغ العهدة الأصلي (A)', value: moneyFmt(advAmt, curr) },
        { label: 'المصروف الفعلي (E)', value: moneyFmt(expAmt, curr) },
        { label: 'الفائض المردود (R)', value: moneyFmt(retAmt, curr) },
        { label: 'التعويض المصروف (T)', value: moneyFmt(topAmt, curr) }
      ],
      summaryHtml: `<div class="m5a-banner m5a-banner-ok" style="margin-bottom:10px;"><div><strong>بيان التسوية:</strong> ${esc((op && op.description) || (linkedAdv && linkedAdv.purpose) || 'إقفال وتسوية عهدة نقدية')}</div></div>`,
      columns: ['رمز الحساب', 'اسم الحساب', 'مدين (DR)', 'دائن (CR)', 'الوصف'],
      rows,
      footerNote: 'تمت مطابقة المستندات المؤيدة وإقفال حساب العهدة (1320) بقيد مزدوج متوازن بالكامل.',
      signatures: ['المُعدّ (المحاسب)', 'المراجع المستقل', 'المنفّذ / أمين الصندوق']
    });
    P5.print.printHtml(html, `سند تسوية ${docNo}`);
  }

  // =========================================================================
  // 4. Workflow Actions (SoD Review, Execute, Reject, Reversal)
  // =========================================================================
  function approveOperation(opId) {
    const ops = getOps().slice();
    const idx = ops.findIndex(o => o.id === opId);
    if (idx === -1) return;
    const op = ops[idx];
    if (op.state !== 'AWAITING_APPROVAL') {
      P5.ui.toast('هذه العملية ليست في حالة بانتظار الاعتماد.', 'warn');
      return;
    }
    const actor = P5.util.currentActor();
    const check = P5.sod.assertReviewer(op, actor);
    if (!check.ok) {
      P5.ui.toast(`⛔ ${check.code}: ${check.error}`, 'error');
      return;
    }
    ops[idx] = Object.assign({}, op, {
      state: 'APPROVED',
      decided_by_user_id: actor.userId,
      decided_at: nowIso(),
      decision_note: 'معتمد وفق سياسة فصل المهام (SoD)',
      row_version: (op.row_version || 1) + 1
    });
    saveOps(ops);
    P5.util.logAudit('finance.op.approved', 'financial_operation', op.id, { op_kind: op.op_kind, amount: op.settlement_amount, curr: op.settlement_currency });
    P5.util.pushNotification('تم اعتماد طلب صرف', `${OP_KIND_LABELS[op.op_kind] || op.op_kind} — ${moneyFmt(op.settlement_amount, op.settlement_currency)} بانتظار المنفّذ المستقل.`, 'info', SCREEN_ID);
    P5.ui.toast('✅ تم اعتماد الطلب بنجاح (بانتظار التنفيذ من مستخدم مستقل).', 'success');
    rerender();
  }

  function rejectOperation(opId) {
    const ops = getOps();
    const op = ops.find(o => o.id === opId);
    if (!op) return;
    const actor = P5.util.currentActor();
    const check = P5.sod.assertReviewer(op, actor);
    if (!check.ok) {
      P5.ui.toast(`⛔ ${check.code}: ${check.error}`, 'error');
      return;
    }
    P5.ui.openModal({
      title: `رفض الطلب ${op.id}`,
      size: 'sm',
      bodyHtml: `
        <div class="m5a-field">
          <label class="m5a-label">سبب الرفض (مطلوب) *</label>
          <textarea class="m5a-textarea" id="m5eRejReason" placeholder="اكتب مبرر الرفض للتوثيق في سجل التدقيق..."></textarea>
        </div>
        <div class="m5e-inline-err" id="m5eRejErr"></div>
      `,
      footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إلغاء</button><button type="button" class="m5a-btn m5a-btn-danger" id="m5eRejOk">تأكيد الرفض</button>`,
      onMount(el, close) {
        el.querySelector('#m5eRejOk').addEventListener('click', () => {
          const reason = (el.querySelector('#m5eRejReason').value || '').trim();
          const errEl = el.querySelector('#m5eRejErr');
          if (!reason) {
            errEl.textContent = 'يرجى إدخال سبب الرفض.';
            errEl.classList.add('m5e-show');
            return;
          }
          const list = getOps().slice();
          const i = list.findIndex(x => x.id === opId);
          if (i !== -1) {
            list[i] = Object.assign({}, list[i], {
              state: 'REJECTED',
              decided_by_user_id: actor.userId,
              decided_at: nowIso(),
              decision_note: reason,
              row_version: (list[i].row_version || 1) + 1
            });
            saveOps(list);
          }
          P5.util.logAudit('finance.op.rejected', 'financial_operation', opId, { reason });
          close();
          P5.ui.toast('تم رفض الطلب وتحرير أي حجز رصيد مرتبط.', 'info');
          rerender();
        });
      }
    });
  }

  function executeOperation(opId) {
    const ops = getOps().slice();
    const idx = ops.findIndex(o => o.id === opId);
    if (idx === -1) return;
    const op = ops[idx];
    if (op.state !== 'APPROVED' && op.state !== 'EXECUTION_PENDING') {
      P5.ui.toast('يجب اعتماد الطلب أولاً من مراجع مستقل قبل التنفيذ.', 'warn');
      return;
    }

    const actor = P5.util.currentActor();
    // 1. 3-party SoD Executor Guard (403)
    const sodCheck = P5.sod.assertExecutor(op, actor);
    if (!sodCheck.ok) {
      P5.ui.toast(`⛔ ${sodCheck.code}: ${sodCheck.error}`, 'error');
      return;
    }

    const curr = op.settlement_currency || 'YER';
    const amt = op.settlement_amount != null ? op.settlement_amount : op.amount;
    const postDate = op.posting_date ? (op.posting_date + 'T12:00:00Z') : nowIso();

    // 2. Period Lock Guard (409)
    const lockCheck = P5.periodLock.assertOpen([op.fund_account_id], postDate);
    if (!lockCheck.ok) {
      P5.ui.toast(`⛔ ${lockCheck.code}: ${lockCheck.error}`, 'error');
      return;
    }

    // 3. Same-currency Balance Guard (409) — temporarily exclude THIS op's own reservation
    const fundAcc = P5.accounts.get(op.fund_account_id);
    if (!fundAcc) {
      P5.ui.toast('⛔ 409: حساب الصرف/الخزينة غير موجود.', 'error');
      return;
    }
    const rawBal = P5.accounts.getBalance(op.fund_account_id);
    const totalReserved = P5.accounts.getReservedOutflow(op.fund_account_id);
    const otherReserved = Math.max(0, P5.money.sub(totalReserved, amt));
    const effectiveAvail = P5.money.sub(rawBal, otherReserved);
    if (P5.money.toUnits(amt) > P5.money.toUnits(effectiveAvail)) {
      P5.ui.toast(`⛔ 409: رصيد الحساب (${fundAcc.account_code}) بعملة ${curr} غير كافٍ: المطلوب ${moneyFmt(amt, curr)} والمتاح ${moneyFmt(effectiveAvail, curr)}.`, 'error');
      return;
    }

    if (op.op_kind === 'DIRECT_EXPENSE') {
      const opexAcc = P5.accounts.ensureSystemAccount(op.unit_id, 'OPERATING_EXPENSE', curr);
      const voucherNo = P5.ops.nextDocNo('PV', op.unit_id);
      const jrnRes = P5.ledger.postJournal({
        operation_id: op.id,
        op_kind: 'DIRECT_EXPENSE',
        unit_id: op.unit_id,
        currency_code: curr,
        posted_at: postDate,
        idempotency_key: `EXEC-${op.id}`,
        description: `صرف مصروف مباشر ${voucherNo}: ${op.description || ''}`,
        actor,
        lines: [
          { account_id: opexAcc.id, direction: 'DEBIT', amount: amt, description: `${CATEGORY_MAP[op.expense_category] || 'مصروف تشغيلي'} (${voucherNo})` },
          { account_id: op.fund_account_id, direction: 'CREDIT', amount: amt, description: `صرف عبر ${CHANNEL_LABELS[op.channel] || op.channel}` }
        ]
      });
      if (!jrnRes.ok) {
        P5.ui.toast(`⛔ ${jrnRes.code || 409}: ${jrnRes.error}`, 'error');
        return;
      }

      ops[idx] = Object.assign({}, op, {
        state: 'POSTED',
        voucher_no: voucherNo,
        journal_id: jrnRes.journal_id,
        executed_by_user_id: actor.userId,
        posted_at: postDate,
        row_version: (op.row_version || 1) + 1
      });
      saveOps(ops);
      recordDocument({
        unit_id: op.unit_id,
        doc_kind: 'PAYMENT_VOUCHER',
        document_no: voucherNo,
        currency_code: curr,
        total_amount: amt,
        operation_id: op.id,
        party_snapshot: { name: op.payee_name || 'مصروف تشغيلي' }
      });
      P5.util.logAudit('finance.expense.posted', 'financial_operation', op.id, { voucherNo, amount: amt, curr, journal_id: jrnRes.journal_id });
      P5.ui.toast(`✅ تم تنفيذ وترحيل المصروف المباشر بسند رقم ${voucherNo}.`, 'success');
      rerender();
      return;
    }

    if (op.op_kind === 'STAFF_ADVANCE') {
      const sadvAcc = P5.accounts.ensureSystemAccount(op.unit_id, 'STAFF_ADVANCE', curr);
      const voucherNo = P5.ops.nextDocNo('AV', op.unit_id);
      const advId = op.advance_id || nextAdvanceId();
      const jrnRes = P5.ledger.postJournal({
        operation_id: op.id,
        op_kind: 'STAFF_ADVANCE',
        unit_id: op.unit_id,
        currency_code: curr,
        posted_at: postDate,
        idempotency_key: `EXEC-${op.id}`,
        description: `صرف عهدة موظف ${advId} (${voucherNo})`,
        actor,
        lines: [
          { account_id: sadvAcc.id, direction: 'DEBIT', amount: amt, description: `عهدة ${advId} — ${op.custodian_name || ''}` },
          { account_id: op.fund_account_id, direction: 'CREDIT', amount: amt, description: `صرف نقدي/بنكي للعهدة ${voucherNo}` }
        ]
      });
      if (!jrnRes.ok) {
        P5.ui.toast(`⛔ ${jrnRes.code || 409}: ${jrnRes.error}`, 'error');
        return;
      }

      const advs = getAdvances().slice();
      advs.unshift({
        id: advId,
        operation_id: op.id,
        voucher_no: voucherNo,
        settlement_no: null,
        unit_id: op.unit_id,
        custodian_user_id: op.custodian_user_id,
        custodian_name: op.custodian_name || P5.util.getUserName(op.custodian_user_id),
        fund_account_id: op.fund_account_id,
        currency_code: curr,
        channel: op.channel,
        beneficiary_id: op.beneficiary_id || null,
        beneficiary_mask: op.beneficiary_mask || null,
        amount: amt,
        settled_expense_amount: 0,
        cash_return_amount: 0,
        cash_topup_amount: 0,
        remaining_amount: amt,
        state: 'ACTIVE',
        purpose: op.description || '',
        issued_at: postDate,
        due_date: op.due_date || todayIso(),
        settled_at: null,
        maker_user_id: op.requested_by_user_id || op.created_actor,
        reviewer_user_id: op.decided_by_user_id,
        executor_user_id: actor.userId
      });
      saveAdvances(advs);

      ops[idx] = Object.assign({}, op, {
        state: 'POSTED',
        advance_id: advId,
        voucher_no: voucherNo,
        journal_id: jrnRes.journal_id,
        executed_by_user_id: actor.userId,
        posted_at: postDate,
        row_version: (op.row_version || 1) + 1
      });
      saveOps(ops);
      recordDocument({
        unit_id: op.unit_id,
        doc_kind: 'ADVANCE_VOUCHER',
        document_no: voucherNo,
        currency_code: curr,
        total_amount: amt,
        operation_id: op.id,
        advance_id: advId,
        party_snapshot: { name: op.custodian_name || P5.util.getUserName(op.custodian_user_id) }
      });
      P5.util.logAudit('finance.advance.posted', 'staff_advance', advId, { voucherNo, amount: amt, curr, journal_id: jrnRes.journal_id });
      P5.ui.toast(`✅ تم صرف العهدة ${advId} وإصدار السند ${voucherNo}.`, 'success');
      rerender();
    }
  }

  function openReversalModal(op) {
    if (!op) return;
    P5.ui.openModal({
      title: `عكس قيد ${op.voucher_no || op.id}`,
      size: 'sm',
      bodyHtml: `
        <div class="m5a-banner m5a-banner-warn">
          <div>سيُنشأ قيد عكسي معاكس (REVERSAL) عبر <strong>P5.ledger.reverseJournal</strong> مع التحقق من قفل الفترة المحاسبية.</div>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">مبرر العكس المحاسبي *</label>
          <textarea class="m5a-textarea" id="m5eRevReason" placeholder="مثال: خطأ إدخال أو إلغاء مستند الصرف..."></textarea>
        </div>
        <div class="m5e-inline-err" id="m5eRevErr"></div>
      `,
      footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إلغاء</button><button type="button" class="m5a-btn m5a-btn-danger" id="m5eRevOk">تنفيذ العكس (REVERSAL)</button>`,
      onMount(el, close) {
        el.querySelector('#m5eRevOk').addEventListener('click', () => {
          const reason = (el.querySelector('#m5eRevReason').value || '').trim();
          const errEl = el.querySelector('#m5eRevErr');
          if (!reason) {
            errEl.textContent = 'يرجى كتابة سبب العكس للتوثيق الرقابي.';
            errEl.classList.add('m5e-show');
            return;
          }
          const actor = P5.util.currentActor();
          const srcId = op.journal_id || op.id;
          let res = P5.ledger.reverseJournal(op.id, reason, actor);
          if (!res.ok && op.journal_id && op.journal_id !== op.id) {
            res = P5.ledger.reverseJournal(op.journal_id, reason, actor);
          }
          if (!res.ok) {
            errEl.textContent = `⛔ ${res.code || 409}: ${res.error}`;
            errEl.classList.add('m5e-show');
            return;
          }

          const ops = getOps().slice();
          ops.unshift({
            id: uid('OP-REV'),
            unit_id: op.unit_id,
            op_kind: 'REVERSAL',
            source_op_id: op.id,
            state: 'POSTED',
            channel: 'INTERNAL',
            settlement_amount: op.settlement_amount != null ? op.settlement_amount : op.amount,
            settlement_currency: op.settlement_currency || 'YER',
            journal_id: res.journal_id,
            description: `عكس ${op.voucher_no || op.id}: ${reason}`,
            posted_at: nowIso(),
            created_actor: actor.userId,
            row_version: 1
          });
          saveOps(ops);

          // Sync staff_advances if applicable
          if (op.op_kind === 'STAFF_ADVANCE') {
            const advs = getAdvances().slice();
            const ai = advs.findIndex(a => a.id === op.advance_id || a.operation_id === op.id || (op.voucher_no && a.voucher_no === op.voucher_no));
            if (ai !== -1) {
              advs[ai] = Object.assign({}, advs[ai], { state: 'REVERSED', remaining_amount: 0 });
              saveAdvances(advs);
            }
          } else if (op.op_kind === 'STAFF_SETTLEMENT' && op.advance_id) {
            const advs = getAdvances().slice();
            const ai = advs.findIndex(a => a.id === op.advance_id);
            if (ai !== -1) {
              advs[ai] = Object.assign({}, advs[ai], {
                state: 'ACTIVE',
                settlement_no: null,
                settled_expense_amount: 0,
                cash_return_amount: 0,
                cash_topup_amount: 0,
                remaining_amount: advs[ai].amount,
                settled_at: null
              });
              saveAdvances(advs);
            }
          }

          P5.util.logAudit('finance.op.reversed', 'financial_operation', op.id, { reason, reversal_journal: res.journal_id, srcId });
          close();
          P5.ui.toast(`✅ تم عكس القيد بنجاح (رقم القيد العكسي: ${res.journal_id}).`, 'success');
          rerender();
        });
      }
    });
  }

  // =========================================================================
  // 5. Creation Modals (Direct Expense PV & Staff Advance AV)
  // =========================================================================
  function openNewExpenseModal() {
    const branches = P5.util.getBranches().map(b => ({ value: b.id, label: b.name || b.label || b.id }));
    const effB = effectiveBranch();
    let unitId = (effB !== 'ALL' && branches.some(b => b.value === effB)) ? effB : (branches[0] ? branches[0].value : 'BR-SAN');
    let curr = 'YER';
    let channel = 'CASH';
    let category = 'FUEL';
    let fundAccountId = '';

    function accOptions() {
      const list = getTreasuryAccounts(unitId, curr, channel);
      return list.map(a => {
        const avail = P5.accounts.getAvailableBalance(a.id);
        return { value: a.id, label: `${a.account_name}`, meta: `متاح: ${moneyFmt(avail, curr)}` };
      });
    }

    const initAccs = accOptions();
    fundAccountId = initAccs[0] ? initAccs[0].value : '';

    P5.ui.openModal({
      title: 'طلب مصروف مباشر جديد (DIRECT_EXPENSE → PV)',
      size: 'md',
      bodyHtml: `
        <div class="m5a-banner m5a-banner-info">
          <div>يمر المصروف المباشر بسير عمل فصل المهام الثلاثي: <strong>مقدّم الطلب (Maker)</strong> ← <strong>مراجع مستقل (Reviewer)</strong> ← <strong>منفّذ مستقل (Executor)</strong> مع فحص الرصيد وقفل الفترة.</div>
        </div>
        <div class="m5a-grid-2">
          <div class="m5a-field">
            <label class="m5a-label">الفرع *</label>
            ${P5.ui.ddHtml('m5e_exp_branch', branches, unitId, 'اختر الفرع')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">العملة *</label>
            ${P5.ui.ddHtml('m5e_exp_curr', getCurrencyFilterOptions(false), curr, 'العملة')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">قناة الصرف *</label>
            ${P5.ui.ddHtml('m5e_exp_chan', CHANNELS, channel, 'قناة الصرف')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">حساب الصرف / الخزينة *</label>
            <div id="m5eExpAccWrap">${P5.ui.ddHtml('m5e_exp_acc', initAccs, fundAccountId, 'لا يوجد حساب مطابق')}</div>
          </div>
          <div class="m5a-field">
            <label class="m5a-label">تصنيف المصروف *</label>
            ${P5.ui.ddHtml('m5e_exp_cat', EXPENSE_CATEGORIES, category, 'التصنيف')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">المبلغ *</label>
            <input type="number" min="0" step="any" class="m5a-input m5e-mono" id="m5eExpAmt" placeholder="0" />
          </div>
          <div class="m5a-field">
            <label class="m5a-label">الجهة المستفيدة</label>
            <input type="text" class="m5a-input" id="m5eExpPayee" placeholder="مثال: محطة الأمل للوقود" />
          </div>
          <div class="m5a-field">
            <label class="m5a-label">تاريخ الترحيل</label>
            <input type="date" class="m5a-input m5e-mono" id="m5eExpDate" value="${esc(todayIso())}" />
          </div>
          <div class="m5a-field">
            <label class="m5a-label">المرجع الخارجي / رقم الفاتورة</label>
            <input type="text" class="m5a-input m5e-mono" id="m5eExpRef" placeholder="INV-..." />
          </div>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">البيان والتفاصيل *</label>
          <textarea class="m5a-textarea" id="m5eExpDesc" placeholder="وصف واضح للمصروف التشغيلي..."></textarea>
        </div>
        <div id="m5eExpBalHint"></div>
        <div class="m5e-inline-err" id="m5eExpErr"></div>
      `,
      footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إلغاء</button><button type="button" class="m5a-btn m5a-btn-primary" id="m5eExpSubmit">إرسال للاعتماد (SoD)</button>`,
      onMount(el, close) {
        function updateHint() {
          const hint = el.querySelector('#m5eExpBalHint');
          if (!hint) return;
          if (!fundAccountId) {
            hint.innerHTML = `<div class="m5a-banner m5a-banner-warn">لا يوجد حساب خزينة نشط يطابق (${esc(unitId)} · ${esc(curr)} · ${esc(channel)}).</div>`;
            return;
          }
          const avail = P5.accounts.getAvailableBalance(fundAccountId);
          hint.innerHTML = `<div class="m5a-banner m5a-banner-ok">الرصيد المتاح للصرف حالياً: <strong class="m5a-ltr">${esc(moneyFmt(avail, curr))}</strong></div>`;
        }
        function rebuildAccs() {
          const opts = accOptions();
          fundAccountId = opts[0] ? opts[0].value : '';
          const wrap = el.querySelector('#m5eExpAccWrap');
          if (wrap) {
            wrap.innerHTML = P5.ui.ddHtml('m5e_exp_acc', opts, fundAccountId, 'لا يوجد حساب مطابق');
            P5.ui.bindDropdowns(wrap, (id, val) => {
              if (id === 'm5e_exp_acc') { fundAccountId = val; updateHint(); }
            });
          }
          updateHint();
        }
        P5.ui.bindDropdowns(el, (id, val) => {
          if (id === 'm5e_exp_branch') { unitId = val; rebuildAccs(); }
          else if (id === 'm5e_exp_curr') { curr = val; rebuildAccs(); }
          else if (id === 'm5e_exp_chan') { channel = val; rebuildAccs(); }
          else if (id === 'm5e_exp_cat') { category = val; }
          else if (id === 'm5e_exp_acc') { fundAccountId = val; updateHint(); }
        });
        updateHint();

        el.querySelector('#m5eExpSubmit').addEventListener('click', () => {
          const errEl = el.querySelector('#m5eExpErr');
          const amt = Number(el.querySelector('#m5eExpAmt').value);
          const desc = (el.querySelector('#m5eExpDesc').value || '').trim();
          const payee = (el.querySelector('#m5eExpPayee').value || '').trim();
          const extRef = (el.querySelector('#m5eExpRef').value || '').trim();
          const postDate = el.querySelector('#m5eExpDate').value || todayIso();

          if (!fundAccountId) {
            errEl.textContent = 'يرجى اختيار حساب صرف نشط.';
            errEl.classList.add('m5e-show');
            return;
          }
          if (!P5.money.isValidPositive(amt)) {
            errEl.textContent = 'يرجى إدخال مبلغ صحيح أكبر من صفر.';
            errEl.classList.add('m5e-show');
            return;
          }
          if (!desc) {
            errEl.textContent = 'يرجى كتابة بيان المصروف.';
            errEl.classList.add('m5e-show');
            return;
          }

          // Period lock check
          const lockCheck = P5.periodLock.assertOpen([fundAccountId], postDate);
          if (!lockCheck.ok) {
            errEl.textContent = `⛔ ${lockCheck.code}: ${lockCheck.error}`;
            errEl.classList.add('m5e-show');
            return;
          }
          // V46.3 same-currency balance guard
          const balCheck = P5.accounts.assertSufficientBalance(fundAccountId, curr, amt);
          if (!balCheck.ok) {
            errEl.textContent = `⛔ ${balCheck.code}: ${balCheck.error}`;
            errEl.classList.add('m5e-show');
            return;
          }

          const actor = P5.util.currentActor();
          const opId = uid('OP-EXP');
          const ops = getOps().slice();
          ops.unshift({
            id: opId,
            unit_id: unitId,
            op_kind: 'DIRECT_EXPENSE',
            state: 'AWAITING_APPROVAL',
            channel,
            channel_account_id: fundAccountId,
            fund_account_id: fundAccountId,
            settlement_amount: amt,
            settlement_currency: curr,
            expense_category: category,
            effect_bucket: 'EXPENSE',
            payee_name: payee || 'مصروف تشغيلي',
            external_reference: extRef,
            description: desc,
            posting_date: postDate,
            requested_by_user_id: actor.userId,
            created_actor: actor.userId,
            created_at: nowIso(),
            posted_at: null,
            row_version: 1
          });
          saveOps(ops);
          P5.util.logAudit('finance.expense.requested', 'financial_operation', opId, { amount: amt, curr, unitId, category });
          P5.util.pushNotification('طلب مصروف مباشر جديد', `${moneyFmt(amt, curr)} — ${desc} (بانتظار مراجع مستقل)`, 'warn', SCREEN_ID);
          close();
          state.activeTab = 'sod';
          P5.ui.toast(`✅ تم تسجيل طلب المصروف ${opId} وإرساله لطابور الاعتماد (SoD).`, 'success');
          rerender();
        });
      }
    });
  }

  function openNewAdvanceModal() {
    const branches = P5.util.getBranches().map(b => ({ value: b.id, label: b.name || b.label || b.id }));
    const staffOpts = getStaffCandidates();
    const effB = effectiveBranch();
    let unitId = (effB !== 'ALL' && branches.some(b => b.value === effB)) ? effB : (branches[0] ? branches[0].value : 'BR-SAN');
    let curr = 'YER';
    let channel = 'CASH';
    let custodianId = staffOpts[0] ? staffOpts[0].value : 'USR-OPS-01';
    let fundAccountId = '';

    const defaultDue = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

    function accOptions() {
      return getTreasuryAccounts(unitId, curr, channel).map(a => ({
        value: a.id,
        label: a.account_name,
        meta: `متاح: ${moneyFmt(P5.accounts.getAvailableBalance(a.id), curr)}`
      }));
    }

    const initAccs = accOptions();
    fundAccountId = initAccs[0] ? initAccs[0].value : '';

    P5.ui.openModal({
      title: 'طلب سلفة / عهدة موظف جديدة (STAFF_ADVANCE · 1320)',
      size: 'md',
      bodyHtml: `
        <div class="m5a-banner m5a-banner-info">
          <div>عند التنفيذ يُرحّل القيد: <strong>DR STAFF_ADVANCE (1320) / CR الخزينة</strong> ويُدرج سجل العهدة <span class="m5e-mono">ADV-*</span> في جدول العهد المفتوحة. إذا كانت القناة غير نقدية يُفحص المستفيد الموثّق تلقائياً.</div>
        </div>
        <div class="m5a-grid-2">
          <div class="m5a-field">
            <label class="m5a-label">الفرع *</label>
            ${P5.ui.ddHtml('m5e_adv_branch', branches, unitId, 'اختر الفرع')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">أمين العهدة (الموظف) *</label>
            ${P5.ui.ddHtml('m5e_adv_staff', staffOpts, custodianId, 'اختر الموظف')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">العملة *</label>
            ${P5.ui.ddHtml('m5e_adv_curr', getCurrencyFilterOptions(false), curr, 'العملة')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">قناة الصرف *</label>
            ${P5.ui.ddHtml('m5e_adv_chan', CHANNELS, channel, 'قناة الصرف')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">حساب الصرف / الخزينة *</label>
            <div id="m5eAdvAccWrap">${P5.ui.ddHtml('m5e_adv_acc', initAccs, fundAccountId, 'لا يوجد حساب مطابق')}</div>
          </div>
          <div class="m5a-field">
            <label class="m5a-label">مبلغ العهدة *</label>
            <input type="number" min="0" step="any" class="m5a-input m5e-mono" id="m5eAdvAmt" placeholder="0" />
          </div>
          <div class="m5a-field">
            <label class="m5a-label">تاريخ الاستحقاق للتسوية *</label>
            <input type="date" class="m5a-input m5e-mono" id="m5eAdvDue" value="${esc(defaultDue)}" />
          </div>
          <div class="m5a-field">
            <label class="m5a-label">تاريخ الصرف</label>
            <input type="date" class="m5a-input m5e-mono" id="m5eAdvDate" value="${esc(todayIso())}" />
          </div>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">الغرض من العهدة *</label>
          <textarea class="m5a-textarea" id="m5eAdvPurpose" placeholder="مثال: مشتريات ضيافة ومستلزمات تجهيز قاعة..."></textarea>
        </div>
        <div id="m5eAdvBenHint"></div>
        <div id="m5eAdvBalHint"></div>
        <div class="m5e-inline-err" id="m5eAdvErr"></div>
      `,
      footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إلغاء</button><button type="button" class="m5a-btn m5a-btn-primary" id="m5eAdvSubmit">إرسال طلب العهدة للاعتماد</button>`,
      onMount(el, close) {
        let verifiedBen = null;

        function updateBenHint() {
          const benEl = el.querySelector('#m5eAdvBenHint');
          if (!benEl) return;
          if (channel === 'CASH') {
            verifiedBen = null;
            benEl.innerHTML = `<div class="m5a-banner m5a-banner-ok">صرف نقدي مباشر (CASH): لا يُشترط حساب مستفيد بنكي موثّق.</div>`;
            return;
          }
          const check = P5.handoff.getVerifiedBeneficiary('STAFF', custodianId, curr);
          verifiedBen = check.active || null;
          if (verifiedBen) {
            benEl.innerHTML = `<div class="m5a-banner m5a-banner-ok">✅ مستفيد موثّق نشط: <strong>${esc(verifiedBen.bank_name || verifiedBen.channel || '')}</strong> (<span class="m5e-mono">${esc(verifiedBen.account_mask || verifiedBen.id)}</span>)</div>`;
          } else {
            benEl.innerHTML = `<div class="m5a-banner m5a-banner-warn">⚠️ تنبيه مستفيد: لا يوجد حساب مستفيد موثّق ونشط للموظف بعملة ${esc(curr)} للقناة ${esc(channel)}. يجب توثيق المستفيد في شاشة المستفيدين أو استخدام الصرف النقدي (CASH).</div>`;
          }
        }

        function updateBalHint() {
          const hint = el.querySelector('#m5eAdvBalHint');
          if (!hint) return;
          if (!fundAccountId) {
            hint.innerHTML = `<div class="m5a-banner m5a-banner-warn">لا يوجد حساب خزينة نشط يطابق (${esc(unitId)} · ${esc(curr)} · ${esc(channel)}).</div>`;
            return;
          }
          const avail = P5.accounts.getAvailableBalance(fundAccountId);
          hint.innerHTML = `<div class="m5a-banner m5a-banner-info">الرصيد المتاح في الحساب: <strong class="m5a-ltr">${esc(moneyFmt(avail, curr))}</strong></div>`;
        }

        function rebuildAccs() {
          const opts = accOptions();
          fundAccountId = opts[0] ? opts[0].value : '';
          const wrap = el.querySelector('#m5eAdvAccWrap');
          if (wrap) {
            wrap.innerHTML = P5.ui.ddHtml('m5e_adv_acc', opts, fundAccountId, 'لا يوجد حساب مطابق');
            P5.ui.bindDropdowns(wrap, (id, val) => {
              if (id === 'm5e_adv_acc') { fundAccountId = val; updateBalHint(); }
            });
          }
          updateBalHint();
          updateBenHint();
        }

        P5.ui.bindDropdowns(el, (id, val) => {
          if (id === 'm5e_adv_branch') { unitId = val; rebuildAccs(); }
          else if (id === 'm5e_adv_curr') { curr = val; rebuildAccs(); }
          else if (id === 'm5e_adv_chan') { channel = val; rebuildAccs(); }
          else if (id === 'm5e_adv_staff') { custodianId = val; updateBenHint(); }
          else if (id === 'm5e_adv_acc') { fundAccountId = val; updateBalHint(); }
        });
        updateBalHint();
        updateBenHint();

        el.querySelector('#m5eAdvSubmit').addEventListener('click', () => {
          const errEl = el.querySelector('#m5eAdvErr');
          const amt = Number(el.querySelector('#m5eAdvAmt').value);
          const purpose = (el.querySelector('#m5eAdvPurpose').value || '').trim();
          const dueDate = el.querySelector('#m5eAdvDue').value || defaultDue;
          const postDate = el.querySelector('#m5eAdvDate').value || todayIso();

          if (!fundAccountId) {
            errEl.textContent = 'يرجى اختيار حساب الصرف.';
            errEl.classList.add('m5e-show');
            return;
          }
          if (!P5.money.isValidPositive(amt)) {
            errEl.textContent = 'يرجى إدخال مبلغ عهدة صحيح أكبر من صفر.';
            errEl.classList.add('m5e-show');
            return;
          }
          if (!purpose) {
            errEl.textContent = 'يرجى إدخال الغرض من العهدة.';
            errEl.classList.add('m5e-show');
            return;
          }
          // Beneficiary guard for non-cash channels
          if (channel !== 'CASH' && !verifiedBen) {
            errEl.textContent = `⛔ 422: الصرف عبر (${channel}) يتطلب حساب مستفيد موثّق ونشط للموظف بعملة ${curr}.`;
            errEl.classList.add('m5e-show');
            return;
          }
          const lockCheck = P5.periodLock.assertOpen([fundAccountId], postDate);
          if (!lockCheck.ok) {
            errEl.textContent = `⛔ ${lockCheck.code}: ${lockCheck.error}`;
            errEl.classList.add('m5e-show');
            return;
          }
          const balCheck = P5.accounts.assertSufficientBalance(fundAccountId, curr, amt);
          if (!balCheck.ok) {
            errEl.textContent = `⛔ ${balCheck.code}: ${balCheck.error}`;
            errEl.classList.add('m5e-show');
            return;
          }

          const actor = P5.util.currentActor();
          const custObj = staffOpts.find(s => s.value === custodianId);
          const opId = uid('OP-ADV');
          const advId = nextAdvanceId();
          const ops = getOps().slice();
          ops.unshift({
            id: opId,
            advance_id: advId,
            unit_id: unitId,
            op_kind: 'STAFF_ADVANCE',
            state: 'AWAITING_APPROVAL',
            channel,
            channel_account_id: fundAccountId,
            fund_account_id: fundAccountId,
            custodian_user_id: custodianId,
            custodian_name: custObj ? custObj.label : P5.util.getUserName(custodianId),
            beneficiary_id: verifiedBen ? verifiedBen.id : null,
            beneficiary_mask: verifiedBen ? (verifiedBen.account_mask || verifiedBen.id) : (channel === 'CASH' ? 'نقدي مباشر' : null),
            settlement_amount: amt,
            settlement_currency: curr,
            effect_bucket: 'STAFF_ADVANCE',
            description: purpose,
            due_date: dueDate,
            posting_date: postDate,
            requested_by_user_id: actor.userId,
            created_actor: actor.userId,
            created_at: nowIso(),
            posted_at: null,
            row_version: 1
          });
          saveOps(ops);
          P5.util.logAudit('finance.advance.requested', 'staff_advance', advId, { opId, amount: amt, curr, custodianId, channel });
          P5.util.pushNotification('طلب عهدة موظف جديد', `${advId} · ${moneyFmt(amt, curr)} لـ ${custObj ? custObj.label : custodianId}`, 'warn', SCREEN_ID);
          close();
          state.activeTab = 'sod';
          P5.ui.toast(`✅ تم تسجيل طلب العهدة ${advId} وإرساله لطابور الاعتماد (SoD).`, 'success');
          rerender();
        });
      }
    });
  }

  // =========================================================================
  // 6. Interactive Advance Settlement Drawer (All 3 Math Cases)
  // =========================================================================
  function openSettlementDrawer(adv) {
    if (!adv || adv.state !== 'ACTIVE') return;
    const curr = adv.currency_code || 'YER';
    const A = Number(adv.remaining_amount != null ? adv.remaining_amount : adv.amount);
    const treasuryOpts = getTreasuryAccounts(adv.unit_id, curr, 'ALL').map(a => ({
      value: a.id,
      label: a.account_name,
      meta: `متاح: ${moneyFmt(P5.accounts.getAvailableBalance(a.id), curr)}`
    }));
    let cashAccId = (adv.fund_account_id && treasuryOpts.some(o => o.value === adv.fund_account_id))
      ? adv.fund_account_id
      : (treasuryOpts[0] ? treasuryOpts[0].value : '');

    P5.ui.openDrawer({
      title: `تسوية وإقفال العهدة ${adv.id} (${adv.voucher_no || ''})`,
      bodyHtml: `
        <div class="m5e-adv-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong>${esc(adv.custodian_name || P5.util.getUserName(adv.custodian_user_id))}</strong>
            ${stateBadge(adv.state)}
          </div>
          <div class="m5e-sub-text">${esc(adv.purpose || '—')}</div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12px;margin-top:4px;">
            <span><strong>قيمة العهدة (A):</strong> <span class="m5a-ltr">${esc(moneyFmt(A, curr))}</span></span>
            <span><strong>الفرع:</strong> ${esc(P5.util.getBranchName(adv.unit_id))}</span>
            <span><strong>الاستحقاق:</strong> <span class="m5e-mono">${esc(adv.due_date || '—')}</span></span>
          </div>
        </div>

        <div class="m5a-grid-2">
          <div class="m5a-field">
            <label class="m5a-label">المصروف الفعلي المؤيّد بالمستندات (E) *</label>
            <input type="number" min="0" step="any" class="m5a-input m5e-mono" id="m5eSetExp" value="${esc(A)}" />
          </div>
          <div class="m5a-field">
            <label class="m5a-label">تاريخ التسوية والترحيل *</label>
            <input type="date" class="m5a-input m5e-mono" id="m5eSetDate" value="${esc(todayIso())}" />
          </div>
        </div>

        <div class="m5a-field">
          <label class="m5a-label">حساب الصندوق/البنك للرد أو التعويض (في حالتي E &lt; A أو E &gt; A)</label>
          ${P5.ui.ddHtml('m5e_set_acc', treasuryOpts, cashAccId, 'اختر حساب الخزينة')}
        </div>

        <div class="m5a-field">
          <label class="m5a-label">بيان التسوية ومراجع الفواتير *</label>
          <textarea class="m5a-textarea" id="m5eSetDesc" placeholder="مثال: تسوية عهدة ${esc(adv.id)} بموجب فواتير الشراء المرفقة..."></textarea>
        </div>

        <div class="m5e-calc-box" id="m5eSetCalcBox"></div>
        <div class="m5e-inline-err" id="m5eSetErr"></div>
      `,
      footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إلغاء</button><button type="button" class="m5a-btn m5a-btn-success" id="m5eSetConfirm">اعتماد وترحيل التسوية (STV)</button>`,
      onMount(el, close) {
        const expInput = el.querySelector('#m5eSetExp');
        const dateInput = el.querySelector('#m5eSetDate');
        const calcBox = el.querySelector('#m5eSetCalcBox');
        const errEl = el.querySelector('#m5eSetErr');

        function compute() {
          const E = Number(expInput.value);
          if (!Number.isFinite(E) || E < 0) return null;
          const uA = P5.money.toUnits(A);
          const uE = P5.money.toUnits(E);
          let kind = 'EXACT';
          let R = 0;
          let T = 0;
          if (uE < uA) { kind = 'RETURN'; R = P5.money.fromUnits(uA - uE); }
          else if (uE > uA) { kind = 'TOPUP'; T = P5.money.fromUnits(uE - uA); }
          return { A, E, R, T, kind };
        }

        function updatePreview() {
          errEl.classList.remove('m5e-show');
          const c = compute();
          if (!c) {
            calcBox.innerHTML = `<div class="m5a-banner m5a-banner-err">أدخل قيمة مصروف فعلي (E) صحيحة (&gt;= 0).</div>`;
            return;
          }
          const cashAcc = cashAccId ? P5.accounts.get(cashAccId) : null;
          const cashLabel = cashAcc ? cashAcc.account_name : 'الصندوق / البنك';
          const cashCode = cashAcc ? cashAcc.account_code : '1010';
          const avail = cashAccId ? P5.accounts.getAvailableBalance(cashAccId) : 0;

          let caseBadge = `<span class="m5e-case-pill m5e-case-exact">مطابقة تامة (E = A)</span>`;
          let topupWarn = '';
          if (c.kind === 'RETURN') {
            caseBadge = `<span class="m5e-case-pill m5e-case-return">رد فائض نقدي (E &lt; A) · R = ${esc(moneyFmt(c.R, curr))}</span>`;
          } else if (c.kind === 'TOPUP') {
            caseBadge = `<span class="m5e-case-pill m5e-case-topup">تعويض زيادة مصروف (E &gt; A) · T = ${esc(moneyFmt(c.T, curr))}</span>`;
            if (P5.money.toUnits(c.T) > P5.money.toUnits(avail)) {
              topupWarn = `<div class="m5a-banner m5a-banner-err">⛔ 409: رصيد الحساب (${esc(cashCode)}) غير كافٍ لصرف الفرق: المطلوب ${esc(moneyFmt(c.T, curr))} والمتاح ${esc(moneyFmt(avail, curr))}.</div>`;
            } else {
              topupWarn = `<div class="m5a-banner m5a-banner-ok">الرصيد المتاح (${esc(moneyFmt(avail, curr))}) يغطي تعويض الفرق (${esc(moneyFmt(c.T, curr))}).</div>`;
            }
          }

          const lines = [];
          if (P5.money.toUnits(c.E) > 0) {
            lines.push({ code: '5210', name: 'المصروفات التشغيلية المباشرة', dr: c.E, cr: 0, note: 'المصروف الفعلي (E)' });
          }
          if (P5.money.toUnits(c.R) > 0) {
            lines.push({ code: cashCode, name: cashLabel, dr: c.R, cr: 0, note: 'استرداد فائض العهدة (R)' });
          }
          lines.push({ code: '1320', name: 'عُهد وسلف الموظفين (STAFF_ADVANCE)', dr: 0, cr: c.A, note: `إقفال ${adv.id}` });
          if (P5.money.toUnits(c.T) > 0) {
            lines.push({ code: cashCode, name: cashLabel, dr: 0, cr: c.T, note: 'صرف فرق الزيادة (T)' });
          }

          const sumDr = lines.reduce((s, l) => P5.money.add(s, l.dr), 0);
          const sumCr = lines.reduce((s, l) => P5.money.add(s, l.cr), 0);

          calcBox.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong>معادلة التسوية ومعاينة القيد المزدوج</strong>
              ${caseBadge}
            </div>
            <div class="m5e-calc-grid">
              <div class="m5e-calc-item"><div class="m5e-calc-lbl">العهدة (A)</div><div class="m5e-calc-val m5a-ltr">${esc(moneyFmt(c.A, curr))}</div></div>
              <div class="m5e-calc-item"><div class="m5e-calc-lbl">المصروف (E)</div><div class="m5e-calc-val m5a-ltr">${esc(moneyFmt(c.E, curr))}</div></div>
              <div class="m5e-calc-item"><div class="m5e-calc-lbl">المردود (R)</div><div class="m5e-calc-val m5a-ltr" style="color:#1d4ed8;">${esc(moneyFmt(c.R, curr))}</div></div>
              <div class="m5e-calc-item"><div class="m5e-calc-lbl">التعويض (T)</div><div class="m5e-calc-val m5a-ltr" style="color:#b45309;">${esc(moneyFmt(c.T, curr))}</div></div>
            </div>
            ${topupWarn}
            <div class="m5e-jrn-preview">
              <table>
                <thead><tr><th>الحساب</th><th>مدين (DR)</th><th>دائن (CR)</th><th>الوصف</th></tr></thead>
                <tbody>
                  ${lines.map(l => `
                    <tr>
                      <td><span class="m5e-mono">${esc(l.code)}</span> · ${esc(l.name)}</td>
                      <td class="${l.dr ? 'm5e-jrn-dr' : ''}"><span class="m5a-ltr">${l.dr ? esc(moneyFmt(l.dr, curr)) : '—'}</span></td>
                      <td class="${l.cr ? 'm5e-jrn-cr' : ''}"><span class="m5a-ltr">${l.cr ? esc(moneyFmt(l.cr, curr)) : '—'}</span></td>
                      <td>${esc(l.note)}</td>
                    </tr>
                  `).join('')}
                  <tr style="background:#f8fafc;font-weight:800;">
                    <td>الإجمالي (ΣDR = ΣCR)</td>
                    <td class="m5e-jrn-dr"><span class="m5a-ltr">${esc(moneyFmt(sumDr, curr))}</span></td>
                    <td class="m5e-jrn-cr"><span class="m5a-ltr">${esc(moneyFmt(sumCr, curr))}</span></td>
                    <td>${P5.money.toUnits(sumDr) === P5.money.toUnits(sumCr) ? '✅ متوازن' : '⛔ غير متوازن'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          `;
        }

        expInput.addEventListener('input', updatePreview);
        P5.ui.bindDropdowns(el, (id, val) => {
          if (id === 'm5e_set_acc') { cashAccId = val; updatePreview(); }
        });
        updatePreview();

        el.querySelector('#m5eSetConfirm').addEventListener('click', () => {
          const c = compute();
          if (!c) {
            errEl.textContent = 'يرجى إدخال قيمة مصروف فعلي صحيحة.';
            errEl.classList.add('m5e-show');
            return;
          }
          const postDate = (dateInput.value || todayIso()) + 'T12:00:00Z';
          const desc = (el.querySelector('#m5eSetDesc').value || '').trim() || `تسوية عهدة ${adv.id} (${adv.custodian_name || ''})`;

          const sadvAcc = P5.accounts.ensureSystemAccount(adv.unit_id, 'STAFF_ADVANCE', curr);
          const opexAcc = P5.accounts.ensureSystemAccount(adv.unit_id, 'OPERATING_EXPENSE', curr);

          // Check cash account when needed
          if ((c.kind === 'RETURN' || c.kind === 'TOPUP') && !cashAccId) {
            errEl.textContent = 'يرجى اختيار حساب الصندوق/البنك لمعالجة فرق التسوية.';
            errEl.classList.add('m5e-show');
            return;
          }

          // Period lock check
          const lockAccounts = [sadvAcc.id, opexAcc.id];
          if (cashAccId && (c.kind === 'RETURN' || c.kind === 'TOPUP')) lockAccounts.push(cashAccId);
          const lockCheck = P5.periodLock.assertOpen(lockAccounts, postDate);
          if (!lockCheck.ok) {
            errEl.textContent = `⛔ ${lockCheck.code}: ${lockCheck.error}`;
            errEl.classList.add('m5e-show');
            return;
          }

          // V46.3 balance guard on top-up (T = E - A)
          if (c.kind === 'TOPUP') {
            const balCheck = P5.accounts.assertSufficientBalance(cashAccId, curr, c.T);
            if (!balCheck.ok) {
              errEl.textContent = `⛔ ${balCheck.code}: ${balCheck.error}`;
              errEl.classList.add('m5e-show');
              return;
            }
          }

          const lines = [];
          if (P5.money.toUnits(c.E) > 0) {
            lines.push({ account_id: opexAcc.id, direction: 'DEBIT', amount: c.E, description: `مصروف تسوية ${adv.id}` });
          }
          if (P5.money.toUnits(c.R) > 0) {
            lines.push({ account_id: cashAccId, direction: 'DEBIT', amount: c.R, description: `رد فائض عهدة ${adv.id}` });
          }
          lines.push({ account_id: sadvAcc.id, direction: 'CREDIT', amount: c.A, description: `إقفال عهدة ${adv.id}` });
          if (P5.money.toUnits(c.T) > 0) {
            lines.push({ account_id: cashAccId, direction: 'CREDIT', amount: c.T, description: `تعويض فرق زيادة مصروف ${adv.id}` });
          }

          const actor = P5.util.currentActor();
          const stvNo = P5.ops.nextDocNo('STV', adv.unit_id);
          const opId = uid('OP-STV');

          const jrnRes = P5.ledger.postJournal({
            operation_id: opId,
            op_kind: 'STAFF_SETTLEMENT',
            unit_id: adv.unit_id,
            currency_code: curr,
            posted_at: postDate,
            idempotency_key: `SET-${adv.id}-${Date.now()}`,
            description: `تسوية عهدة ${adv.id} (${stvNo}): ${desc}`,
            actor,
            lines
          });
          if (!jrnRes.ok) {
            errEl.textContent = `⛔ ${jrnRes.code || 409}: ${jrnRes.error}`;
            errEl.classList.add('m5e-show');
            return;
          }

          // Update staff_advances
          const advs = getAdvances().slice();
          const ai = advs.findIndex(x => x.id === adv.id);
          if (ai !== -1) {
            advs[ai] = Object.assign({}, advs[ai], {
              state: 'SETTLED',
              settlement_no: stvNo,
              settled_expense_amount: c.E,
              cash_return_amount: c.R,
              cash_topup_amount: c.T,
              remaining_amount: 0,
              settled_at: postDate
            });
            saveAdvances(advs);
          }

          // Record financial_operations row
          const ops = getOps().slice();
          ops.unshift({
            id: opId,
            advance_id: adv.id,
            unit_id: adv.unit_id,
            op_kind: 'STAFF_SETTLEMENT',
            state: 'POSTED',
            channel: c.kind === 'EXACT' ? 'INTERNAL' : (P5.accounts.get(cashAccId) ? P5.accounts.get(cashAccId).account_kind : 'CASH'),
            fund_account_id: cashAccId || adv.fund_account_id,
            custodian_name: adv.custodian_name,
            settlement_amount: Math.max(c.A, c.E),
            advance_amount: c.A,
            expense_amount: c.E,
            cash_return_amount: c.R,
            cash_topup_amount: c.T,
            settlement_case: c.kind,
            settlement_currency: curr,
            effect_bucket: 'STAFF_ADVANCE',
            voucher_no: stvNo,
            journal_id: jrnRes.journal_id,
            description: desc,
            posted_at: postDate,
            created_actor: actor.userId,
            executed_by_user_id: actor.userId,
            row_version: 1
          });
          saveOps(ops);

          recordDocument({
            unit_id: adv.unit_id,
            doc_kind: 'SETTLEMENT_VOUCHER',
            document_no: stvNo,
            currency_code: curr,
            total_amount: Math.max(c.A, c.E),
            operation_id: opId,
            advance_id: adv.id,
            party_snapshot: { name: adv.custodian_name || P5.util.getUserName(adv.custodian_user_id) }
          });

          P5.util.logAudit('finance.advance.settled', 'staff_advance', adv.id, { stvNo, case: c.kind, A: c.A, E: c.E, R: c.R, T: c.T, curr });
          close();
          state.activeTab = 'stv';
          P5.ui.toast(`✅ تم تسوية وإقفال العهدة ${adv.id} بسند رقم ${stvNo}.`, 'success');
          rerender();
        });
      }
    });
  }

  // =========================================================================
  // 7. Details Drawer
  // =========================================================================
  function openOpDetailDrawer(op) {
    if (!op) return;
    const jrn = getJournalByOp(op.id);
    const curr = op.settlement_currency || 'YER';
    const reversed = isReversedOp(op.id);
    P5.ui.openDrawer({
      title: `تفاصيل ${OP_KIND_LABELS[op.op_kind] || op.op_kind} · ${op.voucher_no || op.id}`,
      bodyHtml: `
        <div class="m5e-detail-grid">
          <div class="m5e-detail-cell"><div class="m5e-detail-k">رقم العملية</div><div class="m5e-detail-v m5e-mono">${esc(op.id)}</div></div>
          <div class="m5e-detail-cell"><div class="m5e-detail-k">رقم السند</div><div class="m5e-detail-v m5e-mono">${esc(op.voucher_no || '—')}</div></div>
          <div class="m5e-detail-cell"><div class="m5e-detail-k">الحالة</div><div class="m5e-detail-v">${stateBadge(op.state)} ${reversed ? P5.ui.badge('معكوس', 'err') : ''}</div></div>
          <div class="m5e-detail-cell"><div class="m5e-detail-k">المبلغ</div><div class="m5e-detail-v m5a-ltr">${esc(moneyFmt(op.settlement_amount != null ? op.settlement_amount : op.amount, curr))}</div></div>
          <div class="m5e-detail-cell"><div class="m5e-detail-k">الفرع</div><div class="m5e-detail-v">${esc(P5.util.getBranchName(op.unit_id))}</div></div>
          <div class="m5e-detail-cell"><div class="m5e-detail-k">تاريخ الترحيل</div><div class="m5e-detail-v m5e-mono">${esc(String(op.posted_at || op.created_at || '—').slice(0, 16).replace('T', ' '))}</div></div>
          <div class="m5e-detail-cell"><div class="m5e-detail-k">المُعدّ (Maker)</div><div class="m5e-detail-v">${esc(P5.util.getUserName(op.requested_by_user_id || op.created_actor))}</div></div>
          <div class="m5e-detail-cell"><div class="m5e-detail-k">المراجع (Reviewer)</div><div class="m5e-detail-v">${esc(P5.util.getUserName(op.decided_by_user_id))}</div></div>
          <div class="m5e-detail-cell"><div class="m5e-detail-k">المنفّذ (Executor)</div><div class="m5e-detail-v">${esc(P5.util.getUserName(op.executed_by_user_id))}</div></div>
        </div>
        <div class="m5a-banner m5a-banner-info"><div><strong>البيان:</strong> ${esc(op.description || '—')}</div></div>
        ${jrn ? `
          <div class="m5e-jrn-preview">
            <table>
              <thead><tr><th>الحساب</th><th>مدين</th><th>دائن</th></tr></thead>
              <tbody>
                ${jrn.lines.map(l => `
                  <tr>
                    <td><span class="m5e-mono">${esc(l.account_code)}</span> · ${esc(l.account_name)}</td>
                    <td class="${l.direction === 'DEBIT' ? 'm5e-jrn-dr' : ''}"><span class="m5a-ltr">${l.direction === 'DEBIT' ? esc(moneyFmt(l.amount, curr)) : '—'}</span></td>
                    <td class="${l.direction === 'CREDIT' ? 'm5e-jrn-cr' : ''}"><span class="m5a-ltr">${l.direction === 'CREDIT' ? esc(moneyFmt(l.amount, curr)) : '—'}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="m5a-banner m5a-banner-warn">لا يوجد قيد محاسبي مرحّل بعد لهذه العملية.</div>`}
      `,
      footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>`
    });
  }

  // =========================================================================
  // 8. Tab Renderers
  // =========================================================================
  function renderPvTable(rows) {
    if (!rows.length) {
      return `<div class="m5a-empty">لا توجد مصروفات مباشرة مطابقة لمعايير البحث الحالية.</div>`;
    }
    return `
      <div class="m5a-table-wrap">
        <table class="m5a-table">
          <thead>
            <tr>
              <th>رقم السند</th>
              <th>البيان والتصنيف</th>
              <th>الفرع</th>
              <th>حساب الصرف</th>
              <th>المبلغ</th>
              <th>الحالة</th>
              <th>سير SoD</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(op => {
              const curr = op.settlement_currency || 'YER';
              const acc = P5.accounts.get(op.fund_account_id);
              const rev = isReversedOp(op.id);
              return `
                <tr>
                  <td>
                    <div class="m5e-mono" style="font-weight:800;">${esc(op.voucher_no || op.id)}</div>
                    <div class="m5e-sub-text m5e-mono">${esc(String(op.posted_at || op.created_at || '').slice(0, 10))}</div>
                  </td>
                  <td>
                    <div style="font-weight:700;">${esc(op.description || '—')}</div>
                    <div class="m5e-sub-text">${esc(CATEGORY_MAP[op.expense_category] || op.expense_category || 'عام')} · ${esc(op.payee_name || '')}</div>
                  </td>
                  <td>${esc(P5.util.getBranchName(op.unit_id))}</td>
                  <td>
                    <div>${esc(CHANNEL_LABELS[op.channel] || op.channel)}</div>
                    <div class="m5e-sub-text m5e-mono">${esc(acc ? acc.account_code : (op.fund_account_id || '—'))}</div>
                  </td>
                  <td><strong class="m5a-ltr">${esc(moneyFmt(op.settlement_amount != null ? op.settlement_amount : op.amount, curr))}</strong></td>
                  <td>${stateBadge(op.state)} ${rev ? P5.ui.badge('معكوس', 'err') : ''}</td>
                  <td>
                    <div class="m5e-sod-steps">
                      <span class="m5e-sod-step m5e-done">إعداد</span>
                      <span class="m5e-sod-step ${op.decided_by_user_id ? 'm5e-done' : (op.state === 'AWAITING_APPROVAL' ? 'm5e-curr' : '')}">مراجعة</span>
                      <span class="m5e-sod-step ${op.state === 'POSTED' ? 'm5e-done' : (op.state === 'APPROVED' ? 'm5e-curr' : '')}">تنفيذ</span>
                    </div>
                  </td>
                  <td>
                    <button type="button" class="m5a-kebab-btn" data-m5e-kb="pv" data-id="${esc(op.id)}" title="خيارات">⋮</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderAdvancesTable(rows) {
    if (!rows.length) {
      return `<div class="m5a-empty">لا توجد سلف أو عهد نقدية مطابقة لمعايير البحث الحالية.</div>`;
    }
    return `
      <div class="m5a-table-wrap">
        <table class="m5a-table">
          <thead>
            <tr>
              <th>رقم العهدة / السند</th>
              <th>أمين العهدة والغرض</th>
              <th>الفرع</th>
              <th>المبلغ الأصلي</th>
              <th>المتبقي (1320)</th>
              <th>الاستحقاق</th>
              <th>الحالة</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(adv => {
              const overdue = isAdvanceOverdue(adv);
              return `
                <tr class="${overdue ? 'm5e-row-overdue' : ''}">
                  <td>
                    <div class="m5e-mono" style="font-weight:800;">${esc(adv.id)}</div>
                    <div class="m5e-sub-text m5e-mono">${esc(adv.voucher_no || '—')}</div>
                  </td>
                  <td>
                    <div style="font-weight:700;">${esc(adv.custodian_name || P5.util.getUserName(adv.custodian_user_id))}</div>
                    <div class="m5e-sub-text">${esc(adv.purpose || '—')}</div>
                  </td>
                  <td>${esc(P5.util.getBranchName(adv.unit_id))}</td>
                  <td><strong class="m5a-ltr">${esc(moneyFmt(adv.amount, adv.currency_code))}</strong></td>
                  <td>
                    <strong class="m5a-ltr" style="color:${adv.remaining_amount > 0 ? '#1d4ed8' : '#166534'};">
                      ${esc(moneyFmt(adv.remaining_amount, adv.currency_code))}
                    </strong>
                  </td>
                  <td>
                    <div class="m5e-mono">${esc(adv.due_date || '—')}</div>
                    ${overdue ? P5.ui.badge('متأخرة', 'err') : ''}
                  </td>
                  <td>${stateBadge(adv.state)}</td>
                  <td style="display:flex;gap:6px;align-items:center;">
                    ${adv.state === 'ACTIVE' ? `<button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-m5e-settle="${esc(adv.id)}">تسوية</button>` : ''}
                    <button type="button" class="m5a-kebab-btn" data-m5e-kb="av" data-id="${esc(adv.id)}" title="خيارات">⋮</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderSettlementsTable(rows) {
    if (!rows.length) {
      // Fallback: show settled advances from seed if no STV op exists yet
      const settledAdvs = getAdvances().filter(a => a.state === 'SETTLED');
      if (!settledAdvs.length) {
        return `<div class="m5a-empty">لا توجد تسويات عهد مسجّلة حتى الآن.</div>`;
      }
      return `
        <div class="m5a-table-wrap">
          <table class="m5a-table">
            <thead>
              <tr>
                <th>سند التسوية</th>
                <th>رقم العهدة وأمينها</th>
                <th>قيمة العهدة (A)</th>
                <th>المصروف الفعلي (E)</th>
                <th>رد الفائض (R)</th>
                <th>تعويض الزيادة (T)</th>
                <th>تاريخ التسوية</th>
                <th>إجراء</th>
              </tr>
            </thead>
            <tbody>
              ${settledAdvs.map(a => `
                <tr>
                  <td><span class="m5e-mono" style="font-weight:800;">${esc(a.settlement_no || 'STV')}</span></td>
                  <td>
                    <div style="font-weight:700;">${esc(a.id)} · ${esc(a.custodian_name)}</div>
                    <div class="m5e-sub-text">${esc(a.purpose || '')}</div>
                  </td>
                  <td><span class="m5a-ltr">${esc(moneyFmt(a.amount, a.currency_code))}</span></td>
                  <td><strong class="m5a-ltr">${esc(moneyFmt(a.settled_expense_amount, a.currency_code))}</strong></td>
                  <td><span class="m5a-ltr" style="color:#1d4ed8;">${esc(moneyFmt(a.cash_return_amount, a.currency_code))}</span></td>
                  <td><span class="m5a-ltr" style="color:#b45309;">${esc(moneyFmt(a.cash_topup_amount, a.currency_code))}</span></td>
                  <td class="m5e-mono">${esc(String(a.settled_at || '').slice(0, 10))}</td>
                  <td><button type="button" class="m5a-btn m5a-btn-sm" data-m5e-print-adv-stv="${esc(a.id)}">🖨️ سند STV</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
    return `
      <div class="m5a-table-wrap">
        <table class="m5a-table">
          <thead>
            <tr>
              <th>سند التسوية (STV)</th>
              <th>العهدة / البيان</th>
              <th>العهدة (A)</th>
              <th>المصروف (E)</th>
              <th>رد الفائض (R)</th>
              <th>التعويض (T)</th>
              <th>الحالة</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(op => {
              const curr = op.settlement_currency || 'YER';
              const rev = isReversedOp(op.id);
              return `
                <tr>
                  <td>
                    <div class="m5e-mono" style="font-weight:800;">${esc(op.voucher_no || op.id)}</div>
                    <div class="m5e-sub-text m5e-mono">${esc(String(op.posted_at || '').slice(0, 10))}</div>
                  </td>
                  <td>
                    <div style="font-weight:700;">${esc(op.advance_id || '')} ${op.custodian_name ? '· ' + esc(op.custodian_name) : ''}</div>
                    <div class="m5e-sub-text">${esc(op.description || '—')}</div>
                  </td>
                  <td><span class="m5a-ltr">${esc(moneyFmt(op.advance_amount || 0, curr))}</span></td>
                  <td><strong class="m5a-ltr">${esc(moneyFmt(op.expense_amount || 0, curr))}</strong></td>
                  <td><span class="m5a-ltr" style="color:#1d4ed8;">${esc(moneyFmt(op.cash_return_amount || 0, curr))}</span></td>
                  <td><span class="m5a-ltr" style="color:#b45309;">${esc(moneyFmt(op.cash_topup_amount || 0, curr))}</span></td>
                  <td>${stateBadge(op.state)} ${rev ? P5.ui.badge('معكوس', 'err') : ''}</td>
                  <td><button type="button" class="m5a-kebab-btn" data-m5e-kb="stv" data-id="${esc(op.id)}" title="خيارات">⋮</button></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderSodQueueTable(rows) {
    if (!rows.length) {
      return `<div class="m5a-empty">🎉 لا توجد طلبات مصروفات أو عهد معلّقة في طابور الاعتماد والتنفيذ (SoD).</div>`;
    }
    const actor = P5.util.currentActor();
    return `
      <div class="m5a-table-wrap">
        <table class="m5a-table">
          <thead>
            <tr>
              <th>العملية / النوع</th>
              <th>البيان والمستفيد</th>
              <th>الفرع وحساب الصرف</th>
              <th>المبلغ</th>
              <th>مُعدّ الطلب (Maker)</th>
              <th>المراجع (Reviewer)</th>
              <th>الحالة</th>
              <th>إجراء SoD</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(op => {
              const curr = op.settlement_currency || 'YER';
              const canReview = op.state === 'AWAITING_APPROVAL' && P5.sod.assertReviewer(op, actor).ok;
              const canExec = (op.state === 'APPROVED' || op.state === 'EXECUTION_PENDING') && P5.sod.assertExecutor(op, actor).ok;
              const acc = P5.accounts.get(op.fund_account_id);
              return `
                <tr>
                  <td>
                    <div class="m5e-mono" style="font-weight:800;">${esc(op.advance_id || op.id)}</div>
                    <div class="m5e-sub-text">${esc(OP_KIND_LABELS[op.op_kind] || op.op_kind)}</div>
                  </td>
                  <td>
                    <div style="font-weight:700;">${esc(op.description || '—')}</div>
                    <div class="m5e-sub-text">${esc(op.custodian_name || op.payee_name || '—')}</div>
                  </td>
                  <td>
                    <div>${esc(P5.util.getBranchName(op.unit_id))}</div>
                    <div class="m5e-sub-text m5e-mono">${esc(acc ? acc.account_code : op.fund_account_id)}</div>
                  </td>
                  <td><strong class="m5a-ltr">${esc(moneyFmt(op.settlement_amount != null ? op.settlement_amount : op.amount, curr))}</strong></td>
                  <td>${esc(P5.util.getUserName(op.requested_by_user_id || op.created_actor))}</td>
                  <td>${esc(P5.util.getUserName(op.decided_by_user_id))}</td>
                  <td>${stateBadge(op.state)}</td>
                  <td>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                      ${op.state === 'AWAITING_APPROVAL' ? `
                        <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-m5e-approve="${esc(op.id)}" ${canReview ? '' : 'title="يتطلب مراجعاً مستقلاً عن مقدم الطلب"'}>اعتماد</button>
                        <button type="button" class="m5a-btn m5a-btn-danger m5a-btn-sm" data-m5e-reject="${esc(op.id)}">رفض</button>
                      ` : `
                        <button type="button" class="m5a-btn m5a-btn-success m5a-btn-sm" data-m5e-exec="${esc(op.id)}" ${canExec ? '' : 'title="يتطلب منفذاً مستقلاً عن مقدم الطلب والمراجع"'}>تنفيذ وترحيل</button>
                      `}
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
  // 9. Main Screen Render
  // =========================================================================
  function render(container, ctx) {
    injectStyles();
    lastContainer = container;
    lastCtx = ctx || lastCtx;

    const actor = P5.util.currentActor();
    const data = getFilteredData();

    const pvByCurr = P5.currency.groupByCurrency(data.kpiPv, o => o.settlement_amount != null ? o.settlement_amount : o.amount, o => o.settlement_currency || 'YER');
    const advByCurr = P5.currency.groupByCurrency(data.kpiAdvOpen, a => a.remaining_amount != null ? a.remaining_amount : a.amount, a => a.currency_code || 'YER');
    const sodByCurr = P5.currency.groupByCurrency(data.kpiSod, o => o.settlement_amount != null ? o.settlement_amount : o.amount, o => o.settlement_currency || 'YER');
    const overByCurr = P5.currency.groupByCurrency(data.kpiOverdue, a => a.remaining_amount != null ? a.remaining_amount : a.amount, a => a.currency_code || 'YER');

    const tabs = [
      { id: 'pv', label: 'المصروفات المباشرة (PV)', count: data.counts.pv },
      { id: 'av', label: 'السلف والعهد النقدية (AV · 1320)', count: data.counts.av },
      { id: 'stv', label: 'التسويات (STV)', count: data.counts.stv },
      { id: 'sod', label: 'طابور الاعتماد والتنفيذ (SoD)', count: data.counts.sod }
    ];

    const stateOpts = [
      { value: 'ALL', label: 'كل الحالات' },
      { value: 'POSTED', label: 'مرحّل ومثبت' },
      { value: 'ACTIVE', label: 'عهدة مفتوحة' },
      { value: 'SETTLED', label: 'عهدة مسوّاة' },
      { value: 'AWAITING_APPROVAL', label: 'بانتظار الاعتماد' },
      { value: 'APPROVED', label: 'معتمد بانتظار التنفيذ' },
      { value: 'REJECTED', label: 'مرفوض' }
    ];

    let tabBody = '';
    if (state.activeTab === 'pv') tabBody = renderPvTable(data.pvRows);
    else if (state.activeTab === 'av') tabBody = renderAdvancesTable(data.advRows);
    else if (state.activeTab === 'stv') tabBody = renderSettlementsTable(data.stvRows);
    else tabBody = renderSodQueueTable(data.sodRows);

    container.innerHTML = `
      <div class="m5e-root">
        <div class="m5e-head">
          <div class="m5e-title-wrap">
            <h1 class="m5e-title">🧾 المصروفات والسلف والتسويات</h1>
            <p class="m5e-subtitle">إدارة المصروفات المباشرة (PV) وعُهد الموظفين (AV · 1320) والتسويات الثلاثية (STV) مع فصل المهام الثلاثي وحارس الرصيد.</p>
          </div>
          <div class="m5e-actions">
            <button type="button" class="m5a-btn m5a-btn-primary" id="m5eBtnNewPv">➕ مصروف مباشر (PV)</button>
            <button type="button" class="m5a-btn" id="m5eBtnNewAv">💼 سلفة / عهدة (AV)</button>
          </div>
        </div>

        <div class="m5e-actor-bar">
          <span class="m5e-actor-dot"></span>
          <span><strong>المستخدم النشط:</strong> ${esc(actor.name)} (${esc(actor.roleId)})</span>
          <span style="color:#94a3b8;">|</span>
          <span>الفرع المعروض: <strong>${esc(P5.util.getBranchName(effectiveBranch()))}</strong></span>
          <span style="color:#94a3b8;">|</span>
          <span style="color:#64748b;">لعرض سيناريو 3-Party SoD بدّل الدور من الشريط العلوي (مُعدّ ← مراجع ← منفّذ).</span>
        </div>

        <div class="m5a-kpis">
          <div class="m5a-kpi m5e-kpi-ok">
            <div class="m5a-kpi-head">
              <span class="m5a-kpi-label">المصروفات المباشرة المرحّلة</span>
              <span class="m5e-kpi-icon">📉</span>
            </div>
            ${P5.currency.renderChips(pvByCurr, '0')}
            <div class="m5a-kpi-sub">${data.kpiPv.length} سند صرف مرحّل (معزولة بالعملة)</div>
          </div>
          <div class="m5a-kpi m5e-kpi-info">
            <div class="m5a-kpi-head">
              <span class="m5a-kpi-label">السلف والعهد المفتوحة (1320)</span>
              <span class="m5e-kpi-icon">💼</span>
            </div>
            ${P5.currency.renderChips(advByCurr, '0')}
            <div class="m5a-kpi-sub">${data.kpiAdvOpen.length} عهدة نشطة قيد التسوية</div>
          </div>
          <div class="m5a-kpi m5e-kpi-warn">
            <div class="m5a-kpi-head">
              <span class="m5a-kpi-label">بانتظار الاعتماد والتنفيذ (SoD)</span>
              <span class="m5e-kpi-icon">⏳</span>
            </div>
            ${P5.currency.renderChips(sodByCurr, '0')}
            <div class="m5a-kpi-sub">${data.kpiSod.length} طلب معلّق في الطابور</div>
          </div>
          <div class="m5a-kpi ${data.kpiOverdue.length ? 'm5e-kpi-err' : ''}">
            <div class="m5a-kpi-head">
              <span class="m5a-kpi-label">العهد المتأخرة عن الاستحقاق</span>
              <span class="m5e-kpi-icon">🚨</span>
            </div>
            ${P5.currency.renderChips(overByCurr, 'لا توجد عهد متأخرة')}
            <div class="m5a-kpi-sub">${data.kpiOverdue.length} عهدة تجاوزت تاريخ التسوية</div>
          </div>
        </div>

        <div class="m5a-tabs" role="tablist">
          ${tabs.map(t => `
            <button type="button" class="m5a-tab ${state.activeTab === t.id ? 'm5a-tab-active' : ''}" data-m5e-tab="${t.id}" role="tab">
              <span>${esc(t.label)}</span>
              <span class="m5a-tab-count">${t.count}</span>
            </button>
          `).join('')}
        </div>

        <div class="m5a-toolbar">
          <input type="text" class="m5a-search" id="m5eSearch" value="${esc(state.search)}" placeholder="ابحث برقم السند أو العهدة أو الموظف أو البيان..." />
          ${P5.ui.ddHtml('m5e_f_branch', getBranchFilterOptions(), state.branchFilter, 'الفرع')}
          ${P5.ui.ddHtml('m5e_f_curr', getCurrencyFilterOptions(true), state.currencyFilter, 'العملة')}
          ${P5.ui.ddHtml('m5e_f_state', stateOpts, state.stateFilter, 'الحالة')}
          <button type="button" class="m5a-btn" id="m5eResetFilters">إعادة ضبط</button>
        </div>

        <div class="m5a-card">
          <div class="m5a-card-head">
            <h3 class="m5a-card-title">${esc((tabs.find(t => t.id === state.activeTab) || {}).label || '')}</h3>
            <span class="m5e-sub-text">معزول حسب العملة (YER / SAR / USD) · لا يُجمع بين عملات مختلفة أبداً</span>
          </div>
          ${tabBody}
        </div>
      </div>
    `;

    bindEvents(container);
  }

  function bindEvents(root) {
    const newPv = root.querySelector('#m5eBtnNewPv');
    if (newPv) newPv.addEventListener('click', openNewExpenseModal);

    const newAv = root.querySelector('#m5eBtnNewAv');
    if (newAv) newAv.addEventListener('click', openNewAdvanceModal);

    const searchEl = root.querySelector('#m5eSearch');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        state.search = searchEl.value || '';
        const caret = searchEl.selectionStart;
        rerender();
        const fresh = lastContainer && lastContainer.querySelector('#m5eSearch');
        if (fresh) {
          fresh.focus();
          try { fresh.setSelectionRange(caret, caret); } catch (_) {}
        }
      });
    }

    const resetBtn = root.querySelector('#m5eResetFilters');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state.search = '';
        state.currencyFilter = 'ALL';
        state.stateFilter = 'ALL';
        state.branchFilter = '';
        rerender();
      });
    }

    root.querySelectorAll('[data-m5e-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.getAttribute('data-m5e-tab');
        rerender();
      });
    });

    P5.ui.bindDropdowns(root, (id, val) => {
      if (id === 'm5e_f_branch') state.branchFilter = val;
      else if (id === 'm5e_f_curr') state.currencyFilter = val;
      else if (id === 'm5e_f_state') state.stateFilter = val;
      rerender();
    });

    root.querySelectorAll('[data-m5e-settle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const adv = getAdvances().find(a => a.id === btn.getAttribute('data-m5e-settle'));
        if (adv) openSettlementDrawer(adv);
      });
    });

    root.querySelectorAll('[data-m5e-print-adv-stv]').forEach(btn => {
      btn.addEventListener('click', () => {
        const adv = getAdvances().find(a => a.id === btn.getAttribute('data-m5e-print-adv-stv'));
        if (adv) openSettlementVoucher(null, adv);
      });
    });

    root.querySelectorAll('[data-m5e-approve]').forEach(btn => {
      btn.addEventListener('click', () => approveOperation(btn.getAttribute('data-m5e-approve')));
    });

    root.querySelectorAll('[data-m5e-reject]').forEach(btn => {
      btn.addEventListener('click', () => rejectOperation(btn.getAttribute('data-m5e-reject')));
    });

    root.querySelectorAll('[data-m5e-exec]').forEach(btn => {
      btn.addEventListener('click', () => executeOperation(btn.getAttribute('data-m5e-exec')));
    });

    root.querySelectorAll('[data-m5e-kb]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const kind = btn.getAttribute('data-m5e-kb');
        const id = btn.getAttribute('data-id');
        if (kind === 'pv') {
          const op = getOps().find(o => o.id === id);
          if (!op) return;
          const items = [
            { label: '👁️ عرض التفاصيل والقيد', onClick: () => openOpDetailDrawer(op) },
            { label: '🖨️ طباعة سند صرف A4 (PV)', onClick: () => openExpenseVoucher(op) }
          ];
          if (op.state === 'AWAITING_APPROVAL') {
            items.push({ label: '✅ اعتماد (مراجع مستقل)', onClick: () => approveOperation(op.id) });
            items.push({ label: '✕ رفض الطلب', danger: true, onClick: () => rejectOperation(op.id) });
          } else if (op.state === 'APPROVED' || op.state === 'EXECUTION_PENDING') {
            items.push({ label: '🚀 تنفيذ وترحيل (منفّذ مستقل)', onClick: () => executeOperation(op.id) });
          } else if (op.state === 'POSTED' && !isReversedOp(op.id)) {
            items.push({ label: '↩️ عكس القيد (REVERSAL)', danger: true, onClick: () => openReversalModal(op) });
          }
          P5.ui.openKebab(btn, items);
        } else if (kind === 'av') {
          const adv = getAdvances().find(a => a.id === id);
          if (!adv) return;
          const linkedOp = getOps().find(o => o.op_kind === 'STAFF_ADVANCE' && (o.advance_id === adv.id || o.id === adv.operation_id || (adv.voucher_no && o.voucher_no === adv.voucher_no)));
          const items = [
            { label: '🖨️ طباعة سند عهدة A4 (AV)', onClick: () => openAdvanceVoucher(adv) }
          ];
          if (adv.state === 'ACTIVE') {
            items.push({ label: '🧮 تسوية وإقفال العهدة (STV)', onClick: () => openSettlementDrawer(adv) });
          }
          if (adv.state === 'SETTLED') {
            items.push({ label: '🖨️ طباعة سند التسوية (STV)', onClick: () => openSettlementVoucher(null, adv) });
          }
          if (linkedOp && linkedOp.state === 'POSTED' && !isReversedOp(linkedOp.id) && adv.state === 'ACTIVE') {
            items.push({ label: '↩️ عكس العهدة (REVERSAL)', danger: true, onClick: () => openReversalModal(linkedOp) });
          }
          P5.ui.openKebab(btn, items);
        } else if (kind === 'stv') {
          const op = getOps().find(o => o.id === id);
          if (!op) return;
          const adv = getAdvances().find(a => a.id === op.advance_id) || findAdvanceForOp(op);
          const items = [
            { label: '👁️ عرض التفاصيل والقيد', onClick: () => openOpDetailDrawer(op) },
            { label: '🖨️ طباعة سند تسوية A4 (STV)', onClick: () => openSettlementVoucher(op, adv) }
          ];
          if (op.state === 'POSTED' && !isReversedOp(op.id)) {
            items.push({ label: '↩️ عكس التسوية (REVERSAL)', danger: true, onClick: () => openReversalModal(op) });
          }
          P5.ui.openKebab(btn, items);
        }
      });
    });
  }

  API.registerScreen(SCREEN_ID, render);
})(window);
