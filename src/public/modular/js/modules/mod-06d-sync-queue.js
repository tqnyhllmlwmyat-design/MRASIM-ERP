(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P6 = global.MRASIM_P6;
  if (!API || !P6) return;

  const STYLE_ID = 'mrasim-mod-06d-style';
  const SCREEN_ID = 'sync-queue';

  const esc = P6.util.esc;
  const normalizeArabic = P6.util.normalizeArabic;
  const formatDateTimeAr = P6.util.formatDateTimeAr;
  const getBranches = P6.util.getBranches;
  const getBranchName = P6.util.getBranchName;

  const STATUS_META = {
    PENDING:  { label: 'بالانتظار',     tone: 'warn',  cls: 'pending' },
    RETRYING: { label: 'إعادة محاولة', tone: 'info',  cls: 'retrying' },
    SYNCED:   { label: 'متزامن',       tone: 'ok',    cls: 'synced' },
    FAILED:   { label: 'رسالة ميتة',   tone: 'err',   cls: 'failed' },
    CONFLICT: { label: 'تعارض مفتوح',  tone: 'err',   cls: 'conflict' }
  };

  const CONFLICT_STATUS_META = {
    OPEN:     { label: 'مفتوح',  tone: 'err' },
    ACKNOWLEDGED: { label: 'تمت المراجعة — غير محلول', tone: 'warn' },
    RESOLVED: { label: 'محلول',  tone: 'ok' }
  };

  const STRATEGY_META = {
    SIGNED_RECEIPT: {label:'تم قبول الدفعة الموقعة',short:'SIGNED_RECEIPT',desc:'أصدر مستلم الدفعة الموثوق إيصالًا حقيقيًا.'},
    ACKNOWLEDGED: {label:'توثيق المراجعة',short:'ACKNOWLEDGED',desc:'تسجيل المراجعة وإغلاق التنبيه فقط. لا تغير السجلات أو حالة تسليم الدفعة.'},
    SERVER_WINS: {
      label: 'اعتماد المركزي (SERVER_WINS)',
      short: 'SERVER_WINS',
      desc: 'اعتماد قيم الخادم المركزي وتحديث حالة الطابور إلى متزامن (SYNCED).'
    },
    LOCAL_WINS: {
      label: 'اعتماد المحلي (LOCAL_WINS)',
      short: 'LOCAL_WINS',
      desc: 'اعتماد قيم الفرع المحلي وإعادة جدولة العملية في الطابور (PENDING).'
    },
    MERGE: {
      label: 'دمج مخصص (MERGE)',
      short: 'MERGE',
      desc: 'اختيار القيمة المعتمدة لكل حقل متعارض وإرسال حزمة الدمج للطابور (PENDING).'
    }
  };

  const ENTITY_LABELS = {
    bookings:       'الحجوزات (bookings)',
    documents:      'الوثائق والفواتير (documents)',
    work_orders:    'أوامر العمل (work_orders)',
    catalog_items:  'الكتالوج والتسعير (catalog_items)',
    ledger_entries: 'قيود الأستاذ (ledger_entries)'
  };

  const OP_KIND_LABELS = {
    CREATE: 'إنشاء (CREATE)',
    UPDATE: 'تعديل (UPDATE)',
    DELETE: 'حذف (DELETE)'
  };

  const DIRECTION_LABELS = {
    PUSH: 'رفع للمركزي (PUSH)',
    PULL: 'سحب من المركزي (PULL)'
  };

  const state = {
    tab: 'outbox', // 'outbox' | 'conflicts'
    branch: 'ALL',
    status: 'ALL',
    conflictStatus: 'ALL',
    entityType: 'ALL',
    q: '',
    banner: null // { tone, text }
  };

  let _activeContainer = null;

  // =========================================================================
  // 1. Scoped Styles (m6d- prefix)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      .m6d-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m6d-banner {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 11px 14px; border-radius: 12px; font-size: 13px; font-weight: 700;
        border: 1px solid transparent;
      }
      .m6d-banner-ok   { background: #dcfce7; color: #166534; border-color: #bbf7d0; }
      .m6d-banner-warn { background: #fef3c7; color: #92400e; border-color: #fde68a; }
      .m6d-banner-err  { background: #fee2e2; color: #991b1b; border-color: #fecaca; }
      .m6d-banner-info { background: #e0f2fe; color: #075985; border-color: #bae6fd; }
      .m6d-banner-close {
        background: transparent; border: none; color: inherit; cursor: pointer;
        font-size: 15px; font-weight: 800; padding: 2px 6px; border-radius: 6px;
      }
      .m6d-banner-close:hover { background: rgba(0,0,0,.06); }

      .m6d-kpis-5 {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 12px;
      }
      @media (max-width: 1100px) {
        .m6d-kpis-5 { grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); }
      }
      .m6d-kpi-btn {
        background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0);
        border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column;
        gap: 6px; text-align: right; cursor: pointer; font-family: inherit;
        box-shadow: 0 1px 2px rgba(15,23,42,.04);
        transition: border-color .15s, box-shadow .15s, transform .12s;
      }
      .m6d-kpi-btn:hover { border-color: #94a3b8; transform: translateY(-1px); }
      .m6d-kpi-btn.active { border-color: var(--primary, #0f766e); box-shadow: 0 0 0 3px rgba(15,118,110,.14); }
      .m6d-kpi-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; }
      .m6d-kpi-code { font-size: 10.5px; font-weight: 700; color: #64748b; direction: ltr; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
      .m6d-kpi-label { font-size: 12.5px; font-weight: 700; color: #475569; }
      .m6d-kpi-val { font-size: 24px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.15; }
      .m6d-kpi-val.pending  { color: #b45309; }
      .m6d-kpi-val.retrying { color: #0369a1; }
      .m6d-kpi-val.synced   { color: #15803d; }
      .m6d-kpi-val.failed   { color: #b91c1c; }
      .m6d-kpi-val.conflict { color: #be123c; }
      .m6d-kpi-sub { font-size: 11px; color: #64748b; }

      .m6d-tabs {
        display: flex; flex-wrap: wrap; gap: 8px;
        border-bottom: 1px solid var(--border, #e2e8f0);
        padding-bottom: 0;
      }
      .m6d-tab {
        display: inline-flex; align-items: center; gap: 8px;
        padding: 10px 16px; border: 1px solid transparent; border-bottom: 2px solid transparent;
        background: transparent; color: #64748b; font-family: inherit;
        font-size: 13.5px; font-weight: 700; cursor: pointer;
        border-radius: 10px 10px 0 0; margin-bottom: -1px;
        transition: color .15s, background .15s, border-color .15s;
      }
      .m6d-tab:hover { color: #0f172a; background: #f8fafc; }
      .m6d-tab.active {
        color: var(--primary, #0f766e);
        background: var(--surface, #fff);
        border-color: var(--border, #e2e8f0);
        border-bottom-color: var(--primary, #0f766e);
      }
      .m6d-tab-count {
        display: inline-flex; align-items: center; justify-content: center;
        min-width: 22px; height: 20px; padding: 0 6px; border-radius: 999px;
        font-size: 11px; font-weight: 800; background: #f1f5f9; color: #334155;
        font-variant-numeric: tabular-nums;
      }
      .m6d-tab.active .m6d-tab-count { background: #ccfbf1; color: #0f766e; }
      .m6d-tab-count.err { background: #fee2e2; color: #991b1b; }

      .m6d-filters {
        display: flex; flex-wrap: wrap; gap: 10px; align-items: center;
        background: #f8fafc; border: 1px solid var(--border, #e2e8f0);
        border-radius: 12px; padding: 10px 12px;
      }
      .m6d-filter-item { display: flex; flex-direction: column; gap: 3px; }
      .m6d-filter-lbl { font-size: 11px; font-weight: 700; color: #64748b; }
      .m6d-search-wrap { flex: 1 1 220px; display: flex; flex-direction: column; gap: 3px; }
      .m6d-search-wrap .m6a-input { width: 100%; box-sizing: border-box; }

      .m6d-err-cell { max-width: 240px; font-size: 11.5px; color: #991b1b; line-height: 1.4; word-break: break-word; }
      .m6d-ok-muted { font-size: 12px; color: #94a3b8; }
      .m6d-attempts { display: inline-flex; align-items: center; gap: 6px; font-variant-numeric: tabular-nums; font-weight: 700; }
      .m6d-attempts-bar { width: 48px; height: 6px; border-radius: 999px; background: #e2e8f0; overflow: hidden; display: inline-block; }
      .m6d-attempts-fill { height: 100%; border-radius: 999px; background: #0f766e; }
      .m6d-attempts-fill.warn { background: #d97706; }
      .m6d-attempts-fill.err  { background: #dc2626; }
      .m6d-row-conflict td { background: #fff1f2; }
      .m6d-row-conflict:hover td { background: #ffe4e6; }
      .m6d-row-failed td { background: #fef2f2; }
      .m6d-row-failed:hover td { background: #fee2e2; }

      .m6d-meta-grid {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
        gap: 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px;
      }
      .m6d-meta-cell { display: flex; flex-direction: column; gap: 2px; }
      .m6d-meta-k { font-size: 11px; color: #64748b; font-weight: 700; }
      .m6d-meta-v { font-size: 12.5px; color: #0f172a; font-weight: 700; word-break: break-word; }

      .m6d-payload-box {
        background: #0f172a; color: #e2e8f0; border-radius: 10px; padding: 12px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
        direction: ltr; text-align: left; overflow-x: auto; white-space: pre-wrap; word-break: break-word;
        margin: 0;
      }

      .m6d-warn-box {
        background: #fef2f2; border: 1px solid #fecaca; color: #991b1b;
        border-radius: 10px; padding: 10px 12px; font-size: 12.5px; line-height: 1.55;
      }
      .m6d-info-box {
        background: #f0fdfa; border: 1px solid #99f6e4; color: #115e59;
        border-radius: 10px; padding: 10px 12px; font-size: 12.5px; line-height: 1.55;
      }

      .m6d-diff-grid { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      .m6d-diff-grid th {
        text-align: right; padding: 9px 10px; background: #f1f5f9; color: #334155;
        font-weight: 800; border: 1px solid #e2e8f0; white-space: nowrap;
      }
      .m6d-diff-grid td {
        padding: 9px 10px; border: 1px solid #e2e8f0; vertical-align: top; word-break: break-word;
      }
      .m6d-val-local  { background: #fefce8; color: #713f12; font-weight: 600; }
      .m6d-val-remote { background: #eff6ff; color: #1e3a8a; font-weight: 600; }
      .m6d-val-chosen { box-shadow: inset 0 0 0 2px #0f766e; background: #f0fdfa; color: #0f766e; }

      .m6d-strategies { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
      @media (max-width: 600px) { .m6d-strategies { grid-template-columns: 1fr; } }
      .m6d-strat-btn {
        display: flex; flex-direction: column; gap: 4px; align-items: flex-start; text-align: right;
        padding: 10px 12px; border-radius: 11px; border: 1px solid #cbd5e1;
        background: #fff; color: #0f172a; font-family: inherit; cursor: pointer;
        transition: border-color .15s, background .15s, box-shadow .15s;
      }
      .m6d-strat-btn:hover:not(:disabled) { background: #f8fafc; border-color: #94a3b8; }
      .m6d-strat-btn.active {
        border-color: var(--primary, #0f766e); background: #f0fdfa;
        box-shadow: 0 0 0 2px rgba(15,118,110,.18);
      }
      .m6d-strat-btn:disabled { opacity: .45; cursor: not-allowed; }
      .m6d-strat-name { font-size: 12.5px; font-weight: 800; }
      .m6d-strat-code { font-size: 10.5px; color: #64748b; direction: ltr; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }

      .m6d-merge-choice { display: inline-flex; gap: 6px; }
      .m6d-merge-pill {
        height: 26px; padding: 0 9px; border-radius: 999px; border: 1px solid #cbd5e1;
        background: #fff; color: #334155; font-family: inherit; font-size: 11.5px; font-weight: 700;
        cursor: pointer;
      }
      .m6d-merge-pill.active { background: #0f766e; border-color: #0f766e; color: #fff; }
      .m6d-modal-err {
        background: #fee2e2; color: #991b1b; border: 1px solid #fecaca;
        border-radius: 9px; padding: 8px 11px; font-size: 12.5px; font-weight: 700;
      }
    `;
    document.head.appendChild(s);
  }

  // =========================================================================
  // 2. Helpers
  // =========================================================================
  function setBanner(tone, text) {
    state.banner = { tone: tone || 'info', text: String(text || '') };
  }

  function clearBanner() {
    state.banner = null;
  }

  function statusBadge(st) {
    const m = STATUS_META[st] || { label: st || 'غير معروف', tone: 'muted' };
    return P6.ui.badge(m.label, m.tone);
  }

  function conflictBadge(st) {
    const m = CONFLICT_STATUS_META[st] || { label: st || '—', tone: 'muted' };
    return P6.ui.badge(m.label, m.tone);
  }

  function formatFieldVal(v) {
    if (v === undefined || v === null) return '—';
    if (typeof v === 'object') return JSON.stringify(v);
    if (typeof v === 'number') return v.toLocaleString('en-US');
    return String(v);
  }

  function getBranchOptions() {
    const opts = [{ label: 'جميع الفروع', value: 'ALL' }];
    getBranches().forEach(b => {
      opts.push({ label: b.name_ar || b.name || b.id, value: b.id });
    });
    return opts;
  }

  function getEntityTypeOptions() {
    const dynamic = new Set(Object.keys(ENTITY_LABELS));
    P6.sync.listQueue({}).forEach(r => { if (r.entity_type) dynamic.add(r.entity_type); });
    P6.sync.listConflicts('ALL').forEach(c => { if (c.entity_type) dynamic.add(c.entity_type); });
    const opts = [{ label: 'جميع الكيانات', value: 'ALL' }];
    Array.from(dynamic).sort().forEach(t => {
      opts.push({ label: ENTITY_LABELS[t] || t, value: t });
    });
    return opts;
  }

  function getFilteredQueue() {
    return P6.sync.listQueue({
      unit_id: state.branch,
      status: state.status,
      entity_type: state.entityType,
      q: state.q
    });
  }

  function getFilteredConflicts() {
    const list = P6.sync.listConflicts(state.conflictStatus);
    const q = normalizeArabic(state.q || '');
    return list.filter(c => {
      if (state.branch !== 'ALL' && c.unit_id !== state.branch) return false;
      if (state.entityType !== 'ALL' && c.entity_type !== state.entityType) return false;
      if (q) {
        const diffText = (c.field_diffs || []).map(d => `${d.field} ${d.local_val} ${d.remote_val}`).join(' ');
        const hay = normalizeArabic(`${c.id} ${c.queue_id} ${c.entity_type} ${c.entity_id} ${c.resolution_strategy || ''} ${c.resolution_note || ''} ${diffText}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function findConflictByQueueId(queueId) {
    const all = P6.sync.listConflicts('ALL');
    return all.find(c => c.queue_id === queueId && c.status === 'OPEN') || all.find(c => c.queue_id === queueId) || null;
  }

  // =========================================================================
  // 3. Modals & Drawers
  // =========================================================================
  function openPayloadDrawer(item) {
    const linked = findConflictByQueueId(item.id);
    const payloadObj = {
      id: item.id,
      unit_id: item.unit_id,
      branch_name: getBranchName(item.unit_id),
      direction: item.direction,
      entity_type: item.entity_type,
      entity_id: item.entity_id,
      op_kind: item.op_kind,
      status: item.status,
      attempts: item.attempts,
      max_attempts: item.max_attempts,
      idempotency_key: item.idempotency_key,
      payload_summary: item.payload_summary,
      last_error: item.last_error,
      is_financial_posted: !!item.is_financial_posted,
      created_at: item.created_at,
      updated_at: item.updated_at,
      linked_conflict_id: linked ? linked.id : null
    };

    const bodyHtml = `
      <div class="m6d-meta-grid">
        <div class="m6d-meta-cell"><span class="m6d-meta-k">معرف العملية</span><span class="m6d-meta-v m6a-ltr">${esc(item.id)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">الفرع</span><span class="m6d-meta-v">${esc(getBranchName(item.unit_id))}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">الحالة</span><span class="m6d-meta-v">${statusBadge(item.status)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">الاتجاه / العملية</span><span class="m6d-meta-v m6a-ltr">${esc(item.direction || 'PUSH')} · ${esc(item.op_kind)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">نوع الكيان</span><span class="m6d-meta-v m6a-ltr">${esc(item.entity_type)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">معرف السجل</span><span class="m6d-meta-v m6a-ltr">${esc(item.entity_id)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">المحاولات</span><span class="m6d-meta-v m6a-ltr">${esc(item.attempts || 0)} / ${esc(item.max_attempts || 5)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">مفتاح عدم التكرار</span><span class="m6d-meta-v m6a-ltr">${esc(item.idempotency_key)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">وقت الإنشاء</span><span class="m6d-meta-v m6a-ltr">${esc(formatDateTimeAr(item.created_at))}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">آخر تحديث</span><span class="m6d-meta-v m6a-ltr">${esc(formatDateTimeAr(item.updated_at))}</span></div>
      </div>

      <div class="m6a-field">
        <label>ملخص الحمولة (Payload Summary)</label>
        <div class="m6d-info-box">${esc(item.payload_summary || '—')}</div>
      </div>

      ${item.last_error ? `
        <div class="m6a-field">
          <label>آخر خطأ مسجّل</label>
          <div class="m6d-warn-box m6a-ltr" style="text-align:left;">${esc(item.last_error)}</div>
        </div>
      ` : ''}

      ${linked ? `
        <div class="m6a-field">
          <label>تعارض مرتبط</label>
          <div class="m6d-warn-box" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <span>المعرف: <strong class="m6a-ltr">${esc(linked.id)}</strong> · الحالة: ${esc(linked.status)}</span>
            <button type="button" class="m6a-btn m6a-btn-sm m6a-btn-primary" data-m6d-open-conflict="${esc(linked.id)}">
              ${linked.status === 'OPEN' ? 'فتح حل التعارض' : 'عرض سجل الحل'}
            </button>
          </div>
        </div>
      ` : ''}

      <div class="m6a-field">
        <label>تمثيل الحمولة الكامل (JSON)</label>
        <pre class="m6d-payload-box">${esc(JSON.stringify(payloadObj, null, 2))}</pre>
      </div>
    `;

    const footerHtml = `
      ${item.status !== 'CONFLICT' ? `<button type="button" class="m6a-btn m6a-btn-primary" data-m6d-retry-now>إعادة المحاولة الآن</button>` : ''}
      ${item.status === 'FAILED' ? `<button type="button" class="m6a-btn m6a-btn-danger" data-m6d-purge-now>مسح رسالة ميتة</button>` : ''}
      <button type="button" class="m6a-btn" data-m6a-dclose>إغلاق</button>
    `;

    P6.ui.openDrawer({
      title: `تفاصيل الحمولة — ${item.id}`,
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        const cBtn = wrap.querySelector('[data-m6d-open-conflict]');
        if (cBtn) {
          cBtn.addEventListener('click', () => {
            P6.ui.closeDrawer();
            openConflictModal(linked);
          });
        }
        const rBtn = wrap.querySelector('[data-m6d-retry-now]');
        if (rBtn) {
          rBtn.addEventListener('click', () => {
            P6.ui.closeDrawer();
            handleRetryItem(item.id);
          });
        }
        const pBtn = wrap.querySelector('[data-m6d-purge-now]');
        if (pBtn) {
          pBtn.addEventListener('click', () => {
            P6.ui.closeDrawer();
            openPurgeModal(item);
          });
        }
      }
    });
  }

  function openEnqueueModal() {
    const branchOpts = getBranches().map(b => ({ label: b.name_ar || b.name || b.id, value: b.id }));
    if (!branchOpts.length) branchOpts.push({ label: 'الفرع الرئيسي (BR-SAN)', value: 'BR-SAN' });

    const defaultBranch = state.branch !== 'ALL' ? state.branch : branchOpts[0].value;
    const entityOpts = Object.keys(ENTITY_LABELS).map(k => ({ label: ENTITY_LABELS[k], value: k }));
    const opOpts = Object.keys(OP_KIND_LABELS).map(k => ({ label: OP_KIND_LABELS[k], value: k }));
    const dirOpts = Object.keys(DIRECTION_LABELS).map(k => ({ label: DIRECTION_LABELS[k], value: k }));

    const formState = {
      unit_id: defaultBranch,
      entity_type: 'bookings',
      op_kind: 'UPDATE',
      direction: 'PUSH'
    };

    const suggestedKey = P6.util.uid('IDEM-TST');
    const bodyHtml = `
      <div class="m6d-info-box">
        تُضيف هذه الأداة عملية اختبار جديدة إلى طابور الصادر (<strong>sync_queue</strong>) بحالة <strong>PENDING</strong> للتحقق من تشغيل الدفعات ومفتاح عدم التكرار.
      </div>
      <div id="m6dEnqErr" class="m6d-modal-err" style="display:none;"></div>
      <div class="m6a-grid-2">
        <div class="m6a-field">
          <label>الفرع</label>
          ${P6.ui.dropdownHtml('enq_unit_id', branchOpts, formState.unit_id, 'اختر الفرع')}
        </div>
        <div class="m6a-field">
          <label>نوع الكيان (entity_type)</label>
          ${P6.ui.dropdownHtml('enq_entity_type', entityOpts, formState.entity_type, 'اختر الكيان')}
        </div>
        <div class="m6a-field">
          <label>نوع العملية (op_kind)</label>
          ${P6.ui.dropdownHtml('enq_op_kind', opOpts, formState.op_kind, 'اختر العملية')}
        </div>
        <div class="m6a-field">
          <label>الاتجاه (direction)</label>
          ${P6.ui.dropdownHtml('enq_direction', dirOpts, formState.direction, 'اختر الاتجاه')}
        </div>
      </div>
      <div class="m6a-grid-2">
        <div class="m6a-field">
          <label>معرف السجل (entity_id) *</label>
          <input type="text" class="m6a-input m6a-ltr" id="m6dEnqEntityId" value="BKG-2026-TEST" placeholder="مثال: BKG-2026-901" />
        </div>
        <div class="m6a-field">
          <label>مفتاح عدم التكرار (idempotency_key)</label>
          <input type="text" class="m6a-input m6a-ltr" id="m6dEnqIdem" value="${esc(suggestedKey)}" />
        </div>
      </div>
      <div class="m6a-field">
        <label>ملخص الحمولة (payload_summary) *</label>
        <textarea class="m6a-textarea" id="m6dEnqSummary" placeholder="وصف مختصر للتغيير المطلوب مزامنته...">عملية اختبار لمحرك طابور المزامنة</textarea>
      </div>
    `;

    const footerHtml = `
      <button type="button" class="m6a-btn" data-m6a-close>إلغاء</button>
      <button type="button" class="m6a-btn m6a-btn-primary" id="m6dEnqSubmit">إضافة للطابور</button>
    `;

    P6.ui.openModal({
      title: 'إضافة عملية اختبار للطابور (Enqueue)',
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        P6.ui.bindDropdowns(wrap, (name, val) => {
          if (name === 'enq_unit_id') formState.unit_id = val;
          else if (name === 'enq_entity_type') formState.entity_type = val;
          else if (name === 'enq_op_kind') formState.op_kind = val;
          else if (name === 'enq_direction') formState.direction = val;
        });

        wrap.querySelector('#m6dEnqSubmit').addEventListener('click', () => {
          const errBox = wrap.querySelector('#m6dEnqErr');
          const entityId = (wrap.querySelector('#m6dEnqEntityId').value || '').trim();
          const idemKey = (wrap.querySelector('#m6dEnqIdem').value || '').trim();
          const summary = (wrap.querySelector('#m6dEnqSummary').value || '').trim();

          if (!entityId) {
            errBox.textContent = 'يرجى إدخال معرف السجل (entity_id).';
            errBox.style.display = 'block';
            return;
          }
          if (!summary) {
            errBox.textContent = 'يرجى إدخال ملخص الحمولة.';
            errBox.style.display = 'block';
            return;
          }

          const res = P6.sync.enqueue({
            unit_id: formState.unit_id,
            entity_type: formState.entity_type,
            entity_id: entityId,
            op_kind: formState.op_kind,
            direction: formState.direction,
            idempotency_key: idemKey || P6.util.uid('IDEM'),
            payload_summary: summary
          });

          if (!res || !res.ok) {
            errBox.textContent = (res && res.error) || 'تعذرت إضافة العملية للطابور.';
            errBox.style.display = 'block';
            return;
          }

          P6.ui.closeModal();
          state.tab = 'outbox';
          setBanner('ok', `تمت إضافة عملية الاختبار ${res.item.id} (${res.item.entity_id}) إلى طابور الصادر بحالة PENDING.`);
          rerender();
        });
      }
    });
  }

  function openPurgeModal(item) {
    const bodyHtml = `
      <div class="m6d-warn-box">
        <strong>تحذير أمني نهائي:</strong> سيؤدي هذا الإجراء إلى مسح الرسالة الميتة التالية من طابور الصادر نهائياً وتسجيل الحدث في سجل التدقيق (<span class="m6a-ltr">SYNC_DEAD_LETTER_PURGED</span>).
        لا يُسمح بمسح العمليات المالية المرحّلة (<span class="m6a-ltr">ledger_entries</span>).
      </div>
      <div class="m6d-meta-grid">
        <div class="m6d-meta-cell"><span class="m6d-meta-k">معرف الطابور</span><span class="m6d-meta-v m6a-ltr">${esc(item.id)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">الفرع</span><span class="m6d-meta-v">${esc(getBranchName(item.unit_id))}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">الكيان / السجل</span><span class="m6d-meta-v m6a-ltr">${esc(item.entity_type)} · ${esc(item.entity_id)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">عدد المحاولات</span><span class="m6d-meta-v m6a-ltr">${esc(item.attempts)} / ${esc(item.max_attempts)}</span></div>
      </div>
      <div id="m6dPurgeErr" class="m6d-modal-err" style="display:none;"></div>
      <div class="m6a-field">
        <label>للتأكيد، اكتب كلمة <strong class="m6a-ltr">PURGE</strong> كما هي تماماً:</label>
        <input type="text" class="m6a-input m6a-ltr" id="m6dPurgeInput" placeholder="PURGE" autocomplete="off" />
      </div>
    `;

    const footerHtml = `
      <button type="button" class="m6a-btn" data-m6a-close>إلغاء</button>
      <button type="button" class="m6a-btn m6a-btn-danger" id="m6dPurgeSubmit" disabled>تأكيد مسح الرسالة الميتة</button>
    `;

    P6.ui.openModal({
      title: `مسح رسالة ميتة — ${item.id}`,
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        const inp = wrap.querySelector('#m6dPurgeInput');
        const submit = wrap.querySelector('#m6dPurgeSubmit');
        const errBox = wrap.querySelector('#m6dPurgeErr');

        inp.addEventListener('input', () => {
          submit.disabled = inp.value.trim() !== 'PURGE';
          errBox.style.display = 'none';
        });

        submit.addEventListener('click', () => {
          const typed = inp.value.trim();
          if (typed !== 'PURGE') {
            errBox.textContent = 'يجب كتابة كلمة PURGE حرفياً للتأكيد.';
            errBox.style.display = 'block';
            return;
          }
          const res = P6.sync.purgeDeadLetter(item.id, typed);
          if (!res || !res.ok) {
            errBox.textContent = (res && res.error) || 'فشل مسح الرسالة الميتة.';
            errBox.style.display = 'block';
            return;
          }
          P6.ui.closeModal();
          setBanner('ok', `تم مسح الرسالة الميتة ${item.id} (${item.entity_id}) وتوثيق العملية في سجل التدقيق.`);
          rerender();
        });
      }
    });
  }

  function openConflictModal(conflict) {
    if (!conflict) {
      setBanner('warn', 'لم يتم العثور على سجل تعارض مرتبط بهذا العنصر.');
      rerender();
      return;
    }

    const isResolved = conflict.status !== 'OPEN';
    const isLedger = conflict.entity_type === 'ledger_entries';
    const diffs = Array.isArray(conflict.field_diffs) ? conflict.field_diffs : [];
    let selectedStrategy = isResolved ? (STRATEGY_META[conflict.resolution_strategy]?conflict.resolution_strategy:'ACKNOWLEDGED') : 'ACKNOWLEDGED';

    // Track per-field side when MERGE is selected
    const mergeChoices = {};
    diffs.forEach(d => {
      mergeChoices[d.field] = 'remote';
    });

    function buildDiffRowsHtml() {
      if (!diffs.length) {
        return `<tr><td colspan="4" class="m6a-empty">لا توجد فروقات حقول تفصيلية مسجّلة.</td></tr>`;
      }
      return diffs.map(d => {
        const localChosen = (selectedStrategy === 'LOCAL_WINS') || (selectedStrategy === 'MERGE' && mergeChoices[d.field] === 'local');
        const remoteChosen = (selectedStrategy === 'SERVER_WINS') || (selectedStrategy === 'MERGE' && mergeChoices[d.field] === 'remote');
        const choiceCol = selectedStrategy === 'MERGE' && !isResolved
          ? `
            <td>
              <div class="m6d-merge-choice">
                <button type="button" class="m6d-merge-pill ${mergeChoices[d.field] === 'local' ? 'active' : ''}" data-m6d-mfield="${esc(d.field)}" data-m6d-mside="local">المحلي</button>
                <button type="button" class="m6d-merge-pill ${mergeChoices[d.field] === 'remote' ? 'active' : ''}" data-m6d-mfield="${esc(d.field)}" data-m6d-mside="remote">المركزي</button>
              </div>
            </td>
          `
          : `<td>${localChosen ? P6.ui.badge('المحلي', 'warn') : P6.ui.badge('المركزي', 'info')}</td>`;

        return `
          <tr>
            <td class="m6a-ltr"><strong>${esc(d.field)}</strong></td>
            <td class="m6d-val-local ${localChosen ? 'm6d-val-chosen' : ''}">${esc(formatFieldVal(d.local_val))}</td>
            <td class="m6d-val-remote ${remoteChosen ? 'm6d-val-chosen' : ''}">${esc(formatFieldVal(d.remote_val))}</td>
            ${choiceCol}
          </tr>
        `;
      }).join('');
    }

    const bodyHtml = `
      <div class="m6d-meta-grid">
        <div class="m6d-meta-cell"><span class="m6d-meta-k">معرف التعارض</span><span class="m6d-meta-v m6a-ltr">${esc(conflict.id)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">عملية الطابور المرتبطة</span><span class="m6d-meta-v m6a-ltr">${esc(conflict.queue_id)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">الفرع</span><span class="m6d-meta-v">${esc(getBranchName(conflict.unit_id))}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">الكيان / السجل</span><span class="m6d-meta-v m6a-ltr">${esc(conflict.entity_type)} · ${esc(conflict.entity_id)}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">المعدّل محلياً</span><span class="m6d-meta-v m6a-ltr">${esc(conflict.local_actor || '—')} · ${esc(formatDateTimeAr(conflict.local_updated_at))}</span></div>
        <div class="m6d-meta-cell"><span class="m6d-meta-k">المعدّل مركزياً</span><span class="m6d-meta-v m6a-ltr">${esc(conflict.remote_actor || '—')} · ${esc(formatDateTimeAr(conflict.remote_updated_at))}</span></div>
      </div>

      ${isLedger ? `
        <div class="m6d-warn-box">
          يُمنع الدمج العشوائي (<strong>MERGE</strong>) لقيود دفتر الأستاذ المتوازنة (<span class="m6a-ltr">ledger_entries</span>). يمكن توثيق المراجعة دون تعديل القيد.
        </div>
      ` : ''}

      ${isResolved ? `
        <div class="m6d-info-box">
          <strong>تم حل هذا التعارض مسبقاً:</strong><br/>
          الاستراتيجية المعتمدة: <strong class="m6a-ltr">${esc(conflict.resolution_strategy || '—')}</strong>
          · بواسطة: <strong class="m6a-ltr">${esc(conflict.resolved_by || '—')}</strong>
          · في: <strong class="m6a-ltr">${esc(formatDateTimeAr(conflict.resolved_at))}</strong><br/>
          ملاحظة الحل: ${esc(conflict.resolution_note || '—')}
        </div>
      ` : ''}

      <div id="m6dConfErr" class="m6d-modal-err" style="display:none;"></div>

      <div class="m6a-field">
        <label>مقارنة الحقول المتعارضة جنباً إلى جنب (Side-by-Side Diff)</label>
        <div class="m6a-table-wrap">
          <table class="m6d-diff-grid">
            <thead>
              <tr>
                <th>الحقل (field)</th>
                <th>القيمة المحلية (Local)</th>
                <th>القيمة المركزية (Remote)</th>
                <th>القيمة المعتمدة</th>
              </tr>
            </thead>
            <tbody id="m6dDiffTbody">${buildDiffRowsHtml()}</tbody>
          </table>
        </div>
      </div>

      ${!isResolved ? `
        <div class="m6a-field">
          <label>استراتيجية حل التعارض</label>
          <div class="m6d-strategies" id="m6dStratGroup">
            ${['ACKNOWLEDGED'].map(key => {
              const sm = STRATEGY_META[key];
              const disabled = key === 'MERGE' && isLedger;
              return `
                <button type="button" class="m6d-strat-btn ${selectedStrategy === key ? 'active' : ''}" data-m6d-strat="${key}" ${disabled ? 'disabled' : ''}>
                  <span class="m6d-strat-name">${esc('توثيق المراجعة')}</span>
                  <span class="m6d-strat-code">${esc(sm.short)}</span>
                </button>
              `;
            }).join('')}
          </div>
          <div class="m6a-kpi-sub" id="m6dStratDesc">${esc(STRATEGY_META[selectedStrategy].desc)}</div>
        </div>

        <div class="m6a-field">
          <label>ملاحظة الحل والتوثيق (إلزامية) *</label>
          <textarea class="m6a-textarea" id="m6dConfNote" placeholder="اشرح سبب اختيار هذه الاستراتيجية لتوثيقها في سجل التدقيق..."></textarea>
        </div>
      ` : ''}
    `;

    const footerHtml = isResolved
      ? `<button type="button" class="m6a-btn" data-m6a-close>إغلاق</button>`
      : `
        <button type="button" class="m6a-btn" data-m6a-close>إلغاء</button>
        <button type="button" class="m6a-btn m6a-btn-primary" id="m6dConfSubmit">توثيق مراجعة التعارض</button>
      `;

    P6.ui.openModal({
      title: isResolved ? `تفاصيل التعارض المحلول — ${conflict.id}` : `حل التعارض — ${conflict.id} (${conflict.entity_id})`,
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        if (isResolved) return;

        const tbody = wrap.querySelector('#m6dDiffTbody');
        const stratDesc = wrap.querySelector('#m6dStratDesc');
        const errBox = wrap.querySelector('#m6dConfErr');

        function bindMergeButtons() {
          wrap.querySelectorAll('[data-m6d-mfield]').forEach(btn => {
            btn.addEventListener('click', () => {
              const f = btn.getAttribute('data-m6d-mfield');
              const side = btn.getAttribute('data-m6d-mside');
              mergeChoices[f] = side;
              tbody.innerHTML = buildDiffRowsHtml();
              bindMergeButtons();
            });
          });
        }

        function updateDiffView() {
          tbody.innerHTML = buildDiffRowsHtml();
          if (stratDesc) stratDesc.textContent = STRATEGY_META[selectedStrategy].desc;
          bindMergeButtons();
        }

        wrap.querySelectorAll('[data-m6d-strat]').forEach(btn => {
          btn.addEventListener('click', () => {
            if (btn.disabled) return;
            selectedStrategy = btn.getAttribute('data-m6d-strat');
            wrap.querySelectorAll('[data-m6d-strat]').forEach(x => x.classList.remove('active'));
            btn.classList.add('active');
            errBox.style.display = 'none';
            updateDiffView();
          });
        });

        bindMergeButtons();

        wrap.querySelector('#m6dConfSubmit').addEventListener('click', async () => {
          const noteEl = wrap.querySelector('#m6dConfNote');
          const note = (noteEl.value || '').trim();
          if (!note) {
            errBox.textContent = 'ملاحظة الحل إلزامية لتوثيق القرار في سجل التدقيق.';
            errBox.style.display = 'block';
            noteEl.focus();
            return;
          }

          let mergedPatch = null;
          if (selectedStrategy === 'MERGE') {
            mergedPatch = {};
            diffs.forEach(d => {
              mergedPatch[d.field] = mergeChoices[d.field] === 'local' ? d.local_val : d.remote_val;
            });
          }

          const res = await P6.sync.resolveConflict(conflict.id, selectedStrategy, mergedPatch, note);
          if (!res || !res.ok) {
            errBox.textContent = (res && res.error) || 'فشل حل التعارض.';
            errBox.style.display = 'block';
            return;
          }

          P6.ui.closeModal();
          setBanner('ok', `تم توثيق مراجعة التعارض ${conflict.id} دون تغيير الدفعة الموقعة.`);
          rerender();
        });
      }
    });
  }

  // =========================================================================
  // 4. Actions
  // =========================================================================
  async function handleRunSyncBatch() {
    const res = await P6.sync.runSyncBatch({ unit_id: state.branch });
    if (!res || !res.ok) {
      setBanner('err', (res && res.error) || 'تعذر تشغيل دفعة المزامنة.');
    } else {
      setBanner(res.retry?'err':res.synced>0?'ok':'info', 'تسليم مؤكد: '+res.synced+'؛ المتبقي: '+(res.pending??'غير معروف')+'؛ السياسة: '+(res.policy?.status||'غير متاحة')+'؛ طلبات الحجز: '+(res.intent?.status||'غير متاحة'));
    }
    rerender();
  }

  async function handleRetryItem(id) {
    const res = await P6.sync.retryItem(id);
    if (!res || !res.ok) {
      setBanner('err', (res && res.error) || 'تعذرت إعادة المحاولة.');
    } else {
      setBanner('ok', `تمت إعادة مزامنة العملية ${id} (${res.item.entity_id}) بنجاح وتوثيق الحدث (SYNC_ITEM_RETRIED).`);
    }
    rerender();
  }

  function handlePrintReport() {
    const stats = P6.sync.getStats();
    const queue = getFilteredQueue();
    const conflicts = getFilteredConflicts();
    const branchLabel = state.branch === 'ALL' ? 'جميع الفروع' : getBranchName(state.branch);

    const kpiHtml = `
      <table style="margin-bottom:14px;">
        <thead>
          <tr>
            <th>الإجمالي</th>
            <th>بالانتظار (PENDING)</th>
            <th>إعادة محاولة (RETRYING)</th>
            <th>متزامن (SYNCED)</th>
            <th>رسائل ميتة (FAILED)</th>
            <th>تعارضات مفتوحة (CONFLICT)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="text-align:center;font-weight:800;">${stats.total}</td>
            <td style="text-align:center;font-weight:800;">${stats.PENDING}</td>
            <td style="text-align:center;font-weight:800;">${stats.RETRYING}</td>
            <td style="text-align:center;font-weight:800;">${stats.SYNCED}</td>
            <td style="text-align:center;font-weight:800;">${stats.FAILED}</td>
            <td style="text-align:center;font-weight:800;">${stats.CONFLICT}</td>
          </tr>
        </tbody>
      </table>
    `;

    const outboxHtml = `
      <h3 style="margin:14px 0 6px;font-size:13px;">طابور الصادر (Outbox) — ${queue.length} سجل</h3>
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>الفرع</th>
            <th>الكيان</th>
            <th>السجل</th>
            <th>العملية</th>
            <th>الحالة</th>
            <th>المحاولات</th>
            <th>مفتاح عدم التكرار</th>
            <th>آخر خطأ</th>
          </tr>
        </thead>
        <tbody>
          ${queue.length ? queue.map(r => `
            <tr>
              <td class="m6a-ltr">${esc(r.id)}</td>
              <td>${esc(getBranchName(r.unit_id))}</td>
              <td class="m6a-ltr">${esc(r.entity_type)}</td>
              <td class="m6a-ltr">${esc(r.entity_id)}</td>
              <td class="m6a-ltr">${esc(r.op_kind)}</td>
              <td>${esc((STATUS_META[r.status] || {}).label || r.status)}</td>
              <td class="m6a-ltr">${esc(r.attempts || 0)}/${esc(r.max_attempts || 5)}</td>
              <td class="m6a-ltr">${esc(r.idempotency_key)}</td>
              <td>${esc(r.last_error || '—')}</td>
            </tr>
          `).join('') : '<tr><td colspan="9" style="text-align:center;">لا توجد سجلات مطابقة.</td></tr>'}
        </tbody>
      </table>
    `;

    const conflictsHtml = `
      <h3 style="margin:16px 0 6px;font-size:13px;">التعارضات المفتوحة والمحلولة — ${conflicts.length} سجل</h3>
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>الطابور</th>
            <th>الفرع</th>
            <th>الكيان / السجل</th>
            <th>الحالة</th>
            <th>الاستراتيجية</th>
            <th>ملاحظة الحل</th>
          </tr>
        </thead>
        <tbody>
          ${conflicts.length ? conflicts.map(c => `
            <tr>
              <td class="m6a-ltr">${esc(c.id)}</td>
              <td class="m6a-ltr">${esc(c.queue_id)}</td>
              <td>${esc(getBranchName(c.unit_id))}</td>
              <td class="m6a-ltr">${esc(c.entity_type)} · ${esc(c.entity_id)}</td>
              <td>${esc((CONFLICT_STATUS_META[c.status] || {}).label || c.status)}</td>
              <td class="m6a-ltr">${esc(c.resolution_strategy || '—')}</td>
              <td>${esc(c.resolution_note || '—')}</td>
            </tr>
          `).join('') : '<tr><td colspan="7" style="text-align:center;">لا توجد تعارضات مطابقة.</td></tr>'}
        </tbody>
      </table>
    `;

    P6.print.renderPrintSheet(
      'تقرير المزامنة والطابور والتعارضات',
      `النطاق: ${branchLabel} · الشاشة #46 (sync-queue)`,
      kpiHtml + outboxHtml + conflictsHtml
    );
  }

  // =========================================================================
  // 5. Render Helpers
  // =========================================================================
  function openDeliveryHistory(container){
    // Dedicated read-only history, independent of the short realtime projection.
    const panel=document.createElement('section');panel.className='m6a-card';
    panel.innerHTML=`<div class="m6a-head"><h3>سجل التسليم الموثق</h3><button class="m6a-btn" data-close>إغلاق</button></div>
      <div class="m6d-filters"><label>معرف الدفعة <input class="m6a-input" data-batch></label>
      <label>من (UTC) <input type="date" class="m6a-input" data-from></label>
      <label>إلى (UTC) <input type="date" class="m6a-input" data-to></label>
      <button class="m6a-btn" data-find>بحث</button></div>
      <p data-result aria-live="polite"></p><div data-table></div>
      <button class="m6a-btn" data-prev>السابق</button><button class="m6a-btn" data-next>التالي</button>`;
    container.prepend(panel);let page=1,busy=false;
    const get=k=>panel.querySelector('[data-'+k+']');
    async function fetchPage(n){
      if(busy)return;busy=true;get('result').textContent='جارٍ تحميل سجل الخادم…';
      try{
        const response=await global.MRASIM_SQL_ADAPTER.queuePage({page:n,unit_id:state.branch,
          status:['PENDING','RETRYING','SYNCED'].includes(state.status)?state.status:'ALL',batch:get('batch').value.trim(),from:get('from').value,to:get('to').value});
        page=response.page;
        get('result').textContent='الصفحة '+page+'؛ العدد: '+response.total+'؛ عدد المحاولات منذ إضافة سجل المحاولات.';
        get('table').innerHTML='<table class="m6a-table"><thead><tr><th>دفعة</th><th>الفرع</th><th>وقت التسجيل</th><th>الحالة</th><th>محاولات</th><th>آخر محاولة</th><th>مرحلة الخطأ</th><th>الإقرار</th><th>المحاولة التالية (أقرب وقت)</th></tr></thead><tbody>'+
          response.rows.map(row=>'<tr><td>'+esc(row.entity_id)+'</td><td>'+esc(row.unit_id)+'</td><td>'+esc(row.created_at)+'</td><td>'+esc(row.status)+'</td><td>'+esc(row.attempts)+'</td><td>'+esc(row.last_attempt_at||'—')+'</td><td>'+esc(row.error_category||'—')+'</td><td>'+esc(row.acknowledged_at||'—')+'</td><td>'+esc(row.next_attempt_at||'تحددها دورة العامل')+'</td></tr>').join('')+'</tbody></table>';
        get('prev').disabled=page<=1;get('next').disabled=page*response.page_size>=response.total;
      }catch(e){get('table').textContent='';get('result').textContent=e.message||'تعذر تحميل السجل';}
      finally{busy=false;}
    }
    get('close').onclick=()=>panel.remove();get('find').onclick=()=>fetchPage(1);
    get('prev').onclick=()=>fetchPage(Math.max(1,page-1));get('next').onclick=()=>fetchPage(page+1);
    fetchPage(1);
  }

  function renderOutboxTable(rows) {
    if (!rows.length) {
      return P6.ui.emptyState('لا توجد عمليات في طابور الصادر مطابقة للمرشحات الحالية.');
    }
    return `
      <div class="m6a-table-wrap">
        <table class="m6a-table">
          <thead>
            <tr>
              <th>id</th>
              <th>الفرع</th>
              <th>entity_type</th>
              <th>entity_id</th>
              <th>op_kind</th>
              <th>الحالة</th>
              <th>المحاولات</th>
              <th>idempotency_key</th>
              <th>last_error</th>
              <th style="width:46px;text-align:center;">⋮</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => {
              const att = Number(r.attempts || 0);
              const maxAtt = Math.max(1, Number(r.max_attempts || 5));
              const pct = Math.min(100, Math.round((att / maxAtt) * 100));
              const barCls = r.status === 'FAILED' ? 'err' : (att >= maxAtt - 1 ? 'warn' : '');
              const trCls = r.status === 'CONFLICT' ? 'm6d-row-conflict' : (r.status === 'FAILED' ? 'm6d-row-failed' : '');
              return `
                <tr class="${trCls}">
                  <td class="m6a-ltr"><strong>${esc(r.id)}</strong></td>
                  <td>${esc(getBranchName(r.unit_id))}</td>
                  <td class="m6a-ltr">${esc(r.entity_type)}</td>
                  <td class="m6a-ltr">${esc(r.entity_id)}</td>
                  <td class="m6a-ltr">${esc(r.op_kind)}</td>
                  <td>${statusBadge(r.status)}</td>
                  <td>
                    <span class="m6d-attempts m6a-ltr">
                      <span>${esc(att)}/${esc(maxAtt)}</span>
                      <span class="m6d-attempts-bar"><span class="m6d-attempts-fill ${barCls}" style="width:${pct}%;"></span></span>
                    </span>
                  </td>
                  <td class="m6a-ltr">${esc(r.idempotency_key)}</td>
                  <td>
                    ${r.last_error
                      ? `<div class="m6d-err-cell">${esc(r.last_error)}</div>`
                      : `<span class="m6d-ok-muted">—</span>`}
                  </td>
                  <td style="text-align:center;">
                    <button type="button" class="m6a-kebab-btn" data-m6d-kebab="${esc(r.id)}" aria-label="إجراءات">⋮</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderConflictsTable(rows) {
    if (!rows.length) {
      return P6.ui.emptyState('لا توجد تعارضات مفتوحة أو محلولة مطابقة للمرشحات الحالية.');
    }
    return `
      <div class="m6a-table-wrap">
        <table class="m6a-table">
          <thead>
            <tr>
              <th>id</th>
              <th>queue_id</th>
              <th>الفرع</th>
              <th>entity_type / entity_id</th>
              <th>الحقول المتعارضة</th>
              <th>الحالة</th>
              <th>الاستراتيجية</th>
              <th>ملاحظة الحل</th>
              <th>آخر تحديث (محلي / مركزي)</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(c => {
              const fields = (c.field_diffs || []).map(d => d.field).join(', ');
              const isOpen = c.status === 'OPEN';
              return `
                <tr class="${isOpen ? 'm6d-row-conflict' : ''}">
                  <td class="m6a-ltr"><strong>${esc(c.id)}</strong></td>
                  <td class="m6a-ltr">${esc(c.queue_id)}</td>
                  <td>${esc(getBranchName(c.unit_id))}</td>
                  <td class="m6a-ltr">${esc(c.entity_type)}<br/><span style="color:#475569;">${esc(c.entity_id)}</span></td>
                  <td><span class="m6a-ltr">${esc((c.field_diffs || []).length)}</span> حقل: <span class="m6a-ltr" style="color:#475569;">${esc(fields || '—')}</span></td>
                  <td>${conflictBadge(c.status)}</td>
                  <td class="m6a-ltr">${esc(c.resolution_strategy || '—')}</td>
                  <td style="max-width:210px;font-size:12px;">${esc(c.resolution_note || '—')}</td>
                  <td class="m6a-ltr" style="font-size:11px;color:#475569;">
                    L: ${esc(formatDateTimeAr(c.local_updated_at))}<br/>
                    R: ${esc(formatDateTimeAr(c.remote_updated_at))}
                  </td>
                  <td>
                    <button type="button" class="m6a-btn m6a-btn-sm ${isOpen ? 'm6a-btn-primary' : ''}" data-m6d-resolve-btn="${esc(c.id)}">
                      ${isOpen ? 'حل التعارض' : 'عرض التفاصيل'}
                    </button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderTo(container) {
    if (!container) return;
    _activeContainer = container;
    injectStyles();

    const stats = P6.sync.getStats();
    const allConflicts = P6.sync.listConflicts('ALL');
    const openConflictsCount = allConflicts.filter(c => c.status === 'OPEN').length;
    const queueRows = getFilteredQueue();
    const conflictRows = getFilteredConflicts();

    const statusOptions = state.tab === 'outbox'
      ? [
          { label: 'جميع الحالات', value: 'ALL' },
          { label: 'بالانتظار (PENDING)', value: 'PENDING' },
          { label: 'إعادة محاولة (RETRYING)', value: 'RETRYING' },
          { label: 'متزامن (SYNCED)', value: 'SYNCED' },
          { label: 'رسائل ميتة (FAILED)', value: 'FAILED' },
          { label: 'تعارضات مفتوحة (CONFLICT)', value: 'CONFLICT' }
        ]
      : [
          { label: 'جميع التعارضات', value: 'ALL' },
          { label: 'مفتوح (OPEN)', value: 'OPEN' },
          { label: 'تمت المراجعة (ACKNOWLEDGED)', value: 'ACKNOWLEDGED' },
          { label: 'محلول (RESOLVED)', value: 'RESOLVED' }
        ];

    const activeStatusVal = state.tab === 'outbox' ? state.status : state.conflictStatus;
    const hasFilters = state.branch !== 'ALL' || activeStatusVal !== 'ALL' || state.entityType !== 'ALL' || Boolean(state.q);

    const kpis = [
      { key: 'PENDING',  label: 'بالانتظار',     val: stats.PENDING,  sub: 'جاهز للإرسال ضمن الدفعة' },
      { key: 'RETRYING', label: 'إعادة محاولة',  val: stats.RETRYING, sub: 'قيد إعادة الجدولة التلقائية' },
      { key: 'SYNCED',   label: 'متزامن',        val: stats.SYNCED,   sub: 'مكتمل ومطابق مع المركزي' },
      { key: 'FAILED',   label: 'رسائل ميتة',    val: stats.FAILED,   sub: 'يتطلب تدخلاً أو مسحاً موثقاً' },
      { key: 'CONFLICT', label: 'تعارضات مفتوحة', val: stats.CONFLICT, sub: 'بانتظار قرار حل التعارض' }
    ];

    container.innerHTML = `
      <div class="m6d-wrap">
        <div class="m6a-head">
          <div class="m6a-title-block">
            <h2 class="m6a-title">المزامنة والطابور والتعارضات</h2>
            <div class="m6a-sub">الشاشة #46 · إدارة طابور الصادر (Outbox)، الرسائل الميتة، ومقارنة وحل تعارضات التزامن عبر الفروع</div>
          </div>
          <div class="m6a-actions">
            <button type="button" class="m6a-btn m6a-btn-primary" id="m6dRunBatchBtn">تشغيل دفعة المزامنة الآن</button>
            <button type="button" class="m6a-btn" id="m6dHistoryBtn">سجل التسليم الكامل</button>
            <button type="button" class="m6a-btn" id="m6dPrintBtn">طباعة تقرير المزامنة A4</button>
          </div>
        </div>

        ${(()=>{const sync=API.db.getAll().branch_sync;if(!sync)return '';
          const p=sync.global_policy||{},h=sync.attempt_history||{};
          return `<div class="m6d-banner m6d-banner-info">الاتصال الحالي: غير مؤكد باستمرار · آخر محاولة: ${esc(h.last_attempt_at||'—')} · آخر نجاح موثّق: ${esc(h.last_success_at||'—')} · إصدار سياسة المركز المطبق: ${esc(p.root_version??'—')} · الإصدار المركزي الحالي: غير معروف دون طلب حديث · المحاولات الفاشلة المسجلة: ${esc(sync.errors?.recorded_retries??'غير متاح')}</div>`;})()}
        ${stats.truncated?`<div class="m6d-banner m6d-banner-info">يعرض الجدول ${esc(stats.displayed)} من ${esc(stats.total)} دفعة؛ الدفعات المعلقة أولًا، والإحصاءات تشمل كامل سجل الطابور.</div>`:''}
        ${state.banner ? `
          <div class="m6d-banner m6d-banner-${esc(state.banner.tone)}">
            <span>${esc(state.banner.text)}</span>
            <button type="button" class="m6d-banner-close" id="m6dBannerClose" aria-label="إغلاق">✕</button>
          </div>
        ` : ''}

        <div class="m6d-kpis-5">
          ${kpis.map(k => {
            const isActive = state.tab === 'outbox' && state.status === k.key;
            return `
              <button type="button" class="m6d-kpi-btn ${isActive ? 'active' : ''}" data-m6d-kpi="${k.key}">
                <div class="m6d-kpi-top">
                  <span class="m6d-kpi-label">${esc(k.label)}</span>
                  <span class="m6d-kpi-code">${esc(k.key)}</span>
                </div>
                <div class="m6d-kpi-val ${k.key.toLowerCase()}">${esc(k.val)}</div>
                <div class="m6d-kpi-sub">${esc(k.sub)}</div>
              </button>
            `;
          }).join('')}
        </div>

        <div class="m6a-card">
          <div class="m6d-tabs">
            <button type="button" class="m6d-tab ${state.tab === 'outbox' ? 'active' : ''}" data-m6d-tab="outbox">
              <span>طابور الصادر (Outbox)</span>
              <span class="m6d-tab-count">${esc(stats.total)}</span>
            </button>
            <button type="button" class="m6d-tab ${state.tab === 'conflicts' ? 'active' : ''}" data-m6d-tab="conflicts">
              <span>التعارضات المفتوحة والمحلولة (Conflicts)</span>
              <span class="m6d-tab-count ${openConflictsCount > 0 ? 'err' : ''}">${esc(openConflictsCount)} / ${esc(allConflicts.length)}</span>
            </button>
          </div>

          <div class="m6d-filters">
            <div class="m6d-filter-item">
              <span class="m6d-filter-lbl">الفرع</span>
              ${P6.ui.dropdownHtml('branch', getBranchOptions(), state.branch, 'جميع الفروع')}
            </div>
            <div class="m6d-filter-item">
              <span class="m6d-filter-lbl">الحالة</span>
              ${P6.ui.dropdownHtml('status', statusOptions, activeStatusVal, 'جميع الحالات')}
            </div>
            <div class="m6d-filter-item">
              <span class="m6d-filter-lbl">نوع الكيان</span>
              ${P6.ui.dropdownHtml('entityType', getEntityTypeOptions(), state.entityType, 'جميع الكيانات')}
            </div>
            <div class="m6d-search-wrap">
              <span class="m6d-filter-lbl">بحث عربي أو بالمعرّفات</span>
              <input type="text" class="m6a-input" id="m6dSearchInput" value="${esc(state.q)}" placeholder="ابحث بالمعرف، مفتاح عدم التكرار، الكيان، أو نص الخطأ..." />
            </div>
            ${hasFilters ? `
              <div class="m6d-filter-item" style="justify-content:flex-end;margin-top:16px;">
                <button type="button" class="m6a-btn m6a-btn-sm" id="m6dResetFilters">إعادة ضبط</button>
              </div>
            ` : ''}
          </div>

          ${state.tab === 'outbox' ? renderOutboxTable(queueRows) : renderConflictsTable(conflictRows)}
        </div>
      </div>
    `;

    // Bind top toolbar actions
    const runBtn = container.querySelector('#m6dRunBatchBtn');
    if (runBtn) runBtn.addEventListener('click', handleRunSyncBatch);

    const historyBtn=container.querySelector('#m6dHistoryBtn');
    if(historyBtn)historyBtn.addEventListener('click',()=>openDeliveryHistory(container));

    const printBtn = container.querySelector('#m6dPrintBtn');
    if (printBtn) printBtn.addEventListener('click', handlePrintReport);

    const closeBan = container.querySelector('#m6dBannerClose');
    if (closeBan) closeBan.addEventListener('click', () => { clearBanner(); rerender(); });

    // Bind KPI click shortcuts
    container.querySelectorAll('[data-m6d-kpi]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-m6d-kpi');
        state.tab = 'outbox';
        state.status = (state.status === key) ? 'ALL' : key;
        rerender();
      });
    });

    // Bind sub-tabs
    container.querySelectorAll('[data-m6d-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.tab = btn.getAttribute('data-m6d-tab');
        rerender();
      });
    });

    // Bind custom dropdowns
    P6.ui.bindDropdowns(container, (name, val) => {
      if (name === 'branch') state.branch = val;
      else if (name === 'status') {
        if (state.tab === 'outbox') state.status = val;
        else state.conflictStatus = val;
      } else if (name === 'entityType') state.entityType = val;
      rerender();
    });

    // Bind Arabic normalized search (preserving focus & cursor)
    const searchEl = container.querySelector('#m6dSearchInput');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        const pos = searchEl.selectionStart;
        state.q = searchEl.value;
        rerender();
        const nextEl = container.querySelector('#m6dSearchInput');
        if (nextEl) {
          nextEl.focus();
          try { nextEl.setSelectionRange(pos, pos); } catch (_) {}
        }
      });
    }

    const resetBtn = container.querySelector('#m6dResetFilters');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state.branch = 'ALL';
        state.status = 'ALL';
        state.conflictStatus = 'ALL';
        state.entityType = 'ALL';
        state.q = '';
        rerender();
      });
    }

    // Bind Outbox row kebab menus
    container.querySelectorAll('[data-m6d-kebab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-m6d-kebab');
        const item = P6.sync.listQueue({}).find(x => x.id === id);
        if (!item) return;

        const menuItems = [
          {
            label: 'إعادة المحاولة الآن',
            disabled: item.status === 'CONFLICT',
            onClick: () => handleRetryItem(item.id)
          }
        ];

        if (item.status === 'CONFLICT') {
          const linked = findConflictByQueueId(item.id);
          menuItems.push({
            label: 'فتح حل التعارض',
            onClick: () => openConflictModal(linked)
          });
        }

        menuItems.push({
          label: 'عرض تفاصيل الحمولة',
          onClick: () => openPayloadDrawer(item)
        });

        if (item.status === 'FAILED') {
          menuItems.push({
            label: 'مسح رسالة ميتة',
            danger: true,
            onClick: () => openPurgeModal(item)
          });
        }

        P6.ui.openKebab(btn, menuItems);
      });
    });

    // Bind Conflicts tab resolve/view buttons
    container.querySelectorAll('[data-m6d-resolve-btn]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-m6d-resolve-btn');
        const conflict = P6.sync.listConflicts('ALL').find(c => c.id === cid);
        openConflictModal(conflict);
      });
    });
  }

  function rerender() {
    if (_activeContainer) renderTo(_activeContainer);
  }

  function render(container) {
    renderTo(container);
  }

  API.registerScreen(SCREEN_ID, render);
})(window);
