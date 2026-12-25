import test from 'node:test';
import assert from 'node:assert/strict';
import {state} from '../public/js/shared.js';
globalThis.document = {addEventListener(){}};
globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
const {renderPortal}=await import('../public/js/portals.js');
const route=(name,id='')=>({name,id,query:new URLSearchParams()});
function session(supplier,signed=true){
  state.session={user:signed?{id:'supplier-u',display_name:'مورد اختبار'}:null,org:{id:'org',display_name:'مراسيم'},supplier,staff:false,modules:{customers:false,suppliers:true},supplierIds:['supplier-1']};
  state.data.workOrders=[{id:'work-1',supplier_id:'supplier-1',work_kind:'SUPPLIER_ORDER',state:'SUBMITTED',title:'تسليم اختبار',due_at:'2027-01-01 12:00:00'}];
}
test('signed supplier can access visible account navigation from submitted work details with customer portal disabled',()=>{
  session(true);const html=renderPortal(route('supplier-order','work-1'));
  assert.match(html,/class="p-private-header"/);
  assert.match(html,/href="#\/profile"/);
  assert.match(html,/href="#\/supplier-orders"/);
  assert.match(html,/href="#\/context"/);
  assert.match(html,/تسليم اختبار/);
  assert.doesNotMatch(html,/href="#\/home"/,"disabled customer portal must not be linked by supplier header/footer");
});
test('signed supplier account profile exposes visible logout',()=>{
  session(true);const html=renderPortal(route('profile'));
  assert.match(html,/data-p-action="logout"/);
});
test('anonymous visitor to supplier order gets login not private account navigation',()=>{
  session(false,false);const html=renderPortal(route('supplier-order','work-1'));
  assert.doesNotMatch(html,/class="p-private-header"/);
  assert.doesNotMatch(html,/تسليم اختبار/);
  assert.match(html,/href="#\/login[^"]*mode=supplier/);
});
test('all authenticated supplier entry screens retain account navigation',()=>{
  for(const enabled of [false,true]){
    session(true);state.session.modules.customers=enabled;
    for(const name of ['supplier','supplier-orders','supplier-order','supplier-progress','supplier-statement']){
      const html=renderPortal(route(name,'work-1'));
      assert.match(html,/class="p-private-header"/,name);
      assert.match(html,/href="#\/profile"/,name);
    }
  }
});
