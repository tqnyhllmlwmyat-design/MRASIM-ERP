import {esc,icon,state,api,formDialog,notify} from './shared.js';

const validId=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
const validDigest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const hex=bytes=>Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');
const sha=async bytes=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));

/** Central owner can select only a registered, inactive node for a direct
 * active branch. This is a presentation filter: server repeats all checks. */
function stagedNodes(){
    const org=state.session.org?.id;
    const branches=Array.isArray(state.data.branches)?state.data.branches:[];
    const status=state.data.branch_sync;
    if(!validId(org)||!state.session.permissions?.includes('*')||!state.session.units?.includes(org)||
        state.data.platform?.database!=='MySQL'||status?.runtime_active!==false||!Array.isArray(status.nodes))return [];
    return status.nodes.filter(n=>validId(n.node)&&validId(n.branch)&&n.state==='STAGED'&&
        n.write_authority===false&&n.replication_enabled===false&&branches.some(b=>b.id===n.branch&&b.parent_id===org&&b.unit_kind==='BRANCH'&&b.state==='ACTIVE'));
}
export const branchSeedAvailable=()=>stagedNodes().length>0;

async function verifyResult(result,org,selected){
    if(!result||result.org!==org||result.branch!==selected.branch||result.recipient_node!==selected.node||
        result.write_authority!==false||result.replication_enabled!==false||
        !validDigest(result.sha256)||!validDigest(result.root_key_sha256)||!Number.isInteger(result.expires_at)||
        result.expires_at<=Math.floor(Date.now()/1000)||typeof result.wire!=='string'||!result.wire.length||
        result.wire.length>524288||typeof result.root_public_key!=='string')
        throw new Error('استجابة حزمة التهيئة غير مطابقة. لم يُنشأ أي ملف.');
    let key;
    try{const raw=atob(result.root_public_key);if(raw.length!==32||btoa(raw)!==result.root_public_key)throw new Error();key=Uint8Array.from(raw,c=>c.charCodeAt(0));}
    catch{throw new Error('صيغة المفتاح العام غير صالحة.');}
    const bytes=new TextEncoder().encode(result.wire);
    if(bytes.length>524288||await sha(bytes)!==result.sha256||await sha(key)!==result.root_key_sha256)
        throw new Error('فشل التحقق من بصمة ملف التهيئة أو مفتاح التوقيع؛ لم يتم التنزيل.');
    return bytes;
}
function resultField(id,title,value,name){
    return '<label class="field"><span>'+esc(title)+'</span><input id="'+id+'" dir="ltr" readonly value="'+esc(value)+'"></label>'+
        '<button type="button" class="erp-btn" data-seed-copy="'+name+'">'+icon('copy',16)+' نسخ '+esc(title)+'</button>';
}
export function openBranchSeedDialog(){
    const nodes=stagedNodes(),org=state.session.org?.id;
    if(!nodes.length)throw new Error('سجّل هوية خادم فرع مستقل أولاً من إعدادات نمط التشغيل.');
    if(!crypto.subtle)throw new Error('استخدم اتصال HTTPS موثوقاً أو واجهة الخادم المحلية للتحقق من البصمات.');
    const choices=nodes.map(n=>'<option value="'+esc(n.node)+'">'+esc(n.branch_name||n.branch)+' · '+esc(n.node)+'</option>').join('');
    formDialog({title:'تصدير حزمة تهيئة فرع جديد',submitLabel:'إنشاء حزمة التهيئة',body:
        '<p>هذه حزمة بيانات تعريف أولية لفرع جديد فارغ فقط. لا تُستخدم لنقل بيانات العمل أو الحسابات القديمة. التصدير لا يفعّل الكتابة أو المزامنة ولا ينقل كلمات المرور.</p>'+
        '<div class="form-grid erp-form-grid"><label class="field"><span>معرّف المؤسسة</span><input dir="ltr" readonly value="'+esc(org)+'"></label>'+
        '<label class="field"><span>الفرع والخادم المسجل</span><select name="seed_node" required>'+choices+'</select></label></div>'+
        '<label class="field"><span>تأكيد التهيئة الجديدة</span><span><input type="checkbox" name="confirm_fresh_only" required> أؤكد أن المصدر جديد وخالٍ من سجلات العمل، والوجهة قاعدة جديدة فارغة. أفهم أن الحزمة لا تمنح صلاحية تشغيل.</span></label>',
        onSubmit:async(values,form)=>{
            const selected=nodes.find(n=>n.node===values.seed_node);
            if(!selected||!values.confirm_fresh_only)throw new Error('حدد الخادم وأكد التهيئة الجديدة أولاً.');
            const result=await api('branch-seed-export',{body:{org,branch:selected.branch,node:selected.node,confirm_fresh_only:true}});
            let bytes=await verifyResult(result,org,selected);
            const content=form.querySelector('.dialog-content');
            const filename='mrasim-branch-fresh-'+selected.branch+'-'+selected.node+'.mrasimseed';
            content.innerHTML='<p><strong>تم تجهيز حزمة مشفّرة وموقعة لخادم الفرع المحدد فقط.</strong> لم تُفعَّل الكتابة أو المزامنة.</p>'+
                '<p>انتهاء الصلاحية: '+esc(new Date(result.expires_at*1000).toLocaleString('ar-YE'))+'</p>'+
                '<p>نزّل الملف وانقل بصمة الملف ومفتاح التوقيع العام وبصمته عبر قناة موثوقة مستقلة إلى معالج الفرع. لا تشارك أي مفتاح خاص.</p>'+
                resultField('branch-seed-digest','بصمة الملف SHA-256',result.sha256,'digest')+
                resultField('branch-seed-root-key','مفتاح التوقيع العام',result.root_public_key,'root-key')+
                resultField('branch-seed-fingerprint','بصمة مفتاح التوقيع SHA-256',result.root_key_sha256,'fingerprint')+
                '<p><button type="button" class="btn primary" data-seed-download>'+icon('download',18)+' تنزيل حزمة التهيئة (.mrasimseed)</button></p>'+
                '<p role="status" data-seed-message aria-live="polite"></p><div class="form-error" role="alert" hidden></div>';
            const labels={'digest':'branch-seed-digest','root-key':'branch-seed-root-key','fingerprint':'branch-seed-fingerprint'};
            const message=content.querySelector('[data-seed-message]');
            for(const button of content.querySelectorAll('[data-seed-copy]'))button.onclick=async()=>{
                const input=content.querySelector('#'+labels[button.dataset.seedCopy]);
                try{await navigator.clipboard.writeText(input.value);message.textContent='تم النسخ.';}
                catch{input.focus();input.select();message.textContent='تعذر النسخ التلقائي. انسخ القيمة المحددة يدوياً.';}
            };
            const download=content.querySelector('[data-seed-download]');
            download.onclick=()=>{
                if(!bytes||result.expires_at<=Math.floor(Date.now()/1000)){message.textContent='انتهت صلاحية الحزمة. أغلق النافذة وصدّر حزمة جديدة.';return;}
                const href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
                const a=document.createElement('a');a.href=href;a.download=filename;document.body.append(a);a.click();a.remove();
                setTimeout(()=>URL.revokeObjectURL(href),1000);message.textContent='تم طلب تنزيل الملف الموثق.';
            };
            form.querySelector('[type=submit]').hidden=true;
            form.querySelector('.cancel-dialog').textContent='إغلاق';
            document.getElementById('dialog').addEventListener('close',()=>{if(bytes){bytes.fill(0);bytes=null;}download.onclick=null;},{once:true});
            notify('حزمة التهيئة جاهزة للتنزيل، دون أي تفعيل.');
            return false;
        }});
}
