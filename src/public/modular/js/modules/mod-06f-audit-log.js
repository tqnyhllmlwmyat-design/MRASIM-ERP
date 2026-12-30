(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P6 = global.MRASIM_P6;
  if (!API || !P6) return;

  const STYLE_ID = 'mrasim-mod-06f-style';
  const PAGE_ID = 'audit-log';

  const esc = P6.util.esc;
  const formatDateTimeAr = P6.util.formatDateTimeAr;
  const getBranches = P6.util.getBranches;
  const getBranchName = P6.util.getBranchName;
  const downloadText = P6.util.downloadText;
  const downloadJson = P6.util.downloadJson;
  const normalizeArabic = P6.util.normalizeArabic;

  const ROLE_OPTIONS = [
    { value: 'ALL', label: 'جميع الأدوار' },
    { value: 'OWNER', label: 'مالك المنشأة (OWNER)' },
    { value: 'REVIEWER', label: 'المراجع (REVIEWER)' },
    { value: 'FINANCE', label: 'المالية (FINANCE)' },
    { value: 'BOOKINGS', label: 'الحجوزات (BOOKINGS)' },
    { value: 'OPERATIONS', label: 'العمليات (OPERATIONS)' }
  ];

  const ROLE_LABELS = {
    OWNER: 'مالك المنشأة',
    REVIEWER: 'مراجع',
    FINANCE: 'مالية',
    BOOKINGS: 'حجوزات',
    OPERATIONS: 'عمليات'
  };

  const ROLE_TONES = {
    OWNER: 'info',
    REVIEWER: 'warn',
    FINANCE: 'ok',
    BOOKINGS: 'muted',
    OPERATIONS: 'muted'
  };

  function actionTone(action) {
    const a = String(action || '').toUpperCase();
    if (a.includes('CONFLICT') || a.includes('FAIL') || a.includes('ERROR') || a.includes('PURGE') || a.includes('REVOKE')) return 'err';
    if (a.includes('RESTORE') || a.includes('OVERRIDE') || a.includes('WARN') || a.includes('CANCEL')) return 'warn';
    if (a.includes('CREATE') || a.includes('EXPORT') || a.includes('SYNC') || a.includes('CHECK') || a.includes('VERIFY') || a.includes('APPROVE')) return 'ok';
    return 'info';
  }

  function hasPayload(ev) {
    return (ev.before !== null && ev.before !== undefined) || (ev.after !== null && ev.after !== undefined);
  }

  function countChangedFields(ev) {
    const diffs = P6.audit.computeDiff(ev.before, ev.after);
    return diffs.filter(d => d.status !== 'UNCHANGED').length;
  }

  function shortHash(h) {
    if (!h) return 'غير مسلسلة';
    const s = String(h);
    return s.length > 14 ? `${s.slice(0, 8)}…${s.slice(-6)}` : s;
  }

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      .m6f-wrap { direction: rtl; display: flex; flex-direction: column; gap: 14px; }
      .m6f-banner {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
        gap: 12px; padding: 13px 16px; border-radius: 14px; border: 1px solid #bbf7d0;
        background: #f0fdf4; color: #166534;
      }
      .m6f-banner.m6f-banner-warn {
        border-color: #fde68a; background: #fffbeb; color: #92400e;
      }
      .m6f-banner-main { display: flex; align-items: flex-start; gap: 10px; }
      .m6f-banner-icon { font-size: 20px; line-height: 1.2; flex-shrink: 0; }
      .m6f-banner-title { font-size: 13.5px; font-weight: 800; margin-bottom: 2px; }
      .m6f-banner-desc { font-size: 12px; opacity: .92; }
      .m6f-banner-pills { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .m6f-lock-pill {
        display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px;
        border-radius: 999px; font-size: 11.5px; font-weight: 700;
        background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1;
      }
      .m6f-filters {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
        gap: 10px; align-items: end;
      }
      .m6f-filter-group { display: flex; flex-direction: column; gap: 4px; }
      .m6f-filter-group label { font-size: 11.5px; font-weight: 700; color: #475569; }
      .m6f-filter-group .m6a-dd { width: 100%; min-width: 0; }
      .m6f-filter-group .m6a-input { width: 100%; min-width: 0; box-sizing: border-box; }
      .m6f-search-row {
        display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
        justify-content: space-between; padding-top: 6px; border-top: 1px solid #f1f5f9;
      }
      .m6f-search-box { flex: 1 1 280px; display: flex; gap: 8px; align-items: center; }
      .m6f-search-box .m6a-input { flex: 1 1 auto; }
      .m6f-export-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .m6f-active-chip {
        display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px;
        border-radius: 999px; background: #e0f2fe; color: #075985;
        font-size: 11.5px; font-weight: 700;
      }
      .m6f-active-chip button {
        border: none; background: transparent; color: #075985; cursor: pointer;
        font-weight: 800; padding: 0; font-size: 13px; line-height: 1;
      }
      .m6f-actor { display: flex; flex-direction: column; gap: 3px; }
      .m6f-actor-name { font-weight: 700; color: #0f172a; font-size: 12.5px; }
      .m6f-entity { display: flex; flex-direction: column; gap: 2px; }
      .m6f-entity-type { font-size: 11px; color: #64748b; font-weight: 700; }
      .m6f-entity-id { font-size: 11.5px; color: #0f172a; }
      .m6f-summary { max-width: 300px; line-height: 1.45; color: #1e293b; font-size: 12.5px; }
      .m6f-row-count { font-size: 12px; color: #64748b; font-weight: 600; }
      .m6f-drawer-meta {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
        gap: 8px; padding: 12px; border-radius: 12px; background: #f8fafc;
        border: 1px solid #e2e8f0;
      }
      .m6f-meta-item { display: flex; flex-direction: column; gap: 2px; }
      .m6f-meta-k { font-size: 11px; color: #64748b; font-weight: 700; }
      .m6f-meta-v { font-size: 12.5px; color: #0f172a; font-weight: 600; word-break: break-all; }
      .m6f-diff-head {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
        gap: 8px; padding-top: 4px;
      }
      .m6f-toggle {
        display: inline-flex; align-items: center; gap: 6px; font-size: 12px;
        font-weight: 700; color: #334155; cursor: pointer; user-select: none;
      }
      .m6f-json-block {
        background: #0f172a; color: #e2e8f0; border-radius: 12px; padding: 12px;
        overflow-x: auto; max-height: 260px; font-size: 11.5px; line-height: 1.5;
        direction: ltr; text-align: left; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        margin: 0; white-space: pre;
      }
      .m6f-json-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
      .m6f-tab-btn {
        height: 28px; padding: 0 11px; border-radius: 8px; border: 1px solid #cbd5e1;
        background: #fff; color: #334155; font-family: inherit; font-size: 11.5px;
        font-weight: 700; cursor: pointer;
      }
      .m6f-tab-btn.active {
        background: #0f766e; border-color: #0f766e; color: #fff;
      }
      .m6f-hash-box {
        padding: 10px 12px; border-radius: 10px; border: 1px solid #cbd5e1;
        background: #f8fafc; display: flex; flex-direction: column; gap: 4px;
      }
      .m6f-hash-line { font-size: 11.5px; color: #334155; word-break: break-all; }
      .m6f-cert-grid {
        display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px;
        font-size: 11.5px;
      }
      .m6f-cert-cell {
        border: 1px solid #cbd5e1; padding: 6px 8px; border-radius: 6px;
      }
      @media (max-width: 640px) {
        .m6f-summary { max-width: 190px; }
        .m6f-filters { grid-template-columns: 1fr 1fr; }
      }
    `;
    document.head.appendChild(s);
  }

  let _state = {
    branch: 'ALL',
    role: 'ALL',
    entityType: 'ALL',
    action: 'ALL',
    from: '',
    to: '',
    q: '',
    entityIdFilter: ''
  };
  let _unsubBus = null;
  let _searchTimer = null;

  function sortNewestFirst(rows) {
    return rows.slice().sort((a, b) => {
      const ta = String(a.timestamp || '');
      const tb = String(b.timestamp || '');
      if (tb > ta) return 1;
      if (tb < ta) return -1;
      return 0;
    });
  }

  function getFilteredEvents(allRows) {
    const qNorm = normalizeArabic(_state.q || '');
    return sortNewestFirst(allRows.filter(r => {
      if (_state.branch !== 'ALL' && r.branch_id !== _state.branch) return false;
      if (_state.role !== 'ALL' && r.actor_role !== _state.role) return false;
      if (_state.entityType !== 'ALL' && r.entity_type !== _state.entityType) return false;
      if (_state.action !== 'ALL' && r.action !== _state.action) return false;
      if (_state.entityIdFilter && String(r.entity_id) !== String(_state.entityIdFilter)) return false;
      if (_state.from && String(r.timestamp || '').slice(0, 10) < _state.from) return false;
      if (_state.to && String(r.timestamp || '').slice(0, 10) > _state.to) return false;
      if (qNorm) {
        const hay = normalizeArabic(
          `${r.id} ${r.action} ${r.entity_type} ${r.entity_id} ${r.actor_name} ${r.actor_role} ${getBranchName(r.branch_id)} ${r.summary} ${JSON.stringify(r.before || '')} ${JSON.stringify(r.after || '')}`
        );
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    }));
  }

  function buildDynamicOptions(rows, key, allLabel) {
    const set = new Set();
    rows.forEach(r => { if (r[key]) set.add(String(r[key])); });
    const sorted = Array.from(set).sort();
    return [{ value: 'ALL', label: allLabel }].concat(sorted.map(v => ({ value: v, label: v })));
  }

  function buildBranchOptions() {
    const branches = getBranches();
    const list = [{ value: 'ALL', label: 'جميع الفروع' }];
    branches.forEach(b => {
      list.push({ value: b.id, label: b.name_ar || b.name || b.id });
    });
    return list;
  }

  function activeFiltersSummaryText() {
    const parts = [];
    if (_state.branch !== 'ALL') parts.push(`الفرع: ${getBranchName(_state.branch)}`);
    if (_state.role !== 'ALL') parts.push(`الدور: ${ROLE_LABELS[_state.role] || _state.role}`);
    if (_state.entityType !== 'ALL') parts.push(`الكيان: ${_state.entityType}`);
    if (_state.action !== 'ALL') parts.push(`الإجراء: ${_state.action}`);
    if (_state.entityIdFilter) parts.push(`معرّف الكيان: ${_state.entityIdFilter}`);
    if (_state.from) parts.push(`من: ${_state.from}`);
    if (_state.to) parts.push(`إلى: ${_state.to}`);
    if (_state.q) parts.push(`بحث: "${_state.q}"`);
    return parts.length ? parts.join(' · ') : 'بدون تصفية (كافة الأحداث)';
  }

  function openDiffDrawer(ev) {
    let showUnchanged = false;
    let jsonTab = 'both';
    const changedCount = countChangedFields(ev);
    const totalDiffFields = P6.audit.computeDiff(ev.before, ev.after).length;

    const jsonPayloadForTab = (tab) => {
      if (tab === 'before') return JSON.stringify(ev.before != null ? ev.before : null, null, 2);
      if (tab === 'after') return JSON.stringify(ev.after != null ? ev.after : null, null, 2);
      if (tab === 'raw') return JSON.stringify(ev.raw || ev, null, 2);
      return JSON.stringify({ before: ev.before != null ? ev.before : null, after: ev.after != null ? ev.after : null }, null, 2);
    };

    const bodyHtml = `
      <div class="m6f-drawer-meta">
        <div class="m6f-meta-item"><span class="m6f-meta-k">معرّف الحدث</span><span class="m6f-meta-v m6a-ltr">${esc(ev.id)}</span></div>
        <div class="m6f-meta-item"><span class="m6f-meta-k">الوقت والتاريخ</span><span class="m6f-meta-v m6a-ltr">${esc(formatDateTimeAr(ev.timestamp))}</span></div>
        <div class="m6f-meta-item"><span class="m6f-meta-k">المنفّذ</span><span class="m6f-meta-v">${esc(ev.actor_name)} (${esc(ROLE_LABELS[ev.actor_role] || ev.actor_role)})</span></div>
        <div class="m6f-meta-item"><span class="m6f-meta-k">الفرع</span><span class="m6f-meta-v">${esc(getBranchName(ev.branch_id))}</span></div>
        <div class="m6f-meta-item"><span class="m6f-meta-k">نوع / معرّف الكيان</span><span class="m6f-meta-v m6a-ltr">${esc(ev.entity_type)} / ${esc(ev.entity_id)}</span></div>
        <div class="m6f-meta-item"><span class="m6f-meta-k">الإجراء</span><span class="m6f-meta-v">${P6.ui.badge(ev.action, actionTone(ev.action))}</span></div>
      </div>

      <div style="font-size:13px;color:#0f172a;font-weight:700;padding:8px 12px;background:#f0fdfa;border:1px solid #99f6e4;border-radius:10px;">
        ${esc(ev.summary)}
      </div>

      <div class="m6f-hash-box">
        <div class="m6f-hash-line"><strong>بصمة الحدث (event_digest):</strong> <span class="m6a-ltr">${esc(ev.event_digest || 'سجل سابق غير متسلسل')}</span></div>
        <div class="m6f-hash-line"><strong>البصمة السابقة (previous_change_digest):</strong> <span class="m6a-ltr">${esc(ev.previous_change_digest || 'بداية السلسلة / لا يوجد')}</span></div>
      </div>

      <div class="m6f-diff-head">
        <div style="font-size:13.5px;font-weight:800;color:#0f172a;">
          مقارنة الحقول قبل / بعد (${changedCount} متغيّر من أصل ${totalDiffFields})
        </div>
        <label class="m6f-toggle">
          <input type="checkbox" data-m6f-unchanged />
          <span>إظهار الحقول الثابتة</span>
        </label>
      </div>
      <div data-m6f-diff-mount>
        ${P6.ui.diffTable(ev.before, ev.after, showUnchanged)}
      </div>

      <div class="m6f-diff-head" style="margin-top:6px;">
        <div style="font-size:13.5px;font-weight:800;color:#0f172a;">عارض JSON الخام (LTR)</div>
        <div class="m6f-json-tabs">
          <button type="button" class="m6f-tab-btn active" data-jtab="both">قبل / بعد</button>
          <button type="button" class="m6f-tab-btn" data-jtab="before">قبل فقط</button>
          <button type="button" class="m6f-tab-btn" data-jtab="after">بعد فقط</button>
          <button type="button" class="m6f-tab-btn" data-jtab="raw">السجل الكامل</button>
        </div>
      </div>
      <pre class="m6f-json-block" data-m6f-json-pre>${esc(jsonPayloadForTab('both'))}</pre>
    `;

    const footerHtml = `
      <button type="button" class="m6a-btn m6a-btn-sm" data-m6f-export-one>تصدير الحدث JSON</button>
      <button type="button" class="m6a-btn m6a-btn-sm m6a-btn-primary" data-m6f-print-one>طباعة شهادة الحدث A4</button>
      <button type="button" class="m6a-btn m6a-btn-sm" data-m6a-dclose>إغلاق</button>
    `;

    P6.ui.openDrawer({
      title: `تفاصيل حدث التدقيق — ${ev.id}`,
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        const chk = wrap.querySelector('[data-m6f-unchanged]');
        const diffMount = wrap.querySelector('[data-m6f-diff-mount]');
        if (chk && diffMount) {
          chk.addEventListener('change', () => {
            showUnchanged = !!chk.checked;
            diffMount.innerHTML = P6.ui.diffTable(ev.before, ev.after, showUnchanged);
          });
        }
        const pre = wrap.querySelector('[data-m6f-json-pre]');
        wrap.querySelectorAll('[data-jtab]').forEach(btn => {
          btn.addEventListener('click', () => {
            jsonTab = btn.getAttribute('data-jtab');
            wrap.querySelectorAll('[data-jtab]').forEach(b => b.classList.toggle('active', b === btn));
            if (pre) pre.textContent = jsonPayloadForTab(jsonTab);
          });
        });
        const expBtn = wrap.querySelector('[data-m6f-export-one]');
        if (expBtn) expBtn.addEventListener('click', () => exportEventJson(ev));
        const prtBtn = wrap.querySelector('[data-m6f-print-one]');
        if (prtBtn) prtBtn.addEventListener('click', () => printEventCertificate(ev));
      }
    });
  }

  function exportEventJson(ev) {
    downloadJson(`audit-event-${ev.id}.json`, ev);
  }

  function printEventCertificate(ev) {
    const body = `
      <div style="margin-bottom:12px;padding:10px 12px;border:1px solid #0f766e;background:#f0fdfa;border-radius:8px;font-size:12px;">
        <strong>شهادة توثيق حدث تدقيق (Append-Only — غير قابل للتعديل أو الحذف)</strong><br/>
        معرّف الحدث: <span class="m6a-ltr">${esc(ev.id)}</span> ·
        التاريخ: <span class="m6a-ltr">${esc(formatDateTimeAr(ev.timestamp))}</span>
      </div>
      <div class="m6f-cert-grid">
        <div class="m6f-cert-cell"><strong>المنفّذ:</strong> ${esc(ev.actor_name)} (${esc(ev.actor_id)})</div>
        <div class="m6f-cert-cell"><strong>الدور:</strong> ${esc(ROLE_LABELS[ev.actor_role] || ev.actor_role)}</div>
        <div class="m6f-cert-cell"><strong>الفرع:</strong> ${esc(getBranchName(ev.branch_id))} (${esc(ev.branch_id)})</div>
        <div class="m6f-cert-cell"><strong>الإجراء:</strong> <span class="m6a-ltr">${esc(ev.action)}</span></div>
        <div class="m6f-cert-cell"><strong>نوع الكيان:</strong> <span class="m6a-ltr">${esc(ev.entity_type)}</span></div>
        <div class="m6f-cert-cell"><strong>معرّف الكيان:</strong> <span class="m6a-ltr">${esc(ev.entity_id)}</span></div>
      </div>
      <div style="margin-bottom:12px;font-size:12px;"><strong>الملخص:</strong> ${esc(ev.summary)}</div>
      <div style="margin-bottom:12px;padding:8px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-size:11px;word-break:break-all;">
        <div><strong>event_digest:</strong> <span class="m6a-ltr">${esc(ev.event_digest || 'LEGACY-UNCHAINED')}</span></div>
        <div><strong>previous_change_digest:</strong> <span class="m6a-ltr">${esc(ev.previous_change_digest || 'GENESIS / NONE')}</span></div>
      </div>
      <div style="font-size:12.5px;font-weight:800;margin-bottom:6px;">مقارنة قبل / بعد (الحقول المتغيرة)</div>
      ${P6.ui.diffTable(ev.before, ev.after, false)}
    `;
    P6.print.renderPrintSheet(`شهادة حدث تدقيق ${ev.id}`, `${ev.entity_type} / ${ev.entity_id} — ${ev.action}`, body);
  }

  function printAuditReport(filtered, integrity) {
    const kpiHtml = `
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px;font-size:11.5px;">
        <div style="border:1px solid #cbd5e1;padding:8px;border-radius:6px;"><strong>إجمالي التقرير:</strong> ${esc(filtered.length)} حدث</div>
        <div style="border:1px solid #cbd5e1;padding:8px;border-radius:6px;"><strong>سجلات مسلسلة:</strong> ${esc(integrity.chained)}</div>
        <div style="border:1px solid #cbd5e1;padding:8px;border-radius:6px;"><strong>روابط مكسورة:</strong> ${esc(integrity.broken)}</div>
        <div style="border:1px solid #cbd5e1;padding:8px;border-radius:6px;"><strong>حالة السلامة:</strong> ${esc(integrity.status)}</div>
      </div>
      <div style="font-size:11px;color:#475569;margin-bottom:10px;"><strong>معايير التصفية النشطة:</strong> ${esc(activeFiltersSummaryText())}</div>
    `;
    const rowsHtml = filtered.slice(0, 200).map(r => `
      <tr>
        <td class="m6a-ltr">${esc(r.id)}</td>
        <td class="m6a-ltr">${esc(formatDateTimeAr(r.timestamp))}</td>
        <td>${esc(r.actor_name)} (${esc(r.actor_role)})</td>
        <td>${esc(getBranchName(r.branch_id))}</td>
        <td class="m6a-ltr">${esc(r.action)}</td>
        <td class="m6a-ltr">${esc(r.entity_type)} / ${esc(r.entity_id)}</td>
        <td>${esc(r.summary)}</td>
      </tr>
    `).join('');
    const body = `
      ${kpiHtml}
      <table>
        <thead>
          <tr>
            <th>المعرّف</th>
            <th>الوقت</th>
            <th>المنفّذ</th>
            <th>الفرع</th>
            <th>الإجراء</th>
            <th>الكيان</th>
            <th>الملخص</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="7">لا توجد أحداث مطابقة.</td></tr>'}</tbody>
      </table>
      ${filtered.length > 200 ? `<div style="margin-top:8px;font-size:11px;color:#64748b;">تم عرض أحدث 200 حدث للطباعة من أصل ${esc(filtered.length)}.</div>` : ''}
    `;
    P6.print.renderPrintSheet('تقرير سجل التدقيق الشامل', 'سجل إلحاقي غير قابل للتعديل (Append-Only Audit Log)', body);
  }

  function openFullAudit(container){
    const panel=document.createElement('section');panel.className='m6a-card';
    panel.innerHTML=`<div class="m6a-head"><h3>الأرشيف الخادمي الكامل (البيانات الوصفية)</h3><button class="btn btn-outline" data-close>إغلاق</button></div>
      <div class="m6a-grid-2"><label>معرف الكيان <input class="m6a-input" data-entity></label>
      <label>نوع الحدث <input class="m6a-input" data-kind></label>
      <label>من UTC <input type="date" data-from></label><label>إلى UTC <input type="date" data-to></label>
      <button class="btn btn-outline" data-search>بحث</button></div>
      <p data-result aria-live="polite"></p><div data-table class="m6a-table-wrap"></div>
      <button class="btn btn-outline" data-prev>السابق</button><button class="btn btn-outline" data-next>التالي</button>`;
    container.prepend(panel);const get=k=>panel.querySelector('[data-'+k+']');let page=1,busy=false;
    async function load(n){
      if(busy)return;busy=true;get('result').textContent='جارٍ القراءة…';
      try{
        const data=await global.MRASIM_SQL_ADAPTER.auditPage({page:n,unit_id:_state.branch==='ALL'?null:_state.branch,
          entity_id:get('entity').value.trim(),event_kind:get('kind').value.trim(),from:get('from').value,to:get('to').value});
        page=data.page;get('result').textContent='الصفحة '+page+'؛ مجموع الأحداث ضمن النطاق: '+data.total;
        get('table').innerHTML='<table class="m6a-table"><thead><tr><th>وقت</th><th>حدث</th><th>كيان</th><th>نسخة</th><th>بصمة محفوظة</th></tr></thead><tbody>'+
          data.rows.map(row=>'<tr><td>'+esc(row.occurred_at)+'</td><td>'+esc(row.event_kind)+'</td><td>'+esc(row.entity_id||'—')+'</td><td>'+esc(row.record_version??'—')+'</td><td>'+esc(row.event_digest)+'</td></tr>').join('')+'</tbody></table>';
        get('prev').disabled=page<=1;get('next').disabled=page*data.page_size>=data.total;
      }catch(e){get('table').textContent='';get('result').textContent=e.message||'تعذر قراءة السجل';}
      finally{busy=false;}
    }
    get('close').onclick=()=>panel.remove();get('search').onclick=()=>load(1);
    get('prev').onclick=()=>load(Math.max(1,page-1));get('next').onclick=()=>load(page+1);load(1);
  }

  function render(container) {
    if (!container) return;
    injectStyles();

    // Consume one-shot navigation parameters if routed here for a specific entity/filter
    if (global.__MRASIM_P6_NAV__ && global.__MRASIM_P6_NAV__.pageId === PAGE_ID) {
      const p = global.__MRASIM_P6_NAV__;
      if (p.entityId) _state.entityIdFilter = String(p.entityId);
      if (p.entityType) _state.entityType = String(p.entityType);
      if (p.branch) _state.branch = String(p.branch);
      if (p.action) _state.action = String(p.action);
      if (p.q) _state.q = String(p.q);
      delete global.__MRASIM_P6_NAV__;
    }

    if (typeof _unsubBus === 'function') {
      _unsubBus();
      _unsubBus = null;
    }

    let serverVerification=null;
    let verificationError="";
    function paint() {
      const allRows = sortNewestFirst(P6.audit.list({}));
      const filtered = getFilteredEvents(allRows);
      const integrity = serverVerification || P6.audit.tamperCheck(allRows);
      const withPayloadCount = allRows.filter(hasPayload).length;

      const branchOptions = buildBranchOptions();
      const entityTypeOptions = buildDynamicOptions(allRows, 'entity_type', 'جميع أنواع الكيانات');
      const actionOptions = buildDynamicOptions(allRows, 'action', 'جميع الإجراءات');

      const hasActiveFilters = _state.branch !== 'ALL' || _state.role !== 'ALL' ||
        _state.entityType !== 'ALL' || _state.action !== 'ALL' ||
        !!_state.from || !!_state.to || !!_state.q || !!_state.entityIdFilter;

      const bannerIsWarn = integrity.broken > 0;
      const bannerTitle = verificationError || (serverVerification
        ? 'نتيجة إعادة حساب البصمات على الخادم: '+integrity.status
        : 'لم يتم التحقق من بصمات السجل على الخادم بعد');
      const bannerDesc = serverVerification
        ? `مطابقة: ${integrity.valid} · غير مطابقة: ${integrity.broken} · صيغة قديمة: ${integrity.legacyUnchained} · سوابق مفقودة: ${integrity.missing_predecessor} · حتى ${integrity.cutoff}. لا يمثل هذا توقيعاً مستقلاً.`
        : 'العرض الحالي مقتطع وقد يكون محجوب البيانات؛ لا يكفي لإثبات سلامة السجل الكامل.';

      container.innerHTML = `
        <div class="m6a-wrap m6f-wrap">
          <div class="m6a-head">
            <div class="m6a-title-block">
              <h2 class="m6a-title">سجل التدقيق الشامل (قبل / بعد)</h2>
              <div class="m6a-sub">الشاشة #48 · أرشيف إلحاقي محمي ببصمات التجزئة لمراقبة التعديلات ومقارنة الحالات</div>
            </div>
            <div class="m6a-actions">
              <button type="button" class="btn btn-outline" id="m6f-full-history">الأرشيف الكامل</button>
              <button type="button" class="btn btn-outline" id="m6f-verify-server">تحقق من السجل الكامل</button>
              <span class="m6f-lock-pill">🔒 للقراءة فقط — Append-Only</span>
            </div>
          </div>

          <div class="m6a-kpis">
            ${P6.ui.kpiCard('الأحداث المحمّلة', allRows.length, `المعروض حالياً: ${filtered.length}`, 'info')}
            ${P6.ui.kpiCard('أحداث ببيانات قبل / بعد', withPayloadCount, `بنسبة ${allRows.length ? Math.round((withPayloadCount / allRows.length) * 100) : 0}% من السجل`, 'ok')}
            ${P6.ui.kpiCard('الأحداث المسلسلة (Hashed)', integrity.chained, integrity.legacyUnchained > 0 ? `سجلات سابقة: ${integrity.legacyUnchained}` : 'تغطية كاملة', 'info')}
            ${P6.ui.kpiCard('حالة سلامة السلسلة', integrity.status, `روابط مكسورة: ${integrity.broken}`, integrity.status === 'RECOMPUTED' ? 'ok' : 'warn')}
          </div>

          <div class="m6f-banner ${bannerIsWarn ? 'm6f-banner-warn' : ''}">
            <div class="m6f-banner-main">
              <div class="m6f-banner-icon">${bannerIsWarn ? '⚠️' : '🛡️'}</div>
              <div>
                <div class="m6f-banner-title">${esc(bannerTitle)}</div>
                <div class="m6f-banner-desc">${esc(bannerDesc)}</div>
              </div>
            </div>
            <div class="m6f-banner-pills">
              ${P6.ui.badge(`موثّق: ${integrity.valid}`, integrity.broken > 0 ? 'warn' : 'ok')}
              ${P6.ui.badge(`مكسور: ${integrity.broken}`, integrity.broken > 0 ? 'err' : 'ok')}
              ${integrity.legacyUnchained > 0 ? P6.ui.badge(`سابق غير مسلسَل: ${integrity.legacyUnchained}`, 'muted') : ''}
            </div>
          </div>

          <div class="m6a-card">
            <div class="m6f-filters">
              <div class="m6f-filter-group">
                <label>الفرع</label>
                ${P6.ui.dropdownHtml('branch', branchOptions, _state.branch, 'جميع الفروع')}
              </div>
              <div class="m6f-filter-group">
                <label>الدور</label>
                ${P6.ui.dropdownHtml('role', ROLE_OPTIONS, _state.role, 'جميع الأدوار')}
              </div>
              <div class="m6f-filter-group">
                <label>نوع الكيان</label>
                ${P6.ui.dropdownHtml('entityType', entityTypeOptions, _state.entityType, 'جميع أنواع الكيانات')}
              </div>
              <div class="m6f-filter-group">
                <label>الإجراء</label>
                ${P6.ui.dropdownHtml('action', actionOptions, _state.action, 'جميع الإجراءات')}
              </div>
              <div class="m6f-filter-group">
                <label>من تاريخ</label>
                <input type="date" class="m6a-input" data-m6f-from value="${esc(_state.from)}" />
              </div>
              <div class="m6f-filter-group">
                <label>إلى تاريخ</label>
                <input type="date" class="m6a-input" data-m6f-to value="${esc(_state.to)}" />
              </div>
            </div>

            <div class="m6f-search-row">
              <div class="m6f-search-box">
                <input type="text" class="m6a-input" data-m6f-q placeholder="بحث عربي ذكي: المعرّف، المنفّذ، الكيان، الملخص، أو محتوى قبل/بعد..." value="${esc(_state.q)}" />
                ${hasActiveFilters ? '<button type="button" class="m6a-btn m6a-btn-sm" data-m6f-reset>إعادة ضبط</button>' : ''}
              </div>
              <div class="m6f-export-bar">
                <button type="button" class="m6a-btn m6a-btn-sm" data-m6f-csv>تصدير CSV (عربي)</button>
                <button type="button" class="m6a-btn m6a-btn-sm" data-m6f-json>تصدير JSON</button>
                <button type="button" class="m6a-btn m6a-btn-sm m6a-btn-primary" data-m6f-print>طباعة تقرير التدقيق A4</button>
              </div>
            </div>

            ${_state.entityIdFilter ? `
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="m6f-active-chip">
                  تصفية كيان محدد: <span class="m6a-ltr">${esc(_state.entityIdFilter)}</span>
                  <button type="button" data-m6f-clear-eid title="إزالة تصفية الكيان">×</button>
                </span>
              </div>
            ` : ''}
          </div>

          <div class="m6a-card">
            <div class="m6a-card-head">
              <h3 class="m6a-card-title">سجل الأحداث (الأحدث أولاً)</h3>
              <span class="m6f-row-count">عرض ${filtered.length} من أصل ${allRows.length} حدث</span>
            </div>

            ${filtered.length ? `
              <div class="m6a-table-wrap">
                <table class="m6a-table">
                  <thead>
                    <tr>
                      <th>المعرّف</th>
                      <th>الوقت</th>
                      <th>المنفّذ / الدور</th>
                      <th>الفرع</th>
                      <th>الإجراء</th>
                      <th>الكيان</th>
                      <th>الحقول المتغيرة</th>
                      <th>الملخص</th>
                      <th style="width:46px;text-align:center;">⋮</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filtered.map((ev, idx) => {
                      const chg = countChangedFields(ev);
                      const roleLbl = ROLE_LABELS[ev.actor_role] || ev.actor_role;
                      const roleTone = ROLE_TONES[ev.actor_role] || 'muted';
                      return `
                        <tr>
                          <td>
                            <div class="m6a-ltr" style="font-weight:700;color:#0f172a;">${esc(ev.id)}</div>
                            <div class="m6a-ltr" style="font-size:10.5px;color:#64748b;" title="${esc(ev.event_digest || 'غير مسلسلة')}">${esc(shortHash(ev.event_digest))}</div>
                          </td>
                          <td class="m6a-ltr" style="white-space:nowrap;">${esc(formatDateTimeAr(ev.timestamp))}</td>
                          <td>
                            <div class="m6f-actor">
                              <span class="m6f-actor-name">${esc(ev.actor_name)}</span>
                              <span>${P6.ui.badge(roleLbl, roleTone)}</span>
                            </div>
                          </td>
                          <td style="white-space:nowrap;">${esc(getBranchName(ev.branch_id))}</td>
                          <td>${P6.ui.badge(ev.action, actionTone(ev.action))}</td>
                          <td>
                            <div class="m6f-entity">
                              <span class="m6f-entity-type m6a-ltr">${esc(ev.entity_type)}</span>
                              <span class="m6f-entity-id m6a-ltr">${esc(ev.entity_id)}</span>
                            </div>
                          </td>
                          <td>
                            ${chg > 0
                              ? P6.ui.badge(`${chg} ${chg === 1 ? 'حقل' : 'حقول'}`, 'warn')
                              : P6.ui.badge('0', 'muted')}
                          </td>
                          <td class="m6f-summary">${esc(ev.summary)}</td>
                          <td style="text-align:center;">
                            <button type="button" class="m6a-kebab-btn" data-m6f-kebab="${idx}" aria-label="إجراءات الحدث">⋮</button>
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            ` : P6.ui.emptyState('لا توجد أحداث تدقيق مطابقة لمعايير التصفية الحالية.')}
          </div>
        </div>
      `;

      // Bind custom dropdowns (V46.3 compliant)
      P6.ui.bindDropdowns(container, (name, val) => {
        _state[name] = val;
        paint();
      });

      const historyBtn=container.querySelector('#m6f-full-history');
      if(historyBtn)historyBtn.onclick=()=>openFullAudit(container);
      const verifyBtn=container.querySelector('#m6f-verify-server');
      if(verifyBtn)verifyBtn.addEventListener('click',async()=>{
        verifyBtn.disabled=true;verificationError='';
        try{serverVerification=await global.MRASIM_SQL_ADAPTER.auditVerification();}
        catch(e){serverVerification=null;verificationError=e.message||'تعذر التحقق الخادمي';}
        if(container.isConnected)paint();
      });
      const fromInp = container.querySelector('[data-m6f-from]');
      if (fromInp) {
        fromInp.addEventListener('change', () => {
          _state.from = fromInp.value || '';
          paint();
        });
      }

      const toInp = container.querySelector('[data-m6f-to]');
      if (toInp) {
        toInp.addEventListener('change', () => {
          _state.to = toInp.value || '';
          paint();
        });
      }

      const qInp = container.querySelector('[data-m6f-q]');
      if (qInp) {
        qInp.addEventListener('input', () => {
          if (_searchTimer) clearTimeout(_searchTimer);
          const nextVal = qInp.value;
          _searchTimer = setTimeout(() => {
            _state.q = nextVal;
            paint();
            const refreshed = container.querySelector('[data-m6f-q]');
            if (refreshed) {
              refreshed.focus();
              try { refreshed.setSelectionRange(nextVal.length, nextVal.length); } catch (_) {}
            }
          }, 160);
        });
      }

      const resetBtn = container.querySelector('[data-m6f-reset]');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          _state = { branch: 'ALL', role: 'ALL', entityType: 'ALL', action: 'ALL', from: '', to: '', q: '', entityIdFilter: '' };
          paint();
        });
      }

      const clearEid = container.querySelector('[data-m6f-clear-eid]');
      if (clearEid) {
        clearEid.addEventListener('click', () => {
          _state.entityIdFilter = '';
          paint();
        });
      }

      const csvBtn = container.querySelector('[data-m6f-csv]');
      if (csvBtn) {
        csvBtn.addEventListener('click', () => {
          const csv = P6.audit.exportCsv(filtered);
          downloadText(`mrasim-audit-log-${P6.util.todayIso()}.csv`, csv, 'text/csv;charset=utf-8');
        });
      }

      const jsonBtn = container.querySelector('[data-m6f-json]');
      if (jsonBtn) {
        jsonBtn.addEventListener('click', () => {
          downloadJson(`mrasim-audit-log-${P6.util.todayIso()}.json`, {
            exported_at: P6.util.nowIso(),
            integrity,
            filters: activeFiltersSummaryText(),
            count: filtered.length,
            events: filtered
          });
        });
      }

      const printBtn = container.querySelector('[data-m6f-print]');
      if (printBtn) {
        printBtn.addEventListener('click', () => printAuditReport(filtered, integrity));
      }

      // Bind floating kebab menus (append-only: strictly read/diff/filter/export/print actions)
      container.querySelectorAll('[data-m6f-kebab]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(btn.getAttribute('data-m6f-kebab'));
          const ev = filtered[idx];
          if (!ev) return;
          P6.ui.openKebab(btn, [
            {
              label: 'عرض مقارنة قبل / بعد (DIFF VIEW)',
              onClick: () => openDiffDrawer(ev)
            },
            {
              label: 'تصفية كافة أحداث هذا الكيان',
              onClick: () => {
                _state.entityIdFilter = String(ev.entity_id || '');
                paint();
              }
            },
            {
              label: 'تصدير هذا الحدث كـ JSON',
              onClick: () => exportEventJson(ev)
            },
            {
              label: 'طباعة شهادة الحدث A4',
              onClick: () => printEventCertificate(ev)
            }
          ]);
        });
      });
    }

    paint();

    _unsubBus = P6.util.bus.on('audit:changed', () => {
      if (container && container.isConnected) paint();
    });
  }

  API.registerScreen(PAGE_ID, render);
})(window);
