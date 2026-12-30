const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const root='src/public/modular/js/';
const mockDb=(name)=>({meta:{permissions:['catalog'],units:['b'],driver:'sqlite',actorUserId:'u',csrfToken:'csrf'},org_units:[{id:'b',unit_kind:'BRANCH',code:'B',name}],catalog_items:[]});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
function kernel(){
  let interval,edit=false;
  const document={hidden:false,activeElement:{matches:()=>edit},querySelectorAll:()=>[],addEventListener(){},getElementById(){return null}};
  const window={MRASIM_REGISTRY:{ROLES:[],BRANCHES:[]},addEventListener(){}};
  vm.runInNewContext(fs.readFileSync(root+'core-store.js','utf8'),{window,document,console,setInterval:f=>{interval=f},getComputedStyle:()=>({visibility:'visible'})});
  return {window,api:window.MRASIM,poll:()=>interval(),editing:v=>{edit=v}};
}
test('poll response received during edit still renders after editing ends',async()=>{
  const k=kernel();let count=0,fetch=async()=>mockDb('before');
  k.window.MRASIM_SQL_ADAPTER={fetchDb:()=>fetch()};
  await k.api.db.load();k.api.subscribe(()=>count++);
  await k.poll();const initial=count;
  const d=deferred();fetch=()=>d.promise;const polling=k.poll();k.editing(true);
  d.resolve(mockDb('after'));await polling;
  assert.equal(count,initial);
  k.editing(false);fetch=async()=>mockDb('after');await k.poll();
  assert.equal(count,initial+1);assert.equal(k.api.db.get('org_units')[0].name,'after');
});
test('saved command is not resubmitted after a failed read and deferred refresh repairs view',async()=>{
  const k=kernel();let writes=0,fetch=async()=>mockDb('before');
  k.window.MRASIM_SQL_ADAPTER={fetchDb:()=>fetch(),command:async()=>{writes++;return {id:'one'}}};
  await k.api.db.load();fetch=async()=>{throw Error('temporary read error')};
  assert.equal((await k.api.db.command('catalog.save',{})).id,'one');assert.equal(writes,1);
  assert.equal(k.api.getState().refreshPending,true);
  fetch=async()=>mockDb('after');await k.poll();assert.equal(k.api.getState().refreshPending,false);assert.equal(writes,1);
});
// Minimal asynchronous IndexedDB contract double over the same durable map.
function retryDbDouble(records){
  const db={createObjectStore(){},transaction(){
    const tx={objectStore(){return {
      get(key){const req={};queueMicrotask(()=>{req.result=records.get(key);req.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());});return req;},
      put(value,key){records.set(key,value);},delete(key){records.delete(key);}
    };}};return tx;
  }};
  return {open(){const req={result:db};queueMicrotask(()=>req.onsuccess?.());return req;}};
}
test('adapter preserves operation id across page restart when response is lost',async()=>{
  const records=new Map(),calls=[];let fail=true;
  function boot(){
    const window={};
    vm.runInNewContext(fs.readFileSync(root+'build47-sql-adapter.js','utf8'),{window,crypto:webcrypto,indexedDB:retryDbDouble(records),console,
      fetch:async(url,options)=>{
        const data=JSON.parse(options.body);
        if(url.endsWith('modular-command-key'))return {ok:true,json:async()=>({ok:true,data:{key:'a'.repeat(64)}})};
        calls.push(data);if(fail){fail=false;throw Error('disconnected');}
        return {ok:true,json:async()=>({ok:true,data:{id:'one'}})};
      }});
    return window.MRASIM_SQL_ADAPTER;
  }
  await assert.rejects(boot().command('catalog.save',{name:'new'},'id',1));
  assert.equal(records.size,1);
  await boot().command('catalog.save',{name:'new'},'id',1);
  assert.equal(calls[0].requestId,calls[1].requestId);
  assert.equal(records.size,0);
  await boot().command('catalog.save',{name:'new'},'id',1);
  assert.notEqual(calls[1].requestId,calls[2].requestId);
});
test('organization deposit uses committed row even if first read is stale',async()=>{
  const k=kernel();
  const snapshot=(version,value)=>({...mockDb('branch'),meta:{...mockDb('branch').meta,orgId:'org'},
    org_units:[...mockDb('branch').org_units,{id:'org',unit_kind:'ORG',display_name:'Org',row_version:version,booking_policy:{deposit_mode:'PERCENT',deposit_value:value}}]});
  let current=snapshot(1,30);
  k.window.MRASIM_SQL_ADAPTER={fetchDb:async()=>current,command:async()=>({id:'org',organization:snapshot(2,0).org_units[1]})};
  await k.api.db.load();
  await k.api.db.command('org.update',{deposit_mode:'PERCENT',deposit_value:0},'org',1);
  assert.equal(k.api.db.get('org_units').find(r=>r.id==='org').booking_policy.deposit_value,0);
  assert.equal(k.api.getState().refreshPending,true);
  current=snapshot(2,0);await k.poll();
  assert.equal(k.api.getState().refreshPending,false);
  assert.equal(k.api.db.get('org_units').find(r=>r.id==='org').booking_policy.deposit_value,0);
});
test('service worker uses full versioned asset cache key and network-first',async()=>{
  const cache=new Map(),seen=[];
  const self={registration:{scope:'https://example.invalid/'},addEventListener(){}};
  const context=vm.createContext({self,URL,caches:{open:async()=>({match:async(k)=>cache.get(String(k)),put:async(k,v)=>cache.set(String(k),v)})},fetch:async(k)=>{seen.push(String(k));return {ok:true,headers:{get:()=> 'application/javascript'},clone(){return this}}}});
  vm.runInContext(fs.readFileSync('src/public/sw.js','utf8'),context);
  await vm.runInContext("staticAsset({url:'https://example.invalid/js/main.js?v=1'},'js/main.js')",context);
  await vm.runInContext("staticAsset({url:'https://example.invalid/js/main.js?v=2'},'js/main.js')",context);
  assert.equal(seen.length,2);assert.ok(cache.has('https://example.invalid/js/main.js?v=1'));assert.ok(cache.has('https://example.invalid/js/main.js?v=2'));
});

test('CSV sheet cells neutralize leading formulas and control characters',()=>{
  const src=fs.readFileSync(root+'modules/mod-05j-reports.js','utf8');
  const start=src.indexOf('  function csvCell('),end=src.indexOf('  function downloadFile(',start);
  assert.ok(start>=0&&end>start);
  const convert=vm.runInNewContext(src.slice(start,end)+';csvCell');
  for(const cell of ['=1+1',' +1','\tQA','\u007fQA','\ufeff=1'])assert.equal(convert(cell),"'"+cell);
  assert.equal(convert('a,b'),'"a,b"');
  assert.equal(convert('a"b'),'"a""b"');
});

test('catalog action menu stays attached when a queued scroll arrives and closes offscreen',()=>{
  const src=fs.readFileSync(root+'modules/mod-02a-catalog-core.js','utf8');
  const start=src.indexOf("  let kebabEl = document.getElementById('m2aKebabFloat');");
  const end=src.indexOf('  function createSelect(',start);
  assert.ok(start>=0&&end>start);
  function classes(){const set=new Set();return {add:x=>set.add(x),remove:x=>set.delete(x),contains:x=>set.has(x)};}
  let top=480, called=0, scroll, click, key;
  const menu={classList:classes(),style:{},children:[],offsetWidth:185,offsetHeight:80,appendChild(x){this.children.push(x);}};
  const anchor={classList:classes(),isConnected:true,getBoundingClientRect:()=>({left:320,right:348,top,bottom:top+28,height:28,width:28})};
  const document={getElementById:()=>menu,querySelectorAll:()=>[],addEventListener(n,f){if(n==='click')click=f;if(n==='keydown')key=f;},createElement(){return {addEventListener(n,f){this.click=f;}};}};
  const window={innerWidth:390,innerHeight:844,addEventListener(n,f){if(n==='scroll')scroll=f;}};
  const context=vm.createContext({document,window,esc:x=>x,anchor,run:()=>called++});
  vm.runInContext(src.slice(start,end)+";openKebab(anchor,[{label:'Edit',onClick:run}]);",context);
  assert.equal(menu.classList.contains('is-open'),true);
  top=450;scroll({target:document});
  assert.equal(menu.classList.contains('is-open'),true);
  assert.equal(menu.style.top,'424px');
  menu.children[0].click({stopPropagation(){}});
  assert.equal(called,1);
  assert.equal(menu.classList.contains('is-open'),false);
  vm.runInContext("openKebab(anchor,[{label:'Edit',onClick:run}])",context);
  top=-100;scroll({target:document});
  assert.equal(menu.classList.contains('is-open'),false);
});

test('organization selection stays open through a late mobile scroll',()=>{
  const source=fs.readFileSync(root+'modules/mod-01a-org-branches.js','utf8');
  const start=source.indexOf("  let kebabEl = document.getElementById('m1aKebabFloat');");
  const end=source.indexOf('  /* Singleton Smart Dirty-Tracked Modal */',start);
  assert.ok(start>=0&&end>start);
  function classes(){const set=new Set();return {add:x=>set.add(x),remove:x=>set.delete(x),contains:x=>set.has(x)};}
  function node(){return {classList:classes(),style:{},children:[],appendChild(x){this.children.push(x);},addEventListener(n,f){this[n]=f;}};}
  const menu=node();let scroll,wrap,selected;
  const document={getElementById:()=>menu,querySelectorAll:()=>wrap?.classList.contains('is-open')?[wrap]:[],addEventListener(){},createElement:node};
  const window={addEventListener(n,f){if(n==='scroll')scroll=f;}};
  const context=vm.createContext({document,window,esc:x=>x,choose:v=>selected=v});
  wrap=vm.runInContext(source.slice(start,end)+";createCustomSelect({options:[{value:'PERCENT',label:'Percent'}],value:'NONE',onChange:choose})",context);
  const event={stopPropagation(){}};
  wrap.children[0].click(event);
  assert.equal(wrap.classList.contains('is-open'),true);
  scroll({target:document});
  assert.equal(wrap.classList.contains('is-open'),true);
  wrap.children[1].children[0].click(event);
  assert.equal(selected,'PERCENT');
  assert.equal(wrap.classList.contains('is-open'),false);
});
