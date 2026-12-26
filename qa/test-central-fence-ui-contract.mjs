// Pure rendering contract for actual governance module; full acceptance uses
// real PHP/MySQL and Chromium after central issuer is verified.
import assert from 'node:assert/strict';
globalThis.document={addEventListener(){}};
const {state}=await import('../src/public/js/shared.js');
await import('../src/public/js/admin-screens.js');
const {governanceScreens,governanceActions}=await import('../src/public/js/admin-governance.js');
const org='a'.repeat(32),branch='b'.repeat(32),node='c'.repeat(32);
state.session={user:{id:'d'.repeat(32)},org:{id:org},permissions:['*'],units:[org,branch]};
state.data.platform={database:'MySQL'};
state.data.branches=[{id:branch,parent_id:org,unit_kind:'BRANCH',state:'ACTIVE',display_name:'Test'}];
state.data.branch_sync={runtime_active:false,mode:'STAGING_ONLY',nodes:[{node,branch,branch_name:'Test',state:'STAGED',write_authority:false,replication_enabled:false}]};
state.data.deployment={active_mode:'LOCAL',requested_mode:'LOCAL',status:'LOCAL_ACTIVE'};
const html=governanceScreens.sync[2]({name:'sync'});
assert.match(html,/data-erp-do="gov-branch-binding"/,'owner physical binding issuance visible');
assert.match(html,/data-erp-do="gov-center-fence"/,'owner central fence confirmation visible');
assert.match(html,/data-erp-do="gov-branch-grant"/,'separate grant action visible');
assert.equal(typeof governanceActions['gov-branch-binding'],'function');
state.session.permissions=['settings'];state.session.units=[branch];state.data.deployment=null;
const restricted=governanceScreens.sync[2]({name:'sync'});
assert.doesNotMatch(restricted,/data-erp-do="gov-(?:branch-binding|center-fence|branch-grant)"/);
console.log('PASS actual owner governance render and nonowner absence');
