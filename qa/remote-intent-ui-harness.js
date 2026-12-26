// Engineering render-only fixture; no API calls or business operations.
import {state} from '../src/public/js/shared.js';
import {renderPublic} from '../src/public/js/portal-public.js';
import {renderPrivate,privateMasthead} from '../src/public/js/portal-private.js';
import {renderIdentity} from '../src/public/js/portal-identity.js';
import {renderAdmin} from '../src/public/js/admin.js';
import {renderPortal} from '../src/public/js/portals.js';
const ids={org:'1'.repeat(32),local:'2'.repeat(32),remote:'3'.repeat(32),localHall:'4'.repeat(32),remoteHall:'5'.repeat(32),user:'6'.repeat(32)};
window.fixtureIds=ids;
function seed({mode='PENDING_REQUEST',freshness='STALE',canSubmit=true,online=true,context='CENTER',staff=false,enroll=false,guest=false,external=false,issuer=(context==='CENTER'&&staff),recovery=(context==='BRANCH'&&staff),modules={customers:true,suppliers:true}}={}){
 const org={id:ids.org,display_name:'مؤسسة اختبار الواجهة',default_currency:'USD',timezone_name:'UTC'};
 const local={id:ids.local,display_name:'فرع محلي',unit_kind:'BRANCH',state:'ACTIVE',public_listing:1};
 const remote={id:ids.remote,display_name:'فرع مستقل',unit_kind:'BRANCH',state:'ACTIVE',public_listing:1,...(context==='CENTER'?{remote_booking:{mode,freshness,last_sync_at:'2026-12-26T00:00:00Z',can_submit_intent:canSubmit,can_manage_mode:staff&&context==='CENTER'}}:{})};
 const items=[{id:ids.localHall,unit_id:ids.local,name:'قاعة محلية',item_kind:'HALL',capacity:120,base_price:'100',currency_code:'USD'},{id:ids.remoteHall,unit_id:ids.remote,name:'قاعة مستقلة',item_kind:'HALL',capacity:150,base_price:'200',currency_code:'USD'}];
 state.session={org,user:guest?null:{id:ids.user,display_name:'مستخدم الاختبار'},permissions:staff?['*']:[],staff,supplier:false,units:[ids.local,ids.remote],modules,remote_booking_context:context?{mode:context,can_create:context==='CENTER'&&!staff&&!guest,can_review:context==='BRANCH'&&staff,can_manage_mode:context==='CENTER'&&staff}:null,branchExternalEnrollment:enroll,branchExternalLocal:external,branchExternalIssuer:issuer,branchExternalBranches:issuer?[ids.remote]:[],branchExternalRecovery:recovery};
 state.public={org,branches:context==='CENTER'||issuer?[local,remote]:[local],items:context==='CENTER'||issuer?items:[items[0]]};
 state.data={org,branches:state.public.branches,items:state.public.items,bookings:[],grants:[],users:[],roles:[],notifications:[],workOrders:[],documents:[],accounts:[],operations:[],approvals:[],ledger:[]};
 state.online=online;state.ready=true;state.branch='';
}
window.renderRemoteFixture=({name='catalog',id='',query='',...options}={})=>{
 seed(options);
 const route={name,id,query:new URLSearchParams(query)};state.route=route;
 const app=document.getElementById('app');
 if(['branch-edit','branch-intents','branch-external-access','branch-external-recovery'].includes(name))app.innerHTML=renderAdmin(route);
 else app.innerHTML=renderPortal(route);
};
