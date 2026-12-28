/*
 * MRASIM ERP — Phase 4 Module 04H: Beneficiaries & Four-Eyes Account Change Control
 * Screen #18: beneficiaries | CSS Prefix: m4h- | Style ID: #mrasim-mod-04h-style
 * Depends On: window.MRASIM, window.MRASIM_REGISTRY, window.MRASIM_P4
 * Build 46 + V46.3 Rules: Zero raw account digits, auto-masking, hash digest,
 * Four-Eyes maker/checker enforcement, atomic default per (entity, currency), A4 print.
 */
(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  const P4 = global.MRASIM_P4;
  if (!API || !REG || !P4) return;

  const STYLE_ID = 'mrasim-mod-04h-style';
  const SCREEN_ID = 'beneficiaries';

  const OWNER_KINDS = [
    { id: 'SUPPLIER', label: 'مورد', cls: 'is-info' },
    { id: 'OWNER', label: 'مالك', cls: 'is-purple' },
    { id: 'STAFF', label: 'موظف / فريق', cls: 'is-muted' }
  ];

  const BEN_STATES = {
    ACTIVE: { label: 'معتمد ونشط', cls: 'is-ok' },
    PENDING_APPROVAL: { label: 'بانتظار اعتماد الأعين الأربع', cls: 'is-warn' },
    REJECTED: { label: 'مرفوض', cls: 'is-danger' },
    RETURNED: { label: 'مُعاد للتصحيح', cls: 'is-warn' }
  };

  /* Module-level persistent view state */
  const view = {
    tab: 'registry', // 'registry' | 'queue'
    ownerKind: 'ALL',
    currency: 'ALL',
    channel: 'ALL',
    stateFilter: 'ALL',
    search: '',
    banner: null // { type: 'ok'|'danger'|'warn', text: '' }
  };

  /* =========================================================================
   * 1. SCOPED STYLES (m4h-* prefix only, zero unscoped .is-*)
   * ========================================================================= */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m4h-wrap { display: flex; flex-direction: column; gap: 14px; direction: rtl; }
      .m4h-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m4h-kpi-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
      .m4h-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
      .m4h-kpi.is-ok { border-inline-start: 4px solid #16a34a; }
      .m4h-kpi.is-warn { border-inline-start: 4px solid #d97706; }
      .m4h-kpi.is-info { border-inline-start: 4px solid #1e3a8a; }
      .m4h-kpi.is-purple { border-inline-start: 4px solid #7c3aed; }
      .m4h-kpi-label { font-size: 12px; color: var(--text-muted, #64748b); font-weight: 700; }
      .m4h-kpi-val { font-size: 22px; font-weight: 800; color: var(--text, #0f172a); font-variant-numeric: tabular-nums; line-height: 1.2; }
      .m4h-kpi-sub { font-size: 11.5px; color: var(--text-muted, #64748b); display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m4h-owner-pills, .m4h-curr-chips { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
      .m4h-chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 700; border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; font-variant-numeric: tabular-nums; }
      .m4h-chip.is-yer { background: #eff6ff; border-color: #bfdbfe; color: #1e40af; }
      .m4h-chip.is-sar { background: #f0fdf4; border-color: #bbf7d0; color: #166534; }
      .m4h-chip.is-usd { background: #faf5ff; border-color: #e9d5ff; color: #6b21a8; }
      .m4h-tabs { display: flex; flex-wrap: wrap; gap: 8px; border-bottom: 1px solid var(--border, #e2e8f0); padding-bottom: 10px; align-items: center; justify-content: space-between; }
      .m4h-tab-group { display: flex; flex-wrap: wrap; gap: 6px; }
      .m4h-tab { display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: 9px; font-size: 13px; font-weight: 700; cursor: pointer; border: 1px solid var(--border, #e2e8f0); background: var(--surface, #fff); color: var(--text-muted, #475569); font-family: inherit; transition: all .15s; }
      .m4h-tab:hover { background: var(--surface-alt, #f8fafc); }
      .m4h-tab.is-active { background: var(--primary, #1e3a8a); color: #fff; border-color: var(--primary, #1e3a8a); }
      .m4h-tab-count { padding: 1px 7px; border-radius: 999px; font-size: 11px; font-weight: 800; background: #e2e8f0; color: #334155; }
      .m4h-tab.is-active .m4h-tab-count { background: rgba(255,255,255,.22); color: #fff; }
      .m4h-tab-count.is-pending { background: #fef3c7; color: #92400e; }
      .m4h-filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
      .m4h-search { flex: 1; min-width: 210px; }
      .m4h-mask-box { display: inline-flex; align-items: center; gap: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; direction: ltr; unicode-bidi: embed; font-size: 12.5px; font-weight: 700; background: #f1f5f9; border: 1px solid #cbd5e1; color: #0f172a; padding: 3px 9px; border-radius: 7px; }
      .m4h-mask-box.is-cash { font-family: inherit; direction: rtl; background: #fefce8; border-color: #fde68a; color: #854d0e; }
      .m4h-hash { display: inline-flex; align-items: center; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; direction: ltr; font-size: 10.5px; color: #475569; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 6px; padding: 2px 7px; max-width: 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .m4h-ver { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 6px; font-size: 11px; font-weight: 800; background: #e0e7ff; color: #3730a3; direction: ltr; }
      .m4h-default-tag { display: inline-flex; align-items: center; gap: 3px; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #dcfce7; color: #166534; border: 1px solid #bbf7d0; }
      .m4h-actions { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
      .m4h-banner { padding: 10px 13px; border-radius: 10px; font-size: 12.5px; font-weight: 600; display: flex; align-items: center; justify-content: space-between; gap: 10px; border: 1px solid #bfdbfe; background: #eff6ff; color: #1e40af; }
      .m4h-banner.is-ok { border-color: #bbf7d0; background: #f0fdf4; color: #166534; }
      .m4h-banner.is-warn { border-color: #fde68a; background: #fffbeb; color: #92400e; }
      .m4h-banner.is-danger { border-color: #fecaca; background: #fef2f2; color: #991b1b; }
      .m4h-queue-list { display: flex; flex-direction: column; gap: 12px; }
      .m4h-qcard { border: 1px solid var(--border, #cbd5e1); border-radius: 13px; background: var(--surface, #fff); overflow: hidden; }
      .m4h-qcard.is-pending { border-inline-start: 4px solid #d97706; }
      .m4h-qcard-head { padding: 11px 14px; background: var(--surface-alt, #f8fafc); border-bottom: 1px solid var(--border, #e2e8f0); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
      .m4h-qcard-title { font-size: 13.5px; font-weight: 800; color: var(--text, #0f172a); }
      .m4h-qcard-meta { font-size: 11.5px; color: var(--text-muted, #64748b); display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
      .m4h-qcard-body { padding: 13px 14px; display: flex; flex-direction: column; gap: 11px; }
      .m4h-diff-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .m4h-diff-col { border: 1px solid var(--border, #e2e8f0); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
      .m4h-diff-col.is-before { background: #fef2f2; border-color: #fecaca; }
      .m4h-diff-col.is-after { background: #f0fdf4; border-color: #bbf7d0; }
      .m4h-diff-heading { font-size: 12px; font-weight: 800; }
      .m4h-diff-col.is-before .m4h-diff-heading { color: #991b1b; }
      .m4h-diff-col.is-after .m4h-diff-heading { color: #166534; }
      .m4h-diff-row { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; align-items: center; }
      .m4h-diff-row span:first-child { color: #475569; font-weight: 600; }
      .m4h-qcard-foot { padding: 10px 14px; border-top: 1px solid var(--border, #e2e8f0); background: #f8fafc; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
      .m4h-preview-card { border: 1px solid #bfdbfe; background: #eff6ff; border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
      .m4h-preview-label { font-size: 11.5px; font-weight: 800; color: #1e40af; }
      .m4h-sec-note { font-size: 11.5px; color: #475569; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 7px 10px; line-height: 1.5; }
      .m4h-history-head { font-size: 13px; font-weight: 800; color: #334155; margin: 14px 0 8px; }
      .m4h-cert { direction: rtl; color: #0f172a; font-family: inherit; padding: 8px; }
      .m4h-cert-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px double #1e3a8a; padding-bottom: 12px; margin-bottom: 16px; }
      .m4h-cert-title { font-size: 20px; font-weight: 800; color: #1e3a8a; margin: 0 0 4px; }
      .m4h-cert-sub { font-size: 12px; color: #475569; margin: 0; }
      .m4h-cert-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-bottom: 16px; }
      .m4h-cert-cell { border: 1px solid #cbd5e1; border-radius: 8px; padding: 9px 12px; background: #f8fafc; }
      .m4h-cert-cell-lbl { font-size: 11px; color: #64748b; font-weight: 700; margin-bottom: 3px; }
      .m4h-cert-cell-val { font-size: 13.5px; font-weight: 800; color: #0f172a; }
      .m4h-cert-seal { margin-top: 22px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; text-align: center; }
      .m4h-cert-sign { border-top: 1px dashed #64748b; padding-top: 8px; font-size: 12px; font-weight: 700; color: #334155; margin-top: 32px; }
      @media (max-width: 720px) {
        .m4h-diff-grid, .m4h-cert-grid, .m4h-cert-seal { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. HELPERS
   * ========================================================================= */
  const esc = P4.util.esc;

  function fmtDateTime(iso) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return String(iso);
      return d.toLocaleString('ar-YE', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return String(iso).slice(0, 16).replace('T', ' ');
    }
  }

  function ownerKindMeta(kind) {
    return OWNER_KINDS.find(k => k.id === kind) || { id: kind || 'SUPPLIER', label: kind || '—', cls: 'is-muted' };
  }

  function benStateMeta(state) {
    return BEN_STATES[state] || { label: state || '—', cls: 'is-muted' };
  }

  function currChipClass(c) {
    if (c === 'YER') return 'is-yer';
    if (c === 'SAR') return 'is-sar';
    if (c === 'USD') return 'is-usd';
    return '';
  }

  function shortHash(h) {
    const s = String(h || '');
    if (!s) return '—';
    return s.length > 20 ? (s.slice(0, 14) + '…' + s.slice(-4)) : s;
  }

  function getBeneficiaries() {
    return API.db.get('beneficiaries').filter(Boolean);
  }

  function getBenApprovals() {
    return API.db.get('approvals').filter(a => a && a.decision_kind === 'BENEFICIARY_CHANGE');
  }

  function getOwnerOptions(kind) {
    if (kind === 'SUPPLIER') {
      return P4.util.getSuppliers().map(s => ({
        value: s.id,
        label: (s.supplier_name || s.name || s.id) + (s.city ? ' — ' + s.city : ''),
        name: s.supplier_name || s.name || s.id,
        unitId: s.managing_unit_id || 'BR-SAN'
      }));
    }
    const users = P4.util.getUsers();
    if (kind === 'OWNER') {
      const owners = users.filter(u => u && u.role_id === 'OWNER');
      const pool = owners.length ? owners : users;
      return pool.map(u => ({
        value: u.id,
        label: (u.display_name || u.name || u.id) + ' (مالك)',
        name: u.display_name || u.name || u.id,
        unitId: u.unit_id || 'ORG-ROOT'
      }));
    }
    // STAFF
    const staff = users.filter(u => u && u.role_id !== 'OWNER');
    const pool = staff.length ? staff : users;
    return pool.map(u => ({
      value: u.id,
      label: (u.display_name || u.name || u.id) + (u.role_id ? ' (' + u.role_id + ')' : ''),
      name: u.display_name || u.name || u.id,
      unitId: u.unit_id || 'BR-SAN'
    }));
  }

  function setBanner(type, text) {
    view.banner = text ? { type: type || 'info', text } : null;
  }

  /* =========================================================================
   * 3. A4 ARABIC BENEFICIARY CERTIFICATE PRINT PREVIEW
   * ========================================================================= */
  function printBeneficiaryCertificate(ben) {
    if (!ben) return;
    const okMeta = ownerKindMeta(ben.owner_kind);
    const stMeta = benStateMeta(ben.state);
    const verifierName = ben.verified_by ? P4.util.getUserName(ben.verified_by) : 'معتمد ضمن التهيئة الأساسية / المراجعة المالية';
    const maskCls = ben.channel_id === 'CASH' ? 'm4h-mask-box is-cash' : 'm4h-mask-box';
    const html = `
      <div class="m4h-cert">
        <div class="m4h-cert-head">
          <div>
            <h1 class="m4h-cert-title">شهادة توثيق حساب مستفيد معتمد</h1>
            <p class="m4h-cert-sub">منظومة مراسيم لإدارة القاعات والمناسبات — ضوابط الأعين الأربع (V46.3)</p>
          </div>
          <div style="text-align:left;font-size:11.5px;color:#475569">
            <div><strong>المرجع:</strong> ${esc(ben.id)}</div>
            <div><strong>الإصدار:</strong> v${esc(ben.beneficiary_version || 1)}</div>
            <div><strong>تاريخ الطباعة:</strong> ${esc(fmtDateTime(P4.util.nowIso()))}</div>
          </div>
        </div>

        <div class="m4h-cert-grid">
          <div class="m4h-cert-cell">
            <div class="m4h-cert-cell-lbl">نوع المستفيد</div>
            <div class="m4h-cert-cell-val">${esc(okMeta.label)} (${esc(ben.owner_kind)})</div>
          </div>
          <div class="m4h-cert-cell">
            <div class="m4h-cert-cell-lbl">اسم الجهة / المستفيد</div>
            <div class="m4h-cert-cell-val">${esc(ben.owner_name || ben.owner_id)}</div>
          </div>
          <div class="m4h-cert-cell">
            <div class="m4h-cert-cell-lbl">اسم صاحب الحساب</div>
            <div class="m4h-cert-cell-val">${esc(ben.holder_name || '—')}</div>
          </div>
          <div class="m4h-cert-cell">
            <div class="m4h-cert-cell-lbl">الفرع / الوحدة الإدارية</div>
            <div class="m4h-cert-cell-val">${esc(P4.util.getBranchName(ben.unit_id))}</div>
          </div>
          <div class="m4h-cert-cell">
            <div class="m4h-cert-cell-lbl">قناة الصرف المعتمدة</div>
            <div class="m4h-cert-cell-val">${esc(ben.channel_name || P4.yemen.getChannelLabel(ben.channel_id))}</div>
          </div>
          <div class="m4h-cert-cell">
            <div class="m4h-cert-cell-lbl">العملة المعتمدة (معزولة)</div>
            <div class="m4h-cert-cell-val">${esc(ben.currency_code || 'YER')} ${ben.is_default ? '— حساب افتراضي ✓' : ''}</div>
          </div>
          <div class="m4h-cert-cell">
            <div class="m4h-cert-cell-lbl">الحساب / المحفظة (مُقنّع — دون أرقام خام)</div>
            <div class="m4h-cert-cell-val"><span class="${maskCls}">${esc(ben.account_mask || '—')}</span></div>
          </div>
          <div class="m4h-cert-cell">
            <div class="m4h-cert-cell-lbl">بصمة التحقق الرقمية (Account Hash)</div>
            <div class="m4h-cert-cell-val" style="font-family:monospace;direction:ltr;font-size:11.5px;word-break:break-all">${esc(ben.account_hash || '—')}</div>
          </div>
          <div class="m4h-cert-cell">
            <div class="m4h-cert-cell-lbl">حالة التوثيق</div>
            <div class="m4h-cert-cell-val">${esc(stMeta.label)}</div>
          </div>
          <div class="m4h-cert-cell">
            <div class="m4h-cert-cell-lbl">تاريخ آخر اعتماد / تحقق</div>
            <div class="m4h-cert-cell-val">${esc(ben.beneficiary_verified_at ? fmtDateTime(ben.beneficiary_verified_at) : 'لم يُعتمد بعد')}</div>
          </div>
          <div class="m4h-cert-cell" style="grid-column:1 / -1">
            <div class="m4h-cert-cell-lbl">المراجع / جهة الاعتماد (Checker)</div>
            <div class="m4h-cert-cell-val">${esc(verifierName)}</div>
          </div>
        </div>

        <div class="m4h-sec-note">
          تؤكد هذه الشهادة عدم عرض أو تخزين أي أرقام حسابات خام في السجلات المطبوعة أو واجهات النظام، ويُعتمد الصرف حصراً على مطابقة بصمة التحقق الرقمية وحالة الاعتماد الثنائي (Maker/Checker).
        </div>

        <div class="m4h-cert-seal">
          <div><div class="m4h-cert-sign">مُعدّ الطلب (Maker)</div></div>
          <div><div class="m4h-cert-sign">اعتماد المالية / المراجع (Checker)</div></div>
          <div><div class="m4h-cert-sign">ختم المنظومة والتوثيق</div></div>
        </div>
      </div>
    `;
    P4.ui.printHtml('شهادة توثيق مستفيد ' + ben.id, html);
  }

  /* =========================================================================
   * 4. MAKER FLOW: ADD / REQUEST BENEFICIARY CHANGE MODAL
   * ========================================================================= */
  function openBeneficiaryModal(existingBen, rerenderFn) {
    const isEdit = !!(existingBen && existingBen.id);
    const draft = {
      ownerKind: isEdit ? existingBen.owner_kind : 'SUPPLIER',
      ownerId: isEdit ? existingBen.owner_id : '',
      currency: isEdit ? existingBen.currency_code : 'YER',
      channelId: isEdit ? existingBen.channel_id : 'KURAIMI',
      holderName: isEdit ? (existingBen.holder_name || '') : '',
      rawAccount: '',
      note: ''
    };

    const ownerOpts = getOwnerOptions(draft.ownerKind);
    if (!draft.ownerId && ownerOpts.length) {
      draft.ownerId = ownerOpts[0].value;
      if (!draft.holderName) draft.holderName = ownerOpts[0].name;
    }

    const currOpts = P4.constants.CURRENCIES.map(c => ({ value: c, label: c }));
    const chOpts = P4.constants.CHANNELS.map(c => ({ value: c.id, label: c.label }));
    const kindOpts = OWNER_KINDS.map(k => ({ value: k.id, label: k.label }));

    const bodyHtml = `
      <div class="m4h-sec-note" style="margin-bottom:12px">
        سياسة صفر أرقام خام (V46.3): لا يُحفظ رقم الحساب أو المحفظة الخام إطلاقاً؛ يُولّد القناع الأمني وبصمة التحقق فوراً، ويُحوَّل السجل إلى <strong>طابور اعتماد الأعين الأربع</strong>.
      </div>
      ${isEdit ? `
        <div class="m4h-banner is-warn" style="margin-bottom:12px">
          <span>طلب تغيير للحساب الحالي <strong>${esc(existingBen.id)}</strong> — السابق: ${esc(existingBen.channel_name || P4.yemen.getChannelLabel(existingBen.channel_id))} / <span class="m4h-mask-box">${esc(existingBen.account_mask)}</span> (${esc(existingBen.currency_code)})</span>
        </div>
      ` : ''}
      <div class="m4a-form-grid">
        <div class="m4a-field">
          <label>نوع المستفيد</label>
          ${P4.ui.dropdownHtml('m4h_owner_kind', kindOpts, draft.ownerKind, 'اختر النوع')}
        </div>
        <div class="m4a-field">
          <label>الجهة / الشخص</label>
          <div id="m4hOwnerEntityWrap">${P4.ui.dropdownHtml('m4h_owner_id', ownerOpts, draft.ownerId, 'اختر المستفيد')}</div>
        </div>
        <div class="m4a-field">
          <label>العملة (معزولة لكل مستفيد)</label>
          ${P4.ui.dropdownHtml('m4h_currency', currOpts, draft.currency, 'اختر العملة')}
        </div>
        <div class="m4a-field">
          <label>قناة الصرف اليمنية</label>
          ${P4.ui.dropdownHtml('m4h_channel', chOpts, draft.channelId, 'اختر القناة')}
        </div>
        <div class="m4a-field is-full">
          <label>اسم صاحب الحساب لدى القناة</label>
          <input type="text" class="m4a-input" id="m4hHolderInput" value="${esc(draft.holderName)}" placeholder="مثال: مؤسسة الذوق الملكي للضيافة" />
        </div>
        <div class="m4a-field is-full" id="m4hRawWrap">
          <label>رقم الحساب / المحفظة (للتقنيع الفوري فقط — لن يُحفظ الخام)</label>
          <input type="text" class="m4a-input" id="m4hRawInput" style="direction:ltr;text-align:left" placeholder="أدخل رقم الحساب البنكي أو رقم المحفظة..." autocomplete="off" />
        </div>
        <div class="m4a-field is-full">
          <div class="m4h-preview-card">
            <div class="m4h-preview-label">معاينة فورية لما سيُحفظ ويُعرض فقط:</div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
              <span id="m4hPreviewMask" class="m4h-mask-box">${esc(P4.yemen.maskPayoutChannel(draft.channelId, ''))}</span>
              <span id="m4hPreviewHash" class="m4h-hash">SHA256-…</span>
            </div>
          </div>
        </div>
        <div class="m4a-field is-full">
          <label>مبرر الإضافة / التغيير (يظهر للمراجع في الأعين الأربع)</label>
          <textarea class="m4a-textarea" id="m4hNoteInput" placeholder="اذكر سبب إضافة الحساب أو طلب تغييره..."></textarea>
        </div>
      </div>
    `;

    const modal = P4.ui.modal({
      title: isEdit ? ('طلب تغيير حساب مستفيد: ' + existingBen.id) : 'إضافة / طلب تغيير حساب مستفيد',
      size: 'lg',
      bodyHtml,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: 'إرسال لاعتماد الأعين الأربع',
          primary: true,
          onClick: ({ setError, close }) => {
            const holder = String((modal.root.querySelector('#m4hHolderInput') || {}).value || '').trim();
            const rawVal = String((modal.root.querySelector('#m4hRawInput') || {}).value || '').trim();
            const note = String((modal.root.querySelector('#m4hNoteInput') || {}).value || '').trim();

            if (!draft.ownerId) return setError('اختر الجهة أو الشخص المستفيد.');
            if (!holder) return setError('أدخل اسم صاحب الحساب.');
            if (draft.channelId !== 'CASH' && rawVal.replace(/\s+/g, '').length < 4) {
              return setError('أدخل 4 خانات على الأقل لرقم الحساب أو المحفظة لتوليد القناع الأمني.');
            }

            const curOpts = getOwnerOptions(draft.ownerKind);
            const chosenOwner = curOpts.find(o => o.value === draft.ownerId) || { name: draft.ownerId, unitId: 'BR-SAN' };
            const masked = P4.yemen.maskPayoutChannel(draft.channelId, rawVal);
            const digest = P4.yemen.hashRef(draft.channelId + '|' + rawVal + '|' + holder);
            const chLabel = P4.yemen.getChannelLabel(draft.channelId);

            const bens = API.db.get('beneficiaries').slice();
            let benId = isEdit ? existingBen.id : ('BEN-' + String(Date.now()).slice(-6) + Math.floor(Math.random() * 9));
            if (bens.some(x => x && x.id === benId) && !isEdit) benId = P4.util.uid('BEN');

            const fromChannel = isEdit ? (existingBen.channel_name || P4.yemen.getChannelLabel(existingBen.channel_id)) : '— (حساب جديد)';
            const fromMask = isEdit ? existingBen.account_mask : '—';
            const fromCurrency = isEdit ? existingBen.currency_code : '—';

            const reqRes = P4.ops.requestApproval(
              'BENEFICIARY_CHANGE',
              {
                entity_type: 'BENEFICIARY',
                entity_id: benId,
                entity_ref: benId,
                unit_id: (isEdit ? existingBen.unit_id : chosenOwner.unitId) || 'BR-SAN'
              },
              {
                title: (isEdit ? 'طلب تغيير حساب ' : 'طلب اعتماد حساب جديد ') + chosenOwner.name + ' (' + chLabel + ' ' + draft.currency + ')',
                channel_id: draft.channelId,
                holder_name: holder,
                currency_code: draft.currency,
                raw_account: draft.channelId === 'CASH' ? '' : rawVal,
                from_channel: fromChannel,
                from_mask: fromMask,
                from_currency: fromCurrency,
                owner_kind: draft.ownerKind,
                owner_id: draft.ownerId,
                owner_name: chosenOwner.name,
                note: note || (isEdit ? 'طلب تحديث بيانات حساب الصرف' : 'إضافة حساب مستفيد جديد')
              }
            );

            if (!reqRes.ok) return setError(reqRes.error || 'تعذر إنشاء طلب الاعتماد.');

            const pendingDiff = {
              from_channel: fromChannel,
              from_mask: fromMask,
              from_currency: fromCurrency,
              to_channel: chLabel,
              to_mask: masked,
              to_currency: draft.currency,
              approval_id: reqRes.approval.id
            };

            if (isEdit) {
              const idx = bens.findIndex(x => x && x.id === existingBen.id);
              if (idx !== -1) {
                bens[idx] = Object.assign({}, bens[idx], {
                  state: 'PENDING_APPROVAL',
                  pending_change: pendingDiff
                });
              }
            } else {
              bens.unshift({
                id: benId,
                owner_kind: draft.ownerKind,
                owner_id: draft.ownerId,
                owner_name: chosenOwner.name,
                unit_id: chosenOwner.unitId || 'BR-SAN',
                currency_code: draft.currency,
                channel_id: draft.channelId,
                channel_name: chLabel,
                holder_name: holder,
                account_mask: masked,
                account_hash: digest,
                is_default: false,
                beneficiary_version: 1,
                beneficiary_verified_at: null,
                state: 'PENDING_APPROVAL',
                pending_change: pendingDiff
              });
            }
            API.db.set('beneficiaries', bens);
            P4.logAudit('BENEFICIARY_CHANGE_SUBMITTED', benId, `رفع طلب ${reqRes.approval.id} لتغيير حساب ${chosenOwner.name} (${masked})`);
            view.tab = 'queue';
            setBanner('ok', `تم إرسال الطلب ${reqRes.approval.id} إلى طابور اعتماد الأعين الأربع بنجاح (تم حفظ القناع الأمني فقط دون أي أرقام خام).`);
            close();
            if (typeof rerenderFn === 'function') rerenderFn();
          }
        }
      ]
    });

    const rawInput = modal.root.querySelector('#m4hRawInput');
    const rawWrap = modal.root.querySelector('#m4hRawWrap');
    const holderInput = modal.root.querySelector('#m4hHolderInput');
    const previewMask = modal.root.querySelector('#m4hPreviewMask');
    const previewHash = modal.root.querySelector('#m4hPreviewHash');

    function updatePreview() {
      const isCash = draft.channelId === 'CASH';
      if (rawWrap) rawWrap.style.display = isCash ? 'none' : '';
      const rawVal = isCash ? '' : String((rawInput && rawInput.value) || '');
      const hName = String((holderInput && holderInput.value) || '');
      const masked = P4.yemen.maskPayoutChannel(draft.channelId, rawVal);
      if (previewMask) {
        previewMask.textContent = masked;
        previewMask.className = isCash ? 'm4h-mask-box is-cash' : 'm4h-mask-box';
      }
      if (previewHash) {
        const digest = (isCash || rawVal.trim()) ? P4.yemen.hashRef(draft.channelId + '|' + rawVal.trim() + '|' + hName.trim()) : 'SHA256-…';
        previewHash.textContent = digest;
      }
    }

    function bindEntityDropdown() {
      const wrap = modal.root.querySelector('#m4hOwnerEntityWrap');
      if (!wrap) return;
      const opts = getOwnerOptions(draft.ownerKind);
      if (!opts.some(o => o.value === draft.ownerId)) {
        draft.ownerId = opts.length ? opts[0].value : '';
        if (holderInput && !isEdit) {
          holderInput.value = opts.length ? opts[0].name : '';
        }
      }
      wrap.innerHTML = P4.ui.dropdownHtml('m4h_owner_id', opts, draft.ownerId, 'اختر المستفيد');
      P4.ui.bindDropdowns(wrap, {
        m4h_owner_id(val) {
          draft.ownerId = val;
          const found = opts.find(o => o.value === val);
          if (found && holderInput && !isEdit) holderInput.value = found.name;
          updatePreview();
        }
      });
    }

    P4.ui.bindDropdowns(modal.root, {
      m4h_owner_kind(val) {
        draft.ownerKind = val;
        bindEntityDropdown();
      },
      m4h_owner_id(val) {
        draft.ownerId = val;
        const opts = getOwnerOptions(draft.ownerKind);
        const found = opts.find(o => o.value === val);
        if (found && holderInput && !isEdit) holderInput.value = found.name;
        updatePreview();
      },
      m4h_currency(val) {
        draft.currency = val;
        updatePreview();
      },
      m4h_channel(val) {
        draft.channelId = val;
        updatePreview();
      }
    });

    if (rawInput) rawInput.addEventListener('input', updatePreview);
    if (holderInput) holderInput.addEventListener('input', updatePreview);
    updatePreview();
  }

  /* =========================================================================
   * 5. CHECKER FLOW: RETURN / REJECT REASON MODAL
   * ========================================================================= */
  function openDecisionNoteModal(approval, decision, rerenderFn) {
    const isReturn = decision === 'RETURNED';
    const title = isReturn ? 'إعادة طلب تغيير المستفيد للتصحيح' : 'رفض طلب تغيير المستفيد';
    const modal = P4.ui.modal({
      title: `${title} (${approval.id})`,
      size: 'sm',
      bodyHtml: `
        <p style="margin:0 0 10px;font-size:13px;color:#334155">
          الملاحظة إلزامية عند ${isReturn ? 'إعادة الطلب للتصحيح' : 'رفض الطلب'} وفق ضوابط الأعين الأربع.
        </p>
        <div class="m4a-field">
          <label>سبب ${isReturn ? 'الإعادة' : 'الرفض'}</label>
          <textarea class="m4a-textarea" id="m4hDecisionNote" placeholder="اكتب السبب بوضوح..."></textarea>
        </div>
      `,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: isReturn ? 'تأكيد الإعادة' : 'تأكيد الرفض',
          danger: !isReturn,
          primary: isReturn,
          onClick: ({ setError, close }) => {
            const note = String((modal.root.querySelector('#m4hDecisionNote') || {}).value || '').trim();
            if (!note) return setError('أدخل سبب الرفض أو الإعادة.');
            const res = P4.ops.decideApproval(approval.id, decision, {
              note,
              expectedRowVersion: approval.row_version
            });
            if (!res.ok) return setError(res.error || 'تعذر تنفيذ القرار.');
            setBanner(isReturn ? 'warn' : 'danger', `تم تسجيل قرار ${isReturn ? 'إعادة للتصحيح' : 'الرفض'} على الطلب ${approval.id}.`);
            close();
            if (typeof rerenderFn === 'function') rerenderFn();
          }
        }
      ]
    });
  }

  /* =========================================================================
   * 6. RENDERING SUB-SECTIONS
   * ========================================================================= */
  function renderKpiStrip(bens, approvals) {
    const activeCount = bens.filter(b => b.state === 'ACTIVE').length;
    const pendingBenCount = bens.filter(b => b.state === 'PENDING_APPROVAL').length;
    const pendingAprCount = approvals.filter(a => a.state === 'PENDING').length;

    const byOwner = { SUPPLIER: 0, OWNER: 0, STAFF: 0 };
    const byCurr = { YER: 0, SAR: 0, USD: 0 };
    bens.forEach(b => {
      if (byOwner[b.owner_kind] != null) byOwner[b.owner_kind]++;
      if (byCurr[b.currency_code] != null) byCurr[b.currency_code]++;
    });

    return `
      <div class="m4h-kpi-strip">
        <div class="m4h-kpi is-ok">
          <div class="m4h-kpi-label">الحسابات الموثقة والنشطة (ACTIVE)</div>
          <div class="m4h-kpi-val">${activeCount}</div>
          <div class="m4h-kpi-sub">إجمالي السجل: ${bens.length} حساب مُقنّع</div>
        </div>
        <div class="m4h-kpi is-warn">
          <div class="m4h-kpi-label">بانتظار اعتماد الأعين الأربع</div>
          <div class="m4h-kpi-val">${pendingAprCount}</div>
          <div class="m4h-kpi-sub">حسابات قيد المراجعة: ${pendingBenCount}</div>
        </div>
        <div class="m4h-kpi is-info">
          <div class="m4h-kpi-label">الحسابات حسب نوع المستفيد</div>
          <div class="m4h-owner-pills" style="margin-top:4px">
            <span class="m4h-chip">موردون: ${byOwner.SUPPLIER}</span>
            <span class="m4h-chip">ملاك: ${byOwner.OWNER}</span>
            <span class="m4h-chip">موظفون: ${byOwner.STAFF}</span>
          </div>
          <div class="m4h-kpi-sub">SUPPLIER / OWNER / STAFF</div>
        </div>
        <div class="m4h-kpi is-purple">
          <div class="m4h-kpi-label">توزيع الحسابات حسب العملة</div>
          <div class="m4h-curr-chips" style="margin-top:4px">
            <span class="m4h-chip is-yer">YER: ${byCurr.YER}</span>
            <span class="m4h-chip is-sar">SAR: ${byCurr.SAR}</span>
            <span class="m4h-chip is-usd">USD: ${byCurr.USD}</span>
          </div>
          <div class="m4h-kpi-sub">عزل تام لكل (جهة، عملة)</div>
        </div>
      </div>
    `;
  }

  function renderRegistryTab(bens) {
    const q = P4.util.normalizeArabic(view.search);
    const filtered = bens.filter(b => {
      if (view.ownerKind !== 'ALL' && b.owner_kind !== view.ownerKind) return false;
      if (view.currency !== 'ALL' && b.currency_code !== view.currency) return false;
      if (view.channel !== 'ALL' && b.channel_id !== view.channel) return false;
      if (view.stateFilter !== 'ALL' && b.state !== view.stateFilter) return false;
      if (q) {
        const hay = P4.util.normalizeArabic([
          b.id, b.owner_id, b.owner_name, b.holder_name, b.channel_name, b.account_mask, b.account_hash, b.currency_code
        ].join(' '));
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const ownerOpts = [{ value: 'ALL', label: 'كل الأنواع' }].concat(OWNER_KINDS.map(k => ({ value: k.id, label: k.label })));
    const currOpts = [{ value: 'ALL', label: 'كل العملات' }].concat(P4.constants.CURRENCIES.map(c => ({ value: c, label: c })));
    const chOpts = [{ value: 'ALL', label: 'كل القنوات' }].concat(P4.constants.CHANNELS.map(c => ({ value: c.id, label: c.label })));
    const stOpts = [
      { value: 'ALL', label: 'كل الحالات' },
      { value: 'ACTIVE', label: 'معتمد ونشط' },
      { value: 'PENDING_APPROVAL', label: 'بانتظار الاعتماد' },
      { value: 'REJECTED', label: 'مرفوض' }
    ];

    return `
      <div class="m4h-filters">
        <input type="text" class="m4a-input m4h-search" id="m4hSearchInput" value="${esc(view.search)}" placeholder="بحث باسم المستفيد، المرجع، القناة، أو البصمة..." />
        ${P4.ui.dropdownHtml('m4h_flt_owner', ownerOpts, view.ownerKind, 'كل الأنواع')}
        ${P4.ui.dropdownHtml('m4h_flt_curr', currOpts, view.currency, 'كل العملات')}
        ${P4.ui.dropdownHtml('m4h_flt_ch', chOpts, view.channel, 'كل القنوات')}
        ${P4.ui.dropdownHtml('m4h_flt_state', stOpts, view.stateFilter, 'كل الحالات')}
      </div>
      <div class="m4a-table-wrap">
        <table class="m4a-table">
          <thead>
            <tr>
              <th>المستفيد والمرجع</th>
              <th>النوع</th>
              <th>القناة اليمنية</th>
              <th>الحساب المُقنّع / البصمة</th>
              <th>العملة</th>
              <th>الإصدار والتوثيق</th>
              <th>الحالة</th>
              <th>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.length ? filtered.map(b => {
              const ok = ownerKindMeta(b.owner_kind);
              const st = benStateMeta(b.state);
              const isCash = b.channel_id === 'CASH';
              return `
                <tr>
                  <td>
                    <div style="font-weight:800;color:#0f172a">${esc(b.owner_name || b.owner_id)}</div>
                    <div style="font-size:11.5px;color:#64748b">${esc(b.holder_name || '—')} · <span class="m4a-ltr">${esc(b.id)}</span></div>
                  </td>
                  <td><span class="m4a-badge ${ok.cls}">${esc(ok.label)}</span></td>
                  <td>
                    <div style="font-weight:700">${esc(b.channel_name || P4.yemen.getChannelLabel(b.channel_id))}</div>
                    <div style="font-size:11px;color:#64748b">${esc(P4.util.getBranchName(b.unit_id))}</div>
                  </td>
                  <td>
                    <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start">
                      <span class="m4h-mask-box${isCash ? ' is-cash' : ''}">${esc(b.account_mask || '—')}</span>
                      <span class="m4h-hash" title="${esc(b.account_hash || '')}">${esc(shortHash(b.account_hash))}</span>
                    </div>
                  </td>
                  <td>
                    <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start">
                      <span class="m4h-chip ${currChipClass(b.currency_code)}">${esc(b.currency_code || 'YER')}</span>
                      ${b.is_default ? '<span class="m4h-default-tag">افتراضي ✓</span>' : ''}
                    </div>
                  </td>
                  <td>
                    <div style="display:flex;flex-direction:column;gap:3px;align-items:flex-start">
                      <span class="m4h-ver">v${esc(b.beneficiary_version || 1)}</span>
                      <span style="font-size:11px;color:#64748b">${esc(b.beneficiary_verified_at ? fmtDateTime(b.beneficiary_verified_at) : 'غير موثّق بعد')}</span>
                    </div>
                  </td>
                  <td><span class="m4a-badge ${st.cls}">${esc(st.label)}</span></td>
                  <td>
                    <div class="m4h-actions">
                      ${b.state === 'ACTIVE' && !b.is_default ? `<button type="button" class="m4a-btn is-sm is-success" data-m4h-default="${esc(b.id)}">تعيين كافتراضي</button>` : ''}
                      <button type="button" class="m4a-btn is-sm" data-m4h-edit="${esc(b.id)}">طلب تغيير</button>
                      <button type="button" class="m4a-btn is-sm is-primary" data-m4h-print="${esc(b.id)}">طباعة شهادة توثيق مستفيد A4</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('') : `<tr><td colspan="8" class="m4a-empty">لا توجد حسابات مستفيدين مطابقة لمعايير التصفية الحالية.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderApprovalCard(a, bensMap) {
    const pl = a.payload || {};
    const ben = bensMap.get(a.target_id) || bensMap.get(a.entity_ref) || null;
    const isPending = a.state === 'PENDING';
    const beforeChannel = pl.from_channel || (ben && ben.pending_change && ben.pending_change.from_channel) || (ben ? (ben.channel_name || P4.yemen.getChannelLabel(ben.channel_id)) : '—');
    const beforeMask = pl.from_mask || (ben && ben.pending_change && ben.pending_change.from_mask) || (ben ? ben.account_mask : '—');
    const beforeCurr = pl.from_currency || (ben && ben.pending_change && ben.pending_change.from_currency) || (ben ? ben.currency_code : '—');

    const afterChannel = P4.yemen.getChannelLabel(pl.channel_id) || (ben && ben.channel_name) || '—';
    const afterMask = pl.account_mask || (ben && ben.account_mask) || '—';
    const afterCurr = pl.currency_code || a.currency_code || 'YER';
    const afterHash = pl.account_hash || (ben && ben.account_hash) || '';

    const actor = P4.util.currentActor();
    const isSameMaker = a.maker_user_id === actor.userId || (a.maker_role === actor.roleId && actor.roleId !== 'OWNER');

    const stateBadge = a.state === 'PENDING'
      ? '<span class="m4a-badge is-warn">بانتظار القرار</span>'
      : (a.state === 'APPROVED'
        ? '<span class="m4a-badge is-ok">معتمد ✓</span>'
        : (a.state === 'RETURNED'
          ? '<span class="m4a-badge is-warn">مُعاد للتصحيح</span>'
          : '<span class="m4a-badge is-danger">مرفوض</span>'));

    return `
      <div class="m4h-qcard${isPending ? ' is-pending' : ''}">
        <div class="m4h-qcard-head">
          <div>
            <div class="m4h-qcard-title">${esc(a.title || a.id)}</div>
            <div class="m4h-qcard-meta">
              <span>المرجع: <strong class="m4a-ltr">${esc(a.id)}</strong></span>
              <span>المستفيد: <strong class="m4a-ltr">${esc(a.target_id || a.entity_ref || '—')}</strong></span>
              <span>مُعدّ الطلب (Maker): <strong>${esc(a.maker_name || a.maker_user_id)}</strong> (${esc(a.maker_role || '—')})</span>
              <span>التاريخ: ${esc(fmtDateTime(a.created_at))}</span>
            </div>
          </div>
          ${stateBadge}
        </div>
        <div class="m4h-qcard-body">
          <div class="m4h-diff-grid">
            <div class="m4h-diff-col is-before">
              <div class="m4h-diff-heading">قبل (Before)</div>
              <div class="m4h-diff-row"><span>القناة</span><strong>${esc(beforeChannel)}</strong></div>
              <div class="m4h-diff-row"><span>الحساب المُقنّع</span><span class="m4h-mask-box">${esc(beforeMask)}</span></div>
              <div class="m4h-diff-row"><span>العملة</span><span class="m4h-chip">${esc(beforeCurr)}</span></div>
            </div>
            <div class="m4h-diff-col is-after">
              <div class="m4h-diff-heading">بعد (After)</div>
              <div class="m4h-diff-row"><span>القناة</span><strong>${esc(afterChannel)}</strong></div>
              <div class="m4h-diff-row"><span>الحساب المُقنّع</span><span class="m4h-mask-box${pl.channel_id === 'CASH' ? ' is-cash' : ''}">${esc(afterMask)}</span></div>
              <div class="m4h-diff-row"><span>العملة</span><span class="m4h-chip ${currChipClass(afterCurr)}">${esc(afterCurr)}</span></div>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:12px;color:#475569">
            <span>بصمة الحساب الجديد: <span class="m4h-hash" title="${esc(afterHash)}">${esc(shortHash(afterHash))}</span></span>
            ${a.note ? `<span>ملاحظة المُعدّ: <strong>${esc(a.note)}</strong></span>` : ''}
          </div>
          ${isPending && isSameMaker ? `
            <div class="m4h-banner is-warn">
              <span>تنبيه الأعين الأربع: أنت مُعدّ هذا الطلب (${esc(actor.userName)}). سيؤدي النقر على الاعتماد إلى تطبيق قيد 403 ما لم يتحقق الفصل بين المُعدّ والمراجع.</span>
            </div>
          ` : ''}
          ${!isPending && a.decided_by_name ? `
            <div style="font-size:12px;color:#334155">
              البَتّ بواسطة: <strong>${esc(a.decided_by_name)}</strong> (${esc(a.decided_by_role || '')}) — ${esc(fmtDateTime(a.decided_at))}
              ${a.decision_note ? ` | الملاحظة: <em>${esc(a.decision_note)}</em>` : ''}
            </div>
          ` : ''}
        </div>
        <div class="m4h-qcard-foot">
          <div style="font-size:11.5px;color:#64748b">
            قاعدة الصلاحية: ${esc(a.reviewer_role || 'FINANCE')} ≠ ${esc(a.maker_role || 'MAKER')} | رقم النسخة: v${esc(a.row_version || 1)}
          </div>
          <div class="m4h-actions">
            ${ben ? `<button type="button" class="m4a-btn is-sm" data-m4h-print="${esc(ben.id)}">طباعة شهادة توثيق مستفيد A4</button>` : ''}
            ${isPending ? `
              <button type="button" class="m4a-btn is-sm is-success" data-m4h-approve="${esc(a.id)}">اعتماد التغيير</button>
              <button type="button" class="m4a-btn is-sm is-warn" data-m4h-return="${esc(a.id)}">إعادة للتصحيح</button>
              <button type="button" class="m4a-btn is-sm is-danger" data-m4h-reject="${esc(a.id)}">رفض</button>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function renderQueueTab(bens, approvals) {
    const bensMap = new Map(bens.map(b => [b.id, b]));
    const pending = approvals.filter(a => a.state === 'PENDING');
    const decided = approvals.filter(a => a.state !== 'PENDING').slice(0, 10);

    return `
      <div class="m4h-queue-list">
        ${pending.length
          ? pending.map(a => renderApprovalCard(a, bensMap)).join('')
          : '<div class="m4a-empty">لا توجد طلبات تغيير مستفيدين معلّقة في طابور الأعين الأربع حالياً.</div>'}
      </div>
      ${decided.length ? `
        <div class="m4h-history-head">سجل القرارات السابقة (${decided.length})</div>
        <div class="m4h-queue-list">
          ${decided.map(a => renderApprovalCard(a, bensMap)).join('')}
        </div>
      ` : ''}
    `;
  }

  /* =========================================================================
   * 7. MAIN SCREEN RENDER ENTRYPOINT
   * ========================================================================= */
  function renderBeneficiaries(a, b) {
    injectStyles();
    const ctx = (a && a.mount)
      ? a
      : Object.assign({}, b || {}, {
          mount: a || document.getElementById('screenMount'),
          actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions')
        });
    if (!ctx.mount) return;

    // Apply deep-link filter from Screen #17 (suppliers) or notifications
    const navFilter = P4.nav.consumeNavFilter(SCREEN_ID);
    if (navFilter) {
      if (navFilter.tab === 'queue' || navFilter.tab === 'registry') view.tab = navFilter.tab;
      if (navFilter.ownerKind) view.ownerKind = navFilter.ownerKind;
      if (navFilter.currency) view.currency = navFilter.currency;
      if (navFilter.channel) view.channel = navFilter.channel;
      if (navFilter.state) view.stateFilter = navFilter.state;
      if (navFilter.search != null) view.search = String(navFilter.search);
      else if (navFilter.ownerId) view.search = String(navFilter.ownerId);
      else if (navFilter.supplierId) {
        view.ownerKind = 'SUPPLIER';
        view.search = String(navFilter.supplierId);
      }
    }

    const rerender = () => renderBeneficiaries(ctx);

    if (ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = '<button type="button" class="m4a-btn is-primary" id="m4hAddBtn">+ إضافة / طلب تغيير حساب مستفيد</button>';
      const addBtn = ctx.actionsSlot.querySelector('#m4hAddBtn');
      if (addBtn) addBtn.addEventListener('click', () => openBeneficiaryModal(null, rerender));
    }

    const bens = getBeneficiaries();
    const approvals = getBenApprovals();
    const pendingCount = approvals.filter(x => x.state === 'PENDING').length;

    ctx.mount.innerHTML = `
      <div class="m4h-wrap">
        ${view.banner ? `
          <div class="m4h-banner is-${esc(view.banner.type || 'info')}">
            <span>${esc(view.banner.text)}</span>
            <button type="button" class="m4a-btn is-sm is-ghost" id="m4hCloseBanner">✕</button>
          </div>
        ` : ''}

        ${renderKpiStrip(bens, approvals)}

        <div class="m4h-card">
          <div class="m4h-tabs">
            <div class="m4h-tab-group">
              <button type="button" class="m4h-tab${view.tab === 'registry' ? ' is-active' : ''}" data-m4h-tab="registry">
                سجل حسابات المستفيدين
                <span class="m4h-tab-count">${bens.length}</span>
              </button>
              <button type="button" class="m4h-tab${view.tab === 'queue' ? ' is-active' : ''}" data-m4h-tab="queue">
                طابور اعتماد الأعين الأربع (BENEFICIARY_CHANGE)
                <span class="m4h-tab-count${pendingCount ? ' is-pending' : ''}">${pendingCount}</span>
              </button>
            </div>
            <span class="m4h-chip">صفر أرقام خام · تشفير قناع وبصمة SHA256</span>
          </div>

          <div style="margin-top:12px">
            ${view.tab === 'registry' ? renderRegistryTab(bens) : renderQueueTab(bens, approvals)}
          </div>
        </div>
      </div>
    `;

    // Banner close
    const closeBannerBtn = ctx.mount.querySelector('#m4hCloseBanner');
    if (closeBannerBtn) closeBannerBtn.addEventListener('click', () => { view.banner = null; rerender(); });

    // Tab switching
    ctx.mount.querySelectorAll('[data-m4h-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        view.tab = btn.getAttribute('data-m4h-tab') || 'registry';
        rerender();
      });
    });

    // Registry filters
    if (view.tab === 'registry') {
      const searchEl = ctx.mount.querySelector('#m4hSearchInput');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          view.search = searchEl.value;
          const pos = searchEl.selectionStart;
          rerender();
          const next = ctx.mount.querySelector('#m4hSearchInput');
          if (next) {
            next.focus();
            try { next.setSelectionRange(pos, pos); } catch (e) {}
          }
        });
      }
      P4.ui.bindDropdowns(ctx.mount, {
        m4h_flt_owner(v) { view.ownerKind = v || 'ALL'; rerender(); },
        m4h_flt_curr(v) { view.currency = v || 'ALL'; rerender(); },
        m4h_flt_ch(v) { view.channel = v || 'ALL'; rerender(); },
        m4h_flt_state(v) { view.stateFilter = v || 'ALL'; rerender(); }
      });
    }

    // Set Default Beneficiary
    ctx.mount.querySelectorAll('[data-m4h-default]').forEach(btn => {
      btn.addEventListener('click', () => {
        const benId = btn.getAttribute('data-m4h-default');
        const res = P4.ops.setDefaultBeneficiary(benId);
        if (!res.ok) setBanner('danger', res.error || 'تعذر تعيين الحساب كافتراضي.');
        else setBanner('ok', `تم تعيين الحساب ${benId} كحساب صرف افتراضي لعملة ${res.beneficiary.currency_code}.`);
        rerender();
      });
    });

    // Request Change (Edit existing)
    ctx.mount.querySelectorAll('[data-m4h-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const benId = btn.getAttribute('data-m4h-edit');
        const target = getBeneficiaries().find(x => x.id === benId);
        if (target) openBeneficiaryModal(target, rerender);
      });
    });

    // Print A4 Beneficiary Certificate
    ctx.mount.querySelectorAll('[data-m4h-print]').forEach(btn => {
      btn.addEventListener('click', () => {
        const benId = btn.getAttribute('data-m4h-print');
        const target = getBeneficiaries().find(x => x.id === benId);
        if (target) printBeneficiaryCertificate(target);
      });
    });

    // Four-Eyes Queue Approve
    ctx.mount.querySelectorAll('[data-m4h-approve]').forEach(btn => {
      btn.addEventListener('click', () => {
        const apId = btn.getAttribute('data-m4h-approve');
        const ap = getBenApprovals().find(x => x.id === apId);
        if (!ap) return;
        const res = P4.ops.decideApproval(ap.id, 'APPROVED', {
          note: 'اعتماد تغيير حساب المستفيد بعد التحقق من المطابقة',
          expectedRowVersion: ap.row_version
        });
        if (!res.ok) {
          setBanner('danger', res.error || 'يتطلب تغيير المستفيد موافقة مستخدم آخر.');
        } else {
          setBanner('ok', `تم اعتماد التغيير ${ap.id} بنجاح وترقية رقم الإصدار وتوثيق تاريخ الاعتماد.`);
        }
        rerender();
      });
    });

    // Four-Eyes Queue Return / Reject
    ctx.mount.querySelectorAll('[data-m4h-return]').forEach(btn => {
      btn.addEventListener('click', () => {
        const apId = btn.getAttribute('data-m4h-return');
        const ap = getBenApprovals().find(x => x.id === apId);
        if (ap) openDecisionNoteModal(ap, 'RETURNED', rerender);
      });
    });

    ctx.mount.querySelectorAll('[data-m4h-reject]').forEach(btn => {
      btn.addEventListener('click', () => {
        const apId = btn.getAttribute('data-m4h-reject');
        const ap = getBenApprovals().find(x => x.id === apId);
        if (ap) openDecisionNoteModal(ap, 'REJECTED', rerender);
      });
    });
  }

  injectStyles();
  API.registerScreen(SCREEN_ID, renderBeneficiaries);
})(window);
