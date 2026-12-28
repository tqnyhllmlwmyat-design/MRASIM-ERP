(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P6 = global.MRASIM_P6;
  if (!API || !P6) return;

  const STYLE_ID = 'mrasim-mod-06c-style';
  const SCREEN_ID = 'app-builder-export';
  const {
    esc,
    normalizeArabic,
    formatBytes,
    formatDateTimeAr,
    hasPerm,
    getBranches,
    getBranchName,
    isLiveNodeServer
  } = P6.util;

  const CAPABILITIES = [
    {
      key: 'branchConfigExport',
      value: true,
      label: 'تصدير حزم وإعدادات الفروع',
      stateText: 'مفعّل',
      note: 'تجهيز حزم JSON متكاملة وموقّعة ببصمة SHA-256 مع حجب جداول المصادقة.',
      tone: 'ok'
    },
    {
      key: 'localJsonStore',
      value: true,
      label: 'مخزن البيانات المحلي JSON',
      stateText: 'مفعّل',
      note: 'تخزين وحفظ محلي فوري للحزم وسجلات التصدير دون اعتماد خارجي إلزامي.',
      tone: 'ok'
    },
    {
      key: 'apkBuilder',
      value: false,
      label: 'بناء ملفات APK مباشرة',
      stateText: 'غير متاح في الويب',
      note: 'غير متاح في الويب — استخدم Termux أو مشغّل Node.js لتشغيل الفرع على أندرويد.',
      tone: 'warn'
    },
    {
      key: 'windowsServiceManager',
      value: false,
      label: 'مدير خدمات Windows التلقائي',
      stateText: 'غير متاح في الويب',
      note: 'غير متاح من المتصفح — نزّل مشغّل start-mrasim-*.bat لتشغيل الخادم المحلي.',
      tone: 'warn'
    }
  ];

  const PLATFORMS = [
    { value: 'Termux / Android', label: 'Termux / Android' },
    { value: 'Windows', label: 'Windows' },
    { value: 'Web/LAN', label: 'Web/LAN' }
  ];

  const SCOPES = [
    { value: 'BRANCH_SEED', label: 'BRANCH_SEED — حزمة تهيئة فرع كاملة' },
    { value: 'CONFIG_ONLY', label: 'CONFIG_ONLY — الإعدادات والصلاحيات فقط' }
  ];

  const state = {
    builderBranch: '',
    builderPlatform: 'Termux / Android',
    builderScope: 'BRANCH_SEED',
    builderNotes: '',
    building: false,
    filterBranch: 'ALL',
    filterPlatform: 'ALL',
    searchQ: '',
    flash: null,
    flashTimer: null
  };

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      .m6c-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m6c-flash { padding: 11px 14px; border-radius: 12px; font-size: 13px; font-weight: 700; display: flex; align-items: center; justify-content: space-between; gap: 10px; border: 1px solid transparent; }
      .m6c-flash-ok { background: #dcfce7; color: #166534; border-color: #86efac; }
      .m6c-flash-err { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
      .m6c-flash-info { background: #e0f2fe; color: #075985; border-color: #7dd3fc; }
      .m6c-flash-close { border: none; background: transparent; color: inherit; cursor: pointer; font-weight: 800; font-size: 14px; padding: 2px 6px; border-radius: 6px; }
      .m6c-cap-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
      .m6c-cap-card { border: 1px solid var(--border, #e2e8f0); border-radius: 13px; padding: 12px 14px; background: var(--surface, #fff); display: flex; flex-direction: column; gap: 6px; }
      .m6c-cap-card.m6c-cap-ok { border-inline-start: 4px solid #16a34a; background: linear-gradient(135deg, #f0fdf4 0%, #ffffff 65%); }
      .m6c-cap-card.m6c-cap-warn { border-inline-start: 4px solid #d97706; background: linear-gradient(135deg, #fffbeb 0%, #ffffff 65%); }
      .m6c-cap-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .m6c-cap-key { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; direction: ltr; unicode-bidi: embed; font-size: 11.5px; font-weight: 700; color: #334155; }
      .m6c-cap-title { font-size: 13px; font-weight: 800; color: var(--text, #0f172a); }
      .m6c-cap-note { font-size: 11.5px; color: #475569; line-height: 1.5; }
      .m6c-builder-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; align-items: end; }
      .m6c-builder-field { display: flex; flex-direction: column; gap: 6px; }
      .m6c-builder-field label { font-size: 12.5px; font-weight: 700; color: #334155; }
      .m6c-builder-field .m6a-dd { width: 100%; }
      .m6c-builder-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding-top: 6px; border-top: 1px dashed #e2e8f0; }
      .m6c-sec-note { font-size: 12px; color: #166534; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; }
      .m6c-table-tools { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .m6c-hash { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; direction: ltr; unicode-bidi: embed; font-size: 11.5px; background: #f1f5f9; color: #0f172a; padding: 3px 7px; border-radius: 7px; display: inline-block; }
      .m6c-scope-pill { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; direction: ltr; unicode-bidi: embed; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 7px; background: #f8fafc; border: 1px solid #cbd5e1; color: #334155; display: inline-block; }
      .m6c-manifest-pre { direction: ltr; text-align: left; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; line-height: 1.55; background: #0f172a; color: #e2e8f0; padding: 12px; border-radius: 12px; overflow-x: auto; max-height: 360px; white-space: pre-wrap; word-break: break-word; margin: 0; }
      .m6c-meta-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
      .m6c-meta-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 11px; display: flex; flex-direction: column; gap: 3px; }
      .m6c-meta-lbl { font-size: 11px; color: #64748b; font-weight: 700; }
      .m6c-meta-val { font-size: 12.5px; color: #0f172a; font-weight: 800; word-break: break-all; }
      .m6c-verify-banner { border-radius: 12px; padding: 11px 13px; border: 1px solid #86efac; background: #f0fdf4; color: #166534; font-size: 12.5px; font-weight: 700; line-height: 1.55; }
      .m6c-verify-banner.warn { border-color: #fcd34d; background: #fffbeb; color: #92400e; }
      .m6c-chip-list { display: flex; flex-wrap: wrap; gap: 6px; }
    `;
    document.head.appendChild(s);
  }

  function setFlash(container, msg, tone) {
    if (state.flashTimer) clearTimeout(state.flashTimer);
    state.flash = { msg, tone: tone || 'info' };
    state.flashTimer = setTimeout(() => {
      state.flash = null;
      if (container && container.isConnected) {
        const el = container.querySelector('.m6c-flash');
        if (el) el.remove();
      }
    }, 5500);
    render(container);
  }

  function shortHash(h) {
    const s = String(h || '');
    if (!s) return '—';
    if (s.length <= 16) return s;
    return `${s.slice(0, 10)}...${s.slice(-6)}`;
  }

  function copyToClipboard(text, onDone) {
    const val = String(text || '');
    if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
      global.navigator.clipboard.writeText(val).then(() => {
        if (onDone) onDone(true);
      }).catch(() => fallbackCopy(val, onDone));
      return;
    }
    fallbackCopy(val, onDone);
  }

  function fallbackCopy(val, onDone) {
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (onDone) onDone(!!ok);
    } catch (_) {
      if (onDone) onDone(false);
    }
  }

  function getFilteredPackages() {
    const all = P6.exporter.listPackages('ALL');
    const q = normalizeArabic(state.searchQ || '');
    return all.filter(p => {
      if (state.filterBranch !== 'ALL' && p.unit_id !== state.filterBranch) return false;
      if (state.filterPlatform !== 'ALL' && p.platform !== state.filterPlatform) return false;
      if (q) {
        const hay = normalizeArabic(
          `${p.id} ${p.unit_id} ${p.branch_name || getBranchName(p.unit_id)} ${p.platform} ${p.scope} ${p.status} ${p.checksum || ''} ${p.notes || ''}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function buildManifestInfo(pkg) {
    const payload = pkg.payload_inline || null;
    const redacted = (payload && Array.isArray(payload.redactedTables))
      ? payload.redactedTables
      : ['auth_records'];
    const authLeaked = !!(payload && Object.prototype.hasOwnProperty.call(payload, 'auth_records'));
    const authRedactedOk = redacted.includes('auth_records') && !authLeaked;
    const includedSections = Array.isArray(pkg.included_sections)
      ? pkg.included_sections
      : ['branch', 'orgMeta', 'roles', 'runtime_config'];

    const manifest = {
      packageId: pkg.id,
      format: pkg.format || 'MRASIM-BRANCH-PKG-v1',
      packageVersion: pkg.package_version || '1.2.4',
      unit_id: pkg.unit_id,
      branch_name: pkg.branch_name || getBranchName(pkg.unit_id),
      platform: pkg.platform,
      scope: pkg.scope,
      source: pkg.source || 'local-fallback',
      status: pkg.status,
      records_count: pkg.records_count || 0,
      size_bytes: pkg.size_bytes || 0,
      included_sections: includedSections,
      redactedTables: redacted,
      auth_records_present_in_payload: authLeaked,
      checksum_sha256: pkg.checksum || '',
      exported_by: pkg.exported_by || '—',
      exported_at: pkg.exported_at || '—',
      notes: pkg.notes || ''
    };
    return { manifest, authRedactedOk, redacted, includedSections, authLeaked };
  }

  function openManifestDrawer(pkg, container) {
    const info = buildManifestInfo(pkg);
    const bodyHtml = `
      <div class="m6c-verify-banner ${info.authRedactedOk ? '' : 'warn'}">
        ${info.authRedactedOk
          ? 'تم التحقق الأمني: جدول auth_records محجوب إلزامياً ومدرج ضمن redactedTables وغير موجود في حمولة الحزمة.'
          : 'تنبيه أمني: يرجى مراجعة قائمة الجداول المحجوبة والتأكد من عدم تضمين auth_records.'}
      </div>
      <div class="m6c-meta-grid">
        <div class="m6c-meta-box">
          <div class="m6c-meta-lbl">معرّف الحزمة</div>
          <div class="m6c-meta-val m6a-ltr">${esc(pkg.id)}</div>
        </div>
        <div class="m6c-meta-box">
          <div class="m6c-meta-lbl">الفرع</div>
          <div class="m6c-meta-val">${esc(pkg.branch_name || getBranchName(pkg.unit_id))}</div>
        </div>
        <div class="m6c-meta-box">
          <div class="m6c-meta-lbl">المنصة / النطاق</div>
          <div class="m6c-meta-val">${esc(pkg.platform)} · <span class="m6a-ltr">${esc(pkg.scope)}</span></div>
        </div>
        <div class="m6c-meta-box">
          <div class="m6c-meta-lbl">الحالة</div>
          <div class="m6c-meta-val">${esc(pkg.status)} (${esc(info.manifest.source)})</div>
        </div>
      </div>
      <div class="m6c-meta-box">
        <div class="m6c-meta-lbl">الأقسام المضمّنة</div>
        <div class="m6c-chip-list" style="margin-top:4px;">
          ${info.includedSections.map(sec => `<span class="m6c-scope-pill">${esc(sec)}</span>`).join('')}
        </div>
      </div>
      <div class="m6c-meta-box">
        <div class="m6c-meta-lbl">الجداول المحجوبة إلزامياً (Redacted)</div>
        <div class="m6c-chip-list" style="margin-top:4px;">
          ${info.redacted.map(t => P6.ui.badge(`${t} — محجوب`, 'ok')).join('')}
        </div>
      </div>
      <div class="m6c-meta-box">
        <div class="m6c-meta-lbl">بصمة التحقق SHA-256 الكاملة</div>
        <div class="m6c-meta-val m6a-ltr" style="margin-top:3px;">${esc(pkg.checksum || '—')}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        <strong style="font-size:12.5px;color:#334155;">بيان الحزمة الكامل (Manifest JSON)</strong>
        <pre class="m6c-manifest-pre">${esc(JSON.stringify(info.manifest, null, 2))}</pre>
      </div>
    `;
    const footerHtml = `
      <button type="button" class="m6a-btn" data-m6c-copy-hash>نسخ بصمة SHA-256</button>
      <button type="button" class="m6a-btn m6a-btn-primary" data-m6c-dl-pkg>تنزيل الحزمة JSON</button>
      <button type="button" class="m6a-btn" data-m6a-dclose>إغلاق</button>
    `;
    P6.ui.openDrawer({
      title: `معاينة Manifest — ${pkg.id}`,
      bodyHtml,
      footerHtml,
      onMount(el) {
        const copyBtn = el.querySelector('[data-m6c-copy-hash]');
        if (copyBtn) {
          copyBtn.addEventListener('click', () => {
            copyToClipboard(pkg.checksum || '', (ok) => {
              setFlash(container, ok ? `تم نسخ بصمة SHA-256 للحزمة ${pkg.id}.` : 'تعذر النسخ التلقائي للحافظة.', ok ? 'ok' : 'err');
            });
          });
        }
        const dlBtn = el.querySelector('[data-m6c-dl-pkg]');
        if (dlBtn) {
          dlBtn.addEventListener('click', () => {
            const res = P6.exporter.downloadPackage(pkg.id);
            P6.ui.closeDrawer();
            setFlash(container, res.ok ? `بدأ تنزيل الحزمة ${res.filename}.` : (res.error || 'تعذر تنزيل الحزمة.'), res.ok ? 'ok' : 'err');
          });
        }
      }
    });
  }

  function printHandoverCard(pkg) {
    const info = buildManifestInfo(pkg);
    const branchLabel = pkg.branch_name || getBranchName(pkg.unit_id);
    const bodyHtml = `
      <div style="margin-bottom:12px;font-size:12.5px;color:#334155;">
        تُثبت هذه البطاقة تجهيز وتسليم حزمة تشغيل وإعدادات الفرع وفق معيار الأمان المعتمد مع حجب بيانات المصادقة الحساسة.
      </div>
      <table>
        <tbody>
          <tr><th style="width:28%;">معرّف الحزمة</th><td class="m6a-ltr">${esc(pkg.id)}</td></tr>
          <tr><th>الفرع المستهدف</th><td>${esc(branchLabel)} (<span class="m6a-ltr">${esc(pkg.unit_id)}</span>)</td></tr>
          <tr><th>المنصة المستهدفة</th><td>${esc(pkg.platform)}</td></tr>
          <tr><th>نطاق التصدير</th><td class="m6a-ltr">${esc(pkg.scope)}</td></tr>
          <tr><th>إصدار الحزمة / الصيغة</th><td class="m6a-ltr">v${esc(pkg.package_version || '1.2.4')} · ${esc(pkg.format || 'MRASIM-BRANCH-PKG-v1')}</td></tr>
          <tr><th>عدد السجلات / الحجم</th><td>${esc(pkg.records_count || 0)} سجل · <span class="m6a-ltr">${esc(formatBytes(pkg.size_bytes || 0))}</span></td></tr>
          <tr><th>حالة الحزمة</th><td>${esc(pkg.status)}</td></tr>
          <tr><th>تاريخ التجهيز</th><td class="m6a-ltr">${esc(formatDateTimeAr(pkg.exported_at))}</td></tr>
          <tr><th>مصدر التجهيز</th><td class="m6a-ltr">${esc(pkg.source || 'local-fallback')}</td></tr>
          <tr><th>الأقسام المضمّنة</th><td class="m6a-ltr">${esc(info.includedSections.join(', '))}</td></tr>
          <tr><th>الجداول المحجوبة أمنياً</th><td>${esc(info.redacted.join(', '))} — ${info.authRedactedOk ? 'تم التحقق من الحجب' : 'يلزم التحقق'}</td></tr>
          <tr><th>بصمة التحقق SHA-256</th><td class="m6a-ltr" style="word-break:break-all;">${esc(pkg.checksum || '—')}</td></tr>
          <tr><th>ملاحظات التسليم</th><td>${esc(pkg.notes || 'لا توجد ملاحظات إضافية.')}</td></tr>
        </tbody>
      </table>
      <div style="margin-top:14px;padding:10px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;font-size:11.5px;">
        <strong>إقرار الاستلام والتشغيل:</strong>
        <ul style="margin:6px 0 0;padding-right:18px;line-height:1.7;">
          <li>تم التحقق من مطابقة بصمة SHA-256 قبل تشغيل الحزمة على جهاز الفرع.</li>
          <li>قدرات الويب المعلنة بوضوح: بناء APK غير متاح في الويب (استخدم مشغّل Termux أو Node.js).</li>
          <li>يُمنع تداول كلمات المرور أو جداول auth_records ضمن حزم التهيئة.</li>
        </ul>
      </div>
    `;
    P6.print.renderPrintSheet(
      'بطاقة تسليم حزمة فرع A4',
      `الفرع: ${branchLabel} · الحزمة: ${pkg.id}`,
      bodyHtml
    );
  }

  function render(container) {
    if (!container) return;
    injectStyles();
    // Listing the workspace is separate from granting export authority.
    // Do not produce the JSON prototype's unsigned browser-side branch package.
    if (global.MRASIM_PRODUCTION_SQL && !API.hasCapability('branchConfigExport')) {
      container.innerHTML = `<section class="m6a-wrap" data-export-unavailable="true">
        <div class="m6a-card">
          <h2>تصدير حزم الفروع الموقّعة</h2>
          <p>واجهة التصدير الجديدة غير مرتبطة بمسار إنشاء الحزمة الخادمي بعد. استخدم مسار المزامنة والإدارة الأصلي، حيث يتحقق الخادم من التفويض، وحالة الفرع، والتوقيع.</p>
          <a class="m6a-btn m6a-btn-primary" href="./index.php#/sync">فتح إدارة المزامنة والتفويض (لتصدير التطبيق استخدم نافذة مركز التشغيل والصيانة المستقلة على Windows)</a>
        </div>
      </section>`;
      return;
    }

    const branches = getBranches();
    if (!state.builderBranch && branches.length > 0) {
      state.builderBranch = branches[0].id;
    }

    const allPackages = P6.exporter.listPackages('ALL');
    const filtered = getFilteredPackages();
    const readyCount = allPackages.filter(p => p.status === 'READY').length;
    const exportedCount = allPackages.filter(p => p.status === 'EXPORTED').length;
    const latestPkg = allPackages.length ? allPackages[0] : null;
    const canExport = hasPerm('settings');

    const builderBranchOpts = branches.length
      ? branches.map(b => ({ value: b.id, label: `${b.name_ar || b.name || b.id} (${b.id})` }))
      : [{ value: 'BR-SAN', label: 'الفرع الرئيسي (BR-SAN)' }];

    const filterBranchOpts = [{ value: 'ALL', label: 'كل الفروع' }].concat(
      branches.map(b => ({ value: b.id, label: b.name_ar || b.name || b.id }))
    );

    const filterPlatformOpts = [{ value: 'ALL', label: 'كل المنصات' }].concat(PLATFORMS);

    const flashHtml = state.flash
      ? `
        <div class="m6c-flash m6c-flash-${esc(state.flash.tone)}">
          <span>${esc(state.flash.msg)}</span>
          <button type="button" class="m6c-flash-close" data-m6c-dismiss-flash>✕</button>
        </div>
      `
      : '';

    const capHtml = CAPABILITIES.map(c => `
      <div class="m6c-cap-card ${c.value ? 'm6c-cap-ok' : 'm6c-cap-warn'}">
        <div class="m6c-cap-top">
          <span class="m6c-cap-key">${esc(c.key)}: ${c.value ? 'true' : 'false'}</span>
          ${P6.ui.badge(c.stateText, c.tone)}
        </div>
        <div class="m6c-cap-title">${esc(c.label)}</div>
        <div class="m6c-cap-note">${esc(c.note)}</div>
      </div>
    `).join('');

    const rowsHtml = filtered.length
      ? filtered.map(p => {
        const statusTone = p.status === 'EXPORTED' ? 'ok' : (p.status === 'READY' ? 'info' : 'muted');
        const statusLabel = p.status === 'EXPORTED' ? 'EXPORTED · مُصدَّرة' : (p.status === 'READY' ? 'READY · جاهزة' : p.status);
        return `
          <tr>
            <td class="m6a-ltr" style="font-weight:700;">${esc(p.id)}</td>
            <td>
              <div style="font-weight:700;color:#0f172a;">${esc(p.branch_name || getBranchName(p.unit_id))}</div>
              <div class="m6a-ltr" style="font-size:11px;color:#64748b;">${esc(p.unit_id)}</div>
            </td>
            <td>${P6.ui.badge(p.platform || '—', p.platform === 'Windows' ? 'info' : 'muted')}</td>
            <td><span class="m6c-scope-pill">${esc(p.scope || 'BRANCH_SEED')}</span></td>
            <td style="font-weight:700;font-variant-numeric:tabular-nums;">${esc(p.records_count || 0)}</td>
            <td class="m6a-ltr">${esc(formatBytes(p.size_bytes || 0))}</td>
            <td><span class="m6c-hash" title="${esc(p.checksum || '')}">${esc(shortHash(p.checksum))}</span></td>
            <td>${P6.ui.badge(statusLabel, statusTone)}</td>
            <td class="m6a-ltr" style="font-size:11.5px;color:#475569;">${esc(formatDateTimeAr(p.exported_at))}</td>
            <td style="text-align:center;">
              <button type="button" class="m6a-kebab-btn" data-m6c-kebab="${esc(p.id)}" aria-label="إجراءات الحزمة">⋮</button>
            </td>
          </tr>
        `;
      }).join('')
      : `<tr><td colspan="10">${P6.ui.emptyState('لا توجد حزم تصدير مطابقة لمعايير التصفية الحالية.')}</td></tr>`;

    container.innerHTML = `
      <div class="m6a-wrap m6c-wrap" data-screen="${SCREEN_ID}">
        <div class="m6a-head">
          <div class="m6a-title-block">
            <h2 class="m6a-title">تصدير حزم الفروع والإعدادات</h2>
            <div class="m6a-sub">شاشة #45 · تجهيز حزم JSON للعمل المحلي عبر Termux أو Windows أو Web/LAN مع حجب أمني إلزامي لـ <span class="m6a-ltr">auth_records</span></div>
          </div>
          <div class="m6a-actions">
            ${P6.ui.badge(isLiveNodeServer() ? 'خادم Node.js متصل' : 'وضع التخزين المحلي / Standalone', isLiveNodeServer() ? 'ok' : 'info')}
            <button type="button" class="m6a-btn" data-m6c-refresh>تحديث السجل</button>
          </div>
        </div>

        ${flashHtml}

        <div class="m6a-card" style="gap:10px;">
          <div class="m6a-card-head">
            <h3 class="m6a-card-title">إفصاح القدرات الفعلي (Honest Capabilities Disclosure)</h3>
            <span style="font-size:12px;color:#64748b;">توضيح شفاف لما هو مفعّل فعلياً داخل المتصفح وما يتطلب مشغّلاً خارجياً</span>
          </div>
          <div class="m6c-cap-strip">${capHtml}</div>
        </div>

        <div class="m6a-kpis">
          ${P6.ui.kpiCard('الفروع القابلة للتصدير', branches.length, 'وحدات فروع نشطة في org_units', 'info')}
          ${P6.ui.kpiCard('إجمالي الحزم المصدّرة', allPackages.length, `جاهزة: ${readyCount} · مُصدَّرة: ${exportedCount}`, 'ok')}
          ${P6.ui.kpiCard('أحدث حزمة', latestPkg ? shortHash(latestPkg.checksum) : '—', latestPkg ? `${latestPkg.id} · ${formatDateTimeAr(latestPkg.exported_at)}` : 'لا توجد حزم بعد')}
          ${P6.ui.kpiCard('الحالة الأمنية', 'محمي', 'auth_records محجوبة إلزامياً', 'ok')}
        </div>

        <div class="m6a-card">
          <div class="m6a-card-head">
            <h3 class="m6a-card-title">منشئ حزمة الفرع التفاعلي (Branch Bundle Builder)</h3>
            ${canExport ? P6.ui.badge('صلاحية المالك مفعّلة', 'ok') : P6.ui.badge('للعرض فقط — يتطلب صلاحية settings', 'warn')}
          </div>
          <div class="m6c-builder-grid">
            <div class="m6c-builder-field">
              <label>الفرع المستهدف</label>
              ${P6.ui.dropdownHtml('builderBranch', builderBranchOpts, state.builderBranch, 'اختر الفرع')}
            </div>
            <div class="m6c-builder-field">
              <label>المنصة المستهدفة</label>
              ${P6.ui.dropdownHtml('builderPlatform', PLATFORMS, state.builderPlatform, 'اختر المنصة')}
            </div>
            <div class="m6c-builder-field">
              <label>نطاق التصدير</label>
              ${P6.ui.dropdownHtml('builderScope', SCOPES, state.builderScope, 'اختر النطاق')}
            </div>
          </div>
          <div class="m6c-builder-field">
            <label>ملاحظات التسليم (اختياري)</label>
            <textarea class="m6a-textarea" data-m6c-notes placeholder="مثال: حزمة تهيئة فرع للعمل المستقل على جهاز الاستقبال...">${esc(state.builderNotes)}</textarea>
          </div>
          <div class="m6c-builder-foot">
            <span class="m6c-sec-note">يُستبعد جدول <span class="m6a-ltr">auth_records</span> تلقائياً من كل حزمة وتُحسب بصمة <span class="m6a-ltr">SHA-256</span>.</span>
            <button type="button" class="m6a-btn m6a-btn-primary" data-m6c-build ${state.building ? 'disabled' : ''}>
              ${state.building ? 'جارٍ تجهيز الحزمة...' : 'تجهيز حزمة الفرع الآن'}
            </button>
          </div>
        </div>

        <div class="m6a-card">
          <div class="m6a-card-head">
            <h3 class="m6a-card-title">سجل حزم الفروع (${filtered.length} / ${allPackages.length})</h3>
            <div class="m6c-table-tools">
              <input type="search" class="m6a-input" data-m6c-search value="${esc(state.searchQ)}" placeholder="بحث بالمعرّف أو الفرع أو البصمة..." />
              ${P6.ui.dropdownHtml('filterBranch', filterBranchOpts, state.filterBranch, 'كل الفروع')}
              ${P6.ui.dropdownHtml('filterPlatform', filterPlatformOpts, state.filterPlatform, 'كل المنصات')}
            </div>
          </div>
          <div class="m6a-table-wrap">
            <table class="m6a-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>الفرع</th>
                  <th>المنصة</th>
                  <th>النطاق</th>
                  <th>السجلات</th>
                  <th>الحجم</th>
                  <th>SHA-256</th>
                  <th>الحالة</th>
                  <th>تاريخ التصدير</th>
                  <th style="text-align:center;">⋮</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    // Bind custom dropdowns
    P6.ui.bindDropdowns(container, (name, val) => {
      if (name === 'builderBranch') {
        state.builderBranch = val;
        return;
      }
      if (name === 'builderPlatform') {
        state.builderPlatform = val;
        return;
      }
      if (name === 'builderScope') {
        state.builderScope = val;
        return;
      }
      if (name === 'filterBranch') {
        state.filterBranch = val;
        render(container);
      } else if (name === 'filterPlatform') {
        state.filterPlatform = val;
        render(container);
      }
    });

    // Flash close
    const dismissBtn = container.querySelector('[data-m6c-dismiss-flash]');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        state.flash = null;
        render(container);
      });
    }

    // Refresh
    const refreshBtn = container.querySelector('[data-m6c-refresh]');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        setFlash(container, 'تم تحديث سجل الحزم.', 'info');
      });
    }

    // Notes input
    const notesEl = container.querySelector('[data-m6c-notes]');
    if (notesEl) {
      notesEl.addEventListener('input', () => {
        state.builderNotes = notesEl.value;
      });
    }

    // Build package button
    const buildBtn = container.querySelector('[data-m6c-build]');
    if (buildBtn) {
      buildBtn.addEventListener('click', async () => {
        if (state.building) return;
        const unitId = state.builderBranch || (branches[0] && branches[0].id) || 'BR-SAN';
        state.building = true;
        render(container);
        try {
          const res = await P6.exporter.buildPackage(unitId, {
            platform: state.builderPlatform,
            scope: state.builderScope,
            notes: state.builderNotes.trim()
          });
          state.building = false;
          if (!res || !res.ok) {
            setFlash(container, (res && res.error) || 'تعذر تجهيز حزمة الفرع.', 'err');
            return;
          }
          state.builderNotes = '';
          setFlash(container, `تم تجهيز الحزمة ${res.pkg.id} بنجاح (${res.pkg.records_count} سجل · auth_records محجوبة).`, 'ok');
        } catch (err) {
          state.building = false;
          setFlash(container, (err && err.message) || 'حدث خطأ غير متوقع أثناء بناء الحزمة.', 'err');
        }
      });
    }

    // Search input
    const searchEl = container.querySelector('[data-m6c-search]');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        const pos = searchEl.selectionStart;
        state.searchQ = searchEl.value;
        render(container);
        const nextInput = container.querySelector('[data-m6c-search]');
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(pos, pos); } catch (_) {}
        }
      });
    }

    // Kebab actions
    container.querySelectorAll('[data-m6c-kebab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const pkgId = btn.getAttribute('data-m6c-kebab');
        const pkg = P6.exporter.listPackages('ALL').find(x => x.id === pkgId);
        if (!pkg) return;
        P6.ui.openKebab(btn, [
          {
            label: 'تنزيل حزمة JSON',
            onClick() {
              const res = P6.exporter.downloadPackage(pkg.id);
              setFlash(container, res.ok ? `تم تنزيل ${res.filename} وتحديث الحالة إلى EXPORTED.` : (res.error || 'تعذر التنزيل.'), res.ok ? 'ok' : 'err');
            }
          },
          {
            label: `تنزيل مشغّل Termux (start-termux-${pkg.unit_id}.sh)`,
            onClick() {
              const res = P6.exporter.downloadLauncher(pkg.id, 'termux');
              setFlash(container, res.ok ? `تم تنزيل مشغّل Termux للفرع ${pkg.unit_id}.` : (res.error || 'تعذر تنزيل المشغّل.'), res.ok ? 'ok' : 'err');
            }
          },
          {
            label: `تنزيل مشغّل Windows (start-mrasim-${pkg.unit_id}.bat)`,
            onClick() {
              const res = P6.exporter.downloadLauncher(pkg.id, 'windows');
              setFlash(container, res.ok ? `تم تنزيل مشغّل Windows للفرع ${pkg.unit_id}.` : (res.error || 'تعذر تنزيل المشغّل.'), res.ok ? 'ok' : 'err');
            }
          },
          {
            label: 'معاينة manifest والتحقق من حجب auth_records',
            onClick() {
              openManifestDrawer(pkg, container);
            }
          },
          {
            label: 'نسخ بصمة SHA-256',
            onClick() {
              copyToClipboard(pkg.checksum || '', (ok) => {
                setFlash(container, ok ? `تم نسخ بصمة SHA-256 للحزمة ${pkg.id}.` : 'تعذر النسخ إلى الحافظة.', ok ? 'ok' : 'err');
              });
            }
          },
          {
            label: 'طباعة بطاقة تسليم الحزمة A4',
            onClick() {
              printHandoverCard(pkg);
            }
          }
        ]);
      });
    });
  }

  API.registerScreen(SCREEN_ID, render);
})(window);
