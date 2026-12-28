(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P5 = global.MRASIM_P5;
  if (!API || !P5) return;

  const STYLE_ID = 'mrasim-mod-05b-style';

  // =========================================================================
  // 1. Scoped Styles (m5b- prefix only)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      .m5b-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m5b-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
      .m5b-title-block { display: flex; flex-direction: column; gap: 3px; }
      .m5b-title { margin: 0; font-size: 20px; font-weight: 800; color: var(--text, #0f172a); }
      .m5b-subtitle { font-size: 12.5px; color: var(--text-muted, #64748b); }
      .m5b-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .m5b-pending-strip { background: #fffbeb; border: 1px solid #fde68a; border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
      .m5b-pending-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 13px; font-weight: 800; color: #92400e; }
      .m5b-pending-list { display: flex; flex-direction: column; gap: 8px; }
      .m5b-pending-row { background: #fff; border: 1px solid #fde68a; border-radius: 10px; padding: 9px 12px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; font-size: 12.5px; }
      .m5b-rev-strip { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
      .m5b-rev-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 13px; font-weight: 800; color: #1e40af; }
      .m5b-rev-row { background: #fff; border: 1px solid #bfdbfe; border-radius: 10px; padding: 9px 12px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; font-size: 12.5px; }
      .m5b-cell-stack { display: flex; flex-direction: column; gap: 2px; }
      .m5b-cell-main { font-weight: 700; color: #0f172a; }
      .m5b-cell-sub { font-size: 11px; color: #64748b; }
      .m5b-doc-no { font-weight: 800; color: #1e40af; }
      .m5b-doc-cn { font-weight: 800; color: #991b1b; }
      .m5b-num-pos { color: #0f172a; font-weight: 700; }
      .m5b-num-due { color: #b91c1c; font-weight: 800; }
      .m5b-num-zero { color: #15803d; font-weight: 700; }
      .m5b-num-credit { color: #92400e; font-weight: 700; }
      .m5b-kv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; }
      .m5b-kv { display: flex; flex-direction: column; gap: 3px; }
      .m5b-kv-k { font-size: 11px; color: #64748b; font-weight: 600; }
      .m5b-kv-v { font-size: 13px; color: #0f172a; font-weight: 800; }
      .m5b-section { display: flex; flex-direction: column; gap: 8px; }
      .m5b-section-title { font-size: 13px; font-weight: 800; color: #0f172a; margin: 0; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
      .m5b-ledger-box { border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
      .m5b-lines-editor { display: flex; flex-direction: column; gap: 8px; }
      .m5b-line-row { display: grid; grid-template-columns: 2.2fr 0.7fr 1.1fr auto; gap: 8px; align-items: center; }
      .m5b-sod-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; background: #fff; display: flex; flex-direction: column; gap: 6px; }
      .m5b-sod-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .m5b-sod-meta { font-size: 11.5px; color: #475569; line-height: 1.5; }
      .m5b-total-bar { display: flex; justify-content: space-between; align-items: center; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px 14px; font-weight: 800; font-size: 14px; }
      .m5b-clickable { cursor: pointer; }
      .m5b-clickable:hover .m5b-doc-no, .m5b-clickable:hover .m5b-doc-cn { text-decoration: underline; }
    `;
    document.head.appendChild(s);
  }

  // =========================================================================
  // 2. Module State & Helpers
  // =========================================================================
  const st = {
    search: '',
    branch: '',
    currency: 'ALL',
    status: 'ALL',
    docKind: 'ALL',
    tab: 'DOCS' // 'DOCS' | 'CREDITS'
  };

  function getDb() { return API.db.getAll() || {}; }
  function getBookings() { return Array.isArray(getDb().bookings) ? getDb().bookings : []; }
  function getCustomers() { return Array.isArray(getDb().customers) ? getDb().customers : []; }
  function getDocs() { return Array.isArray(getDb().documents) ? getDb().documents : []; }
  function getOps() { return Array.isArray(getDb().financial_operations) ? getDb().financial_operations : []; }
  function getLedgerEntries() { return Array.isArray(getDb().ledger_entries) ? getDb().ledger_entries : []; }

  function saveDocs(list) { API.db.set('documents', list); }
  function saveOps(list) { API.db.set('financial_operations', list); }

  function findBooking(bookingId) {
    if (!bookingId) return null;
    return getBookings().find(b => b.id === bookingId) || null;
  }

  function bookingState(b) {
    if (!b) return '';
    return String(b.state || b.status || '').toUpperCase();
  }

  function isBookingClosed(bookingId) {
    const b = findBooking(bookingId);
    const s = bookingState(b);
    return s === 'CLOSED' || s === 'COMPLETED' || s === 'SETTLED';
  }

  function getCustomerLabel(doc) {
    if (doc && doc.party_snapshot && doc.party_snapshot.name) return doc.party_snapshot.name;
    const b = findBooking(doc && doc.booking_id);
    if (b) {
      if (b.customer_name) return b.customer_name;
      if (b.customer_id) {
        const c = getCustomers().find(x => x.id === b.customer_id);
        if (c) return c.full_name || c.name || b.customer_id;
      }
    }
    return 'عميل غير محدد';
  }

  function getBranchIdOfDoc(doc) {
    return (doc && (doc.unit_id || doc.branch_id)) || 'BR-SAN';
  }

  function getInvoiceDocs() {
    return getDocs().filter(d => d.doc_kind === 'INVOICE' || d.doc_kind === 'CREDIT_NOTE');
  }

  function getCreditOps() {
    return getOps().filter(o => o.op_kind === 'CREDIT_ADJUST');
  }

  function stateLabel(state) {
    const map = {
      DRAFT: 'مسودة',
      ISSUED: 'صادرة',
      VOIDED: 'ملغاة',
      AWAITING_APPROVAL: 'بانتظار الاعتماد',
      APPROVED: 'معتمدة (بانتظار التنفيذ)',
      POSTED: 'مرحّلة',
      REJECTED: 'مرفوضة'
    };
    return map[state] || state || '—';
  }

  function stateTone(state) {
    if (state === 'ISSUED' || state === 'POSTED') return 'ok';
    if (state === 'DRAFT' || state === 'AWAITING_APPROVAL' || state === 'APPROVED') return 'warn';
    if (state === 'VOIDED' || state === 'REJECTED') return 'err';
    return 'muted';
  }

  function isRevenueRecognized(doc) {
    if (!doc || doc.doc_kind !== 'INVOICE') return false;
    const due = P5.ops.invoiceDue(doc.id);
    if (due.recognized) return true;
    const allOps = getOps();
    return allOps.some(o =>
      o.op_kind === 'REVENUE_RECOGNIZE' &&
      o.state === 'POSTED' &&
      (o.invoice_id === doc.id || (doc.booking_id && o.booking_id === doc.booking_id))
    );
  }

  function getInvoiceNetRecognizable(inv) {
    if (!inv || inv.doc_kind !== 'INVOICE' || inv.state !== 'ISSUED') return 0;
    const d = P5.ops.invoiceDue(inv.id);
    return Math.max(0, P5.money.sub(inv.total_amount || 0, d.credited || 0));
  }

  // Returns ISSUED invoices whose linked booking is CLOSED and revenue is not yet recognized
  function getEligibleRevRecInvoices(effBranch, currFilter) {
    return getDocs().filter(doc => {
      if (doc.doc_kind !== 'INVOICE' || doc.state !== 'ISSUED') return false;
      if (effBranch !== 'ALL' && getBranchIdOfDoc(doc) !== effBranch) return false;
      if (currFilter !== 'ALL' && doc.currency_code !== currFilter) return false;
      if (!doc.booking_id || !isBookingClosed(doc.booking_id)) return false;
      if (isRevenueRecognized(doc)) return false;
      return getInvoiceNetRecognizable(doc) > 0;
    });
  }

  function computeKpis(effBranch, currFilter) {
    const invs = getDocs().filter(d => {
      if (d.doc_kind !== 'INVOICE' || d.state !== 'ISSUED') return false;
      if (effBranch !== 'ALL' && getBranchIdOfDoc(d) !== effBranch) return false;
      if (currFilter !== 'ALL' && d.currency_code !== currFilter) return false;
      return true;
    });
    const cns = getDocs().filter(d => {
      if (d.doc_kind !== 'CREDIT_NOTE' || d.state !== 'ISSUED') return false;
      if (effBranch !== 'ALL' && getBranchIdOfDoc(d) !== effBranch) return false;
      if (currFilter !== 'ALL' && d.currency_code !== currFilter) return false;
      return true;
    });

    const issuedMap = {};
    const arDueMap = {};
    const deferredMap = {};
    const recognizedMap = {};
    const cnMap = {};

    const addMap = (m, curr, amt) => {
      const c = String(curr || 'YER').toUpperCase();
      m[c] = P5.money.add(m[c] || 0, amt || 0);
    };

    invs.forEach(inv => {
      const info = P5.ops.invoiceDue(inv.id);
      const netInv = Math.max(0, P5.money.sub(inv.total_amount || 0, info.credited || 0));
      addMap(issuedMap, inv.currency_code, inv.total_amount || 0);
      addMap(arDueMap, inv.currency_code, info.due || 0);
      if (info.recognized) addMap(recognizedMap, inv.currency_code, netInv);
      else addMap(deferredMap, inv.currency_code, netInv);
    });

    cns.forEach(cn => {
      addMap(cnMap, cn.currency_code, cn.total_amount || 0);
    });

    return {
      issuedCount: invs.length,
      cnCount: cns.length,
      issuedMap,
      arDueMap,
      deferredMap,
      recognizedMap,
      cnMap
    };
  }

  // =========================================================================
  // 3. Domain Actions (Double-Entry Ledger + 3-Party SoD + Guards)
  // =========================================================================
  function recognizeRevenueForBooking(inv, rerender) {
    if (!inv || inv.doc_kind !== 'INVOICE') {
      P5.ui.toast('يجب اختيار فاتورة صالحة للاعتراف بالإيراد.', 'err');
      return { ok: false, code: 422 };
    }
    if (inv.state !== 'ISSUED') {
      P5.ui.toast('[409] لا يمكن الاعتراف بإيراد فاتورة غير صادرة.', 'err');
      return { ok: false, code: 409 };
    }
    if (!inv.booking_id || !isBookingClosed(inv.booking_id)) {
      P5.ui.toast('[409] الاعتراف بالإيراد متاح فقط للحجوزات المغلقة (CLOSED).', 'err');
      return { ok: false, code: 409 };
    }
    if (isRevenueRecognized(inv)) {
      P5.ui.toast('تم الاعتراف بإيراد هذه الفاتورة / الحجز مسبقاً (عملية آمنة/مكررة).', 'info');
      return { ok: true, idempotent: true };
    }

    const netAmount = getInvoiceNetRecognizable(inv);
    if (!P5.money.isValidPositive(netAmount)) {
      P5.ui.toast('[422] صافي المبلغ القابل للاعتراف يساوي صفراً.', 'err');
      return { ok: false, code: 422 };
    }

    const unitId = getBranchIdOfDoc(inv);
    const curr = inv.currency_code;
    const prevAcc = P5.accounts.ensureSystemAccount(unitId, 'PREPAID_REVENUE', curr);
    const revAcc = P5.accounts.ensureSystemAccount(unitId, 'REVENUE', curr);
    const idemKey = `REVREC-${inv.booking_id}-${curr}`;
    const clsRef = `DOC-CLS-${inv.booking_id}`;

    const jRes = P5.ledger.postJournal({
      operation_id: P5.util.uid('REVREC'),
      op_kind: 'REVENUE_RECOGNIZE',
      unit_id: unitId,
      booking_id: inv.booking_id,
      currency_code: curr,
      idempotency_key: idemKey,
      description: `اعتراف بالإيراد بعد إغلاق المناسبة (${clsRef}) للفاتورة ${inv.document_no}`,
      lines: [
        { account_id: prevAcc.id, direction: 'DEBIT', amount: netAmount, description: `إقفال الإيراد المؤجل ${clsRef}` },
        { account_id: revAcc.id, direction: 'CREDIT', amount: netAmount, description: `إثبات إيراد محقق ${inv.booking_id}` }
      ]
    });

    if (!jRes.ok) {
      P5.ui.toast(`[${jRes.code || 409}] ${jRes.error}`, 'err');
      return jRes;
    }

    if (!jRes.idempotent) {
      const ops = getOps().slice();
      ops.unshift({
        id: P5.util.uid('OP-REV'),
        unit_id: unitId,
        booking_id: inv.booking_id,
        invoice_id: inv.id,
        closure_doc_ref: clsRef,
        op_kind: 'REVENUE_RECOGNIZE',
        state: 'POSTED',
        channel: 'INTERNAL',
        settlement_amount: netAmount,
        settlement_currency: curr,
        effect_bucket: 'REVENUE',
        idempotency_key: idemKey,
        journal_id: jRes.journal_id,
        posted_at: P5.util.nowIso(),
        created_actor: P5.util.currentActor().userId,
        row_version: 1
      });
      saveOps(ops);
      P5.util.logAudit('finance.revenue_recognized', 'invoice', inv.id, {
        booking_id: inv.booking_id,
        cls_ref: clsRef,
        curr,
        amount: netAmount,
        idempotency_key: idemKey
      });
      P5.util.pushNotification('اعتراف بالإيراد', `تم الاعتراف بإيراد الفاتورة ${inv.document_no} (${P5.money.fmt(netAmount, curr)}) بعد إغلاق الحجز ${inv.booking_id}.`, 'ok', 'invoices');
    }

    P5.ui.toast(jRes.idempotent ? 'تم الاعتراف بالإيراد مسبقاً (مفتاح عدم التكرار نشط).' : `تم الاعتراف بإيراد الفاتورة ${inv.document_no} وترحيل القيد بنجاح.`, 'ok');
    if (typeof rerender === 'function') rerender();
    return jRes;
  }

  function issueDraftInvoice(invId, rerender) {
    const docs = getDocs().slice();
    const idx = docs.findIndex(d => d.id === invId);
    if (idx < 0) {
      P5.ui.toast('الفاتورة غير موجودة.', 'err');
      return { ok: false, code: 404 };
    }
    const inv = docs[idx];
    if (inv.doc_kind !== 'INVOICE') return { ok: false, code: 422 };
    if (inv.state === 'ISSUED') {
      P5.ui.toast('[409] الفاتورة صادرة بالفعل ولا يمكن إعادة إصدارها.', 'err');
      return { ok: false, code: 409 };
    }
    if (inv.state === 'VOIDED') {
      P5.ui.toast('[409] لا يمكن إصدار فاتورة ملغاة.', 'err');
      return { ok: false, code: 409 };
    }
    if (!P5.money.isValidPositive(inv.total_amount)) {
      P5.ui.toast('[422] إجمالي الفاتورة يجب أن يكون موجباً.', 'err');
      return { ok: false, code: 422 };
    }

    const unitId = getBranchIdOfDoc(inv);
    const curr = inv.currency_code;
    const recvAcc = P5.accounts.ensureSystemAccount(unitId, 'RECEIVABLE', curr);
    const prevAcc = P5.accounts.ensureSystemAccount(unitId, 'PREPAID_REVENUE', curr);
    const docNo = inv.document_no && !String(inv.document_no).startsWith('DFT-')
      ? inv.document_no
      : P5.ops.nextDocNo('INV', unitId);

    const jRes = P5.ledger.postJournal({
      operation_id: inv.id,
      op_kind: 'INVOICE_ISSUE',
      unit_id: unitId,
      booking_id: inv.booking_id || null,
      currency_code: curr,
      idempotency_key: `INVISS-${inv.id}`,
      description: `إصدار فاتورة ${docNo} — ${getCustomerLabel(inv)}`,
      lines: [
        { account_id: recvAcc.id, direction: 'DEBIT', amount: inv.total_amount, description: `ذمة عميل فاتورة ${docNo}` },
        { account_id: prevAcc.id, direction: 'CREDIT', amount: inv.total_amount, description: `إيراد مؤجل فاتورة ${docNo}` }
      ]
    });

    if (!jRes.ok) {
      P5.ui.toast(`[${jRes.code || 409}] ${jRes.error}`, 'err');
      return jRes;
    }

    const updated = Object.assign({}, inv, {
      document_no: docNo,
      state: 'ISSUED',
      issued_at: P5.util.nowIso(),
      journal_id: jRes.journal_id,
      issued_by: P5.util.currentActor().userId,
      row_version: (inv.row_version || 1) + 1
    });
    docs[idx] = updated;
    saveDocs(docs);

    P5.util.logAudit('finance.invoice_issued', 'invoice', updated.id, {
      document_no: docNo,
      booking_id: updated.booking_id,
      amount: updated.total_amount,
      currency_code: curr,
      journal_id: jRes.journal_id
    });

    // Auto-post REVENUE_RECOGNIZE if linked booking is CLOSED
    let autoRecognized = false;
    if (updated.booking_id && isBookingClosed(updated.booking_id)) {
      const rRes = recognizeRevenueForBooking(updated);
      if (rRes.ok && !rRes.idempotent) autoRecognized = true;
    }

    P5.ui.toast(
      autoRecognized
        ? `تم إصدار الفاتورة ${docNo} وترحيل قيد الذمم + الاعتراف التلقائي بالإيراد (الحجز مغلق).`
        : `تم إصدار الفاتورة ${docNo} وترحيل قيد (مدين: الذمم / دائن: الإيراد المؤجل) بنجاح.`,
      'ok'
    );
    if (typeof rerender === 'function') rerender();
    return { ok: true, invoice: updated, autoRecognized };
  }

  function attemptVoidInvoice(inv, rerender) {
    if (!inv) return;
    if (inv.state === 'ISSUED') {
      P5.ui.toast('[409] ممنوع تعديل أو إلغاء فاتورة صادرة (ISSUED). استخدم طلب إشعار دائن (CREDIT_ADJUST) للتسوية.', 'err');
      return;
    }
    if (inv.state === 'VOIDED') {
      P5.ui.toast('[409] الفاتورة ملغاة بالفعل.', 'info');
      return;
    }
    P5.ui.confirmDialog({
      title: 'إلغاء مسودة الفاتورة',
      message: `هل تريد إلغاء المسودة ${inv.document_no || inv.id}؟ لا يوجد قيد محاسبي مرحّل لهذه المسودة.`,
      okLabel: 'إلغاء المسودة',
      danger: true,
      onConfirm() {
        const docs = getDocs().slice();
        const idx = docs.findIndex(d => d.id === inv.id);
        if (idx >= 0) {
          docs[idx] = Object.assign({}, docs[idx], {
            state: 'VOIDED',
            voided_at: P5.util.nowIso(),
            voided_by: P5.util.currentActor().userId,
            row_version: (docs[idx].row_version || 1) + 1
          });
          saveDocs(docs);
          P5.util.logAudit('finance.invoice_draft_voided', 'invoice', inv.id, { document_no: inv.document_no });
          P5.ui.toast('تم إلغاء مسودة الفاتورة بنجاح.', 'ok');
          if (typeof rerender === 'function') rerender();
        }
      }
    });
  }

  function approveCreditOp(opId, rerender) {
    const ops = getOps().slice();
    const idx = ops.findIndex(o => o.id === opId);
    if (idx < 0) return { ok: false, code: 404 };
    const op = ops[idx];
    if (op.state !== 'AWAITING_APPROVAL') {
      P5.ui.toast('[409] الطلب ليس في حالة بانتظار الاعتماد.', 'err');
      return { ok: false, code: 409 };
    }
    const actor = P5.util.currentActor();
    const guard = P5.sod.assertReviewer(op, actor);
    if (!guard.ok) {
      P5.ui.toast(`[403] ${guard.error}`, 'err');
      return guard;
    }
    ops[idx] = Object.assign({}, op, {
      state: 'APPROVED',
      decided_by_user_id: actor.userId,
      decided_by_name: actor.name,
      decided_at: P5.util.nowIso(),
      row_version: (op.row_version || 1) + 1
    });
    saveOps(ops);
    P5.util.logAudit('finance.credit_adjust_approved', 'financial_operation', op.id, { invoice_id: op.invoice_id, amount: op.settlement_amount, curr: op.settlement_currency });
    P5.ui.toast(`تم اعتماد طلب الإشعار الدائن (${op.id}). بانتظار التنفيذ من مستخدم ثالث مستقل.`, 'ok');
    if (typeof rerender === 'function') rerender();
    return { ok: true };
  }

  function rejectCreditOp(opId, rerender) {
    const ops = getOps().slice();
    const idx = ops.findIndex(o => o.id === opId);
    if (idx < 0) return { ok: false, code: 404 };
    const op = ops[idx];
    if (op.state !== 'AWAITING_APPROVAL') {
      P5.ui.toast('[409] الطلب ليس في حالة بانتظار الاعتماد.', 'err');
      return { ok: false, code: 409 };
    }
    const actor = P5.util.currentActor();
    const guard = P5.sod.assertReviewer(op, actor);
    if (!guard.ok) {
      P5.ui.toast(`[403] ${guard.error}`, 'err');
      return guard;
    }
    ops[idx] = Object.assign({}, op, {
      state: 'REJECTED',
      decided_by_user_id: actor.userId,
      decided_by_name: actor.name,
      decided_at: P5.util.nowIso(),
      row_version: (op.row_version || 1) + 1
    });
    saveOps(ops);
    P5.util.logAudit('finance.credit_adjust_rejected', 'financial_operation', op.id, { invoice_id: op.invoice_id });
    P5.ui.toast(`تم رفض طلب الإشعار الدائن (${op.id}).`, 'info');
    if (typeof rerender === 'function') rerender();
    return { ok: true };
  }

  function executeCreditOp(opId, rerender) {
    const ops = getOps().slice();
    const idx = ops.findIndex(o => o.id === opId);
    if (idx < 0) return { ok: false, code: 404 };
    const op = ops[idx];
    if (op.state !== 'APPROVED') {
      P5.ui.toast('[409] يجب اعتماد الطلب من مراجع مستقل قبل التنفيذ.', 'err');
      return { ok: false, code: 409 };
    }
    const actor = P5.util.currentActor();
    const guard = P5.sod.assertExecutor(op, actor);
    if (!guard.ok) {
      P5.ui.toast(`[403] ${guard.error}`, 'err');
      return guard;
    }

    const docs = getDocs().slice();
    const inv = docs.find(d => d.id === op.invoice_id);
    if (!inv || inv.state !== 'ISSUED') {
      P5.ui.toast('[409] الفاتورة الأصلية غير موجودة أو غير صادرة.', 'err');
      return { ok: false, code: 409 };
    }

    const amt = op.settlement_amount;
    const curr = op.settlement_currency;
    const unitId = getBranchIdOfDoc(inv);
    const recognized = isRevenueRecognized(inv);
    const debitKind = recognized ? 'REVENUE' : 'PREPAID_REVENUE';
    const debitAcc = P5.accounts.ensureSystemAccount(unitId, debitKind, curr);
    const recvAcc = P5.accounts.ensureSystemAccount(unitId, 'RECEIVABLE', curr);

    const cnNo = P5.ops.nextDocNo('CN', unitId);
    const cnId = P5.util.uid('DOC-CN');

    const jRes = P5.ledger.postJournal({
      operation_id: op.id,
      op_kind: 'CREDIT_ADJUST',
      unit_id: unitId,
      booking_id: inv.booking_id || null,
      currency_code: curr,
      idempotency_key: `CN-${op.id}`,
      description: `إشعار دائن ${cnNo} تسوية للفاتورة ${inv.document_no}: ${op.reason || ''}`,
      lines: [
        { account_id: debitAcc.id, direction: 'DEBIT', amount: amt, description: recognized ? `تخفيض إيراد محقق ${cnNo}` : `تخفيض إيراد مؤجل ${cnNo}` },
        { account_id: recvAcc.id, direction: 'CREDIT', amount: amt, description: `تخفيض ذمم عميل ${inv.document_no}` }
      ]
    });

    if (!jRes.ok) {
      P5.ui.toast(`[${jRes.code || 409}] ${jRes.error}`, 'err');
      return jRes;
    }

    const cnDoc = {
      id: cnId,
      unit_id: unitId,
      booking_id: inv.booking_id || null,
      source_invoice_id: inv.id,
      source_invoice_no: inv.document_no,
      doc_kind: 'CREDIT_NOTE',
      document_no: cnNo,
      state: 'ISSUED',
      currency_code: curr,
      total_amount: amt,
      issued_at: P5.util.nowIso(),
      party_snapshot: inv.party_snapshot || { name: getCustomerLabel(inv) },
      reason: op.reason || '',
      debit_account_kind: debitKind,
      journal_id: jRes.journal_id,
      credit_op_id: op.id,
      maker_user_id: op.requested_by_user_id,
      reviewer_user_id: op.decided_by_user_id,
      executor_user_id: actor.userId,
      revision_no: 1,
      row_version: 1
    };
    docs.unshift(cnDoc);
    saveDocs(docs);

    ops[idx] = Object.assign({}, op, {
      state: 'POSTED',
      credit_note_id: cnId,
      credit_note_no: cnNo,
      debit_account_kind: debitKind,
      journal_id: jRes.journal_id,
      executed_by_user_id: actor.userId,
      executed_by_name: actor.name,
      posted_at: P5.util.nowIso(),
      row_version: (op.row_version || 1) + 1
    });
    saveOps(ops);

    P5.util.logAudit('finance.credit_note_issued', 'credit_note', cnId, {
      credit_note_no: cnNo,
      invoice_id: inv.id,
      amount: amt,
      curr,
      debit_kind: debitKind,
      journal_id: jRes.journal_id
    });
    P5.util.pushNotification('إصدار إشعار دائن', `تم إصدار الإشعار الدائن ${cnNo} بقيمة ${P5.money.fmt(amt, curr)} للفاتورة ${inv.document_no}.`, 'ok', 'invoices');
    P5.ui.toast(`تم تنفيذ التسوية وإصدار الإشعار الدائن ${cnNo} (${debitKind === 'REVENUE' ? 'تخفيض إيراد محقق' : 'تخفيض إيراد مؤجل'}).`, 'ok');
    if (typeof rerender === 'function') rerender();
    return { ok: true, creditNote: cnDoc };
  }

  // =========================================================================
  // 4. Print A4 Arabic Voucher (3-Party Signatures)
  // =========================================================================
  function printDocument(doc) {
    if (!doc) return;
    const isCN = doc.doc_kind === 'CREDIT_NOTE';
    const branchName = P5.util.getBranchName(getBranchIdOfDoc(doc));
    const custName = getCustomerLabel(doc);
    const info = isCN ? null : P5.ops.invoiceDue(doc.id);

    const meta = [
      { label: 'نوع المستند', value: isCN ? 'إشعار دائن رسمي (Credit Note)' : 'فاتورة ضريبية/رسمية (Invoice)' },
      { label: 'الحالة', value: stateLabel(doc.state) },
      { label: 'العميل', value: custName },
      { label: 'رقم الحجز', value: doc.booking_id || '—' },
      { label: 'تاريخ الاستحقاق', value: doc.due_at || '—' },
      { label: 'الإيراد', value: isCN ? (doc.debit_account_kind === 'REVENUE' ? 'تخفيض إيراد محقق (REVENUE)' : 'تخفيض إيراد مؤجل (PREPAID_REVENUE)') : (info.recognized ? 'محقق (REVENUE ✓)' : 'مؤجل (PREPAID_REVENUE)') }
    ];
    if (isCN && doc.source_invoice_no) {
      meta.push({ label: 'مرتبط بالفاتورة', value: doc.source_invoice_no });
    }

    const lines = Array.isArray(doc.lines) && doc.lines.length
      ? doc.lines
      : [{ desc: isCN ? (`تسوية / إشعار دائن للفاتورة ${doc.source_invoice_no || ''} ${doc.reason ? '— ' + doc.reason : ''}`) : (`رسوم حجز القاعة والخدمات — ${doc.booking_id || doc.document_no}`), qty: 1, unit_price: doc.total_amount, amount: doc.total_amount }];

    const rows = lines.map((l, i) => [
      String(i + 1),
      P5.util.esc(l.desc || '—'),
      `<span class="m5a-ltr">${P5.util.esc(l.qty || 1)}</span>`,
      `<span class="m5a-ltr">${P5.util.esc(P5.money.fmt(l.unit_price != null ? l.unit_price : l.amount, doc.currency_code))}</span>`,
      `<span class="m5a-ltr"><strong>${P5.util.esc(P5.money.fmt(l.amount, doc.currency_code))}</strong></span>`
    ]);

    const summaryHtml = isCN
      ? `<div style="margin:10px 0;padding:10px 12px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;font-size:13px;">
           <strong>إجمالي الإشعار الدائن:</strong> <span class="m5a-ltr">${P5.util.esc(P5.money.fmt(doc.total_amount, doc.currency_code))}</span>
           ${doc.reason ? ` — <span>السبب: ${P5.util.esc(doc.reason)}</span>` : ''}
         </div>`
      : `<div style="margin:10px 0;padding:10px 12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;display:flex;flex-wrap:wrap;gap:16px;font-size:12.5px;">
           <div><strong>إجمالي الفاتورة:</strong> <span class="m5a-ltr">${P5.util.esc(P5.money.fmt(doc.total_amount, doc.currency_code))}</span></div>
           <div><strong>المحصّل (Receipts):</strong> <span class="m5a-ltr">${P5.util.esc(P5.money.fmt(info.paid, doc.currency_code))}</span></div>
           <div><strong>إشعارات دائنة (CN):</strong> <span class="m5a-ltr">${P5.util.esc(P5.money.fmt(info.credited, doc.currency_code))}</span></div>
           <div><strong>المتبقي (AR Due):</strong> <span class="m5a-ltr" style="color:${info.due > 0 ? '#b91c1c' : '#15803d'};">${P5.util.esc(P5.money.fmt(info.due, doc.currency_code))}</span></div>
         </div>`;

    const html = P5.print.renderVoucherHtml({
      title: isCN ? 'إشعار دائن رسمي (CN)' : 'فاتورة رسمية (INVOICE)',
      branch: branchName,
      docNo: doc.document_no || doc.id,
      date: String(doc.issued_at || P5.util.todayIso()).slice(0, 10),
      currency: `${doc.currency_code} — ${P5.currency.LABELS[doc.currency_code] || ''}`,
      meta,
      summaryHtml,
      columns: ['#', 'البيان', 'الكمية', 'سعر الوحدة', 'الإجمالي'],
      rows,
      footerNote: doc.notes || (isCN ? 'صدر هذا الإشعار الدائن وفق ضوابط الفصل بين المهام الثلاثي (مُعدّ / مراجع / منفّذ).' : 'تُعتمد هذه الفاتورة إلكترونياً وفق نظام مراسيم المالي ولا يجوز تعديلها بعد الإصدار إلا بإشعار دائن.'),
      signatures: ['المُعدّ (المحاسب)', 'المراجع المستقل', 'المنفّذ / مدير المالية']
    });

    P5.print.printHtml(html, isCN ? `طباعة إشعار دائن ${doc.document_no}` : `طباعة فاتورة ${doc.document_no}`);
  }

  // =========================================================================
  // 5. Modals: Create/Edit Invoice & Request Credit Adjust
  // =========================================================================
  function openInvoiceModal(existingInv, ctx, rerender) {
    if (existingInv && existingInv.state === 'ISSUED') {
      P5.ui.toast('[409] الفاتورة صادرة ولا يمكن تعديلها. استخدم إشعاراً دائناً للتسوية.', 'err');
      return;
    }
    const isEdit = !!existingInv;
    const branches = P5.util.getBranches();
    const effBranch = P5.util.resolveEffectiveBranch(ctx, st.branch);
    const defaultBranch = isEdit ? getBranchIdOfDoc(existingInv) : (effBranch !== 'ALL' ? effBranch : ((branches[0] && branches[0].id) || 'BR-SAN'));
    const defaultCurr = isEdit ? existingInv.currency_code : 'YER';
    const bookings = getBookings();

    const branchOpts = branches.map(b => ({ value: b.id, label: b.name || b.label || b.id }));
    const currOpts = P5.currency.SUPPORTED.map(c => ({ value: c, label: `${c} — ${P5.currency.LABELS[c]}` }));
    const bookingOpts = [{ value: '', label: '— بدون ربط بحجز —' }].concat(
      bookings.map(b => ({
        value: b.id,
        label: `${b.id} — ${b.customer_name || 'عميل'}`,
        meta: `${bookingState(b) || '—'} · ${b.currency_code || ''}`
      }))
    );

    const form = {
      unit_id: defaultBranch,
      currency_code: defaultCurr,
      booking_id: isEdit ? (existingInv.booking_id || '') : '',
      customer_name: isEdit ? getCustomerLabel(existingInv) : '',
      due_at: isEdit ? (existingInv.due_at || P5.util.todayIso()) : P5.util.todayIso(),
      notes: isEdit ? (existingInv.notes || '') : '',
      lines: isEdit && Array.isArray(existingInv.lines) && existingInv.lines.length
        ? existingInv.lines.map(l => ({ desc: l.desc || '', qty: l.qty || 1, unit_price: l.unit_price != null ? l.unit_price : (l.amount || 0) }))
        : [{ desc: 'إيجار القاعة وباقة المناسبة', qty: 1, unit_price: isEdit ? (existingInv.total_amount || 0) : 0 }]
    };

    const bodyHtml = `
      <div class="m5a-banner m5a-banner-info">
        عند إصدار الفاتورة يُرحّل القيد: <strong>مدين: ذمم العملاء (RECEIVABLE)</strong> / <strong>دائن: إيرادات مؤجلة (PREPAID_REVENUE)</strong>. إذا كان الحجز المرتبط مغلقاً (CLOSED) يُرحّل قيد الاعتراف بالإيراد تلقائياً.
      </div>
      <div class="m5a-grid-2">
        <div class="m5a-field">
          <label class="m5a-label">الفرع</label>
          ${P5.ui.ddHtml('inv-branch', branchOpts, form.unit_id, 'اختر الفرع')}
        </div>
        <div class="m5a-field">
          <label class="m5a-label">العملة</label>
          ${P5.ui.ddHtml('inv-curr', currOpts, form.currency_code, 'اختر العملة')}
        </div>
        <div class="m5a-field">
          <label class="m5a-label">الحجز المرتبط (اختياري)</label>
          ${P5.ui.ddHtml('inv-booking', bookingOpts, form.booking_id, 'اختر الحجز')}
        </div>
        <div class="m5a-field">
          <label class="m5a-label">اسم العميل</label>
          <input type="text" class="m5a-input" id="m5bInvCust" value="${P5.util.esc(form.customer_name)}" placeholder="مثال: آل المتوكل">
        </div>
        <div class="m5a-field">
          <label class="m5a-label">تاريخ الاستحقاق</label>
          <input type="date" class="m5a-input" id="m5bInvDue" value="${P5.util.esc(form.due_at)}">
        </div>
      </div>
      <div class="m5b-section">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <label class="m5a-label">بنود الفاتورة</label>
          <button type="button" class="m5a-btn m5a-btn-sm" id="m5bAddLineBtn">+ إضافة بند</button>
        </div>
        <div class="m5b-lines-editor" id="m5bLinesWrap"></div>
        <div class="m5b-total-bar">
          <span>إجمالي الفاتورة</span>
          <span class="m5a-ltr" id="m5bInvTotalLbl">0</span>
        </div>
      </div>
      <div class="m5a-field">
        <label class="m5a-label">ملاحظات</label>
        <textarea class="m5a-textarea" id="m5bInvNotes" placeholder="شروط الدفع أو تفاصيل إضافية...">${P5.util.esc(form.notes)}</textarea>
      </div>
    `;

    P5.ui.openModal({
      title: isEdit ? `تعديل مسودة الفاتورة ${existingInv.document_no || existingInv.id}` : 'إنشاء فاتورة جديدة (INVOICE)',
      size: 'lg',
      bodyHtml,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn" id="m5bSaveDraftBtn">حفظ كمسودة (DRAFT)</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5bSaveIssueBtn">حفظ وإصدار فوري (ISSUED)</button>
      `,
      onMount(el, close) {
        const linesWrap = el.querySelector('#m5bLinesWrap');
        const totalLbl = el.querySelector('#m5bInvTotalLbl');
        const custInput = el.querySelector('#m5bInvCust');
        const dueInput = el.querySelector('#m5bInvDue');
        const notesInput = el.querySelector('#m5bInvNotes');

        const calcTotal = () => {
          const sum = form.lines.reduce((s, l) => P5.money.add(s, P5.money.mul(l.qty || 0, l.unit_price || 0)), 0);
          if (totalLbl) totalLbl.textContent = P5.money.fmt(sum, form.currency_code);
          return sum;
        };

        const renderLines = () => {
          linesWrap.innerHTML = form.lines.map((l, idx) => `
            <div class="m5b-line-row" data-line-idx="${idx}">
              <input type="text" class="m5a-input" data-f="desc" value="${P5.util.esc(l.desc)}" placeholder="وصف البند">
              <input type="number" step="1" min="0.01" class="m5a-input m5a-ltr" data-f="qty" value="${P5.util.esc(l.qty)}" placeholder="الكمية">
              <input type="number" step="any" min="0" class="m5a-input m5a-ltr" data-f="unit_price" value="${P5.util.esc(l.unit_price)}" placeholder="السعر">
              <button type="button" class="m5a-btn m5a-btn-sm" data-rm-line="${idx}" ${form.lines.length <= 1 ? 'disabled' : ''}>✕</button>
            </div>
          `).join('');

          linesWrap.querySelectorAll('.m5b-line-row').forEach(row => {
            const idx = Number(row.getAttribute('data-line-idx'));
            row.querySelectorAll('input').forEach(inp => {
              inp.addEventListener('input', () => {
                const f = inp.getAttribute('data-f');
                form.lines[idx][f] = f === 'desc' ? inp.value : (Number(inp.value) || 0);
                calcTotal();
              });
            });
          });
          linesWrap.querySelectorAll('[data-rm-line]').forEach(btn => {
            btn.addEventListener('click', () => {
              const idx = Number(btn.getAttribute('data-rm-line'));
              if (form.lines.length > 1) {
                form.lines.splice(idx, 1);
                renderLines();
              }
            });
          });
          calcTotal();
        };

        P5.ui.bindDropdowns(el, (id, val) => {
          if (id === 'inv-branch') form.unit_id = val;
          if (id === 'inv-curr') { form.currency_code = val; calcTotal(); }
          if (id === 'inv-booking') {
            form.booking_id = val;
            const b = findBooking(val);
            if (b) {
              if (b.customer_name && custInput && !custInput.value.trim()) custInput.value = b.customer_name;
              if (b.unit_id) form.unit_id = b.unit_id;
              if (b.currency_code && P5.currency.isSupported(b.currency_code)) form.currency_code = b.currency_code;
              if (b.total_amount && form.lines.length === 1 && !(form.lines[0].unit_price > 0)) {
                form.lines[0].unit_price = Number(b.total_amount) || 0;
                renderLines();
              }
            }
          }
        });

        const addLineBtn = el.querySelector('#m5bAddLineBtn');
        if (addLineBtn) addLineBtn.addEventListener('click', () => {
          form.lines.push({ desc: '', qty: 1, unit_price: 0 });
          renderLines();
        });

        renderLines();

        const persist = (issueNow) => {
          const total = calcTotal();
          const custName = (custInput.value || '').trim();
          if (!custName) {
            P5.ui.toast('يرجى إدخال اسم العميل.', 'err');
            return;
          }
          if (!P5.money.isValidPositive(total)) {
            P5.ui.toast('[422] إجمالي الفاتورة يجب أن يكون أكبر من صفر.', 'err');
            return;
          }
          const normalizedLines = form.lines
            .filter(l => (l.desc || '').trim() || (l.unit_price > 0))
            .map(l => ({
              desc: (l.desc || 'بند فاتورة').trim(),
              qty: Number(l.qty) || 1,
              unit_price: Number(l.unit_price) || 0,
              amount: P5.money.mul(l.qty || 1, l.unit_price || 0)
            }));

          const docs = getDocs().slice();
          let targetId;
          if (isEdit) {
            const idx = docs.findIndex(d => d.id === existingInv.id);
            if (idx < 0) return;
            docs[idx] = Object.assign({}, docs[idx], {
              unit_id: form.unit_id,
              booking_id: form.booking_id || null,
              currency_code: form.currency_code,
              total_amount: total,
              due_at: dueInput.value || P5.util.todayIso(),
              notes: (notesInput.value || '').trim(),
              party_snapshot: { name: custName },
              lines: normalizedLines,
              row_version: (docs[idx].row_version || 1) + 1
            });
            targetId = docs[idx].id;
            saveDocs(docs);
            P5.util.logAudit('finance.invoice_draft_updated', 'invoice', targetId, { total, curr: form.currency_code });
          } else {
            targetId = P5.util.uid('DOC-INV');
            const draftNo = 'DFT-' + P5.util.getBranchCode(form.unit_id) + '-' + Date.now().toString(36).slice(-5).toUpperCase();
            const newDoc = {
              id: targetId,
              unit_id: form.unit_id,
              booking_id: form.booking_id || null,
              doc_kind: 'INVOICE',
              document_no: issueNow ? P5.ops.nextDocNo('INV', form.unit_id) : draftNo,
              state: 'DRAFT',
              currency_code: form.currency_code,
              total_amount: total,
              issued_at: null,
              due_at: dueInput.value || P5.util.todayIso(),
              notes: (notesInput.value || '').trim(),
              party_snapshot: { name: custName },
              lines: normalizedLines,
              created_at: P5.util.nowIso(),
              created_actor: P5.util.currentActor().userId,
              revision_no: 1,
              row_version: 1
            };
            docs.unshift(newDoc);
            saveDocs(docs);
            P5.util.logAudit('finance.invoice_draft_created', 'invoice', targetId, { total, curr: form.currency_code });
          }

          if (issueNow) {
            const res = issueDraftInvoice(targetId, rerender);
            if (res.ok) close();
          } else {
            P5.ui.toast(isEdit ? 'تم حفظ تعديلات المسودة.' : 'تم حفظ مسودة الفاتورة بنجاح.', 'ok');
            close();
            if (typeof rerender === 'function') rerender();
          }
        };

        el.querySelector('#m5bSaveDraftBtn').addEventListener('click', () => persist(false));
        el.querySelector('#m5bSaveIssueBtn').addEventListener('click', () => persist(true));
      }
    });
  }

  function openCreditRequestModal(inv, rerender) {
    if (!inv || inv.doc_kind !== 'INVOICE' || inv.state !== 'ISSUED') {
      P5.ui.toast('[409] يمكن طلب إشعار دائن فقط لفاتورة صادرة (ISSUED).', 'err');
      return;
    }
    const info = P5.ops.invoiceDue(inv.id);
    const maxCredit = Math.max(0, P5.money.sub(inv.total_amount || 0, info.credited || 0));
    if (maxCredit <= 0) {
      P5.ui.toast('[409] تم تسوية كامل قيمة الفاتورة بإشعارات دائنة مسبقاً.', 'err');
      return;
    }
    const recognized = isRevenueRecognized(inv);

    const bodyHtml = `
      <div class="m5a-banner ${recognized ? 'm5a-banner-warn' : 'm5a-banner-info'}">
        سير العمل ثلاثي الأطراف (SoD): <strong>مقدم الطلب</strong> → <strong>مراجع مستقل (approve)</strong> → <strong>منفّذ مستقل (pay)</strong>.<br>
        عند التنفيذ سيصدر إشعار دائن <strong>CN-*</strong> بقيد: <strong>مدين: ${recognized ? 'إيرادات محققة (REVENUE)' : 'إيرادات مؤجلة (PREPAID_REVENUE)'}</strong> / <strong>دائن: ذمم العملاء (RECEIVABLE)</strong>.
      </div>
      <div class="m5b-kv-grid">
        <div class="m5b-kv"><span class="m5b-kv-k">الفاتورة</span><span class="m5b-kv-v m5a-ltr">${P5.util.esc(inv.document_no)}</span></div>
        <div class="m5b-kv"><span class="m5b-kv-k">الإجمالي</span><span class="m5b-kv-v m5a-ltr">${P5.util.esc(P5.money.fmt(inv.total_amount, inv.currency_code))}</span></div>
        <div class="m5b-kv"><span class="m5b-kv-k">إشعارات سابقة</span><span class="m5b-kv-v m5a-ltr">${P5.util.esc(P5.money.fmt(info.credited, inv.currency_code))}</span></div>
        <div class="m5b-kv"><span class="m5b-kv-k">الحد الأقصى للتسوية</span><span class="m5b-kv-v m5a-ltr">${P5.util.esc(P5.money.fmt(maxCredit, inv.currency_code))}</span></div>
      </div>
      <div class="m5a-field">
        <label class="m5a-label">مبلغ الإشعار الدائن (${P5.util.esc(inv.currency_code)})</label>
        <input type="number" step="any" min="0.01" max="${maxCredit}" class="m5a-input m5a-ltr" id="m5bCnAmt" value="${Math.min(info.due > 0 ? info.due : maxCredit, maxCredit)}">
      </div>
      <div class="m5a-field">
        <label class="m5a-label">سبب التسوية / الإشعار الدائن (إلزامي)</label>
        <textarea class="m5a-textarea" id="m5bCnReason" placeholder="مثال: خصم تعاقدي بعد إتمام المناسبة أو تعديل عدد الضيوف..."></textarea>
      </div>
    `;

    P5.ui.openModal({
      title: `طلب إشعار دائن (CREDIT_ADJUST) — ${inv.document_no}`,
      size: 'sm',
      bodyHtml,
      footerHtml: `
        <button type="button" class="m5a-btn" data-m5a-close>إلغاء</button>
        <button type="button" class="m5a-btn m5a-btn-primary" id="m5bCnSubmitBtn">تقديم الطلب للمراجعة</button>
      `,
      onMount(el, close) {
        el.querySelector('#m5bCnSubmitBtn').addEventListener('click', () => {
          const amt = Number(el.querySelector('#m5bCnAmt').value);
          const reason = (el.querySelector('#m5bCnReason').value || '').trim();
          if (!P5.money.isValidPositive(amt)) {
            P5.ui.toast('[422] مبلغ الإشعار الدائن غير صالح.', 'err');
            return;
          }
          if (P5.money.toUnits(amt) > P5.money.toUnits(maxCredit)) {
            P5.ui.toast(`[422] المبلغ يتجاوز الحد الأقصى المتاح للتسوية (${P5.money.fmt(maxCredit, inv.currency_code)}).`, 'err');
            return;
          }
          if (!reason) {
            P5.ui.toast('يرجى إدخال سبب الإشعار الدائن.', 'err');
            return;
          }

          const actor = P5.util.currentActor();
          const newOp = {
            id: P5.util.uid('OP-CN'),
            unit_id: getBranchIdOfDoc(inv),
            booking_id: inv.booking_id || null,
            invoice_id: inv.id,
            invoice_no: inv.document_no,
            op_kind: 'CREDIT_ADJUST',
            state: 'AWAITING_APPROVAL',
            channel: 'INTERNAL',
            settlement_amount: amt,
            settlement_currency: inv.currency_code,
            effect_bucket: 'RECEIVABLE',
            reason,
            recognized_at_request: recognized,
            requested_by_user_id: actor.userId,
            requested_by_name: actor.name,
            created_actor: actor.userId,
            created_at: P5.util.nowIso(),
            digest: P5.sod.computeDigest({ invoice_id: inv.id, amt, curr: inv.currency_code, reason }),
            row_version: 1
          };

          const ops = getOps().slice();
          ops.unshift(newOp);
          saveOps(ops);

          P5.util.logAudit('finance.credit_adjust_requested', 'financial_operation', newOp.id, {
            invoice_id: inv.id,
            amount: amt,
            curr: inv.currency_code,
            reason
          });
          P5.util.pushNotification('طلب إشعار دائن', `تم رفع طلب إشعار دائن (${P5.money.fmt(amt, inv.currency_code)}) للفاتورة ${inv.document_no} بانتظار المراجع المستقل.`, 'warn', 'invoices');
          P5.ui.toast('تم تقديم طلب الإشعار الدائن وهو بانتظار اعتماد المراجع المستقل.', 'ok');
          close();
          if (typeof rerender === 'function') rerender();
        });
      }
    });
  }

  // =========================================================================
  // 6. Slide-Over Drawer: Invoice Detail & Ledger Entries
  // =========================================================================
  function openDocDrawer(docId, rerender) {
    const doc = getDocs().find(d => d.id === docId);
    if (!doc) return;
    const isCN = doc.doc_kind === 'CREDIT_NOTE';
    const info = isCN ? null : P5.ops.invoiceDue(doc.id);
    const branchName = P5.util.getBranchName(getBranchIdOfDoc(doc));
    const custName = getCustomerLabel(doc);

    const creditOps = isCN
      ? getOps().filter(o => o.id === doc.credit_op_id)
      : getCreditOps().filter(o => o.invoice_id === doc.id);

    const allEntries = getLedgerEntries();
    const relatedEntries = allEntries.filter(e =>
      (doc.journal_id && e.journal_id === doc.journal_id) ||
      e.operation_id === doc.id ||
      (doc.credit_op_id && e.operation_id === doc.credit_op_id) ||
      (!isCN && doc.booking_id && e.booking_id === doc.booking_id && e.currency_code === doc.currency_code)
    );

    const lines = Array.isArray(doc.lines) ? doc.lines : [];
    const closedBkg = !isCN && doc.booking_id && isBookingClosed(doc.booking_id);
    const canRevRec = !isCN && doc.state === 'ISSUED' && closedBkg && !info.recognized && getInvoiceNetRecognizable(doc) > 0;

    const bodyHtml = `
      <div class="m5b-kv-grid">
        <div class="m5b-kv"><span class="m5b-kv-k">رقم المستند</span><span class="m5b-kv-v m5a-ltr">${P5.util.esc(doc.document_no || doc.id)}</span></div>
        <div class="m5b-kv"><span class="m5b-kv-k">النوع</span><span class="m5b-kv-v">${isCN ? 'إشعار دائن (CN)' : 'فاتورة (INVOICE)'}</span></div>
        <div class="m5b-kv"><span class="m5b-kv-k">الحالة</span><span class="m5b-kv-v">${P5.ui.badge(stateLabel(doc.state), stateTone(doc.state))}</span></div>
        <div class="m5b-kv"><span class="m5b-kv-k">الفرع</span><span class="m5b-kv-v">${P5.util.esc(branchName)}</span></div>
        <div class="m5b-kv"><span class="m5b-kv-k">العميل</span><span class="m5b-kv-v">${P5.util.esc(custName)}</span></div>
        <div class="m5b-kv"><span class="m5b-kv-k">الحجز</span><span class="m5b-kv-v m5a-ltr">${P5.util.esc(doc.booking_id || '—')}</span></div>
        <div class="m5b-kv"><span class="m5b-kv-k">الإجمالي</span><span class="m5b-kv-v m5a-ltr">${P5.util.esc(P5.money.fmt(doc.total_amount, doc.currency_code))}</span></div>
        ${!isCN ? `
          <div class="m5b-kv"><span class="m5b-kv-k">المحصّل (Paid)</span><span class="m5b-kv-v m5a-ltr">${P5.util.esc(P5.money.fmt(info.paid, doc.currency_code))}</span></div>
          <div class="m5b-kv"><span class="m5b-kv-k">الإشعارات الدائنة</span><span class="m5b-kv-v m5a-ltr">${P5.util.esc(P5.money.fmt(info.credited, doc.currency_code))}</span></div>
          <div class="m5b-kv"><span class="m5b-kv-k">المتبقي (AR Due)</span><span class="m5b-kv-v m5a-ltr" style="color:${info.due > 0 ? '#b91c1c' : '#15803d'};">${P5.util.esc(P5.money.fmt(info.due, doc.currency_code))}</span></div>
          <div class="m5b-kv"><span class="m5b-kv-k">تحقق الإيراد</span><span class="m5b-kv-v">${info.recognized ? P5.ui.badge('REVENUE ✓', 'ok') : P5.ui.badge('PREPAID_REVENUE', 'info')}</span></div>
        ` : `
          <div class="m5b-kv"><span class="m5b-kv-k">الفاتورة المصدر</span><span class="m5b-kv-v m5a-ltr">${P5.util.esc(doc.source_invoice_no || doc.source_invoice_id || '—')}</span></div>
          <div class="m5b-kv"><span class="m5b-kv-k">الحساب المدين</span><span class="m5b-kv-v">${P5.ui.badge(doc.debit_account_kind || 'PREPAID_REVENUE', 'warn')}</span></div>
        `}
      </div>

      ${canRevRec ? `
        <div class="m5a-banner m5a-banner-info" style="justify-content:space-between;align-items:center;">
          <span>الحجز <strong>${P5.util.esc(doc.booking_id)}</strong> مغلق (CLOSED) ولم يُعترف بالإيراد بعد.</span>
          <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" id="m5bDrawerRevBtn">اعتراف بالإيراد الآن</button>
        </div>
      ` : ''}

      ${lines.length ? `
        <div class="m5b-section">
          <h4 class="m5b-section-title">بنود المستند</h4>
          <div class="m5b-ledger-box">
            <table class="m5a-table">
              <thead><tr><th>البيان</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
              <tbody>
                ${lines.map(l => `
                  <tr>
                    <td>${P5.util.esc(l.desc || '—')}</td>
                    <td class="m5a-ltr">${P5.util.esc(l.qty || 1)}</td>
                    <td class="m5a-ltr">${P5.util.esc(P5.money.fmt(l.unit_price != null ? l.unit_price : l.amount, doc.currency_code))}</td>
                    <td class="m5a-ltr"><strong>${P5.util.esc(P5.money.fmt(l.amount, doc.currency_code))}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      ${!isCN ? `
        <div class="m5b-section">
          <h4 class="m5b-section-title">طلبات الإشعار الدائن (CREDIT_ADJUST — فصل المهام الثلاثي)</h4>
          ${creditOps.length ? creditOps.map(op => `
            <div class="m5b-sod-card">
              <div class="m5b-sod-top">
                <strong class="m5a-ltr">${P5.util.esc(op.credit_note_no || op.id)}</strong>
                ${P5.ui.badge(stateLabel(op.state), stateTone(op.state))}
                <span class="m5a-ltr"><strong>${P5.util.esc(P5.money.fmt(op.settlement_amount, op.settlement_currency))}</strong></span>
              </div>
              <div class="m5b-sod-meta">
                <div><strong>السبب:</strong> ${P5.util.esc(op.reason || '—')}</div>
                <div><strong>مقدم الطلب:</strong> ${P5.util.esc(P5.util.getUserName(op.requested_by_user_id))} · <strong>المراجع:</strong> ${P5.util.esc(P5.util.getUserName(op.decided_by_user_id))} · <strong>المنفّذ:</strong> ${P5.util.esc(P5.util.getUserName(op.executed_by_user_id))}</div>
              </div>
              ${op.state === 'AWAITING_APPROVAL' ? `
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="m5a-btn m5a-btn-success m5a-btn-sm" data-cn-approve="${P5.util.esc(op.id)}">اعتماد (Reviewer)</button>
                  <button type="button" class="m5a-btn m5a-btn-danger m5a-btn-sm" data-cn-reject="${P5.util.esc(op.id)}">رفض</button>
                </div>
              ` : ''}
              ${op.state === 'APPROVED' ? `
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-cn-exec="${P5.util.esc(op.id)}">تنفيذ وإصدار CN (Executor)</button>
                </div>
              ` : ''}
            </div>
          `).join('') : '<div style="font-size:12px;color:#64748b;">لا توجد طلبات إشعار دائن مرتبطة بهذه الفاتورة.</div>'}
        </div>
      ` : ''}

      <div class="m5b-section">
        <h4 class="m5b-section-title">القيود المحاسبية المرتبطة (Double-Entry Ledger)</h4>
        <div class="m5b-ledger-box">
          <table class="m5a-table">
            <thead><tr><th>التاريخ</th><th>العملية</th><th>الحساب</th><th>مدين</th><th>دائن</th></tr></thead>
            <tbody>
              ${relatedEntries.length ? relatedEntries.map(e => `
                <tr>
                  <td class="m5a-ltr" style="font-size:11px;">${P5.util.esc(String(e.posted_at || '').slice(0, 10))}</td>
                  <td><div class="m5b-cell-stack"><span style="font-weight:700;font-size:11.5px;">${P5.util.esc(e.op_kind)}</span><span class="m5b-cell-sub">${P5.util.esc(e.description || '')}</span></div></td>
                  <td><div class="m5b-cell-stack"><span style="font-size:11.5px;font-weight:700;">${P5.util.esc(e.account_code)}</span><span class="m5b-cell-sub">${P5.util.esc(e.account_name)}</span></div></td>
                  <td class="m5a-ltr">${e.direction === 'DEBIT' ? P5.util.esc(P5.money.fmt(e.amount, e.currency_code)) : '—'}</td>
                  <td class="m5a-ltr">${e.direction === 'CREDIT' ? P5.util.esc(P5.money.fmt(e.amount, e.currency_code)) : '—'}</td>
                </tr>
              `).join('') : '<tr><td colspan="5" style="text-align:center;color:#64748b;">لا توجد قيود مرحّلة (مسودة)</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const footerHtml = `
      ${!isCN ? `<button type="button" class="m5a-btn" id="m5bGoReceiptsBtn">💳 سندات القبض (#20)</button>` : ''}
      ${!isCN && doc.state === 'ISSUED' ? `<button type="button" class="m5a-btn" id="m5bDrawerCnBtn">طلب إشعار دائن</button>` : ''}
      <button type="button" class="m5a-btn m5a-btn-primary" id="m5bDrawerPrintBtn">🖨️ طباعة A4</button>
    `;

    P5.ui.openDrawer({
      title: `${isCN ? 'تفاصيل الإشعار الدائن' : 'تفاصيل الفاتورة ودفتر الأستاذ'} — ${doc.document_no || doc.id}`,
      bodyHtml,
      footerHtml,
      onMount(el, close) {
        const printBtn = el.querySelector('#m5bDrawerPrintBtn');
        if (printBtn) printBtn.addEventListener('click', () => printDocument(doc));

        const recBtn = el.querySelector('#m5bGoReceiptsBtn');
        if (recBtn) recBtn.addEventListener('click', () => {
          close();
          P5.util.nav('receipts', { invoice_id: doc.id, booking_id: doc.booking_id, currency_code: doc.currency_code });
        });

        const cnBtn = el.querySelector('#m5bDrawerCnBtn');
        if (cnBtn) cnBtn.addEventListener('click', () => {
          close();
          openCreditRequestModal(doc, rerender);
        });

        const revBtn = el.querySelector('#m5bDrawerRevBtn');
        if (revBtn) revBtn.addEventListener('click', () => {
          const r = recognizeRevenueForBooking(doc, rerender);
          if (r.ok) { close(); openDocDrawer(doc.id, rerender); }
        });

        el.querySelectorAll('[data-cn-approve]').forEach(b => {
          b.addEventListener('click', () => {
            const r = approveCreditOp(b.getAttribute('data-cn-approve'), rerender);
            if (r.ok) { close(); openDocDrawer(doc.id, rerender); }
          });
        });
        el.querySelectorAll('[data-cn-reject]').forEach(b => {
          b.addEventListener('click', () => {
            const r = rejectCreditOp(b.getAttribute('data-cn-reject'), rerender);
            if (r.ok) { close(); openDocDrawer(doc.id, rerender); }
          });
        });
        el.querySelectorAll('[data-cn-exec]').forEach(b => {
          b.addEventListener('click', () => {
            const r = executeCreditOp(b.getAttribute('data-cn-exec'), rerender);
            if (r.ok) { close(); openDocDrawer(doc.id, rerender); }
          });
        });
      }
    });
  }

  // =========================================================================
  // 7. Main Screen Render (#19 invoices)
  // =========================================================================
  function render(mountEl, ctx) {
    injectStyles();
    if (!mountEl) return;

    const rerender = () => render(mountEl, ctx);
    const effBranch = P5.util.resolveEffectiveBranch(ctx, st.branch);
    const actor = P5.util.currentActor();
    const kpi = computeKpis(effBranch, st.currency);
    const pendingCredits = getCreditOps().filter(o =>
      (o.state === 'AWAITING_APPROVAL' || o.state === 'APPROVED') &&
      (effBranch === 'ALL' || o.unit_id === effBranch) &&
      (st.currency === 'ALL' || o.settlement_currency === st.currency)
    );
    const eligibleRevRec = getEligibleRevRecInvoices(effBranch, st.currency);

    // Filtered Documents
    const q = P5.util.normalizeArabic(st.search || '');
    const allDocs = getInvoiceDocs()
      .filter(d => {
        if (effBranch !== 'ALL' && getBranchIdOfDoc(d) !== effBranch) return false;
        if (st.currency !== 'ALL' && d.currency_code !== st.currency) return false;
        if (st.status !== 'ALL' && d.state !== st.status) return false;
        if (st.docKind !== 'ALL' && d.doc_kind !== st.docKind) return false;
        if (q) {
          const hay = P5.util.normalizeArabic(`${d.document_no || ''} ${d.id || ''} ${d.booking_id || ''} ${getCustomerLabel(d)} ${d.source_invoice_no || ''}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => String(b.issued_at || b.created_at || '').localeCompare(String(a.issued_at || a.created_at || '')));

    const allCreditOps = getCreditOps()
      .filter(o => {
        if (effBranch !== 'ALL' && o.unit_id !== effBranch) return false;
        if (st.currency !== 'ALL' && o.settlement_currency !== st.currency) return false;
        if (q) {
          const hay = P5.util.normalizeArabic(`${o.id || ''} ${o.invoice_no || ''} ${o.credit_note_no || ''} ${o.booking_id || ''} ${o.reason || ''}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => String(b.created_at || b.posted_at || '').localeCompare(String(a.created_at || a.posted_at || '')));

    // Dropdown Options
    const branchOpts = [{ value: '', label: `الفرع الفعّال: ${P5.util.getBranchName(effBranch)}` }, { value: 'ALL', label: 'جميع الفروع' }].concat(
      P5.util.getBranches().map(b => ({ value: b.id, label: b.name || b.label || b.id }))
    );
    const currOpts = [
      { value: 'ALL', label: 'جميع العملات' },
      { value: 'YER', label: 'YER — ريال يمني' },
      { value: 'SAR', label: 'SAR — ريال سعودي' },
      { value: 'USD', label: 'USD — دولار أمريكي' }
    ];
    const statusOpts = [
      { value: 'ALL', label: 'جميع الحالات' },
      { value: 'DRAFT', label: 'مسودة (DRAFT)' },
      { value: 'ISSUED', label: 'صادرة (ISSUED)' },
      { value: 'VOIDED', label: 'ملغاة (VOIDED)' }
    ];
    const kindOpts = [
      { value: 'ALL', label: 'الفواتير والإشعارات' },
      { value: 'INVOICE', label: 'فواتير فقط (INVOICE)' },
      { value: 'CREDIT_NOTE', label: 'إشعارات دائنة (CREDIT_NOTE)' }
    ];

    mountEl.innerHTML = `
      <div class="m5b-wrap">
        <div class="m5b-head">
          <div class="m5b-title-block">
            <h1 class="m5b-title">الفواتير والإشعارات الدائنة</h1>
            <div class="m5b-subtitle">إدارة فواتير العملاء (INVOICE) والإشعارات الدائنة (CN) والاعتراف بالإيراد — المستخدم الحالي: <strong>${P5.util.esc(actor.name)}</strong> (${P5.util.esc(actor.roleId)})</div>
          </div>
          <div class="m5b-actions">
            <button type="button" class="m5a-btn" id="m5bBtnReceipts">💳 سندات القبض (#20)</button>
            <button type="button" class="m5a-btn m5a-btn-primary" id="m5bBtnNewInv">+ فاتورة جديدة</button>
          </div>
        </div>

        <!-- 1. Per-Currency Isolated KPI Strip (5 Cards) -->
        <div class="m5a-kpis">
          <div class="m5a-kpi">
            <div class="m5a-kpi-head"><span class="m5a-kpi-label">الفواتير الصادرة</span><span class="m5a-badge m5a-b-info">${kpi.issuedCount}</span></div>
            ${P5.currency.renderChips(kpi.issuedMap, '0')}
            <span class="m5a-kpi-sub">إجمالي الفواتير بحالة ISSUED</span>
          </div>
          <div class="m5a-kpi">
            <div class="m5a-kpi-head"><span class="m5a-kpi-label">الذمم المتبقية (AR Due)</span></div>
            ${P5.currency.renderChips(kpi.arDueMap, '0')}
            <span class="m5a-kpi-sub">المستحق بعد التحصيل والإشعارات</span>
          </div>
          <div class="m5a-kpi">
            <div class="m5a-kpi-head"><span class="m5a-kpi-label">إيراد مؤجل (PREPAID_REVENUE)</span></div>
            ${P5.currency.renderChips(kpi.deferredMap, '0')}
            <span class="m5a-kpi-sub">فواتير لم يُغلق حجزها/يُعترف بها</span>
          </div>
          <div class="m5a-kpi">
            <div class="m5a-kpi-head"><span class="m5a-kpi-label">إيراد محقق (REVENUE)</span></div>
            ${P5.currency.renderChips(kpi.recognizedMap, '0')}
            <span class="m5a-kpi-sub">مُرحّل بعد إغلاق المناسبات</span>
          </div>
          <div class="m5a-kpi">
            <div class="m5a-kpi-head"><span class="m5a-kpi-label">الإشعارات الدائنة (CN)</span><span class="m5a-badge m5a-b-warn">${kpi.cnCount}</span></div>
            ${P5.currency.renderChips(kpi.cnMap, '0')}
            <span class="m5a-kpi-sub">التسويات الدائنة الصادرة</span>
          </div>
        </div>

        <!-- 1-Click Revenue Recognition Banner for CLOSED Bookings -->
        ${eligibleRevRec.length ? `
          <div class="m5b-rev-strip">
            <div class="m5b-rev-head">
              <span>⚡ حجوزات مغلقة (CLOSED) جاهزة للاعتراف بالإيراد (${eligibleRevRec.length})</span>
            </div>
            ${eligibleRevRec.map(inv => `
              <div class="m5b-rev-row">
                <div>
                  <strong class="m5a-ltr">${P5.util.esc(inv.document_no)}</strong> · حجز <strong class="m5a-ltr">${P5.util.esc(inv.booking_id)}</strong> (${P5.util.esc(getCustomerLabel(inv))})
                  — صافي الإيراد: <strong class="m5a-ltr">${P5.util.esc(P5.money.fmt(getInvoiceNetRecognizable(inv), inv.currency_code))}</strong>
                </div>
                <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-quick-rev="${P5.util.esc(inv.id)}">اعتراف فوري (DOC-CLS)</button>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <!-- Pending 3-Party SoD CREDIT_ADJUST Strip -->
        ${pendingCredits.length ? `
          <div class="m5b-pending-strip">
            <div class="m5b-pending-head">
              <span>🛡️ طلبات إشعارات دائنة (CREDIT_ADJUST) قيد الإجراء الثلاثي (${pendingCredits.length})</span>
            </div>
            <div class="m5b-pending-list">
              ${pendingCredits.map(op => `
                <div class="m5b-pending-row">
                  <div>
                    <strong class="m5a-ltr">${P5.util.esc(op.id)}</strong> · فاتورة <strong class="m5a-ltr">${P5.util.esc(op.invoice_no || op.invoice_id)}</strong>
                    — <strong class="m5a-ltr">${P5.util.esc(P5.money.fmt(op.settlement_amount, op.settlement_currency))}</strong>
                    · ${P5.ui.badge(stateLabel(op.state), stateTone(op.state))}
                    <div class="m5b-cell-sub">السبب: ${P5.util.esc(op.reason || '—')} | مُعدّ: ${P5.util.esc(P5.util.getUserName(op.requested_by_user_id))} ${op.decided_by_user_id ? ' | مراجع: ' + P5.util.esc(P5.util.getUserName(op.decided_by_user_id)) : ''}</div>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    ${op.state === 'AWAITING_APPROVAL' ? `
                      <button type="button" class="m5a-btn m5a-btn-success m5a-btn-sm" data-op-approve="${P5.util.esc(op.id)}">اعتماد (403 SoD)</button>
                      <button type="button" class="m5a-btn m5a-btn-danger m5a-btn-sm" data-op-reject="${P5.util.esc(op.id)}">رفض</button>
                    ` : `
                      <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-op-exec="${P5.util.esc(op.id)}">تنفيذ وإصدار CN</button>
                    `}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <!-- Tabs -->
        <div class="m5a-tabs">
          <button type="button" class="m5a-tab ${st.tab === 'DOCS' ? 'm5a-tab-active' : ''}" data-tab="DOCS">
            <span>الفواتير والإشعارات الدائنة</span>
            <span class="m5a-tab-count">${allDocs.length}</span>
          </button>
          <button type="button" class="m5a-tab ${st.tab === 'CREDITS' ? 'm5a-tab-active' : ''}" data-tab="CREDITS">
            <span>سجل طلبات التسوية (CREDIT_ADJUST)</span>
            <span class="m5a-tab-count">${allCreditOps.length}</span>
          </button>
        </div>

        <!-- 2. Filter Toolbar (ONLY P5.ui.ddHtml / bindDropdowns) -->
        <div class="m5a-toolbar">
          <input type="search" class="m5a-search" id="m5bSearch" value="${P5.util.esc(st.search)}" placeholder="بحث برقم المستند INV/CN، الحجز، أو العميل...">
          ${P5.ui.ddHtml('f-branch', branchOpts, st.branch, 'الفرع')}
          ${P5.ui.ddHtml('f-curr', currOpts, st.currency, 'العملة')}
          ${st.tab === 'DOCS' ? P5.ui.ddHtml('f-status', statusOpts, st.status, 'الحالة') : ''}
          ${st.tab === 'DOCS' ? P5.ui.ddHtml('f-kind', kindOpts, st.docKind, 'نوع المستند') : ''}
        </div>

        <!-- 3. Main Data Table -->
        ${st.tab === 'DOCS' ? `
          <div class="m5a-card">
            <div class="m5a-card-head">
              <h3 class="m5a-card-title">دفتر الفواتير والإشعارات الدائنة (${allDocs.length})</h3>
              <span style="font-size:11.5px;color:#64748b;">انقر على رقم المستند لفتح التفاصيل والقيود المحاسبية</span>
            </div>
            <div class="m5a-table-wrap">
              <table class="m5a-table">
                <thead>
                  <tr>
                    <th>رقم المستند</th>
                    <th>الحجز / العميل</th>
                    <th>الفرع</th>
                    <th>الإجمالي</th>
                    <th>المحصّل + الدائن</th>
                    <th>الرصيد المتبقي (AR)</th>
                    <th>تحقق الإيراد</th>
                    <th>الحالة</th>
                    <th style="width:48px;">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  ${allDocs.length ? allDocs.map(doc => {
                    const isCN = doc.doc_kind === 'CREDIT_NOTE';
                    const info = isCN ? null : P5.ops.invoiceDue(doc.id);
                    const paidPlusCredit = isCN ? 0 : P5.money.add(info.paid || 0, info.credited || 0);
                    const due = isCN ? 0 : (info.due || 0);
                    const branchLabel = P5.util.getBranchName(getBranchIdOfDoc(doc));
                    return `
                      <tr>
                        <td class="m5b-clickable" data-open-doc="${P5.util.esc(doc.id)}">
                          <div class="m5b-cell-stack">
                            <span class="m5a-ltr ${isCN ? 'm5b-doc-cn' : 'm5b-doc-no'}">${P5.util.esc(doc.document_no || doc.id)}</span>
                            <span class="m5b-cell-sub">${isCN ? 'إشعار دائن (CN)' : 'فاتورة (INVOICE)'} · ${P5.util.esc(String(doc.issued_at || doc.created_at || '').slice(0, 10))}</span>
                          </div>
                        </td>
                        <td>
                          <div class="m5b-cell-stack">
                            <span class="m5b-cell-main">${P5.util.esc(getCustomerLabel(doc))}</span>
                            <span class="m5b-cell-sub m5a-ltr">${P5.util.esc(doc.booking_id || (isCN ? ('← ' + (doc.source_invoice_no || '')) : '—'))}</span>
                          </div>
                        </td>
                        <td>${P5.util.esc(branchLabel)}</td>
                        <td class="m5a-ltr m5b-num-pos">${P5.util.esc(P5.money.fmt(doc.total_amount, doc.currency_code))}</td>
                        <td class="m5a-ltr ${paidPlusCredit > 0 ? 'm5b-num-credit' : ''}">${isCN ? '—' : P5.util.esc(P5.money.fmt(paidPlusCredit, doc.currency_code))}</td>
                        <td class="m5a-ltr ${isCN ? '' : (due > 0 ? 'm5b-num-due' : 'm5b-num-zero')}">${isCN ? '—' : P5.util.esc(P5.money.fmt(due, doc.currency_code))}</td>
                        <td>
                          ${isCN
                            ? P5.ui.badge(doc.debit_account_kind || 'PREPAID_REVENUE', 'warn')
                            : (info.recognized
                              ? P5.ui.badge('REVENUE ✓', 'ok')
                              : P5.ui.badge('PREPAID_REVENUE', 'info'))}
                        </td>
                        <td>${P5.ui.badge(stateLabel(doc.state), stateTone(doc.state))}</td>
                        <td>
                          <button type="button" class="m5a-kebab-btn" data-kebab-doc="${P5.util.esc(doc.id)}" aria-label="إجراءات">⋮</button>
                        </td>
                      </tr>
                    `;
                  }).join('') : `<tr><td colspan="9"><div class="m5a-empty">لا توجد فواتير أو إشعارات دائنة مطابقة للفلاتر الحالية.</div></td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        ` : `
          <div class="m5a-card">
            <div class="m5a-card-head">
              <h3 class="m5a-card-title">سجل طلبات الإشعارات الدائنة (CREDIT_ADJUST) — ${allCreditOps.length}</h3>
            </div>
            <div class="m5a-table-wrap">
              <table class="m5a-table">
                <thead>
                  <tr>
                    <th>رقم الطلب / CN</th>
                    <th>الفاتورة</th>
                    <th>الفرع</th>
                    <th>المبلغ</th>
                    <th>السبب</th>
                    <th>الأطراف الثلاثة (SoD)</th>
                    <th>الحالة</th>
                    <th>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  ${allCreditOps.length ? allCreditOps.map(op => `
                    <tr>
                      <td>
                        <div class="m5b-cell-stack">
                          <span class="m5a-ltr m5b-doc-cn">${P5.util.esc(op.credit_note_no || op.id)}</span>
                          <span class="m5b-cell-sub m5a-ltr">${P5.util.esc(String(op.created_at || op.posted_at || '').slice(0, 10))}</span>
                        </div>
                      </td>
                      <td class="m5a-ltr">${P5.util.esc(op.invoice_no || op.invoice_id || '—')}</td>
                      <td>${P5.util.esc(P5.util.getBranchName(op.unit_id))}</td>
                      <td class="m5a-ltr"><strong>${P5.util.esc(P5.money.fmt(op.settlement_amount, op.settlement_currency))}</strong></td>
                      <td>${P5.util.esc(op.reason || '—')}</td>
                      <td style="font-size:11px;line-height:1.4;">
                        <div>مُعدّ: ${P5.util.esc(P5.util.getUserName(op.requested_by_user_id))}</div>
                        <div>مراجع: ${P5.util.esc(P5.util.getUserName(op.decided_by_user_id))}</div>
                        <div>منفّذ: ${P5.util.esc(P5.util.getUserName(op.executed_by_user_id))}</div>
                      </td>
                      <td>${P5.ui.badge(stateLabel(op.state), stateTone(op.state))}</td>
                      <td>
                        <div style="display:flex;gap:5px;flex-wrap:wrap;">
                          ${op.state === 'AWAITING_APPROVAL' ? `
                            <button type="button" class="m5a-btn m5a-btn-success m5a-btn-sm" data-op-approve="${P5.util.esc(op.id)}">اعتماد</button>
                            <button type="button" class="m5a-btn m5a-btn-danger m5a-btn-sm" data-op-reject="${P5.util.esc(op.id)}">رفض</button>
                          ` : ''}
                          ${op.state === 'APPROVED' ? `
                            <button type="button" class="m5a-btn m5a-btn-primary m5a-btn-sm" data-op-exec="${P5.util.esc(op.id)}">تنفيذ</button>
                          ` : ''}
                          ${op.credit_note_id ? `
                            <button type="button" class="m5a-btn m5a-btn-sm" data-open-doc="${P5.util.esc(op.credit_note_id)}">عرض CN</button>
                          ` : ''}
                        </div>
                      </td>
                    </tr>
                  `).join('') : `<tr><td colspan="8"><div class="m5a-empty">لا توجد طلبات إشعارات دائنة مطابقة.</div></td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        `}
      </div>
    `;

    // Bind Events
    const newInvBtn = mountEl.querySelector('#m5bBtnNewInv');
    if (newInvBtn) newInvBtn.addEventListener('click', () => openInvoiceModal(null, ctx, rerender));

    const goRecBtn = mountEl.querySelector('#m5bBtnReceipts');
    if (goRecBtn) goRecBtn.addEventListener('click', () => P5.util.nav('receipts'));

    const searchInp = mountEl.querySelector('#m5bSearch');
    if (searchInp) {
      searchInp.addEventListener('input', () => {
        st.search = searchInp.value;
        const caret = searchInp.selectionStart;
        rerender();
        const nextInp = mountEl.querySelector('#m5bSearch');
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(caret, caret); } catch (_) {}
        }
      });
    }

    P5.ui.bindDropdowns(mountEl, (id, val) => {
      if (id === 'f-branch') st.branch = val;
      if (id === 'f-curr') st.currency = val;
      if (id === 'f-status') st.status = val;
      if (id === 'f-kind') st.docKind = val;
      rerender();
    });

    mountEl.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        st.tab = btn.getAttribute('data-tab');
        rerender();
      });
    });

    mountEl.querySelectorAll('[data-open-doc]').forEach(el => {
      el.addEventListener('click', () => openDocDrawer(el.getAttribute('data-open-doc'), rerender));
    });

    mountEl.querySelectorAll('[data-quick-rev]').forEach(btn => {
      btn.addEventListener('click', () => {
        const inv = getDocs().find(d => d.id === btn.getAttribute('data-quick-rev'));
        recognizeRevenueForBooking(inv, rerender);
      });
    });

    mountEl.querySelectorAll('[data-op-approve]').forEach(btn => {
      btn.addEventListener('click', () => approveCreditOp(btn.getAttribute('data-op-approve'), rerender));
    });
    mountEl.querySelectorAll('[data-op-reject]').forEach(btn => {
      btn.addEventListener('click', () => rejectCreditOp(btn.getAttribute('data-op-reject'), rerender));
    });
    mountEl.querySelectorAll('[data-op-exec]').forEach(btn => {
      btn.addEventListener('click', () => executeCreditOp(btn.getAttribute('data-op-exec'), rerender));
    });

    // Floating Kebab Menus
    mountEl.querySelectorAll('[data-kebab-doc]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const doc = getDocs().find(d => d.id === btn.getAttribute('data-kebab-doc'));
        if (!doc) return;
        const isCN = doc.doc_kind === 'CREDIT_NOTE';
        const info = isCN ? null : P5.ops.invoiceDue(doc.id);
        const closedBkg = !isCN && doc.booking_id && isBookingClosed(doc.booking_id);
        const items = [
          { label: '📄 عرض التفاصيل والقيود', onClick: () => openDocDrawer(doc.id, rerender) },
          { label: '🖨️ طباعة رسمية (A4)', onClick: () => printDocument(doc) }
        ];
        if (!isCN) {
          items.push({ label: '💳 فتح سندات القبض (#20)', onClick: () => P5.util.nav('receipts', { invoice_id: doc.id, booking_id: doc.booking_id, currency_code: doc.currency_code }) });
          if (doc.state === 'DRAFT') {
            items.push({ label: '✏️ تعديل المسودة', onClick: () => openInvoiceModal(doc, ctx, rerender) });
            items.push({ label: '✅ إصدار الفاتورة وترحيل القيد', onClick: () => issueDraftInvoice(doc.id, rerender) });
            items.push({ label: '🗑️ إلغاء المسودة', danger: true, onClick: () => attemptVoidInvoice(doc, rerender) });
          } else if (doc.state === 'ISSUED') {
            items.push({ label: '🧾 طلب إشعار دائن (CREDIT_ADJUST)', onClick: () => openCreditRequestModal(doc, rerender) });
            if (closedBkg && !info.recognized && getInvoiceNetRecognizable(doc) > 0) {
              items.push({ label: '⚡ اعتراف بالإيراد (DOC-CLS)', onClick: () => recognizeRevenueForBooking(doc, rerender) });
            }
            items.push({ label: '🚫 إلغاء الفاتورة (محظور 409)', danger: true, onClick: () => attemptVoidInvoice(doc, rerender) });
          }
        }
        P5.ui.openKebab(btn, items);
      });
    });
  }

  // Register screen #19 invoices
  API.registerScreen('invoices', render);
})(window);
