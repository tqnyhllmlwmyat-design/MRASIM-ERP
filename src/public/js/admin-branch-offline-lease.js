import {esc,icon,state,api,formDialog} from './shared.js';

const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...keys].sort().join('|');
const physical=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const dbName=v=>typeof v==='string'&&/^[A-Za-z0-9_]{1,64}$/.test(v);
function parse(raw,max=32768){
    if(typeof raw!=='string'||enc.encode(raw).length>max||!raw.length)throw new Error('حجم الملف غير صالح.');
    let obj;try{obj=JSON.parse(raw);}catch{throw new Error('الملف ليس بصيغة صالحة.');}
    if(!obj||typeof obj!=='object'||Array.isArray(obj)||JSON.stringify(obj)!==raw)throw new Error('اختر الملف الأصلي دون تعديل أو إعادة حفظ.');
    return obj;
}
function binary(v,max){
    if(typeof v!=='string'||v.length>4*Math.ceil(max/3))throw new Error('ترميز الملف غير صالح.');
    const raw=atob(v);if(!raw.length||raw.length>max||btoa(raw)!==v)throw new Error('ترميز الملف غير صالح.');
    return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
export function envelope(wire){
    const f=parse(wire);
    if(!exact(f,['body','sig'])||binary(f.sig,64).length!==64)throw new Error('غلاف التوقيع غير صالح.');
    return parse(dec.decode(binary(f.body,24576)),24576);
}
function list(v){return Array.isArray(v)&&v.length>0&&v.length<=128&&v.every(id)&&new Set(v).size===v.length;}
function owner(){
    const org=state.session.org?.id;
    if(!id(org)||!state.session.permissions?.includes('*')||!state.session.units?.includes(org)||state.data.platform?.database!=='MySQL')return null;
    return state.centralFenceConfirmation?.org===org||state.data.branch_sync?.mode==='CENTRAL_FENCED'?org:null;
}
export const branchLeaseAvailable=()=>owner()!==null;
function code(v){return '<code dir="ltr" style="display:block;overflow-wrap:anywhere">'+esc(v)+'</code>';}
const humanTime=t=>new Date(t*1000).toLocaleString('ar-YE');
export async function receiptInfo(file,org){
    if(!file||typeof file.name!=='string'||!file.name.toLowerCase().endsWith('.mrasimaccept')||file.size<1||file.size>32768)throw new Error('اختر ملف إثبات القبول المحلي الأصلي (.mrasimaccept).');
    const wire=dec.decode(await file.arrayBuffer()),p=envelope(wire);
    const keys=['v','purpose','state','write_authority','replication_enabled','login_enabled','org','partition','node','revision','epoch','server_uuid','database_name','seed_sha256','seed_marker_sha256','staged_summary_sha256','grant_sha256','grant_id','grant_expires_at','center_fence_sha256','root_key_sha256','node_key_sha256','central_key_sha256','accepted_at','user','role_ids','grant_ids','credential_id','credential_authorization_sha256','credential_marker_sha256','permission_snapshot_sha256','alias_sha256'];
    if(!exact(p,keys)||p.v!==1||p.purpose!=='MRASIM_BRANCH_LOCAL_ACCEPTANCE'||p.state!=='ACTIVATION_RECORDED'||p.write_authority!==false||p.replication_enabled!==false||p.login_enabled!==false||
        p.org!==org||!['org','partition','node','user','grant_id','credential_id'].every(k=>id(p[k]))||!physical(p.server_uuid)||!dbName(p.database_name)||
        !keys.filter(k=>k.endsWith('_sha256')).every(k=>digest(p[k]))||!list(p.role_ids)||!list(p.grant_ids)||!Number.isInteger(p.revision)||p.revision<1||!Number.isInteger(p.epoch)||p.epoch<1||
        !Number.isInteger(p.accepted_at)||p.accepted_at<1||p.accepted_at>Math.floor(Date.now()/1000)+60||!Number.isInteger(p.grant_expires_at)||p.accepted_at>=p.grant_expires_at)
        throw new Error('ملف إثبات القبول لا يطابق المؤسسة أو حالة القبول المعلقة.');
    const registered=state.data.branch_sync?.nodes;
    if(!Array.isArray(registered)||!registered.some(n=>n.node===p.node&&n.branch===p.partition))throw new Error('إثبات القبول لا يطابق خادم فرع مسجلًا في المؤسسة.');
    // Receipt contains the public key fingerprint, not the pinned public key.
    // The central verifier independently checks the actual node signature.
    return {wire,p,sha256:await sha(enc.encode(wire))};
}
async function verifyLease(r,request,org){
    const p=request.p;
    if(!r||r.state!=='LEASE_ISSUED'||r.remote_activated!==false||r.org!==org||r.branch!==p.partition||r.node!==p.node||r.receipt_sha256!==request.sha256||
        !digest(r.sha256)||!id(r.lease_id)||!Number.isInteger(r.issued_at)||!Number.isInteger(r.expires_at)||r.issued_at<p.accepted_at||r.expires_at<=r.issued_at||r.expires_at<=Math.floor(Date.now()/1000)||r.expires_at-r.issued_at>86400||
        r.filename!=='mrasim-offline-lease-'+p.node+'.mrasimlease'||typeof r.wire!=='string')
        throw new Error('استجابة التفويض غير مطابقة؛ لم يُنشأ ملف.');
    const wire=enc.encode(r.wire),v=envelope(r.wire);
    const keys=['v','purpose','org','partition','node','revision','epoch','manifest_sha256','receipt_sha256','seed_sha256','grant_sha256','center_fence_sha256','profile_sha256','server_uuid','database_name','user','role_ids','grant_ids','issued_at','expires_at','lease_id'];
    if(!exact(v,keys)||v.v!==1||v.purpose!=='MRASIM_BRANCH_OFFLINE_LEASE'||v.org!==org||v.partition!==p.partition||v.node!==p.node||v.revision!==p.revision||v.epoch!==p.epoch||
        !digest(v.manifest_sha256)||!digest(v.profile_sha256)||v.receipt_sha256!==request.sha256||v.seed_sha256!==p.seed_sha256||v.grant_sha256!==p.grant_sha256||v.center_fence_sha256!==p.center_fence_sha256||
        v.server_uuid!==p.server_uuid||v.database_name!==p.database_name||v.user!==p.user||JSON.stringify(v.role_ids)!==JSON.stringify(p.role_ids)||JSON.stringify(v.grant_ids)!==JSON.stringify(p.grant_ids)||
        v.issued_at!==r.issued_at||v.expires_at!==r.expires_at||v.lease_id!==r.lease_id||await sha(wire)!==r.sha256)
        throw new Error('بصمة التفويض أو نطاقه لا يطابق إثبات القبول؛ لم يُنشأ ملف.');
    return wire;
}
export function openBranchLeaseDialog(){
    const org=owner();
    if(!org)throw new Error('إصدار التفويض متاح لمالك المؤسسة بعد تحقق تثبيت المركز.');
    if(!crypto.subtle)throw new Error('يتطلب الإجراء اتصال HTTPS موثوقًا أو واجهة الخادم المحلية.');
    formDialog({title:'إصدار تفويض تشغيل الفرع دون اتصال',submitLabel:'إصدار التفويض المؤقت',body:
        '<p>اختر إثبات القبول المحلي الأصلي الذي صدّره معالج الفرع (.mrasimaccept). يتحقق خادم المؤسسة من توقيع الإثبات والمرجعية الفعلية وصلاحيات الموظف الحالية.</p>'+
        '<p class="alert-box"><strong>مدة محدودة:</strong> يصل التفويض إلى 24 ساعة كحد أقصى، وقد ينتهي قبلها بحسب صلاحية الإسناد. بعد انقضائه تُمنع الكتابة والتسليم حتى يُعتمد تفويض جديد. إصدار هذا الملف لا يفعّل الفرع عن بُعد.</p>'+
        '<label class="field"><span>ملف إثبات القبول المحلي</span><input type="file" name="acceptance_receipt" accept=".mrasimaccept" required></label>'+
        '<div data-lease-preview aria-live="polite">اختر الإثبات لمعاينته.</div>'+
        '<label class="field"><span>تأكيد إصدار التفويض</span><span><input type="checkbox" name="confirm_lease" required> أؤكد إصدار التفويض المحدود زمنيًا لهذا الفرع والإثبات فقط. أفهم أنه لا يفعّل التشغيل تلقائيًا.</span></label>',
        onSubmit:async(values,form)=>{
            if(!values.confirm_lease)throw new Error('أكد إصدار التفويض المؤقت.');
            const req=await receiptInfo(form.elements.acceptance_receipt.files[0],org);
            const r=await api('branch-lease-issue',{body:{org,receipt_wire:req.wire,confirm_lease:true}});
            let bytes=await verifyLease(r,req,org);
            const content=form.querySelector('.dialog-content');
            content.innerHTML='<p><strong>تم إصدار تفويض مؤقت لهذا الفرع.</strong> لم يتم تفعيل الفرع عن بُعد؛ يجب استيراد الملف والتحقق منه محليًا.</p>'+
                '<p data-lease-expires><strong>انتهاء التفويض:</strong> '+esc(humanTime(r.expires_at))+' '+code(new Date(r.expires_at*1000).toISOString())+'</p>'+
                '<p>تاريخ الإصدار: '+esc(humanTime(r.issued_at))+'</p><p>معرّف الفرع</p>'+code(r.branch)+'<p>معرّف الخادم</p>'+code(r.node)+
                '<label class="field"><span>بصمة ملف التفويض SHA-256</span><input id="lease-output-digest" dir="ltr" readonly value="'+esc(r.sha256)+'"></label>'+
                '<button class="erp-btn" type="button" data-lease-copy="digest">'+icon('copy',16)+' نسخ بصمة الملف</button>'+
                '<p>انقل بصمة الملف مستقلةً إلى جهاز الفرع للتحقق قبل الاستيراد.</p><button type="button" class="btn primary" data-lease-download>'+icon('download',18)+' تنزيل التفويض (.mrasimlease)</button>'+
                '<p role="status" data-lease-message aria-live="polite"></p>';
            const message=content.querySelector('[data-lease-message]');
            content.querySelector('[data-lease-copy="digest"]').onclick=async()=>{
                const input=content.querySelector('#lease-output-digest');try{await navigator.clipboard.writeText(input.value);message.textContent='تم النسخ.';}
                catch{input.focus();input.select();message.textContent='انسخ القيمة المحددة يدويًا.';}
            };
            content.querySelector('[data-lease-download]').onclick=()=>{
                if(!bytes||r.expires_at<=Math.floor(Date.now()/1000)){message.textContent='انتهت صلاحية التفويض. لا يمكن استخدامه.';return;}
                const href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const a=document.createElement('a');a.href=href;a.download=r.filename;document.body.append(a);a.click();a.remove();
                setTimeout(()=>URL.revokeObjectURL(href),1000);message.textContent='تم طلب تنزيل ملف التفويض.';
            };
            form.querySelector('[type=submit]').hidden=true;form.querySelector('.cancel-dialog').textContent='إغلاق';
            document.getElementById('dialog').addEventListener('close',()=>{bytes?.fill(0);bytes=null;},{once:true});return false;
        }});
    const form=document.querySelector('#dialog form'),input=form.elements.acceptance_receipt,confirm=form.elements.confirm_lease,preview=form.querySelector('[data-lease-preview]'),submit=form.querySelector('[type=submit]');
    let seq=0;confirm.disabled=true;submit.disabled=true;
    input.addEventListener('change',async()=>{
        const run=++seq;confirm.checked=false;confirm.disabled=true;submit.disabled=true;preview.textContent='جارٍ معاينة الإثبات…';
        try{const req=await receiptInfo(input.files[0],org);if(run!==seq)return;
            preview.innerHTML='<p>معرّف الفرع</p>'+code(req.p.partition)+'<p>معرّف الخادم</p>'+code(req.p.node)+'<p>تاريخ القبول: '+esc(humanTime(req.p.accepted_at))+'</p><p>بصمة ملف إثبات القبول SHA-256</p>'+code(req.sha256)+'<p>القبول مسجل دون تفعيل. سيعيد المركز التحقق من التوقيع والصلاحيات قبل الإصدار.</p>';
            confirm.disabled=false;submit.disabled=false;
        }catch(error){if(run===seq)preview.textContent=error.message||'تعذر معاينة الإثبات.';}
    });
}
