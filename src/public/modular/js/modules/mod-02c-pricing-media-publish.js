/* ============================================================================
 * MRASIM ERP — Module 2C: Seasonal Pricing, Media Library & Digital Portal
 * Screens: pricing-rules, media-library, digital-portal
 * Architecture: Additive Overlay Module over MRASIM Core Kernel v1.2.1
 * Zero-Conflict Guarantees:
 *   - Strict `m2c-` CSS & DOM namespace isolation (<style id="mrasim-mod-02c-style">)
 *   - Idempotent merge-by-id hydration (never overwrites 2A/2B catalog_items)
 *   - Self-healing hydration on every screen render (immune to async load order)
 *   - Full Build 46 rules (price_rules.rules max 60, [from, to) priority winner,
 *     8 photo themes, 6-condition publish readiness matrix & live portal preview)
 *   - Full Catalog V46.3 UX Craft (zero native select or browser dialogs,
 *     zero horizontal table scroll, 3-dot vertical kebab, smart dirty-tracked modals)
 * ============================================================================ */
(function (global) {
  'use strict';

  const API = global.MRASIM;
  const REG = global.MRASIM_REGISTRY;
  if (!API || !REG) return;

  /* =========================================================================
   * 1. SCOPED STYLESHEET (Strict `m2c-` prefix — zero collision with 1A/1B/2A/2B)
   * ========================================================================= */
  const STYLE_ID = 'mrasim-mod-02c-style';
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .m2c-wrap { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 100%; }
      .m2c-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      .m2c-kpi {
        position: relative; background: var(--surface); border: 1px solid var(--border);
        border-radius: 10px; padding: 11px 14px; box-shadow: var(--shadow-sm);
        display: flex; flex-direction: column; gap: 3px; min-width: 0; overflow: hidden;
      }
      .m2c-kpi::before { content: ""; position: absolute; top: 0; right: 0; left: 0; height: 3px; background: var(--emerald-700); }
      .m2c-kpi.is-gold::before { background: var(--gold-500); }
      .m2c-kpi.is-ok::before { background: #198754; }
      .m2c-kpi.is-warn::before { background: #c58a17; }
      .m2c-kpi.is-info::before { background: #1d6fa5; }
      .m2c-kpi-label { font-size: 11.5px; color: var(--ink-500); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .m2c-kpi-val { font-size: 20px; font-weight: 800; color: var(--emerald-900); font-variant-numeric: tabular-nums; line-height: 1.25; }
      .m2c-kpi-meta { font-size: 11px; color: var(--ink-500); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

      .m2c-panel { background: var(--surface); border: 1px solid var(--border); border-radius: 13px; box-shadow: var(--shadow-sm); overflow: hidden; min-width: 0; }
      .m2c-panel-head {
        padding: 11px 14px; background: var(--surface-subtle); border-bottom: 1px solid var(--border);
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }
      .m2c-panel-title { font-size: 13px; font-weight: 800; color: var(--emerald-900); display: flex; align-items: center; gap: 7px; }
      .m2c-panel-body { padding: 13px 14px; display: flex; flex-direction: column; gap: 12px; }

      .m2c-seg-bar {
        display: inline-flex; align-items: center; gap: 4px; background: #eef4f1;
        border: 1px solid #cddcd4; border-radius: 10px; padding: 3px; flex-wrap: wrap;
      }
      .m2c-seg-btn {
        height: 30px; padding: 0 12px; border-radius: 7px; font-size: 12px; font-weight: 800;
        color: var(--ink-700); background: transparent; transition: all 140ms ease; white-space: nowrap;
      }
      .m2c-seg-btn:hover { color: var(--emerald-900); background: rgba(255,255,255,0.65); }
      .m2c-seg-btn.is-active { background: var(--emerald-800); color: #ffffff; box-shadow: 0 2px 6px rgba(13,47,38,0.18); }
      .m2c-seg-count {
        display: inline-flex; align-items: center; justify-content: center;
        min-width: 18px; height: 18px; padding: 0 5px; margin-right: 5px;
        border-radius: 999px; font-size: 10.5px; font-weight: 800;
        background: rgba(13,47,38,0.1); color: var(--emerald-900); font-variant-numeric: tabular-nums;
      }
      .m2c-seg-btn.is-active .m2c-seg-count { background: rgba(255,255,255,0.2); color: #f6e7c1; }

      .m2c-toolbar {
        background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
        padding: 10px 12px; display: flex; align-items: center; justify-content: space-between;
        gap: 10px; flex-wrap: wrap; box-shadow: var(--shadow-sm);
      }
      .m2c-toolbar-right, .m2c-toolbar-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .m2c-toolbar-right { flex: 1; min-width: 240px; }
      .m2c-search-box { position: relative; flex: 1; min-width: 180px; max-width: 300px; }
      .m2c-search-box input {
        width: 100%; height: 36px; padding: 0 34px 0 12px; border-radius: 9px;
        background: #f5f9f7; border: 1.5px solid #b6cabf; color: #081813;
        font-size: 12.5px; font-weight: 600; outline: none; transition: all 150ms ease;
      }
      .m2c-search-box input::placeholder { color: #8aa298; font-weight: 400; }
      .m2c-search-box input:focus { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.14); }
      .m2c-search-icon { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); color: #6b847a; pointer-events: none; display: inline-flex; }

      .m2c-table-wrap { width: 100%; overflow-x: hidden; border-radius: 12px; }
      .m2c-table { width: 100%; border-collapse: collapse; table-layout: auto; font-size: 12px; }
      .m2c-table th {
        padding: 9px 10px; font-size: 11px; font-weight: 800; color: var(--ink-700);
        background: var(--surface-subtle); border-bottom: 1px solid var(--border);
        text-align: right; white-space: nowrap;
      }
      .m2c-table td { padding: 8.5px 10px; border-bottom: 1px solid #edf2ee; vertical-align: middle; color: var(--ink-900); }
      .m2c-table tbody tr { transition: background 120ms ease; }
      .m2c-table tbody tr:hover { background: #eef6f2; }
      .m2c-cell-main { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .m2c-cell-text { min-width: 0; overflow: hidden; display: flex; flex-direction: column; gap: 2px; }
      .m2c-cell-name { font-size: 12.5px; font-weight: 800; color: var(--emerald-900); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 215px; }
      .m2c-cell-sub { font-size: 11px; color: var(--ink-500); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 225px; }
      .m2c-code-chip {
        display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 6px;
        background: var(--emerald-50); border: 1px solid #cde0d6; color: var(--emerald-900);
        font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 10.5px; font-weight: 800; white-space: nowrap;
      }
      .m2c-mono { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; direction: ltr; text-align: left; }
      .m2c-badge-ok { background: #e6f6ee; color: #136c42; border: 1px solid #b4e2cb; }
      .m2c-badge-warn { background: #fdf5e4; color: #946200; border: 1px solid #edd39c; }
      .m2c-badge-err { background: #fdecec; color: #b42318; border: 1px solid #f5bcbc; }
      .m2c-badge-info { background: #e8f3fb; color: #155a8a; border: 1px solid #bad8f0; }

      /* Live Price Simulator */
      .m2c-sim-result {
        background: linear-gradient(135deg, #0b2921, #144336); color: #f7fbf9;
        border-radius: 11px; padding: 12px 15px; border: 1px solid rgba(197,159,99,0.5);
        display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: center;
      }
      .m2c-sim-cell { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
      .m2c-sim-lbl { font-size: 10.5px; color: #c7ddd3; font-weight: 600; }
      .m2c-sim-val { font-size: 16px; font-weight: 800; color: #ffffff; font-variant-numeric: tabular-nums; }
      .m2c-sim-val.is-gold { color: #f4d38b; }
      .m2c-preset-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .m2c-preset-chip {
        padding: 4px 9px; border-radius: 7px; border: 1px solid #c4d7cd; background: #f6faf8;
        font-size: 11px; font-weight: 700; color: var(--emerald-900); transition: all 120ms ease;
      }
      .m2c-preset-chip:hover { border-color: var(--emerald-700); background: var(--emerald-50); }
      .m2c-preset-chip.is-on { background: var(--emerald-800); border-color: var(--emerald-900); color: #ffffff; }

      /* Media Gallery & Theme Palette */
      .m2c-theme-strip { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 7px; }
      .m2c-theme-tile {
        display: flex; flex-direction: column; border-radius: 9px; overflow: hidden;
        border: 1.5px solid #cbd9d2; background: #ffffff; transition: all 140ms ease; text-align: right;
      }
      .m2c-theme-tile:hover { border-color: var(--emerald-700); transform: translateY(-1px); }
      .m2c-theme-tile.is-on { border-color: var(--gold-500); box-shadow: 0 0 0 2px rgba(197,159,99,0.35); }
      .m2c-theme-art { width: 100%; height: 46px; display: block; overflow: hidden; }
      .m2c-theme-art svg { width: 100%; height: 100%; display: block; }
      .m2c-theme-meta { padding: 4px 6px; font-size: 10.5px; font-weight: 800; color: var(--emerald-900); display: flex; justify-content: space-between; align-items: center; }

      .m2c-media-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
      .m2c-media-card {
        background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
        overflow: hidden; box-shadow: var(--shadow-sm); display: flex; flex-direction: column;
      }
      .m2c-media-hero { position: relative; height: 132px; overflow: hidden; background: #0d2f26; }
      .m2c-media-hero svg, .m2c-media-hero img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .m2c-media-badges {
        position: absolute; top: 8px; right: 8px; left: 8px;
        display: flex; align-items: center; justify-content: space-between; gap: 6px;
      }
      .m2c-media-body { padding: 10px 12px; display: flex; flex-direction: column; gap: 5px; flex: 1; }
      .m2c-media-foot {
        padding: 8px 12px; border-top: 1px solid #edf2ee; background: var(--surface-subtle);
        display: flex; align-items: center; justify-content: space-between; gap: 6px;
      }

      /* Digital Portal Control Strip, 6-Dot Audit Matrix & Live Storefront */
      .m2c-ctrl-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; }
      .m2c-ctrl-card {
        padding: 9px 11px; border-radius: 10px; background: #f5f9f7; border: 1.5px solid #cbd9d2;
        display: flex; align-items: center; justify-content: space-between; gap: 10px; min-width: 0;
      }
      .m2c-dots { display: inline-flex; align-items: center; gap: 4px; }
      .m2c-dot {
        width: 20px; height: 20px; border-radius: 6px; font-size: 10.5px; font-weight: 800;
        display: inline-flex; align-items: center; justify-content: center;
      }
      .m2c-dot.is-ok { background: #e6f6ee; color: #136c42; border: 1px solid #b4e2cb; }
      .m2c-dot.is-fail { background: #fdecec; color: #b42318; border: 1px solid #f5bcbc; }

      .m2c-portal-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 13px; }
      .m2c-portal-card {
        background: #ffffff; border: 1px solid var(--border); border-radius: 13px;
        overflow: hidden; box-shadow: var(--shadow-sm); display: flex; flex-direction: column;
      }
      .m2c-portal-hero { position: relative; height: 142px; overflow: hidden; background: #0d2f26; }
      .m2c-portal-hero svg, .m2c-portal-hero img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .m2c-portal-body { padding: 11px 13px; display: flex; flex-direction: column; gap: 6px; flex: 1; }
      .m2c-portal-foot {
        padding: 9px 13px; border-top: 1px solid #edf2ee; background: var(--surface-subtle);
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
      }

      /* Form Controls, Custom Select, Switch, Kebab & Smart Modal */
      .m2c-fg-12 { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 11px 12px; align-items: start; }
      .m2c-c-3 { grid-column: span 3; }
      .m2c-c-4 { grid-column: span 4; }
      .m2c-c-6 { grid-column: span 6; }
      .m2c-c-8 { grid-column: span 8; }
      .m2c-c-12 { grid-column: span 12; }
      .m2c-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
      .m2c-label { font-size: 12px; font-weight: 800; color: #0c3529; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .m2c-req { color: var(--danger-700); margin-right: 2px; }
      .m2c-hint { font-size: 10.5px; font-weight: 600; color: #6b847a; }
      .m2c-input, .m2c-textarea {
        width: 100%; border-radius: 8px; background: #f5f9f7; border: 1.5px solid #b6cabf;
        color: #081813; font-size: 12.5px; font-weight: 600; outline: none;
        box-shadow: inset 0 1px 2px rgba(13,47,38,0.06); transition: all 150ms ease;
      }
      .m2c-input { height: 37px; padding: 0 11px; }
      .m2c-textarea { padding: 8px 11px; min-height: 66px; resize: vertical; line-height: 1.55; }
      .m2c-input:focus, .m2c-textarea:focus { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.16); }
      .m2c-input[readonly], .m2c-input[disabled] { background: #edf2ef; color: #4e665c; cursor: not-allowed; }

      .m2c-select { position: relative; width: 100%; }
      .m2c-select-trigger {
        width: 100%; height: 37px; padding: 0 11px; border-radius: 8px;
        background: #f5f9f7; border: 1.5px solid #b6cabf; color: #081813;
        font-size: 12.5px; font-weight: 700; display: flex; align-items: center;
        justify-content: space-between; gap: 8px; text-align: right;
      }
      .m2c-select.is-open .m2c-select-trigger { background: #ffffff; border-color: var(--emerald-700); box-shadow: 0 0 0 3px rgba(27,77,62,0.16); }
      .m2c-select-trigger:disabled { background: #edf2ef; color: #5b7167; cursor: not-allowed; }
      .m2c-select-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .m2c-select-caret { font-size: 11px; color: var(--emerald-800); transition: transform 150ms ease; }
      .m2c-select.is-open .m2c-select-caret { transform: rotate(180deg); }
      .m2c-select-menu {
        position: absolute; top: calc(100% + 5px); right: 0; min-width: 100%; max-width: 360px;
        max-height: 240px; overflow-y: auto; z-index: 265; display: none; flex-direction: column; gap: 2px;
        background: #ffffff; border: 1px solid var(--border-strong); border-radius: 10px; padding: 5px;
        box-shadow: 0 14px 36px rgba(9, 33, 27, 0.2), 0 0 0 1px rgba(13, 47, 38, 0.1);
      }
      .m2c-select.is-open .m2c-select-menu { display: flex; }
      .m2c-select-opt {
        width: 100%; padding: 8px 10px; border-radius: 7px; text-align: right;
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        font-size: 12.5px; font-weight: 700; color: var(--ink-900);
      }
      .m2c-select-opt:hover { background: var(--emerald-50); color: var(--emerald-800); }
      .m2c-select-opt.is-selected { background: var(--emerald-100); color: var(--emerald-900); }
      .m2c-select-opt-sub { font-size: 10.5px; font-weight: 600; color: var(--ink-500); display: block; }

      .m2c-toggle {
        position: relative; width: 40px; height: 22px; border-radius: 999px;
        background: #c0cfc8; transition: background 150ms ease; flex-shrink: 0;
      }
      .m2c-toggle::after {
        content: ""; position: absolute; top: 3px; right: 3px; width: 16px; height: 16px;
        border-radius: 50%; background: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.25); transition: transform 150ms ease;
      }
      .m2c-toggle.is-on { background: var(--emerald-700); }
      .m2c-toggle.is-on::after { transform: translateX(-18px); }
      .m2c-toggle:disabled { opacity: 0.45; cursor: not-allowed; }

      .m2c-kebab-btn {
        width: 28px; height: 28px; border-radius: 7px; border: 1px solid var(--border-strong);
        background: #ffffff; color: var(--emerald-900); display: inline-flex; align-items: center; justify-content: center;
      }
      .m2c-kebab-btn:hover, .m2c-kebab-btn.is-open { background: var(--emerald-800); border-color: var(--emerald-900); color: var(--gold-400); }
      .m2c-kebab-float {
        position: fixed; z-index: 290; display: none; flex-direction: column; gap: 3px;
        min-width: 195px; padding: 6px; background: #ffffff; border: 1px solid var(--border-strong);
        border-radius: 10px; box-shadow: 0 14px 36px rgba(9, 33, 27, 0.22), 0 0 0 1px rgba(13, 47, 38, 0.1);
      }
      .m2c-kebab-float.is-open { display: flex; }
      .m2c-kebab-item {
        width: 100%; padding: 7px 10px; border-radius: 7px; font-size: 12px; font-weight: 700;
        color: var(--ink-900); display: flex; align-items: center; gap: 8px; text-align: right;
      }
      .m2c-kebab-item:hover { background: var(--emerald-50); color: var(--emerald-800); }
      .m2c-kebab-item.is-gold:hover { background: var(--gold-100); color: #7a580e; }
      .m2c-kebab-item.is-danger { color: var(--danger-700); }
      .m2c-kebab-item.is-danger:hover { background: var(--danger-100); }

      .m2c-modal-backdrop {
        position: fixed; inset: 0; background: rgba(7, 25, 20, 0.62); backdrop-filter: blur(3px);
        z-index: 250; display: none; align-items: center; justify-content: center; padding: 16px;
      }
      .m2c-modal-backdrop.is-open { display: flex; }
      .m2c-modal-win {
        width: 100%; max-width: 780px; max-height: calc(100dvh - 34px); background: #ffffff;
        border-radius: 13px; border: 1px solid rgba(197, 159, 99, 0.52);
        box-shadow: 0 22px 60px rgba(7, 25, 20, 0.36); display: flex; flex-direction: column; overflow: hidden;
      }
      .m2c-modal-win.is-shake { animation: m2cShake 280ms ease; }
      .m2c-modal-head {
        padding: 13px 18px; background: linear-gradient(90deg, #081e18, #0d2f26 50%, #144235);
        color: #f7fbf9; display: flex; align-items: center; justify-content: space-between; gap: 12px;
      }
      .m2c-modal-head h3 { font-size: 15px; font-weight: 800; margin: 0; }
      .m2c-modal-head-sub { font-size: 11px; color: #c7ddd3; font-weight: 600; }
      .m2c-modal-x {
        width: 30px; height: 30px; border-radius: 8px; background: rgba(255,255,255,0.1);
        color: #ffffff; border: 1px solid rgba(255,255,255,0.18); display: inline-flex; align-items: center; justify-content: center; font-size: 16px;
      }
      .m2c-modal-body { padding: 16px 18px; overflow-y: auto; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 13px; }
      .m2c-modal-foot {
        padding: 11px 18px; border-top: 1px solid var(--border); background: var(--surface-subtle);
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }
      .m2c-err-banner {
        display: none; background: var(--danger-100); border: 1px solid #f5bcbc; color: var(--danger-700);
        border-radius: 9px; padding: 10px 13px; font-size: 12.5px; font-weight: 700; line-height: 1.55;
      }
      .m2c-err-banner.is-show { display: block; }
      .m2c-dirty-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--gold-500); display: inline-block; }

      @keyframes m2cShake {
        0%, 100% { transform: translateX(0); }
        25% { transform: translateX(-6px); }
        50% { transform: translateX(6px); }
        75% { transform: translateX(-3px); }
      }
      @media (max-width: 1160px) {
        .m2c-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .m2c-theme-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); }
        .m2c-media-grid, .m2c-portal-grid, .m2c-ctrl-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .m2c-cell-name, .m2c-cell-sub { max-width: 155px; }
      }
      @media (max-width: 720px) {
        .m2c-c-3, .m2c-c-4, .m2c-c-6, .m2c-c-8 { grid-column: span 12; }
        .m2c-sim-result, .m2c-media-grid, .m2c-portal-grid, .m2c-ctrl-grid { grid-template-columns: 1fr; }
        .m2c-hide-sm { display: none; }
      }
      @media (max-width: 520px) {
        .m2c-kpi-grid { grid-template-columns: 1fr; }
        .m2c-theme-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .m2c-hide-xs { display: none; }
      }
    `;
    document.head.appendChild(style);
  }

  /* =========================================================================
   * 2. BUILD 46 CONSTANTS, 8 ARCHITECTURAL SVG THEMES & PRICE ENGINE
   * ========================================================================= */
  const PHOTO_THEMES = [
    { key: 'hall', label: 'قاعة فاخرة', g1: '#0a2921', g2: '#1a5746', acc: '#d4af63' },
    { key: 'banquet', label: 'صالة الحفلات', g1: '#23180c', g2: '#5c3c18', acc: '#e8c27a' },
    { key: 'royal', label: 'منصة ملكية', g1: '#071b16', g2: '#134235', acc: '#f0c76e' },
    { key: 'romance', label: 'تنسيق الزهور', g1: '#3d1c2b', g2: '#753852', acc: '#f3d0b5' },
    { key: 'reception', label: 'الضيافة', g1: '#152e27', g2: '#2d6354', acc: '#e3c07b' },
    { key: 'garden', label: 'حديقة خارجية', g1: '#0c2b1e', g2: '#1f6b4a', acc: '#d9c27a' },
    { key: 'ceremony', label: 'مراسم مفتوحة', g1: '#121d36', g2: '#243c6b', acc: '#f2ca74' },
    { key: 'table', label: 'الطاولات', g1: '#261b14', g2: '#543c2c', acc: '#e4be74' }
  ];

  const KIND_LABELS = {
    HALL: 'قاعة رئيسية',
    HALL_SECTION: 'جناح / قسم',
    EXCLUSIVE_ASSET: 'مورد حصري',
    AMENITY: 'مرفق مساند',
    SERVICE: 'خدمة تشغيلية',
    PACKAGE: 'باقة متكاملة',
    OFFER: 'عرض ترويجي'
  };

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
    return `${Number(val || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${cur || 'YER-OLD'}`;
  }

  function itemDisplayKind(item) {
    const off = String(item?.price_rules?.offering || '').toUpperCase();
    if (item.item_kind === 'SERVICE' && (off === 'PACKAGE' || off === 'OFFER')) return off;
    return item.item_kind || 'SERVICE';
  }

  function renderThemeSvg(themeKey) {
    const t = PHOTO_THEMES.find(x => x.key === themeKey) || PHOTO_THEMES[0];
    const gid = 'g_' + t.key + '_' + Math.random().toString(36).slice(2, 6);
    const motifMap = {
      hall: `<path d="M24 112 V54 Q60 22 96 54 V112 M104 112 V54 Q140 22 176 54 V112 M184 112 V54 Q220 22 256 54 V112" fill="none" stroke="${t.acc}" stroke-width="2.2" opacity="0.72"/><circle cx="140" cy="24" r="9" fill="none" stroke="${t.acc}" stroke-width="1.8" opacity="0.85"/><line x1="140" y1="0" x2="140" y2="15" stroke="${t.acc}" stroke-width="1.6"/>`,
      banquet: `<ellipse cx="72" cy="86" rx="28" ry="11" fill="none" stroke="${t.acc}" stroke-width="2" opacity="0.8"/><ellipse cx="140" cy="78" rx="34" ry="13" fill="none" stroke="${t.acc}" stroke-width="2.2"/><ellipse cx="208" cy="86" rx="28" ry="11" fill="none" stroke="${t.acc}" stroke-width="2" opacity="0.8"/><path d="M50 0 L72 60 M140 0 L140 50 M230 0 L208 60" stroke="${t.acc}" stroke-width="1.2" opacity="0.35"/>`,
      royal: `<path d="M74 110 V46 Q140 12 206 46 V110" fill="none" stroke="${t.acc}" stroke-width="2.6"/><path d="M116 48 L126 30 L140 44 L154 30 L164 48 Z" fill="${t.acc}" opacity="0.9"/><rect x="92" y="92" width="96" height="8" rx="2" fill="${t.acc}" opacity="0.55"/><rect x="78" y="102" width="124" height="8" rx="2" fill="${t.acc}" opacity="0.38"/>`,
      romance: `<path d="M66 112 V52 Q140 18 214 52 V112" fill="none" stroke="${t.acc}" stroke-width="2.2" opacity="0.8"/><circle cx="96" cy="40" r="8" fill="${t.acc}" opacity="0.6"/><circle cx="140" cy="28" r="10" fill="${t.acc}" opacity="0.85"/><circle cx="184" cy="40" r="8" fill="${t.acc}" opacity="0.6"/>`,
      reception: `<rect x="44" y="64" width="192" height="34" rx="8" fill="none" stroke="${t.acc}" stroke-width="2" opacity="0.78"/><path d="M126 64 V44 Q140 34 154 44 V64" fill="none" stroke="${t.acc}" stroke-width="2"/><circle cx="140" cy="24" r="6" fill="${t.acc}" opacity="0.85"/>`,
      garden: `<path d="M16 32 Q80 56 140 30 Q200 56 264 32" fill="none" stroke="${t.acc}" stroke-width="1.8" stroke-dasharray="4 6"/><path d="M52 112 V68 M52 68 Q34 52 24 62 M52 68 Q70 52 80 62 M228 112 V68 M228 68 Q210 52 200 62 M228 68 Q246 52 256 62" fill="none" stroke="${t.acc}" stroke-width="2.2" opacity="0.8"/>`,
      ceremony: `<path d="M140 16 L44 106 M140 16 L100 106 M140 16 L180 106 M140 16 L236 106" stroke="${t.acc}" stroke-width="1.4" opacity="0.4"/><rect x="76" y="84" width="128" height="20" rx="4" fill="none" stroke="${t.acc}" stroke-width="2.2"/><circle cx="140" cy="18" r="7" fill="${t.acc}"/>`,
      table: `<rect x="64" y="68" width="152" height="12" rx="4" fill="${t.acc}" opacity="0.8"/><path d="M84 80 V108 M196 80 V108 M126 68 L140 42 L154 68" fill="none" stroke="${t.acc}" stroke-width="2.2"/>`
    };
    return `<svg viewBox="0 0 280 120" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${t.g1}"/><stop offset="100%" stop-color="${t.g2}"/></linearGradient></defs><rect width="280" height="120" fill="url(#${gid})"/>${motifMap[t.key] || motifMap.hall}</svg>`;
  }

  function validateBoundary(raw) {
    const s = String(raw || '').trim();
    const m = /^(\d{4})-(\d\d)-(\d\d)(?:T([01]\d|2[0-3]):([0-5]\d))?$/.exec(s);
    if (!m) throw new Error('أدخل تاريخًا صحيحًا في قواعد التسعير.');
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
      throw new Error('أدخل تاريخًا صحيحًا في قواعد التسعير.');
    }
    return s.length === 10 ? s + 'T00:00' : s;
  }

  function validateDecimal(raw) {
    const s = String(raw == null || raw === '' ? '' : raw).trim();
    if (!/^\d{1,12}(?:\.\d{1,4})?$/.test(s)) throw new Error('أدخل مبلغًا صحيحًا بالدقة المسموح بها.');
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0 || n > 1000000000) throw new Error('أدخل مبلغًا صحيحًا بالدقة المسموح بها.');
    return n;
  }

  function validatePriority(raw) {
    const s = String(raw == null ? '0' : raw).trim();
    if (!/^\d+$/.test(s)) throw new Error('القيمة العددية خارج النطاق المسموح.');
    const n = parseInt(s, 10);
    if (n < 0 || n > 10000) throw new Error('القيمة العددية خارج النطاق المسموح.');
    return n;
  }

  /* Exact Build 46 Booking.php:717-738 effective price resolver */
  function resolveEffectivePrice(item, localDtStr) {
    const rules = Array.isArray(item?.price_rules?.rules) ? item.price_rules.rules : [];
    const probe = String(localDtStr || nowIso().slice(0, 16)).replace(' ', 'T').slice(0, 16);
    const matching = [];
    let winner = null;
    rules.forEach((rule, idx) => {
      if (!rule || rule.unit_price === undefined || rule.unit_price === null) return;
      const w = rule.effective_window || rule;
      const from = String(w.from || '').replace(' ', 'T');
      const to = String(w.to || '').replace(' ', 'T');
      if (from && probe < from) return;
      if (to && probe >= to) return;
      matching.push({ rule, idx });
      if (winner === null || Number(rule.priority || 0) > Number(winner.priority || 0)) {
        winner = rule;
      }
    });
    const base = Number(item?.base_price || 0);
    const eff = winner ? Number(winner.unit_price) : base;
    return { base, effective: eff, winner, matching, currency: item?.currency_code || 'YER-OLD' };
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
    return API.db.get('org_units').find(u => (u.unit_kind || (!u.parent_id ? 'ORG' : 'BRANCH')) === 'ORG') || null;
  }

  function computePublishAudit(item) {
    const db = API.db.getAll();
    const org = getOrgRecord();
    const br = getBranches().find(b => b.id === item.unit_id);
    const customersMod = org && org.booking_policy && org.booking_policy.modules && typeof org.booking_policy.modules.customers === 'boolean'
      ? Boolean(org.booking_policy.modules.customers)
      : !(db.meta && db.meta.modulesEnabled && db.meta.modulesEnabled.customers === false);
    const orgPublic = org && org.public_listing !== undefined ? Number(org.public_listing) === 1 : true;
    const branchActive = br ? br.state === 'ACTIVE' : true;
    const branchPublic = br ? Number(br.public_listing) === 1 : true;
    const itemActive = item.state === 'ACTIVE';
    const itemPublic = Number(item.is_public) === 1;
    const checks = [
      { key: 'customersMod', label: 'بوابة العملاء', ok: customersMod },
      { key: 'orgPublic', label: 'نشر المنشأة', ok: orgPublic },
      { key: 'branchActive', label: 'نشاط الفرع', ok: branchActive },
      { key: 'branchPublic', label: 'نشر الفرع', ok: branchPublic },
      { key: 'itemActive', label: 'نشاط العنصر', ok: itemActive },
      { key: 'itemPublic', label: 'ظهور العنصر', ok: itemPublic }
    ];
    const passed = checks.filter(c => c.ok).length;
    return { ok: passed === 6, passed, checks, reasons: checks.filter(c => !c.ok).map(c => c.label) };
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

  function resolveItemCoverMedia(item) {
    const mediaList = API.db.get('catalog_media').filter(m => m.item_id === item.id);
    const cover = mediaList.find(m => m.is_cover) || mediaList[0] || null;
    if (cover && (cover.source_type === 'DATA_URI' || cover.source_type === 'HTTPS') && cover.asset_url) {
      return { type: 'IMG', url: cover.asset_url, theme: cover.theme_key || item.price_rules?.photo || 'hall' };
    }
    return { type: 'THEME', theme: (cover && cover.theme_key) || item.price_rules?.photo || 'hall' };
  }

  /* =========================================================================
   * 3. IDEMPOTENT MERGE-BY-ID HYDRATION (Zero-Conflict with 2A & 2B)
   * ========================================================================= */
  function hydrateMod2CData() {
    if (window.MRASIM_PRODUCTION_SQL) return;
    const db = API.db.getAll();
    let changed = false;

    if (!Array.isArray(db.catalog_items)) { db.catalog_items = []; changed = true; }
    if (!Array.isArray(db.catalog_media)) { db.catalog_media = []; changed = true; }

    // 1) Merge Yemen/MRASIM seasonal pricing rules into existing items by rule_id (idempotent)
    const ruleSeeds = [
      { itemId: 'HL-SAN-001', rule_id: 'rl_san_wknd', label: 'إجازة نهاية الأسبوع (الخميس والجمعة)', from: '2027-01-07T00:00', to: '2027-01-08T23:59', unit_price: 1980000, priority: 200 },
      { itemId: 'HL-SAN-001', rule_id: 'rl_san_adha', label: 'موسم عيد الأضحى 2027', from: '2027-05-15T00:00', to: '2027-05-25T23:59', unit_price: 2550000, priority: 900 },
      { itemId: 'HL-ADN-001', rule_id: 'rl_adn_summer', label: 'ذروة الصيف البحري – عدن', from: '2027-06-15T00:00', to: '2027-08-30T23:59', unit_price: 1620000, priority: 500 },
      { itemId: 'HL-TAZ-001', rule_id: 'rl_taz_fitr', label: 'موسم عيد الفطر – تعز', from: '2027-03-10T00:00', to: '2027-03-20T23:59', unit_price: 1050000, priority: 800 },
      { itemId: 'HL-TAZ-001', rule_id: 'rl_taz_wknd', label: 'إجازة الخميس والجمعة – تعز', from: '2027-01-14T00:00', to: '2027-01-15T23:59', unit_price: 920000, priority: 200 },
      { itemId: 'EXA-SAN-001', rule_id: 'rl_exa_eid', label: 'موسم أعياد الفطر (كوشة ملكية)', from: '2027-03-10T00:00', to: '2027-03-20T23:59', unit_price: 350000, priority: 700 },
      { itemId: 'PKG-SAN-001', rule_id: 'rl_pkg_summer', label: 'باقة صيف صنعاء الماسية', from: '2027-06-15T00:00', to: '2027-08-30T23:59', unit_price: 2240000, priority: 600 }
    ];

    if (!db.meta) db.meta = {};
    if (!db.meta.mod2cRulesSeeded) {
      ruleSeeds.forEach(rs => {
        const it = db.catalog_items.find(x => x.id === rs.itemId);
        if (!it) return;
        if (!it.price_rules) it.price_rules = { category: 'عام', offering: '', photo: 'hall', rules: [] };
        if (!Array.isArray(it.price_rules.rules)) it.price_rules.rules = [];
        if (!it.price_rules.rules.some(r => r.rule_id === rs.rule_id)) {
          it.price_rules.rules.push({
            rule_id: rs.rule_id,
            name: rs.label,
            label: rs.label,
            effective_window: { from: rs.from, to: rs.to },
            unit_price: rs.unit_price,
            priority: rs.priority,
            currency: it.currency_code || 'YER-OLD'
          });
          changed = true;
        }
      });
      if (db.catalog_items.length > 0) {
        db.meta.mod2cRulesSeeded = true;
        changed = true;
      }
    }

    // 2) Seed db.catalog_media idempotently
    if (db.catalog_media.length === 0) {
      const mediaSeeds = [
        { id: 'MED-SAN-001', item_id: 'HL-SAN-001', unit_id: 'BR-SAN', source_type: 'THEME', theme_key: 'royal', asset_url: '', mime_type: 'image/svg+xml', caption: 'الواجهة الملكية الرئيسية – قاعة صنعاء الكبرى', alt: 'القاعة الملكية الكبرى', is_cover: true, sort_order: 1, state: 'CLEAN', created_at: nowIso() },
        { id: 'MED-SAN-002', item_id: 'HL-SAN-001', unit_id: 'BR-SAN', source_type: 'THEME', theme_key: 'banquet', asset_url: '', mime_type: 'image/svg+xml', caption: 'ترتيب صالة الولائم والضيافة الملكية', alt: 'صالة الحفلات صنعاء', is_cover: false, sort_order: 2, state: 'CLEAN', created_at: nowIso() },
        { id: 'MED-ADN-001', item_id: 'HL-ADN-001', unit_id: 'BR-ADN', source_type: 'THEME', theme_key: 'garden', asset_url: '', mime_type: 'image/svg+xml', caption: 'الإطلالة المفتوحة لحديقة الكورنيش – عدن', alt: 'حديقة الكورنيش عدن', is_cover: true, sort_order: 1, state: 'CLEAN', created_at: nowIso() },
        { id: 'MED-ADN-002', item_id: 'HL-ADN-001', unit_id: 'BR-ADN', source_type: 'THEME', theme_key: 'ceremony', asset_url: '', mime_type: 'image/svg+xml', caption: 'منصة المراسم المسائية والإضاءة الساحلية', alt: 'مراسم مفتوحة عدن', is_cover: false, sort_order: 2, state: 'CLEAN', created_at: nowIso() },
        { id: 'MED-TAZ-001', item_id: 'HL-TAZ-001', unit_id: 'BR-TAZ', source_type: 'THEME', theme_key: 'hall', asset_url: '', mime_type: 'image/svg+xml', caption: 'القاعة المركزية للمناسبات – تعز', alt: 'قاعة تعز المركزية', is_cover: true, sort_order: 1, state: 'CLEAN', created_at: nowIso() },
        { id: 'MED-TAZ-002', item_id: 'HL-TAZ-001', unit_id: 'BR-TAZ', source_type: 'THEME', theme_key: 'table', asset_url: '', mime_type: 'image/svg+xml', caption: 'تنسيق الطاولات والضيافة العائلية – تعز', alt: 'طاولات قاعة تعز', is_cover: false, sort_order: 2, state: 'CLEAN', created_at: nowIso() },
        { id: 'MED-EXA-001', item_id: 'EXA-SAN-001', unit_id: 'BR-SAN', source_type: 'THEME', theme_key: 'ceremony', asset_url: '', mime_type: 'image/svg+xml', caption: 'كوشة العروسين بإضاءة الليزر المتحركة', alt: 'الكوشة الملكية', is_cover: true, sort_order: 1, state: 'CLEAN', created_at: nowIso() },
        { id: 'MED-PKG-001', item_id: 'PKG-SAN-001', unit_id: 'BR-SAN', source_type: 'THEME', theme_key: 'royal', asset_url: '', mime_type: 'image/svg+xml', caption: 'غلاف باقة الزفاف الملكية الماسية', alt: 'باقة الزفاف الملكية', is_cover: true, sort_order: 1, state: 'CLEAN', created_at: nowIso() },
        { id: 'MED-PKG-002', item_id: 'PKG-SAN-001', unit_id: 'BR-SAN', source_type: 'THEME', theme_key: 'romance', asset_url: '', mime_type: 'image/svg+xml', caption: 'تنسيقات الزهور والمدخل الخاص بالباقة', alt: 'تنسيق زهور الباقة', is_cover: false, sort_order: 2, state: 'CLEAN', created_at: nowIso() },
        { id: 'MED-OFR-001', item_id: 'OFR-ADN-001', unit_id: 'BR-ADN', source_type: 'THEME', theme_key: 'garden', asset_url: '', mime_type: 'image/svg+xml', caption: 'غلاف عرض شتاء الكورنيش الترويجي', alt: 'عرض شتاء الكورنيش', is_cover: true, sort_order: 1, state: 'CLEAN', created_at: nowIso() }
      ];
      db.catalog_media = mediaSeeds;
      changed = true;
    }

    if (changed) API.db.replaceAll(db);
  }

  /* =========================================================================
   * 4. SHARED UI PRIMITIVES (Strict `m2c` Isolation)
   * ========================================================================= */
  let kebabEl = document.getElementById('m2cKebabFloat');
  if (!kebabEl) {
    kebabEl = document.createElement('div');
    kebabEl.id = 'm2cKebabFloat';
    kebabEl.className = 'm2c-kebab-float';
    kebabEl.setAttribute('role', 'menu');
    document.body.appendChild(kebabEl);
  }
  let activeKebabBtn = null;

  function closePopovers() {
    document.querySelectorAll('.m2c-select.is-open').forEach(el => el.classList.remove('is-open'));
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
      btn.className = 'm2c-kebab-item ' + (act.cls || '');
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
    wrap.className = 'm2c-select';
    const current = options.find(o => String(o.value) === String(value));
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'm2c-select-trigger';
    trigger.disabled = Boolean(disabled);
    trigger.innerHTML = `<span class="m2c-select-label">${esc(current ? current.label : (placeholder || 'اختر...'))}</span><span class="m2c-select-caret">▾</span>`;

    const menu = document.createElement('div');
    menu.className = 'm2c-select-menu';
    options.forEach(opt => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'm2c-select-opt' + (String(opt.value) === String(value) ? ' is-selected' : '');
      item.innerHTML = `<span><span>${esc(opt.label)}</span>${opt.sub ? `<span class="m2c-select-opt-sub">${esc(opt.sub)}</span>` : ''}</span>${String(opt.value) === String(value) ? '<span style="color:var(--emerald-700);">✓</span>' : ''}`;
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

  let modalBackdrop = document.getElementById('m2cSmartModal');
  if (!modalBackdrop) {
    modalBackdrop = document.createElement('div');
    modalBackdrop.id = 'm2cSmartModal';
    modalBackdrop.className = 'm2c-modal-backdrop';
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
      const win = modalBackdrop.querySelector('.m2c-modal-win');
      if (win) { win.classList.remove('is-shake'); void win.offsetWidth; win.classList.add('is-shake'); }
      API.toast('النافذة تحتوي على تعديلات غير محفوظة — استخدم زر الإلغاء أو الحفظ.');
    }
  });

  function openModal({ title, subtitle, renderBody, onSubmit, submitLabel, isCreateEmpty }) {
    modalState = { dirty: false, isCreateEmpty: isCreateEmpty || null };
    modalBackdrop.innerHTML = `
      <div class="m2c-modal-win" role="dialog" aria-modal="true">
        <div class="m2c-modal-head">
          <div>
            <h3>${esc(title)}</h3>
            ${subtitle ? `<div class="m2c-modal-head-sub">${esc(subtitle)}</div>` : ''}
          </div>
          <button type="button" class="m2c-modal-x" id="m2cMClose">×</button>
        </div>
        <div class="m2c-modal-body" id="m2cMBody">
          <div class="m2c-err-banner" id="m2cMErr"></div>
        </div>
        <div class="m2c-modal-foot">
          <span class="m2c-hint" id="m2cMHint">النقر خارج النافذة يغلقها تلقائياً طالما لم تُعدّل البيانات.</span>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" class="btn btn-outline" id="m2cMCancel" style="height:35px;">إلغاء</button>
            ${onSubmit ? `<button type="button" class="btn btn-primary" id="m2cMSave" style="height:35px;">${esc(submitLabel || 'حفظ')}</button>` : ''}
          </div>
        </div>
      </div>
    `;
    const bodyEl = modalBackdrop.querySelector('#m2cMBody');
    const errEl = modalBackdrop.querySelector('#m2cMErr');
    const hintEl = modalBackdrop.querySelector('#m2cMHint');
    const markDirty = () => {
      modalState.dirty = true;
      if (hintEl) hintEl.innerHTML = '<span class="m2c-dirty-dot"></span> تعديلات غير محفوظة — الإغلاق الخارجي محمي.';
    };
    const showErr = (msg) => { errEl.textContent = msg; errEl.classList.add('is-show'); bodyEl.scrollTop = 0; API.toast(msg); };

    renderBody(bodyEl, { markDirty, showErr });

    modalBackdrop.querySelector('#m2cMClose').addEventListener('click', closeModal);
    modalBackdrop.querySelector('#m2cMCancel').addEventListener('click', closeModal);
    const saveBtn = modalBackdrop.querySelector('#m2cMSave');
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
   * 5. SCREEN 35: pricing-rules (التسعير والقواعد الموسمية + محاكي السعر)
   * ========================================================================= */
  const pricingUi = { q: '', branch: 'ALL', status: 'ALL', simItemId: 'HL-SAN-001', simDt: '2027-05-18T18:00' };

  function openRuleModal(existingEntry, onDone) {
    const items = API.db.get('catalog_items').filter(i => i.state !== 'ARCHIVED');
    const isEdit = Boolean(existingEntry);
    const form = isEdit ? {
      item_id: existingEntry.item.id,
      rule_idx: existingEntry.idx,
      label: existingEntry.rule.label || existingEntry.rule.name || '',
      from: String(existingEntry.rule.effective_window?.from || '').slice(0, 16),
      to: String(existingEntry.rule.effective_window?.to || '').slice(0, 16),
      unit_price: String(existingEntry.rule.unit_price ?? 0),
      priority: String(existingEntry.rule.priority ?? 100)
    } : {
      item_id: items[0] ? items[0].id : '',
      rule_idx: -1,
      label: '',
      from: '2027-03-10T00:00',
      to: '2027-03-20T23:59',
      unit_price: '',
      priority: '500'
    };

    openModal({
      title: isEdit ? `تعديل قاعدة تسعير موسمية · ${existingEntry.item.item_code}` : 'إضافة قاعدة تسعير موسمية جديدة',
      subtitle: 'تُحفظ داخل price_rules.rules بحد أقصى 60 قاعدة للعنصر، مع تطبيق الأعلى أولوية عند التداخل.',
      submitLabel: isEdit ? 'حفظ التعديلات' : 'اعتماد القاعدة',
      isCreateEmpty: () => !isEdit && !form.label.trim() && !form.unit_price.trim(),
      renderBody: (bodyEl, { markDirty }) => {
        const grid = document.createElement('div');
        grid.className = 'm2c-fg-12';
        grid.innerHTML = `
          <div class="m2c-field m2c-c-12">
            <label class="m2c-label"><span>العنصر المستهدف<span class="m2c-req">*</span></span><span class="m2c-hint" id="m2c_r_base_hint"></span></label>
            <div id="m2c_r_item_m"></div>
          </div>
          <div class="m2c-field m2c-c-8">
            <label class="m2c-label"><span>اسم الموسم / القاعدة<span class="m2c-req">*</span></span><span class="m2c-hint">حتى 100 حرف</span></label>
            <input type="text" class="m2c-input" id="m2c_r_lbl" maxlength="100" value="${esc(form.label)}" placeholder="مثال: موسم عيد الأضحى أو ذروة الصيف" />
          </div>
          <div class="m2c-field m2c-c-4">
            <label class="m2c-label"><span>الأولوية (0–10000)<span class="m2c-req">*</span></span></label>
            <input type="number" class="m2c-input m2c-mono" id="m2c_r_prio" min="0" max="10000" value="${esc(form.priority)}" />
          </div>
          <div class="m2c-field m2c-c-6">
            <label class="m2c-label"><span>بداية الفترة (from)<span class="m2c-req">*</span></span></label>
            <input type="datetime-local" class="m2c-input m2c-mono" id="m2c_r_from" value="${esc(form.from)}" />
          </div>
          <div class="m2c-field m2c-c-6">
            <label class="m2c-label"><span>نهاية الفترة (to)<span class="m2c-req">*</span></span></label>
            <input type="datetime-local" class="m2c-input m2c-mono" id="m2c_r_to" value="${esc(form.to)}" />
          </div>
          <div class="m2c-field m2c-c-6">
            <label class="m2c-label"><span>السعر الموسمي<span class="m2c-req">*</span></span><span class="m2c-hint">بحد أقصى 4 خانات عشرية</span></label>
            <input type="number" class="m2c-input m2c-mono" id="m2c_r_price" min="0" max="1000000000" step="any" value="${esc(form.unit_price)}" placeholder="2500000" />
          </div>
          <div class="m2c-field m2c-c-6">
            <label class="m2c-label"><span>العملة المعتمدة (Build 46)</span></label>
            <input type="text" class="m2c-input m2c-mono" id="m2c_r_cur" readonly value="" />
          </div>
        `;
        bodyEl.appendChild(grid);

        const syncItemMeta = () => {
          const it = items.find(x => x.id === form.item_id);
          grid.querySelector('#m2c_r_cur').value = it ? (it.currency_code || 'YER-OLD') : 'YER-OLD';
          grid.querySelector('#m2c_r_base_hint').textContent = it ? `السعر الأساسي: ${formatMoney(it.base_price, it.currency_code)}` : '';
        };
        const renderItemSel = () => {
          const m = grid.querySelector('#m2c_r_item_m'); m.innerHTML = '';
          m.appendChild(createSelect({
            options: items.map(i => ({ value: i.id, label: i.name, sub: `${i.item_code} · ${KIND_LABELS[itemDisplayKind(i)] || i.item_kind}` })),
            value: form.item_id, disabled: isEdit,
            onChange: (v) => { form.item_id = v; markDirty(); renderItemSel(); syncItemMeta(); }
          }));
        };
        renderItemSel();
        syncItemMeta();

        [['m2c_r_lbl', 'label'], ['m2c_r_prio', 'priority'], ['m2c_r_from', 'from'], ['m2c_r_to', 'to'], ['m2c_r_price', 'unit_price']].forEach(([id, k]) => {
          grid.querySelector('#' + id).addEventListener('input', (e) => { form[k] = e.target.value; markDirty(); });
        });
      },
      onSubmit: async ({ close }) => {
        const db = API.db.getAll();
        const item = db.catalog_items.find(i => i.id === form.item_id);
        if (!item) throw new Error('العنصر غير موجود.');
        const lbl = String(form.label || '').trim();
        if (!lbl || lbl.length > 100) throw new Error('أدخل اسماً صالحاً للقاعدة لا يتجاوز 100 حرف.');
        if (!form.from || !form.to) throw new Error('حدد بداية ونهاية كل قاعدة.');
        const fromNorm = validateBoundary(form.from);
        const toNorm = validateBoundary(form.to);
        if (fromNorm >= toNorm) throw new Error('نهاية قاعدة التسعير يجب أن تكون بعد بدايتها.');
        const price = validateDecimal(form.unit_price);
        const prio = validatePriority(form.priority);

        if (!item.price_rules) item.price_rules = { category: 'عام', offering: '', photo: 'hall', rules: [] };
        if (!Array.isArray(item.price_rules.rules)) item.price_rules.rules = [];

        const ruleObj = {
          rule_id: isEdit ? (existingEntry.rule.rule_id || uid('RL')) : uid('RL'),
          name: lbl,
          label: lbl,
          effective_window: { from: fromNorm, to: toNorm },
          unit_price: price,
          priority: prio,
          currency: item.currency_code || 'YER-OLD'
        };

        if (isEdit) {
          item.price_rules.rules[form.rule_idx] = ruleObj;
          logAudit('catalog.price.save', item.item_code, `تعديل قاعدة التسعير «${lbl}» (${formatMoney(price, item.currency_code)})`);
        } else {
          if (item.price_rules.rules.length >= 60) throw new Error('قائمة الأسعار الموسمية غير صالحة.');
          item.price_rules.rules.push(ruleObj);
          logAudit('catalog.price.save', item.item_code, `إضافة قاعدة تسعير «${lbl}» (${formatMoney(price, item.currency_code)})`);
        }
        item.row_version = (item.row_version || 1) + 1;
        item.updated_at = nowIso();
        await API.db.command('catalog.save',{price_rules:{rules:item.price_rules.rules}},item.id,Number(item.row_version)-1);
        close();
        API.toast('تم حفظ قاعدة التسعير الموسمية وتحديث الكتالوج.');
        if (onDone) onDone();
      }
    });
  }

  async function deleteRule(entry, onDone) {
    const db = API.db.getAll();
    const item = db.catalog_items.find(i => i.id === entry.item.id);
    if (!item || !Array.isArray(item.price_rules?.rules)) return;
    const removed = item.price_rules.rules.splice(entry.idx, 1)[0];
    item.row_version = (item.row_version || 1) + 1;
    item.updated_at = nowIso();
    logAudit('catalog.price.delete', item.item_code, `حذف قاعدة التسعير «${removed?.label || removed?.name || ''}»`);
    try {await API.db.command('catalog.save',{price_rules:{rules:item.price_rules.rules}},item.id,Number(item.row_version)-1);}
    catch(err){API.toast(err.message);return;}
    API.toast('تم حذف قاعدة التسعير بنجاح.');
    if (onDone) onDone();
  }

  function renderPricingRules(container, ctx) {
    hydrateMod2CData();
    const items = API.db.get('catalog_items');
    const branches = getBranches();
    const canPrice = API.can('catalog.price');

    if (ctx && ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = '';
      if (canPrice) {
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'btn btn-primary'; btn.textContent = '+ إضافة قاعدة موسمية';
        btn.addEventListener('click', () => openRuleModal(null, () => renderPricingRules(container, ctx)));
        ctx.actionsSlot.appendChild(btn);
      }
    }

    const flatRules = [];
    const nowStr = nowIso().slice(0, 16);
    items.forEach(item => {
      const rules = Array.isArray(item.price_rules?.rules) ? item.price_rules.rules : [];
      rules.forEach((rule, idx) => {
        const from = String(rule.effective_window?.from || '');
        const to = String(rule.effective_window?.to || '');
        const st = (from && to && nowStr >= from && nowStr < to) ? 'ACTIVE' : (from && nowStr < from ? 'UPCOMING' : 'ENDED');
        flatRules.push({ item, rule, idx, from, to, status: st });
      });
    });

    if (!items.some(i => i.id === pricingUi.simItemId) && items[0]) {
      pricingUi.simItemId = items[0].id;
    }

    const itemsWithRules = items.filter(i => Array.isArray(i.price_rules?.rules) && i.price_rules.rules.length > 0).length;
    const activeNow = flatRules.filter(r => r.status === 'ACTIVE').length;
    const maxPrio = flatRules.reduce((m, r) => Math.max(m, Number(r.rule.priority || 0)), 0);

    container.innerHTML = `
      <div class="m2c-wrap">
        <div class="m2c-kpi-grid">
          <div class="m2c-kpi is-gold">
            <span class="m2c-kpi-label">إجمالي القواعد الموسمية</span>
            <span class="m2c-kpi-val">${flatRules.length}</span>
            <span class="m2c-kpi-meta">الحد الأقصى 60 قاعدة لكل عنصر</span>
          </div>
          <div class="m2c-kpi">
            <span class="m2c-kpi-label">العناصر المسعّرة موسمياً</span>
            <span class="m2c-kpi-val">${itemsWithRules} / ${items.length}</span>
            <span class="m2c-kpi-meta">مرتبطة بحاسبة التسعير الفورية</span>
          </div>
          <div class="m2c-kpi is-ok">
            <span class="m2c-kpi-label">القواعد القادمة / السارية</span>
            <span class="m2c-kpi-val">${flatRules.filter(r => r.status !== 'ENDED').length}</span>
            <span class="m2c-kpi-meta">${activeNow} سارية الآن</span>
          </div>
          <div class="m2c-kpi is-info">
            <span class="m2c-kpi-label">أعلى أولوية مسجلة</span>
            <span class="m2c-kpi-val">${maxPrio}</span>
            <span class="m2c-kpi-meta">تحسم التداخل الزمني تلقائياً</span>
          </div>
        </div>

        <div class="m2c-panel">
          <div class="m2c-panel-head">
            <span class="m2c-panel-title">محاكي التسعير الفوري (خوارزمية Build 46 · الأولوية والفترة [from, to))</span>
            <div class="m2c-preset-row" id="m2cSimPresets">
              <button type="button" class="m2c-preset-chip" data-sdt="2027-05-18T18:00">عيد الأضحى</button>
              <button type="button" class="m2c-preset-chip" data-sdt="2027-03-14T18:00">عيد الفطر</button>
              <button type="button" class="m2c-preset-chip" data-sdt="2027-07-10T18:00">ذروة الصيف</button>
              <button type="button" class="m2c-preset-chip" data-sdt="2027-01-08T18:00">الخميس والجمعة</button>
              <button type="button" class="m2c-preset-chip" data-sdt="2027-10-12T18:00">يوم عادي</button>
            </div>
          </div>
          <div class="m2c-panel-body">
            <div class="m2c-fg-12">
              <div class="m2c-field m2c-c-6">
                <label class="m2c-label"><span>العنصر المراد محاكاة سعره</span></label>
                <div id="m2cSimItemSel"></div>
              </div>
              <div class="m2c-field m2c-c-6">
                <label class="m2c-label"><span>تاريخ ووقت المناسبة</span></label>
                <input type="datetime-local" class="m2c-input m2c-mono" id="m2cSimDtInp" value="${esc(pricingUi.simDt)}" />
              </div>
            </div>
            <div class="m2c-sim-result" id="m2cSimResult"></div>
          </div>
        </div>

        <div class="m2c-toolbar">
          <div class="m2c-toolbar-right">
            <div class="m2c-search-box">
              <span class="m2c-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m2cPrSearch" value="${esc(pricingUi.q)}" placeholder="بحث باسم الموسم أو العنصر أو الرمز..." />
            </div>
            <div id="m2cPrBrFilter" style="width:160px;"></div>
            <div id="m2cPrStFilter" style="width:140px;"></div>
          </div>
        </div>

        <div class="m2c-panel">
          <div class="m2c-table-wrap">
            <table class="m2c-table">
              <thead>
                <tr>
                  <th>الموسم / القاعدة</th>
                  <th>العنصر المرتبط</th>
                  <th class="m2c-hide-sm">الفترة الزمنية</th>
                  <th>السعر الموسمي والفرق</th>
                  <th class="m2c-hide-xs">الأولوية</th>
                  <th style="width:42px;text-align:center;"></th>
                </tr>
              </thead>
              <tbody id="m2cPrTbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    function renderSim() {
      const simItem = items.find(i => i.id === pricingUi.simItemId) || items[0];
      const box = container.querySelector('#m2cSimResult');
      if (!simItem) { box.innerHTML = '<span>لا توجد عناصر للمحاكاة.</span>'; return; }
      const res = resolveEffectivePrice(simItem, pricingUi.simDt);
      const diff = res.effective - res.base;
      const pct = res.base > 0 ? ((diff / res.base) * 100) : 0;
      const diffLabel = res.winner
        ? `${diff >= 0 ? '+' : ''}${formatMoney(diff, res.currency)} (${diff >= 0 ? '+' : ''}${pct.toFixed(1)}%)`
        : 'لا توجد قاعدة متطابقة — يُطبّق السعر الأساسي';
      box.innerHTML = `
        <div class="m2c-sim-cell">
          <span class="m2c-sim-lbl">السعر الأساسي (${esc(simItem.item_code)})</span>
          <span class="m2c-sim-val">${formatMoney(res.base, res.currency)}</span>
        </div>
        <div class="m2c-sim-cell">
          <span class="m2c-sim-lbl">السعر المطبّق الفائز</span>
          <span class="m2c-sim-val is-gold">${formatMoney(res.effective, res.currency)}</span>
        </div>
        <div class="m2c-sim-cell">
          <span class="m2c-sim-lbl">${res.winner ? `القاعدة الفائزة (أولوية ${res.winner.priority || 0} · ${res.matching.length} متطابقة)` : 'مصدر التسعير'}</span>
          <span style="font-size:12px;font-weight:800;color:#e6f6ee;">${esc(res.winner ? (res.winner.label || res.winner.name) : diffLabel)}</span>
          ${res.winner ? `<span style="font-size:11px;color:#f4d38b;font-weight:700;">${esc(diffLabel)}</span>` : ''}
        </div>
      `;
    }

    const simSelWrap = container.querySelector('#m2cSimItemSel');
    function mountSimSel() {
      simSelWrap.innerHTML = '';
      simSelWrap.appendChild(createSelect({
        options: items.map(i => ({ value: i.id, label: i.name, sub: `${i.item_code} · ${(i.price_rules?.rules || []).length} قواعد` })),
        value: pricingUi.simItemId,
        onChange: (v) => { pricingUi.simItemId = v; mountSimSel(); renderSim(); }
      }));
    }
    mountSimSel();
    const dtInp = container.querySelector('#m2cSimDtInp');
    dtInp.addEventListener('input', () => { pricingUi.simDt = dtInp.value; renderSim(); });
    container.querySelectorAll('[data-sdt]').forEach(btn => {
      btn.addEventListener('click', async () => {
        pricingUi.simDt = btn.getAttribute('data-sdt');
        dtInp.value = pricingUi.simDt;
        container.querySelectorAll('[data-sdt]').forEach(b => b.classList.toggle('is-on', b === btn));
        renderSim();
      });
    });
    renderSim();

    container.querySelector('#m2cPrBrFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'جميع الفروع' }, ...branches.map(b => ({ value: b.id, label: b.name }))],
      value: pricingUi.branch, onChange: (v) => { pricingUi.branch = v; renderRows(); }
    }));
    container.querySelector('#m2cPrStFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'كل الفترات' }, { value: 'ACTIVE', label: 'سارية الآن' }, { value: 'UPCOMING', label: 'قادمة' }, { value: 'ENDED', label: 'منتهية' }],
      value: pricingUi.status, onChange: (v) => { pricingUi.status = v; renderRows(); }
    }));
    const sInp = container.querySelector('#m2cPrSearch');
    sInp.addEventListener('input', () => { pricingUi.q = sInp.value; renderRows(); });

    function renderRows() {
      const qN = REG.normalizeArabic(pricingUi.q);
      const list = flatRules.filter(r => {
        if (pricingUi.branch !== 'ALL' && r.item.unit_id !== pricingUi.branch) return false;
        if (pricingUi.status !== 'ALL' && r.status !== pricingUi.status) return false;
        if (!qN) return true;
        return REG.normalizeArabic(`${r.rule.label || r.rule.name || ''} ${r.item.name} ${r.item.item_code}`).includes(qN);
      });

      const tbody = container.querySelector('#m2cPrTbody');
      tbody.innerHTML = list.length ? list.map((r, i) => {
        const br = branches.find(b => b.id === r.item.unit_id);
        const base = Number(r.item.base_price || 0);
        const eff = Number(r.rule.unit_price || 0);
        const diff = eff - base;
        const pct = base > 0 ? ((diff / base) * 100) : 0;
        const deltaBadge = diff > 0
          ? `<span class="pill m2c-badge-warn" style="font-size:10px;">+${pct.toFixed(0)}%</span>`
          : (diff < 0 ? `<span class="pill m2c-badge-ok" style="font-size:10px;">${pct.toFixed(0)}%</span>` : '<span class="pill pill-neutral" style="font-size:10px;">ثابت</span>');
        const rangeTxt = `${r.from.slice(0, 10)} → ${r.to.slice(0, 10)}`;
        return `
          <tr>
            <td>
              <div class="m2c-cell-text">
                <span class="m2c-cell-name">${esc(r.rule.label || r.rule.name || 'قاعدة موسمية')}</span>
                <span class="m2c-cell-sub">${r.status === 'ACTIVE' ? 'سارية الآن' : (r.status === 'UPCOMING' ? 'مجدولة قادمة' : 'منتهية')}</span>
              </div>
            </td>
            <td>
              <div class="m2c-cell-main">
                <span class="m2c-code-chip">${esc(r.item.item_code)}</span>
                <div class="m2c-cell-text">
                  <span class="m2c-cell-name">${esc(r.item.name)}</span>
                  <span class="m2c-cell-sub">${esc(br ? br.name : r.item.unit_id)}</span>
                </div>
              </div>
            </td>
            <td class="m2c-hide-sm"><span class="m2c-mono" style="font-size:11px;font-weight:700;color:var(--ink-700);white-space:nowrap;display:inline-block;">${esc(rangeTxt)}</span></td>
            <td>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span style="font-weight:800;color:var(--emerald-900);font-variant-numeric:tabular-nums;">${formatMoney(eff, r.item.currency_code)}</span>
                ${deltaBadge}
              </div>
            </td>
            <td class="m2c-hide-xs"><span class="pill pill-gold" style="font-variant-numeric:tabular-nums;">أولوية ${r.rule.priority || 0}</span></td>
            <td style="text-align:center;">
              ${canPrice ? `<button type="button" class="m2c-kebab-btn" data-prk="${i}">${KEBAB_SVG}</button>` : '—'}
            </td>
          </tr>
        `;
      }).join('') : '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--ink-500);font-weight:700;">لا توجد قواعد تسعير مطابقة.</td></tr>';

      tbody.querySelectorAll('[data-prk]').forEach(btn => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const entry = list[parseInt(btn.getAttribute('data-prk'), 10)];
          if (!entry) return;
          openKebab(btn, [
            { icon: '▶', label: 'محاكاة في حاسبة التسعير', onClick: () => {
              pricingUi.simItemId = entry.item.id;
              pricingUi.simDt = entry.from.slice(0, 16) || pricingUi.simDt;
              dtInp.value = pricingUi.simDt;
              mountSimSel(); renderSim();
              API.toast('تم تحميل القاعدة في محاكي التسعير.');
            }},
            { icon: '✎', label: 'تعديل القاعدة الموسمية', cls: 'is-gold', onClick: () => openRuleModal(entry, () => renderPricingRules(container, ctx)) },
            { icon: '⊘', label: 'حذف القاعدة', cls: 'is-danger', onClick: () => deleteRule(entry, () => renderPricingRules(container, ctx)) }
          ]);
        });
      });
    }
    renderRows();
  }

  /* =========================================================================
   * 6. SCREEN 36: media-library (الوسائط والصور والأغلفة المعمارية)
   * ========================================================================= */
  const mediaUi = { q: '', theme: 'ALL', item: 'ALL' };

  async function setMediaAsCover(mediaId, onDone) {
    const db = API.db.getAll();
    const target = (db.catalog_media || []).find(m => m.id === mediaId);
    if (!target) return;
    const item=db.catalog_items.find(i=>i.id===target.item_id);
    if(!item)return;
    try {await API.db.command('catalog.mediaCover',{item_id:item.id,media_id:target.id},item.id,Number(item.row_version));}
    catch(err){API.toast(err.message);return;}
    API.toast('تم تعيين الغلاف النشط ومزامنته مع الكتالوج والبوابة.');
    if (onDone) onDone();
  }

  async function deleteMediaEntry(mediaId, onDone) {
    const db = API.db.getAll();
    const media=(db.catalog_media||[]).find(m=>m.id===mediaId);
    const item=db.catalog_items.find(i=>i.id===media?.item_id);
    if(!item)return;
    try {await API.db.command('catalog.mediaArchive',{item_id:item.id,media_id:mediaId},item.id,Number(item.row_version));}
    catch(err){API.toast(err.message);return;}
    API.toast('تم حذف الوسيط من المكتبة.');
    if (onDone) onDone();
  }

  function openMediaModal(onDone) {
    const items = API.db.get('catalog_items').filter(i => i.state !== 'ARCHIVED');
    const form = {
      item_id: items[0] ? items[0].id : '',
      source_type: 'THEME',
      theme_key: 'royal',
      asset_url: '',
      caption: '',
      alt: '',
      sort_order: '1',
      is_cover: true
    };

    openModal({
      title: 'إضافة وسيط أو غلاف جديد (media-library)',
      subtitle: 'يدعم السمات المعمارية الـ 8 المعتمدة في Build 46 أو رفع صورة محلية (≤ 8MB) أو رابط HTTPS.',
      submitLabel: 'حفظ في المكتبة',
      isCreateEmpty: () => !form.caption.trim() && !form.asset_url.trim(),
      renderBody: (bodyEl, { markDirty, showErr }) => {
        const grid = document.createElement('div');
        grid.className = 'm2c-fg-12';
        grid.innerHTML = `
          <div class="m2c-field m2c-c-8">
            <label class="m2c-label"><span>العنصر المرتبط<span class="m2c-req">*</span></span></label>
            <div id="m2c_m_item_m"></div>
          </div>
          <div class="m2c-field m2c-c-4">
            <label class="m2c-label"><span>مصدر الصورة</span></label>
            <div id="m2c_m_src_m"></div>
          </div>
          <div class="m2c-field m2c-c-12" id="m2c_m_theme_wrap">
            <label class="m2c-label"><span>اختر السمة المعمارية (8 سمات Build 46)</span></label>
            <div class="m2c-theme-strip" id="m2c_m_theme_pick"></div>
          </div>
          <div class="m2c-field m2c-c-12" id="m2c_m_file_wrap" style="display:none;">
            <label class="m2c-label"><span>رفع صورة محلية (JPEG / PNG / WebP · بحد أقصى 8MB)</span></label>
            <input type="file" accept="image/jpeg,image/png,image/webp" class="m2c-input" id="m2c_m_file" style="padding-top:6px;" />
          </div>
          <div class="m2c-field m2c-c-12" id="m2c_m_url_wrap" style="display:none;">
            <label class="m2c-label"><span>رابط صورة آمن (HTTPS فقط)</span></label>
            <input type="url" class="m2c-input m2c-mono" id="m2c_m_url" placeholder="https://example.com/hall-photo.webp" />
          </div>
          <div class="m2c-field m2c-c-8">
            <label class="m2c-label"><span>العنوان / التعليق<span class="m2c-req">*</span></span></label>
            <input type="text" class="m2c-input" id="m2c_m_cap" maxlength="160" placeholder="مثال: لقطة بانورامية للمنصة الملكية" />
          </div>
          <div class="m2c-field m2c-c-4">
            <label class="m2c-label"><span>ترتيب العرض</span></label>
            <input type="number" class="m2c-input m2c-mono" id="m2c_m_sort" min="1" max="99" value="1" />
          </div>
          <div class="m2c-field m2c-c-12">
            <div class="m2c-ctrl-card">
              <div>
                <div style="font-size:12.5px;font-weight:800;color:var(--emerald-900);">تعيين كغلاف نشط للعنصر (is_cover)</div>
                <div class="m2c-hint">سيظهر مباشرة في بطاقة البوابة الرقمية والكتالوج.</div>
              </div>
              <button type="button" class="m2c-toggle is-on" id="m2c_m_cov_btn"></button>
            </div>
          </div>
        `;
        bodyEl.appendChild(grid);

        const renderThemes = () => {
          const box = grid.querySelector('#m2c_m_theme_pick');
          box.innerHTML = PHOTO_THEMES.map(t => `
            <button type="button" class="m2c-theme-tile ${form.theme_key === t.key ? 'is-on' : ''}" data-tk="${t.key}">
              <span class="m2c-theme-art">${renderThemeSvg(t.key)}</span>
              <span class="m2c-theme-meta"><span>${t.label}</span></span>
            </button>
          `).join('');
          box.querySelectorAll('[data-tk]').forEach(btn => {
            btn.addEventListener('click', async () => {
              form.theme_key = btn.getAttribute('data-tk');
              markDirty(); renderThemes();
            });
          });
        };

        const renderSelects = () => {
          const m1 = grid.querySelector('#m2c_m_item_m'); m1.innerHTML = '';
          m1.appendChild(createSelect({
            options: items.map(i => ({ value: i.id, label: i.name, sub: i.item_code })),
            value: form.item_id, onChange: (v) => { form.item_id = v; markDirty(); renderSelects(); }
          }));
          const m2 = grid.querySelector('#m2c_m_src_m'); m2.innerHTML = '';
          m2.appendChild(createSelect({
            options: [
              { value: 'THEME', label: 'سمة معمارية SVG' },
              { value: 'DATA_URI', label: 'رفع صورة محلية' },
              
            ],
            value: form.source_type,
            onChange: (v) => {
              form.source_type = v;
              grid.querySelector('#m2c_m_theme_wrap').style.display = v === 'THEME' ? 'flex' : 'none';
              grid.querySelector('#m2c_m_file_wrap').style.display = v === 'DATA_URI' ? 'flex' : 'none';
              grid.querySelector('#m2c_m_url_wrap').style.display = v === 'HTTPS' ? 'flex' : 'none';
              markDirty(); renderSelects();
            }
          }));
        };
        renderSelects();
        renderThemes();

        grid.querySelector('#m2c_m_cap').addEventListener('input', (e) => { form.caption = e.target.value; markDirty(); });
        grid.querySelector('#m2c_m_sort').addEventListener('input', (e) => { form.sort_order = e.target.value; markDirty(); });
        grid.querySelector('#m2c_m_url').addEventListener('input', (e) => { form.asset_url = e.target.value; markDirty(); });
        grid.querySelector('#m2c_m_cov_btn').addEventListener('click', (e) => {
          form.is_cover = !form.is_cover;
          e.currentTarget.classList.toggle('is-on', form.is_cover);
          markDirty();
        });
        grid.querySelector('#m2c_m_file').addEventListener('change', (e) => {
          const f = e.target.files && e.target.files[0];
          if (!f) return;
          if (f.size > 8000000) { showErr('اختر ملفًا حجمه ٨ ميغابايت أو أقل.'); e.target.value = ''; return; }
          if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { showErr('يدعم النظام صور JPEG وPNG وWebP فقط.'); e.target.value = ''; return; }
          const reader = new FileReader();
          reader.onload = () => { form.asset_url = String(reader.result || ''); markDirty(); };
          reader.readAsDataURL(f);
        });
      },
      onSubmit: async ({ close }) => {
        const db = API.db.getAll();
        const item = db.catalog_items.find(i => i.id === form.item_id);
        if (!item) throw new Error('اختر عنصراً مرتبطاً من الكتالوج.');
        const cap = String(form.caption || '').trim();
        if (!cap) throw new Error('أدخل عنواناً أو تعليقاً للصورة.');
        if (form.source_type === 'HTTPS' && !/^https:\/\/.+/i.test(String(form.asset_url || '').trim())) {
          throw new Error('أدخل رابط HTTPS صالحاً للصورة.');
        }
        if (form.source_type === 'DATA_URI' && !String(form.asset_url || '').startsWith('data:image/')) {
          throw new Error('اختر صورة للقاعة.');
        }

        if(form.source_type==='THEME'){
          await API.db.command('catalog.mediaTheme',{item_id:item.id,theme_key:form.theme_key,caption:cap,
            sort_order:Math.max(1,parseInt(form.sort_order||'1',10)||1),is_cover:Boolean(form.is_cover)},item.id,Number(item.row_version));
        }else if(form.source_type==='DATA_URI'){
          const content=form.asset_url.split(',')[1];
          const result=await API.db.command('attachment.upload',{target_type:'item',target_id:item.id,file_purpose:'HALL_MEDIA',name:cap,content});
          if(form.is_cover){
            const current=API.db.get('catalog_items').find(i=>i.id===item.id);
            await API.db.command('catalog.mediaCover',{item_id:item.id,media_id:result.id},item.id,Number(current.row_version));
          }
        }else throw new Error('ارفع الصورة من الجهاز لضمان التخزين والمزامنة الآمنة.');
        close();
        API.toast('تمت إضافة الوسيط وتحديث المكتبة.');
        if (onDone) onDone();
      }
    });
  }

  function renderMediaLibrary(container, ctx) {
    hydrateMod2CData();
    const media = API.db.get('catalog_media');
    const items = API.db.get('catalog_items');
    const canEdit = API.can('catalog.edit');

    if (ctx && ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = '';
      if (canEdit) {
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'btn btn-primary'; btn.textContent = '+ إضافة وسائط / غلاف';
        btn.addEventListener('click', () => openMediaModal(() => renderMediaLibrary(container, ctx)));
        ctx.actionsSlot.appendChild(btn);
      }
    }

    const coverCount = media.filter(m => m.is_cover).length;
    const coveredItems = new Set(media.map(m => m.item_id)).size;
    const usedThemes = new Set(media.map(m => m.theme_key).filter(Boolean)).size;

    container.innerHTML = `
      <div class="m2c-wrap">
        <div class="m2c-kpi-grid">
          <div class="m2c-kpi">
            <span class="m2c-kpi-label">إجمالي الوسائط المحفوظة</span>
            <span class="m2c-kpi-val">${media.length}</span>
            <span class="m2c-kpi-meta">جميعها مفحوصة (CLEAN)</span>
          </div>
          <div class="m2c-kpi is-gold">
            <span class="m2c-kpi-label">الأغلفة النشطة</span>
            <span class="m2c-kpi-val">${coverCount}</span>
            <span class="m2c-kpi-meta">مرتبطة مباشرة بـ price_rules.photo</span>
          </div>
          <div class="m2c-kpi is-ok">
            <span class="m2c-kpi-label">تغطية عناصر الكتالوج</span>
            <span class="m2c-kpi-val">${coveredItems} / ${items.length}</span>
            <span class="m2c-kpi-meta">عناصر تمتلك صوراً مخصصة</span>
          </div>
          <div class="m2c-kpi is-info">
            <span class="m2c-kpi-label">السمات المعمارية المستخدمة</span>
            <span class="m2c-kpi-val">${usedThemes} / 8</span>
            <span class="m2c-kpi-meta">قائمة سمات Build 46 المعتمدة</span>
          </div>
        </div>

        <div class="m2c-panel">
          <div class="m2c-panel-head">
            <span class="m2c-panel-title">سمات Build 46 المعمارية الثماني (انقر للتصفية السريعة)</span>
            ${mediaUi.theme !== 'ALL' ? '<button type="button" class="btn btn-outline" id="m2cResetTheme" style="height:28px;font-size:11px;">إظهار الكل</button>' : ''}
          </div>
          <div class="m2c-panel-body">
            <div class="m2c-theme-strip" id="m2cThemeStrip"></div>
          </div>
        </div>

        <div class="m2c-toolbar">
          <div class="m2c-toolbar-right">
            <div class="m2c-search-box">
              <span class="m2c-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m2cMedSearch" value="${esc(mediaUi.q)}" placeholder="بحث بعنوان الصورة أو اسم القاعة أو الرمز..." />
            </div>
            <div id="m2cMedItemFilter" style="width:210px;"></div>
          </div>
        </div>

        <div class="m2c-media-grid" id="m2cMediaGrid"></div>
      </div>
    `;

    const rstBtn = container.querySelector('#m2cResetTheme');
    if (rstBtn) rstBtn.addEventListener('click', async () => { mediaUi.theme = 'ALL'; renderMediaLibrary(container, ctx); });

    const strip = container.querySelector('#m2cThemeStrip');
    strip.innerHTML = PHOTO_THEMES.map(t => {
      const cnt = media.filter(m => m.theme_key === t.key).length;
      return `
        <button type="button" class="m2c-theme-tile ${mediaUi.theme === t.key ? 'is-on' : ''}" data-ftk="${t.key}">
          <span class="m2c-theme-art">${renderThemeSvg(t.key)}</span>
          <span class="m2c-theme-meta"><span>${t.label}</span><span style="color:var(--ink-500);">${cnt}</span></span>
        </button>
      `;
    }).join('');
    strip.querySelectorAll('[data-ftk]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const k = btn.getAttribute('data-ftk');
        mediaUi.theme = (mediaUi.theme === k) ? 'ALL' : k;
        renderMediaLibrary(container, ctx);
      });
    });

    container.querySelector('#m2cMedItemFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'جميع عناصر الكتالوج' }, ...items.map(i => ({ value: i.id, label: i.name, sub: i.item_code }))],
      value: mediaUi.item,
      onChange: (v) => { mediaUi.item = v; renderCards(); }
    }));
    const sInp = container.querySelector('#m2cMedSearch');
    sInp.addEventListener('input', () => { mediaUi.q = sInp.value; renderCards(); });

    function renderCards() {
      const qN = REG.normalizeArabic(mediaUi.q);
      const list = media.filter(m => {
        if (mediaUi.theme !== 'ALL' && m.theme_key !== mediaUi.theme) return false;
        if (mediaUi.item !== 'ALL' && m.item_id !== mediaUi.item) return false;
        if (!qN) return true;
        const it = items.find(x => x.id === m.item_id);
        return REG.normalizeArabic(`${m.caption} ${m.theme_key} ${it?.name || ''} ${it?.item_code || ''}`).includes(qN);
      });
      const gridEl = container.querySelector('#m2cMediaGrid');
      gridEl.innerHTML = list.length ? list.map(m => {
        const it = items.find(x => x.id === m.item_id);
        const tObj = PHOTO_THEMES.find(t => t.key === m.theme_key);
        const hero = (m.source_type !== 'THEME' && m.asset_url)
          ? `<img src="${esc(m.asset_url)}" alt="${esc(m.alt || m.caption)}" />`
          : renderThemeSvg(m.theme_key);
        return `
          <div class="m2c-media-card">
            <div class="m2c-media-hero">
              ${hero}
              <div class="m2c-media-badges">
                <span class="pill ${m.is_cover ? 'pill-gold' : 'pill-neutral'}" style="backdrop-filter:blur(4px);">${m.is_cover ? '★ الغلاف النشط' : 'مرفق #' + (m.sort_order || 1)}</span>
                <span class="pill m2c-badge-ok" style="font-size:10px;">${m.source_type === 'THEME' ? (tObj ? tObj.label : m.theme_key) : m.source_type}</span>
              </div>
            </div>
            <div class="m2c-media-body">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                <span class="m2c-code-chip">${esc(it ? it.item_code : m.item_id)}</span>
                <span class="m2c-hint">${esc(it ? it.name : '')}</span>
              </div>
              <div style="font-size:12.5px;font-weight:800;color:var(--emerald-900);line-height:1.45;">${esc(m.caption)}</div>
            </div>
            <div class="m2c-media-foot">
              ${!m.is_cover && canEdit ? `<button type="button" class="btn btn-outline" data-mcov="${esc(m.id)}" style="height:28px;font-size:11px;">تعيين كغلاف</button>` : '<span class="m2c-hint">الغلاف المعتمد</span>'}
              ${canEdit ? `<button type="button" class="btn btn-outline" data-mdel="${esc(m.id)}" style="height:28px;font-size:11px;color:var(--danger-700);">حذف</button>` : ''}
            </div>
          </div>
        `;
      }).join('') : '<div class="m2c-panel" style="grid-column:1/-1;padding:28px;text-align:center;color:var(--ink-500);font-weight:700;">لا توجد وسائط مطابقة للتصفية الحالية.</div>';

      gridEl.querySelectorAll('[data-mcov]').forEach(btn => {
        btn.addEventListener('click', () => setMediaAsCover(btn.getAttribute('data-mcov'), () => renderMediaLibrary(container, ctx)));
      });
      gridEl.querySelectorAll('[data-mdel]').forEach(btn => {
        btn.addEventListener('click', () => deleteMediaEntry(btn.getAttribute('data-mdel'), () => renderMediaLibrary(container, ctx)));
      });
    }
    renderCards();
  }

  /* =========================================================================
   * 7. SCREEN 37: digital-portal (مصفوفة تدقيق النشر + معاينة البوابة المباشرة)
   * ========================================================================= */
  const portalUi = { tab: 'AUDIT', q: '', branch: 'ALL', kind: 'ALL', auditFilter: 'ALL' };

  function renderDigitalPortal(container, ctx) {
    hydrateMod2CData();
    const db = API.db.getAll();
    const items = API.db.get('catalog_items');
    const branches = getBranches();
    const org = getOrgRecord();
    const canPub = API.can('catalog.publish');

    if (ctx && ctx.actionsSlot) {
      ctx.actionsSlot.innerHTML = '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = portalUi.tab === 'AUDIT' ? 'معاينة بوابة العملاء' : 'العودة لمصفوفة التدقيق';
      btn.addEventListener('click', async () => {
        portalUi.tab = portalUi.tab === 'AUDIT' ? 'PREVIEW' : 'AUDIT';
        renderDigitalPortal(container, ctx);
      });
      ctx.actionsSlot.appendChild(btn);
    }

    const audited = items.map(it => ({ item: it, audit: computePublishAudit(it) }));
    const liveCount = audited.filter(x => x.audit.ok).length;
    const blockedCount = audited.length - liveCount;
    const flagOnCount = items.filter(i => Number(i.is_public) === 1).length;
    const avgReady = audited.length ? (audited.reduce((a, x) => a + (x.audit.passed / 6) * 100, 0) / audited.length) : 0;

    const customersOn = org && org.booking_policy && org.booking_policy.modules && typeof org.booking_policy.modules.customers === 'boolean'
      ? Boolean(org.booking_policy.modules.customers)
      : !(db.meta && db.meta.modulesEnabled && db.meta.modulesEnabled.customers === false);
    const orgPubOn = org && org.public_listing !== undefined ? Number(org.public_listing) === 1 : true;

    container.innerHTML = `
      <div class="m2c-wrap">
        <div class="m2c-kpi-grid">
          <div class="m2c-kpi is-ok">
            <span class="m2c-kpi-label">منشور ومستوفٍ 6/6 شروط</span>
            <span class="m2c-kpi-val">${liveCount} / ${items.length}</span>
            <span class="m2c-kpi-meta">ظاهر فعلياً في بوابة العملاء</span>
          </div>
          <div class="m2c-kpi is-warn">
            <span class="m2c-kpi-label">محجوب عن البوابة</span>
            <span class="m2c-kpi-val">${blockedCount}</span>
            <span class="m2c-kpi-meta">ينقصه شرط أو أكثر من شروط النشر</span>
          </div>
          <div class="m2c-kpi is-gold">
            <span class="m2c-kpi-label">تفعيل is_public للعناصر</span>
            <span class="m2c-kpi-val">${flagOnCount}</span>
            <span class="m2c-kpi-meta">يُغلق تلقائياً لأي عنصر غير نشط</span>
          </div>
          <div class="m2c-kpi is-info">
            <span class="m2c-kpi-label">متوسط جاهزية النشر</span>
            <span class="m2c-kpi-val">${avgReady.toFixed(0)}%</span>
            <span class="m2c-kpi-meta">مرتبط لحظياً بالحزمتين 2A و 2B</span>
          </div>
        </div>

        <div class="m2c-panel">
          <div class="m2c-panel-head">
            <span class="m2c-panel-title">بوابات النشر العليا (المنشأة والفروع — تؤثر فورياً على كافة عناصر الكتالوج)</span>
            <span class="pill ${customersOn && orgPubOn ? 'm2c-badge-ok' : 'm2c-badge-err'}">${customersOn && orgPubOn ? 'البوابة مفتوحة للعملاء' : 'البوابة مغلقة على مستوى المنشأة'}</span>
          </div>
          <div class="m2c-panel-body">
            <div class="m2c-ctrl-grid" id="m2cTopGates">
              <div class="m2c-ctrl-card">
                <div class="m2c-cell-text">
                  <span style="font-size:12px;font-weight:800;color:var(--emerald-900);">بوابة العملاء (modules.customers)</span>
                  <span class="m2c-hint">تفعيل وصول العملاء واستعراض الكتالوج</span>
                </div>
                <button type="button" class="m2c-toggle ${customersOn ? 'is-on' : ''}" id="m2cGateCustomers" ${!canPub ? 'disabled' : ''}></button>
              </div>
              <div class="m2c-ctrl-card">
                <div class="m2c-cell-text">
                  <span style="font-size:12px;font-weight:800;color:var(--emerald-900);">النشر العام للمنشأة (org.public_listing)</span>
                  <span class="m2c-hint">مفتاح الظهور الرئيسي للمؤسسة</span>
                </div>
                <button type="button" class="m2c-toggle ${orgPubOn ? 'is-on' : ''}" id="m2cGateOrgPub" ${!canPub ? 'disabled' : ''}></button>
              </div>
              ${branches.map(b => `
                <div class="m2c-ctrl-card">
                  <div class="m2c-cell-text">
                    <span style="font-size:12px;font-weight:800;color:var(--emerald-900);">${esc(b.name)}</span>
                    <span class="m2c-hint">${esc(b.code)} · ${b.state === 'ACTIVE' ? 'فرع نشط' : 'فرع غير نشط'}</span>
                  </div>
                  <button type="button" class="m2c-toggle ${b.public_listing === 1 ? 'is-on' : ''}" data-brgate="${esc(b.id)}" ${!canPub || b.state !== 'ACTIVE' ? 'disabled' : ''}></button>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="m2c-toolbar">
          <div class="m2c-toolbar-right">
            <div class="m2c-seg-bar">
              <button type="button" class="m2c-seg-btn ${portalUi.tab === 'AUDIT' ? 'is-active' : ''}" data-ptab="AUDIT">مصفوفة التدقيق (6 شروط)<span class="m2c-seg-count">${items.length}</span></button>
              <button type="button" class="m2c-seg-btn ${portalUi.tab === 'PREVIEW' ? 'is-active' : ''}" data-ptab="PREVIEW">معاينة بوابة العملاء<span class="m2c-seg-count">${liveCount}</span></button>
            </div>
            <div class="m2c-search-box">
              <span class="m2c-search-icon">${SEARCH_SVG}</span>
              <input type="text" id="m2cDpSearch" value="${esc(portalUi.q)}" placeholder="بحث باسم العنصر أو الرمز..." />
            </div>
          </div>
          <div class="m2c-toolbar-left">
            <div id="m2cDpBrFilter" style="width:155px;"></div>
            <div id="m2cDpKindFilter" style="width:150px;"></div>
          </div>
        </div>

        <div id="m2cPortalStage"></div>
      </div>
    `;

    // Wire top gates (keeping org.booking_policy.modules.customers & db.meta.modulesEnabled.customers in sync)
    container.querySelector('#m2cGateCustomers').addEventListener('click', async () => {
      if (!canPub) return;
      const d = API.db.getAll();
      const o = d.org_units.find(u => (u.unit_kind || (!u.parent_id ? 'ORG' : 'BRANCH')) === 'ORG');
      const next = !customersOn;
      if (o) {
        if (!o.booking_policy) o.booking_policy = {};
        if (!o.booking_policy.modules) o.booking_policy.modules = {};
        o.booking_policy.modules.customers = next;
        o.public_listing = next ? 1 : 0; // Build 46 coupling (Manage.php:63)
      }
      if (!d.meta) d.meta = {};
      if (!d.meta.modulesEnabled) d.meta.modulesEnabled = {};
      d.meta.modulesEnabled.customers = next;
      logAudit('portal.customers_gate', 'ORG', next ? 'تفعيل بوابة العملاء والنشر العام' : 'إيقاف بوابة العملاء والنشر العام');
      await API.db.command('org.update',{customers:next},o.id,Number(o.row_version));
      API.toast(next ? 'تم تفعيل بوابة العملاء والنشر العام.' : 'تم إيقاف بوابة العملاء (حُجبت العناصر مؤقتاً).');
      renderDigitalPortal(container, ctx);
    });

    container.querySelector('#m2cGateOrgPub').addEventListener('click', async () => {
      if (!canPub) return;
      const d = API.db.getAll();
      const o = d.org_units.find(u => (u.unit_kind || (!u.parent_id ? 'ORG' : 'BRANCH')) === 'ORG');
      if (o) o.public_listing = orgPubOn ? 0 : 1;
      logAudit('portal.org_listing', 'ORG', orgPubOn ? 'إيقاف النشر العام للمنشأة' : 'تفعيل النشر العام للمنشأة');
      await API.db.command('org.update',{public_listing:!orgPubOn},o.id,Number(o.row_version));
      API.toast(orgPubOn ? 'تم إيقاف النشر العام للمنشأة.' : 'تم تفعيل النشر العام للمنشأة.');
      renderDigitalPortal(container, ctx);
    });

    container.querySelectorAll('[data-brgate]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!canPub) return;
        const bid = btn.getAttribute('data-brgate');
        const d = API.db.getAll();
        const u = d.org_units.find(x => x.id === bid);
        if (!u) return;
        const nextVal = Number(u.public_listing) === 1 ? 0 : 1;
        u.public_listing = nextVal;
        logAudit('portal.branch_listing', u.unit_code || bid, `${nextVal ? 'تفعيل' : 'إيقاف'} النشر العام للفرع`);
        await API.db.command('branch.save',{public_listing:Boolean(nextVal)},u.id,Number(u.row_version));
        API.toast(nextVal ? 'تم تفعيل النشر العام للفرع.' : 'تم إيقاف النشر العام للفرع.');
        renderDigitalPortal(container, ctx);
      });
    });

    container.querySelectorAll('[data-ptab]').forEach(btn => {
      btn.addEventListener('click', async () => {
        portalUi.tab = btn.getAttribute('data-ptab');
        renderDigitalPortal(container, ctx);
      });
    });

    container.querySelector('#m2cDpBrFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'جميع الفروع' }, ...branches.map(b => ({ value: b.id, label: b.name }))],
      value: portalUi.branch, onChange: (v) => { portalUi.branch = v; renderStage(); }
    }));
    container.querySelector('#m2cDpKindFilter').appendChild(createSelect({
      options: [{ value: 'ALL', label: 'كل الأنواع' }, ...Object.keys(KIND_LABELS).map(k => ({ value: k, label: KIND_LABELS[k] }))],
      value: portalUi.kind, onChange: (v) => { portalUi.kind = v; renderStage(); }
    }));
    const sInp = container.querySelector('#m2cDpSearch');
    sInp.addEventListener('input', () => { portalUi.q = sInp.value; renderStage(); });

    function renderStage() {
      const qN = REG.normalizeArabic(portalUi.q);
      const filtered = audited.filter(({ item }) => {
        if (portalUi.branch !== 'ALL' && item.unit_id !== portalUi.branch) return false;
        if (portalUi.kind !== 'ALL' && itemDisplayKind(item) !== portalUi.kind) return false;
        if (!qN) return true;
        return REG.normalizeArabic(`${item.name} ${item.item_code} ${item.price_rules?.category || ''}`).includes(qN);
      });

      const stage = container.querySelector('#m2cPortalStage');

      if (portalUi.tab === 'AUDIT') {
        stage.innerHTML = `
          <div class="m2c-panel">
            <div class="m2c-table-wrap">
              <table class="m2c-table">
                <thead>
                  <tr>
                    <th>العنصر والرمز</th>
                    <th class="m2c-hide-sm">الفرع</th>
                    <th>تدقيق الشروط الستة</th>
                    <th>مفتاح is_public</th>
                    <th>النتيجة النهائية</th>
                  </tr>
                </thead>
                <tbody id="m2cAuditTbody"></tbody>
              </table>
            </div>
          </div>
        `;
        const tbody = stage.querySelector('#m2cAuditTbody');
        tbody.innerHTML = filtered.length ? filtered.map(({ item, audit }) => {
          const br = branches.find(b => b.id === item.unit_id);
          const dk = itemDisplayKind(item);
          const dots = audit.checks.map(c =>
            `<span class="m2c-dot ${c.ok ? 'is-ok' : 'is-fail'}" title="${esc(c.label)}: ${c.ok ? 'مستوفٍ' : 'غير مستوفٍ'}">${c.ok ? '✓' : '✕'}</span>`
          ).join('');
          return `
            <tr>
              <td>
                <div class="m2c-cell-main">
                  <span class="m2c-code-chip">${esc(item.item_code)}</span>
                  <div class="m2c-cell-text">
                    <span class="m2c-cell-name">${esc(item.name)}</span>
                    <span class="m2c-cell-sub">${esc(KIND_LABELS[dk] || dk)}</span>
                  </div>
                </div>
              </td>
              <td class="m2c-hide-sm"><span style="font-size:11.5px;font-weight:700;color:var(--ink-700);">${esc(br ? br.name : item.unit_id)}</span></td>
              <td><div class="m2c-dots">${dots}</div></td>
              <td>
                <button type="button" class="m2c-toggle ${Number(item.is_public) === 1 ? 'is-on' : ''}" data-itpub="${esc(item.id)}" ${!canPub || item.state !== 'ACTIVE' ? 'disabled' : ''} title="${item.state !== 'ACTIVE' ? 'يجب تنشيط العنصر أولاً (Build 46)' : 'تبديل الظهور العام'}"></button>
              </td>
              <td>
                ${audit.ok
                  ? '<span class="pill m2c-badge-ok">مستوفٍ 6/6 · ظاهر</span>'
                  : `<span class="pill m2c-badge-warn" title="${esc(audit.reasons.join(' · '))}">محجوب (${audit.passed}/6): ${esc(audit.reasons[0] || '')}</span>`
                }
              </td>
            </tr>
          `;
        }).join('') : '<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--ink-500);font-weight:700;">لا توجد عناصر مطابقة.</td></tr>';

        tbody.querySelectorAll('[data-itpub]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-itpub');
            const d = API.db.getAll();
            const target = d.catalog_items.find(x => x.id === id);
            if (!target || target.state !== 'ACTIVE') return;
            const nextVal = Number(target.is_public) === 1 ? 0 : 1;
            target.is_public = nextVal;
            if (nextVal === 1 && !target.published_at) target.published_at = nowIso();
            target.row_version = (target.row_version || 1) + 1;
            target.updated_at = nowIso();
            logAudit('catalog.publish', target.item_code, `${nextVal ? 'نشر' : 'إخفاء'} العنصر «${target.name}» في البوابة`);
            await API.db.command('catalog.save',{is_public:Boolean(nextVal)},target.id,Number(target.row_version)-1);
            API.toast(nextVal ? 'تم نشر العنصر في البوابة العامة.' : 'تم تحويل العنصر إلى داخلي.');
            renderDigitalPortal(container, ctx);
          });
        });
      } else {
        const liveItems = filtered.filter(x => x.audit.ok);
        stage.innerHTML = liveItems.length ? `
          <div class="m2c-portal-grid">
            ${liveItems.map(({ item }) => {
              const br = branches.find(b => b.id === item.unit_id);
              const dk = itemDisplayKind(item);
              const cov = resolveItemCoverMedia(item);
              const hero = cov.type === 'IMG' ? `<img src="${esc(cov.url)}" alt="${esc(item.name)}" />` : renderThemeSvg(cov.theme);
              const savAmt = Number(item.attributes?.savings_amount || 0);
              const savPct = Number(item.attributes?.savings_percent || 0);
              const rulesCnt = (item.price_rules?.rules || []).length;
              return `
                <div class="m2c-portal-card">
                  <div class="m2c-portal-hero">
                    ${hero}
                    <div class="m2c-media-badges">
                      <span class="pill pill-emerald" style="backdrop-filter:blur(4px);">${esc(KIND_LABELS[dk] || dk)}</span>
                      <span class="pill pill-gold">${esc(br ? br.name : '')}</span>
                    </div>
                  </div>
                  <div class="m2c-portal-body">
                    <div style="font-size:13.5px;font-weight:800;color:var(--emerald-900);line-height:1.4;">${esc(item.name)}</div>
                    <div style="font-size:11.5px;color:var(--ink-500);line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(item.description || 'متاح للحجز المباشر عبر بوابة مراسم.')}</div>
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:4px;">
                      ${item.capacity ? `<span class="pill pill-neutral">السعة: ${item.capacity} ضيف</span>` : ''}
                      ${savAmt > 0 ? `<span class="pill m2c-badge-ok">وفر ${savPct.toFixed(1)}%</span>` : ''}
                      ${rulesCnt > 0 ? `<span class="pill m2c-badge-info">${rulesCnt} تسعيرة موسمية</span>` : ''}
                    </div>
                  </div>
                  <div class="m2c-portal-foot">
                    <span style="font-size:14px;font-weight:800;color:var(--emerald-900);font-variant-numeric:tabular-nums;">${formatMoney(item.base_price, item.currency_code)}</span>
                    <span class="m2c-code-chip">${esc(item.item_code)}</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : '<div class="m2c-panel" style="padding:30px;text-align:center;color:var(--ink-500);font-weight:800;">لا توجد عناصر منشورة حالياً في البوابة — راجع بوابات النشر العليا أو مصفوفة التدقيق.</div>';
      }
    }
    renderStage();
  }

  /* =========================================================================
   * 8. REGISTER PACK 2C SCREENS WITH MRASIM CORE KERNEL v1.2.1
   * ========================================================================= */
  hydrateMod2CData();
  API.registerScreen('pricing-rules', renderPricingRules);
  API.registerScreen('media-library', renderMediaLibrary);
  API.registerScreen('digital-portal', renderDigitalPortal);
})(window);
