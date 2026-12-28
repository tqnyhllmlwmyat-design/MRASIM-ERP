(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  const P6 = global.MRASIM_P6;
  if (!API || !REG || !P6) return;

  const STYLE_ID = 'mrasim-mod-06g-style';
  const SCREEN_ID = 'system-health';

  const { esc, formatBytes, formatDateTimeAr, normalizeArabic, nav, downloadJson, currentActor } = P6.util;

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      .m6g-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m6g-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .m6g-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .m6g-title { margin: 0; font-size: 20px; font-weight: 800; color: var(--text, #0f172a); }
      .m6g-sub { margin: 3px 0 0; font-size: 12.5px; color: var(--text-muted, #64748b); }
      .m6g-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

      .m6g-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 14px; border-radius: 12px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 13px; color: #0f172a; }
      .m6g-banner-ok { background: #f0fdf4; border-color: #86efac; color: #166534; }
      .m6g-banner-warn { background: #fffbeb; border-color: #fcd34d; color: #92400e; }
      .m6g-banner-err { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }

      .m6g-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(195px, 1fr)); gap: 12px; }
      .m6g-kpi { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; box-shadow: 0 1px 2px rgba(15,23,42,.04); position: relative; overflow: hidden; }
      .m6g-kpi::before { content: ''; position: absolute; top: 0; right: 0; bottom: 0; width: 4px; background: #cbd5e1; }
      .m6g-kpi-ok::before { background: #16a34a; }
      .m6g-kpi-warn::before { background: #d97706; }
      .m6g-kpi-err::before { background: #dc2626; }
      .m6g-kpi-info::before { background: #0284c7; }
      .m6g-kpi-label { font-size: 12px; color: var(--text-muted, #64748b); font-weight: 700; }
      .m6g-kpi-val { font-size: 21px; font-weight: 800; color: var(--text, #0f172a); font-variant-numeric: tabular-nums; }
      .m6g-kpi-sub { font-size: 11.5px; color: var(--text-muted, #64748b); line-height: 1.4; }

      .m6g-section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
      .m6g-section-title { margin: 0; font-size: 15.5px; font-weight: 800; color: var(--text, #0f172a); }
      .m6g-section-meta { font-size: 12px; color: var(--text-muted, #64748b); }

      .m6g-probe-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 12px; }
      .m6g-probe-card { background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 1px 2px rgba(15,23,42,.04); transition: border-color .15s, box-shadow .15s; }
      .m6g-probe-card:hover { border-color: #94a3b8; box-shadow: 0 4px 12px rgba(15,23,42,.06); }
      .m6g-probe-card-pass { border-top: 3px solid #16a34a; }
      .m6g-probe-card-warn { border-top: 3px solid #d97706; }
      .m6g-probe-card-fail { border-top: 3px solid #dc2626; }
      .m6g-probe-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .m6g-probe-cat { font-size: 11px; font-weight: 700; color: #64748b; }
      .m6g-probe-title { font-size: 13.5px; font-weight: 800; color: var(--text, #0f172a); margin-top: 2px; line-height: 1.4; }
      .m6g-probe-metric-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 10px; background: #f8fafc; border: 1px solid #f1f5f9; }
      .m6g-probe-id { font-size: 11.5px; color: #475569; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; direction: ltr; unicode-bidi: embed; }
      .m6g-probe-metric { font-size: 14px; font-weight: 800; color: #0f172a; font-variant-numeric: tabular-nums; }
      .m6g-probe-detail { font-size: 12.5px; color: #475569; line-height: 1.55; }
      .m6g-probe-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: auto; padding-top: 6px; border-top: 1px dashed #e2e8f0; }

      .m6g-bar-track { width: 100%; height: 7px; border-radius: 999px; background: #e2e8f0; overflow: hidden; }
      .m6g-bar-fill { height: 100%; border-radius: 999px; transition: width .25s ease; }
      .m6g-bar-ok { background: #16a34a; }
      .m6g-bar-warn { background: #d97706; }
      .m6g-bar-err { background: #dc2626; }

      .m6g-tb-chips { display: flex; flex-wrap: wrap; gap: 6px; }
      .m6g-tb-chip { display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 8px; font-size: 11.5px; font-weight: 700; border: 1px solid #e2e8f0; background: #fff; font-variant-numeric: tabular-nums; }
      .m6g-tb-chip-ok { color: #166534; border-color: #bbf7d0; background: #f0fdf4; }
      .m6g-tb-chip-err { color: #991b1b; border-color: #fecaca; background: #fef2f2; }

      .m6g-ws-list { display: flex; flex-direction: column; gap: 10px; }
      .m6g-ws-card { border: 1px solid var(--border, #e2e8f0); border-radius: 12px; background: var(--surface, #fff); overflow: hidden; }
      .m6g-ws-head { width: 100%; border: none; background: #f8fafc; padding: 12px 14px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; cursor: pointer; font-family: inherit; text-align: right; transition: background .15s; }
      .m6g-ws-head:hover { background: #f1f5f9; }
      .m6g-ws-head-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .m6g-ws-name { font-size: 14px; font-weight: 800; color: #0f172a; }
      .m6g-ws-code { font-size: 11px; color: #64748b; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; direction: ltr; unicode-bidi: embed; }
      .m6g-ws-head-left { display: flex; align-items: center; gap: 10px; min-width: 190px; }
      .m6g-ws-body { padding: 10px 14px 14px; border-top: 1px solid #e2e8f0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }
      .m6g-scr-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 11px; border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; transition: border-color .15s, background .15s; }
      .m6g-scr-item:hover { border-color: #0f766e; background: #f0fdfa; }
      .m6g-scr-item-miss { border-color: #fecaca; background: #fef2f2; }
      .m6g-scr-meta { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .m6g-scr-title { font-size: 12.5px; font-weight: 700; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .m6g-scr-id { font-size: 11px; color: #64748b; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; direction: ltr; unicode-bidi: embed; }
      .m6g-scr-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }

      .m6g-kv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
      .m6g-kv { padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc; }
      .m6g-kv-k { font-size: 11px; font-weight: 700; color: #64748b; }
      .m6g-kv-v { font-size: 13.5px; font-weight: 800; color: #0f172a; margin-top: 3px; word-break: break-word; }

      .m6g-mono-box { background: #0f172a; color: #e2e8f0; border-radius: 10px; padding: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; direction: ltr; text-align: left; max-height: 260px; overflow: auto; white-space: pre-wrap; word-break: break-word; }
      .m6g-inline-link { background: transparent; border: none; color: #0f766e; font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer; padding: 2px 4px; border-radius: 6px; }
      .m6g-inline-link:hover { background: #f0fdfa; text-decoration: underline; }
      .m6g-chevron { font-size: 12px; color: #64748b; display: inline-block; transition: transform .15s ease; }
      .m6g-chevron-open { transform: rotate(180deg); }
      .m6g-spin { display: inline-block; width: 13px; height: 13px; border: 2px solid rgba(255,255,255,.4); border-top-color: #fff; border-radius: 50%; animation: m6gSpin .7s linear infinite; }
      @keyframes m6gSpin { to { transform: rotate(360deg); } }
    `;
    document.head.appendChild(s);
  }

  function statusTone(status) {
    const s = String(status || '').toUpperCase();
    if (s === 'PASS' || s === 'VERIFIED' || s === 'OK') return 'ok';
    if (s === 'FAIL' || s === 'ERROR') return 'err';
    return 'warn';
  }

  function statusLabelAr(status) {
    const s = String(status || '').toUpperCase();
    if (s === 'PASS') return 'سليم (PASS)';
    if (s === 'WARN') return 'تحذير (WARN)';
    if (s === 'FAIL') return 'حرج (FAIL)';
    return s || 'غير محدد';
  }

  function serverModeLabel(mode) {
    const m = String(mode || '').toUpperCase();
    if (m === 'LOCAL_NODE') return 'خادم محلي (Node)';
    if (m === 'CENTRAL_SYNC') return 'مزامنة مركزية';
    if (m === 'STANDALONE_PREVIEW') return 'معاينة مستقلة';
    if (m === 'STANDALONE') return 'مستقل (Standalone)';
    return mode || '—';
  }

  function computeCoverageMatrix() {
    const mountedList = typeof REG.listMountedScreens === 'function' ? REG.listMountedScreens() : [];
    const mountedSet = new Set(mountedList);
    const workspaces = (REG.WORKSPACES || []).map(ws => {
      const screens = [];
      (ws.sections || []).forEach(sec => {
        const secLabel = sec.label || sec.title || sec.name || '';
        (sec.pages || []).forEach(p => {
          screens.push({
            id: p.id,
            num: p.num,
            title: p.title || p.label || p.id,
            section: secLabel,
            wsId: ws.id,
            mounted: mountedSet.has(p.id)
          });
        });
      });
      const mountedCount = screens.filter(x => x.mounted).length;
      return {
        id: ws.id,
        name: ws.label || ws.title || ws.name_ar || ws.name || ws.id,
        total: screens.length,
        mounted: mountedCount,
        missing: screens.length - mountedCount,
        pct: screens.length ? Math.round((mountedCount / screens.length) * 100) : 0,
        screens
      };
    });
    const totalScreens = workspaces.reduce((a, w) => a + w.total, 0);
    const totalMounted = workspaces.reduce((a, w) => a + w.mounted, 0);
    return {
      workspaces,
      totalWorkspaces: workspaces.length,
      totalScreens,
      totalMounted,
      totalMissing: totalScreens - totalMounted,
      pct: totalScreens ? Math.round((totalMounted / totalScreens) * 100) : 0
    };
  }

  function collectSyncProbes(serverProbeOverride) {
    const pSrv = serverProbeOverride || {
      id: 'PROBE-SERVER',
      category: 'الخادم والقدرات',
      title: 'استجابة خادم Node.js المحلي',
      status: P6.util.isLiveNodeServer() ? 'WARN' : 'PASS',
      metric: P6.util.isLiveNodeServer() ? 'جارٍ الفحص...' : 'Standalone',
      detail: P6.util.isLiveNodeServer()
        ? 'جارٍ التحقق من نقطتي /api/kernel و /api/health.'
        : 'النظام يعمل في وضع المعاينة/التخزين المحلي بدون خادم Node.js.',
      serverData: null
    };
    const pMod = P6.health.probeModules(pSrv.serverData || null);
    const pScr = P6.health.probeScreens();
    const pTb = P6.health.probeTrialBalance();
    const pFk = P6.health.probeOrphanFks();
    const pStg = P6.health.probeStorageParity();
    const probes = [pMod, pScr, pTb, pFk, pStg, pSrv];
    const overall = probes.some(c => c.status === 'FAIL')
      ? 'FAIL'
      : (probes.some(c => c.status === 'WARN') ? 'WARN' : 'PASS');
    return { probes, overall, pMod, pScr, pTb, pFk, pStg, pSrv };
  }

  function buildDiagnosticBundle(probeState, coverage) {
    const latestRun = P6.health.getLatestRun();
    const auditCheck = P6.audit.tamperCheck();
    const actor = currentActor();
    return {
      format: 'MRASIM-DIAGNOSTIC-BUNDLE-v1',
      generated_at: P6.util.nowIso(),
      generated_by: { id: actor.userId, name: actor.name, role: actor.role, branch: actor.branch },
      kernel_version: '1.2.4',
      phase6_version: P6.version,
      server_mode: P6.runtime.getEffectiveMode(),
      overall_status: probeState.overall,
      probes: probeState.probes,
      coverage: {
        total_workspaces: coverage.totalWorkspaces,
        total_screens: coverage.totalScreens,
        total_mounted: coverage.totalMounted,
        total_missing: coverage.totalMissing,
        pct: coverage.pct,
        workspaces: coverage.workspaces.map(w => ({
          id: w.id, name: w.name, mounted: w.mounted, total: w.total,
          missing_screens: w.screens.filter(s => !s.mounted).map(s => s.id)
        }))
      },
      audit_chain: auditCheck,
      latest_run: latestRun,
      recent_runs_count: P6.health.listRuns().length
    };
  }

  function printHealthReport(probeState, coverage, targetRun) {
    const runInfo = targetRun || P6.health.getLatestRun();
    const tbDiffs = (targetRun && targetRun.tb_diffs) || (probeState.pTb && probeState.pTb.diffs) || { YER: 0, SAR: 0, USD: 0 };
    const checks = (targetRun && Array.isArray(targetRun.checks) && targetRun.checks.length)
      ? targetRun.checks
      : probeState.probes;
    const overall = targetRun ? targetRun.overall_status : probeState.overall;
    const subtitle = targetRun
      ? `تقرير الفحص التشخيصي #${targetRun.id} · ${formatDateTimeAr(targetRun.ran_at)}`
      : `تقرير صحة النظام الحي · ${serverModeLabel(P6.runtime.getEffectiveMode())}`;

    const bodyHtml = `
      <div class="m6g-summary-grid" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:14px;">
        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;">
          <div style="font-size:10px;color:#64748b;">الحالة العامة</div>
          <div style="font-size:14px;font-weight:800;">${esc(statusLabelAr(overall))}</div>
        </div>
        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;">
          <div style="font-size:10px;color:#64748b;">الشاشات المركّبة</div>
          <div style="font-size:14px;font-weight:800;">${esc(targetRun ? `${targetRun.screens_mounted}/${targetRun.screens_expected}` : `${coverage.totalMounted}/${coverage.totalScreens}`)} (${esc(coverage.pct)}%)</div>
        </div>
        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;">
          <div style="font-size:10px;color:#64748b;">فروقات ميزان المراجعة</div>
          <div style="font-size:12px;font-weight:800;" class="m6a-ltr">YER:${esc(tbDiffs.YER || 0)} · SAR:${esc(tbDiffs.SAR || 0)} · USD:${esc(tbDiffs.USD || 0)}</div>
        </div>
        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;">
          <div style="font-size:10px;color:#64748b;">المفاتيح اليتيمة / التخزين</div>
          <div style="font-size:13px;font-weight:800;">${esc(targetRun ? targetRun.orphan_count : probeState.pFk.orphanCount)} يتيم · ${esc(formatBytes(probeState.pStg.localStorageBytes))}</div>
        </div>
      </div>

      <h3 style="margin:12px 0 6px;font-size:13px;">نتائج الفحوصات التفصيلية (${esc(checks.length)})</h3>
      <table>
        <thead>
          <tr><th>المعرّف</th><th>الفئة</th><th>الفحص</th><th>الحالة</th><th>المؤشر</th><th>التفاصيل</th></tr>
        </thead>
        <tbody>
          ${checks.map(c => `
            <tr>
              <td class="m6a-ltr">${esc(c.id)}</td>
              <td>${esc(c.category || '—')}</td>
              <td><strong>${esc(c.title)}</strong></td>
              <td>${esc(c.status)}</td>
              <td class="m6a-ltr">${esc(c.metric || '—')}</td>
              <td>${esc(c.detail || '—')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      ${!targetRun ? `
        <h3 style="margin:16px 0 6px;font-size:13px;">مصفوفة تغطية مساحات العمل (${esc(coverage.totalWorkspaces)} مساحات · ${esc(coverage.totalMounted)}/${esc(coverage.totalScreens)} شاشة)</h3>
        <table>
          <thead>
            <tr><th>المعرّف</th><th>مساحة العمل</th><th>المركّبة</th><th>الإجمالي</th><th>المفقودة</th><th>النسبة</th></tr>
          </thead>
          <tbody>
            ${coverage.workspaces.map(w => `
              <tr>
                <td class="m6a-ltr">${esc(w.id)}</td>
                <td><strong>${esc(w.name)}</strong></td>
                <td>${esc(w.mounted)}</td>
                <td>${esc(w.total)}</td>
                <td>${esc(w.missing)}</td>
                <td>${esc(w.pct)}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : ''}

      ${runInfo ? `
        <div style="margin-top:12px;font-size:11px;color:#475569;">
          آخر سجل تشخيص معتمد: <strong>${esc(runInfo.id)}</strong> · بواسطة ${esc(runInfo.ran_by)} · المدة ${esc(runInfo.duration_ms)} ms · النمط ${esc(serverModeLabel(runInfo.server_mode))}
        </div>
      ` : ''}
    `;

    P6.print.renderPrintSheet('تقرير صحة النظام وسجل التشخيص', subtitle, bodyHtml);
  }

  function openProbeDetailDrawer(probe) {
    const tone = statusTone(probe.status);
    let extraHtml = '';

    if (probe.id === 'PROBE-TRIAL-BALANCE' && probe.diffs) {
      extraHtml = `
        <div class="m6g-kv-grid">
          ${Object.keys(probe.diffs).map(curr => `
            <div class="m6g-kv">
              <div class="m6g-kv-k">فرق العملة ${esc(curr)}</div>
              <div class="m6g-kv-v m6a-ltr" style="color:${Number(probe.diffs[curr]) === 0 ? '#166534' : '#991b1b'};">${esc(probe.diffs[curr])}</div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (probe.id === 'PROBE-SCREENS') {
      const missing = Array.isArray(probe.missing) ? probe.missing : [];
      extraHtml = missing.length
        ? `<div class="m6g-field"><strong>الشاشات غير المركّبة (${esc(missing.length)}):</strong><div class="m6g-mono-box">${esc(missing.join('\n'))}</div></div>`
        : P6.ui.badge('جميع الشاشات الـ 49 مركّبة وجاهزة ✓', 'ok');
    } else if (probe.id === 'PROBE-ORPHAN-FKS') {
      const orphans = Array.isArray(probe.orphans) ? probe.orphans : [];
      extraHtml = orphans.length
        ? `<div><strong>عيّنة المراجع اليتيمة (حتى 20):</strong><div class="m6g-mono-box" style="margin-top:6px;">${esc(orphans.join('\n'))}</div></div>`
        : P6.ui.badge('لا توجد مفاتيح أجنبية يتيمة ✓', 'ok');
    } else if (probe.id === 'PROBE-STORAGE') {
      const auditCheck = P6.audit.tamperCheck();
      extraHtml = `
        <div class="m6g-kv-grid">
          <div class="m6g-kv"><div class="m6g-kv-k">حجم localStorage</div><div class="m6g-kv-v m6a-ltr">${esc(formatBytes(probe.localStorageBytes))}</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">نسبة الحصة (5MB)</div><div class="m6g-kv-v">${esc(probe.quotaPct)}%</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">سلسلة التدقيق</div><div class="m6g-kv-v">${esc(auditCheck.status)}</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">إجمالي أحداث التدقيق</div><div class="m6g-kv-v">${esc(auditCheck.total)} (${esc(auditCheck.broken)} مكسور)</div></div>
        </div>
      `;
    } else if (probe.id === 'PROBE-SERVER' && probe.healthData) {
      extraHtml = `<div class="m6g-mono-box">${esc(JSON.stringify(probe.healthData, null, 2))}</div>`;
    }

    P6.ui.openDrawer({
      title: `تفاصيل الفحص — ${probe.id}`,
      bodyHtml: `
        <div class="m6g-kv-grid">
          <div class="m6g-kv"><div class="m6g-kv-k">الفئة</div><div class="m6g-kv-v">${esc(probe.category)}</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">الحالة</div><div class="m6g-kv-v">${P6.ui.badge(statusLabelAr(probe.status), tone)}</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">المؤشر</div><div class="m6g-kv-v m6a-ltr">${esc(probe.metric)}</div></div>
        </div>
        <div class="m6g-kv">
          <div class="m6g-kv-k">عنوان الفحص</div>
          <div class="m6g-kv-v">${esc(probe.title)}</div>
        </div>
        <div class="m6g-kv">
          <div class="m6g-kv-k">التشخيص العربي</div>
          <div style="font-size:13px;color:#334155;margin-top:4px;line-height:1.6;">${esc(probe.detail)}</div>
        </div>
        ${extraHtml}
      `,
      footerHtml: `
        <button type="button" class="m6a-btn" data-m6g-dl-probe>تنزيل JSON</button>
        <button type="button" class="m6a-btn m6a-btn-primary" data-m6a-dclose>إغلاق</button>
      `,
      onMount(el) {
        const dlBtn = el.querySelector('[data-m6g-dl-probe]');
        if (dlBtn) dlBtn.addEventListener('click', () => {
          downloadJson(`mrasim-${probe.id.toLowerCase()}-${P6.util.todayIso()}.json`, probe);
        });
      }
    });
  }

  function openRunDetailsDrawer(run, probeState, coverage) {
    const checks = Array.isArray(run.checks) ? run.checks : [];
    const diffs = run.tb_diffs || { YER: 0, SAR: 0, USD: 0 };
    P6.ui.openDrawer({
      title: `سجل الفحص التشخيصي — ${run.id}`,
      bodyHtml: `
        <div class="m6g-kv-grid">
          <div class="m6g-kv"><div class="m6g-kv-k">الحالة العامة</div><div class="m6g-kv-v">${P6.ui.badge(statusLabelAr(run.overall_status), statusTone(run.overall_status))}</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">التاريخ والوقت</div><div class="m6g-kv-v m6a-ltr">${esc(formatDateTimeAr(run.ran_at))}</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">المنفّذ</div><div class="m6g-kv-v m6a-ltr">${esc(run.ran_by)}</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">نمط الخادم</div><div class="m6g-kv-v">${esc(serverModeLabel(run.server_mode))}</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">الشاشات المركّبة</div><div class="m6g-kv-v m6a-ltr">${esc(run.screens_mounted)}/${esc(run.screens_expected)}</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">الوحدات / المدة</div><div class="m6g-kv-v m6a-ltr">${esc(run.modules_loaded || 0)}/${esc(run.modules_expected || 35)} · ${esc(run.duration_ms)} ms</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">توازن ميزان المراجعة</div><div class="m6g-kv-v">${run.tb_balanced ? P6.ui.badge('متوازن (0)', 'ok') : P6.ui.badge('غير متوازن', 'err')}</div></div>
          <div class="m6g-kv"><div class="m6g-kv-k">المفاتيح اليتيمة</div><div class="m6g-kv-v">${esc(run.orphan_count)} يتيم</div></div>
        </div>
        <div class="m6g-tb-chips">
          ${Object.keys(diffs).map(c => `
            <span class="m6g-tb-chip ${Number(diffs[c]) === 0 ? 'm6g-tb-chip-ok' : 'm6g-tb-chip-err'}">${esc(c)}: فرق ${esc(diffs[c])}</span>
          `).join('')}
        </div>
        <div style="font-size:13.5px;font-weight:800;color:#0f172a;margin-top:4px;">نتائج الفحوصات (${esc(checks.length)})</div>
        ${checks.length ? `
          <div class="m6a-table-wrap">
            <table class="m6a-table">
              <thead>
                <tr><th>الفحص</th><th>الحالة</th><th>المؤشر</th><th>التفاصيل</th></tr>
              </thead>
              <tbody>
                ${checks.map(c => `
                  <tr>
                    <td>
                      <div class="m6g-probe-id">${esc(c.id)}</div>
                      <div style="font-weight:700;font-size:12.5px;">${esc(c.title)}</div>
                    </td>
                    <td>${P6.ui.badge(c.status, statusTone(c.status))}</td>
                    <td class="m6a-ltr">${esc(c.metric || '—')}</td>
                    <td style="font-size:12px;color:#475569;">${esc(c.detail || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : P6.ui.emptyState('لا توجد فحوصات فرعية محفوظة لهذا السجل.')}
      `,
      footerHtml: `
        <button type="button" class="m6a-btn" data-m6g-run-json>تنزيل JSON</button>
        <button type="button" class="m6a-btn" data-m6g-run-print>طباعة A4</button>
        <button type="button" class="m6a-btn m6a-btn-primary" data-m6a-dclose>إغلاق</button>
      `,
      onMount(el) {
        const jBtn = el.querySelector('[data-m6g-run-json]');
        const pBtn = el.querySelector('[data-m6g-run-print]');
        if (jBtn) jBtn.addEventListener('click', () => downloadJson(`mrasim-diagnostic-${run.id}.json`, run));
        if (pBtn) pBtn.addEventListener('click', () => printHealthReport(probeState, coverage, run));
      }
    });
  }

  function render(container) {
    if (!container) return;
    P6.ui.injectBaseStyles();
    injectStyles();

    const state = {
      running: false,
      banner: null,
      wsFilter: 'ALL',
      mountFilter: 'ALL',
      screenQuery: '',
      expandedWs: new Set((REG.WORKSPACES || []).slice(0, 1).map(w => w.id)),
      serverProbe: null,
      probeState: null
    };

    function refreshProbesSync() {
      state.probeState = collectSyncProbes(state.serverProbe);
    }

    refreshProbesSync();

    function paint() {
      const coverage = computeCoverageMatrix();
      const ps = state.probeState;
      const runs = P6.health.listRuns();
      const tbDiffs = ps.pTb.diffs || { YER: 0, SAR: 0, USD: 0 };
      const tbDiffSummary = `YER: ${tbDiffs.YER || 0} · SAR: ${tbDiffs.SAR || 0} · USD: ${tbDiffs.USD || 0}`;
      const overallTone = statusTone(ps.overall);
      const scrTone = coverage.totalMissing === 0 && coverage.totalScreens === 49 ? 'ok' : 'warn';
      const tbTone = ps.pTb.balanced ? 'ok' : 'err';
      const fkTone = ps.pFk.orphanCount === 0 ? 'ok' : 'warn';
      const stgTone = ps.pStg.quotaPct < 85 ? (ps.pStg.auditStatus === 'VERIFIED' ? 'ok' : 'warn') : 'err';

      const wsOptions = [{ value: 'ALL', label: `جميع مساحات العمل (${coverage.totalWorkspaces})` }]
        .concat(coverage.workspaces.map(w => ({ value: w.id, label: `${w.name} (${w.mounted}/${w.total})` })));

      const mountOptions = [
        { value: 'ALL', label: 'كل الحالات (مركّبة ومفقودة)' },
        { value: 'MOUNTED', label: 'المركّبة فقط ✓' },
        { value: 'MISSING', label: 'المفقودة فقط ✕' }
      ];

      const qNorm = normalizeArabic(state.screenQuery);
      const filteredWorkspaces = coverage.workspaces
        .filter(w => state.wsFilter === 'ALL' || w.id === state.wsFilter)
        .map(w => {
          const screens = w.screens.filter(s => {
            if (state.mountFilter === 'MOUNTED' && !s.mounted) return false;
            if (state.mountFilter === 'MISSING' && s.mounted) return false;
            if (qNorm) {
              const hay = normalizeArabic(`${s.num} ${s.id} ${s.title} ${s.section} ${w.name}`);
              if (!hay.includes(qNorm)) return false;
            }
            return true;
          });
          return Object.assign({}, w, { filteredScreens: screens });
        })
        .filter(w => w.filteredScreens.length > 0 || (!qNorm && state.mountFilter === 'ALL'));

      const visibleCount = filteredWorkspaces.reduce((a, w) => a + w.filteredScreens.length, 0);

      container.innerHTML = `
        <div class="m6g-wrap">
          <div class="m6g-head">
            <div>
              <div class="m6g-title-row">
                <h2 class="m6g-title">صحة النظام وسجل التشخيص</h2>
                ${P6.ui.badge('شاشة #49 · system-health', 'info')}
                ${P6.ui.badge(statusLabelAr(ps.overall), overallTone)}
              </div>
              <p class="m6g-sub">مراقبة حية لـ 6 فحوصات تكامل عبر الوحدات، مصفوفة تغطية الـ ${esc(coverage.totalScreens)} شاشة، وسجل الفحوصات التاريخية.</p>
            </div>
            <div class="m6g-actions">
              <button type="button" class="m6a-btn m6a-btn-primary" data-m6g-run-all ${state.running ? 'disabled' : ''}>
                ${state.running ? '<span class="m6g-spin"></span> جارٍ الفحص...' : 'تشغيل الفحص الشامل الآن'}
              </button>
              <button type="button" class="m6a-btn" data-m6g-export-bundle>تنزيل حزمة التشخيص JSON</button>
              <button type="button" class="m6a-btn" data-m6g-print-report>طباعة تقرير صحة النظام A4</button>
            </div>
          </div>

          ${state.banner ? `
            <div class="m6g-banner m6g-banner-${esc(state.banner.tone || 'ok')}">
              <span>${esc(state.banner.text)}</span>
              <button type="button" class="m6a-btn m6a-btn-sm" data-m6g-dismiss-banner>إخفاء</button>
            </div>
          ` : ''}

          <div class="m6g-kpis">
            <div class="m6g-kpi m6g-kpi-${overallTone}">
              <div class="m6g-kpi-label">الحالة العامة للنظام</div>
              <div class="m6g-kpi-val" style="color:${overallTone === 'ok' ? '#166534' : (overallTone === 'err' ? '#991b1b' : '#92400e')}">${esc(ps.overall)}</div>
              <div class="m6g-kpi-sub">${esc(serverModeLabel(P6.runtime.getEffectiveMode()))} · ${esc(ps.probes.filter(p => p.status === 'PASS').length)}/6 فحوصات ناجحة</div>
            </div>
            <div class="m6g-kpi m6g-kpi-${scrTone}">
              <div class="m6g-kpi-label">تغطية الشاشات المركّبة</div>
              <div class="m6g-kpi-val" style="color:${scrTone === 'ok' ? '#166534' : '#92400e'}">${esc(coverage.totalMounted)}/${esc(coverage.totalScreens)} (${esc(coverage.pct)}%)</div>
              <div class="m6g-kpi-sub">${coverage.totalMissing === 0 ? 'تغطية مكتملة عبر جميع مساحات العمل' : `مفقودة: ${coverage.totalMissing} شاشة`}</div>
            </div>
            <div class="m6g-kpi m6g-kpi-${tbTone}">
              <div class="m6g-kpi-label">سلامة ميزان المراجعة</div>
              <div class="m6g-kpi-val" style="color:${tbTone === 'ok' ? '#166534' : '#991b1b'}">${ps.pTb.balanced ? 'متوازن (0)' : 'غير متوازن'}</div>
              <div class="m6g-kpi-sub m6a-ltr">${esc(tbDiffSummary)}</div>
            </div>
            <div class="m6g-kpi m6g-kpi-${fkTone}">
              <div class="m6g-kpi-label">المفاتيح الأجنبية اليتيمة (Orphan FKs)</div>
              <div class="m6g-kpi-val" style="color:${fkTone === 'ok' ? '#166534' : '#92400e'}">${esc(ps.pFk.orphanCount)}</div>
              <div class="m6g-kpi-sub">${ps.pFk.orphanCount === 0 ? 'لا توجد سجلات يتيمة بين الجداول' : 'تم رصد مراجع تحتاج مراجعة'}</div>
            </div>
            <div class="m6g-kpi m6g-kpi-${stgTone}">
              <div class="m6g-kpi-label">استخدام التخزين المحلي</div>
              <div class="m6g-kpi-val">${esc(formatBytes(ps.pStg.localStorageBytes))}</div>
              <div class="m6g-kpi-sub">${esc(ps.pStg.quotaPct)}% من حصة 5MB · التدقيق: ${esc(ps.pStg.auditStatus)}</div>
              <div class="m6g-bar-track">
                <div class="m6g-bar-fill m6g-bar-${stgTone}" style="width:${esc(ps.pStg.quotaPct)}%"></div>
              </div>
            </div>
          </div>

          <div class="m6a-card">
            <div class="m6g-section-head">
              <div>
                <h3 class="m6g-section-title">فحوصات الصحة الحية (Live 6-Probe Grid)</h3>
                <div class="m6g-section-meta">نتائج الفحص الفوري للوحدات والشاشات والمحاسبة والتكامل المرجعي والتخزين والخادم</div>
              </div>
              <div class="m6a-actions">
                ${P6.ui.badge(`آخر تشغيل محفوظ: ${runs.length ? formatDateTimeAr(runs[0].ran_at) : 'لا يوجد'}`, 'muted')}
              </div>
            </div>
            <div class="m6g-probe-grid">
              ${ps.probes.map((p, idx) => {
                const t = statusTone(p.status);
                const cardCls = t === 'ok' ? 'm6g-probe-card-pass' : (t === 'err' ? 'm6g-probe-card-fail' : 'm6g-probe-card-warn');
                let extra = '';
                if (p.id === 'PROBE-TRIAL-BALANCE' && p.diffs) {
                  extra = `<div class="m6g-tb-chips">${Object.keys(p.diffs).map(c => `<span class="m6g-tb-chip ${Number(p.diffs[c]) === 0 ? 'm6g-tb-chip-ok' : 'm6g-tb-chip-err'}">${esc(c)}: ${esc(p.diffs[c])}</span>`).join('')}</div>`;
                } else if (p.id === 'PROBE-STORAGE') {
                  extra = `<div class="m6g-bar-track"><div class="m6g-bar-fill m6g-bar-${t}" style="width:${esc(p.quotaPct)}%"></div></div>`;
                }
                return `
                  <div class="m6g-probe-card ${cardCls}">
                    <div class="m6g-probe-top">
                      <div>
                        <div class="m6g-probe-cat">${esc(p.category)}</div>
                        <div class="m6g-probe-title">${esc(p.title)}</div>
                      </div>
                      ${P6.ui.badge(p.status, t)}
                    </div>
                    <div class="m6g-probe-metric-row">
                      <span class="m6g-probe-id">${esc(p.id)}</span>
                      <span class="m6g-probe-metric">${esc(p.metric)}</span>
                    </div>
                    ${extra}
                    <div class="m6g-probe-detail">${esc(p.detail)}</div>
                    <div class="m6g-probe-foot">
                      <span style="font-size:11.5px;color:#64748b;">${p.status === 'PASS' ? 'ضمن الحدود السليمة' : (p.status === 'FAIL' ? 'يتطلب تدخلاً فورياً' : 'يُنصح بالمراجعة')}</span>
                      <button type="button" class="m6g-inline-link" data-m6g-probe-idx="${idx}">عرض التفاصيل ←</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="m6a-card">
            <div class="m6g-section-head">
              <div>
                <h3 class="m6g-section-title">مصفوفة تغطية الشاشات (${esc(coverage.totalMounted)}/${esc(coverage.totalScreens)} شاشة · ${esc(coverage.totalWorkspaces)} مساحات عمل)</h3>
                <div class="m6g-section-meta">قراءة مباشرة من <span class="m6a-ltr">MRASIM_REGISTRY.WORKSPACES</span> و <span class="m6a-ltr">listMountedScreens()</span> مع إمكانية الانتقال المباشر</div>
              </div>
              <div class="m6a-actions">
                <button type="button" class="m6a-btn m6a-btn-sm" data-m6g-expand-all>توسيع الكل</button>
                <button type="button" class="m6a-btn m6a-btn-sm" data-m6g-collapse-all>طي الكل</button>
              </div>
            </div>

            <div class="m6a-toolbar">
              <input type="text" class="m6a-input" style="flex:1;min-width:220px;" data-m6g-search value="${esc(state.screenQuery)}" placeholder="ابحث باسم الشاشة، المعرّف، الرقم، أو القسم..." />
              ${P6.ui.dropdownHtml('wsFilter', wsOptions, state.wsFilter, 'مساحة العمل')}
              ${P6.ui.dropdownHtml('mountFilter', mountOptions, state.mountFilter, 'حالة التركيب')}
              ${P6.ui.badge(`المعروض: ${visibleCount} شاشة`, 'muted')}
            </div>

            <div class="m6g-ws-list">
              ${filteredWorkspaces.length ? filteredWorkspaces.map(w => {
                const isOpen = !!qNorm || state.mountFilter !== 'ALL' || state.wsFilter !== 'ALL' || state.expandedWs.has(w.id);
                const wTone = w.missing === 0 ? 'ok' : 'warn';
                return `
                  <div class="m6g-ws-card">
                    <button type="button" class="m6g-ws-head" data-m6g-ws-toggle="${esc(w.id)}">
                      <div class="m6g-ws-head-right">
                        <span class="m6g-chevron ${isOpen ? 'm6g-chevron-open' : ''}">▾</span>
                        <span class="m6g-ws-name">${esc(w.name)}</span>
                        <span class="m6g-ws-code">${esc(w.id)}</span>
                        ${P6.ui.badge(`${w.mounted}/${w.total} (${w.pct}%)`, wTone)}
                        ${w.missing > 0 ? P6.ui.badge(`${w.missing} مفقودة`, 'err') : ''}
                      </div>
                      <div class="m6g-ws-head-left">
                        <div class="m6g-bar-track">
                          <div class="m6g-bar-fill m6g-bar-${wTone}" style="width:${esc(w.pct)}%"></div>
                        </div>
                      </div>
                    </button>
                    ${isOpen ? `
                      <div class="m6g-ws-body">
                        ${w.filteredScreens.map(s => `
                          <div class="m6g-scr-item ${s.mounted ? '' : 'm6g-scr-item-miss'}">
                            <div class="m6g-scr-meta">
                              <div class="m6g-scr-title">#${esc(s.num)} · ${esc(s.title)}</div>
                              <div class="m6g-scr-id">${esc(s.id)}${s.section ? ` · ${esc(s.section)}` : ''}</div>
                            </div>
                            <div class="m6g-scr-right">
                              ${s.mounted ? P6.ui.badge('مركّبة ✓', 'ok') : P6.ui.badge('مفقودة', 'err')}
                              <button type="button" class="m6a-btn m6a-btn-sm" data-m6g-nav="${esc(s.id)}" ${s.mounted ? '' : 'disabled'}>فتح</button>
                            </div>
                          </div>
                        `).join('')}
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('') : P6.ui.emptyState('لا توجد شاشات مطابقة لمعايير التصفية الحالية.')}
            </div>
          </div>

          <div class="m6a-card">
            <div class="m6g-section-head">
              <div>
                <h3 class="m6g-section-title">سجل الفحوصات التشخيصية التاريخية (${esc(runs.length)})</h3>
                <div class="m6g-section-meta">مصدر البيانات: <span class="m6a-ltr">diagnostic_runs</span> عبر <span class="m6a-ltr">P6.health.listRuns()</span></div>
              </div>
            </div>
            ${runs.length ? `
              <div class="m6a-table-wrap">
                <table class="m6a-table">
                  <thead>
                    <tr>
                      <th>المعرّف</th>
                      <th>التاريخ والوقت</th>
                      <th>المنفّذ</th>
                      <th>نمط الخادم</th>
                      <th>الحالة</th>
                      <th>الشاشات</th>
                      <th>ميزان المراجعة</th>
                      <th>الأيتام</th>
                      <th>المدة</th>
                      <th style="width:46px;">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${runs.map((r, rIdx) => `
                      <tr>
                        <td class="m6a-ltr"><strong>${esc(r.id)}</strong></td>
                        <td class="m6a-ltr">${esc(formatDateTimeAr(r.ran_at))}</td>
                        <td class="m6a-ltr">${esc(r.ran_by)}</td>
                        <td>${esc(serverModeLabel(r.server_mode))}</td>
                        <td>${P6.ui.badge(r.overall_status, statusTone(r.overall_status))}</td>
                        <td class="m6a-ltr">${esc(r.screens_mounted)}/${esc(r.screens_expected)}</td>
                        <td>${r.tb_balanced ? P6.ui.badge('متوازن', 'ok') : P6.ui.badge('غير متوازن', 'err')}</td>
                        <td class="m6a-ltr">${esc(r.orphan_count)}</td>
                        <td class="m6a-ltr">${esc(r.duration_ms)} ms</td>
                        <td>
                          <button type="button" class="m6a-kebab-btn" data-m6g-kebab="${rIdx}" title="خيارات السجل">⋮</button>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : P6.ui.emptyState('لم يتم تشغيل أي فحص تشخيصي محفوظ بعد. اضغط «تشغيل الفحص الشامل الآن».')}
          </div>
        </div>
      `;

      // Bind Action Bar
      const runBtn = container.querySelector('[data-m6g-run-all]');
      if (runBtn) runBtn.addEventListener('click', async () => {
        if (state.running) return;
        state.running = true;
        paint();
        try {
          const res = await P6.health.runAllProbes();
          state.serverProbe = await P6.health.probeServerApi();
          refreshProbesSync();
          if (res && res.ok && res.run) {
            state.banner = {
              tone: statusTone(res.run.overall_status),
              text: `اكتمل الفحص الشامل #${res.run.id}: الحالة ${statusLabelAr(res.run.overall_status)} · الشاشات ${res.run.screens_mounted}/${res.run.screens_expected} · الأيتام ${res.run.orphan_count} · المدة ${res.run.duration_ms}ms.`
            };
          } else {
            state.banner = { tone: 'err', text: 'تعذر إكمال الفحص الشامل. يرجى إعادة المحاولة.' };
          }
        } catch (err) {
          state.banner = { tone: 'err', text: `خطأ أثناء الفحص: ${(err && err.message) || err}` };
        } finally {
          state.running = false;
          paint();
        }
      });

      const exportBtn = container.querySelector('[data-m6g-export-bundle]');
      if (exportBtn) exportBtn.addEventListener('click', () => {
        const bundle = buildDiagnosticBundle(state.probeState, computeCoverageMatrix());
        const fname = `mrasim-diagnostic-bundle-${P6.util.todayIso()}.json`;
        downloadJson(fname, bundle);
        state.banner = { tone: 'ok', text: `تم تنزيل حزمة التشخيص (${fname}) بنجاح.` };
        paint();
      });

      const printBtn = container.querySelector('[data-m6g-print-report]');
      if (printBtn) printBtn.addEventListener('click', () => {
        printHealthReport(state.probeState, computeCoverageMatrix(), null);
      });

      const dismissBtn = container.querySelector('[data-m6g-dismiss-banner]');
      if (dismissBtn) dismissBtn.addEventListener('click', () => {
        state.banner = null;
        paint();
      });

      // Bind Probe Detail Drawers
      container.querySelectorAll('[data-m6g-probe-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.getAttribute('data-m6g-probe-idx'));
          const probe = state.probeState.probes[idx];
          if (probe) openProbeDetailDrawer(probe);
        });
      });

      // Bind Matrix Filters & Expand/Collapse
      P6.ui.bindDropdowns(container, (name, val) => {
        if (name === 'wsFilter') state.wsFilter = val;
        else if (name === 'mountFilter') state.mountFilter = val;
        paint();
      });

      const searchEl = container.querySelector('[data-m6g-search]');
      if (searchEl) searchEl.addEventListener('input', (e) => {
        state.screenQuery = e.target.value;
        const pos = e.target.selectionStart;
        paint();
        const nextSearch = container.querySelector('[data-m6g-search]');
        if (nextSearch) {
          nextSearch.focus();
          try { nextSearch.setSelectionRange(pos, pos); } catch (_) {}
        }
      });

      const expAll = container.querySelector('[data-m6g-expand-all]');
      if (expAll) expAll.addEventListener('click', () => {
        (REG.WORKSPACES || []).forEach(w => state.expandedWs.add(w.id));
        paint();
      });

      const colAll = container.querySelector('[data-m6g-collapse-all]');
      if (colAll) colAll.addEventListener('click', () => {
        state.expandedWs.clear();
        paint();
      });

      container.querySelectorAll('[data-m6g-ws-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
          const wsId = btn.getAttribute('data-m6g-ws-toggle');
          if (state.expandedWs.has(wsId)) state.expandedWs.delete(wsId);
          else state.expandedWs.add(wsId);
          paint();
        });
      });

      container.querySelectorAll('[data-m6g-nav]').forEach(btn => {
        btn.addEventListener('click', () => {
          const targetId = btn.getAttribute('data-m6g-nav');
          if (targetId) nav(targetId);
        });
      });

      // Bind Diagnostic History Kebab Menu
      container.querySelectorAll('[data-m6g-kebab]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(btn.getAttribute('data-m6g-kebab'));
          const run = runs[idx];
          if (!run) return;
          P6.ui.openKebab(btn, [
            {
              label: 'معاينة الفحوصات التفصيلية',
              onClick: () => openRunDetailsDrawer(run, state.probeState, computeCoverageMatrix())
            },
            {
              label: 'تنزيل سجل التشخيص JSON',
              onClick: () => downloadJson(`mrasim-diagnostic-${run.id}.json`, run)
            },
            {
              label: 'طباعة تقرير الفحص A4',
              onClick: () => printHealthReport(state.probeState, computeCoverageMatrix(), run)
            }
          ]);
        });
      });
    }

    paint();

    // Refresh live server probe asynchronously without blocking initial paint
    if (P6.util.isLiveNodeServer() && typeof P6.health.probeServerApi === 'function') {
      P6.health.probeServerApi().then(res => {
        if (!container.isConnected) return;
        state.serverProbe = res;
        refreshProbesSync();
        paint();
      }).catch(() => {});
    }
  }

  API.registerScreen(SCREEN_ID, render);
})(window);
