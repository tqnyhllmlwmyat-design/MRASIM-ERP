/*
 * MRASIM ERP — Phase 4 Module 04B: Screen #12 Events Schedule & Live Operations
 * Screen ID: events-schedule | CSS Prefix: m4b- | Style ID: #mrasim-mod-04b-style
 * Build 46 + V46.3 | Zero native controls | Zero per-render global listeners
 */
(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P4 = global.MRASIM_P4;
  if (!API || !P4) return;

  const SCREEN_ID = 'events-schedule';
  const STYLE_ID = 'mrasim-mod-04b-style';
  const TZ = 'Asia/Aden';

  const STATE_META = {
    CONFIRMED: { label: 'مؤكد', cls: 'is-info' },
    IN_PROGRESS: { label: 'قيد التشغيل', cls: 'is-warn' },
    CLOSED: { label: 'مغلق', cls: 'is-ok' },
    ON_HOLD: { label: 'حجز مؤقت', cls: 'is-muted' },
    UNDER_REVIEW: { label: 'قيد المراجعة', cls: 'is-purple' },
    AWAITING_ALTERNATIVE: { label: 'بانتظار بديل', cls: 'is-muted' },
    CANCELLED: { label: 'ملغي', cls: 'is-danger' }
  };

  const viewState = {
    tab: 'ACTIVE',
    branch: '',
    search: ''
  };

  let activeMount = null;
  let activeActionsSlot = null;
  let busSubscribed = false;

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m4b-wrap { display: flex; flex-direction: column; gap: 14px; direction: rtl; }
      .m4b-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
      .m4b-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 13px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; box-shadow: 0 1px 2px rgba(15,23,42,.04); transition: border-color .15s; }
      .m4b-kpi.is-live { border-color: #f59e0b; background: #fffbeb; }
      .m4b-kpi.is-blocked { border-color: #fca5a5; background: #fef2f2; }
      .m4b-kpi.is-ready { border-color: #86efac; background: #f0fdf4; }
      .m4b-kpi-label { font-size: 12px; font-weight: 700; color: var(--text-muted, #64748b); }
      .m4b-kpi-val { font-size: 22px; font-weight: 800; color: var(--text, #0f172a); font-variant-numeric: tabular-nums; line-height: 1.2; }
      .m4b-kpi-sub { font-size: 11px; color: var(--text-muted, #64748b); }
      .m4b-bar { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 13px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
      .m4b-tabs { display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--border, #e2e8f0); padding-bottom: 9px; }
      .m4b-tab { display: inline-flex; align-items: center; gap: 6px; padding: 6px 13px; border-radius: 9px; border: 1px solid transparent; background: transparent; color: var(--text-muted, #475569); font-family: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; transition: all .15s; }
      .m4b-tab:hover { background: var(--surface-alt, #f1f5f9); color: var(--text, #0f172a); }
      .m4b-tab.is-active { background: var(--primary, #1e3a8a); color: #fff; }
      .m4b-tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 18px; padding: 0 5px; border-radius: 999px; font-size: 11px; background: rgba(15,23,42,.08); color: inherit; font-variant-numeric: tabular-nums; }
      .m4b-tab.is-active .m4b-tab-count { background: rgba(255,255,255,.22); color: #fff; }
      .m4b-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; }
      .m4b-search { flex: 1; min-width: 220px; border: 1px solid var(--border, #cbd5e1); border-radius: 9px; padding: 7px 12px; font-size: 13px; font-family: inherit; background: var(--surface, #fff); color: var(--text, #0f172a); outline: none; }
      .m4b-search:focus { border-color: var(--primary, #1e3a8a); box-shadow: 0 0 0 3px rgba(30,58,138,.12); }
      .m4b-clock-pill { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; background: #eff6ff; border: 1px solid #bfdbfe; color: #1e3a8a; font-size: 11.5px; font-weight: 700; white-space: nowrap; }
      .m4b-list { display: flex; flex-direction: column; gap: 12px; }
      .m4b-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 1px 3px rgba(15,23,42,.04); }
      .m4b-card.is-running { border-right: 4px solid #f59e0b; }
      .m4b-card.is-blocked { border-right: 4px solid #dc2626; }
      .m4b-card.is-closed { border-right: 4px solid #16a34a; opacity: .94; }
      .m4b-card.is-ready { border-right: 4px solid #1e3a8a; }
      .m4b-card-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px; }
      .m4b-title-block { display: flex; flex-direction: column; gap: 5px; min-width: 220px; flex: 1; }
      .m4b-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
      .m4b-booking-no { font-size: 12px; font-weight: 800; color: var(--primary, #1e3a8a); background: #eff6ff; border: 1px solid #bfdbfe; padding: 2px 8px; border-radius: 7px; direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; }
      .m4b-event-title { font-size: 15px; font-weight: 800; color: var(--text, #0f172a); }
      .m4b-meta-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 12px; color: var(--text-muted, #475569); }
      .m4b-meta-sep { opacity: .45; }
      .m4b-badges { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .m4b-curr { font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 7px; background: #f8fafc; border: 1px solid #cbd5e1; color: #334155; direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; }
      .m4b-timeline-box { background: var(--surface-alt, #f8fafc); border: 1px solid var(--border, #e2e8f0); border-radius: 11px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
      .m4b-timeline-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; font-weight: 700; color: var(--text-muted, #475569); }
      .m4b-timeline-track { position: relative; display: grid; grid-template-columns: 2fr 5fr 1.5fr; gap: 4px; padding-top: 16px; }
      .m4b-phase { position: relative; border-radius: 8px; padding: 7px 9px; display: flex; flex-direction: column; gap: 2px; border: 1px solid #cbd5e1; background: #e2e8f0; color: #334155; font-size: 11.5px; overflow: hidden; }
      .m4b-phase.is-setup { background: #e0f2fe; border-color: #7dd3fc; color: #0c4a6e; }
      .m4b-phase.is-event { background: #fef3c7; border-color: #fcd34d; color: #78350f; }
      .m4b-phase.is-cleanup { background: #f3e8ff; border-color: #d8b4fe; color: #581c87; }
      .m4b-phase.is-done { background: #dcfce7; border-color: #86efac; color: #14532d; }
      .m4b-phase.is-current { box-shadow: 0 0 0 2px #f59e0b inset; }
      .m4b-phase-label { font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .m4b-phase-time { font-size: 10.5px; opacity: .88; direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; text-align: right; }
      .m4b-now-marker { position: absolute; top: 0; bottom: -2px; width: 2px; background: #dc2626; z-index: 5; pointer-events: none; }
      .m4b-now-tag { position: absolute; top: -2px; right: 50%; transform: translateX(50%); background: #dc2626; color: #fff; font-size: 10px; font-weight: 800; padding: 1px 6px; border-radius: 999px; white-space: nowrap; box-shadow: 0 2px 6px rgba(220,38,38,.35); }
      .m4b-prog-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .m4b-prog-card { border: 1px solid var(--border, #e2e8f0); border-radius: 10px; padding: 8px 11px; display: flex; flex-direction: column; gap: 5px; background: var(--surface, #fff); }
      .m4b-prog-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 700; color: var(--text, #1e293b); }
      .m4b-prog-pct { font-variant-numeric: tabular-nums; direction: ltr; unicode-bidi: embed; font-size: 12px; font-weight: 800; }
      .m4b-prog-sub { font-size: 11px; color: var(--text-muted, #64748b); }
      .m4b-card-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; border-top: 1px solid var(--border, #f1f5f9); padding-top: 10px; }
      .m4b-gate-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; color: var(--text-muted, #475569); }
      .m4b-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .m4b-modal-intro { margin: 0 0 12px; font-size: 13px; color: #334155; line-height: 1.6; }
      .m4b-gate-item { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 11px; border-radius: 10px; border: 1px solid #e2e8f0; background: #f8fafc; }
      .m4b-gate-item.is-pass { border-color: #bbf7d0; background: #f0fdf4; }
      .m4b-gate-item.is-warn { border-color: #fde68a; background: #fffbeb; }
      .m4b-gate-item.is-block { border-color: #fecaca; background: #fef2f2; }
      .m4b-gate-info { display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 190px; }
      .m4b-gate-title { font-size: 12.5px; font-weight: 800; color: #0f172a; }
      .m4b-gate-detail { font-size: 11.5px; color: #475569; }
      .m4b-kebab-btn { min-width: 34px; padding: 6px 8px; font-size: 16px; line-height: 1; }
      .m4b-ltr { direction: ltr; unicode-bidi: embed; font-variant-numeric: tabular-nums; display: inline-block; }
      @media (max-width: 720px) {
        .m4b-prog-grid { grid-template-columns: 1fr; }
        .m4b-timeline-track { grid-template-columns: 1fr; padding-top: 0; }
        .m4b-now-marker { display: none; }
      }
    `;
    document.head.appendChild(style);
  }

  function dateKeyAden(isoOrMs) {
    const d = isoOrMs instanceof Date ? isoOrMs : new Date(isoOrMs);
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  function formatTimeAden(isoOrMs) {
    const d = isoOrMs instanceof Date ? isoOrMs : new Date(isoOrMs);
    if (isNaN(d.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    } catch (e) {
      return d.toISOString().slice(11, 16);
    }
  }

  function formatDateAden(isoOrMs) {
    const d = isoOrMs instanceof Date ? isoOrMs : new Date(isoOrMs);
    if (isNaN(d.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat('ar-YE', { timeZone: TZ, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }).format(d);
    } catch (e) {
      return dateKeyAden(d);
    }
  }

  function getBookingStartMs(b) {
    const raw = b.event_start_at || b.start_at || b.event_date || '';
    const t = new Date(raw).getTime();
    return isNaN(t) ? null : t;
  }

  function getBookingEndMs(b, startMs) {
    const raw = b.event_end_at || b.end_at || '';
    const t = new Date(raw).getTime();
    if (!isNaN(t) && (!startMs || t > startMs)) return t;
    return startMs ? (startMs + 4 * 3600000) : null;
  }

  function isTodayAden(b, todayKey) {
    const s = getBookingStartMs(b);
    if (!s) return false;
    return dateKeyAden(s) === todayKey;
  }

  function computeBookingMetrics(b) {
    const wos = API.db.get('work_orders').filter(w => w && w.booking_id === b.id && w.state !== 'CANCELLED');
    const lines = API.db.get('work_order_lines');
    const tasks = API.db.get('internal_tasks').filter(t => t && t.booking_id === b.id && t.state !== 'CANCELLED');

    const checkKind = b.state === 'CONFIRMED' ? 'READINESS_CHECK' : 'HANDOVER_CHECK';
    let checkWos = wos.filter(w => w.work_kind === checkKind);
    let checkLabel = checkKind === 'READINESS_CHECK' ? 'فحص الجاهزية (قبل البدء)' : 'فحص التسليم (بعد الحفل)';
    if (!checkWos.length && checkKind === 'HANDOVER_CHECK') {
      checkWos = wos.filter(w => w.work_kind === 'READINESS_CHECK');
      checkLabel = 'فحص الجاهزية (لا يوجد تسليم بعد)';
    }

    const checkWoIds = new Set(checkWos.map(w => w.id));
    const checkItems = lines.filter(l => l && checkWoIds.has(l.work_order_id) && l.line_kind === 'CHECK_ITEM');
    const checkDone = checkItems.filter(l =>
      (l.state === 'ACCEPTED' || l.state === 'CLOSED') && (l.check_result === 'PASS' || l.check_result === 'NA')
    ).length;
    const checkTotal = checkItems.length;
    const checkPct = checkTotal > 0 ? Math.round((checkDone / checkTotal) * 100) : (checkWos.length > 0 && checkWos.every(w => w.state === 'CLOSED') ? 100 : 0);

    const supWos = wos.filter(w => w.work_kind === 'SUPPLIER_ORDER' && w.state !== 'DECLINED');
    const supDone = supWos.filter(w => ['DELIVERED', 'CLOSED'].includes(w.state)).length;
    const taskDone = tasks.filter(t => t.state === 'DONE').length;
    const execTotal = supWos.length + tasks.length;
    const execDone = supDone + taskDone;
    const execPct = execTotal > 0 ? Math.round((execDone / execTotal) * 100) : 100;

    const startGate = P4.ops.evaluateBookingGates(b.id, 'START');
    const closeGate = P4.ops.evaluateBookingGates(b.id, 'CLOSE');

    const hasReadinessOrCritBlock = b.state === 'CONFIRMED'
      ? startGate.blockers.some(bl => bl.gateId === 'G-01' || bl.gateId === 'G-05')
      : (b.state === 'IN_PROGRESS' && closeGate.blockers.some(bl => bl.gateId === 'G-01' || bl.gateId === 'G-05'));

    const isReadyToStart = b.state === 'CONFIRMED' && startGate.canProceed;

    return {
      checkLabel,
      checkDone,
      checkTotal,
      checkPct,
      checkWoCount: checkWos.length,
      supDone,
      supTotal: supWos.length,
      taskDone,
      taskTotal: tasks.length,
      execDone,
      execTotal,
      execPct,
      startGate,
      closeGate,
      hasReadinessOrCritBlock,
      isReadyToStart
    };
  }

  function gateJumpTarget(gateId, stage) {
    if (gateId === 'G-01') return { screenId: 'readiness-handover', label: 'فحص الجاهزية والتسليم (#15)', extra: { mode: stage === 'START' ? 'READINESS' : 'HANDOVER' } };
    if (gateId === 'G-02') return { screenId: 'work-orders', label: 'أوامر الموردين (#14)', extra: {} };
    if (gateId === 'G-03') return { screenId: 'internal-tasks', label: 'المهام الداخلية (#13)', extra: {} };
    if (gateId === 'G-04') return { screenId: 'event-closure', label: 'الاعتمادات والإقفال (#16)', extra: {} };
    if (gateId === 'G-05') return { screenId: 'work-orders', label: 'متابعة الشكوى الحرجة (#14)', extra: { workKind: 'COMPLAINT' } };
    return { screenId: 'readiness-handover', label: 'فتح الجاهزية (#15)', extra: {} };
  }

  function openGatesModal(booking, gateReport, opts) {
    const esc = P4.util.esc;
    const isStart = gateReport.stage === 'START';
    const title = (opts && opts.title) || (isStart ? `بوابات بدء التشغيل — ${booking.booking_no}` : `فحص بوابات الإقفال — ${booking.booking_no}`);
    const intro = gateReport.canProceed
      ? (isStart ? 'جميع بوابات بدء التشغيل مكتملة. يمكنك بدء تشغيل المناسبة الآن.' : 'جميع بوابات الإقفال الخمس مكتملة (5/5). يمكنك الانتقال إلى شاشة إقفال المناسبة وإصدار الشهادة.')
      : (isStart ? 'لا يمكن بدء التشغيل حالياً لوجود عوائق تشغيلية إلزامية. استخدم أزرار الانتقال السريع لمعالجة كل عائق.' : 'لا يمكن إقفال المناسبة قبل استيفاء البوابات الإلزامية التالية أو اعتماد استثناء رسمي.');

    const rowsHtml = (gateReport.gates || []).map(g => {
      const cls = g.status === 'PASS' ? 'is-pass' : (g.status === 'WARN' ? 'is-warn' : 'is-block');
      const badgeCls = g.status === 'PASS' ? 'is-ok' : (g.status === 'WARN' ? 'is-warn' : 'is-danger');
      const badgeLbl = g.status === 'PASS' ? 'مكتمل' : (g.status === 'WARN' ? 'تنبيه' : 'مانع');
      const jmp = gateJumpTarget(g.id, gateReport.stage);
      const jumpBtn = g.status !== 'PASS'
        ? `<button type="button" class="m4a-btn is-sm${g.status === 'BLOCK' ? ' is-primary' : ''}" data-m4b-jump="${esc(jmp.screenId)}" data-m4b-extra="${esc(JSON.stringify(jmp.extra))}">${esc(jmp.label)}</button>`
        : '';
      return `
        <div class="m4b-gate-item ${cls}">
          <div class="m4b-gate-info">
            <div class="m4b-gate-title">
              <span class="m4a-badge ${badgeCls}">${esc(badgeLbl)}</span>
              <span>${esc(g.id)}: ${esc(g.label)}</span>
            </div>
            <div class="m4b-gate-detail">${esc(g.detail || '')}</div>
          </div>
          ${jumpBtn}
        </div>`;
    }).join('');

    const actions = [
      { label: 'إغلاق', onClick: async ({ close }) => close() }
    ];
    if (isStart && booking.state === 'CONFIRMED' && gateReport.canProceed) {
      actions.push({
        label: 'بدء التشغيل الآن',
        primary: true,
        onClick: async ({ close, setError }) => {
          const res = await P4.ops.transitionBookingOps(booking.id, 'booking.start');
          if (!res.ok) {
            setError(res.error || 'تعذر بدء التشغيل.');
            return;
          }
          close();
          rerender();
        }
      });
    }
    if (!isStart) {
      actions.push({
        label: 'الانتقال إلى إقفال المناسبة (#16)',
        primary: true,
        onClick: async ({ close }) => {
          close();
          P4.nav.openScreen('event-closure', { bookingId: booking.id });
        }
      });
    } else if (!gateReport.canProceed) {
      actions.push({
        label: 'فتح فحص الجاهزية (#15)',
        primary: true,
        onClick: async ({ close }) => {
          close();
          P4.nav.openScreen('readiness-handover', { bookingId: booking.id, mode: 'READINESS' });
        }
      });
    }

    const dlg = P4.ui.modal({
      title,
      size: 'lg',
      bodyHtml: `<p class="m4b-modal-intro">${esc(intro)}</p><div class="m4a-gate-list">${rowsHtml}</div>`,
      actions
    });

    if (dlg && dlg.el) {
      dlg.el.querySelectorAll('[data-m4b-jump]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const screenId = btn.getAttribute('data-m4b-jump');
          let extra = {};
          try { extra = JSON.parse(btn.getAttribute('data-m4b-extra') || '{}'); } catch (e) {}
          dlg.close();
          P4.nav.openScreen(screenId, Object.assign({ bookingId: booking.id }, extra));
        });
      });
    }
  }

  function renderTimelineHtml(b) {
    const startMs = getBookingStartMs(b);
    const endMs = getBookingEndMs(b, startMs);
    if (!startMs || !endMs) {
      return '<div class="m4b-timeline-box"><div class="m4b-timeline-top"><span>جدول المراحل غير متاح لهذا الحجز</span></div></div>';
    }
    const setupStartMs = startMs - 2 * 3600000;
    const cleanupEndMs = endMs + 1.5 * 3600000;
    const totalSpan = Math.max(1, cleanupEndMs - setupStartMs);
    const nowMs = Date.now();
    const isRunning = b.state === 'IN_PROGRESS';
    const isClosed = b.state === 'CLOSED';

    let nowPct = 0;
    if (isRunning) {
      nowPct = Math.max(2, Math.min(98, ((nowMs - setupStartMs) / totalSpan) * 100));
    }

    const setupCls = isClosed ? 'is-done' : (isRunning ? (nowMs >= startMs ? 'is-done' : 'is-setup is-current') : 'is-setup');
    const eventCls = isClosed ? 'is-done' : (isRunning ? (nowMs >= startMs && nowMs <= endMs ? 'is-event is-current' : (nowMs > endMs ? 'is-done' : 'is-event')) : 'is-event');
    const cleanCls = isClosed ? 'is-done' : (isRunning && nowMs > endMs ? 'is-cleanup is-current' : 'is-cleanup');

    const nowMarkerHtml = isRunning
      ? `<div class="m4b-now-marker" style="right:${nowPct.toFixed(1)}%"><span class="m4b-now-tag">الآن ${P4.util.esc(formatTimeAden(nowMs))}</span></div>`
      : '';

    return `
      <div class="m4b-timeline-box">
        <div class="m4b-timeline-top">
          <span>المخطط الزمني للفعالية (3 مراحل — توقيت عدن / <span class="m4b-ltr">Asia/Aden</span>)</span>
          <span>${P4.util.esc(formatDateAden(startMs))}</span>
        </div>
        <div class="m4b-timeline-track">
          ${nowMarkerHtml}
          <div class="m4b-phase ${setupCls}">
            <span class="m4b-phase-label">تجهيز (Setup)</span>
            <span class="m4b-phase-time">${P4.util.esc(formatTimeAden(setupStartMs))} - ${P4.util.esc(formatTimeAden(startMs))}</span>
          </div>
          <div class="m4b-phase ${eventCls}">
            <span class="m4b-phase-label">الفعالية (Event)</span>
            <span class="m4b-phase-time">${P4.util.esc(formatTimeAden(startMs))} - ${P4.util.esc(formatTimeAden(endMs))}</span>
          </div>
          <div class="m4b-phase ${cleanCls}">
            <span class="m4b-phase-label">إخلاء وتنظيف (Cleanup)</span>
            <span class="m4b-phase-time">${P4.util.esc(formatTimeAden(endMs))} - ${P4.util.esc(formatTimeAden(cleanupEndMs))}</span>
          </div>
        </div>
      </div>`;
  }

  function renderBookingCardHtml(b, m) {
    const esc = P4.util.esc;
    const sm = STATE_META[b.state] || { label: b.state || '—', cls: 'is-muted' };
    const curr = b.currency_code || b.currency || 'YER-OLD';
    const hall = b.item_name || b.hall_name || 'قاعة غير محددة';
    const branch = P4.util.getBranchName(b.unit_id);
    const customer = b.customer_name || 'عميل غير محدد';
    const cardCls = b.state === 'CLOSED'
      ? 'is-closed'
      : (b.state === 'IN_PROGRESS' ? (m.hasReadinessOrCritBlock ? 'is-blocked' : 'is-running') : (m.hasReadinessOrCritBlock ? 'is-blocked' : (m.isReadyToStart ? 'is-ready' : '')));

    const checkFillCls = m.checkPct === 100 ? 'is-ok' : (m.checkPct >= 50 ? 'is-warn' : 'is-danger');
    const execFillCls = m.execPct === 100 ? 'is-ok' : (m.execPct >= 50 ? 'is-warn' : 'is-danger');

    let gateSummaryHtml = '';
    if (b.state === 'CONFIRMED') {
      gateSummaryHtml = m.isReadyToStart
        ? '<span class="m4a-badge is-ok">جاهز لبدء التشغيل</span>'
        : `<span class="m4a-badge is-danger">محجوب (${m.startGate.blockers.length} عائق)</span><span>${esc(m.startGate.blockers[0] ? m.startGate.blockers[0].message : '')}</span>`;
    } else if (b.state === 'IN_PROGRESS') {
      gateSummaryHtml = m.closeGate.canProceed
        ? '<span class="m4a-badge is-ok">مكتمل 5/5 وجاهز للإقفال</span>'
        : `<span class="m4a-badge is-warn">متبقي ${m.closeGate.blockers.length} بوابات للإقفال</span>`;
    } else if (b.state === 'CLOSED') {
      gateSummaryHtml = '<span class="m4a-badge is-ok">مقفلة ومُصدَر لها شهادة إقفال</span>';
    } else {
      gateSummaryHtml = `<span class="m4a-badge is-muted">حالة غير تشغيلية (${esc(sm.label)})</span>`;
    }

    let primaryBtnHtml = '';
    if (b.state === 'CONFIRMED') {
      primaryBtnHtml = `<button type="button" class="m4a-btn is-sm is-primary" data-m4b-start="${esc(b.id)}">بدء التشغيل</button>`;
    } else if (b.state === 'IN_PROGRESS') {
      primaryBtnHtml = `<button type="button" class="m4a-btn is-sm is-warn" data-m4b-close-check="${esc(b.id)}">فحص الإقفال</button>`;
    } else if (b.state === 'CLOSED') {
      primaryBtnHtml = `<button type="button" class="m4a-btn is-sm" data-m4b-open-closure="${esc(b.id)}">شهادة الإقفال</button>`;
    }

    return `
      <article class="m4b-card ${cardCls}" data-m4b-booking="${esc(b.id)}">
        <div class="m4b-card-head">
          <div class="m4b-title-block">
            <div class="m4b-title-row">
              <span class="m4b-booking-no">${esc(b.booking_no)}</span>
              <span class="m4b-event-title">${esc(b.event_title)}</span>
            </div>
            <div class="m4b-meta-row">
              <span>${esc(hall)}</span>
              <span class="m4b-meta-sep">•</span>
              <span>${esc(branch)}</span>
              <span class="m4b-meta-sep">•</span>
              <span>العميل: <strong>${esc(customer)}</strong></span>
              ${b.expected_guests ? `<span class="m4b-meta-sep">•</span><span><span class="m4b-ltr">${esc(b.expected_guests)}</span> ضيف</span>` : ''}
            </div>
          </div>
          <div class="m4b-badges">
            <span class="m4a-badge ${sm.cls}">${esc(sm.label)}</span>
            <span class="m4b-curr">${esc(curr)}</span>
            ${m.hasReadinessOrCritBlock ? '<span class="m4a-badge is-danger">عائق جاهزية / شكوى</span>' : ''}
          </div>
        </div>

        ${renderTimelineHtml(b)}

        <div class="m4b-prog-grid">
          <div class="m4b-prog-card">
            <div class="m4b-prog-head">
              <span>${esc(m.checkLabel)}</span>
              <span class="m4b-prog-pct">${m.checkPct}%</span>
            </div>
            <div class="m4a-progress"><div class="m4a-progress-fill ${checkFillCls}" style="width:${m.checkPct}%"></div></div>
            <div class="m4b-prog-sub">${m.checkTotal > 0 ? `${m.checkDone} / ${m.checkTotal} بنود فحص مجتازة` : (m.checkWoCount ? 'المحضر منشأ بدون بنود فحص' : 'لم يُنشأ محضر فحص بعد')}</div>
          </div>

          <div class="m4b-prog-card">
            <div class="m4b-prog-head">
              <span>أوامر الموردين والمهام الداخلية</span>
              <span class="m4b-prog-pct">${m.execPct}%</span>
            </div>
            <div class="m4a-progress"><div class="m4a-progress-fill ${execFillCls}" style="width:${m.execPct}%"></div></div>
            <div class="m4b-prog-sub">موردون: ${m.supDone}/${m.supTotal} • مهام داخلية: ${m.taskDone}/${m.taskTotal}</div>
          </div>
        </div>

        <div class="m4b-card-foot">
          <div class="m4b-gate-summary">${gateSummaryHtml}</div>
          <div class="m4b-actions">
            ${primaryBtnHtml}
            <button type="button" class="m4a-btn is-sm m4b-kebab-btn" data-m4-kebab="${esc(b.id)}" aria-label="المزيد">⋮</button>
          </div>
        </div>
      </article>`;
  }

  function resolveEffectiveBranch(ctx) {
    if (viewState.branch) return viewState.branch;
    const st0 = API.getState();
    if (st0 && st0.branchId === 'ALL') return 'ALL';
    if (ctx && ctx.branch) { const bId = typeof ctx.branch === 'object' ? ctx.branch.id : ctx.branch; if (bId && bId !== 'ALL') return bId; }
    const st = API.getState();
    return (st && st.branchId) ? st.branchId : 'ALL';
  }

  function rerender() {
    if (!activeMount) return;
    renderEventsSchedule({ mount: activeMount, actionsSlot: activeActionsSlot });
  }

  function bindCardEvents(root, metricsById) {
    root.querySelectorAll('[data-m4b-start]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-m4b-start');
        const b = P4.util.getBooking(id);
        if (!b) return;
        const res = await P4.ops.transitionBookingOps(id, 'booking.start');
        if (!res.ok) {
          const report = res.gateReport || P4.ops.evaluateBookingGates(id, 'START');
          openGatesModal(b, report, { title: `عوائق بدء التشغيل (Pre-Flight) — ${b.booking_no}` });
          return;
        }
        rerender();
      });
    });

    root.querySelectorAll('[data-m4b-close-check]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-m4b-close-check');
        const b = P4.util.getBooking(id);
        if (!b) return;
        const report = P4.ops.evaluateBookingGates(id, 'CLOSE');
        openGatesModal(b, report, { title: `فحص بوابات إقفال المناسبة — ${b.booking_no}` });
      });
    });

    root.querySelectorAll('[data-m4b-open-closure]').forEach(btn => {
      btn.addEventListener('click', async () => {
        P4.nav.openScreen('event-closure', { bookingId: btn.getAttribute('data-m4b-open-closure') });
      });
    });

    root.querySelectorAll('[data-m4-kebab]').forEach(btn => {
      btn.addEventListener('click', ev => {
        ev.stopPropagation();
        const id = btn.getAttribute('data-m4-kebab');
        const b = P4.util.getBooking(id);
        if (!b) return;
        const stage = b.state === 'CONFIRMED' ? 'START' : 'CLOSE';
        const m = metricsById.get(id);
        P4.ui.kebab(btn, [
          { label: 'المهام الداخلية', hint: '#13', onClick: () => P4.nav.openScreen('internal-tasks', { bookingId: id }) },
          { label: 'أوامر الموردين', hint: '#14', onClick: () => P4.nav.openScreen('work-orders', { bookingId: id }) },
          { label: 'فحص الجاهزية والتسليم', hint: '#15', onClick: () => P4.nav.openScreen('readiness-handover', { bookingId: id, mode: stage === 'START' ? 'READINESS' : 'HANDOVER' }) },
          { label: 'إقفال المناسبة', hint: '#16', onClick: () => P4.nav.openScreen('event-closure', { bookingId: id }) },
          {
            label: 'عرض بوابات التشغيل',
            hint: stage === 'START' ? 'START' : 'CLOSE',
            onClick: () => {
              const report = m ? (stage === 'START' ? m.startGate : m.closeGate) : P4.ops.evaluateBookingGates(id, stage);
              openGatesModal(b, report);
            }
          }
        ]);
      });
    });
  }

  function renderEventsSchedule(a, b) {
    const ctx = (a && a.mount) ? a : Object.assign({}, b || {}, {
      mount: a || document.getElementById('screenMount'),
      actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions')
    });
    if (!ctx.mount) return;
    activeMount = ctx.mount;
    activeActionsSlot = ctx.actionsSlot;

    ensureStyles();

    const navFilter = P4.nav.consumeNavFilter(SCREEN_ID);
    if (navFilter) {
      if (navFilter.tab) viewState.tab = navFilter.tab;
      if (navFilter.branch) viewState.branch = navFilter.branch;
      if (navFilter.search != null) viewState.search = String(navFilter.search);
    }

    const esc = P4.util.esc;
    const todayKey = dateKeyAden(new Date());
    const currentBranch = resolveEffectiveBranch(ctx);
    const branches = P4.util.getBranches();
    const branchOpts = [{ value: 'ALL', label: 'جميع الفروع' }].concat(
      branches.map(br => ({ value: br.id, label: br.display_name || br.name || br.id }))
    );

    if (ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML =
        `<button type="button" class="m4a-btn is-sm" id="m4bGoRdyBtn">فحص الجاهزية (#15)</button>` +
        `<button type="button" class="m4a-btn is-sm" id="m4bGoWoBtn">أوامر الموردين (#14)</button>` +
        `<button type="button" class="m4a-btn is-sm is-primary" id="m4bRefreshBtn">تحديث</button>`;
      const rBtn = ctx.actionsSlot.querySelector('#m4bRefreshBtn');
      const rdyBtn = ctx.actionsSlot.querySelector('#m4bGoRdyBtn');
      const woBtn = ctx.actionsSlot.querySelector('#m4bGoWoBtn');
      if (rBtn) rBtn.addEventListener('click', rerender);
      if (rdyBtn) rdyBtn.addEventListener('click', () => P4.nav.openScreen('readiness-handover', {}));
      if (woBtn) woBtn.addEventListener('click', () => P4.nav.openScreen('work-orders', {}));
    }

    const allBookings = P4.util.getBookings().filter(bk => currentBranch === 'ALL' || bk.unit_id === currentBranch);
    const metricsById = new Map();
    allBookings.forEach(bk => metricsById.set(bk.id, computeBookingMetrics(bk)));

    const kpiActiveToday = allBookings.filter(bk => bk.state === 'IN_PROGRESS' || (bk.state === 'CONFIRMED' && isTodayAden(bk, todayKey))).length;
    const kpiReady = allBookings.filter(bk => metricsById.get(bk.id).isReadyToStart).length;
    const kpiRunning = allBookings.filter(bk => bk.state === 'IN_PROGRESS').length;
    const kpiBlocked = allBookings.filter(bk => ['CONFIRMED', 'IN_PROGRESS'].includes(bk.state) && metricsById.get(bk.id).hasReadinessOrCritBlock).length;
    const kpiClosed = allBookings.filter(bk => bk.state === 'CLOSED').length;

    const tabActiveList = allBookings.filter(bk => bk.state === 'IN_PROGRESS' || (bk.state === 'CONFIRMED' && isTodayAden(bk, todayKey)));
    const tabUpcomingList = allBookings.filter(bk => bk.state === 'CONFIRMED');
    const tabClosedList = allBookings.filter(bk => bk.state === 'CLOSED');

    let filtered = allBookings;
    if (viewState.tab === 'ACTIVE') filtered = tabActiveList;
    else if (viewState.tab === 'UPCOMING') filtered = tabUpcomingList;
    else if (viewState.tab === 'CLOSED') filtered = tabClosedList;

    const q = P4.util.normalizeArabic(viewState.search);
    if (q) {
      filtered = filtered.filter(bk => {
        const hay = P4.util.normalizeArabic([
          bk.booking_no,
          bk.event_title,
          bk.customer_name,
          bk.item_name,
          bk.hall_name,
          P4.util.getBranchName(bk.unit_id)
        ].join(' '));
        return hay.includes(q);
      });
    }

    filtered = filtered.slice().sort((x, y) => {
      const rank = { IN_PROGRESS: 0, CONFIRMED: 1, UNDER_REVIEW: 2, ON_HOLD: 3, CLOSED: 4 };
      const rx = rank[x.state] != null ? rank[x.state] : 9;
      const ry = rank[y.state] != null ? rank[y.state] : 9;
      if (rx !== ry) return rx - ry;
      return (getBookingStartMs(x) || 0) - (getBookingStartMs(y) || 0);
    });

    const tabs = [
      { id: 'ACTIVE', label: 'اليوم والنشطة', count: tabActiveList.length },
      { id: 'UPCOMING', label: 'القادمة', count: tabUpcomingList.length },
      { id: 'CLOSED', label: 'المغلقة', count: tabClosedList.length },
      { id: 'ALL', label: 'الكل', count: allBookings.length }
    ];

    ctx.mount.innerHTML = `
      <div class="m4b-wrap">
        <div class="m4b-kpi-grid">
          <div class="m4b-kpi">
            <span class="m4b-kpi-label">فعاليات اليوم والنشطة</span>
            <span class="m4b-kpi-val">${kpiActiveToday}</span>
            <span class="m4b-kpi-sub">مؤكدة اليوم + قيد التشغيل</span>
          </div>
          <div class="m4b-kpi is-ready">
            <span class="m4b-kpi-label">جاهزة لبدء التشغيل</span>
            <span class="m4b-kpi-val">${kpiReady}</span>
            <span class="m4b-kpi-sub">اجتازت بوابات البدء</span>
          </div>
          <div class="m4b-kpi is-live">
            <span class="m4b-kpi-label">قيد التشغيل الآن</span>
            <span class="m4b-kpi-val">${kpiRunning}</span>
            <span class="m4b-kpi-sub">مراقبة حية بتوقيت عدن</span>
          </div>
          <div class="m4b-kpi is-blocked">
            <span class="m4b-kpi-label">محجوبة (جاهزية / شكوى)</span>
            <span class="m4b-kpi-val">${kpiBlocked}</span>
            <span class="m4b-kpi-sub">تتطلب معالجة قبل الانتقال</span>
          </div>
          <div class="m4b-kpi">
            <span class="m4b-kpi-label">مناسبات مغلقة</span>
            <span class="m4b-kpi-val">${kpiClosed}</span>
            <span class="m4b-kpi-sub">مُصدَر لها شهادة إقفال</span>
          </div>
        </div>

        <div class="m4b-bar">
          <div class="m4b-tabs">
            ${tabs.map(t => `
              <button type="button" class="m4b-tab${viewState.tab === t.id ? ' is-active' : ''}" data-m4b-tab="${t.id}">
                <span>${esc(t.label)}</span>
                <span class="m4b-tab-count">${t.count}</span>
              </button>`).join('')}
          </div>
          <div class="m4b-filters">
            ${P4.ui.dropdownHtml('m4b-branch', branchOpts, currentBranch, 'اختر الفرع')}
            <input type="text" class="m4b-search" id="m4bSearchInput" value="${esc(viewState.search)}" placeholder="ابحث برقم الحجز، عنوان المناسبة، القاعة، أو اسم العميل..." />
            <span class="m4b-clock-pill">توقيت عدن: <span class="m4b-ltr">${esc(formatTimeAden(new Date()))}</span></span>
          </div>
        </div>

        <div class="m4b-list">
          ${filtered.length
            ? filtered.map(bk => renderBookingCardHtml(bk, metricsById.get(bk.id))).join('')
            : '<div class="m4a-card"><div class="m4a-empty">لا توجد مناسبات مطابقة للفلتر أو البحث الحالي.</div></div>'}
        </div>
      </div>`;

    ctx.mount.querySelectorAll('[data-m4b-tab]').forEach(btn => {
      btn.addEventListener('click', async () => {
        viewState.tab = btn.getAttribute('data-m4b-tab');
        rerender();
      });
    });

    P4.ui.bindDropdowns(ctx.mount, {
      'm4b-branch': val => {
        viewState.branch = val;
        rerender();
      }
    });

    const searchEl = ctx.mount.querySelector('#m4bSearchInput');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        viewState.search = searchEl.value;
        const pos = searchEl.selectionStart;
        rerender();
        const nextEl = activeMount && activeMount.querySelector('#m4bSearchInput');
        if (nextEl) {
          nextEl.focus();
          try { nextEl.setSelectionRange(pos, pos); } catch (e) {}
        }
      });
    }

    bindCardEvents(ctx.mount, metricsById);
  }

  if (!busSubscribed) {
    busSubscribed = true;
    ['ops:booking-transitioned', 'ops:wo-updated', 'ops:approval-decided'].forEach(evName => {
      P4.bus.on(evName, () => {
        if (API.getState().pageId === SCREEN_ID) rerender();
      });
    });
  }

  API.registerScreen(SCREEN_ID, renderEventsSchedule);
})(window);
