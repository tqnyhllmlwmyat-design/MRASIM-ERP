/* MRASIM ERP Build 47 — Mobile Bottom Navigation + RTL Side Drawer Controller (CSP-safe) */
(function () {
  'use strict';

  const QUICK_TABS = [
    { key: 'home', label: 'الرئيسية', icon: '⌂', route: 'org-settings' },
    { key: 'bookings', label: 'الحجوزات', icon: '◷', route: 'bookings-list' },
    { key: 'ops', label: 'التشغيل', icon: '✦', route: 'events-schedule' },
    { key: 'finance', label: 'المالية', icon: '◈', route: 'invoices' },
    { key: 'menu', label: 'القائمة', icon: '☰', route: '__drawer__' },
  ];

  const DRAWER_SHORTCUTS = [
    { label: 'الهيكل التنظيمي والفروع (#1–#7)', route: 'org-settings' },
    { label: 'الكتالوج والقاعات والباقات (#8–#13)', route: 'catalog-overview' },
    { label: 'الحجوزات والتقويم والعملاء (#14–#22)', route: 'bookings-list' },
    { label: 'التشغيل والموردون والشكاوى (#23–#31)', route: 'events-schedule' },
    { label: 'المالية والخزينة ودفتر الأستاذ (#32–#43)', route: 'invoices' },
    { label: 'المزامنة والصيانة والنسخ الاحتياطي (#44–#49)', route: 'runtime-mode' },
  ];

  function navigateTo(routeId) {
    if (window.MRASIM_SHELL && typeof window.MRASIM_SHELL.navigate === 'function') {
      window.MRASIM_SHELL.navigate(routeId);
      return;
    }
    window.location.hash = '#/' + encodeURIComponent(routeId);
  }

  function mountMobileNav() {
    if (document.getElementById('mrasimMobBottomNav')) return;

    const backdrop = document.createElement('div');
    backdrop.id = 'mrasimMobBackdrop';
    backdrop.className = 'mrasim-mob-drawer-backdrop';

    const drawer = document.createElement('aside');
    drawer.id = 'mrasimMobDrawer';
    drawer.className = 'mrasim-mob-drawer';
    drawer.setAttribute('aria-label', 'قائمة مراسيم الجانبية');

    const head = document.createElement('div');
    head.className = 'mrasim-mob-drawer-head';
    const title = document.createElement('div');
    title.className = 'mrasim-mob-drawer-title';
    title.textContent = 'مراسيم — Build 47 SQL';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mrasim-mob-drawer-close';
    closeBtn.setAttribute('aria-label', 'إغلاق القائمة');
    closeBtn.textContent = '×';
    head.append(title, closeBtn);

    const body = document.createElement('div');
    body.className = 'mrasim-mob-drawer-body';
    DRAWER_SHORTCUTS.forEach(function (item) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mrasim-mob-drawer-btn';
      btn.textContent = item.label;
      btn.addEventListener('click', function () {
        closeDrawer();
        navigateTo(item.route);
      });
      body.appendChild(btn);
    });

    const footer = document.createElement('div');
    footer.className = 'mrasim-mob-drawer-footer';
    const portalLink = document.createElement('a');
    portalLink.className = 'mrasim-mob-drawer-link';
    portalLink.href = './index.php#/overview?classic=1';
    portalLink.textContent = 'الواجهة الكلاسيكية';
    const setupLink = document.createElement('a');
    setupLink.className = 'mrasim-mob-drawer-link';
    setupLink.href = './setup/index.html';
    setupLink.textContent = 'معالج التهيئة';
    footer.append(portalLink, setupLink);

    drawer.append(head, body, footer);

    const nav = document.createElement('nav');
    nav.id = 'mrasimMobBottomNav';
    nav.className = 'mrasim-mob-bottom-nav';
    nav.setAttribute('aria-label', 'شريط التنقل السفلي');

    function openDrawer() {
      drawer.classList.add('open');
      backdrop.classList.add('open');
    }
    function closeDrawer() {
      drawer.classList.remove('open');
      backdrop.classList.remove('open');
    }

    closeBtn.addEventListener('click', closeDrawer);
    backdrop.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeDrawer();
    });

    QUICK_TABS.forEach(function (tab, idx) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mrasim-mob-tab' + (idx === 0 ? ' active' : '');
      btn.dataset.tabKey = tab.key;
      const ic = document.createElement('span');
      ic.className = 'mrasim-mob-tab-ic';
      ic.textContent = tab.icon;
      const lbl = document.createElement('span');
      lbl.textContent = tab.label;
      btn.append(ic, lbl);
      btn.addEventListener('click', function () {
        if (tab.route === '__drawer__') {
          openDrawer();
          return;
        }
        nav.querySelectorAll('.mrasim-mob-tab').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        navigateTo(tab.route);
      });
      nav.appendChild(btn);
    });

    document.body.append(backdrop, drawer, nav);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountMobileNav);
  } else {
    mountMobileNav();
  }
})();
