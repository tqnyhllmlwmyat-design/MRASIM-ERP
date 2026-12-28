/*
 * MRASIM ERP — Phase 4 Module 04E: Screen #15 Readiness & Handover Checklists
 * Screen ID: readiness-handover | CSS Prefix: m4e- | Style ID: mrasim-mod-04e-style
 * Build 46 Rules + V46.3 Damage & Deposit Settlement Upgrade | Clean Arabic RTL
 */
(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P4 = global.MRASIM_P4;
  if (!API || !P4) return;

  const SCREEN_ID = 'readiness-handover';
  const STYLE_ID = 'mrasim-mod-04e-style';
  const WORK_KINDS = {
    READINESS_CHECK: {
      id: 'READINESS_CHECK',
      stage: 'START',
      label: 'فحص الجاهزية قبل البدء',
      shortLabel: 'فحص الجاهزية',
      code: 'READINESS_CHECK',
      defaultTitle: 'محضر فحص الجاهزية قبل البدء'
    },
    HANDOVER_CHECK: {
      id: 'HANDOVER_CHECK',
      stage: 'CLOSE',
      label: 'فحص التسليم بعد الحفل',
      shortLabel: 'فحص التسليم',
      code: 'HANDOVER_CHECK',
      defaultTitle: 'محضر فحص التسليم والاستلام بعد الحفل'
    }
  };

  const PRESET_TEMPLATES = {
    READINESS_CHECK: [
      { key: 'rd_clean', description: 'فحص نظافة القاعة والمقاعد والمنصة الرئيسية وتعقيم المداخل', is_required: true },
      { key: 'rd_power', description: 'اختبار المولد الاحتياطي والتحويل التلقائي (ATS) والتكييف المركزي', is_required: true },
      { key: 'rd_audio', description: 'فحص نظام الصوتيات والميكروفونات اللاسلكية والإضاءة المسرحية', is_required: true },
      { key: 'rd_safety', description: 'فحص مخارج الطوارئ وطفايات الحريق وتجهيزات السلامة', is_required: true },
      { key: 'rd_hosp', description: 'تأكيد جاهزية ركن الضيافة والبوفيه وأطقم التقديم', is_required: true },
      { key: 'rd_kosha', description: 'مطابقة تنسيق الكوشة والزهور والمدخل حسب طلب العميل', is_required: false },
      { key: 'rd_parking', description: 'تأكيد تواجد فريق الأمن وتنظيم مواقف السيارات', is_required: false }
    ],
    HANDOVER_CHECK: [
      { key: 'hd_tables', description: 'جرد طاولات ومقاعد القاعة الرئيسية ومطابقة العدد', is_required: true },
      { key: 'hd_vip', description: 'فحص سلامة طاولات كبار الشخصيات (VIP) والأثاث الفاخر', is_required: true },
      { key: 'hd_av', description: 'استلام معدات الصوتيات والإضاءة والشاشات بدون أعطال', is_required: true },
      { key: 'hd_doors', description: 'فحص سلامة الأبواب والزجاج والجدران والأرضيات والسجاد', is_required: true },
      { key: 'hd_keys', description: 'استلام المفاتيح وأجهزة التحكم وإغلاق نقاط الكهرباء والتكييف', is_required: true },
      { key: 'hd_lost', description: 'التحقق من خلو القاعة من المفقودات أو متعلقات الضيوف', is_required: false },
      { key: 'hd_waste', description: 'تأكيد نظافة الموقع وترحيل المخلفات بعد انتهاء المناسبة', is_required: false }
    ]
  };

  /* Module-level persistent view state */
  const viewState = {
    activeTab: 'READINESS_CHECK',
    selectedBookingId: '',
    selectedWoId: '',
    showOnlyIncomplete: false,
    filterKeyword: ''
  };

  /* =========================================================================
   * 1. SCOPED STYLES (m4e-* ONLY, ZERO UNSCOPED .is-*)
   * ========================================================================= */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m4e-root { display: flex; flex-direction: column; gap: 14px; direction: rtl; }
      .m4e-header-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 12px 16px; }
      .m4e-tabs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .m4e-tab { display: inline-flex; align-items: center; gap: 7px; padding: 8px 15px; border-radius: 10px; border: 1px solid var(--border, #cbd5e1); background: var(--surface-alt, #f8fafc); color: var(--text-muted, #475569); font-size: 13px; font-weight: 700; cursor: pointer; font-family: inherit; transition: all .15s; }
      .m4e-tab:hover { border-color: var(--primary, #1e3a8a); color: var(--primary, #1e3a8a); }
      .m4e-tab.m4e-is-active { background: var(--primary, #1e3a8a); color: #fff; border-color: var(--primary, #1e3a8a); box-shadow: 0 2px 8px rgba(30,58,138,.2); }
      .m4e-tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 22px; height: 20px; padding: 0 6px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(15,23,42,.08); color: inherit; font-variant-numeric: tabular-nums; }
      .m4e-tab.m4e-is-active .m4e-tab-count { background: rgba(255,255,255,.22); color: #fff; }
      .m4e-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .m4e-dd-slot { min-width: 260px; }
      .m4e-grid-top { display: grid; grid-template-columns: 1.45fr 1fr; gap: 12px; }
      .m4e-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m4e-card-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 11px; }
      .m4e-card-title { font-size: 14.5px; font-weight: 800; color: var(--text, #0f172a); display: flex; align-items: center; gap: 8px; }
      .m4e-sub { font-size: 12px; color: var(--text-muted, #64748b); }
      .m4e-gate-card { display: flex; flex-direction: column; justify-content: space-between; gap: 10px; border-width: 1.5px; }
      .m4e-gate-card.m4e-gate-pass { border-color: #86efac; background: linear-gradient(180deg, #f0fdf4 0%, #ffffff 100%); }
      .m4e-gate-card.m4e-gate-block { border-color: #fca5a5; background: linear-gradient(180deg, #fef2f2 0%, #ffffff 100%); }
      .m4e-gate-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; letter-spacing: .2px; }
      .m4e-gate-pill.m4e-pill-pass { background: #16a34a; color: #fff; }
      .m4e-gate-pill.m4e-pill-block { background: #dc2626; color: #fff; }
      .m4e-gate-detail { font-size: 12.5px; color: #334155; line-height: 1.65; }
      .m4e-progress-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      .m4e-prog-box { background: var(--surface-alt, #f8fafc); border: 1px solid var(--border, #e2e8f0); border-radius: 11px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
      .m4e-prog-top { display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; font-weight: 700; color: var(--text, #1e293b); }
      .m4e-prog-track { height: 9px; border-radius: 999px; background: #e2e8f0; overflow: hidden; }
      .m4e-prog-bar { height: 100%; border-radius: 999px; transition: width .25s ease; background: #1e3a8a; }
      .m4e-prog-bar.m4e-bar-ok { background: #16a34a; }
      .m4e-prog-bar.m4e-bar-warn { background: #d97706; }
      .m4e-prog-bar.m4e-bar-opt { background: #0284c7; }
      .m4e-prog-meta { font-size: 11.5px; color: var(--text-muted, #64748b); display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px; }
      .m4e-wo-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .m4e-wo-chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 10px; border: 1px solid var(--border, #cbd5e1); background: var(--surface, #fff); font-size: 12px; font-weight: 700; color: var(--text, #334155); cursor: pointer; font-family: inherit; }
      .m4e-wo-chip.m4e-is-selected { background: #eff6ff; border-color: #1e3a8a; color: #1e3a8a; }
      .m4e-check-list { display: flex; flex-direction: column; gap: 10px; }
      .m4e-check-item { border: 1px solid var(--border, #e2e8f0); border-radius: 12px; padding: 12px 14px; background: var(--surface, #fff); display: flex; flex-direction: column; gap: 9px; transition: border-color .15s; }
      .m4e-check-item.m4e-item-pass { border-right: 4px solid #16a34a; }
      .m4e-check-item.m4e-item-fail { border-right: 4px solid #dc2626; background: #fffbfb; }
      .m4e-check-item.m4e-item-na { border-right: 4px solid #64748b; background: #f8fafc; }
      .m4e-check-item.m4e-item-open { border-right: 4px solid #cbd5e1; }
      .m4e-check-row { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px; }
      .m4e-check-info { flex: 1; min-width: 240px; display: flex; flex-direction: column; gap: 5px; }
      .m4e-check-title { font-size: 13.5px; font-weight: 700; color: var(--text, #0f172a); line-height: 1.5; }
      .m4e-check-badges { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m4e-check-note { font-size: 12px; color: #334155; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 10px; line-height: 1.55; }
      .m4e-check-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m4e-act-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 6px 11px; border-radius: 8px; font-size: 12px; font-weight: 700; border: 1px solid var(--border, #cbd5e1); background: #fff; color: #334155; cursor: pointer; font-family: inherit; transition: all .14s; }
      .m4e-act-btn:hover:not(:disabled) { filter: brightness(.97); }
      .m4e-act-btn:disabled { opacity: .5; cursor: not-allowed; }
      .m4e-act-btn.m4e-btn-pass { color: #166534; border-color: #86efac; background: #f0fdf4; }
      .m4e-act-btn.m4e-btn-pass.m4e-is-current { background: #16a34a; color: #fff; border-color: #16a34a; }
      .m4e-act-btn.m4e-btn-fail { color: #991b1b; border-color: #fca5a5; background: #fef2f2; }
      .m4e-act-btn.m4e-btn-fail.m4e-is-current { background: #dc2626; color: #fff; border-color: #dc2626; }
      .m4e-act-btn.m4e-btn-na { color: #475569; border-color: #cbd5e1; background: #f8fafc; }
      .m4e-act-btn.m4e-btn-na.m4e-is-current { background: #475569; color: #fff; border-color: #475569; }
      .m4e-act-btn.m4e-btn-exc { color: #92400e; border-color: #fcd34d; background: #fffbeb; }
      .m4e-act-btn.m4e-btn-primary { background: var(--primary, #1e3a8a); color: #fff; border-color: var(--primary, #1e3a8a); }
      .m4e-act-btn.m4e-btn-danger { background: #b91c1c; color: #fff; border-color: #b91c1c; }
      .m4e-act-btn.m4e-btn-warn { background: #b45309; color: #fff; border-color: #b45309; }
      .m4e-act-btn.m4e-btn-success { background: #15803d; color: #fff; border-color: #15803d; }
      .m4e-eyes-card { margin-top: 4px; border: 1.5px solid #f59e0b; background: #fffbeb; border-radius: 11px; padding: 11px 13px; display: flex; flex-direction: column; gap: 8px; }
      .m4e-eyes-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
      .m4e-eyes-title { font-size: 12.5px; font-weight: 800; color: #92400e; display: flex; align-items: center; gap: 6px; }
      .m4e-eyes-meta { font-size: 11.5px; color: #78350f; display: flex; flex-wrap: wrap; gap: 10px; line-height: 1.6; }
      .m4e-eyes-actions { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
      .m4e-eyes-warn { font-size: 11.5px; color: #991b1b; background: #fee2e2; border: 1px solid #fecaca; border-radius: 7px; padding: 5px 9px; font-weight: 600; }
      .m4e-damage-section { display: grid; grid-template-columns: 1.35fr 1fr; gap: 12px; }
      .m4e-settlement-grid { display: flex; flex-direction: column; gap: 10px; }
      .m4e-curr-card { border: 1px solid var(--border, #cbd5e1); border-radius: 11px; padding: 11px 13px; background: var(--surface-alt, #f8fafc); display: flex; flex-direction: column; gap: 7px; }
      .m4e-curr-card-head { display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; font-weight: 800; color: var(--primary, #1e3a8a); border-bottom: 1px dashed #cbd5e1; padding-bottom: 5px; }
      .m4e-settle-row { display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; color: #334155; }
      .m4e-settle-row.m4e-is-net { border-top: 1px solid #cbd5e1; padding-top: 6px; margin-top: 2px; font-weight: 800; color: #0f172a; font-size: 13.5px; }
      .m4e-settle-val { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; font-weight: 700; }
      .m4e-settle-val.m4e-val-danger { color: #b91c1c; }
      .m4e-settle-val.m4e-val-ok { color: #15803d; }
      .m4e-tpl-list { display: flex; flex-direction: column; gap: 6px; max-height: 230px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px; background: #f8fafc; }
      .m4e-tpl-item { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 8px; background: #fff; border: 1px solid #e2e8f0; font-size: 12.5px; cursor: pointer; }
      .m4e-tpl-item input[type="checkbox"] { accent-color: var(--primary, #1e3a8a); width: 15px; height: 15px; cursor: pointer; }
      .m4e-filter-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .m4e-toggle-pill { display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-size: 12px; font-weight: 700; color: #475569; cursor: pointer; font-family: inherit; }
      .m4e-toggle-pill.m4e-is-on { background: #eff6ff; border-color: #1e3a8a; color: #1e3a8a; }
      .m4e-inline-msg { padding: 9px 12px; border-radius: 9px; font-size: 12.5px; font-weight: 600; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .m4e-inline-msg.m4e-msg-ok { background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; }
      .m4e-inline-msg.m4e-msg-err { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }
      .m4e-booking-meta { display: flex; flex-wrap: wrap; gap: 10px 18px; font-size: 12px; color: #475569; }
      .m4e-booking-meta strong { color: #0f172a; }
      .m4e-num { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; display: inline-block; }
      @media (max-width: 980px) {
        .m4e-grid-top, .m4e-damage-section { grid-template-columns: 1fr; }
      }
      @media (max-width: 640px) {
        .m4e-progress-grid { grid-template-columns: 1fr; }
        .m4e-dd-slot { min-width: 100%; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. DATA HELPERS & CALCULATIONS
   * ========================================================================= */
  function esc(v) { return P4.util.esc(v); }
  function money(v, c) { return P4.util.formatMoney(v, c); }

  function formatDateAr(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    try {
      return d.toLocaleString('ar-YE', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return d.toISOString().replace('T', ' ').slice(0, 16);
    }
  }

  function getScopedBookings() {
    const st = API.getState();
    const branchId = st.branchId || 'ALL';
    const all = P4.util.getBookings();
    if (!branchId || branchId === 'ALL') return all;
    const filtered = all.filter(b => b.unit_id === branchId);
    return filtered.length ? filtered : all;
  }

  function getCheckWos(bookingId, workKind) {
    return API.db.get('work_orders').filter(w =>
      w && w.booking_id === bookingId && w.work_kind === workKind && w.state !== 'CANCELLED'
    );
  }

  function getWoLines(woId, kind) {
    return API.db.get('work_order_lines').filter(l =>
      l && l.work_order_id === woId && (!kind || l.line_kind === kind)
    );
  }

  function getAllDamageLinesForBooking(bookingId) {
    const hWos = getCheckWos(bookingId, 'HANDOVER_CHECK');
    const woMap = new Map(hWos.map(w => [w.id, w]));
    const allLines = API.db.get('work_order_lines');
    return allLines
      .filter(l => l && l.line_kind === 'DAMAGE' && woMap.has(l.work_order_id))
      .map(l => {
        const w = woMap.get(l.work_order_id);
        const qty = Number(l.quantity_ordered != null ? l.quantity_ordered : 1);
        const unit = Number(l.agreed_unit_cost != null ? l.agreed_unit_cost : 0);
        const total = l.line_total != null ? Number(l.line_total) : P4.util.round2(qty * unit);
        return Object.assign({}, l, {
          quantity_ordered: qty,
          agreed_unit_cost: unit,
          line_total: total,
          currency_code: l.currency_code || (w && w.currency_code) || 'YER'
        });
      });
  }

  function isLineComplete(line) {
    return (line.state === 'ACCEPTED' || line.state === 'CLOSED') &&
      (line.check_result === 'PASS' || line.check_result === 'NA');
  }

  function computeChecklistStats(lines) {
    const checkItems = (lines || []).filter(l => l.line_kind === 'CHECK_ITEM');
    const mandatory = checkItems.filter(l => l.is_required !== false);
    const optional = checkItems.filter(l => l.is_required === false);

    const reqDone = mandatory.filter(isLineComplete).length;
    const reqFail = mandatory.filter(l => l.check_result === 'FAIL' && l.state !== 'ACCEPTED').length;
    const optDone = optional.filter(isLineComplete).length;
    const optFail = optional.filter(l => l.check_result === 'FAIL' && l.state !== 'ACCEPTED').length;

    const reqPct = mandatory.length ? Math.round((reqDone / mandatory.length) * 100) : 0;
    const optPct = optional.length ? Math.round((optDone / optional.length) * 100) : (optional.length === 0 ? 100 : 0);

    return {
      totalCount: checkItems.length,
      mandatoryTotal: mandatory.length,
      mandatoryDone: reqDone,
      mandatoryFail: reqFail,
      mandatoryPct: reqPct,
      optionalTotal: optional.length,
      optionalDone: optDone,
      optionalFail: optFail,
      optionalPct: optPct
    };
  }

  function getLineExceptionApprovals(lineId, woId, bookingId) {
    const all = API.db.get('approvals').filter(a => a && a.decision_kind === 'CHECK_EXCEPTION');
    return all.filter(a =>
      a.target_id === lineId ||
      a.entity_ref === lineId ||
      (a.payload && a.payload.line_id === lineId) ||
      (woId && a.target_id === woId && a.entity_type === 'WORK_ORDER' && a.booking_id === bookingId)
    );
  }

  function getTabCountForBooking(bookingId, workKind) {
    if (!bookingId) return 0;
    const wos = getCheckWos(bookingId, workKind);
    return wos.length;
  }

  function computeSettlementByCurrency(booking, damageLines) {
    const bCurr = (booking && (booking.currency_code || booking.currency)) || 'YER';
    const depositPaid = Number((booking && (booking.deposit_paid || booking.security_deposit || 0)) || 0);
    const depositMap = {};
    depositMap[bCurr] = P4.util.round2(depositPaid);

    const damageMap = P4.util.groupByCurrency(
      damageLines || [],
      l => Number(l.line_total != null ? l.line_total : (Number(l.quantity_ordered || 1) * Number(l.agreed_unit_cost || 0))),
      l => l.currency_code || bCurr
    );

    const currencies = Array.from(new Set(Object.keys(depositMap).concat(Object.keys(damageMap))));
    const rows = currencies.map(curr => {
      const dep = P4.util.round2(depositMap[curr] || 0);
      const dmg = P4.util.round2(damageMap[curr] || 0);
      const net = P4.util.round2(dep - dmg);
      return {
        currency: curr,
        depositPaid: dep,
        damageTotal: dmg,
        netRefund: net,
        isDeficit: net < 0
      };
    });

    return { depositMap, damageMap, rows };
  }

  /* =========================================================================
   * 3. PRINT PREVIEW BUILDER (A4 Arabic RTL via P4.ui.printHtml)
   * ========================================================================= */
  function openPrintPreview(booking, wo, checkLines, stats, gateG1, damageLines, settlement) {
    const wkMeta = WORK_KINDS[viewState.activeTab];
    const actor = P4.util.currentActor();
    const isHandover = viewState.activeTab === 'HANDOVER_CHECK';

    const checkRowsHtml = checkLines.length
      ? checkLines.map((l, idx) => {
          const resLabel = l.check_result === 'PASS' ? 'ناجح (PASS)' : (l.check_result === 'FAIL' ? 'راسب (FAIL)' : (l.check_result === 'NA' ? 'غير منطبق (NA)' : 'لم يُفحص'));
          const reqLabel = l.is_required !== false ? 'إلزامي' : 'اختياري';
          return `
            <tr>
              <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center">${idx + 1}</td>
              <td style="border:1px solid #cbd5e1;padding:6px 8px">${esc(l.description || '')}</td>
              <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center">${reqLabel}</td>
              <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center;font-weight:700">${resLabel}</td>
              <td style="border:1px solid #cbd5e1;padding:6px 8px">${esc(l.note || '—')}</td>
            </tr>`;
        }).join('')
      : `<tr><td colspan="5" style="border:1px solid #cbd5e1;padding:12px;text-align:center;color:#64748b">لا توجد بنود فحص مسجلة.</td></tr>`;

    let damageHtml = '';
    if (isHandover) {
      const dmgRows = damageLines.length
        ? damageLines.map((d, idx) => `
            <tr>
              <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center">${idx + 1}</td>
              <td style="border:1px solid #cbd5e1;padding:6px 8px">${esc(d.description || '')}</td>
              <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center;direction:ltr">${esc(d.quantity_ordered)}</td>
              <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center;direction:ltr">${esc(money(d.agreed_unit_cost, d.currency_code))}</td>
              <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center;font-weight:700;direction:ltr">${esc(money(d.line_total, d.currency_code))}</td>
            </tr>`).join('')
        : `<tr><td colspan="5" style="border:1px solid #cbd5e1;padding:10px;text-align:center;color:#64748b">لا توجد أضرار أو تلفيات مسجلة.</td></tr>`;

      const settleRows = settlement.rows.map(r => `
        <tr>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;font-weight:700">${esc(r.currency)}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;direction:ltr;text-align:left">${esc(money(r.depositPaid, r.currency))}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;direction:ltr;text-align:left">${esc(money(r.damageTotal, r.currency))}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 8px;font-weight:800;direction:ltr;text-align:left">${esc(money(r.netRefund, r.currency))}${r.isDeficit ? ' (فائض على العميل)' : ''}</td>
        </tr>`).join('');

      damageHtml = `
        <h3 style="margin:18px 0 8px;font-size:14px;color:#0f172a;border-bottom:1.5px solid #0f172a;padding-bottom:4px">سجل الأضرار والتلفيات (DAMAGE)</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead>
            <tr style="background:#f1f5f9">
              <th style="border:1px solid #cbd5e1;padding:6px 8px;width:36px">#</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:right">وصف الضرر أو التلف</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;width:65px">الكمية</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;width:120px">التكلفة للوحدة</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;width:120px">الإجمالي المقدر</th>
            </tr>
          </thead>
          <tbody>${dmgRows}</tbody>
        </table>
        <h3 style="margin:16px 0 8px;font-size:14px;color:#0f172a;border-bottom:1.5px solid #0f172a;padding-bottom:4px">تسوية التأمين (معزولة حسب العملة)</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead>
            <tr style="background:#f1f5f9">
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:right">العملة</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">إجمالي التأمين المدفوع</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">إجمالي الأضرار المقدّرة</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left">صافي التأمين المسترد</th>
            </tr>
          </thead>
          <tbody>${settleRows}</tbody>
        </table>`;
    }

    const html = `
      <div style="direction:rtl;font-family:inherit;color:#0f172a;max-width:780px;margin:0 auto">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1e3a8a;padding-bottom:12px;margin-bottom:14px">
          <div>
            <div style="font-size:18px;font-weight:900;color:#1e3a8a">نظام مراسم لإدارة القاعات والمناسبات (MRASIM ERP)</div>
            <div style="font-size:15px;font-weight:800;margin-top:4px">${esc(wkMeta.label)} (${esc(wkMeta.code)})</div>
            <div style="font-size:12px;color:#475569;margin-top:2px">المحضر: ${esc(wo ? wo.id : '—')} — ${esc(wo ? wo.title : wkMeta.defaultTitle)}</div>
          </div>
          <div style="text-align:left;font-size:11.5px;color:#475569;line-height:1.7">
            <div>رقم الحجز: <strong style="color:#0f172a">${esc(booking.booking_no)}</strong></div>
            <div>الفرع: <strong style="color:#0f172a">${esc(P4.util.getBranchName(booking.unit_id))}</strong></div>
            <div>تاريخ الطباعة: <strong style="color:#0f172a">${esc(formatDateAr(P4.util.nowIso()))}</strong></div>
          </div>
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;background:#f8fafc">
          <tr>
            <td style="border:1px solid #cbd5e1;padding:7px 10px"><strong>المناسبة:</strong> ${esc(booking.event_title)}</td>
            <td style="border:1px solid #cbd5e1;padding:7px 10px"><strong>حالة البوابة G-01:</strong> <strong style="color:${gateG1 && gateG1.status === 'PASS' ? '#15803d' : '#b91c1c'}">${gateG1 ? esc(gateG1.status) : 'BLOCK'}</strong></td>
          </tr>
          <tr>
            <td style="border:1px solid #cbd5e1;padding:7px 10px"><strong>اكتمال البنود الإلزامية:</strong> ${stats.mandatoryDone}/${stats.mandatoryTotal} (${stats.mandatoryPct}%)</td>
            <td style="border:1px solid #cbd5e1;padding:7px 10px"><strong>اكتمال البنود الاختيارية:</strong> ${stats.optionalDone}/${stats.optionalTotal} (${stats.optionalPct}%)</td>
          </tr>
        </table>

        <h3 style="margin:12px 0 8px;font-size:14px;color:#0f172a;border-bottom:1.5px solid #0f172a;padding-bottom:4px">بنود محضر الفحص (CHECK_ITEM)</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead>
            <tr style="background:#f1f5f9">
              <th style="border:1px solid #cbd5e1;padding:6px 8px;width:36px">#</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;text-align:right">وصف بند الفحص</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;width:72px">الأهمية</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;width:115px">النتيجة</th>
              <th style="border:1px solid #cbd5e1;padding:6px 8px;width:190px">الملاحظات</th>
            </tr>
          </thead>
          <tbody>${checkRowsHtml}</tbody>
        </table>

        ${damageHtml}

        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:34px;font-size:12px;text-align:center">
          <div style="border-top:1px solid #64748b;padding-top:8px">
            <strong>المفتش الميداني</strong><br>
            <span style="color:#64748b">${esc(actor.userName)}</span>
          </div>
          <div style="border-top:1px solid #64748b;padding-top:8px">
            <strong>المراجع / مدير التشغيل</strong><br>
            <span style="color:#64748b">التوقيع والختم</span>
          </div>
          <div style="border-top:1px solid #64748b;padding-top:8px">
            <strong>ممثل العميل / المستلم</strong><br>
            <span style="color:#64748b">الاسم والتوقيع</span>
          </div>
        </div>
      </div>`;

    P4.ui.printHtml(wkMeta.shortLabel + ' - ' + booking.booking_no, html);
  }

  /* =========================================================================
   * 4. MODALS (ZERO native alert/confirm/prompt!)
   * ========================================================================= */
  function openCreateChecklistModal(bookings, onDone) {
    const defaultBookingId = viewState.selectedBookingId || (bookings[0] && bookings[0].id) || '';
    let chosenKind = viewState.activeTab;
    let chosenBookingId = defaultBookingId;

    const bookingOpts = bookings.map(b => ({
      value: b.id,
      label: `${b.booking_no} — ${b.event_title}`
    }));
    const kindOpts = [
      { value: 'READINESS_CHECK', label: 'فحص الجاهزية قبل البدء (READINESS_CHECK)' },
      { value: 'HANDOVER_CHECK', label: 'فحص التسليم بعد الحفل (HANDOVER_CHECK)' }
    ];

    function buildTemplatesHtml(kind) {
      const list = PRESET_TEMPLATES[kind] || [];
      return list.map(t => `
        <label class="m4e-tpl-item">
          <input type="checkbox" data-m4e-tpl="${esc(t.key)}" checked>
          <span style="flex:1">${esc(t.description)}</span>
          <span class="m4a-badge ${t.is_required ? 'is-danger' : 'is-muted'}">${t.is_required ? 'إلزامي' : 'اختياري'}</span>
        </label>`).join('');
    }

    const defaultBooking = P4.util.getBooking(defaultBookingId);
    const bodyHtml = `
      <div class="m4a-form-grid">
        <div class="m4a-field">
          <label>نوع المحضر</label>
          ${P4.ui.dropdownHtml('m4e-new-kind', kindOpts, chosenKind, 'اختر نوع المحضر')}
        </div>
        <div class="m4a-field">
          <label>الحجز المرتبط</label>
          ${P4.ui.dropdownHtml('m4e-new-bkg', bookingOpts, chosenBookingId, 'اختر الحجز')}
        </div>
        <div class="m4a-field is-full">
          <label>عنوان المحضر</label>
          <input type="text" class="m4a-input" id="m4eNewTitle" value="${esc(WORK_KINDS[chosenKind].defaultTitle + (defaultBooking ? ' — ' + defaultBooking.booking_no : ''))}">
        </div>
        <div class="m4a-field is-full">
          <label>بنود القالب الجاهز (حدد البنود المطلوب إضافتها)</label>
          <div class="m4e-tpl-list" id="m4eTplWrap">${buildTemplatesHtml(chosenKind)}</div>
        </div>
        <div class="m4a-field is-full">
          <label>إضافة بند مخصص اختياري (سطر واحد)</label>
          <input type="text" class="m4a-input" id="m4eCustomLine" placeholder="مثال: التحقق من جاهزية منصة التصوير أو غرفة العروس...">
        </div>
      </div>`;

    const dlg = P4.ui.modal({
      title: '+ إنشاء محضر فحص جديد',
      size: 'lg',
      bodyHtml,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: 'إنشاء المحضر والبنود',
          primary: true,
          onClick: ({ root, setError, close }) => {
            if (!chosenBookingId) { setError('اختر الحجز المرتبط أولاً.'); return; }
            const titleEl = root.querySelector('#m4eNewTitle');
            const title = (titleEl && titleEl.value.trim()) || WORK_KINDS[chosenKind].defaultTitle;
            const b = P4.util.getBooking(chosenBookingId);
            if (!b) { setError('الحجز المحدد غير موجود.'); return; }

            const tplList = PRESET_TEMPLATES[chosenKind] || [];
            const selectedItems = tplList.filter(t => {
              const cb = root.querySelector(`[data-m4e-tpl="${t.key}"]`);
              return cb && cb.checked;
            }).map(t => ({ description: t.description, is_required: t.is_required }));

            const customVal = ((root.querySelector('#m4eCustomLine') || {}).value || '').trim();
            if (customVal) {
              selectedItems.push({ description: customVal, is_required: true });
            }
            if (!selectedItems.length) {
              setError('اختر بنداً واحداً على الأقل من القالب أو أضف بنداً مخصصاً.');
              return;
            }

            const actor = P4.util.currentActor();
            const prefix = chosenKind === 'READINESS_CHECK' ? 'WO-RDY-' : 'WO-HND-';
            const woId = P4.util.uid(prefix).replace(/--+/g, '-');
            const newWo = {
              id: woId,
              unit_id: b.unit_id,
              booking_id: b.id,
              booking_no: b.booking_no,
              work_kind: chosenKind,
              supplier_id: null,
              title,
              currency_code: b.currency_code || b.currency || 'YER',
              agreed_amount: 0,
              total_amount: 0,
              due_at: P4.util.addHoursIso(4),
              severity: 'NORMAL',
              state: 'IN_PROGRESS',
              created_by: actor.userId,
              created_at: P4.util.nowIso(),
              updated_at: P4.util.nowIso(),
              row_version: 1
            };

            const wos = API.db.get('work_orders').slice();
            wos.unshift(newWo);
            API.db.set('work_orders', wos);

            const lines = API.db.get('work_order_lines').slice();
            selectedItems.forEach(item => {
              lines.push({
                id: P4.util.uid('WOL'),
                work_order_id: woId,
                line_kind: 'CHECK_ITEM',
                description: item.description,
                quantity_ordered: 1,
                submitted_quantity: 0,
                accepted_quantity: 0,
                agreed_unit_cost: 0,
                line_total: 0,
                currency_code: newWo.currency_code,
                is_required: item.is_required,
                check_result: null,
                note: '',
                state: 'OPEN'
              });
            });
            API.db.set('work_order_lines', lines);

            P4.logAudit('CHECKLIST_CREATED', woId, `إنشاء محضر ${WORK_KINDS[chosenKind].label} للحجز ${b.booking_no} (${selectedItems.length} بنود)`);
            viewState.activeTab = chosenKind;
            viewState.selectedBookingId = b.id;
            viewState.selectedWoId = woId;
            close();
            if (typeof onDone === 'function') onDone('تم إنشاء محضر الفحص بنجاح (' + woId + ').', 'ok');
          }
        }
      ]
    });

    P4.ui.bindDropdowns(dlg.root, {
      'm4e-new-kind': val => {
        chosenKind = val;
        const tplWrap = dlg.root.querySelector('#m4eTplWrap');
        if (tplWrap) tplWrap.innerHTML = buildTemplatesHtml(chosenKind);
        const titleEl = dlg.root.querySelector('#m4eNewTitle');
        const b = P4.util.getBooking(chosenBookingId);
        if (titleEl) titleEl.value = WORK_KINDS[chosenKind].defaultTitle + (b ? ' — ' + b.booking_no : '');
      },
      'm4e-new-bkg': val => {
        chosenBookingId = val;
        const b = P4.util.getBooking(chosenBookingId);
        const titleEl = dlg.root.querySelector('#m4eNewTitle');
        if (titleEl) titleEl.value = WORK_KINDS[chosenKind].defaultTitle + (b ? ' — ' + b.booking_no : '');
      }
    });
  }

  function openCheckNoteModal(woId, line, targetResult, onDone) {
    const isFail = targetResult === 'FAIL';
    const dlg = P4.ui.modal({
      title: isFail ? 'تسجيل فشل بند الفحص (FAIL)' : 'تحديد البند كغير منطبق (NA)',
      size: 'sm',
      bodyHtml: `
        <div style="font-size:12.5px;color:#334155;margin-bottom:10px;line-height:1.6">
          البند: <strong>${esc(line.description || line.id)}</strong>
        </div>
        <div class="m4a-field">
          <label>الملاحظة الإلزامية (سبب ${isFail ? 'الفشل' : 'عدم الانطباق'}) *</label>
          <textarea class="m4a-textarea" id="m4eCheckNoteInput" placeholder="اكتب السبب بوضوح باللغة العربية...">${esc(line.note || '')}</textarea>
        </div>
        <div style="font-size:11.5px;color:#64748b;margin-top:6px">قاعدة Build 46 (422): لا يمكن تسجيل ${targetResult} بدون ملاحظة نصية واضحة.</div>`,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: isFail ? 'تأكيد تسجيل الفشل (FAIL)' : 'تأكيد غير منطبق (NA)',
          danger: isFail,
          primary: !isFail,
          onClick: ({ root, setError, close }) => {
            const note = ((root.querySelector('#m4eCheckNoteInput') || {}).value || '').trim();
            const res = P4.ops.checkLine(woId, line.id, targetResult, note);
            if (!res.ok) {
              setError(res.error || 'تعذر تحديث نتيجة البند.');
              return;
            }
            close();
            if (typeof onDone === 'function') {
              onDone(`تم تحديث البند إلى ${targetResult} بنجاح.`, 'ok');
            }
          }
        }
      ]
    });
    const ta = dlg.root.querySelector('#m4eCheckNoteInput');
    if (ta) setTimeout(() => ta.focus(), 30);
  }

  function openExceptionRequestModal(booking, wo, line, onDone) {
    const scope = viewState.activeTab === 'READINESS_CHECK' ? 'START' : 'CLOSE';
    const dlg = P4.ui.modal({
      title: 'طلب استثناء فحص (CHECK_EXCEPTION)',
      size: 'sm',
      bodyHtml: `
        <div style="font-size:12.5px;color:#334155;margin-bottom:10px;line-height:1.6">
          البند: <strong>${esc(line.description || line.id)}</strong><br>
          الحجز: <strong>${esc(booking.booking_no)}</strong> | النطاق: <strong>${scope === 'START' ? 'بدء التشغيل (START)' : 'إقفال المناسبة (CLOSE)'}</strong>
        </div>
        <div class="m4a-field">
          <label>مبررات طلب الاستثناء *</label>
          <textarea class="m4a-textarea" id="m4eExcNote" placeholder="اشرح سبب طلب الاستثناء وخطة المعالجة..."></textarea>
        </div>
        <div style="font-size:11.5px;color:#92400e;margin-top:6px">يتطلب هذا الطلب مراجعاً مستقلاً (Four-Eyes): لا يمكن لصاحب الطلب اعتماده بنفسه.</div>`,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: 'رفع طلب الاستثناء',
          primary: true,
          onClick: ({ root, setError, close }) => {
            const note = ((root.querySelector('#m4eExcNote') || {}).value || '').trim();
            if (!note) {
              setError('أدخل مبررات طلب الاستثناء أولاً.');
              return;
            }
            const res = P4.ops.requestApproval(
              'CHECK_EXCEPTION',
              {
                unit_id: booking.unit_id,
                entity_type: 'WORK_ORDER_LINE',
                entity_id: line.id,
                entity_ref: line.id,
                booking_id: booking.id
              },
              {
                title: `طلب استثناء فحص: ${line.description || line.id} (${booking.booking_no})`,
                booking_id: booking.id,
                work_order_id: wo.id,
                line_id: line.id,
                scope,
                currency_code: booking.currency_code || booking.currency || 'YER',
                note
              }
            );
            if (!res.ok) {
              setError(res.error || 'تعذر إنشاء طلب الاستثناء.');
              return;
            }
            close();
            if (typeof onDone === 'function') {
              onDone(`تم رفع طلب استثناء الفحص (${res.approval.id}) للمراجعة المستقلة.`, 'ok');
            }
          }
        }
      ]
    });
    const ta = dlg.root.querySelector('#m4eExcNote');
    if (ta) setTimeout(() => ta.focus(), 30);
  }

  function openExceptionDecisionModal(approval, decision, onDone) {
    const labels = {
      APPROVED: { title: 'اعتماد استثناء الفحص (APPROVED)', btn: 'تأكيد الاعتماد', danger: false, requiredNote: false },
      RETURNED: { title: 'إعادة طلب الاستثناء (RETURNED)', btn: 'تأكيد الإعادة', danger: false, requiredNote: true },
      REJECTED: { title: 'رفض طلب الاستثناء (REJECTED)', btn: 'تأكيد الرفض', danger: true, requiredNote: true }
    };
    const meta = labels[decision] || labels.APPROVED;
    const dlg = P4.ui.modal({
      title: meta.title,
      size: 'sm',
      bodyHtml: `
        <div style="font-size:12.5px;color:#334155;margin-bottom:10px;line-height:1.6">
          الطلب: <strong>${esc(approval.id)}</strong> — ${esc(approval.title || '')}<br>
          مُقدّم الطلب: <strong>${esc(approval.maker_name || approval.maker_role)}</strong>
        </div>
        <div class="m4a-field">
          <label>ملاحظة المراجع ${meta.requiredNote ? '*' : '(اختياري)'}</label>
          <textarea class="m4a-textarea" id="m4eDecNote" placeholder="اكتب ملاحظة القرار..."></textarea>
        </div>`,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: meta.btn,
          danger: meta.danger,
          primary: !meta.danger,
          onClick: ({ root, setError, close }) => {
            const note = ((root.querySelector('#m4eDecNote') || {}).value || '').trim();
            const res = P4.ops.decideApproval(approval.id, decision, {
              note,
              expectedRowVersion: approval.row_version
            });
            if (!res.ok) {
              setError(res.error || 'تعذر تنفيذ قرار المراجعة.');
              return;
            }
            close();
            if (typeof onDone === 'function') {
              onDone(`تم تسجيل قرار ${decision} على الطلب ${approval.id}.`, 'ok');
            }
          }
        }
      ]
    });
    const ta = dlg.root.querySelector('#m4eDecNote');
    if (ta) setTimeout(() => ta.focus(), 30);
  }

  function openAddDamageModal(booking, wo, onDone) {
    const bCurr = (booking && (booking.currency_code || booking.currency)) || 'YER';
    const dlg = P4.ui.modal({
      title: 'إضافة بند ضرر أو تلف (DAMAGE)',
      size: 'sm',
      bodyHtml: `
        <div class="m4a-form-grid">
          <div class="m4a-field is-full">
            <label>وصف الضرر أو التلف *</label>
            <input type="text" class="m4a-input" id="m4eDmgDesc" placeholder="مثال: كسر طاولة بوفيه أو تلف غطاء مقعد">
          </div>
          <div class="m4a-field">
            <label>الكمية *</label>
            <input type="number" class="m4a-input m4e-num" id="m4eDmgQty" min="1" step="1" value="1">
          </div>
          <div class="m4a-field">
            <label>التكلفة المقدّرة للوحدة (${esc(bCurr)}) *</label>
            <input type="number" class="m4a-input m4e-num" id="m4eDmgCost" min="0" step="any" placeholder="0">
          </div>
          <div class="m4a-field is-full">
            <label>ملاحظة إضافية</label>
            <input type="text" class="m4a-input" id="m4eDmgNote" placeholder="تفاصيل الموقع أو الإثبات إن وجد">
          </div>
        </div>
        <div style="font-size:11.5px;color:#64748b;margin-top:8px">العملة المعتمدة للحجز: <strong>${esc(bCurr)}</strong> — تُحسب التسوية بعزل تام حسب العملة.</div>`,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: 'حفظ بند الضرر',
          primary: true,
          onClick: ({ root, setError, close }) => {
            const desc = ((root.querySelector('#m4eDmgDesc') || {}).value || '').trim();
            const qty = Number((root.querySelector('#m4eDmgQty') || {}).value || 0);
            const cost = Number((root.querySelector('#m4eDmgCost') || {}).value || 0);
            const note = ((root.querySelector('#m4eDmgNote') || {}).value || '').trim();
            if (!desc) { setError('أدخل وصف الضرر أو التلف.'); return; }
            if (!(qty > 0)) { setError('يجب أن تكون الكمية أكبر من صفر.'); return; }
            if (isNaN(cost) || cost < 0) { setError('أدخل تكلفة وحدة صحيحة (0 أو أكثر).'); return; }

            const total = P4.util.round2(qty * cost);
            const newLine = {
              id: P4.util.uid('DMG'),
              work_order_id: wo.id,
              line_kind: 'DAMAGE',
              description: desc,
              quantity_ordered: qty,
              submitted_quantity: qty,
              accepted_quantity: qty,
              agreed_unit_cost: cost,
              line_total: total,
              currency_code: bCurr,
              is_required: false,
              note,
              state: 'ACCEPTED',
              created_at: P4.util.nowIso(),
              created_by: P4.util.currentActor().userId
            };
            const lines = API.db.get('work_order_lines').slice();
            lines.push(newLine);
            API.db.set('work_order_lines', lines);

            P4.logAudit('DAMAGE_RECORDED', newLine.id, `تسجيل ضرر على ${wo.id}: ${desc} (${money(total, bCurr)})`);
            close();
            if (typeof onDone === 'function') {
              onDone(`تم تسجيل بند الضرر (${money(total, bCurr)}) وتحديث تسوية التأمين.`, 'ok');
            }
          }
        }
      ]
    });
    const descEl = dlg.root.querySelector('#m4eDmgDesc');
    if (descEl) setTimeout(() => descEl.focus(), 30);
  }

  function openAddCheckItemModal(wo, onDone) {
    let isReq = true;
    const dlg = P4.ui.modal({
      title: 'إضافة بند فحص للمحضر الحالي',
      size: 'sm',
      bodyHtml: `
        <div class="m4a-form-grid">
          <div class="m4a-field is-full">
            <label>وصف بند الفحص *</label>
            <input type="text" class="m4a-input" id="m4eAddItemDesc" placeholder="مثال: فحص جاهزية الإضاءة الخارجية">
          </div>
          <div class="m4a-field is-full">
            <label>الأهمية</label>
            ${P4.ui.dropdownHtml('m4e-item-req', [
              { value: '1', label: 'بند إلزامي (يؤثر على بوابة G-01)' },
              { value: '0', label: 'بند اختياري (تحسيني)' }
            ], '1', 'اختر الأهمية')}
          </div>
        </div>`,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: 'إضافة البند',
          primary: true,
          onClick: ({ root, setError, close }) => {
            const desc = ((root.querySelector('#m4eAddItemDesc') || {}).value || '').trim();
            if (!desc) { setError('أدخل وصف بند الفحص.'); return; }
            const lines = API.db.get('work_order_lines').slice();
            lines.push({
              id: P4.util.uid('WOL'),
              work_order_id: wo.id,
              line_kind: 'CHECK_ITEM',
              description: desc,
              quantity_ordered: 1,
              submitted_quantity: 0,
              accepted_quantity: 0,
              agreed_unit_cost: 0,
              line_total: 0,
              currency_code: wo.currency_code || 'YER',
              is_required: isReq,
              check_result: null,
              note: '',
              state: 'OPEN'
            });
            API.db.set('work_order_lines', lines);
            P4.logAudit('CHECK_ITEM_ADDED', wo.id, `إضافة بند فحص للمحضر ${wo.id}: ${desc}`);
            close();
            if (typeof onDone === 'function') onDone('تمت إضافة بند الفحص بنجاح.', 'ok');
          }
        }
      ]
    });
    P4.ui.bindDropdowns(dlg.root, {
      'm4e-item-req': val => { isReq = val === '1'; }
    });
  }

  /* =========================================================================
   * 5. MAIN SCREEN RENDERER (ZERO per-render document/window listeners!)
   * ========================================================================= */
  function renderReadinessHandover(a, b) {
    injectStyles();
    const ctx = (a && a.mount) ? a : Object.assign({}, b || {}, {
      mount: a || document.getElementById('screenMount'),
      actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions')
    });
    if (!ctx.mount) return;

    // Consume deep-link navigation filter once if present
    const navFilter = P4.nav.consumeNavFilter(SCREEN_ID);
    if (navFilter) {
      if (navFilter.tab === 'HANDOVER_CHECK' || navFilter.workKind === 'HANDOVER_CHECK') viewState.activeTab = 'HANDOVER_CHECK';
      else if (navFilter.tab === 'READINESS_CHECK' || navFilter.workKind === 'READINESS_CHECK') viewState.activeTab = 'READINESS_CHECK';
      if (navFilter.bookingId) viewState.selectedBookingId = navFilter.bookingId;
      if (navFilter.woId) viewState.selectedWoId = navFilter.woId;
    }

    let flashMsg = null;
    let flashType = 'ok';

    function showFlash(msg, type) {
      flashMsg = msg;
      flashType = type || 'ok';
      paint();
    }

    // Header actionsSlot button
    if (ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <button type="button" class="m4a-btn is-primary" id="m4eNewChecklistBtn">+ إنشاء محضر فحص جديد</button>
        </div>`;
      const newBtn = ctx.actionsSlot.querySelector('#m4eNewChecklistBtn');
      if (newBtn) {
        newBtn.addEventListener('click', () => {
          const bookings = getScopedBookings();
          if (!bookings.length) {
            showFlash('لا توجد حجوزات متاحة حالياً لإنشاء محضر فحص.', 'err');
            return;
          }
          openCreateChecklistModal(bookings, showFlash);
        });
      }
    }

    function paint() {
      const bookings = getScopedBookings();
      if (!viewState.selectedBookingId || !bookings.some(x => x.id === viewState.selectedBookingId)) {
        // Prefer a booking that has a WO for active tab, else first booking
        const withWo = bookings.find(x => getCheckWos(x.id, viewState.activeTab).length > 0);
        viewState.selectedBookingId = (withWo && withWo.id) || (bookings[0] && bookings[0].id) || '';
      }

      const activeBooking = bookings.find(x => x.id === viewState.selectedBookingId) || null;
      const wkMeta = WORK_KINDS[viewState.activeTab];
      const wos = activeBooking ? getCheckWos(activeBooking.id, viewState.activeTab) : [];
      if (!viewState.selectedWoId || !wos.some(w => w.id === viewState.selectedWoId)) {
        viewState.selectedWoId = (wos[0] && wos[0].id) || '';
      }
      const activeWo = wos.find(w => w.id === viewState.selectedWoId) || null;
      const checkLines = activeWo ? getWoLines(activeWo.id, 'CHECK_ITEM') : [];
      const stats = computeChecklistStats(checkLines);

      const gateReport = activeBooking ? P4.ops.evaluateBookingGates(activeBooking.id, wkMeta.stage) : null;
      const gateG1 = gateReport ? gateReport.gates.find(g => g.id === 'G-01') : null;
      const isGatePass = !!(gateG1 && gateG1.status === 'PASS');

      const damageLines = (activeBooking && viewState.activeTab === 'HANDOVER_CHECK')
        ? getAllDamageLinesForBooking(activeBooking.id)
        : [];
      const settlement = (activeBooking && viewState.activeTab === 'HANDOVER_CHECK')
        ? computeSettlementByCurrency(activeBooking, damageLines)
        : null;

      const actor = P4.util.currentActor();
      const bookingOpts = bookings.map(bk => ({
        value: bk.id,
        label: `${bk.booking_no} — ${bk.event_title} (${P4.util.getBranchName(bk.unit_id)})`
      }));

      const visibleLines = checkLines.filter(l => {
        if (viewState.showOnlyIncomplete && isLineComplete(l)) return false;
        if (viewState.filterKeyword.trim()) {
          const q = P4.util.normalizeArabic(viewState.filterKeyword);
          const hay = P4.util.normalizeArabic((l.description || '') + ' ' + (l.note || ''));
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const rCount = getTabCountForBooking(viewState.selectedBookingId, 'READINESS_CHECK');
      const hCount = getTabCountForBooking(viewState.selectedBookingId, 'HANDOVER_CHECK');

      const flashHtml = flashMsg
        ? `<div class="m4e-inline-msg ${flashType === 'err' ? 'm4e-msg-err' : 'm4e-msg-ok'}">
             <span>${esc(flashMsg)}</span>
             <button type="button" class="m4a-btn is-sm is-ghost" data-m4e-dismiss-flash>✕</button>
           </div>`
        : '';

      const checklistCardsHtml = activeWo
        ? (visibleLines.length
            ? visibleLines.map((line, i) => {
                const res = line.check_result;
                const stateCls = res === 'PASS' ? 'm4e-item-pass' : (res === 'FAIL' ? 'm4e-item-fail' : (res === 'NA' ? 'm4e-item-na' : 'm4e-item-open'));
                const isReq = line.is_required !== false;
                const statusBadge = res === 'PASS'
                  ? '<span class="m4a-badge is-ok">ناجح PASS</span>'
                  : (res === 'FAIL' && line.state !== 'ACCEPTED'
                      ? '<span class="m4a-badge is-danger">راسب FAIL / مُعاد</span>'
                      : (res === 'NA'
                          ? '<span class="m4a-badge is-muted">غير منطبق NA</span>'
                          : '<span class="m4a-badge is-info">قيد الفحص</span>'));

                const lineApprovals = getLineExceptionApprovals(line.id, activeWo.id, activeBooking.id);
                const pendingAppr = lineApprovals.find(ap => ap.state === 'PENDING') || null;
                const decidedAppr = !pendingAppr ? lineApprovals[0] : null;
                const canRequestExc = (res === 'FAIL' || line.state === 'RETURNED') && !pendingAppr;

                let eyesHtml = '';
                if (pendingAppr) {
                  const isSameMaker = (pendingAppr.maker_user_id && pendingAppr.maker_user_id === actor.userId) ||
                    (pendingAppr.maker_role && pendingAppr.maker_role === actor.roleId && actor.roleId !== 'OWNER');
                  const canDecideRole = API.can('approve');
                  eyesHtml = `
                    <div class="m4e-eyes-card">
                      <div class="m4e-eyes-head">
                        <div class="m4e-eyes-title">مراجعة الأربع أعين (Four-Eyes) — طلب استثناء فحص معلّق: ${esc(pendingAppr.id)}</div>
                        <span class="m4a-badge is-warn">PENDING CHECK_EXCEPTION</span>
                      </div>
                      <div class="m4e-eyes-meta">
                        <span>مُقدّم الطلب (Maker): <strong>${esc(pendingAppr.maker_name || pendingAppr.maker_role)} (${esc(pendingAppr.maker_role)})</strong></span>
                        <span>المراجع الحالي: <strong>${esc(actor.userName)} (${esc(actor.roleId)})</strong></span>
                        <span>المبرر: <strong>${esc(pendingAppr.note || '—')}</strong></span>
                      </div>
                      ${isSameMaker
                        ? '<div class="m4e-eyes-warn">قيد فحص الصلاحيات (403): أنت صاحب الطلب نفسه. بدّل الدور إلى مراجع مستقل (REVIEWER / OWNER) للبت في الاستثناء.</div>'
                        : (!canDecideRole ? '<div class="m4e-eyes-warn">قيد الصلاحيات (403): يتطلب البت في الاستثناء صلاحية مراجع معتمد.</div>' : '')}
                      <div class="m4e-eyes-actions">
                        <button type="button" class="m4e-act-btn m4e-btn-success" data-m4e-appr-id="${esc(pendingAppr.id)}" data-m4e-appr-dec="APPROVED">اعتماد الاستثناء (APPROVED)</button>
                        <button type="button" class="m4e-act-btn m4e-btn-warn" data-m4e-appr-id="${esc(pendingAppr.id)}" data-m4e-appr-dec="RETURNED">إعادة (RETURNED)</button>
                        <button type="button" class="m4e-act-btn m4e-btn-danger" data-m4e-appr-id="${esc(pendingAppr.id)}" data-m4e-appr-dec="REJECTED">رفض (REJECTED)</button>
                      </div>
                    </div>`;
                } else if (decidedAppr) {
                  const dCls = decidedAppr.state === 'APPROVED' ? 'is-ok' : (decidedAppr.state === 'REJECTED' ? 'is-danger' : 'is-warn');
                  eyesHtml = `
                    <div class="m4e-sub" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
                      <span class="m4a-badge ${dCls}">قرار استثناء ${esc(decidedAppr.state)}</span>
                      <span>(${esc(decidedAppr.id)} — بواسطة ${esc(decidedAppr.decided_by_name || decidedAppr.decided_by_role || '—')})</span>
                      ${decidedAppr.decision_note ? `<span>— ${esc(decidedAppr.decision_note)}</span>` : ''}
                    </div>`;
                }

                return `
                  <div class="m4e-check-item ${stateCls}" data-m4e-line-id="${esc(line.id)}">
                    <div class="m4e-check-row">
                      <div class="m4e-check-info">
                        <div class="m4e-check-title">${i + 1}. ${esc(line.description || line.id)}</div>
                        <div class="m4e-check-badges">
                          <span class="m4a-badge ${isReq ? 'is-danger' : 'is-muted'}">${isReq ? 'إلزامي' : 'اختياري'}</span>
                          ${statusBadge}
                          <span class="m4a-badge is-muted">${esc(line.state || 'OPEN')}</span>
                          ${line.exception_approval_id ? `<span class="m4a-badge is-purple">مُجاز باستثناء ${esc(line.exception_approval_id)}</span>` : ''}
                        </div>
                      </div>
                      <div class="m4e-check-actions">
                        <button type="button" class="m4e-act-btn m4e-btn-pass${res === 'PASS' ? ' m4e-is-current' : ''}" data-m4e-exec="PASS" data-m4e-line="${esc(line.id)}">✓ ناجح (PASS)</button>
                        <button type="button" class="m4e-act-btn m4e-btn-fail${res === 'FAIL' ? ' m4e-is-current' : ''}" data-m4e-exec="FAIL" data-m4e-line="${esc(line.id)}">✕ راسب (FAIL)</button>
                        <button type="button" class="m4e-act-btn m4e-btn-na${res === 'NA' ? ' m4e-is-current' : ''}" data-m4e-exec="NA" data-m4e-line="${esc(line.id)}">— غير منطبق (NA)</button>
                        ${canRequestExc ? `<button type="button" class="m4e-act-btn m4e-btn-exc" data-m4e-req-exc="${esc(line.id)}">طلب استثناء فحص (CHECK_EXCEPTION)</button>` : ''}
                      </div>
                    </div>
                    ${line.note ? `<div class="m4e-check-note"><strong>ملاحظة الفحص:</strong> ${esc(line.note)}</div>` : ''}
                    ${eyesHtml}
                  </div>`;
              }).join('')
            : `<div class="m4a-empty">لا توجد بنود مطابقة لعوامل التصفية الحالية.</div>`)
        : `<div class="m4a-empty">
             لا يوجد محضر <strong>${esc(wkMeta.label)}</strong> لهذا الحجز حتى الآن.<br>
             <button type="button" class="m4a-btn is-primary" style="margin-top:10px" id="m4eEmptyCreateBtn">+ إنشاء محضر ${esc(wkMeta.shortLabel)} الآن</button>
           </div>`;

      const damagePanelHtml = (viewState.activeTab === 'HANDOVER_CHECK' && activeBooking) ? `
        <div class="m4e-damage-section">
          <div class="m4e-card">
            <div class="m4e-card-head">
              <div>
                <div class="m4e-card-title">سجل الأضرار والتلفيات (DAMAGE)</div>
                <div class="m4e-sub">بنود الأضرار المرتبطة بمحاضر التسليم لهذا الحجز (line_kind: 'DAMAGE')</div>
              </div>
              ${activeWo ? `<button type="button" class="m4a-btn is-primary is-sm" id="m4eAddDmgBtn">+ إضافة بند ضرر</button>` : ''}
            </div>
            ${damageLines.length
              ? `<div class="m4a-table-wrap">
                   <table class="m4a-table">
                     <thead>
                       <tr>
                         <th>وصف الضرر / التلف</th>
                         <th>الكمية</th>
                         <th>تكلفة الوحدة</th>
                         <th>الإجمالي</th>
                         <th>العملة</th>
                       </tr>
                     </thead>
                     <tbody>
                       ${damageLines.map(d => `
                         <tr>
                           <td>
                             <div style="font-weight:700">${esc(d.description || '')}</div>
                             ${d.note ? `<div class="m4e-sub">${esc(d.note)}</div>` : ''}
                           </td>
                           <td><span class="m4e-num">${esc(d.quantity_ordered)}</span></td>
                           <td><span class="m4e-num">${esc(money(d.agreed_unit_cost, d.currency_code))}</span></td>
                           <td><strong class="m4e-num" style="color:#b91c1c">${esc(money(d.line_total, d.currency_code))}</strong></td>
                           <td><span class="m4a-badge is-info">${esc(d.currency_code)}</span></td>
                         </tr>`).join('')}
                     </tbody>
                   </table>
                 </div>`
              : `<div class="m4a-empty" style="padding:18px 12px">لا توجد أضرار أو تلفيات مسجلة على محاضر تسليم هذا الحجز.</div>`}
          </div>

          <div class="m4e-card">
            <div class="m4e-card-head">
              <div>
                <div class="m4e-card-title">ملخص تسوية التأمين (معزول حسب العملة)</div>
                <div class="m4e-sub">لا يتم جمع أو خلط عملات YER / SAR / USD مطلقاً</div>
              </div>
            </div>
            <div style="margin-bottom:10px;display:flex;flex-direction:column;gap:6px">
              <div class="m4e-sub">إجمالي الأضرار المقدّرة (رقائق معزولة):</div>
              ${P4.util.renderCurrencyChips(settlement.damageMap)}
            </div>
            <div class="m4e-settlement-grid">
              ${settlement.rows.map(r => `
                <div class="m4e-curr-card">
                  <div class="m4e-curr-card-head">
                    <span>تسوية بعملة ${esc(r.currency)}</span>
                    <span class="m4a-badge ${r.isDeficit ? 'is-danger' : 'is-ok'}">${r.isDeficit ? 'يتجاوز التأمين' : 'ضمن التأمين'}</span>
                  </div>
                  <div class="m4e-settle-row">
                    <span>إجمالي التأمين المدفوع</span>
                    <span class="m4e-settle-val">${esc(money(r.depositPaid, r.currency))}</span>
                  </div>
                  <div class="m4e-settle-row">
                    <span>إجمالي الأضرار المقدّرة</span>
                    <span class="m4e-settle-val m4e-val-danger">${esc(money(r.damageTotal, r.currency))}</span>
                  </div>
                  <div class="m4e-settle-row m4e-is-net">
                    <span>صافي التأمين المسترد</span>
                    <span class="m4e-settle-val ${r.isDeficit ? 'm4e-val-danger' : 'm4e-val-ok'}">${esc(money(r.netRefund, r.currency))}</span>
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </div>` : '';

      ctx.mount.innerHTML = `
        <div class="m4e-root">
          ${flashHtml}

          <div class="m4e-header-bar">
            <div class="m4e-tabs" role="tablist">
              <button type="button" class="m4e-tab${viewState.activeTab === 'READINESS_CHECK' ? ' m4e-is-active' : ''}" data-m4e-tab="READINESS_CHECK">
                <span>فحص الجاهزية قبل البدء (READINESS_CHECK)</span>
                <span class="m4e-tab-count">${rCount}</span>
              </button>
              <button type="button" class="m4e-tab${viewState.activeTab === 'HANDOVER_CHECK' ? ' m4e-is-active' : ''}" data-m4e-tab="HANDOVER_CHECK">
                <span>فحص التسليم بعد الحفل (HANDOVER_CHECK)</span>
                <span class="m4e-tab-count">${hCount}</span>
              </button>
            </div>

            <div class="m4e-controls">
              <div class="m4e-dd-slot">
                ${P4.ui.dropdownHtml('m4e-booking-filter', bookingOpts, viewState.selectedBookingId, 'اختر الحجز...')}
              </div>
              <button type="button" class="m4a-btn" id="m4ePrintBtn"${activeBooking ? '' : ' disabled'}>طباعة محضر الفحص A4</button>
            </div>
          </div>

          ${activeBooking ? `
            <div class="m4e-grid-top">
              <div class="m4e-card">
                <div class="m4e-card-head">
                  <div>
                    <div class="m4e-card-title">${esc(activeBooking.booking_no)} — ${esc(activeBooking.event_title)}</div>
                    <div class="m4e-booking-meta" style="margin-top:4px">
                      <span>الفرع: <strong>${esc(P4.util.getBranchName(activeBooking.unit_id))}</strong></span>
                      <span>الحالة: <strong>${esc(activeBooking.state || '—')}</strong></span>
                      <span>العملة: <strong>${esc(activeBooking.currency_code || activeBooking.currency || 'YER')}</strong></span>
                    </div>
                  </div>
                  ${wos.length > 1 ? '' : (activeWo ? `<span class="m4a-badge is-info">${esc(activeWo.id)}</span>` : '')}
                </div>

                <div class="m4e-progress-grid">
                  <div class="m4e-prog-box">
                    <div class="m4e-prog-top">
                      <span>البنود الإلزامية (Required)</span>
                      <span class="m4e-num">${stats.mandatoryDone}/${stats.mandatoryTotal} (${stats.mandatoryPct}%)</span>
                    </div>
                    <div class="m4e-prog-track">
                      <div class="m4e-prog-bar ${stats.mandatoryFail > 0 ? 'm4e-bar-warn' : (stats.mandatoryTotal > 0 && stats.mandatoryDone === stats.mandatoryTotal ? 'm4e-bar-ok' : '')}" style="width:${stats.mandatoryPct}%"></div>
                    </div>
                    <div class="m4e-prog-meta">
                      <span>مكتمل (PASS/NA ومعتمد): ${stats.mandatoryDone}</span>
                      <span>راسب/مُعاد: ${stats.mandatoryFail}</span>
                    </div>
                  </div>

                  <div class="m4e-prog-box">
                    <div class="m4e-prog-top">
                      <span>البنود الاختيارية (Optional)</span>
                      <span class="m4e-num">${stats.optionalDone}/${stats.optionalTotal} (${stats.optionalTotal ? stats.optionalPct : 100}%)</span>
                    </div>
                    <div class="m4e-prog-track">
                      <div class="m4e-prog-bar m4e-bar-opt" style="width:${stats.optionalTotal ? stats.optionalPct : 100}%"></div>
                    </div>
                    <div class="m4e-prog-meta">
                      <span>مكتمل: ${stats.optionalDone}</span>
                      <span>راسب: ${stats.optionalFail}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="m4e-card m4e-gate-card ${isGatePass ? 'm4e-gate-pass' : 'm4e-gate-block'}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                  <div class="m4e-card-title">حالة بوابة G-01 (${esc(wkMeta.stage)})</div>
                  <span class="m4e-gate-pill ${isGatePass ? 'm4e-pill-pass' : 'm4e-pill-block'}">
                    ${isGatePass ? 'PASS — مُجاز' : 'BLOCK — محجوب'}
                  </span>
                </div>
                <div class="m4e-gate-detail">
                  <strong>${esc(gateG1 ? gateG1.label : wkMeta.label)}</strong><br>
                  ${esc(gateG1 ? gateG1.detail : 'لا توجد بيانات بوابة.')}
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#475569;flex-wrap:wrap;gap:6px">
                  <span>الدور الحالي: <strong>${esc(actor.userName)} (${esc(actor.roleId)})</strong></span>
                  <button type="button" class="m4a-btn is-sm is-ghost" id="m4eJumpClosureBtn">الانتقال لشاشة الإقفال ←</button>
                </div>
              </div>
            </div>

            ${wos.length > 1 ? `
              <div class="m4e-wo-strip">
                <span class="m4e-sub">محاضر هذا الحجز (${wos.length}):</span>
                ${wos.map(w => `
                  <button type="button" class="m4e-wo-chip${activeWo && activeWo.id === w.id ? ' m4e-is-selected' : ''}" data-m4e-wo="${esc(w.id)}">
                    <span>${esc(w.id)}</span>
                    <span class="m4a-badge ${w.state === 'CLOSED' ? 'is-ok' : (w.state === 'RETURNED' ? 'is-danger' : 'is-warn')}">${esc(w.state)}</span>
                  </button>`).join('')}
              </div>` : ''}

            <div class="m4e-card">
              <div class="m4e-card-head">
                <div>
                  <div class="m4e-card-title">${esc(activeWo ? activeWo.title : wkMeta.label)}</div>
                  <div class="m4e-sub">${activeWo ? `حالة المحضر: ${esc(activeWo.state)} | المجموع: ${stats.totalCount} بنود فحص` : 'اختر أو أنشئ محضراً لبدء التنفيذ'}</div>
                </div>
                <div class="m4e-filter-bar">
                  <input type="text" class="m4a-input" id="m4eSearchInput" placeholder="بحث في البنود أو الملاحظات..." value="${esc(viewState.filterKeyword)}" style="min-width:190px">
                  <button type="button" class="m4e-toggle-pill${viewState.showOnlyIncomplete ? ' m4e-is-on' : ''}" id="m4eOnlyIncBtn">غير المكتملة فقط</button>
                  ${activeWo ? `<button type="button" class="m4a-btn is-sm" id="m4eAddCheckItemBtn">+ إضافة بند فحص</button>` : ''}
                </div>
              </div>

              <div class="m4e-check-list">
                ${checklistCardsHtml}
              </div>
            </div>

            ${damagePanelHtml}
          ` : `<div class="m4e-card"><div class="m4a-empty">لا توجد حجوزات مسجلة لعرض محاضر الفحص.</div></div>`}
        </div>
      `;

      // Bind scoped interactions inside ctx.mount ONLY (zero document/window listeners!)
      const dismissBtn = ctx.mount.querySelector('[data-m4e-dismiss-flash]');
      if (dismissBtn) {
        dismissBtn.addEventListener('click', () => { flashMsg = null; paint(); });
      }

      ctx.mount.querySelectorAll('[data-m4e-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          const nextTab = btn.getAttribute('data-m4e-tab');
          if (nextTab && nextTab !== viewState.activeTab) {
            viewState.activeTab = nextTab;
            viewState.selectedWoId = '';
            flashMsg = null;
            paint();
          }
        });
      });

      P4.ui.bindDropdowns(ctx.mount, {
        'm4e-booking-filter': val => {
          viewState.selectedBookingId = val;
          viewState.selectedWoId = '';
          flashMsg = null;
          paint();
        }
      });

      ctx.mount.querySelectorAll('[data-m4e-wo]').forEach(btn => {
        btn.addEventListener('click', () => {
          viewState.selectedWoId = btn.getAttribute('data-m4e-wo');
          paint();
        });
      });

      const printBtn = ctx.mount.querySelector('#m4ePrintBtn');
      if (printBtn && activeBooking) {
        printBtn.addEventListener('click', () => {
          openPrintPreview(activeBooking, activeWo, checkLines, stats, gateG1, damageLines, settlement);
        });
      }

      const jumpBtn = ctx.mount.querySelector('#m4eJumpClosureBtn');
      if (jumpBtn && activeBooking) {
        jumpBtn.addEventListener('click', () => {
          P4.nav.openScreen('event-closure', { bookingId: activeBooking.id });
        });
      }

      const emptyCreateBtn = ctx.mount.querySelector('#m4eEmptyCreateBtn');
      if (emptyCreateBtn) {
        emptyCreateBtn.addEventListener('click', () => openCreateChecklistModal(bookings, showFlash));
      }

      const addItemBtn = ctx.mount.querySelector('#m4eAddCheckItemBtn');
      if (addItemBtn && activeWo) {
        addItemBtn.addEventListener('click', () => openAddCheckItemModal(activeWo, showFlash));
      }

      const addDmgBtn = ctx.mount.querySelector('#m4eAddDmgBtn');
      if (addDmgBtn && activeBooking && activeWo) {
        addDmgBtn.addEventListener('click', () => openAddDamageModal(activeBooking, activeWo, showFlash));
      }

      const searchInput = ctx.mount.querySelector('#m4eSearchInput');
      if (searchInput) {
        searchInput.addEventListener('input', () => {
          viewState.filterKeyword = searchInput.value;
          paint();
          const refreshed = ctx.mount.querySelector('#m4eSearchInput');
          if (refreshed) {
            refreshed.focus();
            const len = refreshed.value.length;
            try { refreshed.setSelectionRange(len, len); } catch (e) {}
          }
        });
      }

      const onlyIncBtn = ctx.mount.querySelector('#m4eOnlyIncBtn');
      if (onlyIncBtn) {
        onlyIncBtn.addEventListener('click', () => {
          viewState.showOnlyIncomplete = !viewState.showOnlyIncomplete;
          paint();
        });
      }

      // Checklist execution buttons (PASS direct, FAIL/NA modal with mandatory Arabic note)
      ctx.mount.querySelectorAll('[data-m4e-exec]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (!activeWo) return;
          const result = btn.getAttribute('data-m4e-exec');
          const lineId = btn.getAttribute('data-m4e-line');
          const line = checkLines.find(x => x.id === lineId);
          if (!line) return;

          if (result === 'PASS') {
            const res = P4.ops.checkLine(activeWo.id, line.id, 'PASS', line.note || 'مطابق ومكتمل');
            if (!res.ok) showFlash(res.error || 'تعذر تسجيل النتيجة.', 'err');
            else showFlash(`تم اعتماد البند بنجاح (PASS): ${line.description || line.id}`, 'ok');
          } else {
            openCheckNoteModal(activeWo.id, line, result, showFlash);
          }
        });
      });

      // Request CHECK_EXCEPTION on FAIL/RETURNED lines
      ctx.mount.querySelectorAll('[data-m4e-req-exc]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (!activeBooking || !activeWo) return;
          const lineId = btn.getAttribute('data-m4e-req-exc');
          const line = checkLines.find(x => x.id === lineId);
          if (!line) return;
          openExceptionRequestModal(activeBooking, activeWo, line, showFlash);
        });
      });

      // Four-Eyes CHECK_EXCEPTION decision buttons (APPROVED / RETURNED / REJECTED — never PARTIAL)
      ctx.mount.querySelectorAll('[data-m4e-appr-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          const apprId = btn.getAttribute('data-m4e-appr-id');
          const decision = btn.getAttribute('data-m4e-appr-dec');
          const approval = API.db.get('approvals').find(ap => ap && ap.id === apprId);
          if (!approval) return;

          if (decision === 'APPROVED') {
            const res = P4.ops.decideApproval(approval.id, 'APPROVED', {
              note: 'اعتماد استثناء الفحص عبر مراجعة الأربع أعين',
              expectedRowVersion: approval.row_version
            });
            if (!res.ok) showFlash(res.error || 'تعذر اعتماد الاستثناء.', 'err');
            else showFlash(`تم اعتماد الاستثناء (${approval.id}) بنجاح وتحديث حالة البند.`, 'ok');
          } else {
            openExceptionDecisionModal(approval, decision, showFlash);
          }
        });
      });
    }

    paint();
  }

  API.registerScreen(SCREEN_ID, renderReadinessHandover);
})(window);
