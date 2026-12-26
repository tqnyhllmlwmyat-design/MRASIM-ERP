import {esc,icon,state,api,formDialog,notify} from './shared.js';

const validId=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const validDigest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const MAX=32768;
const hex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
const sha=async bytes=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
const seconds=()=>Math.floor(Date.now()/1000);
const fields=(v,names)=>v&&typeof v==='object'&&!Array.isArray(v)&&JSON.stringify(Object.keys(v).sort())===JSON.stringify([...names].sort());
const ids=v=>Array.isArray(v)&&v.length>0&&v.length<=128&&v.every(validId)&&new Set(v).size===v.length&&JSON.stringify(v)===JSON.stringify([...v].sort());
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function stagedNodes(){
    const org=state.session.org?.id;
    const branches=Array.isArray(state.data.branches)?state.data.branches:[];
    const status=state.data.branch_sync;
    if(!validId(org)||!state.session.permissions?.includes('*')||!state.session.units?.includes(org)||
        state.data.platform?.database!=='MySQL'||status?.runtime_active!==false||!Array.isArray(status.nodes))return [];
    return status.nodes.filter(n=>validId(n.node)&&validId(n.branch)&&n.state==='STAGED'&&
        n.write_authority===false&&n.replication_enabled===false&&branches.some(b=>b.id===n.branch&&b.parent_id===org&&b.unit_kind==='BRANCH'&&b.state==='ACTIVE'));
}
export const branchCredentialAvailable=()=>stagedNodes().length>0;
function base64Bytes(value){
    if(typeof value!=='string'||!value.length)throw new Error('ترميز الملف غير صالح.');
    let binary;
    try{binary=atob(value);}catch{throw new Error('ترميز الملف غير صالح.');}
    if(btoa(binary)!==value)throw new Error('ترميز الملف غير صالح.');
    return Uint8Array.from(binary,c=>c.charCodeAt(0));
}
function parseFrame(wire){
    let frame,body;
    try{
        frame=JSON.parse(wire);
        if(!fields(frame,['body','sig'])||base64Bytes(frame.sig).length!==64)throw new Error();
        body=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(base64Bytes(frame.body)));
    }catch{throw new Error('ملف التحدي أو التفويض ليس بصيغة موقعة صالحة.');}
    return {frame,body};
}
async function readChallenge(file,org,selected){
    if(!(file instanceof File)||!file.name.toLowerCase().endsWith('.mrasimchallenge')||file.size<1||file.size>MAX)
        throw new Error('اختر ملف تحدي الخادم بصيغة .mrasimchallenge وبحجم لا يتجاوز 32 كيلوبايت.');
    let bytes,wire;
    try{bytes=new Uint8Array(await file.arrayBuffer());wire=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}
    catch{throw new Error('تعذر قراءة الملف النصي الموقّع.');}
    const {frame,body}=parseFrame(wire);
    if(!fields(body,['v','purpose','org','branch','node','seed_sha256','user','role_ids','grant_ids','username','challenge','issued_at','expires_at'])||
        body.v!==1||body.purpose!=='MRASIM_BRANCH_LOCAL_CREDENTIAL_AUTHORIZATION'||body.org!==org||
        body.branch!==selected.branch||body.node!==selected.node||!validDigest(body.seed_sha256)||!validId(body.user)||
        !ids(body.role_ids)||!ids(body.grant_ids)||typeof body.username!=='string'||!(/^[a-z0-9][a-z0-9_.-]{2,63}$/).test(body.username)||
        !validDigest(body.challenge)||!Number.isInteger(body.issued_at)||!Number.isInteger(body.expires_at)||
        body.issued_at>seconds()||body.expires_at<=seconds()||body.expires_at<=body.issued_at||body.expires_at-body.issued_at>300)
        throw new Error('التحدي لا يطابق المؤسسة أو الخادم المحدد، أو أن صلاحيته انتهت.');
    return {wire,frame,body,sha256:await sha(bytes)};
}
function labelValue(title,value,dir='ltr'){
    return '<div><dt>'+esc(title)+'</dt><dd dir="'+dir+'"><code style="white-space:normal;overflow-wrap:anywhere">'+esc(value)+'</code></dd></div>';
}
function previewHTML(parsed,selected){
    const v=parsed.body;
    const user=(state.data.users||[]).find(u=>u.id===v.user);
    const roles=Array.isArray(state.data.roles)?state.data.roles:[];
    return '<p><strong>معاينة محتوى الملف قبل التوقيع.</strong> يتحقق الخادم من توقيع الجهاز المسجل والتهيئة السابقة والأدوار الحالية قبل إصدار التفويض.</p>'
        +'<dl class="erp-facts">'+labelValue('الفرع',selected.branch_name||selected.branch,'rtl')+labelValue('معرّف خادم الفرع',v.node)
        +(user?labelValue('الموظف المسجل',user.display_name,'rtl'):'')+labelValue('معرّف الموظف',v.user)+labelValue('اسم الدخول المحلي',v.username)
        +v.role_ids.map(id=>labelValue('الدور '+(roles.find(r=>r.id===id)?.label||''),id)).join('')
        +v.grant_ids.map(id=>labelValue('معرّف التفويض الوظيفي',id)).join('')
        +labelValue('بصمة حزمة التهيئة',v.seed_sha256)+labelValue('بصمة ملف التحدي SHA-256',parsed.sha256)
        +labelValue('انتهاء الصلاحية',new Date(v.expires_at*1000).toLocaleString('ar-YE'),'rtl')+'</dl>';
}
async function verifyResult(result,parsed){
    const v=parsed.body;
    if(!result||result.state!=='CREDENTIAL_AUTHORIZED'||result.login_enabled!==false||
        !['org','branch','node','seed_sha256','user','username','expires_at'].every(k=>result[k]===v[k])||
        !same(result.role_ids,v.role_ids)||!same(result.grant_ids,v.grant_ids)||!validDigest(result.sha256)||
        typeof result.wire!=='string'||!result.wire.length||result.wire.length>MAX||result.expires_at<=seconds())
        throw new Error('استجابة التفويض غير مطابقة. لم يتم إنشاء ملف.');
    const {frame}=parseFrame(result.wire);
    // The root must sign *exactly* the node's original body bytes.
    if(frame.body!==parsed.frame.body)throw new Error('محتوى التفويض الموقّع لا يطابق التحدي الأصلي.');
    const bytes=new TextEncoder().encode(result.wire);
    if(bytes.length>MAX||await sha(bytes)!==result.sha256)throw new Error('فشل التحقق من بصمة ملف التفويض، ولم يتم التنزيل.');
    return bytes;
}
export function openBranchCredentialDialog(){
    const nodes=stagedNodes(),org=state.session.org?.id;
    if(!nodes.length)throw new Error('سجّل هوية خادم فرع مستقل أولاً.');
    if(!globalThis.crypto?.subtle)throw new Error('استخدم اتصال HTTPS موثوقاً أو الخادم المحلي للتحقق من البصمات.');
    let reviewed=null,generation=0,resultBytes=null;
    const options='<option value="">اختر خادم الفرع المسجل</option>'+nodes.map(n=>'<option value="'+esc(n.node)+'">'+esc(n.branch_name||n.branch)+' · '+esc(n.node)+'</option>').join('');
    formDialog({title:'اعتماد طلب بيانات دخول فرع',submitLabel:'توقيع طلب بيانات الدخول',body:
        '<p>استورد ملف التحدي الذي أنشأه خادم الفرع بعد استيراد حزمة التهيئة. هذا الاعتماد لا يفعّل تسجيل الدخول أو الصلاحيات أو المزامنة، ولا تُرسل أي كلمة مرور إلى هذا الخادم.</p>'
        +'<label class="field"><span>الفرع والخادم المسجل</span><select name="credential_node" required>'+options+'</select></label>'
        +'<label class="field"><span>ملف التحدي (.mrasimchallenge)</span><input type="file" name="credential_file" accept=".mrasimchallenge" required></label>'
        +'<div data-credential-preview aria-live="polite"></div><p data-credential-preview-error role="alert" class="form-error" hidden></p>'
        +'<label class="field"><span>تأكيد الاعتماد</span><span><input type="checkbox" name="confirm_local_credential" required disabled> راجعت هوية الموظف والدور والتفويض والفرع، وأوافق على توقيع هذا الطلب المحدد فقط دون تفعيل الدخول.</span></label>',
        onSubmit:async(values,form)=>{
            const selected=nodes.find(n=>n.node===values.credential_node);
            if(!selected||!reviewed||reviewed.body.node!==selected.node||!values.confirm_local_credential)throw new Error('راجع التحدي وحدد الخادم ثم أكد الاعتماد.');
            const parsed=await readChallenge(values.credential_file,org,selected);
            if(parsed.sha256!==reviewed.sha256||parsed.frame.body!==reviewed.frame.body)throw new Error('تغير ملف التحدي بعد المعاينة. أعد المراجعة.');
            const result=await api('branch-credential-authorize',{body:{org,challenge_wire:parsed.wire,confirm_local_credential:true}});
            resultBytes=await verifyResult(result,parsed);
            reviewed=null;
            const content=form.querySelector('.dialog-content');
            const filename='mrasim-branch-credential-'+parsed.body.user+'.mrasimcred';
            content.innerHTML='<p><strong>تم توقيع طلب بيانات الدخول المحدد.</strong> لم يتم تفعيل الدخول أو صلاحيات الفرع أو المزامنة.</p>'
                +'<p>انتهاء صلاحية استخدام التفويض: '+esc(new Date(result.expires_at*1000).toLocaleString('ar-YE'))+'</p>'
                +'<p>نزّل هذا الملف وأرسل بصمته بصورة مستقلة إلى خادم الفرع ليتحقق منه. تُحدّد كلمة المرور على خادم الفرع فقط.</p>'
                +'<label class="field"><span>بصمة ملف التفويض SHA-256</span><input id="branch-credential-digest" readonly dir="ltr" value="'+esc(result.sha256)+'"></label>'
                +'<button type="button" class="erp-btn" data-credential-copy>'+icon('copy',16)+' نسخ البصمة</button>'
                +'<p><button type="button" class="btn primary" data-credential-download>'+icon('download',18)+' تنزيل ملف التفويض (.mrasimcred)</button></p>'
                +'<p data-credential-result-message aria-live="polite" role="status"></p><div class="form-error" role="alert" hidden></div>';
            const message=content.querySelector('[data-credential-result-message]'),copy=content.querySelector('[data-credential-copy]'),download=content.querySelector('[data-credential-download]');
            copy.onclick=async()=>{
                const field=content.querySelector('#branch-credential-digest');
                try{await navigator.clipboard.writeText(field.value);message.textContent='تم نسخ البصمة.';}
                catch{field.focus();field.select();message.textContent='انسخ القيمة المحددة يدوياً.';}
            };
            download.onclick=()=>{
                if(!resultBytes||result.expires_at<=seconds()){message.textContent='انتهت صلاحية التفويض. اطلب تحدياً جديداً من خادم الفرع.';return;}
                const href=URL.createObjectURL(new Blob([resultBytes],{type:'application/octet-stream'}));
                const a=document.createElement('a');a.href=href;a.download=filename;document.body.append(a);a.click();a.remove();
                setTimeout(()=>URL.revokeObjectURL(href),1000);message.textContent='تم طلب تنزيل ملف التفويض الموثّق.';
            };
            form.querySelector('[type=submit]').hidden=true;form.querySelector('.cancel-dialog').textContent='إغلاق';
            document.getElementById('dialog').addEventListener('close',()=>{download.onclick=null;copy.onclick=null;},{once:true});
            notify('التفويض الموقّع جاهز للتنزيل. لم يُفعّل الدخول.');
            return false;
        }});
    const dialog=document.getElementById('dialog'),form=dialog.querySelector('form');
    const file=form.querySelector('input[name=credential_file]'),node=form.querySelector('select[name=credential_node]');
    const preview=form.querySelector('[data-credential-preview]'),err=form.querySelector('[data-credential-preview-error]');
    const confirm=form.querySelector('input[name=confirm_local_credential]'),submit=form.querySelector('[type=submit]');
    submit.disabled=true;
    async function refresh(){
        const current=++generation;reviewed=null;confirm.checked=false;confirm.disabled=true;submit.disabled=true;preview.innerHTML='';err.hidden=true;
        const selected=nodes.find(n=>n.node===node.value);
        if(!selected||!file.files?.length)return;
        try{
            const parsed=await readChallenge(file.files[0],org,selected);
            if(current!==generation||!dialog.open)return;
            reviewed=parsed;preview.innerHTML=previewHTML(parsed,selected);confirm.disabled=false;
        }catch(e){
            if(current!==generation||!dialog.open)return;
            err.textContent=e.message;err.hidden=false;
        }
    }
    file.addEventListener('change',refresh);node.addEventListener('change',refresh);
    confirm.addEventListener('change',()=>{submit.disabled=!(reviewed&&confirm.checked);});
    dialog.addEventListener('close',()=>{generation++;reviewed=null;if(resultBytes){resultBytes.fill(0);resultBytes=null;}},{once:true});
}
