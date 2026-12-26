import {api,state,esc,dt,formDialog,notify} from './shared.js';

const hex32=/^[a-f0-9]{32}$/;
const hex64=/^[a-f0-9]{64}$/;
const roles=new Set(['CUSTOMER','SUPPLIER']);
let optionCache=null,proof=null;
const ownerKey=()=>[state.session.user?.id,state.session.org?.id,state.route?.id].join(':');
export const externalOwnerAllowed=(session,branch)=>session?.branchExternalIssuer===true&&Array.isArray(session.branchExternalBranches)&&session.branchExternalBranches.includes(branch);
const allowed=()=>externalOwnerAllowed(state.session,state.route?.id);
const stateLabel=value=>({ISSUED:'صدر الإذن؛ لم يُثبت استيراده في الفرع',EXPIRED:'انتهت مدة الإذن',REVOKE_ISSUED:'صدر إذن الإلغاء؛ لم يُثبت تطبيقه في الفرع'})[value]||'حالة غير معروفة';
const roleLabel=value=>value==='CUSTOMER'?'عميل':value==='SUPPLIER'?'مورد':'غير معروف';
export const externalInstantLabel=value=>Number.isInteger(value)&&value>0?dt(new Date(value*1000),true):value?dt(value,true):'غير مسجل';
const time=externalInstantLabel;
export function externalActionPolicy(row,item=null,now=Math.floor(Date.now()/1000)){
    const live=['ELIGIBLE','LEASE_PRESENT'].includes(row?.state)&&Number.isInteger(row?.lease_expires_at)&&row.lease_expires_at>now;
    const eligible=live&&row.state==='ELIGIBLE';
    const revoked=item?.state==='REVOKE_ISSUED';
    // Issued actors are intentionally absent from the new-enroll eligible list.
    // The issuer separately evaluates their exact current history/policy/lease.
    return {enroll:eligible&&Array.isArray(row.eligible)&&row.eligible.length>0,
        renew:!!item&&eligible&&!revoked&&item.can_renew===true,
        revoke:!!item&&live&&!revoked&&item.can_revoke===true,
        reexport:!!item&&live&&Number.isInteger(item.redeem_by)&&item.redeem_by>now&&item.can_reexport===true&&(revoked||eligible),
        recover:!!item&&live&&item.can_recover===true};
}
export function renderExternalOwnerLink(branch,session){
    if(!branch||!externalOwnerAllowed(session,branch.id))return '';
    return `<section class="erp-panel branch-external-ui"><h2>الوصول المحلي الموقّع</h2><p>تُدار أذونات العميل والمورد المحددة لهذا الفرع بصورة مستقلة عن وضع الحجز البعيد.</p><a class="erp-btn erp-subtle" href="#/branch-external-access/${esc(branch.id)}">إدارة إذن الوصول المحلي</a></section>`;
}
const button=(action,text,extra='')=>`<button type="button" class="erp-btn erp-subtle" data-erp-do="external-access-${action}" ${extra}>${esc(text)}</button>`;
export function renderExternalAccessRegion(){
    return `<div class="branch-external-ui"><p>يصدر إذن موقّع محدود للفرع والحساب. لا يعني الإصدار أن الحساب أصبح متاحًا في الفرع. يُنشئ المستلم كلمة المرور المحلية عند الاستيراد الأول فقط.</p>
    <div class="erp-actions">${button('refresh','تحديث الأذونات المتاحة')}</div><div data-external-access-region aria-live="polite">جارٍ تحميل الحسابات المؤهلة…</div><div data-external-access-proof hidden aria-live="polite"></div></div>`;
}
function guard(){
    if(!allowed()||!hex32.test(state.route?.id||'')||!hex32.test(state.session.org?.id||''))throw new Error('يتطلب إصدار الإذن مالك المنشأة المركزية المخوّل.');
}
function proofPanel(){
    const region=document.querySelector('[data-external-access-proof]');
    if(!region)return;
    if(!proof||proof.key!==ownerKey()){region.hidden=true;region.textContent='';return;}
    region.hidden=false;
    region.innerHTML=`<p><strong>صدر ملف الإذن الموقّع</strong> · ${esc(proof.filename)} · صالح للاستيراد حتى ${esc(time(proof.redeem_by))}</p>
      <p>احفظ الملف وسلّمه للمستلم المقصود فقط. لا يعدّ صدوره قبولًا لدى الفرع.</p>${proof.redeem_by>Math.floor(Date.now()/1000)?button('download','حفظ ملف الإذن الموقّع'):'<p>انتهت مهلة استيراد هذا الملف.</p>'}`;
}
function safeBranch(result,branch){
    if(result?.state!=='CENTER_EXTERNAL_ACCESS_OPTIONS'||result.org!==state.session.org.id||!Array.isArray(result.branches))throw new Error('تعذر التحقق من قائمة الأذونات.');
    const row=result.branches.find(item=>item.branch===branch);
    if(!row||!hex32.test(row.node||''))throw new Error('لا يوجد فرع مستقل مخوّل صالح لهذه العملية.');
    const eligible=(Array.isArray(row.eligible)?row.eligible:[]).filter(item=>hex32.test(item.user||'')&&roles.has(item.audience));
    const issued=(Array.isArray(row.issued)?row.issued:[]).filter(item=>hex32.test(item.user||'')&&hex64.test(item.sha256||'')&&roles.has(item.audience));
    return {branch:row.branch,node:row.node,name:row.display_name,lease_expires_at:row.lease_expires_at,state:row.state,eligible,issued,truncated:result.truncated===true};
}
function renderOptions(row){
    const actions=externalActionPolicy(row);
    const issued=row.issued.map(item=>{
        const policy=externalActionPolicy(row,item);
        const attrs=`data-external-user="${esc(item.user)}" data-external-audience="${esc(item.audience)}"`;
        return `<article class="remote-intent-row"><h3>${esc(item.username)} · ${esc(roleLabel(item.audience))}</h3><p>${esc(stateLabel(item.state))}</p><p>تنتهي صلاحية الاستيراد: ${esc(time(item.redeem_by))} · انتهاء الإذن: ${esc(time(item.expires_at))}</p><div class="erp-actions">
        ${policy.renew?button('renew','تجديد الإذن',attrs):''}${policy.revoke?button('revoke','إلغاء الإذن',attrs):''}${policy.reexport?button('reexport','إعادة حفظ نفس الإذن',attrs):''}${policy.recover?button('recovery-request','حفظ طلب إثبات الاسترداد',attrs)+button('recover','استيراد إثبات الاسترداد',attrs):''}${!policy.renew&&!policy.revoke&&!policy.reexport&&!policy.recover?'<p>لا تتوفر إجراءات لهذا الإذن وفق حالة الفرع والمهلة الحالية.</p>':''}</div></article>`;
    }).join('');
    return `<p>الفرع: <strong>${esc(row.name)}</strong> · انتهاء صلاحية الفرع الموثقة: ${esc(time(row.lease_expires_at))}</p>
      ${row.truncated?'<p class="erp-alert">القائمة جزئية؛ ليست جميع الحسابات معروضة.</p>':''}
      ${row.state!=='ELIGIBLE'?'<p>الفرع لا يسمح بإصدار أو تجديد إذن حاليًا. قد تبقى الأذونات السابقة سارية محليًا حتى انتهاء مهلتها؛ لا يعد الإلغاء مؤكدًا دون استيراده.</p>':''}
      ${actions.enroll?button('enroll','إصدار إذن جديد'):'<p>لا توجد حسابات مؤهلة. للمورد، عرّف دور مورد مخصصًا لهذا الفرع فقط بإذن بوابة المورد وإسناد وحدة واحدة لمورد نشط. لا توسّع الصلاحيات تلقائيًا.</p>'}
      <h3>الأذونات الصادرة</h3><div class="remote-intent-list">${issued||'<p>لا توجد أذونات صادرة لعرضها.</p>'}</div>`;
}
export async function loadExternalOptions(branch=state.route?.id){
    const region=document.querySelector('[data-external-access-region]');
    if(!region)return;
    const key=ownerKey();
    if(proof&&proof.key!==key)proof=null;
    try{
        guard();
        const result=await api('branch-external-options',{body:{org:state.session.org.id}});
        if(!region.isConnected||ownerKey()!==key)return;
        const row=safeBranch(result,branch);
        optionCache={key,row};
        region.innerHTML=renderOptions(row);proofPanel();
    }catch(error){if(region.isConnected&&ownerKey()===key)region.textContent=error.message||'تعذر تحميل خيارات الإذن.';}
}
async function acceptWire(result,requested,key,reexport=false,expectedBranch=state.route?.id){
    if(ownerKey()!==key||!allowed())throw new Error('تغير الحساب قبل حفظ الإذن.');
    if(result?.state!=='EXTERNAL_ACCESS_AUTHORIZED'||result.org!==state.session.org.id||result.branch!==expectedBranch||result.node!==requested.node||result.user!==requested.user||
      (!reexport&&(result.action!==requested.action||result.audience!==requested.audience||result.username!==requested.username))||
      typeof result.wire!=='string'||!hex64.test(result.sha256||'')||typeof result.filename!=='string'||
      !/^[^/\\:\x00-\x1f]+\.mrasimaccess$/.test(result.filename)||result.filename.length>180||result.filename.includes('..'))throw new Error('تعذر التحقق من ملف الإذن الصادر.');
    const bytes=new TextEncoder().encode(result.wire);
    if(!bytes.length||bytes.length>16384||!crypto.subtle)throw new Error('ملف الإذن غير صالح للحفظ.');
    const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
    if(digest!==result.sha256||(reexport&&digest!==requested.sha256))throw new Error('بصمة ملف الإذن لا تطابق الاستجابة.');
    proof={key,bytes,filename:result.filename,redeem_by:result.redeem_by};
    proofPanel();
}
function exactIssued(row,button){
    return row.issued.find(item=>item.user===button.dataset.externalUser&&item.audience===button.dataset.externalAudience);
}
export async function externalAccessAction(source){
    const action=source.dataset.erpDo.replace('external-access-','');
    if(action==='refresh')return loadExternalOptions();
    guard();
    const key=ownerKey();
    if(action==='download'){
        if(!proof||proof.key!==key||proof.redeem_by<=Math.floor(Date.now()/1000))throw new Error('لا يوجد ملف إذن ساري المهلة للحفظ.');
        await saveBytes(proof.bytes,proof.filename);
        notify('طُلب حفظ الملف؛ تحقق من موقع حفظه قبل تسليمه.','info');return;
    }
    if(optionCache?.key!==key)await loadExternalOptions();
    const row=optionCache?.key===key?optionCache.row:null;
    if(!row)throw new Error('خيارات الإذن غير متاحة أو تغيرت.');
    const previous=action==='enroll'?null:exactIssued(row,source);
    if(action!=='enroll'&&!previous)throw new Error('لم يعد هذا الإذن متاحًا. حدّث القائمة.');
    const policy=externalActionPolicy(row,previous);
    if(!policy[action==='recovery-request'?'recover':action])throw new Error('الإجراء غير متاح وفق حالة الفرع والمهلة الحالية. حدّث القائمة.');
    if(action==='recovery-request'){
        const safe=recoveryRequestData(previous);
        await saveBytes(new TextEncoder().encode(JSON.stringify(safe)),'mrasim-'+safe.user.slice(0,8)+'.mrasimrecoveryrequest','application/json');
        notify('احفظ طلب الإثبات ثم سلّمه إلى موظف الفرع المخوّل. هذا الملف ليس إذن دخول.','info');return;
    }
    if(action==='recover'){
        return formDialog({title:'استيراد إثبات استرداد الوصول',body:`<p>الحساب المحدد: ${esc(previous.username)} · ${esc(roleLabel(previous.audience))}. استورد الإثبات الموقع من الفرع، لا كلمة مرور أو مفتاح.</p>${proofInput('.mrasimrecovery','ملف إثبات الفرع')}<label><input type="checkbox" name="confirm" value="1" required> أؤكد استرداد وصول الحساب المحدد.</label>`,submitLabel:'التحقق والاسترداد',
        onSubmit:async values=>{
            if(values.confirm!=='1')throw new Error('أكد الاسترداد.');
            const wire=await readInput(values,16384);
            const requested=recoveryOwnerPayload(state.session.org.id,row,previous,wire);
            const result=await api('branch-external-recover',{body:requested});
            if(result?.state==='ALREADY_ACCEPTED'||result?.state==='NO_LOCAL_ACCOUNT_REVOKED'){
                // A reconciliation has no new bearer. Remove any older same-route download immediately.
                proof=null;proofPanel();await loadExternalOptions();return {message:result.state==='ALREADY_ACCEPTED'?'الإذن السابق قُبل بالفعل؛ لم يُصدر إذن مكرر.':'أثبت الفرع عدم وجود حساب محلي صالح لهذا الإذن؛ سُجّل الإلغاء.'};
            }
            if(!['ENROLL','RENEW','REVOKE'].includes(result?.action))throw new Error('تعذر التحقق من نتيجة الاسترداد.');
            await acceptWire(result,{node:row.node,user:previous.user,audience:previous.audience,username:previous.username,action:result.action},key,false,row.branch);
            await loadExternalOptions();return {message:'صدر ملف إذن موقّع من مسار الاسترداد؛ احفظه وسلّمه للمستلم.'};
        }});
    }
    if(action==='reexport'){
        return formDialog({title:'إعادة حفظ نفس الإذن',body:'<p>لا يُنشأ إذن جديد. يتطلب ذلك بقاء مهلة الاستيراد سارية.</p><label><input type="checkbox" name="confirm" value="1" required> أؤكد إعادة تصدير الملف نفسه.</label>',submitLabel:'إعادة الحفظ',
        onSubmit:async values=>{
            if(values.confirm!=='1')throw new Error('أكد إعادة التصدير.');
            const requested={org:state.session.org.id,node:row.node,user:previous.user,sha256:previous.sha256,confirm_reexport:true};
            await acceptWire(await api('branch-external-reexport',{body:requested}),requested,key,true);return {message:'ملف الإذن نفسه متاح للحفظ.'};
        }});
    }
    if(!['enroll','renew','revoke'].includes(action))return;
    const verb={enroll:'إصدار إذن جديد',renew:'تجديد الإذن',revoke:'إلغاء الإذن'}[action];
    const selection=action==='enroll'?`<label>الحساب المؤهل والدور<select name="account" required><option value="">اختر الحساب</option>${row.eligible.map(item=>`<option value="${esc(item.user)}:${esc(item.audience)}">${esc(item.display_name)} · ${esc(roleLabel(item.audience))}</option>`).join('')}</select></label><label>اسم الدخول المحلي<input name="username" required maxlength="160" autocomplete="off"></label>`:
      `<p>الحساب: ${esc(previous.username)} · ${esc(roleLabel(previous.audience))}</p>`;
    return formDialog({title:verb,body:`<div class="erp-form-grid">${selection}<p>هذا الإذن مخصص لحساب وفرع محددين. لا تنقل كلمة المرور المركزية. لا يُثبت إصدار الملف تطبيقه لدى الفرع.</p><label><input type="checkbox" name="confirm" value="1" required> أؤكد ${esc(verb)} لهذا الحساب والفرع.</label></div>`,submitLabel:verb,
      onSubmit:async values=>{
        if(values.confirm!=='1')throw new Error('أكد العملية.');
        const selected=action==='enroll'?row.eligible.find(item=>values.account===item.user+':'+item.audience):previous;
        if(!selected)throw new Error('اختر حسابًا مؤهلًا من القائمة.');
        const username=action==='enroll'?String(values.username||'').trim():previous.username;
        if(!username)throw new Error('اكتب اسم الدخول المحلي.');
        const requested={org:state.session.org.id,confirm_external_access:true,action:action.toUpperCase()==='ENROLL'?'ENROLL':action.toUpperCase(),node:row.node,user:selected.user,username,audience:selected.audience,previous_sha256:previous?.sha256??null};
        await acceptWire(await api('branch-external-authorize',{body:requested}),requested,key);
        await loadExternalOptions();return {message:'صدر الملف الموقّع. احفظه وسلّمه للمستلم.'};
      }});
}

/** The safe request is NOT a bearer credential. Only exact identity and prior issue digest leave the center. */
export function recoveryRequestData(item){
    if(!hex32.test(item?.user||'')||!hex64.test(item?.sha256||''))throw new Error('مرجع الاسترداد غير صالح.');
    return {user:item.user,prior_issue_sha256:item.sha256};
}
export function parseRecoveryRequest(text){
    if(typeof text!=='string'||!text||new TextEncoder().encode(text).length>4096)throw new Error('طلب الاسترداد غير صالح الحجم.');
    let data;try{data=JSON.parse(text);}catch{throw new Error('طلب الاسترداد ليس ملفًا صالحًا.');}
    if(!data||Array.isArray(data)||Object.keys(data).sort().join(',')!=='prior_issue_sha256,user'||!hex32.test(data.user||'')||!hex64.test(data.prior_issue_sha256||''))throw new Error('مرجع الاسترداد غير صالح.');
    return {user:data.user,prior_issue_sha256:data.prior_issue_sha256};
}
export function recoveryOwnerPayload(org,row,prior,wire){
    if(!hex32.test(org||'')||!hex32.test(row?.node||'')||!hex32.test(prior?.user||'')||!hex64.test(prior?.sha256||'')||
      typeof wire!=='string'||!wire||new TextEncoder().encode(wire).length>16384)throw new Error('إثبات الاسترداد أو نطاق الحساب غير صالح.');
    return {org,proof_wire:wire,confirm_recovery:true,expected_node:row.node,expected_user:prior.user,expected_prior_issue_sha256:prior.sha256};
}
function proofInput(extension,label){return `<label>${esc(label)}<input type="file" name="proof_file" accept="${esc(extension)}"></label><label>أو الصق النص المحدد<input type="password" name="proof_text" autocomplete="off"></label>`;}
async function readInput(values,maximum){
    const file=values.proof_file,hasFile=file&&typeof file.text==='function'&&file.size>0;
    const pasted=String(values.proof_text||'');
    if(hasFile&&pasted)throw new Error('اختر الملف أو الصق النص، لا تستخدم الطريقتين معًا.');
    if(hasFile&&file.size>maximum)throw new Error('حجم الملف غير صالح.');
    const text=hasFile?await file.text():pasted;
    if(!text||new TextEncoder().encode(text).length>maximum)throw new Error('الملف غير صالح الحجم.');
    return text;
}
export async function saveBytes(bytes,filename,type='application/octet-stream'){
    // This narrowly scoped capability is present only in the origin-bound exported native app.
    // If the user cancels or the native receipt fails, never fall back to a second browser download.
    if(globalThis.MrasimFiles!==undefined){
        try{
            const result=await globalThis.MrasimFiles.saveBytes(bytes,filename,type);
            if(result===true)return true;
        }catch(_){}
        throw new Error('لم يكتمل حفظ الملف.');
    }
    const url=URL.createObjectURL(new Blob([bytes],{type}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);return true;
}
let recoveryProof=null;
const recoveryKey=()=>[state.session.user?.id,state.session.org?.id,state.route?.name].join(':');
const recoveryAllowed=()=>state.session.branchExternalRecovery===true&&!!state.session.user&&state.route?.name==='branch-external-recovery';
function branchProofPanel(){
    const region=document.querySelector('[data-branch-recovery-proof]');
    if(!region)return;
    if(!recoveryProof||recoveryProof.key!==recoveryKey()||!recoveryAllowed()){region.hidden=true;region.textContent='';return;}
    region.hidden=false;
    region.innerHTML=`<p>صدر إثبات موقّع لحالة الإذن لدى هذا الفرع. صالح حتى ${esc(time(recoveryProof.expires_at))}؛ انقله مباشرة إلى مالك المنشأة. ليس كلمة مرور أو إذن دخول.</p>${recoveryProof.expires_at>Math.floor(Date.now()/1000)?'<button type="button" class="erp-btn erp-primary" data-erp-do="external-recovery-download">حفظ إثبات الاسترداد الموقّع</button>':'<p>انتهت مهلة الإثبات.</p>'}`;
}
export function renderBranchRecoveryRegion(){
    return '<div class="branch-external-ui"><p>استورد طلب إثبات الاسترداد الآمن من مالك المنشأة. يصدر الفرع إثباتًا موقعًا قصير الصلاحية عن حالة الإذن، ولا يغير الحساب أو كلمة مروره.</p><button type="button" class="erp-btn erp-primary" data-erp-do="external-recovery-create">إنشاء إثبات الاسترداد الموقّع</button><div data-branch-recovery-proof hidden aria-live="polite"></div></div>';
}
export function hydrateBranchRecovery(){branchProofPanel();}
export async function branchRecoveryAction(source){
    if(!recoveryAllowed())throw new Error('يتطلب إثبات الاسترداد موظف الفرع المستقل المخوّل.');
    const key=recoveryKey();
    if(source.dataset.erpDo==='external-recovery-download'){
        if(!recoveryProof||recoveryProof.key!==key||recoveryProof.expires_at<=Math.floor(Date.now()/1000))throw new Error('لا يوجد إثبات استرداد ساري المهلة للحفظ.');
        await saveBytes(recoveryProof.bytes,recoveryProof.filename);
        notify('طُلب حفظ الإثبات؛ انقله مباشرة إلى المالك.','info');return;
    }
    if(source.dataset.erpDo!=='external-recovery-create')return;
    return formDialog({title:'إنشاء إثبات الاسترداد الموقّع',body:proofInput('.mrasimrecoveryrequest','طلب الإثبات الآمن')+'<label><input type="checkbox" name="confirm" value="1" required> أؤكد إنشاء إثبات للطلب في هذا الفرع.</label>',submitLabel:'إنشاء الإثبات',
       onSubmit:async values=>{
        if(values.confirm!=='1')throw new Error('أكد إنشاء الإثبات.');
        const request=parseRecoveryRequest(await readInput(values,4096));
        const result=await api('action',{body:{action:'auth.branchExternalRecoveryProof',data:request}});
        if(!recoveryAllowed()||recoveryKey()!==key||result?.state!=='EXTERNAL_RECOVERY_PROOF'||typeof result.wire!=='string'||!hex64.test(result.sha256||'')||
          typeof result.filename!=='string'||!/^mrasim[^/\\:\x00-\x1f]*\.mrasimrecovery$/.test(result.filename)||result.filename.length>180||result.filename.includes('..'))throw new Error('تعذر التحقق من إثبات الفرع.');
        const bytes=new TextEncoder().encode(result.wire);
        if(!bytes.length||bytes.length>16384||!crypto.subtle)throw new Error('إثبات الفرع غير صالح للحفظ.');
        const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
        if(digest!==result.sha256)throw new Error('بصمة إثبات الفرع غير مطابقة.');
        const now=Math.floor(Date.now()/1000),expires=result.expires_at;
        if(!Number.isInteger(expires)||expires<=now||expires>now+120)throw new Error('مهلة إثبات الفرع غير صالحة.');
        recoveryProof={key,bytes,filename:result.filename,expires_at:expires};branchProofPanel();
        return {message:'صدر الإثبات الموقّع؛ احفظه وانقله للمالك فورًا.'};
      }});
}
