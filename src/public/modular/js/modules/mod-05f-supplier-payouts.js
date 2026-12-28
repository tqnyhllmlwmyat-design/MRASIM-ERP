(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  const P5 = global.MRASIM_P5;
  if (!API || !REG || !P5) return;

  const STYLE_ID = 'mrasim-mod-05f-style';
  const PAGE_ID = 'supplier-payouts';

  const U = P5.util;
  const M = P5.money;
  const C = P5.currency;
  const UI = P5.ui;
  const ACC = P5.accounts;
  const LED = P5.ledger;
  const SOD = P5.sod;
  const LOCK = P5.periodLock;
  const HO = P5.handoff;
  const OPS = P5.ops;
  const PRN = P5.print;

  // =========================================================================
  // 1. Scoped CSS (m5f- prefix only)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      .m5f-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m5f-hero { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 16px; padding: 14px 18px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m5f-hero-main { display: flex; flex-direction: column; gap: 4px; }
      .m5f-title { margin: 0; font-size: 18px; font-weight: 800; color: var(--text, #0f172a); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .m5f-subtitle { margin: 0; font-size: 12.5px; color: var(--text-muted, #64748b); }
      .m5f-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .m5f-links { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m5f-link-pill { border: 1px solid #cbd5e1; background: #f8fafc; color: #1e40af; border-radius: 999px; padding: 4px 11px; font-size: 11.5px; font-weight: 700; cursor: pointer; font-family: inherit; transition: .15s; display: inline-flex; align-items: center; gap: 5px; }
      .m5f-link-pill:hover { background: #eff6ff; border-color: #93c5fd; }
      .m5f-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; }
      .m5f-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 1px 2px rgba(15,23,42,.04); position: relative; overflow: hidden; }
      .m5f-kpi::before { content: ''; position: absolute; top: 0; right: 0; bottom: 0; width: 4px; background: #1e40af; }
      .m5f-kpi.m5f-kpi-ok::before { background: #15803d; }
      .m5f-kpi.m5f-kpi-warn::before { background: #d97706; }
      .m5f-kpi.m5f-kpi-purple::before { background: #7c3aed; }
      .m5f-kpi-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m5f-kpi-label { font-size: 12px; font-weight: 700; color: var(--text-muted, #64748b); }
      .m5f-kpi-count { font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: #f1f5f9; color: #334155; }
      .m5f-kpi-sub { font-size: 11.5px; color: var(--text-muted, #64748b); }
      .m5f-gate-bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; padding: 10px 14px; border-radius: 12px; background: #f8fafc; border: 1px solid #e2e8f0; font-size: 12px; color: #334155; }
      .m5f-actor-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; font-weight: 700; font-size: 11.5px; }
      .m5f-tabs { display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--border, #e2e8f0); padding-bottom: 8px; }
      .m5f-tab { border: 1px solid var(--border, #e2e8f0); background: var(--surface, #fff); color: var(--text-muted, #475569); border-radius: 10px; padding: 8px 14px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; transition: .15s; font-family: inherit; }
      .m5f-tab:hover { background: #f8fafc; color: #0f172a; }
      .m5f-tab.m5f-tab-active { background: var(--primary, #1e40af); color: #fff; border-color: var(--primary, #1e40af); }
      .m5f-tab-badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: rgba(15,23,42,.08); }
      .m5f-tab.m5f-tab-active .m5f-tab-badge { background: rgba(255,255,255,.22); color: #fff; }
      .m5f-filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 12px 14px; }
      .m5f-search { flex: 1 1 220px; min-width: 180px; border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 12px; font-size: 13px; font-family: inherit; background: #fff; color: #0f172a; }
      .m5f-search:focus { outline: none; border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,.12); }
      .m5f-sod-steps { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m5f-step { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 8px; font-size: 11px; font-weight: 700; border: 1px solid #e2e8f0; background: #f8fafc; color: #64748b; }
      .m5f-step.m5f-step-done { background: #dcfce7; color: #166534; border-color: #86efac; }
      .m5f-step.m5f-step-now { background: #fef3c7; color: #92400e; border-color: #fcd34d; }
      .m5f-mask { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; direction: ltr; unicode-bidi: embed; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 2px 7px; border-radius: 6px; font-size: 11.5px; color: #0f172a; display: inline-block; }
      .m5f-row-actions { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
      .m5f-detail-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; }
      .m5f-detail-item { display: flex; flex-direction: column; gap: 2px; font-size: 12px; }
      .m5f-detail-lbl { color: #64748b; font-weight: 700; font-size: 11px; }
      .m5f-detail-val { color: #0f172a; font-weight: 700; }
      .m5f-benef-card { border: 1px solid #cbd5e1; border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; background: #fff; }
      .m5f-benef-card.m5f-benef-blocked { border-color: #fca5a5; background: #fef2f2; }
      .m5f-benef-card.m5f-benef-ok { border-color: #86efac; background: #f0fdf4; }
    `;
    document.head.appendChild(st);
  }

  // =========================================================================
  // 2. Module State & Data Access Helpers
  // =========================================================================
  const state = {
    tab: 'accruals', // 'accruals' | 'payouts' | 'advances' | 'sod'
    search: '',
    branch: '',
    currency: 'ALL',
    status: 'ALL',
    highlightId: null
  };

  const OP_STATE_META = {
    DRAFT:             { label: 'مسودة', tone: 'muted' },
    AWAITING_APPROVAL: { label: 'بانتظار المراجعة', tone: 'warn' },
    APPROVED:          { label: 'معتمد للتنفيذ', tone: 'info' },
    EXECUTION_PENDING: { label: 'قيد التنفيذ', tone: 'warn' },
    POSTED:            { label: 'مرحّل وصادر', tone: 'ok' },
    REJECTED:          { label: 'مرفوض', tone: 'err' },
    CANCELLED:         { label: 'ملغي', tone: 'muted' }
  };

  const WO_STATE_META = {
    ASSIGNED:    { label: 'مكلّف', tone: 'info' },
    IN_PROGRESS: { label: 'قيد التنفيذ', tone: 'warn' },
    SUBMITTED:   { label: 'مسلّم للمراجعة', tone: 'warn' },
    ACCEPTED:    { label: 'مقبول', tone: 'ok' },
    CLOSED:      { label: 'مغلق', tone: 'ok' },
    CANCELLED:   { label: 'ملغي', tone: 'muted' }
  };

  function getDb() { return API.db.getAll() || {}; }
  function getOps() { return Array.isArray(getDb().financial_operations) ? getDb().financial_operations : []; }
  function setOps(rows) { API.db.set('financial_operations', rows); }
  function getDocs() { return Array.isArray(getDb().documents) ? getDb().documents : []; }
  function setDocs(rows) { API.db.set('documents', rows); }
  function getSuppliers() { return Array.isArray(getDb().suppliers) ? getDb().suppliers : []; }
  function getSupplierById(id) { return getSuppliers().find(s => s.id === id) || null; }
  function getSupplierName(id) {
    const s = getSupplierById(id);
    return s ? (s.name || s.supplier_name || id) : (id || '—');
  }
  function getWorkOrders(unitId) {
    const wos = HO.getAcceptedSupplierOrders(unitId);
    return Array.isArray(wos) ? wos : [];
  }
  function getWorkOrderById(id) {
    return (getDb().work_orders || []).find(w => w.id === id) || null;
  }
  function getBeneficiaryById(id) {
    return (getDb().beneficiaries || []).find(b => b.id === id) || null;
  }
  function getBeneficiaryListForSupplier(supplierId, curr) {
    const res = HO.getVerifiedBeneficiary('SUPPLIER', supplierId, curr);
    return res || { active: null, pending: null, all: [] };
  }

  // Strictly masked beneficiary summary — never exposes raw account numbers
  function safeBeneficiarySummary(ben) {
    if (!ben) return 'غير محدد';
    const mask = ben.account_mask || '••••';
    const ch = ben.channel_name || ben.channel_id || '';
    return `${ch ? ch + ' · ' : ''}${mask}`;
  }

  // Strictly enforce Beneficiary Verification Gate (HTTP 422)
  function checkBeneficiaryGate(supplierId, curr, explicitBenId) {
    const allForSup = (getDb().beneficiaries || []).filter(b =>
      b.owner_kind === 'SUPPLIER' && b.owner_id === supplierId
    );
    const chosen = explicitBenId ? allForSup.find(b => b.id === explicitBenId) : null;
    if (chosen) {
      if (chosen.state !== 'ACTIVE' || !chosen.beneficiary_verified_at) {
        return {
          ok: false,
          code: 422,
          blockedBeneficiary: chosen,
          error: 'يجب اعتماد بيانات المستفيد البنكي للمورد أولًا.'
        };
      }
      if (curr && chosen.currency_code && String(chosen.currency_code).toUpperCase() !== String(curr).toUpperCase()) {
        return {
          ok: false,
          code: 422,
          blockedBeneficiary: chosen,
          error: `عملة حساب المستفيد (${chosen.currency_code}) لا تطابق عملة الصرف (${curr}).`
        };
      }
      return { ok: true, beneficiary: chosen };
    }
    const res = HO.getVerifiedBeneficiary('SUPPLIER', supplierId, curr);
    if (!res.active) {
      return {
        ok: false,
        code: 422,
        blockedBeneficiary: res.pending || null,
        error: 'يجب اعتماد بيانات المستفيد البنكي للمورد أولًا.'
      };
    }
    return { ok: true, beneficiary: res.active };
  }

  function isReservedState(st) {
    return st === 'AWAITING_APPROVAL' || st === 'APPROVED' || st === 'EXECUTION_PENDING' || st === 'POSTED';
  }

  function accrualStats(accOp) {
    const allOps = getOps();
    const total = accOp.settlement_amount != null ? accOp.settlement_amount : (accOp.amount || 0);
    const settled = allOps
      .filter(o =>
        (o.op_kind === 'SUPPLIER_PAYOUT' || o.op_kind === 'ADVANCE_OFFSET') &&
        (o.source_op_id === accOp.id || (accOp.work_order_id && o.work_order_id === accOp.work_order_id && !o.source_op_id)) &&
        o.state === 'POSTED'
      )
      .reduce((s, o) => M.add(s, o.settlement_amount != null ? o.settlement_amount : o.amount), 0);
    const reserved = allOps
      .filter(o =>
        (o.op_kind === 'SUPPLIER_PAYOUT' || o.op_kind === 'ADVANCE_OFFSET') &&
        (o.source_op_id === accOp.id || (accOp.work_order_id && o.work_order_id === accOp.work_order_id && !o.source_op_id)) &&
        (o.state === 'AWAITING_APPROVAL' || o.state === 'APPROVED' || o.state === 'EXECUTION_PENDING')
      )
      .reduce((s, o) => M.add(s, o.settlement_amount != null ? o.settlement_amount : o.amount), 0);
    const remainingPosted = Math.max(0, M.sub(total, settled));
    const remainingAllocatable = Math.max(0, M.sub(remainingPosted, reserved));
    return { total, settled, reserved, remainingPosted, remainingAllocatable };
  }

  function advanceStats(advOp) {
    const allOps = getOps();
    const total = advOp.settlement_amount != null ? advOp.settlement_amount : (advOp.amount || 0);
    const offsetPosted = allOps
      .filter(o => o.op_kind === 'ADVANCE_OFFSET' && (o.advance_source_id === advOp.id || o.source_op_id === advOp.id) && o.state === 'POSTED')
      .reduce((s, o) => M.add(s, o.settlement_amount != null ? o.settlement_amount : o.amount), 0);
    const offsetReserved = allOps
      .filter(o => o.op_kind === 'ADVANCE_OFFSET' && (o.advance_source_id === advOp.id || o.source_op_id === advOp.id) && (o.state === 'AWAITING_APPROVAL' || o.state === 'APPROVED' || o.state === 'EXECUTION_PENDING'))
      .reduce((s, o) => M.add(s, o.settlement_amount != null ? o.settlement_amount : o.amount), 0);
    const remainingOpen = Math.max(0, M.sub(total, offsetPosted));
    const remainingAllocatable = Math.max(0, M.sub(remainingOpen, offsetReserved));
    return { total, offsetPosted, offsetReserved, remainingOpen, remainingAllocatable };
  }

  function matchesSearch(haystack, query) {
    if (!query) return true;
    return U.normalizeArabic(haystack).includes(U.normalizeArabic(query));
  }

  function filterByScope(rows, effBranch) {
    return rows.filter(r => {
      if (effBranch !== 'ALL' && r.unit_id && r.unit_id !== effBranch) return false;
      if (state.currency !== 'ALL' && String(r.settlement_currency || r.currency_code || '').toUpperCase() !== state.currency) return false;
      if (state.status !== 'ALL' && r.state !== state.status) return false;
      return true;
    });
  }

  function registerDocumentForVoucher(op, docNo, docKind) {
    const docs = getDocs().slice();
    if (docs.some(d => d.document_no === docNo)) return;
    docs.unshift({
      id: U.uid('DOC-SV'),
      unit_id: op.unit_id,
      booking_id: op.booking_id || null,
      doc_kind: docKind || 'SUPPLIER_VOUCHER',
      document_no: docNo,
      state: 'ISSUED',
      currency_code: op.settlement_currency,
      total_amount: op.settlement_amount,
      issued_at: U.nowIso(),
      party_snapshot: {
        name: getSupplierName(op.supplier_id),
        supplier_id: op.supplier_id,
        beneficiary_id: op.beneficiary_id || null,
        beneficiary_mask: op.beneficiary_mask || null
      },
      source_op_id: op.id,
      row_version: 1
    });
    setDocs(docs);
  }

  // =========================================================================
  // 3. Business Actions (Accrual, Payout, Advance, Offset, 3-Party SoD)
  // =========================================================================
  function createSupplierAccrual(woId, amount, desc) {
    if (!U.hasPerm('finance') && !U.hasPerm('approve')) {
      return { ok: false, code: 403, error: 'تحتاج صلاحية المالية لتثبيت استحقاق مورد.' };
    }
    const wo = getWorkOrderById(woId);
    if (!wo) return { ok: false, code: 404, error: 'أمر التوريد غير موجود.' };
    const existing = getOps().find(o => o.op_kind === 'SUPPLIER_ACCRUAL' && o.work_order_id === wo.id && o.state === 'POSTED');
    if (existing) {
      return { ok: false, code: 409, error: `تم تثبيت استحقاق لهذا الأمر مسبقاً (${existing.id}).` };
    }
    const amt = Number(amount);
    if (!M.isValidPositive(amt)) return { ok: false, code: 422, error: 'مبلغ الاستحقاق يجب أن يكون موجباً.' };
    const curr = String(wo.currency_code || 'YER').toUpperCase();
    const costAcc = ACC.ensureSystemAccount(wo.unit_id, 'SUPPLIER_COST', curr);
    const payAcc = ACC.ensureSystemAccount(wo.unit_id, 'SUPPLIER_PAYABLE', curr);

    const lockChk = LOCK.assertOpen([costAcc.id, payAcc.id], U.nowIso());
    if (!lockChk.ok) return lockChk;

    const opId = U.uid('OP-ACC');
    const jRes = LED.postJournal({
      operation_id: opId,
      op_kind: 'SUPPLIER_ACCRUAL',
      unit_id: wo.unit_id,
      booking_id: wo.booking_id || null,
      currency_code: curr,
      description: desc || `إثبات استحقاق أمر توريد ${wo.id}`,
      idempotency_key: `ACC-${wo.id}-${curr}`,
      lines: [
        { account_id: costAcc.id, direction: 'DEBIT', amount: amt, description: `تكلفة توريد ${wo.id}` },
        { account_id: payAcc.id, direction: 'CREDIT', amount: amt, description: `ذمة المورد ${wo.supplier_id}` }
      ]
    });
    if (!jRes.ok) return jRes;

    const allOps = getOps().slice();
    const op = {
      id: opId,
      unit_id: wo.unit_id,
      booking_id: wo.booking_id || null,
      supplier_id: wo.supplier_id,
      work_order_id: wo.id,
      op_kind: 'SUPPLIER_ACCRUAL',
      state: 'POSTED',
      channel: 'INTERNAL',
      settlement_amount: M.fromUnits(M.toUnits(amt)),
      settlement_currency: curr,
      effect_bucket: 'SUPPLIER_PAYABLE',
      description: desc || `استحقاق ${wo.id}`,
      journal_id: jRes.journal_id,
      posted_at: U.nowIso(),
      created_actor: U.currentActor().userId,
      row_version: 1
    };
    allOps.unshift(op);
    setOps(allOps);
    U.logAudit('supplier.accrual.posted', 'financial_operation', opId, { wo_id: wo.id, supplier_id: wo.supplier_id, amount: amt, curr });
    U.bus.emit('supplier:updated', { id: opId });
    return { ok: true, op };
  }

  function submitSupplierPayoutRequest(payload) {
    if (!U.hasPerm('finance') && !U.hasPerm('pay') && !U.hasPerm('approve')) {
      return { ok: false, code: 403, error: 'تحتاج صلاحية المالية لإعداد طلب صرف مورد.' };
    }
    const { accrual_id, supplier_id, work_order_id, beneficiary_id, fund_account_id, amount, currency_code, note, posting_date } = payload;
    const accOp = accrual_id ? getOps().find(o => o.id === accrual_id) : null;
    const supId = (accOp && accOp.supplier_id) || supplier_id;
    const curr = String((accOp && accOp.settlement_currency) || currency_code || 'YER').toUpperCase();
    const unitId = (accOp && accOp.unit_id) || (getSupplierById(supId) && getSupplierById(supId).managing_unit_id) || 'BR-SAN';
    const amt = Number(amount);
    if (!supId) return { ok: false, code: 422, error: 'يجب تحديد المورد.' };
    if (!M.isValidPositive(amt)) return { ok: false, code: 422, error: 'مبلغ الصرف يجب أن يكون موجباً.' };

    // Strict Beneficiary Verification Gate (422) — blocks BEN-004 (PENDING_APPROVAL)
    const benGate = checkBeneficiaryGate(supId, curr, beneficiary_id);
    if (!benGate.ok) return benGate;
    const ben = benGate.beneficiary;

    if (accOp) {
      const cChk = C.assertSame(accOp.settlement_currency, curr, `عملة الصرف (${curr}) تختلف عن عملة الاستحقاق (${accOp.settlement_currency}).`);
      if (!cChk.ok) return cChk;
      const st = accrualStats(accOp);
      if (M.toUnits(amt) > M.toUnits(st.remainingAllocatable)) {
        return { ok: false, code: 409, error: `المبلغ يتجاوز المتاح للصرف من الاستحقاق (${M.fmt(st.remainingAllocatable, curr)}).` };
      }
    }

    // V46.3 same-currency balance guard (409)
    const balChk = ACC.assertSufficientBalance(fund_account_id, curr, amt);
    if (!balChk.ok) return balChk;

    // Period lock check (409)
    const pDate = posting_date || U.nowIso();
    const lockChk = LOCK.assertOpen([fund_account_id], pDate);
    if (!lockChk.ok) return lockChk;

    const fundAcc = ACC.get(fund_account_id);
    const actor = U.currentActor();
    const opId = U.uid('OP-PAY');
    const op = {
      id: opId,
      unit_id: unitId,
      booking_id: (accOp && accOp.booking_id) || null,
      supplier_id: supId,
      work_order_id: (accOp && accOp.work_order_id) || work_order_id || null,
      source_op_id: accOp ? accOp.id : null,
      beneficiary_id: ben.id,
      beneficiary_mask: ben.account_mask || '••••',
      beneficiary_channel: ben.channel_name || ben.channel_id || '',
      op_kind: 'SUPPLIER_PAYOUT',
      state: 'AWAITING_APPROVAL',
      channel: fundAcc.account_kind === 'CASH' ? 'CASH' : 'BANK',
      channel_account_id: fund_account_id,
      fund_account_id: fund_account_id,
      settlement_amount: M.fromUnits(M.toUnits(amt)),
      settlement_currency: curr,
      effect_bucket: 'SUPPLIER_PAYABLE',
      description: note || `طلب صرف مورد ${getSupplierName(supId)}`,
      requested_by_user_id: actor.userId,
      created_actor: actor.userId,
      decided_by_user_id: null,
      executed_by_user_id: null,
      approval_id: U.uid('AP'),
      intended_posting_date: pDate,
      posted_at: null,
      row_version: 1,
      created_at: U.nowIso()
    };

    const allOps = getOps().slice();
    allOps.unshift(op);
    setOps(allOps);
    U.logAudit('supplier.payout.requested', 'financial_operation', opId, { supplier_id: supId, beneficiary_id: ben.id, amount: amt, curr });
    U.pushNotification('طلب صرف مورد جديد بانتظار المراجعة', `${opId} — ${getSupplierName(supId)} (${M.fmt(amt, curr)})`, 'warning', PAGE_ID);
    U.bus.emit('supplier:updated', { id: opId });
    return { ok: true, op };
  }

  function submitSupplierAdvanceRequest(payload) {
    if (!U.hasPerm('finance') && !U.hasPerm('pay') && !U.hasPerm('approve')) {
      return { ok: false, code: 403, error: 'تحتاج صلاحية المالية لإعداد طلب مقدم مورد.' };
    }
    const { supplier_id, work_order_id, beneficiary_id, fund_account_id, amount, currency_code, note, posting_date } = payload;
    const wo = work_order_id ? getWorkOrderById(work_order_id) : null;
    const supId = (wo && wo.supplier_id) || supplier_id;
    const curr = String((wo && wo.currency_code) || currency_code || 'YER').toUpperCase();
    const unitId = (wo && wo.unit_id) || (getSupplierById(supId) && getSupplierById(supId).managing_unit_id) || 'BR-SAN';
    const amt = Number(amount);
    if (!supId) return { ok: false, code: 422, error: 'يجب تحديد المورد.' };
    if (!M.isValidPositive(amt)) return { ok: false, code: 422, error: 'مبلغ المقدم يجب أن يكون موجباً.' };

    // Strict Beneficiary Verification Gate (422)
    const benGate = checkBeneficiaryGate(supId, curr, beneficiary_id);
    if (!benGate.ok) return benGate;
    const ben = benGate.beneficiary;

    // V46.3 same-currency balance guard (409)
    const balChk = ACC.assertSufficientBalance(fund_account_id, curr, amt);
    if (!balChk.ok) return balChk;

    const pDate = posting_date || U.nowIso();
    const lockChk = LOCK.assertOpen([fund_account_id], pDate);
    if (!lockChk.ok) return lockChk;

    const fundAcc = ACC.get(fund_account_id);
    const actor = U.currentActor();
    const opId = U.uid('OP-SADV');
    const op = {
      id: opId,
      unit_id: unitId,
      booking_id: (wo && wo.booking_id) || null,
      supplier_id: supId,
      work_order_id: wo ? wo.id : null,
      beneficiary_id: ben.id,
      beneficiary_mask: ben.account_mask || '••••',
      beneficiary_channel: ben.channel_name || ben.channel_id || '',
      op_kind: 'SUPPLIER_ADVANCE',
      state: 'AWAITING_APPROVAL',
      channel: fundAcc.account_kind === 'CASH' ? 'CASH' : 'BANK',
      channel_account_id: fund_account_id,
      fund_account_id: fund_account_id,
      settlement_amount: M.fromUnits(M.toUnits(amt)),
      settlement_currency: curr,
      effect_bucket: 'SUPPLIER_ADVANCE',
      description: note || `دفعة مقدمة للمورد ${getSupplierName(supId)}`,
      requested_by_user_id: actor.userId,
      created_actor: actor.userId,
      decided_by_user_id: null,
      executed_by_user_id: null,
      approval_id: U.uid('AP'),
      intended_posting_date: pDate,
      posted_at: null,
      row_version: 1,
      created_at: U.nowIso()
    };

    const allOps = getOps().slice();
    allOps.unshift(op);
    setOps(allOps);
    U.logAudit('supplier.advance.requested', 'financial_operation', opId, { supplier_id: supId, beneficiary_id: ben.id, amount: amt, curr });
    U.pushNotification('طلب مقدم مورد جديد بانتظار المراجعة', `${opId} — ${getSupplierName(supId)} (${M.fmt(amt, curr)})`, 'warning', PAGE_ID);
    U.bus.emit('supplier:updated', { id: opId });
    return { ok: true, op };
  }

  function reviewOp(opId, approve, reason) {
    const allOps = getOps().slice();
    const idx = allOps.findIndex(o => o.id === opId);
    if (idx < 0) return { ok: false, code: 404, error: 'العملية غير موجودة.' };
    const op = allOps[idx];
    if (op.state !== 'AWAITING_APPROVAL') {
      return { ok: false, code: 409, error: `العملية ليست بانتظار المراجعة (${op.state}).` };
    }
    const actor = U.currentActor();
    const sodChk = SOD.assertReviewer(op, actor);
    if (!sodChk.ok) return sodChk;

    allOps[idx] = Object.assign({}, op, {
      state: approve ? 'APPROVED' : 'REJECTED',
      decided_by_user_id: actor.userId,
      decided_at: U.nowIso(),
      decision_reason: reason || (approve ? 'تمت المراجعة والاعتماد' : 'تم الرفض'),
      row_version: (op.row_version || 1) + 1
    });
    setOps(allOps);
    U.logAudit(approve ? 'supplier.op.approved' : 'supplier.op.rejected', 'financial_operation', opId, { reviewer: actor.userId, reason });
    U.bus.emit('supplier:updated', { id: opId });
    return { ok: true, op: allOps[idx] };
  }

  function executeOp(opId, extRef, postingDate) {
    const allOps = getOps().slice();
    const idx = allOps.findIndex(o => o.id === opId);
    if (idx < 0) return { ok: false, code: 404, error: 'العملية غير موجودة.' };
    const op = allOps[idx];
    if (op.state !== 'APPROVED' && op.state !== 'EXECUTION_PENDING') {
      return { ok: false, code: 409, error: `يجب أن تكون العملية معتمدة للتنفيذ أولاً (${op.state}).` };
    }
    const actor = U.currentActor();
    const sodChk = SOD.assertExecutor(op, actor);
    if (!sodChk.ok) return sodChk;

    const curr = String(op.settlement_currency || 'YER').toUpperCase();
    const amt = op.settlement_amount != null ? op.settlement_amount : op.amount;
    const postAt = postingDate || op.intended_posting_date || U.nowIso();

    // Strict Beneficiary Verification Gate re-check at execution time (422)
    if (op.op_kind === 'SUPPLIER_PAYOUT' || op.op_kind === 'SUPPLIER_ADVANCE') {
      const benGate = checkBeneficiaryGate(op.supplier_id, curr, op.beneficiary_id);
      if (!benGate.ok) return benGate;
    }

    // Period lock check (409)
    const lockTargets = [op.fund_account_id].filter(Boolean);
    const debitKind = op.op_kind === 'SUPPLIER_ADVANCE' ? 'SUPPLIER_ADVANCE' : 'SUPPLIER_PAYABLE';
    const debitAcc = ACC.ensureSystemAccount(op.unit_id, debitKind, curr);
    lockTargets.push(debitAcc.id);
    const lockChk = LOCK.assertOpen(lockTargets, postAt);
    if (!lockChk.ok) return lockChk;

    // V46.3 same-currency balance guard (409) — exclude this op's own reservation by comparing raw balance vs other reserved
    const fundAcc = ACC.get(op.fund_account_id);
    if (!fundAcc) return { ok: false, code: 409, error: 'حساب الصرف غير موجود.' };
    const currChk = C.assertSame(fundAcc.currency_code, curr, `عملة الحساب (${fundAcc.currency_code}) لا تطابق عملة الصرف (${curr}).`);
    if (!currChk.ok) return currChk;
    const rawBal = ACC.getBalance(op.fund_account_id);
    const otherReserved = Math.max(0, M.sub(ACC.getReservedOutflow(op.fund_account_id), amt));
    const availForThis = M.sub(rawBal, otherReserved);
    if (M.toUnits(amt) > M.toUnits(availForThis)) {
      return {
        ok: false,
        code: 409,
        error: `رصيد الحساب (${fundAcc.account_code}) بعملة ${curr} غير كافٍ: المطلوب ${M.fmt(amt, curr)} والمتاح ${M.fmt(availForThis, curr)}.`
      };
    }

    const voucherNo = OPS.nextDocNo('SV', op.unit_id);
    const jRes = LED.postJournal({
      operation_id: op.id,
      op_kind: op.op_kind,
      unit_id: op.unit_id,
      booking_id: op.booking_id || null,
      currency_code: curr,
      posted_at: postAt,
      idempotency_key: `EXEC-${op.id}`,
      description: op.op_kind === 'SUPPLIER_ADVANCE'
        ? `صرف مقدم مورد ${voucherNo} — ${getSupplierName(op.supplier_id)}`
        : `صرف مستحق مورد ${voucherNo} — ${getSupplierName(op.supplier_id)}`,
      lines: [
        { account_id: debitAcc.id, direction: 'DEBIT', amount: amt, description: `${debitKind === 'SUPPLIER_ADVANCE' ? 'إثبات مقدم مورد' : 'سداد ذمة مورد'} ${voucherNo}` },
        { account_id: fundAcc.id, direction: 'CREDIT', amount: amt, description: `صرف ${voucherNo} (${op.beneficiary_mask || '—'})` }
      ],
      actor
    });
    if (!jRes.ok) return jRes;

    const updated = Object.assign({}, op, {
      state: 'POSTED',
      voucher_no: voucherNo,
      external_reference: extRef || op.external_reference || voucherNo,
      executed_by_user_id: actor.userId,
      executed_at: U.nowIso(),
      posted_at: postAt,
      journal_id: jRes.journal_id,
      row_version: (op.row_version || 1) + 1
    });
    allOps[idx] = updated;
    setOps(allOps);
    registerDocumentForVoucher(updated, voucherNo, 'SUPPLIER_VOUCHER');
    U.logAudit('supplier.op.executed', 'financial_operation', op.id, { voucher_no: voucherNo, executor: actor.userId, journal_id: jRes.journal_id });
    U.pushNotification('تم تنفيذ وصرف سند مورد رسمي', `صدر السند ${voucherNo} بمبلغ ${M.fmt(amt, curr)}`, 'success', PAGE_ID);
    U.bus.emit('supplier:updated', { id: op.id });
    return { ok: true, op: updated, voucher_no: voucherNo };
  }

  function postAdvanceOffset(payload) {
    if (!U.hasPerm('finance') && !U.hasPerm('pay') && !U.hasPerm('approve')) {
      return { ok: false, code: 403, error: 'تحتاج صلاحية المالية لإجراء مقاصة مقدم مورد.' };
    }
    const { advance_id, accrual_id, amount, note } = payload;
    const advOp = getOps().find(o => o.id === advance_id && o.op_kind === 'SUPPLIER_ADVANCE' && o.state === 'POSTED');
    if (!advOp) return { ok: false, code: 404, error: 'سجل مقدم المورد غير موجود أو غير مرحّل.' };
    const accOp = getOps().find(o => o.id === accrual_id && o.op_kind === 'SUPPLIER_ACCRUAL' && o.state === 'POSTED');
    if (!accOp) return { ok: false, code: 404, error: 'سجل الاستحقاق غير موجود أو غير مرحّل.' };

    if (advOp.supplier_id !== accOp.supplier_id) {
      return { ok: false, code: 422, error: 'يجب أن يكون المقدم والاستحقاق لنفس المورد.' };
    }
    const currChk = C.assertSame(advOp.settlement_currency, accOp.settlement_currency, 'عملة المقدم تختلف عن عملة الاستحقاق — يمنع المقاصة عبر عملتين.');
    if (!currChk.ok) return currChk;

    const amt = Number(amount);
    if (!M.isValidPositive(amt)) return { ok: false, code: 422, error: 'مبلغ المقاصة يجب أن يكون موجباً.' };

    const curr = String(advOp.settlement_currency).toUpperCase();
    const advRem = advanceStats(advOp).remainingAllocatable;
    const accRem = accrualStats(accOp).remainingAllocatable;
    if (M.toUnits(amt) > M.toUnits(advRem)) {
      return { ok: false, code: 409, error: `المبلغ يتجاوز رصيد المقدم المتاح للمقاصة (${M.fmt(advRem, curr)}).` };
    }
    if (M.toUnits(amt) > M.toUnits(accRem)) {
      return { ok: false, code: 409, error: `المبلغ يتجاوز رصيد الاستحقاق المتبقي (${M.fmt(accRem, curr)}).` };
    }

    const payAcc = ACC.ensureSystemAccount(accOp.unit_id, 'SUPPLIER_PAYABLE', curr);
    const advAcc = ACC.ensureSystemAccount(advOp.unit_id, 'SUPPLIER_ADVANCE', curr);
    const lockChk = LOCK.assertOpen([payAcc.id, advAcc.id], U.nowIso());
    if (!lockChk.ok) return lockChk;

    const opId = U.uid('OP-OFF');
    const jRes = LED.postJournal({
      operation_id: opId,
      op_kind: 'ADVANCE_OFFSET',
      unit_id: accOp.unit_id,
      booking_id: accOp.booking_id || advOp.booking_id || null,
      currency_code: curr,
      description: note || `مقاصة مقدم مورد ${advOp.id} مقابل استحقاق ${accOp.id}`,
      idempotency_key: `OFF-${opId}`,
      lines: [
        { account_id: payAcc.id, direction: 'DEBIT', amount: amt, description: `تخفيض ذمة المورد بمقاصة ${advOp.voucher_no || advOp.id}` },
        { account_id: advAcc.id, direction: 'CREDIT', amount: amt, description: `تصفية مقدم مورد ${advOp.voucher_no || advOp.id}` }
      ]
    });
    if (!jRes.ok) return jRes;

    const op = {
      id: opId,
      unit_id: accOp.unit_id,
      booking_id: accOp.booking_id || null,
      supplier_id: accOp.supplier_id,
      work_order_id: accOp.work_order_id || advOp.work_order_id || null,
      source_op_id: accOp.id,
      advance_source_id: advOp.id,
      op_kind: 'ADVANCE_OFFSET',
      state: 'POSTED',
      channel: 'INTERNAL',
      settlement_amount: M.fromUnits(M.toUnits(amt)),
      settlement_currency: curr,
      effect_bucket: 'SUPPLIER_PAYABLE',
      description: note || `مقاصة مقدم ${advOp.voucher_no || advOp.id} مقابل ${accOp.work_order_id || accOp.id}`,
      journal_id: jRes.journal_id,
      posted_at: U.nowIso(),
      created_actor: U.currentActor().userId,
      row_version: 1
    };
    const allOps = getOps().slice();
    allOps.unshift(op);
    setOps(allOps);
    U.logAudit('supplier.advance.offset', 'financial_operation', opId, { advance_id, accrual_id, amount: amt, curr });
    U.bus.emit('supplier:updated', { id: opId });
    return { ok: true, op };
  }

  // =========================================================================
  // 4. Official A4 Arabic Supplier Payout Voucher (SV-*)
  // =========================================================================
  function openVoucherPrint(op) {
    const sup = getSupplierById(op.supplier_id);
    const ben = op.beneficiary_id ? getBeneficiaryById(op.beneficiary_id) : null;
    const maskedText = op.beneficiary_mask || (ben ? ben.account_mask : '—');
    const chLabel = op.beneficiary_channel || (ben ? (ben.channel_name || ben.channel_id) : op.channel);
    const kindLabel = op.op_kind === 'SUPPLIER_ADVANCE' ? 'سند صرف دفعة مقدمة لمورد' : 'سند صرف مستحق مورد رسمي';
    const makerName = U.getUserName(op.requested_by_user_id || op.created_actor);
    const revName = U.getUserName(op.decided_by_user_id);
    const execName = U.getUserName(op.executed_by_user_id);
    const fundAcc = op.fund_account_id ? ACC.get(op.fund_account_id) : null;

    const html = PRN.renderVoucherHtml({
      title: kindLabel,
      docNo: op.voucher_no || op.id,
      date: String(op.posted_at || op.created_at || U.todayIso()).slice(0, 10),
      branch: U.getBranchName(op.unit_id),
      currency: `${op.settlement_currency} (${C.LABELS[op.settlement_currency] || ''})`,
      meta: [
        { label: 'اسم المورد', value: `${getSupplierName(op.supplier_id)} (${op.supplier_id})` },
        { label: 'مرجع أمر التوريد', value: op.work_order_id || '—' },
        { label: 'قناة الصرف والمستفيد الموثّق', value: `${chLabel} · ${maskedText}` },
        { label: 'مرجع المستفيد / الإصدار', value: ben ? `${ben.id} (v${ben.beneficiary_version || 1})` : (op.beneficiary_id || '—') },
        { label: 'حساب الخزينة / البنك', value: fundAcc ? `${fundAcc.account_name} (${fundAcc.account_code})` : (op.fund_account_id || '—') },
        { label: 'رقم العملية / الحوالة', value: op.external_reference || op.id },
        { label: 'حالة الاعتماد', value: (OP_STATE_META[op.state] && OP_STATE_META[op.state].label) || op.state },
        { label: 'رقم الحجز المرتبط', value: op.booking_id || '—' }
      ],
      summaryHtml: `
        <div style="border:1.5px solid #0f172a;border-radius:10px;padding:12px 14px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;background:#f8fafc;">
          <div style="font-size:13px;font-weight:700;">المبلغ المصروف (${op.op_kind === 'SUPPLIER_ADVANCE' ? 'دفعة مقدمة' : 'سداد مستحق'}):</div>
          <div style="font-size:20px;font-weight:800;color:#0f172a;" class="m5a-ltr">${U.esc(M.fmt(op.settlement_amount, op.settlement_currency))}</div>
        </div>
      `,
      columns: ['#', 'البيان المحاسبي', 'الجانب', 'الحساب', 'المبلغ'],
      rows: [
        [
          '1',
          U.esc(op.op_kind === 'SUPPLIER_ADVANCE' ? 'إثبات دفعة مقدمة للمورد' : 'سداد ذمة ومستحق مورد'),
          'مدين (DR)',
          op.op_kind === 'SUPPLIER_ADVANCE' ? '1310 · مقدمات الموردين' : '2210 · ذمم الموردين',
          `<span class="m5a-ltr">${U.esc(M.fmt(op.settlement_amount, op.settlement_currency))}</span>`
        ],
        [
          '2',
          U.esc(`صرف عبر ${chLabel} (${maskedText})`),
          'دائن (CR)',
          U.esc(fundAcc ? `${fundAcc.account_code}` : (op.channel === 'CASH' ? '1010 · الصندوق' : '1020 · البنك')),
          `<span class="m5a-ltr">${U.esc(M.fmt(op.settlement_amount, op.settlement_currency))}</span>`
        ]
      ],
      footerNote: `ملاحظة أمنية: يتم عرض الحساب المصرفي/المحفظة بصيغة مقنّعة فقط (${maskedText}) ولا تُطبع الأرقام الخام على السند. ${sup && sup.contact_person ? 'مسؤول التواصل لدى المورد: ' + sup.contact_person : ''}`,
      signatures: [
        `المُعدّ (Maker): ${makerName}`,
        `المراجع المستقل (Reviewer): ${revName}`,
        `المنفّذ / الصندوق (Executor): ${execName}`
      ]
    });

    PRN.printHtml(html, `معاينة السند الرسمي — ${op.voucher_no || op.id}`);
  }

  // =========================================================================
  // 5. Modals & Drawers
  // =========================================================================
  function buildTreasuryAccountOptions(curr, unitId) {
    let list = ACC.list({ treasuryOnly: true, activeOnly: true });
    if (curr && curr !== 'ALL') list = list.filter(a => a.currency_code === curr);
    if (unitId && unitId !== 'ALL') {
      const sameUnit = list.filter(a => a.unit_id === unitId);
      if (sameUnit.length) list = sameUnit;
    }
    return list.map(a => {
      const avail = ACC.getAvailableBalance(a.id);
      return {
        value: a.id,
        label: `${a.account_name}`,
        meta: `المتاح: ${M.fmt(avail, a.currency_code)}`
      };
    });
  }

  function openNewPayoutModal(opts, rerender) {
    const preAcc = opts && opts.accrualOp ? opts.accrualOp : null;
    const isAdvance = !!(opts && opts.mode === 'ADVANCE');
    const suppliers = getSuppliers();
    const initialSupId = (preAcc && preAcc.supplier_id) || (opts && opts.supplier_id) || (suppliers[0] && suppliers[0].id) || '';
    const initialCurr = String((preAcc && preAcc.settlement_currency) || (opts && opts.currency_code) || (getSupplierById(initialSupId) && getSupplierById(initialSupId).currency_code) || 'YER').toUpperCase();
    const initialUnit = (preAcc && preAcc.unit_id) || (getSupplierById(initialSupId) && getSupplierById(initialSupId).managing_unit_id) || 'BR-SAN';
    const initialAmt = preAcc ? accrualStats(preAcc).remainingAllocatable : ((opts && opts.amount) || '');
    const initialWo = (preAcc && preAcc.work_order_id) || (opts && opts.work_order_id) || '';

    let selSupId = initialSupId;
    let selCurr = initialCurr;
    let selBenId = '';
    let selFundId = '';

    function computeBenHtml() {
      const bens = (getDb().beneficiaries || []).filter(b => b.owner_kind === 'SUPPLIER' && b.owner_id === selSupId);
      const exactMatch = bens.filter(b => !selCurr || b.currency_code === selCurr);
      const list = exactMatch.length ? exactMatch : bens;
      if (!list.length) {
        selBenId = '';
        return `<div class="m5a-banner m5a-banner-err">⚠ لا يوجد مستفيد بنكي مسجّل لهذا المورد (${U.esc(selSupId)}). يمكنك إضافته من شاشة #18 المستفيدون.</div>`;
      }
      if (!selBenId || !list.some(b => b.id === selBenId)) {
        const active = list.find(b => b.state === 'ACTIVE' && b.beneficiary_verified_at);
        selBenId = (active || list[0]).id;
      }
      const chosen = list.find(b => b.id === selBenId);
      const isBlocked = !chosen || chosen.state !== 'ACTIVE' || !chosen.beneficiary_verified_at;
      const optsHtml = UI.ddHtml('ben', list.map(b => ({
        value: b.id,
        label: `${b.id} · ${b.channel_name || b.channel_id} (${b.account_mask || '••••'})`,
        meta: `${b.currency_code} · ${b.state === 'ACTIVE' ? 'معتمد' : 'بانتظار الاعتماد'}`
      })), selBenId, 'اختر المستفيد...');
      return `
        <div class="m5f-benef-card ${isBlocked ? 'm5f-benef-blocked' : 'm5f-benef-ok'}">
          <div class="m5a-field">
            <label class="m5a-label">المستفيد البنكي / المحفظة (مقنّع أمنياً فقط)</label>
            ${optsHtml}
          </div>
          ${isBlocked
            ? `<div style="font-size:12px;font-weight:700;color:#991b1b;">⛔ بوابة التحقق (HTTP 422): هذا المستفيد (${U.esc(chosen ? chosen.id : '—')}) غير معتمد (${U.esc(chosen ? chosen.state : '')}) — يجب اعتماد بيانات المستفيد البنكي للمورد أولًا.</div>`
            : `<div style="font-size:12px;font-weight:700;color:#166534;">✓ مستفيد معتمد وموثّق: <span class="m5f-mask">${U.esc(chosen.account_mask || '••••')}</span> · ${U.esc(chosen.channel_name || chosen.channel_id)} (${U.esc(chosen.currency_code)})</div>`
          }
        </div>
      `;
    }

    function computeFundOptions() {
      const optsList = buildTreasuryAccountOptions(selCurr, preAcc ? preAcc.unit_id : initialUnit);
      if (!optsList.length) {
        const allSame = buildTreasuryAccountOptions(selCurr, 'ALL');
        if (!selFundId || !allSame.some(x => x.value === selFundId)) selFundId = allSame[0] ? allSame[0].value : '';
        return allSame;
      }
      if (!selFundId || !optsList.some(x => x.value === selFundId)) selFundId = optsList[0] ? optsList[0].value : '';
      return optsList;
    }

    const modalTitle = isAdvance
      ? 'إعداد طلب دفعة مقدمة لمورد (SUPPLIER_ADVANCE)'
      : (preAcc ? `إعداد طلب صرف مقابل الاستحقاق ${preAcc.work_order_id || preAcc.id}` : 'إعداد طلب صرف مورد (SUPPLIER_PAYOUT)');

    const bodyHtml = `
      <div id="m5fFormErr"></div>
      <div class="m5a-grid-2">
        <div class="m5a-field">
          <label class="m5a-label">المورد</label>
          ${UI.ddHtml('supplier', suppliers.map(s => ({
            value: s.id,
            label: `${s.name || s.supplier_name}`,
            meta: `${s.id} · ${s.currency_code || ''}`
          })), selSupId, 'اختر المورد...')}
        </div>
        <div class="m5a-field">
          <label class="m5a-label">العملة (معزولة — لا خلط عملات)</label>
          ${UI.ddHtml('curr', C.SUPPORTED.map(c => ({ value: c, label: `${c} — ${C.LABELS[c]}` })), selCurr, 'العملة')}
        </div>
      </div>
      <div id="m5fBenBox">${computeBenHtml()}</div>
      <div class="m5a-grid-2">
        <div class="m5a-field">
          <label class="m5a-label">حساب الصرف (الخزينة / البنك بنفس العملة)</label>
          <div id="m5fFundBox">${UI.ddHtml('fund', computeFundOptions(), selFundId, 'اختر حساب الصرف...')}</div>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">المبلغ المطلوب (${U.esc(selCurr)})</label>
          <input type="number" step="any" min="0.01" class="m5a-input m5a-ltr" id="m5fAmt" value="${U.esc(initialAmt)}" placeholder="0.00">
        </div>
      </div>
      <div class="m5a-grid-2">
        <div class="m5a-field">
          <label class="m5a-label">مرجع أمر التوريد (اختياري)</label>
          <input type="text" class="m5a-input m5a-ltr" id="m5fWo" value="${U.esc(initialWo)}" placeholder="WO-SUP-...">
        </div>
        <div class="m5a-field">
          <label class="m5a-label">تاريخ القيد المقترح</label>
          <input type="date" class="m5a-input m5a-ltr" id="m5fDate" value="${U.todayIso()}">
        </div>
      </div>
      <div class="m5a-field">
        <label class="m5a-label">البيان / ملاحظات الصرف</label>
        <textarea class="m5a-textarea" id="m5fNote" placeholder="وصف مختصر لسبب الصرف...">${U.esc(preAcc ? `صرف مستحق أمر التوريد ${preAcc.work_order_id || preAcc.id}` : '')}</textarea>
      </div>
      <div class="m5a-banner m5a-banner-info">
        <span>ℹ️ يُحفظ الطلب في حالة <strong>AWAITING_APPROVAL</strong> ضمن مسار الرقابة الثلاثية (Maker → Reviewer → Executor) ولا يُرحّل إلى الأستاذ العام إلا بعد اعتماد المراجع المستقل وتنفيذ أمين الصندوق.</span>
      </div>
    `;

    UI.openModal({
      title: modalTitle,
      bodyHtml,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5fSubmitBtn">رفع الطلب للمراجعة</button>
      `,
      onMount(el, close) {
        function bindInner() {
          UI.bindDropdowns(el, (id, val) => {
            if (id === 'supplier') {
              selSupId = val;
              const s = getSupplierById(val);
              if (s && s.currency_code && !preAcc) {
                selCurr = s.currency_code;
                const currDd = el.querySelector('[data-m5a-dd="curr"]');
                if (currDd) {
                  currDd.setAttribute('data-value', selCurr);
                  const lbl = currDd.querySelector('.m5a-dd-lbl');
                  if (lbl) lbl.textContent = `${selCurr} — ${C.LABELS[selCurr]}`;
                }
              }
              selBenId = '';
              el.querySelector('#m5fBenBox').innerHTML = computeBenHtml();
              el.querySelector('#m5fFundBox').innerHTML = UI.ddHtml('fund', computeFundOptions(), selFundId, 'اختر حساب الصرف...');
              bindInner();
            } else if (id === 'curr') {
              selCurr = val;
              selBenId = '';
              el.querySelector('#m5fBenBox').innerHTML = computeBenHtml();
              el.querySelector('#m5fFundBox').innerHTML = UI.ddHtml('fund', computeFundOptions(), selFundId, 'اختر حساب الصرف...');
              bindInner();
            } else if (id === 'ben') {
              selBenId = val;
              el.querySelector('#m5fBenBox').innerHTML = computeBenHtml();
              bindInner();
            } else if (id === 'fund') {
              selFundId = val;
            }
          });
        }
        bindInner();

        const btn = el.querySelector('#m5fSubmitBtn');
        if (btn) btn.addEventListener('click', () => {
          const errBox = el.querySelector('#m5fFormErr');
          const amt = Number(el.querySelector('#m5fAmt').value);
          const woVal = el.querySelector('#m5fWo').value.trim();
          const dtVal = el.querySelector('#m5fDate').value;
          const noteVal = el.querySelector('#m5fNote').value.trim();
          const res = isAdvance
            ? submitSupplierAdvanceRequest({
              supplier_id: selSupId,
              work_order_id: woVal || null,
              beneficiary_id: selBenId,
              fund_account_id: selFundId,
              amount: amt,
              currency_code: selCurr,
              note: noteVal,
              posting_date: dtVal ? (dtVal + 'T12:00:00Z') : U.nowIso()
            })
            : submitSupplierPayoutRequest({
              accrual_id: preAcc ? preAcc.id : null,
              supplier_id: selSupId,
              work_order_id: woVal || null,
              beneficiary_id: selBenId,
              fund_account_id: selFundId,
              amount: amt,
              currency_code: selCurr,
              note: noteVal,
              posting_date: dtVal ? (dtVal + 'T12:00:00Z') : U.nowIso()
            });

          if (!res.ok) {
            errBox.innerHTML = `<div class="m5a-banner m5a-banner-err">⛔ خطأ (${res.code || 400}): ${U.esc(res.error)}</div>`;
            UI.toast(res.error, 'error');
            return;
          }
          close();
          UI.toast(`تم رفع الطلب ${res.op.id} إلى طابور الاعتماد الثلاثي`, 'success');
          if (rerender) rerender();
        });
      }
    });
  }

  function openAdvanceOffsetModal(advOp, rerender) {
    const accruals = getOps().filter(o =>
      o.op_kind === 'SUPPLIER_ACCRUAL' &&
      o.state === 'POSTED' &&
      o.supplier_id === advOp.supplier_id &&
      o.settlement_currency === advOp.settlement_currency &&
      accrualStats(o).remainingAllocatable > 0
    );
    const advRem = advanceStats(advOp).remainingAllocatable;
    let selAccId = accruals[0] ? accruals[0].id : '';
    const defaultAmt = accruals[0] ? Math.min(advRem, accrualStats(accruals[0]).remainingAllocatable) : advRem;

    UI.openModal({
      title: `مقاصة مقدم مورد (${advOp.voucher_no || advOp.id})`,
      bodyHtml: `
        <div id="m5fOffErr"></div>
        <div class="m5f-detail-grid">
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المورد</span><span class="m5f-detail-val">${U.esc(getSupplierName(advOp.supplier_id))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المقدم المتاح للمقاصة</span><span class="m5f-detail-val m5a-ltr">${U.esc(M.fmt(advRem, advOp.settlement_currency))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">العملة</span><span class="m5f-detail-val">${U.esc(advOp.settlement_currency)}</span></div>
        </div>
        ${accruals.length ? `
          <div class="m5a-field">
            <label class="m5a-label">الاستحقاق المقابل (نفس المورد ونفس العملة)</label>
            ${UI.ddHtml('off_acc', accruals.map(a => ({
              value: a.id,
              label: `${a.work_order_id || a.id} — ${getSupplierName(a.supplier_id)}`,
              meta: `المتبقي: ${M.fmt(accrualStats(a).remainingAllocatable, a.settlement_currency)}`
            })), selAccId, 'اختر الاستحقاق...')}
          </div>
          <div class="m5a-field">
            <label class="m5a-label">مبلغ المقاصة (${U.esc(advOp.settlement_currency)})</label>
            <input type="number" step="any" min="0.01" class="m5a-input m5a-ltr" id="m5fOffAmt" value="${U.esc(defaultAmt)}">
          </div>
          <div class="m5a-field">
            <label class="m5a-label">البيان</label>
            <textarea class="m5a-textarea" id="m5fOffNote" placeholder="تفاصيل المقاصة...">مقاصة مقدم ${advOp.voucher_no || advOp.id}</textarea>
          </div>
          <div class="m5a-banner m5a-banner-info">قيد المقاصة: <strong>DR SUPPLIER_PAYABLE (2210) / CR SUPPLIER_ADVANCE (1310)</strong> بنفس العملة.</div>
        ` : `<div class="m5a-banner m5a-banner-warn">لا توجد استحقاقات مفتوحة (SUPPLIER_ACCRUAL) للمورد ${U.esc(getSupplierName(advOp.supplier_id))} بعملة ${U.esc(advOp.settlement_currency)} للمقاصة حالياً.</div>`}
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>
        ${accruals.length ? `<button type="button" class="m5a-btn m5a-btn-primary" id="m5fOffBtn">تنفيذ قيد المقاصة</button>` : ''}
      `,
      onMount(el, close) {
        UI.bindDropdowns(el, (id, val) => {
          if (id === 'off_acc') selAccId = val;
        });
        const btn = el.querySelector('#m5fOffBtn');
        if (btn) btn.addEventListener('click', () => {
          const res = postAdvanceOffset({
            advance_id: advOp.id,
            accrual_id: selAccId,
            amount: Number(el.querySelector('#m5fOffAmt').value),
            note: el.querySelector('#m5fOffNote').value.trim()
          });
          if (!res.ok) {
            el.querySelector('#m5fOffErr').innerHTML = `<div class="m5a-banner m5a-banner-err">⛔ (${res.code || 400}): ${U.esc(res.error)}</div>`;
            return;
          }
          close();
          UI.toast(`تم ترحيل قيد المقاصة ${res.op.id}`, 'success');
          if (rerender) rerender();
        });
      }
    });
  }

  function openNewAccrualModal(wo, rerender) {
    const amtDefault = wo.accepted_amount || wo.submitted_amount || wo.agreed_amount || wo.total_amount || 0;
    UI.openModal({
      title: `تثبيت استحقاق أمر توريد (${wo.id})`,
      size: 'sm',
      bodyHtml: `
        <div id="m5fAccErr"></div>
        <div class="m5f-detail-grid">
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المورد</span><span class="m5f-detail-val">${U.esc(getSupplierName(wo.supplier_id))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">العملة</span><span class="m5f-detail-val">${U.esc(wo.currency_code)}</span></div>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">مبلغ الاستحقاق (${U.esc(wo.currency_code)})</label>
          <input type="number" step="any" min="0.01" class="m5a-input m5a-ltr" id="m5fAccAmt" value="${U.esc(amtDefault)}">
        </div>
        <div class="m5a-field">
          <label class="m5a-label">البيان</label>
          <input type="text" class="m5a-input" id="m5fAccNote" value="${U.esc(`استحقاق أمر توريد ${wo.id}`)}">
        </div>
        <div class="m5a-banner m5a-banner-info">قيد الاستحقاق: <strong>DR SUPPLIER_COST (5110) / CR SUPPLIER_PAYABLE (2210)</strong></div>
      `,
      footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إلغاء</button><button type="button" class="m5a-btn m5a-btn-primary" id="m5fAccSave">تثبيت الاستحقاق</button>`,
      onMount(el, close) {
        const btn = el.querySelector('#m5fAccSave');
        if (btn) btn.addEventListener('click', () => {
          const res = createSupplierAccrual(wo.id, Number(el.querySelector('#m5fAccAmt').value), el.querySelector('#m5fAccNote').value.trim());
          if (!res.ok) {
            el.querySelector('#m5fAccErr').innerHTML = `<div class="m5a-banner m5a-banner-err">⛔ (${res.code || 400}): ${U.esc(res.error)}</div>`;
            return;
          }
          close();
          UI.toast(`تم تثبيت الاستحقاق ${res.op.id}`, 'success');
          if (rerender) rerender();
        });
      }
    });
  }

  function openExecuteModal(op, rerender) {
    const actor = U.currentActor();
    const sodChk = SOD.assertExecutor(op, actor);
    const benGate = checkBeneficiaryGate(op.supplier_id, op.settlement_currency, op.beneficiary_id);
    UI.openModal({
      title: `تنفيذ وصرف العملية (${op.id})`,
      size: 'sm',
      bodyHtml: `
        <div id="m5fExecErr">
          ${!sodChk.ok ? `<div class="m5a-banner m5a-banner-err">⛔ حارس الفصل بين المهام (HTTP 403): ${U.esc(sodChk.error)}</div>` : ''}
          ${sodChk.ok && !benGate.ok ? `<div class="m5a-banner m5a-banner-err">⛔ بوابة المستفيد (HTTP 422): ${U.esc(benGate.error)}</div>` : ''}
        </div>
        <div class="m5f-detail-grid">
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المورد</span><span class="m5f-detail-val">${U.esc(getSupplierName(op.supplier_id))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المبلغ</span><span class="m5f-detail-val m5a-ltr">${U.esc(M.fmt(op.settlement_amount, op.settlement_currency))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المستفيد المقنّع</span><span class="m5f-detail-val"><span class="m5f-mask">${U.esc(op.beneficiary_mask || '—')}</span></span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المُعدّ / المراجع</span><span class="m5f-detail-val">${U.esc(op.requested_by_user_id || '—')} / ${U.esc(op.decided_by_user_id || '—')}</span></div>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">المرجع الخارجي / رقم الحوالة البنكية</label>
          <input type="text" class="m5a-input m5a-ltr" id="m5fExecRef" value="${U.esc(op.external_reference || '')}" placeholder="KRM-TRF-...">
        </div>
        <div class="m5a-field">
          <label class="m5a-label">تاريخ الصرف والترحيل</label>
          <input type="date" class="m5a-input m5a-ltr" id="m5fExecDate" value="${U.todayIso()}">
        </div>
        <div class="m5a-banner m5a-banner-info">عند التنفيذ يُصدر سند <strong>SV-*</strong> ويُرحّل قيد: <strong>DR ${op.op_kind === 'SUPPLIER_ADVANCE' ? 'SUPPLIER_ADVANCE' : 'SUPPLIER_PAYABLE'} / CR CASH|BANK</strong>.</div>
      `,
      footerHtml: `<button type="button" class="m5a-btn" data-m5a-close>إلغاء</button><button type="button" class="m5a-btn m5a-btn-success" id="m5fExecGo">تأكيد التنفيذ وإصدار SV-*</button>`,
      onMount(el, close) {
        const btn = el.querySelector('#m5fExecGo');
        if (btn) btn.addEventListener('click', () => {
          const refVal = el.querySelector('#m5fExecRef').value.trim();
          const dtVal = el.querySelector('#m5fExecDate').value;
          const res = executeOp(op.id, refVal, dtVal ? (dtVal + 'T12:00:00Z') : U.nowIso());
          if (!res.ok) {
            el.querySelector('#m5fExecErr').innerHTML = `<div class="m5a-banner m5a-banner-err">⛔ خطأ (${res.code || 400}): ${U.esc(res.error)}</div>`;
            UI.toast(res.error, 'error');
            return;
          }
          close();
          UI.toast(`تم التنفيذ بنجاح وإصدار السند ${res.voucher_no}`, 'success');
          if (rerender) rerender();
        });
      }
    });
  }

  function openReviewModal(op, rerender) {
    const actor = U.currentActor();
    const sodChk = SOD.assertReviewer(op, actor);
    UI.openModal({
      title: `مراجعة واعتماد الطلب (${op.id})`,
      size: 'sm',
      bodyHtml: `
        <div id="m5fRevErr">
          ${!sodChk.ok ? `<div class="m5a-banner m5a-banner-err">⛔ حارس الفصل بين المهام (HTTP 403): ${U.esc(sodChk.error)}</div>` : ''}
        </div>
        <div class="m5f-detail-grid">
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المورد</span><span class="m5f-detail-val">${U.esc(getSupplierName(op.supplier_id))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المبلغ</span><span class="m5f-detail-val m5a-ltr">${U.esc(M.fmt(op.settlement_amount, op.settlement_currency))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">مقدّم الطلب (Maker)</span><span class="m5f-detail-val">${U.esc(U.getUserName(op.requested_by_user_id || op.created_actor))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المستفيد المقنّع</span><span class="m5f-detail-val"><span class="m5f-mask">${U.esc(op.beneficiary_mask || '—')}</span></span></div>
        </div>
        <div class="m5a-field">
          <label class="m5a-label">ملاحظة المراجع / سبب القرار</label>
          <textarea class="m5a-textarea" id="m5fRevNote" placeholder="مطابقة أمر التوريد والمستفيد الموثّق..."></textarea>
        </div>
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-danger" id="m5fRevReject">رفض</button>
        <button type="button" class="m5a-btn m5a-btn-success" id="m5fRevApprove">اعتماد وتحويل للتنفيذ</button>
      `,
      onMount(el, close) {
        const handle = (approve) => {
          const note = el.querySelector('#m5fRevNote').value.trim();
          const res = reviewOp(op.id, approve, note);
          if (!res.ok) {
            el.querySelector('#m5fRevErr').innerHTML = `<div class="m5a-banner m5a-banner-err">⛔ خطأ (${res.code || 400}): ${U.esc(res.error)}</div>`;
            UI.toast(res.error, 'error');
            return;
          }
          close();
          UI.toast(approve ? `تم اعتماد الطلب ${op.id} وتحويله للتنفيذ` : `تم رفض الطلب ${op.id}`, approve ? 'success' : 'warning');
          if (rerender) rerender();
        };
        el.querySelector('#m5fRevApprove').addEventListener('click', () => handle(true));
        el.querySelector('#m5fRevReject').addEventListener('click', () => handle(false));
      }
    });
  }

  function openDetailDrawer(op) {
    const ben = op.beneficiary_id ? getBeneficiaryById(op.beneficiary_id) : null;
    const fundAcc = op.fund_account_id ? ACC.get(op.fund_account_id) : null;
    const stMeta = OP_STATE_META[op.state] || { label: op.state, tone: 'muted' };
    UI.openDrawer({
      title: `تفاصيل العملية — ${op.voucher_no || op.id}`,
      bodyHtml: `
        <div class="m5f-detail-grid">
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المعرف</span><span class="m5f-detail-val m5a-ltr">${U.esc(op.id)}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">السند الرسمي</span><span class="m5f-detail-val m5a-ltr">${U.esc(op.voucher_no || '—')}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">النوع</span><span class="m5f-detail-val">${U.esc(op.op_kind)}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">الحالة</span><span class="m5f-detail-val">${UI.badge(stMeta.label, stMeta.tone)}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المورد</span><span class="m5f-detail-val">${U.esc(getSupplierName(op.supplier_id))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المبلغ والعملة</span><span class="m5f-detail-val m5a-ltr">${U.esc(M.fmt(op.settlement_amount, op.settlement_currency))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">أمر التوريد</span><span class="m5f-detail-val m5a-ltr">${U.esc(op.work_order_id || '—')}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">حساب الخزينة</span><span class="m5f-detail-val">${U.esc(fundAcc ? fundAcc.account_name : (op.fund_account_id || '—'))}</span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المستفيد الموثّق (مقنّع)</span><span class="m5f-detail-val"><span class="m5f-mask">${U.esc(op.beneficiary_mask || (ben ? ben.account_mask : '—'))}</span></span></div>
          <div class="m5f-detail-item"><span class="m5f-detail-lbl">المرجع الخارجي</span><span class="m5f-detail-val m5a-ltr">${U.esc(op.external_reference || '—')}</span></div>
        </div>
        <div class="m5a-card">
          <div class="m5a-card-head"><h4 class="m5a-card-title">سلسلة الفصل بين المهام (3-Party SoD)</h4></div>
          <div style="padding:12px 16px;display:flex;flex-direction:column;gap:8px;font-size:12.5px;">
            <div><strong>1. المُعدّ (Maker):</strong> ${U.esc(U.getUserName(op.requested_by_user_id || op.created_actor))}</div>
            <div><strong>2. المراجع المستقل (Reviewer):</strong> ${U.esc(U.getUserName(op.decided_by_user_id))}</div>
            <div><strong>3. المنفّذ / الصندوق (Executor):</strong> ${U.esc(U.getUserName(op.executed_by_user_id))}</div>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إغلاق</button>
        ${(op.op_kind === 'SUPPLIER_PAYOUT' || op.op_kind === 'SUPPLIER_ADVANCE')
          ? `<button type="button" class="m5a-btn m5a-btn-primary" id="m5fDrwPrint">🖨️ طباعة السند A4</button>`
          : ''}
      `,
      onMount(el) {
        const pBtn = el.querySelector('#m5fDrwPrint');
        if (pBtn) pBtn.addEventListener('click', () => openVoucherPrint(op));
      }
    });
  }

  // =========================================================================
  // 6. Screen Renderer (#23 supplier-payouts)
  // =========================================================================
  function renderSodTrail(op) {
    const hasMaker = !!(op.requested_by_user_id || op.created_actor);
    const hasRev = !!op.decided_by_user_id && op.state !== 'REJECTED';
    const hasExec = !!op.executed_by_user_id && op.state === 'POSTED';
    return `
      <div class="m5f-sod-steps">
        <span class="m5f-step ${hasMaker ? 'm5f-step-done' : ''}">1. مُعدّ: ${U.esc(op.requested_by_user_id || op.created_actor || '—')}</span>
        <span class="m5f-step ${hasRev ? 'm5f-step-done' : (op.state === 'AWAITING_APPROVAL' ? 'm5f-step-now' : '')}">2. مراجع: ${U.esc(op.decided_by_user_id || 'بانتظار')}</span>
        <span class="m5f-step ${hasExec ? 'm5f-step-done' : (op.state === 'APPROVED' ? 'm5f-step-now' : '')}">3. منفّذ: ${U.esc(op.executed_by_user_id || 'بانتظار')}</span>
      </div>
    `;
  }

  function render(root, ctx) {
    injectStyles();
    const params = U.consumeNavParams(PAGE_ID);
    if (params) {
      if (params.tab) state.tab = params.tab;
      if (params.search) state.search = params.search;
      if (params.highlightId) state.highlightId = params.highlightId;
    }

    function draw() {
      const effBranch = U.resolveEffectiveBranch(ctx, state.branch);
      const actor = U.currentActor();
      const allOps = getOps();

      // Raw scoped datasets for KPIs (ignore state filter so KPIs stay truthful)
      const branchOps = allOps.filter(o => effBranch === 'ALL' || !o.unit_id || o.unit_id === effBranch);
      const allAccruals = branchOps.filter(o => o.op_kind === 'SUPPLIER_ACCRUAL' && o.state === 'POSTED');
      const allPayouts = branchOps.filter(o => o.op_kind === 'SUPPLIER_PAYOUT' && o.state === 'POSTED');
      const allAdvances = branchOps.filter(o => o.op_kind === 'SUPPLIER_ADVANCE' && o.state === 'POSTED');
      const allPendingSod = branchOps.filter(o =>
        (o.op_kind === 'SUPPLIER_PAYOUT' || o.op_kind === 'SUPPLIER_ADVANCE') &&
        (o.state === 'AWAITING_APPROVAL' || o.state === 'APPROVED' || o.state === 'EXECUTION_PENDING')
      );

      const payableByCurr = C.groupByCurrency(allAccruals, o => accrualStats(o).remainingPosted, o => o.settlement_currency);
      const paidByCurr = C.groupByCurrency(allPayouts, o => o.settlement_amount, o => o.settlement_currency);
      const openAdvByCurr = C.groupByCurrency(allAdvances, o => advanceStats(o).remainingOpen, o => o.settlement_currency);
      const pendingByCurr = C.groupByCurrency(allPendingSod, o => o.settlement_amount, o => o.settlement_currency);

      // Filtered datasets for tabs
      const q = state.search;
      const tabAccruals = filterByScope(allAccruals, effBranch).filter(o =>
        matchesSearch(`${o.id} ${o.work_order_id} ${o.supplier_id} ${getSupplierName(o.supplier_id)} ${o.booking_id}`, q)
      );
      const workOrdersWithoutAccrual = getWorkOrders(effBranch).filter(w =>
        w.state !== 'CANCELLED' &&
        (state.currency === 'ALL' || w.currency_code === state.currency) &&
        !allOps.some(o => o.op_kind === 'SUPPLIER_ACCRUAL' && o.work_order_id === w.id && o.state === 'POSTED') &&
        matchesSearch(`${w.id} ${w.title} ${w.supplier_id} ${getSupplierName(w.supplier_id)}`, q)
      );
      const tabPayoutOps = filterByScope(
        allOps.filter(o => o.op_kind === 'SUPPLIER_PAYOUT' || (o.op_kind === 'SUPPLIER_ADVANCE' && o.state === 'POSTED')),
        effBranch
      ).filter(o =>
        matchesSearch(`${o.id} ${o.voucher_no} ${o.work_order_id} ${o.supplier_id} ${getSupplierName(o.supplier_id)} ${o.beneficiary_mask}`, q)
      );
      const tabAdvances = filterByScope(
        allOps.filter(o => o.op_kind === 'SUPPLIER_ADVANCE' || o.op_kind === 'ADVANCE_OFFSET'),
        effBranch
      ).filter(o =>
        matchesSearch(`${o.id} ${o.voucher_no} ${o.work_order_id} ${o.supplier_id} ${getSupplierName(o.supplier_id)}`, q)
      );
      const tabSod = filterByScope(
        allOps.filter(o =>
          (o.op_kind === 'SUPPLIER_PAYOUT' || o.op_kind === 'SUPPLIER_ADVANCE') &&
          (o.state === 'AWAITING_APPROVAL' || o.state === 'APPROVED' || o.state === 'EXECUTION_PENDING')
        ),
        effBranch
      ).filter(o =>
        matchesSearch(`${o.id} ${o.approval_id} ${o.work_order_id} ${o.supplier_id} ${getSupplierName(o.supplier_id)}`, q)
      );

      const branchOptions = [{ value: '', label: 'جميع الفروع (حسب النطاق)' }].concat(
        U.getBranches().map(b => ({ value: b.id, label: b.name || b.label || b.id }))
      );
      const currOptions = [{ value: 'ALL', label: 'كل العملات (معزولة)' }].concat(
        C.SUPPORTED.map(c => ({ value: c, label: c }))
      );
      const statusOptions = [
        { value: 'ALL', label: 'كل الحالات' },
        { value: 'AWAITING_APPROVAL', label: 'بانتظار المراجعة' },
        { value: 'APPROVED', label: 'معتمد للتنفيذ' },
        { value: 'POSTED', label: 'مرحّل وصادر' },
        { value: 'REJECTED', label: 'مرفوض' }
      ];

      let tabBodyHtml = '';
      if (state.tab === 'accruals') {
        tabBodyHtml = `
          <div class="m5a-card">
            <div class="m5a-card-head">
              <h3 class="m5a-card-title">استحقاقات أوامر التوريد المرحّلة (SUPPLIER_ACCRUAL → 2210)</h3>
              <span class="m5f-kpi-count">${tabAccruals.length} استحقاق</span>
            </div>
            <div class="m5a-table-wrap">
              <table class="m5a-table">
                <thead>
                  <tr>
                    <th>المرجع / أمر التوريد</th>
                    <th>المورد</th>
                    <th>حالة المستفيد الموثّق</th>
                    <th>إجمالي الاستحقاق</th>
                    <th>المسدد / المقاصة</th>
                    <th>المتبقي للصرف</th>
                    <th>الفرع</th>
                    <th>الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  ${tabAccruals.length ? tabAccruals.map(a => {
                    const st = accrualStats(a);
                    const benInfo = getBeneficiaryListForSupplier(a.supplier_id, a.settlement_currency);
                    const benBadge = benInfo.active
                      ? `${UI.badge('معتمد', 'ok')} <span class="m5f-mask">${U.esc(benInfo.active.account_mask || '••••')}</span>`
                      : (benInfo.pending
                        ? `${UI.badge('بانتظار الاعتماد (422)', 'err')} <span class="m5f-mask">${U.esc(benInfo.pending.account_mask || '••••')}</span>`
                        : UI.badge('غير مسجل', 'warn'));
                    return `
                      <tr>
                        <td>
                          <div style="font-weight:800;" class="m5a-ltr">${U.esc(a.work_order_id || a.id)}</div>
                          <div style="font-size:11px;color:#64748b;" class="m5a-ltr">${U.esc(a.id)} ${a.booking_id ? '· ' + U.esc(a.booking_id) : ''}</div>
                        </td>
                        <td>
                          <div style="font-weight:700;">${U.esc(getSupplierName(a.supplier_id))}</div>
                          <div style="font-size:11px;color:#64748b;" class="m5a-ltr">${U.esc(a.supplier_id)}</div>
                        </td>
                        <td>${benBadge}</td>
                        <td><span class="m5a-ltr" style="font-weight:700;">${U.esc(M.fmt(st.total, a.settlement_currency))}</span></td>
                        <td><span class="m5a-ltr">${U.esc(M.fmt(st.settled, a.settlement_currency))}</span>${st.reserved > 0 ? `<div style="font-size:11px;color:#d97706;">محجوز: ${U.esc(M.fmt(st.reserved, a.settlement_currency))}</div>` : ''}</td>
                        <td><span class="m5a-ltr" style="font-weight:800;color:${st.remainingPosted > 0 ? '#1e40af' : '#15803d'};">${U.esc(M.fmt(st.remainingPosted, a.settlement_currency))}</span></td>
                        <td>${U.esc(U.getBranchName(a.unit_id))}</td>
                        <td>
                          <div class="m5f-row-actions">
                            ${st.remainingAllocatable > 0
                              ? `<button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-act="pay-accrual" data-id="${U.esc(a.id)}">طلب صرف SV</button>`
                              : UI.badge('مسدد بالكامل', 'ok')}
                            <button type="button" class="m5a-btn m5a-btn-sm" data-act="detail" data-id="${U.esc(a.id)}">تفاصيل</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('') : `<tr><td colspan="8" class="m5a-empty">لا توجد استحقاقات مطابقة للفلتر الحالي.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>

          <div class="m5a-card">
            <div class="m5a-card-head">
              <h3 class="m5a-card-title">أوامر توريد المرحلة 4 دون استحقاق مالي بعد</h3>
              <span class="m5f-kpi-count">${workOrdersWithoutAccrual.length} أمر</span>
            </div>
            <div class="m5a-table-wrap">
              <table class="m5a-table">
                <thead>
                  <tr>
                    <th>أمر التوريد</th>
                    <th>المورد</th>
                    <th>العنوان</th>
                    <th>القيمة</th>
                    <th>حالة الأمر</th>
                    <th>الإجراء</th>
                  </tr>
                </thead>
                <tbody>
                  ${workOrdersWithoutAccrual.length ? workOrdersWithoutAccrual.map(w => {
                    const m = WO_STATE_META[w.state] || { label: w.state, tone: 'muted' };
                    return `
                      <tr>
                        <td class="m5a-ltr" style="font-weight:800;">${U.esc(w.id)}</td>
                        <td>${U.esc(getSupplierName(w.supplier_id))} <span style="font-size:11px;color:#64748b;" class="m5a-ltr">(${U.esc(w.supplier_id)})</span></td>
                        <td>${U.esc(w.title || '—')}</td>
                        <td class="m5a-ltr" style="font-weight:700;">${U.esc(M.fmt(w.agreed_amount || w.total_amount || 0, w.currency_code))}</td>
                        <td>${UI.badge(m.label, m.tone)}</td>
                        <td>
                          <div class="m5f-row-actions">
                            <button type="button" class="m5a-btn m5a-btn-sm" data-act="create-accrual" data-id="${U.esc(w.id)}">تثبيت استحقاق</button>
                            <button type="button" class="m5a-btn m5a-btn-sm" data-act="new-advance-wo" data-id="${U.esc(w.id)}">مقدم مورد</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('') : `<tr><td colspan="6" class="m5a-empty">جميع أوامر التوريد الحالية مثبتة الاستحقاق.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } else if (state.tab === 'payouts') {
        tabBodyHtml = `
          <div class="m5a-card">
            <div class="m5a-card-head">
              <h3 class="m5a-card-title">سجل طلبات الصرف وسندات الموردين (SV-*)</h3>
              <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-act="new-payout">+ طلب صرف جديد</button>
            </div>
            <div class="m5a-table-wrap">
              <table class="m5a-table">
                <thead>
                  <tr>
                    <th>رقم السند / العملية</th>
                    <th>المورد / أمر التوريد</th>
                    <th>المستفيد المقنّع</th>
                    <th>المبلغ</th>
                    <th>القناة / الخزينة</th>
                    <th>الحالة</th>
                    <th>سلسلة 3-Party SoD</th>
                    <th>الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  ${tabPayoutOps.length ? tabPayoutOps.map(o => {
                    const sm = OP_STATE_META[o.state] || { label: o.state, tone: 'muted' };
                    return `
                      <tr>
                        <td>
                          <div style="font-weight:800;" class="m5a-ltr">${U.esc(o.voucher_no || o.id)}</div>
                          <div style="font-size:11px;color:#64748b;" class="m5a-ltr">${U.esc(o.id)} · ${U.esc(o.op_kind === 'SUPPLIER_ADVANCE' ? 'مقدم' : 'صرف')}</div>
                        </td>
                        <td>
                          <div style="font-weight:700;">${U.esc(getSupplierName(o.supplier_id))}</div>
                          <div style="font-size:11px;color:#64748b;" class="m5a-ltr">${U.esc(o.work_order_id || '—')}</div>
                        </td>
                        <td><span class="m5f-mask">${U.esc(o.beneficiary_mask || '—')}</span></td>
                        <td class="m5a-ltr" style="font-weight:800;">${U.esc(M.fmt(o.settlement_amount, o.settlement_currency))}</td>
                        <td style="font-size:11.5px;">${U.esc(o.channel)} · <span class="m5a-ltr">${U.esc(o.fund_account_id || '')}</span></td>
                        <td>${UI.badge(sm.label, sm.tone)}</td>
                        <td>${renderSodTrail(o)}</td>
                        <td>
                          <div class="m5f-row-actions">
                            ${o.state === 'AWAITING_APPROVAL' ? `<button type="button" class="m5a-btn m5a-btn-sm" data-act="review" data-id="${U.esc(o.id)}">مراجعة</button>` : ''}
                            ${o.state === 'APPROVED' ? `<button type="button" class="m5a-btn m5a-btn-success m5a-btn-sm" data-act="execute" data-id="${U.esc(o.id)}">تنفيذ</button>` : ''}
                            <button type="button" class="m5a-btn m5a-btn-sm" data-act="print" data-id="${U.esc(o.id)}">🖨️ سند A4</button>
                            <button type="button" class="m5a-btn m5a-btn-sm" data-act="detail" data-id="${U.esc(o.id)}">تفاصيل</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('') : `<tr><td colspan="8" class="m5a-empty">لا توجد سندات أو طلبات صرف مطابقة.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } else if (state.tab === 'advances') {
        tabBodyHtml = `
          <div class="m5a-card">
            <div class="m5a-card-head">
              <h3 class="m5a-card-title">مقدمات الموردين والمقاصة (SUPPLIER_ADVANCE / ADVANCE_OFFSET)</h3>
              <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-act="new-advance">+ طلب مقدم مورد</button>
            </div>
            <div class="m5a-table-wrap">
              <table class="m5a-table">
                <thead>
                  <tr>
                    <th>المرجع / السند</th>
                    <th>النوع</th>
                    <th>المورد</th>
                    <th>أمر التوريد</th>
                    <th>المبلغ الأصلي</th>
                    <th>المتبقي للمقاصة</th>
                    <th>الحالة</th>
                    <th>الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  ${tabAdvances.length ? tabAdvances.map(o => {
                    const isAdv = o.op_kind === 'SUPPLIER_ADVANCE';
                    const sm = OP_STATE_META[o.state] || { label: o.state, tone: 'muted' };
                    const rem = isAdv && o.state === 'POSTED' ? advanceStats(o).remainingOpen : 0;
                    return `
                      <tr>
                        <td>
                          <div style="font-weight:800;" class="m5a-ltr">${U.esc(o.voucher_no || o.id)}</div>
                          <div style="font-size:11px;color:#64748b;" class="m5a-ltr">${U.esc(o.id)}</div>
                        </td>
                        <td>${isAdv ? UI.badge('مقدم مورد (1310)', 'info') : UI.badge('قيد مقاصة', 'ok')}</td>
                        <td style="font-weight:700;">${U.esc(getSupplierName(o.supplier_id))}</td>
                        <td class="m5a-ltr">${U.esc(o.work_order_id || '—')}</td>
                        <td class="m5a-ltr" style="font-weight:700;">${U.esc(M.fmt(o.settlement_amount, o.settlement_currency))}</td>
                        <td class="m5a-ltr" style="font-weight:800;color:${rem > 0 ? '#7c3aed' : '#15803d'};">${isAdv && o.state === 'POSTED' ? U.esc(M.fmt(rem, o.settlement_currency)) : '—'}</td>
                        <td>${UI.badge(sm.label, sm.tone)}</td>
                        <td>
                          <div class="m5f-row-actions">
                            ${isAdv && o.state === 'POSTED' && rem > 0 ? `<button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-act="offset" data-id="${U.esc(o.id)}">مقاصة مع استحقاق</button>` : ''}
                            ${isAdv && o.state === 'AWAITING_APPROVAL' ? `<button type="button" class="m5a-btn m5a-btn-sm" data-act="review" data-id="${U.esc(o.id)}">مراجعة</button>` : ''}
                            ${isAdv && o.state === 'APPROVED' ? `<button type="button" class="m5a-btn m5a-btn-success m5a-btn-sm" data-act="execute" data-id="${U.esc(o.id)}">تنفيذ</button>` : ''}
                            ${isAdv ? `<button type="button" class="m5a-btn m5a-btn-sm" data-act="print" data-id="${U.esc(o.id)}">🖨️ سند</button>` : ''}
                            <button type="button" class="m5a-btn m5a-btn-sm" data-act="detail" data-id="${U.esc(o.id)}">تفاصيل</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('') : `<tr><td colspan="8" class="m5a-empty">لا توجد مقدمات أو مقاصات مطابقة.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } else {
        tabBodyHtml = `
          <div class="m5a-banner m5a-banner-warn">
            <span>🛡️ <strong>حارس الفصل الثلاثي بين المهام (3-Party SoD):</strong> يُمنع المُعدّ (<code>USR-FIN-01</code>) والمراجع (<code>USR-REV-01</code>) من تنفيذ الصرف نفسه (<code>HTTP 403</code>). كما تُعاد فحوصات <strong>بوابة المستفيد (422)</strong> و<strong>كفاية رصيد نفس العملة (409)</strong> و<strong>قفل الفترة (409)</strong> لحظة التنفيذ.</span>
          </div>
          <div class="m5a-card">
            <div class="m5a-card-head">
              <h3 class="m5a-card-title">طابور الاعتماد والتنفيذ (3-Party SoD)</h3>
              <span class="m5f-kpi-count">${tabSod.length} طلب معلّق</span>
            </div>
            <div class="m5a-table-wrap">
              <table class="m5a-table">
                <thead>
                  <tr>
                    <th>رقم الطلب</th>
                    <th>النوع / أمر التوريد</th>
                    <th>المورد والمستفيد المقنّع</th>
                    <th>المبلغ</th>
                    <th>الحالة</th>
                    <th>مسار الاعتماد (Maker → Reviewer → Executor)</th>
                    <th>إجراء المستخدم الحالي</th>
                  </tr>
                </thead>
                <tbody>
                  ${tabSod.length ? tabSod.map(o => {
                    const sm = OP_STATE_META[o.state] || { label: o.state, tone: 'muted' };
                    return `
                      <tr>
                        <td>
                          <div style="font-weight:800;" class="m5a-ltr">${U.esc(o.id)}</div>
                          <div style="font-size:11px;color:#64748b;" class="m5a-ltr">${U.esc(o.approval_id || '')}</div>
                        </td>
                        <td>
                          <div>${o.op_kind === 'SUPPLIER_ADVANCE' ? 'مقدم مورد' : 'صرف مستحق'}</div>
                          <div style="font-size:11px;color:#64748b;" class="m5a-ltr">${U.esc(o.work_order_id || '—')}</div>
                        </td>
                        <td>
                          <div style="font-weight:700;">${U.esc(getSupplierName(o.supplier_id))}</div>
                          <span class="m5f-mask">${U.esc(o.beneficiary_mask || '—')}</span>
                        </td>
                        <td class="m5a-ltr" style="font-weight:800;">${U.esc(M.fmt(o.settlement_amount, o.settlement_currency))}</td>
                        <td>${UI.badge(sm.label, sm.tone)}</td>
                        <td>${renderSodTrail(o)}</td>
                        <td>
                          <div class="m5f-row-actions">
                            ${o.state === 'AWAITING_APPROVAL'
                              ? `<button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-act="review" data-id="${U.esc(o.id)}">مراجعة / اعتماد</button>`
                              : `<button type="button" class="m5a-btn m5a-btn-success m5a-btn-sm" data-act="execute" data-id="${U.esc(o.id)}">تنفيذ الصرف (SV-*)</button>`}
                            <button type="button" class="m5a-btn m5a-btn-sm" data-act="detail" data-id="${U.esc(o.id)}">تفاصيل</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('') : `<tr><td colspan="7" class="m5a-empty">لا توجد طلبات معلّقة في طابور الاعتماد والتنفيذ.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }

      root.innerHTML = `
        <div class="m5f-wrap">
          <div class="m5f-hero">
            <div class="m5f-hero-main">
              <h2 class="m5f-title">مستحقات وصرف الموردين ${UI.badge('#23 · SV-*', 'info')}</h2>
              <p class="m5f-subtitle">استحقاقات أوامر التوريد، بوابة المستفيد البنكي المقنّعة (منع BEN-004 غير المعتمد)، مقدمات الموردين والمقاصة، ورقابة الصرف الثلاثي (3-Party SoD).</p>
              <div class="m5f-links">
                <button type="button" class="m5f-link-pill" data-nav="work-orders">↗ #14 أوامر التوريد</button>
                <button type="button" class="m5f-link-pill" data-nav="suppliers">↗ #17 الموردون</button>
                <button type="button" class="m5f-link-pill" data-nav="beneficiaries">↗ #18 المستفيدون</button>
                <button type="button" class="m5f-link-pill" data-nav="general-ledger">↗ #26 الأستاذ العام</button>
              </div>
            </div>
            <div class="m5f-actions">
              <button type="button" class="m5a-btn" data-act="new-advance">+ مقدم مورد</button>
              <button type="button" class="m5a-btn m5a-btn-primary" data-act="new-payout">+ طلب صرف مورد (SV-*)</button>
            </div>
          </div>

          <div class="m5f-gate-bar">
            <div>🔒 <strong>بوابة المستفيد الموثّق فعّالة:</strong> يتم التحقق عبر <code>getVerifiedBeneficiary</code> ولا تظهر أرقام الحسابات الخام إطلاقاً.</div>
            <div class="m5f-actor-chip">المستخدم النشط: ${U.esc(actor.name)} (${U.esc(actor.userId)} · ${U.esc(actor.roleId)})</div>
          </div>

          <div class="m5f-kpis">
            <div class="m5f-kpi">
              <div class="m5f-kpi-head">
                <span class="m5f-kpi-label">مستحقات الموردين (SUPPLIER_PAYABLE)</span>
                <span class="m5f-kpi-count">${allAccruals.length}</span>
              </div>
              ${C.renderChips(payableByCurr, '0')}
              <div class="m5f-kpi-sub">الأرصدة المستحقة غير المسددة — معزولة لكل عملة</div>
            </div>
            <div class="m5f-kpi m5f-kpi-ok">
              <div class="m5f-kpi-head">
                <span class="m5f-kpi-label">المصروف فعلياً (SV-*)</span>
                <span class="m5f-kpi-count">${allPayouts.length}</span>
              </div>
              ${C.renderChips(paidByCurr, '0')}
              <div class="m5f-kpi-sub">إجمالي سندات صرف الموردين المرحّلة</div>
            </div>
            <div class="m5f-kpi m5f-kpi-purple">
              <div class="m5f-kpi-head">
                <span class="m5f-kpi-label">مقدمات الموردين المفتوحة (SUPPLIER_ADVANCE)</span>
                <span class="m5f-kpi-count">${allAdvances.length}</span>
              </div>
              ${C.renderChips(openAdvByCurr, '0')}
              <div class="m5f-kpi-sub">دفعات مقدمة قابلة للمقاصة مع الاستحقاقات</div>
            </div>
            <div class="m5f-kpi m5f-kpi-warn">
              <div class="m5f-kpi-head">
                <span class="m5f-kpi-label">بانتظار الاعتماد والتنفيذ (3-Party SoD)</span>
                <span class="m5f-kpi-count">${allPendingSod.length}</span>
              </div>
              ${C.renderChips(pendingByCurr, '0')}
              <div class="m5f-kpi-sub">يشمل OP-PAY-501 وطلبات الصرف المعلّقة</div>
            </div>
          </div>

          <div class="m5f-tabs" role="tablist">
            <button type="button" class="m5f-tab ${state.tab === 'accruals' ? 'm5f-tab-active' : ''}" data-tab="accruals">
              مستحقات أوامر التوريد (Accruals) <span class="m5f-tab-badge">${allAccruals.length}</span>
            </button>
            <button type="button" class="m5f-tab ${state.tab === 'payouts' ? 'm5f-tab-active' : ''}" data-tab="payouts">
              طلبات الصرف والسندات (SV) <span class="m5f-tab-badge">${allPayouts.length}</span>
            </button>
            <button type="button" class="m5f-tab ${state.tab === 'advances' ? 'm5f-tab-active' : ''}" data-tab="advances">
              مقدمات الموردين والمقاصة <span class="m5f-tab-badge">${allAdvances.length}</span>
            </button>
            <button type="button" class="m5f-tab ${state.tab === 'sod' ? 'm5f-tab-active' : ''}" data-tab="sod">
              طابور الاعتماد والتنفيذ (3-Party SoD) <span class="m5f-tab-badge">${allPendingSod.length}</span>
            </button>
          </div>

          <div class="m5f-filters">
            <input type="text" class="m5f-search" id="m5fSearch" value="${U.esc(state.search)}" placeholder="بحث برقم أمر التوريد، السند، المورد، أو القناع...">
            ${UI.ddHtml('f_branch', branchOptions, state.branch, 'الفرع')}
            ${UI.ddHtml('f_curr', currOptions, state.currency, 'العملة')}
            ${UI.ddHtml('f_status', statusOptions, state.status, 'الحالة')}
          </div>

          ${tabBodyHtml}
        </div>
      `;

      // Bind Tabs
      root.querySelectorAll('[data-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.tab = btn.getAttribute('data-tab');
          draw();
        });
      });

      // Bind Deep Links
      root.querySelectorAll('[data-nav]').forEach(btn => {
        btn.addEventListener('click', () => {
          U.nav(btn.getAttribute('data-nav'));
        });
      });

      // Bind Search
      const sInp = root.querySelector('#m5fSearch');
      if (sInp) sInp.addEventListener('input', () => {
        state.search = sInp.value;
        draw();
      });

      // Bind Filter Dropdowns
      UI.bindDropdowns(root, (id, val) => {
        if (id === 'f_branch') state.branch = val;
        else if (id === 'f_curr') state.currency = val;
        else if (id === 'f_status') state.status = val;
        draw();
      });

      // Bind Row & Header Actions
      root.querySelectorAll('[data-act]').forEach(btn => {
        btn.addEventListener('click', () => {
          const act = btn.getAttribute('data-act');
          const id = btn.getAttribute('data-id');
          if (act === 'new-payout') return openNewPayoutModal({ mode: 'PAYOUT' }, draw);
          if (act === 'new-advance') return openNewPayoutModal({ mode: 'ADVANCE' }, draw);
          if (act === 'new-advance-wo') {
            const wo = getWorkOrderById(id);
            return openNewPayoutModal({
              mode: 'ADVANCE',
              supplier_id: wo ? wo.supplier_id : '',
              work_order_id: id,
              currency_code: wo ? wo.currency_code : 'YER',
              amount: wo ? (wo.advance_limit || '') : ''
            }, draw);
          }
          if (act === 'create-accrual') {
            const wo = getWorkOrderById(id);
            if (wo) return openNewAccrualModal(wo, draw);
          }
          const op = getOps().find(o => o.id === id);
          if (!op) return;
          if (act === 'pay-accrual') return openNewPayoutModal({ mode: 'PAYOUT', accrualOp: op }, draw);
          if (act === 'review') return openReviewModal(op, draw);
          if (act === 'execute') return openExecuteModal(op, draw);
          if (act === 'offset') return openAdvanceOffsetModal(op, draw);
          if (act === 'print') return openVoucherPrint(op);
          if (act === 'detail') return openDetailDrawer(op);
        });
      });
    }

    draw();
  }

  API.registerScreen(PAGE_ID, render);
})(window);
