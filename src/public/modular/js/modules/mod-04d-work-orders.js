/*
 * MRASIM ERP — Phase 4 Module 04D: Supplier Work Orders (Screen #14)
 * Screen ID: work-orders | CSS Prefix: m4d- | Style ID: #mrasim-mod-04d-style
 * Build 46 + V46.3 Upgrades | Clean Arabic RTL | Strict YER/SAR/USD isolation
 * Zero native dropdowns | Zero native dialogs | Zero unscoped .is-* rules
 */
(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  const P4 = global.MRASIM_P4;
  if (!API || !REG || !P4) return;

  const SCREEN_ID = 'work-orders';
  const STYLE_ID = 'mrasim-mod-04d-style';
  const MAX_LINES = (P4.constants && P4.constants.MAX_WO_LINES) || 120;
  const CURRENCIES = (P4.constants && P4.constants.CURRENCIES) || ['YER', 'SAR', 'USD'];
  const WO_STATES = (P4.constants && P4.constants.WO_STATES) || {};

  const ACTIVE_EXCLUDED_STATES = new Set(['CLOSED', 'CANCELLED', 'DECLINED', 'DELIVERED']);
  const EDITABLE_STATES = new Set(['DRAFT', 'ISSUED', 'RETURNED']);

  /* =========================================================================
   * 1. SCOPED STYLES (m4d-* only, zero unscoped .is-*)
   * ========================================================================= */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m4d-wrap { display: flex; flex-direction: column; gap: 14px; direction: rtl; }
      .m4d-gate-banner {
        display: flex; align-items: flex-start; gap: 10px;
        padding: 12px 15px; border-radius: 12px;
        border: 1px solid #f59e0b; background: #fffbeb; color: #92400e;
        font-size: 13px; line-height: 1.65;
      }
      .m4d-gate-banner-icon { font-size: 18px; line-height: 1.2; flex-shrink: 0; }
      .m4d-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
      .m4d-kpi {
        background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0);
        border-radius: 13px; padding: 13px 15px;
        display: flex; flex-direction: column; gap: 5px;
        box-shadow: 0 1px 2px rgba(15,23,42,.04);
      }
      .m4d-kpi.m4d-kpi-wide { grid-column: span 1; min-width: 240px; }
      .m4d-kpi-label { font-size: 12px; font-weight: 700; color: var(--text-muted, #64748b); }
      .m4d-kpi-val { font-size: 22px; font-weight: 800; color: var(--text, #0f172a); font-variant-numeric: tabular-nums; line-height: 1.25; }
      .m4d-kpi-sub { font-size: 11px; color: var(--text-muted, #64748b); }
      .m4d-card {
        background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0);
        border-radius: 14px; padding: 14px 16px;
        box-shadow: 0 1px 2px rgba(15,23,42,.04);
      }
      .m4d-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; justify-content: space-between; margin-bottom: 12px; }
      .m4d-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; flex: 1; min-width: 260px; }
      .m4d-search {
        min-width: 210px; flex: 1 1 220px; max-width: 310px;
        border: 1px solid var(--border, #cbd5e1); border-radius: 9px;
        padding: 7px 11px; font-size: 12.5px; font-family: inherit;
        background: var(--surface, #fff); color: var(--text, #0f172a); outline: none;
      }
      .m4d-search:focus { border-color: var(--primary, #1e3a8a); box-shadow: 0 0 0 3px rgba(30,58,138,.12); }
      .m4d-toolbar-meta { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-muted, #64748b); }
      .m4d-wo-title { font-weight: 700; color: var(--text, #0f172a); font-size: 13px; margin-bottom: 2px; }
      .m4d-wo-id { font-size: 11px; color: var(--text-muted, #64748b); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .m4d-curr-tag {
        display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 6px;
        font-size: 11px; font-weight: 800; direction: ltr; letter-spacing: .02em;
        background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe;
      }
      .m4d-curr-tag.m4d-curr-sar { background: #ecfdf5; color: #065f46; border-color: #a7f3d0; }
      .m4d-curr-tag.m4d-curr-usd { background: #f5f3ff; color: #5b21b6; border-color: #ddd6fe; }
      .m4d-mini-prog { display: flex; flex-direction: column; gap: 3px; min-width: 118px; }
      .m4d-mini-prog-lbl { font-size: 10.5px; color: var(--text-muted, #64748b); display: flex; justify-content: space-between; gap: 6px; font-variant-numeric: tabular-nums; }
      .m4d-actions-cell { display: flex; align-items: center; gap: 5px; justify-content: flex-start; white-space: nowrap; }
      .m4d-meter-box {
        background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;
        padding: 9px 12px; display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px;
      }
      .m4d-meter-head { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 700; color: #334155; }
      .m4d-lines-wrap { display: flex; flex-direction: column; gap: 8px; max-height: 280px; overflow-y: auto; padding-left: 2px; }
      .m4d-line-row {
        display: grid; grid-template-columns: 125px 1fr 82px 104px 108px 34px;
        gap: 7px; align-items: center;
        background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 9px; padding: 7px;
      }
      .m4d-line-sub { font-size: 11.5px; font-weight: 800; color: #0f172a; text-align: left; direction: ltr; font-variant-numeric: tabular-nums; padding: 0 4px; }
      .m4d-lines-head {
        display: grid; grid-template-columns: 125px 1fr 82px 104px 108px 34px;
        gap: 7px; font-size: 11px; font-weight: 700; color: #64748b; padding: 0 7px 4px;
      }
      .m4d-totals-bar {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
        margin-top: 10px; padding: 10px 13px; border-radius: 10px;
        background: #eff6ff; border: 1px solid #bfdbfe; color: #1e3a8a; font-size: 13px;
      }
      .m4d-lock-note { font-size: 11px; color: #64748b; margin-top: 2px; }
      .m4d-detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
      .m4d-detail-item { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 9px; padding: 9px 11px; }
      .m4d-detail-lbl { font-size: 11px; color: #64748b; font-weight: 700; margin-bottom: 2px; }
      .m4d-detail-val { font-size: 13px; color: #0f172a; font-weight: 700; }
      .m4d-four-eyes-box {
        border: 1px solid #c4b5fd; background: #f5f3ff; color: #4c1d95;
        border-radius: 10px; padding: 10px 12px; font-size: 12.5px; line-height: 1.65; margin-bottom: 12px;
      }
      .m4d-four-eyes-box.m4d-fe-warn { border-color: #fca5a5; background: #fef2f2; color: #991b1b; }
      .m4d-dec-group { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
      .m4d-dec-btn {
        flex: 1 1 140px; padding: 9px 11px; border-radius: 9px; border: 1.5px solid #cbd5e1;
        background: #fff; color: #0f172a; font-family: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer;
      }
      .m4d-dec-btn.m4d-active-approved { border-color: #16a34a; background: #dcfce7; color: #166534; }
      .m4d-dec-btn.m4d-active-partial { border-color: #d97706; background: #fef3c7; color: #92400e; }
      .m4d-dec-btn.m4d-active-returned { border-color: #dc2626; background: #fee2e2; color: #991b1b; }
      .m4d-input-sm { padding: 5px 8px; font-size: 12px; width: 100%; box-sizing: border-box; }
      .m4d-empty-sub { font-size: 12px; color: #94a3b8; margin-top: 4px; }
      .m4d-chip-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m4d-print-doc { direction: rtl; font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #0f172a; line-height: 1.5; }
      .m4d-print-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 14px; }
      .m4d-print-meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 14px; font-size: 12.5px; }
      .m4d-print-meta > div { border: 1px solid #cbd5e1; border-radius: 6px; padding: 7px 10px; background: #f8fafc; }
      .m4d-print-tbl { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 14px; }
      .m4d-print-tbl th, .m4d-print-tbl td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: right; }
      .m4d-print-tbl th { background: #e2e8f0; font-weight: 700; }
      .m4d-print-sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 26px; font-size: 12px; text-align: center; }
      .m4d-print-sig-box { border-top: 1px dashed #64748b; padding-top: 8px; margin-top: 32px; }
      @media (max-width: 900px) {
        .m4d-line-row, .m4d-lines-head { grid-template-columns: 1fr 1fr; }
        .m4d-detail-grid { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. MODULE STATE
   * ========================================================================= */
  const state = {
    bookingId: 'ALL',
    supplierId: 'ALL',
    woState: 'ALL',
    currency: 'ALL',
    search: ''
  };

  let lastContainer = null;
  let lastCtx = null;

  /* =========================================================================
   * 3. HELPERS
   * ========================================================================= */
  const esc = P4.util.esc;
  const round2 = P4.util.round2;
  const formatMoney = P4.util.formatMoney;
  const normAr = P4.util.normalizeArabic;

  function currTagClass(code) {
    if (code === 'SAR') return 'm4d-curr-tag m4d-curr-sar';
    if (code === 'USD') return 'm4d-curr-tag m4d-curr-usd';
    return 'm4d-curr-tag';
  }

  function stateBadge(woState) {
    const info = WO_STATES[woState] || { label: woState || '—', cls: 'is-muted' };
    return `<span class="m4a-badge ${esc(info.cls)}">${esc(info.label)}</span>`;
  }

  function formatDateShort(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('ar-YE', { year: 'numeric', month: '2-digit', day: '2-digit' }) +
      ' ' + d.toLocaleTimeString('ar-YE', { hour: '2-digit', minute: '2-digit' });
  }

  function toDatetimeLocalValue(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function getActiveBranchId() {
    const st = API.getState();
    return (st && st.branchId) || 'ALL';
  }

  function getSupplierOrdersAll() {
    return API.db.get('work_orders').filter(w => w && w.work_kind === 'SUPPLIER_ORDER');
  }

  function getBranchScopedOrders() {
    const br = getActiveBranchId();
    return getSupplierOrdersAll().filter(w => br === 'ALL' || !w.unit_id || w.unit_id === br);
  }

  function getLinesForWo(woId) {
    return API.db.get('work_order_lines').filter(l => l && l.work_order_id === woId);
  }

  function getPendingDeliveryApproval(woId) {
    return API.db.get('approvals').find(a =>
      a && a.decision_kind === 'DELIVERY_ACCEPT' &&
      a.state === 'PENDING' &&
      (a.target_id === woId || a.entity_ref === woId)
    ) || null;
  }

  function getAllDeliveryApprovals(woId) {
    return API.db.get('approvals').filter(a =>
      a && a.decision_kind === 'DELIVERY_ACCEPT' &&
      (a.target_id === woId || a.entity_ref === woId)
    );
  }

  function getBranchScopedSuppliers(includeSupplierId) {
    const br = getActiveBranchId();
    return P4.util.getSuppliers().filter(s => {
      if (!s) return false;
      if (includeSupplierId && s.id === includeSupplierId) return true;
      if (s.state !== 'ACTIVE') return false;
      return br === 'ALL' || !s.managing_unit_id || s.managing_unit_id === br;
    });
  }

  function getBranchScopedBookings(includeBookingId) {
    const br = getActiveBranchId();
    return P4.util.getBookings().filter(b => {
      if (!b) return false;
      if (includeBookingId && b.id === includeBookingId) return true;
      return br === 'ALL' || !b.unit_id || b.unit_id === br;
    });
  }

  function applyFilters(orders) {
    const q = normAr(state.search);
    return orders.filter(w => {
      if (state.bookingId !== 'ALL' && w.booking_id !== state.bookingId) return false;
      if (state.supplierId !== 'ALL' && w.supplier_id !== state.supplierId) return false;
      if (state.woState !== 'ALL' && w.state !== state.woState) return false;
      if (state.currency !== 'ALL' && (w.currency_code || 'YER') !== state.currency) return false;
      if (q) {
        const supName = P4.util.getSupplierName(w.supplier_id);
        const hay = normAr([w.id, w.title, w.booking_no, supName, w.delivery_proof, w.advance_condition].join(' '));
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function rerender() {
    if (lastContainer) render(lastContainer, lastCtx);
  }

  function persistWoState(woId, nextState, patch, auditAction, auditSummary) {
    const wos = API.db.get('work_orders').slice();
    const idx = wos.findIndex(w => w && w.id === woId);
    if (idx === -1) return { ok: false, code: 404, error: 'أمر العمل غير موجود.' };
    const prev = wos[idx].state;
    wos[idx] = Object.assign({}, wos[idx], patch || {}, {
      state: nextState,
      row_version: Number(wos[idx].row_version || 1) + 1,
      updated_at: P4.util.nowIso()
    });
    API.db.set('work_orders', wos);
    P4.logAudit(auditAction || 'WO_STATE_CHANGED', woId, auditSummary || `تغيير حالة أمر العمل ${woId} من ${prev} إلى ${nextState}`, { from: prev, to: nextState });
    P4.bus.emit('ops:wo-updated', { woId, bookingId: wos[idx].booking_id, state: nextState });
    return { ok: true, code: 200, wo: wos[idx] };
  }

  /* =========================================================================
   * 4. PRINT PREVIEW (A4 Arabic RTL via P4.ui.printHtml)
   * ========================================================================= */
  function printWorkOrderA4(woId) {
    const wo = API.db.get('work_orders').find(w => w && w.id === woId);
    if (!wo) return;
    const lines = getLinesForWo(woId);
    const bk = P4.util.getBooking(wo.booking_id);
    const sup = P4.util.getSuppliers().find(s => s && s.id === wo.supplier_id);
    const curr = wo.currency_code || 'YER';
    const stInfo = WO_STATES[wo.state] || { label: wo.state };
    const orderedTotal = round2(lines.reduce((s, l) => s + Number(l.line_total || (Number(l.quantity_ordered || 0) * Number(l.agreed_unit_cost || 0))), 0));
    const submittedTotal = round2(lines.reduce((s, l) => s + Number(l.submitted_total || (Number(l.submitted_quantity || 0) * Number(l.agreed_unit_cost || 0))), 0));
    const acceptedTotal = round2(lines.reduce((s, l) => s + Number(l.accepted_total || (Number(l.accepted_quantity || 0) * Number(l.agreed_unit_cost || 0))), 0));
    const advLimit = Number(wo.advance_limit || 0);

    const html = `
      <div class="m4d-print-doc">
        <div class="m4d-print-head">
          <div>
            <div style="font-size:20px;font-weight:800;color:#1e3a8a">أمر عمل مورد (SUPPLIER ORDER)</div>
            <div style="font-size:12px;color:#475569;margin-top:3px">نظام مراسم لإدارة القاعات والمناسبات — ${esc(P4.util.getBranchName(wo.unit_id))}</div>
          </div>
          <div style="text-align:left;font-size:12px">
            <div><strong>رقم الأمر:</strong> <span dir="ltr">${esc(wo.id)}</span></div>
            <div><strong>الحالة:</strong> ${esc(stInfo.label)}</div>
            <div><strong>تاريخ الطباعة:</strong> ${esc(formatDateShort(P4.util.nowIso()))}</div>
          </div>
        </div>

        <div class="m4d-print-meta">
          <div>
            <div style="font-weight:800;margin-bottom:4px;color:#1e3a8a">بيانات المورد</div>
            <div><strong>الاسم:</strong> ${esc(sup ? (sup.supplier_name || sup.name) : P4.util.getSupplierName(wo.supplier_id))}</div>
            <div><strong>جهة الاتصال:</strong> ${esc(sup ? (sup.contact_person || '—') : '—')}</div>
            <div><strong>الهاتف:</strong> <span dir="ltr">${esc(sup ? (sup.phone_e164 || '—') : '—')}</span></div>
          </div>
          <div>
            <div style="font-weight:800;margin-bottom:4px;color:#1e3a8a">بيانات المناسبة والحجز</div>
            <div><strong>رقم الحجز:</strong> <span dir="ltr">${esc(wo.booking_no || (bk && bk.booking_no) || '—')}</span></div>
            <div><strong>عنوان المناسبة:</strong> ${esc((bk && bk.event_title) || '—')}</div>
            <div><strong>موعد الاستحقاق (SLA):</strong> ${esc(formatDateShort(wo.due_at))}</div>
          </div>
        </div>

        <div style="margin-bottom:10px;font-size:13px">
          <strong>عنوان الأمر:</strong> ${esc(wo.title || '—')} &nbsp;|&nbsp;
          <strong>العملة المقفلة:</strong> <span dir="ltr">${esc(curr)}</span>
        </div>

        <table class="m4d-print-tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>النوع</th>
              <th>وصف البند</th>
              <th>المطلوب</th>
              <th>المسلّم</th>
              <th>المقبول</th>
              <th>سعر الوحدة (${esc(curr)})</th>
              <th>الإجمالي (${esc(curr)})</th>
            </tr>
          </thead>
          <tbody>
            ${lines.length ? lines.map((l, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${l.line_kind === 'MATERIAL' ? 'مواد' : 'خدمة'}</td>
                <td>${esc(l.description || '—')}</td>
                <td dir="ltr">${esc(l.quantity_ordered || 0)}</td>
                <td dir="ltr">${esc(l.submitted_quantity || 0)}</td>
                <td dir="ltr">${esc(l.accepted_quantity || 0)}</td>
                <td dir="ltr">${esc(formatMoney(l.agreed_unit_cost || 0, curr))}</td>
                <td dir="ltr">${esc(formatMoney(round2(Number(l.quantity_ordered || 0) * Number(l.agreed_unit_cost || 0)), curr))}</td>
              </tr>
            `).join('') : '<tr><td colspan="8" style="text-align:center">لا توجد بنود مسجلة</td></tr>'}
          </tbody>
        </table>

        <div class="m4d-print-meta">
          <div>
            <div style="font-weight:800;margin-bottom:4px;color:#1e3a8a">ملخص المبالغ (عملة مقفلة: ${esc(curr)})</div>
            <div><strong>إجمالي القيمة المتفق عليها:</strong> <span dir="ltr">${esc(formatMoney(orderedTotal, curr))}</span></div>
            <div><strong>قيمة المسلّم:</strong> <span dir="ltr">${esc(formatMoney(submittedTotal, curr))}</span></div>
            <div><strong>قيمة المقبول نهائياً:</strong> <span dir="ltr">${esc(formatMoney(acceptedTotal, curr))}</span></div>
          </div>
          <div>
            <div style="font-weight:800;margin-bottom:4px;color:#1e3a8a">شروط الدفعة المقدمة والتسليم</div>
            <div><strong>حد الدفعة المقدمة:</strong> <span dir="ltr">${esc(formatMoney(advLimit, curr))}</span></div>
            <div><strong>شرط الصرف:</strong> ${esc(wo.advance_condition || (advLimit > 0 ? 'مطلوب تحديد الشرط' : 'لا توجد دفعة مقدمة'))}</div>
            <div><strong>إثبات التسليم:</strong> ${esc(wo.delivery_proof || 'لم يُسجل بعد')}</div>
          </div>
        </div>

        <div class="m4d-print-sigs">
          <div>
            <div><strong>إعداد إدارة العمليات</strong></div>
            <div class="m4d-print-sig-box">${esc(P4.util.getUserName(wo.created_by))}</div>
          </div>
          <div>
            <div><strong>اعتماد المراجع المستقل</strong></div>
            <div class="m4d-print-sig-box">الاسم / التوقيع / التاريخ</div>
          </div>
          <div>
            <div><strong>استلام وإقرار المورد</strong></div>
            <div class="m4d-print-sig-box">${esc(sup ? (sup.supplier_name || sup.name) : 'ختم وتوقيع المورد')}</div>
          </div>
        </div>
      </div>
    `;
    P4.ui.printHtml(`أمر عمل ${wo.id}`, html);
  }

  /* =========================================================================
   * 5. CREATE / EDIT SUPPLIER WORK ORDER MODAL
   * ========================================================================= */
  function openWorkOrderFormModal(existingWo) {
    const isEdit = !!existingWo;
    if (!isEdit && !P4.util.isSuppliersEnabled()) {
      P4.ui.modal({
        title: 'وحدة الموردين معطلة',
        size: 'sm',
        bodyHtml: '<div class="m4a-banner is-danger"><span>تم إيقاف <strong>modules.suppliers</strong> في إعدادات النظام. لا يمكن إنشاء أوامر عمل موردين جديدة حالياً، ويمكنك استعراض الأوامر السابقة للقراءة فقط.</span></div>',
        actions: [{ label: 'إغلاق', primary: true }]
      });
      return;
    }

    const existingLines = isEdit ? getLinesForWo(existingWo.id) : [];
    const formState = {
      supplier_id: isEdit ? (existingWo.supplier_id || '') : '',
      booking_id: isEdit ? (existingWo.booking_id || '') : '',
      currency_code: isEdit ? (existingWo.currency_code || 'YER') : 'YER',
      currencyLocked: isEdit && existingWo.state !== 'DRAFT',
      lines: existingLines.length
        ? existingLines.map(l => ({
            id: l.id,
            line_kind: l.line_kind === 'MATERIAL' ? 'MATERIAL' : 'SERVICE',
            description: l.description || '',
            quantity_ordered: Number(l.quantity_ordered != null ? l.quantity_ordered : 1),
            agreed_unit_cost: Number(l.agreed_unit_cost != null ? l.agreed_unit_cost : 0),
            submitted_quantity: Number(l.submitted_quantity || 0),
            accepted_quantity: Number(l.accepted_quantity || 0)
          }))
        : [{ id: P4.util.uid('WOL'), line_kind: 'SERVICE', description: '', quantity_ordered: 1, agreed_unit_cost: 0, submitted_quantity: 0, accepted_quantity: 0 }]
    };

    const suppliers = getBranchScopedSuppliers(formState.supplier_id);
    const bookings = getBranchScopedBookings(formState.booking_id);
    const supOpts = [{ value: '', label: 'اختر مورداً نشطاً...' }].concat(
      suppliers.map(s => ({ value: s.id, label: `${s.supplier_name || s.name} (${s.currency_code || 'YER'})` }))
    );
    const bkOpts = [{ value: '', label: 'اختر الحجز المرتبط...' }].concat(
      bookings.map(b => ({ value: b.id, label: `${b.booking_no} — ${b.event_title}` }))
    );
    const currOpts = CURRENCIES.map(c => ({ value: c, label: c === 'YER' ? 'YER — ريال يمني' : (c === 'SAR' ? 'SAR — ريال سعودي' : 'USD — دولار أمريكي') }));

    const bodyHtml = `
      <div class="m4a-form-grid">
        <div class="m4a-field is-full">
          <label>عنوان أمر العمل *</label>
          <input type="text" class="m4a-input" data-m4d-f="title" placeholder="مثال: تجهيز بوفيه الضيافة لحفل الزفاف" value="${esc(isEdit ? (existingWo.title || '') : '')}">
        </div>
        <div class="m4a-field">
          <label>المورد النشط (حسب الفرع) *</label>
          ${P4.ui.dropdownHtml('m4d-f-supplier', supOpts, formState.supplier_id, 'اختر مورداً...')}
        </div>
        <div class="m4a-field">
          <label>الحجز المرتبط *</label>
          ${P4.ui.dropdownHtml('m4d-f-booking', bkOpts, formState.booking_id, 'اختر حجزاً...')}
        </div>
        <div class="m4a-field">
          <label>العملة المقفلة (عملة واحدة للأمر) *</label>
          ${formState.currencyLocked
            ? `<div class="m4a-input" style="background:#f1f5f9;font-weight:800;display:flex;align-items:center;justify-content:space-between"><span dir="ltr">${esc(formState.currency_code)}</span><span style="font-size:11px;color:#64748b">مقفلة بعد الإصدار</span></div>`
            : P4.ui.dropdownHtml('m4d-f-currency', currOpts, formState.currency_code, 'YER')
          }
          <div class="m4d-lock-note">جميع بنود أمر العمل وحد المقدّم تُحتسب بعملة واحدة فقط دون خلط.</div>
        </div>
        <div class="m4a-field">
          <label>موعد الاستحقاق (SLA)</label>
          <input type="datetime-local" class="m4a-input" data-m4d-f="due_at" value="${esc(toDatetimeLocalValue(isEdit ? existingWo.due_at : P4.util.addDaysIso(2, 16, 0)))}">
        </div>
        <div class="m4a-field">
          <label>حد الدفعة المقدمة (<span data-m4d-curr-lbl>${esc(formState.currency_code)}</span>)</label>
          <input type="number" min="0" step="any" class="m4a-input" data-m4d-f="advance_limit" value="${esc(isEdit ? Number(existingWo.advance_limit || 0) : 0)}" style="direction:ltr">
        </div>
        <div class="m4a-field">
          <label>شرط صرف الدفعة المقدمة <span data-m4d-adv-req style="color:#b91c1c;display:${isEdit && Number(existingWo.advance_limit || 0) > 0 ? 'inline' : 'none'}">* (إلزامي عند وجود مقدّم)</span></label>
          <input type="text" class="m4a-input" data-m4d-f="advance_condition" placeholder="مثال: عند تأكيد القائمة قبل الحفل بـ 48 ساعة" value="${esc(isEdit ? (existingWo.advance_condition || '') : '')}">
        </div>
      </div>

      <div style="margin-top:14px">
        <div class="m4d-meter-box">
          <div class="m4d-meter-head">
            <span>بنود أمر العمل (1 إلى ${MAX_LINES} بنداً)</span>
            <span data-m4d-lines-count dir="ltr">${formState.lines.length} / ${MAX_LINES}</span>
          </div>
          <div class="m4a-progress"><div class="m4a-progress-fill" data-m4d-lines-bar style="width:${Math.min(100, Math.round((formState.lines.length / MAX_LINES) * 100))}%"></div></div>
        </div>

        <div class="m4d-lines-head">
          <span>نوع البند</span>
          <span>وصف البند *</span>
          <span>الكمية</span>
          <span>سعر الوحدة</span>
          <span style="text-align:left">الإجمالي</span>
          <span></span>
        </div>
        <div class="m4d-lines-wrap" data-m4d-lines-box></div>

        <div style="margin-top:8px;display:flex;justify-content:flex-start">
          <button type="button" class="m4a-btn is-sm" data-m4d-add-line>+ إضافة بند عمل</button>
        </div>

        <div class="m4d-totals-bar">
          <div>
            <strong>الإجمالي المتفق عليه:</strong>
            <span class="m4a-ltr" style="font-weight:800;font-size:15px;margin-right:6px" data-m4d-grand-total>0</span>
          </div>
          <div style="font-size:12px" data-m4d-adv-preview></div>
        </div>
      </div>
    `;

    const dlg = P4.ui.modal({
      title: isEdit ? `تعديل أمر عمل مورد — ${existingWo.id}` : 'إنشاء أمر عمل مورد جديد (SUPPLIER_ORDER)',
      size: 'lg',
      bodyHtml,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: isEdit ? 'حفظ وإعادة احتساب' : 'إنشاء وحفظ (مسودة)',
          primary: true,
          onClick: ({ root, setError, close }) => {
            setError('');
            const title = (root.querySelector('[data-m4d-f="title"]').value || '').trim();
            const dueRaw = root.querySelector('[data-m4d-f="due_at"]').value;
            const advLimit = Number(root.querySelector('[data-m4d-f="advance_limit"]').value || 0);
            const advCond = (root.querySelector('[data-m4d-f="advance_condition"]').value || '').trim();

            if (!title) return setError('أدخل عنوان أمر العمل.');
            if (!formState.supplier_id) return setError('يجب اختيار مورد نشط لأمر عمل المورد.');
            if (!formState.booking_id) return setError('يجب ربط أمر العمل بحجز محدد.');
            if (formState.lines.length < 1 || formState.lines.length > MAX_LINES) {
              return setError(`أدخل من بند واحد إلى ${MAX_LINES} بند عمل.`);
            }
            for (let i = 0; i < formState.lines.length; i++) {
              const ln = formState.lines[i];
              if (!String(ln.description || '').trim()) {
                return setError(`أدخل وصف البند رقم ${i + 1}.`);
              }
            }

            const bk = P4.util.getBooking(formState.booking_id);
            const sup = P4.util.getSuppliers().find(s => s && s.id === formState.supplier_id);
            const woId = isEdit ? existingWo.id : ('WO-SUP-' + Date.now().toString(36).toUpperCase().slice(-5));
            const curr = formState.currency_code || 'YER';
            const dueIso = dueRaw ? new Date(dueRaw).toISOString() : P4.util.addDaysIso(2, 16, 0);

            // Snapshot for safe rollback if workRecalculate returns 422
            const prevWos = API.db.get('work_orders').slice();
            const prevLines = API.db.get('work_order_lines').slice();

            const nextWo = Object.assign(
              isEdit ? Object.assign({}, existingWo) : {
                id: woId,
                work_kind: 'SUPPLIER_ORDER',
                state: 'DRAFT',
                created_by: P4.util.currentActor().userId,
                created_at: P4.util.nowIso(),
                submitted_amount: 0,
                accepted_amount: 0,
                row_version: 1
              },
              {
                work_kind: 'SUPPLIER_ORDER',
                unit_id: (bk && bk.unit_id) || (sup && sup.managing_unit_id) || (getActiveBranchId() !== 'ALL' ? getActiveBranchId() : 'BR-SAN'),
                booking_id: formState.booking_id,
                booking_no: (bk && bk.booking_no) || (isEdit ? existingWo.booking_no : ''),
                supplier_id: formState.supplier_id,
                title,
                currency_code: curr,
                advance_limit: advLimit,
                advance_condition: advCond,
                due_at: dueIso
              }
            );

            const wos = prevWos.slice();
            if (isEdit) {
              const idx = wos.findIndex(w => w && w.id === woId);
              if (idx !== -1) wos[idx] = nextWo;
              else wos.unshift(nextWo);
            } else {
              wos.unshift(nextWo);
            }

            const newLineRecords = formState.lines.map(ln => ({
              id: ln.id || P4.util.uid('WOL'),
              work_order_id: woId,
              line_kind: ln.line_kind === 'MATERIAL' ? 'MATERIAL' : 'SERVICE',
              description: String(ln.description || '').trim(),
              quantity_ordered: Number(ln.quantity_ordered),
              submitted_quantity: Number(ln.submitted_quantity || 0),
              accepted_quantity: Number(ln.accepted_quantity || 0),
              agreed_unit_cost: Number(ln.agreed_unit_cost),
              line_total: round2(Number(ln.quantity_ordered) * Number(ln.agreed_unit_cost)),
              currency_code: curr,
              is_required: true,
              state: isEdit ? (existingLines.find(x => x.id === ln.id)?.state || 'OPEN') : 'OPEN'
            }));

            const otherLines = prevLines.filter(l => l && l.work_order_id !== woId);
            API.db.set('work_orders', wos);
            API.db.set('work_order_lines', otherLines.concat(newLineRecords));

            // Validate through Build 46 engine
            const res = P4.ops.workRecalculate(woId, { persist: true, autoTransition: false });
            if (!res.ok) {
              API.db.set('work_orders', prevWos);
              API.db.set('work_order_lines', prevLines);
              return setError(`خطأ ${res.code}: ${res.error}`);
            }

            P4.logAudit(isEdit ? 'WO_UPDATED' : 'WO_CREATED', woId, `${isEdit ? 'تعديل' : 'إنشاء'} أمر عمل مورد ${woId} (${formatMoney(res.totals.ordered_total, curr)})`);
            close();
            rerender();
          }
        }
      ]
    });

    const root = dlg.root;
    const linesBox = root.querySelector('[data-m4d-lines-box]');
    const countEl = root.querySelector('[data-m4d-lines-count]');
    const barEl = root.querySelector('[data-m4d-lines-bar]');
    const totalEl = root.querySelector('[data-m4d-grand-total]');
    const advInput = root.querySelector('[data-m4d-f="advance_limit"]');
    const advReqEl = root.querySelector('[data-m4d-adv-req]');
    const advPrevEl = root.querySelector('[data-m4d-adv-preview]');
    const currLbl = root.querySelector('[data-m4d-curr-lbl]');
    const addBtn = root.querySelector('[data-m4d-add-line]');

    function updateTotalsUI() {
      const curr = formState.currency_code || 'YER';
      if (currLbl) currLbl.textContent = curr;
      const sum = round2(formState.lines.reduce((acc, ln) => acc + ((Number(ln.quantity_ordered) || 0) * (Number(ln.agreed_unit_cost) || 0)), 0));
      if (totalEl) totalEl.textContent = formatMoney(sum, curr);
      const adv = Number(advInput.value || 0);
      if (advReqEl) advReqEl.style.display = adv > 0 ? 'inline' : 'none';
      if (advPrevEl) {
        if (adv > 0 && sum > 0 && adv > sum) {
          advPrevEl.innerHTML = `<span style="color:#b91c1c;font-weight:700">⚠ حد المقدّم (${esc(formatMoney(adv, curr))}) يتجاوز الإجمالي</span>`;
        } else if (adv > 0) {
          advPrevEl.innerHTML = `المقدّم: <strong>${esc(formatMoney(adv, curr))}</strong>`;
        } else {
          advPrevEl.textContent = 'بدون دفعة مقدمة';
        }
      }
      if (countEl) countEl.textContent = `${formState.lines.length} / ${MAX_LINES}`;
      if (barEl) {
        const pct = Math.min(100, Math.round((formState.lines.length / MAX_LINES) * 100));
        barEl.style.width = pct + '%';
        barEl.className = 'm4a-progress-fill' + (formState.lines.length >= MAX_LINES ? ' is-danger' : (formState.lines.length >= 90 ? ' is-warn' : ''));
      }
      if (addBtn) addBtn.disabled = formState.lines.length >= MAX_LINES;
    }

    function renderLinesEditor() {
      const curr = formState.currency_code || 'YER';
      const kindOpts = [
        { value: 'SERVICE', label: 'خدمة' },
        { value: 'MATERIAL', label: 'مواد' }
      ];
      linesBox.innerHTML = formState.lines.map((ln, idx) => {
        const sub = round2((Number(ln.quantity_ordered) || 0) * (Number(ln.agreed_unit_cost) || 0));
        return `
          <div class="m4d-line-row" data-m4d-line-idx="${idx}">
            <div>${P4.ui.dropdownHtml('m4d-lk-' + idx, kindOpts, ln.line_kind, 'خدمة')}</div>
            <input type="text" class="m4a-input m4d-input-sm" data-m4d-ln="description" placeholder="وصف الخدمة أو المادة" value="${esc(ln.description)}">
            <input type="number" min="0" step="any" class="m4a-input m4d-input-sm" data-m4d-ln="quantity_ordered" style="direction:ltr" value="${esc(ln.quantity_ordered)}">
            <input type="number" min="0" step="any" class="m4a-input m4d-input-sm" data-m4d-ln="agreed_unit_cost" style="direction:ltr" value="${esc(ln.agreed_unit_cost)}">
            <div class="m4d-line-sub" data-m4d-ln-sub>${esc(formatMoney(sub, curr))}</div>
            <button type="button" class="m4a-btn is-sm is-ghost" data-m4d-del-line="${idx}" title="حذف البند" ${formState.lines.length <= 1 ? 'disabled' : ''}>✕</button>
          </div>
        `;
      }).join('');

      const ddHandlers = {};
      formState.lines.forEach((ln, idx) => {
        ddHandlers['m4d-lk-' + idx] = val => { ln.line_kind = val === 'MATERIAL' ? 'MATERIAL' : 'SERVICE'; };
      });
      P4.ui.bindDropdowns(linesBox, ddHandlers);

      linesBox.querySelectorAll('.m4d-line-row').forEach(row => {
        const idx = Number(row.getAttribute('data-m4d-line-idx'));
        const ln = formState.lines[idx];
        const descIn = row.querySelector('[data-m4d-ln="description"]');
        const qtyIn = row.querySelector('[data-m4d-ln="quantity_ordered"]');
        const costIn = row.querySelector('[data-m4d-ln="agreed_unit_cost"]');
        const subEl = row.querySelector('[data-m4d-ln-sub]');
        const sync = () => {
          ln.description = descIn.value;
          ln.quantity_ordered = qtyIn.value === '' ? 0 : Number(qtyIn.value);
          ln.agreed_unit_cost = costIn.value === '' ? 0 : Number(costIn.value);
          const sub = round2((Number(ln.quantity_ordered) || 0) * (Number(ln.agreed_unit_cost) || 0));
          subEl.textContent = formatMoney(sub, formState.currency_code || 'YER');
          updateTotalsUI();
        };
        descIn.addEventListener('input', () => { ln.description = descIn.value; });
        qtyIn.addEventListener('input', sync);
        costIn.addEventListener('input', sync);
      });

      linesBox.querySelectorAll('[data-m4d-del-line]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (formState.lines.length <= 1) return;
          const idx = Number(btn.getAttribute('data-m4d-del-line'));
          formState.lines.splice(idx, 1);
          renderLinesEditor();
          updateTotalsUI();
        });
      });
    }

    P4.ui.bindDropdowns(root, {
      'm4d-f-supplier': val => {
        formState.supplier_id = val;
        if (!isEdit && !formState.currencyLocked && val) {
          const sup = suppliers.find(s => s && s.id === val);
          if (sup && sup.currency_code && CURRENCIES.includes(sup.currency_code)) {
            formState.currency_code = sup.currency_code;
            const currDd = root.querySelector('[data-m4a-dd="m4d-f-currency"], [data-m3a-dd="m4d-f-currency"]');
            if (currDd) {
              const lbl = currDd.querySelector('.m4a-dd-label, .m3a-dd-label');
              const opt = currOpts.find(o => o.value === sup.currency_code);
              if (lbl && opt) lbl.textContent = opt.label;
              currDd.setAttribute('data-m4a-current', sup.currency_code);
            }
            renderLinesEditor();
            updateTotalsUI();
          }
        }
      },
      'm4d-f-booking': val => { formState.booking_id = val; },
      'm4d-f-currency': val => {
        formState.currency_code = val || 'YER';
        renderLinesEditor();
        updateTotalsUI();
      }
    });

    advInput.addEventListener('input', updateTotalsUI);
    addBtn.addEventListener('click', () => {
      if (formState.lines.length >= MAX_LINES) return;
      formState.lines.push({
        id: P4.util.uid('WOL'),
        line_kind: 'SERVICE',
        description: '',
        quantity_ordered: 1,
        agreed_unit_cost: 0,
        submitted_quantity: 0,
        accepted_quantity: 0
      });
      renderLinesEditor();
      updateTotalsUI();
    });

    renderLinesEditor();
    updateTotalsUI();
  }

  /* =========================================================================
   * 6. SUBMIT DELIVERY PROOF MODAL (Auto-creates DELIVERY_ACCEPT approval)
   * ========================================================================= */
  function openSubmitDeliveryModal(wo) {
    const lines = getLinesForWo(wo.id);
    if (!lines.length) {
      P4.ui.modal({
        title: 'لا توجد بنود للتسليم',
        size: 'sm',
        bodyHtml: '<div class="m4a-banner is-danger"><span>أضف بنداً واحداً على الأقل قبل تسجيل إثبات التسليم.</span></div>',
        actions: [{ label: 'إغلاق', primary: true }]
      });
      return;
    }
    const curr = wo.currency_code || 'YER';
    const bodyHtml = `
      <div class="m4a-banner" style="margin-bottom:12px">
        <span>عند تسجيل إثبات التسليم، تتحول حالة الأمر إلى <strong>بانتظار الاستلام (SUBMITTED)</strong> ويُنشأ تلقائياً طلب اعتماد <strong>DELIVERY_ACCEPT</strong> بنظام الرقابة المزدوجة.</span>
      </div>
      <div class="m4a-form-grid" style="margin-bottom:12px">
        <div class="m4a-field is-full">
          <label>مرجع إثبات التسليم (delivery_proof) *</label>
          <input type="text" class="m4a-input" data-m4d-dp="proof" placeholder="مثال: محضر استلام ميداني موقع #DP-2026-09" value="${esc(wo.delivery_proof || '')}">
        </div>
        <div class="m4a-field is-full">
          <label>ملاحظة للمراجع المستقل</label>
          <textarea class="m4a-textarea" data-m4d-dp="note" placeholder="تفاصيل التوريد أو أي نواقص إن وجدت..."></textarea>
        </div>
      </div>
      <div class="m4a-table-wrap">
        <table class="m4a-table">
          <thead>
            <tr>
              <th>البند</th>
              <th>الكمية المطلوبة</th>
              <th>المقبولة سابقاً</th>
              <th>الكمية المسلّمة الآن (≤ المطلوبة)</th>
            </tr>
          </thead>
          <tbody>
            ${lines.map(l => `
              <tr>
                <td><strong>${esc(l.description || '—')}</strong></td>
                <td class="m4a-ltr">${esc(l.quantity_ordered || 0)}</td>
                <td class="m4a-ltr">${esc(l.accepted_quantity || 0)}</td>
                <td>
                  <input type="number" min="0" step="any" class="m4a-input m4d-input-sm" data-m4d-sub-qty="${esc(l.id)}" style="direction:ltr;max-width:120px" value="${esc(l.submitted_quantity > 0 ? l.submitted_quantity : l.quantity_ordered)}">
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    P4.ui.modal({
      title: `تسجيل إثبات التسليم — ${wo.id}`,
      size: 'lg',
      bodyHtml,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: 'تأكيد التسليم وإرسال للمراجعة',
          primary: true,
          onClick: ({ root, setError, close }) => {
            setError('');
            const proof = (root.querySelector('[data-m4d-dp="proof"]').value || '').trim();
            const note = (root.querySelector('[data-m4d-dp="note"]').value || '').trim();
            if (!proof) return setError('أدخل مرجع إثبات التسليم (delivery_proof).');

            const prevWos = API.db.get('work_orders').slice();
            const prevLines = API.db.get('work_order_lines').slice();

            const nextLines = prevLines.slice();
            let totalSubQty = 0;
            let totalSubAmt = 0;
            for (let i = 0; i < lines.length; i++) {
              const l = lines[i];
              const input = root.querySelector(`[data-m4d-sub-qty="${l.id}"]`);
              const qSub = Number(input ? input.value : 0);
              const qOrd = Number(l.quantity_ordered || 0);
              if (qSub < 0 || qSub > qOrd) {
                return setError(`الكمية المسلّمة للبند "${l.description}" يجب أن تكون بين 0 و ${qOrd}.`);
              }
              const idx = nextLines.findIndex(x => x && x.id === l.id);
              if (idx !== -1) {
                nextLines[idx] = Object.assign({}, nextLines[idx], { submitted_quantity: qSub });
              }
              totalSubQty = round2(totalSubQty + qSub);
              totalSubAmt = round2(totalSubAmt + (qSub * Number(l.agreed_unit_cost || 0)));
            }
            if (totalSubQty <= 0) {
              return setError('يجب إدخال كمية مسلّمة أكبر من صفر لبند واحد على الأقل.');
            }

            const nextWos = prevWos.slice();
            const wIdx = nextWos.findIndex(w => w && w.id === wo.id);
            nextWos[wIdx] = Object.assign({}, nextWos[wIdx], {
              delivery_proof: proof,
              state: 'SUBMITTED',
              delivered_at: P4.util.nowIso()
            });

            API.db.set('work_order_lines', nextLines);
            API.db.set('work_orders', nextWos);

            const recalc = P4.ops.workRecalculate(wo.id, { persist: true, autoTransition: false });
            if (!recalc.ok) {
              API.db.set('work_orders', prevWos);
              API.db.set('work_order_lines', prevLines);
              return setError(`خطأ ${recalc.code}: ${recalc.error}`);
            }

            const apprRes = P4.ops.requestApproval(
              'DELIVERY_ACCEPT',
              { entity_type: 'WORK_ORDER', entity_id: wo.id, entity_ref: wo.id, booking_id: wo.booking_id, unit_id: wo.unit_id },
              {
                title: `قبول تسليم أمر العمل ${wo.id} (${P4.util.getSupplierName(wo.supplier_id)})`,
                amount: totalSubAmt,
                currency_code: curr,
                note: note || `إثبات التسليم: ${proof}`,
                delivery_proof: proof,
                submitted_qty: totalSubQty
              }
            );
            if (!apprRes.ok) {
              API.db.set('work_orders', prevWos);
              API.db.set('work_order_lines', prevLines);
              return setError(`خطأ ${apprRes.code}: ${apprRes.error}`);
            }

            P4.logAudit('WO_SUBMITTED', wo.id, `تسجيل إثبات تسليم ${wo.id} وإنشاء طلب اعتماد ${apprRes.approval.id}`);
            P4.syncTopbarBell();
            close();
            rerender();
          }
        }
      ]
    });
  }

  /* =========================================================================
   * 7. FOUR-EYES DELIVERY ACCEPTANCE REVIEW MODAL
   * ========================================================================= */
  function openDeliveryReviewModal(wo) {
    let appr = getPendingDeliveryApproval(wo.id);
    if (!appr) {
      // If no pending approval exists yet (legacy seeded WO), offer to create one explicitly
      P4.ui.modal({
        title: `مراجعة قبول التسليم — ${wo.id}`,
        size: 'sm',
        bodyHtml: '<div class="m4a-banner"><span>لا يوجد طلب اعتماد <strong>DELIVERY_ACCEPT</strong> معلّق لهذا الأمر حالياً. سجّل إثبات التسليم أولاً لإنشاء طلب اعتماد للرقابة المزدوجة.</span></div>',
        actions: [
          { label: 'إغلاق', onClick: ({ close }) => close() },
          {
            label: 'تسجيل إثبات التسليم',
            primary: true,
            onClick: ({ close }) => { close(); openSubmitDeliveryModal(wo); }
          }
        ]
      });
      return;
    }

    const actor = P4.util.currentActor();
    const lines = getLinesForWo(wo.id);
    const curr = wo.currency_code || 'YER';
    const isSameMaker = (appr.maker_user_id && appr.maker_user_id === actor.userId) ||
      (appr.maker_role && appr.maker_role === actor.roleId && actor.roleId !== 'OWNER');
    let selectedDecision = 'APPROVED';

    const bodyHtml = `
      <div class="m4d-four-eyes-box${isSameMaker ? ' m4d-fe-warn' : ''}">
        <div><strong>الرقابة المزدوجة (Four-Eyes):</strong></div>
        <div>مُعد الطلب (Maker): <strong>${esc(appr.maker_name || appr.maker_user_id)}</strong> (${esc(appr.maker_role || '—')})</div>
        <div>المراجع الحالي (Reviewer): <strong>${esc(actor.userName)}</strong> (${esc(actor.roleId)})</div>
        <div>رقم طلب الاعتماد: <span class="m4a-ltr" style="font-weight:800">${esc(appr.id)}</span> &nbsp;|&nbsp; إثبات التسليم: <strong>${esc((appr.payload && appr.payload.delivery_proof) || wo.delivery_proof || '—')}</strong></div>
        ${isSameMaker ? '<div style="margin-top:4px;font-weight:700">⚠ تنبيه: لا يمكن لنفس المُعد اعتماد طلبه (403). بدّل الدور إلى مراجع مستقل أو مالك لاتخاذ القرار.</div>' : ''}
      </div>

      <div style="font-size:12px;font-weight:700;margin-bottom:6px">اختر قرار مراجعة التسليم:</div>
      <div class="m4d-dec-group">
        <button type="button" class="m4d-dec-btn m4d-active-approved" data-m4d-dec="APPROVED">✓ قبول كلي (APPROVED)</button>
        <button type="button" class="m4d-dec-btn" data-m4d-dec="PARTIAL">◐ قبول جزئي (PARTIAL)</button>
        <button type="button" class="m4d-dec-btn" data-m4d-dec="RETURNED">↩ إعادة للتصحيح (RETURNED)</button>
      </div>

      <div class="m4a-table-wrap" style="margin-bottom:12px">
        <table class="m4a-table">
          <thead>
            <tr>
              <th>البند</th>
              <th>المطلوب</th>
              <th>المسلّم</th>
              <th>الكمية المقبولة (${esc(curr)})</th>
            </tr>
          </thead>
          <tbody>
            ${lines.map(l => `
              <tr>
                <td><strong>${esc(l.description || '—')}</strong></td>
                <td class="m4a-ltr">${esc(l.quantity_ordered || 0)}</td>
                <td class="m4a-ltr">${esc(l.submitted_quantity || 0)}</td>
                <td>
                  <input type="number" min="0" step="any" class="m4a-input m4d-input-sm" data-m4d-acc-qty="${esc(l.id)}" style="direction:ltr;max-width:120px" value="${esc(l.submitted_quantity || 0)}">
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div class="m4a-field">
        <label>ملاحظة المراجع <span data-m4d-note-req style="color:#b91c1c;display:none">* (إلزامي عند الإعادة)</span></label>
        <textarea class="m4a-textarea" data-m4d-rev-note placeholder="اكتب ملاحظة القبول أو سبب الإعادة للمورد..."></textarea>
      </div>
    `;

    const dlg = P4.ui.modal({
      title: `مراجعة قبول التسليم — ${wo.id}`,
      size: 'lg',
      bodyHtml,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: 'تنفيذ القرار',
          primary: true,
          onClick: ({ root, setError, close }) => {
            setError('');
            const note = (root.querySelector('[data-m4d-rev-note]').value || '').trim();
            const acceptedByLine = {};
            if (selectedDecision === 'APPROVED' || selectedDecision === 'PARTIAL') {
              lines.forEach(l => {
                const inp = root.querySelector(`[data-m4d-acc-qty="${l.id}"]`);
                acceptedByLine[l.id] = Number(inp ? inp.value : 0);
              });
            }
            const res = P4.ops.decideApproval(appr.id, selectedDecision, {
              note,
              acceptedByLine,
              expectedRowVersion: appr.row_version
            });
            if (!res.ok) {
              return setError(`خطأ ${res.code}: ${res.error}`);
            }

            if (selectedDecision === 'RETURNED') {
              persistWoState(wo.id, 'RETURNED', { return_reason: note }, 'WO_RETURNED', `إعادة أمر العمل ${wo.id} للتصحيح: ${note}`);
            }
            P4.syncTopbarBell();
            close();
            rerender();
          }
        }
      ]
    });

    const root = dlg.root;
    const decBtns = root.querySelectorAll('[data-m4d-dec]');
    const noteReq = root.querySelector('[data-m4d-note-req]');
    decBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        selectedDecision = btn.getAttribute('data-m4d-dec');
        decBtns.forEach(b => {
          b.classList.remove('m4d-active-approved', 'm4d-active-partial', 'm4d-active-returned');
        });
        if (selectedDecision === 'APPROVED') btn.classList.add('m4d-active-approved');
        else if (selectedDecision === 'PARTIAL') btn.classList.add('m4d-active-partial');
        else btn.classList.add('m4d-active-returned');
        if (noteReq) noteReq.style.display = selectedDecision === 'RETURNED' ? 'inline' : 'none';
      });
    });
  }

  /* =========================================================================
   * 8. WORK ORDER DETAILS MODAL
   * ========================================================================= */
  function openWorkOrderDetailModal(woId) {
    const wo = API.db.get('work_orders').find(w => w && w.id === woId);
    if (!wo) return;
    const lines = getLinesForWo(woId);
    const curr = wo.currency_code || 'YER';
    const bk = P4.util.getBooking(wo.booking_id);
    const supName = P4.util.getSupplierName(wo.supplier_id);
    const sla = P4.yemen.getSlaStatus(wo.due_at);
    const pendingAppr = getPendingDeliveryApproval(woId);
    const allApprs = getAllDeliveryApprovals(woId);
    const supEnabled = P4.util.isSuppliersEnabled();

    const orderedTotal = round2(lines.reduce((s, l) => s + Number(l.line_total || (Number(l.quantity_ordered || 0) * Number(l.agreed_unit_cost || 0))), 0));
    const submittedTotal = round2(lines.reduce((s, l) => s + Number(l.submitted_total || (Number(l.submitted_quantity || 0) * Number(l.agreed_unit_cost || 0))), 0));
    const acceptedTotal = round2(lines.reduce((s, l) => s + Number(l.accepted_total || (Number(l.accepted_quantity || 0) * Number(l.agreed_unit_cost || 0))), 0));

    const bodyHtml = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px">
        <div class="m4d-chip-row">
          ${stateBadge(wo.state)}
          <span class="${currTagClass(curr)}">${esc(curr)}</span>
          <span class="m4a-badge ${esc(sla.badgeCls)}">${esc(sla.label)}</span>
          ${pendingAppr ? `<span class="m4a-badge is-purple">طلب اعتماد معلّق: ${esc(pendingAppr.id)}</span>` : ''}
        </div>
        <button type="button" class="m4a-btn is-sm" data-m4d-d-print>طباعة أمر العمل A4</button>
      </div>

      <div class="m4d-detail-grid">
        <div class="m4d-detail-item"><div class="m4d-detail-lbl">المورد</div><div class="m4d-detail-val">${esc(supName)}</div></div>
        <div class="m4d-detail-item"><div class="m4d-detail-lbl">الحجز المرتبط</div><div class="m4d-detail-val">${esc(wo.booking_no || (bk && bk.booking_no) || '—')} — ${esc((bk && bk.event_title) || '—')}</div></div>
        <div class="m4d-detail-item"><div class="m4d-detail-lbl">القيمة المتفق عليها (${esc(curr)})</div><div class="m4d-detail-val m4a-ltr">${esc(formatMoney(orderedTotal, curr))}</div></div>
        <div class="m4d-detail-item"><div class="m4d-detail-lbl">المسلّم / المقبول (${esc(curr)})</div><div class="m4d-detail-val m4a-ltr">${esc(formatMoney(submittedTotal, curr))} / ${esc(formatMoney(acceptedTotal, curr))}</div></div>
        <div class="m4d-detail-item"><div class="m4d-detail-lbl">حد الدفعة المقدمة</div><div class="m4d-detail-val m4a-ltr">${esc(formatMoney(wo.advance_limit || 0, curr))}</div></div>
        <div class="m4d-detail-item"><div class="m4d-detail-lbl">شرط صرف المقدّم</div><div class="m4d-detail-val">${esc(wo.advance_condition || '—')}</div></div>
        <div class="m4d-detail-item"><div class="m4d-detail-lbl">إثبات التسليم</div><div class="m4d-detail-val">${esc(wo.delivery_proof || 'لم يُسجل بعد')}</div></div>
        <div class="m4d-detail-item"><div class="m4d-detail-lbl">الفرع / تاريخ الاستحقاق</div><div class="m4d-detail-val">${esc(P4.util.getBranchName(wo.unit_id))} | ${esc(formatDateShort(wo.due_at))}</div></div>
      </div>

      <div style="font-size:12.5px;font-weight:800;margin-bottom:6px">بنود أمر العمل (${lines.length}/${MAX_LINES})</div>
      <div class="m4a-table-wrap" style="margin-bottom:12px">
        <table class="m4a-table">
          <thead>
            <tr>
              <th>النوع</th>
              <th>الوصف</th>
              <th>المطلوب</th>
              <th>المسلّم</th>
              <th>المقبول</th>
              <th>سعر الوحدة</th>
              <th>الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            ${lines.length ? lines.map(l => `
              <tr>
                <td><span class="m4a-badge is-muted">${l.line_kind === 'MATERIAL' ? 'مواد' : 'خدمة'}</span></td>
                <td>${esc(l.description || '—')}</td>
                <td class="m4a-ltr">${esc(l.quantity_ordered || 0)}</td>
                <td class="m4a-ltr">${esc(l.submitted_quantity || 0)}</td>
                <td class="m4a-ltr">${esc(l.accepted_quantity || 0)}</td>
                <td class="m4a-ltr">${esc(formatMoney(l.agreed_unit_cost || 0, curr))}</td>
                <td class="m4a-ltr"><strong>${esc(formatMoney(round2(Number(l.quantity_ordered || 0) * Number(l.agreed_unit_cost || 0)), curr))}</strong></td>
              </tr>
            `).join('') : '<tr><td colspan="7" class="m4a-empty">لا توجد بنود مسجلة</td></tr>'}
          </tbody>
        </table>
      </div>

      ${allApprs.length ? `
        <div style="font-size:12.5px;font-weight:800;margin-bottom:6px">سجل طلبات قبول التسليم (DELIVERY_ACCEPT)</div>
        <div class="m4a-table-wrap">
          <table class="m4a-table">
            <thead>
              <tr><th>الرقم</th><th>المُعد</th><th>الحالة</th><th>القرار</th><th>ملاحظة</th></tr>
            </thead>
            <tbody>
              ${allApprs.map(a => `
                <tr>
                  <td class="m4a-ltr"><strong>${esc(a.id)}</strong></td>
                  <td>${esc(a.maker_name || a.maker_user_id)}</td>
                  <td><span class="m4a-badge ${a.state === 'APPROVED' ? 'is-ok' : (a.state === 'PENDING' ? 'is-purple' : 'is-danger')}">${esc(a.state)}</span></td>
                  <td>${esc(a.decision_detail || '—')}</td>
                  <td>${esc(a.decision_note || a.note || '—')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : ''}
    `;

    const actions = [{ label: 'إغلاق النافذة', onClick: ({ close }) => close() }];

    if (EDITABLE_STATES.has(wo.state) && supEnabled) {
      actions.push({
        label: 'تعديل الأمر',
        onClick: ({ close }) => { close(); openWorkOrderFormModal(wo); }
      });
    }
    if (wo.state === 'DRAFT') {
      actions.push({
        label: 'إصدار للمورد (ISSUED)',
        primary: true,
        onClick: ({ close }) => {
          persistWoState(wo.id, 'ISSUED', {}, 'WO_ISSUED', `إصدار أمر العمل ${wo.id} للمورد`);
          close();
          rerender();
        }
      });
    }
    if (['ISSUED', 'ASSIGNED', 'ACCEPTED', 'RETURNED'].includes(wo.state)) {
      actions.push({
        label: 'بدء التنفيذ (IN_PROGRESS)',
        primary: wo.state !== 'RETURNED',
        onClick: ({ close }) => {
          persistWoState(wo.id, 'IN_PROGRESS', {}, 'WO_IN_PROGRESS', `بدء تنفيذ أمر العمل ${wo.id}`);
          close();
          rerender();
        }
      });
    }
    if (['IN_PROGRESS', 'ASSIGNED', 'ACCEPTED', 'PART_ACCEPTED', 'RETURNED'].includes(wo.state)) {
      actions.push({
        label: 'تسجيل إثبات التسليم (SUBMITTED)',
        primary: wo.state === 'IN_PROGRESS',
        onClick: ({ close }) => { close(); openSubmitDeliveryModal(wo); }
      });
    }
    if (pendingAppr || ['SUBMITTED', 'PART_ACCEPTED'].includes(wo.state)) {
      actions.push({
        label: 'مراجعة قبول التسليم (Four-Eyes)',
        primary: true,
        onClick: ({ close }) => { close(); openDeliveryReviewModal(wo); }
      });
    }
    if (['DELIVERED', 'PART_ACCEPTED'].includes(wo.state)) {
      actions.push({
        label: 'إغلاق الأمر (CLOSED)',
        onClick: async ({ close }) => {
          const ok = await P4.ui.confirmDialog({
            title: `إغلاق أمر العمل ${wo.id}`,
            message: 'هل تريد إغلاق أمر العمل نهائياً بعد استكمال الاستلام؟',
            confirmLabel: 'إغلاق نهائي'
          });
          if (!ok) return;
          persistWoState(wo.id, 'CLOSED', { closed_at: P4.util.nowIso() }, 'WO_CLOSED', `إغلاق أمر العمل ${wo.id}`);
          close();
          rerender();
        }
      });
    }
    if (!['CLOSED', 'CANCELLED'].includes(wo.state)) {
      actions.push({
        label: 'إلغاء (CANCELLED)',
        danger: true,
        onClick: async ({ close }) => {
          const ok = await P4.ui.confirmDialog({
            title: `إلغاء أمر العمل ${wo.id}`,
            message: 'سيتم إلغاء هذا الأمر ولن يُحتسب ضمن الأوامر المفتوحة. هل أنت متأكد؟',
            confirmLabel: 'تأكيد الإلغاء',
            danger: true
          });
          if (!ok) return;
          persistWoState(wo.id, 'CANCELLED', {}, 'WO_CANCELLED', `إلغاء أمر العمل ${wo.id}`);
          close();
          rerender();
        }
      });
    }

    const dlg = P4.ui.modal({
      title: `${wo.title || wo.id} — (${wo.id})`,
      size: 'lg',
      bodyHtml,
      actions
    });
    const printBtn = dlg.root.querySelector('[data-m4d-d-print]');
    if (printBtn) printBtn.addEventListener('click', () => printWorkOrderA4(wo.id));
  }

  /* =========================================================================
   * 9. KEBAB MENU BUILDER
   * ========================================================================= */
  function openRowKebab(anchorBtn, wo) {
    const supEnabled = P4.util.isSuppliersEnabled();
    const pendingAppr = getPendingDeliveryApproval(wo.id);
    const items = [
      { label: 'عرض التفاصيل والبنود', onClick: () => openWorkOrderDetailModal(wo.id) },
      { label: 'طباعة أمر العمل A4', onClick: () => printWorkOrderA4(wo.id) }
    ];

    if (EDITABLE_STATES.has(wo.state)) {
      items.push({
        label: 'تعديل الأمر والبنود',
        disabled: !supEnabled,
        onClick: () => openWorkOrderFormModal(wo)
      });
    }
    if (wo.state === 'DRAFT') {
      items.push({
        label: 'إصدار للمورد (ISSUED)',
        onClick: () => {
          persistWoState(wo.id, 'ISSUED', {}, 'WO_ISSUED', `إصدار أمر العمل ${wo.id} للمورد`);
          rerender();
        }
      });
    }
    if (['ISSUED', 'ASSIGNED', 'ACCEPTED', 'RETURNED'].includes(wo.state)) {
      items.push({
        label: 'بدء التنفيذ (IN_PROGRESS)',
        onClick: () => {
          persistWoState(wo.id, 'IN_PROGRESS', {}, 'WO_IN_PROGRESS', `بدء تنفيذ أمر العمل ${wo.id}`);
          rerender();
        }
      });
    }
    if (['IN_PROGRESS', 'ASSIGNED', 'ACCEPTED', 'PART_ACCEPTED', 'RETURNED'].includes(wo.state)) {
      items.push({
        label: 'تسجيل إثبات التسليم (SUBMITTED)',
        onClick: () => openSubmitDeliveryModal(wo)
      });
    }
    if (pendingAppr || ['SUBMITTED', 'PART_ACCEPTED'].includes(wo.state)) {
      items.push({
        label: 'مراجعة قبول التسليم (كلي/جزئي/إعادة)',
        hint: pendingAppr ? pendingAppr.id : '',
        onClick: () => openDeliveryReviewModal(wo)
      });
    }
    if (['DELIVERED', 'PART_ACCEPTED'].includes(wo.state)) {
      items.push({
        label: 'إغلاق (CLOSED)',
        onClick: async () => {
          const ok = await P4.ui.confirmDialog({
            title: `إغلاق أمر العمل ${wo.id}`,
            message: 'هل تريد إغلاق أمر العمل نهائياً؟',
            confirmLabel: 'إغلاق'
          });
          if (!ok) return;
          persistWoState(wo.id, 'CLOSED', { closed_at: P4.util.nowIso() }, 'WO_CLOSED', `إغلاق أمر العمل ${wo.id}`);
          rerender();
        }
      });
    }
    if (!['CLOSED', 'CANCELLED'].includes(wo.state)) {
      items.push({
        label: 'إلغاء (CANCELLED)',
        danger: true,
        onClick: async () => {
          const ok = await P4.ui.confirmDialog({
            title: `إلغاء أمر العمل ${wo.id}`,
            message: 'هل أنت متأكد من إلغاء أمر العمل؟',
            confirmLabel: 'إلغاء الأمر',
            danger: true
          });
          if (!ok) return;
          persistWoState(wo.id, 'CANCELLED', {}, 'WO_CANCELLED', `إلغاء أمر العمل ${wo.id}`);
          rerender();
        }
      });
    }

    P4.ui.kebab(anchorBtn, items);
  }

  /* =========================================================================
   * 10. MAIN RENDER
   * ========================================================================= */
  function render(container, ctx) {
    injectStyles();
    lastContainer = container;
    lastCtx = ctx || null;

    // Consume incoming cross-screen navigation filters
    const navFilter = P4.nav.consumeNavFilter(SCREEN_ID);
    let autoOpenWoId = null;
    if (navFilter) {
      if (navFilter.bookingId) state.bookingId = navFilter.bookingId;
      if (navFilter.supplierId) state.supplierId = navFilter.supplierId;
      if (navFilter.state) state.woState = navFilter.state;
      if (navFilter.currency) state.currency = navFilter.currency;
      if (navFilter.search != null) state.search = String(navFilter.search);
      if (navFilter.openWoId || navFilter.woId) autoOpenWoId = navFilter.openWoId || navFilter.woId;
    }

    const supEnabled = P4.util.isSuppliersEnabled();
    const scopedOrders = getBranchScopedOrders();
    const filteredOrders = applyFilters(scopedOrders);

    // Mount primary action button in ctx.actionsSlot
    if (ctx && ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = `<button type="button" class="m4a-btn is-primary" data-m4d-new-btn ${supEnabled ? '' : 'disabled title="وحدة الموردين معطلة"'}>+ أمر عمل مورد جديد</button>`;
      const topBtn = ctx.actionsSlot.querySelector('[data-m4d-new-btn]');
      if (topBtn) topBtn.addEventListener('click', () => openWorkOrderFormModal(null));
    }

    // KPIs — strictly isolated per currency using P4.util.groupByCurrency + renderCurrencyChips
    const activeOrders = filteredOrders.filter(w => !ACTIVE_EXCLUDED_STATES.has(w.state));
    const woIdSet = new Set(filteredOrders.map(w => w.id));
    const pendingDelivCount = API.db.get('approvals').filter(a =>
      a && a.decision_kind === 'DELIVERY_ACCEPT' && a.state === 'PENDING' &&
      (woIdSet.has(a.target_id) || woIdSet.has(a.entity_ref))
    ).length;
    const agreedByCurrency = P4.util.groupByCurrency(
      filteredOrders.filter(w => w.state !== 'CANCELLED'),
      w => Number(w.agreed_amount != null ? w.agreed_amount : (w.total_amount || 0)),
      w => w.currency_code || 'YER'
    );

    const bookings = getBranchScopedBookings();
    const suppliers = P4.util.getSuppliers();
    const bookingOpts = [{ value: 'ALL', label: 'كل الحجوزات' }].concat(
      bookings.map(b => ({ value: b.id, label: `${b.booking_no} — ${b.event_title}` }))
    );
    const supplierOpts = [{ value: 'ALL', label: 'كل الموردين' }].concat(
      suppliers.map(s => ({ value: s.id, label: s.supplier_name || s.name || s.id }))
    );
    const stateOpts = [{ value: 'ALL', label: 'كل الحالات' }].concat(
      Object.keys(WO_STATES).map(k => ({ value: k, label: `${WO_STATES[k].label} (${k})` }))
    );
    const currOpts = [{ value: 'ALL', label: 'كل العملات' }].concat(
      CURRENCIES.map(c => ({ value: c, label: c }))
    );

    const hasFilters = state.bookingId !== 'ALL' || state.supplierId !== 'ALL' || state.woState !== 'ALL' || state.currency !== 'ALL' || !!state.search.trim();

    container.innerHTML = `
      <div class="m4d-wrap">
        ${!supEnabled ? `
          <div class="m4d-gate-banner">
            <div class="m4d-gate-banner-icon">⚠</div>
            <div>
              <strong>وحدة الموردين معطلة (modules.suppliers = false)</strong><br>
              تم حظر إنشاء أوامر عمل موردين جديدة (<code>SUPPLIER_ORDER</code>) لحين إعادة تفعيل الوحدة من إعدادات النظام. يمكنك استعراض الأوامر التاريخية وطباعتها للقراءة فقط.
            </div>
          </div>
        ` : ''}

        <div class="m4d-kpi-grid">
          <div class="m4d-kpi">
            <div class="m4d-kpi-label">إجمالي أوامر الموردين</div>
            <div class="m4d-kpi-val">${filteredOrders.length}</div>
            <div class="m4d-kpi-sub">حسب الفلاتر والفرع النشط</div>
          </div>
          <div class="m4d-kpi">
            <div class="m4d-kpi-label">الأوامر النشطة / المفتوحة</div>
            <div class="m4d-kpi-val">${activeOrders.length}</div>
            <div class="m4d-kpi-sub">باستثناء المغلقة والملغاة والمُسلّمة</div>
          </div>
          <div class="m4d-kpi">
            <div class="m4d-kpi-label">بانتظار قبول التسليم (DELIVERY_ACCEPT)</div>
            <div class="m4d-kpi-val">${pendingDelivCount}</div>
            <div class="m4d-kpi-sub">طلبات رقابة مزدوجة معلّقة</div>
          </div>
          <div class="m4d-kpi m4d-kpi-wide">
            <div class="m4d-kpi-label">إجمالي القيمة المتفق عليها (معزولة حسب العملة)</div>
            <div style="margin-top:4px">${P4.util.renderCurrencyChips(agreedByCurrency)}</div>
            <div class="m4d-kpi-sub">لا يتم جمع YER / SAR / USD معاً مطلقاً</div>
          </div>
        </div>

        <div class="m4d-card">
          <div class="m4d-toolbar">
            <div class="m4d-filters">
              <input type="text" class="m4d-search" data-m4d-search placeholder="بحث برقم الأمر، العنوان، الحجز، المورد..." value="${esc(state.search)}">
              ${P4.ui.dropdownHtml('m4d-flt-booking', bookingOpts, state.bookingId, 'كل الحجوزات')}
              ${P4.ui.dropdownHtml('m4d-flt-supplier', supplierOpts, state.supplierId, 'كل الموردين')}
              ${P4.ui.dropdownHtml('m4d-flt-state', stateOpts, state.woState, 'كل الحالات')}
              ${P4.ui.dropdownHtml('m4d-flt-curr', currOpts, state.currency, 'كل العملات')}
              ${hasFilters ? '<button type="button" class="m4a-btn is-sm is-ghost" data-m4d-reset>مسح الفلاتر</button>' : ''}
            </div>
            <div class="m4d-toolbar-meta">
              <span>${filteredOrders.length} أمر عمل</span>
              ${!(ctx && ctx.actionsSlot) ? `<button type="button" class="m4a-btn is-primary is-sm" data-m4d-new-inline ${supEnabled ? '' : 'disabled'}>+ أمر عمل مورد جديد</button>` : ''}
            </div>
          </div>

          <div class="m4a-table-wrap">
            <table class="m4a-table">
              <thead>
                <tr>
                  <th>أمر العمل</th>
                  <th>الحجز المرتبط</th>
                  <th>المورد</th>
                  <th>القيمة والعملة المقفلة</th>
                  <th>تقدم الاستلام</th>
                  <th>حد المقدّم</th>
                  <th>الحالة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                ${filteredOrders.length ? filteredOrders.map(w => {
                  const curr = w.currency_code || 'YER';
                  const agreed = Number(w.agreed_amount != null ? w.agreed_amount : (w.total_amount || 0));
                  const submitted = Number(w.submitted_amount || 0);
                  const accepted = Number(w.accepted_amount || 0);
                  const accPct = agreed > 0 ? Math.min(100, Math.round((accepted / agreed) * 100)) : 0;
                  const sla = P4.yemen.getSlaStatus(w.due_at);
                  const pendingAppr = getPendingDeliveryApproval(w.id);
                  const adv = Number(w.advance_limit || 0);
                  const bk = P4.util.getBooking(w.booking_id);
                  return `
                    <tr>
                      <td>
                        <div class="m4d-wo-title">${esc(w.title || w.id)}</div>
                        <div class="m4d-wo-id">
                          <span class="m4a-ltr">${esc(w.id)}</span>
                          ${!['CLOSED', 'CANCELLED', 'DELIVERED'].includes(w.state) ? `<span class="m4a-badge ${esc(sla.badgeCls)}" style="font-size:10px;padding:1px 6px">${esc(sla.label)}</span>` : ''}
                          ${pendingAppr ? '<span class="m4a-badge is-purple" style="font-size:10px;padding:1px 6px">اعتماد استلام معلّق</span>' : ''}
                        </div>
                      </td>
                      <td>
                        <div style="font-weight:700" class="m4a-ltr">${esc(w.booking_no || (bk && bk.booking_no) || '—')}</div>
                        <div style="font-size:11px;color:#64748b">${esc((bk && bk.event_title) || '—')}</div>
                      </td>
                      <td>
                        <div style="font-weight:600">${esc(P4.util.getSupplierName(w.supplier_id))}</div>
                        <div style="font-size:11px;color:#64748b">${esc(P4.util.getBranchName(w.unit_id))}</div>
                      </td>
                      <td>
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                          <strong class="m4a-ltr">${esc(formatMoney(agreed, curr))}</strong>
                          <span class="${currTagClass(curr)}">${esc(curr)}</span>
                        </div>
                      </td>
                      <td>
                        <div class="m4d-mini-prog">
                          <div class="m4d-mini-prog-lbl">
                            <span>مقبول ${accPct}%</span>
                            <span class="m4a-ltr">${esc(formatMoney(submitted, curr))}</span>
                          </div>
                          <div class="m4a-progress">
                            <div class="m4a-progress-fill ${accPct >= 100 ? 'is-ok' : (accPct > 0 ? 'is-warn' : '')}" style="width:${accPct}%"></div>
                          </div>
                        </div>
                      </td>
                      <td>
                        ${adv > 0
                          ? `<div class="m4a-ltr" style="font-weight:700;font-size:12px">${esc(formatMoney(adv, curr))}</div><div style="font-size:10.5px;color:#64748b;max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(w.advance_condition || '')}">${esc(w.advance_condition || '—')}</div>`
                          : '<span style="color:#94a3b8;font-size:12px">—</span>'}
                      </td>
                      <td>${stateBadge(w.state)}</td>
                      <td>
                        <div class="m4d-actions-cell">
                          <button type="button" class="m4a-btn is-sm" data-m4d-open="${esc(w.id)}">تفاصيل</button>
                          <button type="button" class="m4a-btn is-sm is-ghost" data-m4-kebab="${esc(w.id)}" title="خيارات">⋮</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('') : `
                  <tr>
                    <td colspan="8" class="m4a-empty">
                      <div>لا توجد أوامر عمل موردين مطابقة للبحث أو الفلاتر الحالية.</div>
                      <div class="m4d-empty-sub">${supEnabled ? 'اضغط "+ أمر عمل مورد جديد" لإنشاء أمر عمل مرتبط بحجز ومورد نشط.' : 'وحدة الموردين معطلة حالياً.'}</div>
                    </td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    // Bind dropdowns & events strictly to rendered elements (zero per-render global listeners)
    P4.ui.bindDropdowns(container, {
      'm4d-flt-booking': val => { state.bookingId = val || 'ALL'; rerender(); },
      'm4d-flt-supplier': val => { state.supplierId = val || 'ALL'; rerender(); },
      'm4d-flt-state': val => { state.woState = val || 'ALL'; rerender(); },
      'm4d-flt-curr': val => { state.currency = val || 'ALL'; rerender(); }
    });

    const searchIn = container.querySelector('[data-m4d-search]');
    if (searchIn) {
      let timer = null;
      searchIn.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          state.search = searchIn.value;
          rerender();
          const nextIn = container.querySelector('[data-m4d-search]');
          if (nextIn) { nextIn.focus(); nextIn.setSelectionRange(nextIn.value.length, nextIn.value.length); }
        }, 180);
      });
    }

    const resetBtn = container.querySelector('[data-m4d-reset]');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state.bookingId = 'ALL';
        state.supplierId = 'ALL';
        state.woState = 'ALL';
        state.currency = 'ALL';
        state.search = '';
        rerender();
      });
    }

    const inlineNew = container.querySelector('[data-m4d-new-inline]');
    if (inlineNew) inlineNew.addEventListener('click', () => openWorkOrderFormModal(null));

    container.querySelectorAll('[data-m4d-open]').forEach(btn => {
      btn.addEventListener('click', () => openWorkOrderDetailModal(btn.getAttribute('data-m4d-open')));
    });

    container.querySelectorAll('[data-m4-kebab]').forEach(btn => {
      btn.addEventListener('click', ev => {
        ev.stopPropagation();
        const id = btn.getAttribute('data-m4-kebab');
        const wo = scopedOrders.find(w => w && w.id === id);
        if (wo) openRowKebab(btn, wo);
      });
    });

    if (autoOpenWoId) {
      setTimeout(() => openWorkOrderDetailModal(autoOpenWoId), 0);
    }
  }

  injectStyles();

  API.registerScreen(SCREEN_ID, render);
})(window);
