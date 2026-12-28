/*
 * MRASIM ERP — Phase 4 Module 04C: Internal Tasks (List + Kanban + Checklist)
 * Screen #13: internal-tasks | CSS Prefix: m4c- | Style ID: #mrasim-mod-04c-style
 * Depends On: window.MRASIM, window.MRASIM_P4 (mod-04a-ops-engine.js)
 * Build 46 Rules + V46.3 Upgrades | Arabic RTL | Asia/Aden SLA | Zero native controls
 */
(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P4 = global.MRASIM_P4;
  if (!API || !P4) return;

  const STYLE_ID = 'mrasim-mod-04c-style';
  const SCREEN_ID = 'internal-tasks';
  const MAX_CHECKLIST_ITEMS = 120;
  const KANBAN_COLS = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE'];
  const STATE_ORDER = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE', 'CANCELLED'];
  const PRIORITY_META = {
    CRITICAL: { label: 'حرجة', cls: 'is-critical', rank: 3 },
    HIGH: { label: 'عالية', cls: 'is-high', rank: 2 },
    NORMAL: { label: 'عادية', cls: 'is-normal', rank: 1 }
  };

  const U = P4.util;
  const UI = P4.ui;
  const YEMEN = P4.yemen;
  const esc = U.esc;

  /* Persistent UI state across re-renders */
  const viewState = {
    mode: 'list', // 'list' | 'kanban'
    bookingId: 'ALL',
    department: 'ALL',
    priority: 'ALL',
    search: ''
  };

  let activeMount = null;
  let activeActionsSlot = null;

  /* =========================================================================
   * 1. SCOPED STYLES (m4c-* only, zero unscoped .is-*)
   * ========================================================================= */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m4c-wrap { display: flex; flex-direction: column; gap: 14px; direction: rtl; }
      .m4c-kpi-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(168px, 1fr)); gap: 10px; }
      .m4c-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 13px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; position: relative; overflow: hidden; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
      .m4c-kpi::before { content: ''; position: absolute; top: 0; right: 0; bottom: 0; width: 4px; background: #cbd5e1; }
      .m4c-kpi.is-info::before { background: #2563eb; }
      .m4c-kpi.is-danger::before { background: #dc2626; }
      .m4c-kpi.is-warn::before { background: #d97706; }
      .m4c-kpi.is-ok::before { background: #16a34a; }
      .m4c-kpi-label { font-size: 12px; color: var(--text-muted, #64748b); font-weight: 700; }
      .m4c-kpi-val { font-size: 22px; font-weight: 800; color: var(--text, #0f172a); font-variant-numeric: tabular-nums; line-height: 1.2; }
      .m4c-kpi.is-danger .m4c-kpi-val { color: #b91c1c; }
      .m4c-kpi.is-ok .m4c-kpi-val { color: #15803d; }
      .m4c-kpi.is-warn .m4c-kpi-val { color: #b45309; }
      .m4c-kpi.is-info .m4c-kpi-val { color: #1d4ed8; }
      .m4c-kpi-sub { font-size: 11px; color: var(--text-muted, #64748b); }

      .m4c-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 13px; padding: 11px 13px; }
      .m4c-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; flex: 1; min-width: 240px; }
      .m4c-search-box { position: relative; min-width: 210px; flex: 1; max-width: 300px; }
      .m4c-search-input { width: 100%; border: 1px solid var(--border, #cbd5e1); border-radius: 9px; padding: 7px 11px; font-size: 12.5px; background: var(--surface, #fff); color: var(--text, #0f172a); font-family: inherit; outline: none; box-sizing: border-box; }
      .m4c-search-input:focus { border-color: var(--primary, #1e3a8a); box-shadow: 0 0 0 3px rgba(30,58,138,.12); }
      .m4c-view-toggle { display: inline-flex; background: var(--surface-alt, #f1f5f9); border: 1px solid var(--border, #cbd5e1); border-radius: 10px; padding: 3px; gap: 3px; }
      .m4c-view-btn { border: none; background: transparent; color: var(--text-muted, #475569); font-size: 12px; font-weight: 700; padding: 5px 11px; border-radius: 7px; cursor: pointer; font-family: inherit; white-space: nowrap; transition: all .15s; }
      .m4c-view-btn.is-active { background: var(--primary, #1e3a8a); color: #fff; box-shadow: 0 1px 2px rgba(15,23,42,.12); }
      .m4c-reset-btn { border: 1px dashed #cbd5e1; background: transparent; color: var(--text-muted, #475569); font-size: 11.5px; font-weight: 700; padding: 6px 10px; border-radius: 8px; cursor: pointer; font-family: inherit; }
      .m4c-reset-btn:hover { background: #f8fafc; color: #0f172a; }

      .m4c-filter-banner { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 13px; border-radius: 10px; background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; font-size: 12.5px; font-weight: 600; }

      .m4c-prio { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 800; border: 1px solid transparent; white-space: nowrap; }
      .m4c-prio.is-critical { background: #fee2e2; color: #991b1b; border-color: #fecaca; }
      .m4c-prio.is-high { background: #fef3c7; color: #92400e; border-color: #fde68a; }
      .m4c-prio.is-normal { background: #f1f5f9; color: #475569; border-color: #e2e8f0; }

      .m4c-req-badge { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 800; background: #fef2f2; color: #991b1b; border: 1px solid #fca5a5; white-space: nowrap; }
      .m4c-dept-tag { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 7px; font-size: 11px; font-weight: 700; background: #f8fafc; color: #334155; border: 1px solid #e2e8f0; white-space: nowrap; }
      .m4c-bkg-link { background: transparent; border: none; padding: 0; color: var(--primary, #1e3a8a); font-weight: 800; font-size: 12px; cursor: pointer; font-family: inherit; text-decoration: underline; text-decoration-style: dotted; text-underline-offset: 3px; }
      .m4c-bkg-link:hover { color: #1d4ed8; }
      .m4c-task-title { font-weight: 800; font-size: 13px; color: var(--text, #0f172a); line-height: 1.4; }
      .m4c-task-meta { font-size: 11.5px; color: var(--text-muted, #64748b); display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 3px; }
      .m4c-chk-pill { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 8px; font-size: 11.5px; font-weight: 700; background: #f8fafc; border: 1px solid #cbd5e1; color: #334155; cursor: pointer; font-family: inherit; }
      .m4c-chk-pill:hover { background: #eff6ff; border-color: #93c5fd; color: #1e40af; }
      .m4c-chk-pill.is-complete { background: #dcfce7; border-color: #86efac; color: #166534; }
      .m4c-kebab-btn { width: 30px; height: 30px; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; border: 1px solid var(--border, #e2e8f0); background: var(--surface, #fff); color: #334155; font-size: 16px; font-weight: 800; cursor: pointer; line-height: 1; padding: 0; }
      .m4c-kebab-btn:hover { background: #f1f5f9; border-color: #94a3b8; }

      .m4c-list-panel { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 13px; padding: 0; overflow: hidden; }
      .m4c-list-panel .m4a-table-wrap { border: none; border-radius: 0; }
      .m4c-row-overdue td { background: rgba(254,242,242,.45); }
      .m4c-row-cancelled td { opacity: .62; }

      .m4c-kanban { display: grid; grid-template-columns: repeat(4, minmax(230px, 1fr)); gap: 12px; align-items: start; overflow-x: auto; padding-bottom: 4px; }
      .m4c-col { background: var(--surface-alt, #f8fafc); border: 1px solid var(--border, #e2e8f0); border-radius: 13px; padding: 10px; display: flex; flex-direction: column; gap: 9px; min-height: 220px; }
      .m4c-col-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 2px 4px 8px; border-bottom: 2px solid #e2e8f0; }
      .m4c-col.is-todo .m4c-col-head { border-bottom-color: #64748b; }
      .m4c-col.is-in-progress .m4c-col-head { border-bottom-color: #2563eb; }
      .m4c-col.is-blocked .m4c-col-head { border-bottom-color: #dc2626; }
      .m4c-col.is-done .m4c-col-head { border-bottom-color: #16a34a; }
      .m4c-col-title { font-size: 13px; font-weight: 800; color: var(--text, #0f172a); display: flex; align-items: center; gap: 6px; }
      .m4c-col-count { font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: #fff; border: 1px solid #cbd5e1; color: #334155; font-variant-numeric: tabular-nums; }
      .m4c-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 11px; padding: 11px 12px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 1px 3px rgba(15,23,42,.05); transition: border-color .15s, box-shadow .15s; }
      .m4c-card:hover { border-color: #94a3b8; box-shadow: 0 4px 10px rgba(15,23,42,.08); }
      .m4c-card.is-overdue { border-right: 4px solid #dc2626; }
      .m4c-card.is-blocked { border-color: #fca5a5; background: #fffafa; }
      .m4c-card.is-done { border-right: 4px solid #16a34a; }
      .m4c-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .m4c-card-tags { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
      .m4c-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 6px; border-top: 1px solid #f1f5f9; }
      .m4c-col-empty { text-align: center; padding: 22px 10px; color: #94a3b8; font-size: 12px; border: 1px dashed #cbd5e1; border-radius: 9px; }

      .m4c-cancelled-strip { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 11px; padding: 10px 13px; display: flex; flex-direction: column; gap: 8px; }
      .m4c-cancelled-head { font-size: 12px; font-weight: 800; color: #64748b; display: flex; align-items: center; justify-content: space-between; }
      .m4c-cancelled-list { display: flex; flex-wrap: wrap; gap: 8px; }
      .m4c-cancelled-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 8px; background: #fff; border: 1px solid #cbd5e1; font-size: 12px; color: #475569; cursor: pointer; font-family: inherit; }

      .m4c-modal-form { display: flex; flex-direction: column; gap: 12px; }
      .m4c-meter-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; font-weight: 700; color: #475569; }
      .m4c-meter-bar { height: 7px; border-radius: 999px; background: #e2e8f0; overflow: hidden; margin-top: 4px; }
      .m4c-meter-fill { height: 100%; border-radius: 999px; background: #1e3a8a; transition: width .2s; }
      .m4c-meter-fill.is-warn { background: #d97706; }
      .m4c-meter-fill.is-danger { background: #dc2626; }
      .m4c-check-list { display: flex; flex-direction: column; gap: 6px; max-height: 280px; overflow-y: auto; padding: 2px; }
      .m4c-check-item { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid #e2e8f0; border-radius: 9px; background: #fff; }
      .m4c-check-item.is-done { background: #f0fdf4; border-color: #bbf7d0; }
      .m4c-check-item.is-done .m4c-check-text { text-decoration: line-through; color: #166534; }
      .m4c-check-text { flex: 1; font-size: 13px; color: #0f172a; word-break: break-word; }
      .m4c-add-chk-row { display: flex; gap: 8px; align-items: center; }
      .m4c-add-chk-row .m4a-input { flex: 1; }
      .m4c-checkbox-line { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; color: #0f172a; cursor: pointer; padding: 8px 10px; border: 1px solid #fecaca; border-radius: 9px; background: #fef2f2; }
      .m4c-state-pills { display: flex; flex-wrap: wrap; gap: 6px; }
      .m4c-state-pill { padding: 6px 11px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-size: 12px; font-weight: 700; cursor: pointer; font-family: inherit; }
      .m4c-state-pill.is-active { background: var(--primary, #1e3a8a); border-color: var(--primary, #1e3a8a); color: #fff; }
      .m4c-state-pill.is-danger.is-active { background: #b91c1c; border-color: #b91c1c; color: #fff; }
      .m4c-state-pill.is-ok.is-active { background: #15803d; border-color: #15803d; color: #fff; }

      .m4c-modal-form .m4a-dd { width: 100%; }
      .m4c-inline-info { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; font-size: 12.5px; }
      .m4c-eden-note { font-size: 11px; color: #64748b; direction: ltr; unicode-bidi: embed; }
      .m4c-chk-wrap { display: flex; align-items: center; gap: 6px; }
      @media (max-width: 1060px) {
        .m4c-kanban { grid-template-columns: repeat(2, minmax(240px, 1fr)); }
      }
      @media (max-width: 620px) {
        .m4c-kanban { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. TIMEZONE (Asia/Aden UTC+03:00) & DATA HELPERS
   * ========================================================================= */
  function formatAdenDateTime(iso) {
    if (!iso) return 'بدون موعد';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat('ar-YE-u-nu-latn', {
        timeZone: 'Asia/Aden',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }).format(d);
    } catch (e) {
      return d.toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function isoToAdenInputValue(iso) {
    const base = iso ? new Date(iso) : new Date(Date.now() + 4 * 3600000);
    if (isNaN(base.getTime())) return '';
    // Asia/Aden is fixed UTC+3 (no DST)
    const adenMs = base.getTime() + 3 * 3600000;
    const d = new Date(adenMs);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  }

  function adenInputValueToIso(val) {
    if (!val || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) return null;
    const d = new Date(val.slice(0, 16) + ':00+03:00');
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  function getTasks() {
    return (API.db.get('internal_tasks') || []).filter(Boolean);
  }

  function saveTasks(list) {
    API.db.set('internal_tasks', list);
  }

  function getTaskStateMeta(state) {
    return (P4.constants.TASK_STATES && P4.constants.TASK_STATES[state]) || { label: state || '—', cls: 'is-muted' };
  }

  function getPrioMeta(priority) {
    return PRIORITY_META[priority] || PRIORITY_META.NORMAL;
  }

  function isTaskOverdue(t) {
    if (!t || t.state === 'DONE' || t.state === 'CANCELLED') return false;
    return YEMEN.getSlaStatus(t.due_at).status === 'OVERDUE';
  }

  function renderSlaBadge(t) {
    if (t.state === 'DONE') return '<span class="m4a-badge is-ok">مكتملة</span>';
    if (t.state === 'CANCELLED') return '<span class="m4a-badge is-muted">ملغاة</span>';
    const sla = YEMEN.getSlaStatus(t.due_at);
    const icon = sla.status === 'OVERDUE' ? '!' : (sla.status === 'DUE_SOON' ? '⏱' : '●');
    return `<span class="m4a-badge ${esc(sla.badgeCls)}" title="توقيت عدن (Asia/Aden): ${esc(formatAdenDateTime(t.due_at))}">${icon} ${esc(sla.label)}</span>`;
  }

  function getChecklistStats(t) {
    const items = Array.isArray(t.checklist) ? t.checklist : [];
    const done = items.filter(i => i && i.done).length;
    return { total: items.length, done };
  }

  function getActiveBookings() {
    const all = U.getBookings() || [];
    const active = all.filter(b => b.state !== 'CANCELLED');
    return active.length ? active : all;
  }

  function getFilteredTasks(branchId) {
    const q = U.normalizeArabic(viewState.search);
    return getTasks()
      .filter(t => {
        if (branchId && branchId !== 'ALL' && t.unit_id && t.unit_id !== branchId) return false;
        if (viewState.bookingId !== 'ALL' && t.booking_id !== viewState.bookingId) return false;
        if (viewState.department !== 'ALL' && t.department !== viewState.department) return false;
        if (viewState.priority !== 'ALL' && (t.priority || 'NORMAL') !== viewState.priority) return false;
        if (q) {
          const hay = U.normalizeArabic([
            t.id, t.title, t.booking_no, t.notes || '',
            YEMEN.getDepartmentLabel(t.department),
            U.getUserName(t.assignee_user_id)
          ].join(' '));
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const oa = isTaskOverdue(a) ? 1 : 0;
        const ob = isTaskOverdue(b) ? 1 : 0;
        if (oa !== ob) return ob - oa;
        const pa = getPrioMeta(a.priority).rank;
        const pb = getPrioMeta(b.priority).rank;
        if (pa !== pb) return pb - pa;
        return (new Date(a.due_at || 0).getTime()) - (new Date(b.due_at || 0).getTime());
      });
  }

  /* =========================================================================
   * 3. MUTATIONS (Persisted via API.db.set + P4.logAudit)
   * ========================================================================= */
  function mutateTask(taskId, updater, auditAction, auditSummary) {
    const list = getTasks().slice();
    const idx = list.findIndex(t => t.id === taskId);
    if (idx === -1) return null;
    const prev = list[idx];
    const next = updater(Object.assign({}, prev));
    if (!next) return null;
    next.updated_at = U.nowIso();
    next.row_version = Number(prev.row_version || 1) + 1;
    list[idx] = next;
    saveTasks(list);
    P4.logAudit(auditAction, next.id, auditSummary, {
      booking_id: next.booking_id,
      from_state: prev.state,
      to_state: next.state
    });
    if (P4.bus) P4.bus.emit('ops:task-updated', { taskId: next.id, bookingId: next.booking_id, state: next.state });
    return next;
  }

  function transitionTaskState(taskId, nextState) {
    if (!STATE_ORDER.includes(nextState)) return;
    const t = getTasks().find(x => x.id === taskId);
    if (!t || t.state === nextState) return;
    const fromLabel = getTaskStateMeta(t.state).label;
    const toLabel = getTaskStateMeta(nextState).label;
    mutateTask(
      taskId,
      cur => {
        cur.state = nextState;
        if (nextState === 'DONE') cur.completed_at = U.nowIso();
        return cur;
      },
      'TASK_STATE_CHANGED',
      `تغيير حالة المهمة ${t.id} (${t.title}) من «${fromLabel}» إلى «${toLabel}»`
    );
    rerenderCurrent();
  }

  function deleteTaskWithConfirmation(taskId, onAfter) {
    const t = getTasks().find(x => x.id === taskId);
    if (!t) return;
    UI.confirmDialog({
      title: 'حذف المهمة الداخلية',
      message: `هل تريد حذف المهمة «${t.title}» (${t.id}) نهائياً؟ لا يمكن التراجع عن هذا الإجراء.`,
      confirmLabel: 'نعم، احذف المهمة',
      cancelLabel: 'إلغاء',
      danger: true
    }).then(ok => {
      if (!ok) return;
      const list = getTasks().filter(x => x.id !== taskId);
      saveTasks(list);
      P4.logAudit('TASK_DELETED', t.id, `حذف المهمة الداخلية ${t.id}: ${t.title}`, { booking_id: t.booking_id });
      if (P4.bus) P4.bus.emit('ops:task-updated', { taskId: t.id, bookingId: t.booking_id, deleted: true });
      if (typeof onAfter === 'function') onAfter();
      rerenderCurrent();
    });
  }

  function jumpToBookingSchedule(bookingId) {
    P4.nav.openScreen('events-schedule', { bookingId });
  }

  /* =========================================================================
   * 4. CHECKLIST METER HELPER
   * ========================================================================= */
  function meterHtml(count) {
    const pct = Math.min(100, Math.round((count / MAX_CHECKLIST_ITEMS) * 100));
    const fillCls = count >= MAX_CHECKLIST_ITEMS ? 'is-danger' : (count >= 96 ? 'is-warn' : '');
    return `
      <div>
        <div class="m4c-meter-row">
          <span>قائمة التحقق الفرعية</span>
          <span class="m4a-ltr" data-m4c-meter-text>${count} / ${MAX_CHECKLIST_ITEMS}</span>
        </div>
        <div class="m4c-meter-bar">
          <div class="m4c-meter-fill ${fillCls}" data-m4c-meter-fill style="width:${pct}%"></div>
        </div>
      </div>`;
  }

  function updateMeterDom(root, count) {
    if (!root) return;
    const txt = root.querySelector('[data-m4c-meter-text]');
    const fill = root.querySelector('[data-m4c-meter-fill]');
    const pct = Math.min(100, Math.round((count / MAX_CHECKLIST_ITEMS) * 100));
    if (txt) txt.textContent = `${count} / ${MAX_CHECKLIST_ITEMS}`;
    if (fill) {
      fill.style.width = pct + '%';
      fill.classList.remove('is-warn', 'is-danger');
      if (count >= MAX_CHECKLIST_ITEMS) fill.classList.add('is-danger');
      else if (count >= 96) fill.classList.add('is-warn');
    }
  }

  /* =========================================================================
   * 5. CREATE / EDIT TASK SMART MODAL
   * ========================================================================= */
  function openTaskFormModal(existingTask) {
    const isEdit = !!existingTask;
    const bookings = getActiveBookings();
    const users = U.getUsers() || [];
    const depts = P4.constants.DEPARTMENTS || [];

    const defaultBooking = isEdit
      ? (existingTask.booking_id || (bookings[0] && bookings[0].id) || '')
      : (viewState.bookingId !== 'ALL' ? viewState.bookingId : ((bookings[0] && bookings[0].id) || ''));

    const draft = {
      booking_id: defaultBooking,
      department: isEdit ? (existingTask.department || depts[0].id) : (viewState.department !== 'ALL' ? viewState.department : depts[0].id),
      assignee_user_id: isEdit ? (existingTask.assignee_user_id || '') : ((users.find(u => u.role_id === 'OPERATIONS') || users[0] || {}).id || ''),
      priority: isEdit ? (existingTask.priority || 'NORMAL') : 'NORMAL',
      due_local: isoToAdenInputValue(isEdit ? existingTask.due_at : U.addHoursIso(6)),
      required_for_closure: isEdit ? !!existingTask.required_for_closure : true,
      title: isEdit ? (existingTask.title || '') : '',
      notes: isEdit ? (existingTask.notes || '') : '',
      checklist: isEdit && Array.isArray(existingTask.checklist)
        ? existingTask.checklist.map(i => Object.assign({}, i))
        : []
    };

    const bookingOpts = bookings.map(b => ({
      value: b.id,
      label: `${b.booking_no} — ${b.event_title}`
    }));
    const deptOpts = depts.map(d => ({ value: d.id, label: d.label }));
    const userOpts = users.map(u => ({
      value: u.id,
      label: `${u.display_name || u.name || u.id}${u.role_id ? ' (' + u.role_id + ')' : ''}`
    }));
    const prioOpts = [
      { value: 'NORMAL', label: 'عادية (NORMAL)' },
      { value: 'HIGH', label: 'عالية (HIGH)' },
      { value: 'CRITICAL', label: 'حرجة (CRITICAL)' }
    ];

    const bodyHtml = `
      <div class="m4c-modal-form">
        <div class="m4a-form-grid">
          <div class="m4a-field is-full">
            <label>عنوان المهمة *</label>
            <input type="text" class="m4a-input" id="m4cTaskTitle" value="${esc(draft.title)}" placeholder="مثال: تجهيز القاعة وفحص المولد الاحتياطي..." maxlength="160">
          </div>
          <div class="m4a-field is-full">
            <label>الحجز / المناسبة المرتبطة *</label>
            ${UI.dropdownHtml('m4cFormBooking', bookingOpts, draft.booking_id, 'اختر الحجز...')}
          </div>
          <div class="m4a-field">
            <label>القسم التشغيلي *</label>
            ${UI.dropdownHtml('m4cFormDept', deptOpts, draft.department, 'اختر القسم...')}
          </div>
          <div class="m4a-field">
            <label>المسؤول عن التنفيذ *</label>
            ${UI.dropdownHtml('m4cFormAssignee', userOpts, draft.assignee_user_id, 'اختر الموظف...')}
          </div>
          <div class="m4a-field">
            <label>الأولوية</label>
            ${UI.dropdownHtml('m4cFormPriority', prioOpts, draft.priority, 'الأولوية')}
          </div>
          <div class="m4a-field">
            <label>موعد الاستحقاق (بتوقيت عدن UTC+3)</label>
            <input type="datetime-local" class="m4a-input m4a-ltr" id="m4cTaskDue" value="${esc(draft.due_local)}">
          </div>
          <div class="m4a-field is-full">
            <label class="m4c-checkbox-line">
              <input type="checkbox" id="m4cTaskReqClose" ${draft.required_for_closure ? 'checked' : ''}>
              <span>مهمة إلزامية لإقفال المناسبة (required_for_closure)</span>
            </label>
          </div>
          <div class="m4a-field is-full">
            <label>ملاحظات تشغيلية</label>
            <textarea class="m4a-textarea" id="m4cTaskNotes" placeholder="تفاصيل إضافية للفريق...">${esc(draft.notes)}</textarea>
          </div>
        </div>

        <div style="border-top:1px solid #e2e8f0;padding-top:12px;display:flex;flex-direction:column;gap:8px;">
          ${meterHtml(draft.checklist.length)}
          <div class="m4c-add-chk-row">
            <input type="text" class="m4a-input" id="m4cNewSubText" placeholder="أضف بنداً لقائمة التحقق الفرعية...">
            <button type="button" class="m4a-btn is-sm is-primary" id="m4cAddSubBtn">+ إضافة بند</button>
          </div>
          <div class="m4c-check-list" id="m4cDraftCheckList"></div>
        </div>
      </div>
    `;

    const modalRef = UI.modal({
      title: isEdit ? `تعديل المهمة ${existingTask.id}` : 'إنشاء مهمة داخلية جديدة',
      size: 'lg',
      bodyHtml,
      actions: [
        { label: 'إلغاء', onClick: ({ close }) => close() },
        {
          label: isEdit ? 'حفظ التعديلات' : 'إنشاء المهمة',
          primary: true,
          onClick: ({ root, setError, close }) => {
            const title = (root.querySelector('#m4cTaskTitle').value || '').trim();
            if (!title) { setError('أدخل عنوان المهمة الداخلية.'); return; }
            if (!draft.booking_id) { setError('اختر حجزاً نشطاً لربط المهمة به.'); return; }
            if (!draft.department) { setError('اختر القسم التشغيلي للمهمة.'); return; }
            if (!draft.assignee_user_id) { setError('اختر الموظف المسؤول عن التنفيذ.'); return; }
            const dueVal = root.querySelector('#m4cTaskDue').value;
            const dueIso = dueVal ? adenInputValueToIso(dueVal) : null;
            if (dueVal && !dueIso) { setError('صيغة تاريخ/وقت الاستحقاق غير صالحة.'); return; }
            if (draft.checklist.length > MAX_CHECKLIST_ITEMS) {
              setError(`تجاوزت الحد الأقصى لقائمة التحقق (${MAX_CHECKLIST_ITEMS} بنداً).`);
              return;
            }
            const reqClose = !!root.querySelector('#m4cTaskReqClose').checked;
            const notes = (root.querySelector('#m4cTaskNotes').value || '').trim();
            const bkg = U.getBooking(draft.booking_id);
            const bookingNo = bkg ? bkg.booking_no : (isEdit ? existingTask.booking_no : '');
            const unitId = bkg ? bkg.unit_id : (isEdit ? existingTask.unit_id : (U.currentActor().branchId !== 'ALL' ? U.currentActor().branchId : 'BR-SAN'));

            if (isEdit) {
              mutateTask(
                existingTask.id,
                cur => Object.assign(cur, {
                  title,
                  booking_id: draft.booking_id,
                  booking_no: bookingNo,
                  unit_id: unitId,
                  department: draft.department,
                  assignee_user_id: draft.assignee_user_id,
                  priority: draft.priority,
                  due_at: dueIso,
                  required_for_closure: reqClose,
                  notes,
                  checklist: draft.checklist
                }),
                'TASK_UPDATED',
                `تعديل المهمة الداخلية ${existingTask.id}: ${title}`
              );
            } else {
              const newTask = {
                id: U.uid('TSK'),
                booking_id: draft.booking_id,
                booking_no: bookingNo,
                unit_id: unitId,
                department: draft.department,
                title,
                assignee_user_id: draft.assignee_user_id,
                priority: draft.priority,
                required_for_closure: reqClose,
                due_at: dueIso || U.addHoursIso(6),
                state: 'TODO',
                notes,
                checklist: draft.checklist,
                created_by: U.currentActor().userId,
                created_at: U.nowIso(),
                updated_at: U.nowIso(),
                row_version: 1
              };
              const list = getTasks().slice();
              list.unshift(newTask);
              saveTasks(list);
              P4.logAudit('TASK_CREATED', newTask.id, `إنشاء مهمة داخلية جديدة ${newTask.id}: ${newTask.title} (${bookingNo})`, {
                booking_id: newTask.booking_id,
                department: newTask.department,
                required_for_closure: reqClose
              });
              if (P4.bus) P4.bus.emit('ops:task-updated', { taskId: newTask.id, bookingId: newTask.booking_id, created: true });
            }
            close();
            rerenderCurrent();
          }
        }
      ]
    });

    const mRoot = modalRef.root;
    UI.bindDropdowns(mRoot, {
      m4cFormBooking: v => { draft.booking_id = v; },
      m4cFormDept: v => { draft.department = v; },
      m4cFormAssignee: v => { draft.assignee_user_id = v; },
      m4cFormPriority: v => { draft.priority = v; }
    });

    const listEl = mRoot.querySelector('#m4cDraftCheckList');
    const subInput = mRoot.querySelector('#m4cNewSubText');
    const addBtn = mRoot.querySelector('#m4cAddSubBtn');

    function renderDraftList() {
      updateMeterDom(mRoot, draft.checklist.length);
      if (addBtn) addBtn.disabled = draft.checklist.length >= MAX_CHECKLIST_ITEMS;
      if (!draft.checklist.length) {
        listEl.innerHTML = '<div style="font-size:12px;color:#94a3b8;text-align:center;padding:8px;">لا توجد بنود فرعية مضافة بعد.</div>';
        return;
      }
      listEl.innerHTML = draft.checklist.map((it, idx) => `
        <div class="m4c-check-item${it.done ? ' is-done' : ''}">
          <input type="checkbox" data-m4c-dchk="${idx}" ${it.done ? 'checked' : ''}>
          <span class="m4c-check-text">${esc(it.text)}</span>
          <button type="button" class="m4a-btn is-sm is-ghost" data-m4c-drem="${idx}" title="حذف البند">✕</button>
        </div>
      `).join('');

      listEl.querySelectorAll('[data-m4c-dchk]').forEach(cb => {
        cb.addEventListener('change', () => {
          const i = Number(cb.getAttribute('data-m4c-dchk'));
          if (draft.checklist[i]) draft.checklist[i].done = cb.checked;
          renderDraftList();
        });
      });
      listEl.querySelectorAll('[data-m4c-drem]').forEach(btn => {
        btn.addEventListener('click', () => {
          const i = Number(btn.getAttribute('data-m4c-drem'));
          draft.checklist.splice(i, 1);
          renderDraftList();
        });
      });
    }

    function addDraftSub() {
      const text = (subInput.value || '').trim();
      if (!text) return;
      if (draft.checklist.length >= MAX_CHECKLIST_ITEMS) {
        modalRef.setError(`وصلت إلى الحد الأقصى (${MAX_CHECKLIST_ITEMS} بنداً).`);
        return;
      }
      modalRef.setError('');
      draft.checklist.push({ id: U.uid('CHK'), text, done: false });
      subInput.value = '';
      renderDraftList();
      subInput.focus();
    }

    if (addBtn) addBtn.addEventListener('click', addDraftSub);
    if (subInput) {
      subInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); addDraftSub(); }
      });
    }
    renderDraftList();
  }

  /* =========================================================================
   * 6. CHECKLIST & TASK CONTROL DRAWER MODAL
   * ========================================================================= */
  function openChecklistModal(taskId) {
    const task = getTasks().find(x => x.id === taskId);
    if (!task) return;

    const modalRef = UI.modal({
      title: `قائمة التحقق — ${task.id}`,
      size: 'lg',
      bodyHtml: '<div id="m4cChkDrawerBody" class="m4c-modal-form"></div>',
      actions: [
        {
          label: 'تعديل البيانات',
          onClick: ({ close }) => {
            const fresh = getTasks().find(x => x.id === taskId);
            close();
            if (fresh) openTaskFormModal(fresh);
          }
        },
        {
          label: 'حذف المهمة',
          danger: true,
          onClick: ({ close }) => {
            deleteTaskWithConfirmation(taskId, () => close());
          }
        },
        { label: 'إغلاق', primary: true, onClick: ({ close }) => close() }
      ]
    });

    const bodyEl = modalRef.root.querySelector('#m4cChkDrawerBody');

    function renderDrawer() {
      const cur = getTasks().find(x => x.id === taskId);
      if (!cur) { modalRef.close(); return; }
      const items = Array.isArray(cur.checklist) ? cur.checklist : [];
      const prio = getPrioMeta(cur.priority);
      const bkg = U.getBooking(cur.booking_id);

      bodyEl.innerHTML = `
        <div class="m4c-inline-info">
          <div style="flex:1;min-width:220px;">
            <div class="m4c-task-title">${esc(cur.title)}</div>
            <div class="m4c-task-meta">
              <span class="m4c-dept-tag">${esc(YEMEN.getDepartmentLabel(cur.department))}</span>
              <span class="m4c-prio ${esc(prio.cls)}">${esc(prio.label)}</span>
              ${cur.required_for_closure ? '<span class="m4c-req-badge">إلزامي للإقفال</span>' : ''}
              <span>المسؤول: <strong>${esc(U.getUserName(cur.assignee_user_id))}</strong></span>
              ${bkg ? `<button type="button" class="m4c-bkg-link" data-m4c-jump-bkg="${esc(cur.booking_id)}">${esc(cur.booking_no)}</button>` : (cur.booking_no ? `<span>${esc(cur.booking_no)}</span>` : '')}
            </div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
            ${renderSlaBadge(cur)}
            <span class="m4c-eden-note">Asia/Aden: ${esc(formatAdenDateTime(cur.due_at))}</span>
          </div>
        </div>

        <div>
          <div style="font-size:12px;font-weight:800;color:#334155;margin-bottom:6px;">تغيير حالة المهمة</div>
          <div class="m4c-state-pills">
            ${STATE_ORDER.map(stCode => {
              const meta = getTaskStateMeta(stCode);
              const extra = stCode === 'BLOCKED' || stCode === 'CANCELLED' ? ' is-danger' : (stCode === 'DONE' ? ' is-ok' : '');
              return `<button type="button" class="m4c-state-pill${extra}${cur.state === stCode ? ' is-active' : ''}" data-m4c-set-state="${esc(stCode)}">${esc(meta.label)}</button>`;
            }).join('')}
          </div>
        </div>

        ${meterHtml(items.length)}

        <div class="m4c-add-chk-row">
          <input type="text" class="m4a-input" id="m4cDrawerAddInput" placeholder="أضف بند تحقق فرعي جديد..." ${items.length >= MAX_CHECKLIST_ITEMS ? 'disabled' : ''}>
          <button type="button" class="m4a-btn is-sm is-primary" id="m4cDrawerAddBtn" ${items.length >= MAX_CHECKLIST_ITEMS ? 'disabled' : ''}>+ إضافة بند</button>
        </div>

        <div class="m4c-check-list">
          ${items.length ? items.map(it => `
            <div class="m4c-check-item${it.done ? ' is-done' : ''}">
              <input type="checkbox" data-m4c-toggle-item="${esc(it.id)}" ${it.done ? 'checked' : ''}>
              <span class="m4c-check-text">${esc(it.text)}</span>
              <button type="button" class="m4a-btn is-sm is-ghost" data-m4c-del-item="${esc(it.id)}" title="حذف البند">✕</button>
            </div>
          `).join('') : '<div class="m4a-empty" style="padding:18px;">لا توجد بنود فرعية في هذه المهمة بعد.</div>'}
        </div>
      `;

      const jumpBtn = bodyEl.querySelector('[data-m4c-jump-bkg]');
      if (jumpBtn) {
        jumpBtn.addEventListener('click', () => {
          modalRef.close();
          jumpToBookingSchedule(jumpBtn.getAttribute('data-m4c-jump-bkg'));
        });
      }

      bodyEl.querySelectorAll('[data-m4c-set-state]').forEach(btn => {
        btn.addEventListener('click', () => {
          const nextSt = btn.getAttribute('data-m4c-set-state');
          transitionTaskState(taskId, nextSt);
          renderDrawer();
        });
      });

      bodyEl.querySelectorAll('[data-m4c-toggle-item]').forEach(cb => {
        cb.addEventListener('change', () => {
          const itemId = cb.getAttribute('data-m4c-toggle-item');
          mutateTask(
            taskId,
            t => {
              const arr = Array.isArray(t.checklist) ? t.checklist.map(x => Object.assign({}, x)) : [];
              const hit = arr.find(x => x.id === itemId);
              if (hit) hit.done = cb.checked;
              t.checklist = arr;
              return t;
            },
            'TASK_CHECKLIST_TOGGLED',
            `تحديث حالة بند في قائمة التحقق للمهمة ${taskId}`
          );
          renderDrawer();
          rerenderCurrent();
        });
      });

      bodyEl.querySelectorAll('[data-m4c-del-item]').forEach(btn => {
        btn.addEventListener('click', () => {
          const itemId = btn.getAttribute('data-m4c-del-item');
          mutateTask(
            taskId,
            t => {
              t.checklist = (Array.isArray(t.checklist) ? t.checklist : []).filter(x => x.id !== itemId);
              return t;
            },
            'TASK_CHECKLIST_ITEM_REMOVED',
            `حذف بند فرعي من قائمة التحقق للمهمة ${taskId}`
          );
          renderDrawer();
          rerenderCurrent();
        });
      });

      const addInput = bodyEl.querySelector('#m4cDrawerAddInput');
      const addBtn = bodyEl.querySelector('#m4cDrawerAddBtn');
      const doAdd = () => {
        const text = (addInput.value || '').trim();
        if (!text) return;
        const fresh = getTasks().find(x => x.id === taskId);
        const curItems = (fresh && Array.isArray(fresh.checklist)) ? fresh.checklist : [];
        if (curItems.length >= MAX_CHECKLIST_ITEMS) {
          modalRef.setError(`وصلت إلى الحد الأقصى لقائمة التحقق (${MAX_CHECKLIST_ITEMS} بنداً).`);
          return;
        }
        modalRef.setError('');
        mutateTask(
          taskId,
          t => {
            const arr = Array.isArray(t.checklist) ? t.checklist.slice() : [];
            arr.push({ id: U.uid('CHK'), text, done: false });
            t.checklist = arr;
            return t;
          },
          'TASK_CHECKLIST_ITEM_ADDED',
          `إضافة بند تحقق فرعي إلى المهمة ${taskId}: ${text}`
        );
        renderDrawer();
        rerenderCurrent();
        const nextInput = bodyEl.querySelector('#m4cDrawerAddInput');
        if (nextInput) nextInput.focus();
      };
      if (addBtn) addBtn.addEventListener('click', doAdd);
      if (addInput) {
        addInput.addEventListener('keydown', e => {
          if (e.key === 'Enter') { e.preventDefault(); doAdd(); }
        });
      }
    }

    renderDrawer();
  }

  /* =========================================================================
   * 7. KEBAB MENU
   * ========================================================================= */
  function openTaskKebab(anchorBtn, taskId) {
    const task = getTasks().find(x => x.id === taskId);
    if (!task) return;
    const items = [
      { label: 'قائمة التحقق والتفاصيل', hint: `${getChecklistStats(task).done}/${getChecklistStats(task).total}`, onClick: () => openChecklistModal(taskId) },
      { label: 'تعديل المهمة', onClick: () => openTaskFormModal(task) }
    ];
    STATE_ORDER.forEach(stCode => {
      if (stCode === task.state) return;
      const meta = getTaskStateMeta(stCode);
      items.push({
        label: `تحويل إلى: ${meta.label}`,
        hint: stCode,
        onClick: () => transitionTaskState(taskId, stCode)
      });
    });
    if (task.booking_id) {
      items.push({
        label: 'فتح جدول الفعاليات (#12)',
        hint: task.booking_no || '',
        onClick: () => jumpToBookingSchedule(task.booking_id)
      });
    }
    items.push({
      label: 'حذف المهمة',
      danger: true,
      onClick: () => deleteTaskWithConfirmation(taskId)
    });
    UI.kebab(anchorBtn, items);
  }

  /* =========================================================================
   * 8. VIEW RENDERERS (KPI Strip + List Table + Kanban Board)
   * ========================================================================= */
  function renderKpiStrip(allTasks) {
    const total = allTasks.length;
    const inProg = allTasks.filter(t => t.state === 'IN_PROGRESS').length;
    const overdue = allTasks.filter(isTaskOverdue).length;
    const reqOpen = allTasks.filter(t => t.required_for_closure === true && !['DONE', 'CANCELLED'].includes(t.state)).length;
    const done = allTasks.filter(t => t.state === 'DONE').length;

    return `
      <div class="m4c-kpi-strip">
        <div class="m4c-kpi">
          <span class="m4c-kpi-label">إجمالي المهام</span>
          <span class="m4c-kpi-val">${total}</span>
          <span class="m4c-kpi-sub">ضمن النطاق المفلتر</span>
        </div>
        <div class="m4c-kpi is-info">
          <span class="m4c-kpi-label">قيد التنفيذ</span>
          <span class="m4c-kpi-val">${inProg}</span>
          <span class="m4c-kpi-sub">IN_PROGRESS</span>
        </div>
        <div class="m4c-kpi is-danger">
          <span class="m4c-kpi-label">متأخرة عن SLA</span>
          <span class="m4c-kpi-val">${overdue}</span>
          <span class="m4c-kpi-sub">OVERDUE (Asia/Aden)</span>
        </div>
        <div class="m4c-kpi is-warn">
          <span class="m4c-kpi-label">إلزامية للإقفال (مفتوحة)</span>
          <span class="m4c-kpi-val">${reqOpen}</span>
          <span class="m4c-kpi-sub">تمنع إقفال المناسبة</span>
        </div>
        <div class="m4c-kpi is-ok">
          <span class="m4c-kpi-label">مكتملة</span>
          <span class="m4c-kpi-val">${done}</span>
          <span class="m4c-kpi-sub">DONE</span>
        </div>
      </div>`;
  }

  function renderListView(tasks) {
    if (!tasks.length) {
      return '<div class="m4c-list-panel"><div class="m4a-empty">لا توجد مهام داخلية مطابقة لمعايير البحث والتصفية الحالية.</div></div>';
    }
    const rowsHtml = tasks.map(t => {
      const stMeta = getTaskStateMeta(t.state);
      const prio = getPrioMeta(t.priority);
      const chk = getChecklistStats(t);
      const overdue = isTaskOverdue(t);
      const rowCls = overdue ? 'm4c-row-overdue' : (t.state === 'CANCELLED' ? 'm4c-row-cancelled' : '');
      return `
        <tr class="${rowCls}">
          <td>
            <div class="m4c-task-title">${esc(t.title)}</div>
            <div class="m4c-task-meta">
              <span class="m4a-ltr" style="font-weight:700;">${esc(t.id)}</span>
              ${t.required_for_closure ? '<span class="m4c-req-badge">إلزامي للإقفال</span>' : ''}
            </div>
          </td>
          <td>
            ${t.booking_id
              ? `<button type="button" class="m4c-bkg-link" data-m4c-jump-bkg="${esc(t.booking_id)}">${esc(t.booking_no || t.booking_id)}</button>`
              : '<span style="color:#94a3b8">—</span>'}
            <div style="font-size:11px;color:#64748b;">${esc(U.getBranchName(t.unit_id))}</div>
          </td>
          <td><span class="m4c-dept-tag">${esc(YEMEN.getDepartmentLabel(t.department))}</span></td>
          <td>${esc(U.getUserName(t.assignee_user_id))}</td>
          <td><span class="m4c-prio ${esc(prio.cls)}">${esc(prio.label)}</span></td>
          <td>
            <div>${renderSlaBadge(t)}</div>
            <div class="m4c-eden-note">${esc(formatAdenDateTime(t.due_at))}</div>
          </td>
          <td>
            <button type="button" class="m4c-chk-pill${chk.total > 0 && chk.done === chk.total ? ' is-complete' : ''}" data-m4c-open-chk="${esc(t.id)}">
              <span>☑</span>
              <span class="m4a-ltr">${chk.done}/${chk.total}</span>
            </button>
          </td>
          <td><span class="m4a-badge ${esc(stMeta.cls)}">${esc(stMeta.label)}</span></td>
          <td style="text-align:center;">
            <button type="button" class="m4c-kebab-btn" data-m4-kebab="${esc(t.id)}" aria-label="خيارات المهمة">⋮</button>
          </td>
        </tr>`;
    }).join('');

    return `
      <div class="m4c-list-panel">
        <div class="m4a-table-wrap">
          <table class="m4a-table">
            <thead>
              <tr>
                <th>المهمة</th>
                <th>الحجز / الفرع</th>
                <th>القسم</th>
                <th>المسؤول</th>
                <th>الأولوية</th>
                <th>SLA (Asia/Aden)</th>
                <th>التحقق</th>
                <th>الحالة</th>
                <th style="text-align:center;width:46px;">⋮</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>`;
  }

  function renderKanbanView(tasks) {
    const colClassMap = {
      TODO: 'is-todo',
      IN_PROGRESS: 'is-in-progress',
      BLOCKED: 'is-blocked',
      DONE: 'is-done'
    };

    const colsHtml = KANBAN_COLS.map(colKey => {
      const meta = getTaskStateMeta(colKey);
      const colTasks = tasks.filter(t => t.state === colKey);
      const cardsHtml = colTasks.length ? colTasks.map(t => {
        const prio = getPrioMeta(t.priority);
        const chk = getChecklistStats(t);
        const overdue = isTaskOverdue(t);
        const cardCls = [
          'm4c-card',
          overdue ? 'is-overdue' : '',
          t.state === 'BLOCKED' ? 'is-blocked' : '',
          t.state === 'DONE' ? 'is-done' : ''
        ].filter(Boolean).join(' ');

        return `
          <article class="${cardCls}">
            <div class="m4c-card-top">
              <div class="m4c-task-title">${esc(t.title)}</div>
              <button type="button" class="m4c-kebab-btn" data-m4-kebab="${esc(t.id)}" aria-label="خيارات المهمة">⋮</button>
            </div>
            <div class="m4c-card-tags">
              <span class="m4c-dept-tag">${esc(YEMEN.getDepartmentLabel(t.department))}</span>
              <span class="m4c-prio ${esc(prio.cls)}">${esc(prio.label)}</span>
              ${t.required_for_closure ? '<span class="m4c-req-badge">إلزامي للإقفال</span>' : ''}
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:11.5px;color:#475569;">
              ${t.booking_id
                ? `<button type="button" class="m4c-bkg-link" data-m4c-jump-bkg="${esc(t.booking_id)}">${esc(t.booking_no || t.booking_id)}</button>`
                : '<span>—</span>'}
              <span>${esc(U.getUserName(t.assignee_user_id))}</span>
            </div>
            <div class="m4c-card-foot">
              ${renderSlaBadge(t)}
              <button type="button" class="m4c-chk-pill${chk.total > 0 && chk.done === chk.total ? ' is-complete' : ''}" data-m4c-open-chk="${esc(t.id)}">
                <span>☑</span>
                <span class="m4a-ltr">${chk.done}/${chk.total}</span>
              </button>
            </div>
          </article>`;
      }).join('') : '<div class="m4c-col-empty">لا توجد مهام</div>';

      return `
        <section class="m4c-col ${colClassMap[colKey]}">
          <header class="m4c-col-head">
            <span class="m4c-col-title">${esc(meta.label)}</span>
            <span class="m4c-col-count">${colTasks.length}</span>
          </header>
          ${cardsHtml}
        </section>`;
    }).join('');

    const cancelled = tasks.filter(t => t.state === 'CANCELLED');
    const cancelledHtml = cancelled.length ? `
      <div class="m4c-cancelled-strip">
        <div class="m4c-cancelled-head">
          <span>مهام ملغاة (CANCELLED): ${cancelled.length}</span>
        </div>
        <div class="m4c-cancelled-list">
          ${cancelled.map(t => `<button type="button" class="m4c-cancelled-chip" data-m4c-open-chk="${esc(t.id)}"><span>${esc(t.id)}</span><span>—</span><span>${esc(t.title)}</span></button>`).join('')}
        </div>
      </div>` : '';

    return `<div class="m4c-kanban">${colsHtml}</div>${cancelledHtml}`;
  }

  /* =========================================================================
   * 9. MAIN SCREEN RENDERER (Zero per-render document/window listeners!)
   * ========================================================================= */
  function rerenderCurrent() {
    if (!activeMount) return;
    renderInternalTasks({ mount: activeMount, actionsSlot: activeActionsSlot });
  }

  function renderInternalTasks(a, b) {
    const ctx = (a && a.mount)
      ? a
      : Object.assign({}, b || {}, {
          mount: a || document.getElementById('screenMount'),
          actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions')
        });
    if (!ctx.mount) return;

    activeMount = ctx.mount;
    activeActionsSlot = ctx.actionsSlot || null;
    injectStyles();

    // Consume deep-link filter once from MRASIM_P4.nav
    const navFilter = P4.nav && typeof P4.nav.consumeNavFilter === 'function'
      ? P4.nav.consumeNavFilter(SCREEN_ID)
      : null;
    if (navFilter) {
      if (navFilter.bookingId || navFilter.booking_id) {
        viewState.bookingId = navFilter.bookingId || navFilter.booking_id;
      }
      if (navFilter.department) viewState.department = navFilter.department;
      if (navFilter.priority) viewState.priority = navFilter.priority;
      if (navFilter.mode === 'list' || navFilter.mode === 'kanban') viewState.mode = navFilter.mode;
      if (navFilter.search != null) viewState.search = String(navFilter.search);
    }

    // Header primary button in ctx.actionsSlot
    if (ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = `<button type="button" class="m4a-btn is-primary" id="m4cNewTaskBtn">+ مهمة داخلية جديدة</button>`;
      const newBtn = ctx.actionsSlot.querySelector('#m4cNewTaskBtn');
      if (newBtn) newBtn.addEventListener('click', () => openTaskFormModal(null));
    }

    const st = API.getState();
    const branchId = st && st.branchId ? st.branchId : 'ALL';
    const filteredTasks = getFilteredTasks(branchId);

    const bookings = U.getBookings() || [];
    const bookingOpts = [{ value: 'ALL', label: 'جميع الحجوزات' }].concat(
      bookings.map(bk => ({ value: bk.id, label: `${bk.booking_no} — ${bk.event_title}` }))
    );
    const deptOpts = [{ value: 'ALL', label: 'جميع الأقسام' }].concat(
      (P4.constants.DEPARTMENTS || []).map(d => ({ value: d.id, label: d.label }))
    );
    const prioOpts = [
      { value: 'ALL', label: 'كل الأولويات' },
      { value: 'CRITICAL', label: 'حرجة (CRITICAL)' },
      { value: 'HIGH', label: 'عالية (HIGH)' },
      { value: 'NORMAL', label: 'عادية (NORMAL)' }
    ];

    const hasActiveFilters = viewState.bookingId !== 'ALL' || viewState.department !== 'ALL' || viewState.priority !== 'ALL' || !!viewState.search.trim();
    const linkedBooking = viewState.bookingId !== 'ALL' ? U.getBooking(viewState.bookingId) : null;

    ctx.mount.innerHTML = `
      <div class="m4c-wrap">
        ${renderKpiStrip(filteredTasks)}

        ${linkedBooking ? `
          <div class="m4c-filter-banner">
            <span>مصفّى حسب الحجز: <strong>${esc(linkedBooking.booking_no)}</strong> — ${esc(linkedBooking.event_title)}</span>
            <button type="button" class="m4a-btn is-sm" id="m4cClearBkgFilter">عرض جميع الحجوزات</button>
          </div>` : ''}

        <div class="m4c-toolbar">
          <div class="m4c-filters">
            ${UI.dropdownHtml('m4cFilterBooking', bookingOpts, viewState.bookingId, 'الحجز')}
            ${UI.dropdownHtml('m4cFilterDept', deptOpts, viewState.department, 'القسم')}
            ${UI.dropdownHtml('m4cFilterPriority', prioOpts, viewState.priority, 'الأولوية')}
            <div class="m4c-search-box">
              <input type="text" class="m4c-search-input" id="m4cSearchInput" value="${esc(viewState.search)}" placeholder="ابحث بالعنوان، الرمز، أو المسؤول...">
            </div>
            ${hasActiveFilters ? '<button type="button" class="m4c-reset-btn" id="m4cResetFilters">مسح التصفية</button>' : ''}
          </div>
          <div class="m4c-view-toggle" role="tablist" aria-label="طريقة العرض">
            <button type="button" class="m4c-view-btn${viewState.mode === 'list' ? ' is-active' : ''}" data-m4c-mode="list">جدول (List)</button>
            <button type="button" class="m4c-view-btn${viewState.mode === 'kanban' ? ' is-active' : ''}" data-m4c-mode="kanban">لوحة كانبان (Kanban)</button>
          </div>
        </div>

        ${viewState.mode === 'kanban' ? renderKanbanView(filteredTasks) : renderListView(filteredTasks)}
      </div>
    `;

    // Bind custom dropdown filters
    UI.bindDropdowns(ctx.mount, {
      m4cFilterBooking: val => { viewState.bookingId = val; rerenderCurrent(); },
      m4cFilterDept: val => { viewState.department = val; rerenderCurrent(); },
      m4cFilterPriority: val => { viewState.priority = val; rerenderCurrent(); }
    });

    // Search input (preserve focus & caret on re-render if typing)
    const searchEl = ctx.mount.querySelector('#m4cSearchInput');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        viewState.search = searchEl.value;
        const pos = searchEl.selectionStart;
        rerenderCurrent();
        const nextSearch = ctx.mount.querySelector('#m4cSearchInput');
        if (nextSearch) {
          nextSearch.focus();
          try { nextSearch.setSelectionRange(pos, pos); } catch (e) {}
        }
      });
    }

    // Clear / Reset filter buttons
    const clearBkgBtn = ctx.mount.querySelector('#m4cClearBkgFilter');
    if (clearBkgBtn) {
      clearBkgBtn.addEventListener('click', () => { viewState.bookingId = 'ALL'; rerenderCurrent(); });
    }
    const resetBtn = ctx.mount.querySelector('#m4cResetFilters');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        viewState.bookingId = 'ALL';
        viewState.department = 'ALL';
        viewState.priority = 'ALL';
        viewState.search = '';
        rerenderCurrent();
      });
    }

    // View mode toggle buttons
    ctx.mount.querySelectorAll('[data-m4c-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-m4c-mode');
        if (nextMode !== viewState.mode) {
          viewState.mode = nextMode;
          rerenderCurrent();
        }
      });
    });

    // Checklist pills
    ctx.mount.querySelectorAll('[data-m4c-open-chk]').forEach(btn => {
      btn.addEventListener('click', () => openChecklistModal(btn.getAttribute('data-m4c-open-chk')));
    });

    // Booking schedule jump links
    ctx.mount.querySelectorAll('[data-m4c-jump-bkg]').forEach(btn => {
      btn.addEventListener('click', () => jumpToBookingSchedule(btn.getAttribute('data-m4c-jump-bkg')));
    });

    // Floating kebab buttons
    ctx.mount.querySelectorAll('[data-m4-kebab]').forEach(btn => {
      btn.addEventListener('click', ev => {
        ev.stopPropagation();
        openTaskKebab(btn, btn.getAttribute('data-m4-kebab'));
      });
    });
  }

  API.registerScreen(SCREEN_ID, renderInternalTasks);
})(window);
