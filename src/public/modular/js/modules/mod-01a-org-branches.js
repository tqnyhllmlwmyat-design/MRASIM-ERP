(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  if (!API || !REG) return;

  /* =========================================================================
   * 1. SCOPED STYLESHEET (Catalog V46.3 Craft Harmonized with Core Kernel v1.2)
   * ========================================================================= */
  const STYLE_ID = 'mrasim-mod-01a-style';
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      /* ---------- Layout & KPI Cards (Catalog V46.3) ---------- */
      .m1a-wrap { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 100%; }
      .m1a-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      .m1a-kpi {
        position: relative; background: var(--surface); border: 1px solid var(--border);
        border-radius: 10px; padding: 11px 14px; box-shadow: var(--shadow-sm);
        display: flex; flex-direction: column; gap: 3px; min-width: 0; overflow: hidden;
      }
      .m1a-kpi::before {
        content: ""; position: absolute; top: 0; right: 0; left: 0; height: 3px;
        background: var(--emerald-700);
      }
      .m1a-kpi.is-gold::before { background: var(--gold-500); }
      .m1a-kpi.is-ok::before { background: #198754; }
      .m1a-kpi.is-warn::before { background: #c58a17; }
      .m1a-kpi.is-info::before { background: #1d6fa5; }
      .m1a-kpi-label { font-size: 11.5px; color: var(--ink-500); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .m1a-kpi-val { font-size: 20px; font-weight: 800; color: var(--emerald-900); font-variant-numeric: tabular-nums; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .m1a-kpi-meta { font-size: 11px; color: var(--ink-500); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

      /* ---------- Cards & Grids ---------- */
      .m1a-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: start; }
      .m1a-panel {
        background: var(--surface); border: 1px solid var(--border); border-radius: 13px;
        box-shadow: var(--shadow-sm); overflow: hidden; min-width: 0;
      }
      .m1a-panel-head {
        padding: 12px 16px; border-bottom: 1px solid var(--border); background: var(--surface-subtle);
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }
      .m1a-panel-title-wrap { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .m1a-panel-title { font-size: 14px; font-weight: 800; color: var(--emerald-900); display: flex; align-items: center; gap: 8px; }
      .m1a-panel-sub { font-size: 11.5px; color: var(--ink-500); font-weight: 600; }
      .m1a-panel-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }

      /* ---------- Toolbar ---------- */
      .m1a-toolbar {
        background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
        padding: 10px 12px; display: flex; align-items: center; justify-content: space-between;
        gap: 10px; flex-wrap: wrap; box-shadow: var(--shadow-sm);
      }
      .m1a-toolbar-right, .m1a-toolbar-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .m1a-toolbar-right { flex: 1; min-width: 240px; }
      .m1a-search-box { position: relative; flex: 1; min-width: 190px; max-width: 340px; }
      .m1a-search-box input {
        width: 100%; height: 36px; padding: 0 34px 0 12px; border-radius: 9px;
        background: #f5f9f7; border: 1.5px solid #b6cabf; color: #081813;
        font-size: 12.5px; font-weight: 600; outline: none; transition: all 150ms ease;
      }
      .m1a-search-box input::placeholder { color: #8aa298; font-weight: 400; }
      .m1a-search-box input:focus { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.14); }
      .m1a-search-icon { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); color: #6b847a; pointer-events: none; display: inline-flex; }

      .m1a-seg {
        display: inline-flex; background: var(--surface-subtle); border: 1px solid var(--border-strong);
        border-radius: 9px; padding: 2px; gap: 2px;
      }
      .m1a-seg-btn {
        height: 30px; padding: 0 11px; border-radius: 7px; font-size: 12px; font-weight: 700;
        color: var(--ink-700); transition: all 140ms ease;
      }
      .m1a-seg-btn.is-active { background: var(--emerald-800); color: #ffffff; box-shadow: 0 2px 6px rgba(12,36,29,0.16); }

      /* ---------- High-Contrast V46.3 Form Controls ---------- */
      .m1a-fg-12 { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 11px 12px; align-items: start; }
      .m1a-c-3 { grid-column: span 3; }
      .m1a-c-4 { grid-column: span 4; }
      .m1a-c-6 { grid-column: span 6; }
      .m1a-c-8 { grid-column: span 8; }
      .m1a-c-12 { grid-column: span 12; }
      .m1a-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
      .m1a-label { font-size: 12px; font-weight: 800; color: #0c3529; letter-spacing: -0.01em; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .m1a-req { color: var(--danger-700); margin-right: 2px; }
      .m1a-hint { font-size: 10.5px; font-weight: 600; color: #6b847a; }
      .m1a-input, .m1a-textarea {
        width: 100%; border-radius: 8px; background: #f5f9f7; border: 1.5px solid #b6cabf;
        color: #081813; font-size: 12.5px; font-weight: 600; outline: none;
        box-shadow: inset 0 1px 2px rgba(13,47,38,0.06); transition: all 150ms ease;
      }
      .m1a-input { height: 37px; padding: 0 11px; }
      .m1a-textarea { padding: 8px 11px; min-height: 76px; resize: vertical; line-height: 1.55; }
      .m1a-input:hover, .m1a-textarea:hover { border-color: #7ea392; background: #fbfdfc; }
      .m1a-input:focus, .m1a-textarea:focus { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.16); }
      .m1a-input::placeholder, .m1a-textarea::placeholder { color: #8aa298; font-weight: 400; opacity: 1; }
      .m1a-input[disabled], .m1a-input[readonly] { background: #edf2ef; color: #4e665c; border-color: #d2ddd7; cursor: not-allowed; }
      .m1a-mono { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; direction: ltr; text-align: left; }

      /* ---------- Custom Dropdown (Zero Native <select>) ---------- */
      .m1a-select { position: relative; width: 100%; }
      .m1a-select-trigger {
        width: 100%; height: 37px; padding: 0 11px; border-radius: 8px;
        background: #f5f9f7; border: 1.5px solid #b6cabf; color: #081813;
        font-size: 12.5px; font-weight: 700; display: flex; align-items: center;
        justify-content: space-between; gap: 8px; text-align: right;
        box-shadow: inset 0 1px 2px rgba(13,47,38,0.05); transition: all 150ms ease;
      }
      .m1a-select-trigger:hover:not(:disabled) { border-color: #7ea392; background: #fbfdfc; }
      .m1a-select.is-open .m1a-select-trigger { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.16); }
      .m1a-select-trigger:disabled { background: #edf2ef; color: #5b7167; cursor: not-allowed; }
      .m1a-select-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .m1a-select-caret { font-size: 11px; color: var(--emerald-800); transition: transform 150ms ease; flex-shrink: 0; }
      .m1a-select.is-open .m1a-select-caret { transform: rotate(180deg); }
      .m1a-select-menu {
        position: absolute; top: calc(100% + 5px); right: 0; min-width: 100%; max-width: 340px;
        max-height: 250px; overflow-y: auto; z-index: 240; display: none; flex-direction: column; gap: 2px;
        background: #ffffff; border: 1px solid var(--border-strong); border-radius: 10px; padding: 5px;
        box-shadow: 0 14px 36px rgba(9, 33, 27, 0.2), 0 0 0 1px rgba(13, 47, 38, 0.1);
      }
      .m1a-select.is-open .m1a-select-menu { display: flex; animation: m1aPop 120ms ease; }
      .m1a-select-opt {
        width: 100%; padding: 8px 10px; border-radius: 7px; text-align: right;
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        font-size: 12.5px; font-weight: 700; color: var(--ink-900); transition: background 120ms ease;
      }
      .m1a-select-opt:hover { background: var(--emerald-50); color: var(--emerald-800); }
      .m1a-select-opt.is-selected { background: var(--emerald-100); color: var(--emerald-900); }
      .m1a-select-opt-sub { font-size: 10.5px; font-weight: 600; color: var(--ink-500); display: block; }

      /* ---------- Toggle Switch ---------- */
      .m1a-switch-row {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border);
        background: var(--surface-subtle);
      }
      .m1a-switch-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .m1a-switch-title { font-size: 12.5px; font-weight: 800; color: var(--ink-900); }
      .m1a-switch-desc { font-size: 11px; color: var(--ink-500); font-weight: 600; line-height: 1.5; }
      .m1a-toggle {
        position: relative; width: 44px; height: 24px; border-radius: 999px; flex-shrink: 0;
        background: #c7d4ce; border: 1px solid #aebfb7; transition: all 160ms ease;
      }
      .m1a-toggle::after {
        content: ""; position: absolute; top: 2px; right: 2px; width: 18px; height: 18px;
        border-radius: 50%; background: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.2);
        transition: transform 160ms ease;
      }
      .m1a-toggle.is-on { background: var(--emerald-700); border-color: var(--emerald-800); }
      .m1a-toggle.is-on::after { transform: translateX(-20px); }
      .m1a-toggle:disabled { opacity: 0.65; cursor: not-allowed; }

      /* ---------- Error & Info Banners ---------- */
      .m1a-err-banner {
        display: none; background: var(--danger-100); border: 1px solid #f5bcbc; color: var(--danger-700);
        border-radius: 9px; padding: 10px 13px; font-size: 12.5px; font-weight: 700; line-height: 1.55;
      }
      .m1a-err-banner.is-show { display: block; }
      .m1a-note-banner {
        background: var(--gold-100); border: 1px solid var(--gold-border); color: #6e500f;
        border-radius: 9px; padding: 10px 13px; font-size: 12px; font-weight: 700; line-height: 1.6;
        display: flex; align-items: flex-start; gap: 9px;
      }

      /* ---------- Zero-Horizontal-Scroll Table (V46.3) ---------- */
      .m1a-table-wrap { width: 100%; overflow-x: hidden; border-radius: 12px; }
      .m1a-table { width: 100%; border-collapse: collapse; table-layout: auto; font-size: 12px; }
      .m1a-table th {
        padding: 9px 10px; font-size: 11px; font-weight: 800; color: var(--ink-700);
        background: var(--surface-subtle); border-bottom: 1px solid var(--border);
        text-align: right; white-space: nowrap;
      }
      .m1a-table td {
        padding: 8px 10px; border-bottom: 1px solid #edf2ee; vertical-align: middle; color: var(--ink-900);
      }
      .m1a-table tbody tr { transition: background 120ms ease; }
      .m1a-table tbody tr:hover { background: #eef6f2; }
      .m1a-cell-main { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .m1a-cell-text { min-width: 0; overflow: hidden; display: flex; flex-direction: column; gap: 1px; }
      .m1a-cell-name { font-size: 12.5px; font-weight: 800; color: var(--emerald-900); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 210px; }
      .m1a-cell-sub { font-size: 11px; color: var(--ink-500); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 210px; }
      .m1a-code-chip {
        display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 6px;
        background: var(--emerald-50); border: 1px solid #cde0d6; color: var(--emerald-900);
        font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; font-weight: 800;
        white-space: nowrap;
      }
      .m1a-badge-ok { background: #e6f6ee; color: #136c42; border: 1px solid #b4e2cb; }
      .m1a-badge-warn { background: #fdf5e4; color: #946200; border: 1px solid #edd39c; }
      .m1a-badge-err { background: #fdecec; color: #b42318; border: 1px solid #f5bcbc; }
      .m1a-badge-info { background: #e8f3fb; color: #155a8a; border: 1px solid #bad8f0; }

      /* ---------- 3-Dot Vertical Kebab Button & Singleton Floating Popover ---------- */
      .m1a-kebab-btn {
        width: 28px; height: 28px; border-radius: 7px; border: 1px solid var(--border-strong);
        background: #ffffff; color: var(--emerald-900); display: inline-flex;
        align-items: center; justify-content: center; transition: all 130ms ease;
      }
      .m1a-kebab-btn:hover, .m1a-kebab-btn.is-open {
        background: var(--emerald-800); border-color: var(--emerald-900); color: var(--gold-400);
      }
      .m1a-kebab-float {
        position: fixed; z-index: 260; display: none; flex-direction: column; gap: 3px;
        min-width: 176px; padding: 6px; background: #ffffff; border: 1px solid var(--border-strong);
        border-radius: 10px; box-shadow: 0 14px 36px rgba(9, 33, 27, 0.22), 0 0 0 1px rgba(13, 47, 38, 0.1);
      }
      .m1a-kebab-float.is-open { display: flex; animation: m1aPop 120ms ease; }
      .m1a-kebab-item {
        width: 100%; padding: 7px 10px; border-radius: 7px; font-size: 12px; font-weight: 700;
        color: var(--ink-900); display: flex; align-items: center; gap: 8px; text-align: right;
        transition: background 120ms ease;
      }
      .m1a-kebab-item:hover { background: var(--emerald-50); color: var(--emerald-800); }
      .m1a-kebab-item.is-gold:hover { background: var(--gold-100); color: #7a580e; }
      .m1a-kebab-item.is-danger { color: var(--danger-700); }
      .m1a-kebab-item.is-danger:hover { background: var(--danger-100); }

      /* ---------- Hierarchy Tree View ---------- */
      .m1a-tree { display: flex; flex-direction: column; gap: 10px; }
      .m1a-tree-root {
        background: linear-gradient(135deg, #0c241d 0%, #153c30 100%); color: #ffffff;
        border: 1px solid rgba(207,165,58,0.45); border-radius: 12px; padding: 13px 16px;
        display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      }
      .m1a-tree-children { display: flex; flex-direction: column; gap: 8px; padding-right: 18px; border-right: 2px solid #cfe0d6; margin-right: 12px; }
      .m1a-tree-node {
        background: var(--surface); border: 1px solid var(--border); border-radius: 11px;
        padding: 11px 14px; display: flex; align-items: center; justify-content: space-between;
        gap: 10px; flex-wrap: wrap; box-shadow: var(--shadow-sm);
      }
      .m1a-tree-node.is-archived { opacity: 0.72; background: #f8f9f8; }

      /* ---------- Smart Dirty-Tracked Modal (V46.3) ---------- */
      .m1a-modal-backdrop {
        position: fixed; inset: 0; background: rgba(7, 25, 20, 0.62); backdrop-filter: blur(3px);
        z-index: 220; display: none; align-items: center; justify-content: center; padding: 16px;
      }
      .m1a-modal-backdrop.is-open { display: flex; animation: m1aFade 140ms ease; }
      .m1a-modal-win {
        width: 100%; max-width: 720px; max-height: calc(100dvh - 34px); background: #ffffff;
        border-radius: 13px; border: 1px solid rgba(197, 159, 99, 0.52);
        box-shadow: 0 22px 60px rgba(7, 25, 20, 0.36), 0 0 0 1px rgba(197, 159, 99, 0.28);
        display: flex; flex-direction: column; overflow: hidden;
      }
      .m1a-modal-win.is-sm { max-width: 520px; }
      .m1a-modal-win.is-shake { animation: m1aShake 280ms ease; }
      .m1a-modal-head {
        padding: 13px 18px; background: linear-gradient(90deg, #081e18, #0d2f26 50%, #144235);
        color: #f7fbf9; display: flex; align-items: center; justify-content: space-between; gap: 12px;
      }
      .m1a-modal-head h3 { font-size: 15px; font-weight: 800; margin: 0; }
      .m1a-modal-head-sub { font-size: 11px; color: #c7ddd3; font-weight: 600; }
      .m1a-modal-x {
        width: 30px; height: 30px; border-radius: 8px; background: rgba(255,255,255,0.1);
        color: #ffffff; border: 1px solid rgba(255,255,255,0.18); display: inline-flex;
        align-items: center; justify-content: center; font-size: 16px;
      }
      .m1a-modal-x:hover { background: rgba(207,165,58,0.28); color: var(--gold-400); }
      .m1a-modal-body { padding: 16px 18px; overflow-y: auto; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 13px; }
      .m1a-modal-foot {
        padding: 11px 18px; border-top: 1px solid var(--border); background: var(--surface-subtle);
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }

      /* ---------- Sticky Action Bar for Org Settings ---------- */
      .m1a-sticky-bar {
        background: var(--surface); border: 1px solid var(--border-strong); border-radius: 12px;
        padding: 11px 16px; display: flex; align-items: center; justify-content: space-between;
        gap: 10px; flex-wrap: wrap; box-shadow: var(--shadow-sm);
      }
      .m1a-dirty-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--gold-500); display: inline-block; }

      /* ---------- Audit Feed ---------- */
      .m1a-audit-row {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 8px 10px; border-radius: 8px; border: 1px solid #edf2ee; background: var(--surface-subtle);
        font-size: 12px; flex-wrap: wrap;
      }

      @keyframes m1aPop { from { opacity: 0; transform: translateY(-4px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
      @keyframes m1aFade { from { opacity: 0; } to { opacity: 1; } }
      @keyframes m1aShake {
        0%, 100% { transform: translateX(0); }
        25% { transform: translateX(-6px); }
        50% { transform: translateX(6px); }
        75% { transform: translateX(-3px); }
      }

      /* ---------- Responsive Breakpoints (Tablet & Mobile Zero-Scroll) ---------- */
      @media (max-width: 1120px) {
        .m1a-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .m1a-grid-2 { grid-template-columns: 1fr; }
        .m1a-cell-name, .m1a-cell-sub { max-width: 155px; }
      }
      @media (max-width: 720px) {
        .m1a-c-3, .m1a-c-4, .m1a-c-6, .m1a-c-8 { grid-column: span 12; }
        .m1a-hide-sm { display: none; }
        .m1a-tree-children { padding-right: 10px; margin-right: 4px; }
      }
      @media (max-width: 520px) {
        .m1a-kpi-grid { grid-template-columns: 1fr; }
        .m1a-hide-xs { display: none; }
        .m1a-cell-name, .m1a-cell-sub { max-width: 135px; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. HELPERS, BUILD 46 VALIDATORS & DB HYDRATION
   * ========================================================================= */
  const TIMEZONES = [
    { value: 'Asia/Aden', label: 'اليمن · عدن / صنعاء (UTC+3)', sub: 'Asia/Aden' },
    { value: 'Asia/Riyadh', label: 'السعودية · الرياض (UTC+3)', sub: 'Asia/Riyadh' },
    { value: 'Asia/Dubai', label: 'الإمارات · دبي (UTC+4)', sub: 'Asia/Dubai' },
    { value: 'Asia/Kuwait', label: 'الكويت (UTC+3)', sub: 'Asia/Kuwait' },
    { value: 'Asia/Amman', label: 'الأردن · عمّان (UTC+3)', sub: 'Asia/Amman' },
    { value: 'Africa/Cairo', label: 'مصر · القاهرة (UTC+2)', sub: 'Africa/Cairo' },
    { value: 'UTC', label: 'التوقيت العالمي المنسّق (UTC)', sub: 'UTC' }
  ];

  const CURRENCIES = [
    { value: 'YER', label: 'ريال يمني (YER)', sub: 'العملة المحلية الافتراضية' },
    { value: 'SAR', label: 'ريال سعودي (SAR)', sub: 'المملكة العربية السعودية' },
    { value: 'USD', label: 'دولار أمريكي (USD)', sub: 'عملة مرجعية دولية' },
    { value: 'AED', label: 'درهم إماراتي (AED)', sub: 'الإمارات العربية المتحدة' },
    { value: 'OMR', label: 'ريال عماني (OMR)', sub: 'سلطنة عُمان' },
    { value: 'KWD', label: 'دينار كويتي (KWD)', sub: 'دولة الكويت' }
  ];

  const STATE_META = {
    ACTIVE: { label: 'نشط', cls: 'm1a-badge-ok' },
    RESTRICTED: { label: 'مقيّد', cls: 'm1a-badge-warn' },
    ARCHIVED: { label: 'مؤرشف', cls: 'm1a-badge-err' }
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function formatShortTime(iso) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      return d.toLocaleString('ar-YE', { hour12: true, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return String(iso).slice(0, 16).replace('T', ' ');
    }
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
    const str = String(raw == null ? '' : raw).trim();
    if (!/^-?\d+$/.test(str)) throw new Error('القيمة العددية خارج النطاق المسموح.');
    const num = parseInt(str, 10);
    if (!Number.isFinite(num) || num < min || num > max) {
      throw new Error('القيمة العددية خارج النطاق المسموح.');
    }
    return num;
  }

  function validateEmail(val) {
    const s = validateLabel(val, 254, false);
    if (!s) return '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) {
      throw new Error('البريد العام غير صالح.');
    }
    return s;
  }

  function validateHttpsUrl(val) {
    const s = validateLabel(val, 250, false);
    if (!s) return '';
    if (!s.startsWith('https://')) {
      throw new Error('أدخل رابط موقع يبدأ بـ HTTPS.');
    }
    return s;
  }

  function validateBranchCode(raw) {
    let code = String(raw == null ? '' : raw).trim().toUpperCase();
    if (!code) {
      code = 'BR-' + Math.random().toString(16).slice(2, 10).toUpperCase();
    }
    if (code.length > 32 || !/^[A-Z0-9]{1,12}[A-Z0-9_-]{0,19}$/.test(code)) {
      throw new Error('الرمز يتطلب أحرفًا لاتينية أو أرقامًا.');
    }
    return code;
  }

  function normalizeDbForMod1A() {
    if (window.MRASIM_PRODUCTION_SQL) return;
    const db = API.db.getAll();
    let changed = false;

    if (!Array.isArray(db.org_units)) { db.org_units = []; changed = true; }
    if (!Array.isArray(db.bookings)) { db.bookings = []; changed = true; }
    if (!Array.isArray(db.work_orders)) { db.work_orders = []; changed = true; }
    if (!Array.isArray(db.auth_records)) { db.auth_records = []; changed = true; }
    if (!Array.isArray(db.audit_events)) { db.audit_events = []; changed = true; }

    // Ensure root ORG row exists in Build 46 format
    let org = db.org_units.find(u => u.unit_kind === 'ORG');
    if (!org) {
      org = {
        id: 'ORG-ROOT',
        org_id: 'ORG-ROOT',
        unit_kind: 'ORG',
        unit_code: 'MRASIM-HQ',
        parent_id: null,
        display_name: (db.meta && db.meta.orgName) || 'مؤسسة مراسيم للقاعات والمناسبات',
        legal_name: 'شركة مراسيم لإدارة القاعات وتنظيم المناسبات المحدودة',
        public_slug: 'mrasim-halls',
        timezone_name: 'Asia/Aden',
        default_currency: (db.meta && db.meta.currencyDefault) || 'YER',
        hold_minutes: 120,
        public_listing: 1,
        state: 'ACTIVE',
        row_version: 1,
        booking_policy: {
          deposit_percent: 30,
          contract_required: true,
          max_days: 365,
          modules: {
            customers: (db.meta && db.meta.modulesEnabled && typeof db.meta.modulesEnabled.customers === 'boolean') ? db.meta.modulesEnabled.customers : true,
            suppliers: (db.meta && db.meta.modulesEnabled && typeof db.meta.modulesEnabled.suppliers === 'boolean') ? db.meta.modulesEnabled.suppliers : true
          }
        },
        public_contact: {
          address: 'صنعاء — شارع حدة، برج مراسيم الإداري',
          phone: '+967 1 500 900',
          email: 'info@mrasim-erp.com',
          map_url: 'https://maps.google.com/?q=Sanaa+Yemen'
        },
        approval_policy: {
          server_mail_enabled: false,
          notification_preferences: {
            in_app: true,
            email: false,
            push: true,
            email_sender: 'noreply@mrasim-erp.com'
          }
        },
        updated_at: nowIso()
      };
      db.org_units.unshift(org);
      changed = true;
    }

    // Upgrade legacy seed branches from Core v1.2 into full Build 46 org_units rows
    db.org_units.forEach(u => {
      if (u.unit_kind === 'ORG') return;
      if (!u.unit_kind) {
        u.unit_kind = 'BRANCH';
        u.org_id = org.id;
        u.unit_code = u.unit_code || (u.id === 'BR-SAN' ? 'BR-SAN-01' : u.id === 'BR-ADN' ? 'BR-ADN-01' : u.id === 'BR-TAZ' ? 'BR-TAZ-01' : (u.code || u.id));
        u.display_name = u.display_name || u.name || 'فرع جديد';
        u.state = u.state || u.status || 'ACTIVE';
        if (!u.parent_id || u.parent_id === u.id) u.parent_id = org.id;
        if (typeof u.public_listing === 'undefined') u.public_listing = u.state === 'ARCHIVED' ? 0 : 1;
        u.row_version = u.row_version || 1;
        u.public_contact = u.public_contact || {
          address: u.id === 'BR-SAN' ? 'صنعاء — حدة، مجمع القاعات الملكية' : u.id === 'BR-ADN' ? 'عدن — خور مكسر، الكورنيش' : 'تعز — شارع جمال، المركز الرئيسي',
          phone: u.id === 'BR-SAN' ? '+967 1 500 901' : u.id === 'BR-ADN' ? '+967 2 230 410' : '+967 4 210 880',
          email: u.id === 'BR-SAN' ? 'sanaa@mrasim-erp.com' : u.id === 'BR-ADN' ? 'aden@mrasim-erp.com' : 'taiz@mrasim-erp.com'
        };
        u.updated_at = u.updated_at || nowIso();
        changed = true;
      }
    });

    // Ensure one realistic sub-branch exists to showcase multi-level tree & child-archive/cycle guards
    if (!db.org_units.some(u => u.id === 'BR-SAN-VIP') && db.org_units.some(u => u.id === 'BR-SAN')) {
      db.org_units.push({
        id: 'BR-SAN-VIP',
        org_id: org.id,
        unit_kind: 'BRANCH',
        unit_code: 'BR-SAN-VIP',
        parent_id: 'BR-SAN',
        display_name: 'جناح القاعات الملكية · حدة',
        state: 'ACTIVE',
        public_listing: 1,
        row_version: 1,
        public_contact: {
          address: 'صنعاء — جولة المصباحي، الجناح الشرقي',
          phone: '+967 1 500 905',
          email: 'vip-sanaa@mrasim-erp.com'
        },
        updated_at: nowIso()
      });
      changed = true;
    }

    // Seed 1 active booking on BR-SAN if bookings is empty (enables live testing of Build 46 409 archive guard)
    if (db.bookings.length === 0) {
      db.bookings.push({
        id: 'BK-2026-101',
        unit_id: 'BR-SAN',
        title: 'حفل زفاف آل المنصور — القاعة الكبرى',
        state: 'CONFIRMED',
        event_date: '2026-12-30'
      });
      changed = true;
    }

    // Seed 1 open supplier work_order if work_orders is empty (enables live testing of Build 46 409 module disable guard)
    if (db.work_orders.length === 0) {
      db.work_orders.push({
        id: 'WO-SUP-401',
        unit_id: 'BR-SAN',
        work_kind: 'SUPPLIER_ORDER',
        title: 'تكليف مورد الضيافة والصوتيات — حفل آل المنصور',
        state: 'ASSIGNED'
      });
      changed = true;
    }

    // Seed active portal sessions for revocation feedback when disabling modules
    if (db.auth_records.length === 0) {
      db.auth_records.push(
        { id: 'SES-CUST-01', record_kind: 'SESSION', audience: 'CUSTOMER', state: 'ACTIVE' },
        { id: 'SES-SUP-01', record_kind: 'SESSION', audience: 'SUPPLIER', state: 'ACTIVE' }
      );
      changed = true;
    }

    if (changed) {
      API.db.replaceAll(db);
    }
    syncCoreRegistryBranches();
  }

  function syncCoreRegistryBranches() {
    const db = API.db.getAll();
    const org = (db.org_units || []).find(u => u.unit_kind === 'ORG');
    const branches = (db.org_units || []).filter(u => u.unit_kind === 'BRANCH' && u.state !== 'ARCHIVED');

    if (Array.isArray(REG.BRANCHES)) {
      REG.BRANCHES.length = 0;
      branches.forEach(b => {
        REG.BRANCHES.push({ id: b.id, code: b.unit_code, label: b.display_name });
      });
      if (REG.BRANCHES.length === 0 && org) {
        REG.BRANCHES.push({ id: org.id, code: org.unit_code, label: org.display_name });
      }
    }

    if (org && db.meta) {
      db.meta.orgName = org.display_name;
      db.meta.currencyDefault = org.default_currency;
      db.meta.modulesEnabled = Object.assign({}, db.meta.modulesEnabled || {}, {
        customers: Boolean(org.booking_policy && org.booking_policy.modules && org.booking_policy.modules.customers),
        suppliers: Boolean(org.booking_policy && org.booking_policy.modules && org.booking_policy.modules.suppliers)
      });
    }

    const st = API.getState();
    if (REG.BRANCHES.length && !REG.BRANCHES.some(b => b.id === st.branchId)) {
      API.setState({ branchId: REG.BRANCHES[0].id });
    }
  }

  function logAudit(action, target, summary) {
    const db = API.db.getAll();
    const list = Array.isArray(db.audit_events) ? db.audit_events : [];
    const st = API.getState();
    list.unshift({
      id: 'AUD-' + Date.now().toString(36).toUpperCase(),
      action,
      target,
      summary,
      actor_role: st.roleId,
      created_at: nowIso()
    });
    db.audit_events = list.slice(0, 40);
  }

  function getOrgRecord() {
    return API.db.get('org_units').find(u => u.unit_kind === 'ORG');
  }

  function getBranchRecords() {
    return API.db.get('org_units').filter(u => u.unit_kind === 'BRANCH');
  }

  function getDescendantIds(branchId, allUnits) {
    const set = new Set();
    const queue = [branchId];
    while (queue.length) {
      const cur = queue.shift();
      allUnits.forEach(u => {
        if (u.parent_id === cur && !set.has(u.id)) {
          set.add(u.id);
          queue.push(u.id);
        }
      });
    }
    return set;
  }

  function countActiveBookings(branchId) {
    const activeStates = new Set(['ON_HOLD', 'CONFIRMED', 'IN_PROGRESS']);
    return API.db.get('bookings').filter(b => b.unit_id === branchId && activeStates.has(b.state)).length;
  }

  function countNonArchivedChildren(branchId) {
    return getBranchRecords().filter(b => b.parent_id === branchId && b.state !== 'ARCHIVED').length;
  }

  function countOpenSupplierOrders() {
    const closedStates = new Set(['CLOSED', 'CANCELLED']);
    return API.db.get('work_orders').filter(w => w.work_kind === 'SUPPLIER_ORDER' && !closedStates.has(w.state)).length;
  }

  /* =========================================================================
   * 3. REUSABLE UI PRIMITIVES (Custom Select, Singleton Kebab, Smart Modal)
   * ========================================================================= */
  const KEBAB_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
  const SEARCH_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

  let kebabEl = document.getElementById('m1aKebabFloat');
  if (!kebabEl) {
    kebabEl = document.createElement('div');
    kebabEl.id = 'm1aKebabFloat';
    kebabEl.className = 'm1a-kebab-float';
    kebabEl.setAttribute('role', 'menu');
    document.body.appendChild(kebabEl);
  }
  let activeKebabBtn = null;

  function closeM1aPopovers() {
    document.querySelectorAll('.m1a-select.is-open').forEach(el => el.classList.remove('is-open'));
    if (kebabEl) kebabEl.classList.remove('is-open');
    if (activeKebabBtn) {
      activeKebabBtn.classList.remove('is-open');
      activeKebabBtn = null;
    }
  }

  document.addEventListener('click', closeM1aPopovers);
  window.addEventListener('scroll', closeM1aPopovers, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeM1aPopovers();
  });

  function openKebab(anchorBtn, actions) {
    if (activeKebabBtn === anchorBtn && kebabEl.classList.contains('is-open')) {
      closeM1aPopovers();
      return;
    }
    closeM1aPopovers();
    kebabEl.innerHTML = '';
    actions.forEach(act => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'm1a-kebab-item ' + (act.cls || '');
      btn.innerHTML = `<span>${act.icon || '•'}</span><span>${esc(act.label)}</span>`;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeM1aPopovers();
        act.onClick();
      });
      kebabEl.appendChild(btn);
    });
    kebabEl.classList.add('is-open');
    anchorBtn.classList.add('is-open');
    activeKebabBtn = anchorBtn;

    const r = anchorBtn.getBoundingClientRect();
    const mw = kebabEl.offsetWidth || 180;
    const mh = kebabEl.offsetHeight || 130;
    let left = r.right + 6;
    if (left + mw > window.innerWidth - 10) left = r.left - mw - 6;
    if (left < 10) left = 10;
    let top = r.top + (r.height - mh) / 2;
    top = Math.max(10, Math.min(window.innerHeight - mh - 10, top));
    kebabEl.style.left = left + 'px';
    kebabEl.style.top = top + 'px';
  }

  function createCustomSelect({ options, value, placeholder, disabled, onChange }) {
    const wrap = document.createElement('div');
    wrap.className = 'm1a-select';
    const current = options.find(o => String(o.value) === String(value));

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'm1a-select-trigger';
    trigger.disabled = Boolean(disabled);
    trigger.innerHTML = `
      <span class="m1a-select-label">${esc(current ? current.label : (placeholder || 'اختر...'))}</span>
      <span class="m1a-select-caret">▾</span>
    `;

    const menu = document.createElement('div');
    menu.className = 'm1a-select-menu';

    options.forEach(opt => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'm1a-select-opt' + (String(opt.value) === String(value) ? ' is-selected' : '');
      item.innerHTML = `
        <span>
          <span>${esc(opt.label)}</span>
          ${opt.sub ? `<span class="m1a-select-opt-sub">${esc(opt.sub)}</span>` : ''}
        </span>
        ${String(opt.value) === String(value) ? '<span style="color:var(--emerald-700);">✓</span>' : ''}
      `;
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
      closeM1aPopovers();
      if (!wasOpen) wrap.classList.add('is-open');
    });

    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    return wrap;
  }

  /* Singleton Smart Dirty-Tracked Modal */
  let modalBackdrop = document.getElementById('m1aSmartModal');
  if (!modalBackdrop) {
    modalBackdrop = document.createElement('div');
    modalBackdrop.id = 'm1aSmartModal';
    modalBackdrop.className = 'm1a-modal-backdrop';
    document.body.appendChild(modalBackdrop);
  }
  let modalState = { dirty: false, isCreateEmpty: null };

  function closeSmartModal() {
    modalBackdrop.classList.remove('is-open');
    modalBackdrop.innerHTML = '';
    modalState = { dirty: false, isCreateEmpty: null };
  }

  modalBackdrop.addEventListener('click', (ev) => {
    if (ev.target !== modalBackdrop) return;
    const canCloseClean = !modalState.dirty || (typeof modalState.isCreateEmpty === 'function' && modalState.isCreateEmpty());
    if (canCloseClean) {
      closeSmartModal();
    } else {
      const win = modalBackdrop.querySelector('.m1a-modal-win');
      if (win) {
        win.classList.remove('is-shake');
        void win.offsetWidth;
        win.classList.add('is-shake');
      }
      API.toast('النافذة تحتوي على بيانات غير محفوظة — استخدم زر الإلغاء أو الحفظ.');
    }
  });

  function openSmartModal({ title, subtitle, compact, renderBody, onSubmit, submitLabel, isCreateEmpty }) {
    modalState = { dirty: false, isCreateEmpty: isCreateEmpty || null };
    modalBackdrop.innerHTML = `
      <div class="m1a-modal-win ${compact ? 'is-sm' : ''}" role="dialog" aria-modal="true">
        <div class="m1a-modal-head">
          <div>
            <h3>${esc(title)}</h3>
            ${subtitle ? `<div class="m1a-modal-head-sub">${esc(subtitle)}</div>` : ''}
          </div>
          <button type="button" class="m1a-modal-x" id="m1aModalCloseBtn" aria-label="إغلاق">×</button>
        </div>
        <div class="m1a-modal-body" id="m1aModalBody">
          <div class="m1a-err-banner" id="m1aModalErr"></div>
        </div>
        <div class="m1a-modal-foot">
          <span class="m1a-hint" id="m1aModalDirtyHint">النقر خارج النافذة يغلقها تلقائياً طالما لم تُعدّل البيانات.</span>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" class="btn btn-outline" id="m1aModalCancelBtn" style="height:35px;">إلغاء</button>
            ${onSubmit ? `<button type="button" class="btn btn-primary" id="m1aModalSaveBtn" style="height:35px;">${esc(submitLabel || 'حفظ')}</button>` : ''}
          </div>
        </div>
      </div>
    `;
    const bodyEl = modalBackdrop.querySelector('#m1aModalBody');
    const errEl = modalBackdrop.querySelector('#m1aModalErr');
    const dirtyHintEl = modalBackdrop.querySelector('#m1aModalDirtyHint');

    const markDirty = () => {
      modalState.dirty = true;
      if (dirtyHintEl) {
        dirtyHintEl.innerHTML = '<span class="m1a-dirty-dot"></span> تعديلات غير محفوظة — الإغلاق الخارجي محمي.';
      }
    };

    const showErr = (msg) => {
      errEl.textContent = msg;
      errEl.classList.add('is-show');
      bodyEl.scrollTop = 0;
      API.toast(msg);
    };

    renderBody(bodyEl, { markDirty, showErr, clearErr: () => errEl.classList.remove('is-show') });

    modalBackdrop.querySelector('#m1aModalCloseBtn').addEventListener('click', closeSmartModal);
    modalBackdrop.querySelector('#m1aModalCancelBtn').addEventListener('click', closeSmartModal);
    const saveBtn = modalBackdrop.querySelector('#m1aModalSaveBtn');
    if (saveBtn && onSubmit) {
      saveBtn.addEventListener('click', () => {
        errEl.classList.remove('is-show');
        try {
          onSubmit({ close: closeSmartModal, showErr });
        } catch (err) {
          showErr(err.message || 'تعذّر الحفظ.');
        }
      });
    }
    modalBackdrop.classList.add('is-open');
  }

  /* =========================================================================
   * 4. SCREEN 1: org-settings (بيانات المؤسسة وسياساتها)
   * ========================================================================= */
  let orgDraft = null;
  let orgDirty = false;
  let orgErrMsg = '';
  let orgSimulatedStaleVersion = false;

  function buildOrgDraftFromDb() {
    const org = getOrgRecord();
    const bp = org.booking_policy || {};
    const pc = org.public_contact || {};
    return {
      display_name: org.display_name || '',
      legal_name: org.legal_name || '',
      public_slug: org.public_slug || '',
      timezone_name: org.timezone_name || 'Asia/Aden',
      default_currency: org.default_currency || 'YER',
      hold_minutes: org.hold_minutes != null ? org.hold_minutes : 120,
      deposit_percent: bp.deposit_percent != null ? bp.deposit_percent : 30,
      max_days: bp.max_days != null ? bp.max_days : 365,
      contract_required: Boolean(bp.contract_required),
      phone: pc.phone || '',
      email: pc.email || '',
      address: pc.address || '',
      map_url: pc.map_url || '',
      row_version: org.row_version || 1
    };
  }

  function renderOrgSettings(container) {
    normalizeDbForMod1A();
    const org = getOrgRecord();
    if (!orgDraft || !orgDirty) {
      orgDraft = buildOrgDraftFromDb();
    }
    const canEdit = API.can('org') || API.can('settings');

    container.innerHTML = `
      <div class="m1a-wrap">
        <div class="m1a-kpi-grid">
          <div class="m1a-kpi">
            <span class="m1a-kpi-label">المؤسسة والرمز العام</span>
            <span class="m1a-kpi-val" style="font-size:15px;">${esc(org.display_name)}</span>
            <span class="m1a-kpi-meta">الرابط: <span class="m1a-mono">${esc(org.public_slug || '—')}</span></span>
          </div>
          <div class="m1a-kpi is-gold">
            <span class="m1a-kpi-label">مهلة الاحتفاظ المؤقت</span>
            <span class="m1a-kpi-val">${esc(org.hold_minutes)} دقيقة</span>
            <span class="m1a-kpi-meta">النطاق المعتمد: 5 إلى 2880 دقيقة</span>
          </div>
          <div class="m1a-kpi is-ok">
            <span class="m1a-kpi-label">سياسة العربون والعقد</span>
            <span class="m1a-kpi-val">${esc((org.booking_policy && org.booking_policy.deposit_percent) || 0)}%</span>
            <span class="m1a-kpi-meta">${org.booking_policy && org.booking_policy.contract_required ? 'يشترط عقد معتمد قبل التأكيد' : 'التأكيد متاح بدون عقد مسبق'}</span>
          </div>
          <div class="m1a-kpi is-info">
            <span class="m1a-kpi-label">قفل النسخة والتحديث</span>
            <span class="m1a-kpi-val">v${esc(org.row_version || 1)}</span>
            <span class="m1a-kpi-meta">آخر حفظ: ${esc(formatShortTime(org.updated_at))}</span>
          </div>
        </div>

        <div class="m1a-err-banner ${orgErrMsg ? 'is-show' : ''}" id="m1aOrgErr">${esc(orgErrMsg)}</div>

        <div class="m1a-grid-2">
          <div class="m1a-panel">
            <div class="m1a-panel-head">
              <div class="m1a-panel-title-wrap">
                <div class="m1a-panel-title">الهوية التنظيمية والإعدادات الإقليمية</div>
                <div class="m1a-panel-sub">الاسم الظاهر والاسم القانوني في العقود والعملة الافتراضية</div>
              </div>
              <span class="pill pill-emerald">سجل ORG الأساسي</span>
            </div>
            <div class="m1a-panel-body">
              <div class="m1a-fg-12">
                <div class="m1a-field m1a-c-12">
                  <label class="m1a-label"><span>الاسم الظاهر<span class="m1a-req">*</span></span><span class="m1a-hint">حتى 180 حرفاً</span></label>
                  <input type="text" class="m1a-input" id="org_display_name" maxlength="180" value="${esc(orgDraft.display_name)}" placeholder="مثال: مؤسسة مراسيم للقاعات والمناسبات" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div class="m1a-field m1a-c-12">
                  <label class="m1a-label"><span>الاسم في العقود (القانوني)<span class="m1a-req">*</span></span><span class="m1a-hint">حتى 180 حرفاً</span></label>
                  <input type="text" class="m1a-input" id="org_legal_name" maxlength="180" value="${esc(orgDraft.legal_name)}" placeholder="الاسم الرسمي المعتمد في العقود والفواتير" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div class="m1a-field m1a-c-6">
                  <label class="m1a-label"><span>المعرّف العام (Slug)</span><span class="m1a-hint">أحرف لاتينية وأرقام</span></label>
                  <input type="text" class="m1a-input m1a-mono" id="org_public_slug" maxlength="80" value="${esc(orgDraft.public_slug)}" placeholder="mrasim-halls" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div class="m1a-field m1a-c-6">
                  <label class="m1a-label"><span>العملة الافتراضية</span></label>
                  <div id="org_currency_mount"></div>
                </div>
                <div class="m1a-field m1a-c-12">
                  <label class="m1a-label"><span>المنطقة الزمنية</span></label>
                  <div id="org_tz_mount"></div>
                </div>
              </div>
            </div>
          </div>

          <div class="m1a-panel">
            <div class="m1a-panel-head">
              <div class="m1a-panel-title-wrap">
                <div class="m1a-panel-title">بيانات التواصل والعنوان العام</div>
                <div class="m1a-panel-sub">تظهر في العقود وعروض الأسعار وبوابة العملاء</div>
              </div>
              <span class="pill pill-neutral">public_contact</span>
            </div>
            <div class="m1a-panel-body">
              <div class="m1a-fg-12">
                <div class="m1a-field m1a-c-6">
                  <label class="m1a-label"><span>هاتف المنشأة</span><span class="m1a-hint">حتى 40 خانة</span></label>
                  <input type="tel" class="m1a-input m1a-mono" id="org_phone" maxlength="40" value="${esc(orgDraft.phone)}" placeholder="+967 1 500 900" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div class="m1a-field m1a-c-6">
                  <label class="m1a-label"><span>بريد التواصل</span><span class="m1a-hint">صيغة بريد معتمدة</span></label>
                  <input type="email" class="m1a-input m1a-mono" id="org_email" maxlength="254" value="${esc(orgDraft.email)}" placeholder="info@mrasim-erp.com" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div class="m1a-field m1a-c-12">
                  <label class="m1a-label"><span>العنوان</span><span class="m1a-hint">حتى 250 حرفاً</span></label>
                  <input type="text" class="m1a-input" id="org_address" maxlength="250" value="${esc(orgDraft.address)}" placeholder="المدينة — الشارع — المبنى" ${!canEdit ? 'disabled' : ''} />
                </div>
                <div class="m1a-field m1a-c-12">
                  <label class="m1a-label"><span>رابط الموقع على الخريطة</span><span class="m1a-hint">يجب أن يبدأ بـ https://</span></label>
                  <input type="url" class="m1a-input m1a-mono" id="org_map_url" maxlength="250" value="${esc(orgDraft.map_url)}" placeholder="https://maps.google.com/..." ${!canEdit ? 'disabled' : ''} />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="m1a-panel">
          <div class="m1a-panel-head">
            <div class="m1a-panel-title-wrap">
              <div class="m1a-panel-title">سياسة الحجوزات والاحتفاظ (booking_policy)</div>
              <div class="m1a-panel-sub">القواعد الملزمة لمهلة الاحتفاظ المؤقت ونسبة العربون واشتراط العقد</div>
            </div>
            <span class="pill pill-gold">Build 46 Guarded</span>
          </div>
          <div class="m1a-panel-body">
            <div class="m1a-fg-12">
              <div class="m1a-field m1a-c-4">
                <label class="m1a-label"><span>مدة الاحتفاظ بالدقائق<span class="m1a-req">*</span></span><span class="m1a-hint">5 إلى 2880</span></label>
                <input type="number" class="m1a-input m1a-mono" id="org_hold_minutes" min="5" max="2880" step="1" value="${esc(orgDraft.hold_minutes)}" ${!canEdit ? 'disabled' : ''} />
              </div>
              <div class="m1a-field m1a-c-4">
                <label class="m1a-label"><span>نسبة العربون المئوية (%)<span class="m1a-req">*</span></span><span class="m1a-hint">عدد صحيح 0–100</span></label>
                <input type="number" class="m1a-input m1a-mono" id="org_deposit_percent" min="0" max="100" step="1" value="${esc(orgDraft.deposit_percent)}" ${!canEdit ? 'disabled' : ''} />
              </div>
              <div class="m1a-field m1a-c-4">
                <label class="m1a-label"><span>أقصى أفق للحجز المسبق (يوم)</span><span class="m1a-hint">1 إلى 1800</span></label>
                <input type="number" class="m1a-input m1a-mono" id="org_max_days" min="1" max="1800" step="1" value="${esc(orgDraft.max_days)}" ${!canEdit ? 'disabled' : ''} />
              </div>
              <div class="m1a-c-12">
                <div class="m1a-switch-row">
                  <div class="m1a-switch-info">
                    <span class="m1a-switch-title">اشتراط عقد معتمد قبل التأكيد</span>
                    <span class="m1a-switch-desc">يمنع تحويل أي حجز من حالة احتفاظ إلى «مؤكد» ما لم يوجد عقد معتمد مرتبط به.</span>
                  </div>
                  <button type="button" class="m1a-toggle ${orgDraft.contract_required ? 'is-on' : ''}" id="org_contract_toggle" aria-pressed="${orgDraft.contract_required}" ${!canEdit ? 'disabled' : ''}></button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="m1a-sticky-bar">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            ${orgDirty
              ? '<span class="pill pill-gold"><span class="m1a-dirty-dot"></span> تعديلات غير محفوظة</span>'
              : '<span class="pill pill-emerald">متزامن مع قاعدة البيانات · النسخة v' + esc(org.row_version || 1) + '</span>'
            }
            <button type="button" class="btn btn-outline" id="org_sim_stale_btn" style="height:33px;font-size:11.5px;padding:0 10px;">
              ${orgSimulatedStaleVersion ? 'إلغاء محاكاة تعارض النسخة (409)' : 'محاكاة تعارض نسخة (409)'}
            </button>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" class="btn btn-outline" id="org_reset_btn" ${!orgDirty ? 'disabled style="opacity:0.55;cursor:not-allowed;"' : ''}>تراجع</button>
            <button type="button" class="btn btn-primary" id="org_save_btn" ${!canEdit ? 'disabled' : ''}>حفظ إعدادات المنشأة</button>
          </div>
        </div>
      </div>
    `;

    // Mount custom dropdowns
    container.querySelector('#org_currency_mount').appendChild(createCustomSelect({
      options: CURRENCIES,
      value: orgDraft.default_currency,
      disabled: !canEdit,
      onChange: (val) => { orgDraft.default_currency = val; orgDirty = true; renderOrgSettings(container); }
    }));

    container.querySelector('#org_tz_mount').appendChild(createCustomSelect({
      options: TIMEZONES,
      value: orgDraft.timezone_name,
      disabled: !canEdit,
      onChange: (val) => { orgDraft.timezone_name = val; orgDirty = true; renderOrgSettings(container); }
    }));

    // Bind text/number inputs
    const mapInputs = [
      ['org_display_name', 'display_name'],
      ['org_legal_name', 'legal_name'],
      ['org_public_slug', 'public_slug'],
      ['org_phone', 'phone'],
      ['org_email', 'email'],
      ['org_address', 'address'],
      ['org_map_url', 'map_url'],
      ['org_hold_minutes', 'hold_minutes'],
      ['org_deposit_percent', 'deposit_percent'],
      ['org_max_days', 'max_days']
    ];
    mapInputs.forEach(([id, key]) => {
      const el = container.querySelector('#' + id);
      if (!el) return;
      el.addEventListener('input', () => {
        orgDraft[key] = el.value;
        if (!orgDirty) {
          orgDirty = true;
          const resetBtn = container.querySelector('#org_reset_btn');
          if (resetBtn) { resetBtn.disabled = false; resetBtn.style.opacity = '1'; resetBtn.style.cursor = 'pointer'; }
        }
      });
    });

    const contractBtn = container.querySelector('#org_contract_toggle');
    if (contractBtn) {
      contractBtn.addEventListener('click', () => {
        orgDraft.contract_required = !orgDraft.contract_required;
        orgDirty = true;
        renderOrgSettings(container);
      });
    }

    container.querySelector('#org_sim_stale_btn').addEventListener('click', () => {
      orgSimulatedStaleVersion = !orgSimulatedStaleVersion;
      orgErrMsg = '';
      API.toast(orgSimulatedStaleVersion ? 'تم تفعيل محاكاة نسخة قديمة — جرّب الحفظ الآن لاختبار حارس 409.' : 'تم إلغاء محاكاة تعارض النسخة.');
      renderOrgSettings(container);
    });

    container.querySelector('#org_reset_btn').addEventListener('click', () => {
      orgDirty = false;
      orgErrMsg = '';
      orgSimulatedStaleVersion = false;
      orgDraft = buildOrgDraftFromDb();
      renderOrgSettings(container);
    });

    container.querySelector('#org_save_btn').addEventListener('click', () => {
      orgErrMsg = '';
      try {
        const db = API.db.getAll();
        const curOrg = db.org_units.find(u => u.unit_kind === 'ORG');
        const expectedVer = orgSimulatedStaleVersion ? (curOrg.row_version - 1) : orgDraft.row_version;
        if (expectedVer !== curOrg.row_version) {
          throw new Error('تغيّرت نسخة السجل. حدّث الصفحة ثم أعد المحاولة.');
        }

        const displayName = validateLabel(orgDraft.display_name, 180, true);
        const legalName = validateLabel(orgDraft.legal_name || displayName, 180, true);
        const slug = validateLabel(orgDraft.public_slug, 80, false).toLowerCase();
        if (slug && !/^[a-z0-9][a-z0-9-]{1,79}$/.test(slug)) {
          throw new Error('المعرّف العام يتطلب أحرفًا لاتينية صغيرة أو أرقامًا أو شرطة.');
        }
        const phone = validateLabel(orgDraft.phone, 40, false);
        const email = validateEmail(orgDraft.email);
        const address = validateLabel(orgDraft.address, 250, false);
        const mapUrl = validateHttpsUrl(orgDraft.map_url);
        const holdMinutes = validateBoundedInt(orgDraft.hold_minutes, 5, 2880);
        const depositPercent = validateBoundedInt(orgDraft.deposit_percent, 0, 100);
        const maxDays = String(orgDraft.max_days || '').trim() ? validateBoundedInt(orgDraft.max_days, 1, 1800) : 365;

        curOrg.display_name = displayName;
        curOrg.legal_name = legalName;
        curOrg.public_slug = slug || curOrg.public_slug;
        curOrg.timezone_name = orgDraft.timezone_name;
        curOrg.default_currency = orgDraft.default_currency;
        curOrg.hold_minutes = holdMinutes;
        curOrg.booking_policy = Object.assign({}, curOrg.booking_policy || {}, {
          deposit_percent: depositPercent,
          contract_required: Boolean(orgDraft.contract_required),
          max_days: maxDays
        });
        curOrg.public_contact = { address, phone, email, map_url: mapUrl };
        curOrg.row_version = (curOrg.row_version || 1) + 1;
        curOrg.updated_at = nowIso();

        logAudit('org.update', curOrg.unit_code, `تحديث إعدادات المنشأة (${displayName}) · النسخة v${curOrg.row_version}`);
        orgDirty = false;
        orgSimulatedStaleVersion = false;
        syncCoreRegistryBranches();
        API.db.replaceAll(db);
        API.toast('تم حفظ إعدادات المنشأة.');
      } catch (err) {
        orgErrMsg = err.message || 'تعذّر حفظ الإعدادات.';
        API.toast(orgErrMsg);
        renderOrgSettings(container);
      }
    });
  }

  /* =========================================================================
   * 5. SCREEN 2: branches (الفروع والهيكل التنظيمي)
   * ========================================================================= */
  const branchUi = { q: '', state: 'ALL', view: 'table' };

  function openBranchFormModal(existingBranch, onDone) {
    const isEdit = Boolean(existingBranch);
    const org = getOrgRecord();
    const allBranches = getBranchRecords();

    const form = isEdit ? {
      display_name: existingBranch.display_name || '',
      unit_code: existingBranch.unit_code || '',
      parent_id: existingBranch.parent_id || org.id,
      phone: (existingBranch.public_contact && existingBranch.public_contact.phone) || '',
      email: (existingBranch.public_contact && existingBranch.public_contact.email) || '',
      address: (existingBranch.public_contact && existingBranch.public_contact.address) || '',
      state: existingBranch.state || 'ACTIVE',
      public_listing: Boolean(existingBranch.public_listing)
    } : {
      display_name: '',
      unit_code: '',
      parent_id: org.id,
      phone: '',
      email: '',
      address: '',
      state: 'ACTIVE',
      public_listing: true
    };

    const parentOptions = [
      { value: org.id, label: org.display_name + ' (الأصل)', sub: org.unit_code },
      ...allBranches
        .filter(b => b.state !== 'ARCHIVED' && (!isEdit || b.id !== existingBranch.id))
        .map(b => ({ value: b.id, label: b.display_name, sub: b.unit_code }))
    ];

    const stateOptions = [
      { value: 'ACTIVE', label: 'نشط (ACTIVE)', sub: 'متاح للتشغيل والحجوزات' },
      { value: 'RESTRICTED', label: 'مقيّد (RESTRICTED)', sub: 'إيقاف مؤقت للتوسع أو الحجوزات الجديدة' },
      { value: 'ARCHIVED', label: 'مؤرشف (ARCHIVED)', sub: 'يتطلب خلو الفرع من الحجوزات النشطة والفروع التابعة' }
    ];

    openSmartModal({
      title: isEdit ? `تعديل بيانات الفرع · ${existingBranch.unit_code}` : 'إضافة فرع جديد',
      subtitle: isEdit ? 'لتغيير الوحدة الأعلى استخدم إجراء «نقل الفرع» وفق قواعد Build 46.' : 'إنشاء وحدة فرعية جديدة وربطها مباشرة بشجرة الهيكل التنظيمي.',
      submitLabel: isEdit ? 'حفظ التعديلات' : 'إضافة الفرع',
      isCreateEmpty: () => !isEdit && !form.display_name.trim() && !form.unit_code.trim() && !form.phone.trim() && !form.address.trim(),
      renderBody: (bodyEl, { markDirty }) => {
        const grid = document.createElement('div');
        grid.className = 'm1a-fg-12';
        grid.innerHTML = `
          <div class="m1a-field m1a-c-6">
            <label class="m1a-label"><span>اسم الفرع<span class="m1a-req">*</span></span><span class="m1a-hint">حتى 180 حرفاً</span></label>
            <input type="text" class="m1a-input" id="bf_name" maxlength="180" value="${esc(form.display_name)}" placeholder="مثال: فرع المكلا السياحي" />
          </div>
          <div class="m1a-field m1a-c-6">
            <label class="m1a-label"><span>رمز الفرع<span class="m1a-req">*</span></span><span class="m1a-hint">${isEdit ? 'ثابت بعد الإنشاء' : 'BR-... (تلقائي إن تُرك فارغاً)'}</span></label>
            <input type="text" class="m1a-input m1a-mono" id="bf_code" maxlength="32" value="${esc(form.unit_code)}" placeholder="BR-MK-01" ${isEdit ? 'readonly' : ''} />
          </div>
          <div class="m1a-field m1a-c-6">
            <label class="m1a-label"><span>الوحدة الأعلى</span><span class="m1a-hint">${isEdit ? 'تُعدّل عبر نقل الفرع فقط' : 'الهيكل التنظيمي'}</span></label>
            <div id="bf_parent_mount"></div>
          </div>
          <div class="m1a-field m1a-c-6">
            <label class="m1a-label"><span>الحالة<span class="m1a-req">*</span></span></label>
            <div id="bf_state_mount"></div>
          </div>
          <div class="m1a-field m1a-c-6">
            <label class="m1a-label"><span>هاتف الفرع</span></label>
            <input type="tel" class="m1a-input m1a-mono" id="bf_phone" maxlength="40" value="${esc(form.phone)}" placeholder="+967 ..." />
          </div>
          <div class="m1a-field m1a-c-6">
            <label class="m1a-label"><span>بريد الفرع</span></label>
            <input type="email" class="m1a-input m1a-mono" id="bf_email" maxlength="254" value="${esc(form.email)}" placeholder="branch@mrasim-erp.com" />
          </div>
          <div class="m1a-field m1a-c-12">
            <label class="m1a-label"><span>العنوان</span><span class="m1a-hint">حتى 250 حرفاً</span></label>
            <input type="text" class="m1a-input" id="bf_address" maxlength="250" value="${esc(form.address)}" placeholder="المدينة — الحي — الشارع" />
          </div>
          <div class="m1a-c-12">
            <div class="m1a-switch-row">
              <div class="m1a-switch-info">
                <span class="m1a-switch-title">نشر الفرع في البوابة العامة</span>
                <span class="m1a-switch-desc">يُعطّل تلقائياً عند أرشفة الفرع (public_listing = 0).</span>
              </div>
              <button type="button" class="m1a-toggle ${form.public_listing && form.state !== 'ARCHIVED' ? 'is-on' : ''}" id="bf_pub_toggle" ${form.state === 'ARCHIVED' ? 'disabled' : ''}></button>
            </div>
          </div>
        `;
        bodyEl.appendChild(grid);

        const renderParentSelect = () => {
          const mount = grid.querySelector('#bf_parent_mount');
          mount.innerHTML = '';
          mount.appendChild(createCustomSelect({
            options: parentOptions,
            value: form.parent_id,
            disabled: isEdit,
            onChange: (val) => { form.parent_id = val; markDirty(); renderParentSelect(); }
          }));
        };
        const renderStateSelect = () => {
          const mount = grid.querySelector('#bf_state_mount');
          mount.innerHTML = '';
          mount.appendChild(createCustomSelect({
            options: stateOptions,
            value: form.state,
            onChange: (val) => {
              form.state = val;
              markDirty();
              const pubBtn = grid.querySelector('#bf_pub_toggle');
              if (val === 'ARCHIVED') {
                form.public_listing = false;
                pubBtn.classList.remove('is-on');
                pubBtn.disabled = true;
              } else {
                pubBtn.disabled = false;
              }
              renderStateSelect();
            }
          }));
        };
        renderParentSelect();
        renderStateSelect();

        [['bf_name', 'display_name'], ['bf_code', 'unit_code'], ['bf_phone', 'phone'], ['bf_email', 'email'], ['bf_address', 'address']]
          .forEach(([id, key]) => {
            const inp = grid.querySelector('#' + id);
            if (!inp) return;
            inp.addEventListener('input', () => { form[key] = inp.value; markDirty(); });
          });

        grid.querySelector('#bf_pub_toggle').addEventListener('click', (ev) => {
          if (form.state === 'ARCHIVED') return;
          form.public_listing = !form.public_listing;
          ev.currentTarget.classList.toggle('is-on', form.public_listing);
          markDirty();
        });
      },
      onSubmit: ({ close }) => {
        const db = API.db.getAll();
        const displayName = validateLabel(form.display_name, 180, true);
        const phone = validateLabel(form.phone, 40, false);
        const email = validateLabel(form.email, 254, false);
        const address = validateLabel(form.address, 250, false);
        if (!['ACTIVE', 'RESTRICTED', 'ARCHIVED'].includes(form.state)) {
          throw new Error('الخيار المحدد غير صالح.');
        }

        if (isEdit) {
          const target = db.org_units.find(u => u.id === existingBranch.id);
          if (!target || target.unit_kind === 'ORG') {
            throw new Error('يُعدّل السجل الأساسي من إعدادات المنشأة.');
          }
          if (target.parent_id !== form.parent_id) {
            throw new Error('استخدم إجراء نقل الفرع لتغيير وحدته الأم.');
          }
          if (form.state === 'ARCHIVED') {
            if (countActiveBookings(target.id) > 0) {
              throw new Error('يوجد حجز نشط في الفرع.');
            }
            if (countNonArchivedChildren(target.id) > 0) {
              throw new Error('حدّد مصير الفروع التابعة أولًا.');
            }
          }
          target.display_name = displayName;
          target.state = form.state;
          target.public_listing = form.state === 'ARCHIVED' ? 0 : (form.public_listing ? 1 : 0);
          target.public_contact = { address, phone, email };
          target.row_version = (target.row_version || 1) + 1;
          target.updated_at = nowIso();
          logAudit('branch.save', target.unit_code, `تحديث الفرع «${displayName}» (${target.state})`);
        } else {
          const code = validateBranchCode(form.unit_code);
          if (db.org_units.some(u => u.unit_code && u.unit_code.toUpperCase() === code)) {
            throw new Error('رمز الفرع مستخدم مسبقاً في المنشأة.');
          }
          const newId = code;
          db.org_units.push({
            id: newId,
            org_id: org.id,
            unit_kind: 'BRANCH',
            unit_code: code,
            parent_id: form.parent_id || org.id,
            display_name: displayName,
            state: form.state,
            public_listing: form.state === 'ARCHIVED' ? 0 : (form.public_listing ? 1 : 0),
            row_version: 1,
            public_contact: { address, phone, email },
            updated_at: nowIso()
          });
          logAudit('branch.save', code, `إنشاء فرع جديد «${displayName}»`);
        }

        syncCoreRegistryBranches();
        API.db.replaceAll(db);
        close();
        API.toast('تم حفظ الفرع.');
        if (onDone) onDone();
      }
    });
  }

  function openMoveBranchModal(branch, onDone) {
    const org = getOrgRecord();
    const allUnits = API.db.get('org_units');
    const form = { parent_id: branch.parent_id || org.id, reason: '' };

    // Keep descendants visible in dropdown with a subtle warning tag so user can actively test Build 46's 422 cycle guard!
    const descendants = getDescendantIds(branch.id, allUnits);
    const parentOptions = [
      { value: org.id, label: org.display_name + ' (الأصل)', sub: org.unit_code },
      ...allUnits
        .filter(u => u.unit_kind === 'BRANCH')
        .map(u => ({
          value: u.id,
          label: u.display_name + (u.id === branch.id ? ' (نفس الفرع)' : descendants.has(u.id) ? ' (فرع تابع — اختبار حلقة)' : ''),
          sub: u.unit_code
        }))
    ];

    openSmartModal({
      title: `نقل الفرع في الهيكل · ${branch.display_name}`,
      subtitle: 'إجراء branch.move المعتمد مع منع الحلقات الدائرية في شجرة الفروع.',
      compact: true,
      submitLabel: 'تنفيذ النقل',
      isCreateEmpty: () => form.parent_id === branch.parent_id && !form.reason.trim(),
      renderBody: (bodyEl, { markDirty }) => {
        const box = document.createElement('div');
        box.className = 'm1a-fg-12';
        box.innerHTML = `
          <div class="m1a-field m1a-c-12">
            <label class="m1a-label"><span>الوحدة الجديدة<span class="m1a-req">*</span></span></label>
            <div id="mv_parent_mount"></div>
          </div>
          <div class="m1a-field m1a-c-12">
            <label class="m1a-label"><span>سبب النقل<span class="m1a-req">*</span></span><span class="m1a-hint">يُوثّق في سجل التدقيق</span></label>
            <textarea class="m1a-textarea" id="mv_reason" maxlength="700" placeholder="مثال: إعادة هيكلة الفروع الإقليمية تحت الإدارة المركزية..."></textarea>
          </div>
        `;
        bodyEl.appendChild(box);

        const renderSel = () => {
          const m = box.querySelector('#mv_parent_mount');
          m.innerHTML = '';
          m.appendChild(createCustomSelect({
            options: parentOptions,
            value: form.parent_id,
            onChange: (val) => { form.parent_id = val; markDirty(); renderSel(); }
          }));
        };
        renderSel();

        box.querySelector('#mv_reason').addEventListener('input', (ev) => {
          form.reason = ev.target.value;
          markDirty();
        });
      },
      onSubmit: ({ close }) => {
        const db = API.db.getAll();
        const target = db.org_units.find(u => u.id === branch.id);
        if (!target || target.unit_kind === 'ORG') {
          throw new Error('يُعدّل السجل الأساسي من إعدادات المنشأة.');
        }
        const descSet = getDescendantIds(target.id, db.org_units);
        if (form.parent_id === target.id || descSet.has(form.parent_id)) {
          throw new Error('نقل الفرع إلى أحد فروعه ينشئ حلقة في الهيكل.');
        }
        const reason = validateLabel(form.reason, 700, true);
        target.parent_id = form.parent_id;
        target.row_version = (target.row_version || 1) + 1;
        target.updated_at = nowIso();

        const newParent = db.org_units.find(u => u.id === form.parent_id);
        logAudit('branch.move', target.unit_code, `نقل «${target.display_name}» تحت «${newParent ? newParent.display_name : form.parent_id}» — السبب: ${reason}`);
        syncCoreRegistryBranches();
        API.db.replaceAll(db);
        close();
        API.toast('تم حفظ الفرع.');
        if (onDone) onDone();
      }
    });
  }

  function attemptArchiveBranch(branch, container) {
    try {
      const db = API.db.getAll();
      const target = db.org_units.find(u => u.id === branch.id);
      if (!target || target.unit_kind === 'ORG') {
        throw new Error('يُعدّل السجل الأساسي من إعدادات المنشأة.');
      }
      if (countActiveBookings(target.id) > 0) {
        throw new Error('يوجد حجز نشط في الفرع.');
      }
      if (countNonArchivedChildren(target.id) > 0) {
        throw new Error('حدّد مصير الفروع التابعة أولًا.');
      }
      target.state = 'ARCHIVED';
      target.public_listing = 0;
      target.row_version = (target.row_version || 1) + 1;
      target.updated_at = nowIso();
      logAudit('branch.archive', target.unit_code, `أرشفة الفرع «${target.display_name}» وتعطيل نشره العام`);
      syncCoreRegistryBranches();
      API.db.replaceAll(db);
      API.toast('تم حفظ الفرع.');
      renderBranches(container);
    } catch (err) {
      API.toast(err.message);
    }
  }

  function renderBranches(container) {
    normalizeDbForMod1A();
    const org = getOrgRecord();
    const allUnits = API.db.get('org_units');
    const branches = getBranchRecords();
    const unitById = new Map(allUnits.map(u => [u.id, u]));
    const canEdit = API.can('org') || API.can('settings');

    const activeCount = branches.filter(b => b.state === 'ACTIVE').length;
    const restrictedOrArch = branches.filter(b => b.state !== 'ACTIVE').length;
    const publishedCount = branches.filter(b => b.public_listing && b.state !== 'ARCHIVED').length;

    const qNorm = REG.normalizeArabic(branchUi.q);
    const filtered = branches.filter(b => {
      if (branchUi.state !== 'ALL' && b.state !== branchUi.state) return false;
      if (!qNorm) return true;
      const hay = REG.normalizeArabic(`${b.display_name} ${b.unit_code} ${(b.public_contact && b.public_contact.address) || ''} ${(b.public_contact && b.public_contact.phone) || ''}`);
      return hay.includes(qNorm);
    });

    container.innerHTML = `
      <div class="m1a-wrap">
        <div class="m1a-kpi-grid">
          <div class="m1a-kpi">
            <span class="m1a-kpi-label">إجمالي الفروع</span>
            <span class="m1a-kpi-val">${branches.length}</span>
            <span class="m1a-kpi-meta">متزامنة مع مبدّل الفروع العلوي</span>
          </div>
          <div class="m1a-kpi is-ok">
            <span class="m1a-kpi-label">الفروع النشطة</span>
            <span class="m1a-kpi-val">${activeCount}</span>
            <span class="m1a-kpi-meta">متاحة للاستقبال والحجوزات</span>
          </div>
          <div class="m1a-kpi is-gold">
            <span class="m1a-kpi-label">الفروع المنشورة عاماً</span>
            <span class="m1a-kpi-val">${publishedCount}</span>
            <span class="m1a-kpi-meta">تظهر في بوابة العملاء</span>
          </div>
          <div class="m1a-kpi is-warn">
            <span class="m1a-kpi-label">مقيّدة أو مؤرشفة</span>
            <span class="m1a-kpi-val">${restrictedOrArch}</span>
            <span class="m1a-kpi-meta">تخضع لقيود الأرشفة (409)</span>
          </div>
        </div>

        <div class="m1a-toolbar">
          <div class="m1a-toolbar-right">
            <div class="m1a-search-box">
              <span class="m1a-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m1aBranchSearch" value="${esc(branchUi.q)}" placeholder="بحث بالاسم، الرمز، العنوان أو الهاتف..." />
            </div>
            <div id="m1aBranchStateFilter" style="width:175px;"></div>
            <div class="m1a-seg">
              <button type="button" class="m1a-seg-btn ${branchUi.view === 'table' ? 'is-active' : ''}" data-bview="table">جدول الفروع</button>
              <button type="button" class="m1a-seg-btn ${branchUi.view === 'tree' ? 'is-active' : ''}" data-bview="tree">شجرة الهيكل</button>
            </div>
          </div>
          <div class="m1a-toolbar-left">
            ${canEdit ? '<button type="button" class="btn btn-primary" id="m1aAddBranchBtn" style="height:36px;">+ إضافة فرع</button>' : ''}
          </div>
        </div>

        <div id="m1aBranchStage"></div>
      </div>
    `;

    // State custom filter dropdown
    container.querySelector('#m1aBranchStateFilter').appendChild(createCustomSelect({
      options: [
        { value: 'ALL', label: 'كل الحالات' },
        { value: 'ACTIVE', label: 'نشط فقط' },
        { value: 'RESTRICTED', label: 'مقيّد فقط' },
        { value: 'ARCHIVED', label: 'مؤرشف فقط' }
      ],
      value: branchUi.state,
      onChange: (val) => { branchUi.state = val; renderBranches(container); }
    }));

    const searchInput = container.querySelector('#m1aBranchSearch');
    searchInput.addEventListener('input', () => {
      branchUi.q = searchInput.value;
      renderBranchStage();
    });

    container.querySelectorAll('[data-bview]').forEach(btn => {
      btn.addEventListener('click', () => {
        branchUi.view = btn.getAttribute('data-bview');
        renderBranches(container);
      });
    });

    const addBtn = container.querySelector('#m1aAddBranchBtn');
    if (addBtn) {
      addBtn.addEventListener('click', () => openBranchFormModal(null, () => renderBranches(container)));
    }

    const stage = container.querySelector('#m1aBranchStage');

    function buildKebabActions(b) {
      const acts = [
        {
          icon: '✎',
          label: 'تعديل بيانات الفرع',
          cls: 'is-gold',
          onClick: () => openBranchFormModal(b, () => renderBranches(container))
        },
        {
          icon: '⇄',
          label: 'نقل الفرع (branch.move)',
          onClick: () => openMoveBranchModal(b, () => renderBranches(container))
        }
      ];
      if (b.state !== 'ARCHIVED') {
        acts.push({
          icon: '⊘',
          label: 'أرشفة الفرع',
          cls: 'is-danger',
          onClick: () => attemptArchiveBranch(b, container)
        });
      }
      return acts;
    }

    function renderBranchStage() {
      const qN = REG.normalizeArabic(branchUi.q);
      const list = branches.filter(b => {
        if (branchUi.state !== 'ALL' && b.state !== branchUi.state) return false;
        if (!qN) return true;
        const hay = REG.normalizeArabic(`${b.display_name} ${b.unit_code} ${(b.public_contact && b.public_contact.address) || ''} ${(b.public_contact && b.public_contact.phone) || ''}`);
        return hay.includes(qN);
      });

      if (branchUi.view === 'tree') {
        const renderTreeChildren = (parentId) => {
          const kids = list.filter(b => b.parent_id === parentId);
          if (!kids.length) return '';
          return `
            <div class="m1a-tree-children">
              ${kids.map(k => {
                const stMeta = STATE_META[k.state] || STATE_META.ACTIVE;
                const activeBk = countActiveBookings(k.id);
                const activeKids = countNonArchivedChildren(k.id);
                return `
                  <div class="m1a-tree-node ${k.state === 'ARCHIVED' ? 'is-archived' : ''}">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0;flex-wrap:wrap;">
                      <span class="m1a-code-chip">${esc(k.unit_code)}</span>
                      <div style="display:flex;flex-direction:column;gap:1px;">
                        <span style="font-size:13px;font-weight:800;color:var(--emerald-900);">${esc(k.display_name)}</span>
                        <span style="font-size:11px;color:var(--ink-500);">${esc((k.public_contact && k.public_contact.address) || '—')}</span>
                      </div>
                      <span class="pill ${stMeta.cls}">${stMeta.label}</span>
                      ${activeBk ? `<span class="pill m1a-badge-info">${activeBk} حجز نشط</span>` : ''}
                      ${activeKids ? `<span class="pill pill-gold">${activeKids} فرع تابع</span>` : ''}
                    </div>
                    ${canEdit ? `<button type="button" class="m1a-kebab-btn" data-kebab-id="${esc(k.id)}" aria-label="إجراءات الفرع">${KEBAB_SVG}</button>` : ''}
                  </div>
                  ${renderTreeChildren(k.id)}
                `;
              }).join('')}
            </div>
          `;
        };

        stage.innerHTML = `
          <div class="m1a-tree">
            <div class="m1a-tree-root">
              <div style="display:flex;flex-direction:column;gap:2px;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span style="font-size:14.5px;font-weight:800;">${esc(org.display_name)}</span>
                  <span class="pill pill-gold">${esc(org.unit_code)} · ORG</span>
                </div>
                <span style="font-size:11.5px;color:#b9d4c8;">السجل الأساسي للمنشأة — يُعدّل من شاشة «بيانات المؤسسة وسياساتها» فقط.</span>
              </div>
              <button type="button" class="btn btn-outline" id="m1aJumpOrgBtn" style="height:33px;font-size:12px;">فتح بيانات المؤسسة</button>
            </div>
            ${renderTreeChildren(org.id) || '<div class="m1a-panel"><div class="m1a-panel-body" style="text-align:center;color:var(--ink-500);">لا توجد فروع مطابقة للتصفية الحالية.</div></div>'}
          </div>
        `;

        const jumpBtn = stage.querySelector('#m1aJumpOrgBtn');
        if (jumpBtn) {
          jumpBtn.addEventListener('click', () => API.setState({ workspaceId: 'foundation', pageId: 'org-settings' }));
        }
      } else {
        stage.innerHTML = `
          <div class="m1a-panel">
            <div class="m1a-table-wrap">
              <table class="m1a-table">
                <thead>
                  <tr>
                    <th>الفرع والرمز</th>
                    <th class="m1a-hide-sm">الوحدة الأعلى</th>
                    <th class="m1a-hide-xs">العنوان والهاتف</th>
                    <th>الحالة</th>
                    <th class="m1a-hide-sm">الارتباطات</th>
                    <th style="width:42px;text-align:center;"></th>
                  </tr>
                </thead>
                <tbody>
                  ${list.length ? list.map(b => {
                    const parent = unitById.get(b.parent_id);
                    const stMeta = STATE_META[b.state] || STATE_META.ACTIVE;
                    const activeBk = countActiveBookings(b.id);
                    const activeKids = countNonArchivedChildren(b.id);
                    const isSub = b.parent_id && b.parent_id !== org.id;
                    return `
                      <tr>
                        <td>
                          <div class="m1a-cell-main">
                            <span class="m1a-code-chip">${esc(b.unit_code)}</span>
                            <div class="m1a-cell-text">
                              <span class="m1a-cell-name">${isSub ? '↳ ' : ''}${esc(b.display_name)}</span>
                              <span class="m1a-cell-sub">${b.public_listing ? 'منشور عاماً' : 'مخفي عن البوابة'} · v${esc(b.row_version || 1)}</span>
                            </div>
                          </div>
                        </td>
                        <td class="m1a-hide-sm">
                          <span style="font-size:12px;font-weight:700;color:var(--ink-700);">${esc(parent ? parent.display_name : '—')}</span>
                        </td>
                        <td class="m1a-hide-xs">
                          <div class="m1a-cell-text">
                            <span class="m1a-cell-sub" style="color:var(--ink-900);">${esc((b.public_contact && b.public_contact.address) || '—')}</span>
                            <span class="m1a-cell-sub m1a-mono" style="text-align:right;">${esc((b.public_contact && b.public_contact.phone) || '—')}</span>
                          </div>
                        </td>
                        <td><span class="pill ${stMeta.cls}">${stMeta.label}</span></td>
                        <td class="m1a-hide-sm">
                          <div style="display:flex;gap:5px;flex-wrap:wrap;">
                            <span class="pill ${activeBk ? 'm1a-badge-info' : 'pill-neutral'}" style="font-size:10.5px;">${activeBk} حجز</span>
                            ${activeKids ? `<span class="pill pill-gold" style="font-size:10.5px;">${activeKids} تابع</span>` : ''}
                          </div>
                        </td>
                        <td style="text-align:center;">
                          ${canEdit ? `<button type="button" class="m1a-kebab-btn" data-kebab-id="${esc(b.id)}" aria-label="إجراءات الفرع">${KEBAB_SVG}</button>` : '—'}
                        </td>
                      </tr>
                    `;
                  }).join('') : `
                    <tr><td colspan="6" style="text-align:center;padding:28px;color:var(--ink-500);font-weight:700;">لا توجد فروع مطابقة لمعايير البحث الحالية.</td></tr>
                  `}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }

      stage.querySelectorAll('[data-kebab-id]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const bId = btn.getAttribute('data-kebab-id');
          const branch = branches.find(x => x.id === bId);
          if (branch) openKebab(btn, buildKebabActions(branch));
        });
      });
    }

    renderBranchStage();
  }

  /* =========================================================================
   * 6. SCREEN 3: system-modules (إعدادات النظام والميزات وقنوات الإشعار)
   * ========================================================================= */
  let modErrMsg = '';

  function renderSystemModules(container) {
    normalizeDbForMod1A();
    const org = getOrgRecord();
    const db = API.db.getAll();
    const mods = (org.booking_policy && org.booking_policy.modules) || { customers: true, suppliers: true };
    const ap = org.approval_policy || { server_mail_enabled: false, notification_preferences: { in_app: true, email: false, push: true, email_sender: '' } };
    const prefs = ap.notification_preferences || { in_app: true, email: false, push: true, email_sender: '' };
    const openSupOrders = countOpenSupplierOrders();
    const canEditOrg = API.can('org') || API.can('settings');
    const canEditSettings = API.can('settings');
    const activeChannels = 1 + (prefs.push ? 1 : 0) + (prefs.email ? 1 : 0);

    container.innerHTML = `
      <div class="m1a-wrap">
        <div class="m1a-kpi-grid">
          <div class="m1a-kpi ${mods.customers ? 'is-ok' : 'is-warn'}">
            <span class="m1a-kpi-label">بوابة العملاء وحساباتهم</span>
            <span class="m1a-kpi-val">${mods.customers ? 'مفعّلة' : 'معطّلة'}</span>
            <span class="m1a-kpi-meta">متزامنة مع النشر العام (${org.public_listing ? '1' : '0'})</span>
          </div>
          <div class="m1a-kpi ${mods.suppliers ? 'is-ok' : 'is-warn'}">
            <span class="m1a-kpi-label">إدارة الموردين وحساباتهم</span>
            <span class="m1a-kpi-val">${mods.suppliers ? 'مفعّلة' : 'معطّلة'}</span>
            <span class="m1a-kpi-meta">تكليفات الموردين المفتوحة: ${openSupOrders}</span>
          </div>
          <div class="m1a-kpi is-info">
            <span class="m1a-kpi-label">قنوات الإشعار النشطة</span>
            <span class="m1a-kpi-val">${activeChannels} / 3</span>
            <span class="m1a-kpi-meta">داخل النظام (إلزامي) · متصفح · بريد</span>
          </div>
          <div class="m1a-kpi is-gold">
            <span class="m1a-kpi-label">خدمة البريد على الخادم</span>
            <span class="m1a-kpi-val">${ap.server_mail_enabled ? 'مهيّأة' : 'غير مهيّأة'}</span>
            <span class="m1a-kpi-meta">شرط تفعيل قناة البريد الإلكتروني</span>
          </div>
        </div>

        <div class="m1a-err-banner ${modErrMsg ? 'is-show' : ''}">${esc(modErrMsg)}</div>

        <div class="m1a-grid-2">
          <div class="m1a-panel">
            <div class="m1a-panel-head">
              <div class="m1a-panel-title-wrap">
                <div class="m1a-panel-title">وحدات البوابات الخارجية (Modules.php)</div>
                <div class="m1a-panel-sub">تفعيل أو تعطيل بوابة العملاء ووحدة الموردين بحماية الجلسات والتكليفات</div>
              </div>
              <span class="pill pill-emerald">booking_policy.modules</span>
            </div>
            <div class="m1a-panel-body">
              <div class="m1a-switch-row">
                <div class="m1a-switch-info">
                  <span class="m1a-switch-title">تفعيل بوابة العملاء وحساباتهم</span>
                  <span class="m1a-switch-desc">يعكس القيمة مباشرة على <code>org_units.public_listing</code> ويلغي جلسات العملاء النشطة فور التعطيل.</span>
                </div>
                <button type="button" class="m1a-toggle ${mods.customers ? 'is-on' : ''}" id="m1aModCustomers" ${!canEditOrg ? 'disabled' : ''}></button>
              </div>

              <div class="m1a-switch-row">
                <div class="m1a-switch-info">
                  <span class="m1a-switch-title">تفعيل إدارة الموردين وحساباتهم</span>
                  <span class="m1a-switch-desc">يُمنع التعطيل (409) عند وجود تكليفات موردين مفتوحة (${openSupOrders} تكليف مفتوح حالياً).</span>
                </div>
                <button type="button" class="m1a-toggle ${mods.suppliers ? 'is-on' : ''}" id="m1aModSuppliers" ${!canEditOrg ? 'disabled' : ''}></button>
              </div>

              <div class="m1a-note-banner">
                <span>ⓘ</span>
                <span>تعطيل العملاء لا يحذف سجلات الحجوزات؛ تعطيل الموردين يحول التنفيذ إلى مهام داخلية بعد إغلاق التكليفات المفتوحة.</span>
              </div>

              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:4px;">
                <span class="m1a-hint">أداة اختبار حارس 409 لتكليفات الموردين:</span>
                <button type="button" class="btn btn-outline" id="m1aToggleSupOrderBtn" style="height:32px;font-size:11.5px;padding:0 11px;">
                  ${openSupOrders > 0 ? 'إغلاق التكليف المفتوح (للسماح بالتعطيل)' : 'إعادة فتح تكليف مورد تجريبي (لاختبار 409)'}
                </button>
              </div>
            </div>
          </div>

          <div class="m1a-panel">
            <div class="m1a-panel-head">
              <div class="m1a-panel-title-wrap">
                <div class="m1a-panel-title">قنوات الإشعار والتنبيه (settings.channels)</div>
                <div class="m1a-panel-sub">إصلاح فجوة Build 46 بحفظ حالة تنبيه المتصفح (push) والبريد والمرسل معاً</div>
              </div>
              <span class="pill pill-gold">notification_preferences</span>
            </div>
            <div class="m1a-panel-body">
              <div class="m1a-switch-row">
                <div class="m1a-switch-info">
                  <span class="m1a-switch-title">إشعارات داخل النظام (in_app)</span>
                  <span class="m1a-switch-desc">قناة أساسية مفعّلة دائماً لضمان وصول تنبيهات الموافقات والتشغيل.</span>
                </div>
                <button type="button" class="m1a-toggle is-on" disabled aria-label="مفعّل دائماً"></button>
              </div>

              <div class="m1a-switch-row">
                <div class="m1a-switch-info">
                  <span class="m1a-switch-title">تنبيه المتصفح الفوري (push)</span>
                  <span class="m1a-switch-desc">إرسال إشعارات فورية للمتصفح عند الأحداث الحرجة.</span>
                </div>
                <button type="button" class="m1a-toggle ${prefs.push ? 'is-on' : ''}" id="m1aChPush" ${!canEditSettings ? 'disabled' : ''}></button>
              </div>

              <div class="m1a-switch-row">
                <div class="m1a-switch-info">
                  <span class="m1a-switch-title">إرسال البريد عند تهيئة البريد (email)</span>
                  <span class="m1a-switch-desc">يتطلب تهيئة خدمة الإرسال على الخادم (SMTP)، وإلا يرفض النظام التفعيل (422).</span>
                </div>
                <button type="button" class="m1a-toggle ${prefs.email ? 'is-on' : ''}" id="m1aChEmail" ${!canEditSettings ? 'disabled' : ''}></button>
              </div>

              <div class="m1a-field">
                <label class="m1a-label"><span>عنوان المرسل (email_sender)</span><span class="m1a-hint">حتى 254 حرفاً</span></label>
                <input type="email" class="m1a-input m1a-mono" id="m1aEmailSender" maxlength="254" value="${esc(prefs.email_sender || '')}" placeholder="noreply@mrasim-erp.com" ${!canEditSettings ? 'disabled' : ''} />
              </div>

              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:4px;">
                <button type="button" class="btn btn-outline" id="m1aToggleMailSrvBtn" style="height:34px;font-size:11.5px;padding:0 11px;">
                  ${ap.server_mail_enabled ? 'تعطيل محاكاة خادم البريد' : 'تفعيل محاكاة تهيئة خادم البريد'}
                </button>
                <button type="button" class="btn btn-primary" id="m1aSaveChannelsBtn" style="height:35px;" ${!canEditSettings ? 'disabled' : ''}>حفظ إعدادات الإشعارات</button>
              </div>
            </div>
          </div>
        </div>

        <div class="m1a-panel">
          <div class="m1a-panel-head">
            <div class="m1a-panel-title-wrap">
              <div class="m1a-panel-title">آخر أحداث التدقيق في التأسيس (audit_events)</div>
              <div class="m1a-panel-sub">تسجيل تلقائي لكل حفظ أو نقل فرع أو تغيير وحدة أو قناة إشعار</div>
            </div>
            <span class="pill pill-neutral">${(db.audit_events || []).length} حدث</span>
          </div>
          <div class="m1a-panel-body">
            ${(db.audit_events || []).length ? (db.audit_events || []).slice(0, 6).map(ev => `
              <div class="m1a-audit-row">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span class="m1a-code-chip">${esc(ev.action)}</span>
                  <span style="font-weight:700;color:var(--ink-900);">${esc(ev.summary)}</span>
                </div>
                <span class="m1a-hint">${esc(ev.actor_role)} · ${esc(formatShortTime(ev.created_at))}</span>
              </div>
            `).join('') : '<div style="text-align:center;color:var(--ink-500);font-size:12.5px;padding:8px;">لم تُسجّل تعديلات تأسيسية بعد — جرّب تعديل المؤسسة أو الفروع أو القنوات.</div>'}
          </div>
        </div>
      </div>
    `;

    // Toggle customers module
    container.querySelector('#m1aModCustomers').addEventListener('click', () => {
      modErrMsg = '';
      const freshDb = API.db.getAll();
      const curOrg = freshDb.org_units.find(u => u.unit_kind === 'ORG');
      const nextVal = !Boolean(curOrg.booking_policy.modules.customers);
      curOrg.booking_policy.modules.customers = nextVal;
      curOrg.public_listing = nextVal ? 1 : 0;
      let revoked = 0;
      if (!nextVal) {
        (freshDb.auth_records || []).forEach(r => {
          if (r.record_kind === 'SESSION' && r.audience === 'CUSTOMER' && r.state === 'ACTIVE') {
            r.state = 'REVOKED';
            r.revoked_at = nowIso();
            revoked++;
          }
        });
      }
      curOrg.row_version = (curOrg.row_version || 1) + 1;
      curOrg.updated_at = nowIso();
      logAudit('modules.customers', curOrg.unit_code, `${nextVal ? 'تفعيل' : 'تعطيل'} بوابة العملاء${revoked ? ` (إلغاء ${revoked} جلسة نشطة)` : ''}`);
      syncCoreRegistryBranches();
      API.db.replaceAll(freshDb);
      API.toast(nextVal ? 'تم تفعيل بوابة العملاء.' : `تم تعطيل بوابة العملاء${revoked ? ` وإلغاء ${revoked} جلسة نشطة` : ''}.`);
    });

    // Toggle suppliers module (with Build 46 409 guard!)
    container.querySelector('#m1aModSuppliers').addEventListener('click', () => {
      modErrMsg = '';
      const freshDb = API.db.getAll();
      const curOrg = freshDb.org_units.find(u => u.unit_kind === 'ORG');
      const nextVal = !Boolean(curOrg.booking_policy.modules.suppliers);
      if (!nextVal && countOpenSupplierOrders() > 0) {
        modErrMsg = 'أغلق أو ألغِ تكليفات الموردين القائمة قبل تعطيل الوحدة؛ لن تُحذف الالتزامات السابقة.';
        API.toast(modErrMsg);
        renderSystemModules(container);
        return;
      }
      curOrg.booking_policy.modules.suppliers = nextVal;
      let revoked = 0;
      if (!nextVal) {
        (freshDb.auth_records || []).forEach(r => {
          if (r.record_kind === 'SESSION' && r.audience === 'SUPPLIER' && r.state === 'ACTIVE') {
            r.state = 'REVOKED';
            r.revoked_at = nowIso();
            revoked++;
          }
        });
      }
      curOrg.row_version = (curOrg.row_version || 1) + 1;
      curOrg.updated_at = nowIso();
      logAudit('modules.suppliers', curOrg.unit_code, `${nextVal ? 'تفعيل' : 'تعطيل'} إدارة الموردين${revoked ? ` (إلغاء ${revoked} جلسة مورد)` : ''}`);
      syncCoreRegistryBranches();
      API.db.replaceAll(freshDb);
      API.toast(nextVal ? 'تم تفعيل إدارة الموردين.' : 'تم تعطيل إدارة الموردين وتحويل التنفيذ للمهام الداخلية.');
    });

    // Helper to close/reopen test supplier order
    container.querySelector('#m1aToggleSupOrderBtn').addEventListener('click', () => {
      modErrMsg = '';
      const freshDb = API.db.getAll();
      const openNow = countOpenSupplierOrders() > 0;
      (freshDb.work_orders || []).forEach(w => {
        if (w.work_kind === 'SUPPLIER_ORDER') w.state = openNow ? 'CLOSED' : 'ASSIGNED';
      });
      API.db.replaceAll(freshDb);
      API.toast(openNow ? 'تم إغلاق التكليفات التجريبية — يمكنك تعطيل وحدة الموردين الآن.' : 'تم إعادة فتح تكليف مورد لاختبار حارس 409.');
    });

    // Channel toggles (local UI state before save)
    let draftPush = Boolean(prefs.push);
    let draftEmail = Boolean(prefs.email);
    const pushBtn = container.querySelector('#m1aChPush');
    const emailBtn = container.querySelector('#m1aChEmail');
    const senderInp = container.querySelector('#m1aEmailSender');

    pushBtn.addEventListener('click', () => {
      draftPush = !draftPush;
      pushBtn.classList.toggle('is-on', draftPush);
    });
    emailBtn.addEventListener('click', () => {
      draftEmail = !draftEmail;
      emailBtn.classList.toggle('is-on', draftEmail);
    });

    container.querySelector('#m1aToggleMailSrvBtn').addEventListener('click', () => {
      modErrMsg = '';
      const freshDb = API.db.getAll();
      const curOrg = freshDb.org_units.find(u => u.unit_kind === 'ORG');
      curOrg.approval_policy = curOrg.approval_policy || { server_mail_enabled: false, notification_preferences: { in_app: true, email: false, push: true, email_sender: '' } };
      curOrg.approval_policy.server_mail_enabled = !curOrg.approval_policy.server_mail_enabled;
      if (!curOrg.approval_policy.server_mail_enabled) {
        curOrg.approval_policy.notification_preferences.email = false;
      }
      API.db.replaceAll(freshDb);
      API.toast(curOrg.approval_policy.server_mail_enabled ? 'تمت محاكاة تهيئة خادم البريد بنجاح.' : 'تم تعطيل خادم البريد (تفعيل البريد سيرجع 422).');
    });

    container.querySelector('#m1aSaveChannelsBtn').addEventListener('click', () => {
      modErrMsg = '';
      try {
        const freshDb = API.db.getAll();
        const curOrg = freshDb.org_units.find(u => u.unit_kind === 'ORG');
        curOrg.approval_policy = curOrg.approval_policy || { server_mail_enabled: false, notification_preferences: { in_app: true, email: false, push: true, email_sender: '' } };
        if (draftEmail && !curOrg.approval_policy.server_mail_enabled) {
          throw new Error('تتطلب قناة البريد إعداد خدمة الإرسال على الخادم.');
        }
        const sender = validateEmail(senderInp.value);
        curOrg.approval_policy.notification_preferences = {
          in_app: true,
          email: Boolean(draftEmail),
          push: Boolean(draftPush),
          email_sender: sender
        };
        curOrg.updated_at = nowIso();
        logAudit('settings.channels', curOrg.unit_code, `حفظ قنوات الإشعار (push=${draftPush ? 'on' : 'off'}, email=${draftEmail ? 'on' : 'off'})`);
        API.db.replaceAll(freshDb);
        API.toast('تم حفظ إعدادات قنوات الإشعار.');
      } catch (err) {
        modErrMsg = err.message;
        API.toast(modErrMsg);
        renderSystemModules(container);
      }
    });
  }

  /* =========================================================================
   * 7. REGISTER SCREENS WITH MRASIM CORE KERNEL v1.2
   * ========================================================================= */
  normalizeDbForMod1A();
  API.registerScreen('org-settings', renderOrgSettings);
  API.registerScreen('branches', renderBranches);
  API.registerScreen('system-modules', renderSystemModules);
})(window);
