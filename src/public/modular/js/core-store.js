(function (global) {
  'use strict';

  const STATE_KEY = 'mrasim_erp_kernel_state_v12';
  const DB_KEY = 'mrasim_erp_unified_db_v12';
  const listeners = new Set();

  let state = {
    workspaceId:'daily-bookings', pageId:'dashboard', lastPageByWorkspace:{},
    roleId:'STAFF', branchId:null, collapsed:false, dirFilterWs:'ALL',
    serverMode:'sql', capabilities:{webAdmin:true}
  };
  const clone = value => JSON.parse(JSON.stringify(value));
  let unifiedDb = {};
  const unsupported = () => { throw new Error('هذه العملية لم يكتمل ربطها بقاعدة SQL؛ استخدم واجهة الإدارة الأصلية.'); };
  function notify() { listeners.forEach(fn => fn(state)); }
  let generation=0, activeWrites=0, pollBusy=false, alive=false, pendingRender=false;
  let committedOrg=null;
  async function load() {
    const seq=++generation;
    // Own the snapshot independently of the adapter/cache. A committed local
    // patch must never mutate an older read still retained by the adapter.
    const next=clone(await global.MRASIM_SQL_ADAPTER.fetchDb());
    if(seq!==generation)return false;
    // Never replace an acknowledged org mutation with an older read.
    if(committedOrg&&next.meta?.orgId===committedOrg.id){
      const row=next.org_units.find(u=>u.id===committedOrg.id);
      if(!row||Number(row.row_version)<Number(committedOrg.row_version)){
        state.refreshPending=true;pendingRender=true;
        throw new Error('لم تصل نسخة إعدادات المنشأة المعتمدة بعد.');
      }
      committedOrg=null;
    }
    const changed=JSON.stringify(next)!==JSON.stringify(unifiedDb);
    unifiedDb=next;
    const wasStale=Boolean(state.refreshPending);
    state.refreshPending=false;
    pendingRender=pendingRender||changed||wasStale;
    const m=unifiedDb.meta;
    const registry=global.MRASIM_REGISTRY;
    // Role/branch selector is derived exclusively from the authenticated session.
    registry.ROLES.splice(0,registry.ROLES.length,{id:'STAFF',label:'الحساب الحالي',desc:'',
      defaultWs:'daily-bookings',defaultPage:'dashboard',perms:m.permissions});
    const branches=unifiedDb.org_units.filter(u=>u.unit_kind==='BRANCH' && m.units.includes(u.id));
    registry.BRANCHES.splice(0,registry.BRANCHES.length,...branches.map(u=>({id:u.id,code:u.code,label:u.name})));
    if (!registry.BRANCHES.length) registry.BRANCHES.push({id:null,code:'—',label:'لا يوجد فرع متاح'});
    state.branchId=registry.BRANCHES.some(b=>b.id===state.branchId)?state.branchId:registry.BRANCHES[0].id;
    state.serverMode=m.driver;
    state.userId=m.actorUserId;
    if(!alive){alive=true;setInterval(refreshQuietly,15000);document.addEventListener('visibilitychange',refreshQuietly);}
    return changed;
  }
  function editing() {
    const selectors='[aria-modal="true"],dialog[open],[role="menu"].is-open,.cf-popover.is-open,.m1a-select.is-open,.m2a-select.is-open,[class*="modal-backdrop"],[class*="drawer-backdrop"],[class*="modal-bd"],[class*="drawer-bd"]';
    return Boolean(document.activeElement?.matches('input,textarea,[contenteditable=true]') ||
      [...document.querySelectorAll(selectors)].some(el=>el.getClientRects().length && getComputedStyle(el).visibility!=='hidden'));
  }
  async function refreshQuietly(){
    if(document.hidden||pollBusy||activeWrites||editing())return;
    pollBusy=true;
    try{
      const changed=await load();
      if(pendingRender&&!editing()&&!activeWrites){pendingRender=false;notify();}
    }catch(e){console.warn('MRASIM refresh failed',e.message);}
    finally{pollBusy=false;}
  }
  async function command(name,data,id,version) {
    activeWrites++;++generation;
    try{
      const result=await global.MRASIM_SQL_ADAPTER.command(name,data,id,version);
      if((name==='org.update'||name==='settings.setup')&&result.organization){
        const org=result.organization;
        const old=unifiedDb.org_units?.find(u=>u.id===org.id);
        if(old&&Number(org.row_version)>=Number(old.row_version)){
          committedOrg=org;
          unifiedDb.org_units=unifiedDb.org_units.map(u=>u.id===org.id?{...u,...org,name:org.display_name,code:org.unit_code}:u);
          unifiedDb.meta={...unifiedDb.meta,orgName:org.display_name,currencyDefault:org.default_currency};
          pendingRender=true;
        }
      }
      try { await load(); if(pendingRender){pendingRender=false;notify();} }
      catch(error){pendingRender=true;state.refreshPending=true;console.warn('MRASIM saved; refresh failed',error.message);toast('تم الحفظ؛ تعذر تحديث العرض. ستتم إعادة المحاولة.');}
      return result;
    }finally{activeWrites--;}
  }
  async function saveCatalog(row,existing) {
    const fields=['unit_id','item_kind','item_code','parent_id','name','state','is_public','capacity','description',
      'location_label','setup_minutes','cleanup_minutes','base_price','currency_code','price_unit','attributes','price_rules'];
    const data=Object.fromEntries(fields.filter(k=>row[k]!==undefined).map(k=>[k,row[k]]));
    data.category=row.price_rules?.category??row.category??'';
    data.offering=row.price_rules?.offering??row.offering??'';
    if(row.price_rules?.photo) data.photo=row.price_rules.photo;
    return command('catalog.save',data,existing?.id,existing?Number(existing.row_version):undefined);
  }
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg+(state.refreshPending?' — العرض لم يتحدث بعد؛ ستعاد القراءة.':'');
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

  global.addEventListener('unhandledrejection',event=>{ if(event.reason instanceof Error){toast(event.reason.message);} });
  global.MRASIM = {
    getState() { return Object.assign({}, state); },
    setState(patch) {
      state = Object.assign(state, patch);
      if (state.workspaceId && state.pageId) {
        state.lastPageByWorkspace[state.workspaceId] = state.pageId;
      }
      notify();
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
      load, command, saveCatalog,
      getAll() { return clone(unifiedDb); },
      get(table) { return clone(Array.isArray(unifiedDb[table])?unifiedDb[table]:[]); },
      replaceAll:unsupported, set:unsupported,
      getReadiness: evaluateReadiness
    }
  };
})(window);
