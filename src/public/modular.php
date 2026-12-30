<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=UTF-8');
header('X-Mrasim-Build: 48.0.0-modular-sql');
header('Cache-Control: private, no-store');
header('X-Frame-Options: DENY');
header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
function modularAssetRevision(string $path): string {
    $digest=hash_file('sha256',__DIR__.'/'.$path);
    return htmlspecialchars(substr($digest?:'missing',0,16),ENT_QUOTES,'UTF-8');
}
?><!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>مراسيم ERP — الإصدار 48 (SQL الموديولار)</title>
<link rel="preload" href="./assets/cairo-ar.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="./modular/css/core-tokens.css?v=<?= modularAssetRevision('modular/css/core-tokens.css') ?>" />
  <link rel="stylesheet" href="./modular/css/core-shell.css?v=<?= modularAssetRevision('modular/css/core-shell.css') ?>" />
  <link rel="stylesheet" href="./modular/css/core-components.css?v=<?= modularAssetRevision('modular/css/core-components.css') ?>" />
  <link rel="stylesheet" href="./modular/css/mrasim-mobile-nav.css?v=<?= modularAssetRevision('modular/css/mrasim-mobile-nav.css') ?>" />
  <link rel="stylesheet" href="./modular/css/core-compact-filters.css?v=<?= modularAssetRevision('modular/css/core-compact-filters.css') ?>" />
</head>
<body>

  <div class="app-shell" id="appShell">
    <div class="drawer-backdrop" id="drawerBackdrop"></div>

    <aside class="sidebar" id="sidebar" aria-label="القائمة الجانبية">
      <div class="sidebar-brand">
        <div class="brand-mark" aria-hidden="true">م</div>
        <div class="brand-text">
          <span class="brand-name">مراسيم</span>
          <span class="brand-sub">نظام إدارة القاعات والمناسبات</span>
        </div>
      </div>

      <div class="workspace-block" id="workspaceBlock">
        <button type="button" class="ws-dropdown-trigger" id="wsTrigger" aria-expanded="false" aria-haspopup="listbox">
          <span class="ws-trigger-icon" id="wsTriggerIcon"></span>
          <span class="ws-trigger-meta">
            <span class="ws-trigger-eyebrow">البوابة / مساحة العمل</span>
            <span class="ws-trigger-title" id="wsTriggerTitle">الحجوزات والاستقبال</span>
          </span>
          <span class="ws-trigger-chevron" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </span>
        </button>

        <div class="ws-quick-bar" id="wsQuickBar" role="tablist" aria-label="تبديل سريع لمساحة العمل"></div>
        <div class="ws-popover" id="wsPopover" role="listbox" aria-label="اختر مساحة العمل"></div>
      </div>

      <nav class="sidebar-nav" id="sidebarNav" aria-label="أقسام وصفحات مساحة العمل"></nav>

      <div class="sidebar-footer">
        <button type="button" class="native-management-launch" id="payment48Launch" hidden>حسابات الدفع</button>
        <button type="button" class="native-management-launch" id="recovery48Launch" hidden>استعادة الحسابات</button>
        <button type="button" class="native-management-launch" id="nativeManagementLaunch" hidden>مركز التشغيل والصيانة — Windows</button>
        <div class="env-card" title="مراسيم Build 48 · SQL">
          <span class="status-dot" aria-hidden="true"></span>
          <div class="env-meta">
            <span class="env-title">مراسيم Build 48 · SQL</span>
            <span class="env-sub" id="envSubLabel">SQLite + MySQL · مزامنة حية</span>
          </div>
        </div>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <div class="topbar-right">
          <button type="button" class="mobile-menu-btn" id="mobileMenuBtn" aria-label="فتح القائمة">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
          </button>

          <button type="button" class="collapse-btn" id="collapseBtn" title="طي / توسيع القائمة الجانبية" aria-label="طي أو توسيع القائمة">
            <svg id="collapseIcon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
          </button>

          <nav class="breadcrumb" id="breadcrumb" aria-label="مسار التنقل"></nav>
        </div>

        <div class="topbar-left">
          <button type="button" class="top-cta-btn" id="quickNewBookingBtn" title="بدء حجز جديد مباشرة">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
            <span class="top-hide-md">حجز جديد</span>
          </button>

          <button type="button" class="top-readiness-btn" id="topReadinessBtn" title="مركز جاهزية المؤسسة (5 مراحل)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>
            <span class="top-hide-md" id="readinessLabel">الجاهزية 2/5</span>
          </button>

          <span class="top-divider top-hide-md"></span>

          <button type="button" class="top-icon-btn" id="topApprovalsBtn" title="مركز الموافقات والاعتمادات">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>
          </button>

          <button type="button" class="top-icon-btn" id="topReportsBtn" title="مركز التقارير العام">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
          </button>

          <div class="top-pill-wrap">
            <button type="button" class="top-pill-btn" id="branchBtn" aria-expanded="false">
              <span class="top-pill-dot" aria-hidden="true"></span>
              <span class="top-pill-label-sm" id="branchLabel">الفرع الرئيسي · صنعاء</span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
            </button>
            <div class="top-menu" id="branchMenu"></div>
          </div>

          <div class="top-pill-wrap">
            <button type="button" class="top-pill-btn" id="roleBtn" aria-expanded="false">
              <span class="top-pill-dot is-gold" aria-hidden="true"></span>
              <span id="roleLabel">المالك</span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
            </button>
            <div class="top-menu" id="roleMenu"></div>
          </div>

          <button type="button" class="top-pill-btn" id="quickJumpBtn" title="البحث والانتقال السريع (Ctrl+K)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <span class="kbd-hint">Ctrl+K</span>
          </button>

          <button type="button" class="top-icon-btn" id="allScreensBtn" title="دليل كل الشاشات" aria-label="دليل كل الشاشات">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
          </button>

          <div class="top-pill-wrap">
            <button type="button" class="top-icon-btn" id="notifBtn" title="الإشعارات الشخصية" aria-expanded="false">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
            </button>
            <div class="top-menu" id="notifMenu" style="min-width: 250px;">
              <div class="top-menu-header">الإشعارات الشخصية</div>
              <div style="padding: 14px 10px; font-size: 12px; color: var(--ink-500); text-align: center;">
                لا توجد تنبيهات نشطة — نواة الواجهات النهائية v1.2.4.
              </div>
            </div>
          </div>
        </div>
      </header>

      <main class="stage">
        <section class="screen-header" aria-label="ترويسة الشاشة">
          <div class="screen-identity">
            <div class="screen-badges" id="screenBadges"></div>
            <h1 class="screen-title" id="screenTitle">لوحة القيادة التنفيذية</h1>
            <p class="screen-subtitle" id="screenSubtitle"></p>
          </div>

          <div class="screen-actions" id="screenActions"></div>
        </section>

        <div class="screen-mount" id="screenMount" aria-label="مساحة تركيب الشاشة"></div>
      </main>
    </div>
  </div>

  <!-- Organization Readiness Center (5 Stages) -->
  <div class="modal-backdrop" id="readinessModal" role="dialog" aria-modal="true" aria-labelledby="readinessTitle">
    <div class="modal-card is-compact" style="max-width: 640px;">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <h2 class="modal-title" id="readinessTitle">مركز جاهزية المؤسسة</h2>
          <span class="modal-sub">مسار التأسيس السريع في 5 مراحل دون تعطيل العمل اليومي</span>
        </div>
        <button type="button" class="modal-close" id="closeReadinessBtn" aria-label="إغلاق">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="modal-body" id="readinessBody"></div>
    </div>
  </div>

  <!-- All Screens Directory Modal -->
  <div class="modal-backdrop" id="allScreensModal" role="dialog" aria-modal="true" aria-labelledby="allScreensTitle">
    <div class="modal-card">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <h2 class="modal-title" id="allScreensTitle">دليل كل شاشات نظام مراسيم</h2>
          <span class="modal-sub" id="allScreensSub">6 مساحات عمل · 49 شاشة مستقلة</span>
        </div>
        <button type="button" class="modal-close" id="closeAllScreensBtn" aria-label="إغلاق">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="modal-search-bar">
        <div class="search-input-wrap">
          <span class="search-input-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          </span>
          <input type="text" class="search-input" id="dirSearchInput" placeholder="ابحث باسم الشاشة أو المرادف (مثل: حجز جديد، قاعة، مهام، شكاوى، عربون)..." />
        </div>
        <div class="filter-chips" id="dirFilterChips"></div>
      </div>
      <div class="modal-body" id="dirModalBody"></div>
    </div>
  </div>

  <!-- Quick Jump Modal (Ctrl+K) -->
  <div class="modal-backdrop" id="quickJumpModal" role="dialog" aria-modal="true" aria-labelledby="quickJumpTitle">
    <div class="modal-card is-compact">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <h2 class="modal-title" id="quickJumpTitle">البحث والانتقال السريع</h2>
          <span class="modal-sub">يفهم أسماء الشاشات والأفعال والمرادفات (مثل: حجز جديد، إضافة خدمة، مهام، شكاوى)</span>
        </div>
        <button type="button" class="modal-close" id="closeQuickJumpBtn" aria-label="إغلاق">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="modal-search-bar">
        <div class="search-input-wrap">
          <span class="search-input-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          </span>
          <input type="text" class="search-input" id="quickJumpInput" placeholder="مثال: حجز جديد، قاعة، إضافة خدمة، المهام، الشكاوى..." />
        </div>
      </div>
      <div class="modal-body" id="quickJumpBody" style="max-height: 52vh;"></div>
    </div>
  </div>

  <div class="floating-tooltip" id="floatingTooltip"></div>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>

  <script src="./modular/js/build47-sql-adapter.js?v=<?= modularAssetRevision('modular/js/build47-sql-adapter.js') ?>"></script>
  <script src="./modular/js/admin-recovery-overlay.js?v=<?= modularAssetRevision('modular/js/admin-recovery-overlay.js') ?>" defer></script>
  <script src="./modular/js/admin-payments-overlay.js?v=<?= modularAssetRevision('modular/js/admin-payments-overlay.js') ?>" defer></script>
  <script src="./modular/js/core-icons.js?v=<?= modularAssetRevision('modular/js/core-icons.js') ?>"></script>
  <script src="./modular/js/core-registry.js?v=<?= modularAssetRevision('modular/js/core-registry.js') ?>"></script>
  <script src="./modular/js/core-store.js?v=<?= modularAssetRevision('modular/js/core-store.js') ?>"></script>
  <script src="./modular/js/modules-manifest.js?v=<?= modularAssetRevision('modular/js/modules-manifest.js') ?>"></script>
  <script src="./modular/js/modules/mod-01a-org-branches.js?v=<?= modularAssetRevision('modular/js/modules/mod-01a-org-branches.js') ?>"></script>
  <script src="./modular/js/modules/mod-01b-identity-rbac.js?v=<?= modularAssetRevision('modular/js/modules/mod-01b-identity-rbac.js') ?>"></script>
  <script src="./modular/js/modules/mod-02a-catalog-core.js?v=<?= modularAssetRevision('modular/js/modules/mod-02a-catalog-core.js') ?>"></script>
  <script src="./modular/js/modules/mod-02b-assets-packages.js?v=<?= modularAssetRevision('modular/js/modules/mod-02b-assets-packages.js') ?>"></script>
  <script src="./modular/js/modules/mod-02c-pricing-media-publish.js?v=<?= modularAssetRevision('modular/js/modules/mod-02c-pricing-media-publish.js') ?>"></script>
  <script src="./modular/js/modules/mod-03a-bookings-core.js?v=<?= modularAssetRevision('modular/js/modules/mod-03a-bookings-core.js') ?>"></script>
  <script src="./modular/js/modules/mod-03b-calendar-blocks.js?v=<?= modularAssetRevision('modular/js/modules/mod-03b-calendar-blocks.js') ?>"></script>
  <script src="./modular/js/modules/mod-03c-bookings-holds.js?v=<?= modularAssetRevision('modular/js/modules/mod-03c-bookings-holds.js') ?>"></script>
  <script src="./modular/js/modules/mod-03d-customers-complaints.js?v=<?= modularAssetRevision('modular/js/modules/mod-03d-customers-complaints.js') ?>"></script>
  <script src="./modular/js/modules/mod-03e-quotes-contracts.js?v=<?= modularAssetRevision('modular/js/modules/mod-03e-quotes-contracts.js') ?>"></script>
  <script src="./modular/js/modules/mod-04a-ops-engine.js?v=<?= modularAssetRevision('modular/js/modules/mod-04a-ops-engine.js') ?>"></script>
  <script src="./modular/js/modules/mod-04b-events-schedule.js?v=<?= modularAssetRevision('modular/js/modules/mod-04b-events-schedule.js') ?>"></script>
  <script src="./modular/js/modules/mod-04c-internal-tasks.js?v=<?= modularAssetRevision('modular/js/modules/mod-04c-internal-tasks.js') ?>"></script>
  <script src="./modular/js/modules/mod-04d-work-orders.js?v=<?= modularAssetRevision('modular/js/modules/mod-04d-work-orders.js') ?>"></script>
  <script src="./modular/js/modules/mod-04e-readiness-handover.js?v=<?= modularAssetRevision('modular/js/modules/mod-04e-readiness-handover.js') ?>"></script>
  <script src="./modular/js/modules/mod-04f-event-closure.js?v=<?= modularAssetRevision('modular/js/modules/mod-04f-event-closure.js') ?>"></script>
  <script src="./modular/js/modules/mod-04g-suppliers.js?v=<?= modularAssetRevision('modular/js/modules/mod-04g-suppliers.js') ?>"></script>
  <script src="./modular/js/modules/mod-04h-beneficiaries.js?v=<?= modularAssetRevision('modular/js/modules/mod-04h-beneficiaries.js') ?>"></script>
  <script src="./modular/js/modules/mod-05a-finance-engine.js?v=<?= modularAssetRevision('modular/js/modules/mod-05a-finance-engine.js') ?>"></script>
  <script src="./modular/js/modules/mod-05b-invoices.js?v=<?= modularAssetRevision('modular/js/modules/mod-05b-invoices.js') ?>"></script>
  <script src="./modular/js/modules/mod-05c-receipts.js?v=<?= modularAssetRevision('modular/js/modules/mod-05c-receipts.js') ?>"></script>
  <script src="./modular/js/modules/mod-05d-deposits-refunds.js?v=<?= modularAssetRevision('modular/js/modules/mod-05d-deposits-refunds.js') ?>"></script>
  <script src="./modular/js/modules/mod-05e-expenses-advances.js?v=<?= modularAssetRevision('modular/js/modules/mod-05e-expenses-advances.js') ?>"></script>
  <script src="./modular/js/modules/mod-05f-supplier-payouts.js?v=<?= modularAssetRevision('modular/js/modules/mod-05f-supplier-payouts.js') ?>"></script>
  <script src="./modular/js/modules/mod-05g-cash-accounts.js?v=<?= modularAssetRevision('modular/js/modules/mod-05g-cash-accounts.js') ?>"></script>
  <script src="./modular/js/modules/mod-05h-cash-close.js?v=<?= modularAssetRevision('modular/js/modules/mod-05h-cash-close.js') ?>"></script>
  <script src="./modular/js/modules/mod-05i-general-ledger.js?v=<?= modularAssetRevision('modular/js/modules/mod-05i-general-ledger.js') ?>"></script>
  <script src="./modular/js/modules/mod-05j-reports.js?v=<?= modularAssetRevision('modular/js/modules/mod-05j-reports.js') ?>"></script>
  <script src="./modular/js/modules/mod-06a-maint-engine.js?v=<?= modularAssetRevision('modular/js/modules/mod-06a-maint-engine.js') ?>"></script>
  <script src="./modular/js/modules/mod-06b-runtime-mode.js?v=<?= modularAssetRevision('modular/js/modules/mod-06b-runtime-mode.js') ?>"></script>
  <script src="./modular/js/modules/mod-06c-app-builder-export.js?v=<?= modularAssetRevision('modular/js/modules/mod-06c-app-builder-export.js') ?>"></script>
  <script src="./modular/js/modules/mod-06d-sync-queue.js?v=<?= modularAssetRevision('modular/js/modules/mod-06d-sync-queue.js') ?>"></script>
  <script src="./modular/js/modules/mod-06e-backup-restore.js?v=<?= modularAssetRevision('modular/js/modules/mod-06e-backup-restore.js') ?>"></script>
  <script src="./modular/js/modules/mod-06f-audit-log.js?v=<?= modularAssetRevision('modular/js/modules/mod-06f-audit-log.js') ?>"></script>
  <script src="./modular/js/modules/mod-06g-system-health.js?v=<?= modularAssetRevision('modular/js/modules/mod-06g-system-health.js') ?>"></script>
  <script src="./modular/js/core-shell.js?v=<?= modularAssetRevision('modular/js/core-shell.js') ?>"></script>
  <script src="./modular/js/mrasim-mobile-nav.js?v=<?= modularAssetRevision('modular/js/mrasim-mobile-nav.js') ?>"></script>
  <script src="./modular/js/core-compact-filters.js?v=<?= modularAssetRevision('modular/js/core-compact-filters.js') ?>"></script>
  <script src="./modular/js/native-management.js?v=<?= modularAssetRevision('modular/js/native-management.js') ?>"></script>
</body>
</html>
