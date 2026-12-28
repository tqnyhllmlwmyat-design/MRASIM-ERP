(function (global) {
  'use strict';

  const API = global.MRASIM;
  const P6 = global.MRASIM_P6;
  if (!API || !P6) return;

  const STYLE_ID = 'mrasim-mod-06b-style';
  const SCREEN_ID = 'runtime-mode';
  const { esc, normalizeArabic, formatDateTimeAr, getBranchName, nav, bus } = P6.util;

  const MODE_META = {
    LOCAL_NODE: { label: 'خادم محلي (LOCAL_NODE)', short: 'LOCAL_NODE', tone: 'ok', desc: 'اتصال محلي مباشر مع خادم Node.js' },
    CENTRAL_SYNC: { label: 'مزامنة مركزية (CENTRAL_SYNC)', short: 'CENTRAL_SYNC', tone: 'info', desc: 'ربط ثنائي الاتجاه مع الخادم المركزي' },
    STANDALONE: { label: 'مستقل (STANDALONE)', short: 'STANDALONE', tone: 'warn', desc: 'تشغيل مستقل على الجهاز دون اتصال إلزامي' },
    STANDALONE_PREVIEW: { label: 'معاينة محلية (PREVIEW)', short: 'STANDALONE_PREVIEW', tone: 'muted', desc: 'بيئة معاينة مستقلة دون خادم فعلي' }
  };

  const LINK_META = {
    ONLINE: { label: 'متصل (ONLINE)', tone: 'ok' },
    DEGRADED: { label: 'متذبذب (DEGRADED)', tone: 'warn' },
    OFFLINE: { label: 'غير متصل (OFFLINE)', tone: 'err' }
  };

  const LEASE_STATE_META = {
    ACTIVE: { label: 'نشط (ACTIVE)', tone: 'ok' },
    EXPIRED: { label: 'منتهي (EXPIRED)', tone: 'warn' },
    REVOKED: { label: 'مسحوب (REVOKED)', tone: 'err' }
  };

  const SCOPE_OPTIONS = [
    { value: 'FULL_BRANCH', label: 'صلاحية الفرع الكاملة (FULL_BRANCH)' },
    { value: 'BOOKINGS_AND_RECEIPTS', label: 'الحجوزات والسندات (BOOKINGS_AND_RECEIPTS)' },
    { value: 'OPS_EXECUTION', label: 'التنفيذ التشغيلي (OPS_EXECUTION)' },
    { value: 'READ_ONLY_AUDIT', label: 'قراءة وتدقيق فقط (READ_ONLY_AUDIT)' }
  ];

  const MODE_OPTIONS = [
    { value: 'LOCAL_NODE', label: 'LOCAL_NODE — خادم محلي' },
    { value: 'CENTRAL_SYNC', label: 'CENTRAL_SYNC — مزامنة مركزية' },
    { value: 'STANDALONE', label: 'STANDALONE — تشغيل مستقل' }
  ];

  const BRANCH_FILTER_OPTIONS = [
    { value: 'ALL', label: 'جميع الفروع' },
    { value: 'BR-SAN', label: 'فرع صنعاء (BR-SAN)' },
    { value: 'BR-ADN', label: 'فرع عدن (BR-ADN)' },
    { value: 'BR-TAZ', label: 'فرع تعز (BR-TAZ)' }
  ];

  const LINK_FILTER_OPTIONS = [
    { value: 'ALL', label: 'جميع حالات الربط' },
    { value: 'ONLINE', label: 'متصل (ONLINE)' },
    { value: 'DEGRADED', label: 'متذبذب (DEGRADED)' },
    { value: 'OFFLINE', label: 'غير متصل (OFFLINE)' }
  ];

  const state = {
    branch: 'ALL',
    linkStatus: 'ALL',
    q: '',
    notice: null,
    lastGlobalPing: null,
    testing: false
  };

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      .m6b-wrap { direction: rtl; display: flex; flex-direction: column; gap: 16px; }
      .m6b-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .m6b-title-block { display: flex; flex-direction: column; gap: 4px; }
      .m6b-title { margin: 0; font-size: 20px; font-weight: 800; color: var(--text, #0f172a); display: flex; align-items: center; gap: 8px; }
      .m6b-num { display: inline-flex; align-items: center; justify-content: center; padding: 2px 8px; border-radius: 8px; background: #f0fdfa; color: #0f766e; border: 1px solid #99f6e4; font-size: 12px; font-weight: 800; font-variant-numeric: tabular-nums; }
      .m6b-sub { font-size: 12.5px; color: var(--text-muted, #64748b); }
      .m6b-notice { padding: 10px 14px; border-radius: 12px; font-size: 13px; font-weight: 600; display: flex; align-items: center; justify-content: space-between; gap: 10px; border: 1px solid transparent; }
      .m6b-notice-ok { background: #dcfce7; color: #166534; border-color: #86efac; }
      .m6b-notice-warn { background: #fef3c7; color: #92400e; border-color: #fcd34d; }
      .m6b-notice-err { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
      .m6b-notice-info { background: #e0f2fe; color: #075985; border-color: #7dd3fc; }
      .m6b-notice-close { border: none; background: transparent; cursor: pointer; font-weight: 800; color: inherit; font-size: 14px; padding: 0 4px; }
      .m6b-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 14px; padding: 12px 14px; }
      .m6b-search-wrap { position: relative; flex: 1 1 240px; min-width: 200px; }
      .m6b-search-wrap .m6a-input { width: 100%; box-sizing: border-box; padding-right: 12px; }
      .m6b-branch-cell { display: flex; flex-direction: column; gap: 2px; }
      .m6b-branch-name { font-weight: 700; color: var(--text, #0f172a); cursor: pointer; }
      .m6b-branch-name:hover { color: #0f766e; text-decoration: underline; }
      .m6b-branch-code { font-size: 11px; color: var(--text-muted, #64748b); }
      .m6b-url { max-width: 230px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-block; color: #0f766e; }
      .m6b-ping-cell { display: flex; flex-direction: column; gap: 2px; }
      .m6b-ping-ms { font-weight: 700; font-size: 12.5px; }
      .m6b-ping-ts { font-size: 11px; color: #64748b; }
      .m6b-token { background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 2px 7px; font-size: 11.5px; color: #334155; }
      .m6b-count-pill { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 22px; padding: 0 7px; border-radius: 999px; font-size: 12px; font-weight: 800; font-variant-numeric: tabular-nums; }
      .m6b-count-ok { background: #dcfce7; color: #166534; }
      .m6b-count-warn { background: #fef3c7; color: #92400e; }
      .m6b-count-muted { background: #f1f5f9; color: #64748b; }
      .m6b-warn-box { padding: 12px 14px; border-radius: 12px; background: #fffbeb; border: 1px solid #fcd34d; color: #92400e; font-size: 13px; line-height: 1.6; }
      .m6b-err-box { padding: 10px 12px; border-radius: 10px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; font-size: 12.5px; font-weight: 600; }
      .m6b-check-row { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; font-weight: 600; color: #0f172a; padding: 10px 12px; border-radius: 10px; border: 1px solid #cbd5e1; background: #f8fafc; cursor: pointer; }
      .m6b-check-row input[type="checkbox"] { margin-top: 3px; width: 16px; height: 16px; accent-color: #0f766e; }
      .m6b-ttl-presets { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
      .m6b-preset-btn { height: 26px; padding: 0 9px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-family: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer; }
      .m6b-preset-btn:hover { border-color: #0f766e; color: #0f766e; background: #f0fdfa; }
      .m6b-kv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
      .m6b-kv { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 3px; }
      .m6b-kv-label { font-size: 11.5px; color: #64748b; font-weight: 600; }
      .m6b-kv-val { font-size: 13px; color: #0f172a; font-weight: 700; word-break: break-all; }
      .m6b-section-meta { font-size: 12px; color: #64748b; font-weight: 600; }
      .m6b-link-btn { border: none; background: transparent; color: #0f766e; font-family: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; padding: 0; text-decoration: underline; }
      .m6b-link-btn:hover { color: #115e59; }
      .m6b-error-inline { color: #b91c1c; font-size: 12px; font-weight: 600; margin-top: 2px; }
    `;
    document.head.appendChild(s);
  }

  function setNotice(tone, message) {
    state.notice = { tone: tone || 'info', message: String(message || '') };
  }

  function maskTokenHint(hint) {
    const raw = String(hint || '');
    if (!raw) return '—';
    if (raw.length <= 8) return raw.slice(0, 3) + '••••';
    return `${raw.slice(0, 7)}••••${raw.slice(-2)}`;
  }

  function effectiveLeaseState(lease) {
    if (!lease) return 'EXPIRED';
    if (lease.state === 'REVOKED') return 'REVOKED';
    if (lease.expires_at && new Date(lease.expires_at).getTime() < Date.now()) return 'EXPIRED';
    return lease.state || 'ACTIVE';
  }

  function getPendingCount(unitId) {
    const q = P6.sync.listQueue({ unit_id: unitId });
    return q.filter(item => item.status === 'PENDING' || item.status === 'CONFLICT').length;
  }

  function getAllConfigs() {
    const rows = P6.runtime.list();
    return rows.map(c => Object.assign({}, c, {
      branch_name: getBranchName(c.unit_id),
      leases: Array.isArray(c.leases) ? c.leases : []
    }));
  }

  function getAllLeases(configs) {
    const out = [];
    (configs || []).forEach(cfg => {
      (cfg.leases || []).forEach(l => {
        out.push(Object.assign({}, l, {
          unit_id: l.unit_id || cfg.unit_id,
          branch_name: getBranchName(l.unit_id || cfg.unit_id),
          effective_state: effectiveLeaseState(l)
        }));
      });
    });
    out.sort((a, b) => String(b.issued_at || '').localeCompare(String(a.issued_at || '')));
    return out;
  }

  function getActiveLeaseCount(cfg) {
    return (cfg.leases || []).filter(l => effectiveLeaseState(l) === 'ACTIVE').length;
  }

  function scopeLabel(scope) {
    const hit = SCOPE_OPTIONS.find(o => o.value === scope);
    return hit ? hit.value : String(scope || 'BOOKINGS_AND_RECEIPTS');
  }

  function filterConfigs(configs) {
    const q = normalizeArabic(state.q || '');
    return (configs || []).filter(c => {
      if (state.branch !== 'ALL' && c.unit_id !== state.branch) return false;
      const link = c.branch_link_status || 'OFFLINE';
      if (state.linkStatus !== 'ALL' && link !== state.linkStatus) return false;
      if (q) {
        const hay = normalizeArabic(`${c.unit_id} ${c.branch_name} ${c.mode} ${c.server_url} ${link} ${c.id}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function filterLeases(leases) {
    const q = normalizeArabic(state.q || '');
    return (leases || []).filter(l => {
      if (state.branch !== 'ALL' && l.unit_id !== state.branch) return false;
      if (q) {
        const hay = normalizeArabic(`${l.lease_id} ${l.unit_id} ${l.branch_name} ${l.device_id} ${l.scope} ${l.token_hint} ${l.effective_state}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function computeLastPingLatency(configs) {
    if (state.lastGlobalPing && Number.isFinite(state.lastGlobalPing.latencyMs)) {
      return state.lastGlobalPing;
    }
    let latest = null;
    (configs || []).forEach(c => {
      if (c.last_ping_at && (!latest || String(c.last_ping_at) > String(latest.last_ping_at))) {
        latest = c;
      }
    });
    if (latest && latest.last_latency_ms != null) {
      return { latencyMs: latest.last_latency_ms, at: latest.last_ping_at, unit_id: latest.unit_id };
    }
    return { latencyMs: null, at: latest ? latest.last_ping_at : null, unit_id: latest ? latest.unit_id : null };
  }

  // =========================================================================
  // Modals & Drawers
  // =========================================================================
  function openModeSwitchModal(cfg, rerender) {
    const pendingCount = getPendingCount(cfg.unit_id);
    let selectedMode = cfg.mode || 'LOCAL_NODE';

    const bodyHtml = `
      <div class="m6b-kv-grid">
        <div class="m6b-kv">
          <div class="m6b-kv-label">الفرع</div>
          <div class="m6b-kv-val">${esc(cfg.branch_name)} (<span class="m6a-ltr">${esc(cfg.unit_id)}</span>)</div>
        </div>
        <div class="m6b-kv">
          <div class="m6b-kv-label">النمط الحالي</div>
          <div class="m6b-kv-val"><span class="m6a-ltr">${esc(cfg.mode)}</span></div>
        </div>
        <div class="m6b-kv">
          <div class="m6b-kv-label">عناصر طابور معلقة / متعارضة</div>
          <div class="m6b-kv-val">${pendingCount}</div>
        </div>
      </div>
      <div class="m6a-field">
        <label>نمط التشغيل الجديد</label>
        ${P6.ui.dropdownHtml('target_mode', MODE_OPTIONS, selectedMode, 'اختر نمط التشغيل')}
      </div>
      ${pendingCount > 0 ? `
        <div class="m6b-warn-box">
          <strong>تنبيه حماية البيانات (409):</strong> يوجد <strong>${pendingCount}</strong> عملية معلقة أو متعارضة في طابور مزامنة هذا الفرع. عند محاولة التبديل سيتم عرض حارس التحقق لتأكيد النسخة الاحتياطية أو الانتقال المباشر إلى شاشة طابور المزامنة.
        </div>
      ` : ''}
      <div id="m6bModeErr"></div>
    `;

    const footerHtml = `
      <button type="button" class="m6a-btn" data-m6a-close>إلغاء</button>
      <button type="button" class="m6a-btn m6a-btn-primary" id="m6bModeSubmitBtn">تبديل نمط التشغيل</button>
    `;

    P6.ui.openModal({
      title: `تبديل نمط التشغيل — ${cfg.branch_name}`,
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        P6.ui.bindDropdowns(wrap, (name, val) => {
          if (name === 'target_mode') selectedMode = val;
        });
        const submitBtn = wrap.querySelector('#m6bModeSubmitBtn');
        const errBox = wrap.querySelector('#m6bModeErr');
        submitBtn.addEventListener('click', () => {
          const res = P6.runtime.setMode(cfg.unit_id, selectedMode, {});
          if (res.ok) {
            P6.ui.closeModal();
            setNotice('ok', `تم تبديل نمط تشغيل فرع ${cfg.branch_name} إلى ${selectedMode} بنجاح.`);
            rerender();
            return;
          }
          if (res.code === 409) {
            openModeGuardModal(cfg, selectedMode, res.pendingCount || pendingCount, res.error, rerender);
            return;
          }
          errBox.innerHTML = `<div class="m6b-err-box">${esc(res.error || 'تعذر تبديل نمط التشغيل.')}</div>`;
        });
      }
    });
  }

  function openModeGuardModal(cfg, targetMode, pendingCount, errorText, rerender) {
    const bodyHtml = `
      <div class="m6b-warn-box">
        <strong>حارس تبديل النمط (HTTP 409)</strong><br>
        ${esc(errorText || `يوجد ${pendingCount} عملية غير متزامنة أو متعارضة في طابور الفرع.`)}
      </div>
      <div class="m6b-kv-grid">
        <div class="m6b-kv">
          <div class="m6b-kv-label">الفرع</div>
          <div class="m6b-kv-val">${esc(cfg.branch_name)} (<span class="m6a-ltr">${esc(cfg.unit_id)}</span>)</div>
        </div>
        <div class="m6b-kv">
          <div class="m6b-kv-label">الانتقال المطلوب</div>
          <div class="m6b-kv-val m6a-ltr">${esc(cfg.mode)} → ${esc(targetMode)}</div>
        </div>
      </div>
      <label class="m6b-check-row" for="m6bAckBackupChk">
        <input type="checkbox" id="m6bAckBackupChk">
        <span>أُقرّ بأنني أخذت نسخة احتياطية كاملة وموثقة لبيانات الفرع وأتحمل مسؤولية تبديل نمط التشغيل قبل تصفير الطابور.</span>
      </label>
      <div id="m6bGuardErr"></div>
    `;

    const footerHtml = `
      <button type="button" class="m6a-btn" data-m6a-close>إلغاء</button>
      <button type="button" class="m6a-btn" id="m6bJumpQueueBtn">الانتقال إلى طابور المزامنة (#46)</button>
      <button type="button" class="m6a-btn m6a-btn-danger" id="m6bForceModeBtn" disabled>تأكيد التبديل بعد الإقرار</button>
    `;

    P6.ui.openModal({
      title: `تأكيد إجباري — عناصر معلقة في ${cfg.branch_name}`,
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        const chk = wrap.querySelector('#m6bAckBackupChk');
        const forceBtn = wrap.querySelector('#m6bForceModeBtn');
        const jumpBtn = wrap.querySelector('#m6bJumpQueueBtn');
        const errBox = wrap.querySelector('#m6bGuardErr');

        chk.addEventListener('change', () => {
          forceBtn.disabled = !chk.checked;
        });

        jumpBtn.addEventListener('click', () => {
          P6.ui.closeModal();
          nav('sync-queue', { unit_id: cfg.unit_id });
        });

        forceBtn.addEventListener('click', () => {
          if (!chk.checked) {
            errBox.innerHTML = `<div class="m6b-err-box">يجب تأكيد الإقرار بأخذ نسخة احتياطية أولاً.</div>`;
            return;
          }
          const res = P6.runtime.setMode(cfg.unit_id, targetMode, { ackBackup: true });
          if (!res.ok) {
            errBox.innerHTML = `<div class="m6b-err-box">${esc(res.error || 'تعذر تنفيذ التبديل.')}</div>`;
            return;
          }
          P6.ui.closeModal();
          setNotice('warn', `تم تبديل نمط تشغيل فرع ${cfg.branch_name} إلى ${targetMode} مع إقرار النسخة الاحتياطية (${pendingCount} عملية معلقة).`);
          rerender();
        });
      }
    });
  }

  function openIssueLeaseModal(defaultUnitId, rerender) {
    const branchOpts = BRANCH_FILTER_OPTIONS.filter(o => o.value !== 'ALL');
    let selectedUnit = defaultUnitId && defaultUnitId !== 'ALL' ? defaultUnitId : 'BR-SAN';
    let selectedScope = 'BOOKINGS_AND_RECEIPTS';

    const bodyHtml = `
      <div class="m6a-grid-2">
        <div class="m6a-field">
          <label>الفرع المستهدف</label>
          ${P6.ui.dropdownHtml('lease_unit_id', branchOpts, selectedUnit, 'اختر الفرع')}
        </div>
        <div class="m6a-field">
          <label>نطاق التفويض (Scope)</label>
          ${P6.ui.dropdownHtml('lease_scope', SCOPE_OPTIONS, selectedScope, 'اختر النطاق')}
        </div>
      </div>
      <div class="m6a-grid-2">
        <div class="m6a-field">
          <label for="m6bDeviceId">معرّف الجهاز (Device ID)</label>
          <input type="text" class="m6a-input m6a-ltr" id="m6bDeviceId" value="DEV-${esc(selectedUnit)}-01" placeholder="مثال: TERMUX-SAN-02">
        </div>
        <div class="m6a-field">
          <label for="m6bTtlHours">مدة الصلاحية بالساعات (1 – 720)</label>
          <input type="number" class="m6a-input m6a-ltr" id="m6bTtlHours" min="1" max="720" value="48">
          <div class="m6b-ttl-presets">
            <button type="button" class="m6b-preset-btn" data-ttl="24">24 س</button>
            <button type="button" class="m6b-preset-btn" data-ttl="48">48 س</button>
            <button type="button" class="m6b-preset-btn" data-ttl="72">72 س</button>
            <button type="button" class="m6b-preset-btn" data-ttl="168">أسبوع (168)</button>
            <button type="button" class="m6b-preset-btn" data-ttl="720">شهر (720)</button>
          </div>
        </div>
      </div>
      <div id="m6bLeaseErr"></div>
    `;

    const footerHtml = `
      <button type="button" class="m6a-btn" data-m6a-close>إلغاء</button>
      <button type="button" class="m6a-btn m6a-btn-primary" id="m6bIssueLeaseSubmit">إصدار التفويض</button>
    `;

    P6.ui.openModal({
      title: 'إصدار تفويض عمل دون اتصال (Offline Lease)',
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        const devInput = wrap.querySelector('#m6bDeviceId');
        const ttlInput = wrap.querySelector('#m6bTtlHours');
        const errBox = wrap.querySelector('#m6bLeaseErr');

        P6.ui.bindDropdowns(wrap, (name, val) => {
          if (name === 'lease_unit_id') {
            selectedUnit = val;
            if (/^DEV-BR-[A-Z]{3}-01$/.test(devInput.value.trim())) {
              devInput.value = `DEV-${val}-01`;
            }
          } else if (name === 'lease_scope') {
            selectedScope = val;
          }
        });

        wrap.querySelectorAll('.m6b-preset-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            ttlInput.value = btn.getAttribute('data-ttl');
          });
        });

        wrap.querySelector('#m6bIssueLeaseSubmit').addEventListener('click', () => {
          const deviceId = devInput.value.trim();
          const ttlRaw = Number(ttlInput.value);
          if (!deviceId) {
            errBox.innerHTML = `<div class="m6b-err-box">يرجى إدخال معرّف الجهاز (Device ID).</div>`;
            return;
          }
          if (!Number.isFinite(ttlRaw) || ttlRaw < 1 || ttlRaw > 720) {
            errBox.innerHTML = `<div class="m6b-err-box">مدة الصلاحية يجب أن تكون بين 1 و 720 ساعة.</div>`;
            return;
          }
          const res = P6.runtime.issueLease(selectedUnit, {
            device_id: deviceId,
            ttlHours: Math.round(ttlRaw),
            scope: selectedScope
          });
          if (!res.ok) {
            errBox.innerHTML = `<div class="m6b-err-box">${esc(res.error || 'تعذر إصدار التفويض.')}</div>`;
            return;
          }
          P6.ui.closeModal();
          setNotice('ok', `تم إصدار التفويض ${res.lease.lease_id} لفرع ${getBranchName(selectedUnit)} لمدة ${res.lease.ttl_hours} ساعة.`);
          rerender();
        });
      }
    });
  }

  function openEditConfigModal(cfg, rerender) {
    const bodyHtml = `
      <div class="m6a-field">
        <label for="m6bServerUrl">عنوان الخادم (Server URL)</label>
        <input type="text" class="m6a-input m6a-ltr" id="m6bServerUrl" value="${esc(cfg.server_url || 'http://127.0.0.1:3080')}" placeholder="http://127.0.0.1:3080">
      </div>
      <div class="m6a-grid-2">
        <div class="m6a-field">
          <label for="m6bSyncInterval">فاصل المزامنة (بالثواني: 15 – 3600)</label>
          <input type="number" class="m6a-input m6a-ltr" id="m6bSyncInterval" min="15" max="3600" value="${esc(cfg.sync_interval_sec || 120)}">
        </div>
        <div class="m6a-field">
          <label for="m6bRetention">عدد النسخ الاحتياطية المحتفظ بها</label>
          <input type="number" class="m6a-input m6a-ltr" id="m6bRetention" min="1" max="90" value="${esc(cfg.backup_retention_count || 7)}">
        </div>
      </div>
      <label class="m6b-check-row" for="m6bOfflineAllowed">
        <input type="checkbox" id="m6bOfflineAllowed" ${cfg.offline_allowed !== false ? 'checked' : ''}>
        <span>السماح بالعمل دون اتصال وإصدار تفويضات الأوفلاين لهذا الفرع</span>
      </label>
      <label class="m6b-check-row" for="m6bAutoBackup">
        <input type="checkbox" id="m6bAutoBackup" ${cfg.auto_backup_enabled !== false ? 'checked' : ''}>
        <span>تفعيل النسخ الاحتياطي التلقائي للفرع</span>
      </label>
      <div id="m6bCfgErr"></div>
    `;

    const footerHtml = `
      <button type="button" class="m6a-btn" data-m6a-close>إلغاء</button>
      <button type="button" class="m6a-btn m6a-btn-primary" id="m6bCfgSaveBtn">حفظ الإعدادات</button>
    `;

    P6.ui.openModal({
      title: `تعديل عنوان الخادم وفاصل المزامنة — ${cfg.branch_name}`,
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        const urlInput = wrap.querySelector('#m6bServerUrl');
        const intInput = wrap.querySelector('#m6bSyncInterval');
        const retInput = wrap.querySelector('#m6bRetention');
        const offChk = wrap.querySelector('#m6bOfflineAllowed');
        const bkpChk = wrap.querySelector('#m6bAutoBackup');
        const errBox = wrap.querySelector('#m6bCfgErr');

        wrap.querySelector('#m6bCfgSaveBtn').addEventListener('click', () => {
          const url = urlInput.value.trim();
          const interval = Number(intInput.value);
          const retention = Number(retInput.value);
          if (!/^https?:\/\/.+/i.test(url)) {
            errBox.innerHTML = `<div class="m6b-err-box">يرجى إدخال عنوان خادم صالح يبدأ بـ http:// أو https://</div>`;
            return;
          }
          if (!Number.isFinite(interval) || interval < 15 || interval > 3600) {
            errBox.innerHTML = `<div class="m6b-err-box">فاصل المزامنة يجب أن يكون بين 15 و 3600 ثانية.</div>`;
            return;
          }
          if (!Number.isFinite(retention) || retention < 1 || retention > 90) {
            errBox.innerHTML = `<div class="m6b-err-box">عدد النسخ الاحتياطية يجب أن يكون بين 1 و 90.</div>`;
            return;
          }
          const res = P6.runtime.save(cfg.unit_id, {
            server_url: url,
            sync_interval_sec: Math.round(interval),
            backup_retention_count: Math.round(retention),
            offline_allowed: !!offChk.checked,
            auto_backup_enabled: !!bkpChk.checked
          });
          if (!res.ok) {
            errBox.innerHTML = `<div class="m6b-err-box">${esc(res.error || 'تعذر حفظ إعدادات الفرع.')}</div>`;
            return;
          }
          P6.ui.closeModal();
          setNotice('ok', `تم تحديث إعدادات الربط لفرع ${cfg.branch_name} بنجاح.`);
          rerender();
        });
      }
    });
  }

  function openRevokeLeaseModal(lease, rerender) {
    const bodyHtml = `
      <div class="m6b-warn-box">
        <strong>إجراء أمني لا رجعة فيه:</strong> سحب التفويض <span class="m6a-ltr">${esc(lease.lease_id)}</span> سيمنع الجهاز <span class="m6a-ltr">${esc(lease.device_id)}</span> من العمل دون اتصال فوراً ولا يمكن إعادة تفعيله لاحقاً.
      </div>
      <div class="m6b-kv-grid">
        <div class="m6b-kv">
          <div class="m6b-kv-label">الفرع</div>
          <div class="m6b-kv-val">${esc(lease.branch_name)}</div>
        </div>
        <div class="m6b-kv">
          <div class="m6b-kv-label">رمز التلميح</div>
          <div class="m6b-kv-val m6a-ltr">${esc(maskTokenHint(lease.token_hint))}</div>
        </div>
      </div>
      <div class="m6a-field">
        <label for="m6bRevokeReason">سبب السحب الإلزامي *</label>
        <textarea class="m6a-textarea" id="m6bRevokeReason" placeholder="اكتب سبب سحب التفويض بوضوح (مثال: فقدان الجهاز، انتهاء مهام الموظف، اشتباه أمني)..."></textarea>
      </div>
      <div id="m6bRevokeErr"></div>
    `;

    const footerHtml = `
      <button type="button" class="m6a-btn" data-m6a-close>إلغاء</button>
      <button type="button" class="m6a-btn m6a-btn-danger" id="m6bRevokeConfirmBtn">تأكيد السحب الفوري</button>
    `;

    P6.ui.openModal({
      title: `سحب تفويض أوفلاين — ${lease.lease_id}`,
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        const reasonEl = wrap.querySelector('#m6bRevokeReason');
        const errBox = wrap.querySelector('#m6bRevokeErr');
        wrap.querySelector('#m6bRevokeConfirmBtn').addEventListener('click', () => {
          const reason = reasonEl.value.trim();
          if (reason.length < 4) {
            errBox.innerHTML = `<div class="m6b-err-box">يرجى إدخال سبب واضح لإلغاء التفويض (4 أحرف على الأقل).</div>`;
            reasonEl.focus();
            return;
          }
          const res = P6.runtime.revokeLease(lease.unit_id, lease.lease_id, reason);
          if (!res.ok) {
            errBox.innerHTML = `<div class="m6b-err-box">${esc(res.error || 'تعذر سحب التفويض.')}</div>`;
            return;
          }
          P6.ui.closeModal();
          setNotice('warn', `تم سحب التفويض ${lease.lease_id} لفرع ${lease.branch_name} وتوثيق السبب في سجل التدقيق.`);
          rerender();
        });
      }
    });
  }

  function openBranchDrawer(cfg, rerender) {
    const modeInfo = MODE_META[cfg.mode] || { label: cfg.mode, tone: 'muted' };
    const linkInfo = LINK_META[cfg.branch_link_status] || { label: cfg.branch_link_status || 'OFFLINE', tone: 'muted' };
    const pendingCount = getPendingCount(cfg.unit_id);
    const leases = (cfg.leases || []).map(l => Object.assign({}, l, { effective_state: effectiveLeaseState(l) }));

    const bodyHtml = `
      <div class="m6b-kv-grid">
        <div class="m6b-kv"><div class="m6b-kv-label">معرّف الإعداد</div><div class="m6b-kv-val m6a-ltr">${esc(cfg.id)}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">نمط التشغيل</div><div class="m6b-kv-val">${P6.ui.badge(modeInfo.label, modeInfo.tone)}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">حالة الربط</div><div class="m6b-kv-val">${P6.ui.badge(linkInfo.label, linkInfo.tone)}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">عنوان الخادم</div><div class="m6b-kv-val m6a-ltr">${esc(cfg.server_url || '—')}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">فاصل المزامنة</div><div class="m6b-kv-val">${esc(cfg.sync_interval_sec || 0)} ثانية</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">آخر استجابة</div><div class="m6b-kv-val m6a-ltr">${cfg.last_latency_ms != null ? `${cfg.last_latency_ms} ms` : '—'}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">آخر فحص اتصال</div><div class="m6b-kv-val m6a-ltr">${esc(formatDateTimeAr(cfg.last_ping_at))}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">طابور معلق / متعارض</div><div class="m6b-kv-val">${pendingCount}</div></div>
      </div>
      <div>
        <div class="m6b-section-meta" style="margin-bottom:8px;">تفويضات الأوفلاين للفرع (${leases.length})</div>
        ${leases.length ? `
          <div class="m6a-table-wrap">
            <table class="m6a-table">
              <thead><tr><th>المعرّف</th><th>الجهاز</th><th>الصلاحية</th><th>الحالة</th></tr></thead>
              <tbody>
                ${leases.map(l => {
                  const st = LEASE_STATE_META[l.effective_state] || { label: l.effective_state, tone: 'muted' };
                  return `<tr>
                    <td class="m6a-ltr">${esc(l.lease_id)}</td>
                    <td class="m6a-ltr">${esc(l.device_id)}</td>
                    <td class="m6a-ltr">${esc(formatDateTimeAr(l.expires_at))}</td>
                    <td>${P6.ui.badge(st.label, st.tone)}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : P6.ui.emptyState('لا توجد تفويضات صادرة لهذا الفرع.')}
      </div>
    `;

    const footerHtml = `
      <button type="button" class="m6a-btn" data-m6a-dclose>إغلاق</button>
      <button type="button" class="m6a-btn" id="m6bDrawerQueueBtn">طابور المزامنة (#46)</button>
      <button type="button" class="m6a-btn m6a-btn-primary" id="m6bDrawerEditBtn">تعديل الإعدادات</button>
    `;

    P6.ui.openDrawer({
      title: `تفاصيل ربط الفرع — ${cfg.branch_name}`,
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        wrap.querySelector('#m6bDrawerQueueBtn').addEventListener('click', () => {
          P6.ui.closeDrawer();
          nav('sync-queue', { unit_id: cfg.unit_id });
        });
        wrap.querySelector('#m6bDrawerEditBtn').addEventListener('click', () => {
          P6.ui.closeDrawer();
          openEditConfigModal(cfg, rerender);
        });
      }
    });
  }

  function openLeaseDrawer(lease, rerender) {
    const st = LEASE_STATE_META[lease.effective_state] || { label: lease.effective_state, tone: 'muted' };
    const bodyHtml = `
      <div class="m6b-kv-grid">
        <div class="m6b-kv"><div class="m6b-kv-label">معرّف التفويض</div><div class="m6b-kv-val m6a-ltr">${esc(lease.lease_id)}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">الحالة</div><div class="m6b-kv-val">${P6.ui.badge(st.label, st.tone)}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">الفرع</div><div class="m6b-kv-val">${esc(lease.branch_name)} (<span class="m6a-ltr">${esc(lease.unit_id)}</span>)</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">الجهاز</div><div class="m6b-kv-val m6a-ltr">${esc(lease.device_id)}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">النطاق</div><div class="m6b-kv-val m6a-ltr">${esc(lease.scope)}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">رمز التلميح (مقنّع)</div><div class="m6b-kv-val m6a-ltr">${esc(maskTokenHint(lease.token_hint))}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">تاريخ الإصدار</div><div class="m6b-kv-val m6a-ltr">${esc(formatDateTimeAr(lease.issued_at))}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">تاريخ الانتهاء</div><div class="m6b-kv-val m6a-ltr">${esc(formatDateTimeAr(lease.expires_at))}</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">المدة (TTL)</div><div class="m6b-kv-val">${esc(lease.ttl_hours || 24)} ساعة</div></div>
        <div class="m6b-kv"><div class="m6b-kv-label">صادر بواسطة</div><div class="m6b-kv-val m6a-ltr">${esc(lease.issued_by || '—')}</div></div>
      </div>
      ${lease.effective_state === 'REVOKED' ? `
        <div class="m6b-err-box">
          <strong>تفاصيل السحب:</strong><br>
          التاريخ: <span class="m6a-ltr">${esc(formatDateTimeAr(lease.revoked_at))}</span> · بواسطة: <span class="m6a-ltr">${esc(lease.revoked_by || '—')}</span><br>
          السبب: ${esc(lease.revoke_reason || '—')}
        </div>
      ` : ''}
    `;

    const footerHtml = `
      <button type="button" class="m6a-btn" data-m6a-dclose>إغلاق</button>
      ${lease.effective_state !== 'REVOKED' ? `<button type="button" class="m6a-btn m6a-btn-danger" id="m6bLeaseDrawerRevoke">سحب التفويض فوراً</button>` : ''}
    `;

    P6.ui.openDrawer({
      title: `تفاصيل التفويض — ${lease.lease_id}`,
      bodyHtml,
      footerHtml,
      onMount(wrap) {
        const btn = wrap.querySelector('#m6bLeaseDrawerRevoke');
        if (btn) {
          btn.addEventListener('click', () => {
            P6.ui.closeDrawer();
            openRevokeLeaseModal(lease, rerender);
          });
        }
      }
    });
  }

  // =========================================================================
  // Print Helpers (A4)
  // =========================================================================
  function printBranchCard(cfg) {
    const leases = (cfg.leases || []).map(l => Object.assign({}, l, { effective_state: effectiveLeaseState(l) }));
    const pendingCount = getPendingCount(cfg.unit_id);
    const body = `
      <table>
        <thead><tr><th colspan="4">بيانات نمط التشغيل والربط — ${esc(cfg.branch_name)} (${esc(cfg.unit_id)})</th></tr></thead>
        <tbody>
          <tr><th>معرّف الإعداد</th><td class="m6a-ltr">${esc(cfg.id)}</td><th>نمط التشغيل</th><td class="m6a-ltr">${esc(cfg.mode)}</td></tr>
          <tr><th>عنوان الخادم</th><td class="m6a-ltr">${esc(cfg.server_url || '—')}</td><th>حالة الربط</th><td class="m6a-ltr">${esc(cfg.branch_link_status || 'OFFLINE')}</td></tr>
          <tr><th>فاصل المزامنة</th><td>${esc(cfg.sync_interval_sec || 0)} ثانية</td><th>آخر زمن استجابة</th><td class="m6a-ltr">${cfg.last_latency_ms != null ? `${cfg.last_latency_ms} ms` : '—'}</td></tr>
          <tr><th>آخر فحص اتصال</th><td class="m6a-ltr">${esc(formatDateTimeAr(cfg.last_ping_at))}</td><th>عناصر معلقة / متعارضة</th><td>${pendingCount}</td></tr>
          <tr><th>العمل دون اتصال</th><td>${cfg.offline_allowed !== false ? 'مسموح' : 'معطّل'}</td><th>النسخ التلقائي</th><td>${cfg.auto_backup_enabled !== false ? `مفعّل (${esc(cfg.backup_retention_count || 7)} نسخ)` : 'معطّل'}</td></tr>
        </tbody>
      </table>
      <h4 style="margin:14px 0 6px;">تفويضات الأوفلاين (${leases.length})</h4>
      ${leases.length ? `
        <table>
          <thead><tr><th>المعرّف</th><th>الجهاز</th><th>النطاق</th><th>الإصدار</th><th>الانتهاء</th><th>التلميح</th><th>الحالة</th></tr></thead>
          <tbody>
            ${leases.map(l => `<tr>
              <td class="m6a-ltr">${esc(l.lease_id)}</td>
              <td class="m6a-ltr">${esc(l.device_id)}</td>
              <td class="m6a-ltr">${esc(l.scope)}</td>
              <td class="m6a-ltr">${esc(formatDateTimeAr(l.issued_at))}</td>
              <td class="m6a-ltr">${esc(formatDateTimeAr(l.expires_at))}</td>
              <td class="m6a-ltr">${esc(maskTokenHint(l.token_hint))}</td>
              <td>${esc(l.effective_state)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      ` : '<p>لا توجد تفويضات صادرة لهذا الفرع.</p>'}
    `;
    P6.print.renderPrintSheet(`بطاقة ربط الفرع — ${cfg.branch_name}`, `إعدادات نمط التشغيل والربط (#44)`, body);
  }

  function printSummaryReport(configs, leases) {
    const online = configs.filter(c => c.branch_link_status === 'ONLINE').length;
    const activeLeases = leases.filter(l => l.effective_state === 'ACTIVE').length;
    const body = `
      <p style="font-size:12px;margin:0 0 10px;">
        النمط الفعّال: <strong class="m6a-ltr">${esc(P6.runtime.getEffectiveMode())}</strong> ·
        الفروع المتصلة: <strong>${online}/${configs.length}</strong> ·
        التفويضات النشطة: <strong>${activeLeases}</strong>
      </p>
      <h4 style="margin:10px 0 4px;">حالة ربط الفروع</h4>
      <table>
        <thead><tr><th>الفرع</th><th>النمط</th><th>عنوان الخادم</th><th>حالة الربط</th><th>فاصل المزامنة</th><th>زمن الاستجابة</th><th>تفويضات نشطة</th></tr></thead>
        <tbody>
          ${configs.map(c => `<tr>
            <td>${esc(c.branch_name)} (${esc(c.unit_id)})</td>
            <td class="m6a-ltr">${esc(c.mode)}</td>
            <td class="m6a-ltr">${esc(c.server_url || '—')}</td>
            <td>${esc(c.branch_link_status || 'OFFLINE')}</td>
            <td>${esc(c.sync_interval_sec || 0)} ث</td>
            <td class="m6a-ltr">${c.last_latency_ms != null ? `${c.last_latency_ms} ms` : '—'}</td>
            <td>${getActiveLeaseCount(c)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <h4 style="margin:14px 0 4px;">سجل تفويضات العمل دون اتصال (${leases.length})</h4>
      <table>
        <thead><tr><th>المعرّف</th><th>الفرع</th><th>الجهاز</th><th>النطاق</th><th>الإصدار</th><th>الانتهاء</th><th>التلميح</th><th>الحالة</th></tr></thead>
        <tbody>
          ${leases.map(l => `<tr>
            <td class="m6a-ltr">${esc(l.lease_id)}</td>
            <td>${esc(l.branch_name)}</td>
            <td class="m6a-ltr">${esc(l.device_id)}</td>
            <td class="m6a-ltr">${esc(l.scope)}</td>
            <td class="m6a-ltr">${esc(formatDateTimeAr(l.issued_at))}</td>
            <td class="m6a-ltr">${esc(formatDateTimeAr(l.expires_at))}</td>
            <td class="m6a-ltr">${esc(maskTokenHint(l.token_hint))}</td>
            <td>${esc(l.effective_state)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    `;
    P6.print.renderPrintSheet('تقرير نمط التشغيل والربط الشامل', 'شاشة #44 — إعدادات نمط التشغيل والربط', body);
  }

  // =========================================================================
  // Live Connection Tests
  // =========================================================================
  async function runSinglePing(cfg, rerender) {
    setNotice('info', `جاري اختبار الاتصال الحي لفرع ${cfg.branch_name}...`);
    rerender();
    const res = await P6.runtime.testConnection(cfg.unit_id);
    if (res && res.ok) {
      state.lastGlobalPing = { latencyMs: res.latencyMs, at: P6.util.nowIso(), unit_id: cfg.unit_id };
      setNotice('ok', `نجح اختبار الاتصال لفرع ${cfg.branch_name} (${res.latencyMs} ms — المصدر: ${res.source === 'live-server' ? 'خادم حي' : 'محلي'}).`);
    } else {
      setNotice('err', `فشل اختبار الاتصال لفرع ${cfg.branch_name}: ${(res && res.error) || 'تعذر الوصول'}`);
    }
    rerender();
  }

  async function runGlobalPing(configs, rerender) {
    if (state.testing) return;
    state.testing = true;
    setNotice('info', 'جاري تنفيذ اختبار الاتصال العام لجميع الفروع...');
    rerender();
    let okCount = 0;
    let lastMs = null;
    for (const cfg of configs) {
      const res = await P6.runtime.testConnection(cfg.unit_id);
      if (res && res.ok) {
        okCount++;
        lastMs = res.latencyMs;
      }
    }
    state.testing = false;
    state.lastGlobalPing = { latencyMs: lastMs, at: P6.util.nowIso(), unit_id: 'ALL' };
    setNotice(okCount === configs.length ? 'ok' : 'warn',
      `اكتمل اختبار الاتصال العام: ${okCount} من ${configs.length} فرع مستجيب${lastMs != null ? ` (آخر زمن: ${lastMs} ms)` : ''}.`);
    rerender();
  }

  // =========================================================================
  // Main Render
  // =========================================================================
  function render(mount) {
    if (!mount) return;
    injectStyles();
    P6.ui.injectBaseStyles();

    const rerender = () => render(mount);
    const configs = getAllConfigs();
    const allLeases = getAllLeases(configs);
    const filteredConfigs = filterConfigs(configs);
    const filteredLeases = filterLeases(allLeases);

    const effectiveMode = P6.runtime.getEffectiveMode();
    const effectiveModeMeta = MODE_META[effectiveMode] || { short: effectiveMode, tone: 'muted', desc: '' };

    const onlineCount = configs.filter(c => c.branch_link_status === 'ONLINE').length;
    const degradedCount = configs.filter(c => c.branch_link_status === 'DEGRADED').length;
    const offlineCount = configs.filter(c => (c.branch_link_status || 'OFFLINE') === 'OFFLINE').length;
    const activeLeasesCount = allLeases.filter(l => l.effective_state === 'ACTIVE').length;
    const revokedLeasesCount = allLeases.filter(l => l.effective_state === 'REVOKED').length;
    const expiredLeasesCount = allLeases.filter(l => l.effective_state === 'EXPIRED').length;
    const pingInfo = computeLastPingLatency(configs);

    const noticeHtml = state.notice ? `
      <div class="m6b-notice m6b-notice-${esc(state.notice.tone)}" role="status">
        <span>${esc(state.notice.message)}</span>
        <button type="button" class="m6b-notice-close" id="m6bNoticeClose" aria-label="إغلاق">✕</button>
      </div>
    ` : '';

    mount.innerHTML = `
      <div class="m6b-wrap">
        <div class="m6b-head">
          <div class="m6b-title-block">
            <h1 class="m6b-title">
              <span class="m6b-num">#44</span>
              إعدادات نمط التشغيل والربط
            </h1>
            <div class="m6b-sub">إدارة أنماط تشغيل الفروع، فحص الاتصال الحي، وضبط تفويضات العمل دون اتصال (Offline Leases).</div>
          </div>
          <div class="m6a-actions">
            <button type="button" class="m6a-btn" id="m6bGlobalPingBtn" ${state.testing ? 'disabled' : ''}>
              ${state.testing ? 'جاري الاختبار...' : 'اختبار الاتصال العام'}
            </button>
            <button type="button" class="m6a-btn m6a-btn-primary" id="m6bTopIssueLeaseBtn">إصدار تفويض أوفلاين</button>
            <button type="button" class="m6a-btn" id="m6bTopPrintBtn">طباعة تقرير الربط A4</button>
          </div>
        </div>

        ${noticeHtml}

        <div class="m6a-kpis">
          ${P6.ui.kpiCard(
            'نمط التشغيل الفعّال',
            effectiveModeMeta.short,
            effectiveModeMeta.desc || 'النواة v1.2.4',
            effectiveModeMeta.tone === 'err' ? 'err' : (effectiveModeMeta.tone === 'warn' ? 'warn' : 'ok')
          )}
          ${P6.ui.kpiCard(
            'حالة ربط الفروع',
            `${onlineCount} / ${configs.length}`,
            `متصل: ${onlineCount} · متذبذب: ${degradedCount} · غير متصل: ${offlineCount}`,
            offlineCount > 0 ? 'warn' : 'ok'
          )}
          ${P6.ui.kpiCard(
            'التفويضات النشطة (Offline Leases)',
            String(activeLeasesCount),
            `منتهي: ${expiredLeasesCount} · مسحوب: ${revokedLeasesCount}`,
            activeLeasesCount > 0 ? 'ok' : ''
          )}
          ${P6.ui.kpiCard(
            'آخر زمن استجابة للخادم',
            pingInfo.latencyMs != null ? `${pingInfo.latencyMs} ms` : '—',
            pingInfo.at ? `آخر فحص: ${formatDateTimeAr(pingInfo.at)}` : 'لم يُنفذ فحص بعد',
            pingInfo.latencyMs == null ? '' : (pingInfo.latencyMs > 300 ? 'warn' : 'ok')
          )}
        </div>

        <div class="m6b-filters">
          ${P6.ui.dropdownHtml('branch', BRANCH_FILTER_OPTIONS, state.branch, 'الفرع')}
          ${P6.ui.dropdownHtml('linkStatus', LINK_FILTER_OPTIONS, state.linkStatus, 'حالة الربط')}
          <div class="m6b-search-wrap">
            <input type="text" class="m6a-input" id="m6bSearchInput" value="${esc(state.q)}" placeholder="بحث بالفرع، عنوان الخادم، الجهاز، معرّف التفويض...">
          </div>
          ${(state.branch !== 'ALL' || state.linkStatus !== 'ALL' || state.q) ? `<button type="button" class="m6a-btn m6a-btn-sm" id="m6bResetFiltersBtn">مسح الفلاتر</button>` : ''}
        </div>

        <div class="m6a-card">
          <div class="m6a-card-head">
            <h2 class="m6a-card-title">إعدادات تشغيل وربط الفروع</h2>
            <span class="m6b-section-meta">المعروض: ${filteredConfigs.length} من ${configs.length}</span>
          </div>
          ${filteredConfigs.length ? `
            <div class="m6a-table-wrap">
              <table class="m6a-table">
                <thead>
                  <tr>
                    <th>الفرع</th>
                    <th>نمط التشغيل</th>
                    <th>عنوان الخادم (Server URL)</th>
                    <th>حالة الربط</th>
                    <th>فاصل المزامنة</th>
                    <th>زمن الاستجابة / آخر فحص</th>
                    <th>التفويضات النشطة</th>
                    <th style="width:52px;text-align:center;">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredConfigs.map(cfg => {
                    const mInfo = MODE_META[cfg.mode] || { short: cfg.mode, tone: 'muted' };
                    const lInfo = LINK_META[cfg.branch_link_status] || { label: cfg.branch_link_status || 'OFFLINE', tone: 'muted' };
                    const activeCount = getActiveLeaseCount(cfg);
                    const pendingCount = getPendingCount(cfg.unit_id);
                    return `
                      <tr>
                        <td>
                          <div class="m6b-branch-cell">
                            <span class="m6b-branch-name" data-m6b-branch-open="${esc(cfg.unit_id)}">${esc(cfg.branch_name)}</span>
                            <span class="m6b-branch-code m6a-ltr">${esc(cfg.unit_id)}${pendingCount > 0 ? ` · ⚠ ${pendingCount} معلق` : ''}</span>
                          </div>
                        </td>
                        <td>${P6.ui.badge(mInfo.short, mInfo.tone)}</td>
                        <td><span class="m6a-ltr m6b-url" title="${esc(cfg.server_url || '')}">${esc(cfg.server_url || '—')}</span></td>
                        <td>${P6.ui.badge(lInfo.label, lInfo.tone)}</td>
                        <td>${esc(cfg.sync_interval_sec || 0)} ثانية</td>
                        <td>
                          <div class="m6b-ping-cell">
                            <span class="m6b-ping-ms m6a-ltr">${cfg.last_latency_ms != null ? `${cfg.last_latency_ms} ms` : '—'}</span>
                            <span class="m6b-ping-ts m6a-ltr">${esc(formatDateTimeAr(cfg.last_ping_at))}</span>
                          </div>
                        </td>
                        <td>
                          <span class="m6b-count-pill ${activeCount > 0 ? 'm6b-count-ok' : 'm6b-count-muted'}">${activeCount}</span>
                        </td>
                        <td style="text-align:center;">
                          <button type="button" class="m6a-kebab-btn" data-m6b-branch-kebab="${esc(cfg.unit_id)}" aria-label="قائمة إجراءات الفرع">⋮</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          ` : P6.ui.emptyState('لا توجد فروع مطابقة لمعايير البحث أو التصفية.')}
        </div>

        <div class="m6a-card">
          <div class="m6a-card-head">
            <h2 class="m6a-card-title">سجل تفويضات العمل دون اتصال (Offline Leases)</h2>
            <span class="m6b-section-meta">المعروض: ${filteredLeases.length} من ${allLeases.length}</span>
          </div>
          ${filteredLeases.length ? `
            <div class="m6a-table-wrap">
              <table class="m6a-table">
                <thead>
                  <tr>
                    <th>معرّف التفويض</th>
                    <th>الفرع</th>
                    <th>معرّف الجهاز</th>
                    <th>النطاق (Scope)</th>
                    <th>تاريخ الإصدار</th>
                    <th>تاريخ الانتهاء</th>
                    <th>رمز التلميح</th>
                    <th>الحالة</th>
                    <th style="width:52px;text-align:center;">إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredLeases.map(l => {
                    const st = LEASE_STATE_META[l.effective_state] || { label: l.effective_state, tone: 'muted' };
                    return `
                      <tr>
                        <td><button type="button" class="m6b-link-btn m6a-ltr" data-m6b-lease-open="${esc(l.lease_id)}">${esc(l.lease_id)}</button></td>
                        <td>${esc(l.branch_name)}</td>
                        <td class="m6a-ltr">${esc(l.device_id)}</td>
                        <td class="m6a-ltr">${esc(scopeLabel(l.scope))}</td>
                        <td class="m6a-ltr">${esc(formatDateTimeAr(l.issued_at))}</td>
                        <td class="m6a-ltr">${esc(formatDateTimeAr(l.expires_at))}</td>
                        <td><span class="m6a-ltr m6b-token">${esc(maskTokenHint(l.token_hint))}</span></td>
                        <td>${P6.ui.badge(st.label, st.tone)}</td>
                        <td style="text-align:center;">
                          <button type="button" class="m6a-kebab-btn" data-m6b-lease-kebab="${esc(l.lease_id)}" aria-label="قائمة إجراءات التفويض">⋮</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          ` : P6.ui.emptyState('لا توجد تفويضات عمل دون اتصال مطابقة حالياً.')}
        </div>
      </div>
    `;

    // Notice dismiss
    const closeNotice = mount.querySelector('#m6bNoticeClose');
    if (closeNotice) {
      closeNotice.addEventListener('click', () => {
        state.notice = null;
        rerender();
      });
    }

    // Top action bar
    const globalPingBtn = mount.querySelector('#m6bGlobalPingBtn');
    if (globalPingBtn) globalPingBtn.addEventListener('click', () => runGlobalPing(configs, rerender));
    const topIssueLeaseBtn = mount.querySelector('#m6bTopIssueLeaseBtn');
    if (topIssueLeaseBtn) topIssueLeaseBtn.addEventListener('click', () => openIssueLeaseModal(state.branch, rerender));
    const topPrintBtn = mount.querySelector('#m6bTopPrintBtn');
    if (topPrintBtn) topPrintBtn.addEventListener('click', () => printSummaryReport(filteredConfigs, filteredLeases));

    // Filters
    P6.ui.bindDropdowns(mount, (name, val) => {
      if (name === 'branch') state.branch = val;
      else if (name === 'linkStatus') state.linkStatus = val;
      rerender();
    });

    const searchInput = mount.querySelector('#m6bSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.q = searchInput.value;
        const pos = searchInput.selectionStart;
        rerender();
        const nextInput = mount.querySelector('#m6bSearchInput');
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(pos, pos); } catch (_) {}
        }
      });
    }

    const resetBtn = mount.querySelector('#m6bResetFiltersBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state.branch = 'ALL';
        state.linkStatus = 'ALL';
        state.q = '';
        rerender();
      });
    }

    // Branch name click -> details drawer
    mount.querySelectorAll('[data-m6b-branch-open]').forEach(el => {
      el.addEventListener('click', () => {
        const unitId = el.getAttribute('data-m6b-branch-open');
        const cfg = configs.find(c => c.unit_id === unitId);
        if (cfg) openBranchDrawer(cfg, rerender);
      });
    });

    // Branch kebab menu
    mount.querySelectorAll('[data-m6b-branch-kebab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const unitId = btn.getAttribute('data-m6b-branch-kebab');
        const cfg = configs.find(c => c.unit_id === unitId);
        if (!cfg) return;
        P6.ui.openKebab(btn, [
          { label: 'اختبار الاتصال الحي', onClick: () => runSinglePing(cfg, rerender) },
          { label: 'تبديل نمط التشغيل', onClick: () => openModeSwitchModal(cfg, rerender) },
          { label: 'إصدار تفويض عمل دون اتصال', onClick: () => openIssueLeaseModal(cfg.unit_id, rerender) },
          { label: 'تعديل عنوان الخادم وفاصل المزامنة', onClick: () => openEditConfigModal(cfg, rerender) },
          { label: 'عرض التفاصيل', onClick: () => openBranchDrawer(cfg, rerender) },
          { label: 'طباعة بطاقة ربط الفرع A4', onClick: () => printBranchCard(cfg) }
        ]);
      });
    });

    // Lease ID click -> details drawer
    mount.querySelectorAll('[data-m6b-lease-open]').forEach(el => {
      el.addEventListener('click', () => {
        const leaseId = el.getAttribute('data-m6b-lease-open');
        const lease = allLeases.find(l => l.lease_id === leaseId);
        if (lease) openLeaseDrawer(lease, rerender);
      });
    });

    // Lease kebab menu
    mount.querySelectorAll('[data-m6b-lease-kebab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const leaseId = btn.getAttribute('data-m6b-lease-kebab');
        const lease = allLeases.find(l => l.lease_id === leaseId);
        if (!lease) return;
        const alreadyRevoked = lease.effective_state === 'REVOKED';
        P6.ui.openKebab(btn, [
          { label: 'عرض تفاصيل التفويض', onClick: () => openLeaseDrawer(lease, rerender) },
          {
            label: alreadyRevoked ? 'التفويض مسحوب مسبقاً' : 'سحب التفويض فوراً (REVOKE)',
            danger: !alreadyRevoked,
            disabled: alreadyRevoked,
            onClick: () => openRevokeLeaseModal(lease, rerender)
          }
        ]);
      });
    });
  }

  if (bus && typeof bus.on === 'function') {
    bus.on('runtime:changed', () => {
      const mount = typeof document !== 'undefined' ? document.querySelector('[data-screen="runtime-mode"]') : null;
      if (mount) render(mount);
    });
  }

  API.registerScreen(SCREEN_ID, render);
})(window);
