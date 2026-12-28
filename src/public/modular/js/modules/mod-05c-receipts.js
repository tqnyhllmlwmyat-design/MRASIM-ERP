(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  const P5 = global.MRASIM_P5;
  if (!API || !REG || !P5) return;

  const STYLE_ID = 'mrasim-mod-05c-style';
  const SCREEN_ID = 'receipts';
  const ALLOWED_KINDS = ['CUSTOMER_PAY', 'DEPOSIT_IN', 'APPLY_UNAPPLIED', 'CUSTOMER_REFUND', 'REVERSAL'];

  const KIND_META = {
    CUSTOMER_PAY:    { ar: 'سند قبض عميل', tone: 'ok' },
    DEPOSIT_IN:      { ar: 'تأمين تلفيات', tone: 'info' },
    APPLY_UNAPPLIED: { ar: 'تطبيق رصيد غير مطبق', tone: 'info' },
    CUSTOMER_REFUND: { ar: 'استرداد عميل', tone: 'warn' },
    REVERSAL:        { ar: 'قيد عكسي', tone: 'err' }
  };

  const BUCKET_META = {
    RECEIVABLE: { ar: 'ذمم عملاء (RECEIVABLE)', tone: 'ok' },
    UNAPPLIED:  { ar: 'غير مطبق (CUSTOMER_FUNDS_HELD)', tone: 'warn' },
    DEPOSIT:    { ar: 'تأمينات (DEPOSIT_LIABILITY)', tone: 'info' },
    REVERSAL:   { ar: 'عكس قيد (REVERSAL)', tone: 'err' }
  };

  const STATE_META = {
    DRAFT:                { ar: 'مسودة', tone: 'muted' },
    PENDING_VERIFICATION: { ar: 'بانتظار المطابقة', tone: 'warn' },
    REQUIRES_REVIEW:      { ar: 'تتطلب مراجعة', tone: 'warn' },
    AWAITING_APPROVAL:    { ar: 'بانتظار اعتماد المراجع', tone: 'warn' },
    APPROVED:             { ar: 'معتمد بانتظار التنفيذ', tone: 'info' },
    EXECUTION_PENDING:    { ar: 'قيد التنفيذ', tone: 'info' },
    POSTED:               { ar: 'مرحّل ومثبت', tone: 'ok' },
    REJECTED:             { ar: 'مرفوض', tone: 'err' },
    REVERSED:             { ar: 'معكوس', tone: 'err' }
  };

  const PURPOSE_META = {
    RENT:            'سداد إيجار / فاتورة (RECEIVABLE)',
    INSTALLMENT:     'دفعة فاتورة (RECEIVABLE)',
    ADVANCE:         'عربون / رصيد غير مطبق (UNAPPLIED)',
    BOOKING_ADVANCE: 'عربون حجز غير مطبق (UNAPPLIED)',
    DEPOSIT:         'تأمين تلفيات مسترد (DEPOSIT)',
    SECURITY:        'تأمين تلفيات مسترد (DEPOSIT)'
  };

  const uiState = {
    search: '',
    branch: '',
    currency: 'ALL',
    channel: 'ALL',
    state: 'ALL',
    bucket: 'ALL',
    quickTab: 'ALL'
  };

  // =========================================================================
  // 1. Scoped Styles (m5c- prefix only)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      .m5c-wrap { direction: rtl; display: flex; flex-direction: column; gap: 14px; }
      .m5c-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .m5c-title { margin: 0; font-size: 20px; font-weight: 800; color: var(--text, #0f172a); }
      .m5c-sub { margin: 4px 0 0; font-size: 12.5px; color: var(--text-muted, #64748b); }
      .m5c-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .m5c-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap: 10px; }
      .m5c-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 13px 15px; display: flex; flex-direction: column; gap: 7px; box-shadow: 0 1px 2px rgba(15,23,42,.04); transition: border-color .15s; }
      .m5c-kpi:hover { border-color: #cbd5e1; }
      .m5c-kpi-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .m5c-kpi-label { font-size: 12px; font-weight: 700; color: #475569; }
      .m5c-kpi-cnt { font-size: 11px; font-weight: 800; padding: 2px 7px; border-radius: 999px; background: #f1f5f9; color: #334155; }
      .m5c-kpi-foot { font-size: 11px; color: #64748b; }
      .m5c-kpi-pending { border-right: 4px solid #f59e0b; }
      .m5c-kpi-review { border-right: 4px solid #ea580c; }
      .m5c-kpi-recv { border-right: 4px solid #16a34a; }
      .m5c-kpi-unapp { border-right: 4px solid #2563eb; }
      .m5c-kpi-rej { border-right: 4px solid #dc2626; }
      .m5c-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 11px 13px; }
      .m5c-search { flex: 1 1 220px; min-width: 190px; border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 12px; font-size: 12.5px; font-family: inherit; background: #fff; color: #0f172a; box-sizing: border-box; }
      .m5c-search:focus { outline: none; border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,.12); }
      .m5c-toolbar .m5a-dd { min-width: 138px; flex: 0 1 auto; }
      .m5c-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
      .m5c-tab { border: 1px solid #e2e8f0; background: #fff; color: #475569; border-radius: 10px; padding: 6px 12px; font-size: 12px; font-weight: 700; cursor: pointer; font-family: inherit; display: inline-flex; align-items: center; gap: 6px; }
      .m5c-tab.m5c-active { background: #1e40af; color: #fff; border-color: #1e40af; }
      .m5c-tab-c { font-size: 10.5px; padding: 1px 6px; border-radius: 999px; background: rgba(15,23,42,.08); }
      .m5c-tab.m5c-active .m5c-tab-c { background: rgba(255,255,255,.24); color: #fff; }
      .m5c-ltr { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; display: inline-block; }
      .m5c-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
      .m5c-kv { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 9px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 11px 13px; font-size: 12px; }
      .m5c-kv-lbl { color: #64748b; font-size: 11px; font-weight: 700; margin-bottom: 2px; }
      .m5c-kv-val { color: #0f172a; font-weight: 700; word-break: break-word; }
      .m5c-muted { color: #64748b; font-size: 11.5px; }
      .m5c-cell-stack { display: flex; flex-direction: column; gap: 2px; }
      .m5c-overpay-box { background: #fef2f2; border: 1px solid #fecaca; border-radius: 12px; padding: 11px 13px; display: flex; flex-direction: column; gap: 8px; }
      .m5c-overpay-msg { font-size: 12.5px; color: #991b1b; font-weight: 700; line-height: 1.5; }
      .m5c-sod-strip { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .m5c-sod-step { border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 10px; padding: 8px 10px; font-size: 11.5px; }
      .m5c-sod-step.m5c-done { border-color: #bbf7d0; background: #f0fdf4; color: #166534; }
    `;
    document.head.appendChild(st);
  }

  // =========================================================================
  // 2. Data Helpers
  // =========================================================================
  function getAllOps() {
    const db = API.db.getAll();
    return Array.isArray(db.financial_operations) ? db.financial_operations : [];
  }

  function getReceiptOps() {
    return getAllOps()
      .filter(o => ALLOWED_KINDS.includes(o.op_kind))
      .sort((a, b) => String(b.posted_at || b.created_at || b.id || '').localeCompare(String(a.posted_at || a.created_at || a.id || '')));
  }

  function getInvoices() {
    const db = API.db.getAll();
    return (Array.isArray(db.documents) ? db.documents : []).filter(d => d.doc_kind === 'INVOICE');
  }

  function getInvoiceById(id) {
    if (!id) return null;
    return getInvoices().find(d => d.id === id) || null;
  }

  function getBookingById(id) {
    if (!id) return null;
    const db = API.db.getAll();
    const list = Array.isArray(db.bookings) ? db.bookings : [];
    return list.find(b => b.id === id) || null;
  }

  function getCustomerLabel(op) {
    const inv = getInvoiceById(op.invoice_id);
    if (inv && inv.party_snapshot && inv.party_snapshot.name) return inv.party_snapshot.name;
    if (op.customer_name) return op.customer_name;
    const bkg = getBookingById(op.booking_id);
    if (bkg) return bkg.customer_name || bkg.client_name || '';
    return '';
  }

  function opAmount(op) {
    return op && op.settlement_amount != null ? op.settlement_amount : (op && op.amount != null ? op.amount : 0);
  }

  function opCurrency(op) {
    return String((op && (op.settlement_currency || op.currency_code)) || 'YER').toUpperCase();
  }

  function isPendingVerification(op) {
    return op.state === 'PENDING_VERIFICATION' || op.state === 'SUBMITTED';
  }

  function isRequiresReview(op) {
    return op.state === 'REQUIRES_REVIEW' || op.state === 'AWAITING_APPROVAL' || op.state === 'APPROVED' || op.state === 'EXECUTION_PENDING';
  }

  function isRejectedOrReversed(op) {
    return op.state === 'REJECTED' || op.state === 'REVERSED' || op.op_kind === 'REVERSAL';
  }

  function saveOps(nextList) {
    API.db.set('financial_operations', nextList);
    P5.util.bus.emit('receipts:updated', { at: P5.util.nowIso() });
  }

  function updateOp(opId, patchFn) {
    const list = getAllOps().slice();
    const idx = list.findIndex(o => o.id === opId);
    if (idx === -1) return null;
    const next = patchFn(Object.assign({}, list[idx]));
    next.row_version = (Number(list[idx].row_version) || 1) + 1;
    list[idx] = next;
    saveOps(list);
    return next;
  }

  function insertDocument(doc) {
    const db = API.db.getAll();
    const docs = Array.isArray(db.documents) ? db.documents.slice() : [];
    docs.unshift(doc);
    API.db.set('documents', docs);
  }

  function findLedgerLinesForOp(op) {
    const db = API.db.getAll();
    const entries = Array.isArray(db.ledger_entries) ? db.ledger_entries : [];
    if (op.journal_id) {
      const byJrn = entries.filter(e => e.journal_id === op.journal_id);
      if (byJrn.length) return byJrn;
    }
    const byOp = entries.filter(e => e.operation_id === op.id || e.journal_id === op.id);
    if (byOp.length) return byOp;
    const amtU = P5.money.toUnits(opAmount(op));
    const curr = opCurrency(op);
    const postedDate = String(op.posted_at || '').slice(0, 10);
    const matched = entries.filter(e =>
      e.op_kind === op.op_kind &&
      e.currency_code === curr &&
      e.unit_id === op.unit_id &&
      (op.booking_id ? e.booking_id === op.booking_id : true) &&
      (postedDate ? String(e.posted_at || '').slice(0, 10) === postedDate : true) &&
      P5.money.toUnits(e.amount) === amtU
    );
    if (matched.length >= 2) {
      const firstJrn = matched[0].journal_id;
      return matched.filter(e => e.journal_id === firstJrn);
    }
    return [];
  }

  function getChannelAccountOptions(unitId, curr, channel) {
    const list = P5.accounts.list({
      unit_id: unitId && unitId !== 'ALL' ? unitId : undefined,
      currency_code: curr && curr !== 'ALL' ? curr : undefined,
      treasuryOnly: true,
      activeOnly: true
    }).filter(a => !channel || channel === 'ALL' || a.account_kind === channel);
    return list.map(a => ({
      value: a.id,
      label: `${a.account_name}`,
      meta: `${a.account_code} · ${a.currency_code}`
    }));
  }

  function checkUniqueExternalRef(channelAccountId, extRef, excludeOpId) {
    const norm = String(extRef || '').trim().toUpperCase();
    if (!norm) return { ok: true };
    const hit = getAllOps().find(o =>
      o.id !== excludeOpId &&
      o.state !== 'REJECTED' &&
      o.channel_account_id === channelAccountId &&
      String(o.external_reference || '').trim().toUpperCase() === norm
    );
    if (hit) {
      return {
        ok: false,
        code: 409,
        error: `المرجع الخارجي (${norm}) مسجّل مسبقاً لنفس حساب القناة في العملية (${hit.voucher_no || hit.id}).`
      };
    }
    return { ok: true };
  }

  function getSourceRefundableBalance(srcOp) {
    if (!srcOp || srcOp.state !== 'POSTED') return 0;
    return P5.ops.sourceRemaining(srcOp.id);
  }

  function getCreditAccountKindForBucket(bucket) {
    if (bucket === 'UNAPPLIED') return 'CUSTOMER_FUNDS_HELD';
    if (bucket === 'DEPOSIT') return 'DEPOSIT_LIABILITY';
    return 'RECEIVABLE';
  }

  function getDebitAccountKindForRefund(srcOp) {
    if (!srcOp) return 'CUSTOMER_FUNDS_HELD';
    if (srcOp.op_kind === 'DEPOSIT_IN' || srcOp.effect_bucket === 'DEPOSIT') return 'DEPOSIT_LIABILITY';
    if (srcOp.effect_bucket === 'UNAPPLIED') return 'CUSTOMER_FUNDS_HELD';
    return 'RECEIVABLE';
  }

  function purposeToBucket(purpose) {
    if (purpose === 'DEPOSIT' || purpose === 'SECURITY') return 'DEPOSIT';
    if (purpose === 'ADVANCE' || purpose === 'BOOKING_ADVANCE') return 'UNAPPLIED';
    return 'RECEIVABLE';
  }

  function getEffectiveBranchFromCtx(ctx) {
    return P5.util.resolveEffectiveBranch(ctx, uiState.branch);
  }

  function getFilteredRows(allRows, effectiveBranch) {
    const q = P5.util.normalizeArabic(uiState.search || '');
    return allRows.filter(op => {
      if (effectiveBranch && effectiveBranch !== 'ALL' && op.unit_id !== effectiveBranch) return false;
      if (uiState.currency !== 'ALL' && opCurrency(op) !== uiState.currency) return false;
      if (uiState.channel !== 'ALL' && op.channel !== uiState.channel) return false;
      if (uiState.bucket !== 'ALL' && (op.effect_bucket || '') !== uiState.bucket) return false;

      if (uiState.quickTab === 'PENDING' && !isPendingVerification(op)) return false;
      if (uiState.quickTab === 'REVIEW' && !isRequiresReview(op)) return false;
      if (uiState.quickTab === 'UNAPPLIED' && !(op.effect_bucket === 'UNAPPLIED' && op.state === 'POSTED')) return false;
      if (uiState.quickTab === 'REFUNDS' && op.op_kind !== 'CUSTOMER_REFUND') return false;
      if (uiState.quickTab === 'REVERSALS' && !(op.op_kind === 'REVERSAL' || op.state === 'REVERSED' || op.state === 'REJECTED')) return false;

      if (uiState.state !== 'ALL') {
        if (uiState.state === 'REQUIRES_REVIEW') {
          if (!isRequiresReview(op)) return false;
        } else if (uiState.state === 'PENDING_VERIFICATION') {
          if (!isPendingVerification(op)) return false;
        } else if (op.state !== uiState.state) {
          return false;
        }
      }

      if (q) {
        const inv = getInvoiceById(op.invoice_id);
        const acc = P5.accounts.get(op.channel_account_id || op.fund_account_id);
        const hay = P5.util.normalizeArabic([
          op.id, op.voucher_no, op.booking_id, op.invoice_id,
          inv && inv.document_no, getCustomerLabel(op),
          op.external_reference, op.proof_reference,
          acc && acc.account_name, acc && acc.account_code,
          op.notes, op.description
        ].filter(Boolean).join(' '));
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  // =========================================================================
  // 3. Print Official A4 Arabic Receipt (with Signature Blocks)
  // =========================================================================
  function printReceipt(op) {
    const esc = P5.util.esc;
    const acc = P5.accounts.get(op.channel_account_id || op.fund_account_id);
    const inv = getInvoiceById(op.invoice_id);
    const kMeta = KIND_META[op.op_kind] || { ar: op.op_kind };
    const bMeta = BUCKET_META[op.effect_bucket] || { ar: op.effect_bucket || '—' };
    const sMeta = STATE_META[op.state] || { ar: op.state };
    const curr = opCurrency(op);
    const amt = opAmount(op);
    const lines = findLedgerLinesForOp(op);

    const rows = lines.map(l => [
      `<div><strong>${esc(l.account_code)}</strong> · ${esc(l.account_name)}</div>`,
      l.direction === 'DEBIT' ? `<span class="m5c-ltr">${esc(P5.money.fmt(l.amount, curr))}</span>` : '—',
      l.direction === 'CREDIT' ? `<span class="m5c-ltr">${esc(P5.money.fmt(l.amount, curr))}</span>` : '—',
      esc(l.description || '—')
    ]);

    const titleMap = {
      CUSTOMER_PAY: 'سند قبض عميل رسمي',
      DEPOSIT_IN: 'سند قبض تأمين تلفيات مسترد',
      APPLY_UNAPPLIED: 'سند تسوية وتطبيق رصيد غير مطبق',
      CUSTOMER_REFUND: 'سند صرف واسترداد عميل',
      REVERSAL: 'سند قيد عكسي محاسبي'
    };

    const sigs = op.op_kind === 'CUSTOMER_REFUND'
      ? [
          `مُعدّ الطلب: ${P5.util.getUserName(op.requested_by_user_id || op.maker_user_id || op.created_actor)}`,
          `المراجع المستقل: ${P5.util.getUserName(op.decided_by_user_id || op.reviewer_user_id)}`,
          `المنفّذ / أمين الصندوق: ${P5.util.getUserName(op.executed_by_user_id)}`,
          'توقيع المستلم (العميل)'
        ]
      : [
          `المُسجّل (المحاسب): ${P5.util.getUserName(op.maker_user_id || op.created_actor)}`,
          `المراجع / المطابق المستقل: ${P5.util.getUserName(op.verified_by || op.decided_by_user_id || op.reviewer_user_id)}`,
          'أمين الصندوق / الختم',
          'توقيع العميل'
        ];

    const html = P5.print.renderVoucherHtml({
      title: titleMap[op.op_kind] || kMeta.ar,
      branch: P5.util.getBranchName(op.unit_id),
      docNo: op.voucher_no || op.id,
      date: String(op.posted_at || op.created_at || P5.util.todayIso()).slice(0, 10),
      currency: `${curr} (${P5.currency.LABELS[curr] || curr})`,
      meta: [
        { label: 'نوع العملية', value: kMeta.ar },
        { label: 'الحالة', value: sMeta.ar },
        { label: 'العميل', value: getCustomerLabel(op) || '—' },
        { label: 'مرجع الحجز / الفاتورة', value: [op.booking_id, inv ? inv.document_no : op.invoice_id].filter(Boolean).join(' / ') || '—' },
        { label: 'قناة الدفع والحساب', value: acc ? `${acc.account_name} (${acc.account_code})` : (op.channel || '—') },
        { label: 'المرجع الخارجي', value: op.external_reference || '—' },
        { label: 'تصنيف الأثر المحاسبي', value: bMeta.ar },
        { label: 'مرجع الإثبات / السند', value: op.proof_reference || '—' }
      ],
      summaryHtml: `
        <div style="margin:10px 0;padding:12px 14px;border:2px solid #0f172a;border-radius:8px;display:flex;justify-content:space-between;align-items:center;background:#f8fafc;">
          <strong style="font-size:14px;">المبلغ الإجمالي للسند:</strong>
          <strong class="m5c-ltr" style="font-size:18px;">${esc(P5.money.fmt(amt, curr))}</strong>
        </div>
      `,
      columns: ['الحساب المحاسبي', 'مدين (DR)', 'دائن (CR)', 'البيان'],
      rows,
      footerNote: op.notes || op.description || op.reason || 'سند مالي صادر إلكترونياً من نظام مراسيم المالي — يخضع للرقابة والمطابقة المستقلة.',
      signatures: sigs
    });

    P5.print.printHtml(html, `معاينة طباعة: ${op.voucher_no || op.id}`);
  }

  // =========================================================================
  // 4. Workflow Modals
  // =========================================================================
  function openCaptureModal(ctx, rerender) {
    const esc = P5.util.esc;
    const effBranch = getEffectiveBranchFromCtx(ctx);
    const branches = P5.util.getBranches();
    const defaultBranch = (effBranch && effBranch !== 'ALL') ? effBranch : (branches[0] ? branches[0].id : 'BR-SAN');

    const formState = {
      unit_id: defaultBranch,
      purpose: 'RENT',
      currency: 'YER',
      channel: 'BANK',
      invoice_id: '',
      booking_id: '',
      channel_account_id: '',
      amount: '',
      external_reference: '',
      proof_reference: '',
      posted_date: P5.util.todayIso(),
      notes: ''
    };

    const modal = P5.ui.openModal({
      title: 'تسجيل سند قبض جديد (بانتظار المطابقة المستقلة)',
      size: 'lg',
      bodyHtml: `<div id="m5cCapBody"></div>`,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5cCapSubmit">حفظ وإرسال للمطابقة</button>
      `,
      onMount(bd, close) {
        const body = bd.querySelector('#m5cCapBody');
        const submitBtn = bd.querySelector('#m5cCapSubmit');

        function pickDefaultAccount() {
          const opts = getChannelAccountOptions(formState.unit_id, formState.currency, formState.channel);
          if (!opts.some(o => o.value === formState.channel_account_id)) {
            formState.channel_account_id = opts[0] ? opts[0].value : '';
          }
          return opts;
        }

        function computeInvoiceInfo() {
          if (!formState.invoice_id) return null;
          const inv = getInvoiceById(formState.invoice_id);
          if (!inv) return null;
          const due = P5.ops.invoiceDue(inv.id);
          return { inv, due };
        }

        function paintForm(errObj) {
          const accOpts = pickDefaultAccount();
          const allInvoices = getInvoices().filter(d => d.state === 'ISSUED');
          const invOpts = [{ value: '', label: 'بدون ربط بفاتورة محددة' }].concat(
            allInvoices.map(d => {
              const info = P5.ops.invoiceDue(d.id);
              return {
                value: d.id,
                label: `${d.document_no} · ${(d.party_snapshot && d.party_snapshot.name) || d.booking_id || ''}`,
                meta: `متبقٍ: ${P5.money.fmt(info.due, d.currency_code)}`
              };
            })
          );
          const selectedInv = computeInvoiceInfo();
          const amtNum = P5.money.fromUnits(P5.money.toUnits(formState.amount));
          const isOverpay = formState.purpose === 'RENT' && selectedInv && P5.money.toUnits(formState.amount) > P5.money.toUnits(selectedInv.due.due) && P5.money.isValidPositive(formState.amount);
          const diffAmt = isOverpay ? P5.money.sub(amtNum, selectedInv.due.due) : 0;

          body.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:12px;">
              ${errObj ? `
                <div class="m5a-banner m5a-banner-err">
                  <span>⛔ [${esc(errObj.code)}] ${esc(errObj.error)}</span>
                </div>
              ` : ''}

              ${isOverpay ? `
                <div class="m5c-overpay-box" id="m5cOverpayGuard">
                  <div class="m5c-overpay-msg">
                    ⛔ خطأ 422 — منع تجاوز الإيجار (V46.3): لا يمكن تسجيل مبلغ
                    <span class="m5c-ltr">${esc(P5.money.fmt(amtNum, formState.currency))}</span>
                    تحت غرض <strong>RENT</strong> لأن المتبقي المستحق على الفاتورة
                    <span class="m5c-ltr">${esc(P5.money.fmt(selectedInv.due.due, selectedInv.inv.currency_code))}</span>
                    (فائض قدره <span class="m5c-ltr">${esc(P5.money.fmt(diffAmt, formState.currency))}</span>).
                  </div>
                  <div>
                    <button type="button" class="m5a-btn m5a-btn-sm m5a-btn-primary" id="m5cSwitchToAdvanceBtn">
                      ⇄ تحويل الغرض بنقرة واحدة إلى رصيد غير مطبق / عربون (ADVANCE / UNAPPLIED)
                    </button>
                  </div>
                </div>
              ` : ''}

              <div class="m5a-grid-2">
                <div class="m5a-field">
                  <label class="m5a-label">الفرع *</label>
                  ${P5.ui.ddHtml('cap_branch', branches.map(b => ({ value: b.id, label: b.name || b.label || b.id })), formState.unit_id, 'اختر الفرع')}
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">غرض السند *</label>
                  ${P5.ui.ddHtml('cap_purpose', [
                    { value: 'RENT', label: 'سداد إيجار / فاتورة (RENT)', meta: 'RECEIVABLE' },
                    { value: 'ADVANCE', label: 'عربون / رصيد غير مطبق (ADVANCE)', meta: 'UNAPPLIED' },
                    { value: 'DEPOSIT', label: 'تأمين تلفيات مسترد (DEPOSIT)', meta: 'DEPOSIT' }
                  ], formState.purpose, 'الغرض')}
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">الفاتورة المرتبطة ${formState.purpose === 'RENT' ? '*' : '(اختياري)'}</label>
                  ${P5.ui.ddHtml('cap_invoice', invOpts, formState.invoice_id, 'اختر فاتورة')}
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">رقم الحجز</label>
                  <input class="m5a-input" id="m5cCapBooking" value="${esc(formState.booking_id)}" placeholder="مثال: BKG-2026-301" />
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">العملة (مقفلة على الفاتورة وحساب القناة) *</label>
                  ${P5.ui.ddHtml('cap_currency', P5.currency.SUPPORTED.map(c => ({ value: c, label: `${c} — ${P5.currency.LABELS[c]}` })), formState.currency, 'العملة')}
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">قناة التحصيل *</label>
                  ${P5.ui.ddHtml('cap_channel', [
                    { value: 'BANK', label: 'حوالة / إيداع بنكي (BANK)' },
                    { value: 'CASH', label: 'نقدي / صندوق (CASH)' },
                    { value: 'WALLET', label: 'محفظة إلكترونية (WALLET)' }
                  ], formState.channel, 'القناة')}
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">حساب القناة المستلم *</label>
                  ${P5.ui.ddHtml('cap_account', accOpts.length ? accOpts : [{ value: '', label: 'لا يوجد حساب نشط بهذه العملة/القناة', disabled: true }], formState.channel_account_id, 'اختر الحساب')}
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">المبلغ (${esc(formState.currency)}) *</label>
                  <input type="number" step="any" min="0" class="m5a-input m5c-ltr" id="m5cCapAmount" value="${esc(formState.amount)}" placeholder="0.00" />
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">المرجع الخارجي (فريد لكل حساب قناة) *</label>
                  <input class="m5a-input m5c-ltr" id="m5cCapExtRef" value="${esc(formState.external_reference)}" placeholder="مثال: KRM-301-999" />
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">تاريخ العملية *</label>
                  <input type="date" class="m5a-input m5c-ltr" id="m5cCapDate" value="${esc(formState.posted_date)}" />
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">مرجع إثبات البنك / السند ${formState.channel === 'BANK' || formState.channel === 'WALLET' ? '(مطلوب عند المطابقة)' : '(اختياري)'}</label>
                  <input class="m5a-input" id="m5cCapProof" value="${esc(formState.proof_reference)}" placeholder="مثال: IMG-SLIP-2026-881" />
                </div>
              </div>

              ${selectedInv ? `
                <div class="m5c-kv">
                  <div><div class="m5c-kv-lbl">إجمالي الفاتورة</div><div class="m5c-kv-val m5c-ltr">${esc(P5.money.fmt(selectedInv.due.invoiced, selectedInv.inv.currency_code))}</div></div>
                  <div><div class="m5c-kv-lbl">المسدد الصافي</div><div class="m5c-kv-val m5c-ltr">${esc(P5.money.fmt(selectedInv.due.paid, selectedInv.inv.currency_code))}</div></div>
                  <div><div class="m5c-kv-lbl">المتبقي المستحق</div><div class="m5c-kv-val m5c-ltr" style="color:${selectedInv.due.due > 0 ? '#b45309' : '#15803d'};">${esc(P5.money.fmt(selectedInv.due.due, selectedInv.inv.currency_code))}</div></div>
                  <div><div class="m5c-kv-lbl">الأثر المحاسبي المتوقع</div><div class="m5c-kv-val">${esc(purposeToBucket(formState.purpose))}</div></div>
                </div>
              ` : `
                <div class="m5a-banner m5a-banner-info">
                  الأثر المحاسبي عند المطابقة المستقلة:
                  <strong>DR ${esc(formState.channel)}</strong> / <strong>CR ${esc(getCreditAccountKindForBucket(purposeToBucket(formState.purpose)))}</strong>
                </div>
              `}

              <div class="m5a-field">
                <label class="m5a-label">ملاحظات / بيان السند</label>
                <textarea class="m5a-textarea" id="m5cCapNotes" placeholder="تفاصيل إضافية للسند والمطابقة...">${esc(formState.notes)}</textarea>
              </div>
            </div>
          `;

          P5.ui.bindDropdowns(body, (id, val) => {
            if (id === 'cap_branch') { formState.unit_id = val; paintForm(); }
            else if (id === 'cap_purpose') { formState.purpose = val; paintForm(); }
            else if (id === 'cap_invoice') {
              formState.invoice_id = val;
              const inv = getInvoiceById(val);
              if (inv) {
                formState.currency = inv.currency_code;
                formState.unit_id = inv.unit_id || formState.unit_id;
                formState.booking_id = inv.booking_id || '';
              }
              paintForm();
            } else if (id === 'cap_currency') { formState.currency = val; paintForm(); }
            else if (id === 'cap_channel') { formState.channel = val; paintForm(); }
            else if (id === 'cap_account') { formState.channel_account_id = val; }
          });

          const swBtn = body.querySelector('#m5cSwitchToAdvanceBtn');
          if (swBtn) {
            swBtn.addEventListener('click', () => {
              formState.purpose = 'ADVANCE';
              P5.ui.toast('تم تحويل الغرض إلى رصيد غير مطبق (ADVANCE / UNAPPLIED).', 'info');
              paintForm();
            });
          }

          const bindInput = (sel, key, repaintOnBlur) => {
            const el = body.querySelector(sel);
            if (!el) return;
            el.addEventListener('input', () => { formState[key] = el.value; });
            if (repaintOnBlur) el.addEventListener('change', () => { formState[key] = el.value; paintForm(); });
          };
          bindInput('#m5cCapBooking', 'booking_id', false);
          bindInput('#m5cCapAmount', 'amount', true);
          bindInput('#m5cCapExtRef', 'external_reference', false);
          bindInput('#m5cCapDate', 'posted_date', false);
          bindInput('#m5cCapProof', 'proof_reference', false);
          bindInput('#m5cCapNotes', 'notes', false);
        }

        paintForm();

        if (submitBtn) {
          submitBtn.addEventListener('click', () => {
            const amtEl = body.querySelector('#m5cCapAmount');
            if (amtEl) formState.amount = amtEl.value;
            const extEl = body.querySelector('#m5cCapExtRef');
            if (extEl) formState.external_reference = extEl.value;
            const bkgEl = body.querySelector('#m5cCapBooking');
            if (bkgEl) formState.booking_id = bkgEl.value;
            const prfEl = body.querySelector('#m5cCapProof');
            if (prfEl) formState.proof_reference = prfEl.value;
            const dtEl = body.querySelector('#m5cCapDate');
            if (dtEl) formState.posted_date = dtEl.value;
            const ntEl = body.querySelector('#m5cCapNotes');
            if (ntEl) formState.notes = ntEl.value;

            if (!P5.money.isValidPositive(formState.amount)) {
              paintForm({ code: 422, error: 'يجب إدخال مبلغ موجب صحيح.' });
              return;
            }
            if (!formState.channel_account_id) {
              paintForm({ code: 422, error: 'يرجى اختيار حساب قناة نشط مطابق للفرع والعملة.' });
              return;
            }
            const acc = P5.accounts.get(formState.channel_account_id);
            if (!acc) {
              paintForm({ code: 422, error: 'حساب القناة غير موجود.' });
              return;
            }
            const accCurrChk = P5.currency.assertSame(formState.currency, acc.currency_code, `عملة السند (${formState.currency}) مقفلة ويجب أن تطابق عملة حساب القناة (${acc.currency_code}).`);
            if (!accCurrChk.ok) { paintForm(accCurrChk); return; }

            if (formState.purpose === 'RENT' && !formState.invoice_id) {
              paintForm({ code: 422, error: 'يجب ربط فاتورة صادرة عند اختيار غرض سداد إيجار (RENT).' });
              return;
            }

            if (formState.invoice_id) {
              const inv = getInvoiceById(formState.invoice_id);
              if (!inv) { paintForm({ code: 422, error: 'الفاتورة المختارة غير موجودة.' }); return; }
              const invCurrChk = P5.currency.assertSame(formState.currency, inv.currency_code, `عملة السند (${formState.currency}) مقفلة ويجب أن تطابق عملة الفاتورة (${inv.currency_code}).`);
              if (!invCurrChk.ok) { paintForm(invCurrChk); return; }

              if (formState.purpose === 'RENT') {
                const due = P5.ops.invoiceDue(inv.id).due;
                if (P5.money.toUnits(formState.amount) > P5.money.toUnits(due)) {
                  paintForm({
                    code: 422,
                    error: `رفض V46.3: المبلغ (${P5.money.fmt(formState.amount, formState.currency)}) يتجاوز المتبقي على الفاتورة (${P5.money.fmt(due, inv.currency_code)}). استخدم زر التحويل السريع إلى ADVANCE/UNAPPLIED.`
                  });
                  return;
                }
              }
            }

            if (!String(formState.external_reference || '').trim()) {
              paintForm({ code: 422, error: 'المرجع الخارجي إلزامي لمنع التكرار.' });
              return;
            }
            const uniq = checkUniqueExternalRef(formState.channel_account_id, formState.external_reference);
            if (!uniq.ok) { paintForm(uniq); return; }

            const actor = P5.util.currentActor();
            const isDeposit = formState.purpose === 'DEPOSIT';
            const opKind = isDeposit ? 'DEPOSIT_IN' : 'CUSTOMER_PAY';
            const bucket = purposeToBucket(formState.purpose);
            const newOp = {
              id: P5.util.uid(isDeposit ? 'OP-DEP' : 'OP-PAY'),
              unit_id: formState.unit_id,
              booking_id: formState.booking_id || null,
              invoice_id: isDeposit ? null : (formState.invoice_id || null),
              op_kind: opKind,
              state: 'PENDING_VERIFICATION',
              channel: formState.channel,
              channel_account_id: formState.channel_account_id,
              fund_account_id: formState.channel_account_id,
              settlement_amount: P5.money.fromUnits(P5.money.toUnits(formState.amount)),
              settlement_currency: formState.currency,
              payment_purpose: formState.purpose,
              effect_bucket: bucket,
              external_reference: String(formState.external_reference).trim(),
              proof_reference: String(formState.proof_reference || '').trim(),
              voucher_no: null,
              journal_id: null,
              posted_at: null,
              requested_date: formState.posted_date || P5.util.todayIso(),
              created_at: P5.util.nowIso(),
              created_actor: actor.userId,
              maker_user_id: actor.userId,
              notes: formState.notes || '',
              row_version: 1
            };

            const next = getAllOps().slice();
            next.unshift(newOp);
            saveOps(next);
            P5.util.logAudit('finance.receipt.captured', 'financial_operation', newOp.id, {
              op_kind: opKind, amount: newOp.settlement_amount, curr: newOp.settlement_currency, bucket
            });
            P5.util.pushNotification(
              'سند قبض جديد بانتظار المطابقة',
              `${newOp.id} · ${P5.money.fmt(newOp.settlement_amount, newOp.settlement_currency)} (${formState.channel})`,
              'warning',
              SCREEN_ID
            );
            P5.ui.toast('تم تسجيل السند وإرساله للمطابقة المستقلة.', 'success');
            close();
            rerender();
          });
        }
      }
    });
    return modal;
  }

  function openVerifyModal(op, rerender) {
    const esc = P5.util.esc;
    const acc = P5.accounts.get(op.channel_account_id || op.fund_account_id);
    const curr = opCurrency(op);
    const amt = opAmount(op);
    const actor = P5.util.currentActor();
    const sodPre = P5.sod.assertVerifyActor(op, actor);
    const needsProof = op.channel === 'BANK' || op.channel === 'WALLET';
    const creditKind = getCreditAccountKindForBucket(op.effect_bucket);

    P5.ui.openModal({
      title: `مطابقة واعتماد مستقل — ${op.id}`,
      size: 'md',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:12px;" id="m5cVerifyBody">
          ${!sodPre.ok ? `<div class="m5a-banner m5a-banner-err">⛔ [${sodPre.code}] ${esc(sodPre.error)}</div>` : ''}
          <div id="m5cVerifyErr"></div>
          <div class="m5c-kv">
            <div><div class="m5c-kv-lbl">نوع العملية</div><div class="m5c-kv-val">${esc((KIND_META[op.op_kind] || {}).ar || op.op_kind)}</div></div>
            <div><div class="m5c-kv-lbl">المبلغ والعملة</div><div class="m5c-kv-val m5c-ltr">${esc(P5.money.fmt(amt, curr))}</div></div>
            <div><div class="m5c-kv-lbl">مسجّل السند (Maker)</div><div class="m5c-kv-val">${esc(P5.util.getUserName(op.maker_user_id || op.created_actor))}</div></div>
            <div><div class="m5c-kv-lbl">المطابق الحالي (Verifier)</div><div class="m5c-kv-val">${esc(actor.name)} (${esc(actor.roleId)})</div></div>
            <div><div class="m5c-kv-lbl">حساب القناة</div><div class="m5c-kv-val">${esc(acc ? acc.account_name : op.channel_account_id)}</div></div>
            <div><div class="m5c-kv-lbl">المرجع الخارجي</div><div class="m5c-kv-val m5c-ltr">${esc(op.external_reference || '—')}</div></div>
          </div>
          <div class="m5a-banner m5a-banner-info">
            القيد المحاسبي الذي سيُرحّل:
            <strong>DR ${esc(acc ? acc.account_kind : op.channel)}</strong> / <strong>CR ${esc(creditKind)}</strong>
            بقيمة <span class="m5c-ltr">${esc(P5.money.fmt(amt, curr))}</span>
          </div>
          <div class="m5a-grid-2">
            <div class="m5a-field">
              <label class="m5a-label">مرجع إثبات البنك / كشف الحساب ${needsProof ? '* (إلزامي 422)' : '(اختياري)'}</label>
              <input class="m5a-input" id="m5cVerProof" value="${esc(op.proof_reference || '')}" placeholder="مثال: KRM-STMT-2026-881" />
            </div>
            <div class="m5a-field">
              <label class="m5a-label">تاريخ الترحيل (يخضع لقفل الفترة 409) *</label>
              <input type="date" class="m5a-input m5c-ltr" id="m5cVerDate" value="${esc(op.requested_date || P5.util.todayIso())}" />
            </div>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>
        <button type="button" class="m5a-btn m5a-btn-danger" id="m5cVerRejectBtn">رفض السند</button>
        <button type="button" class="m5a-btn m5a-btn-success" id="m5cVerApproveBtn">✓ مطابقة وترحيل القيد</button>
      `,
      onMount(bd, close) {
        const errBox = bd.querySelector('#m5cVerifyErr');
        const showErr = (code, msg) => {
          errBox.innerHTML = `<div class="m5a-banner m5a-banner-err">⛔ [${esc(code)}] ${esc(msg)}</div>`;
        };

        bd.querySelector('#m5cVerRejectBtn').addEventListener('click', () => {
          const chk = P5.sod.assertVerifyActor(op, actor);
          if (!chk.ok) { showErr(chk.code, chk.error); return; }
          updateOp(op.id, row => Object.assign(row, {
            state: 'REJECTED',
            verified_by: actor.userId,
            decided_by_user_id: actor.userId,
            decided_at: P5.util.nowIso()
          }));
          P5.util.logAudit('finance.receipt.rejected', 'financial_operation', op.id, { by: actor.userId });
          P5.ui.toast('تم رفض السند.', 'warning');
          close();
          rerender();
        });

        bd.querySelector('#m5cVerApproveBtn').addEventListener('click', () => {
          const chk = P5.sod.assertVerifyActor(op, actor);
          if (!chk.ok) { showErr(chk.code, chk.error); return; }

          const proofVal = String((bd.querySelector('#m5cVerProof') || {}).value || '').trim();
          if (needsProof && !proofVal) {
            showErr(422, 'إثبات التحويل البنكي / المحفظة إلزامي قبل المطابقة والترحيل.');
            return;
          }

          const dateVal = String((bd.querySelector('#m5cVerDate') || {}).value || P5.util.todayIso());
          const postIso = dateVal.length === 10 ? `${dateVal}T12:00:00Z` : dateVal;

          const uniq = checkUniqueExternalRef(op.channel_account_id, op.external_reference, op.id);
          if (!uniq.ok) { showErr(uniq.code, uniq.error); return; }

          if (!acc) { showErr(409, 'حساب القناة غير موجود.'); return; }
          const currChk = P5.currency.assertSame(curr, acc.currency_code);
          if (!currChk.ok) { showErr(currChk.code, currChk.error); return; }

          const crAcc = P5.accounts.ensureSystemAccount(op.unit_id, creditKind, curr);
          const lockChk = P5.periodLock.assertOpen([acc.id, crAcc.id], postIso);
          if (!lockChk.ok) { showErr(lockChk.code, lockChk.error); return; }

          const prefix = op.op_kind === 'DEPOSIT_IN' ? 'DR' : 'RC';
          const voucherNo = P5.ops.nextDocNo(prefix, op.unit_id);

          const postRes = P5.ledger.postJournal({
            operation_id: op.id,
            op_kind: op.op_kind,
            unit_id: op.unit_id,
            booking_id: op.booking_id || null,
            currency_code: curr,
            posted_at: postIso,
            idempotency_key: `VER-${op.id}`,
            description: `${prefix === 'DR' ? 'تأمين تلفيات' : 'قبض عميل'} ${voucherNo}`,
            actor,
            lines: [
              { account_id: acc.id, direction: 'DEBIT', amount: amt, description: `${voucherNo} — ${op.external_reference || op.channel}` },
              { account_id: crAcc.id, direction: 'CREDIT', amount: amt, description: `${voucherNo} — ${creditKind}` }
            ]
          });
          if (!postRes.ok) { showErr(postRes.code, postRes.error); return; }

          insertDocument({
            id: P5.util.uid('DOC-' + prefix),
            unit_id: op.unit_id,
            booking_id: op.booking_id || null,
            doc_kind: op.op_kind === 'DEPOSIT_IN' ? 'DEPOSIT_RECEIPT' : 'RECEIPT',
            document_no: voucherNo,
            state: 'ISSUED',
            currency_code: curr,
            total_amount: amt,
            issued_at: postIso,
            operation_id: op.id,
            row_version: 1
          });

          updateOp(op.id, row => Object.assign(row, {
            state: 'POSTED',
            voucher_no: voucherNo,
            journal_id: postRes.journal_id,
            proof_reference: proofVal || row.proof_reference || '',
            verified_by: actor.userId,
            decided_by_user_id: actor.userId,
            posted_at: postIso
          }));

          P5.util.logAudit('finance.receipt.verified', 'financial_operation', op.id, { voucher_no: voucherNo, journal_id: postRes.journal_id });
          P5.util.pushNotification('تمت مطابقة وترحيل سند قبض', `${voucherNo} · ${P5.money.fmt(amt, curr)}`, 'success', SCREEN_ID);
          P5.ui.toast(`تمت المطابقة وإصدار السند ${voucherNo}.`, 'success');
          close();
          rerender();
        });
      }
    });
  }

  function openApplyUnappliedModal(srcOp, rerender) {
    const esc = P5.util.esc;
    const curr = opCurrency(srcOp);
    const rem = P5.ops.sourceRemaining(srcOp.id);
    const invoices = getInvoices().filter(d => d.state === 'ISSUED' && d.currency_code === curr);
    const st = {
      invoice_id: invoices[0] ? invoices[0].id : '',
      amount: rem > 0 ? String(rem) : '',
      date: P5.util.todayIso(),
      notes: ''
    };

    P5.ui.openModal({
      title: `تطبيق رصيد غير مطبق — ${srcOp.voucher_no || srcOp.id}`,
      size: 'md',
      bodyHtml: `<div id="m5cAppBody"></div>`,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5cAppSubmit">ترحيل APPLY_UNAPPLIED</button>
      `,
      onMount(bd, close) {
        const body = bd.querySelector('#m5cAppBody');

        function paint(err) {
          const invOpts = invoices.map(d => {
            const info = P5.ops.invoiceDue(d.id);
            return { value: d.id, label: `${d.document_no} · ${(d.party_snapshot && d.party_snapshot.name) || d.booking_id || ''}`, meta: `متبقٍ: ${P5.money.fmt(info.due, curr)}` };
          });
          const selInv = getInvoiceById(st.invoice_id);
          const selDue = selInv ? P5.ops.invoiceDue(selInv.id).due : 0;
          body.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:12px;">
              ${err ? `<div class="m5a-banner m5a-banner-err">⛔ [${esc(err.code)}] ${esc(err.error)}</div>` : ''}
              <div class="m5c-kv">
                <div><div class="m5c-kv-lbl">السند المصدر</div><div class="m5c-kv-val m5c-ltr">${esc(srcOp.voucher_no || srcOp.id)}</div></div>
                <div><div class="m5c-kv-lbl">المتاح للتطبيق</div><div class="m5c-kv-val m5c-ltr" style="color:#1d4ed8;">${esc(P5.money.fmt(rem, curr))}</div></div>
                <div><div class="m5c-kv-lbl">المتبقي على الفاتورة</div><div class="m5c-kv-val m5c-ltr">${esc(P5.money.fmt(selDue, curr))}</div></div>
              </div>
              ${!invoices.length ? `<div class="m5a-banner m5a-banner-warn">لا توجد فواتير صادرة بنفس العملة (${esc(curr)}) — يمنع خلط العملات (422).</div>` : ''}
              <div class="m5a-field">
                <label class="m5a-label">الفاتورة المستهدفة (نفس العملة ${esc(curr)}) *</label>
                ${P5.ui.ddHtml('app_inv', invOpts.length ? invOpts : [{ value: '', label: 'لا توجد فواتير مطابقة', disabled: true }], st.invoice_id, 'اختر فاتورة')}
              </div>
              <div class="m5a-grid-2">
                <div class="m5a-field">
                  <label class="m5a-label">المبلغ المراد تطبيقه (${esc(curr)}) *</label>
                  <input type="number" step="any" min="0" class="m5a-input m5c-ltr" id="m5cAppAmt" value="${esc(st.amount)}" />
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">تاريخ التطبيق *</label>
                  <input type="date" class="m5a-input m5c-ltr" id="m5cAppDate" value="${esc(st.date)}" />
                </div>
              </div>
              <div class="m5a-banner m5a-banner-info">
                القيد: <strong>DR CUSTOMER_FUNDS_HELD</strong> / <strong>CR RECEIVABLE</strong>
              </div>
              <div class="m5a-field">
                <label class="m5a-label">بيان / ملاحظة</label>
                <input class="m5a-input" id="m5cAppNotes" value="${esc(st.notes)}" placeholder="تسوية عربون على الفاتورة..." />
              </div>
            </div>
          `;
          P5.ui.bindDropdowns(body, (id, val) => {
            if (id === 'app_inv') { st.invoice_id = val; paint(); }
          });
          const bind = (s, k) => { const e = body.querySelector(s); if (e) e.addEventListener('input', () => { st[k] = e.value; }); };
          bind('#m5cAppAmt', 'amount');
          bind('#m5cAppDate', 'date');
          bind('#m5cAppNotes', 'notes');
        }

        paint();

        bd.querySelector('#m5cAppSubmit').addEventListener('click', () => {
          const inv = getInvoiceById(st.invoice_id);
          if (!inv) { paint({ code: 422, error: 'اختر فاتورة صادرة بنفس العملة.' }); return; }
          const currChk = P5.currency.assertSame(curr, inv.currency_code);
          if (!currChk.ok) { paint(currChk); return; }
          if (!P5.money.isValidPositive(st.amount)) { paint({ code: 422, error: 'المبلغ يجب أن يكون موجباً.' }); return; }
          if (P5.money.toUnits(st.amount) > P5.money.toUnits(rem)) {
            paint({ code: 409, error: `المبلغ يتجاوز الرصيد المتاح غير المطبق (${P5.money.fmt(rem, curr)}).` });
            return;
          }
          const due = P5.ops.invoiceDue(inv.id).due;
          if (P5.money.toUnits(st.amount) > P5.money.toUnits(due)) {
            paint({ code: 422, error: `المبلغ يتجاوز المتبقي المستحق على الفاتورة (${P5.money.fmt(due, curr)}).` });
            return;
          }
          const postIso = st.date.length === 10 ? `${st.date}T12:00:00Z` : st.date;
          const heldAcc = P5.accounts.ensureSystemAccount(srcOp.unit_id, 'CUSTOMER_FUNDS_HELD', curr);
          const recvAcc = P5.accounts.ensureSystemAccount(inv.unit_id || srcOp.unit_id, 'RECEIVABLE', curr);
          const lockChk = P5.periodLock.assertOpen([heldAcc.id, recvAcc.id], postIso);
          if (!lockChk.ok) { paint(lockChk); return; }

          const actor = P5.util.currentActor();
          const newId = P5.util.uid('OP-APP');
          const voucherNo = P5.ops.nextDocNo('RC', inv.unit_id || srcOp.unit_id);
          const amt = P5.money.fromUnits(P5.money.toUnits(st.amount));

          const postRes = P5.ledger.postJournal({
            operation_id: newId,
            op_kind: 'APPLY_UNAPPLIED',
            unit_id: inv.unit_id || srcOp.unit_id,
            booking_id: inv.booking_id || srcOp.booking_id || null,
            currency_code: curr,
            posted_at: postIso,
            description: `تطبيق رصيد غير مطبق ${voucherNo} على ${inv.document_no}`,
            actor,
            lines: [
              { account_id: heldAcc.id, direction: 'DEBIT', amount: amt, description: `خصم من رصيد غير مطبق ${srcOp.voucher_no || srcOp.id}` },
              { account_id: recvAcc.id, direction: 'CREDIT', amount: amt, description: `سداد ذمم ${inv.document_no}` }
            ]
          });
          if (!postRes.ok) { paint(postRes); return; }

          const newOp = {
            id: newId,
            unit_id: inv.unit_id || srcOp.unit_id,
            booking_id: inv.booking_id || srcOp.booking_id || null,
            invoice_id: inv.id,
            source_op_id: srcOp.id,
            op_kind: 'APPLY_UNAPPLIED',
            state: 'POSTED',
            channel: 'INTERNAL',
            channel_account_id: heldAcc.id,
            fund_account_id: heldAcc.id,
            settlement_amount: amt,
            settlement_currency: curr,
            effect_bucket: 'RECEIVABLE',
            external_reference: `APP-${srcOp.voucher_no || srcOp.id}`,
            voucher_no: voucherNo,
            journal_id: postRes.journal_id,
            posted_at: postIso,
            created_at: P5.util.nowIso(),
            created_actor: actor.userId,
            verified_by: actor.userId,
            notes: st.notes || `تطبيق من السند ${srcOp.voucher_no || srcOp.id}`,
            row_version: 1
          };

          insertDocument({
            id: P5.util.uid('DOC-RC'),
            unit_id: newOp.unit_id,
            booking_id: newOp.booking_id,
            doc_kind: 'RECEIPT',
            document_no: voucherNo,
            state: 'ISSUED',
            currency_code: curr,
            total_amount: amt,
            issued_at: postIso,
            operation_id: newOp.id,
            row_version: 1
          });

          const list = getAllOps().slice();
          list.unshift(newOp);
          saveOps(list);
          P5.util.logAudit('finance.receipt.applied', 'financial_operation', newOp.id, { source_op_id: srcOp.id, invoice_id: inv.id, amount: amt, curr });
          P5.ui.toast(`تم تطبيق الرصيد وإصدار ${voucherNo}.`, 'success');
          close();
          rerender();
        });
      }
    });
  }

  function openRequestRefundModal(srcOp, rerender) {
    const esc = P5.util.esc;
    const curr = opCurrency(srcOp);
    const rem = getSourceRefundableBalance(srcOp);
    const accOpts = getChannelAccountOptions(srcOp.unit_id, curr, 'ALL');
    const st = {
      fund_account_id: accOpts[0] ? accOpts[0].value : '',
      amount: rem > 0 ? String(rem) : '',
      reason: ''
    };

    P5.ui.openModal({
      title: `طلب استرداد عميل (3-Party SoD) — ${srcOp.voucher_no || srcOp.id}`,
      size: 'md',
      bodyHtml: `<div id="m5cRefBody"></div>`,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5cRefSubmit">إرسال طلب الاسترداد للمراجعة</button>
      `,
      onMount(bd, close) {
        const body = bd.querySelector('#m5cRefBody');
        function paint(err) {
          const bal = st.fund_account_id ? P5.accounts.getAvailableBalance(st.fund_account_id) : 0;
          body.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:12px;">
              ${err ? `<div class="m5a-banner m5a-banner-err">⛔ [${esc(err.code)}] ${esc(err.error)}</div>` : ''}
              <div class="m5c-sod-strip">
                <div class="m5c-sod-step m5c-done"><strong>1. المُعدّ (Maker)</strong><div>طلب الاسترداد</div></div>
                <div class="m5c-sod-step"><strong>2. المراجع (Reviewer)</strong><div>مستخدم مستقل ≠ 1</div></div>
                <div class="m5c-sod-step"><strong>3. المنفّذ (Executor)</strong><div>مستخدم مستقل ≠ 1, 2</div></div>
              </div>
              <div class="m5c-kv">
                <div><div class="m5c-kv-lbl">السند المصدر</div><div class="m5c-kv-val m5c-ltr">${esc(srcOp.voucher_no || srcOp.id)}</div></div>
                <div><div class="m5c-kv-lbl">المتاح للاسترداد</div><div class="m5c-kv-val m5c-ltr">${esc(P5.money.fmt(rem, curr))}</div></div>
                <div><div class="m5c-kv-lbl">المتاح بحساب الصرف</div><div class="m5c-kv-val m5c-ltr">${esc(P5.money.fmt(bal, curr))}</div></div>
              </div>
              <div class="m5a-field">
                <label class="m5a-label">حساب الخزينة / البنك الصارف (${esc(curr)}) *</label>
                ${P5.ui.ddHtml('ref_acc', accOpts.length ? accOpts : [{ value: '', label: 'لا يوجد حساب خزينة نشط', disabled: true }], st.fund_account_id, 'اختر حساب الصرف')}
              </div>
              <div class="m5a-field">
                <label class="m5a-label">مبلغ الاسترداد (${esc(curr)}) *</label>
                <input type="number" step="any" min="0" class="m5a-input m5c-ltr" id="m5cRefAmt" value="${esc(st.amount)}" />
              </div>
              <div class="m5a-field">
                <label class="m5a-label">سبب الاسترداد *</label>
                <textarea class="m5a-textarea" id="m5cRefReason" placeholder="إلغاء حجز / إرجاع فائض / رد تأمين...">${esc(st.reason)}</textarea>
              </div>
            </div>
          `;
          P5.ui.bindDropdowns(body, (id, val) => { if (id === 'ref_acc') { st.fund_account_id = val; paint(); } });
          const a = body.querySelector('#m5cRefAmt'); if (a) a.addEventListener('input', () => { st.amount = a.value; });
          const r = body.querySelector('#m5cRefReason'); if (r) r.addEventListener('input', () => { st.reason = r.value; });
        }
        paint();

        bd.querySelector('#m5cRefSubmit').addEventListener('click', () => {
          if (!P5.money.isValidPositive(st.amount)) { paint({ code: 422, error: 'مبلغ الاسترداد يجب أن يكون موجباً.' }); return; }
          if (P5.money.toUnits(st.amount) > P5.money.toUnits(rem)) {
            paint({ code: 409, error: `المبلغ يتجاوز الرصيد المتاح للاسترداد من السند (${P5.money.fmt(rem, curr)}).` });
            return;
          }
          if (!String(st.reason || '').trim()) { paint({ code: 422, error: 'سبب الاسترداد إلزامي.' }); return; }
          const balChk = P5.accounts.assertSufficientBalance(st.fund_account_id, curr, st.amount);
          if (!balChk.ok) { paint(balChk); return; }

          const actor = P5.util.currentActor();
          const fundAcc = P5.accounts.get(st.fund_account_id);
          const amt = P5.money.fromUnits(P5.money.toUnits(st.amount));
          const newOp = {
            id: P5.util.uid('OP-CRF'),
            unit_id: srcOp.unit_id,
            booking_id: srcOp.booking_id || null,
            invoice_id: srcOp.invoice_id || null,
            source_op_id: srcOp.id,
            op_kind: 'CUSTOMER_REFUND',
            state: 'AWAITING_APPROVAL',
            channel: fundAcc ? fundAcc.account_kind : 'CASH',
            channel_account_id: st.fund_account_id,
            fund_account_id: st.fund_account_id,
            settlement_amount: amt,
            settlement_currency: curr,
            effect_bucket: srcOp.effect_bucket || 'UNAPPLIED',
            external_reference: `REQ-REF-${srcOp.voucher_no || srcOp.id}`,
            voucher_no: null,
            requested_by_user_id: actor.userId,
            maker_user_id: actor.userId,
            created_actor: actor.userId,
            decided_by_user_id: null,
            reviewer_user_id: null,
            executed_by_user_id: null,
            reason: String(st.reason).trim(),
            created_at: P5.util.nowIso(),
            row_version: 1
          };
          const list = getAllOps().slice();
          list.unshift(newOp);
          saveOps(list);
          P5.util.logAudit('finance.customer_refund.requested', 'financial_operation', newOp.id, { source_op_id: srcOp.id, amount: amt, curr });
          P5.util.pushNotification('طلب استرداد عميل بانتظار المراجع', `${newOp.id} · ${P5.money.fmt(amt, curr)}`, 'warning', SCREEN_ID);
          P5.ui.toast('تم رفع طلب الاسترداد للمراجع المستقل.', 'success');
          close();
          rerender();
        });
      }
    });
  }

  function openRefundReviewModal(op, rerender) {
    const esc = P5.util.esc;
    const actor = P5.util.currentActor();
    const chk = P5.sod.assertReviewer(op, actor);
    const curr = opCurrency(op);
    P5.ui.openModal({
      title: `مراجعة طلب الاسترداد (الطرف الثاني) — ${op.id}`,
      size: 'md',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${!chk.ok ? `<div class="m5a-banner m5a-banner-err">⛔ [${chk.code}] ${esc(chk.error)}</div>` : ''}
          <div id="m5cRevErr"></div>
          <div class="m5c-sod-strip">
            <div class="m5c-sod-step m5c-done"><strong>1. المُعدّ</strong><div>${esc(P5.util.getUserName(op.requested_by_user_id || op.maker_user_id))}</div></div>
            <div class="m5c-sod-step"><strong>2. المراجع (أنت)</strong><div>${esc(actor.name)}</div></div>
            <div class="m5c-sod-step"><strong>3. المنفّذ</strong><div>بانتظار طرف ثالث</div></div>
          </div>
          <div class="m5c-kv">
            <div><div class="m5c-kv-lbl">مبلغ الاسترداد</div><div class="m5c-kv-val m5c-ltr">${esc(P5.money.fmt(opAmount(op), curr))}</div></div>
            <div><div class="m5c-kv-lbl">السبب</div><div class="m5c-kv-val">${esc(op.reason || '—')}</div></div>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>
        <button type="button" class="m5a-btn m5a-btn-danger" id="m5cRefRejBtn">رفض</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5cRefAppBtn">✓ اعتماد المراجع</button>
      `,
      onMount(bd, close) {
        const errEl = bd.querySelector('#m5cRevErr');
        const showErr = (c, m) => { errEl.innerHTML = `<div class="m5a-banner m5a-banner-err">⛔ [${esc(c)}] ${esc(m)}</div>`; };

        bd.querySelector('#m5cRefRejBtn').addEventListener('click', () => {
          const r = P5.sod.assertReviewer(op, actor);
          if (!r.ok) { showErr(r.code, r.error); return; }
          updateOp(op.id, row => Object.assign(row, {
            state: 'REJECTED', decided_by_user_id: actor.userId, reviewer_user_id: actor.userId, decided_at: P5.util.nowIso()
          }));
          P5.util.logAudit('finance.customer_refund.rejected', 'financial_operation', op.id, { by: actor.userId });
          P5.ui.toast('تم رفض طلب الاسترداد.', 'warning');
          close();
          rerender();
        });

        bd.querySelector('#m5cRefAppBtn').addEventListener('click', () => {
          const r = P5.sod.assertReviewer(op, actor);
          if (!r.ok) { showErr(r.code, r.error); return; }
          updateOp(op.id, row => Object.assign(row, {
            state: 'APPROVED', decided_by_user_id: actor.userId, reviewer_user_id: actor.userId, decided_at: P5.util.nowIso()
          }));
          P5.util.logAudit('finance.customer_refund.approved', 'financial_operation', op.id, { by: actor.userId });
          P5.ui.toast('تم اعتماد المراجع — جاهز للتنفيذ بواسطة طرف ثالث مستقل.', 'success');
          close();
          rerender();
        });
      }
    });
  }

  function openRefundExecuteModal(op, rerender) {
    const esc = P5.util.esc;
    const actor = P5.util.currentActor();
    const chk = P5.sod.assertExecutor(op, actor);
    const curr = opCurrency(op);
    const amt = opAmount(op);
    const srcOp = getAllOps().find(o => o.id === op.source_op_id) || null;
    const drKind = getDebitAccountKindForRefund(srcOp || op);
    const fundAcc = P5.accounts.get(op.fund_account_id || op.channel_account_id);

    P5.ui.openModal({
      title: `تنفيذ وصرف الاسترداد (الطرف الثالث) — ${op.id}`,
      size: 'md',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${!chk.ok ? `<div class="m5a-banner m5a-banner-err">⛔ [${chk.code}] ${esc(chk.error)}</div>` : ''}
          <div id="m5cExeErr"></div>
          <div class="m5c-sod-strip">
            <div class="m5c-sod-step m5c-done"><strong>1. المُعدّ</strong><div>${esc(P5.util.getUserName(op.requested_by_user_id || op.maker_user_id))}</div></div>
            <div class="m5c-sod-step m5c-done"><strong>2. المراجع</strong><div>${esc(P5.util.getUserName(op.decided_by_user_id || op.reviewer_user_id))}</div></div>
            <div class="m5c-sod-step"><strong>3. المنفّذ (أنت)</strong><div>${esc(actor.name)}</div></div>
          </div>
          <div class="m5a-banner m5a-banner-info">
            القيد عند التنفيذ: <strong>DR ${esc(drKind)}</strong> / <strong>CR ${esc(fundAcc ? fundAcc.account_kind : op.channel)}</strong>
            بقيمة <span class="m5c-ltr">${esc(P5.money.fmt(amt, curr))}</span> وإصدار سند <strong>RV-*</strong>
          </div>
          <div class="m5a-grid-2">
            <div class="m5a-field">
              <label class="m5a-label">المرجع الخارجي للصرف *</label>
              <input class="m5a-input m5c-ltr" id="m5cExeExt" value="${esc('RV-' + (op.id || '').slice(-6))}" />
            </div>
            <div class="m5a-field">
              <label class="m5a-label">تاريخ الصرف *</label>
              <input type="date" class="m5a-input m5c-ltr" id="m5cExeDate" value="${esc(P5.util.todayIso())}" />
            </div>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>
        <button type="button" class="m5a-btn m5a-btn-success" id="m5cExeBtn">✓ تنفيذ الصرف وإصدار RV-*</button>
      `,
      onMount(bd, close) {
        const errEl = bd.querySelector('#m5cExeErr');
        const showErr = (c, m) => { errEl.innerHTML = `<div class="m5a-banner m5a-banner-err">⛔ [${esc(c)}] ${esc(m)}</div>`; };

        bd.querySelector('#m5cExeBtn').addEventListener('click', () => {
          const r = P5.sod.assertExecutor(op, actor);
          if (!r.ok) { showErr(r.code, r.error); return; }

          if (!fundAcc) { showErr(409, 'حساب الصرف غير موجود.'); return; }
          const bal = P5.accounts.getBalance(fundAcc.id);
          if (P5.money.toUnits(amt) > P5.money.toUnits(bal)) {
            showErr(409, `رصيد الحساب (${fundAcc.account_code}) غير كافٍ: المتاح ${P5.money.fmt(bal, curr)}.`);
            return;
          }

          const dateVal = String((bd.querySelector('#m5cExeDate') || {}).value || P5.util.todayIso());
          const postIso = dateVal.length === 10 ? `${dateVal}T12:00:00Z` : dateVal;
          const drAcc = P5.accounts.ensureSystemAccount(op.unit_id, drKind, curr);
          const lockChk = P5.periodLock.assertOpen([drAcc.id, fundAcc.id], postIso);
          if (!lockChk.ok) { showErr(lockChk.code, lockChk.error); return; }

          const voucherNo = P5.ops.nextDocNo('RV', op.unit_id);
          const postRes = P5.ledger.postJournal({
            operation_id: op.id,
            op_kind: 'CUSTOMER_REFUND',
            unit_id: op.unit_id,
            booking_id: op.booking_id || null,
            currency_code: curr,
            posted_at: postIso,
            idempotency_key: `EXE-${op.id}`,
            description: `استرداد عميل ${voucherNo}`,
            actor,
            lines: [
              { account_id: drAcc.id, direction: 'DEBIT', amount: amt, description: `تخفيض ${drKind} — ${voucherNo}` },
              { account_id: fundAcc.id, direction: 'CREDIT', amount: amt, description: `صرف استرداد ${voucherNo}` }
            ]
          });
          if (!postRes.ok) { showErr(postRes.code, postRes.error); return; }

          insertDocument({
            id: P5.util.uid('DOC-RV'),
            unit_id: op.unit_id,
            booking_id: op.booking_id || null,
            doc_kind: 'REFUND_VOUCHER',
            document_no: voucherNo,
            state: 'ISSUED',
            currency_code: curr,
            total_amount: amt,
            issued_at: postIso,
            operation_id: op.id,
            row_version: 1
          });

          const extRef = String((bd.querySelector('#m5cExeExt') || {}).value || voucherNo).trim();
          updateOp(op.id, row => Object.assign(row, {
            state: 'POSTED',
            voucher_no: voucherNo,
            external_reference: extRef,
            journal_id: postRes.journal_id,
            executed_by_user_id: actor.userId,
            posted_at: postIso
          }));
          P5.util.logAudit('finance.customer_refund.executed', 'financial_operation', op.id, { voucher_no: voucherNo, by: actor.userId });
          P5.ui.toast(`تم تنفيذ الاسترداد وإصدار السند ${voucherNo}.`, 'success');
          close();
          rerender();
        });
      }
    });
  }

  function openReversalModal(op, rerender) {
    const esc = P5.util.esc;
    const curr = opCurrency(op);
    P5.ui.openModal({
      title: `عكس قيد محاسبي (REVERSAL) — ${op.voucher_no || op.id}`,
      size: 'sm',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div id="m5cRevModalErr"></div>
          <div class="m5a-banner m5a-banner-warn">
            سيتم إنشاء قيد عكسي مطابق بقيمة <span class="m5c-ltr">${esc(P5.money.fmt(opAmount(op), curr))}</span>
            عبر <strong>P5.ledger.reverseJournal</strong> (مع فحص قفل الفترة 409).
          </div>
          <div class="m5a-field">
            <label class="m5a-label">سبب العكس (إلزامي) *</label>
            <textarea class="m5a-textarea" id="m5cReversalReason" placeholder="خطأ في المرجع / تكرار سند / إلغاء العملية..."></textarea>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-danger" id="m5cDoRevBtn">تنفيذ العكس</button>
      `,
      onMount(bd, close) {
        bd.querySelector('#m5cDoRevBtn').addEventListener('click', () => {
          const reason = String((bd.querySelector('#m5cReversalReason') || {}).value || '').trim();
          const errEl = bd.querySelector('#m5cRevModalErr');
          if (!reason) {
            errEl.innerHTML = `<div class="m5a-banner m5a-banner-err">⛔ [422] سبب العكس إلزامي.</div>`;
            return;
          }
          const lines = findLedgerLinesForOp(op);
          const sourceKey = lines.length ? lines[0].journal_id : (op.journal_id || op.id);
          const res = P5.ledger.reverseJournal(sourceKey, reason, P5.util.currentActor());
          if (!res.ok) {
            errEl.innerHTML = `<div class="m5a-banner m5a-banner-err">⛔ [${esc(res.code)}] ${esc(res.error)}</div>`;
            return;
          }
          const voucherNo = P5.ops.nextDocNo('RV', op.unit_id);
          const revOp = {
            id: P5.util.uid('OP-REV'),
            unit_id: op.unit_id,
            booking_id: op.booking_id || null,
            invoice_id: op.invoice_id || null,
            source_op_id: op.id,
            op_kind: 'REVERSAL',
            state: 'POSTED',
            channel: 'INTERNAL',
            channel_account_id: op.channel_account_id || null,
            settlement_amount: opAmount(op),
            settlement_currency: curr,
            effect_bucket: 'REVERSAL',
            external_reference: `REV-${op.voucher_no || op.id}`,
            voucher_no: voucherNo,
            journal_id: res.journal_id,
            posted_at: P5.util.nowIso(),
            created_actor: P5.util.currentActor().userId,
            reason,
            row_version: 1
          };
          const list = getAllOps().slice();
          const idx = list.findIndex(o => o.id === op.id);
          if (idx !== -1) {
            list[idx] = Object.assign({}, list[idx], { state: 'REVERSED', reversed_by_op_id: revOp.id, row_version: (Number(list[idx].row_version) || 1) + 1 });
          }
          list.unshift(revOp);
          saveOps(list);
          P5.util.logAudit('finance.receipt.reversed', 'financial_operation', op.id, { reversal_op_id: revOp.id, voucher_no: voucherNo, reason });
          P5.ui.toast(`تم عكس القيد وإصدار ${voucherNo}.`, 'success');
          close();
          rerender();
        });
      }
    });
  }

  function openDetailDrawer(op, rerender) {
    const esc = P5.util.esc;
    const acc = P5.accounts.get(op.channel_account_id || op.fund_account_id);
    const inv = getInvoiceById(op.invoice_id);
    const curr = opCurrency(op);
    const kMeta = KIND_META[op.op_kind] || { ar: op.op_kind, tone: 'muted' };
    const bMeta = BUCKET_META[op.effect_bucket] || { ar: op.effect_bucket || '—', tone: 'muted' };
    const sMeta = STATE_META[op.state] || { ar: op.state, tone: 'muted' };
    const lines = findLedgerLinesForOp(op);
    const rem = op.state === 'POSTED' && (op.op_kind === 'CUSTOMER_PAY' || op.op_kind === 'DEPOSIT_IN') ? P5.ops.sourceRemaining(op.id) : null;

    P5.ui.openDrawer({
      title: `تفاصيل السند — ${op.voucher_no || op.id}`,
      bodyHtml: `
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${P5.ui.badge(kMeta.ar, kMeta.tone)}
          ${P5.ui.badge(bMeta.ar, bMeta.tone)}
          ${P5.ui.badge(sMeta.ar, sMeta.tone)}
        </div>
        <div class="m5c-kv">
          <div><div class="m5c-kv-lbl">رقم العملية</div><div class="m5c-kv-val m5c-ltr">${esc(op.id)}</div></div>
          <div><div class="m5c-kv-lbl">رقم السند</div><div class="m5c-kv-val m5c-ltr">${esc(op.voucher_no || 'لم يصدر بعد')}</div></div>
          <div><div class="m5c-kv-lbl">المبلغ والعملة</div><div class="m5c-kv-val m5c-ltr">${esc(P5.money.fmt(opAmount(op), curr))}</div></div>
          ${rem != null ? `<div><div class="m5c-kv-lbl">الرصيد المتاح</div><div class="m5c-kv-val m5c-ltr" style="color:#1d4ed8;">${esc(P5.money.fmt(rem, curr))}</div></div>` : ''}
          <div><div class="m5c-kv-lbl">الفرع</div><div class="m5c-kv-val">${esc(P5.util.getBranchName(op.unit_id))}</div></div>
          <div><div class="m5c-kv-lbl">الحجز / الفاتورة</div><div class="m5c-kv-val">${esc([op.booking_id, inv ? inv.document_no : op.invoice_id].filter(Boolean).join(' / ') || '—')}</div></div>
          <div><div class="m5c-kv-lbl">العميل</div><div class="m5c-kv-val">${esc(getCustomerLabel(op) || '—')}</div></div>
          <div><div class="m5c-kv-lbl">حساب القناة</div><div class="m5c-kv-val">${esc(acc ? `${acc.account_name} (${acc.account_code})` : (op.channel || '—'))}</div></div>
          <div><div class="m5c-kv-lbl">المرجع الخارجي</div><div class="m5c-kv-val m5c-ltr">${esc(op.external_reference || '—')}</div></div>
          <div><div class="m5c-kv-lbl">مرجع الإثبات</div><div class="m5c-kv-val">${esc(op.proof_reference || '—')}</div></div>
          <div><div class="m5c-kv-lbl">المُسجّل (Maker)</div><div class="m5c-kv-val">${esc(P5.util.getUserName(op.maker_user_id || op.requested_by_user_id || op.created_actor))}</div></div>
          <div><div class="m5c-kv-lbl">المراجع / المطابق</div><div class="m5c-kv-val">${esc(P5.util.getUserName(op.verified_by || op.decided_by_user_id || op.reviewer_user_id))}</div></div>
          ${op.executed_by_user_id ? `<div><div class="m5c-kv-lbl">المنفّذ (Executor)</div><div class="m5c-kv-val">${esc(P5.util.getUserName(op.executed_by_user_id))}</div></div>` : ''}
          <div><div class="m5c-kv-lbl">تاريخ الترحيل</div><div class="m5c-kv-val m5c-ltr">${esc(String(op.posted_at || op.created_at || '—').slice(0, 19).replace('T', ' '))}</div></div>
        </div>
        ${op.reason || op.notes ? `<div class="m5a-banner m5a-banner-info">${esc(op.reason || op.notes)}</div>` : ''}
        <div class="m5a-card">
          <div class="m5a-card-head"><h4 class="m5a-card-title">القيود المحاسبية المرتبطة (GL)</h4></div>
          <div class="m5a-table-wrap">
            <table class="m5a-table">
              <thead><tr><th>الحساب</th><th>مدين</th><th>دائن</th></tr></thead>
              <tbody>
                ${lines.length ? lines.map(l => `
                  <tr>
                    <td><strong>${esc(l.account_code)}</strong> · ${esc(l.account_name)}</td>
                    <td class="m5c-ltr">${l.direction === 'DEBIT' ? esc(P5.money.fmt(l.amount, curr)) : '—'}</td>
                    <td class="m5c-ltr">${l.direction === 'CREDIT' ? esc(P5.money.fmt(l.amount, curr)) : '—'}</td>
                  </tr>
                `).join('') : `<tr><td colspan="3" class="m5a-empty">لا توجد قيود مرحلة لهذه العملية بعد.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5cDrwPrint">🖨️ طباعة A4 رسمية</button>
      `,
      onMount(bd) {
        const pBtn = bd.querySelector('#m5cDrwPrint');
        if (pBtn) pBtn.addEventListener('click', () => printReceipt(op));
      }
    });
  }

  function buildKebabItems(op, rerender) {
    const items = [
      { label: '👁️ عرض التفاصيل والقيود', onClick: () => openDetailDrawer(op, rerender) },
      { label: '🖨️ طباعة سند رسمي (A4)', onClick: () => printReceipt(op) }
    ];
    if (isPendingVerification(op)) {
      items.push({ label: '✓ مطابقة واعتماد مستقل', onClick: () => openVerifyModal(op, rerender) });
    }
    if (op.op_kind === 'CUSTOMER_REFUND' && (op.state === 'AWAITING_APPROVAL' || op.state === 'REQUIRES_REVIEW')) {
      items.push({ label: '⚖️ مراجعة المراجع المستقل (SoD)', onClick: () => openRefundReviewModal(op, rerender) });
    }
    if (op.op_kind === 'CUSTOMER_REFUND' && (op.state === 'APPROVED' || op.state === 'EXECUTION_PENDING')) {
      items.push({ label: '💸 تنفيذ وصرف الاسترداد (RV-*)', onClick: () => openRefundExecuteModal(op, rerender) });
    }
    if (op.state === 'POSTED' && op.op_kind === 'CUSTOMER_PAY' && op.effect_bucket === 'UNAPPLIED' && P5.ops.sourceRemaining(op.id) > 0) {
      items.push({ label: '⇄ تطبيق الرصيد على فاتورة', onClick: () => openApplyUnappliedModal(op, rerender) });
    }
    if (op.state === 'POSTED' && (op.op_kind === 'CUSTOMER_PAY' || op.op_kind === 'DEPOSIT_IN') && P5.ops.sourceRemaining(op.id) > 0) {
      items.push({ label: '↩ طلب استرداد عميل (3-Party SoD)', onClick: () => openRequestRefundModal(op, rerender) });
    }
    if (op.state === 'POSTED' && op.op_kind !== 'REVERSAL' && P5.ops.REVERSIBLE_KINDS.includes(op.op_kind)) {
      items.push({ label: '⛔ عكس القيد المحاسبي (REVERSAL)', danger: true, onClick: () => openReversalModal(op, rerender) });
    }
    return items;
  }

  // =========================================================================
  // 5. Screen Renderer
  // =========================================================================
  function render(container, ctx) {
    injectStyles();
    const esc = P5.util.esc;
    const navParams = P5.util.consumeNavParams(SCREEN_ID);
    if (navParams && navParams.search) uiState.search = navParams.search;
    if (navParams && navParams.quickTab) uiState.quickTab = navParams.quickTab;

    const rerender = () => render(container, ctx);
    const effectiveBranch = getEffectiveBranchFromCtx(ctx);
    const allReceiptOps = getReceiptOps();
    const branchScoped = effectiveBranch && effectiveBranch !== 'ALL'
      ? allReceiptOps.filter(o => o.unit_id === effectiveBranch)
      : allReceiptOps;

    // 5 Isolated KPI Buckets
    const pendingRows = branchScoped.filter(isPendingVerification);
    const reviewRows = branchScoped.filter(isRequiresReview);
    const recvRows = branchScoped.filter(o => (o.op_kind === 'CUSTOMER_PAY' || o.op_kind === 'APPLY_UNAPPLIED') && o.effect_bucket === 'RECEIVABLE' && o.state === 'POSTED');
    const unappRows = branchScoped.filter(o => o.op_kind === 'CUSTOMER_PAY' && o.effect_bucket === 'UNAPPLIED' && o.state === 'POSTED');
    const rejRows = branchScoped.filter(isRejectedOrReversed);

    const kpiPending = P5.currency.groupByCurrency(pendingRows, opAmount, opCurrency);
    const kpiReview = P5.currency.groupByCurrency(reviewRows, opAmount, opCurrency);
    const kpiRecv = P5.currency.groupByCurrency(recvRows, opAmount, opCurrency);
    const kpiUnapp = P5.currency.groupByCurrency(unappRows, o => P5.ops.sourceRemaining(o.id), opCurrency);
    const kpiRej = P5.currency.groupByCurrency(rejRows, opAmount, opCurrency);

    const rows = getFilteredRows(allReceiptOps, effectiveBranch);
    const branches = P5.util.getBranches();

    container.innerHTML = `
      <div class="m5c-wrap m5a-wrap">
        <div class="m5c-head">
          <div>
            <h2 class="m5c-title">سندات القبض والمطابقة</h2>
            <p class="m5c-sub">إدارة سندات القبض والتأمينات وتطبيق الأرصدة غير المطبقة والاسترداد الثلاثي (3-Party SoD) والقيود العكسية — مع عزل كامل للعملات.</p>
          </div>
          <div class="m5c-actions">
            <button type="button" class="m5a-btn" id="m5cResetBtn">↺ إعادة ضبط الفلاتر</button>
            <button type="button" class="m5a-btn m5a-btn-primary" id="m5cCaptureBtn">+ تسجيل سند قبض جديد</button>
          </div>
        </div>

        <div class="m5c-kpis">
          <div class="m5c-kpi m5c-kpi-pending">
            <div class="m5c-kpi-head"><span class="m5c-kpi-label">بانتظار المطابقة المستقلة</span><span class="m5c-kpi-cnt">${pendingRows.length}</span></div>
            ${P5.currency.renderChips(kpiPending, '0')}
            <div class="m5c-kpi-foot">PENDING_VERIFICATION</div>
          </div>
          <div class="m5c-kpi m5c-kpi-review">
            <div class="m5c-kpi-head"><span class="m5c-kpi-label">تتطلب مراجعة / اعتماد</span><span class="m5c-kpi-cnt">${reviewRows.length}</span></div>
            ${P5.currency.renderChips(kpiReview, '0')}
            <div class="m5c-kpi-foot">REQUIRES_REVIEW / 3-Party SoD</div>
          </div>
          <div class="m5c-kpi m5c-kpi-recv">
            <div class="m5c-kpi-head"><span class="m5c-kpi-label">مقبوض ومطبق (ذمم العملاء)</span><span class="m5c-kpi-cnt">${recvRows.length}</span></div>
            ${P5.currency.renderChips(kpiRecv, '0')}
            <div class="m5c-kpi-foot">RECEIVABLE · POSTED</div>
          </div>
          <div class="m5c-kpi m5c-kpi-unapp">
            <div class="m5c-kpi-head"><span class="m5c-kpi-label">أرصدة عملاء غير مطبقة (متاحة)</span><span class="m5c-kpi-cnt">${unappRows.length}</span></div>
            ${P5.currency.renderChips(kpiUnapp, '0')}
            <div class="m5c-kpi-foot">CUSTOMER_FUNDS_HELD</div>
          </div>
          <div class="m5c-kpi m5c-kpi-rej">
            <div class="m5c-kpi-head"><span class="m5c-kpi-label">مرفوض / معكوس</span><span class="m5c-kpi-cnt">${rejRows.length}</span></div>
            ${P5.currency.renderChips(kpiRej, '0')}
            <div class="m5c-kpi-foot">REJECTED / REVERSED</div>
          </div>
        </div>

        <div class="m5c-tabs" id="m5cTabs">
          ${[
            ['ALL', 'الكل', branchScoped.length],
            ['PENDING', 'بانتظار المطابقة', pendingRows.length],
            ['REVIEW', 'مراجعة واسترداد', reviewRows.length],
            ['UNAPPLIED', 'أرصدة غير مطبقة', unappRows.length],
            ['REFUNDS', 'الاستردادات', branchScoped.filter(o => o.op_kind === 'CUSTOMER_REFUND').length],
            ['REVERSALS', 'المرفوض والمعكوس', rejRows.length]
          ].map(([k, lbl, cnt]) => `
            <button type="button" class="m5c-tab ${uiState.quickTab === k ? 'm5c-active' : ''}" data-qtab="${k}">
              <span>${esc(lbl)}</span><span class="m5c-tab-c">${cnt}</span>
            </button>
          `).join('')}
        </div>

        <div class="m5c-toolbar">
          <input class="m5c-search" id="m5cSearch" value="${esc(uiState.search)}" placeholder="بحث برقم السند (RC/DR/RV)، الحجز، الفاتورة، العميل، المرجع الخارجي..." />
          ${P5.ui.ddHtml('f_branch', [{ value: '', label: `الفرع: ${P5.util.getBranchName(effectiveBranch)}` }, { value: 'ALL', label: 'جميع الفروع' }].concat(branches.map(b => ({ value: b.id, label: b.name || b.label || b.id }))), uiState.branch, 'الفرع')}
          ${P5.ui.ddHtml('f_currency', [{ value: 'ALL', label: 'كل العملات' }].concat(P5.currency.SUPPORTED.map(c => ({ value: c, label: c }))), uiState.currency, 'العملة')}
          ${P5.ui.ddHtml('f_channel', [
            { value: 'ALL', label: 'كل القنوات' },
            { value: 'CASH', label: 'نقدي (CASH)' },
            { value: 'BANK', label: 'بنكي (BANK)' },
            { value: 'WALLET', label: 'محفظة (WALLET)' },
            { value: 'INTERNAL', label: 'داخلي (INTERNAL)' }
          ], uiState.channel, 'القناة')}
          ${P5.ui.ddHtml('f_state', [
            { value: 'ALL', label: 'كل الحالات' },
            { value: 'PENDING_VERIFICATION', label: 'بانتظار المطابقة' },
            { value: 'REQUIRES_REVIEW', label: 'تتطلب مراجعة' },
            { value: 'APPROVED', label: 'معتمد بانتظار التنفيذ' },
            { value: 'POSTED', label: 'مرحّل ومثبت' },
            { value: 'REJECTED', label: 'مرفوض' },
            { value: 'REVERSED', label: 'معكوس' }
          ], uiState.state, 'الحالة')}
          ${P5.ui.ddHtml('f_bucket', [
            { value: 'ALL', label: 'كل التصنيفات' },
            { value: 'RECEIVABLE', label: 'ذمم عملاء (RECEIVABLE)' },
            { value: 'UNAPPLIED', label: 'غير مطبق (UNAPPLIED)' },
            { value: 'DEPOSIT', label: 'تأمينات (DEPOSIT)' },
            { value: 'REVERSAL', label: 'عكس قيد (REVERSAL)' }
          ], uiState.bucket, 'التصنيف')}
        </div>

        <div class="m5a-card">
          <div class="m5a-card-head">
            <h3 class="m5a-card-title">سجل السندات والعمليات المالية (${rows.length})</h3>
            <span class="m5c-muted">الفرع الفعّال: <strong>${esc(P5.util.getBranchName(effectiveBranch))}</strong></span>
          </div>
          <div class="m5a-table-wrap">
            <table class="m5a-table">
              <thead>
                <tr>
                  <th>رقم السند / العملية</th>
                  <th>النوع</th>
                  <th>الحجز / الفاتورة / العميل</th>
                  <th>حساب القناة</th>
                  <th>المرجع الخارجي</th>
                  <th>المبلغ</th>
                  <th>الأثر المحاسبي</th>
                  <th>الحالة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                ${rows.length ? rows.map(op => {
                  const kMeta = KIND_META[op.op_kind] || { ar: op.op_kind, tone: 'muted' };
                  const bMeta = BUCKET_META[op.effect_bucket] || { ar: op.effect_bucket || '—', tone: 'muted' };
                  const sMeta = STATE_META[op.state] || { ar: op.state, tone: 'muted' };
                  const inv = getInvoiceById(op.invoice_id);
                  const acc = P5.accounts.get(op.channel_account_id || op.fund_account_id);
                  const curr = opCurrency(op);
                  const amt = opAmount(op);
                  const cust = getCustomerLabel(op);
                  const rem = op.state === 'POSTED' && op.op_kind === 'CUSTOMER_PAY' && op.effect_bucket === 'UNAPPLIED' ? P5.ops.sourceRemaining(op.id) : null;
                  return `
                    <tr>
                      <td>
                        <div class="m5c-cell-stack">
                          <strong class="m5c-ltr m5c-mono">${esc(op.voucher_no || '—')}</strong>
                          <span class="m5c-muted m5c-ltr m5c-mono">${esc(op.id)}</span>
                        </div>
                      </td>
                      <td>${P5.ui.badge(kMeta.ar, kMeta.tone)}</td>
                      <td>
                        <div class="m5c-cell-stack">
                          <span>${esc(op.booking_id || '—')}${inv ? ` · <span class="m5c-mono">${esc(inv.document_no)}</span>` : ''}</span>
                          <span class="m5c-muted">${esc(cust || P5.util.getBranchName(op.unit_id))}</span>
                        </div>
                      </td>
                      <td>
                        <div class="m5c-cell-stack">
                          <span>${esc(acc ? acc.account_name : (op.channel || '—'))}</span>
                          <span class="m5c-muted m5c-mono">${esc(op.channel || '')}${acc ? ` · ${esc(acc.account_code)}` : ''}</span>
                        </div>
                      </td>
                      <td class="m5c-ltr m5c-mono">${esc(op.external_reference || '—')}</td>
                      <td>
                        <div class="m5c-cell-stack">
                          <strong class="m5c-ltr">${esc(P5.money.fmt(amt, curr))}</strong>
                          ${rem != null && rem !== amt ? `<span class="m5c-muted m5c-ltr">متاح: ${esc(P5.money.fmt(rem, curr))}</span>` : ''}
                        </div>
                      </td>
                      <td>${P5.ui.badge(bMeta.ar, bMeta.tone)}</td>
                      <td>${P5.ui.badge(sMeta.ar, sMeta.tone)}</td>
                      <td>
                        <button type="button" class="m5a-kebab-btn" data-m5c-kb="${esc(op.id)}" aria-label="خيارات">⋮</button>
                      </td>
                    </tr>
                  `;
                }).join('') : `<tr><td colspan="9" class="m5a-empty">لا توجد سندات مطابقة للفلاتر الحالية.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    // Bind actions
    const capBtn = container.querySelector('#m5cCaptureBtn');
    if (capBtn) capBtn.addEventListener('click', () => openCaptureModal(ctx, rerender));

    const resetBtn = container.querySelector('#m5cResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        uiState.search = '';
        uiState.branch = '';
        uiState.currency = 'ALL';
        uiState.channel = 'ALL';
        uiState.state = 'ALL';
        uiState.bucket = 'ALL';
        uiState.quickTab = 'ALL';
        rerender();
      });
    }

    container.querySelectorAll('[data-qtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        uiState.quickTab = btn.getAttribute('data-qtab') || 'ALL';
        rerender();
      });
    });

    const sInput = container.querySelector('#m5cSearch');
    if (sInput) {
      let timer = null;
      sInput.addEventListener('input', () => {
        uiState.search = sInput.value;
        clearTimeout(timer);
        timer = setTimeout(() => {
          const pos = sInput.selectionStart;
          rerender();
          const nextEl = container.querySelector('#m5cSearch');
          if (nextEl) {
            nextEl.focus();
            try { nextEl.setSelectionRange(pos, pos); } catch (_) {}
          }
        }, 160);
      });
    }

    P5.ui.bindDropdowns(container, (id, val) => {
      if (id === 'f_branch') uiState.branch = val;
      else if (id === 'f_currency') uiState.currency = val;
      else if (id === 'f_channel') uiState.channel = val;
      else if (id === 'f_state') uiState.state = val;
      else if (id === 'f_bucket') uiState.bucket = val;
      rerender();
    });

    container.querySelectorAll('[data-m5c-kb]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const opId = btn.getAttribute('data-m5c-kb');
        const op = allReceiptOps.find(o => o.id === opId);
        if (!op) return;
        P5.ui.openKebab(btn, buildKebabItems(op, rerender));
      });
    });
  }

  API.registerScreen(SCREEN_ID, render);
})(window);
