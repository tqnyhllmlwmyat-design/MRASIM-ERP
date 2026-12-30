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
test('adapter preserves operation id if transport loses response',async()=>{
  const window={};let calls=[],fail=true;
  vm.runInNewContext(fs.readFileSync(root+'build47-sql-adapter.js','utf8'),{window,crypto:webcrypto,fetch:async(url,options)=>{
    calls.push(JSON.parse(options.body));if(fail){fail=false;throw Error('disconnected');}return {ok:true,json:async()=>({ok:true,data:{id:'one'}})};
  }});
  const adapter=window.MRASIM_SQL_ADAPTER;
  await assert.rejects(adapter.command('catalog.save',{name:'new'},'id',1));
  await adapter.command('catalog.save',{name:'new'},'id',1);
  assert.equal(calls[0].requestId,calls[1].requestId);
  await adapter.command('catalog.save',{name:'new'},'id',1);
  assert.notEqual(calls[1].requestId,calls[2].requestId);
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
