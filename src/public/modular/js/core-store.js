(function (global) {
  'use strict';

  const STATE_KEY = 'mrasim_erp_kernel_state_v12';
  const DB_KEY = 'mrasim_erp_unified_db_v12';
  const listeners = new Set();

  let state = {
    workspaceId: 'daily-bookings',
    pageId: 'dashboard',
    lastPageByWorkspace: {},
    roleId: 'OWNER',
    branchId: 'BR-SAN',
    collapsed: false,
    dirFilterWs: 'ALL',
    serverMode: 'standalone',
    capabilities: {
      webAdmin: true,
      localJsonStore: true,
      branchConfigExport: true,
      healthProbe: true,
      backupExportRestore: true,
      syncQueueEngine: true,
      auditBeforeAfter: true,
      apkBuilder: false,
      windowsServiceManager: false
    }
  };

  let unifiedDb = {
    meta: {
      system: 'MRASIM ERP',
      kernelVersion: '1.2.4',
      schemaContract: 'Build46-Unified-v1',
      orgName: 'مؤسسة مراسيم للقاعات والمناسبات',
      currencyDefault: 'YER',
      supportedCurrencies: ['YER', 'USD', 'SAR'],
      modulesEnabled: { suppliers: true, customers: true, digitalPortal: false }
    },
    org_units: [
      { id: 'BR-SAN', code: 'ORG-01', parent_id: null, name: 'الفرع الرئيسي · صنعاء', status: 'ACTIVE' },
      { id: 'BR-ADN', code: 'ORG-02', parent_id: 'BR-SAN', name: 'فرع عدن الساحلي', status: 'ACTIVE' },
      { id: 'BR-TAZ', code: 'ORG-03', parent_id: 'BR-SAN', name: 'فرع تعز المركزي', status: 'ACTIVE' }
    ],
    users: [], auth_records: [], roles: [], role_permissions: [], role_grants: [],
    suppliers: [], beneficiaries: [], catalog_items: [], customers: [], bookings: [], calendar_blocks: [],
    complaints: [], documents: [], document_lines: [], internal_tasks: [],
    work_orders: [], work_order_lines: [], approvals: [], financial_accounts: [],
    financial_operations: [], ledger_entries: [],
    cash_closes: [],
    staff_advances: [],
    runtime_config: [],
    branch_export_packages: [],
    sync_queue: [],
    sync_conflicts: [],
    backup_snapshots: [],
    diagnostic_runs: [], attachments: [], notifications: [], audit_events: []
  };

  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state = Object.assign(state, parsed);
        if (!state.lastPageByWorkspace || typeof state.lastPageByWorkspace !== 'object') {
          state.lastPageByWorkspace = {};
        }
      }
    }
    const rawDb = localStorage.getItem(DB_KEY);
    if (rawDb) {
      const parsedDb = JSON.parse(rawDb);
      if (parsedDb && typeof parsedDb === 'object') {
        unifiedDb = Object.assign(unifiedDb, parsedDb);
        if (!Array.isArray(unifiedDb.beneficiaries)) unifiedDb.beneficiaries = [];
        if (!Array.isArray(unifiedDb.cash_closes)) unifiedDb.cash_closes = [];
        if (!Array.isArray(unifiedDb.staff_advances)) unifiedDb.staff_advances = [];
        ['runtime_config','branch_export_packages','sync_queue','sync_conflicts','backup_snapshots','diagnostic_runs'].forEach(t => {
          if (!Array.isArray(unifiedDb[t])) unifiedDb[t] = [];
        });
        if (unifiedDb.meta && !Array.isArray(unifiedDb.meta.supportedCurrencies)) unifiedDb.meta.supportedCurrencies = ['YER', 'USD', 'SAR'];
      }
    }
  } catch (e) { /* sandbox fallback */ }

  function persistState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({
        workspaceId: state.workspaceId,
        pageId: state.pageId,
        lastPageByWorkspace: state.lastPageByWorkspace,
        roleId: state.roleId,
        branchId: state.branchId,
        collapsed: state.collapsed
      }));
    } catch (e) { /* ignore */ }
  }

  function persistDb() {
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(unifiedDb));
    } catch (e) { /* ignore */ }
    if (state.serverMode === 'local-node-server') {
      window.MRASIM_SQL_ADAPTER.saveDb({
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(unifiedDb)
      }).catch(() => {});
    }
  }

  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-show'), 2600);
  }

  function getRoleObj() {
    const REG = global.MRASIM_REGISTRY;
    return REG.ROLES.find(r => r.id === state.roleId) || REG.ROLES[0];
  }

  function evaluateReadiness() {
    const hasOrg = Boolean(unifiedDb.meta && unifiedDb.meta.orgName);
    const hasBranch = Array.isArray(unifiedDb.org_units) && unifiedDb.org_units.length > 0;
    const hasHall = Array.isArray(unifiedDb.catalog_items) && unifiedDb.catalog_items.some(i => i.item_kind === 'HALL' || i.kind === 'HALL');
    const hasAccount = Array.isArray(unifiedDb.financial_accounts) && unifiedDb.financial_accounts.length > 0;
    const coreReady = hasOrg && hasBranch && hasHall;
    const steps = [
      { step: 1, title: 'بيانات المؤسسة وسياساتها', desc: 'الاسم والعملة الافتراضية وسياسة الحجز.', required: true, done: hasOrg, wsId: 'foundation', pageId: 'org-settings' },
      { step: 2, title: 'إعداد الفرع الأول', desc: 'تحديد الفرع التشغيلي الذي ترتبط به القاعات والموظفون.', required: true, done: hasBranch, wsId: 'foundation', pageId: 'branches' },
      { step: 3, title: 'إضافة القاعة الأولى وتجهيز إتاحتها', desc: 'شرط أساسي لبدء تسجيل الحجوزات في التقويم.', required: true, done: hasHall, wsId: 'catalog', pageId: 'halls' },
      { step: 4, title: 'إعداد التحصيل المالي (اختياري عند البدء)', desc: 'إنشاء صندوق أو حساب بنكي — مطلوب فقط قبل أول سند قبض.', required: false, done: hasAccount, wsId: 'finance', pageId: 'cash-accounts' },
      { step: 5, title: 'مراجعة الجاهزية وبدء العمل', desc: 'فتح تقويم الإتاحة واستقبال أول حجز فعلي.', required: false, done: coreReady, wsId: 'daily-bookings', pageId: 'calendar' }
    ];
    const completedCount = steps.filter(s => s.done).length;
    return { steps, completedCount, total: steps.length, coreReady };
  }

  global.MRASIM = {
    getState() { return Object.assign({}, state); },
    setState(patch) {
      state = Object.assign(state, patch);
      if (state.workspaceId && state.pageId) {
        state.lastPageByWorkspace[state.workspaceId] = state.pageId;
      }
      persistState();
      listeners.forEach(fn => { try { fn(state); } catch (e) {} });
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    can(perm) {
      return global.MRASIM_REGISTRY.hasPermission(getRoleObj(), perm);
    },
    hasCapability(cap) {
      return Boolean(state.capabilities && state.capabilities[cap]);
    },
    registerScreen(pageId, handlerFn) {
      global.MRASIM_REGISTRY.registerScreen(pageId, handlerFn);
    },
    toast,
    db: {
      getAll() { return unifiedDb; },
      replaceAll(nextDb) {
        unifiedDb = Object.assign(unifiedDb, nextDb);
        if (!Array.isArray(unifiedDb.beneficiaries)) unifiedDb.beneficiaries = [];
        if (!Array.isArray(unifiedDb.cash_closes)) unifiedDb.cash_closes = [];
        if (!Array.isArray(unifiedDb.staff_advances)) unifiedDb.staff_advances = [];
        ['runtime_config','branch_export_packages','sync_queue','sync_conflicts','backup_snapshots','diagnostic_runs'].forEach(t => {
          if (!Array.isArray(unifiedDb[t])) unifiedDb[t] = [];
        });
        if (unifiedDb.meta && !Array.isArray(unifiedDb.meta.supportedCurrencies)) unifiedDb.meta.supportedCurrencies = ['YER', 'USD', 'SAR'];
        persistDb();
        listeners.forEach(fn => { try { fn(state); } catch (e) {} });
      },
      get(table) { return Array.isArray(unifiedDb[table]) ? unifiedDb[table] : []; },
      set(table, rows) {
        unifiedDb[table] = rows;
        persistDb();
        listeners.forEach(fn => { try { fn(state); } catch (e) {} });
      },
      getReadiness: evaluateReadiness
    }
  };
})(window);
