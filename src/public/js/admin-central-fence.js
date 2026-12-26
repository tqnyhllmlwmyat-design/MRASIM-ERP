import {esc,icon,state,api,formDialog,notify,rerender} from './shared.js';

const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const physical=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const dbName=v=>typeof v==='string'&&/^[a-zA-Z0-9_]{1,64}$/.test(v);
const bytesHex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
const sha=async bytes=>bytesHex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
function exact(v,keys){return v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...keys].sort().join('|');}
function parse(raw,max){
    if(typeof raw!=='string'||!raw.length||enc.encode(raw).length>max)throw new Error('حجم الملف غير صالح.');
    let obj;try{obj=JSON.parse(raw);}catch{throw new Error('الملف ليس مستندًا صالحًا.');}
    if(!obj||typeof obj!=='object'||Array.isArray(obj)||JSON.stringify(obj)!==raw)throw new Error('الملف ليس بالصيغة الموقعة الأصلية. لا تعدّله أو تعيد حفظه.');
    return obj;
}
function binary(v,max){
    if(typeof v!=='string'||v.length>4*Math.ceil(max/3))throw new Error('ترميز الملف غير صالح.');
    const raw=atob(v);if(!raw.length||raw.length>max||btoa(raw)!==v)throw new Error('ترميز الملف غير صالح.');
    return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
async function checkSignature(body,sig,publicKey){
    const pub=binary(publicKey,32),signature=binary(sig,64);
    if(pub.length!==32||signature.length!==64)throw new Error('مفتاح أو توقيع الفرع غير صالح.');
    let key;try{key=await crypto.subtle.importKey('raw',pub,{name:'Ed25519'},false,['verify']);}
    catch{throw new Error('استخدم متصفحًا حديثًا يدعم تحقق توقيع Ed25519.');}
    if(!await crypto.subtle.verify({name:'Ed25519'},key,signature,body))throw new Error('توقيع ملف خادم الفرع غير صالح.');
}
async function read(file,max,suffix){
    if(!file||typeof file.name!=='string'||!file.name.toLowerCase().endsWith(suffix)||file.size<1||file.size>max)throw new Error('اختر الملف الأصلي بصيغة '+suffix+' والحجم المسموح.');
    const raw=dec.decode(await file.arrayBuffer());parse(raw,max);return raw;
}
function ownerOrg(){
    const org=state.session.org?.id;
    return id(org)&&state.session.permissions?.includes('*')&&state.session.units?.includes(org)&&state.data.platform?.database==='MySQL'?org:null;
}
export const centralFenceControlsAvailable=()=>ownerOrg()!==null;
function registered(){
    const org=ownerOrg(),status=state.data.branch_sync,branches=Array.isArray(state.data.branches)?state.data.branches:[];
    if(!org||!Array.isArray(status?.nodes))return [];
    const active=branches.filter(b=>b.unit_kind==='BRANCH'&&b.state==='ACTIVE'&&b.parent_id===org);
    const rows=status.nodes.filter(n=>id(n.node)&&id(n.branch)&&n.state==='STAGED'&&n.write_authority===false&&n.replication_enabled===false&&active.some(b=>b.id===n.branch));
    if(rows.length!==active.length||rows.length!==status.nodes.length||new Set(rows.map(n=>n.node)).size!==rows.length||new Set(rows.map(n=>n.branch)).size!==rows.length||rows.length>128)return [];
    return rows;
}
function selection(){
    const org=ownerOrg(),nodes=registered();
    if(!org||!nodes.length)throw new Error('هذا الإجراء متاح لمالك المؤسسة. سجّل هوية واحدة لكل فرع مباشر ونشط أولًا.');
    if(!crypto.subtle)throw new Error('يتطلب الإجراء اتصال HTTPS موثوقًا أو واجهة الخادم المحلية.');
    return {org,nodes};
}
function isFenced(org){
    return state.centralFenceConfirmation?.org===org||state.data.branch_sync?.mode==='CENTRAL_FENCED'||state.data.branch_sync?.central_fenced===true;
}
function branchRow(nodes,branch,node){
    const n=nodes.find(v=>v.branch===branch&&v.node===node);
    if(!n)throw new Error('الملف لا يطابق أحد الخوادم المسجلة لهذه المؤسسة.');
    return n;
}
async function requestInfo(raw,org,nodes){
    const frame=parse(raw,65536);
    if(!exact(frame,['body','sig']))throw new Error('غلاف طلب الربط غير صالح.');
    const body=binary(frame.body,16384),v=parse(dec.decode(body),16384);
    if(!exact(v,['v','purpose','org','branch','node','node_public_key','root_key_sha256','seed_sha256','server_uuid','database_name','issued_at','expires_at','request_id'])||
        v.v!==1||v.purpose!=='MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST'||v.org!==org||!id(v.branch)||!id(v.node)||!id(v.request_id)||
        !physical(v.server_uuid)||!dbName(v.database_name)||!digest(v.root_key_sha256)||!digest(v.seed_sha256)||!Number.isInteger(v.issued_at)||!Number.isInteger(v.expires_at)||
        v.expires_at<=Math.floor(Date.now()/1000)||v.issued_at>Math.floor(Date.now()/1000)+60)
        throw new Error('طلب الربط غير مطابق أو انتهت صلاحيته.');
    const n=branchRow(nodes,v.branch,v.node);
    await checkSignature(body,frame.sig,v.node_public_key);
    return {raw,branch:v.branch,node:v.node,branch_name:n.branch_name,server_uuid:v.server_uuid,database_name:v.database_name,seed_sha256:v.seed_sha256};
}
async function proofInfo(raw,org,nodes){
    const f=parse(raw,65536);
    if(!exact(f,['bindingWire','summary','summarySha256'])||!digest(f.summarySha256)||await sha(enc.encode(JSON.stringify(f.summary)))!==f.summarySha256)throw new Error('ملخص إثبات الربط لا يطابق بصمته.');
    const frame=parse(f.bindingWire,16384);
    if(!exact(frame,['body','issuer_sig','node_sig'])||binary(frame.issuer_sig,64).length!==64)throw new Error('إثبات الربط الموقّع غير صالح.');
    const body=binary(frame.body,16384),v=parse(dec.decode(body),16384),s=f.summary;
    const keys=['state','write_authority','replication_enabled','org','revision','node','partition','epoch','server_uuid','database_name','organization_key_sha256','node_key_sha256','manifest_sha256','binding_sha256','previous_binding_sha256'];
    if(!exact(v,['v','purpose','org','revision','node','partition','epoch','node_public_key','server_uuid','database_name','manifest_sha256','previous_binding_sha256','state','write_authority','replication_enabled'])||
        v.v!==1||v.purpose!=='MRASIM_BRANCH_AUTHORITY_STAGE'||v.org!==org||v.state!=='STAGED'||v.write_authority!==false||v.replication_enabled!==false||v.revision!==1||v.epoch!==1||
        !id(v.node)||!id(v.partition)||!physical(v.server_uuid)||!dbName(v.database_name)||!digest(v.manifest_sha256)||v.previous_binding_sha256!==null||!exact(s,keys)||
        s.state!=='STAGED'||s.write_authority!==false||s.replication_enabled!==false||s.org!==org||s.revision!==v.revision||s.node!==v.node||s.partition!==v.partition||s.epoch!==v.epoch||
        s.server_uuid!==v.server_uuid||s.database_name!==v.database_name||s.manifest_sha256!==v.manifest_sha256||s.previous_binding_sha256!==null||
        !digest(s.organization_key_sha256)||s.node_key_sha256!==await sha(binary(v.node_public_key,32))||s.binding_sha256!==await sha(enc.encode(f.bindingWire)))
        throw new Error('إثبات الربط لا يطابق بيانات الخادم والملخص الموثّق.');
    const n=branchRow(nodes,v.partition,v.node);await checkSignature(body,frame.node_sig,v.node_public_key);
    return {raw,branch:v.partition,node:v.node,branch_name:n.branch_name,server_uuid:v.server_uuid,database_name:v.database_name,manifest_sha256:v.manifest_sha256};
}
function code(v){return '<code dir="ltr" style="display:block;overflow-wrap:anywhere">'+esc(v)+'</code>';}
function previewInfo(v){return '<p><strong>'+esc(v.branch_name||v.branch)+'</strong></p><p>معرّف الفرع</p>'+code(v.branch)+'<p>معرّف الخادم</p>'+code(v.node)+'<p>هوية قاعدة البيانات الفعلية</p>'+code(v.server_uuid)+code(v.database_name);}
function previewError(el,error){el.textContent=error?.message||'تعذر قراءة الملف.';}
function checkField(name,label){return '<label class="field"><span>تأكيد صريح</span><span><input type="checkbox" name="'+name+'" required> '+esc(label)+'</span></label>';}
function field(idValue,title,value,key){return '<label class="field"><span>'+esc(title)+'</span><input id="'+idValue+'" dir="ltr" readonly value="'+esc(value)+'"></label><button type="button" class="erp-btn" data-center-copy="'+key+'">'+icon('copy',16)+' نسخ '+esc(title)+'</button>';}
function installCopies(content,mapping){
    const message=content.querySelector('[data-center-message]');
    for(const b of content.querySelectorAll('[data-center-copy]'))b.onclick=async()=>{
        const input=content.querySelector('#'+mapping[b.dataset.centerCopy]);
        try{await navigator.clipboard.writeText(input.value);message.textContent='تم النسخ.';}
        catch{input.focus();input.select();message.textContent='انسخ القيمة المحددة يدويًا.';}
    };
}
function enableDownload(content,button,bytes,filename){
    const message=content.querySelector('[data-center-message]');let payload=bytes;
    button.onclick=()=>{if(!payload)return;const href=URL.createObjectURL(new Blob([payload],{type:'application/octet-stream'}));const a=document.createElement('a');
        a.href=href;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);message.textContent='تم طلب تنزيل الملف الموقّع.';};
    document.getElementById('dialog').addEventListener('close',()=>{payload?.fill(0);payload=null;button.onclick=null;},{once:true});
}
function keepResult(form){form.querySelector('[type=submit]').hidden=true;form.querySelector('.cancel-dialog').textContent='إغلاق';}
function nextDialog(open){const d=document.getElementById('dialog');d.close();setTimeout(()=>{try{open();}catch(error){notify(error.message,'error');}},0);}
async function issued(r,n,stateName,packageKeys){
    if(!r||r.state!==stateName||r.node!==n.node||r.branch!==n.branch||!digest(r.sha256)||typeof r.wire!=='string')throw new Error('استجابة الإصدار لا تطابق خادم الفرع.');
    const bytes=enc.encode(r.wire),pkg=parse(r.wire,131072);
    if(!exact(pkg,packageKeys)||Object.values(pkg).some(v=>typeof v!=='string')||await sha(bytes)!==r.sha256)throw new Error('بصمة الحزمة أو بنيتها غير مطابقة. لم يُنشأ ملف.');
    return bytes;
}
export function openBranchBindingDialog(){
    const {org,nodes}=selection();
    if(isFenced(org))throw new Error('المركز مثبت بالفعل. لا تُصدر طلبات ربط جديدة دون مسار مراجعة منفصل.');
    formDialog({title:'إصدار حزمة الربط الفعلي لخادم الفرع',submitLabel:'إصدار حزمة الربط',body:
        '<p>اختر طلب الربط الموقّع (.mrasimbindrequest) الذي صدّره خادم الفرع بعد استيراد التهيئة. يعاين معرّف قاعدة البيانات والخادم؛ يتحقق خادم المؤسسة من مرجعية الطلب المسجلة. إصدار الربط لا يفعّل الفرع أو المزامنة.</p>'+
        '<label class="field"><span>طلب الربط الفعلي</span><input type="file" name="binding_request" accept=".mrasimbindrequest" required></label>'+
        '<div data-binding-preview aria-live="polite">اختر الملف لمعاينته.</div>'+
        checkField('confirm_binding','أؤكد مطابقة الفرع والخادم وقاعدة البيانات، وإصدار الربط المعلق فقط.'),
        onSubmit:async(values,form)=>{
            if(!values.confirm_binding)throw new Error('أكد إصدار الربط المعلق.');
            const req=await requestInfo(await read(form.elements.binding_request.files[0],32768,'.mrasimbindrequest'),org,nodes);
            const result=await api('branch-binding-issue',{body:{org,request_wire:req.raw,confirm_binding:true}});
            const bytes=await issued(result,req,'BINDING_ISSUED_NOT_ACTIVE',['manifestWire','localBindingIssuerWire']);
            const content=form.querySelector('.dialog-content');
            content.innerHTML='<p><strong>تم إصدار الربط المعلق لهذا الفرع فقط.</strong> أعد الملف إلى معالج الفرع ليوقّع إثبات الربط الفعلي. لا توجد صلاحية كتابة أو تفعيل مزامنة.</p>'+previewInfo(req)+
                field('binding-output-digest','بصمة ملف الربط SHA-256',result.sha256,'digest')+
                '<p><button class="btn primary" type="button" data-binding-download>'+icon('download',18)+' تنزيل حزمة الربط (.mrasimbinding)</button></p><p role="status" data-center-message></p><div class="form-error" hidden></div>';
            installCopies(content,{digest:'binding-output-digest'});enableDownload(content,content.querySelector('[data-binding-download]'),bytes,'mrasim-binding-'+req.branch+'-'+req.node+'.mrasimbinding');
            keepResult(form);return false;
        }});
    const dialog=document.getElementById('dialog'),form=dialog.querySelector('form'),input=form.elements.binding_request,confirm=form.elements.confirm_binding,preview=form.querySelector('[data-binding-preview]'),submit=form.querySelector('[type=submit]');
    confirm.disabled=true;submit.disabled=true;let seq=0;
    input.addEventListener('change',async()=>{
        const run=++seq;confirm.checked=false;confirm.disabled=true;submit.disabled=true;preview.textContent='جارٍ التحقق من الطلب…';
        try{const v=await requestInfo(await read(input.files[0],32768,'.mrasimbindrequest'),org,nodes);
            if(run!==seq)return;preview.innerHTML=previewInfo(v)+'<p>بصمة حزمة التهيئة المرجعية</p>'+code(v.seed_sha256);confirm.disabled=false;submit.disabled=false;
        }catch(error){if(run===seq)previewError(preview,error);}
    });
}
async function proofSet(files,org,nodes){
    const list=Array.from(files||[]);
    if(list.length>nodes.length||list.length>128||list.reduce((n,f)=>n+f.size,0)>6*1024*1024)throw new Error('عدد أو حجم ملفات الإثبات يتجاوز الفروع المسجلة.');
    const proofs=[];const seen=new Set();
    for(const f of list){
        const v=await proofInfo(await read(f,65536,'.mrasimbindproof'),org,nodes);
        if(seen.has(v.node))throw new Error('يوجد إثبات مكرر لخادم الفرع نفسه.');
        seen.add(v.node);proofs.push(v);
    }
    if(new Set(proofs.map(p=>p.manifest_sha256)).size>1)throw new Error('ملفات الإثبات لا تخص المرجعية الموقعة نفسها.');
    return proofs.sort((a,b)=>a.branch.localeCompare(b.branch));
}
export function openCenterFenceDialog(){
    const {org,nodes}=selection();
    if(isFenced(org))throw new Error('المركز مثبت بالفعل؛ لا يُعاد تغيير المرجعية تلقائياً.');
    const previous=state.centralTopologyCandidate?.org===org?state.centralTopologyCandidate.candidate_sha256:'';
    formDialog({title:'تثبيت مرجعية المؤسسة وفصل كتابة الفروع',submitLabel:'تثبيت مرجعية المؤسسة الآن',body:
        '<p class="alert-box"><strong>إجراء مؤثر:</strong> بعد التثبيت لن يتمكن خادم المؤسسة من تعديل بيانات العمل المملوكة للفروع مباشرةً. ستظل الفروع غير مفعّلة حتى تستلم منحها وتكمل إجراءات التفعيل الخاصة بها. لا يُلغى هذا التثبيت تلقائياً.</p>'+
        '<label class="field"><span>بصمة حزمة المرجعية المقترحة SHA-256</span><input name="candidate_sha256" dir="ltr" value="'+esc(digest(previous)?previous:'')+'" pattern="[a-f0-9]{64}" maxlength="64" required></label>'+
        '<label class="field"><span>إثباتات الربط الفعلي لجميع خوادم الفروع (.mrasimbindproof)</span><input type="file" name="binding_proofs" accept=".mrasimbindproof" multiple required></label>'+
        '<div data-fence-preview aria-live="polite">يلزم إثبات واحد لكل خادم من '+nodes.length+' خادم مسجل.</div>'+
        checkField('confirm_center_fence','أؤكد أن جميع إثباتات الربط مطابقة وأفهم أن كتابة بيانات الفروع من المركز ستُمنع، وأن الفروع لن تُفعّل بهذا الإجراء.'),
        onSubmit:async(values,form)=>{
            if(!digest(values.candidate_sha256)||!values.confirm_center_fence)throw new Error('أدخل البصمة وأكد تثبيت المرجعية صراحةً.');
            const proofs=await proofSet(form.elements.binding_proofs.files,org,nodes);
            if(proofs.length!==nodes.length)throw new Error('يلزم إثبات لكل خادم مسجل، دون تكرار.');
            const r=await api('branch-center-activate',{body:{org,candidate_sha256:values.candidate_sha256,binding_proofs:proofs.map(x=>x.raw),confirm_center_fence:true}});
            if(!r||r.state!=='CENTRAL_FENCED'||r.remote_branches_activated!==false||r.candidate_sha256!==values.candidate_sha256||!digest(r.fence_sha256)||r.branch_count!==nodes.length)
                throw new Error('استجابة التثبيت غير متوقعة. تحقق من حالة الخادم قبل إعادة أي إجراء.');
            state.centralFenceConfirmation={org,candidate_sha256:r.candidate_sha256,fence_sha256:r.fence_sha256};
            const content=form.querySelector('.dialog-content');
            content.innerHTML='<div data-center-fence-result><p><strong>تم تثبيت مرجعية المؤسسة فعليًا.</strong> خادم المؤسسة مقيد ببياناته المركزية؛ '+esc(r.branch_count)+' من خوادم الفروع ما زالت غير مفعّلة.</p>'+
                field('center-fence-digest','بصمة تثبيت المركز SHA-256',r.fence_sha256,'fence')+
                '<p>إصدار منحة مستقلة لكل فرع هو إجراء منفصل ويتطلب تأكيدًا جديدًا؛ لا يمنح هذا التثبيت تفعيلًا بعيدًا.</p>'+
                '<button class="btn primary" type="button" data-center-grant-next>'+icon('file-check',18)+' الانتقال إلى إصدار منحة فرع</button><p role="status" data-center-message></p></div>';
            installCopies(content,{fence:'center-fence-digest'});content.querySelector('[data-center-grant-next]').onclick=()=>nextDialog(openBranchGrantDialog);
            document.getElementById('dialog').addEventListener('close',()=>rerender(),{once:true});keepResult(form);return false;
        }});
    const form=document.querySelector('#dialog form'),input=form.elements.binding_proofs,confirm=form.elements.confirm_center_fence,hash=form.elements.candidate_sha256,preview=form.querySelector('[data-fence-preview]'),submit=form.querySelector('[type=submit]');
    let seq=0,complete=false;const update=()=>{confirm.checked=false;confirm.disabled=!complete||!digest(hash.value);submit.disabled=confirm.disabled;};
    hash.addEventListener('input',update);update();
    input.addEventListener('change',async()=>{
        const run=++seq;complete=false;update();preview.textContent='جارٍ التحقق من ملفات الإثبات…';
        try{
            const proofs=await proofSet(input.files,org,nodes);if(seq!==run)return;
            complete=proofs.length===nodes.length;
            preview.innerHTML='<p>تمت معاينة '+proofs.length+' من '+nodes.length+' إثباتات مطلوبة.</p>'+proofs.map(v=>'<section>'+previewInfo(v)+'</section>').join('')+
                (complete?'<p>ستُتحقق مطابقة التوقيعات والمرجعية مجددًا على الخادم.</p>':'<p class="alert-box">أرفق ملفات الإثبات لكل الفروع المسجلة قبل التثبيت.</p>');
            update();
        }catch(error){if(seq===run){previewError(preview,error);complete=false;update();}}
    });
}
export function openBranchGrantDialog(){
    const {org,nodes}=selection();
    const options=nodes.map(n=>'<option value="'+esc(n.node)+'">'+esc(n.branch_name||n.branch)+' · '+esc(n.node)+'</option>').join('');
    formDialog({title:'إصدار منحة تفعيل معلقة لخادم فرع',submitLabel:'إصدار المنحة',body:
        '<p>تصدر المنحة فقط بعد إثبات تثبيت مرجعية المؤسسة والتحقق من ربط الفرع الفعلي لدى الخادم. التنزيل لا يفعّل الفرع تلقائيًا؛ تُستورد المنحة في المعالج المحلي ويظل التشغيل إجراءً منفصلًا.</p>'+
        '<label class="field"><span>الفرع والخادم المسجل</span><select name="grant_node" required>'+options+'</select></label>'+
        checkField('confirm_grant','أؤكد إصدار منحة لهذا الخادم فقط، وأفهم أنها منحة معلقة لا تفعيلًا عن بُعد.'),
        onSubmit:async(values,form)=>{
            const n=nodes.find(x=>x.node===values.grant_node);
            if(!n||!values.confirm_grant)throw new Error('حدد الفرع وأكد إصدار المنحة.');
            const r=await api('branch-grant-issue',{body:{org,node:n.node,confirm_grant:true}});
            const bytes=await issued(r,n,'GRANT_STAGED_NOT_ACTIVE',['manifestWire','centralBindingWire','fenceWire','grantWire']);
            const key=binary(r.centralPublicKey,32);
            if(key.length!==32||!digest(r.centralFingerprint)||await sha(key)!==r.centralFingerprint)throw new Error('بصمة مفتاح المركز العام غير مطابقة.');
            const content=form.querySelector('.dialog-content');
            content.innerHTML='<p><strong>تم إصدار منحة معلقة لهذا الفرع.</strong> لا يوجد تفعيل تلقائي عن بُعد. انقل الملف ومفتاح المركز العام وبصمته عبر قناة موثوقة إلى معالج الفرع.</p>'+
                '<p>معرّف الفرع</p>'+code(n.branch)+'<p>معرّف الخادم</p>'+code(n.node)+
                (r.expires_at?'<p>انتهاء صلاحية المنحة: '+esc(typeof r.expires_at==='number'?new Date(r.expires_at*1000).toLocaleString('ar-YE'):r.expires_at)+'</p>':'')+
                field('grant-output-digest','بصمة ملف المنحة SHA-256',r.sha256,'digest')+
                field('grant-center-key','مفتاح المركز العام',r.centralPublicKey,'center-key')+
                field('grant-center-fingerprint','بصمة مفتاح المركز SHA-256',r.centralFingerprint,'center-fingerprint')+
                '<p><button class="btn primary" type="button" data-grant-download>'+icon('download',18)+' تنزيل منحة الفرع (.mrasimgrant)</button></p>'+
                '<button class="erp-btn" type="button" data-grant-next>إصدار منحة لفرع آخر</button><p role="status" data-center-message></p><div class="form-error" hidden></div>';
            installCopies(content,{digest:'grant-output-digest','center-key':'grant-center-key','center-fingerprint':'grant-center-fingerprint'});
            enableDownload(content,content.querySelector('[data-grant-download]'),bytes,'mrasim-grant-'+n.branch+'-'+n.node+'.mrasimgrant');
            content.querySelector('[data-grant-next]').onclick=()=>nextDialog(openBranchGrantDialog);keepResult(form);return false;
        }});
}
