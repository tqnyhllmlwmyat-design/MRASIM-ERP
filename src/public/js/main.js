import {state, api, updateData, rerender, esc, icon, go, notify, setServerOnline} from './shared.js';
import {renderAdmin, afterAdmin, adminRoutes} from './admin.js';
import {renderPortal, afterPortal, portalRoutes} from './portals.js';
import {publicRoutes,clientRoutes,supplierRoutes} from './portal-common.js';
import {registerOffline, syncDrafts} from './offline.js';

const main=document.getElementById('app');
const contains=(routes,name)=>Array.isArray(routes)?routes.includes(name):Object.hasOwn(routes || {},name);
const installation=globalThis.MrasimNative ? JSON.parse(MrasimNative.installation()) : null;
if(installation){document.title=installation.name;const mark=main.querySelector('.brand-mark');if(mark){mark.textContent='';const image=document.createElement('img');image.src='./icons/organization.png';image.alt=installation.name;image.style.cssText='width:100%;height:100%;object-fit:contain';mark.append(image);}const h=main.querySelector('h1');if(h)h.textContent=installation.name;}
const editingBooking=()=>main.querySelector('form[data-erp-submit="booking-save"],form[data-p-form="booking-request"]') || document.querySelector('dialog[open]') || document.activeElement?.matches('input,textarea,select,[contenteditable=true]');
let previousRoute='';
let renderError=false;

function routeFromLocation() {
  const h=location.hash.startsWith('#/')?location.hash.slice(2):'';
  const split=h.indexOf('?');
  const path=split>=0?h.slice(0,split):h;
  const args=split>=0?h.slice(split+1):'';
  const [name='',id='']=path.split('/').map(value=>{
    try{return decodeURIComponent(value);}catch{return '';}
  });
  return {name:name || (state.session.staff?'overview':state.session.supplier?'supplier':state.session.user?'client':'login'),id,query:new URLSearchParams(name?args:'mode=staff')};
}
function shellMessage(title,text,button='إعادة المحاولة') {
  main.innerHTML='<div class="boot-screen"><div class="brand-mark" aria-hidden="true">م</div><h1>'+esc(title)+'</h1><p>'+esc(text)
    +'</p><button class="btn primary" type="button" id="recover-app">'+esc(button)+'</button></div>';
  main.querySelector('#recover-app').onclick=boot;
}
function render() {
  main.removeAttribute('aria-busy');
  if (!state.ready) {
    if (!navigator.onLine && location.hash.startsWith('#/offline-unlock') && contains(portalRoutes,'offline-unlock')) {
      state.route=routeFromLocation();
      main.innerHTML=renderPortal(state.route);
      afterPortal?.(state.route);
      return;
    }
    shellMessage('مراسيم',state.loadError || 'تعذر الاتصال بالخادم. تحقق من الاتصال وحاول مجددًا.');
    return;
  }
  const route=routeFromLocation();
  const modules=state.session.modules || {};
  const supplierPortal=supplierRoutes.includes(route.name) && !(route.name==='supplier' && route.id && state.session.staff);
  if ((!modules.customers && (publicRoutes.includes(route.name)||clientRoutes.includes(route.name)||route.name==='signup'||(route.name==='login'&&route.query.get('mode')==='customer'))) || (!modules.suppliers && (supplierPortal || (route.name==='login' && route.query.get('mode')==='supplier')))) {
    go(state.session.staff?'overview':'login','',{mode:'staff'});return;
  }
  if (state.session.mustChangePassword && route.name!=='security') {go('security','',route.query.get('next')==='modular'?{next:'modular'}:{});return;}
  if (route.name === 'modular' && state.session.staff) {
    location.replace('./modular.php');
    return;
  }
  const key=route.name+'/'+route.id;
  const staffRoute = contains(adminRoutes,route.name);
  const portalRoute = contains(portalRoutes,route.name);
  if (staffRoute && !portalRoute && !state.session.staff) {
    go('login','',{next:route.name});
    return;
  }
  state.route=route;
  try {
    const admin=staffRoute && state.session.staff && !(portalRoute && route.query.get('workspace')==='portal') && !(route.name==='supplier' && !route.id && state.session.supplier);
    const html=admin?renderAdmin(route):renderPortal(route);
    if (typeof html!=='string') throw new TypeError('Route renderer must return markup');
    main.innerHTML=html;
    if (previousRoute!==key) window.scrollTo({top:0,behavior:'instant'});
    if(installation){for(const mark of main.querySelectorAll('.p-brand-mark,.erp-brand-mark')){mark.textContent='';const img=document.createElement('img');img.src='./icons/organization.png';img.alt=installation.name;img.style.cssText='width:100%;height:100%;object-fit:contain';mark.append(img);}for(const el of main.querySelectorAll('.p-brand strong,.erp-brand strong'))el.textContent=installation.name;for(const el of main.querySelectorAll('.p-brand small'))el.textContent='MRASIM';}
    previousRoute=key;
    if (admin) afterAdmin?.(route);
    else afterPortal?.(route);
    renderError=false;
  } catch (error) {
    console.error(error);
    renderError=true;
    shellMessage('تعذر فتح هذه الشاشة','أعد تحميل البيانات. يمكنك أيضًا العودة إلى الصفحة الرئيسية.','إعادة التحميل');
  }
}
async function boot() {
  state.orgSlug=new URLSearchParams(location.search).get('org') || '';
  main.setAttribute('aria-busy','true');
  try {
    await updateData(true);
    // An already authenticated staff member may enter from the Windows shortcut.
    // During a new login, continueLogin owns the redirect; redirecting from
    // act()'s intermediate render races the hash transition in Chromium.
    const initial=routeFromLocation();
    if(initial.name==='login' && initial.query.get('next')==='modular' && state.session.staff && !state.session.mustChangePassword){
      location.replace('./modular.php');return;
    }
    render();
    if (globalThis.MrasimNative || navigator.onLine) void sendDrafts();
  } catch (error) {
    state.loadError=error.message; state.online=false;
    if(globalThis.MrasimNative && !state.ready){ const cached=MrasimNative.get('public'); if(cached)state.public=JSON.parse(cached); if(!state.public.org)state.public.org={display_name:installation.name};state.ready=true; }
    render();
  }
}
async function sendDrafts() {
  const user=state.session.user, org=state.session.org;
  if (!user || !org || state.session.mustChangePassword || state.syncRunning || (!globalThis.MrasimNative && !navigator.onLine)) return;
  state.syncRunning=true;
  try {
    const sent=await syncDrafts(user.id,org.id,command=>api('action',{body:command}));
    if (sent.synced>0) {
      await updateData(true);
      notify('جرى إرسال المسودات المعلّقة إلى الخادم.');
      if (!editingBooking()) rerender();
    }
  } catch (error) {
    console.info('Pending drafts retained',error.message);
  } finally {state.syncRunning=false;}
}
let checkingConnection=false,portalRenderPending=false;
async function retryConnection() {
  if ((!installation && !navigator.onLine) || checkingConnection) return;
  checkingConnection=true;
  try {
    if (!state.ready) {
      await boot();
      return;
    }
    if (!state.online || installation || !editingBooking()) {
      const previous=state.session;
      const previousData=JSON.stringify([state.data,state.public]);
      await updateData();
      const current=state.session;
      const accountChanged=previous.user?.id!==current.user?.id || previous.org?.id!==current.org?.id ||
        previous.mustChangePassword!==current.mustChangePassword || previous.staff!==current.staff ||
        previous.modules?.customers!==current.modules?.customers || previous.modules?.suppliers!==current.modules?.suppliers;
      portalRenderPending=portalRenderPending||previousData!==JSON.stringify([state.data,state.public]);
      if (accountChanged || (!editingBooking() && portalRenderPending)) {portalRenderPending=false;render();}
    }
    await sendDrafts();
  } catch (error) {
    state.loadError=error.message;
  } finally {
    checkingConnection=false;
  }
}

document.addEventListener('mrasim:render',render);
document.addEventListener('mrasim:connection',()=>{
  if (!state.ready) return;
  const {online}=state;
  for (const element of main.querySelectorAll('[data-server-online]')) element.hidden=!online;
  for (const element of main.querySelectorAll('[data-server-offline]')) element.hidden=online;
  const indicator=main.querySelector('[data-server-status]');
  if (indicator) {
    indicator.classList.toggle('offline',!online);
    indicator.querySelector('span').textContent=online?'متصل':'دون اتصال';
  }
  if (!renderError) notify(online?'عاد الاتصال بخادم مراسيم.':'تعذر الاتصال بالخادم. يمكنك حفظ مسودة الحجز على الجهاز.','info');
});
window.addEventListener('hashchange',render);
window.addEventListener('online',()=>{void retryConnection();});
window.addEventListener('offline',()=>setServerOnline(false));
if (!installation) registerOffline().catch(()=>{});
window.addEventListener('mrasim:resume',()=>{void retryConnection();});
void boot();
setInterval(()=>{void retryConnection();},60000);
