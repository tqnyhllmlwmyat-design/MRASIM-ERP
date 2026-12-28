/*
 * MRASIM ERP — Phase 4 Module 04G: Suppliers Registry (Screen #17)
 * Screen ID: suppliers | CSS Prefix: m4g- | Style ID: #mrasim-mod-04g-style
 * Build 46 Rules + V46.3 Upgrades | mod-02b Dual-Key Parity | Strict YER/SAR/USD Isolation
 */
(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P4 = global.MRASIM_P4;
  if (!API || !P4) return;

  const STYLE_ID = 'mrasim-mod-04g-style';
  const SCREEN_ID = 'suppliers';

  const SUPPLIER_STATES = {
    ACTIVE: { label: 'نشط', cls: 'is-ok' },
    SUSPENDED: { label: 'معلّق', cls: 'is-warn' },
    INACTIVE: { label: 'غير نشط', cls: 'is-muted' }
  };

  const OPEN_WO_EXCLUDED = new Set(['CLOSED', 'CANCELLED', 'DECLINED', 'DELIVERED']);

  /* =========================================================================
   * 1. SCOPED STYLES (m4g-* only, zero unscoped .is-*)
   * ========================================================================= */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m4g-wrap { display: flex; flex-direction: column; gap: 14px; direction: rtl; }
      .m4g-banner {
        display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
        padding: 12px 16px; border-radius: 12px; font-size: 13px; line-height: 1.6;
        border: 1px solid #fde68a; background: #fffbeb; color: #92400e;
      }
      .m4g-banner.is-disabled { border-color: #fecaca; background: #fef2f2; color: #991b1b; }
      .m4g-banner-title { font-weight: 800; font-size: 13.5px; margin-bottom: 2px; }
      .m4g-kpi-strip {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px;
      }
      .m4g-kpi {
        background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0);
        border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 5px;
        box-shadow: 0 1px 2px rgba(15,23,42,.04);
      }
      .m4g-kpi-label { font-size: 12px; color: var(--text-muted, #64748b); font-weight: 700; }
      .m4g-kpi-val { font-size: 21px; font-weight: 800; color: var(--text, #0f172a); font-variant-numeric: tabular-nums; }
      .m4g-kpi-sub { font-size: 11.5px; color: var(--text-muted, #64748b); }
      .m4g-toolbar {
        background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0);
        border-radius: 13px; padding: 12px 14px; display: flex; flex-wrap: wrap;
        align-items: center; justify-content: space-between; gap: 10px;
      }
      .m4g-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; flex: 1; min-width: 240px; }
      .m4g-search {
        flex: 1; min-width: 190px; max-width: 300px;
        border: 1px solid var(--border, #cbd5e1); border-radius: 9px;
        padding: 7px 11px; font-size: 12.5px; font-family: inherit;
        background: var(--surface, #fff); color: var(--text, #0f172a); outline: none;
      }
      .m4g-search:focus { border-color: var(--primary, #1e3a8a); box-shadow: 0 0 0 3px rgba(30,58,138,.12); }
      .m4g-toolbar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .m4g-view-toggle {
        display: inline-flex; border: 1px solid var(--border, #cbd5e1); border-radius: 9px; overflow: hidden;
      }
      .m4g-view-btn {
        border: none; background: transparent; padding: 6px 10px; font-size: 12px; font-weight: 700;
        color: var(--text-muted, #64748b); cursor: pointer; font-family: inherit;
      }
      .m4g-view-btn.is-active { background: var(--primary, #1e3a8a); color: #fff; }
      .m4g-table-card {
        background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0);
        border-radius: 13px; overflow: hidden; box-shadow: 0 1px 2px rgba(15,23,42,.04);
      }
      .m4g-table-wrap { width: 100%; overflow-x: auto; }
      .m4g-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      .m4g-table th {
        background: var(--surface-alt, #f8fafc); color: var(--text-muted, #475569);
        font-weight: 700; text-align: right; padding: 10px 12px;
        border-bottom: 1px solid var(--border, #e2e8f0); white-space: nowrap;
      }
      .m4g-table td {
        padding: 10px 12px; border-bottom: 1px solid var(--border, #f1f5f9);
        vertical-align: middle; color: var(--text, #0f172a);
      }
      .m4g-table tbody tr:last-child td { border-bottom: none; }
      .m4g-table tbody tr:hover td { background: rgba(241,245,249,.6); }
      .m4g-sup-name { font-weight: 800; color: var(--text, #0f172a); font-size: 13px; }
      .m4g-sup-sub { font-size: 11.5px; color: var(--text-muted, #64748b); margin-top: 2px; }
      .m4g-code {
        display: inline-block; direction: ltr; unicode-bidi: embed;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11.5px; font-weight: 700; background: #f1f5f9;
        color: #334155; padding: 2px 7px; border-radius: 6px; border: 1px solid #e2e8f0;
      }
      .m4g-ltr { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; display: inline-block; }
      .m4g-badge {
        display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px;
        border-radius: 999px; font-size: 11.5px; font-weight: 700;
        white-space: nowrap; border: 1px solid transparent;
      }
      .m4g-badge.is-ok { background: #dcfce7; color: #166534; border-color: #bbf7d0; }
      .m4g-badge.is-warn { background: #fef3c7; color: #92400e; border-color: #fde68a; }
      .m4g-badge.is-danger { background: #fee2e2; color: #991b1b; border-color: #fecaca; }
      .m4g-badge.is-info { background: #dbeafe; color: #1e40af; border-color: #bfdbfe; }
      .m4g-badge.is-muted { background: #f1f5f9; color: #475569; border-color: #e2e8f0; }
      .m4g-badge-btn {
        cursor: pointer; background: transparent; padding: 0; border: none; font-family: inherit;
      }
      .m4g-badge-btn:hover .m4g-badge { filter: brightness(0.95); }
      .m4g-sla {
        display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px;
        border-radius: 8px; font-size: 11.5px; font-weight: 800; border: 1px solid transparent;
        font-variant-numeric: tabular-nums; white-space: nowrap;
      }
      .m4g-sla.is-a { background: #dcfce7; color: #166534; border-color: #86efac; }
      .m4g-sla.is-b { background: #dbeafe; color: #1e40af; border-color: #93c5fd; }
      .m4g-sla.is-c { background: #fef3c7; color: #92400e; border-color: #fcd34d; }
      .m4g-sla.is-d { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
      .m4g-sla.is-new { background: #f1f5f9; color: #475569; border-color: #cbd5e1; }
      .m4g-bal-stack { display: flex; flex-direction: column; gap: 4px; }
      .m4g-bal-row { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .m4g-bal-lbl { font-size: 10.5px; color: var(--text-muted, #64748b); font-weight: 700; min-width: 38px; }
      .m4g-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 12px; }
      .m4g-card {
        background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0);
        border-radius: 13px; padding: 14px; display: flex; flex-direction: column; gap: 10px;
        box-shadow: 0 1px 2px rgba(15,23,42,.04);
      }
      .m4g-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .m4g-card-meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px 10px; font-size: 12px; }
      .m4g-card-kv { display: flex; flex-direction: column; gap: 2px; }
      .m4g-card-k { font-size: 11px; color: var(--text-muted, #64748b); font-weight: 600; }
      .m4g-card-v { font-weight: 700; color: var(--text, #0f172a); }
      .m4g-card-foot {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding-top: 9px; border-top: 1px solid var(--border, #f1f5f9); flex-wrap: wrap;
      }
      .m4g-kebab-btn {
        width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--border, #e2e8f0);
        background: var(--surface, #fff); color: var(--text, #334155); font-size: 16px;
        font-weight: 800; line-height: 1; cursor: pointer; display: inline-flex;
        align-items: center; justify-content: center;
      }
      .m4g-kebab-btn:hover { background: var(--surface-alt, #f1f5f9); border-color: #94a3b8; }
      .m4g-empty {
        text-align: center; padding: 34px 18px; color: var(--text-muted, #64748b);
        font-size: 13px; background: var(--surface, #fff); border-radius: 13px;
        border: 1px dashed var(--border, #cbd5e1);
      }
      .m4g-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 11px; }
      .m4g-field { display: flex; flex-direction: column; gap: 4px; }
      .m4g-field.is-full { grid-column: 1 / -1; }
      .m4g-field label { font-size: 12px; font-weight: 700; color: var(--text, #334155); }
      .m4g-input {
        border: 1px solid var(--border, #cbd5e1); border-radius: 9px; padding: 7px 11px;
        font-size: 13px; font-family: inherit; background: var(--surface, #fff);
        color: var(--text, #0f172a); outline: none; width: 100%; box-sizing: border-box;
      }
      .m4g-input:focus { border-color: var(--primary, #1e3a8a); box-shadow: 0 0 0 3px rgba(30,58,138,.12); }
      .m4g-input.is-ltr { direction: ltr; text-align: left; }
      .m4g-check-row {
        display: flex; align-items: center; gap: 8px; padding: 8px 10px;
        border-radius: 9px; border: 1px solid var(--border, #e2e8f0); background: #f8fafc;
        font-size: 12.5px; font-weight: 700; cursor: pointer;
      }
      .m4g-hint { font-size: 11px; color: var(--text-muted, #64748b); }
      .m4g-foot-count { font-size: 12px; color: var(--text-muted, #64748b); padding: 9px 14px; border-top: 1px solid var(--border, #f1f5f9); background: #f8fafc; }
      @media (max-width: 720px) {
        .m4g-form-grid { grid-template-columns: 1fr; }
        .m4g-cards { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. HELPERS & DATA AGGREGATION (strict per-currency isolation)
   * ========================================================================= */
  const esc = P4.util.esc;
  const normAr = P4.util.normalizeArabic;

  function toast(msg, kind) {
    if (API && typeof API.toast === 'function') API.toast(msg, kind || 'info');
  }

  function getSupCode(s) { return (s && (s.supplier_code || s.code || s.id)) || '—'; }
  function getSupName(s) { return (s && (s.supplier_name || s.name || s.id)) || '—'; }
  function getSupState(s) { return (s && s.state) || 'ACTIVE'; }
  function getSupCurr(s) { return (s && (s.currency_code || s.currency)) || 'YER'; }

  function getSupplierWorkOrders(supplierId, allWos) {
    return allWos.filter(w => w && w.work_kind === 'SUPPLIER_ORDER' && w.supplier_id === supplierId);
  }

  function isWoOpen(w) {
    return w && !OPEN_WO_EXCLUDED.has(w.state);
  }

  function computeWoBalance(w) {
    const total = Number(w.agreed_amount != null ? w.agreed_amount : (w.total_amount || 0)) || 0;
    return P4.util.round2(total);
  }

  function getBeneficiaryStats(supplierId, allBens) {
    const list = allBens.filter(b => b && b.owner_kind === 'SUPPLIER' && b.owner_id === supplierId);
    const verified = list.filter(b => b.state === 'ACTIVE' && Boolean(b.beneficiary_verified_at));
    const pending = list.filter(b => b.state === 'PENDING_APPROVAL');
    const active = list.filter(b => b.state === 'ACTIVE');
    return { total: list.length, active: active.length, verified: verified.length, pending: pending.length };
  }

  function renderSlaBadge(sla) {
    if (!sla || sla.grade === 'NEW' || sla.score == null) {
      return '<span class="m4g-sla is-new" title="لا توجد أوامر عمل مكتملة للتقييم بعد">NEW</span>';
    }
    const clsMap = { A: 'is-a', B: 'is-b', C: 'is-c', D: 'is-d' };
    const cls = clsMap[sla.grade] || 'is-new';
    const tip = `الالتزام بالموعد: ${sla.onTimePct}% | الجودة: ${sla.qualityPct}% | نسبة الرفض: ${sla.declineRatePct}% | مكتملة: ${sla.completedCount}`;
    return `<span class="m4g-sla ${cls}" title="${esc(tip)}">${esc(sla.grade)} · ${esc(sla.score)}</span>`;
  }

  function renderBenBadge(supplierId, benStats) {
    let cls = 'is-muted';
    let label = 'غير مضاف';
    if (benStats.verified > 0) {
      cls = 'is-ok';
      label = `موثّق (${benStats.verified})`;
    } else if (benStats.pending > 0) {
      cls = 'is-warn';
      label = `بانتظار اعتماد (${benStats.pending})`;
    } else if (benStats.active > 0) {
      cls = 'is-info';
      label = `نشط (${benStats.active})`;
    }
    return `
      <button type="button" class="m4g-badge-btn" data-m4g-ben="${esc(supplierId)}" title="فتح حسابات المستفيد لهذا المورد">
        <span class="m4g-badge ${cls}">${esc(label)}</span>
      </button>`;
  }

  function renderStateBadge(state) {
    const meta = SUPPLIER_STATES[state] || { label: state || '—', cls: 'is-muted' };
    return `<span class="m4g-badge ${meta.cls}">${esc(meta.label)}</span>`;
  }

  function nextSupplierCode(suppliers) {
    let maxNum = 0;
    (suppliers || []).forEach(s => {
      const m = String(s.id || '').match(/(\d+)$/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    });
    return {
      id: 'SUP-' + String(maxNum + 1).padStart(2, '0'),
      code: 'SUP-GEN-' + String(maxNum + 1).padStart(2, '0')
    };
  }

  /* =========================================================================
   * 3. MODULE-SCOPED VIEW STATE
   * ========================================================================= */
  const viewState = {
    category: 'ALL',
    branch: 'ALL',
    state: 'ALL',
    currency: 'ALL',
    search: '',
    layout: 'table'
  };

  /* =========================================================================
   * 4. CREATE / EDIT SUPPLIER MODAL (mod-02b + Phase 4 Dual-Key Parity)
   * ========================================================================= */
  function openSupplierModal(existing, onSaved) {
    const isEdit = Boolean(existing && existing.id);
    const allSuppliers = API.db.get('suppliers') || [];
    const autoIds = nextSupplierCode(allSuppliers);
    const branches = P4.util.getBranches();
    const categories = P4.constants.SUPPLIER_CATEGORIES || [];
    const currencies = P4.constants.CURRENCIES || ['YER', 'SAR', 'USD'];

    const init = isEdit ? {
      id: existing.id,
      code: getSupCode(existing),
      name: getSupName(existing),
      category_id: existing.category_id || (categories[0] ? categories[0].id : 'CATERING'),
      managing_unit_id: existing.managing_unit_id || (branches[0] ? branches[0].id : 'BR-SAN'),
      city: existing.city || '',
      phone_e164: existing.phone_e164 || '',
      contact_person: existing.contact_person || '',
      currency_code: getSupCurr(existing),
      payment_terms_days: existing.payment_terms_days != null ? Number(existing.payment_terms_days) : 7,
      portal_enabled: Boolean(existing.portal_enabled),
      state: getSupState(existing),
      row_version: Number(existing.row_version || 1)
    } : {
      id: autoIds.id,
      code: autoIds.code,
      name: '',
      category_id: categories[0] ? categories[0].id : 'CATERING',
      managing_unit_id: (API.getState().branchId && API.getState().branchId !== 'ALL')
        ? API.getState().branchId
        : (branches[0] ? branches[0].id : 'BR-SAN'),
      city: '',
      phone_e164: '+9677',
      contact_person: '',
      currency_code: 'YER',
      payment_terms_days: 7,
      portal_enabled: false,
      state: 'ACTIVE',
      row_version: 1
    };

    const formState = Object.assign({}, init);
    const catOpts = categories.map(c => ({ value: c.id, label: c.label }));
    const brOpts = branches.map(b => ({ value: b.id, label: b.display_name || b.name || b.id }));
    const curOpts = currencies.map(c => ({ value: c, label: c }));
    const stateOpts = [
      { value: 'ACTIVE', label: 'نشط' },
      { value: 'SUSPENDED', label: 'معلّق' },
      { value: 'INACTIVE', label: 'غير نشط' }
    ];

    const bodyHtml = `
      <div class="m4g-form-grid">
        <div class="m4g-field">
          <label>رمز المورد *</label>
          <input type="text" class="m4g-input is-ltr" data-m4g-f="code" value="${esc(formState.code)}" placeholder="SUP-CAT-06">
        </div>
        <div class="m4g-field">
          <label>اسم المورد / المنشأة *</label>
          <input type="text" class="m4g-input" data-m4g-f="name" value="${esc(formState.name)}" placeholder="مثال: مؤسسة النخبة للضيافة">
        </div>
        <div class="m4g-field">
          <label>التصنيف *</label>
          ${P4.ui.dropdownHtml('m4g-f-cat', catOpts, formState.category_id, 'اختر التصنيف')}
        </div>
        <div class="m4g-field">
          <label>الفرع المُشرف *</label>
          ${P4.ui.dropdownHtml('m4g-f-branch', brOpts, formState.managing_unit_id, 'اختر الفرع')}
        </div>
        <div class="m4g-field">
          <label>المدينة</label>
          <input type="text" class="m4g-input" data-m4g-f="city" value="${esc(formState.city)}" placeholder="صنعاء / عدن / تعز">
        </div>
        <div class="m4g-field">
          <label>رقم الهاتف اليمني (+967) *</label>
          <input type="text" class="m4g-input is-ltr" data-m4g-f="phone" value="${esc(formState.phone_e164)}" placeholder="+967771234567">
          <span class="m4g-hint">يُقبل: 77XXXXXXX أو 077XXXXXXX أو +96777XXXXXXX</span>
        </div>
        <div class="m4g-field">
          <label>مسؤول التواصل</label>
          <input type="text" class="m4g-input" data-m4g-f="contact" value="${esc(formState.contact_person)}" placeholder="اسم المنسق لدى المورد">
        </div>
        <div class="m4g-field">
          <label>العملة الافتراضية *</label>
          ${P4.ui.dropdownHtml('m4g-f-curr', curOpts, formState.currency_code, 'العملة')}
        </div>
        <div class="m4g-field">
          <label>مدة السداد (أيام)</label>
          <input type="number" min="0" max="365" class="m4g-input is-ltr" data-m4g-f="terms" value="${esc(formState.payment_terms_days)}">
        </div>
        <div class="m4g-field">
          <label>حالة المورد</label>
          ${P4.ui.dropdownHtml('m4g-f-state', stateOpts, formState.state, 'الحالة')}
        </div>
        <div class="m4g-field is-full">
          <label class="m4g-check-row">
            <input type="checkbox" data-m4g-f="portal" ${formState.portal_enabled ? 'checked' : ''}>
            <span>تفعيل بوابة المورد الإلكترونية لاستلام أوامر العمل وتحديث التسليم</span>
          </label>
        </div>
      </div>
    `;

    const modal = P4.ui.modal({
      title: isEdit ? `تعديل بيانات المورد — ${getSupName(existing)}` : 'إضافة مورد جديد',
      size: 'md',
      bodyHtml,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: isEdit ? 'حفظ التعديلات' : 'إضافة المورد',
          primary: true,
          onClick: ({ root, setError, close }) => {
            const rawCode = (root.querySelector('[data-m4g-f="code"]').value || '').trim().toUpperCase();
            const rawName = (root.querySelector('[data-m4g-f="name"]').value || '').trim();
            const rawCity = (root.querySelector('[data-m4g-f="city"]').value || '').trim();
            const rawPhone = (root.querySelector('[data-m4g-f="phone"]').value || '').trim();
            const rawContact = (root.querySelector('[data-m4g-f="contact"]').value || '').trim();
            const rawTerms = Number(root.querySelector('[data-m4g-f="terms"]').value);
            const portalEnabled = Boolean(root.querySelector('[data-m4g-f="portal"]').checked);

            if (!rawCode) { setError('رمز المورد مطلوب.'); return; }
            if (!rawName) { setError('اسم المورد مطلوب.'); return; }

            const dup = (API.db.get('suppliers') || []).find(s =>
              s && s.id !== (isEdit ? existing.id : null) &&
              String(s.supplier_code || s.code || '').toUpperCase() === rawCode
            );
            if (dup) { setError(`رمز المورد "${rawCode}" مستخدم مسبقاً.`); return; }

            const phoneCheck = P4.yemen.validateYemenPhone(rawPhone);
            if (!phoneCheck.valid) {
              setError(phoneCheck.error || 'صيغة رقم الهاتف اليمني غير صالحة.');
              return;
            }
            if (isNaN(rawTerms) || rawTerms < 0 || rawTerms > 365) {
              setError('أدخل مدة سداد صحيحة بين 0 و 365 يوماً.');
              return;
            }

            const list = (API.db.get('suppliers') || []).slice();
            const now = P4.util.nowIso();

            // Critical mod-02b dual-key parity payload
            const dualPayload = {
              id: isEdit ? existing.id : autoIds.id,
              code: rawCode,
              name: rawName,
              state: formState.state,
              managing_unit_id: formState.managing_unit_id,
              supplier_code: rawCode,
              supplier_name: rawName,
              category_id: formState.category_id,
              city: rawCity,
              phone_e164: phoneCheck.e164,
              contact_person: rawContact,
              currency_code: formState.currency_code,
              payment_terms_days: Math.round(rawTerms),
              portal_enabled: portalEnabled,
              row_version: isEdit ? Number(existing.row_version || 1) + 1 : 1,
              updated_at: now
            };

            if (isEdit) {
              const idx = list.findIndex(s => s && s.id === existing.id);
              if (idx === -1) { setError('تعذّر العثور على سجل المورد.'); return; }
              list[idx] = Object.assign({}, list[idx], dualPayload);
              API.db.set('suppliers', list);
              P4.logAudit('SUPPLIER_UPDATED', existing.id, `تحديث بيانات المورد ${rawName} (${rawCode})`, {
                supplier_id: existing.id,
                currency_code: dualPayload.currency_code,
                row_version: dualPayload.row_version
              });
              toast(`تم تحديث بيانات المورد "${rawName}".`, 'success');
            } else {
              dualPayload.created_at = now;
              list.unshift(dualPayload);
              API.db.set('suppliers', list);
              P4.logAudit('SUPPLIER_CREATED', dualPayload.id, `إنشاء مورد جديد ${rawName} (${rawCode})`, {
                supplier_id: dualPayload.id,
                currency_code: dualPayload.currency_code
              });
              toast(`تمت إضافة المورد "${rawName}" بنجاح.`, 'success');
            }

            P4.bus.emit('ops:supplier-updated', { supplierId: dualPayload.id });
            close();
            if (typeof onSaved === 'function') onSaved();
          }
        }
      ]
    });

    if (modal && modal.root) {
      P4.ui.bindDropdowns(modal.root, {
        'm4g-f-cat': val => { formState.category_id = val; },
        'm4g-f-branch': val => { formState.managing_unit_id = val; },
        'm4g-f-curr': val => { formState.currency_code = val; },
        'm4g-f-state': val => { formState.state = val; }
      });
    }
  }

  /* =========================================================================
   * 5. SUSPEND / ACTIVATE WORKFLOW (protects open SUPPLIER_ORDERs)
   * ========================================================================= */
  async function toggleSupplierState(supplier, openWoCount, onDone) {
    const curState = getSupState(supplier);
    const nextState = curState === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    const name = getSupName(supplier);

    if (nextState === 'SUSPENDED' && openWoCount > 0) {
      const ok = await P4.ui.confirmDialog({
        title: 'تأكيد تعليق مورد لديه أوامر عمل مفتوحة',
        message: `المورد "${name}" لديه ${openWoCount} أوامر عمل مفتوحة (SUPPLIER_ORDER). هل تريد الاستمرار في تعليق المورد مؤقتاً؟`,
        confirmLabel: 'نعم، تعليق المورد',
        cancelLabel: 'تراجع',
        danger: true
      });
      if (!ok) return;
    }

    const list = (API.db.get('suppliers') || []).slice();
    const idx = list.findIndex(s => s && s.id === supplier.id);
    if (idx === -1) return;

    const updated = Object.assign({}, list[idx], {
      code: getSupCode(list[idx]),
      name: getSupName(list[idx]),
      supplier_code: getSupCode(list[idx]),
      supplier_name: getSupName(list[idx]),
      state: nextState,
      row_version: Number(list[idx].row_version || 1) + 1,
      updated_at: P4.util.nowIso()
    });
    list[idx] = updated;
    API.db.set('suppliers', list);

    P4.logAudit(
      nextState === 'SUSPENDED' ? 'SUPPLIER_SUSPENDED' : 'SUPPLIER_ACTIVATED',
      supplier.id,
      `${nextState === 'SUSPENDED' ? 'تعليق' : 'إعادة تفعيل'} المورد ${name}`,
      { from: curState, to: nextState, open_wo_count: openWoCount }
    );
    P4.bus.emit('ops:supplier-updated', { supplierId: supplier.id, state: nextState });
    toast(nextState === 'SUSPENDED' ? `تم تعليق المورد "${name}".` : `تم تفعيل المورد "${name}".`, nextState === 'SUSPENDED' ? 'warn' : 'success');
    if (typeof onDone === 'function') onDone();
  }

  /* =========================================================================
   * 6. SCREEN RENDERER (registered as #17 'suppliers')
   * ========================================================================= */
  function renderSuppliers(container, ctx) {
    injectStyles();
    if (!container) return;

    // Consume any cross-screen deep-link filter
    const navFilter = P4.nav.consumeNavFilter(SCREEN_ID);
    if (navFilter) {
      if (navFilter.category) viewState.category = navFilter.category;
      if (navFilter.branch) viewState.branch = navFilter.branch;
      if (navFilter.state) viewState.state = navFilter.state;
      if (navFilter.currency) viewState.currency = navFilter.currency;
      if (navFilter.search != null) viewState.search = String(navFilter.search);
    }

    const enabled = P4.util.isSuppliersEnabled();

    function paintActionsSlot() {
      if (!ctx || !ctx.actionsSlot) return;
      ctx.actionsSlot.innerHTML = '';
      if (!enabled) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'm4a-btn is-primary';
      btn.textContent = '+ مورد جديد';
      btn.addEventListener('click', () => openSupplierModal(null, draw));
      ctx.actionsSlot.appendChild(btn);
    }

    function openRowKebab(anchorBtn, sup, openWoCount) {
      const isActive = getSupState(sup) === 'ACTIVE';
      const items = [
        {
          label: 'تعديل البيانات',
          disabled: !enabled,
          onClick: () => openSupplierModal(sup, draw)
        },
        {
          label: 'عرض أوامر العمل',
          hint: '#14',
          onClick: () => P4.nav.openScreen('work-orders', { supplierId: sup.id })
        },
        {
          label: 'حسابات المستفيد',
          hint: '#18',
          onClick: () => P4.nav.openScreen('beneficiaries', { ownerId: sup.id, ownerKind: 'SUPPLIER' })
        },
        {
          label: isActive ? 'تعليق المورد' : 'تفعيل المورد',
          danger: isActive,
          disabled: !enabled,
          onClick: () => toggleSupplierState(sup, openWoCount, draw)
        }
      ];
      P4.ui.kebab(anchorBtn, items);
    }

    function draw() {
      const allSuppliers = API.db.get('suppliers') || [];
      const allWos = API.db.get('work_orders') || [];
      const allBens = API.db.get('beneficiaries') || [];
      const branches = P4.util.getBranches();
      const categories = P4.constants.SUPPLIER_CATEGORIES || [];

      // KPI computations across all suppliers (strict per-currency exposure)
      const activeSuppliers = allSuppliers.filter(s => s && getSupState(s) === 'ACTIVE');
      const verifiedSuppliersCount = allSuppliers.filter(s => s && getBeneficiaryStats(s.id, allBens).verified > 0).length;
      const allSupWos = allWos.filter(w => w && w.work_kind === 'SUPPLIER_ORDER');
      const openSupWos = allSupWos.filter(isWoOpen);
      const exposureByCurrency = P4.util.groupByCurrency(
        openSupWos,
        w => computeWoBalance(w),
        w => w.currency_code || w.currency || 'YER'
      );

      // Enrich rows
      const rows = allSuppliers.filter(Boolean).map(s => {
        const wos = getSupplierWorkOrders(s.id, allWos);
        const openWos = wos.filter(isWoOpen);
        const openBal = P4.util.groupByCurrency(openWos, computeWoBalance, w => w.currency_code || getSupCurr(s));
        const totalBal = P4.util.groupByCurrency(wos.filter(w => w.state !== 'CANCELLED' && w.state !== 'DECLINED'), computeWoBalance, w => w.currency_code || getSupCurr(s));
        const benStats = getBeneficiaryStats(s.id, allBens);
        const sla = P4.yemen.scoreSupplierSla(s.id);
        return { sup: s, wos, openWos, openBal, totalBal, benStats, sla };
      });

      // Apply filters
      const qNorm = normAr(viewState.search);
      const filtered = rows.filter(r => {
        const s = r.sup;
        if (viewState.category !== 'ALL' && s.category_id !== viewState.category) return false;
        if (viewState.branch !== 'ALL' && s.managing_unit_id !== viewState.branch) return false;
        if (viewState.state !== 'ALL' && getSupState(s) !== viewState.state) return false;
        if (viewState.currency !== 'ALL' && getSupCurr(s) !== viewState.currency) return false;
        if (qNorm) {
          const hay = normAr([
            getSupCode(s),
            getSupName(s),
            s.contact_person,
            s.city,
            s.phone_e164,
            P4.yemen.getCategoryLabel(s.category_id),
            P4.util.getBranchName(s.managing_unit_id)
          ].join(' '));
          if (!hay.includes(qNorm)) return false;
        }
        return true;
      });

      const hasFilters = viewState.category !== 'ALL' || viewState.branch !== 'ALL' || viewState.state !== 'ALL' || viewState.currency !== 'ALL' || Boolean(viewState.search.trim());

      const catOptions = [{ value: 'ALL', label: 'كل التصنيفات' }].concat(categories.map(c => ({ value: c.id, label: c.label })));
      const brOptions = [{ value: 'ALL', label: 'كل الفروع' }].concat(branches.map(b => ({ value: b.id, label: b.display_name || b.name || b.id })));
      const stateOptions = [
        { value: 'ALL', label: 'كل الحالات' },
        { value: 'ACTIVE', label: 'نشط' },
        { value: 'SUSPENDED', label: 'معلّق' },
        { value: 'INACTIVE', label: 'غير نشط' }
      ];
      const currOptions = [
        { value: 'ALL', label: 'كل العملات' },
        { value: 'YER', label: 'YER' },
        { value: 'SAR', label: 'SAR' },
        { value: 'USD', label: 'USD' }
      ];

      const disabledBanner = !enabled ? `
        <div class="m4g-banner is-disabled">
          <div>
            <div class="m4g-banner-title">وحدة الموردين معطّلة في سياسة المنظمة (modules.suppliers = false)</div>
            <div>يمكنك استعراض السجلات الحالية والتقارير فقط. لإضافة أو تعديل الموردين أو تغيير حالتهم، يرجى تفعيل الوحدة من إعدادات المنظمة.</div>
          </div>
          <span class="m4g-badge is-danger">للقراءة فقط</span>
        </div>
      ` : '';

      const kpiHtml = `
        <div class="m4g-kpi-strip">
          <div class="m4g-kpi">
            <div class="m4g-kpi-label">الموردون النشطون</div>
            <div class="m4g-kpi-val">${esc(activeSuppliers.length)}</div>
            <div class="m4g-kpi-sub">من إجمالي ${esc(allSuppliers.length)} مورد مسجّل</div>
          </div>
          <div class="m4g-kpi">
            <div class="m4g-kpi-label">بحسابات مستفيد موثقة</div>
            <div class="m4g-kpi-val">${esc(verifiedSuppliersCount)}</div>
            <div class="m4g-kpi-sub">جاهزون للصرف عبر #18 المستفيدون</div>
          </div>
          <div class="m4g-kpi">
            <div class="m4g-kpi-label">أوامر الموردين المفتوحة</div>
            <div class="m4g-kpi-val">${esc(openSupWos.length)}</div>
            <div class="m4g-kpi-sub">من إجمالي ${esc(allSupWos.length)} أمر SUPPLIER_ORDER</div>
          </div>
          <div class="m4g-kpi">
            <div class="m4g-kpi-label">إجمالي التعرّض المالي المفتوح</div>
            <div style="margin-top:3px">${P4.util.renderCurrencyChips(exposureByCurrency)}</div>
            <div class="m4g-kpi-sub">معزول بالكامل حسب العملة (YER / SAR / USD)</div>
          </div>
        </div>
      `;

      const toolbarHtml = `
        <div class="m4g-toolbar">
          <div class="m4g-filters">
            <input type="text" class="m4g-search" id="m4gSearchInput" value="${esc(viewState.search)}" placeholder="ابحث بالرمز أو الاسم أو المدينة أو الهاتف...">
            ${P4.ui.dropdownHtml('m4g-cat', catOptions, viewState.category, 'التصنيف')}
            ${P4.ui.dropdownHtml('m4g-branch', brOptions, viewState.branch, 'الفرع')}
            ${P4.ui.dropdownHtml('m4g-state', stateOptions, viewState.state, 'الحالة')}
            ${P4.ui.dropdownHtml('m4g-curr', currOptions, viewState.currency, 'العملة')}
            ${hasFilters ? '<button type="button" class="m4a-btn is-sm is-ghost" id="m4gResetBtn">إعادة ضبط</button>' : ''}
          </div>
          <div class="m4g-toolbar-actions">
            <div class="m4g-view-toggle">
              <button type="button" class="m4g-view-btn${viewState.layout === 'table' ? ' is-active' : ''}" data-m4g-layout="table">جدول</button>
              <button type="button" class="m4g-view-btn${viewState.layout === 'cards' ? ' is-active' : ''}" data-m4g-layout="cards">بطاقات</button>
            </div>
            ${(!ctx || !ctx.actionsSlot) && enabled ? '<button type="button" class="m4a-btn is-primary" id="m4gAddFallback">+ مورد جديد</button>' : ''}
          </div>
        </div>
      `;

      let contentHtml = '';
      if (!filtered.length) {
        contentHtml = `<div class="m4g-empty">لا توجد سجلات موردين مطابقة للبحث أو التصفية الحالية.</div>`;
      } else if (viewState.layout === 'cards') {
        contentHtml = `<div class="m4g-cards">` + filtered.map(r => {
          const s = r.sup;
          return `
            <div class="m4g-card">
              <div class="m4g-card-head">
                <div>
                  <div class="m4g-sup-name">${esc(getSupName(s))}</div>
                  <div class="m4g-sup-sub" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px">
                    <span class="m4g-code">${esc(getSupCode(s))}</span>
                    ${renderStateBadge(getSupState(s))}
                    ${renderSlaBadge(r.sla)}
                  </div>
                </div>
                <button type="button" class="m4g-kebab-btn" data-m4-kebab data-m4g-kebab="${esc(s.id)}" title="خيارات">⋮</button>
              </div>
              <div class="m4g-card-meta">
                <div class="m4g-card-kv">
                  <span class="m4g-card-k">التصنيف</span>
                  <span class="m4g-card-v">${esc(P4.yemen.getCategoryLabel(s.category_id))}</span>
                </div>
                <div class="m4g-card-kv">
                  <span class="m4g-card-k">الفرع والمدينة</span>
                  <span class="m4g-card-v">${esc(P4.util.getBranchName(s.managing_unit_id))}${s.city ? ' · ' + esc(s.city) : ''}</span>
                </div>
                <div class="m4g-card-kv">
                  <span class="m4g-card-k">الهاتف</span>
                  <span class="m4g-card-v m4g-ltr">${esc(s.phone_e164 || '—')}</span>
                </div>
                <div class="m4g-card-kv">
                  <span class="m4g-card-k">العملة / أوامر العمل</span>
                  <span class="m4g-card-v">${esc(getSupCurr(s))} · ${esc(r.openWos.length)} مفتوح / ${esc(r.wos.length)}</span>
                </div>
              </div>
              <div class="m4g-bal-stack">
                <div class="m4g-bal-row"><span class="m4g-bal-lbl">مفتوح:</span>${P4.util.renderCurrencyChips(r.openBal)}</div>
                <div class="m4g-bal-row"><span class="m4g-bal-lbl">الإجمالي:</span>${P4.util.renderCurrencyChips(r.totalBal)}</div>
              </div>
              <div class="m4g-card-foot">
                <div style="display:flex;align-items:center;gap:6px">
                  <span class="m4g-card-k">حساب المستفيد:</span>
                  ${renderBenBadge(s.id, r.benStats)}
                </div>
                <span class="m4g-hint">السداد: ${esc(s.payment_terms_days != null ? s.payment_terms_days : 7)} يوم</span>
              </div>
            </div>
          `;
        }).join('') + `</div>`;
      } else {
        contentHtml = `
          <div class="m4g-table-card">
            <div class="m4g-table-wrap">
              <table class="m4g-table">
                <thead>
                  <tr>
                    <th>الرمز</th>
                    <th>المورد</th>
                    <th>التصنيف</th>
                    <th>الفرع / المدينة</th>
                    <th>الهاتف</th>
                    <th>العملة</th>
                    <th>أوامر العمل</th>
                    <th>الأرصدة (مفتوح / إجمالي)</th>
                    <th>SLA</th>
                    <th>المستفيد</th>
                    <th>الحالة</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.map(r => {
                    const s = r.sup;
                    return `
                      <tr>
                        <td><span class="m4g-code">${esc(getSupCode(s))}</span></td>
                        <td>
                          <div class="m4g-sup-name">${esc(getSupName(s))}</div>
                          <div class="m4g-sup-sub">${esc(s.contact_person || '—')}${s.portal_enabled ? ' · بوابة مفعّلة' : ''}</div>
                        </td>
                        <td>${esc(P4.yemen.getCategoryLabel(s.category_id))}</td>
                        <td>
                          <div>${esc(P4.util.getBranchName(s.managing_unit_id))}</div>
                          <div class="m4g-sup-sub">${esc(s.city || '—')}</div>
                        </td>
                        <td><span class="m4g-ltr">${esc(s.phone_e164 || '—')}</span></td>
                        <td><span class="m4g-badge is-info">${esc(getSupCurr(s))}</span></td>
                        <td>
                          <div style="font-weight:800">${esc(r.openWos.length)} <span style="font-weight:600;color:#64748b">مفتوح</span></div>
                          <div class="m4g-sup-sub">من ${esc(r.wos.length)} أمر</div>
                        </td>
                        <td>
                          <div class="m4g-bal-stack">
                            <div class="m4g-bal-row"><span class="m4g-bal-lbl">مفتوح</span>${P4.util.renderCurrencyChips(r.openBal)}</div>
                            <div class="m4g-bal-row"><span class="m4g-bal-lbl">إجمالي</span>${P4.util.renderCurrencyChips(r.totalBal)}</div>
                          </div>
                        </td>
                        <td>${renderSlaBadge(r.sla)}</td>
                        <td>${renderBenBadge(s.id, r.benStats)}</td>
                        <td>${renderStateBadge(getSupState(s))}</td>
                        <td>
                          <button type="button" class="m4g-kebab-btn" data-m4-kebab data-m4g-kebab="${esc(s.id)}" title="خيارات">⋮</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
            <div class="m4g-foot-count">عرض ${esc(filtered.length)} من ${esc(allSuppliers.length)} مورد</div>
          </div>
        `;
      }

      container.innerHTML = `<div class="m4g-wrap">${disabledBanner}${kpiHtml}${toolbarHtml}${contentHtml}</div>`;

      // Bind dropdowns
      P4.ui.bindDropdowns(container, {
        'm4g-cat': val => { viewState.category = val; draw(); },
        'm4g-branch': val => { viewState.branch = val; draw(); },
        'm4g-state': val => { viewState.state = val; draw(); },
        'm4g-curr': val => { viewState.currency = val; draw(); }
      });

      // Bind search input (preserves caret position)
      const searchEl = container.querySelector('#m4gSearchInput');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          viewState.search = searchEl.value;
          const pos = searchEl.selectionStart;
          draw();
          const next = container.querySelector('#m4gSearchInput');
          if (next) {
            next.focus();
            try { next.setSelectionRange(pos, pos); } catch (e) {}
          }
        });
      }

      // Bind reset button
      const resetBtn = container.querySelector('#m4gResetBtn');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          viewState.category = 'ALL';
          viewState.branch = 'ALL';
          viewState.state = 'ALL';
          viewState.currency = 'ALL';
          viewState.search = '';
          draw();
        });
      }

      // Bind fallback add button
      const addFb = container.querySelector('#m4gAddFallback');
      if (addFb) {
        addFb.addEventListener('click', () => openSupplierModal(null, draw));
      }

      // Bind layout toggle
      container.querySelectorAll('[data-m4g-layout]').forEach(btn => {
        btn.addEventListener('click', () => {
          viewState.layout = btn.getAttribute('data-m4g-layout') || 'table';
          draw();
        });
      });

      // Bind beneficiary verification badge deep-link -> #18 beneficiaries
      container.querySelectorAll('[data-m4g-ben]').forEach(btn => {
        btn.addEventListener('click', () => {
          const supId = btn.getAttribute('data-m4g-ben');
          P4.nav.openScreen('beneficiaries', { ownerId: supId, ownerKind: 'SUPPLIER' });
        });
      });

      // Bind kebab buttons
      container.querySelectorAll('[data-m4g-kebab]').forEach(btn => {
        btn.addEventListener('click', ev => {
          ev.stopPropagation();
          const supId = btn.getAttribute('data-m4g-kebab');
          const row = filtered.find(x => x.sup.id === supId);
          if (!row) return;
          openRowKebab(btn, row.sup, row.openWos.length);
        });
      });
    }

    paintActionsSlot();
    draw();
  }

  API.registerScreen(SCREEN_ID, renderSuppliers);
})(window);
