import assert from 'node:assert/strict';
import {externalActionPolicy,externalInstantLabel,recoveryRequestData,parseRecoveryRequest,recoveryOwnerPayload,saveBytes} from '../src/public/js/branch-external-ui.js';
const user='a'.repeat(32),now=1760000000;
const eligible={state:'ELIGIBLE',lease_expires_at:now+1000,eligible:[{user,audience:'SUPPLIER'}]};
const issued={user,audience:'SUPPLIER',state:'ISSUED',redeem_by:now+100,expires_at:now+1000,can_renew:true,can_revoke:true,can_reexport:true,can_recover:true};
assert.deepEqual(externalActionPolicy(eligible,issued,now),{enroll:true,renew:true,revoke:true,reexport:true,recover:true});
assert.deepEqual(externalActionPolicy({...eligible,state:'LEASE_PRESENT'},issued,now),{enroll:false,renew:false,revoke:true,reexport:false,recover:true});
assert.deepEqual(externalActionPolicy({...eligible,state:'LEASE_UNAVAILABLE'},issued,now),{enroll:false,renew:false,revoke:false,reexport:false,recover:false});
assert.equal(externalActionPolicy(eligible,{...issued,redeem_by:now-1},now).reexport,false);
assert.equal(externalActionPolicy({...eligible,state:'LEASE_PRESENT'},{...issued,state:'REVOKE_ISSUED'},now).reexport,true);
assert.equal(externalActionPolicy(eligible,{...issued,state:'REVOKE_ISSUED'},now).revoke,false);
assert.equal(externalActionPolicy({...eligible,eligible:[]},issued,now).renew,true); // issued eligibility is separate from new-enroll list
assert.equal(externalActionPolicy(eligible,{...issued,can_renew:false},now).renew,false);
assert.equal(externalActionPolicy(eligible,{...issued,can_recover:false},now).recover,false);
assert.equal(externalActionPolicy(eligible,{...issued,can_reexport:undefined},now).reexport,false);
assert.equal(externalActionPolicy({...eligible,state:'FUTURE_UNKNOWN'},issued,now).revoke,false);
assert.notEqual(externalInstantLabel(now),'—');
assert.ok(!externalInstantLabel(now).includes('1970'));
console.log('PASS external access UI honors signed lease state/expiry and exact eligible account');

const old='b'.repeat(64),node='c'.repeat(32),org='d'.repeat(32);
const request=recoveryRequestData({user,sha256:old,username:'private alias',wire:'private wire'});
assert.deepEqual(request,{user,prior_issue_sha256:old});
assert.deepEqual(parseRecoveryRequest(JSON.stringify(request)),request);
assert.throws(()=>parseRecoveryRequest(JSON.stringify({...request,wire:'secret'})));
assert.throws(()=>parseRecoveryRequest(JSON.stringify({...request,prior_issue_sha256:'bad'})));
assert.throws(()=>parseRecoveryRequest('x'.repeat(4097)));
const owner=recoveryOwnerPayload(org,{node},{user,sha256:old},'signed-record');
assert.deepEqual(owner,{org,proof_wire:'signed-record',confirm_recovery:true,expected_node:node,expected_user:user,expected_prior_issue_sha256:old});
assert.throws(()=>recoveryOwnerPayload(org,{node},{user,sha256:old},'x'.repeat(16385)));
console.log('PASS recovery request carries only exact safe frontier and owner confirmation scope');

const bytes=new TextEncoder().encode('signed fixture');
let nativeCalls=0;
globalThis.MrasimFiles={saveBytes:async(value,name,mime)=>{nativeCalls++;assert.deepEqual(value,bytes);assert.equal(name,'mrasim-fixture.mrasimaccess');assert.equal(mime,'application/octet-stream');return true;}};
assert.equal(await saveBytes(bytes,'mrasim-fixture.mrasimaccess'),true);
assert.equal(nativeCalls,1);
for(const result of [false,undefined,null]){
 globalThis.MrasimFiles={saveBytes:async()=>{nativeCalls++;return result;}};
 await assert.rejects(saveBytes(bytes,'mrasim-fixture.mrasimaccess'),/حفظ/);
}
globalThis.MrasimFiles={saveBytes:async()=>{nativeCalls++;throw new Error('cancel');}};
await assert.rejects(saveBytes(bytes,'mrasim-fixture.mrasimaccess'),/حفظ/);
assert.equal(nativeCalls,5); // no browser fallback, DOM intentionally absent
delete globalThis.MrasimFiles;
let clicks=0,blobType='';
const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL,originalTimeout=globalThis.setTimeout;
URL.createObjectURL=blob=>{blobType=blob.type;return 'blob:fixture'};
URL.revokeObjectURL=()=>{};
globalThis.setTimeout=fn=>{fn();return 0;};
globalThis.document={createElement:()=>({click(){clicks++;assert.equal(this.download,'mrasim-fixture.mrasimrecoveryrequest')},remove(){}}),body:{append(){}}};
try{assert.equal(await saveBytes(bytes,'mrasim-fixture.mrasimrecoveryrequest','application/json'),true);assert.equal(clicks,1);assert.equal(blobType,'application/json');}finally{delete globalThis.document;URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;globalThis.setTimeout=originalTimeout;}
console.log('PASS exact native save receipt and cancel no fallback; ordinary browser Blob remains unchanged');
