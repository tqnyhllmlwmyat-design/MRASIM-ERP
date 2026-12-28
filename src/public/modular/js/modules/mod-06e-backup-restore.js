(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P6 = global.MRASIM_P6;
  if (!API || !P6) return;

  const STYLE_ID = 'mrasim-mod-06e-style';
  const PAGE_ID = 'backup-restore';
  const { esc, normalizeArabic, formatBytes, formatDateTimeAr, todayIso, downloadJson, hasPerm } = P6.util;

  // =========================================================================
  // 1. Scoped Styles (m6e- prefix)
  // =========================================================================
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      .m6e-root { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m6e-notice { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 11px 14px; border-radius: 12px; font-size: 13px; font-weight: 700; border: 1px solid transparent; }
      .m6e-notice-ok { background: #dcfce7; color: #166534; border-color: #86efac; }
      .m6e-notice-warn { background: #fef3c7; color: #92400e; border-color: #fcd34d; }
      .m6e-notice-err { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
      .m6e-notice-info { background: #e0f2fe; color: #075985; border-color: #7dd3fc; }
      .m6e-dual-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
      .m6e-action-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 16px; padding: 18px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 1px 3px rgba(15,23,42,.04); }
      .m6e-action-card-a { border-top: 4px solid #0f766e; }
      .m6e-action-card-b { border-top: 4px solid #0369a1; }
      .m6e-card-kicker { font-size: 11.5px; font-weight: 800; color: var(--text-muted, #64748b); letter-spacing: .02em; }
      .m6e-card-heading { margin: 0; font-size: 16px; font-weight: 800; color: var(--text, #0f172a); display: flex; align-items: center; gap: 8px; }
      .m6e-card-desc { margin: 0; font-size: 12.5px; color: var(--text-muted, #475569); line-height: 1.6; }
      .m6e-upload-zone { position: relative; border: 2px dashed #94a3b8; border-radius: 14px; background: #f8fafc; padding: 20px 16px; text-align: center; cursor: pointer; transition: border-color .15s, background .15s; display: flex; flex-direction: column; align-items: center; gap: 6px; }
      .m6e-upload-zone:hover, .m6e-upload-zone.m6e-drag { border-color: #0369a1; background: #f0f9ff; }
      .m6e-upload-zone input[type="file"] { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; height: 100%; }
      .m6e-upload-icon { font-size: 26px; line-height: 1; }
      .m6e-upload-title { font-size: 13.5px; font-weight: 800; color: #0f172a; }
      .m6e-upload-hint { font-size: 11.5px; color: #64748b; }
      .m6e-inline-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .m6e-inline-row .m6a-input { flex: 1 1 200px; }
      .m6e-hash { display: inline-block; max-width: 128px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: ltr; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; color: #334155; background: #f1f5f9; padding: 2px 7px; border-radius: 6px; vertical-align: middle; }
      .m6e-stepper { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 6px; }
      .m6e-step { border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 10px; background: #f8fafc; font-size: 12px; font-weight: 700; color: #64748b; display: flex; align-items: center; gap: 6px; }
      .m6e-step-num { width: 22px; height: 22px; border-radius: 999px; background: #cbd5e1; color: #334155; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800; flex: 0 0 auto; }
      .m6e-step.active { border-color: #0f766e; background: #f0fdfa; color: #0f766e; }
      .m6e-step.active .m6e-step-num { background: #0f766e; color: #fff; }
      .m6e-step.done { border-color: #86efac; background: #dcfce7; color: #166534; }
      .m6e-step.done .m6e-step-num { background: #166534; color: #fff; }
      .m6e-summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
      .m6e-summary-box { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; background: #f8fafc; display: flex; flex-direction: column; gap: 4px; }
      .m6e-summary-label { font-size: 11px; font-weight: 700; color: #64748b; }
      .m6e-summary-val { font-size: 15px; font-weight: 800; color: #0f172a; }
      .m6e-delta-pos { color: #166534; font-weight: 800; }
      .m6e-delta-neg { color: #991b1b; font-weight: 800; }
      .m6e-delta-zero { color: #64748b; font-weight: 600; }
      .m6e-scope-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
      .m6e-scope-opt { border: 2px solid #e2e8f0; border-radius: 12px; padding: 12px; cursor: pointer; background: #fff; display: flex; flex-direction: column; gap: 4px; text-align: right; transition: border-color .15s, background .15s; }
      .m6e-scope-opt.active { border-color: #0f766e; background: #f0fdfa; }
      .m6e-scope-title { font-size: 13.5px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 8px; }
      .m6e-scope-desc { font-size: 12px; color: #475569; }
      .m6e-tables-checklist { max-height: 240px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px; display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 6px; background: #f8fafc; }
      .m6e-chk-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border-radius: 8px; background: #fff; border: 1px solid #e2e8f0; font-size: 12px; cursor: pointer; }
      .m6e-chk-item label { display: flex; align-items: center; gap: 6px; cursor: pointer; flex: 1; }
      .m6e-safety-box { border: 1px solid #fcd34d; background: #fffbeb; color: #92400e; border-radius: 12px; padding: 12px 14px; font-size: 12.5px; line-height: 1.65; }
      .m6e-safety-box strong { color: #78350f; }
      .m6e-type-word { display: inline-block; padding: 1px 7px; border-radius: 6px; background: #fee2e2; color: #991b1b; font-weight: 800; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
      .m6e-diff-scroll { max-height: 260px; overflow-y: auto; }
      .m6e-meta-line { font-size: 11.5px; color: #64748b; display: flex; flex-wrap: wrap; gap: 10px; }
      .m6e-cert-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 10px 0; font-size: 12px; }
      .m6e-cert-cell { border: 1px solid #cbd5e1; padding: 8px 10px; border-radius: 6px; }
    `;
    document.head.appendChild(s);
  }

  // =========================================================================
  // 2. Helpers
  // =========================================================================
  function getCurrentDbStats() {
    const db = API.db.getAll() || {};
    const tableKeys = Object.keys(db).filter(k => Array.isArray(db[k]));
    const totalRecords = tableKeys.reduce((sum, k) => sum + db[k].length, 0);
    let lsBytes = 0;
    try {
      const raw = global.localStorage && global.localStorage.getItem('mrasim_erp_unified_db_v12');
      if (raw) {
        lsBytes = raw.length * 2;
      } else {
        lsBytes = JSON.stringify(db).length * 2;
      }
    } catch (_) {
      try { lsBytes = JSON.stringify(db).length * 2; } catch (__) { lsBytes = 0; }
    }
    return { tablesCount: tableKeys.length, totalRecords, lsBytes };
  }

  function sourceMeta(source) {
    if (source === 'AUTO_PRE_RESTORE') return { label: 'لقطة أمان مسبقة', tone: 'warn' };
    if (source === 'MANUAL') return { label: 'يدوية', tone: 'info' };
    return { label: source || 'غير محدد', tone: 'muted' };
  }

  function statusMeta(status) {
    if (status === 'VERIFIED') return { label: 'موثقة ✓', tone: 'ok' };
    if (status === 'UNCHECKED') return { label: 'غير مفحوصة', tone: 'warn' };
    if (status === 'FAILED' || status === 'INVALID') return { label: 'فشل التحقق', tone: 'err' };
    return { label: status || '—', tone: 'muted' };
  }

  function truncateHash(h) {
    const s = String(h || '');
    if (!s) return '—';
    return s.length > 16 ? `${s.slice(0, 12)}…${s.slice(-4)}` : s;
  }

  function buildCertificateHtml(snap, verification) {
    const src = sourceMeta(snap.source);
    const st = statusMeta(verification ? verification.status : snap.status);
    return `
      <div style="border:2px solid #0f766e;border-radius:10px;padding:14px;background:#f8fafc;">
        <div style="font-size:15px;font-weight:800;color:#0f766e;margin-bottom:6px;">شهادة توثيق نسخة احتياطية — Backup Verification Certificate</div>
        <div class="m6e-cert-grid" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:11.5px;">
          <div style="border:1px solid #cbd5e1;padding:7px;background:#fff;"><strong>المعرّف:</strong> <span class="m6a-ltr">${esc(snap.id)}</span></div>
          <div style="border:1px solid #cbd5e1;padding:7px;background:#fff;"><strong>تاريخ الإنشاء:</strong> <span class="m6a-ltr">${esc(formatDateTimeAr(snap.created_at))}</span></div>
          <div style="border:1px solid #cbd5e1;padding:7px;background:#fff;"><strong>التسمية:</strong> ${esc(snap.label || '—')}</div>
          <div style="border:1px solid #cbd5e1;padding:7px;background:#fff;"><strong>المصدر:</strong> ${esc(src.label)} (${esc(snap.source || '—')})</div>
          <div style="border:1px solid #cbd5e1;padding:7px;background:#fff;"><strong>عدد الجداول:</strong> ${esc(snap.tables_count)}</div>
          <div style="border:1px solid #cbd5e1;padding:7px;background:#fff;"><strong>إجمالي السجلات:</strong> ${esc(snap.records_count)}</div>
          <div style="border:1px solid #cbd5e1;padding:7px;background:#fff;"><strong>الحجم:</strong> <span class="m6a-ltr">${esc(formatBytes(snap.size_bytes))}</span></div>
          <div style="border:1px solid #cbd5e1;padding:7px;background:#fff;"><strong>حالة التوثيق:</strong> ${esc(st.label)}</div>
          <div style="border:1px solid #cbd5e1;padding:7px;background:#fff;"><strong>إصدار النواة:</strong> <span class="m6a-ltr">${esc(snap.kernel_version || '1.2.4')}</span></div>
          <div style="border:1px solid #cbd5e1;padding:7px;background:#fff;"><strong>عقد المخطط:</strong> <span class="m6a-ltr">${esc(snap.schema_contract || 'Build46-Unified-v1')}</span></div>
        </div>
        <div style="margin-top:10px;border:1px solid #cbd5e1;padding:8px;background:#fff;font-size:11px;">
          <div><strong>البصمة الرقمية الكاملة (SHA-256):</strong></div>
          <div class="m6a-ltr" style="word-break:break-all;margin-top:4px;font-weight:700;color:#0f172a;">${esc(snap.checksum || '—')}</div>
        </div>
        <div style="margin-top:10px;font-size:11px;color:#475569;">
          أُنشئت بواسطة: ${esc(snap.created_by || '—')} · اسم الملف: <span class="m6a-ltr">${esc(snap.filename || '—')}</span> · نوع التخزين: <span class="m6a-ltr">${esc(snap.storage || '—')}</span>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 3. 3-Step Safe Restore Modal
  // =========================================================================
  function openSafeRestoreModal(options) {
    const { rawPayload, dryRun, sourceLabel, onRestored, onNotice } = options;
    const modalState = {
      step: 1,
      scope: 'FULL',
      selectedTables: new Set((dryRun.tableDiffs || []).map(d => d.table)),
      typedPhrase: '',
      busy: false,
      error: dryRun.ok ? '' : (dryRun.error || 'ملف النسخة الاحتياطية غير صالح للاستعادة.')
    };

    const allDiffs = Array.isArray(dryRun.tableDiffs) ? dryRun.tableDiffs : [];
    const canProceedStep1 = !!(dryRun.ok && dryRun.checksumMatch && allDiffs.length > 0);

    function renderModalContent(wrap) {
      if (!wrap) return;
      const bodyEl = wrap.querySelector('.m6a-modal-body');
      const footEl = wrap.querySelector('.m6a-modal-foot');
      if (!bodyEl || !footEl) return;

      const s1Cls = modalState.step === 1 ? 'active' : 'done';
      const s2Cls = modalState.step === 2 ? 'active' : (modalState.step > 2 ? 'done' : '');
      const s3Cls = modalState.step === 3 ? 'active' : '';

      const stepperHtml = `
        <div class="m6e-stepper">
          <div class="m6e-step ${s1Cls}"><span class="m6e-step-num">${modalState.step > 1 ? '✓' : '1'}</span><span>التحقق والمقارنة (Dry-Run)</span></div>
          <div class="m6e-step ${s2Cls}"><span class="m6e-step-num">${modalState.step > 2 ? '✓' : '2'}</span><span>نطاق الاستعادة</span></div>
          <div class="m6e-step ${s3Cls}"><span class="m6e-step-num">3</span><span>لقطة الأمان والتأكيد</span></div>
        </div>
      `;

      const errBanner = modalState.error
        ? `<div class="m6e-notice m6e-notice-err"><span>⚠ ${esc(modalState.error)}</span></div>`
        : '';

      if (modalState.step === 1) {
        const hashBadge = dryRun.checksumMatch
          ? P6.ui.badge('بصمة SHA-256 متطابقة ✓', 'ok')
          : P6.ui.badge('فشل تطابق SHA-256 ✕', 'err');

        const diffRowsHtml = allDiffs.length
          ? allDiffs.map(d => {
              const deltaCls = d.delta > 0 ? 'm6e-delta-pos' : (d.delta < 0 ? 'm6e-delta-neg' : 'm6e-delta-zero');
              const deltaText = d.delta > 0 ? `+${d.delta}` : String(d.delta);
              return `
                <tr>
                  <td class="m6a-ltr">${esc(d.table)}</td>
                  <td class="m6a-ltr">${esc(d.currentCount)}</td>
                  <td class="m6a-ltr"><strong>${esc(d.backupCount)}</strong></td>
                  <td class="m6a-ltr ${deltaCls}">${esc(deltaText)}</td>
                </tr>
              `;
            }).join('')
          : `<tr><td colspan="4" class="m6a-empty">لا توجد جداول قابلة للاستعادة في الملف المرفوع.</td></tr>`;

        bodyEl.innerHTML = `
          ${stepperHtml}
          <div class="m6e-meta-line">
            <span>المصدر: <strong>${esc(sourceLabel || 'ملف JSON')}</strong></span>
            <span>${hashBadge}</span>
          </div>
          ${errBanner}
          <div class="m6e-summary-grid">
            <div class="m6e-summary-box">
              <div class="m6e-summary-label">عدد الجداول</div>
              <div class="m6e-summary-val">${esc(dryRun.tablesCount || 0)}</div>
            </div>
            <div class="m6e-summary-box">
              <div class="m6e-summary-label">إجمالي السجلات</div>
              <div class="m6e-summary-val">${esc(dryRun.totalRecords || 0)}</div>
            </div>
            <div class="m6e-summary-box">
              <div class="m6e-summary-label">البصمة المحسوبة</div>
              <div class="m6e-summary-val m6a-ltr" style="font-size:12px;">${esc(truncateHash(dryRun.checksum))}</div>
            </div>
            <div class="m6e-summary-box">
              <div class="m6e-summary-label">البصمة المتوقعة</div>
              <div class="m6e-summary-val m6a-ltr" style="font-size:12px;">${esc(dryRun.expectedChecksum ? truncateHash(dryRun.expectedChecksum) : 'غير مضمنة')}</div>
            </div>
          </div>
          <div class="m6a-table-wrap m6e-diff-scroll">
            <table class="m6a-table">
              <thead>
                <tr>
                  <th>الجدول</th>
                  <th>الحالي (currentCount)</th>
                  <th>بالنسخة (backupCount)</th>
                  <th>الفرق (delta)</th>
                </tr>
              </thead>
              <tbody>${diffRowsHtml}</tbody>
            </table>
          </div>
        `;

        footEl.innerHTML = `
          <button type="button" class="m6a-btn" data-m6a-close>إلغاء</button>
          <button type="button" class="m6a-btn m6a-btn-primary" data-m6e-next="2" ${canProceedStep1 ? '' : 'disabled'}>
            التالي: اختيار نطاق الاستعادة ←
          </button>
        `;
      } else if (modalState.step === 2) {
        const selCount = modalState.selectedTables.size;
        const canProceedStep2 = modalState.scope === 'FULL' || selCount > 0;
        const checksHtml = allDiffs.map(d => {
          const checked = modalState.selectedTables.has(d.table) ? 'checked' : '';
          return `
            <div class="m6e-chk-item">
              <label>
                <input type="checkbox" data-m6e-tbl="${esc(d.table)}" ${checked}>
                <span class="m6a-ltr">${esc(d.table)}</span>
              </label>
              <span class="m6a-badge m6a-badge-muted m6a-ltr">${esc(d.backupCount)}</span>
            </div>
          `;
        }).join('');

        bodyEl.innerHTML = `
          ${stepperHtml}
          ${errBanner}
          <div class="m6e-scope-grid">
            <button type="button" class="m6e-scope-opt ${modalState.scope === 'FULL' ? 'active' : ''}" data-m6e-scope="FULL">
              <div class="m6e-scope-title">
                <input type="radio" name="m6eScopeRadio" ${modalState.scope === 'FULL' ? 'checked' : ''} tabindex="-1">
                <span>استعادة كاملة (FULL)</span>
              </div>
              <div class="m6e-scope-desc">استبدال جميع الجداول الـ ${esc(allDiffs.length)} من النسخة الاحتياطية مع حفظ لقطة أمان تلقائية مسبقة.</div>
            </button>
            <button type="button" class="m6e-scope-opt ${modalState.scope === 'SELECTIVE' ? 'active' : ''}" data-m6e-scope="SELECTIVE">
              <div class="m6e-scope-title">
                <input type="radio" name="m6eScopeRadio" ${modalState.scope === 'SELECTIVE' ? 'checked' : ''} tabindex="-1">
                <span>استعادة انتقائية (SELECTIVE)</span>
              </div>
              <div class="m6e-scope-desc">استعادة جداول محددة فقط مع إبقاء بقية الجداول الحالية كما هي دون تغيير.</div>
            </button>
          </div>
          ${modalState.scope === 'SELECTIVE' ? `
            <div class="m6a-card" style="padding:12px;">
              <div class="m6a-card-head">
                <span style="font-size:13px;font-weight:800;">الجداول المحددة (${esc(selCount)} من ${esc(allDiffs.length)})</span>
                <div class="m6e-inline-row">
                  <button type="button" class="m6a-btn m6a-btn-sm" data-m6e-sel="all">تحديد الكل</button>
                  <button type="button" class="m6a-btn m6a-btn-sm" data-m6e-sel="none">إلغاء الكل</button>
                </div>
              </div>
              <div class="m6e-tables-checklist">${checksHtml}</div>
            </div>
          ` : ''}
        `;

        footEl.innerHTML = `
          <button type="button" class="m6a-btn" data-m6e-prev="1">→ رجوع</button>
          <button type="button" class="m6a-btn m6a-btn-primary" data-m6e-next="3" ${canProceedStep2 ? '' : 'disabled'}>
            التالي: لقطة الأمان والتأكيد ←
          </button>
        `;
      } else {
        const typedClean = modalState.typedPhrase.trim().toUpperCase();
        const wordOk = typedClean === 'RESTORE' || modalState.typedPhrase.trim() === 'استعادة';
        const scopeText = modalState.scope === 'FULL'
          ? `استعادة كاملة (${allDiffs.length} جدول / ${dryRun.totalRecords} سجل)`
          : `استعادة انتقائية (${modalState.selectedTables.size} جدول محدد)`;

        bodyEl.innerHTML = `
          ${stepperHtml}
          ${errBanner}
          <div class="m6e-safety-box">
            <strong>🛡 حماية إلزامية قبل الاستعادة (AUTO_PRE_RESTORE):</strong><br>
            قبل تطبيق أي تغيير على قاعدة البيانات، سيقوم النظام تلقائياً بإنشاء وحفظ لقطة أمان مسبقة من الحالة الحالية تحت مصدر
            <span class="m6a-ltr" style="font-weight:800;">AUTO_PRE_RESTORE</span>
            بحيث يمكنك الرجوع إليها في أي لحظة.
          </div>
          <div class="m6e-summary-grid">
            <div class="m6e-summary-box">
              <div class="m6e-summary-label">نطاق العملية</div>
              <div class="m6e-summary-val" style="font-size:13px;">${esc(scopeText)}</div>
            </div>
            <div class="m6e-summary-box">
              <div class="m6e-summary-label">المصدر</div>
              <div class="m6e-summary-val" style="font-size:13px;">${esc(sourceLabel || 'ملف JSON')}</div>
            </div>
          </div>
          <div class="m6a-field">
            <label for="m6eTypedConfirmInput">
              للتأكيد الصريح، اكتب كلمة
              <span class="m6e-type-word">RESTORE</span>
              أو
              <span class="m6e-type-word">استعادة</span>
              في الحقل أدناه:
            </label>
            <input
              id="m6eTypedConfirmInput"
              type="text"
              class="m6a-input"
              value="${esc(modalState.typedPhrase)}"
              placeholder="اكتب RESTORE أو استعادة"
              autocomplete="off"
              ${modalState.busy ? 'disabled' : ''}
            >
          </div>
        `;

        footEl.innerHTML = `
          <button type="button" class="m6a-btn" data-m6e-prev="2" ${modalState.busy ? 'disabled' : ''}>→ رجوع</button>
          <button type="button" class="m6a-btn m6a-btn-danger" data-m6e-exec ${wordOk && !modalState.busy ? '' : 'disabled'}>
            ${modalState.busy ? 'جاري إنشاء لقطة الأمان والاستعادة...' : 'تنفيذ الاستعادة الآمنة الآن'}
          </button>
        `;
      }

      // Bind modal close buttons
      wrap.querySelectorAll('[data-m6a-close]').forEach(b => b.addEventListener('click', () => P6.ui.closeModal()));

      // Step navigation
      wrap.querySelectorAll('[data-m6e-next]').forEach(b => {
        b.addEventListener('click', () => {
          modalState.error = '';
          modalState.step = Number(b.getAttribute('data-m6e-next'));
          renderModalContent(wrap);
        });
      });
      wrap.querySelectorAll('[data-m6e-prev]').forEach(b => {
        b.addEventListener('click', () => {
          modalState.error = '';
          modalState.step = Number(b.getAttribute('data-m6e-prev'));
          renderModalContent(wrap);
        });
      });

      // Step 2 scope options
      wrap.querySelectorAll('[data-m6e-scope]').forEach(opt => {
        opt.addEventListener('click', () => {
          modalState.scope = opt.getAttribute('data-m6e-scope') || 'FULL';
          modalState.error = '';
          renderModalContent(wrap);
        });
      });
      wrap.querySelectorAll('[data-m6e-sel]').forEach(btn => {
        btn.addEventListener('click', () => {
          const mode = btn.getAttribute('data-m6e-sel');
          if (mode === 'all') allDiffs.forEach(d => modalState.selectedTables.add(d.table));
          else modalState.selectedTables.clear();
          renderModalContent(wrap);
        });
      });
      wrap.querySelectorAll('[data-m6e-tbl]').forEach(chk => {
        chk.addEventListener('change', () => {
          const t = chk.getAttribute('data-m6e-tbl');
          if (chk.checked) modalState.selectedTables.add(t);
          else modalState.selectedTables.delete(t);
          renderModalContent(wrap);
        });
      });

      // Step 3 typed word validation
      const typedEl = wrap.querySelector('#m6eTypedConfirmInput');
      const execBtn = wrap.querySelector('[data-m6e-exec]');
      if (typedEl) {
        typedEl.addEventListener('input', () => {
          modalState.typedPhrase = typedEl.value;
          const clean = modalState.typedPhrase.trim();
          const ok = clean.toUpperCase() === 'RESTORE' || clean === 'استعادة';
          if (execBtn) execBtn.disabled = !ok || modalState.busy;
        });
      }

      if (execBtn) {
        execBtn.addEventListener('click', async () => {
          const phrase = modalState.typedPhrase.trim();
          if (phrase.toUpperCase() !== 'RESTORE' && phrase !== 'استعادة') return;
          modalState.busy = true;
          modalState.error = '';
          renderModalContent(wrap);

          const res = await P6.backup.restoreSnapshot(rawPayload, {
            typedConfirm: phrase,
            scope: modalState.scope,
            selectedTables: Array.from(modalState.selectedTables)
          });

          modalState.busy = false;
          if (!res || !res.ok) {
            modalState.error = (res && res.error) ? res.error : 'تعذرت إتمام عملية الاستعادة.';
            renderModalContent(wrap);
            return;
          }

          P6.ui.closeModal();
          const safetyId = res.safetySnapshot ? res.safetySnapshot.id : 'AUTO_PRE_RESTORE';
          if (typeof onNotice === 'function') {
            onNotice('ok', `تمت الاستعادة الآمنة بنجاح (${modalState.scope === 'SELECTIVE' ? 'انتقائية' : 'كاملة'}). تم حفظ لقطة أمان مسبقة برقم ${safetyId}.`);
          }
          if (typeof onRestored === 'function') onRestored(res);
        });
      }
    }

    P6.ui.openModal({
      title: 'معالج الاستعادة الآمنة (3 خطوات)',
      bodyHtml: '<div></div>',
      footerHtml: '<div></div>',
      onMount(wrap) {
        renderModalContent(wrap);
      }
    });
  }

  // =========================================================================
  // 4. Screen Render (#47 backup-restore)
  // =========================================================================
  function render(container) {
    if (!container) return;
    P6.ui.injectBaseStyles();
    injectStyles();

    const state = {
      sourceFilter: 'ALL',
      searchQuery: '',
      labelDraft: `نسخة يدوية ${todayIso()}`,
      notice: null, // { tone, text }
      creating: false
    };

    function setNotice(tone, text) {
      state.notice = text ? { tone, text } : null;
      const host = container.querySelector('#m6eNoticeSlot');
      if (host) {
        host.innerHTML = state.notice
          ? `<div class="m6e-notice m6e-notice-${esc(state.notice.tone)}">
               <span>${esc(state.notice.text)}</span>
               <button type="button" class="m6a-btn m6a-btn-sm" id="m6eDismissNotice">✕</button>
             </div>`
          : '';
        const dBtn = host.querySelector('#m6eDismissNotice');
        if (dBtn) dBtn.addEventListener('click', () => setNotice(null, ''));
      }
    }

    function getFilteredSnapshots() {
      const snaps = P6.backup.listSnapshots();
      const q = normalizeArabic(state.searchQuery || '');
      return snaps.filter(s => {
        if (state.sourceFilter !== 'ALL' && s.source !== state.sourceFilter) return false;
        if (q) {
          const hay = normalizeArabic(`${s.id || ''} ${s.label || ''} ${s.source || ''} ${s.filename || ''} ${s.checksum || ''} ${s.status || ''}`);
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function renderTableRows() {
      const tbody = container.querySelector('#m6eTableBody');
      const countEl = container.querySelector('#m6eRowsCount');
      if (!tbody) return;
      const rows = getFilteredSnapshots();
      if (countEl) countEl.textContent = `${rows.length} نسخة`;

      if (!rows.length) {
        tbody.innerHTML = `<tr><td colspan="10">${P6.ui.emptyState('لا توجد نسخ احتياطية مطابقة لعوامل التصفية الحالية.')}</td></tr>`;
        return;
      }

      tbody.innerHTML = rows.map(s => {
        const src = sourceMeta(s.source);
        const st = statusMeta(s.status);
        return `
          <tr>
            <td class="m6a-ltr"><strong>${esc(s.id)}</strong></td>
            <td>
              <div style="font-weight:700;color:#0f172a;">${esc(s.label || '—')}</div>
              <div class="m6a-ltr" style="font-size:11px;color:#64748b;">${esc(s.filename || '')}</div>
            </td>
            <td>${P6.ui.badge(src.label, src.tone)}</td>
            <td class="m6a-ltr">${esc(s.tables_count || 0)}</td>
            <td class="m6a-ltr">${esc(s.records_count || 0)}</td>
            <td class="m6a-ltr">${esc(formatBytes(s.size_bytes))}</td>
            <td><span class="m6e-hash" title="${esc(s.checksum || '')}">${esc(truncateHash(s.checksum))}</span></td>
            <td>${P6.ui.badge(st.label, st.tone)}</td>
            <td class="m6a-ltr" style="white-space:nowrap;">${esc(formatDateTimeAr(s.created_at))}</td>
            <td>
              <button type="button" class="m6a-kebab-btn" data-m6e-kebab="${esc(s.id)}" aria-label="إجراءات">⋮</button>
            </td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('[data-m6e-kebab]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const snapId = btn.getAttribute('data-m6e-kebab');
          const snap = P6.backup.listSnapshots().find(x => x.id === snapId);
          if (!snap) return;

          const items = [
            {
              label: '⬇ تنزيل النسخة (JSON)',
              onClick() {
                const res = P6.backup.downloadSnapshot(snap.id);
                if (res && res.ok) setNotice('ok', `تم بدء تنزيل النسخة ${snap.id}.`);
                else setNotice('err', (res && res.error) || 'تعذر تنزيل النسخة.');
              }
            },
            {
              label: '✓ التحقق من البصمة (SHA-256)',
              onClick() {
                const v = P6.backup.verifySnapshot(snap.id);
                if (v && v.ok) {
                  setNotice('ok', `بصمة النسخة ${snap.id} سليمة وموثقة (${truncateHash(v.checksum)}).`);
                } else {
                  setNotice('warn', (v && v.error) || 'تعذر التحقق من بصمة النسخة.');
                }
              }
            }
          ];

          if (snap.payload_inline) {
            items.push({
              label: '↻ بدء الاستعادة الآمنة',
              onClick: async () => {
                const dry = await P6.backup.dryRunRestore({
                  db: snap.payload_inline,
                  checksum: snap.checksum
                });
                openSafeRestoreModal({
                  rawPayload: snap.id,
                  dryRun: dry,
                  sourceLabel: `النسخة المضمنة: ${snap.id}`,
                  onNotice: (t, msg) => setNotice(t, msg),
                  onRestored: () => draw()
                });
              }
            });
          }

          items.push({
            label: '🖨 طباعة شهادة النسخة A4',
            onClick() {
              const v = P6.backup.verifySnapshot(snap.id);
              P6.print.renderPrintSheet(
                'شهادة النسخة الاحتياطية',
                `توثيق اللقطة ${snap.id} ببصمة SHA-256`,
                buildCertificateHtml(snap, v)
              );
            }
          });

          P6.ui.openKebab(btn, items);
        });
      });
    }

    function draw() {
      const snaps = P6.backup.listSnapshots();
      const latest = snaps.length ? snaps[0] : null;
      const safetyCount = snaps.filter(s => s.source === 'AUTO_PRE_RESTORE').length;
      const dbStats = getCurrentDbStats();
      const latestVerify = latest ? P6.backup.verifySnapshot(latest.id) : null;
      const verifyLabel = latestVerify
        ? (latestVerify.ok ? 'موثقة ✓' : 'غير مفحوصة')
        : 'لا توجد نسخ';
      const verifyTone = latestVerify ? (latestVerify.ok ? 'ok' : 'warn') : 'muted';
      const canManage = hasPerm('settings');

      const kpiHtml = [
        P6.ui.kpiCard(
          'أحدث نسخة احتياطية',
          latest ? formatDateTimeAr(latest.created_at).slice(0, 10) : '—',
          latest ? latest.label : 'لم تُنشأ أي نسخة بعد',
          latest ? 'info' : 'muted'
        ),
        P6.ui.kpiCard(
          'حالة قاعدة البيانات الحالية',
          `${dbStats.tablesCount} جدول / ${dbStats.totalRecords} سجل`,
          `استهلاك localStorage: ${formatBytes(dbStats.lsBytes)}`,
          'ok'
        ),
        P6.ui.kpiCard(
          'لقطات الأمان قبل الاستعادة',
          String(safetyCount),
          'مصدر AUTO_PRE_RESTORE المحفوظة',
          safetyCount > 0 ? 'warn' : 'muted'
        ),
        P6.ui.kpiCard(
          'أحدث حالة تحقق SHA-256',
          verifyLabel,
          latest ? truncateHash(latest.checksum) : '—',
          verifyTone
        )
      ].join('');

      const sourceOpts = [
        { value: 'ALL', label: 'الكل (ALL)' },
        { value: 'MANUAL', label: 'يدوية (MANUAL)' },
        { value: 'AUTO_PRE_RESTORE', label: 'لقطة أمان مسبقة (AUTO_PRE_RESTORE)' }
      ];

      const noticeHtml = state.notice
        ? `<div class="m6e-notice m6e-notice-${esc(state.notice.tone)}">
             <span>${esc(state.notice.text)}</span>
             <button type="button" class="m6a-btn m6a-btn-sm" id="m6eDismissNotice">✕</button>
           </div>`
        : '';

      container.innerHTML = `
        <div class="m6a-wrap m6e-root">
          <div class="m6a-head">
            <div class="m6a-title-block">
              <h2 class="m6a-title">النسخ الاحتياطي والاستعادة الآمنة</h2>
              <div class="m6a-sub">شاشة #47 · إنشاء لقطات JSON موثقة ببصمة SHA-256 والاستعادة الذرية عبر 3 خطوات محمية بلقطة أمان تلقائية</div>
            </div>
            <div class="m6a-actions">
              <button type="button" class="m6a-btn" id="m6eRefreshBtn">↻ تحديث السجل</button>
            </div>
          </div>

          <div id="m6eNoticeSlot">${noticeHtml}</div>

          <div class="m6a-kpis">${kpiHtml}</div>

          <div class="m6e-dual-grid">
            <!-- Card A: Create Full Backup -->
            <div class="m6e-action-card m6e-action-card-a">
              <div class="m6e-card-kicker">الإجراء أ · إنشاء وحفظ</div>
              <h3 class="m6e-card-heading">💾 إنشاء نسخة احتياطية كاملة</h3>
              <p class="m6e-card-desc">
                يُصدّر كامل جداول النظام الحالية إلى ملف <span class="m6a-ltr">JSON</span> مع حساب بصمة تحقق رقمية
                <span class="m6a-ltr">SHA-256</span> وتسجيلها تلقائياً في سجل النسخ الاحتياطية.
              </p>
              <div class="m6a-field">
                <label for="m6eBackupLabel">تسمية النسخة الاحتياطية</label>
                <div class="m6e-inline-row">
                  <input
                    id="m6eBackupLabel"
                    type="text"
                    class="m6a-input"
                    value="${esc(state.labelDraft)}"
                    placeholder="مثال: نسخة إغلاق شهر ديسمبر 2026"
                    ${canManage ? '' : 'disabled'}
                  >
                  <button type="button" class="m6a-btn m6a-btn-primary" id="m6eCreateBtn" ${!canManage || state.creating ? 'disabled' : ''}>
                    ${state.creating ? 'جاري الإنشاء...' : 'إنشاء وتنزيل نسخة JSON مع SHA-256'}
                  </button>
                </div>
              </div>
              ${canManage ? '' : `<div class="m6a-sub" style="color:#92400e;">صلاحية إنشاء النسخ الاحتياطية متاحة لمالك المنشأة فقط.</div>`}
            </div>

            <!-- Card B: Safe Restore from JSON -->
            <div class="m6e-action-card m6e-action-card-b">
              <div class="m6e-card-kicker">الإجراء ب · تحقق واستعادة</div>
              <h3 class="m6e-card-heading">🛡 استعادة آمنة من ملف JSON</h3>
              <p class="m6e-card-desc">
                ارفع ملف نسخة احتياطية بصيغة <span class="m6a-ltr">.json</span> ليتم فحصه مبدئياً
                (<span class="m6a-ltr">Dry-Run</span>) وفتح معالج الاستعادة الآمنة ذي الـ 3 خطوات تلقائياً.
              </p>
              <div class="m6e-upload-zone" id="m6eDropZone">
                <input id="m6eFileInput" type="file" accept=".json" ${canManage ? '' : 'disabled'}>
                <div class="m6e-upload-icon">📂</div>
                <div class="m6e-upload-title">اضغط لاختيار ملف JSON أو اسحبه وأفلته هنا</div>
                <div class="m6e-upload-hint">يبدأ التحقق من البصمة SHA-256 والمقارنة الجدولية فوراً دون تعديل البيانات</div>
              </div>
            </div>
          </div>

          <!-- Snapshots Registry Table -->
          <div class="m6a-card">
            <div class="m6a-card-head">
              <div class="m6e-inline-row">
                <h3 class="m6a-card-title">سجل النسخ الاحتياطية ولقطات الأمان</h3>
                <span class="m6a-badge m6a-badge-info" id="m6eRowsCount">${snaps.length} نسخة</span>
              </div>
              <div class="m6a-toolbar">
                ${P6.ui.dropdownHtml('sourceFilter', sourceOpts, state.sourceFilter, 'تصفية بالمصدر')}
                <input
                  id="m6eSearchInput"
                  type="search"
                  class="m6a-input"
                  value="${esc(state.searchQuery)}"
                  placeholder="بحث بالمعرّف أو التسمية أو البصمة..."
                >
              </div>
            </div>

            <div class="m6a-table-wrap">
              <table class="m6a-table">
                <thead>
                  <tr>
                    <th>المعرّف (id)</th>
                    <th>التسمية</th>
                    <th>المصدر</th>
                    <th>الجداول</th>
                    <th>السجلات</th>
                    <th>الحجم</th>
                    <th>بصمة SHA-256</th>
                    <th>الحالة</th>
                    <th>تاريخ الإنشاء</th>
                    <th style="width:46px;">إجراء</th>
                  </tr>
                </thead>
                <tbody id="m6eTableBody"></tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      // Wire events
      const dBtn = container.querySelector('#m6eDismissNotice');
      if (dBtn) dBtn.addEventListener('click', () => setNotice(null, ''));

      const refreshBtn = container.querySelector('#m6eRefreshBtn');
      if (refreshBtn) refreshBtn.addEventListener('click', () => draw());

      const labelInput = container.querySelector('#m6eBackupLabel');
      if (labelInput) {
        labelInput.addEventListener('input', () => { state.labelDraft = labelInput.value; });
      }

      const createBtn = container.querySelector('#m6eCreateBtn');
      if (createBtn) {
        createBtn.addEventListener('click', async () => {
          const lbl = (state.labelDraft || '').trim() || `نسخة احتياطية ${todayIso()}`;
          state.creating = true;
          createBtn.disabled = true;
          createBtn.textContent = 'جاري الإنشاء...';

          const res = await P6.backup.createSnapshot(lbl);
          state.creating = false;

          if (!res || !res.ok) {
            setNotice('err', (res && res.error) || 'فشل إنشاء النسخة الاحتياطية.');
            draw();
            return;
          }

          const snap = res.snapshot;
          const fname = (snap && snap.filename) || `mrasim-backup-${todayIso()}.json`;
          downloadJson(fname, res.payload || snap);
          setNotice('ok', `تم إنشاء وتنزيل النسخة ${snap.id} بنجاح ببصمة ${truncateHash(snap.checksum)}.`);
          draw();
        });
      }

      async function handleFileSelection(file) {
        if (!file) return;
        try {
          const text = await file.text();
          const dry = await P6.backup.dryRunRestore(text);
          openSafeRestoreModal({
            rawPayload: text,
            dryRun: dry,
            sourceLabel: file.name || 'ملف JSON مرفوع',
            onNotice: (t, msg) => setNotice(t, msg),
            onRestored: () => draw()
          });
        } catch (err) {
          setNotice('err', `تعذر قراءة الملف: ${(err && err.message) || 'خطأ غير معروف'}`);
        }
      }

      const fileInput = container.querySelector('#m6eFileInput');
      if (fileInput) {
        fileInput.addEventListener('change', async () => {
          const f = fileInput.files && fileInput.files[0];
          fileInput.value = '';
          if (f) await handleFileSelection(f);
        });
      }

      const dropZone = container.querySelector('#m6eDropZone');
      if (dropZone && canManage) {
        ['dragenter', 'dragover'].forEach(evt => {
          dropZone.addEventListener(evt, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.add('m6e-drag');
          });
        });
        ['dragleave', 'drop'].forEach(evt => {
          dropZone.addEventListener(evt, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove('m6e-drag');
          });
        });
        dropZone.addEventListener('drop', async (e) => {
          const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
          if (f) await handleFileSelection(f);
        });
      }

      P6.ui.bindDropdowns(container, (name, val) => {
        if (name === 'sourceFilter') {
          state.sourceFilter = val || 'ALL';
          renderTableRows();
        }
      });

      const searchInput = container.querySelector('#m6eSearchInput');
      if (searchInput) {
        searchInput.addEventListener('input', () => {
          state.searchQuery = searchInput.value;
          renderTableRows();
        });
      }

      renderTableRows();
    }

    draw();
  }

  API.registerScreen(PAGE_ID, render);
})(window);
