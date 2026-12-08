import {state, api, updateData, rerender, esc, icon, go, notify} from './shared.js';
import {renderAdmin, afterAdmin, adminRoutes} from './admin.js';
import {renderPortal, afterPortal, portalRoutes} from './portals.js';
import {registerOffline, syncDrafts} from './offline.js';

const main=document.getElementById('app');
const contains=(routes,name)=>Array.isArray(routes)?routes.includes(name):Object.hasOwn(routes || {},name);
const installation=globalThis.MrasimNative ? JSON.parse(MrasimNative.installation()) : null;
if(installation){document.title=installation.name;const mark=main.querySelector('.brand-mark');if(mark){mark.textContent='';const image=document.createElement('img');image.src='./icons/organization.png';image.alt=installation.name;image.style.cssText='width:100%;height:100%;object-fit:contain';mark.append(image);}const h=main.querySelector('h1');if(h)h.textContent=installation.name;}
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
  return {name:name || (state.session.staff?'overview':state.session.supplier?'supplier':'home'),id,query:new URLSearchParams(args)};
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
  if (!user || !org || state.syncRunning || (!globalThis.MrasimNative && !navigator.onLine)) return;
  state.syncRunning=true;
  try {
    const sent=await syncDrafts(user.id,org.id,command=>api('action',{body:command}));
    if (Number(sent?.synced)>0 || (Array.isArray(sent?.synced) && sent.synced.length>0)) {
      await updateData(true);
      notify('جرى إرسال المسودات المعلّقة إلى الخادم.');
      rerender();
    }
  } catch (error) {
    console.info('Pending drafts retained',error.message);
  } finally {state.syncRunning=false;}
}
document.addEventListener('mrasim:render',render);
window.addEventListener('hashchange',render);
window.addEventListener('online',()=>{state.online=true; notify('عاد الاتصال بالخادم.'); void boot();});
window.addEventListener('offline',()=>{state.online=false; notify('انقطع الاتصال. يمكن حفظ مسودات الحجز محليًا.','info'); if(!renderError)render();});
if(!globalThis.MrasimNative)registerOffline().catch(()=>{});
let refreshing=false;
async function tick(){if(refreshing||document.hidden||document.querySelector('dialog[open]')||document.activeElement?.matches('input,textarea,select'))return;refreshing=true;try{await updateData(true);await sendDrafts();render();}catch(e){state.online=false;}finally{refreshing=false;}}
setInterval(tick,60000);
window.addEventListener('mrasim:resume',()=>{void tick();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void tick();});
void boot();
