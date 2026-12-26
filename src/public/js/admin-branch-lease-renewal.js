import {esc,icon,state,api,formDialog} from './shared.js';
import {branchLeaseAvailable,receiptInfo,envelope} from './admin-branch-offline-lease.js';

const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const baseKeys=['v','purpose','org','partition','node','revision','epoch','manifest_sha256','receipt_sha256','seed_sha256','grant_sha256','center_fence_sha256','profile_sha256','server_uuid','database_name','user','role_ids','grant_ids','issued_at','expires_at','lease_id'];
const scopeKeys=['org','partition','node','revision','epoch','seed_sha256','grant_sha256','center_fence_sha256','server_uuid','database_name','user','role_ids','grant_ids'];
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...keys].sort().join('|');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const code=v=>'<code dir="ltr" style="display:block;overflow-wrap:anywhere">'+esc(v)+'</code>';
const human=t=>new Date(t*1000).toLocaleString('ar-YE');
function scope(v,receipt){
    return scopeKeys.every(k=>same(v[k],receipt.p[k]))&&v.receipt_sha256===receipt.sha256&&digest(v.manifest_sha256)&&digest(v.profile_sha256)&&id(v.lease_id)&&
        Number.isInteger(v.issued_at)&&Number.isInteger(v.expires_at)&&v.issued_at>=receipt.p.accepted_at&&v.expires_at>v.issued_at&&v.expires_at-v.issued_at<=86400;
}
async function priorInfo(file,receipt){
    if(!file||!file.name.toLowerCase().endsWith('.mrasimlease')||file.size<1||file.size>32768)throw new Error('اختر ملف التفويض السابق الأصلي (.mrasimlease).');
    const bytes=new Uint8Array(await file.arrayBuffer()),wire=dec.decode(bytes),v=envelope(wire);
    const renewed=v.purpose==='MRASIM_BRANCH_OFFLINE_LEASE_RENEWAL';
    if(!exact(v,renewed?[...baseKeys,'previous_lease_sha256','sequence']:baseKeys)||v.v!==1||(!renewed&&v.purpose!=='MRASIM_BRANCH_OFFLINE_LEASE')||
        (renewed&&(!digest(v.previous_lease_sha256)||!Number.isInteger(v.sequence)||v.sequence<2))||!scope(v,receipt))
        throw new Error('التفويض السابق لا يطابق إثبات القبول ونطاق الموظف والخادم.');
    return {sha256:await sha(bytes),sequence:renewed?v.sequence:1,body:v};
}
async function verify(r,receipt,previousSha,prior){
    const p=receipt.p;
    if(!r||r.state!=='LEASE_RENEWED'||r.remote_activated!==false||r.org!==p.org||r.branch!==p.partition||r.node!==p.node||r.receipt_sha256!==receipt.sha256||r.previous_lease_sha256!==previousSha||
        !digest(r.sha256)||!id(r.lease_id)||!Number.isInteger(r.sequence)||r.sequence<2||!Number.isInteger(r.issued_at)||!Number.isInteger(r.expires_at)||
        r.expires_at<=Math.floor(Date.now()/1000)||r.filename!=='mrasim-offline-lease-'+p.node+'-'+r.sequence+'.mrasimlease'||typeof r.wire!=='string')
        throw new Error('استجابة التجديد لا تطابق التفويض السابق؛ لم يُنشأ ملف.');
    const v=envelope(r.wire),bytes=enc.encode(r.wire);
    if(!exact(v,[...baseKeys,'previous_lease_sha256','sequence'])||v.v!==1||v.purpose!=='MRASIM_BRANCH_OFFLINE_LEASE_RENEWAL'||!scope(v,receipt)||
        v.previous_lease_sha256!==previousSha||v.sequence!==r.sequence||v.issued_at!==r.issued_at||v.expires_at!==r.expires_at||v.lease_id!==r.lease_id||await sha(bytes)!==r.sha256)
        throw new Error('بصمة التفويض المجدد أو نطاقه غير مطابق.');
    if(prior&&(v.sequence!==prior.sequence+1||v.issued_at<=prior.body.issued_at||v.expires_at<=prior.body.expires_at||
        v.manifest_sha256!==prior.body.manifest_sha256||v.profile_sha256!==prior.body.profile_sha256))
        throw new Error('التفويض الجديد لا يتبع الملف السابق مباشرةً أو لا يمتد زمنيًا.');
    return bytes;
}
export function openBranchLeaseRenewalDialog(){
    if(!branchLeaseAvailable())throw new Error('يتطلب التجديد مالك المؤسسة ومركزًا مثبت المرجعية.');
    if(!crypto.subtle)throw new Error('استخدم اتصال HTTPS موثوقًا أو واجهة الخادم المحلية.');
    const org=state.session.org.id;
    formDialog({title:'تجديد تفويض تشغيل فرع دون اتصال',submitLabel:'إصدار التفويض المجدد',body:
        '<p>استخدم ملف إثبات القبول المحلي الأصلي نفسه (.mrasimaccept)، وأحدث تفويض سابق. يمكنك اختيار ملف التفويض السابق لحساب بصمته، أو إدخال بصمته من حالة الخادم المحلي.</p>'+
        '<p class="alert-box"><strong>التجديد منفصل ومحدود:</strong> لا يضيف صلاحيات جديدة، ولا يفعّل الفرع عن بُعد. يتحقق المركز من أحدث بصمة سابقة ونطاق الصلاحيات الحالية؛ مدة التفويض الجديد لا تتجاوز 24 ساعة وقد تكون أقل وفق صلاحية الإسناد.</p>'+
        '<label class="field"><span>إثبات القبول المحلي الأصلي</span><input type="file" name="renewal_receipt" accept=".mrasimaccept" required></label>'+
        '<label class="field"><span>ملف التفويض السابق (اختياري)</span><input type="file" name="previous_lease_file" accept=".mrasimlease"></label>'+
        '<label class="field"><span>بصمة أحدث تفويض سابق SHA-256</span><input name="previous_lease_sha256" dir="ltr" pattern="[a-f0-9]{64}" maxlength="64" required></label>'+
        '<div data-renewal-preview aria-live="polite">أرفق إثبات القبول وأدخل بصمة أحدث تفويض.</div>'+
        '<label class="field"><span>تأكيد التجديد</span><span><input type="checkbox" name="confirm_renewal" required> أؤكد تجديد التفويض نفسه فقط دون إضافة صلاحيات أو تفعيل عن بُعد، وفق حد الصلاحية الزمنية.</span></label>',
        onSubmit:async(values,form)=>{
            if(!values.confirm_renewal||!digest(values.previous_lease_sha256))throw new Error('أكد التجديد وأدخل بصمة أحدث تفويض.');
            const receipt=await receiptInfo(form.elements.renewal_receipt.files[0],org);
            const file=form.elements.previous_lease_file.files[0],prior=file?await priorInfo(file,receipt):null;
            if(prior&&prior.sha256!==values.previous_lease_sha256)throw new Error('البصمة المدخلة لا تطابق ملف التفويض السابق.');
            const r=await api('branch-lease-renew',{body:{org,receipt_wire:receipt.wire,previous_lease_sha256:values.previous_lease_sha256,confirm_renewal:true}});
            let bytes=await verify(r,receipt,values.previous_lease_sha256,prior);
            const content=form.querySelector('.dialog-content');
            content.innerHTML='<p><strong>تم إصدار تفويض مجدد لنطاق الفرع نفسه.</strong> لا يوجد تفعيل عن بُعد؛ استورد الملف الجديد في الخادم المحلي قبل العمل بالتفويض المجدد.</p>'+
                '<p data-renew-sequence>تسلسل التفويض: '+esc(r.sequence)+'</p><p data-renew-expires><strong>انتهاء التفويض الجديد:</strong> '+esc(human(r.expires_at))+' '+code(new Date(r.expires_at*1000).toISOString())+'</p>'+
                '<label class="field"><span>بصمة أحدث تفويض سابق SHA-256</span><input id="renew-predecessor-digest" dir="ltr" readonly value="'+esc(r.previous_lease_sha256)+'"></label>'+
                '<label class="field"><span>بصمة ملف التفويض المجدد SHA-256</span><input id="renew-output-digest" dir="ltr" readonly value="'+esc(r.sha256)+'"></label>'+
                '<button class="erp-btn" type="button" data-renew-copy="digest">'+icon('copy',16)+' نسخ بصمة الملف المجدد</button>'+
                '<p>انقل البصمة الجديدة عبر قناة مستقلة إلى جهاز الفرع للتحقق قبل الاستيراد.</p><button class="btn primary" type="button" data-renew-download>'+icon('download',18)+' تنزيل التفويض المجدد (.mrasimlease)</button>'+
                '<p role="status" data-renew-message aria-live="polite"></p>';
            const message=content.querySelector('[data-renew-message]');
            content.querySelector('[data-renew-copy="digest"]').onclick=async()=>{
                const input=content.querySelector('#renew-output-digest');try{await navigator.clipboard.writeText(input.value);message.textContent='تم النسخ.';}
                catch{input.focus();input.select();message.textContent='انسخ القيمة المحددة يدوياً.';}
            };
            content.querySelector('[data-renew-download]').onclick=()=>{
                if(!bytes||r.expires_at<=Math.floor(Date.now()/1000)){message.textContent='انتهت صلاحية التفويض المجدد.';return;}
                const href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const a=document.createElement('a');a.href=href;a.download=r.filename;document.body.append(a);a.click();a.remove();
                setTimeout(()=>URL.revokeObjectURL(href),1000);message.textContent='تم طلب تنزيل الملف المجدد.';
            };
            form.querySelector('[type=submit]').hidden=true;form.querySelector('.cancel-dialog').textContent='إغلاق';
            document.getElementById('dialog').addEventListener('close',()=>{bytes?.fill(0);bytes=null;},{once:true});return false;
        }});
    const form=document.querySelector('#dialog form'),receiptInput=form.elements.renewal_receipt,priorInput=form.elements.previous_lease_file,hash=form.elements.previous_lease_sha256,confirm=form.elements.confirm_renewal,preview=form.querySelector('[data-renewal-preview]'),submit=form.querySelector('[type=submit]');
    let seq=0;
    const refresh=async(fillDigest=false)=>{
        const run=++seq;confirm.checked=false;confirm.disabled=true;submit.disabled=true;
        preview.textContent='جارٍ معاينة إثبات القبول والتفويض السابق…';
        try{
            if(!receiptInput.files[0]){preview.textContent='أرفق إثبات القبول الأصلي أولًا.';return;}
            const receipt=await receiptInfo(receiptInput.files[0],org),prior=priorInput.files[0]?await priorInfo(priorInput.files[0],receipt):null;
            if(seq!==run)return;
            if(prior&&(fillDigest||!hash.value))hash.value=prior.sha256;
            const match=digest(hash.value)&&(!prior||hash.value===prior.sha256);
            preview.innerHTML='<p>معرّف الفرع</p>'+code(receipt.p.partition)+'<p>معرّف الخادم</p>'+code(receipt.p.node)+'<p>بصمة إثبات القبول الأصلي SHA-256</p>'+code(receipt.sha256)+
                (prior?'<p>تسلسل الملف السابق: '+esc(prior.sequence)+' — انتهاء صلاحيته: '+esc(human(prior.body.expires_at))+'</p><p>بصمة الملف السابق المحسوبة</p>'+code(prior.sha256):'<p>سيطابق المركز البصمة المدخلة مع أحدث تفويض مسجل فعليًا.</p>')+
                (!match?'<p class="alert-box">أدخل بصمة أحدث تفويض سابق مطابقة للملف المختار (إن وجد).</p>':'<p>يتحقق المركز مجددًا من أحدث سلسلة التفويض ونطاق الصلاحيات الحالية.</p>');
            confirm.disabled=!match;submit.disabled=!match;
        }catch(error){if(seq===run)preview.textContent=error.message||'تعذر معاينة الملفات.';}
    };
    receiptInput.addEventListener('change',()=>refresh(true));priorInput.addEventListener('change',()=>refresh(true));hash.addEventListener('input',()=>refresh(false));
    confirm.disabled=true;submit.disabled=true;
}
