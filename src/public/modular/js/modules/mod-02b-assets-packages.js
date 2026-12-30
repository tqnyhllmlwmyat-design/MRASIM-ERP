/* ============================================================================
 * MRASIM ERP — Module 2B: Exclusive Assets, Amenities, Services & Packages
 * Screens: exclusive-assets, services, packages
 * Architecture: Additive Overlay Module over MRASIM Core Kernel v1.2.1
 * Zero-Conflict Guarantees:
 *   - Strict `m2b-` CSS & DOM namespace isolation (<style id="mrasim-mod-02b-style">)
 *   - Idempotent merge-by-id hydration (never overwrites db.catalog_items / calendar_blocks)
 *   - Self-healing hydration on every screen render (immune to async load order)
 *   - Full Build 46 rules (T08/T10, 403/409/422 guards, verbatim Arabic errors)
 *   - Full Catalog V46.3 UX Craft (zero native select or browser dialogs,
 *     zero horizontal table scroll, 3-dot vertical kebab, smart dirty-tracked modals)
 * ============================================================================ */
(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  if (!API || !REG) return;

  /* =========================================================================
   * 1. SCOPED STYLESHEET (Strict `m2b-` prefix — zero collision with 1A/1B/2A)
   * ========================================================================= */
  const STYLE_ID = 'mrasim-mod-02b-style';
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m2b-wrap { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 100%; }
      .m2b-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      .m2b-kpi {
        position: relative; background: var(--surface); border: 1px solid var(--border);
        border-radius: 10px; padding: 11px 14px; box-shadow: var(--shadow-sm);
        display: flex; flex-direction: column; gap: 3px; min-width: 0; overflow: hidden;
      }
      .m2b-kpi::before { content: ""; position: absolute; top: 0; right: 0; left: 0; height: 3px; background: var(--emerald-700); }
      .m2b-kpi.is-gold::before { background: var(--gold-500); }
      .m2b-kpi.is-ok::before { background: #198754; }
      .m2b-kpi.is-warn::before { background: #c58a17; }
      .m2b-kpi.is-info::before { background: #1d6fa5; }
      .m2b-kpi-label { font-size: 11.5px; color: var(--ink-500); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .m2b-kpi-val { font-size: 20px; font-weight: 800; color: var(--emerald-900); font-variant-numeric: tabular-nums; line-height: 1.25; }
      .m2b-kpi-meta { font-size: 11px; color: var(--ink-500); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

      .m2b-seg-bar {
        display: inline-flex; align-items: center; gap: 4px; background: #eef4f1;
        border: 1px solid #cddcd4; border-radius: 10px; padding: 3px; flex-wrap: wrap;
      }
      .m2b-seg-btn {
        height: 30px; padding: 0 12px; border-radius: 7px; font-size: 12px; font-weight: 800;
        color: var(--ink-700); background: transparent; transition: all 140ms ease; white-space: nowrap;
      }
      .m2b-seg-btn:hover { color: var(--emerald-900); background: rgba(255,255,255,0.65); }
      .m2b-seg-btn.is-active {
        background: var(--emerald-800); color: #ffffff;
        box-shadow: 0 2px 6px rgba(13,47,38,0.18);
      }
      .m2b-seg-count {
        display: inline-flex; align-items: center; justify-content: center;
        min-width: 18px; height: 18px; padding: 0 5px; margin-right: 5px;
        border-radius: 999px; font-size: 10.5px; font-weight: 800;
        background: rgba(13,47,38,0.1); color: var(--emerald-900); font-variant-numeric: tabular-nums;
      }
      .m2b-seg-btn.is-active .m2b-seg-count { background: rgba(255,255,255,0.2); color: #f6e7c1; }

      .m2b-toolbar {
        background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
        padding: 10px 12px; display: flex; align-items: center; justify-content: space-between;
        gap: 10px; flex-wrap: wrap; box-shadow: var(--shadow-sm);
      }
      .m2b-toolbar-right, .m2b-toolbar-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .m2b-toolbar-right { flex: 1; min-width: 240px; }
      .m2b-search-box { position: relative; flex: 1; min-width: 185px; max-width: 310px; }
      .m2b-search-box input {
        width: 100%; height: 36px; padding: 0 34px 0 12px; border-radius: 9px;
        background: #f5f9f7; border: 1.5px solid #b6cabf; color: #081813;
        font-size: 12.5px; font-weight: 600; outline: none; transition: all 150ms ease;
      }
      .m2b-search-box input::placeholder { color: #8aa298; font-weight: 400; }
      .m2b-search-box input:focus { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.14); }
      .m2b-search-icon { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); color: #6b847a; pointer-events: none; display: inline-flex; }

      .m2b-panel { background: var(--surface); border: 1px solid var(--border); border-radius: 13px; box-shadow: var(--shadow-sm); overflow: hidden; min-width: 0; }
      .m2b-table-wrap { width: 100%; overflow-x: hidden; border-radius: 12px; }
      .m2b-table { width: 100%; border-collapse: collapse; table-layout: auto; font-size: 12px; }
      .m2b-table th {
        padding: 9px 10px; font-size: 11px; font-weight: 800; color: var(--ink-700);
        background: var(--surface-subtle); border-bottom: 1px solid var(--border);
        text-align: right; white-space: nowrap;
      }
      .m2b-table td { padding: 8.5px 10px; border-bottom: 1px solid #edf2ee; vertical-align: middle; color: var(--ink-900); }
      .m2b-table tbody tr { transition: background 120ms ease; }
      .m2b-table tbody tr:hover { background: #eef6f2; }
      .m2b-cell-main { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .m2b-cell-text { min-width: 0; overflow: hidden; display: flex; flex-direction: column; gap: 2px; }
      .m2b-cell-name { font-size: 12.5px; font-weight: 800; color: var(--emerald-900); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 215px; }
      .m2b-cell-sub { font-size: 11px; color: var(--ink-500); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 225px; }
      .m2b-code-chip {
        display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 6px;
        background: var(--emerald-50); border: 1px solid #cde0d6; color: var(--emerald-900);
        font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 10.5px; font-weight: 800; white-space: nowrap;
      }
      .m2b-mono { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; direction: ltr; text-align: left; }
      .m2b-badge-ok { background: #e6f6ee; color: #136c42; border: 1px solid #b4e2cb; }
      .m2b-badge-warn { background: #fdf5e4; color: #946200; border: 1px solid #edd39c; }
      .m2b-badge-err { background: #fdecec; color: #b42318; border: 1px solid #f5bcbc; }
      .m2b-badge-info { background: #e8f3fb; color: #155a8a; border: 1px solid #bad8f0; }
      .m2b-strike { text-decoration: line-through; color: var(--ink-400); font-size: 11.5px; font-weight: 600; }

      /* Form Grid, Inputs & Custom Dropdowns */
      .m2b-fg-12 { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 11px 12px; align-items: start; }
      .m2b-c-3 { grid-column: span 3; }
      .m2b-c-4 { grid-column: span 4; }
      .m2b-c-6 { grid-column: span 6; }
      .m2b-c-8 { grid-column: span 8; }
      .m2b-c-12 { grid-column: span 12; }
      .m2b-sec-div {
        grid-column: span 12; font-size: 11.5px; font-weight: 800; color: var(--emerald-800);
        padding: 4px 0 6px; border-bottom: 1px dashed #c8dbd1; display: flex; align-items: center; justify-content: space-between;
      }
      .m2b-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
      .m2b-label { font-size: 12px; font-weight: 800; color: #0c3529; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .m2b-req { color: var(--danger-700); margin-right: 2px; }
      .m2b-hint { font-size: 10.5px; font-weight: 600; color: #6b847a; }
      .m2b-input, .m2b-textarea {
        width: 100%; border-radius: 8px; background: #f5f9f7; border: 1.5px solid #b6cabf;
        color: #081813; font-size: 12.5px; font-weight: 600; outline: none;
        box-shadow: inset 0 1px 2px rgba(13,47,38,0.06); transition: all 150ms ease;
      }
      .m2b-input { height: 37px; padding: 0 11px; }
      .m2b-textarea { padding: 8px 11px; min-height: 68px; resize: vertical; line-height: 1.55; }
      .m2b-input:focus, .m2b-textarea:focus { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.16); }
      .m2b-input::placeholder, .m2b-textarea::placeholder { color: #8aa298; font-weight: 400; }
      .m2b-input[readonly], .m2b-input[disabled] { background: #edf2ef; color: #4e665c; cursor: not-allowed; }

      .m2b-select { position: relative; width: 100%; }
      .m2b-select-trigger {
        width: 100%; height: 37px; padding: 0 11px; border-radius: 8px;
        background: #f5f9f7; border: 1.5px solid #b6cabf; color: #081813;
        font-size: 12.5px; font-weight: 700; display: flex; align-items: center;
        justify-content: space-between; gap: 8px; text-align: right;
      }
      .m2b-select.is-open .m2b-select-trigger { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.16); }
      .m2b-select-trigger:disabled { background: #edf2ef; color: #5b7167; cursor: not-allowed; }
      .m2b-select-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .m2b-select-caret { font-size: 11px; color: var(--emerald-800); transition: transform 150ms ease; }
      .m2b-select.is-open .m2b-select-caret { transform: rotate(180deg); }
      .m2b-select-menu {
        position: absolute; top: calc(100% + 5px); right: 0; min-width: 100%; max-width: 360px;
        max-height: 240px; overflow-y: auto; z-index: 260; display: none; flex-direction: column; gap: 2px;
        background: #ffffff; border: 1px solid var(--border-strong); border-radius: 10px; padding: 5px;
        box-shadow: 0 14px 36px rgba(9, 33, 27, 0.2), 0 0 0 1px rgba(13, 47, 38, 0.1);
      }
      .m2b-select.is-open .m2b-select-menu { display: flex; }
      .m2b-select-opt {
        width: 100%; padding: 8px 10px; border-radius: 7px; text-align: right;
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        font-size: 12.5px; font-weight: 700; color: var(--ink-900);
      }
      .m2b-select-opt:hover { background: var(--emerald-50); color: var(--emerald-800); }
      .m2b-select-opt.is-selected { background: var(--emerald-100); color: var(--emerald-900); }
      .m2b-select-opt-sub { font-size: 10.5px; font-weight: 600; color: var(--ink-500); display: block; }

      /* Duration Widget (Catalog V46.3) */
      .m2b-dur-box {
        background: #f5f9f7; border: 1.5px solid #b6cabf; border-radius: 9px;
        padding: 8px 10px; display: flex; flex-direction: column; gap: 7px;
      }
      .m2b-dur-row { display: flex; align-items: center; gap: 6px; }
      .m2b-dur-inp {
        width: 66px; height: 32px; border-radius: 7px; background: #ffffff;
        border: 1.5px solid #b6cabf; text-align: center; font-size: 12.5px;
        font-weight: 800; color: #081813; font-variant-numeric: tabular-nums;
      }
      .m2b-dur-unit { font-size: 11.5px; font-weight: 700; color: var(--ink-700); }
      .m2b-dur-presets { display: flex; flex-wrap: wrap; gap: 4px; }
      .m2b-dur-chip {
        padding: 2px 7px; border-radius: 6px; border: 1px solid #c4d7cd; background: #ffffff;
        font-size: 10.5px; font-weight: 700; color: var(--emerald-900); transition: all 120ms ease;
      }
      .m2b-dur-chip:hover { border-color: var(--emerald-700); background: var(--emerald-50); }
      .m2b-dur-chip.is-on { background: var(--emerald-800); border-color: var(--emerald-900); color: #ffffff; }

      /* Switch Toggle */
      .m2b-switch-row {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 9px 12px; border-radius: 9px; background: #f5f9f7; border: 1.5px solid #c8dbd1;
      }
      .m2b-toggle {
        position: relative; width: 42px; height: 24px; border-radius: 999px;
        background: #c0cfc8; transition: background 150ms ease; flex-shrink: 0;
      }
      .m2b-toggle::after {
        content: ""; position: absolute; top: 3px; right: 3px; width: 18px; height: 18px;
        border-radius: 50%; background: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.25); transition: transform 150ms ease;
      }
      .m2b-toggle.is-on { background: var(--emerald-700); }
      .m2b-toggle.is-on::after { transform: translateX(-18px); }
      .m2b-toggle:disabled { opacity: 0.5; cursor: not-allowed; }

      /* Multi-select Chips & Bundle Builder */
      .m2b-chip-grid { display: flex; flex-wrap: wrap; gap: 6px; }
      .m2b-chip {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 6px 10px; border-radius: 8px; border: 1.5px solid #c4d7cd; background: #f6faf8;
        font-size: 11.5px; font-weight: 700; color: var(--ink-700); transition: all 130ms ease;
      }
      .m2b-chip:hover { border-color: var(--emerald-600); background: #eef6f2; }
      .m2b-chip.is-on { background: var(--emerald-800); border-color: var(--emerald-900); color: #ffffff; }
      .m2b-chip-price { font-size: 10.5px; font-weight: 700; color: var(--ink-500); font-variant-numeric: tabular-nums; }
      .m2b-chip.is-on .m2b-chip-price { color: #f6e7c1; }

      .m2b-bundle-group {
        background: #f8fbf9; border: 1px solid #d5e3dc; border-radius: 10px;
        padding: 10px 12px; display: flex; flex-direction: column; gap: 7px;
      }
      .m2b-bundle-group-title { font-size: 11.5px; font-weight: 800; color: var(--emerald-900); display: flex; align-items: center; justify-content: space-between; }

      .m2b-savings-box {
        background: linear-gradient(135deg, #0d2f26, #16483a); color: #f7fbf9;
        border-radius: 11px; padding: 12px 14px; border: 1px solid rgba(197,159,99,0.5);
        display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: center;
      }
      .m2b-sav-cell { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .m2b-sav-lbl { font-size: 10.5px; color: #c7ddd3; font-weight: 600; }
      .m2b-sav-val { font-size: 15px; font-weight: 800; color: #ffffff; font-variant-numeric: tabular-nums; }
      .m2b-sav-val.is-gold { color: #f4d38b; }
      .m2b-sav-val.is-warn { color: #ffb4a8; }

      /* Kebab & Smart Modal */
      .m2b-kebab-btn {
        width: 28px; height: 28px; border-radius: 7px; border: 1px solid var(--border-strong);
        background: #ffffff; color: var(--emerald-900); display: inline-flex; align-items: center; justify-content: center;
      }
      .m2b-kebab-btn:hover, .m2b-kebab-btn.is-open { background: var(--emerald-800); border-color: var(--emerald-900); color: var(--gold-400); }
      .m2b-kebab-float {
        position: fixed; z-index: 285; display: none; flex-direction: column; gap: 3px;
        min-width: 195px; padding: 6px; background: #ffffff; border: 1px solid var(--border-strong);
        border-radius: 10px; box-shadow: 0 14px 36px rgba(9, 33, 27, 0.22), 0 0 0 1px rgba(13, 47, 38, 0.1);
      }
      .m2b-kebab-float.is-open { display: flex; }
      .m2b-kebab-item {
        width: 100%; padding: 7px 10px; border-radius: 7px; font-size: 12px; font-weight: 700;
        color: var(--ink-900); display: flex; align-items: center; gap: 8px; text-align: right;
      }
      .m2b-kebab-item:hover { background: var(--emerald-50); color: var(--emerald-800); }
      .m2b-kebab-item.is-gold:hover { background: var(--gold-100); color: #7a580e; }
      .m2b-kebab-item.is-danger { color: var(--danger-700); }
      .m2b-kebab-item.is-danger:hover { background: var(--danger-100); }

      .m2b-modal-backdrop {
        position: fixed; inset: 0; background: rgba(7, 25, 20, 0.62); backdrop-filter: blur(3px);
        z-index: 245; display: none; align-items: center; justify-content: center; padding: 16px;
      }
      .m2b-modal-backdrop.is-open { display: flex; }
      .m2b-modal-win {
        width: 100%; max-width: 820px; max-height: calc(100dvh - 34px); background: #ffffff;
        border-radius: 13px; border: 1px solid rgba(197, 159, 99, 0.52);
        box-shadow: 0 22px 60px rgba(7, 25, 20, 0.36); display: flex; flex-direction: column; overflow: hidden;
      }
      .m2b-modal-win.is-shake { animation: m2bShake 280ms ease; }
      .m2b-modal-head {
        padding: 13px 18px; background: linear-gradient(90deg, #081e18, #0d2f26 50%, #144235);
        color: #f7fbf9; display: flex; align-items: center; justify-content: space-between; gap: 12px;
      }
      .m2b-modal-head h3 { font-size: 15px; font-weight: 800; margin: 0; }
      .m2b-modal-head-sub { font-size: 11px; color: #c7ddd3; font-weight: 600; }
      .m2b-modal-x {
        width: 30px; height: 30px; border-radius: 8px; background: rgba(255,255,255,0.1);
        color: #ffffff; border: 1px solid rgba(255,255,255,0.18); display: inline-flex; align-items: center; justify-content: center; font-size: 16px;
      }
      .m2b-modal-body { padding: 16px 18px; overflow-y: auto; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 13px; }
      .m2b-modal-foot {
        padding: 11px 18px; border-top: 1px solid var(--border); background: var(--surface-subtle);
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }
      .m2b-err-banner {
        display: none; background: var(--danger-100); border: 1px solid #f5bcbc; color: var(--danger-700);
        border-radius: 9px; padding: 10px 13px; font-size: 12.5px; font-weight: 700; line-height: 1.55;
      }
      .m2b-err-banner.is-show { display: block; }
      .m2b-dirty-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--gold-500); display: inline-block; }

      @keyframes m2bShake {
        0%, 100% { transform: translateX(0); }
        25% { transform: translateX(-6px); }
        50% { transform: translateX(6px); }
        75% { transform: translateX(-3px); }
      }
      @media (max-width: 1160px) {
        .m2b-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .m2b-cell-name, .m2b-cell-sub { max-width: 155px; }
      }
      @media (max-width: 720px) {
        .m2b-c-3, .m2b-c-4, .m2b-c-6, .m2b-c-8 { grid-column: span 12; }
        .m2b-savings-box { grid-template-columns: 1fr; }
        .m2b-hide-sm { display: none; }
      }
      @media (max-width: 520px) {
        .m2b-kpi-grid { grid-template-columns: 1fr; }
        .m2b-hide-xs { display: none; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. CONSTANTS, VALIDATORS & HELPERS (Build 46 Exact Parity)
   * ========================================================================= */
  const STATE_META = {
    ACTIVE: { label: 'نشط', cls: 'm2b-badge-ok' },
    DRAFT: { label: 'مسودة', cls: 'pill-gold' },
    INACTIVE: { label: 'متوقف', cls: 'm2b-badge-warn' },
    ARCHIVED: { label: 'مؤرشف', cls: 'm2b-badge-err' }
  };
  const PRICE_UNIT_LABELS = { FIXED: 'ثابت للمناسبة', HOUR: 'لكل ساعة', ITEM: 'لكل وحدة/ضيف' };
  const CURRENCY_OPTS = [
    { value: 'YER-OLD', label: 'ريال يمني قديم (YER-OLD)' }, { value: 'YER-NEW', label: 'ريال يمني جديد (YER-NEW)' },
    { value: 'SAR', label: 'SAR (ريال سعودي)' },
    { value: 'USD', label: 'USD (دولار أمريكي)' }
  ];
  const KEBAB_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
  const SEARCH_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function nowIso() { return new Date().toISOString(); }
  function uid(prefix) { return prefix + '-' + Math.random().toString(16).slice(2, 8).toUpperCase(); }

  function formatMoney(val, cur) {
    const n = Number(val || 0);
    return `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${cur || 'YER-OLD'}`;
  }
  function formatDurationAr(mins) {
    const m = Math.max(0, parseInt(mins || 0, 10));
    if (!m) return '0 د';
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

  function validateResourceCode(raw, fallbackPrefix) {
    let code = String(raw == null ? '' : raw).trim().toUpperCase();
    if (!code) code = (fallbackPrefix || 'IT') + '-' + Math.random().toString(16).slice(2, 8).toUpperCase();
    if (code.length > 31 || !/^[A-Z0-9]{1,12}[A-Z0-9_-]{0,19}$/.test(code)) {
      throw new Error('الرمز يتطلب أحرفًا لاتينية أو أرقامًا.');
    }
    return code;
  }

  function validateDecimal(raw) {
    const s = String(raw == null || raw === '' ? '0' : raw).trim();
    if (!/^\d{1,12}(?:\.\d{1,4})?$/.test(s)) throw new Error('أدخل مبلغًا صحيحًا بالدقة المسموح بها.');
    const num = Number(s);
    if (!Number.isFinite(num) || num < 0 || num > 1000000000) throw new Error('أدخل مبلغًا صحيحًا بالدقة المسموح بها.');
    return num;
  }

  function validateBoundedInt(raw, min, max) {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error('القيمة العددية خارج النطاق المسموح.');
    return n;
  }

  function validateCurrency(raw) {
    const s = String(raw || 'YER-OLD').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9-]{2,11}$/.test(s)) throw new Error('رمز العملة غير صالح.');
    return s;
  }

  function getBranches() {
    return API.db.get('org_units')
      .filter(u => (u.unit_kind || (u.parent_id ? 'BRANCH' : 'ORG')) === 'BRANCH' && (u.state || u.status) !== 'ARCHIVED')
      .map(u => ({
        id: u.id,
        code: u.unit_code || u.code || u.id,
        name: u.display_name || u.name || u.id,
        state: u.state || u.status || 'ACTIVE',
        public_listing: u.public_listing !== undefined ? Number(u.public_listing) : 1
      }));
  }

  function getOrgRecord() {
    const units = API.db.get('org_units');
    return units.find(u => (u.unit_kind || (!u.parent_id ? 'ORG' : 'BRANCH')) === 'ORG') || null;
  }

  function isSuppliersModuleEnabled() {
    const db = API.db.getAll();
    const org = getOrgRecord();
    if (org && org.booking_policy && org.booking_policy.modules && typeof org.booking_policy.modules.suppliers === 'boolean') {
      return org.booking_policy.modules.suppliers;
    }
    return !(db.meta && db.meta.modulesEnabled && db.meta.modulesEnabled.suppliers === false);
  }

  function getSuppliersList() {
    return API.db.get('suppliers').map(s => ({
      id: s.id,
      code: s.supplier_code || s.code || s.id,
      name: s.supplier_name || s.name || s.id,
      state: s.state || 'ACTIVE',
      managing_unit_id: s.managing_unit_id || null
    }));
  }

  function getCategoriesList() {
    const cats = API.db.get('catalog_categories');
    if (Array.isArray(cats) && cats.length > 0) return cats;
    return ['تجهيزات حصرية', 'كوشة وديكور', 'صوتيات وإضاءة', 'ضيافة', 'بوفيه مفتوح', 'تصوير وإخراج', 'باقات الزفاف', 'عروض موسمية'];
  }

  function computePublishAudit(item) {
    const db = API.db.getAll();
    const org = getOrgRecord();
    const customersMod = org?.booking_policy?.modules?.customers !== false && db.meta?.modulesEnabled?.customers !== false;
    const orgPublic = org && org.public_listing !== undefined ? Number(org.public_listing) === 1 : true;
    const br = getBranches().find(b => b.id === item.unit_id);
    const branchActive = br ? br.state === 'ACTIVE' : true;
    const branchPublic = br ? Number(br.public_listing) === 1 : true;
    const itemActive = item.state === 'ACTIVE';
    const itemPublic = Number(item.is_public) === 1;
    const ok = customersMod && orgPublic && branchActive && branchPublic && itemActive && itemPublic;
    return { ok, customersMod, orgPublic, branchActive, branchPublic, itemActive, itemPublic };
  }

  function countFutureActiveBlocks(itemId) {
    const now = nowIso();
    return API.db.get('calendar_blocks').filter(b =>
      b.resource_id === itemId &&
      b.state === 'ACTIVE' &&
      (b.block_kind === 'CONFIRMED' || b.block_kind === 'HOLD') &&
      String(b.busy_to || '') > now
    ).length;
  }

  function logAudit(action, target, summary) {
    const db = API.db.getAll();
    const list = Array.isArray(db.audit_events) ? db.audit_events : [];
    list.unshift({
      id: 'AUD-' + Date.now().toString(36).toUpperCase(),
      action, target, summary,
      actor_role: API.getState().roleId,
      created_at: nowIso()
    });
    db.audit_events = list.slice(0, 60);
  }

  function isPackageOrOffer(item) {
    const off = String(item?.price_rules?.offering || '').toUpperCase();
    return item.item_kind === 'SERVICE' && (off === 'PACKAGE' || off === 'OFFER');
  }

  function computeBundleSum(itemIds) {
    const all = API.db.get('catalog_items');
    let sum = 0;
    const currencies = new Set();
    (itemIds || []).forEach(id => {
      const it = all.find(x => x.id === id);
      if (it) {
        sum += Number(it.base_price || 0);
        if (it.currency_code) currencies.add(it.currency_code);
      }
    });
    return { sum, mixedCurrencies: currencies.size > 1 };
  }

  /* =========================================================================
   * 3. IDEMPOTENT MERGE-BY-ID HYDRATION (Zero-Conflict with Pack 2A & 1B)
   * ========================================================================= */
  function hydrateMod2BData() {
    if (window.MRASIM_PRODUCTION_SQL) return;
    const db = API.db.getAll();
    let changed = false;

    if (!Array.isArray(db.catalog_items)) { db.catalog_items = []; changed = true; }
    if (!Array.isArray(db.calendar_blocks)) { db.calendar_blocks = []; changed = true; }
    if (!Array.isArray(db.suppliers) || db.suppliers.length === 0) {
      db.suppliers = [
        { id: 'SUP-01', code: 'SUP-CAT-01', name: 'مؤسسة الذوق الملكي للضيافة', state: 'ACTIVE', managing_unit_id: 'BR-SAN' },
        { id: 'SUP-02', code: 'SUP-AUD-02', name: 'أضواء الخليج للصوتيات والإضاءة', state: 'ACTIVE', managing_unit_id: 'BR-ADN' }
      ];
      changed = true;
    }

    const branches = getBranches();
    const brSan = (branches.find(b => b.id === 'BR-SAN') || branches[0] || { id: 'BR-SAN' }).id;
    const brAdn = (branches.find(b => b.id === 'BR-ADN') || branches[1] || { id: brSan }).id;
    const brTaz = (branches.find(b => b.id === 'BR-TAZ') || branches[2] || { id: brSan }).id;

    // Track whether Pack 2B initial seed has already been applied once so user deletions/edits stick,
    // while still self-healing if Pack 2A ran after Pack 2B on a cold DB and wiped catalog_items.
    const hasAny2B = db.catalog_items.some(i =>
      i.item_kind === 'EXCLUSIVE_ASSET' || i.item_kind === 'AMENITY' || i.item_kind === 'SERVICE'
    );

    if (!hasAny2B) {
      const seedItems = [
        // EXCLUSIVE_ASSET (3)
        {
          id: 'EXA-SAN-001', unit_id: brSan, parent_id: null, item_kind: 'EXCLUSIVE_ASSET', item_code: 'EXA-SAN-001',
          name: 'كوشة ومنصة العروسين الملكية بإضاءة ليزر – صنعاء', state: 'ACTIVE', is_public: 1, capacity: null,
          location_label: 'مخزن التجهيزات الملكية · فرع صنعاء',
          description: 'منصة كوشة ملكية بإضاءة مسرحية متحركة وتحكم رقمي خاص بمناسبة واحدة في الفترة.',
          setup_minutes: 120, cleanup_minutes: 60, base_price: 280000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: { stock_qty: 1, requires_technician: true, prep_blocks_calendar: true, compatible_hall_ids: ['HL-SAN-001'] },
          price_rules: { category: 'كوشة وديكور', offering: 'ADDON', photo: 'ceremony', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'EXA-ADN-001', unit_id: brAdn, parent_id: null, item_kind: 'EXCLUSIVE_ASSET', item_code: 'EXA-ADN-001',
          name: 'نظام صوتيات وإضاءة مسرحية خارجية – عدن', state: 'ACTIVE', is_public: 1, capacity: null,
          location_label: 'غرفة التحكم · حديقة الكورنيش',
          description: 'نظام صوت احترافي مقاوم للرطوبة البحرية مع ميكروفونات لاسلكية وإضاءة معمارية.',
          setup_minutes: 90, cleanup_minutes: 45, base_price: 195000, currency_code: 'YER-OLD', price_unit: 'HOUR',
          attributes: { stock_qty: 1, requires_technician: true, prep_blocks_calendar: true, compatible_hall_ids: ['HL-ADN-001'] },
          price_rules: { category: 'صوتيات وإضاءة', offering: 'ADDON', photo: 'ceremony', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'EXA-TAZ-001', unit_id: brTaz, parent_id: null, item_kind: 'EXCLUSIVE_ASSET', item_code: 'EXA-TAZ-001',
          name: 'شاشة LED بانورامية عالية الدقة – تعز', state: 'INACTIVE', is_public: 0, capacity: null,
          location_label: 'مستودع قاعة تعز المركزية',
          description: 'شاشة عرض مسرحية 6×3 متر — موقوفة مؤقتاً للصيانة الدورية.',
          setup_minutes: 90, cleanup_minutes: 60, base_price: 160000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: { stock_qty: 1, requires_technician: true, prep_blocks_calendar: true, compatible_hall_ids: ['HL-TAZ-001'] },
          price_rules: { category: 'تجهيزات حصرية', offering: 'ADDON', photo: 'hall', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        // AMENITY (2)
        {
          id: 'AMN-SAN-001', unit_id: brSan, parent_id: null, item_kind: 'AMENITY', item_code: 'AMN-SAN-001',
          name: 'مواقف سيارات مظللة مع خدمة صف السيارات – صنعاء', state: 'ACTIVE', is_public: 1, capacity: null,
          location_label: 'الساحة الأمامية · البوابة الملكية',
          description: 'تنظيم دخول وخروج وخدمة صف سيارات حتى 180 مركبة طوال فترة المناسبة.',
          setup_minutes: 0, cleanup_minutes: 0, base_price: 0, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: { supply_unit: 'باقة مواقف', min_order_qty: 1, max_order_qty: 1, compatible_hall_ids: ['HL-SAN-001'] },
          price_rules: { category: 'تجهيزات حصرية', offering: '', photo: 'hall', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'AMN-TAZ-001', unit_id: brTaz, parent_id: null, item_kind: 'AMENITY', item_code: 'AMN-TAZ-001',
          name: 'طقم تنسيق طاولات VIP ومباخر نحاسية – تعز', state: 'ACTIVE', is_public: 1, capacity: null,
          location_label: 'قسم التجهيزات · تعز',
          description: 'أطقم فاخرة لكل طاولة ضيافة مع بخور عود ومباخر نحاسية تقليدية.',
          setup_minutes: 30, cleanup_minutes: 20, base_price: 15000, currency_code: 'YER-OLD', price_unit: 'ITEM',
          attributes: { supply_unit: 'طقم طاولة', min_order_qty: 5, max_order_qty: 80, compatible_hall_ids: ['HL-TAZ-001'] },
          price_rules: { category: 'ضيافة', offering: '', photo: 'table', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        // SERVICE (3)
        {
          id: 'SRV-SAN-001', unit_id: brSan, parent_id: null, item_kind: 'SERVICE', item_code: 'SRV-SAN-001',
          name: 'ضيافة القهوة العربية والتمور والشاي العدني – صنعاء', state: 'ACTIVE', is_public: 1, capacity: null,
          location_label: 'فرع صنعاء',
          description: 'طاقم ضيافة داخلي متكامل لتقديم القهوة العربية والشاي العدني طوال ساعات الحفل.',
          setup_minutes: 45, cleanup_minutes: 30, base_price: 110000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: {
            execution_mode: 'فريق داخلي', supplier_id: null, staff_count: 4, service_hours: 5, min_guests: 50,
            applicable_hall_ids: ['HL-SAN-001'], compatible_hall_ids: ['HL-SAN-001']
          },
          price_rules: { category: 'ضيافة', offering: 'SERVICE', photo: 'table', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'SRV-SAN-002', unit_id: brSan, parent_id: null, item_kind: 'SERVICE', item_code: 'SRV-SAN-002',
          name: 'بوفيه الولائم اليمنية والشرقية المفتوح – صنعاء', state: 'ACTIVE', is_public: 1, capacity: null,
          location_label: 'فرع صنعاء (تنفيذ مورد خارجي)',
          description: 'تنفيذ بوفيه مفتوح متكامل للضيوف عبر مورد الضيافة المعتمد.',
          setup_minutes: 90, cleanup_minutes: 60, base_price: 6500, currency_code: 'YER-OLD', price_unit: 'ITEM',
          attributes: {
            execution_mode: 'مورد خارجي', supplier_id: 'SUP-01', staff_count: 8, service_hours: 4, min_guests: 100,
            applicable_hall_ids: ['HL-SAN-001'], compatible_hall_ids: ['HL-SAN-001']
          },
          price_rules: { category: 'بوفيه مفتوح', offering: 'SERVICE', photo: 'banquet', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'SRV-ADN-001', unit_id: brAdn, parent_id: null, item_kind: 'SERVICE', item_code: 'SRV-ADN-001',
          name: 'تغطية تصوير فوتوغرافي وإخراج سينمائي – عدن', state: 'ACTIVE', is_public: 1, capacity: null,
          location_label: 'فرع عدن (تنفيذ مورد خارجي)',
          description: 'تصوير كامل للمناسبة مع مونتاج سينمائي عبر المورد الخارجي المعتمد.',
          setup_minutes: 30, cleanup_minutes: 15, base_price: 45000, currency_code: 'YER-OLD', price_unit: 'HOUR',
          attributes: {
            execution_mode: 'مورد خارجي', supplier_id: 'SUP-02', staff_count: 3, service_hours: 5, min_guests: 0,
            applicable_hall_ids: ['HL-ADN-001'], compatible_hall_ids: ['HL-ADN-001']
          },
          price_rules: { category: 'تصوير وإخراج', offering: 'SERVICE', photo: 'romance', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        // PACKAGE (1) & PROMOTIONAL OFFER (1) — Build 46: item_kind='SERVICE'
        {
          id: 'PKG-SAN-001', unit_id: brSan, parent_id: null, item_kind: 'SERVICE', item_code: 'PKG-SAN-001',
          name: 'باقة الزفاف الملكية الماسية – صنعاء', state: 'ACTIVE', is_public: 1, capacity: null,
          location_label: 'فرع صنعاء',
          description: 'باقة متكاملة تجمع القاعة الملكية الكبرى مع الكوشة الملكية وضيافة القهوة والشاي العدني.',
          setup_minutes: 180, cleanup_minutes: 120, base_price: 1920000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: {
            bundle_item_ids: ['HL-SAN-001', 'EXA-SAN-001', 'SRV-SAN-001'],
            bundle_components_sum: 2190000, savings_amount: 270000, savings_percent: 12.33,
            savings_note: 'توفير 270,000 YER مقارنة بالحجز المنفصل'
          },
          price_rules: { category: 'باقات الزفاف', offering: 'PACKAGE', photo: 'royal', rules: [] },
          row_version: 1, updated_at: nowIso()
        },
        {
          id: 'OFR-ADN-001', unit_id: brAdn, parent_id: null, item_kind: 'SERVICE', item_code: 'OFR-ADN-001',
          name: 'عرض شتاء الكورنيش الترويجي – عدن', state: 'ACTIVE', is_public: 1, capacity: null,
          location_label: 'فرع عدن',
          description: 'عرض ترويجي محدود المدة يجمع حديقة الكورنيش ونظام الصوتيات والإضاءة المسرحية.',
          setup_minutes: 150, cleanup_minutes: 90, base_price: 1320000, currency_code: 'YER-OLD', price_unit: 'FIXED',
          attributes: {
            bundle_item_ids: ['HL-ADN-001', 'EXA-ADN-001'],
            bundle_components_sum: 1545000, savings_amount: 225000, savings_percent: 14.56,
            savings_note: 'وفر 225,000 YER للحجوزات حتى نهاية فبراير 2027',
            valid_from: '2027-01-01', valid_to: '2027-02-28'
          },
          price_rules: {
            category: 'عروض موسمية', offering: 'OFFER', photo: 'garden',
            rules: [{ name: 'عرض شتاء الكورنيش', effective_window: { from: '2027-01-01T00:00', to: '2027-02-28T23:59' }, unit_price: 1320000, priority: 10 }]
          },
          row_version: 1, updated_at: nowIso()
        }
      ];

      seedItems.forEach(item => {
        if (!db.catalog_items.some(x => x.id === item.id)) {
          db.catalog_items.push(item);
          changed = true;
        }
      });
    }

    // Seed 1 active future calendar block on EXA-SAN-001 so 409 archive guard works live
    if (!db.calendar_blocks.some(b => b.id === 'BLK-2027-201')) {
      db.calendar_blocks.push({
        id: 'BLK-2027-201',
        resource_id: 'EXA-SAN-001',
        block_kind: 'CONFIRMED',
        state: 'ACTIVE',
        busy_from: '2027-01-20T14:00:00Z',
        busy_to: '2027-01-21T01:00:00Z',
        ref: 'BK-2027-201'
      });
      changed = true;
    }

    if (changed) API.db.replaceAll(db);
  }

  /* =========================================================================
   * 4. SHARED UI PRIMITIVES (Strict `m2b` Isolation)
   * ========================================================================= */
  let kebabEl = document.getElementById('m2bKebabFloat');
  if (!kebabEl) {
    kebabEl = document.createElement('div');
    kebabEl.id = 'm2bKebabFloat';
    kebabEl.className = 'm2b-kebab-float';
    kebabEl.setAttribute('role', 'menu');
    document.body.appendChild(kebabEl);
  }
  let activeKebabBtn = null;

  function closePopovers() {
    document.querySelectorAll('.m2b-select.is-open').forEach(el => el.classList.remove('is-open'));
    if (kebabEl) kebabEl.classList.remove('is-open');
    if (activeKebabBtn) { activeKebabBtn.classList.remove('is-open'); activeKebabBtn = null; }
  }
  document.addEventListener('click', closePopovers);
  window.addEventListener('scroll', closePopovers, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePopovers(); });

  function openKebab(anchorBtn, actions) {
    if (activeKebabBtn === anchorBtn && kebabEl.classList.contains('is-open')) { closePopovers(); return; }
    closePopovers();
    kebabEl.innerHTML = '';
    actions.forEach(act => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'm2b-kebab-item ' + (act.cls || '');
      btn.innerHTML = `<span>${act.icon || '•'}</span><span>${esc(act.label)}</span>`;
      btn.addEventListener('click', (ev) => { ev.stopPropagation(); closePopovers(); act.onClick(); });
      kebabEl.appendChild(btn);
    });
    kebabEl.classList.add('is-open');
    anchorBtn.classList.add('is-open');
    activeKebabBtn = anchorBtn;

    const r = anchorBtn.getBoundingClientRect();
    const mw = kebabEl.offsetWidth || 195;
    const mh = kebabEl.offsetHeight || 110;
    let left = r.right + 6;
    if (left + mw > window.innerWidth - 10) left = r.left - mw - 6;
    if (left < 10) left = 10;
    let top = Math.max(10, Math.min(window.innerHeight - mh - 10, r.top + (r.height - mh) / 2));
    kebabEl.style.left = left + 'px';
    kebabEl.style.top = top + 'px';
  }

  function createSelect({ options, value, placeholder, disabled, onChange }) {
    const wrap = document.createElement('div');
    wrap.className = 'm2b-select';
    const current = options.find(o => String(o.value) === String(value));
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'm2b-select-trigger';
    trigger.disabled = Boolean(disabled);
    trigger.innerHTML = `<span class="m2b-select-label">${esc(current ? current.label : (placeholder || 'اختر...'))}</span><span class="m2b-select-caret">▾</span>`;

    const menu = document.createElement('div');
    menu.className = 'm2b-select-menu';
    options.forEach(opt => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'm2b-select-opt' + (String(opt.value) === String(value) ? ' is-selected' : '');
      item.innerHTML = `<span><span>${esc(opt.label)}</span>${opt.sub ? `<span class="m2b-select-opt-sub">${esc(opt.sub)}</span>` : ''}</span>${String(opt.value) === String(value) ? '<span style="color:var(--emerald-700);">✓</span>' : ''}`;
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
    const box = document.createElement('div');
    box.className = 'm2b-dur-box';
    let current = Math.max(0, Math.min(1440, parseInt(totalMins || 0, 10)));
    const presets = [
      { m: 0, lbl: '0' }, { m: 30, lbl: '30 د' }, { m: 60, lbl: '1 س' },
      { m: 90, lbl: '1.5 س' }, { m: 120, lbl: '2 س' }, { m: 180, lbl: '3 س' }
    ];
    function render() {
      const h = Math.floor(current / 60);
      const m = current % 60;
      box.innerHTML = `
        <div class="m2b-dur-row">
          <input type="number" class="m2b-dur-inp" data-dh min="0" max="24" value="${h}" />
          <span class="m2b-dur-unit">ساعة</span>
          <input type="number" class="m2b-dur-inp" data-dm min="0" max="59" step="1" value="${m}" />
          <span class="m2b-dur-unit">دقيقة</span>
          <span class="m2b-hint" style="margin-right:auto;">(${current} د)</span>
        </div>
        <div class="m2b-dur-presets">
          ${presets.map(p => `<button type="button" class="m2b-dur-chip ${current === p.m ? 'is-on' : ''}" data-dp="${p.m}">${p.lbl}</button>`).join('')}
        </div>
      `;
      const hEl = box.querySelector('[data-dh]');
      const mEl = box.querySelector('[data-dm]');
      const syncFromInputs = () => {
        const hv = Math.max(0, Math.min(24, parseInt(hEl.value || 0, 10) || 0));
        const mv = Math.max(0, Math.min(59, parseInt(mEl.value || 0, 10) || 0));
        current = Math.min(1440, hv * 60 + mv);
        if (onChange) onChange(current);
        render();
      };
      hEl.addEventListener('change', syncFromInputs);
      mEl.addEventListener('change', syncFromInputs);
      box.querySelectorAll('[data-dp]').forEach(btn => {
        btn.addEventListener('click', () => {
          current = parseInt(btn.getAttribute('data-dp'), 10);
          if (onChange) onChange(current);
          render();
        });
      });
    }
    render();
    return box;
  }

  let modalBackdrop = document.getElementById('m2bSmartModal');
  if (!modalBackdrop) {
    modalBackdrop = document.createElement('div');
    modalBackdrop.id = 'm2bSmartModal';
    modalBackdrop.className = 'm2b-modal-backdrop';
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
      const win = modalBackdrop.querySelector('.m2b-modal-win');
      if (win) { win.classList.remove('is-shake'); void win.offsetWidth; win.classList.add('is-shake'); }
      API.toast('النافذة تحتوي على تعديلات غير محفوظة — استخدم زر الإلغاء أو الحفظ.');
    }
  });

  function openModal({ title, subtitle, renderBody, onSubmit, submitLabel, isCreateEmpty }) {
    modalState = { dirty: false, isCreateEmpty: isCreateEmpty || null };
    modalBackdrop.innerHTML = `
      <div class="m2b-modal-win" role="dialog" aria-modal="true">
        <div class="m2b-modal-head">
          <div>
            <h3>${esc(title)}</h3>
            ${subtitle ? `<div class="m2b-modal-head-sub">${esc(subtitle)}</div>` : ''}
          </div>
          <button type="button" class="m2b-modal-x" id="m2bMClose">×</button>
        </div>
        <div class="m2b-modal-body" id="m2bMBody">
          <div class="m2b-err-banner" id="m2bMErr"></div>
        </div>
        <div class="m2b-modal-foot">
          <span class="m2b-hint" id="m2bMHint">النقر خارج النافذة يغلقها تلقائياً طالما لم تُعدّل البيانات.</span>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" class="btn btn-outline" id="m2bMCancel" style="height:35px;">إلغاء</button>
            ${onSubmit ? `<button type="button" class="btn btn-primary" id="m2bMSave" style="height:35px;">${esc(submitLabel || 'حفظ')}</button>` : ''}
          </div>
        </div>
      </div>
    `;
    const bodyEl = modalBackdrop.querySelector('#m2bMBody');
    const errEl = modalBackdrop.querySelector('#m2bMErr');
    const hintEl = modalBackdrop.querySelector('#m2bMHint');
    const markDirty = () => {
      modalState.dirty = true;
      if (hintEl) hintEl.innerHTML = '<span class="m2b-dirty-dot"></span> تعديلات غير محفوظة — الإغلاق الخارجي محمي.';
    };
    const showErr = (msg) => { errEl.textContent = msg; errEl.classList.add('is-show'); bodyEl.scrollTop = 0; API.toast(msg); };

    renderBody(bodyEl, { markDirty, showErr });

    modalBackdrop.querySelector('#m2bMClose').addEventListener('click', closeModal);
    modalBackdrop.querySelector('#m2bMCancel').addEventListener('click', closeModal);
    const saveBtn = modalBackdrop.querySelector('#m2bMSave');
    if (saveBtn && onSubmit) {
      saveBtn.addEventListener('click', async () => {
        errEl.classList.remove('is-show');
        if (saveBtn.disabled) return; saveBtn.disabled=true;
        try { await onSubmit({ close: closeModal, showErr }); } catch (err) { showErr(err.message || 'تعذّر الحفظ.'); } finally { saveBtn.disabled=false; }
      });
    }
    modalBackdrop.classList.add('is-open');
  }

  /* =========================================================================
   * 5. SHARED ARCHIVE GUARD (Build 46 Exact 409 Rule)
   * ========================================================================= */
  async function attemptArchiveItem(item, onDone) {
    if (countFutureActiveBlocks(item.id) > 0) {
      API.toast('للمورد تخصيص نشط. راجع التقويم قبل إيقافه.');
      return;
    }
    const db = API.db.getAll();
    const target = db.catalog_items.find(i => i.id === item.id);
    if (!target) return;
    try {await API.db.command('catalog.save',{state:'ARCHIVED',is_public:false},item.id,Number(item.row_version));}
    catch(err){API.toast(err.message);return;}
    API.toast('تمت أرشفة العنصر بنجاح وإيقاف ظهوره العام.');
    if (onDone) onDone();
  }

  /* =========================================================================
   * 6. SCREEN 32: exclusive-assets (الموارد الحصرية والمرافق المساندة)
   * ========================================================================= */
  const assetsUi = { q: '', tab: 'ALL', branch: 'ALL', state: 'ALL' };

  function openAssetModal(existing, defaultKind, onDone) {
    const isEdit = Boolean(existing);
    const branches = getBranches();
    const cats = getCategoriesList();
    const attrs = existing?.attributes || {};

    const form = isEdit ? {
      item_kind: existing.item_kind,
      unit_id: existing.unit_id,
      item_code: existing.item_code,
      name: existing.name,
      category: existing.price_rules?.category || cats[0],
      location_label: existing.location_label || '',
      description: existing.description || '',
      setup_minutes: Number(existing.setup_minutes || 0),
      cleanup_minutes: Number(existing.cleanup_minutes || 0),
      base_price: String(existing.base_price ?? 0),
      currency_code: existing.currency_code || 'YER-OLD',
      price_unit: existing.price_unit || 'FIXED',
      state: existing.state || 'ACTIVE',
      is_public: Number(existing.is_public) === 1,
      stock_qty: String(attrs.stock_qty ?? 1),
      requires_technician: attrs.requires_technician !== false,
      prep_blocks_calendar: attrs.prep_blocks_calendar !== false,
      supply_unit: attrs.supply_unit || 'طقم / وحدة',
      min_order_qty: String(attrs.min_order_qty ?? 1),
      max_order_qty: String(attrs.max_order_qty ?? 100),
      compatible_hall_ids: new Set(Array.isArray(attrs.compatible_hall_ids) ? attrs.compatible_hall_ids : [])
    } : {
      item_kind: defaultKind || 'EXCLUSIVE_ASSET',
      unit_id: branches[0] ? branches[0].id : '',
      item_code: '',
      name: '',
      category: defaultKind === 'AMENITY' ? 'ضيافة' : 'تجهيزات حصرية',
      location_label: '',
      description: '',
      setup_minutes: defaultKind === 'AMENITY' ? 0 : 60,
      cleanup_minutes: defaultKind === 'AMENITY' ? 0 : 30,
      base_price: '0',
      currency_code: 'YER-OLD',
      price_unit: 'FIXED',
      state: 'ACTIVE',
      is_public: true,
      stock_qty: '1',
      requires_technician: true,
      prep_blocks_calendar: true,
      supply_unit: 'طقم / وحدة',
      min_order_qty: '1',
      max_order_qty: '50',
      compatible_hall_ids: new Set()
    };

    openModal({
      title: isEdit ? `تعديل ${form.item_kind === 'AMENITY' ? 'مرفق مساند' : 'مورد حصري'} · ${existing.item_code}` : (form.item_kind === 'AMENITY' ? 'إضافة مرفق مساند جديد' : 'إضافة مورد حصري جديد'),
      subtitle: 'الموارد الحصرية تحجز تقويمياً (409 guard)، بينما المرافق المساندة تُضاف للمناسبات دون تعارض زمني.',
      submitLabel: isEdit ? 'حفظ التعديلات' : 'حفظ عنصر الكتالوج',
      isCreateEmpty: () => !isEdit && !form.name.trim() && !form.item_code.trim() && !form.description.trim(),
      renderBody: (bodyEl, { markDirty }) => {
        const grid = document.createElement('div');
        grid.className = 'm2b-fg-12';
        grid.innerHTML = `
          <div class="m2b-sec-div"><span>1. الهوية الأساسية والربط</span><span class="m2b-hint">${isEdit ? 'الفرع والنوع ثابتان بعد الإنشاء' : 'اختر النوع والفرع المشغّل'}</span></div>
          <div class="m2b-field m2b-c-8">
            <label class="m2b-label"><span>الاسم<span class="m2b-req">*</span></span><span class="m2b-hint">حتى 180 حرفاً</span></label>
            <input type="text" class="m2b-input" id="m2b_a_name" maxlength="180" value="${esc(form.name)}" placeholder="مثال: كوشة ملكية بإضاءة ليزر" />
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>الرمز</span><span class="m2b-hint">لاتيني (اختياري)</span></label>
            <input type="text" class="m2b-input m2b-mono" id="m2b_a_code" maxlength="31" value="${esc(form.item_code)}" placeholder="${form.item_kind === 'AMENITY' ? 'AMN-SAN-002' : 'EXA-SAN-002'}" ${isEdit ? 'readonly' : ''} />
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>النوع<span class="m2b-req">*</span></span></label>
            <div id="m2b_a_kind_m"></div>
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>الفرع المشغّل<span class="m2b-req">*</span></span></label>
            <div id="m2b_a_branch_m"></div>
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>التصنيف</span></label>
            <div id="m2b_a_cat_m"></div>
          </div>
          <div class="m2b-field m2b-c-12">
            <label class="m2b-label"><span>الموقع أو المخزن</span></label>
            <input type="text" class="m2b-input" id="m2b_a_loc" maxlength="255" value="${esc(form.location_label)}" placeholder="مثال: مخزن التجهيزات الملكية · فرع صنعاء" />
          </div>

          <div class="m2b-sec-div"><span>2. المواصفات التشغيلية ونطاق القاعات</span><span class="m2b-hint" id="m2b_a_spec_hint"></span></div>
          <div class="m2b-c-12 m2b-fg-12" id="m2b_a_dyn_specs"></div>
          <div class="m2b-field m2b-c-12">
            <label class="m2b-label"><span>القاعات المتوافقة داخل الفرع</span><span class="m2b-hint">تركها فارغة يعني التوافق مع جميع قاعات الفرع</span></label>
            <div class="m2b-chip-grid" id="m2b_a_halls_chips"></div>
          </div>

          <div class="m2b-sec-div"><span>3. التسعير والحالة والنشر</span></div>
          <div class="m2b-field m2b-c-3">
            <label class="m2b-label"><span>السعر الأساسي</span></label>
            <input type="number" class="m2b-input m2b-mono" id="m2b_a_price" min="0" max="1000000000" step="any" value="${esc(form.base_price)}" />
          </div>
          <div class="m2b-field m2b-c-3">
            <label class="m2b-label"><span>العملة</span></label>
            <div id="m2b_a_cur_m"></div>
          </div>
          <div class="m2b-field m2b-c-3">
            <label class="m2b-label"><span>وحدة التسعير</span></label>
            <div id="m2b_a_pu_m"></div>
          </div>
          <div class="m2b-field m2b-c-3">
            <label class="m2b-label"><span>الحالة</span></label>
            <div id="m2b_a_state_m"></div>
          </div>
          <div class="m2b-field m2b-c-12">
            <div class="m2b-switch-row">
              <div>
                <div style="font-size:12.5px;font-weight:800;color:var(--emerald-900);">نشر العنصر في البوابة العامة للعملاء</div>
                <div class="m2b-hint">يُعطّل تلقائياً إذا كانت الحالة غير نشطة (Build 46).</div>
              </div>
              <button type="button" class="m2b-toggle ${form.is_public && form.state === 'ACTIVE' ? 'is-on' : ''}" id="m2b_a_pub_btn" ${form.state !== 'ACTIVE' ? 'disabled' : ''}></button>
            </div>
          </div>
          <div class="m2b-field m2b-c-12">
            <label class="m2b-label"><span>الوصف</span><span class="m2b-hint">حتى 3000 حرف</span></label>
            <textarea class="m2b-textarea" id="m2b_a_desc" maxlength="3000" placeholder="وصف مختصر للمواصفات والشروط...">${esc(form.description)}</textarea>
          </div>
        `;
        bodyEl.appendChild(grid);

        const renderHallChips = () => {
          const box = grid.querySelector('#m2b_a_halls_chips');
          const halls = API.db.get('catalog_items').filter(i => i.unit_id === form.unit_id && i.item_kind === 'HALL' && i.state !== 'ARCHIVED');
          if (!halls.length) {
            box.innerHTML = '<span class="m2b-hint">لا توجد قاعات رئيسية مسجلة في هذا الفرع حالياً.</span>';
            return;
          }
          box.innerHTML = halls.map(h => `
            <button type="button" class="m2b-chip ${form.compatible_hall_ids.has(h.id) ? 'is-on' : ''}" data-hid="${esc(h.id)}">
              <span>${esc(h.name)}</span>
              <span class="m2b-chip-price">${esc(h.item_code)}</span>
            </button>
          `).join('');
          box.querySelectorAll('[data-hid]').forEach(btn => {
            btn.addEventListener('click', () => {
              const id = btn.getAttribute('data-hid');
              if (form.compatible_hall_ids.has(id)) form.compatible_hall_ids.delete(id); else form.compatible_hall_ids.add(id);
              markDirty(); renderHallChips();
            });
          });
        };

        const renderDynamicSpecs = () => {
          const dyn = grid.querySelector('#m2b_a_dyn_specs');
          const hint = grid.querySelector('#m2b_a_spec_hint');
          if (form.item_kind === 'EXCLUSIVE_ASSET') {
            hint.textContent = 'حجز حصري تقويمي مع أوقات تركيب وفك';
            dyn.innerHTML = `
              <div class="m2b-field m2b-c-4">
                <label class="m2b-label"><span>الكمية المتاحة (وحدة)</span></label>
                <input type="number" class="m2b-input m2b-mono" id="m2b_a_qty" min="1" max="500" value="${esc(form.stock_qty)}" />
              </div>
              <div class="m2b-field m2b-c-8">
                <label class="m2b-label"><span>متطلبات التشغيل الحصري</span></label>
                <div class="m2b-switch-row" style="height:37px;padding:0 12px;">
                  <span style="font-size:12px;font-weight:700;color:var(--emerald-900);">يتطلب فنياً مختصاً ويشغل التقويم أثناء التركيب</span>
                  <button type="button" class="m2b-toggle ${form.requires_technician ? 'is-on' : ''}" id="m2b_a_tech_btn"></button>
                </div>
              </div>
              <div class="m2b-field m2b-c-6">
                <label class="m2b-label"><span>وقت التركيب قبل المناسبة</span></label>
                <div id="m2b_a_setup_w"></div>
              </div>
              <div class="m2b-field m2b-c-6">
                <label class="m2b-label"><span>وقت الفك بعد المناسبة</span></label>
                <div id="m2b_a_clean_w"></div>
              </div>
            `;
            dyn.querySelector('#m2b_a_qty').addEventListener('input', (e) => { form.stock_qty = e.target.value; markDirty(); });
            dyn.querySelector('#m2b_a_tech_btn').addEventListener('click', (e) => {
              form.requires_technician = !form.requires_technician;
              form.prep_blocks_calendar = form.requires_technician;
              e.currentTarget.classList.toggle('is-on', form.requires_technician);
              markDirty();
            });
            dyn.querySelector('#m2b_a_setup_w').appendChild(createDurationWidget(form.setup_minutes, (m) => { form.setup_minutes = m; markDirty(); }));
            dyn.querySelector('#m2b_a_clean_w').appendChild(createDurationWidget(form.cleanup_minutes, (m) => { form.cleanup_minutes = m; markDirty(); }));
          } else {
            hint.textContent = 'مرفق مساند بلا تعارض تقويمي';
            dyn.innerHTML = `
              <div class="m2b-field m2b-c-4">
                <label class="m2b-label"><span>وحدة التوريد / القياس</span></label>
                <input type="text" class="m2b-input" id="m2b_a_su" maxlength="60" value="${esc(form.supply_unit)}" placeholder="طقم طاولة / باقة مواقف" />
              </div>
              <div class="m2b-field m2b-c-4">
                <label class="m2b-label"><span>الحد الأدنى للطلب</span></label>
                <input type="number" class="m2b-input m2b-mono" id="m2b_a_minq" min="1" max="10000" value="${esc(form.min_order_qty)}" />
              </div>
              <div class="m2b-field m2b-c-4">
                <label class="m2b-label"><span>الحد الأقصى للطلب</span></label>
                <input type="number" class="m2b-input m2b-mono" id="m2b_a_maxq" min="1" max="10000" value="${esc(form.max_order_qty)}" />
              </div>
            `;
            dyn.querySelector('#m2b_a_su').addEventListener('input', (e) => { form.supply_unit = e.target.value; markDirty(); });
            dyn.querySelector('#m2b_a_minq').addEventListener('input', (e) => { form.min_order_qty = e.target.value; markDirty(); });
            dyn.querySelector('#m2b_a_maxq').addEventListener('input', (e) => { form.max_order_qty = e.target.value; markDirty(); });
          }
        };

        const renderSelects = () => {
          const mKind = grid.querySelector('#m2b_a_kind_m'); mKind.innerHTML = '';
          mKind.appendChild(createSelect({
            options: [
              { value: 'EXCLUSIVE_ASSET', label: 'مورد حصري (EXCLUSIVE_ASSET)', sub: 'يُحجز تقويمياً ويخضع لقيد 409' },
              { value: 'AMENITY', label: 'مرفق مساند (AMENITY)', sub: 'إضافة تكميلية بلا تعارض زمني' }
            ],
            value: form.item_kind, disabled: isEdit,
            onChange: (v) => { form.item_kind = v; markDirty(); renderSelects(); renderDynamicSpecs(); }
          }));

          const mBr = grid.querySelector('#m2b_a_branch_m'); mBr.innerHTML = '';
          mBr.appendChild(createSelect({
            options: branches.map(b => ({ value: b.id, label: b.name, sub: b.code })),
            value: form.unit_id, disabled: isEdit,
            onChange: (v) => { form.unit_id = v; form.compatible_hall_ids.clear(); markDirty(); renderSelects(); renderHallChips(); }
          }));

          const mCat = grid.querySelector('#m2b_a_cat_m'); mCat.innerHTML = '';
          mCat.appendChild(createSelect({
            options: cats.map(c => ({ value: c, label: c })),
            value: form.category,
            onChange: (v) => { form.category = v; markDirty(); renderSelects(); }
          }));

          const mCur = grid.querySelector('#m2b_a_cur_m'); mCur.innerHTML = '';
          mCur.appendChild(createSelect({
            options: CURRENCY_OPTS, value: form.currency_code,
            onChange: (v) => { form.currency_code = v; markDirty(); renderSelects(); }
          }));

          const mPu = grid.querySelector('#m2b_a_pu_m'); mPu.innerHTML = '';
          mPu.appendChild(createSelect({
            options: Object.keys(PRICE_UNIT_LABELS).map(k => ({ value: k, label: PRICE_UNIT_LABELS[k] })),
            value: form.price_unit,
            onChange: (v) => { form.price_unit = v; markDirty(); renderSelects(); }
          }));

          const mSt = grid.querySelector('#m2b_a_state_m'); mSt.innerHTML = '';
          mSt.appendChild(createSelect({
            options: Object.keys(STATE_META).map(k => ({ value: k, label: STATE_META[k].label })),
            value: form.state,
            onChange: (v) => {
              form.state = v;
              const pubBtn = grid.querySelector('#m2b_a_pub_btn');
              if (v !== 'ACTIVE') { form.is_public = false; pubBtn.disabled = true; pubBtn.classList.remove('is-on'); }
              else { pubBtn.disabled = false; }
              markDirty(); renderSelects();
            }
          }));
        };

        renderSelects();
        renderDynamicSpecs();
        renderHallChips();

        [['m2b_a_name', 'name'], ['m2b_a_code', 'item_code'], ['m2b_a_loc', 'location_label'], ['m2b_a_price', 'base_price'], ['m2b_a_desc', 'description']].forEach(([id, k]) => {
          const el = grid.querySelector('#' + id);
          if (el) el.addEventListener('input', () => { form[k] = el.value; markDirty(); });
        });
        const pubBtn = grid.querySelector('#m2b_a_pub_btn');
        pubBtn.addEventListener('click', () => {
          if (form.state !== 'ACTIVE') return;
          form.is_public = !form.is_public;
          pubBtn.classList.toggle('is-on', form.is_public);
          markDirty();
        });
      },
      onSubmit: async ({ close }) => {
        const db = API.db.getAll();
        const name = validateLabel(form.name, 180, true);
        const desc = validateLabel(form.description, 3000, false);
        const loc = validateLabel(form.location_label, 255, false);
        const basePrice = validateDecimal(form.base_price);
        const cur = validateCurrency(form.currency_code);
        const setupMin = validateBoundedInt(form.setup_minutes, 0, 1440);
        const cleanMin = validateBoundedInt(form.cleanup_minutes, 0, 1440);

        if (isEdit && existing.unit_id !== form.unit_id) {
          throw new Error('أنشئ موردًا مستقلًا عند الانتقال إلى فرع مختلف.');
        }
        if (isEdit && form.state !== 'ACTIVE' && countFutureActiveBlocks(existing.id) > 0) {
          throw new Error('للمورد تخصيص نشط. راجع التقويم قبل إيقافه.');
        }

        const itemAttrs = form.item_kind === 'EXCLUSIVE_ASSET' ? {
          stock_qty: validateBoundedInt(parseInt(form.stock_qty || '1', 10), 1, 500),
          requires_technician: Boolean(form.requires_technician),
          prep_blocks_calendar: Boolean(form.prep_blocks_calendar),
          compatible_hall_ids: Array.from(form.compatible_hall_ids)
        } : {
          supply_unit: validateLabel(form.supply_unit, 60, false) || 'طقم / وحدة',
          min_order_qty: validateBoundedInt(parseInt(form.min_order_qty || '1', 10), 1, 10000),
          max_order_qty: validateBoundedInt(parseInt(form.max_order_qty || '50', 10), 1, 10000),
          compatible_hall_ids: Array.from(form.compatible_hall_ids)
        };
        if (form.item_kind === 'AMENITY' && itemAttrs.min_order_qty > itemAttrs.max_order_qty) {
          throw new Error('الحد الأقصى للطلب يجب أن يكون أكبر من أو يساوي الحد الأدنى.');
        }

        const resolvedPublic = form.state === 'ACTIVE' && form.is_public ? 1 : 0;

        if (isEdit) {
          const target = db.catalog_items.find(i => i.id === existing.id);
          if (!target) throw new Error('العنصر غير موجود.');
          target.name = name;
          target.location_label = loc;
          target.description = desc;
          target.setup_minutes = setupMin;
          target.cleanup_minutes = cleanMin;
          target.base_price = basePrice;
          target.currency_code = cur;
          target.price_unit = form.price_unit;
          target.state = form.state;
          target.is_public = resolvedPublic;
          target.attributes = itemAttrs;
          target.price_rules = Object.assign({}, target.price_rules || {}, {
            category: form.category,
            offering: form.item_kind === 'EXCLUSIVE_ASSET' ? 'ADDON' : ''
          });
          target.row_version = (target.row_version || 1) + 1;
          target.updated_at = nowIso();
          logAudit('catalog.save', target.item_code, `تحديث ${form.item_kind} «${name}»`);
        } else {
          const code = validateResourceCode(form.item_code, form.item_kind === 'AMENITY' ? 'AMN' : 'EXA');
          if (db.catalog_items.some(i => i.unit_id === form.unit_id && String(i.item_code).toUpperCase() === code)) {
            throw new Error('رمز العنصر مستخدم مسبقاً في هذا الفرع.');
          }
          db.catalog_items.push({
            id: code, unit_id: form.unit_id, parent_id: null, item_kind: form.item_kind, item_code: code,
            name, state: form.state, is_public: resolvedPublic, capacity: null,
            location_label: loc, description: desc, setup_minutes: setupMin, cleanup_minutes: cleanMin,
            base_price: basePrice, currency_code: cur, price_unit: form.price_unit,
            attributes: itemAttrs,
            price_rules: { category: form.category, offering: form.item_kind === 'EXCLUSIVE_ASSET' ? 'ADDON' : '', photo: 'ceremony', rules: [] },
            row_version: 1, updated_at: nowIso()
          });
          logAudit('catalog.save', code, `إضافة ${form.item_kind} جديد «${name}»`);
        }

        const row=isEdit?db.catalog_items.find(i=>i.id===existing.id):db.catalog_items[db.catalog_items.length-1];
        await API.db.saveCatalog(row,isEdit?existing:null);
        close();
        API.toast('تم حفظ عنصر الكتالوج.');
        if (onDone) onDone();
      }
    });
  }

  function renderExclusiveAssets(container, ctx) {
    hydrateMod2BData();
    const allItems = API.db.get('catalog_items').filter(i => i.item_kind === 'EXCLUSIVE_ASSET' || i.item_kind === 'AMENITY');
    const branches = getBranches();
    const canManage = API.can('catalog');

    if (ctx && ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = '';
      if (canManage) {
        const b1 = document.createElement('button');
        b1.type = 'button'; b1.className = 'btn btn-primary'; b1.textContent = '+ مورد حصري';
        b1.addEventListener('click', () => openAssetModal(null, 'EXCLUSIVE_ASSET', () => renderExclusiveAssets(container, ctx)));
        const b2 = document.createElement('button');
        b2.type = 'button'; b2.className = 'btn btn-outline'; b2.textContent = '+ مرفق مساند';
        b2.addEventListener('click', () => openAssetModal(null, 'AMENITY', () => renderExclusiveAssets(container, ctx)));
        ctx.actionsSlot.appendChild(b1);
        ctx.actionsSlot.appendChild(b2);
      }
    }

    const exaCount = allItems.filter(i => i.item_kind === 'EXCLUSIVE_ASSET').length;
    const amnCount = allItems.filter(i => i.item_kind === 'AMENITY').length;
    const pubCount = allItems.filter(i => computePublishAudit(i).ok).length;
    const techCount = allItems.filter(i => i.item_kind === 'EXCLUSIVE_ASSET' && i.attributes?.requires_technician).length;
    const blockedCount = allItems.filter(i => countFutureActiveBlocks(i.id) > 0).length;

    container.innerHTML = `
      <div class="m2b-wrap">
        <div class="m2b-kpi-grid">
          <div class="m2b-kpi">
            <span class="m2b-kpi-label">إجمالي الموارد والمرافق</span>
            <span class="m2b-kpi-val">${allItems.length}</span>
            <span class="m2b-kpi-meta">${exaCount} مورد حصري · ${amnCount} مرفق مساند</span>
          </div>
          <div class="m2b-kpi is-ok">
            <span class="m2b-kpi-label">منشورة للعملاء</span>
            <span class="m2b-kpi-val">${pubCount}</span>
            <span class="m2b-kpi-meta">مستوفية شروط النشر الستة</span>
          </div>
          <div class="m2b-kpi is-gold">
            <span class="m2b-kpi-label">موارد بتجهيز وفني مختص</span>
            <span class="m2b-kpi-val">${techCount}</span>
            <span class="m2b-kpi-meta">تشغل التقويم أثناء التركيب والفك</span>
          </div>
          <div class="m2b-kpi is-warn">
            <span class="m2b-kpi-label">محمية بحجوزات نشطة</span>
            <span class="m2b-kpi-val">${blockedCount}</span>
            <span class="m2b-kpi-meta">تخضع لقيد الإيقاف 409</span>
          </div>
        </div>

        <div class="m2b-toolbar">
          <div class="m2b-toolbar-right">
            <div class="m2b-seg-bar" id="m2bAssetTabs">
              <button type="button" class="m2b-seg-btn ${assetsUi.tab === 'ALL' ? 'is-active' : ''}" data-atab="ALL">الكل<span class="m2b-seg-count">${allItems.length}</span></button>
              <button type="button" class="m2b-seg-btn ${assetsUi.tab === 'EXCLUSIVE_ASSET' ? 'is-active' : ''}" data-atab="EXCLUSIVE_ASSET">موارد حصرية<span class="m2b-seg-count">${exaCount}</span></button>
              <button type="button" class="m2b-seg-btn ${assetsUi.tab === 'AMENITY' ? 'is-active' : ''}" data-atab="AMENITY">مرافق مساندة<span class="m2b-seg-count">${amnCount}</span></button>
            </div>
            <div class="m2b-search-box">
              <span class="m2b-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m2bAssetSearch" value="${esc(assetsUi.q)}" placeholder="بحث بالاسم أو الرمز أو التصنيف..." />
            </div>
          </div>
          <div class="m2b-toolbar-left">
            <div id="m2bAssetBrFilter" style="width:160px;"></div>
            <div id="m2bAssetStFilter" style="width:135px;"></div>
          </div>
        </div>

        <div class="m2b-panel">
          <div class="m2b-table-wrap">
            <table class="m2b-table">
              <thead>
                <tr>
                  <th>المورد / المرفق والرمز</th>
                  <th class="m2b-hide-sm">النوع والفرع</th>
                  <th>التوفر / الكمية</th>
                  <th class="m2b-hide-sm">التركيب / الفك</th>
                  <th class="m2b-hide-xs">السعر الأساسي</th>
                  <th>الحالة والنشر</th>
                  <th style="width:42px;text-align:center;"></th>
                </tr>
              </thead>
              <tbody id="m2bAssetsTbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-atab]').forEach(btn => {
      btn.addEventListener('click', () => {
        assetsUi.tab = btn.getAttribute('data-atab');
        container.querySelectorAll('[data-atab]').forEach(b => b.classList.toggle('is-active', b === btn));
        renderRows();
      });
    });

    container.querySelector('#m2bAssetBrFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'جميع الفروع' }, ...branches.map(b => ({ value: b.id, label: b.name }))],
      value: assetsUi.branch,
      onChange: (v) => { assetsUi.branch = v; renderRows(); }
    }));
    container.querySelector('#m2bAssetStFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'كل الحالات' }, ...Object.keys(STATE_META).map(k => ({ value: k, label: STATE_META[k].label }))],
      value: assetsUi.state,
      onChange: (v) => { assetsUi.state = v; renderRows(); }
    }));
    const sInp = container.querySelector('#m2bAssetSearch');
    sInp.addEventListener('input', () => { assetsUi.q = sInp.value; renderRows(); });

    function renderRows() {
      const qN = REG.normalizeArabic(assetsUi.q);
      const list = allItems.filter(i => {
        if (assetsUi.tab !== 'ALL' && i.item_kind !== assetsUi.tab) return false;
        if (assetsUi.branch !== 'ALL' && i.unit_id !== assetsUi.branch) return false;
        if (assetsUi.state !== 'ALL' && i.state !== assetsUi.state) return false;
        if (!qN) return true;
        return REG.normalizeArabic(`${i.name} ${i.item_code} ${i.price_rules?.category || ''} ${i.location_label || ''}`).includes(qN);
      });

      const tbody = container.querySelector('#m2bAssetsTbody');
      tbody.innerHTML = list.length ? list.map(i => {
        const br = branches.find(b => b.id === i.unit_id);
        const st = STATE_META[i.state] || STATE_META.ACTIVE;
        const pub = computePublishAudit(i);
        const blocks = countFutureActiveBlocks(i.id);
        const isExa = i.item_kind === 'EXCLUSIVE_ASSET';
        const qtyTxt = isExa
          ? `${i.attributes?.stock_qty || 1} وحدة · حصري`
          : `${i.attributes?.min_order_qty || 1}–${i.attributes?.max_order_qty || 1} ${i.attributes?.supply_unit || 'وحدة'}`;
        const durTxt = (i.setup_minutes || i.cleanup_minutes)
          ? `${formatDurationAr(i.setup_minutes)} / ${formatDurationAr(i.cleanup_minutes)}`
          : '—';
        return `
          <tr>
            <td>
              <div class="m2b-cell-main">
                <span class="m2b-code-chip">${esc(i.item_code)}</span>
                <div class="m2b-cell-text">
                  <span class="m2b-cell-name">${esc(i.name)}</span>
                  <span class="m2b-cell-sub">${esc(i.price_rules?.category || 'عام')} · ${esc(i.location_label || '—')}</span>
                </div>
              </div>
            </td>
            <td class="m2b-hide-sm">
              <div class="m2b-cell-text">
                <span class="pill ${isExa ? 'pill-gold' : 'm2b-badge-info'}" style="width:fit-content;">${isExa ? 'مورد حصري' : 'مرفق مساند'}</span>
                <span class="m2b-cell-sub">${esc(br ? br.name : i.unit_id)}</span>
              </div>
            </td>
            <td><span style="font-size:11.5px;font-weight:700;color:var(--ink-700);">${esc(qtyTxt)}</span></td>
            <td class="m2b-hide-sm"><span style="font-size:11.5px;font-weight:700;color:var(--ink-700);">${esc(durTxt)}</span></td>
            <td class="m2b-hide-xs">
              <div class="m2b-cell-text">
                <span style="font-weight:800;color:var(--emerald-900);font-variant-numeric:tabular-nums;">${formatMoney(i.base_price, i.currency_code)}</span>
                <span class="m2b-cell-sub">${esc(PRICE_UNIT_LABELS[i.price_unit] || i.price_unit)}</span>
              </div>
            </td>
            <td>
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                <span class="pill ${st.cls}">${st.label}</span>
                <span class="pill ${pub.ok ? 'pill-gold' : 'pill-neutral'}">${pub.ok ? 'منشور' : 'داخلي'}</span>
                ${blocks > 0 ? '<span class="pill m2b-badge-warn" title="تخصيص نشط في التقويم">🛡 409</span>' : ''}
              </div>
            </td>
            <td style="text-align:center;">
              ${canManage ? `<button type="button" class="m2b-kebab-btn" data-ak="${esc(i.id)}">${KEBAB_SVG}</button>` : '—'}
            </td>
          </tr>
        `;
      }).join('') : '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--ink-500);font-weight:700;">لا توجد موارد أو مرافق مطابقة.</td></tr>';

      tbody.querySelectorAll('[data-ak]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const item = allItems.find(x => x.id === btn.getAttribute('data-ak'));
          if (!item) return;
          openKebab(btn, [
            { icon: '✎', label: 'تعديل البيانات والمواصفات', cls: 'is-gold', onClick: () => openAssetModal(item, item.item_kind, () => renderExclusiveAssets(container, ctx)) },
            { icon: '⊘', label: 'أرشفة العنصر (حارس 409)', cls: 'is-danger', onClick: () => attemptArchiveItem(item, () => renderExclusiveAssets(container, ctx)) }
          ]);
        });
      });
    }
    renderRows();
  }

  /* =========================================================================
   * 7. SCREEN 33: services (الخدمات والإضافات التشغيلية)
   * ========================================================================= */
  const servicesUi = { q: '', branch: 'ALL', category: 'ALL', execMode: 'ALL', state: 'ALL' };

  function openServiceModal(existing, onDone) {
    const isEdit = Boolean(existing);
    const branches = getBranches();
    const cats = getCategoriesList();
    const suppliers = getSuppliersList().filter(s => s.state === 'ACTIVE');
    const attrs = existing?.attributes || {};

    const form = isEdit ? {
      unit_id: existing.unit_id,
      item_code: existing.item_code,
      name: existing.name,
      category: existing.price_rules?.category || cats[0],
      offering: existing.price_rules?.offering || 'SERVICE',
      execution_mode: attrs.execution_mode || 'فريق داخلي',
      supplier_id: attrs.supplier_id || (suppliers[0] ? suppliers[0].id : ''),
      staff_count: String(attrs.staff_count ?? 2),
      service_hours: String(attrs.service_hours ?? 4),
      min_guests: String(attrs.min_guests ?? 0),
      setup_minutes: Number(existing.setup_minutes || 0),
      cleanup_minutes: Number(existing.cleanup_minutes || 0),
      base_price: String(existing.base_price ?? 0),
      currency_code: existing.currency_code || 'YER-OLD',
      price_unit: existing.price_unit || 'FIXED',
      state: existing.state || 'ACTIVE',
      is_public: Number(existing.is_public) === 1,
      description: existing.description || '',
      applicable_hall_ids: new Set(Array.isArray(attrs.applicable_hall_ids) ? attrs.applicable_hall_ids : (Array.isArray(attrs.compatible_hall_ids) ? attrs.compatible_hall_ids : []))
    } : {
      unit_id: branches[0] ? branches[0].id : '',
      item_code: '',
      name: '',
      category: 'ضيافة',
      offering: 'SERVICE',
      execution_mode: 'فريق داخلي',
      supplier_id: suppliers[0] ? suppliers[0].id : '',
      staff_count: '3',
      service_hours: '4',
      min_guests: '0',
      setup_minutes: 30,
      cleanup_minutes: 15,
      base_price: '0',
      currency_code: 'YER-OLD',
      price_unit: 'FIXED',
      state: 'ACTIVE',
      is_public: true,
      description: '',
      applicable_hall_ids: new Set()
    };

    openModal({
      title: isEdit ? `تعديل خدمة · ${existing.item_code}` : 'إضافة خدمة مناسبات جديدة',
      subtitle: 'تحديد جهة التنفيذ (فريق داخلي أو مورد خارجي)، وحدة التسعير، ونطاق الإتاحة للقاعات.',
      submitLabel: isEdit ? 'حفظ التعديلات' : 'حفظ الخدمة',
      isCreateEmpty: () => !isEdit && !form.name.trim() && !form.item_code.trim() && !form.description.trim(),
      renderBody: (bodyEl, { markDirty }) => {
        const grid = document.createElement('div');
        grid.className = 'm2b-fg-12';
        grid.innerHTML = `
          <div class="m2b-sec-div"><span>1. تعريف الخدمة والتصنيف</span></div>
          <div class="m2b-field m2b-c-8">
            <label class="m2b-label"><span>اسم الخدمة<span class="m2b-req">*</span></span><span class="m2b-hint">حتى 180 حرفاً</span></label>
            <input type="text" class="m2b-input" id="m2b_s_name" maxlength="180" value="${esc(form.name)}" placeholder="مثال: ضيافة القهوة العربية والتمور" />
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>الرمز</span><span class="m2b-hint">لاتيني (اختياري)</span></label>
            <input type="text" class="m2b-input m2b-mono" id="m2b_s_code" maxlength="31" value="${esc(form.item_code)}" placeholder="SRV-SAN-003" ${isEdit ? 'readonly' : ''} />
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>الفرع المشغّل<span class="m2b-req">*</span></span></label>
            <div id="m2b_s_br_m"></div>
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>التصنيف</span></label>
            <div id="m2b_s_cat_m"></div>
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>طبيعة العرض</span></label>
            <div id="m2b_s_off_m"></div>
          </div>

          <div class="m2b-sec-div"><span>2. جهة التنفيذ ونطاق القاعات</span><span class="m2b-hint">يرتبط تلقائياً بوحدة الموردين</span></div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>جهة التنفيذ</span></label>
            <div id="m2b_s_exec_m"></div>
          </div>
          <div class="m2b-field m2b-c-8" id="m2b_s_sup_wrap" style="display:${form.execution_mode === 'مورد خارجي' ? 'flex' : 'none'};">
            <label class="m2b-label"><span>المورد الخارجي المعتمد<span class="m2b-req">*</span></span><span class="m2b-hint">${isSuppliersModuleEnabled() ? 'وحدة الموردين مفعلة' : 'تنبيه: وحدة الموردين معطلة (403)'}</span></label>
            <div id="m2b_s_sup_m"></div>
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>عدد الطاقم</span></label>
            <input type="number" class="m2b-input m2b-mono" id="m2b_s_staff" min="0" max="500" value="${esc(form.staff_count)}" />
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>مدة التغطية (ساعات)</span></label>
            <input type="number" class="m2b-input m2b-mono" id="m2b_s_hrs" min="0" max="48" value="${esc(form.service_hours)}" />
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>الحد الأدنى للضيوف</span></label>
            <input type="number" class="m2b-input m2b-mono" id="m2b_s_guests" min="0" max="50000" value="${esc(form.min_guests)}" />
          </div>
          <div class="m2b-field m2b-c-12">
            <label class="m2b-label"><span>نطاق الإتاحة للقاعات</span><span class="m2b-hint">تركها فارغة يعني الإتاحة لجميع قاعات الفرع</span></label>
            <div class="m2b-chip-grid" id="m2b_s_halls_chips"></div>
          </div>

          <div class="m2b-sec-div"><span>3. التسعير والحالة والنشر</span></div>
          <div class="m2b-field m2b-c-3">
            <label class="m2b-label"><span>السعر الأساسي</span></label>
            <input type="number" class="m2b-input m2b-mono" id="m2b_s_price" min="0" max="1000000000" step="any" value="${esc(form.base_price)}" />
          </div>
          <div class="m2b-field m2b-c-3">
            <label class="m2b-label"><span>العملة</span></label>
            <div id="m2b_s_cur_m"></div>
          </div>
          <div class="m2b-field m2b-c-3">
            <label class="m2b-label"><span>وحدة التسعير</span></label>
            <div id="m2b_s_pu_m"></div>
          </div>
          <div class="m2b-field m2b-c-3">
            <label class="m2b-label"><span>الحالة</span></label>
            <div id="m2b_s_st_m"></div>
          </div>
          <div class="m2b-field m2b-c-12">
            <div class="m2b-switch-row">
              <div>
                <div style="font-size:12.5px;font-weight:800;color:var(--emerald-900);">نشر الخدمة للعملاء في البوابة</div>
                <div class="m2b-hint">يُفرض إيقافها تلقائياً إذا لم تكن الحالة نشطة.</div>
              </div>
              <button type="button" class="m2b-toggle ${form.is_public && form.state === 'ACTIVE' ? 'is-on' : ''}" id="m2b_s_pub_btn" ${form.state !== 'ACTIVE' ? 'disabled' : ''}></button>
            </div>
          </div>
          <div class="m2b-field m2b-c-12">
            <label class="m2b-label"><span>وصف الخدمة</span></label>
            <textarea class="m2b-textarea" id="m2b_s_desc" maxlength="3000" placeholder="تفاصيل التقديم والمشمولات...">${esc(form.description)}</textarea>
          </div>
        `;
        bodyEl.appendChild(grid);

        const renderHallChips = () => {
          const box = grid.querySelector('#m2b_s_halls_chips');
          const halls = API.db.get('catalog_items').filter(i => i.unit_id === form.unit_id && i.item_kind === 'HALL' && i.state !== 'ARCHIVED');
          if (!halls.length) {
            box.innerHTML = '<span class="m2b-hint">لا توجد قاعات رئيسية في هذا الفرع.</span>';
            return;
          }
          box.innerHTML = halls.map(h => `
            <button type="button" class="m2b-chip ${form.applicable_hall_ids.has(h.id) ? 'is-on' : ''}" data-shid="${esc(h.id)}">
              <span>${esc(h.name)}</span>
              <span class="m2b-chip-price">${esc(h.item_code)}</span>
            </button>
          `).join('');
          box.querySelectorAll('[data-shid]').forEach(btn => {
            btn.addEventListener('click', () => {
              const id = btn.getAttribute('data-shid');
              if (form.applicable_hall_ids.has(id)) form.applicable_hall_ids.delete(id); else form.applicable_hall_ids.add(id);
              markDirty(); renderHallChips();
            });
          });
        };

        const renderSelects = () => {
          const mBr = grid.querySelector('#m2b_s_br_m'); mBr.innerHTML = '';
          mBr.appendChild(createSelect({
            options: branches.map(b => ({ value: b.id, label: b.name, sub: b.code })),
            value: form.unit_id, disabled: isEdit,
            onChange: (v) => { form.unit_id = v; form.applicable_hall_ids.clear(); markDirty(); renderSelects(); renderHallChips(); }
          }));
          const mCat = grid.querySelector('#m2b_s_cat_m'); mCat.innerHTML = '';
          mCat.appendChild(createSelect({
            options: cats.map(c => ({ value: c, label: c })), value: form.category,
            onChange: (v) => { form.category = v; markDirty(); renderSelects(); }
          }));
          const mOff = grid.querySelector('#m2b_s_off_m'); mOff.innerHTML = '';
          mOff.appendChild(createSelect({
            options: [{ value: 'SERVICE', label: 'خدمة تشغيلية (SERVICE)' }, { value: 'ADDON', label: 'إضافة اختيارية (ADDON)' }],
            value: form.offering === 'ADDON' ? 'ADDON' : 'SERVICE',
            onChange: (v) => { form.offering = v; markDirty(); renderSelects(); }
          }));
          const mExec = grid.querySelector('#m2b_s_exec_m'); mExec.innerHTML = '';
          mExec.appendChild(createSelect({
            options: [{ value: 'فريق داخلي', label: 'فريق داخلي' }, { value: 'مورد خارجي', label: 'مورد خارجي' }],
            value: form.execution_mode,
            onChange: (v) => {
              form.execution_mode = v;
              grid.querySelector('#m2b_s_sup_wrap').style.display = v === 'مورد خارجي' ? 'flex' : 'none';
              markDirty(); renderSelects();
            }
          }));
          const mSup = grid.querySelector('#m2b_s_sup_m'); mSup.innerHTML = '';
          mSup.appendChild(createSelect({
            options: suppliers.length
              ? suppliers.map(s => ({ value: s.id, label: s.name, sub: s.code }))
              : [{ value: '', label: 'لا يوجد موردون نشطون' }],
            value: form.supplier_id,
            onChange: (v) => { form.supplier_id = v; markDirty(); renderSelects(); }
          }));
          const mCur = grid.querySelector('#m2b_s_cur_m'); mCur.innerHTML = '';
          mCur.appendChild(createSelect({
            options: CURRENCY_OPTS, value: form.currency_code,
            onChange: (v) => { form.currency_code = v; markDirty(); renderSelects(); }
          }));
          const mPu = grid.querySelector('#m2b_s_pu_m'); mPu.innerHTML = '';
          mPu.appendChild(createSelect({
            options: Object.keys(PRICE_UNIT_LABELS).map(k => ({ value: k, label: PRICE_UNIT_LABELS[k] })),
            value: form.price_unit,
            onChange: (v) => { form.price_unit = v; markDirty(); renderSelects(); }
          }));
          const mSt = grid.querySelector('#m2b_s_st_m'); mSt.innerHTML = '';
          mSt.appendChild(createSelect({
            options: Object.keys(STATE_META).map(k => ({ value: k, label: STATE_META[k].label })),
            value: form.state,
            onChange: (v) => {
              form.state = v;
              const pubBtn = grid.querySelector('#m2b_s_pub_btn');
              if (v !== 'ACTIVE') { form.is_public = false; pubBtn.disabled = true; pubBtn.classList.remove('is-on'); }
              else { pubBtn.disabled = false; }
              markDirty(); renderSelects();
            }
          }));
        };

        renderSelects();
        renderHallChips();

        [['m2b_s_name', 'name'], ['m2b_s_code', 'item_code'], ['m2b_s_staff', 'staff_count'], ['m2b_s_hrs', 'service_hours'], ['m2b_s_guests', 'min_guests'], ['m2b_s_price', 'base_price'], ['m2b_s_desc', 'description']].forEach(([id, k]) => {
          const el = grid.querySelector('#' + id);
          if (el) el.addEventListener('input', () => { form[k] = el.value; markDirty(); });
        });
        const pubBtn = grid.querySelector('#m2b_s_pub_btn');
        pubBtn.addEventListener('click', () => {
          if (form.state !== 'ACTIVE') return;
          form.is_public = !form.is_public;
          pubBtn.classList.toggle('is-on', form.is_public);
          markDirty();
        });
      },
      onSubmit: async ({ close }) => {
        const db = API.db.getAll();
        const name = validateLabel(form.name, 180, true);
        const desc = validateLabel(form.description, 3000, false);
        const basePrice = validateDecimal(form.base_price);
        const cur = validateCurrency(form.currency_code);

        if (isEdit && existing.unit_id !== form.unit_id) {
          throw new Error('أنشئ موردًا مستقلًا عند الانتقال إلى فرع مختلف.');
        }
        if (form.execution_mode === 'مورد خارجي') {
          if (!isSuppliersModuleEnabled()) {
            throw new Error('وحدة الموردين غير مفعلة؛ استخدم التنفيذ الداخلي.');
          }
          if (!form.supplier_id) throw new Error('اختر المورد الخارجي المعتمد لتنفيذ الخدمة.');
        }

        const hallIds = Array.from(form.applicable_hall_ids);
        const attrsObj = {
          execution_mode: form.execution_mode,
          supplier_id: form.execution_mode === 'مورد خارجي' ? form.supplier_id : null,
          staff_count: validateBoundedInt(parseInt(form.staff_count || '0', 10), 0, 500),
          service_hours: validateBoundedInt(parseInt(form.service_hours || '0', 10), 0, 48),
          min_guests: validateBoundedInt(parseInt(form.min_guests || '0', 10), 0, 50000),
          applicable_hall_ids: hallIds,
          compatible_hall_ids: hallIds
        };

        const resolvedPublic = form.state === 'ACTIVE' && form.is_public ? 1 : 0;

        if (isEdit) {
          const target = db.catalog_items.find(i => i.id === existing.id);
          if (!target) throw new Error('الخدمة غير موجودة.');
          target.name = name;
          target.description = desc;
          target.base_price = basePrice;
          target.currency_code = cur;
          target.price_unit = form.price_unit;
          target.state = form.state;
          target.is_public = resolvedPublic;
          target.attributes = attrsObj;
          target.price_rules = Object.assign({}, target.price_rules || {}, { category: form.category, offering: form.offering });
          target.row_version = (target.row_version || 1) + 1;
          target.updated_at = nowIso();
          logAudit('catalog.save', target.item_code, `تحديث الخدمة «${name}» (${form.execution_mode})`);
        } else {
          const code = validateResourceCode(form.item_code, 'SRV');
          if (db.catalog_items.some(i => i.unit_id === form.unit_id && String(i.item_code).toUpperCase() === code)) {
            throw new Error('رمز العنصر مستخدم مسبقاً في هذا الفرع.');
          }
          const br = branches.find(b => b.id === form.unit_id);
          db.catalog_items.push({
            id: code, unit_id: form.unit_id, parent_id: null, item_kind: 'SERVICE', item_code: code,
            name, state: form.state, is_public: resolvedPublic, capacity: null,
            location_label: br ? br.name : '', description: desc, setup_minutes: form.setup_minutes, cleanup_minutes: form.cleanup_minutes,
            base_price: basePrice, currency_code: cur, price_unit: form.price_unit,
            attributes: attrsObj,
            price_rules: { category: form.category, offering: form.offering, photo: 'table', rules: [] },
            row_version: 1, updated_at: nowIso()
          });
          logAudit('catalog.save', code, `إضافة خدمة جديدة «${name}»`);
        }

        const row=isEdit?db.catalog_items.find(i=>i.id===existing.id):db.catalog_items[db.catalog_items.length-1];
        await API.db.saveCatalog(row,isEdit?existing:null);
        close();
        API.toast('تم حفظ عنصر الكتالوج.');
        if (onDone) onDone();
      }
    });
  }

  function renderServices(container, ctx) {
    hydrateMod2BData();
    const allServices = API.db.get('catalog_items').filter(i => i.item_kind === 'SERVICE' && !isPackageOrOffer(i));
    const branches = getBranches();
    const suppliers = getSuppliersList();
    const cats = getCategoriesList();
    const canManage = API.can('catalog');

    if (ctx && ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = '';
      if (canManage) {
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'btn btn-primary'; btn.textContent = '+ إضافة خدمة مناسبات';
        btn.addEventListener('click', () => openServiceModal(null, () => renderServices(container, ctx)));
        ctx.actionsSlot.appendChild(btn);
      }
    }

    const internalCount = allServices.filter(s => s.attributes?.execution_mode !== 'مورد خارجي').length;
    const externalCount = allServices.length - internalCount;
    const pubCount = allServices.filter(s => computePublishAudit(s).ok).length;
    const fixedCount = allServices.filter(s => s.price_unit === 'FIXED').length;
    const hrCount = allServices.filter(s => s.price_unit === 'HOUR').length;
    const itemCount = allServices.filter(s => s.price_unit === 'ITEM').length;

    container.innerHTML = `
      <div class="m2b-wrap">
        <div class="m2b-kpi-grid">
          <div class="m2b-kpi">
            <span class="m2b-kpi-label">إجمالي الخدمات والإضافات</span>
            <span class="m2b-kpi-val">${allServices.length}</span>
            <span class="m2b-kpi-meta">${internalCount} فريق داخلي · ${externalCount} مورد خارجي</span>
          </div>
          <div class="m2b-kpi is-ok">
            <span class="m2b-kpi-label">منشورة للعملاء</span>
            <span class="m2b-kpi-val">${pubCount}</span>
            <span class="m2b-kpi-meta">متاحة للاختيار في الحجز</span>
          </div>
          <div class="m2b-kpi is-gold">
            <span class="m2b-kpi-label">منفذة عبر مورد خارجي</span>
            <span class="m2b-kpi-val">${externalCount}</span>
            <span class="m2b-kpi-meta">${isSuppliersModuleEnabled() ? 'وحدة الموردين مفعّلة' : 'تنبيه: وحدة الموردين معطلة'}</span>
          </div>
          <div class="m2b-kpi is-info">
            <span class="m2b-kpi-label">توزيع وحدات التسعير</span>
            <span class="m2b-kpi-val">${fixedCount} / ${hrCount} / ${itemCount}</span>
            <span class="m2b-kpi-meta">ثابت · ساعة · وحدة/ضيف</span>
          </div>
        </div>

        <div class="m2b-toolbar">
          <div class="m2b-toolbar-right">
            <div class="m2b-search-box">
              <span class="m2b-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m2bSrvSearch" value="${esc(servicesUi.q)}" placeholder="بحث باسم الخدمة أو الرمز أو المورد..." />
            </div>
            <div id="m2bSrvBrFilter" style="width:155px;"></div>
            <div id="m2bSrvCatFilter" style="width:145px;"></div>
          </div>
          <div class="m2b-toolbar-left">
            <div id="m2bSrvExecFilter" style="width:140px;"></div>
            <div id="m2bSrvStFilter" style="width:125px;"></div>
          </div>
        </div>

        <div class="m2b-panel">
          <div class="m2b-table-wrap">
            <table class="m2b-table">
              <thead>
                <tr>
                  <th>الخدمة والرمز</th>
                  <th class="m2b-hide-sm">الفرع ونطاق القاعات</th>
                  <th>جهة التنفيذ</th>
                  <th class="m2b-hide-sm">الطاقم / المدة</th>
                  <th class="m2b-hide-xs">السعر ووحدة التسعير</th>
                  <th>الحالة والنشر</th>
                  <th style="width:42px;text-align:center;"></th>
                </tr>
              </thead>
              <tbody id="m2bSrvTbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#m2bSrvBrFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'جميع الفروع' }, ...branches.map(b => ({ value: b.id, label: b.name }))],
      value: servicesUi.branch, onChange: (v) => { servicesUi.branch = v; renderRows(); }
    }));
    container.querySelector('#m2bSrvCatFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'كل التصنيفات' }, ...cats.map(c => ({ value: c, label: c }))],
      value: servicesUi.category, onChange: (v) => { servicesUi.category = v; renderRows(); }
    }));
    container.querySelector('#m2bSrvExecFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'كل جهات التنفيذ' }, { value: 'فريق داخلي', label: 'فريق داخلي' }, { value: 'مورد خارجي', label: 'مورد خارجي' }],
      value: servicesUi.execMode, onChange: (v) => { servicesUi.execMode = v; renderRows(); }
    }));
    container.querySelector('#m2bSrvStFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'كل الحالات' }, ...Object.keys(STATE_META).map(k => ({ value: k, label: STATE_META[k].label }))],
      value: servicesUi.state, onChange: (v) => { servicesUi.state = v; renderRows(); }
    }));
    const sInp = container.querySelector('#m2bSrvSearch');
    sInp.addEventListener('input', () => { servicesUi.q = sInp.value; renderRows(); });

    function renderRows() {
      const qN = REG.normalizeArabic(servicesUi.q);
      const list = allServices.filter(s => {
        if (servicesUi.branch !== 'ALL' && s.unit_id !== servicesUi.branch) return false;
        if (servicesUi.category !== 'ALL' && (s.price_rules?.category || '') !== servicesUi.category) return false;
        if (servicesUi.execMode !== 'ALL' && (s.attributes?.execution_mode || 'فريق داخلي') !== servicesUi.execMode) return false;
        if (servicesUi.state !== 'ALL' && s.state !== servicesUi.state) return false;
        if (!qN) return true;
        const sup = suppliers.find(x => x.id === s.attributes?.supplier_id);
        return REG.normalizeArabic(`${s.name} ${s.item_code} ${s.price_rules?.category || ''} ${sup ? sup.name : ''}`).includes(qN);
      });

      const tbody = container.querySelector('#m2bSrvTbody');
      tbody.innerHTML = list.length ? list.map(s => {
        const br = branches.find(b => b.id === s.unit_id);
        const st = STATE_META[s.state] || STATE_META.ACTIVE;
        const pub = computePublishAudit(s);
        const isExt = s.attributes?.execution_mode === 'مورد خارجي';
        const sup = isExt ? suppliers.find(x => x.id === s.attributes?.supplier_id) : null;
        const hallCount = (s.attributes?.applicable_hall_ids || s.attributes?.compatible_hall_ids || []).length;
        const scopeTxt = hallCount ? `${hallCount} قاعات محددة` : 'جميع قاعات الفرع';
        return `
          <tr>
            <td>
              <div class="m2b-cell-main">
                <span class="m2b-code-chip">${esc(s.item_code)}</span>
                <div class="m2b-cell-text">
                  <span class="m2b-cell-name">${esc(s.name)}</span>
                  <span class="m2b-cell-sub">${esc(s.price_rules?.category || 'خدمات')}</span>
                </div>
              </div>
            </td>
            <td class="m2b-hide-sm">
              <div class="m2b-cell-text">
                <span style="font-size:12px;font-weight:700;color:var(--ink-900);">${esc(br ? br.name : s.unit_id)}</span>
                <span class="m2b-cell-sub">${esc(scopeTxt)}</span>
              </div>
            </td>
            <td>
              <div class="m2b-cell-text">
                <span class="pill ${isExt ? 'pill-gold' : 'm2b-badge-ok'}" style="width:fit-content;">${isExt ? 'مورد خارجي' : 'فريق داخلي'}</span>
                ${sup ? `<span class="m2b-cell-sub">${esc(sup.name)}</span>` : ''}
              </div>
            </td>
            <td class="m2b-hide-sm"><span style="font-size:11.5px;font-weight:700;color:var(--ink-700);">${s.attributes?.staff_count || 0} أفراد · ${s.attributes?.service_hours || 0} س</span></td>
            <td class="m2b-hide-xs">
              <div class="m2b-cell-text">
                <span style="font-weight:800;color:var(--emerald-900);font-variant-numeric:tabular-nums;">${formatMoney(s.base_price, s.currency_code)}</span>
                <span class="m2b-cell-sub">${esc(PRICE_UNIT_LABELS[s.price_unit] || s.price_unit)}</span>
              </div>
            </td>
            <td>
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                <span class="pill ${st.cls}">${st.label}</span>
                <span class="pill ${pub.ok ? 'pill-gold' : 'pill-neutral'}">${pub.ok ? 'منشور' : 'داخلي'}</span>
              </div>
            </td>
            <td style="text-align:center;">
              ${canManage ? `<button type="button" class="m2b-kebab-btn" data-sk="${esc(s.id)}">${KEBAB_SVG}</button>` : '—'}
            </td>
          </tr>
        `;
      }).join('') : '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--ink-500);font-weight:700;">لا توجد خدمات مطابقة.</td></tr>';

      tbody.querySelectorAll('[data-sk]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const item = allServices.find(x => x.id === btn.getAttribute('data-sk'));
          if (!item) return;
          openKebab(btn, [
            { icon: '✎', label: 'تعديل الخدمة والنطاق', cls: 'is-gold', onClick: () => openServiceModal(item, () => renderServices(container, ctx)) },
            { icon: '⊘', label: 'أرشفة الخدمة', cls: 'is-danger', onClick: () => attemptArchiveItem(item, () => renderServices(container, ctx)) }
          ]);
        });
      });
    }
    renderRows();
  }

  /* =========================================================================
   * 8. SCREEN 34: packages (الباقات المتكاملة والعروض الترويجية)
   * ========================================================================= */
  const pkgsUi = { q: '', tab: 'ALL', branch: 'ALL', state: 'ALL' };

  function openPackageModal(existing, defaultOffering, onDone) {
    const isEdit = Boolean(existing);
    const branches = getBranches();
    const cats = getCategoriesList();
    const attrs = existing?.attributes || {};

    const form = isEdit ? {
      offering: existing.price_rules?.offering === 'OFFER' ? 'OFFER' : 'PACKAGE',
      unit_id: existing.unit_id,
      item_code: existing.item_code,
      name: existing.name,
      category: existing.price_rules?.category || (existing.price_rules?.offering === 'OFFER' ? 'عروض موسمية' : 'باقات الزفاف'),
      bundle_item_ids: new Set(Array.isArray(attrs.bundle_item_ids) ? attrs.bundle_item_ids : []),
      base_price: String(existing.base_price ?? 0),
      currency_code: existing.currency_code || 'YER-OLD',
      valid_from: attrs.valid_from || '',
      valid_to: attrs.valid_to || '',
      savings_note: attrs.savings_note || '',
      state: existing.state || 'ACTIVE',
      is_public: Number(existing.is_public) === 1,
      description: existing.description || ''
    } : {
      offering: defaultOffering === 'OFFER' ? 'OFFER' : 'PACKAGE',
      unit_id: branches[0] ? branches[0].id : '',
      item_code: '',
      name: '',
      category: defaultOffering === 'OFFER' ? 'عروض موسمية' : 'باقات الزفاف',
      bundle_item_ids: new Set(),
      base_price: '0',
      currency_code: 'YER-OLD',
      valid_from: defaultOffering === 'OFFER' ? '2027-01-01' : '',
      valid_to: defaultOffering === 'OFFER' ? '2027-03-31' : '',
      savings_note: '',
      state: 'ACTIVE',
      is_public: true,
      description: ''
    };

    openModal({
      title: isEdit
        ? `تعديل ${form.offering === 'OFFER' ? 'عرض ترويجي' : 'باقة متكاملة'} · ${existing.item_code}`
        : (form.offering === 'OFFER' ? 'إنشاء عرض ترويجي محدود المدة' : 'إنشاء باقة متكاملة جديدة'),
      subtitle: 'تُحفظ بنوع SERVICE وفق Build 46 مع حساب آلي لمجموع المكونات ومقدار التوفير.',
      submitLabel: isEdit ? 'حفظ التعديلات' : 'اعتماد وحفظ',
      isCreateEmpty: () => !isEdit && !form.name.trim() && !form.item_code.trim() && form.bundle_item_ids.size === 0,
      renderBody: (bodyEl, { markDirty }) => {
        const grid = document.createElement('div');
        grid.className = 'm2b-fg-12';
        grid.innerHTML = `
          <div class="m2b-sec-div"><span>1. تصنيف الباقة / العرض والفرع</span></div>
          <div class="m2b-field m2b-c-8">
            <label class="m2b-label"><span>الاسم<span class="m2b-req">*</span></span><span class="m2b-hint">حتى 180 حرفاً</span></label>
            <input type="text" class="m2b-input" id="m2b_p_name" maxlength="180" value="${esc(form.name)}" placeholder="مثال: باقة الزفاف الملكية الذهبية" />
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>الرمز</span><span class="m2b-hint">لاتيني (اختياري)</span></label>
            <input type="text" class="m2b-input m2b-mono" id="m2b_p_code" maxlength="31" value="${esc(form.item_code)}" placeholder="${form.offering === 'OFFER' ? 'OFR-SAN-002' : 'PKG-SAN-002'}" ${isEdit ? 'readonly' : ''} />
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>نوع العرض<span class="m2b-req">*</span></span></label>
            <div id="m2b_p_off_m"></div>
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>الفرع<span class="m2b-req">*</span></span></label>
            <div id="m2b_p_br_m"></div>
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>التصنيف</span></label>
            <div id="m2b_p_cat_m"></div>
          </div>

          <div class="m2b-sec-div"><span>2. منشئ الباقة (مكونات نفس الفرع)</span><span class="m2b-hint" id="m2b_p_comp_cnt">0 مكونات محددة</span></div>
          <div class="m2b-c-12" id="m2b_p_builder" style="display:flex;flex-direction:column;gap:8px;"></div>

          <div class="m2b-c-12">
            <div class="m2b-savings-box" id="m2b_p_sav_box"></div>
          </div>

          <div class="m2b-sec-div"><span>3. السعر والصلاحية والنشر</span></div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>سعر الباقة / العرض<span class="m2b-req">*</span></span></label>
            <input type="number" class="m2b-input m2b-mono" id="m2b_p_price" min="0" max="1000000000" step="any" value="${esc(form.base_price)}" />
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>العملة</span></label>
            <div id="m2b_p_cur_m"></div>
          </div>
          <div class="m2b-field m2b-c-4">
            <label class="m2b-label"><span>الحالة</span></label>
            <div id="m2b_p_st_m"></div>
          </div>
          <div class="m2b-field m2b-c-6" id="m2b_p_vf_wrap" style="display:${form.offering === 'OFFER' ? 'flex' : 'none'};">
            <label class="m2b-label"><span>بداية العرض الترويجي<span class="m2b-req">*</span></span></label>
            <input type="date" class="m2b-input m2b-mono" id="m2b_p_vf" value="${esc(form.valid_from)}" />
          </div>
          <div class="m2b-field m2b-c-6" id="m2b_p_vt_wrap" style="display:${form.offering === 'OFFER' ? 'flex' : 'none'};">
            <label class="m2b-label"><span>نهاية العرض الترويجي<span class="m2b-req">*</span></span></label>
            <input type="date" class="m2b-input m2b-mono" id="m2b_p_vt" value="${esc(form.valid_to)}" />
          </div>
          <div class="m2b-field m2b-c-12">
            <label class="m2b-label"><span>ملاحظة التوفير الترويجية</span></label>
            <input type="text" class="m2b-input" id="m2b_p_snote" maxlength="160" value="${esc(form.savings_note)}" placeholder="مثال: وفر 15% عند حجز الباقة كاملة" />
          </div>
          <div class="m2b-field m2b-c-12">
            <div class="m2b-switch-row">
              <div>
                <div style="font-size:12.5px;font-weight:800;color:var(--emerald-900);">نشر الباقة / العرض في البوابة العامة</div>
                <div class="m2b-hint">يخضع لتدقيق النشر ذي الشروط الستة.</div>
              </div>
              <button type="button" class="m2b-toggle ${form.is_public && form.state === 'ACTIVE' ? 'is-on' : ''}" id="m2b_p_pub_btn" ${form.state !== 'ACTIVE' ? 'disabled' : ''}></button>
            </div>
          </div>
          <div class="m2b-field m2b-c-12">
            <label class="m2b-label"><span>الوصف والشروط</span></label>
            <textarea class="m2b-textarea" id="m2b_p_desc" maxlength="3000" placeholder="وصف المزايا المشمولة وشروط الاستفادة...">${esc(form.description)}</textarea>
          </div>
        `;
        bodyEl.appendChild(grid);

        const updateSavingsBox = () => {
          const { sum, mixedCurrencies } = computeBundleSum(Array.from(form.bundle_item_ids));
          const price = Number(form.base_price || 0);
          const diff = sum - price;
          const pct = sum > 0 ? ((diff / sum) * 100) : 0;
          const box = grid.querySelector('#m2b_p_sav_box');
          grid.querySelector('#m2b_p_comp_cnt').textContent = `${form.bundle_item_ids.size} مكونات محددة`;
          const diffCls = diff >= 0 ? 'is-gold' : 'is-warn';
          const diffLbl = diff >= 0 ? `وفر ${formatMoney(diff, form.currency_code)} (${pct.toFixed(1)}%)` : `أعلى بـ ${formatMoney(Math.abs(diff), form.currency_code)}`;
          box.innerHTML = `
            <div class="m2b-sav-cell">
              <span class="m2b-sav-lbl">مجموع المكونات الفردية</span>
              <span class="m2b-sav-val">${formatMoney(sum, form.currency_code)}</span>
            </div>
            <div class="m2b-sav-cell">
              <span class="m2b-sav-lbl">سعر ${form.offering === 'OFFER' ? 'العرض' : 'الباقة'} المعتمد</span>
              <span class="m2b-sav-val">${formatMoney(price, form.currency_code)}</span>
            </div>
            <div class="m2b-sav-cell">
              <span class="m2b-sav-lbl">${mixedCurrencies ? 'ملاحظة: عملات متعددة' : 'مقدار التوفير للعميل'}</span>
              <span class="m2b-sav-val ${diffCls}">${diffLbl}</span>
            </div>
          `;
        };

        const renderBuilder = () => {
          const bBox = grid.querySelector('#m2b_p_builder');
          const branchItems = API.db.get('catalog_items').filter(i =>
            i.unit_id === form.unit_id && i.state !== 'ARCHIVED' && !isPackageOrOffer(i) && (!existing || i.id !== existing.id)
          );
          const groups = [
            { title: 'القاعات والأجنحة', items: branchItems.filter(i => i.item_kind === 'HALL' || i.item_kind === 'HALL_SECTION') },
            { title: 'الموارد الحصرية والمرافق', items: branchItems.filter(i => i.item_kind === 'EXCLUSIVE_ASSET' || i.item_kind === 'AMENITY') },
            { title: 'الخدمات والإضافات', items: branchItems.filter(i => i.item_kind === 'SERVICE') }
          ];
          bBox.innerHTML = groups.map(g => `
            <div class="m2b-bundle-group">
              <div class="m2b-bundle-group-title"><span>${g.title}</span><span class="m2b-hint">${g.items.length} متاح</span></div>
              <div class="m2b-chip-grid">
                ${g.items.length ? g.items.map(it => `
                  <button type="button" class="m2b-chip ${form.bundle_item_ids.has(it.id) ? 'is-on' : ''}" data-bid="${esc(it.id)}">
                    <span>${esc(it.name)}</span>
                    <span class="m2b-chip-price">${formatMoney(it.base_price, it.currency_code)}</span>
                  </button>
                `).join('') : '<span class="m2b-hint">لا توجد عناصر في هذه الفئة ضمن الفرع المحدد.</span>'}
              </div>
            </div>
          `).join('');
          bBox.querySelectorAll('[data-bid]').forEach(btn => {
            btn.addEventListener('click', () => {
              const id = btn.getAttribute('data-bid');
              if (form.bundle_item_ids.has(id)) form.bundle_item_ids.delete(id); else form.bundle_item_ids.add(id);
              markDirty();
              // Suggest 10% discounted bundle price when user is creating and hasn't typed a price yet
              if (!isEdit && (!form.base_price || Number(form.base_price) === 0)) {
                const { sum } = computeBundleSum(Array.from(form.bundle_item_ids));
                if (sum > 0) {
                  form.base_price = String(Math.round(sum * 0.9));
                  const pInp = grid.querySelector('#m2b_p_price');
                  if (pInp) pInp.value = form.base_price;
                }
              }
              renderBuilder();
              updateSavingsBox();
            });
          });
          updateSavingsBox();
        };

        const renderSelects = () => {
          const mOff = grid.querySelector('#m2b_p_off_m'); mOff.innerHTML = '';
          mOff.appendChild(createSelect({
            options: [
              { value: 'PACKAGE', label: 'باقة متكاملة (PACKAGE)', sub: 'باقة دائمة بلا تاريخ انتهاء' },
              { value: 'OFFER', label: 'عرض ترويجي (OFFER)', sub: 'عرض موسمي بفترة صلاحية محددة' }
            ],
            value: form.offering,
            onChange: (v) => {
              form.offering = v;
              grid.querySelector('#m2b_p_vf_wrap').style.display = v === 'OFFER' ? 'flex' : 'none';
              grid.querySelector('#m2b_p_vt_wrap').style.display = v === 'OFFER' ? 'flex' : 'none';
              markDirty(); renderSelects(); updateSavingsBox();
            }
          }));
          const mBr = grid.querySelector('#m2b_p_br_m'); mBr.innerHTML = '';
          mBr.appendChild(createSelect({
            options: branches.map(b => ({ value: b.id, label: b.name, sub: b.code })),
            value: form.unit_id, disabled: isEdit,
            onChange: (v) => { form.unit_id = v; form.bundle_item_ids.clear(); markDirty(); renderSelects(); renderBuilder(); }
          }));
          const mCat = grid.querySelector('#m2b_p_cat_m'); mCat.innerHTML = '';
          mCat.appendChild(createSelect({
            options: cats.map(c => ({ value: c, label: c })), value: form.category,
            onChange: (v) => { form.category = v; markDirty(); renderSelects(); }
          }));
          const mCur = grid.querySelector('#m2b_p_cur_m'); mCur.innerHTML = '';
          mCur.appendChild(createSelect({
            options: CURRENCY_OPTS, value: form.currency_code,
            onChange: (v) => { form.currency_code = v; markDirty(); renderSelects(); updateSavingsBox(); }
          }));
          const mSt = grid.querySelector('#m2b_p_st_m'); mSt.innerHTML = '';
          mSt.appendChild(createSelect({
            options: Object.keys(STATE_META).map(k => ({ value: k, label: STATE_META[k].label })),
            value: form.state,
            onChange: (v) => {
              form.state = v;
              const pubBtn = grid.querySelector('#m2b_p_pub_btn');
              if (v !== 'ACTIVE') { form.is_public = false; pubBtn.disabled = true; pubBtn.classList.remove('is-on'); }
              else { pubBtn.disabled = false; }
              markDirty(); renderSelects();
            }
          }));
        };

        renderSelects();
        renderBuilder();

        [['m2b_p_name', 'name'], ['m2b_p_code', 'item_code'], ['m2b_p_vf', 'valid_from'], ['m2b_p_vt', 'valid_to'], ['m2b_p_snote', 'savings_note'], ['m2b_p_desc', 'description']].forEach(([id, k]) => {
          const el = grid.querySelector('#' + id);
          if (el) el.addEventListener('input', () => { form[k] = el.value; markDirty(); });
        });
        grid.querySelector('#m2b_p_price').addEventListener('input', (e) => { form.base_price = e.target.value; markDirty(); updateSavingsBox(); });
        const pubBtn = grid.querySelector('#m2b_p_pub_btn');
        pubBtn.addEventListener('click', () => {
          if (form.state !== 'ACTIVE') return;
          form.is_public = !form.is_public;
          pubBtn.classList.toggle('is-on', form.is_public);
          markDirty();
        });
      },
      onSubmit: async ({ close }) => {
        const db = API.db.getAll();
        const name = validateLabel(form.name, 180, true);
        const desc = validateLabel(form.description, 3000, false);
        const basePrice = validateDecimal(form.base_price);
        const cur = validateCurrency(form.currency_code);

        if (isEdit && existing.unit_id !== form.unit_id) {
          throw new Error('أنشئ موردًا مستقلًا عند الانتقال إلى فرع مختلف.');
        }
        const selectedIds = Array.from(form.bundle_item_ids);
        if (selectedIds.length === 0) {
          throw new Error('اختر مكوّناً واحداً على الأقل لتكوين الباقة أو العرض.');
        }
        let promoRules = [];
        if (form.offering === 'OFFER') {
          if (!form.valid_from || !form.valid_to) {
            throw new Error('حدد بداية ونهاية كل قاعدة.');
          }
          if (form.valid_from >= form.valid_to) {
            throw new Error('نهاية قاعدة التسعير يجب أن تكون بعد بدايتها.');
          }
          promoRules = [{
            name,
            effective_window: { from: form.valid_from + 'T00:00', to: form.valid_to + 'T23:59' },
            unit_price: basePrice,
            priority: 10
          }];
        }

        const { sum } = computeBundleSum(selectedIds);
        const savAmt = Math.max(0, sum - basePrice);
        const savPct = sum > 0 ? Number(((savAmt / sum) * 100).toFixed(2)) : 0;
        const resolvedPublic = form.state === 'ACTIVE' && form.is_public ? 1 : 0;

        const attrsObj = {
          bundle_item_ids: selectedIds,
          bundle_components_sum: sum,
          savings_amount: savAmt,
          savings_percent: savPct,
          savings_note: validateLabel(form.savings_note, 160, false) || (savAmt > 0 ? `وفر ${formatMoney(savAmt, cur)} (${savPct}%)` : ''),
          valid_from: form.offering === 'OFFER' ? form.valid_from : '',
          valid_to: form.offering === 'OFFER' ? form.valid_to : ''
        };

        if (isEdit) {
          const target = db.catalog_items.find(i => i.id === existing.id);
          if (!target) throw new Error('العنصر غير موجود.');
          target.name = name;
          target.description = desc;
          target.base_price = basePrice;
          target.currency_code = cur;
          target.state = form.state;
          target.is_public = resolvedPublic;
          target.attributes = attrsObj;
          target.price_rules = Object.assign({}, target.price_rules || {}, {
            category: form.category, offering: form.offering, rules: promoRules
          });
          target.row_version = (target.row_version || 1) + 1;
          target.updated_at = nowIso();
          logAudit('catalog.save', target.item_code, `تحديث ${form.offering} «${name}»`);
        } else {
          const code = validateResourceCode(form.item_code, form.offering === 'OFFER' ? 'OFR' : 'PKG');
          if (db.catalog_items.some(i => i.unit_id === form.unit_id && String(i.item_code).toUpperCase() === code)) {
            throw new Error('رمز العنصر مستخدم مسبقاً في هذا الفرع.');
          }
          const br = branches.find(b => b.id === form.unit_id);
          db.catalog_items.push({
            id: code, unit_id: form.unit_id, parent_id: null, item_kind: 'SERVICE', item_code: code,
            name, state: form.state, is_public: resolvedPublic, capacity: null,
            location_label: br ? br.name : '', description: desc, setup_minutes: 0, cleanup_minutes: 0,
            base_price: basePrice, currency_code: cur, price_unit: 'FIXED',
            attributes: attrsObj,
            price_rules: { category: form.category, offering: form.offering, photo: 'royal', rules: promoRules },
            row_version: 1, updated_at: nowIso()
          });
          logAudit('catalog.save', code, `إنشاء ${form.offering} جديد «${name}»`);
        }

        const row=isEdit?db.catalog_items.find(i=>i.id===existing.id):db.catalog_items[db.catalog_items.length-1];
        await API.db.saveCatalog(row,isEdit?existing:null);
        close();
        API.toast('تم حفظ عنصر الكتالوج.');
        if (onDone) onDone();
      }
    });
  }

  function renderPackages(container, ctx) {
    hydrateMod2BData();
    const allPkgs = API.db.get('catalog_items').filter(isPackageOrOffer);
    const branches = getBranches();
    const canManage = API.can('catalog');

    if (ctx && ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = '';
      if (canManage) {
        const b1 = document.createElement('button');
        b1.type = 'button'; b1.className = 'btn btn-primary'; b1.textContent = '+ باقة متكاملة';
        b1.addEventListener('click', () => openPackageModal(null, 'PACKAGE', () => renderPackages(container, ctx)));
        const b2 = document.createElement('button');
        b2.type = 'button'; b2.className = 'btn btn-outline'; b2.textContent = '+ عرض ترويجي';
        b2.addEventListener('click', () => openPackageModal(null, 'OFFER', () => renderPackages(container, ctx)));
        ctx.actionsSlot.appendChild(b1);
        ctx.actionsSlot.appendChild(b2);
      }
    }

    const pkgCount = allPkgs.filter(p => p.price_rules?.offering === 'PACKAGE').length;
    const ofrCount = allPkgs.filter(p => p.price_rules?.offering === 'OFFER').length;
    const pubCount = allPkgs.filter(p => computePublishAudit(p).ok).length;
    const avgSav = allPkgs.length
      ? (allPkgs.reduce((acc, p) => {
          const { sum } = computeBundleSum(p.attributes?.bundle_item_ids || []);
          const s = sum || Number(p.attributes?.bundle_components_sum || 0);
          return acc + (s > 0 ? Math.max(0, ((s - Number(p.base_price || 0)) / s) * 100) : 0);
        }, 0) / allPkgs.length)
      : 0;

    container.innerHTML = `
      <div class="m2b-wrap">
        <div class="m2b-kpi-grid">
          <div class="m2b-kpi">
            <span class="m2b-kpi-label">الباقات المتكاملة</span>
            <span class="m2b-kpi-val">${pkgCount}</span>
            <span class="m2b-kpi-meta">باقات دائمة مجمّعة (PACKAGE)</span>
          </div>
          <div class="m2b-kpi is-gold">
            <span class="m2b-kpi-label">العروض الترويجية</span>
            <span class="m2b-kpi-val">${ofrCount}</span>
            <span class="m2b-kpi-meta">عروض موسمية بفترة صلاحية (OFFER)</span>
          </div>
          <div class="m2b-kpi is-ok">
            <span class="m2b-kpi-label">منشورة للعملاء</span>
            <span class="m2b-kpi-val">${pubCount}</span>
            <span class="m2b-kpi-meta">تظهر في بوابة الحجز العامة</span>
          </div>
          <div class="m2b-kpi is-info">
            <span class="m2b-kpi-label">متوسط نسبة التوفير</span>
            <span class="m2b-kpi-val">${avgSav.toFixed(1)}%</span>
            <span class="m2b-kpi-meta">مقارنة بحجز المكونات منفردة</span>
          </div>
        </div>

        <div class="m2b-toolbar">
          <div class="m2b-toolbar-right">
            <div class="m2b-seg-bar" id="m2bPkgTabs">
              <button type="button" class="m2b-seg-btn ${pkgsUi.tab === 'ALL' ? 'is-active' : ''}" data-ptab="ALL">الكل<span class="m2b-seg-count">${allPkgs.length}</span></button>
              <button type="button" class="m2b-seg-btn ${pkgsUi.tab === 'PACKAGE' ? 'is-active' : ''}" data-ptab="PACKAGE">الباقات المتكاملة<span class="m2b-seg-count">${pkgCount}</span></button>
              <button type="button" class="m2b-seg-btn ${pkgsUi.tab === 'OFFER' ? 'is-active' : ''}" data-ptab="OFFER">العروض الترويجية<span class="m2b-seg-count">${ofrCount}</span></button>
            </div>
            <div class="m2b-search-box">
              <span class="m2b-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m2bPkgSearch" value="${esc(pkgsUi.q)}" placeholder="بحث باسم الباقة أو العرض أو الرمز..." />
            </div>
          </div>
          <div class="m2b-toolbar-left">
            <div id="m2bPkgBrFilter" style="width:160px;"></div>
            <div id="m2bPkgStFilter" style="width:130px;"></div>
          </div>
        </div>

        <div class="m2b-panel">
          <div class="m2b-table-wrap">
            <table class="m2b-table">
              <thead>
                <tr>
                  <th>الباقة / العرض والرمز</th>
                  <th class="m2b-hide-sm">الفرع والمكونات</th>
                  <th class="m2b-hide-sm">قيمة المكونات</th>
                  <th>السعر والتوفير</th>
                  <th class="m2b-hide-xs">الصلاحية</th>
                  <th>الحالة والنشر</th>
                  <th style="width:42px;text-align:center;"></th>
                </tr>
              </thead>
              <tbody id="m2bPkgTbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-ptab]').forEach(btn => {
      btn.addEventListener('click', () => {
        pkgsUi.tab = btn.getAttribute('data-ptab');
        container.querySelectorAll('[data-ptab]').forEach(b => b.classList.toggle('is-active', b === btn));
        renderRows();
      });
    });

    container.querySelector('#m2bPkgBrFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'جميع الفروع' }, ...branches.map(b => ({ value: b.id, label: b.name }))],
      value: pkgsUi.branch, onChange: (v) => { pkgsUi.branch = v; renderRows(); }
    }));
    container.querySelector('#m2bPkgStFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'كل الحالات' }, ...Object.keys(STATE_META).map(k => ({ value: k, label: STATE_META[k].label }))],
      value: pkgsUi.state, onChange: (v) => { pkgsUi.state = v; renderRows(); }
    }));
    const sInp = container.querySelector('#m2bPkgSearch');
    sInp.addEventListener('input', () => { pkgsUi.q = sInp.value; renderRows(); });

    function renderRows() {
      const qN = REG.normalizeArabic(pkgsUi.q);
      const list = allPkgs.filter(p => {
        if (pkgsUi.tab !== 'ALL' && p.price_rules?.offering !== pkgsUi.tab) return false;
        if (pkgsUi.branch !== 'ALL' && p.unit_id !== pkgsUi.branch) return false;
        if (pkgsUi.state !== 'ALL' && p.state !== pkgsUi.state) return false;
        if (!qN) return true;
        return REG.normalizeArabic(`${p.name} ${p.item_code} ${p.price_rules?.category || ''} ${p.attributes?.savings_note || ''}`).includes(qN);
      });

      const tbody = container.querySelector('#m2bPkgTbody');
      tbody.innerHTML = list.length ? list.map(p => {
        const br = branches.find(b => b.id === p.unit_id);
        const st = STATE_META[p.state] || STATE_META.ACTIVE;
        const pub = computePublishAudit(p);
        const isOffer = p.price_rules?.offering === 'OFFER';
        const compIds = p.attributes?.bundle_item_ids || [];
        const liveCalc = computeBundleSum(compIds);
        const compSum = liveCalc.sum || Number(p.attributes?.bundle_components_sum || 0);
        const savAmt = Math.max(0, compSum - Number(p.base_price || 0));
        const savPct = compSum > 0 ? ((savAmt / compSum) * 100) : 0;
        const validityTxt = isOffer
          ? `${p.attributes?.valid_from || '—'} → ${p.attributes?.valid_to || '—'}`
          : 'دائمة (مفتوحة)';
        return `
          <tr>
            <td>
              <div class="m2b-cell-main">
                <span class="m2b-code-chip">${esc(p.item_code)}</span>
                <div class="m2b-cell-text">
                  <span class="m2b-cell-name">${esc(p.name)}</span>
                  <span class="m2b-cell-sub">
                    <span class="pill ${isOffer ? 'pill-gold' : 'pill-emerald'}" style="font-size:10px;padding:1px 6px;">${isOffer ? 'عرض ترويجي' : 'باقة متكاملة'}</span>
                    ${esc(p.price_rules?.category || '')}
                  </span>
                </div>
              </div>
            </td>
            <td class="m2b-hide-sm">
              <div class="m2b-cell-text">
                <span style="font-size:12px;font-weight:700;color:var(--ink-900);">${esc(br ? br.name : p.unit_id)}</span>
                <span class="m2b-cell-sub">${compIds.length} مكونات مجمّعة</span>
              </div>
            </td>
            <td class="m2b-hide-sm">
              <span class="${savAmt > 0 ? 'm2b-strike' : ''}" style="font-variant-numeric:tabular-nums;">${formatMoney(compSum, p.currency_code)}</span>
            </td>
            <td>
              <div class="m2b-cell-text">
                <span style="font-weight:800;color:var(--emerald-900);font-variant-numeric:tabular-nums;">${formatMoney(p.base_price, p.currency_code)}</span>
                ${savAmt > 0 ? `<span class="m2b-cell-sub" style="color:#136c42;font-weight:800;">وفر ${savPct.toFixed(1)}% (${formatMoney(savAmt, p.currency_code)})</span>` : '<span class="m2b-cell-sub">بدون خصم إضافي</span>'}
              </div>
            </td>
            <td class="m2b-hide-xs"><span class="${isOffer ? 'm2b-mono' : ''}" style="font-size:11px;font-weight:700;color:var(--ink-700);white-space:nowrap;display:inline-block;">${esc(validityTxt)}</span></td>
            <td>
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                <span class="pill ${st.cls}">${st.label}</span>
                <span class="pill ${pub.ok ? 'pill-gold' : 'pill-neutral'}">${pub.ok ? 'منشور' : 'داخلي'}</span>
              </div>
            </td>
            <td style="text-align:center;">
              ${canManage ? `<button type="button" class="m2b-kebab-btn" data-pk="${esc(p.id)}">${KEBAB_SVG}</button>` : '—'}
            </td>
          </tr>
        `;
      }).join('') : '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--ink-500);font-weight:700;">لا توجد باقات أو عروض مطابقة.</td></tr>';

      tbody.querySelectorAll('[data-pk]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const item = allPkgs.find(x => x.id === btn.getAttribute('data-pk'));
          if (!item) return;
          openKebab(btn, [
            { icon: '✎', label: 'تعديل المكونات والتسعير', cls: 'is-gold', onClick: () => openPackageModal(item, item.price_rules?.offering, () => renderPackages(container, ctx)) },
            { icon: '⊘', label: 'أرشفة الباقة / العرض', cls: 'is-danger', onClick: () => attemptArchiveItem(item, () => renderPackages(container, ctx)) }
          ]);
        });
      });
    }
    renderRows();
  }

  /* =========================================================================
   * 9. REGISTER PACK 2B SCREENS WITH MRASIM CORE KERNEL v1.2.1
   * ========================================================================= */
  hydrateMod2BData();
  API.registerScreen('exclusive-assets', renderExclusiveAssets);
  API.registerScreen('services', renderServices);
  API.registerScreen('packages', renderPackages);
})(window);
