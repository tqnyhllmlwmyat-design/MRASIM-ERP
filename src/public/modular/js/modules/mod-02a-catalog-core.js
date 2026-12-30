(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  if (!API || !REG) return;

  /* =========================================================================
   * 1. SCOPED STYLESHEET (Catalog V46.3 Craft Harmonized with Core v1.2.1)
   * ========================================================================= */
  const STYLE_ID = 'mrasim-mod-02a-style';
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m2a-wrap { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 100%; }
      .m2a-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      .m2a-kpi-grid.is-5 { grid-template-columns: repeat(5, minmax(0, 1fr)); }
      .m2a-kpi {
        position: relative; background: var(--surface); border: 1px solid var(--border);
        border-radius: 10px; padding: 11px 14px; box-shadow: var(--shadow-sm);
        display: flex; flex-direction: column; gap: 3px; min-width: 0; overflow: hidden;
      }
      .m2a-kpi::before { content: ""; position: absolute; top: 0; right: 0; left: 0; height: 3px; background: var(--emerald-700); }
      .m2a-kpi.is-gold::before { background: var(--gold-500); }
      .m2a-kpi.is-ok::before { background: #198754; }
      .m2a-kpi.is-warn::before { background: #c58a17; }
      .m2a-kpi.is-info::before { background: #1d6fa5; }
      .m2a-kpi-label { font-size: 11.5px; color: var(--ink-500); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .m2a-kpi-val { font-size: 20px; font-weight: 800; color: var(--emerald-900); font-variant-numeric: tabular-nums; line-height: 1.25; }
      .m2a-kpi-meta { font-size: 11px; color: var(--ink-500); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

      .m2a-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: start; }
      .m2a-panel { background: var(--surface); border: 1px solid var(--border); border-radius: 13px; box-shadow: var(--shadow-sm); overflow: hidden; min-width: 0; }
      .m2a-panel-head {
        padding: 11px 15px; border-bottom: 1px solid var(--border); background: var(--surface-subtle);
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }
      .m2a-panel-title { font-size: 13.5px; font-weight: 800; color: var(--emerald-900); }
      .m2a-panel-sub { font-size: 11px; color: var(--ink-500); font-weight: 600; }
      .m2a-panel-body { padding: 13px 15px; display: flex; flex-direction: column; gap: 10px; }

      .m2a-bar-row { display: flex; flex-direction: column; gap: 4px; }
      .m2a-bar-top { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 700; color: var(--ink-900); }
      .m2a-bar-track { height: 7px; border-radius: 999px; background: #e8efeb; overflow: hidden; }
      .m2a-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--emerald-700), var(--gold-500)); }

      .m2a-cat-chips { display: flex; flex-wrap: wrap; gap: 7px; }
      .m2a-cat-chip {
        display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px;
        background: var(--emerald-50); border: 1px solid #c9dcd2; color: var(--emerald-900);
        font-size: 11.5px; font-weight: 700;
      }
      .m2a-cat-del {
        width: 17px; height: 17px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
        font-size: 12px; color: var(--ink-500); background: rgba(12,36,29,0.06);
      }
      .m2a-cat-del:hover { background: var(--danger-100); color: var(--danger-700); }

      .m2a-toolbar {
        background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
        padding: 10px 12px; display: flex; align-items: center; justify-content: space-between;
        gap: 10px; flex-wrap: wrap; box-shadow: var(--shadow-sm);
      }
      .m2a-toolbar-right, .m2a-toolbar-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .m2a-toolbar-right { flex: 1; min-width: 240px; }
      .m2a-search-box { position: relative; flex: 1; min-width: 190px; max-width: 320px; }
      .m2a-search-box input {
        width: 100%; height: 36px; padding: 0 34px 0 12px; border-radius: 9px;
        background: #f5f9f7; border: 1.5px solid #b6cabf; color: #081813;
        font-size: 12.5px; font-weight: 600; outline: none;
      }
      .m2a-search-box input::placeholder { color: #8aa298; font-weight: 400; }
      .m2a-search-box input:focus { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.14); }
      .m2a-search-icon { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); color: #6b847a; pointer-events: none; display: inline-flex; }

      .m2a-table-wrap { width: 100%; overflow-x: hidden; border-radius: 12px; }
      .m2a-table { width: 100%; border-collapse: collapse; table-layout: auto; font-size: 12px; }
      .m2a-table th {
        padding: 9px 10px; font-size: 11px; font-weight: 800; color: var(--ink-700);
        background: var(--surface-subtle); border-bottom: 1px solid var(--border);
        text-align: right; white-space: nowrap;
      }
      .m2a-table td { padding: 8px 10px; border-bottom: 1px solid #edf2ee; vertical-align: middle; color: var(--ink-900); }
      .m2a-table tbody tr:hover { background: #eef6f2; }
      .m2a-cell-main { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .m2a-cell-text { min-width: 0; overflow: hidden; display: flex; flex-direction: column; gap: 1px; }
      .m2a-cell-name { font-size: 12.5px; font-weight: 800; color: var(--emerald-900); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 215px; }
      .m2a-cell-sub { font-size: 11px; color: var(--ink-500); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 215px; }
      .m2a-code-chip {
        display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 6px;
        background: var(--emerald-50); border: 1px solid #cde0d6; color: var(--emerald-900);
        font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; font-weight: 800; white-space: nowrap;
      }
      .m2a-mono { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; direction: ltr; text-align: left; }
      .m2a-badge-ok { background: #e6f6ee; color: #136c42; border: 1px solid #b4e2cb; }
      .m2a-badge-warn { background: #fdf5e4; color: #946200; border: 1px solid #edd39c; }
      .m2a-badge-err { background: #fdecec; color: #b42318; border: 1px solid #f5bcbc; }
      .m2a-badge-info { background: #e8f3fb; color: #155a8a; border: 1px solid #bad8f0; }

      /* Duration Widget (Catalog V46.3) */
      .m2a-dur-box {
        background: #f5f9f7; border: 1.5px solid #b6cabf; border-radius: 9px; padding: 8px 10px;
        display: flex; flex-direction: column; gap: 7px;
      }
      .m2a-dur-inputs { display: flex; align-items: center; gap: 8px; }
      .m2a-dur-inputs input {
        width: 68px; height: 32px; border-radius: 7px; border: 1px solid #b6cabf; background: #ffffff;
        text-align: center; font-weight: 800; color: #081813; font-size: 12.5px;
      }
      .m2a-dur-presets { display: flex; gap: 5px; flex-wrap: wrap; }
      .m2a-dur-chip {
        padding: 2px 8px; border-radius: 6px; border: 1px solid #c9dcd2; background: #ffffff;
        font-size: 11px; font-weight: 700; color: var(--emerald-900);
      }
      .m2a-dur-chip:hover { background: var(--emerald-800); color: #ffffff; border-color: var(--emerald-900); }

      /* Form Controls, Custom Select, Toggle, Kebab & Smart Modal (V46.3) */
      .m2a-fg-12 { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 10px 12px; align-items: start; }
      .m2a-c-3 { grid-column: span 3; }
      .m2a-c-4 { grid-column: span 4; }
      .m2a-c-6 { grid-column: span 6; }
      .m2a-c-8 { grid-column: span 8; }
      .m2a-c-12 { grid-column: span 12; }
      .m2a-sec-div {
        grid-column: span 12; font-size: 12px; font-weight: 800; color: var(--emerald-800);
        padding: 6px 0 4px; border-bottom: 1px solid var(--border); margin-top: 2px;
      }
      .m2a-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .m2a-label { font-size: 12px; font-weight: 800; color: #0c3529; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .m2a-req { color: var(--danger-700); margin-right: 2px; }
      .m2a-hint { font-size: 10.5px; font-weight: 600; color: #6b847a; }
      .m2a-input, .m2a-textarea {
        width: 100%; border-radius: 8px; background: #f5f9f7; border: 1.5px solid #b6cabf;
        color: #081813; font-size: 12.5px; font-weight: 600; outline: none;
      }
      .m2a-input { height: 37px; padding: 0 11px; }
      .m2a-textarea { padding: 8px 11px; min-height: 68px; resize: vertical; line-height: 1.5; }
      .m2a-input:focus, .m2a-textarea:focus { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.16); }
      .m2a-input[readonly], .m2a-input[disabled] { background: #edf2ef; color: #4e665c; cursor: not-allowed; }

      .m2a-select { position: relative; width: 100%; }
      .m2a-select-trigger {
        width: 100%; height: 37px; padding: 0 11px; border-radius: 8px;
        background: #f5f9f7; border: 1.5px solid #b6cabf; color: #081813;
        font-size: 12.5px; font-weight: 700; display: flex; align-items: center; justify-content: space-between; gap: 8px; text-align: right;
      }
      .m2a-select.is-open .m2a-select-trigger { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.16); }
      .m2a-select-trigger:disabled { background: #edf2ef; color: #5b7167; cursor: not-allowed; }
      .m2a-select-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .m2a-select-caret { font-size: 11px; color: var(--emerald-800); transition: transform 150ms ease; }
      .m2a-select.is-open .m2a-select-caret { transform: rotate(180deg); }
      .m2a-select-menu {
        position: absolute; top: calc(100% + 5px); right: 0; min-width: 100%; max-width: 340px;
        max-height: 240px; overflow-y: auto; z-index: 255; display: none; flex-direction: column; gap: 2px;
        background: #ffffff; border: 1px solid var(--border-strong); border-radius: 10px; padding: 5px;
        box-shadow: 0 14px 36px rgba(9, 33, 27, 0.2), 0 0 0 1px rgba(13, 47, 38, 0.1);
      }
      .m2a-select.is-open .m2a-select-menu { display: flex; }
      .m2a-select-opt {
        width: 100%; padding: 8px 10px; border-radius: 7px; text-align: right;
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        font-size: 12.5px; font-weight: 700; color: var(--ink-900);
      }
      .m2a-select-opt:hover { background: var(--emerald-50); color: var(--emerald-800); }
      .m2a-select-opt.is-selected { background: var(--emerald-100); color: var(--emerald-900); }
      .m2a-select-opt-sub { font-size: 10.5px; font-weight: 600; color: var(--ink-500); display: block; }

      .m2a-switch-row {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 9px 12px; border-radius: 9px; border: 1px solid var(--border); background: var(--surface-subtle);
      }
      .m2a-toggle {
        position: relative; width: 44px; height: 24px; border-radius: 999px; flex-shrink: 0;
        background: #c7d4ce; border: 1px solid #aebfb7; transition: all 160ms ease;
      }
      .m2a-toggle::after {
        content: ""; position: absolute; top: 2px; right: 2px; width: 18px; height: 18px;
        border-radius: 50%; background: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.2); transition: transform 160ms ease;
      }
      .m2a-toggle.is-on { background: var(--emerald-700); border-color: var(--emerald-800); }
      .m2a-toggle.is-on::after { transform: translateX(-20px); }
      .m2a-toggle:disabled { opacity: 0.55; cursor: not-allowed; }

      .m2a-field-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
      .m2a-field-chip {
        display: flex; align-items: center; justify-content: space-between; gap: 6px;
        padding: 7px 10px; border-radius: 8px; border: 1.5px solid #cbd9d2; background: #f6faf8;
        font-size: 11.5px; font-weight: 700; color: var(--ink-700);
      }
      .m2a-field-chip.is-on { background: var(--emerald-800); border-color: var(--emerald-900); color: #ffffff; }

      .m2a-kebab-btn {
        width: 28px; height: 28px; border-radius: 7px; border: 1px solid var(--border-strong);
        background: #ffffff; color: var(--emerald-900); display: inline-flex; align-items: center; justify-content: center;
      }
      .m2a-kebab-btn:hover, .m2a-kebab-btn.is-open { background: var(--emerald-800); border-color: var(--emerald-900); color: var(--gold-400); }
      .m2a-kebab-float {
        position: fixed; z-index: 275; display: none; flex-direction: column; gap: 3px;
        min-width: 185px; padding: 6px; background: #ffffff; border: 1px solid var(--border-strong);
        border-radius: 10px; box-shadow: 0 14px 36px rgba(9, 33, 27, 0.22);
      }
      .m2a-kebab-float.is-open { display: flex; }
      .m2a-kebab-item {
        width: 100%; padding: 7px 10px; border-radius: 7px; font-size: 12px; font-weight: 700;
        color: var(--ink-900); display: flex; align-items: center; gap: 8px; text-align: right;
      }
      .m2a-kebab-item:hover { background: var(--emerald-50); color: var(--emerald-800); }
      .m2a-kebab-item.is-gold:hover { background: var(--gold-100); color: #7a580e; }
      .m2a-kebab-item.is-danger { color: var(--danger-700); }
      .m2a-kebab-item.is-danger:hover { background: var(--danger-100); }

      .m2a-modal-backdrop {
        position: fixed; inset: 0; background: rgba(7, 25, 20, 0.62); backdrop-filter: blur(3px);
        z-index: 235; display: none; align-items: center; justify-content: center; padding: 16px;
      }
      .m2a-modal-backdrop.is-open { display: flex; }
      .m2a-modal-win {
        width: 100%; max-width: 820px; max-height: calc(100dvh - 34px); background: #ffffff;
        border-radius: 13px; border: 1px solid rgba(197, 159, 99, 0.52);
        box-shadow: 0 22px 60px rgba(7, 25, 20, 0.36); display: flex; flex-direction: column; overflow: hidden;
      }
      .m2a-modal-win.is-sm { max-width: 520px; }
      .m2a-modal-win.is-shake { animation: m2aShake 280ms ease; }
      .m2a-modal-head {
        padding: 13px 18px; background: linear-gradient(90deg, #081e18, #0d2f26 50%, #144235);
        color: #f7fbf9; display: flex; align-items: center; justify-content: space-between; gap: 12px;
      }
      .m2a-modal-head h3 { font-size: 15px; font-weight: 800; margin: 0; }
      .m2a-modal-head-sub { font-size: 11px; color: #c7ddd3; font-weight: 600; }
      .m2a-modal-x {
        width: 30px; height: 30px; border-radius: 8px; background: rgba(255,255,255,0.1);
        color: #ffffff; border: 1px solid rgba(255,255,255,0.18); display: inline-flex; align-items: center; justify-content: center; font-size: 16px;
      }
      .m2a-modal-body { padding: 16px 18px; overflow-y: auto; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 12px; }
      .m2a-modal-foot {
        padding: 11px 18px; border-top: 1px solid var(--border); background: var(--surface-subtle);
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }
      .m2a-err-banner {
        display: none; background: var(--danger-100); border: 1px solid #f5bcbc; color: var(--danger-700);
        border-radius: 9px; padding: 10px 13px; font-size: 12.5px; font-weight: 700; line-height: 1.55;
      }
      .m2a-err-banner.is-show { display: block; }
      .m2a-dirty-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--gold-500); display: inline-block; }

      @keyframes m2aShake {
        0%, 100% { transform: translateX(0); }
        25% { transform: translateX(-6px); }
        50% { transform: translateX(6px); }
        75% { transform: translateX(-3px); }
      }
      @media (max-width: 1160px) {
        .m2a-kpi-grid, .m2a-kpi-grid.is-5 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .m2a-grid-2 { grid-template-columns: 1fr; }
        .m2a-cell-name, .m2a-cell-sub { max-width: 155px; }
      }
      @media (max-width: 720px) {
        .m2a-c-3, .m2a-c-4, .m2a-c-6, .m2a-c-8 { grid-column: span 12; }
        .m2a-field-grid { grid-template-columns: 1fr; }
        .m2a-hide-sm { display: none; }
      }
      @media (max-width: 520px) {
        .m2a-kpi-grid, .m2a-kpi-grid.is-5 { grid-template-columns: 1fr; }
        .m2a-hide-xs { display: none; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. CONSTANTS, VALIDATORS & UNIFIED DB HYDRATION
   * ========================================================================= */
  const KIND_LABELS = {
    HALL: 'قاعة رئيسية',
    HALL_SECTION: 'جناح / قسم قاعة',
    EXCLUSIVE_ASSET: 'مورد حصري',
    SERVICE: 'خدمة مناسبات',
    AMENITY: 'إضافة تكميلية'
  };
  const PRICE_UNIT_LABELS = { FIXED: 'ثابت للمناسبة', HOUR: 'بالساعة', ITEM: 'للوحدة / القطعة' };
  const STATE_META = {
    ACTIVE: { label: 'نشط', cls: 'm2a-badge-ok' },
    DRAFT: { label: 'مسودة', cls: 'pill-gold' },
    INACTIVE: { label: 'موقوف', cls: 'm2a-badge-warn' },
    ARCHIVED: { label: 'مؤرشف', cls: 'm2a-badge-err' }
  };
  const BEHAVIOR_LABELS = {
    SPACE: 'مكان رئيسي (قاعة)',
    SUB_SPACE: 'جناح تابع لقاعة',
    EXCLUSIVE_RESOURCE: 'مورد حصري',
    SERVICE_ADDON: 'خدمة / إضافة',
    BUNDLE: 'باقة / عرض مجمّع'
  };
  const BEHAVIOR_TO_KIND = {
    SPACE: 'HALL',
    SUB_SPACE: 'HALL_SECTION',
    EXCLUSIVE_RESOURCE: 'EXCLUSIVE_ASSET',
    SERVICE_ADDON: 'SERVICE',
    BUNDLE: 'SERVICE'
  };
  const DYNAMIC_FIELDS = [
    { key: 'capacity', label: 'السعة الاستيعابية' },
    { key: 'area_layout', label: 'المساحة والتوزيع' },
    { key: 'parent_hall', label: 'ربط بقاعة أم' },
    { key: 'prep_time', label: 'وقت التجهيز / التنظيف' },
    { key: 'location', label: 'الموقع الداخلي' },
    { key: 'stock_qty', label: 'المخزون والوحدات' },
    { key: 'service_ops', label: 'الطاقم ومدة الخدمة' },
    { key: 'amenity_order', label: 'حدود الطلب والتوريد' },
    { key: 'bundle_items', label: 'مكونات الباقة' },
    { key: 'compatible_halls', label: 'توافق القاعات' }
  ];

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function nowIso() { return new Date().toISOString(); }
  function uid(prefix) { return prefix + '-' + Math.random().toString(16).slice(2, 8).toUpperCase(); }

  function formatMoney(val, cur) {
    const n = Number(val || 0);
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + (cur || 'YER-OLD');
  }

  function formatDurationAr(mins) {
    const m = Math.max(0, parseInt(mins || 0, 10));
    if (m === 0) return 'بدون';
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h && r) return `${h} س ${r} د`;
    if (h) return `${h} س`;
    return `${r} د`;
  }

  function validateLabel(val, maxLen, required) {
    const s = String(val == null ? '' : val).trim();
    if (!s) {
      if (required) throw new Error(`أدخل نصاً صالحاً لا يتجاوز ${maxLen} حرفاً.`);
      return '';
    }
    if (s.length > maxLen || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)) {
      throw new Error(`أدخل نصاً صالحاً لا يتجاوز ${maxLen} حرفاً.`);
    }
    return s;
  }

  function validateBoundedInt(raw, min, max) {
    const s = String(raw == null ? '' : raw).trim();
    if (!/^-?\d+$/.test(s)) throw new Error('القيمة العددية خارج النطاق المسموح.');
    const n = parseInt(s, 10);
    if (!Number.isFinite(n) || n < min || n > max) throw new Error('القيمة العددية خارج النطاق المسموح.');
    return n;
  }

  function validateDecimal(raw, max) {
    const s = String(raw == null || raw === '' ? '0' : raw).trim();
    if (!/^\d{1,12}(?:\.\d{1,4})?$/.test(s)) throw new Error('أدخل مبلغًا صحيحًا بالدقة المسموح بها.');
    const n = parseFloat(s);
    if (!Number.isFinite(n) || n < 0 || n > (max || 1000000000)) throw new Error('أدخل مبلغًا صحيحًا بالدقة المسموح بها.');
    return n;
  }

  function validateItemCode(raw, prefix) {
    let c = String(raw == null ? '' : raw).trim().toUpperCase();
    if (!c) c = (prefix || 'IT') + '-' + Math.random().toString(16).slice(2, 8).toUpperCase();
    if (c.length > 31 || !/^[A-Z0-9]{1,12}[A-Z0-9_-]{0,19}$/.test(c)) {
      throw new Error('الرمز يتطلب أحرفًا لاتينية أو أرقامًا.');
    }
    return c;
  }

  function getBranches() {
    const units = API.db.get('org_units');
    const branches = units.filter(u => u.unit_kind === 'BRANCH' || (!u.unit_kind && u.id !== 'ORG-ROOT'));
    return branches.map(b => ({
      id: b.id,
      code: b.unit_code || b.code || b.id,
      name: b.display_name || b.name || b.id,
      state: b.state || b.status || 'ACTIVE',
      public_listing: typeof b.public_listing === 'undefined' ? 1 : Number(b.public_listing)
    }));
  }

  function getBranchName(unitId) {
    const b = getBranches().find(x => x.id === unitId);
    return b ? b.name : unitId;
  }

  function countFutureActiveBlocks(itemId) {
    const now = nowIso();
    return API.db.get('calendar_blocks').filter(blk =>
      blk.resource_id === itemId &&
      blk.state === 'ACTIVE' &&
      (blk.block_kind === 'CONFIRMED' || blk.block_kind === 'HOLD') &&
      (!blk.busy_to || blk.busy_to > now)
    ).length;
  }

  function countActiveChildSections(hallId) {
    return API.db.get('catalog_items').filter(i =>
      i.parent_id === hallId && i.item_kind === 'HALL_SECTION' && i.state === 'ACTIVE'
    ).length;
  }

  function computePublishAudit(item) {
    const db = API.db.getAll();
    const org = (db.org_units || []).find(u => u.unit_kind === 'ORG');
    const branch = getBranches().find(b => b.id === item.unit_id);
    const reasons = [];

    const customersMod = org && org.booking_policy && org.booking_policy.modules
      ? Boolean(org.booking_policy.modules.customers)
      : !(db.meta && db.meta.modulesEnabled && db.meta.modulesEnabled.customers === false);
    const orgPublic = org ? Number(org.public_listing) === 1 : true;
    const branchActive = branch ? branch.state === 'ACTIVE' : true;
    const branchPublic = branch ? Number(branch.public_listing) === 1 : true;
    const itemActive = item.state === 'ACTIVE';
    const itemPublic = Number(item.is_public) === 1;

    if (!customersMod) reasons.push('بوابة العملاء معطلة');
    if (!orgPublic) reasons.push('النشر العام متوقف');
    if (!branchActive) reasons.push('الفرع غير نشط');
    if (!branchPublic) reasons.push('الفرع غير منشور');
    if (!itemActive) reasons.push('الحالة ليست نشط');
    if (!itemPublic) reasons.push('الظهور للعملاء مغلق');

    return { ok: reasons.length === 0, reasons };
  }

  function logAudit(action, target, summary) {
    const db = API.db.getAll();
    const list = Array.isArray(db.audit_events) ? db.audit_events : [];
    list.unshift({
      id: 'AUD-' + Date.now().toString(36).toUpperCase(),
      action, target, summary, actor_role: API.getState().roleId, created_at: nowIso()
    });
    db.audit_events = list.slice(0, 40);
  }

  function hydrateMod2AData() {
    if (window.MRASIM_PRODUCTION_SQL) return;
    const db = API.db.getAll();
    let changed = false;

    if (!Array.isArray(db.catalog_types) || db.catalog_types.length === 0) {
      db.catalog_types = [
        { type_id: 'HALL', name_ar: 'قاعة رئيسية', code_prefix: 'HL', base_behavior: 'SPACE', item_kind: 'HALL', is_system: true, prep_labels: ['تجهيز القاعة', 'تنظيف ما بعد الحفل'], fields: ['capacity', 'area_layout', 'prep_time', 'location'] },
        { type_id: 'HALL_SECTION', name_ar: 'جناح / قسم قاعة', code_prefix: 'SEC', base_behavior: 'SUB_SPACE', item_kind: 'HALL_SECTION', is_system: true, prep_labels: ['تجهيز الجناح', 'تنظيف الجناح'], fields: ['capacity', 'parent_hall', 'area_layout', 'prep_time', 'location'] },
        { type_id: 'EXCLUSIVE_ASSET', name_ar: 'مورد حصري', code_prefix: 'EXA', base_behavior: 'EXCLUSIVE_RESOURCE', item_kind: 'EXCLUSIVE_ASSET', is_system: true, prep_labels: ['وقت التركيب', 'وقت الفك'], fields: ['prep_time', 'location', 'stock_qty', 'compatible_halls'] },
        { type_id: 'SERVICE', name_ar: 'خدمة مناسبات', code_prefix: 'SRV', base_behavior: 'SERVICE_ADDON', item_kind: 'SERVICE', is_system: true, prep_labels: ['تحضير مسبق', 'جمع المعدات'], fields: ['service_ops', 'compatible_halls'] },
        { type_id: 'AMENITY', name_ar: 'إضافة تكميلية', code_prefix: 'AMN', base_behavior: 'SERVICE_ADDON', item_kind: 'AMENITY', is_system: true, prep_labels: ['تجهيز', 'إزالة'], fields: ['amenity_order', 'compatible_halls'] },
        { type_id: 'CUSTOM_BUFFET', name_ar: 'بوفيه وولائم', code_prefix: 'BUF', base_behavior: 'SERVICE_ADDON', item_kind: 'SERVICE', is_system: false, prep_labels: ['تجهيز البوفيه', 'رفع البوفيه'], fields: ['prep_time', 'service_ops', 'amenity_order', 'compatible_halls'] },
        { type_id: 'CUSTOM_KOSHA', name_ar: 'كوشة وديكور', code_prefix: 'KSH', base_behavior: 'EXCLUSIVE_RESOURCE', item_kind: 'EXCLUSIVE_ASSET', is_system: false, prep_labels: ['تركيب الكوشة', 'فك الديكور'], fields: ['prep_time', 'stock_qty', 'compatible_halls'] }
      ];
      changed = true;
    }

    if (!Array.isArray(db.catalog_categories) || db.catalog_categories.length === 0) {
      db.catalog_categories = [
        'ملكي فاخر', 'استقبال VIP', 'مآدب وولائم', 'حدائق ومفتوح', 'تراس خارجي',
        'قاعات عائلية', 'مؤتمرات', 'تجهيزات حصرية', 'ضيافة', 'باقات الزفاف',
        'صوتيات وإضاءة', 'بوفيه مفتوح', 'كوشة وديكور', 'تصوير وإخراج'
      ];
      changed = true;
    }

    if (!Array.isArray(db.catalog_items) || !db.catalog_items.some(i => i.item_kind === 'HALL')) {
      const branches = getBranches();
      const bSan = (branches.find(b => b.id === 'BR-SAN') || branches[0] || { id: 'BR-SAN' }).id;
      const bAdn = (branches.find(b => b.id === 'BR-ADN') || branches[1] || bSan).id;
      const bTaz = (branches.find(b => b.id === 'BR-TAZ') || branches[2] || bSan).id;

      db.catalog_items = [
        {
          id: 'HL-SAN-001', unit_id: bSan, parent_id: null, item_kind: 'HALL', item_code: 'HL-SAN-001',
          name: 'القاعة الملكية الكبرى – صنعاء', state: 'ACTIVE', is_public: 1, capacity: 1200,
          location_label: 'الدور الأرضي · البوابة الملكية', description: 'قاعة زفاف ومناسبات كبرى مجهزة بنظام صوت وإضاءة بانورامي.',
          setup_minutes: 180, cleanup_minutes: 120, base_price: 1800000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: { min_capacity: 300, area_sqm: 1620, seating_style: 'طاولات وكراسي', prep_blocks_calendar: true },
          price_rules: { category: 'ملكي فاخر', offering: '', photo: 'royal', rules: [
            { name: 'موسم عيد الفطر', effective_window: { from: '2027-03-10T00:00', to: '2027-03-20T23:59' }, unit_price: 2450000, priority: 10 },
            { name: 'ذروة الصيف', effective_window: { from: '2027-06-15T00:00', to: '2027-08-30T23:59' }, unit_price: 2150000, priority: 5 }
          ]},
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'SEC-SAN-001', unit_id: bSan, parent_id: 'HL-SAN-001', item_kind: 'HALL_SECTION', item_code: 'SEC-SAN-001',
          name: 'جناح كبار الشخصيات (VIP) – القاعة الملكية', state: 'ACTIVE', is_public: 1, capacity: 250,
          location_label: 'الجناح الشمالي · مدخل مستقل', description: 'جناح استقبال فاخر مرتبط بالقاعة الملكية مع مجلس عربي متكامل.',
          setup_minutes: 60, cleanup_minutes: 45, base_price: 550000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: { min_capacity: 60, area_sqm: 340, seating_style: 'مجلس عربي', prep_blocks_calendar: true },
          price_rules: { category: 'استقبال VIP', offering: '', photo: 'reception', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'SEC-SAN-002', unit_id: bSan, parent_id: 'HL-SAN-001', item_kind: 'HALL_SECTION', item_code: 'SEC-SAN-002',
          name: 'قسم المأدبة الشرقية – القاعة الملكية', state: 'ACTIVE', is_public: 1, capacity: 450,
          location_label: 'الجناح الشرقي · صالة البوفيه', description: 'صالة ولائم وبوفيه مفتوح متصلة مباشرة بالمطبخ المركزي.',
          setup_minutes: 90, cleanup_minutes: 60, base_price: 720000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: { min_capacity: 120, area_sqm: 610, seating_style: 'طاولات وكراسي', prep_blocks_calendar: true },
          price_rules: { category: 'مآدب وولائم', offering: '', photo: 'banquet', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'HL-ADN-001', unit_id: bAdn, parent_id: null, item_kind: 'HALL', item_code: 'HL-ADN-001',
          name: 'حديقة وقاعة الكورنيش للأفراح – عدن', state: 'ACTIVE', is_public: 1, capacity: 850,
          location_label: 'خور مكسر · الإطلالة البحرية', description: 'قاعة مفتوحة ومغطاة بإطلالة بحرية مميزة لحفلات الزفاف والمناسبات.',
          setup_minutes: 150, cleanup_minutes: 90, base_price: 1350000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: { min_capacity: 200, area_sqm: 1150, seating_style: 'مختلط', prep_blocks_calendar: true },
          price_rules: { category: 'حدائق ومفتوح', offering: '', photo: 'garden', rules: [
            { name: 'موسم عيد الأضحى', effective_window: { from: '2027-05-15T00:00', to: '2027-05-25T23:59' }, unit_price: 1850000, priority: 10 }
          ]},
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'SEC-ADN-001', unit_id: bAdn, parent_id: 'HL-ADN-001', item_kind: 'HALL_SECTION', item_code: 'SEC-ADN-001',
          name: 'تراس الاستقبال البحري – عدن', state: 'DRAFT', is_public: 0, capacity: 200,
          location_label: 'التراس الخارجي المفتوح', description: 'تراس استقبال مسائي قيد التجهيز النهائي قبل النشر.',
          setup_minutes: 60, cleanup_minutes: 45, base_price: 380000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: { min_capacity: 50, area_sqm: 270, seating_style: 'مختلط', prep_blocks_calendar: true },
          price_rules: { category: 'تراس خارجي', offering: '', photo: 'ceremony', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'HL-TAZ-001', unit_id: bTaz, parent_id: null, item_kind: 'HALL', item_code: 'HL-TAZ-001',
          name: 'قاعة تعز المركزية للمناسبات', state: 'ACTIVE', is_public: 1, capacity: 500,
          location_label: 'شارع جمال · الطابق الأول', description: 'قاعة عائلية ومؤتمرات مجهزة بتكييف مركزي ومواقف خاصة.',
          setup_minutes: 90, cleanup_minutes: 60, base_price: 820000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: { min_capacity: 125, area_sqm: 675, seating_style: 'طاولات وكراسي', prep_blocks_calendar: true },
          price_rules: { category: 'قاعات عائلية', offering: '', photo: 'hall', rules: [] },
          row_version: 1, updated_at: nowIso()
        }
      ];
      changed = true;
    }

    if (!Array.isArray(db.calendar_blocks) || db.calendar_blocks.length === 0) {
      db.calendar_blocks = [
        { id: 'BLK-2027-104', resource_id: 'HL-SAN-001', block_kind: 'CONFIRMED', state: 'ACTIVE', busy_from: '2027-01-15T14:00:00Z', busy_to: '2027-01-16T01:00:00Z', ref: 'BK-2027-104' },
        { id: 'BLK-2027-019', resource_id: 'HL-ADN-001', block_kind: 'HOLD', state: 'ACTIVE', busy_from: '2027-02-05T15:00:00Z', busy_to: '2027-02-05T23:30:00Z', ref: 'HD-2027-019' }
      ];
      changed = true;
    }

    if (changed) API.db.replaceAll(db);
  }

  /* =========================================================================
   * 3. SHARED UI PRIMITIVES (Custom Select, Duration Widget, Kebab, Smart Modal)
   * ========================================================================= */
  const KEBAB_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
  const SEARCH_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

  let kebabEl = document.getElementById('m2aKebabFloat');
  if (!kebabEl) {
    kebabEl = document.createElement('div');
    kebabEl.id = 'm2aKebabFloat';
    kebabEl.className = 'm2a-kebab-float';
    kebabEl.setAttribute('role', 'menu');
    document.body.appendChild(kebabEl);
  }
  let activeKebabBtn = null;

  function closePopovers() {
    document.querySelectorAll('.m2a-select.is-open').forEach(el => el.classList.remove('is-open'));
    if (kebabEl) kebabEl.classList.remove('is-open');
    if (activeKebabBtn) { activeKebabBtn.classList.remove('is-open'); activeKebabBtn = null; }
  }
  document.addEventListener('click', closePopovers);
  // A mobile table or browser may deliver its scroll event after the
  // action-button click. Keep a visible menu anchored instead of hiding it.
  function positionKebab() {
    if (!activeKebabBtn || !activeKebabBtn.isConnected) { closePopovers(); return; }
    const r = activeKebabBtn.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth) {
      closePopovers(); return;
    }
    const mw = kebabEl.offsetWidth || 185;
    const mh = kebabEl.offsetHeight || 120;
    let left = r.right + 6;
    if (left + mw > window.innerWidth - 10) left = r.left - mw - 6;
    left = Math.max(10, Math.min(left, window.innerWidth - mw - 10));
    const top = Math.max(10, Math.min(window.innerHeight - mh - 10, r.top + (r.height - mh) / 2));
    kebabEl.style.left = left + 'px';
    kebabEl.style.top = top + 'px';
  }
  function repositionPopovers() {
    if (activeKebabBtn && kebabEl.classList.contains('is-open')) positionKebab();
    else closePopovers();
  }
  window.addEventListener('scroll', repositionPopovers, true);
  window.addEventListener('resize', repositionPopovers);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePopovers(); });

  function openKebab(anchorBtn, actions) {
    if (activeKebabBtn === anchorBtn && kebabEl.classList.contains('is-open')) { closePopovers(); return; }
    closePopovers();
    kebabEl.innerHTML = '';
    actions.forEach(act => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'm2a-kebab-item ' + (act.cls || '');
      btn.innerHTML = `<span>${act.icon || '•'}</span><span>${esc(act.label)}</span>`;
      btn.addEventListener('click', (ev) => { ev.stopPropagation(); closePopovers(); act.onClick(); });
      kebabEl.appendChild(btn);
    });
    kebabEl.classList.add('is-open');
    anchorBtn.classList.add('is-open');
    activeKebabBtn = anchorBtn;

    positionKebab();
  }

  function createSelect({ options, value, placeholder, disabled, onChange }) {
    const wrap = document.createElement('div');
    wrap.className = 'm2a-select';
    const current = options.find(o => String(o.value) === String(value));
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'm2a-select-trigger';
    trigger.disabled = Boolean(disabled);
    trigger.innerHTML = `<span class="m2a-select-label">${esc(current ? current.label : (placeholder || 'اختر...'))}</span><span class="m2a-select-caret">▾</span>`;

    const menu = document.createElement('div');
    menu.className = 'm2a-select-menu';
    options.forEach(opt => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'm2a-select-opt' + (String(opt.value) === String(value) ? ' is-selected' : '');
      item.innerHTML = `<span><span>${esc(opt.label)}</span>${opt.sub ? `<span class="m2a-select-opt-sub">${esc(opt.sub)}</span>` : ''}</span>${String(opt.value) === String(value) ? '<span style="color:var(--emerald-700);">✓</span>' : ''}`;
      item.addEventListener('click', (ev) => {
        ev.stopPropagation();
        wrap.classList.remove('is-open');
        if (onChange) onChange(opt.value, opt);
      });
      menu.appendChild(item);
    });
    trigger.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const wasOpen = wrap.classList.contains('is-open');
      closePopovers();
      if (!wasOpen) wrap.classList.add('is-open');
    });
    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    return wrap;
  }

  function createDurationWidget(totalMins, onChange) {
    let mins = Math.max(0, Math.min(1440, parseInt(totalMins || 0, 10)));
    const box = document.createElement('div');
    box.className = 'm2a-dur-box';

    const sync = (nextMins) => {
      mins = Math.max(0, Math.min(1440, parseInt(nextMins || 0, 10)));
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      box.querySelector('.m2a-dh').value = h;
      box.querySelector('.m2a-dm').value = m;
      box.querySelector('.m2a-dpreview').textContent = `${formatDurationAr(mins)} (${mins} د)`;
      onChange(mins);
    };

    box.innerHTML = `
      <div class="m2a-dur-inputs">
        <input type="number" class="m2a-dh" min="0" max="24" value="${Math.floor(mins / 60)}" />
        <span class="m2a-hint">ساعة</span>
        <input type="number" class="m2a-dm" min="0" max="59" step="1" value="${mins % 60}" />
        <span class="m2a-hint">دقيقة</span>
        <span class="m2a-hint m2a-dpreview" style="margin-right:auto;color:var(--emerald-800);">${formatDurationAr(mins)} (${mins} د)</span>
      </div>
      <div class="m2a-dur-presets">
        ${[[0, '0'], [30, '30 د'], [60, '1 س'], [90, '1.5 س'], [120, '2 س'], [180, '3 س']].map(([v, l]) =>
          `<button type="button" class="m2a-dur-chip" data-dm="${v}">${l}</button>`
        ).join('')}
      </div>
    `;

    const hInp = box.querySelector('.m2a-dh');
    const mInp = box.querySelector('.m2a-dm');
    const recalc = () => sync((parseInt(hInp.value || 0, 10) * 60) + parseInt(mInp.value || 0, 10));
    hInp.addEventListener('input', recalc);
    mInp.addEventListener('input', recalc);
    box.querySelectorAll('[data-dm]').forEach(btn => {
      btn.addEventListener('click', () => sync(parseInt(btn.getAttribute('data-dm'), 10)));
    });
    return box;
  }

  let modalBackdrop = document.getElementById('m2aSmartModal');
  if (!modalBackdrop) {
    modalBackdrop = document.createElement('div');
    modalBackdrop.id = 'm2aSmartModal';
    modalBackdrop.className = 'm2a-modal-backdrop';
    document.body.appendChild(modalBackdrop);
  }
  let modalState = { dirty: false, isCreateEmpty: null };

  function closeModal() {
    modalBackdrop.classList.remove('is-open');
    modalBackdrop.innerHTML = '';
    modalState = { dirty: false, isCreateEmpty: null };
  }

  modalBackdrop.addEventListener('click', (ev) => {
    if (ev.target !== modalBackdrop) return;
    const canCloseClean = !modalState.dirty || (typeof modalState.isCreateEmpty === 'function' && modalState.isCreateEmpty());
    if (canCloseClean) {
      closeModal();
    } else {
      const win = modalBackdrop.querySelector('.m2a-modal-win');
      if (win) { win.classList.remove('is-shake'); void win.offsetWidth; win.classList.add('is-shake'); }
      API.toast('النافذة تحتوي على بيانات غير محفوظة — استخدم زر الإلغاء أو الحفظ.');
    }
  });

  function openModal({ title, subtitle, compact, renderBody, onSubmit, submitLabel, isCreateEmpty }) {
    modalState = { dirty: false, isCreateEmpty: isCreateEmpty || null };
    modalBackdrop.innerHTML = `
      <div class="m2a-modal-win ${compact ? 'is-sm' : ''}" role="dialog" aria-modal="true">
        <div class="m2a-modal-head">
          <div>
            <h3>${esc(title)}</h3>
            ${subtitle ? `<div class="m2a-modal-head-sub">${esc(subtitle)}</div>` : ''}
          </div>
          <button type="button" class="m2a-modal-x" id="m2aMClose">×</button>
        </div>
        <div class="m2a-modal-body" id="m2aMBody">
          <div class="m2a-err-banner" id="m2aMErr"></div>
        </div>
        <div class="m2a-modal-foot">
          <span class="m2a-hint" id="m2aMHint">النقر خارج النافذة يغلقها تلقائياً طالما لم تُعدّل البيانات.</span>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" class="btn btn-outline" id="m2aMCancel" style="height:35px;">إلغاء</button>
            ${onSubmit ? `<button type="button" class="btn btn-primary" id="m2aMSave" style="height:35px;">${esc(submitLabel || 'حفظ')}</button>` : ''}
          </div>
        </div>
      </div>
    `;
    const bodyEl = modalBackdrop.querySelector('#m2aMBody');
    const errEl = modalBackdrop.querySelector('#m2aMErr');
    const hintEl = modalBackdrop.querySelector('#m2aMHint');
    const markDirty = () => {
      modalState.dirty = true;
      if (hintEl) hintEl.innerHTML = '<span class="m2a-dirty-dot"></span> تعديلات غير محفوظة — الإغلاق الخارجي محمي.';
    };
    const showErr = (msg) => { errEl.textContent = msg; errEl.classList.add('is-show'); bodyEl.scrollTop = 0; API.toast(msg); };

    renderBody(bodyEl, { markDirty, showErr });

    modalBackdrop.querySelector('#m2aMClose').addEventListener('click', closeModal);
    modalBackdrop.querySelector('#m2aMCancel').addEventListener('click', closeModal);
    const saveBtn = modalBackdrop.querySelector('#m2aMSave');
    if (saveBtn && onSubmit) {
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled=true;
        errEl.classList.remove('is-show');
        try { await onSubmit({ close: closeModal, showErr }); } catch (err) { showErr(err.message || 'تعذّر الحفظ.'); } finally { saveBtn.disabled=false; }
      });
    }
    modalBackdrop.classList.add('is-open');
  }

  /* =========================================================================
   * 4. UNIFIED HALL / HALL_SECTION CREATE & EDIT MODAL (Build 46 Rules)
   * ========================================================================= */
  function openCatalogItemModal({ existing, presetKind, onDone }) {
    const isEdit = Boolean(existing);
    const branches = getBranches();
    const categories = API.db.get('catalog_categories');
    const kind = isEdit ? existing.item_kind : (presetKind || 'HALL');
    const isSection = kind === 'HALL_SECTION';
    const defaultBranch = branches[0] ? branches[0].id : 'BR-SAN';

    const form = isEdit ? {
      name: existing.name || '',
      item_code: existing.item_code || '',
      item_kind: existing.item_kind,
      unit_id: existing.unit_id,
      parent_id: existing.parent_id || '',
      category: (existing.price_rules && existing.price_rules.category) || '',
      location_label: existing.location_label || '',
      capacity: existing.capacity != null ? String(existing.capacity) : '250',
      min_capacity: (existing.attributes && existing.attributes.min_capacity) || '',
      area_sqm: (existing.attributes && existing.attributes.area_sqm) || '',
      seating_style: (existing.attributes && existing.attributes.seating_style) || 'طاولات وكراسي',
      setup_minutes: existing.setup_minutes || 0,
      cleanup_minutes: existing.cleanup_minutes || 0,
      prep_blocks_calendar: existing.attributes ? existing.attributes.prep_blocks_calendar !== false : true,
      base_price: existing.base_price != null ? String(existing.base_price) : '0',
      currency_code: existing.currency_code || 'YER-OLD',
      price_unit: existing.price_unit || 'FIXED',
      state: existing.state || 'ACTIVE',
      is_public: Number(existing.is_public) === 1,
      description: existing.description || ''
    } : {
      name: '', item_code: '', item_kind: kind, unit_id: defaultBranch, parent_id: '',
      category: isSection ? 'استقبال VIP' : 'ملكي فاخر', location_label: '',
      capacity: isSection ? '200' : '500', min_capacity: '50', area_sqm: isSection ? '280' : '650',
      seating_style: 'طاولات وكراسي', setup_minutes: isSection ? 60 : 120, cleanup_minutes: isSection ? 45 : 90,
      prep_blocks_calendar: true, base_price: isSection ? '450000' : '1200000',
      currency_code: 'YER-OLD', price_unit: 'FIXED', state: 'ACTIVE', is_public: true, description: ''
    };

    if (isSection && !form.parent_id) {
      const firstHall = API.db.get('catalog_items').find(i => i.item_kind === 'HALL' && i.unit_id === form.unit_id);
      if (firstHall) form.parent_id = firstHall.id;
    }

    openModal({
      title: isEdit ? `تعديل ${KIND_LABELS[kind] || 'عنصر'} · ${existing.item_code}` : (isSection ? 'إضافة جناح / قسم قاعة' : 'إضافة قاعة رئيسية جديدة'),
      subtitle: isEdit ? 'الفرع المشغّل ورمز العنصر مقفلان بعد الإنشاء وفق قواعد Build 46.' : 'تطبيق قواعد التجهيز والسعة وربط القاعة الأم والتحقق من الحجوزات النشطة.',
      submitLabel: isEdit ? 'حفظ التعديلات' : 'حفظ عنصر الكتالوج',
      isCreateEmpty: () => !isEdit && !form.name.trim() && !form.item_code.trim() && !form.description.trim(),
      renderBody: (bodyEl, { markDirty }) => {
        const grid = document.createElement('div');
        grid.className = 'm2a-fg-12';
        grid.innerHTML = `
          <div class="m2a-sec-div">1. الهوية الأساسية والربط التنظيمي</div>
          <div class="m2a-field m2a-c-8">
            <label class="m2a-label"><span>اسم العنصر<span class="m2a-req">*</span></span><span class="m2a-hint">حتى 180 حرفاً</span></label>
            <input type="text" class="m2a-input" id="ci_name" maxlength="180" value="${esc(form.name)}" placeholder="${isSection ? 'مثال: جناح العرسان الملكي' : 'مثال: قاعة المراسيم الكبرى'}" />
          </div>
          <div class="m2a-field m2a-c-4">
            <label class="m2a-label"><span>الرمز</span><span class="m2a-hint">${isEdit ? '🔒 مقفل' : 'تلقائي إن تُرك فارغاً'}</span></label>
            <input type="text" class="m2a-input m2a-mono" id="ci_code" maxlength="31" value="${esc(form.item_code)}" placeholder="${isSection ? 'SEC-SAN-03' : 'HL-SAN-02'}" ${isEdit ? 'readonly' : ''} />
          </div>
          <div class="m2a-field m2a-c-4">
            <label class="m2a-label"><span>الفرع المشغّل<span class="m2a-req">*</span></span><span class="m2a-hint">${isEdit ? '🔒 مقفل' : ''}</span></label>
            <div id="ci_branch_m"></div>
          </div>
          <div class="m2a-field m2a-c-4">
            <label class="m2a-label"><span>التصنيف</span></label>
            <div id="ci_cat_m"></div>
          </div>
          <div class="m2a-field m2a-c-4">
            <label class="m2a-label"><span>الموقع الداخلي / الطابق</span></label>
            <input type="text" class="m2a-input" id="ci_loc" maxlength="255" value="${esc(form.location_label)}" placeholder="الدور الأرضي · المدخل الشرقي" />
          </div>
          ${isSection ? `
            <div class="m2a-field m2a-c-12">
              <label class="m2a-label"><span>القاعة الأم (في نفس الفرع)<span class="m2a-req">*</span></span><span class="m2a-hint">يلزم مطابقة الفرع ونوع HALL</span></label>
              <div id="ci_parent_m"></div>
            </div>
          ` : ''}

          <div class="m2a-sec-div">2. السعة والمساحة وأوقات التجهيز والتنظيف (Buffer Window)</div>
          <div class="m2a-field m2a-c-3">
            <label class="m2a-label"><span>أقصى سعة<span class="m2a-req">*</span></span><span class="m2a-hint">1–50000</span></label>
            <input type="number" class="m2a-input m2a-mono" id="ci_cap" min="1" max="50000" value="${esc(form.capacity)}" />
          </div>
          <div class="m2a-field m2a-c-3">
            <label class="m2a-label"><span>أدنى سعة</span></label>
            <input type="number" class="m2a-input m2a-mono" id="ci_mincap" min="0" max="50000" value="${esc(form.min_capacity)}" />
          </div>
          <div class="m2a-field m2a-c-3">
            <label class="m2a-label"><span>المساحة (م²)</span></label>
            <input type="number" class="m2a-input m2a-mono" id="ci_area" min="10" value="${esc(form.area_sqm)}" />
          </div>
          <div class="m2a-field m2a-c-3">
            <label class="m2a-label"><span>نوع التوزيع</span></label>
            <div id="ci_seat_m"></div>
          </div>
          <div class="m2a-field m2a-c-6">
            <label class="m2a-label"><span>${isSection ? 'تجهيز الجناح' : 'تجهيز القاعة'}</span><span class="m2a-hint">0 إلى 1440 دقيقة</span></label>
            <div id="ci_setup_m"></div>
          </div>
          <div class="m2a-field m2a-c-6">
            <label class="m2a-label"><span>${isSection ? 'تنظيف الجناح' : 'تنظيف ما بعد الحفل'}</span><span class="m2a-hint">0 إلى 1440 دقيقة</span></label>
            <div id="ci_clean_m"></div>
          </div>

          <div class="m2a-sec-div">3. التسعير الأساسي والحالة والنشر العام</div>
          <div class="m2a-field m2a-c-3">
            <label class="m2a-label"><span>السعر الأساسي<span class="m2a-req">*</span></span></label>
            <input type="number" class="m2a-input m2a-mono" id="ci_price" min="0" step="1000" value="${esc(form.base_price)}" />
          </div>
          <div class="m2a-field m2a-c-3">
            <label class="m2a-label"><span>العملة</span></label>
            <div id="ci_cur_m"></div>
          </div>
          <div class="m2a-field m2a-c-3">
            <label class="m2a-label"><span>وحدة التسعير</span></label>
            <div id="ci_unit_m"></div>
          </div>
          <div class="m2a-field m2a-c-3">
            <label class="m2a-label"><span>الحالة</span></label>
            <div id="ci_state_m"></div>
          </div>
          <div class="m2a-c-12">
            <div class="m2a-switch-row">
              <div>
                <div style="font-size:12.5px;font-weight:800;color:var(--ink-900);">الظهور في بوابة العملاء (is_public)</div>
                <div class="m2a-hint">يتطلب أن تكون حالة العنصر «نشط» (ACTIVE) وإلا يُعطّل النشر تلقائياً.</div>
              </div>
              <button type="button" class="m2a-toggle ${form.is_public && form.state === 'ACTIVE' ? 'is-on' : ''}" id="ci_pub_btn" ${form.state !== 'ACTIVE' ? 'disabled' : ''}></button>
            </div>
          </div>
          <div class="m2a-field m2a-c-12">
            <label class="m2a-label"><span>الوصف المختصر</span><span class="m2a-hint">حتى 2500 حرف</span></label>
            <textarea class="m2a-textarea" id="ci_desc" maxlength="2500" placeholder="وصف المزايا والتجهيزات المتوفرة...">${esc(form.description)}</textarea>
          </div>
        `;
        bodyEl.appendChild(grid);

        const renderSelects = () => {
          const bM = grid.querySelector('#ci_branch_m'); bM.innerHTML = '';
          bM.appendChild(createSelect({
            options: branches.map(b => ({ value: b.id, label: b.name, sub: b.code })),
            value: form.unit_id, disabled: isEdit,
            onChange: (v) => {
              form.unit_id = v;
              if (isSection) {
                const h = API.db.get('catalog_items').find(i => i.item_kind === 'HALL' && i.unit_id === v);
                form.parent_id = h ? h.id : '';
              }
              markDirty(); renderSelects();
            }
          }));

          const cM = grid.querySelector('#ci_cat_m'); cM.innerHTML = '';
          cM.appendChild(createSelect({
            options: categories.map(c => ({ value: c, label: c })),
            value: form.category,
            onChange: (v) => { form.category = v; markDirty(); renderSelects(); }
          }));

          if (isSection) {
            const pM = grid.querySelector('#ci_parent_m'); pM.innerHTML = '';
            const sameBranchHalls = API.db.get('catalog_items').filter(i => i.item_kind === 'HALL' && i.unit_id === form.unit_id);
            pM.appendChild(createSelect({
              options: sameBranchHalls.map(h => ({ value: h.id, label: h.name, sub: `${h.item_code} · سعة ${h.capacity}` })),
              value: form.parent_id,
              placeholder: sameBranchHalls.length ? 'اختر القاعة الأم...' : 'أضف قاعة في هذا الفرع أولاً',
              disabled: sameBranchHalls.length === 0,
              onChange: (v) => { form.parent_id = v; markDirty(); renderSelects(); }
            }));
          }

          const sM = grid.querySelector('#ci_seat_m'); sM.innerHTML = '';
          sM.appendChild(createSelect({
            options: ['طاولات وكراسي', 'مسرح', 'مجلس عربي', 'مختلط'].map(x => ({ value: x, label: x })),
            value: form.seating_style,
            onChange: (v) => { form.seating_style = v; markDirty(); renderSelects(); }
          }));

          const curM = grid.querySelector('#ci_cur_m'); curM.innerHTML = '';
          curM.appendChild(createSelect({
            options: [{ value: 'YER-OLD', label: 'ريال يمني قديم (YER-OLD)' }, { value: 'YER-NEW', label: 'ريال يمني جديد (YER-NEW)' }, { value: 'SAR', label: 'SAR' }, { value: 'USD', label: 'USD' }],
            value: form.currency_code,
            onChange: (v) => { form.currency_code = v; markDirty(); renderSelects(); }
          }));

          const uM = grid.querySelector('#ci_unit_m'); uM.innerHTML = '';
          uM.appendChild(createSelect({
            options: Object.keys(PRICE_UNIT_LABELS).map(k => ({ value: k, label: PRICE_UNIT_LABELS[k] })),
            value: form.price_unit,
            onChange: (v) => { form.price_unit = v; markDirty(); renderSelects(); }
          }));

          const stM = grid.querySelector('#ci_state_m'); stM.innerHTML = '';
          stM.appendChild(createSelect({
            options: Object.keys(STATE_META).map(k => ({ value: k, label: STATE_META[k].label })),
            value: form.state,
            onChange: (v) => {
              form.state = v;
              const pubBtn = grid.querySelector('#ci_pub_btn');
              if (v !== 'ACTIVE') { form.is_public = false; pubBtn.classList.remove('is-on'); pubBtn.disabled = true; }
              else { pubBtn.disabled = false; }
              markDirty(); renderSelects();
            }
          }));
        };
        renderSelects();

        grid.querySelector('#ci_setup_m').appendChild(createDurationWidget(form.setup_minutes, (m) => { form.setup_minutes = m; markDirty(); }));
        grid.querySelector('#ci_clean_m').appendChild(createDurationWidget(form.cleanup_minutes, (m) => { form.cleanup_minutes = m; markDirty(); }));

        [['ci_name', 'name'], ['ci_code', 'item_code'], ['ci_loc', 'location_label'], ['ci_cap', 'capacity'],
         ['ci_mincap', 'min_capacity'], ['ci_area', 'area_sqm'], ['ci_price', 'base_price'], ['ci_desc', 'description']]
          .forEach(([id, k]) => {
            const el = grid.querySelector('#' + id);
            if (el) el.addEventListener('input', () => { form[k] = el.value; markDirty(); });
          });

        grid.querySelector('#ci_pub_btn').addEventListener('click', (ev) => {
          if (form.state !== 'ACTIVE') return;
          form.is_public = !form.is_public;
          ev.currentTarget.classList.toggle('is-on', form.is_public);
          markDirty();
        });
      },
      onSubmit: async ({ close }) => {
        const db = API.db.getAll();
        const name = validateLabel(form.name, 180, true);
        const desc = validateLabel(form.description, 3000, false);
        const loc = validateLabel(form.location_label, 255, false);
        const cap = validateBoundedInt(form.capacity, 1, 50000);
        const setup = validateBoundedInt(form.setup_minutes, 0, 1440);
        const cleanup = validateBoundedInt(form.cleanup_minutes, 0, 1440);
        const price = validateDecimal(form.base_price, 1000000000);

        if (isSection) {
          if (!form.parent_id) throw new Error('اختر القاعة الأم لهذا الجناح.');
          const pRow = db.catalog_items.find(i => i.id === form.parent_id);
          if (!pRow || pRow.item_kind !== 'HALL') throw new Error('اختر قاعة أم لجناح فقط.');
          if (pRow.unit_id !== form.unit_id) throw new Error('يجب أن تكون القاعة والجناح في الفرع نفسه.');
        }

        if (isEdit) {
          const target = db.catalog_items.find(i => i.id === existing.id);
          if (!target) throw new Error('العنصر غير موجود.');
          if (target.unit_id !== form.unit_id) throw new Error('أنشئ موردًا مستقلًا عند الانتقال إلى فرع مختلف.');
          if (form.state !== 'ACTIVE') {
            if (countFutureActiveBlocks(target.id) > 0) {
              throw new Error('للمورد تخصيص نشط. راجع التقويم قبل إيقافه.');
            }
            if (target.item_kind === 'HALL' && countActiveChildSections(target.id) > 0) {
              throw new Error('لا يمكن أرشفة القاعة لوجود أجنحة نشطة مرتبطة بها.');
            }
          }
          target.name = name;
          target.parent_id = isSection ? form.parent_id : null;
          target.location_label = loc;
          target.capacity = cap;
          target.setup_minutes = setup;
          target.cleanup_minutes = cleanup;
          target.base_price = price;
          target.currency_code = form.currency_code;
          target.price_unit = form.price_unit;
          target.state = form.state;
          target.is_public = form.state === 'ACTIVE' && form.is_public ? 1 : 0;
          target.description = desc;
          target.attributes = Object.assign({}, target.attributes || {}, {
            min_capacity: parseInt(form.min_capacity || 0, 10) || null,
            area_sqm: parseInt(form.area_sqm || 0, 10) || null,
            seating_style: form.seating_style
          });
          target.price_rules = Object.assign({}, target.price_rules || {}, { category: form.category });
          target.row_version = (target.row_version || 1) + 1;
          target.updated_at = nowIso();
          logAudit('catalog.save', target.item_code, `تحديث ${KIND_LABELS[kind]} «${name}»`);
        } else {
          const code = validateItemCode(form.item_code, isSection ? 'SEC' : 'HL');
          if (db.catalog_items.some(i => i.unit_id === form.unit_id && i.item_code.toUpperCase() === code)) {
            throw new Error('رمز العنصر مستخدم مسبقاً في نفس الفرع.');
          }
          db.catalog_items.push({
            id: code, unit_id: form.unit_id, parent_id: isSection ? form.parent_id : null,
            item_kind: kind, item_code: code, name, state: form.state,
            is_public: form.state === 'ACTIVE' && form.is_public ? 1 : 0,
            capacity: cap, location_label: loc, description: desc,
            setup_minutes: setup, cleanup_minutes: cleanup, base_price: price,
            currency_code: form.currency_code, price_unit: form.price_unit,
            attributes: { min_capacity: parseInt(form.min_capacity || 0, 10) || null, area_sqm: parseInt(form.area_sqm || 0, 10) || null, seating_style: form.seating_style, prep_blocks_calendar: true },
            price_rules: { category: form.category, offering: '', photo: isSection ? 'reception' : 'hall', rules: [] },
            row_version: 1, updated_at: nowIso()
          });
          logAudit('catalog.save', code, `إضافة ${KIND_LABELS[kind]} «${name}»`);
        }

        const row=isEdit?db.catalog_items.find(i=>i.id===existing.id):db.catalog_items[db.catalog_items.length-1];
        const data={...row,category:row.price_rules.category,offering:row.price_rules.offering||''};
        delete data.id; delete data.row_version;
        await API.db.command('catalog.save',data,isEdit?existing.id:undefined,isEdit?Number(existing.row_version):undefined);
        close();
        API.toast('تم حفظ عنصر الكتالوج.');
        if (onDone) onDone();
      }
    });
  }

  async function attemptArchiveItem(item, onDone) {
    try {
      const db = API.db.getAll();
      const target = db.catalog_items.find(i => i.id === item.id);
      if (!target) return;
      if (countFutureActiveBlocks(target.id) > 0) {
        throw new Error('للمورد تخصيص نشط. راجع التقويم قبل إيقافه.');
      }
      if (target.item_kind === 'HALL' && countActiveChildSections(target.id) > 0) {
        throw new Error('لا يمكن أرشفة القاعة لوجود أجنحة نشطة مرتبطة بها.');
      }
      target.state = 'ARCHIVED';
      target.is_public = 0;
      target.row_version = (target.row_version || 1) + 1;
      target.updated_at = nowIso();
      logAudit('catalog.archive', target.item_code, `أرشفة عنصر الكتالوج «${target.name}»`);
      await API.db.command('catalog.save',{state:'ARCHIVED',is_public:false},item.id,Number(item.row_version));
      API.toast('تم حفظ عنصر الكتالوج.');
      if (onDone) onDone();
    } catch (err) {
      API.toast(err.message);
    }
  }

  /* =========================================================================
   * 5. SCREEN 1: catalog-overview (نظرة عامة على الكتالوج)
   * ========================================================================= */
  const ovUi = { q: '', branch: 'ALL', kind: 'ALL' };

  function renderCatalogOverview(container, ctx) {
    hydrateMod2AData();
    const items = API.db.get('catalog_items');
    const types = API.db.get('catalog_types');
    const branches = getBranches();
    const canEdit = API.can('catalog.edit') || API.can('catalog');

    if (ctx && ctx.actionsSlot && canEdit) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn btn-primary'; btn.textContent = '+ إضافة قاعة رئيسية';
      btn.addEventListener('click', () => openCatalogItemModal({ presetKind: 'HALL', onDone: () => renderCatalogOverview(container, ctx) }));
      ctx.actionsSlot.appendChild(btn);
    }

    const publishedCount = items.filter(i => computePublishAudit(i).ok).length;
    const seasonalCount = items.reduce((acc, i) => acc + ((i.price_rules && Array.isArray(i.price_rules.rules)) ? i.price_rules.rules.length : 0), 0);
    const protectedCount = items.filter(i => countFutureActiveBlocks(i.id) > 0).length;
    const coveredBranches = new Set(items.map(i => i.unit_id)).size;

    const maxBrCount = Math.max(1, ...branches.map(b => items.filter(i => i.unit_id === b.id).length));

    container.innerHTML = `
      <div class="m2a-wrap">
        <div class="m2a-kpi-grid is-5">
          <div class="m2a-kpi"><span class="m2a-kpi-label">إجمالي العناصر</span><span class="m2a-kpi-val">${items.length}</span><span class="m2a-kpi-meta">${types.length} أنواع متاحة</span></div>
          <div class="m2a-kpi is-ok"><span class="m2a-kpi-label">منشور للعملاء</span><span class="m2a-kpi-val">${publishedCount}</span><span class="m2a-kpi-meta">مستوفٍ لشروط النشر</span></div>
          <div class="m2a-kpi is-gold"><span class="m2a-kpi-label">القواعد الموسمية</span><span class="m2a-kpi-val">${seasonalCount}</span><span class="m2a-kpi-meta">تسعير مرن للمواسم</span></div>
          <div class="m2a-kpi is-warn"><span class="m2a-kpi-label">محمية بحجوزات</span><span class="m2a-kpi-val">${protectedCount}</span><span class="m2a-kpi-meta">حماية إيقاف 409</span></div>
          <div class="m2a-kpi is-info"><span class="m2a-kpi-label">الفروع المغطّاة</span><span class="m2a-kpi-val">${coveredBranches} / ${branches.length}</span><span class="m2a-kpi-meta">مرتبطة بـ org_units</span></div>
        </div>

        <div class="m2a-grid-2">
          <div class="m2a-panel">
            <div class="m2a-panel-head">
              <div><div class="m2a-panel-title">توزيع عناصر الكتالوج حسب الفرع</div><div class="m2a-panel-sub">ربط حي مع فروع الحزمة 1A</div></div>
            </div>
            <div class="m2a-panel-body">
              ${branches.map(b => {
                const c = items.filter(i => i.unit_id === b.id).length;
                const pct = Math.round((c / maxBrCount) * 100);
                return `
                  <div class="m2a-bar-row">
                    <div class="m2a-bar-top"><span>${esc(b.name)}</span><span class="m2a-code-chip">${c} عنصر</span></div>
                    <div class="m2a-bar-track"><div class="m2a-bar-fill" style="width:${pct}%;"></div></div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="m2a-panel">
            <div class="m2a-panel-head">
              <div><div class="m2a-panel-title">جاهزية النشر والتنقل السريع</div><div class="m2a-panel-sub">فحص الشروط الستة للظهور في بوابة العملاء</div></div>
            </div>
            <div class="m2a-panel-body">
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-outline" data-jump="halls" style="height:34px;font-size:12px;">القاعات الرئيسية (${items.filter(i => i.item_kind === 'HALL').length})</button>
                <button type="button" class="btn btn-outline" data-jump="hall-sections" style="height:34px;font-size:12px;">الأجنحة والأقسام (${items.filter(i => i.item_kind === 'HALL_SECTION').length})</button>
                <button type="button" class="btn btn-outline" data-jump="catalog-types" style="height:34px;font-size:12px;">الأنواع والتصنيفات (${types.length})</button>
              </div>
              <div class="m2a-hint" style="line-height:1.7;">
                الشروط المطبّقة للنشر: تفعيل بوابة العملاء في المنشأة + النشر العام + نشاط الفرع ونشره + نشاط العنصر + تفعيل <code>is_public</code>.
              </div>
            </div>
          </div>
        </div>

        <div class="m2a-toolbar">
          <div class="m2a-toolbar-right">
            <div class="m2a-search-box">
              <span class="m2a-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m2aOvSearch" value="${esc(ovUi.q)}" placeholder="بحث في جميع عناصر الكتالوج..." />
            </div>
            <div id="m2aOvBrFilter" style="width:185px;"></div>
            <div id="m2aOvKindFilter" style="width:165px;"></div>
          </div>
        </div>

        <div class="m2a-panel">
          <div class="m2a-table-wrap">
            <table class="m2a-table">
              <thead>
                <tr>
                  <th>العنصر والرمز</th>
                  <th class="m2a-hide-sm">الفرع</th>
                  <th>النوع والتصنيف</th>
                  <th class="m2a-hide-xs">السعر الأساسي</th>
                  <th>الحالة والنشر</th>
                  <th style="width:42px;text-align:center;"></th>
                </tr>
              </thead>
              <tbody id="m2aOvTbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-jump]').forEach(btn => {
      btn.addEventListener('click', () => API.setState({ workspaceId: 'catalog', pageId: btn.getAttribute('data-jump') }));
    });

    container.querySelector('#m2aOvBrFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'جميع الفروع' }, ...branches.map(b => ({ value: b.id, label: b.name }))],
      value: ovUi.branch, onChange: (v) => { ovUi.branch = v; renderRows(); }
    }));
    container.querySelector('#m2aOvKindFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'كل الأنواع' }, { value: 'HALL', label: 'القاعات الرئيسية' }, { value: 'HALL_SECTION', label: 'الأجنحة والأقسام' }],
      value: ovUi.kind, onChange: (v) => { ovUi.kind = v; renderRows(); }
    }));
    container.querySelector('#m2aOvSearch').addEventListener('input', (ev) => { ovUi.q = ev.target.value; renderRows(); });

    function renderRows() {
      const qN = REG.normalizeArabic(ovUi.q);
      const list = items.filter(i => {
        if (ovUi.branch !== 'ALL' && i.unit_id !== ovUi.branch) return false;
        if (ovUi.kind !== 'ALL' && i.item_kind !== ovUi.kind) return false;
        if (!qN) return true;
        return REG.normalizeArabic(`${i.name} ${i.item_code} ${getBranchName(i.unit_id)} ${(i.price_rules && i.price_rules.category) || ''}`).includes(qN);
      });
      const tbody = container.querySelector('#m2aOvTbody');
      tbody.innerHTML = list.length ? list.map(i => {
        const stM = STATE_META[i.state] || STATE_META.ACTIVE;
        const pub = computePublishAudit(i);
        const prot = countFutureActiveBlocks(i.id) > 0;
        return `
          <tr>
            <td>
              <div class="m2a-cell-main">
                <span class="m2a-code-chip">${esc(i.item_code)}</span>
                <div class="m2a-cell-text">
                  <span class="m2a-cell-name">${esc(i.name)}</span>
                  <span class="m2a-cell-sub">${i.capacity ? `${i.capacity} ضيف · ` : ''}${formatDurationAr(i.setup_minutes)} تجهيز</span>
                </div>
              </div>
            </td>
            <td class="m2a-hide-sm"><span style="font-size:12px;font-weight:700;color:var(--ink-700);">${esc(getBranchName(i.unit_id))}</span></td>
            <td><span class="pill pill-neutral" style="font-size:11px;">${esc(KIND_LABELS[i.item_kind] || i.item_kind)}${i.price_rules && i.price_rules.category ? ' · ' + esc(i.price_rules.category) : ''}</span></td>
            <td class="m2a-hide-xs"><strong style="font-variant-numeric:tabular-nums;">${esc(formatMoney(i.base_price, i.currency_code))}</strong></td>
            <td>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                <span class="pill ${stM.cls}">${stM.label}</span>
                <span class="pill ${pub.ok ? 'pill-gold' : 'pill-neutral'}" title="${esc(pub.reasons.join(' · '))}">${pub.ok ? 'منشور' : 'داخلي'}</span>
                ${prot ? '<span class="pill m2a-badge-warn" title="محمي بحجز مستقبلي 409">🛡 محمي</span>' : ''}
              </div>
            </td>
            <td style="text-align:center;">
              ${canEdit ? `<button type="button" class="m2a-kebab-btn" data-ovk="${esc(i.id)}">${KEBAB_SVG}</button>` : '—'}
            </td>
          </tr>
        `;
      }).join('') : '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--ink-500);font-weight:700;">لا توجد عناصر مطابقة.</td></tr>';

      tbody.querySelectorAll('[data-ovk]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const item = items.find(x => x.id === btn.getAttribute('data-ovk'));
          if (!item) return;
          openKebab(btn, [
            { icon: '✎', label: 'تعديل العنصر', cls: 'is-gold', onClick: () => openCatalogItemModal({ existing: item, onDone: () => renderCatalogOverview(container, ctx) }) },
            { icon: '⊘', label: 'أرشفة العنصر', cls: 'is-danger', onClick: () => attemptArchiveItem(item, () => renderCatalogOverview(container, ctx)) }
          ]);
        });
      });
    }
    renderRows();
  }

  /* =========================================================================
   * 6. SCREEN 2: catalog-types (الأنواع والتصنيفات)
   * ========================================================================= */
  function openCustomTypeModal(existing, onDone) {
    const isEdit = Boolean(existing);
    const form = isEdit ? {
      name_ar: existing.name_ar, code_prefix: existing.code_prefix,
      base_behavior: existing.base_behavior, fields: new Set(existing.fields || [])
    } : {
      name_ar: '', code_prefix: '', base_behavior: 'SERVICE_ADDON', fields: new Set(['prep_time', 'compatible_halls'])
    };

    openModal({
      title: isEdit ? `تعديل النوع · ${existing.name_ar}` : 'إضافة نوع كتالوج مخصص',
      subtitle: 'تحديد السلوك الموروث والحقول التشغيلية المفعّلة لهذا النوع.',
      compact: false,
      submitLabel: isEdit ? 'حفظ التعديلات' : 'إضافة النوع',
      isCreateEmpty: () => !isEdit && !form.name_ar.trim() && !form.code_prefix.trim(),
      renderBody: (bodyEl, { markDirty }) => {
        const grid = document.createElement('div');
        grid.className = 'm2a-fg-12';
        grid.innerHTML = `
          <div class="m2a-field m2a-c-4">
            <label class="m2a-label"><span>اسم النوع<span class="m2a-req">*</span></span></label>
            <input type="text" class="m2a-input" id="ct_name" maxlength="80" value="${esc(form.name_ar)}" placeholder="مثال: سيارات الزفاف الفاخرة" />
          </div>
          <div class="m2a-field m2a-c-4">
            <label class="m2a-label"><span>بادئة الرمز<span class="m2a-req">*</span></span></label>
            <input type="text" class="m2a-input m2a-mono" id="ct_pref" maxlength="6" value="${esc(form.code_prefix)}" placeholder="CAR" ${isEdit && existing.is_system ? 'readonly' : ''} />
          </div>
          <div class="m2a-field m2a-c-4">
            <label class="m2a-label"><span>السلوك الموروث</span></label>
            <div id="ct_beh_m"></div>
          </div>
          <div class="m2a-field m2a-c-12">
            <label class="m2a-label"><span>الحقول الديناميكية المفعّلة (10 حقول)</span></label>
            <div class="m2a-field-grid" id="ct_fields_g"></div>
          </div>
        `;
        bodyEl.appendChild(grid);

        const renderBeh = () => {
          const m = grid.querySelector('#ct_beh_m'); m.innerHTML = '';
          m.appendChild(createSelect({
            options: Object.keys(BEHAVIOR_LABELS).map(k => ({ value: k, label: BEHAVIOR_LABELS[k] })),
            value: form.base_behavior, disabled: isEdit && existing.is_system,
            onChange: (v) => { form.base_behavior = v; markDirty(); renderBeh(); }
          }));
        };
        const renderFields = () => {
          const g = grid.querySelector('#ct_fields_g');
          g.innerHTML = DYNAMIC_FIELDS.map(f => `
            <button type="button" class="m2a-field-chip ${form.fields.has(f.key) ? 'is-on' : ''}" data-fk="${f.key}">
              <span>${esc(f.label)}</span><span>${form.fields.has(f.key) ? '✓' : '+'}</span>
            </button>
          `).join('');
          g.querySelectorAll('[data-fk]').forEach(btn => {
            btn.addEventListener('click', () => {
              const k = btn.getAttribute('data-fk');
              if (form.fields.has(k)) form.fields.delete(k); else form.fields.add(k);
              markDirty(); renderFields();
            });
          });
        };
        renderBeh(); renderFields();
        grid.querySelector('#ct_name').addEventListener('input', (e) => { form.name_ar = e.target.value; markDirty(); });
        grid.querySelector('#ct_pref').addEventListener('input', (e) => { form.code_prefix = e.target.value.toUpperCase(); markDirty(); });
      },
      onSubmit: async ({ close }) => {
        const db = API.db.getAll();
        const nameAr = validateLabel(form.name_ar, 80, true);
        const pref = validateItemCode(form.code_prefix || 'CST', 'CST').slice(0, 6);
        const org=db.org_units.find(u=>u.unit_kind==='ORG');
        await API.db.command('catalog.typeSave',{type_id:isEdit?existing.type_id:null,name_ar:nameAr,code_prefix:pref,
          base_behavior:form.base_behavior,fields:Array.from(form.fields)},org.id,Number(org.row_version));
        close();
        API.toast('تم حفظ نوع الكتالوج بنجاح.');
        if (onDone) onDone();
      }
    });
  }

  function openAddCategoryModal(onDone) {
    let val = '';
    openModal({
      title: 'إضافة تصنيف جديد للكتالوج',
      subtitle: 'يظهر التصنيف فوراً في قوائم إنشاء القاعات والأجنحة والخدمات.',
      compact: true, submitLabel: 'إضافة التصنيف',
      isCreateEmpty: () => !val.trim(),
      renderBody: (bodyEl, { markDirty }) => {
        const div = document.createElement('div');
        div.className = 'm2a-field';
        div.innerHTML = `<label class="m2a-label"><span>اسم التصنيف<span class="m2a-req">*</span></span></label><input type="text" class="m2a-input" id="cat_inp" maxlength="60" placeholder="مثال: حفلات التخرج" />`;
        bodyEl.appendChild(div);
        div.querySelector('#cat_inp').addEventListener('input', (e) => { val = e.target.value; markDirty(); });
      },
      onSubmit: async ({ close }) => {
        const name = validateLabel(val, 60, true);
        const db = API.db.getAll();
        if (db.catalog_categories.includes(name)) throw new Error('التصنيف موجود مسبقاً.');
        const org=db.org_units.find(u=>u.unit_kind==='ORG');
        await API.db.command('catalog.categorySave',{category:name},org.id,Number(org.row_version));
        close();
        API.toast('تمت إضافة التصنيف.');
        if (onDone) onDone();
      }
    });
  }

  function renderCatalogTypes(container, ctx) {
    hydrateMod2AData();
    const types = API.db.get('catalog_types');
    const cats = API.db.get('catalog_categories');
    const canManage = API.can('catalog.manage') || API.can('catalog');

    if (ctx && ctx.actionsSlot && canManage) {
      const b1 = document.createElement('button');
      b1.type = 'button'; b1.className = 'btn btn-outline'; b1.textContent = '+ إضافة تصنيف';
      b1.addEventListener('click', () => openAddCategoryModal(() => renderCatalogTypes(container, ctx)));
      const b2 = document.createElement('button');
      b2.type = 'button'; b2.className = 'btn btn-primary'; b2.textContent = '+ إضافة نوع مخصص';
      b2.addEventListener('click', () => openCustomTypeModal(null, () => renderCatalogTypes(container, ctx)));
      ctx.actionsSlot.appendChild(b1);
      ctx.actionsSlot.appendChild(b2);
    }

    container.innerHTML = `
      <div class="m2a-wrap">
        <div class="m2a-kpi-grid">
          <div class="m2a-kpi"><span class="m2a-kpi-label">إجمالي الأنواع</span><span class="m2a-kpi-val">${types.length}</span><span class="m2a-kpi-meta">${types.filter(t => t.is_system).length} نظامية · ${types.filter(t => !t.is_system).length} مخصصة</span></div>
          <div class="m2a-kpi is-gold"><span class="m2a-kpi-label">التصنيفات المتاحة</span><span class="m2a-kpi-val">${cats.length}</span><span class="m2a-kpi-meta">مشتركة لكل الشاشات</span></div>
          <div class="m2a-kpi is-ok"><span class="m2a-kpi-label">وحدات التسعير</span><span class="m2a-kpi-val">3</span><span class="m2a-kpi-meta">FIXED · HOUR · ITEM</span></div>
          <div class="m2a-kpi is-info"><span class="m2a-kpi-label">الحقول الديناميكية</span><span class="m2a-kpi-val">${DYNAMIC_FIELDS.length}</span><span class="m2a-kpi-meta">قابلة للتخصيص لكل نوع</span></div>
        </div>

        <div class="m2a-panel">
          <div class="m2a-panel-head">
            <div><div class="m2a-panel-title">التصنيفات المتاحة (${cats.length})</div><div class="m2a-panel-sub">انقر × لإزالة تصنيف أو أضف تصنيفاً جديداً من الترويسة</div></div>
          </div>
          <div class="m2a-panel-body">
            <div class="m2a-cat-chips">
              ${cats.map(c => `<span class="m2a-cat-chip"><span>${esc(c)}</span>${canManage ? `<button type="button" class="m2a-cat-del" data-delcat="${esc(c)}" aria-label="حذف">×</button>` : ''}</span>`).join('')}
            </div>
          </div>
        </div>

        <div class="m2a-panel">
          <div class="m2a-table-wrap">
            <table class="m2a-table">
              <thead>
                <tr>
                  <th>اسم النوع</th>
                  <th>البادئة</th>
                  <th class="m2a-hide-sm">السلوك الموروث</th>
                  <th class="m2a-hide-xs">الحقول المفعّلة</th>
                  <th>المصدر</th>
                  <th style="width:42px;text-align:center;"></th>
                </tr>
              </thead>
              <tbody>
                ${types.map(t => `
                  <tr>
                    <td><strong style="color:var(--emerald-900);">${esc(t.name_ar)}</strong></td>
                    <td><span class="m2a-code-chip">${esc(t.code_prefix)}</span></td>
                    <td class="m2a-hide-sm"><span style="font-size:12px;font-weight:700;color:var(--ink-700);">${esc(BEHAVIOR_LABELS[t.base_behavior] || t.base_behavior)}</span></td>
                    <td class="m2a-hide-xs"><span class="pill m2a-badge-info">${(t.fields || []).length} حقول</span></td>
                    <td><span class="pill ${t.is_system ? 'pill-emerald' : 'pill-gold'}">${t.is_system ? 'نظامي' : 'مخصص'}</span></td>
                    <td style="text-align:center;">${canManage ? `<button type="button" class="m2a-kebab-btn" data-tk="${esc(t.type_id)}">${KEBAB_SVG}</button>` : '—'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-delcat]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cat = btn.getAttribute('data-delcat');
        const db = API.db.getAll();
        const org=db.org_units.find(u=>u.unit_kind==='ORG');
        await API.db.command('catalog.categoryDelete',{category:cat},org.id,Number(org.row_version));
        API.toast(`تمت إزالة التصنيف «${cat}».`);
        renderCatalogTypes(container, ctx);
      });
    });

    container.querySelectorAll('[data-tk]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const t = types.find(x => x.type_id === btn.getAttribute('data-tk'));
        if (!t) return;
        const acts = [{ icon: '✎', label: 'تعديل النوع والحقول', cls: 'is-gold', onClick: () => openCustomTypeModal(t, () => renderCatalogTypes(container, ctx)) }];
        if (!t.is_system) {
          acts.push({ icon: '⊘', label: 'حذف النوع المخصص', cls: 'is-danger', onClick: async () => {
            const org=API.db.get('org_units').find(u=>u.unit_kind==='ORG');
            await API.db.command('catalog.typeDelete',{type_id:t.type_id},org.id,Number(org.row_version));
            API.toast('تم حذف النوع المخصص.');
            renderCatalogTypes(container, ctx);
          }});
        }
        openKebab(btn, acts);
      });
    });
  }

  /* =========================================================================
   * 7. SCREEN 3: halls (القاعات الرئيسية) & SCREEN 4: hall-sections (الأجنحة)
   * ========================================================================= */
  const listUi = { hallsQ: '', hallsBr: 'ALL', hallsSt: 'ALL', secQ: '', secParent: 'ALL', secSt: 'ALL' };

  function renderHallsOrSections(container, ctx, mode) {
    hydrateMod2AData();
    const isSection = mode === 'HALL_SECTION';
    const allItems = API.db.get('catalog_items');
    const items = allItems.filter(i => i.item_kind === mode);
    const hallsOnly = allItems.filter(i => i.item_kind === 'HALL');
    const branches = getBranches();
    const canEdit = API.can('catalog.edit') || API.can('catalog');

    if (ctx && ctx.actionsSlot && canEdit) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn btn-primary';
      btn.textContent = isSection ? '+ إضافة جناح قاعة' : '+ إضافة قاعة رئيسية';
      btn.addEventListener('click', () => openCatalogItemModal({ presetKind: mode, onDone: () => renderHallsOrSections(container, ctx, mode) }));
      ctx.actionsSlot.appendChild(btn);
    }

    const totalCap = items.reduce((s, i) => s + Number(i.capacity || 0), 0);
    const pubC = items.filter(i => computePublishAudit(i).ok).length;
    const protC = items.filter(i => countFutureActiveBlocks(i.id) > 0).length;

    container.innerHTML = `
      <div class="m2a-wrap">
        <div class="m2a-kpi-grid">
          <div class="m2a-kpi"><span class="m2a-kpi-label">${isSection ? 'إجمالي الأجنحة والأقسام' : 'إجمالي القاعات الرئيسية'}</span><span class="m2a-kpi-val">${items.length}</span><span class="m2a-kpi-meta">${isSection ? 'مرتبطة بالقاعة الأم' : 'مستقلة على مستوى الفروع'}</span></div>
          <div class="m2a-kpi is-ok"><span class="m2a-kpi-label">منشورة للعملاء</span><span class="m2a-kpi-val">${pubC}</span><span class="m2a-kpi-meta">جاهزة للحجز والظهور العام</span></div>
          <div class="m2a-kpi is-gold"><span class="m2a-kpi-label">إجمالي السعة الاستيعابية</span><span class="m2a-kpi-val">${totalCap.toLocaleString('en-US')}</span><span class="m2a-kpi-meta">ضيف عبر ${items.length} وحدة</span></div>
          <div class="m2a-kpi is-warn"><span class="m2a-kpi-label">محمية بحجوزات نشطة</span><span class="m2a-kpi-val">${protC}</span><span class="m2a-kpi-meta">تخضع لقيد الإيقاف 409</span></div>
        </div>

        <div class="m2a-toolbar">
          <div class="m2a-toolbar-right">
            <div class="m2a-search-box">
              <span class="m2a-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m2aListSearch" value="${esc(isSection ? listUi.secQ : listUi.hallsQ)}" placeholder="${isSection ? 'بحث باسم الجناح أو الرمز أو القاعة الأم...' : 'بحث باسم القاعة أو الرمز أو التصنيف...'}" />
            </div>
            <div id="m2aListFilter1" style="width:190px;"></div>
            <div id="m2aListFilter2" style="width:155px;"></div>
          </div>
        </div>

        <div class="m2a-panel">
          <div class="m2a-table-wrap">
            <table class="m2a-table">
              <thead>
                <tr>
                  <th>${isSection ? 'الجناح والرمز' : 'القاعة والرمز'}</th>
                  <th class="m2a-hide-sm">${isSection ? 'القاعة الأم والفرع' : 'الفرع المشغّل'}</th>
                  <th>السعة</th>
                  <th class="m2a-hide-sm">التجهيز / التنظيف</th>
                  <th class="m2a-hide-xs">السعر الأساسي</th>
                  <th>الحالة والنشر</th>
                  <th style="width:42px;text-align:center;"></th>
                </tr>
              </thead>
              <tbody id="m2aListTbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    if (isSection) {
      container.querySelector('#m2aListFilter1').appendChild(createSelect({
        options: [{ value: 'ALL', label: 'كل القاعات الأم' }, ...hallsOnly.map(h => ({ value: h.id, label: h.name }))],
        value: listUi.secParent, onChange: (v) => { listUi.secParent = v; renderRows(); }
      }));
    } else {
      container.querySelector('#m2aListFilter1').appendChild(createSelect({
        options: [{ value: 'ALL', label: 'جميع الفروع' }, ...branches.map(b => ({ value: b.id, label: b.name }))],
        value: listUi.hallsBr, onChange: (v) => { listUi.hallsBr = v; renderRows(); }
      }));
    }

    container.querySelector('#m2aListFilter2').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'كل الحالات' }, ...Object.keys(STATE_META).map(k => ({ value: k, label: STATE_META[k].label }))],
      value: isSection ? listUi.secSt : listUi.hallsSt,
      onChange: (v) => { if (isSection) listUi.secSt = v; else listUi.hallsSt = v; renderRows(); }
    }));

    container.querySelector('#m2aListSearch').addEventListener('input', (e) => {
      if (isSection) listUi.secQ = e.target.value; else listUi.hallsQ = e.target.value;
      renderRows();
    });

    function renderRows() {
      const qN = REG.normalizeArabic(isSection ? listUi.secQ : listUi.hallsQ);
      const list = items.filter(i => {
        if (isSection) {
          if (listUi.secParent !== 'ALL' && i.parent_id !== listUi.secParent) return false;
          if (listUi.secSt !== 'ALL' && i.state !== listUi.secSt) return false;
        } else {
          if (listUi.hallsBr !== 'ALL' && i.unit_id !== listUi.hallsBr) return false;
          if (listUi.hallsSt !== 'ALL' && i.state !== listUi.hallsSt) return false;
        }
        if (!qN) return true;
        const pHall = hallsOnly.find(h => h.id === i.parent_id);
        return REG.normalizeArabic(`${i.name} ${i.item_code} ${getBranchName(i.unit_id)} ${pHall ? pHall.name : ''} ${(i.price_rules && i.price_rules.category) || ''}`).includes(qN);
      });

      const tbody = container.querySelector('#m2aListTbody');
      tbody.innerHTML = list.length ? list.map(i => {
        const stM = STATE_META[i.state] || STATE_META.ACTIVE;
        const pub = computePublishAudit(i);
        const prot = countFutureActiveBlocks(i.id) > 0;
        const kids = !isSection ? countActiveChildSections(i.id) : 0;
        const pHall = isSection ? hallsOnly.find(h => h.id === i.parent_id) : null;
        return `
          <tr>
            <td>
              <div class="m2a-cell-main">
                <span class="m2a-code-chip">${esc(i.item_code)}</span>
                <div class="m2a-cell-text">
                  <span class="m2a-cell-name">${esc(i.name)}</span>
                  <span class="m2a-cell-sub">${esc((i.price_rules && i.price_rules.category) || '—')}${kids ? ` · ${kids} أجنحة تابعة` : ''}</span>
                </div>
              </div>
            </td>
            <td class="m2a-hide-sm">
              <div class="m2a-cell-text">
                <span style="font-size:12px;font-weight:700;color:var(--ink-900);">${esc(isSection && pHall ? pHall.name : getBranchName(i.unit_id))}</span>
                ${isSection ? `<span class="m2a-cell-sub">${esc(getBranchName(i.unit_id))}</span>` : ''}
              </div>
            </td>
            <td><strong style="font-variant-numeric:tabular-nums;">${esc(i.capacity || 0)}</strong> <span class="m2a-hint">ضيف</span></td>
            <td class="m2a-hide-sm"><span style="font-size:11.5px;font-weight:700;color:var(--ink-700);">${formatDurationAr(i.setup_minutes)} / ${formatDurationAr(i.cleanup_minutes)}</span></td>
            <td class="m2a-hide-xs">
              <div class="m2a-cell-text">
                <strong style="font-variant-numeric:tabular-nums;">${esc(formatMoney(i.base_price, i.currency_code))}</strong>
                <span class="m2a-cell-sub">${esc(PRICE_UNIT_LABELS[i.price_unit] || i.price_unit)}</span>
              </div>
            </td>
            <td>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                <span class="pill ${stM.cls}">${stM.label}</span>
                <span class="pill ${pub.ok ? 'pill-gold' : 'pill-neutral'}">${pub.ok ? 'منشور' : 'داخلي'}</span>
                ${prot ? '<span class="pill m2a-badge-warn">🛡 409</span>' : ''}
              </div>
            </td>
            <td style="text-align:center;">
              ${canEdit ? `<button type="button" class="m2a-kebab-btn" data-lk="${esc(i.id)}">${KEBAB_SVG}</button>` : '—'}
            </td>
          </tr>
        `;
      }).join('') : '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--ink-500);font-weight:700;">لا توجد عناصر مطابقة للبحث.</td></tr>';

      tbody.querySelectorAll('[data-lk]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const item = items.find(x => x.id === btn.getAttribute('data-lk'));
          if (!item) return;
          openKebab(btn, [
            { icon: '✎', label: 'تعديل البيانات', cls: 'is-gold', onClick: () => openCatalogItemModal({ existing: item, onDone: () => renderHallsOrSections(container, ctx, mode) }) },
            { icon: '⊘', label: 'أرشفة العنصر', cls: 'is-danger', onClick: () => attemptArchiveItem(item, () => renderHallsOrSections(container, ctx, mode)) }
          ]);
        });
      });
    }
    renderRows();
  }

  /* =========================================================================
   * 8. REGISTER PACK 2A SCREENS WITH MRASIM CORE KERNEL v1.2.1
   * ========================================================================= */
  hydrateMod2AData();
  API.registerScreen('catalog-overview', renderCatalogOverview);
  API.registerScreen('catalog-types', renderCatalogTypes);
  API.registerScreen('halls', (c, ctx) => renderHallsOrSections(c, ctx, 'HALL'));
  API.registerScreen('hall-sections', (c, ctx) => renderHallsOrSections(c, ctx, 'HALL_SECTION'));
})(window);
