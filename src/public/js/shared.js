const keys = [
  'branches','items','bookings','blocks','documents','documentLines','workOrders','workLines','suppliers',
  'approvals','operations','accounts','ledger','users','roles','rolePermissions','grants','attachments',
  'notifications','deliveries','audit','authRecords','backups','permissionCatalog',
];

export const state = {
  session: {user:null, org:null, permissions:[], staff:false, supplier:false, units:[]},
  public: {org:null, branches:[], items:[]},
  data: Object.fromEntries(keys.map(key => [key, []])),
  route: {name:'home',id:'',query:new URLSearchParams()},
  branch: '', online:globalThis.navigator?.onLine ?? false, ready:false, loadError:'', syncRunning:false,
};

export function setServerOnline(online) {
  if (state.online===online) return;
  state.online=online;
  document.dispatchEvent(new Event('mrasim:connection'));
}

const rtl = new Intl.NumberFormat('ar-YE', {maximumFractionDigits:2});
const htmlEntities = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => htmlEntities[char]);
export const num = value => rtl.format(Number(value ?? 0));
export function fmtMoney(value, currency='YER-OLD') {
  const names = {'YER-OLD':'ر.ي قديم', 'YER-NEW':'ر.ي جديد', YER:'ر.ي', SAR:'ر.س', 'SAR-STD':'ر.س', 'USD-STD':'دولار', USD:'دولار'};
  return num(value)+' '+(names[currency] || String(currency || ''));
}
export function dateValue(value) {
  if (value instanceof Date) return value;
  if (!value) return null;
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return new Date(text+'T12:00:00Z');
  return new Date(/^\d{4}-\d{2}-\d{2} /.test(text) ? text.replace(' ','T')+'Z' : text);
}
export function dt(value, withTime=false) {
  const parsed=dateValue(value);
  if (!parsed || Number.isNaN(parsed.valueOf())) return '—';
  const options={day:'numeric',month:'short',year:'numeric',timeZone:state.session.org?.timezone_name || 'Asia/Aden'};
  if (withTime) Object.assign(options,{hour:'2-digit',minute:'2-digit'});
  return new Intl.DateTimeFormat('ar-YE',options).format(parsed);
}
export function localDateTime(value) {
  const date=dateValue(value) || new Date();
  if (Number.isNaN(date.valueOf())) return '';
  const fields=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{
    timeZone:state.session.org?.timezone_name || 'Asia/Aden',
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
  }).formatToParts(date).map(part => [part.type,part.value]));
  return fields.year+'-'+fields.month+'-'+fields.day+'T'+fields.hour+':'+fields.minute;
}

const icons = {
  'layout-dashboard':'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  'home':'<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
  'calendar':'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h.01m4 0h.01m4 0h.01"/>',
  'list':'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  'calendar-check':'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-12 6 2 2 4-4"/>',
  'file-text':'<path d="M6 22h12a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2zM14 2v6h6M8 13h8m-8 4h8"/>',
  'users':'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-3-12a4 4 0 0 1 0 8"/><circle cx="9" cy="7" r="4"/>',
  'user':'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2"/>',
  'banknote':'<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01m12 0h.01"/>',
  'wallet':'<path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V7m19 9h-5a2 2 0 0 1 0-4h5"/>',
  'chart-bar':'<path d="M3 3v18h18M8 16v-4m5 4V6m5 10v-7"/>',
  'chart-donut':'<circle cx="12" cy="12" r="9"/><path d="M12 3v9l7 5"/>',
  'building-2':'<path d="M4 21h16M6 21V5l6-2v18m0-12 6-2v14M9 8h.01M9 12h.01M9 16h.01M15 12h.01M15 16h.01"/>',
  'package':'<path d="M12 22 3 17V7l9-5 9 5v10zM3 7l9 5 9-5m-9 5v10m-4-17 9 5"/>',
  'bell':'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  'settings':'<path d="M10 3h4l.7 3 2 .9 2.6-1.5 2 3.5-2.3 2.1v2l2.3 2.1-2 3.5-2.6-1.5-2 .9-.7 3h-4l-.7-3-2-.9-2.6 1.5-2-3.5 2.3-2.1v-2L2.7 9.9l2-3.5L7.3 8l2-.9z"/><circle cx="12" cy="12" r="3"/>',
  'shield':'<path d="M12 22s7-3.5 7-9V5l-7-3-7 3v8c0 5.5 7 9 7 9zM9 12l2 2 4-4"/>',
  'printer':'<path d="M6 9V3h12v6M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M6 14h12v7H6zM18 12h.01"/>',
  'search':'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  'plus':'<path d="M12 5v14M5 12h14"/>',
  'chevron-left':'<path d="m15 18-6-6 6-6"/>',
  'chevron-right':'<path d="m9 18 6-6-6-6"/>',
  'chevron-down':'<path d="m6 9 6 6 6-6"/>',
  'arrow-left':'<path d="m12 19-7-7 7-7M5 12h14"/>',
  'arrow-up-right':'<path d="M7 17 17 7M7 7h10v10"/>',
  'check':'<path d="m5 12 4 4L19 6"/>',
  'clock':'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  'circle-check':'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-5"/>',
  'clipboard-list':'<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="8" y="2" width="8" height="5" rx="1"/><path d="M9 12h6m-6 4h6"/>',
  'circle-help':'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-.7.4-1 1-1 2m0 2h.01"/>',
  'alert':'<path d="M12 3 2 21h20zM12 9v5m0 3h.01"/>',
  'sync':'<path d="M20 7a8 8 0 0 0-14-2L3 8m0-5v5h5m-4 9a8 8 0 0 0 14 2l3-3m0 5v-5h-5"/>',
  'wifi':'<path d="M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-10 4a5 5 0 0 1 6 0m-3 4h.01"/>',
  'more-horizontal':'<path d="M5 12h.01m7 0h.01m7 0h.01"/>',
  'x':'<path d="m6 6 12 12M18 6 6 18"/>',
  'menu':'<path d="M3 6h18M3 12h18M3 18h18"/>',
  'heart':'<path d="M20 8c0 4-3 7-8 11-5-4-8-7-8-11a4.5 4.5 0 0 1 8-2 4.5 4.5 0 0 1 8 2Z"/>',
  'pin':'<path d="M19 10c0 6-7 11-7 11s-7-5-7-11a7 7 0 1 1 14 0"/><circle cx="12" cy="10" r="2"/>',
  'phone':'<path d="M7 3H4a1 1 0 0 0-1 1c0 9.5 7.5 17 17 17a1 1 0 0 0 1-1v-3l-5-2-1 2a14 14 0 0 1-8-8l2-1z"/>',
  'mail':'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  'download':'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  'upload':'<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  'log-out':'<path d="M10 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5m5 5 4 4-4 4m-6-4h10"/>',
  'external-link':'<path d="M13 4h7v7m0-7-9 9m7 0v6H4V6h6"/>',
  'lock':'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 1 1 8 0v4m-4 4v2"/>',
  'briefcase':'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M9 7V4h6v3M3 12a18 18 0 0 0 18 0"/>',
  'filter':'<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  'trash':'<path d="M4 6h16m-14 0 1 15h10l1-15M9 6V3h6v3m-5 5v6m4-6v6"/>',
  'pencil':'<path d="m15 6 3 3M4 20l4-.5L20 7l-3-3L4.5 16z"/>',
  'image':'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.4"/><path d="m4 18 5-5 4 3 3-4 5 5"/>',
  'folder':'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  'monitor':'<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M8 21h8m-4-5v5"/>',
  'smartphone':'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  'eye':'<path d="M2 12s3-6 10-6 10 6 10 6-3 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  'sparkles':'<path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3z"/>',
  'gift':'<rect x="4" y="10" width="16" height="11" rx="1"/><path d="M3 7h18v3H3zm9 0v14m0-14S4 7 6 3c2-3 6 4 6 4s8 0 6-4c-2-3-6 4-6 4"/>',
  'arrow-right':'<path d="m12 5 7 7-7 7M5 12h14"/>',
  'refresh-cw':'<path d="M20 7V2m0 5h-5M4 17v5m0-5h5m11-10a8 8 0 0 0-13-3L4 7m0 10a8 8 0 0 0 13 3l3-3"/>',
  'truck':'<path d="M2 4h13v12H2zm13 5h4l3 4v3h-7"/><circle cx="6" cy="17" r="2"/><circle cx="18" cy="17" r="2"/>',
  'book':'<path d="M12 6v15m0-15C9 4 6 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7 0-10 2Z"/>',
  'copy':'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  'file-check':'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm0 0v6h6M8 15l3 3 5-5"/>',
  'inbox':'<path d="M4 4h16l2 10v5H2v-5zm-2 10h6l1 2h6l1-2h6"/>',
  'key':'<circle cx="7.5" cy="8.5" r="4.5"/><path d="m11 12 9 9 2-2m-5-1 2-2"/>',
  'message':'<path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.9L3 21l1.8-4.7A8 8 0 0 1 3 11.5 8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5Z"/>',
  'pause':'<path d="M9 5H6v14h3zm9 0h-3v14h3z"/>',
  'play':'<path d="m8 5 11 7-11 7z"/>',
  'save':'<path d="M5 3h13l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 0v6h8V3M7 21v-8h10v8"/>',
  'send':'<path d="m22 2-7 20-4-9-9-4zm0 0L11 13"/>',
  'tag':'<path d="M3 3h8l9 9a2 2 0 0 1 0 3l-5 5a2 2 0 0 1-3 0l-9-9zM7.5 7.5h.01"/>',
  'user-plus':'<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2m3-12v6m-3-3h6"/>',
  'wifi-off':'<path d="m3 3 18 18M2 8a16 16 0 0 1 3.5-2.2m4-1.5A16 16 0 0 1 22 8M5 12a11 11 0 0 1 5.2-2.7m6.7 1A11 11 0 0 1 19 12M8.5 16a5 5 0 0 1 5-1.3M12 20h.01"/>',
};
const aliases={edit:'pencil',layout:'layout-dashboard',grid:'layout-dashboard',dashboard:'layout-dashboard','calendar-days':'calendar',paper:'file-text',files:'file-text','file':'file-text',doc:'file-text','user-round':'user',people:'users',person:'user',building:'building-2',hall:'building-2',pin:'pin','map-pin':'pin',location:'pin',print:'printer',gear:'settings',chart:'chart-bar',reports:'chart-bar','bar-chart-3':'chart-bar','pie-chart':'chart-donut','ellipsis':'more-horizontal','more':'more-horizontal','check-circle':'circle-check','alert-triangle':'alert',close:'x','list-plus':'clipboard-list','clipboard':'clipboard-list',refresh:'sync','help':'circle-help','download-cloud':'download',chevron:'chevron-left',logout:'log-out',treasury:'wallet',cash:'banknote',bookings:'calendar'};
export function icon(name,size=20) {
  const body=icons[name] || icons[aliases[name]] || icons['file-text'];
  const w=Number.isFinite(Number(size))?Math.min(192,Math.max(8,Number(size))):20;
  return '<svg aria-hidden="true" class="icon" width="'+w+'" height="'+w+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+body+'</svg>';
}

export function link(route,id='',query={}) {
  const params=query instanceof URLSearchParams ? query : new URLSearchParams(Object.entries(query).filter(([,v])=>v!==null && v!==undefined && v!==''));
  return '#/'+encodeURIComponent(route)+(id?'/'+encodeURIComponent(id):'')+(params.size?'?'+params:'');
}
export function go(route,id='',query={}) {
  const next=link(route,id,query);
  if (location.hash===next) rerender();
  else location.hash=next;
}
export function rerender() { document.dispatchEvent(new Event('mrasim:render')); }
export const can = name => (state.session.permissions ?? []).some(p=>p==='*'||p===name);

export class ApiError extends Error {
  constructor(message,status=0) { super(message); this.name='ApiError'; this.status=status; }
}
export async function api(r,{query={},body=null,signal=null}={}) {
  const request=new URL('./api.php',document.baseURI);
  request.searchParams.set('r',r);
  if (state.orgSlug) request.searchParams.set('org',state.orgSlug);
  for (const [key,value] of Object.entries(query)) if (value!=='' && value!==null && value!==undefined) request.searchParams.set(key,String(value));
  const headers={Accept:'application/json'};
  if (body!==null) {
    headers['Content-Type']='application/json';
    headers['X-CSRF-Token']=state.session.csrf || '';
  }
  let response;
  try {
    if(globalThis.MrasimNative){ const native=JSON.parse(MrasimNative.request(request.search,body===null?'':JSON.stringify(body),state.session.csrf||'')); if(!native.status)throw new Error('offline'); response=new Response(native.body,{status:native.status}); } else response=await fetch(request,{method:body===null?'GET':'POST',credentials:'same-origin',cache:'no-store',signal,headers,
      ...(body===null?{}:{body:JSON.stringify(body)})});
  } catch (error) {
    if (error.name==='AbortError') throw error;
    setServerOnline(false);
    throw new ApiError(navigator.onLine?'تعذر الوصول إلى خادم مراسيم. حاول مجددًا.':'أنت دون اتصال بالخادم.');
  }
  if ([502, 503, 504].includes(response.status)) setServerOnline(false);
  let result;
  try {result=await response.json();} catch {throw new ApiError('أعاد الخادم استجابة غير متوقعة.',response.status);}
  if (!response.ok || !result.ok) throw new ApiError(result.error || 'تعذر إتمام الطلب.',response.status);
  return result.data;
}

export function commandId() {
  if (typeof crypto.randomUUID==='function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(20)),b=>b.toString(16).padStart(2,'0')).join('');
}
const formCommands=new WeakMap();
export function formCommandId(form,action,data,row=null) {
  const signature=JSON.stringify([state.session.user?.id,action,row?.id,row?.row_version,data]);
  const previous=formCommands.get(form);
  if(previous?.signature===signature)return previous.id;
  const id=commandId();formCommands.set(form,{signature,id});return id;
}

// Only the opaque server-supplied fingerprint and random request ID persist.
// Never write passwords, banking information or form bodies to the retry store.
let commandStorage;
function openCommandStorage(){
  if(!commandStorage)commandStorage=new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB){reject(new ApiError('التخزين الدائم للعمليات غير متاح.'));return;}
    const req=indexedDB.open('mrasim-command-retry-v1',1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('pending'))req.result.createObjectStore('pending');};
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(new ApiError('أغلق النوافذ الأخرى لتحديث التخزين.'));
  }).catch(error=>{commandStorage=null;throw error;});
  return commandStorage;
}
async function durableCommand(key,proposed,remove=false){
  if(globalThis.MrasimNative&&typeof MrasimNative.compareAndPutCommandIds==='function'){
    for(let i=0;i<8;i++){
      const before=MrasimNative.get('command-retry-ids')||'';
      const rows=JSON.parse(before||'{}');
      const id=rows[key]||proposed;
      if(remove){if(rows[key]!==proposed)return;delete rows[key];}
      else if(rows[key])return id;else rows[key]=id;
      const result=MrasimNative.compareAndPutCommandIds(before,JSON.stringify(rows));
      if(result===1)return id;if(result!==0)break;
    }
    throw new ApiError('تعذر حفظ مرجع العملية محلياً.');
  }
  const db=await openCommandStorage();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('pending','readwrite'),store=tx.objectStore('pending'),read=store.get(key);
    let id;
    read.onsuccess=()=>{
      id=read.result||proposed;
      if(remove){if(read.result===proposed)store.delete(key);}
      else if(!read.result)store.put(id,key);
    };
    tx.oncomplete=()=>resolve(id);tx.onerror=tx.onabort=()=>reject(tx.error||new ApiError('تعذر حفظ مرجع العملية.'));
  });
}
let pendingUpdate=null, updateGeneration=0;
export function updateData(force=false) {
  if (pendingUpdate && !force) return pendingUpdate;
  const generation=++updateGeneration;
  const job=(async()=>{
    const session=await api('session');
    if(globalThis.MrasimNative && session.org?.id!==JSON.parse(MrasimNative.installation()).orgId) throw new ApiError('هذا الخادم لا يطابق المنشأة المرتبطة بالتطبيق.',403);
    if(generation!==updateGeneration)return state.data;
    const [pub,privateData]=await Promise.all([api('public'),session.user && !session.mustChangePassword?api('state'):Promise.resolve(null)]);
    if(generation!==updateGeneration)return state.data;
    if (state.branch && !(session.units || []).some(unit=>unit===state.branch || unit.id===state.branch)) state.branch='';
    state.session=session;
    state.public=pub;
    if(globalThis.MrasimNative)MrasimNative.put('public',JSON.stringify(pub));
    state.data={...Object.fromEntries(keys.map(key=>[key,[]])),...(privateData || {})};
    state.ready=true; state.loadError='';state.refreshPending=false;
    setServerOnline(true);
    return state.data;
  })();
  pendingUpdate=job;
  job.finally(()=>{if(pendingUpdate===job)pendingUpdate=null;}).catch(()=>{});
  return job;
}
export async function act(action,data={},row=null,requestId=null) {
  const payload={action,id:row?.id||'',...(row?.row_version?{version:Number(row.row_version)}:{}),data};
  const persistent=/^(?:booking|calendar|document|work|approval|finance|operation|org|settings|branch|catalog|supplier|role|grant|complaint|customer|attachment|intent|notification)\./.test(action);
  let key=null,id=requestId||commandId();
  if(persistent){
    const identity=await api('action',{body:{action:'retry.key',data:payload}});
    key=identity.key;
    if(!/^[a-f0-9]{64}$/.test(key))throw new ApiError('مرجع العملية غير صالح.');
    id=await durableCommand(key,id);
  }
  let response;
  try{response=await api('action',{body:{...payload,requestId:id}});}
  catch(error){
    if(key&&[400,404,409,422].includes(error.status)){try{await durableCommand(key,id,true);}catch(e){console.warn('MRASIM retry cleanup pending');}}
    throw error;
  }
  if(key){try{await durableCommand(key,id,true);}catch(e){console.warn('MRASIM retry cleanup pending');}}
  if (response?.csrf) state.session.csrf=response.csrf;
  try {await updateData(true);}catch(error){state.refreshPending=true;if(response?.ok !== false) notify('تم الحفظ؛ تعذر تحديث العرض: '+error.message,'error');}
  rerender();
  return response;
}

let toastTimer=0;
export function notify(text,type='success') {
  const toast=document.getElementById('toast');
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent=String(text || '')+(state.refreshPending?' — العرض لم يتحدث بعد؛ ستعاد القراءة.':'');
  toast.dataset.type=type;
  toast.hidden=false;
  toastTimer=setTimeout(()=>{toast.hidden=true;},type==='error'?6500:3700);
}
export const alertBox=(text,kind='')=>'<div class="alert-box '+esc(kind)+'" role="'+(kind==='error'?'alert':'status')+'">'+icon(kind==='error'?'alert':'circle-help',18)+'<span>'+esc(text)+'</span></div>';

export function formDialog({title,body,submitLabel='حفظ',onSubmit}) {
  const dialog=document.getElementById('dialog');
  if (!dialog || dialog.open) return;
  dialog.innerHTML='<form class="dialog-form"><div class="dialog-header"><h2 id="dialog-title">'+esc(title)+'</h2>'
    +'<button type="button" class="icon-btn dialog-close" aria-label="إغلاق">'+icon('x')+'</button></div>'
    +'<div class="dialog-content">'+body+'<div class="form-error" role="alert" hidden></div></div>'
    +'<div class="dialog-footer"><button class="btn secondary cancel-dialog" type="button">'+(onSubmit?'إلغاء':'إغلاق')+'</button>'
    +(onSubmit?'<button class="btn primary" type="submit">'+esc(submitLabel)+'</button>':'')+'</div></form>';
  const form=dialog.querySelector('form');
  const cancel=()=>{if(!form.classList.contains('submitting'))dialog.close();};
  form.querySelector('.dialog-close').onclick=cancel;
  form.querySelector('.cancel-dialog').onclick=cancel;
  dialog.onclick=event=>{if (event.target===dialog && !form.classList.contains('submitting')) cancel();};
  form.onsubmit=async event=>{
    event.preventDefault();
    if (!onSubmit || form.classList.contains('submitting')) return;
    const error=form.querySelector('.form-error');
    const button=form.querySelector('[type=submit]');
    error.hidden=true;
    form.classList.add('submitting'); button.disabled=true;
    dialog.setAttribute('closedby','none');
    form.setAttribute('aria-busy','true');
    const cancelButtons=[...form.querySelectorAll('.dialog-close,.cancel-dialog')];
    cancelButtons.forEach(control=>control.disabled=true);
    const fields=new FormData(form);
    const values=Object.fromEntries(fields);
    const content=form.querySelector('.dialog-content');
    content.inert=true;
    try {
      const result=await onSubmit(values,form,fields);
      if (result===false) return;
      if (dialog.open) dialog.close();
      if (result?.message) notify(result.message);
    } catch (errorValue) {
      error.textContent=errorValue.message || 'تعذر إتمام الإجراء.';
      error.hidden=false;
    } finally {
      button.disabled=false; form.classList.remove('submitting');
      dialog.removeAttribute('closedby');
      form.removeAttribute('aria-busy');
      content.inert=false;
      cancelButtons.forEach(control=>control.disabled=false);
      // A tall form scrolls inside the dialog. An alert at the end may be
      // obscured by the sticky footer even when scrollIntoView reports success.
      // Restore interaction before focusing; scroll the dialog itself, not the
      // page, so the full alert and the sticky retry/cancel controls are visible.
      if (dialog.open && error.isConnected && !error.hidden) {
        error.tabIndex=-1;
        error.focus({preventScroll:true});
        dialog.scrollTop=dialog.scrollHeight;
      }
    }
  };
  dialog.oncancel=event=>{if(form.classList.contains('submitting'))event.preventDefault();};
  const blockPendingEscape=event=>{
    if(dialog.open && event.key==='Escape' && form.classList.contains('submitting')){
      event.preventDefault();event.stopPropagation();
    }
  };
  document.addEventListener('keydown',blockPendingEscape,true);
  dialog.addEventListener('close',()=>document.removeEventListener('keydown',blockPendingEscape,true),{once:true});
  dialog.showModal();
}
