(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P5 = global.MRASIM_P5;
  if (!API || !P5) return;

  const STYLE_ID = 'mrasim-mod-05g-style';
  const PAGE_ID = 'cash-accounts';
  const CURRENCIES = ['YER', 'SAR', 'USD'];
  const TREASURY_KINDS = ['CASH', 'BANK', 'WALLET'];
  const KIND_META = {
    CASH: { label: 'صندوق نقدي', short: 'نقدي', icon: '💵', code: '1010', tone: 'ok' },
    BANK: { label: 'حساب بنكي', short: 'بنكي', icon: '🏦', code: '1020', tone: 'info' },
    WALLET: { label: 'محفظة إلكترونية', short: 'محفظة', icon: '📱', code: '1030', tone: 'warn' }
  };
  const CURR_META = {
    YER: { label: 'ريال يمني', cls: 'm5g-curr-yer' },
    SAR: { label: 'ريال سعودي', cls: 'm5g-curr-sar' },
    USD: { label: 'دولار أمريكي', cls: 'm5g-curr-usd' }
  };
  const OP_KIND_AR = {
    OPENING_BALANCE: 'رصيد افتتاحي',
    CUSTOMER_PAY: 'تحصيل عميل',
    DEPOSIT_IN: 'استلام تأمين',
    APPLY_UNAPPLIED: 'تطبيق رصيد عميل',
    DIRECT_EXPENSE: 'مصروف مباشر',
    CUSTOMER_REFUND: 'استرداد للعميل',
    DEPOSIT_REFUND: 'رد تأمين',
    DEPOSIT_DEDUCT: 'استقطاع ضرر',
    SUPPLIER_PAYOUT: 'سداد مورد',
    SUPPLIER_ADVANCE: 'مقدم مورد',
    ADVANCE_OFFSET: 'مقاصة مقدم',
    INTERNAL_TRANSFER: 'تحويل داخلي',
    STAFF_ADVANCE: 'صرف عهدة',
    STAFF_SETTLEMENT: 'تسوية عهدة',
    MANUAL_ADJUST: 'تسوية يدوية',
    REVERSAL: 'قيد عكسي',
    INVOICE_ISSUE: 'إصدار فاتورة',
    REVENUE_RECOGNIZE: 'اعتراف بإيراد'
  };
  const STATE_META = {
    AWAITING_APPROVAL: { label: 'بانتظار الاعتماد', tone: 'warn' },
    APPROVED: { label: 'معتمد - بانتظار التنفيذ', tone: 'info' },
    EXECUTION_PENDING: { label: 'قيد التنفيذ', tone: 'info' },
    POSTED: { label: 'مُرحّل ومُنفّذ', tone: 'ok' },
    REJECTED: { label: 'مرفوض', tone: 'err' },
    CANCELLED: { label: 'ملغي', tone: 'muted' }
  };

  const uiState = {
    tab: 'accounts',
    branch: '',
    currency: 'ALL',
    kind: 'ALL',
    status: 'ALL',
    search: ''
  };

  const { esc, uid, nowIso, todayIso, normalizeArabic, resolveEffectiveBranch, currentActor, hasPerm, getBranches, getBranchName, getBranchCode, getUserName, logAudit, pushNotification, consumeNavParams, bus } = P5.util;
  const { money, currency, accounts, periodLock, sod, ledger, ops, print, ui } = P5;

  // =========================================================================
  // 1. Scoped Styles (m5g- prefix)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      .m5g-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m5g-ltr { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; display: inline-block; }
      .m5g-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .m5g-title { margin: 0; font-size: 20px; font-weight: 800; color: var(--text, #0f172a); }
      .m5g-sub { margin: 4px 0 0; font-size: 13px; color: var(--text-muted, #64748b); }
      .m5g-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

      /* Isolated Per-Currency KPI Strip */
      .m5g-kpi-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
      @media (max-width: 1080px) { .m5g-kpi-strip { grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); } }
      .m5g-curr-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 16px; padding: 15px 16px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 1px 3px rgba(15,23,42,.05); border-top: 4px solid #cbd5e1; }
      .m5g-curr-card.m5g-curr-yer { border-top-color: #2563eb; background: linear-gradient(180deg, rgba(239,246,255,.55) 0%, #fff 48%); }
      .m5g-curr-card.m5g-curr-sar { border-top-color: #059669; background: linear-gradient(180deg, rgba(236,253,245,.55) 0%, #fff 48%); }
      .m5g-curr-card.m5g-curr-usd { border-top-color: #d97706; background: linear-gradient(180deg, rgba(254,252,232,.65) 0%, #fff 48%); }
      .m5g-cc-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m5g-cc-code { font-size: 13px; font-weight: 800; padding: 3px 10px; border-radius: 999px; letter-spacing: .04em; }
      .m5g-curr-yer .m5g-cc-code { background: #dbeafe; color: #1d4ed8; }
      .m5g-curr-sar .m5g-cc-code { background: #d1fae5; color: #047857; }
      .m5g-curr-usd .m5g-cc-code { background: #fef3c7; color: #92400e; }
      .m5g-cc-label { font-size: 12px; font-weight: 700; color: #475569; }
      .m5g-cc-total { font-size: 22px; font-weight: 900; color: #0f172a; line-height: 1.2; }
      .m5g-cc-total-lbl { font-size: 11.5px; color: #64748b; font-weight: 600; margin-bottom: 2px; }
      .m5g-cc-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding-top: 10px; border-top: 1px dashed #e2e8f0; }
      .m5g-cc-mini-lbl { font-size: 11px; color: #64748b; font-weight: 600; }
      .m5g-cc-mini-val { font-size: 13px; font-weight: 800; color: #0f172a; margin-top: 2px; }

      /* Tabs & Toolbar */
      .m5g-tabs { display: flex; flex-wrap: wrap; gap: 8px; border-bottom: 1px solid var(--border, #e2e8f0); padding-bottom: 10px; }
      .m5g-tab { border: 1px solid var(--border, #e2e8f0); background: #fff; color: #475569; border-radius: 10px; padding: 8px 14px; font-size: 13px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; font-family: inherit; transition: .15s; }
      .m5g-tab:hover { background: #f8fafc; color: #0f172a; }
      .m5g-tab.m5g-active { background: var(--primary, #1e40af); color: #fff; border-color: var(--primary, #1e40af); }
      .m5g-tab-cnt { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: rgba(15,23,42,.08); }
      .m5g-tab.m5g-active .m5g-tab-cnt { background: rgba(255,255,255,.24); color: #fff; }
      .m5g-toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 11px 14px; }
      .m5g-search { flex: 1 1 220px; min-width: 180px; border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 12px; font-size: 13px; font-family: inherit; color: #0f172a; background: #fff; }
      .m5g-search:focus { outline: none; border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,.12); }

      /* Account Cards Grid */
      .m5g-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 14px; }
      .m5g-acc-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 15px 16px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 1px 2px rgba(15,23,42,.04); transition: .15s border-color, .15s box-shadow; }
      .m5g-acc-card:hover { border-color: #93c5fd; box-shadow: 0 6px 18px rgba(15,23,42,.06); }
      .m5g-acc-card.m5g-frozen { background: #f8fafc; border-style: dashed; border-color: #cbd5e1; opacity: .92; }
      .m5g-acc-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .m5g-acc-name { font-size: 14.5px; font-weight: 800; color: #0f172a; margin: 0; line-height: 1.35; }
      .m5g-acc-code { font-size: 11.5px; color: #64748b; font-weight: 700; margin-top: 3px; }
      .m5g-badges { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
      .m5g-bal-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
      .m5g-bal-lbl { font-size: 11px; color: #64748b; font-weight: 600; }
      .m5g-bal-val { font-size: 15.5px; font-weight: 800; color: #0f172a; margin-top: 2px; }
      .m5g-bal-avail { color: #047857; }
      .m5g-bal-low { color: #b91c1c; }
      .m5g-acc-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; font-size: 11.5px; color: #475569; }
      .m5g-lock-chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #fef3c7; color: #92400e; border: 1px solid #fde68a; }
      .m5g-open-chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; }
      .m5g-acc-foot { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 10px; border-top: 1px solid #f1f5f9; }

      /* Wizard */
      .m5g-wiz-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 4px; }
      .m5g-wiz-step { padding: 8px 10px; border-radius: 10px; font-size: 12px; font-weight: 700; text-align: center; background: #f1f5f9; color: #64748b; border: 1px solid #e2e8f0; }
      .m5g-wiz-step.m5g-ws-active { background: #eff6ff; color: #1d4ed8; border-color: #93c5fd; }
      .m5g-wiz-step.m5g-ws-done { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
      .m5g-summary-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 8px; font-size: 12.5px; }
      .m5g-summary-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .m5g-sod-chain { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; font-size: 11.5px; }
      .m5g-sod-cell { padding: 7px 9px; border-radius: 10px; border: 1px solid #e2e8f0; background: #fff; }
      .m5g-sod-cell strong { display: block; color: #475569; font-size: 11px; margin-bottom: 2px; }
      .m5g-stmt-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
      @media (max-width: 600px) { .m5g-stmt-kpis { grid-template-columns: repeat(2, 1fr); } }
      .m5g-stmt-kpi { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 10px; }
      .m5g-stmt-kpi span { display: block; font-size: 11px; color: #64748b; font-weight: 600; }
      .m5g-stmt-kpi strong { display: block; font-size: 13.5px; color: #0f172a; margin-top: 2px; }
      .m5g-immutable { background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 11px; font-size: 12.5px; font-weight: 700; display: flex; align-items: center; justify-content: space-between; }
    `;
    document.head.appendChild(st);
  }

  // =========================================================================
  // 2. Data Helpers
  // =========================================================================
  function getTreasuryAccounts(filter) {
    return accounts.list(Object.assign({ treasuryOnly: true }, filter || {}));
  }

  function getTransfers(unitId) {
    const db = API.db.getAll();
    const list = Array.isArray(db.financial_operations) ? db.financial_operations : [];
    return list
      .filter(op => op.op_kind === 'INTERNAL_TRANSFER')
      .filter(op => {
        if (!unitId || unitId === 'ALL') return true;
        const src = accounts.get(op.fund_account_id);
        const dst = accounts.get(op.target_account_id);
        return op.unit_id === unitId || (src && src.unit_id === unitId) || (dst && dst.unit_id === unitId);
      })
      .sort((a, b) => String(b.created_at || b.posted_at || '').localeCompare(String(a.created_at || a.posted_at || '')));
  }

  function getPendingTransfers(unitId) {
    return getTransfers(unitId).filter(op =>
      op.state === 'AWAITING_APPROVAL' || op.state === 'APPROVED' || op.state === 'EXECUTION_PENDING'
    );
  }

  function getLastClosedInfo(accountId) {
    const ranges = periodLock.getClosedRanges(accountId);
    if (!ranges.length) return null;
    ranges.sort((a, b) => String(b.to || '').localeCompare(String(a.to || '')));
    return ranges[0];
  }

  function computeCurrencySummary(curr, unitId) {
    const accs = getTreasuryAccounts({ unit_id: unitId, currency_code: curr });
    let totalU = 0;
    let cashU = 0;
    let bankWalletU = 0;
    accs.forEach(a => {
      const balU = money.toUnits(accounts.getBalance(a.id));
      totalU += balU;
      if (a.account_kind === 'CASH') cashU += balU;
      else bankWalletU += balU;
    });
    const pending = getPendingTransfers(unitId).filter(op => String(op.settlement_currency || op.currency_code || '').toUpperCase() === curr);
    const pendingU = pending.reduce((s, op) => s + money.toUnits(op.settlement_amount != null ? op.settlement_amount : op.amount), 0);
    return {
      currency: curr,
      accountCount: accs.length,
      total: money.fromUnits(totalU),
      cash: money.fromUnits(cashU),
      bankWallet: money.fromUnits(bankWalletU),
      pendingCount: pending.length,
      pendingAmount: money.fromUnits(pendingU)
    };
  }

  function showRuleError(res, fallbackTitle) {
    const code = res && res.code ? `[${res.code}] ` : '';
    ui.toast(`${code}${(res && res.error) || fallbackTitle || 'تعذر تنفيذ العملية.'}`, 'error');
  }

  function assertTreasuryTransferRules(srcAcc, dstAcc, amount, transferDate) {
    if (!srcAcc || !dstAcc) {
      return { ok: false, code: 422, error: 'يجب اختيار حساب المصدر وحساب الوجهة.' };
    }
    if (srcAcc.id === dstAcc.id) {
      return { ok: false, code: 422, error: 'لا يمكن التحويل من الحساب إلى نفسه (المصدر يجب أن يختلف عن الوجهة).' };
    }
    const cCheck = currency.assertSame(
      srcAcc.currency_code,
      dstAcc.currency_code,
      `ممنوع التحويل بين عملتين مختلفتين (${srcAcc.currency_code} ← ${dstAcc.currency_code}). التحويل الداخلي بنفس العملة فقط.`
    );
    if (!cCheck.ok) return cCheck;

    if (srcAcc.state !== 'ACTIVE') {
      return { ok: false, code: 409, error: `حساب المصدر (${srcAcc.account_code}) مجمد أو غير نشط (${srcAcc.state}).` };
    }
    if (dstAcc.state !== 'ACTIVE') {
      return { ok: false, code: 409, error: `حساب الوجهة (${dstAcc.account_code}) مجمد أو غير نشط (${dstAcc.state}).` };
    }
    if (!money.isValidPositive(amount)) {
      return { ok: false, code: 422, error: 'يجب إدخال مبلغ تحويل موجب وصالح.' };
    }
    const dateVal = transferDate || todayIso();
    const lockCheck = periodLock.assertOpen([srcAcc.id, dstAcc.id], dateVal);
    if (!lockCheck.ok) return lockCheck;

    const balCheck = accounts.assertSufficientBalance(srcAcc.id, srcAcc.currency_code, amount);
    if (!balCheck.ok) return balCheck;

    return { ok: true, currency: srcAcc.currency_code, available: balCheck.available };
  }

  // =========================================================================
  // 3. Domain Actions (Account CRUD, Freeze/Activate, Transfers SoD)
  // =========================================================================
  function createAccountAction(payload) {
    const unitId = payload.unit_id;
    const kind = String(payload.account_kind || '').toUpperCase();
    const curr = String(payload.currency_code || '').toUpperCase();
    const name = String(payload.account_name || '').trim();
    const code = String(payload.account_code || '').trim().toUpperCase();
    const ref = String(payload.display_reference || '').trim();
    const openBalRaw = payload.opening_balance;

    if (!TREASURY_KINDS.includes(kind)) return { ok: false, code: 422, error: 'نوع الحساب يجب أن يكون CASH أو BANK أو WALLET.' };
    if (!currency.isSupported(curr)) return { ok: false, code: 422, error: 'رمز العملة غير مدعوم.' };
    if (!unitId || unitId === 'ALL') return { ok: false, code: 422, error: 'يجب تحديد الفرع.' };
    if (!name) return { ok: false, code: 422, error: 'اسم الحساب مطلوب.' };
    if (!code) return { ok: false, code: 422, error: 'رمز الحساب المحاسبي مطلوب.' };

    const db = API.db.getAll();
    const list = Array.isArray(db.financial_accounts) ? db.financial_accounts.slice() : [];
    if (list.some(a => String(a.account_code || '').toUpperCase() === code)) {
      return { ok: false, code: 409, error: `رمز الحساب (${code}) مستخدم بالفعل لحساب آخر.` };
    }

    const bCode = getBranchCode(unitId);
    const accId = `ACC-${kind.slice(0, 4)}-${bCode}-${curr}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    const newAcc = {
      id: accId,
      unit_id: unitId,
      account_code: code,
      account_name: name,
      account_kind: kind,
      currency_code: curr,
      state: 'ACTIVE',
      display_reference: ref,
      row_version: 1,
      created_at: nowIso(),
      created_actor: currentActor().userId
    };
    list.push(newAcc);
    API.db.set('financial_accounts', list);

    let openingJournalId = null;
    const openVal = Number(String(openBalRaw || '').replace(/,/g, '').trim());
    if (Number.isFinite(openVal) && openVal > 0) {
      const equityAcc = accounts.ensureSystemAccount(unitId, 'OPENING_EQUITY', curr);
      const jRes = ledger.postJournal({
        operation_id: uid('OPN'),
        op_kind: 'OPENING_BALANCE',
        unit_id: unitId,
        currency_code: curr,
        posted_at: (payload.opening_date || todayIso()) + 'T09:00:00Z',
        idempotency_key: `OPEN-${accId}`,
        description: `رصيد افتتاحي للحساب ${name} (${code})`,
        lines: [
          { account_id: accId, direction: 'DEBIT', amount: openVal, description: `إثبات رصيد افتتاحي - ${code}` },
          { account_id: equityAcc.id, direction: 'CREDIT', amount: openVal, description: `مقابل رصيد افتتاحي (3010) - ${code}` }
        ]
      });
      if (!jRes.ok) {
        // Rollback newly added account if opening balance journal failed
        API.db.set('financial_accounts', list.filter(x => x.id !== accId));
        return jRes;
      }
      openingJournalId = jRes.journal_id;
    }

    logAudit('treasury.account.created', 'financial_account', accId, { code, kind, curr, unitId, openingJournalId });
    return { ok: true, account: newAcc, opening_journal_id: openingJournalId };
  }

  function updateAccountAction(accountId, payload) {
    const db = API.db.getAll();
    const list = Array.isArray(db.financial_accounts) ? db.financial_accounts.slice() : [];
    const idx = list.findIndex(a => a.id === accountId);
    if (idx < 0) return { ok: false, code: 404, error: 'الحساب غير موجود.' };
    const cur = list[idx];

    if (payload.currency_code != null && String(payload.currency_code).toUpperCase() !== String(cur.currency_code).toUpperCase()) {
      return { ok: false, code: 409, error: 'عملة الحساب غير قابلة للتعديل بعد الإنشاء للحفاظ على سلامة القيود المحاسبية.' };
    }
    if (payload.account_code != null && String(payload.account_code).trim().toUpperCase() !== String(cur.account_code).toUpperCase()) {
      return { ok: false, code: 409, error: 'رمز الحساب غير قابل للتعديل بعد الإنشاء.' };
    }

    const name = String(payload.account_name || '').trim();
    if (!name) return { ok: false, code: 422, error: 'اسم الحساب مطلوب.' };

    const updated = Object.assign({}, cur, {
      account_name: name,
      display_reference: String(payload.display_reference != null ? payload.display_reference : (cur.display_reference || '')).trim(),
      updated_at: nowIso(),
      updated_actor: currentActor().userId,
      row_version: (cur.row_version || 1) + 1
    });
    list[idx] = updated;
    API.db.set('financial_accounts', list);
    logAudit('treasury.account.updated', 'financial_account', accountId, { name: updated.account_name, display_reference: updated.display_reference });
    return { ok: true, account: updated };
  }

  function toggleAccountStateAction(accountId) {
    const db = API.db.getAll();
    const list = Array.isArray(db.financial_accounts) ? db.financial_accounts.slice() : [];
    const idx = list.findIndex(a => a.id === accountId);
    if (idx < 0) return { ok: false, code: 404, error: 'الحساب غير موجود.' };
    const cur = list[idx];
    const nextState = cur.state === 'ACTIVE' ? 'FROZEN' : 'ACTIVE';
    list[idx] = Object.assign({}, cur, {
      state: nextState,
      updated_at: nowIso(),
      updated_actor: currentActor().userId,
      row_version: (cur.row_version || 1) + 1
    });
    API.db.set('financial_accounts', list);
    logAudit('treasury.account.state_changed', 'financial_account', accountId, { from: cur.state, to: nextState });
    return { ok: true, account: list[idx] };
  }

  function submitTransferAction(payload) {
    const src = accounts.get(payload.source_account_id);
    const dst = accounts.get(payload.target_account_id);
    const amount = Number(String(payload.amount || '').replace(/,/g, '').trim());
    const transferDate = payload.transfer_date || todayIso();
    const reason = String(payload.reason || '').trim();

    if (!reason) return { ok: false, code: 422, error: 'يجب كتابة سبب / بيان التحويل الداخلي.' };
    const check = assertTreasuryTransferRules(src, dst, amount, transferDate);
    if (!check.ok) return check;

    const actor = currentActor();
    const db = API.db.getAll();
    const allOps = Array.isArray(db.financial_operations) ? db.financial_operations.slice() : [];
    const opId = uid('OP-TRN');
    const op = {
      id: opId,
      unit_id: src.unit_id,
      op_kind: 'INTERNAL_TRANSFER',
      state: 'AWAITING_APPROVAL',
      channel: dst.account_kind === 'CASH' ? 'CASH' : 'BANK',
      fund_account_id: src.id,
      channel_account_id: src.id,
      target_account_id: dst.id,
      source_account_code: src.account_code,
      target_account_code: dst.account_code,
      amount: money.fromUnits(money.toUnits(amount)),
      currency_code: src.currency_code,
      settlement_amount: money.fromUnits(money.toUnits(amount)),
      settlement_currency: src.currency_code,
      effect_bucket: 'TREASURY',
      transfer_date: transferDate,
      reason,
      external_reference: String(payload.reference || '').trim(),
      requested_by_user_id: actor.userId,
      created_actor: actor.userId,
      created_at: nowIso(),
      digest: sod.computeDigest({ op_kind: 'INTERNAL_TRANSFER', src: src.id, dst: dst.id, curr: src.currency_code, amount: money.toUnits(amount), transferDate }),
      row_version: 1
    };
    allOps.unshift(op);
    API.db.set('financial_operations', allOps);
    logAudit('treasury.transfer.requested', 'financial_operation', opId, { src: src.account_code, dst: dst.account_code, amount: op.amount, curr: op.currency_code });
    pushNotification('طلب تحويل داخلي جديد', `${money.fmt(op.amount, op.currency_code)} من ${src.account_code} إلى ${dst.account_code} بانتظار الاعتماد`, 'info', PAGE_ID);
    return { ok: true, op };
  }

  function approveTransferAction(opId) {
    const db = API.db.getAll();
    const allOps = Array.isArray(db.financial_operations) ? db.financial_operations.slice() : [];
    const idx = allOps.findIndex(o => o.id === opId);
    if (idx < 0) return { ok: false, code: 404, error: 'طلب التحويل غير موجود.' };
    const op = allOps[idx];
    if (op.state !== 'AWAITING_APPROVAL') return { ok: false, code: 409, error: `لا يمكن اعتماد طلب بحالة (${op.state}).` };

    const sodCheck = sod.assertReviewer(op);
    if (!sodCheck.ok) return sodCheck;

    const src = accounts.get(op.fund_account_id);
    const dst = accounts.get(op.target_account_id);
    const cCheck = currency.assertSame(src && src.currency_code, dst && dst.currency_code, 'عملتا المصدر والوجهة غير متطابقتين.');
    if (!cCheck.ok) return cCheck;
    const lockCheck = periodLock.assertOpen([op.fund_account_id, op.target_account_id], op.transfer_date || todayIso());
    if (!lockCheck.ok) return lockCheck;

    const actor = currentActor();
    allOps[idx] = Object.assign({}, op, {
      state: 'APPROVED',
      decided_by_user_id: actor.userId,
      reviewer_user_id: actor.userId,
      decided_at: nowIso(),
      row_version: (op.row_version || 1) + 1
    });
    API.db.set('financial_operations', allOps);
    logAudit('treasury.transfer.approved', 'financial_operation', opId, { reviewer: actor.userId });
    return { ok: true, op: allOps[idx] };
  }

  function rejectTransferAction(opId, reasonText) {
    const db = API.db.getAll();
    const allOps = Array.isArray(db.financial_operations) ? db.financial_operations.slice() : [];
    const idx = allOps.findIndex(o => o.id === opId);
    if (idx < 0) return { ok: false, code: 404, error: 'طلب التحويل غير موجود.' };
    const op = allOps[idx];
    if (op.state !== 'AWAITING_APPROVAL' && op.state !== 'APPROVED') return { ok: false, code: 409, error: `لا يمكن رفض طلب بحالة (${op.state}).` };

    const sodCheck = sod.assertReviewer(op);
    if (!sodCheck.ok) return sodCheck;

    const actor = currentActor();
    allOps[idx] = Object.assign({}, op, {
      state: 'REJECTED',
      decided_by_user_id: actor.userId,
      reviewer_user_id: actor.userId,
      reject_reason: String(reasonText || '').trim() || 'مرفوض من المراجع',
      decided_at: nowIso(),
      row_version: (op.row_version || 1) + 1
    });
    API.db.set('financial_operations', allOps);
    logAudit('treasury.transfer.rejected', 'financial_operation', opId, { reason: allOps[idx].reject_reason });
    return { ok: true, op: allOps[idx] };
  }

  function executeTransferAction(opId) {
    const db = API.db.getAll();
    const allOps = Array.isArray(db.financial_operations) ? db.financial_operations.slice() : [];
    const idx = allOps.findIndex(o => o.id === opId);
    if (idx < 0) return { ok: false, code: 404, error: 'طلب التحويل غير موجود.' };
    const op = allOps[idx];
    if (op.state !== 'APPROVED') return { ok: false, code: 409, error: 'يجب اعتماد التحويل أولاً من مراجع مستقل قبل التنفيذ.' };

    const sodCheck = sod.assertExecutor(op);
    if (!sodCheck.ok) return sodCheck;

    const src = accounts.get(op.fund_account_id);
    const dst = accounts.get(op.target_account_id);
    if (!src || !dst) return { ok: false, code: 409, error: 'أحد حسابي التحويل غير موجود.' };
    if (src.id === dst.id) return { ok: false, code: 422, error: 'المصدر يساوي الوجهة.' };
    if (src.state !== 'ACTIVE' || dst.state !== 'ACTIVE') return { ok: false, code: 409, error: 'يجب أن يكون الحسابان في حالة ACTIVE.' };

    const curr = op.settlement_currency || op.currency_code;
    const amt = op.settlement_amount != null ? op.settlement_amount : op.amount;
    const cCheck = currency.assertSame(src.currency_code, dst.currency_code, 'يمنع التحويل بين عملتين مختلفتين.');
    if (!cCheck.ok) return cCheck;
    const cCheck2 = currency.assertSame(src.currency_code, curr, 'عملة العملية تختلف عن عملة الحساب.');
    if (!cCheck2.ok) return cCheck2;

    const postDate = (op.transfer_date || todayIso()) + 'T12:00:00Z';
    const lockCheck = periodLock.assertOpen([src.id, dst.id], postDate);
    if (!lockCheck.ok) return lockCheck;

    // Exclude this op's own reservation when checking available balance at execution time
    const ledgerBal = accounts.getBalance(src.id);
    const totalReserved = accounts.getReservedOutflow(src.id);
    const otherReserved = Math.max(0, money.sub(totalReserved, amt));
    const effectiveAvail = money.sub(ledgerBal, otherReserved);
    if (money.toUnits(amt) > money.toUnits(effectiveAvail)) {
      return {
        ok: false,
        code: 409,
        error: `رصيد المصدر (${src.account_code}) غير كافٍ للتنفيذ: المطلوب ${money.fmt(amt, curr)} والمتاح الفعلي ${money.fmt(effectiveAvail, curr)}.`
      };
    }

    const actor = currentActor();
    const voucherNo = ops.nextDocNo('ITR', src.unit_id);
    const jRes = ledger.postJournal({
      operation_id: op.id,
      op_kind: 'INTERNAL_TRANSFER',
      unit_id: src.unit_id,
      currency_code: curr,
      posted_at: postDate,
      idempotency_key: `ITR-EXEC-${op.id}`,
      description: `تحويل داخلي ${voucherNo}: من ${src.account_code} إلى ${dst.account_code} — ${op.reason || ''}`,
      actor,
      lines: [
        { account_id: dst.id, direction: 'DEBIT', amount: amt, description: `وارد تحويل داخلي من ${src.account_code}` },
        { account_id: src.id, direction: 'CREDIT', amount: amt, description: `صادر تحويل داخلي إلى ${dst.account_code}` }
      ]
    });
    if (!jRes.ok) return jRes;

    allOps[idx] = Object.assign({}, op, {
      state: 'POSTED',
      voucher_no: voucherNo,
      journal_id: jRes.journal_id,
      executed_by_user_id: actor.userId,
      posted_at: nowIso(),
      row_version: (op.row_version || 1) + 1
    });
    API.db.set('financial_operations', allOps);
    logAudit('treasury.transfer.executed', 'financial_operation', opId, { voucherNo, journal_id: jRes.journal_id, amount: amt, curr });
    pushNotification('تم تنفيذ تحويل داخلي', `سند ${voucherNo}: ${money.fmt(amt, curr)} من ${src.account_code} إلى ${dst.account_code}`, 'success', PAGE_ID);
    return { ok: true, op: allOps[idx], journal_id: jRes.journal_id, voucher_no: voucherNo };
  }

  // =========================================================================
  // 4. Print Helpers (A4 Arabic Statement & Transfer Voucher)
  // =========================================================================
  function printAccountStatement(accountId, from, to) {
    const stmt = ledger.accountStatement(accountId, from, to);
    const acc = stmt.account;
    if (!acc) return;
    const km = KIND_META[acc.account_kind] || { label: acc.account_kind };
    const closedRanges = periodLock.getClosedRanges(acc.id);
    const summaryHtml = `
      <div class="m5g-stmt-kpis" style="margin-bottom:12px;">
        <div class="m5g-stmt-kpi"><span>رصيد افتتاحي</span><strong class="m5g-ltr">${esc(money.fmt(stmt.opening, acc.currency_code))}</strong></div>
        <div class="m5g-stmt-kpi"><span>إجمالي المدين</span><strong class="m5g-ltr">${esc(money.fmt(stmt.total_dr, acc.currency_code))}</strong></div>
        <div class="m5g-stmt-kpi"><span>إجمالي الدائن</span><strong class="m5g-ltr">${esc(money.fmt(stmt.total_cr, acc.currency_code))}</strong></div>
        <div class="m5g-stmt-kpi"><span>الرصيد الختامي</span><strong class="m5g-ltr">${esc(money.fmt(stmt.closing, acc.currency_code))}</strong></div>
      </div>
      ${closedRanges.length ? `<div style="font-size:11.5px;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:7px 10px;margin-bottom:10px;">
        <strong>الفترات المغلقة بكشوف إقفال معتمدة:</strong>
        ${closedRanges.map(r => `<span class="m5g-ltr">${esc(r.doc_no)} (${esc(String(r.from || '').slice(0, 10))} → ${esc(String(r.to || '').slice(0, 10))})</span>`).join(' · ')}
      </div>` : ''}
    `;
    const rows = stmt.rows.map(r => [
      `<span class="m5g-ltr">${esc(String(r.posted_at || '').slice(0, 10))}</span>`,
      `<span class="m5g-ltr">${esc(r.journal_id || r.operation_id)}</span>`,
      esc(OP_KIND_AR[r.op_kind] || r.op_kind),
      `${esc(r.description || '—')}${r.locked_doc_no ? ` <small style="color:#92400e;">[مقفلة: ${esc(r.locked_doc_no)}]</small>` : ''}`,
      r.direction === 'DEBIT' ? `<span class="m5g-ltr">${esc(money.fmt(r.amount, acc.currency_code))}</span>` : '—',
      r.direction === 'CREDIT' ? `<span class="m5g-ltr">${esc(money.fmt(r.amount, acc.currency_code))}</span>` : '—',
      `<strong><span class="m5g-ltr">${esc(money.fmt(r.running_balance, acc.currency_code))}</span></strong>`
    ]);
    const html = print.renderVoucherHtml({
      title: `كشف حساب خزينة / ${km.label}`,
      branch: getBranchName(acc.unit_id),
      docNo: acc.account_code,
      date: todayIso(),
      currency: `${acc.currency_code} (${(CURR_META[acc.currency_code] || {}).label || ''})`,
      meta: [
        { label: 'اسم الحساب', value: acc.account_name },
        { label: 'الرمز المحاسبي', value: acc.account_code },
        { label: 'المرجع / الرقم', value: acc.display_reference || '—' },
        { label: 'نطاق الفترة', value: `${from || 'البداية'} → ${to || 'اليوم'}` },
        { label: 'حالة الحساب', value: acc.state === 'ACTIVE' ? 'نشط (ACTIVE)' : 'مجمد (FROZEN)' },
        { label: 'طُبع بواسطة', value: currentActor().name }
      ],
      summaryHtml,
      columns: ['التاريخ', 'القيد', 'النوع', 'البيان', 'مدين (+)', 'دائن (−)', 'الرصيد المتحرك'],
      rows,
      footerNote: 'صدر هذا الكشف آلياً من نظام مراسيم المالي وفق نظام القيد المزدوج مع عزل العملات.',
      signatures: ['أمين الصندوق / المحاسب', 'المراجع المستقل', 'اعتماد الإدارة المالية']
    });
    print.printHtml(html, `معاينة طباعة كشف حساب: ${acc.account_code}`);
  }

  function printTransferVoucher(op) {
    const src = accounts.get(op.fund_account_id);
    const dst = accounts.get(op.target_account_id);
    const curr = op.settlement_currency || op.currency_code;
    const amt = op.settlement_amount != null ? op.settlement_amount : op.amount;
    const html = print.renderVoucherHtml({
      title: 'سند تحويل داخلي بين الحسابات (بنفس العملة)',
      branch: getBranchName(op.unit_id),
      docNo: op.voucher_no || op.id,
      date: String(op.transfer_date || op.posted_at || todayIso()).slice(0, 10),
      currency: curr,
      meta: [
        { label: 'الحساب المصدر (دائن)', value: src ? `${src.account_name} (${src.account_code})` : op.fund_account_id },
        { label: 'الحساب الوجهة (مدين)', value: dst ? `${dst.account_name} (${dst.account_code})` : op.target_account_id },
        { label: 'المبلغ المحوّل', value: money.fmt(amt, curr) },
        { label: 'الحالة', value: (STATE_META[op.state] || { label: op.state }).label },
        { label: 'مُعدّ الطلب', value: getUserName(op.requested_by_user_id || op.created_actor) },
        { label: 'المراجع المستقل', value: getUserName(op.decided_by_user_id || op.reviewer_user_id) },
        { label: 'المنفّذ', value: getUserName(op.executed_by_user_id) },
        { label: 'رقم القيد', value: op.journal_id || 'لم يُرحّل بعد' }
      ],
      columns: ['الحساب', 'الرمز', 'الجانب', 'المبلغ', 'البيان'],
      rows: [
        [esc(dst ? dst.account_name : op.target_account_id), `<span class="m5g-ltr">${esc(dst ? dst.account_code : '—')}</span>`, 'مدين (DR)', `<span class="m5g-ltr">${esc(money.fmt(amt, curr))}</span>`, esc(op.reason || 'تحويل داخلي وارد')],
        [esc(src ? src.account_name : op.fund_account_id), `<span class="m5g-ltr">${esc(src ? src.account_code : '—')}</span>`, 'دائن (CR)', `<span class="m5g-ltr">${esc(money.fmt(amt, curr))}</span>`, esc(op.reason || 'تحويل داخلي صادر')]
      ],
      footerNote: `البيان: ${op.reason || '—'}${op.external_reference ? ' · مرجع خارجي: ' + op.external_reference : ''}`,
      signatures: ['المُعدّ (طلب التحويل)', 'المراجع المستقل (اعتماد)', 'المنفّذ (ترحيل)']
    });
    print.printHtml(html, `سند تحويل داخلي: ${op.voucher_no || op.id}`);
  }

  // =========================================================================
  // 5. Modals & Drawers
  // =========================================================================
  function openAccountModal(existingAcc, defaultBranch, onSaved) {
    const isEdit = !!existingAcc;
    const branches = getBranches();
    const curBranch = isEdit ? existingAcc.unit_id : (defaultBranch && defaultBranch !== 'ALL' ? defaultBranch : (branches[0] ? branches[0].id : 'BR-SAN'));
    const curKind = isEdit ? existingAcc.account_kind : 'CASH';
    const curCurr = isEdit ? existingAcc.currency_code : 'YER';

    const branchOpts = branches.map(b => ({ value: b.id, label: b.name || b.label || b.id, meta: b.code || b.id }));
    const kindOpts = TREASURY_KINDS.map(k => ({ value: k, label: `${KIND_META[k].icon} ${KIND_META[k].label}`, meta: KIND_META[k].code }));
    const currOpts = CURRENCIES.map(c => ({ value: c, label: `${c} — ${CURR_META[c].label}` }));

    const suggestedCode = () => {
      const kCode = (KIND_META[curKind] || KIND_META.CASH).code;
      const bCode = getBranchCode(curBranch);
      return `${kCode}-${bCode}-${curCurr}-02`;
    };

    ui.openModal({
      title: isEdit ? `تعديل حساب خزينة: ${existingAcc.account_code}` : 'إنشاء صندوق / حساب خزينة جديد',
      size: 'md',
      bodyHtml: `
        ${isEdit ? `<div class="m5a-banner m5a-banner-info">🔒 عملة الحساب ورمز الحساب غير قابلين للتعديل بعد الإنشاء (محمي برمز 409) للحفاظ على سلامة القيود المحاسبية.</div>` : ''}
        <div class="m5a-grid-2">
          <div class="m5a-field">
            <label class="m5a-label">الفرع</label>
            ${isEdit
              ? `<div class="m5g-immutable"><span>${esc(getBranchName(curBranch))}</span><span class="m5g-ltr">${esc(curBranch)}</span></div>`
              : ui.ddHtml('accBranch', branchOpts, curBranch, 'اختر الفرع')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">نوع الحساب</label>
            ${isEdit
              ? `<div class="m5g-immutable"><span>${esc((KIND_META[curKind] || { label: curKind }).label)}</span><span class="m5g-ltr">${esc(curKind)}</span></div>`
              : ui.ddHtml('accKind', kindOpts, curKind, 'اختر النوع')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">العملة (أحادية - غير قابلة للتعديل)</label>
            ${isEdit
              ? `<div class="m5g-immutable"><span>${esc(curCurr)} — ${esc((CURR_META[curCurr] || {}).label || '')}</span><span>🔒</span></div>`
              : ui.ddHtml('accCurr', currOpts, curCurr, 'اختر العملة')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">رمز الحساب المحاسبي (Code)</label>
            ${isEdit
              ? `<div class="m5g-immutable"><span class="m5g-ltr">${esc(existingAcc.account_code)}</span><span>🔒</span></div>`
              : `<input type="text" class="m5a-input m5g-ltr" id="m5gAccCode" value="${esc(suggestedCode())}" placeholder="1010-SAN-YER-02" />`}
          </div>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">اسم الصندوق / الحساب</label>
          <input type="text" class="m5a-input" id="m5gAccName" value="${esc(isEdit ? existingAcc.account_name : '')}" placeholder="مثال: صندوق المبيعات المسائية - صنعاء" />
        </div>
        <div class="m5a-field">
          <label class="m5a-label">المرجع / رقم الحساب المختصر (اختياري)</label>
          <input type="text" class="m5a-input" id="m5gAccRef" value="${esc(isEdit ? (existingAcc.display_reference || '') : '')}" placeholder="مثال: KRM-••••-4490 أو خزينة 2" />
        </div>
        ${!isEdit ? `
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px;">
            <div style="font-size:12.5px;font-weight:800;color:#0f172a;">قيد الرصيد الافتتاحي (اختياري)</div>
            <div style="font-size:11.5px;color:#64748b;">عند إدخال مبلغ موجب سيتم ترحيل قيد مزدوج: مدين (الحساب الجديد) / دائن (3010 الأرصدة الافتتاحية وحقوق الملكية).</div>
            <div class="m5a-grid-2">
              <div class="m5a-field">
                <label class="m5a-label">الرصيد الافتتاحي</label>
                <input type="number" step="0.01" min="0" class="m5a-input m5g-ltr" id="m5gAccOpenBal" placeholder="0" />
              </div>
              <div class="m5a-field">
                <label class="m5a-label">تاريخ القيد الافتتاحي</label>
                <input type="date" class="m5a-input m5g-ltr" id="m5gAccOpenDate" value="${esc(todayIso())}" />
              </div>
            </div>
          </div>
        ` : ''}
        <div id="m5gAccErr"></div>
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5gAccSaveBtn">${isEdit ? 'حفظ التعديلات' : 'إنشاء الحساب'}</button>
      `,
      onMount(el, close) {
        const vals = { branch: curBranch, kind: curKind, curr: curCurr };
        ui.bindDropdowns(el, (id, val) => {
          if (id === 'accBranch') vals.branch = val;
          if (id === 'accKind') vals.kind = val;
          if (id === 'accCurr') vals.curr = val;
          if (!isEdit) {
            const codeEl = el.querySelector('#m5gAccCode');
            if (codeEl) {
              const kCode = (KIND_META[vals.kind] || KIND_META.CASH).code;
              const bCode = getBranchCode(vals.branch);
              codeEl.value = `${kCode}-${bCode}-${vals.curr}-02`;
            }
          }
        });
        const saveBtn = el.querySelector('#m5gAccSaveBtn');
        const errEl = el.querySelector('#m5gAccErr');
        if (saveBtn) {
          saveBtn.addEventListener('click', () => {
            errEl.innerHTML = '';
            let res;
            if (isEdit) {
              res = updateAccountAction(existingAcc.id, {
                account_name: (el.querySelector('#m5gAccName') || {}).value,
                display_reference: (el.querySelector('#m5gAccRef') || {}).value
              });
            } else {
              res = createAccountAction({
                unit_id: vals.branch,
                account_kind: vals.kind,
                currency_code: vals.curr,
                account_code: (el.querySelector('#m5gAccCode') || {}).value,
                account_name: (el.querySelector('#m5gAccName') || {}).value,
                display_reference: (el.querySelector('#m5gAccRef') || {}).value,
                opening_balance: (el.querySelector('#m5gAccOpenBal') || {}).value,
                opening_date: (el.querySelector('#m5gAccOpenDate') || {}).value
              });
            }
            if (!res.ok) {
              errEl.innerHTML = `<div class="m5a-banner m5a-banner-err">⚠️ [${esc(res.code || 422)}] ${esc(res.error)}</div>`;
              return;
            }
            ui.toast(
              isEdit
                ? 'تم تحديث بيانات الحساب بنجاح.'
                : `تم إنشاء الحساب ${res.account.account_code}${res.opening_journal_id ? ' وترحيل القيد الافتتاحي ' + res.opening_journal_id : ''}.`,
              'success'
            );
            close();
            if (typeof onSaved === 'function') onSaved();
          });
        }
      }
    });
  }

  function openTransferWizard(presetSourceId, onDone) {
    const allTreasury = getTreasuryAccounts();
    const state = {
      step: 1,
      sourceId: presetSourceId || (allTreasury.find(a => a.state === 'ACTIVE') || {}).id || '',
      targetId: '',
      amount: '',
      transferDate: todayIso(),
      reason: '',
      reference: '',
      error: ''
    };
    const defaultDst = allTreasury.find(a => a.id !== state.sourceId && state.sourceId && a.currency_code === (accounts.get(state.sourceId) || {}).currency_code && a.state === 'ACTIVE');
    if (defaultDst) state.targetId = defaultDst.id;

    const drawer = ui.openDrawer({
      title: 'معالج التحويل الداخلي (بنفس العملة فقط)',
      bodyHtml: '<div id="m5gWizMount"></div>',
      footerHtml: '<div id="m5gWizFoot" style="display:flex;gap:8px;width:100%;justify-content:flex-end;"></div>',
      onMount(el, close) {
        const mount = el.querySelector('#m5gWizMount');
        const foot = el.querySelector('#m5gWizFoot');

        function renderWiz() {
          const src = accounts.get(state.sourceId);
          const dst = accounts.get(state.targetId);
          const srcOpts = allTreasury.map(a => ({
            value: a.id,
            label: `${a.account_name} (${a.currency_code})`,
            meta: `${a.state === 'ACTIVE' ? money.fmt(accounts.getAvailableBalance(a.id), a.currency_code) : 'مجمد'}`
          }));
          const dstOpts = allTreasury.map(a => ({
            value: a.id,
            label: `${a.account_name} (${a.currency_code})`,
            meta: `${getBranchName(a.unit_id)} · ${a.state === 'ACTIVE' ? 'نشط' : 'مجمد'}`
          }));
          const crossCurrency = src && dst && src.currency_code !== dst.currency_code;
          const sameAcc = src && dst && src.id === dst.id;
          const srcAvail = src ? accounts.getAvailableBalance(src.id) : 0;
          const srcBal = src ? accounts.getBalance(src.id) : 0;
          const srcLock = src ? periodLock.isLocked(src.id, state.transferDate) : null;
          const dstLock = dst ? periodLock.isLocked(dst.id, state.transferDate) : null;

          let body = `
            <div class="m5g-wiz-steps">
              <div class="m5g-wiz-step ${state.step === 1 ? 'm5g-ws-active' : (state.step > 1 ? 'm5g-ws-done' : '')}">1. الحسابان والعملة</div>
              <div class="m5g-wiz-step ${state.step === 2 ? 'm5g-ws-active' : (state.step > 2 ? 'm5g-ws-done' : '')}">2. المبلغ والتاريخ</div>
              <div class="m5g-wiz-step ${state.step === 3 ? 'm5g-ws-active' : ''}">3. المراجعة والإرسال</div>
            </div>
            <div class="m5a-banner m5a-banner-info">🛡️ يخضع التحويل الداخلي لرقابة 3 أطراف مستقلين (SoD): مُعدّ الطلب ← مراجع مستقل ← منفّذ الترحيل. يُمنع خلط العملات (422).</div>
          `;

          if (state.step === 1) {
            body += `
              <div class="m5a-field">
                <label class="m5a-label">الحساب المصدر (الدائن CR عند التنفيذ)</label>
                ${ui.ddHtml('wizSrc', srcOpts, state.sourceId, 'اختر حساب المصدر')}
              </div>
              ${src ? `<div class="m5g-summary-box">
                <div class="m5g-summary-row"><span>الرصيد الدفتري</span><strong class="m5g-ltr">${esc(money.fmt(srcBal, src.currency_code))}</strong></div>
                <div class="m5g-summary-row"><span>المتاح بعد التحويلات والالتزامات المعلقة</span><strong class="m5g-ltr" style="color:#047857;">${esc(money.fmt(srcAvail, src.currency_code))}</strong></div>
              </div>` : ''}
              <div class="m5a-field">
                <label class="m5a-label">الحساب الوجهة (المدين DR عند التنفيذ)</label>
                ${ui.ddHtml('wizDst', dstOpts, state.targetId, 'اختر حساب الوجهة')}
              </div>
              ${sameAcc ? `<div class="m5a-banner m5a-banner-err">⚠️ [422] لا يمكن التحويل من الحساب إلى نفسه.</div>` : ''}
              ${crossCurrency ? `<div class="m5a-banner m5a-banner-err">⚠️ [422] تعارض عملات: المصدر بعملة ${esc(src.currency_code)} والوجهة بعملة ${esc(dst.currency_code)}. يُسمح بالتحويل الداخلي بنفس العملة فقط.</div>` : ''}
            `;
          } else if (state.step === 2) {
            body += `
              <div class="m5g-summary-box">
                <div class="m5g-summary-row"><span>من:</span><strong>${esc(src ? src.account_name : '—')} (${esc(src ? src.currency_code : '')})</strong></div>
                <div class="m5g-summary-row"><span>إلى:</span><strong>${esc(dst ? dst.account_name : '—')} (${esc(dst ? dst.currency_code : '')})</strong></div>
                <div class="m5g-summary-row"><span>المتاح في المصدر:</span><strong class="m5g-ltr" style="color:#047857;">${esc(src ? money.fmt(srcAvail, src.currency_code) : '—')}</strong></div>
              </div>
              <div class="m5a-grid-2">
                <div class="m5a-field">
                  <label class="m5a-label">مبلغ التحويل (${esc(src ? src.currency_code : '')})</label>
                  <input type="number" step="0.01" min="0" class="m5a-input m5g-ltr" id="m5gWizAmount" value="${esc(state.amount)}" placeholder="أدخل المبلغ" />
                </div>
                <div class="m5a-field">
                  <label class="m5a-label">تاريخ التحويل</label>
                  <input type="date" class="m5a-input m5g-ltr" id="m5gWizDate" value="${esc(state.transferDate)}" />
                </div>
              </div>
              ${srcLock ? `<div class="m5a-banner m5a-banner-err">⚠️ [409] فترة المصدر مغلقة بكشف ${esc(srcLock.doc_no)}.</div>` : ''}
              ${dstLock ? `<div class="m5a-banner m5a-banner-err">⚠️ [409] فترة الوجهة مغلقة بكشف ${esc(dstLock.doc_no)}.</div>` : ''}
              <div class="m5a-field">
                <label class="m5a-label">سبب / بيان التحويل</label>
                <textarea class="m5a-textarea" id="m5gWizReason" placeholder="مثال: تغذية صندوق الفرع أو إيداع نقدية في البنك">${esc(state.reason)}</textarea>
              </div>
              <div class="m5a-field">
                <label class="m5a-label">مرجع إضافي (اختياري)</label>
                <input type="text" class="m5a-input m5g-ltr" id="m5gWizRef" value="${esc(state.reference)}" placeholder="TRF-REF-001" />
              </div>
            `;
          } else {
            const amtNum = Number(String(state.amount || '').replace(/,/g, '').trim()) || 0;
            const curr = src ? src.currency_code : '';
            body += `
              <div class="m5g-summary-box">
                <div style="font-size:13px;font-weight:800;color:#0f172a;border-bottom:1px solid #e2e8f0;padding-bottom:6px;">ملخص القيد المحاسبي المتوقع عند التنفيذ</div>
                <div class="m5g-summary-row"><span>مدين (DR) الوجهة:</span><strong>${esc(dst ? dst.account_code : '—')} · <span class="m5g-ltr">${esc(money.fmt(amtNum, curr))}</span></strong></div>
                <div class="m5g-summary-row"><span>دائن (CR) المصدر:</span><strong>${esc(src ? src.account_code : '—')} · <span class="m5g-ltr">${esc(money.fmt(amtNum, curr))}</span></strong></div>
                <div class="m5g-summary-row"><span>التاريخ:</span><span class="m5g-ltr">${esc(state.transferDate)}</span></div>
                <div class="m5g-summary-row"><span>البيان:</span><span>${esc(state.reason || '—')}</span></div>
                <div class="m5g-summary-row"><span>المُعدّ (أنت الآن):</span><span>${esc(currentActor().name)}</span></div>
              </div>
              <div class="m5a-banner m5a-banner-warn">سيُنشأ الطلب بحالة <strong>AWAITING_APPROVAL</strong> ويُحجز المبلغ من الرصيد المتاح لحين اعتماده وتنفيذه من مستخدمين مستقلين.</div>
            `;
          }

          if (state.error) {
            body += `<div class="m5a-banner m5a-banner-err">⚠️ ${esc(state.error)}</div>`;
          }
          mount.innerHTML = body;

          ui.bindDropdowns(mount, (id, val) => {
            state.error = '';
            if (id === 'wizSrc') state.sourceId = val;
            if (id === 'wizDst') state.targetId = val;
            renderWiz();
          });

          const amtEl = mount.querySelector('#m5gWizAmount');
          if (amtEl) amtEl.addEventListener('input', () => { state.amount = amtEl.value; });
          const dtEl = mount.querySelector('#m5gWizDate');
          if (dtEl) dtEl.addEventListener('change', () => { state.transferDate = dtEl.value; renderWiz(); });
          const rsEl = mount.querySelector('#m5gWizReason');
          if (rsEl) rsEl.addEventListener('input', () => { state.reason = rsEl.value; });
          const rfEl = mount.querySelector('#m5gWizRef');
          if (rfEl) rfEl.addEventListener('input', () => { state.reference = rfEl.value; });

          foot.innerHTML = `
            <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
            ${state.step > 1 ? `<button type="button" class="m5a-btn" id="m5gWizPrev">السابق</button>` : ''}
            ${state.step < 3
              ? `<button type="button" class="m5a-btn m5a-btn-primary" id="m5gWizNext">التالي</button>`
              : `<button type="button" class="m5a-btn m5a-btn-success" id="m5gWizSubmit">إرسال طلب التحويل</button>`}
          `;

          const prevBtn = foot.querySelector('#m5gWizPrev');
          if (prevBtn) prevBtn.addEventListener('click', () => { state.error = ''; state.step--; renderWiz(); });

          const nextBtn = foot.querySelector('#m5gWizNext');
          if (nextBtn) nextBtn.addEventListener('click', () => {
            state.error = '';
            if (state.step === 1) {
              const s = accounts.get(state.sourceId);
              const d = accounts.get(state.targetId);
              if (!s || !d) { state.error = '[422] اختر حساب المصدر وحساب الوجهة.'; renderWiz(); return; }
              if (s.id === d.id) { state.error = '[422] المصدر يجب أن يختلف عن الوجهة.'; renderWiz(); return; }
              const cCheck = currency.assertSame(s.currency_code, d.currency_code, `يمنع التحويل بين عملتين مختلفتين (${s.currency_code} ≠ ${d.currency_code}).`);
              if (!cCheck.ok) { state.error = `[${cCheck.code}] ${cCheck.error}`; renderWiz(); return; }
              if (s.state !== 'ACTIVE' || d.state !== 'ACTIVE') { state.error = '[409] يجب أن يكون الحسابان نشطين (ACTIVE).'; renderWiz(); return; }
              state.step = 2;
              renderWiz();
            } else if (state.step === 2) {
              const s = accounts.get(state.sourceId);
              const d = accounts.get(state.targetId);
              const check = assertTreasuryTransferRules(s, d, Number(String(state.amount || '').replace(/,/g, '').trim()), state.transferDate);
              if (!check.ok) { state.error = `[${check.code}] ${check.error}`; renderWiz(); return; }
              if (!String(state.reason || '').trim()) { state.error = '[422] يرجى كتابة سبب / بيان التحويل.'; renderWiz(); return; }
              state.step = 3;
              renderWiz();
            }
          });

          const subBtn = foot.querySelector('#m5gWizSubmit');
          if (subBtn) subBtn.addEventListener('click', () => {
            const res = submitTransferAction({
              source_account_id: state.sourceId,
              target_account_id: state.targetId,
              amount: state.amount,
              transfer_date: state.transferDate,
              reason: state.reason,
              reference: state.reference
            });
            if (!res.ok) {
              state.error = `[${res.code}] ${res.error}`;
              renderWiz();
              return;
            }
            ui.toast(`تم إنشاء طلب التحويل ${res.op.id} بحالة بانتظار الاعتماد.`, 'success');
            close();
            if (typeof onDone === 'function') onDone();
          });
        }

        renderWiz();
      }
    });
    return drawer;
  }

  function openStatementDrawer(accountId) {
    const acc = accounts.get(accountId);
    if (!acc) { ui.toast('الحساب غير موجود.', 'error'); return; }
    const km = KIND_META[acc.account_kind] || { label: acc.account_kind, icon: '💰' };
    const closedRanges = periodLock.getClosedRanges(accountId);
    const state = { from: '', to: '' };

    ui.openDrawer({
      title: `كشف حساب: ${acc.account_name}`,
      bodyHtml: '<div id="m5gStmtMount" style="display:flex;flex-direction:column;gap:12px;"></div>',
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5gStmtPrintBtn">🖨️ طباعة كشف الحساب (A4)</button>
      `,
      onMount(el) {
        const mount = el.querySelector('#m5gStmtMount');
        const printBtn = el.querySelector('#m5gStmtPrintBtn');

        function renderStmt() {
          const stmt = ledger.accountStatement(accountId, state.from, state.to);
          const reserved = accounts.getReservedOutflow(accountId);
          mount.innerHTML = `
            <div class="m5g-summary-box">
              <div class="m5g-summary-row">
                <div><strong>${esc(km.icon)} ${esc(acc.account_name)}</strong><div class="m5g-acc-code m5g-ltr">${esc(acc.account_code)}</div></div>
                <div class="m5g-badges">
                  ${ui.badge(acc.currency_code, acc.currency_code === 'YER' ? 'info' : (acc.currency_code === 'SAR' ? 'ok' : 'warn'))}
                  ${ui.badge(acc.state === 'ACTIVE' ? 'نشط' : 'مجمد', acc.state === 'ACTIVE' ? 'ok' : 'muted')}
                </div>
              </div>
              <div class="m5g-summary-row" style="font-size:12px;color:#475569;">
                <span>الفرع: <strong>${esc(getBranchName(acc.unit_id))}</strong></span>
                <span>محجوز معلّق: <strong class="m5g-ltr">${esc(money.fmt(reserved, acc.currency_code))}</strong></span>
              </div>
            </div>

            ${closedRanges.length ? `
              <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                <span style="font-size:11.5px;font-weight:700;color:#92400e;">🔒 فترات مغلقة:</span>
                ${closedRanges.map(r => `<span class="m5g-lock-chip m5g-ltr">${esc(r.doc_no)}: ${esc(String(r.from || '').slice(0, 10))} → ${esc(String(r.to || '').slice(0, 10))}</span>`).join('')}
              </div>
            ` : `<div class="m5g-open-chip" style="align-self:flex-start;">لا توجد فترات مغلقة لهذا الحساب حتى الآن</div>`}

            <div class="m5a-grid-2">
              <div class="m5a-field">
                <label class="m5a-label">من تاريخ</label>
                <input type="date" class="m5a-input m5g-ltr" id="m5gStmtFrom" value="${esc(state.from)}" />
              </div>
              <div class="m5a-field">
                <label class="m5a-label">إلى تاريخ</label>
                <input type="date" class="m5a-input m5g-ltr" id="m5gStmtTo" value="${esc(state.to)}" />
              </div>
            </div>

            <div class="m5g-stmt-kpis">
              <div class="m5g-stmt-kpi"><span>رصيد افتتاحي</span><strong class="m5g-ltr">${esc(money.fmt(stmt.opening, acc.currency_code))}</strong></div>
              <div class="m5g-stmt-kpi"><span>مدين (+)</span><strong class="m5g-ltr" style="color:#047857;">${esc(money.fmt(stmt.total_dr, acc.currency_code))}</strong></div>
              <div class="m5g-stmt-kpi"><span>دائن (−)</span><strong class="m5g-ltr" style="color:#b91c1c;">${esc(money.fmt(stmt.total_cr, acc.currency_code))}</strong></div>
              <div class="m5g-stmt-kpi"><span>الرصيد الختامي</span><strong class="m5g-ltr">${esc(money.fmt(stmt.closing, acc.currency_code))}</strong></div>
            </div>

            <div class="m5a-card">
              <div class="m5a-table-wrap">
                <table class="m5a-table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>النوع / القيد</th>
                      <th>البيان</th>
                      <th>مدين</th>
                      <th>دائن</th>
                      <th>الرصيد المتحرك</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${stmt.rows.length ? stmt.rows.map(r => `
                      <tr>
                        <td><span class="m5g-ltr">${esc(String(r.posted_at || '').slice(0, 10))}</span></td>
                        <td>
                          <div style="font-weight:700;">${esc(OP_KIND_AR[r.op_kind] || r.op_kind)}</div>
                          <div style="font-size:11px;color:#64748b;" class="m5g-ltr">${esc(r.journal_id || r.operation_id)}</div>
                        </td>
                        <td>
                          <div>${esc(r.description || '—')}</div>
                          ${r.locked_doc_no ? `<span class="m5g-lock-chip m5g-ltr" style="margin-top:3px;">🔒 ${esc(r.locked_doc_no)}</span>` : ''}
                        </td>
                        <td>${r.direction === 'DEBIT' ? `<span class="m5g-ltr" style="color:#047857;font-weight:700;">${esc(money.fmt(r.amount, acc.currency_code))}</span>` : '—'}</td>
                        <td>${r.direction === 'CREDIT' ? `<span class="m5g-ltr" style="color:#b91c1c;font-weight:700;">${esc(money.fmt(r.amount, acc.currency_code))}</span>` : '—'}</td>
                        <td><strong><span class="m5g-ltr">${esc(money.fmt(r.running_balance, acc.currency_code))}</span></strong></td>
                      </tr>
                    `).join('') : `<tr><td colspan="6" class="m5a-empty">لا توجد حركات ضمن الفترة المحددة.</td></tr>`}
                  </tbody>
                </table>
              </div>
            </div>
          `;

          const fEl = mount.querySelector('#m5gStmtFrom');
          const tEl = mount.querySelector('#m5gStmtTo');
          if (fEl) fEl.addEventListener('change', () => { state.from = fEl.value; renderStmt(); });
          if (tEl) tEl.addEventListener('change', () => { state.to = tEl.value; renderStmt(); });
        }

        if (printBtn) {
          printBtn.addEventListener('click', () => printAccountStatement(accountId, state.from, state.to));
        }

        renderStmt();
      }
    });
  }

  function openRejectModal(op, onDone) {
    ui.openModal({
      title: `رفض طلب التحويل ${op.id}`,
      size: 'sm',
      bodyHtml: `
        <div class="m5a-field">
          <label class="m5a-label">سبب الرفض</label>
          <textarea class="m5a-textarea" id="m5gRejectReason" placeholder="اذكر سبب رفض التحويل الداخلي..."></textarea>
        </div>
        <div id="m5gRejectErr"></div>
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-danger" id="m5gRejectOk">تأكيد الرفض</button>
      `,
      onMount(el, close) {
        const okBtn = el.querySelector('#m5gRejectOk');
        const errEl = el.querySelector('#m5gRejectErr');
        if (okBtn) okBtn.addEventListener('click', () => {
          const reason = (el.querySelector('#m5gRejectReason') || {}).value;
          const res = rejectTransferAction(op.id, reason);
          if (!res.ok) {
            errEl.innerHTML = `<div class="m5a-banner m5a-banner-err">⚠️ [${esc(res.code)}] ${esc(res.error)}</div>`;
            return;
          }
          ui.toast(`تم رفض التحويل ${op.id}.`, 'info');
          close();
          if (typeof onDone === 'function') onDone();
        });
      }
    });
  }

  // =========================================================================
  // 6. Main Screen Render (#24 cash-accounts)
  // =========================================================================
  function render(container, ctx) {
    injectStyles();
    const navParams = consumeNavParams(PAGE_ID);
    if (navParams && navParams.tab) uiState.tab = navParams.tab;

    function draw() {
      const effBranch = resolveEffectiveBranch(ctx, uiState.branch);
      const branches = getBranches();
      const pendingAll = getPendingTransfers(effBranch);
      const allTransfers = getTransfers(effBranch);

      // Isolated per-currency summaries (NEVER sum across currencies)
      const currSummaries = CURRENCIES.map(c => computeCurrencySummary(c, effBranch));

      // Filtered Accounts Grid
      const q = normalizeArabic(uiState.search);
      const filteredAccs = getTreasuryAccounts({
        unit_id: effBranch,
        currency_code: uiState.currency,
        kind: uiState.kind
      }).filter(a => {
        if (uiState.status !== 'ALL' && a.state !== uiState.status) return false;
        if (!q) return true;
        return normalizeArabic(`${a.account_name} ${a.account_code} ${a.display_reference || ''} ${getBranchName(a.unit_id)}`).includes(q);
      });

      const branchOpts = [{ value: '', label: 'حسب النطاق الحالي', meta: effBranch === 'ALL' ? 'الكل' : getBranchName(effBranch) }, { value: 'ALL', label: 'جميع الفروع' }]
        .concat(branches.map(b => ({ value: b.id, label: b.name || b.label || b.id, meta: b.code || b.id })));
      const currOpts = [{ value: 'ALL', label: 'كل العملات' }].concat(CURRENCIES.map(c => ({ value: c, label: `${c} — ${CURR_META[c].label}` })));
      const kindOpts = [{ value: 'ALL', label: 'كل الأنواع' }].concat(TREASURY_KINDS.map(k => ({ value: k, label: `${KIND_META[k].icon} ${KIND_META[k].label}` })));
      const statusOpts = [
        { value: 'ALL', label: 'كل الحالات' },
        { value: 'ACTIVE', label: 'نشط (ACTIVE)' },
        { value: 'FROZEN', label: 'مجمد (FROZEN)' }
      ];

      container.innerHTML = `
        <div class="m5g-wrap">
          <div class="m5g-head">
            <div>
              <h1 class="m5g-title">الصناديق والحسابات والتحويلات</h1>
              <p class="m5g-sub">إدارة الخزائن النقدية والبنكية والمحافظ بعزل صارم للعملات (YER / SAR / USD) · النطاق: ${esc(getBranchName(effBranch))}</p>
            </div>
            <div class="m5g-actions">
              <button type="button" class="m5a-btn" id="m5gNewTransferBtn">⇄ تحويل داخلي جديد</button>
              <button type="button" class="m5a-btn m5a-btn-primary" id="m5gNewAccBtn">＋ إضافة صندوق / حساب</button>
            </div>
          </div>

          <!-- 1. Per-Currency Isolated KPI Strip (3 discrete cards, NEVER sum across currencies) -->
          <div class="m5g-kpi-strip">
            ${currSummaries.map(s => `
              <div class="m5g-curr-card ${CURR_META[s.currency].cls}">
                <div class="m5g-cc-head">
                  <span class="m5g-cc-code m5g-ltr">${esc(s.currency)}</span>
                  <span class="m5g-cc-label">${esc(CURR_META[s.currency].label)} · ${s.accountCount} حساب</span>
                </div>
                <div>
                  <div class="m5g-cc-total-lbl">إجمالي رصيد الخزينة (${esc(s.currency)})</div>
                  <div class="m5g-cc-total m5g-ltr">${esc(money.fmt(s.total, s.currency))}</div>
                </div>
                <div class="m5g-cc-grid">
                  <div>
                    <div class="m5g-cc-mini-lbl">الصناديق النقدية</div>
                    <div class="m5g-cc-mini-val m5g-ltr">${esc(money.fmt(s.cash, s.currency))}</div>
                  </div>
                  <div>
                    <div class="m5g-cc-mini-lbl">البنوك والمحافظ</div>
                    <div class="m5g-cc-mini-val m5g-ltr">${esc(money.fmt(s.bankWallet, s.currency))}</div>
                  </div>
                  <div>
                    <div class="m5g-cc-mini-lbl">تحويلات معلقة (${s.pendingCount})</div>
                    <div class="m5g-cc-mini-val m5g-ltr" style="color:${s.pendingCount ? '#b45309' : '#64748b'};">${esc(money.fmt(s.pendingAmount, s.currency))}</div>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>

          <!-- Tabs -->
          <div class="m5g-tabs">
            <button type="button" class="m5g-tab ${uiState.tab === 'accounts' ? 'm5g-active' : ''}" data-m5g-tab="accounts">
              🏦 الصناديق والحسابات <span class="m5g-tab-cnt">${getTreasuryAccounts({ unit_id: effBranch }).length}</span>
            </button>
            <button type="button" class="m5g-tab ${uiState.tab === 'transfers' ? 'm5g-active' : ''}" data-m5g-tab="transfers">
              ⏳ التحويلات المعلقة (SoD) <span class="m5g-tab-cnt">${pendingAll.length}</span>
            </button>
            <button type="button" class="m5g-tab ${uiState.tab === 'history' ? 'm5g-active' : ''}" data-m5g-tab="history">
              📜 سجل التحويلات الداخلية <span class="m5g-tab-cnt">${allTransfers.length}</span>
            </button>
          </div>

          ${uiState.tab === 'accounts' ? `
            <div class="m5g-toolbar">
              <input type="text" class="m5g-search" id="m5gSearch" value="${esc(uiState.search)}" placeholder="ابحث باسم الحساب أو الرمز المحاسبي أو المرجع..." />
              ${ui.ddHtml('fBranch', branchOpts, uiState.branch, 'الفرع')}
              ${ui.ddHtml('fCurr', currOpts, uiState.currency, 'العملة')}
              ${ui.ddHtml('fKind', kindOpts, uiState.kind, 'النوع')}
              ${ui.ddHtml('fStatus', statusOpts, uiState.status, 'الحالة')}
            </div>

            ${filteredAccs.length ? `
              <div class="m5g-grid">
                ${filteredAccs.map(acc => {
                  const km = KIND_META[acc.account_kind] || { label: acc.account_kind, icon: '💰', tone: 'muted' };
                  const bal = accounts.getBalance(acc.id);
                  const reserved = accounts.getReservedOutflow(acc.id);
                  const avail = accounts.getAvailableBalance(acc.id);
                  const lastClose = getLastClosedInfo(acc.id);
                  const currTone = acc.currency_code === 'YER' ? 'info' : (acc.currency_code === 'SAR' ? 'ok' : 'warn');
                  return `
                    <div class="m5g-acc-card ${acc.state !== 'ACTIVE' ? 'm5g-frozen' : ''}">
                      <div class="m5g-acc-top">
                        <div>
                          <h3 class="m5g-acc-name">${esc(km.icon)} ${esc(acc.account_name)}</h3>
                          <div class="m5g-acc-code"><span class="m5g-ltr">${esc(acc.account_code)}</span> · ${esc(getBranchName(acc.unit_id))}</div>
                        </div>
                        <button type="button" class="m5a-kebab-btn" data-m5g-kb="${esc(acc.id)}" title="إجراءات">⋮</button>
                      </div>

                      <div class="m5g-badges">
                        ${ui.badge(acc.currency_code, currTone)}
                        ${ui.badge(km.label, km.tone)}
                        ${ui.badge(acc.state === 'ACTIVE' ? 'ACTIVE · نشط' : 'FROZEN · مجمد', acc.state === 'ACTIVE' ? 'ok' : 'err')}
                      </div>

                      <div class="m5g-bal-box">
                        <div>
                          <div class="m5g-bal-lbl">الرصيد الدفتري الحي</div>
                          <div class="m5g-bal-val m5g-ltr">${esc(money.fmt(bal, acc.currency_code))}</div>
                        </div>
                        <div>
                          <div class="m5g-bal-lbl">المتاح بعد الالتزامات</div>
                          <div class="m5g-bal-val m5g-ltr ${avail < 0 ? 'm5g-bal-low' : 'm5g-bal-avail'}">${esc(money.fmt(avail, acc.currency_code))}</div>
                        </div>
                      </div>

                      <div class="m5g-acc-meta">
                        <span>${acc.display_reference ? `المرجع: <span class="m5g-ltr">${esc(acc.display_reference)}</span>` : '—'}${reserved > 0 ? ` · محجوز: <span class="m5g-ltr" style="color:#b45309;font-weight:700;">${esc(money.fmt(reserved, acc.currency_code))}</span>` : ''}</span>
                        ${lastClose
                          ? `<span class="m5g-lock-chip m5g-ltr" title="${esc(lastClose.doc_no)}">🔒 مقفل حتى ${esc(String(lastClose.to || '').slice(0, 10))}</span>`
                          : `<span class="m5g-open-chip">بدون إقفال سابق</span>`}
                      </div>

                      <div class="m5g-acc-foot">
                        <button type="button" class="m5a-btn m5a-btn-sm" data-m5g-stmt="${esc(acc.id)}">📄 كشف الحساب</button>
                        <button type="button" class="m5a-btn m5a-btn-sm" data-m5g-trn="${esc(acc.id)}" ${acc.state !== 'ACTIVE' ? 'disabled' : ''}>⇄ تحويل</button>
                        <button type="button" class="m5a-btn m5a-btn-sm" data-m5g-edit="${esc(acc.id)}">✏️ تعديل</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : `<div class="m5a-card m5a-empty">لا توجد صناديق أو حسابات مطابقة للفلاتر الحالية.</div>`}
          ` : `
            ${renderTransfersTableHtml(uiState.tab === 'transfers' ? pendingAll : allTransfers, uiState.tab === 'transfers')}
          `}
        </div>
      `;

      // Bind main header actions
      const newAccBtn = container.querySelector('#m5gNewAccBtn');
      if (newAccBtn) newAccBtn.addEventListener('click', () => openAccountModal(null, effBranch, draw));
      const newTrnBtn = container.querySelector('#m5gNewTransferBtn');
      if (newTrnBtn) newTrnBtn.addEventListener('click', () => openTransferWizard('', draw));

      // Bind tabs
      container.querySelectorAll('[data-m5g-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          uiState.tab = btn.getAttribute('data-m5g-tab');
          draw();
        });
      });

      // Bind toolbar search & dropdowns
      const searchEl = container.querySelector('#m5gSearch');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          uiState.search = searchEl.value;
          draw();
          const next = container.querySelector('#m5gSearch');
          if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
        });
      }
      ui.bindDropdowns(container, (id, val) => {
        if (id === 'fBranch') uiState.branch = val;
        if (id === 'fCurr') uiState.currency = val;
        if (id === 'fKind') uiState.kind = val;
        if (id === 'fStatus') uiState.status = val;
        draw();
      });

      // Bind account card actions
      container.querySelectorAll('[data-m5g-stmt]').forEach(btn => {
        btn.addEventListener('click', () => openStatementDrawer(btn.getAttribute('data-m5g-stmt')));
      });
      container.querySelectorAll('[data-m5g-trn]').forEach(btn => {
        btn.addEventListener('click', () => openTransferWizard(btn.getAttribute('data-m5g-trn'), draw));
      });
      container.querySelectorAll('[data-m5g-edit]').forEach(btn => {
        btn.addEventListener('click', () => {
          const acc = accounts.get(btn.getAttribute('data-m5g-edit'));
          if (acc) openAccountModal(acc, effBranch, draw);
        });
      });
      container.querySelectorAll('[data-m5g-kb]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const acc = accounts.get(btn.getAttribute('data-m5g-kb'));
          if (!acc) return;
          ui.openKebab(btn, [
            { label: '📄 عرض كشف الحساب', onClick: () => openStatementDrawer(acc.id) },
            { label: '🖨️ طباعة كشف الحساب (A4)', onClick: () => printAccountStatement(acc.id, '', '') },
            { label: '⇄ تحويل داخلي من الحساب', disabled: acc.state !== 'ACTIVE', onClick: () => openTransferWizard(acc.id, draw) },
            { label: '✏️ تعديل الاسم والمرجع', onClick: () => openAccountModal(acc, effBranch, draw) },
            {
              label: acc.state === 'ACTIVE' ? '🧊 تجميد الحساب (FROZEN)' : '✅ إعادة تفعيل الحساب (ACTIVE)',
              danger: acc.state === 'ACTIVE',
              onClick: () => {
                ui.confirmDialog({
                  title: acc.state === 'ACTIVE' ? 'تجميد الحساب' : 'إعادة تفعيل الحساب',
                  message: acc.state === 'ACTIVE'
                    ? `هل تريد تجميد الحساب (${acc.account_code})؟ سيُمنع أي صرف أو تحويل منه أو إليه حتى إعادة التفعيل.`
                    : `هل تريد إعادة تفعيل الحساب (${acc.account_code}) للعمليات المالية؟`,
                  okLabel: acc.state === 'ACTIVE' ? 'تجميد' : 'تفعيل',
                  danger: acc.state === 'ACTIVE',
                  onConfirm: () => {
                    const res = toggleAccountStateAction(acc.id);
                    if (!res.ok) showRuleError(res);
                    else {
                      ui.toast(res.account.state === 'ACTIVE' ? 'تم تفعيل الحساب.' : 'تم تجميد الحساب.', 'success');
                      draw();
                    }
                  }
                });
              }
            }
          ]);
        });
      });

      // Bind transfer queue actions
      container.querySelectorAll('[data-m5g-approve]').forEach(btn => {
        btn.addEventListener('click', () => {
          const res = approveTransferAction(btn.getAttribute('data-m5g-approve'));
          if (!res.ok) showRuleError(res, 'تعذر اعتماد التحويل.');
          else {
            ui.toast(`تم اعتماد التحويل ${res.op.id}. بانتظار التنفيذ من مستخدم مستقل.`, 'success');
            draw();
          }
        });
      });
      container.querySelectorAll('[data-m5g-reject]').forEach(btn => {
        btn.addEventListener('click', () => {
          const opId = btn.getAttribute('data-m5g-reject');
          const op = getTransfers('ALL').find(x => x.id === opId);
          if (op) openRejectModal(op, draw);
        });
      });
      container.querySelectorAll('[data-m5g-exec]').forEach(btn => {
        btn.addEventListener('click', () => {
          const opId = btn.getAttribute('data-m5g-exec');
          const res = executeTransferAction(opId);
          if (!res.ok) showRuleError(res, 'تعذر تنفيذ التحويل.');
          else {
            ui.toast(`تم تنفيذ التحويل ${res.voucher_no} وترحيل القيد ${res.journal_id}.`, 'success');
            draw();
          }
        });
      });
      container.querySelectorAll('[data-m5g-print-trn]').forEach(btn => {
        btn.addEventListener('click', () => {
          const opId = btn.getAttribute('data-m5g-print-trn');
          const op = getTransfers('ALL').find(x => x.id === opId);
          if (op) printTransferVoucher(op);
        });
      });
    }

    draw();

    const onLedger = () => { if (container.isConnected) draw(); };
    bus.on('ledger:posted', onLedger);
  }

  function renderTransfersTableHtml(rows, isQueue) {
    if (!rows.length) {
      return `
        <div class="m5a-card m5a-empty">
          ${isQueue ? 'لا توجد تحويلات داخلية معلقة بانتظار الاعتماد أو التنفيذ.' : 'لا توجد تحويلات داخلية مسجلة في هذا النطاق بعد.'}
        </div>
      `;
    }
    return `
      <div class="m5a-card">
        <div class="m5a-card-head">
          <h3 class="m5a-card-title">${isQueue ? 'قائمة انتظار التحويلات الداخلية (رقابة 3 أطراف SoD)' : 'جميع التحويلات الداخلية'}</h3>
          <span class="m5a-badge m5a-b-info">المستخدم الحالي: ${esc(currentActor().name)} (${esc(currentActor().roleId)})</span>
        </div>
        <div class="m5a-table-wrap">
          <table class="m5a-table">
            <thead>
              <tr>
                <th>المرجع / التاريخ</th>
                <th>المصدر ← الوجهة</th>
                <th>المبلغ / العملة</th>
                <th>سلسلة الرقابة (SoD)</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(op => {
                const src = accounts.get(op.fund_account_id);
                const dst = accounts.get(op.target_account_id);
                const curr = op.settlement_currency || op.currency_code;
                const amt = op.settlement_amount != null ? op.settlement_amount : op.amount;
                const st = STATE_META[op.state] || { label: op.state, tone: 'muted' };
                const revCheck = op.state === 'AWAITING_APPROVAL' ? sod.assertReviewer(op) : { ok: false };
                const execCheck = op.state === 'APPROVED' ? sod.assertExecutor(op) : { ok: false };
                return `
                  <tr>
                    <td>
                      <div style="font-weight:800;" class="m5g-ltr">${esc(op.voucher_no || op.id)}</div>
                      <div style="font-size:11px;color:#64748b;" class="m5g-ltr">${esc(String(op.transfer_date || op.created_at || '').slice(0, 10))}</div>
                    </td>
                    <td>
                      <div style="font-weight:700;">${esc(src ? src.account_name : op.fund_account_id)} ← ${esc(dst ? dst.account_name : op.target_account_id)}</div>
                      <div style="font-size:11px;color:#64748b;">${esc(op.reason || '—')}</div>
                    </td>
                    <td>
                      <div style="font-weight:800;" class="m5g-ltr">${esc(money.fmt(amt, curr))}</div>
                      <div style="font-size:11px;color:#64748b;">${esc(curr)}</div>
                    </td>
                    <td>
                      <div class="m5g-sod-chain">
                        <div class="m5g-sod-cell"><strong>مُعدّ</strong>${esc(getUserName(op.requested_by_user_id || op.created_actor))}</div>
                        <div class="m5g-sod-cell"><strong>مراجع</strong>${esc(op.decided_by_user_id ? getUserName(op.decided_by_user_id) : '—')}</div>
                        <div class="m5g-sod-cell"><strong>منفّذ</strong>${esc(op.executed_by_user_id ? getUserName(op.executed_by_user_id) : '—')}</div>
                      </div>
                    </td>
                    <td>
                      ${ui.badge(st.label, st.tone)}
                      ${op.journal_id ? `<div style="font-size:10.5px;color:#64748b;margin-top:3px;" class="m5g-ltr">${esc(op.journal_id)}</div>` : ''}
                    </td>
                    <td>
                      <div style="display:flex;flex-wrap:wrap;gap:5px;">
                        ${op.state === 'AWAITING_APPROVAL' ? `
                          <button type="button" class="m5a-btn m5a-btn-sm m5a-btn-primary" data-m5g-approve="${esc(op.id)}" title="${esc(revCheck.ok ? 'اعتماد التحويل' : revCheck.error)}">✓ اعتماد</button>
                          <button type="button" class="m5a-btn m5a-btn-sm m5a-btn-danger" data-m5g-reject="${esc(op.id)}">✕ رفض</button>
                        ` : ''}
                        ${op.state === 'APPROVED' ? `
                          <button type="button" class="m5a-btn m5a-btn-sm m5a-btn-success" data-m5g-exec="${esc(op.id)}" title="${esc(execCheck.ok ? 'تنفيذ وترحيل القيد' : execCheck.error)}">▶ تنفيذ وترحيل</button>
                        ` : ''}
                        <button type="button" class="m5a-btn m5a-btn-sm" data-m5g-print-trn="${esc(op.id)}">🖨️ سند</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  API.registerScreen(PAGE_ID, render);
})(window);
