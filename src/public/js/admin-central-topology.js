import {esc,icon,state,api,formDialog,notify} from './shared.js';

const isId=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const isDigest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
const sha=async bytes=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
function exact(v,keys){
    return v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...keys].sort().join('|');
}
function binary(v,max){
    if(typeof v!=='string'||v.length>4*Math.ceil(max/3))throw new Error('صيغة بيانات التهيئة غير صالحة.');
    const raw=atob(v);if(!raw||raw.length>max||btoa(raw)!==v)throw new Error('ترميز بيانات التهيئة غير صالح.');
    return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
function canonical(v){
    const s=dec.decode(v),o=JSON.parse(s);
    if(JSON.stringify(o)!==s||!o||typeof o!=='object'||Array.isArray(o))throw new Error('ترميز التهيئة الموقعة غير قياسي.');
    return o;
}
async function signed(wire,root,max){
    if(typeof wire!=='string'||wire.length>max)throw new Error('حجم التهيئة الموقعة غير صالح.');
    const frame=canonical(enc.encode(wire));
    if(!exact(frame,['body','sig']))throw new Error('غلاف التوقيع غير صالح.');
    const body=binary(frame.body,max),sig=binary(frame.sig,64);
    if(sig.length!==64||!await crypto.subtle.verify({name:'Ed25519'},root,sig,body))throw new Error('فشل التحقق من توقيع المؤسسة.');
    return canonical(body);
}
function nodes(){
    const org=state.session.org?.id,branches=Array.isArray(state.data.branches)?state.data.branches:[],status=state.data.branch_sync;
    const active=branches.filter(b=>b.unit_kind==='BRANCH'&&b.state==='ACTIVE');
    const staged=Array.isArray(status?.nodes)?status.nodes:[];
    if(!active.length||active.some(b=>b.parent_id!==org||!isId(b.id))||staged.length!==active.length||staged.length>128)return [];
    const map=new Map();
    for(const row of staged){
        if(!isId(row.node)||!isId(row.branch)||row.state!=='STAGED'||row.write_authority!==false||row.replication_enabled!==false||!active.some(b=>b.id===row.branch)||map.has(row.branch)||[...map.values()].some(v=>v.node===row.node))return [];
        map.set(row.branch,row);
    }
    return [...map.values()].sort((a,b)=>a.branch.localeCompare(b.branch));
}
export function centralTopologyAvailable(){
    const org=state.session.org?.id;
    return isId(org)&&state.session.permissions?.includes('*')&&state.session.units?.includes(org)&&
        state.data.platform?.database==='MySQL'&&state.data.branch_sync?.runtime_active===false;
}
async function verify(r,org,endpoint,expected){
    if(!r||r.org!==org||r.revision!==1||!isId(r.central_node)||r.endpoint!==endpoint||
        r.state!=='PREPARED_NOT_ACTIVATED'||r.write_authority!==false||r.replication_enabled!==false||
        !isDigest(r.manifest_sha256)||!isDigest(r.candidate_sha256)||!isDigest(r.root_key_sha256)||!isDigest(r.central_key_sha256)||
        !Array.isArray(r.peers)||r.peers.length!==expected.length||
        Object.hasOwn(r,'node_secret')||Object.hasOwn(r,'binding_wire')||Object.hasOwn(r,'proof_wire'))
        throw new Error('استجابة مرجعية التهيئة غير مطابقة.');
    const rootBytes=binary(r.root_public_key,32),centerBytes=binary(r.central_public_key,32);
    if(rootBytes.length!==32||centerBytes.length!==32||r.root_public_key===r.central_public_key||await sha(rootBytes)!==r.root_key_sha256||await sha(centerBytes)!==r.central_key_sha256||
        typeof r.manifest_wire!=='string'||await sha(enc.encode(r.manifest_wire))!==r.manifest_sha256)
        throw new Error('فشل التحقق من بصمات المرجعية والمفاتيح العامة.');
    let root;
    try{root=await crypto.subtle.importKey('raw',rootBytes,{name:'Ed25519'},false,['verify']);}
    catch{throw new Error('استخدم متصفحًا حديثًا يدعم التحقق من توقيع Ed25519.');}
    const m=await signed(r.manifest_wire,root,65536);
    if(!exact(m,['v','purpose','org','revision','central_node','branches'])||m.v!==1||m.purpose!=='MRASIM_BRANCH_AUTHORITY'||m.org!==org||m.revision!==1||m.central_node!==r.central_node||
        !Array.isArray(m.branches)||m.branches.length!==expected.length)
        throw new Error('مرجعية المؤسسة لا تطابق التهيئة المطلوبة.');
    const bundles=new Map(),seen=new Set(),keyHashes=new Set([r.root_key_sha256,r.central_key_sha256]);
    for(const n of expected){
        const branch=m.branches.find(b=>b.branch===n.branch&&b.node===n.node);
        const p=r.peers.find(x=>x.branch===n.branch&&x.node===n.node);
        if(!exact(branch,['branch','node','epoch'])||branch.epoch!==1||!exact(p,['node','branch','wire','ca','leaf'])||seen.has(n.node))throw new Error('ملفات تعريف الفروع لا تطابق الخوادم المسجلة.');
        seen.add(n.node);
        const profile=await signed(p.wire,root,16384);
        if(!exact(profile,['v','purpose','org','manifest_sha256','revision','sender','recipient','partition','epoch','sender_public_key','recipient_public_key','endpoint','certificate_sha256','ca_sha256'])||
            profile.v!==1||profile.purpose!=='MRASIM_BRANCH_PEER_PROFILE'||profile.org!==org||profile.manifest_sha256!==r.manifest_sha256||profile.revision!==1||profile.sender!==n.node||profile.recipient!==r.central_node||
            profile.partition!==n.branch||profile.epoch!==1||profile.recipient_public_key!==r.central_public_key||profile.endpoint!==endpoint||!isDigest(profile.certificate_sha256)||!isDigest(profile.ca_sha256))
            throw new Error('ملف تعريف خادم الفرع غير مطابق للمرجعية.');
        const sender=binary(profile.sender_public_key,32),senderHash=await sha(sender);
        if(sender.length!==32||keyHashes.has(senderHash))throw new Error('مفاتيح الخوادم ليست مستقلة.');
        keyHashes.add(senderHash);
        const ca=binary(p.ca,1048576),leaf=binary(p.leaf,1048576);
        const cert=dec.decode(leaf).trim().match(/^-----BEGIN CERTIFICATE-----\s+([A-Za-z0-9+/=\r\n]+)\s+-----END CERTIFICATE-----$/);
        if(!cert||await sha(ca)!==profile.ca_sha256||await sha(binary(cert[1].replace(/\s/g,''),1048576))!==profile.certificate_sha256)
            throw new Error('بصمة شهادة اتصال الخادم أو جهة الثقة غير مطابقة.');
        // Public branch-specific contract; never include another branch's
        // profile, central physical binding/declaration, or any private key.
        const bundle={v:1,purpose:'MRASIM_BRANCH_TOPOLOGY_CANDIDATE',org,branch:n.branch,node:n.node,central_node:r.central_node,
            root_public_key:r.root_public_key,root_key_sha256:r.root_key_sha256,central_public_key:r.central_public_key,central_key_sha256:r.central_key_sha256,
            manifest_wire:r.manifest_wire,manifest_sha256:r.manifest_sha256,peer:{wire:p.wire,ca:p.ca,leaf:p.leaf},candidate_sha256:r.candidate_sha256,
            state:'PREPARED_NOT_ACTIVATED',write_authority:false,replication_enabled:false};
        bundles.set(n.node,enc.encode(JSON.stringify(bundle)));
    }
    return bundles;
}
function field(id,title,value,key){
    return '<label class="field"><span>'+esc(title)+'</span><input dir="ltr" id="'+id+'" readonly value="'+esc(value)+'"></label>'+
        '<button class="erp-btn" type="button" data-topology-copy="'+key+'">'+icon('copy',16)+' نسخ '+esc(title)+'</button>';
}
export function openCentralTopologyDialog(){
    if(!centralTopologyAvailable())throw new Error('يتطلب تجهيز المرجعية مالك المؤسسة وخادم MySQL غير مفعّل.');
    if(!crypto.subtle)throw new Error('استخدم اتصال HTTPS موثوقًا أو واجهة الخادم المحلية.');
    const org=state.session.org.id,expected=nodes();
    if(!expected.length)throw new Error('سجّل هوية واحدة فقط لكل فرع مباشر ونشط قبل تجهيز المرجعية. لا يُسمح بفروع متداخلة أو هويات مكررة.');
    const list=expected.map(n=>'<li><strong>'+esc(n.branch_name||n.branch)+'</strong><code dir="ltr" style="display:block;overflow-wrap:anywhere">'+esc(n.branch)+'</code><code dir="ltr" style="display:block;overflow-wrap:anywhere">'+esc(n.node)+'</code></li>').join('');
    formDialog({title:'تجهيز مرجعية خوادم الفروع',submitLabel:'تجهيز المرجعية الموقعة',body:
        '<p>تهيئة مرجعية مقترحة لجميع الفروع النشطة المسجلة، دون تفعيل الكتابة أو المزامنة. يجب أن يكون المصدر خاليًا من بيانات العمل.</p>'+
        '<p>أدخل عنوان HTTPS لخادم المؤسسة الذي تطابقه شهادة اتصال الشبكة الفعلية وجهة الثقة المهيأة. لا يتم تغيير شهادة موجودة أو تجاوز التحقق.</p>'+
        '<label class="field"><span>عنوان HTTPS لخادم المؤسسة</span><input name="endpoint" type="url" dir="ltr" required maxlength="1024" placeholder="https://192.168.1.20:43790/branch-sync.php"></label>'+
        '<h3>الفروع والخوادم المسجلة</h3><ul>'+list+'</ul>'+
        '<label class="field"><span>تأكيد التجهيز فقط</span><span><input type="checkbox" name="confirm_pending_only" required> أؤكد أن المرجعية المقترحة لا تمنح صلاحية كتابة أو تفعيل المزامنة، وأن جميع الفروع المباشرة مسجلة.</span></label>',
        onSubmit:async(values,form)=>{
            if(!values.confirm_pending_only)throw new Error('أكد التجهيز دون تفعيل أولاً.');
            const endpoint=String(values.endpoint||'').trim();
            const r=await api('branch-topology-prepare',{body:{org,endpoint,confirm_pending_only:true}});
            const bundles=await verify(r,org,endpoint,expected);
            const hashes=new Map();for(const [node,bytes] of bundles)hashes.set(node,await sha(bytes));
            state.centralTopologyCandidate={org,candidate_sha256:r.candidate_sha256};
            const content=form.querySelector('.dialog-content');
            content.innerHTML='<p><strong>تم تجهيز مرجعية موقعة مقترحة.</strong> لا توجد صلاحية كتابة مستقلة أو تفعيل مزامنة.</p>'+
                '<p>نزّل لكل فرع ملفه العام فقط. يحتاج الفرع واعتماد المؤسسة إلى خطوات إثبات وربط منفصلة قبل التشغيل؛ لا تنقل مفاتيح خاصة أو تتعامل مع هذا الملف كإثبات تفعيل.</p>'+
                field('topology-candidate-digest','بصمة الحزمة المقترحة للمركز SHA-256',r.candidate_sha256,'candidate')+
                field('topology-manifest-digest','بصمة المرجعية الموقعة SHA-256',r.manifest_sha256,'manifest')+
                field('topology-root-key','مفتاح توقيع المؤسسة العام',r.root_public_key,'root-key')+
                field('topology-root-fingerprint','بصمة مفتاح توقيع المؤسسة',r.root_key_sha256,'root-fingerprint')+
                field('topology-center-fingerprint','بصمة مفتاح خادم المؤسسة',r.central_key_sha256,'center-fingerprint')+
                '<h3>ملفات تهيئة الفروع العامة</h3><p>بصمة كل ملف عام أدناه تخص بايتات ملف هذا الفرع بالضبط. انقلها بشكل مستقل إلى جهاز الفرع؛ ليست بصمة الحزمة المقترحة للمركز.</p>'+expected.map(n=>'<section><strong>'+esc(n.branch_name||n.branch)+'</strong><code dir="ltr" style="display:block;overflow-wrap:anywhere">'+esc(n.node)+'</code>'+
                    field('topology-file-'+n.node,'بصمة ملف الفرع العام SHA-256',hashes.get(n.node),'file-'+n.node)+
                    '<button class="erp-btn" type="button" data-topology-download="'+esc(n.node)+'">'+icon('download',16)+' تنزيل ملف هذا الفرع (.mrasimtopology)</button></section>').join('')+
                '<p role="status" data-topology-message aria-live="polite"></p><div class="form-error" role="alert" hidden></div>';
            const fields={'candidate':'topology-candidate-digest','manifest':'topology-manifest-digest','root-key':'topology-root-key','root-fingerprint':'topology-root-fingerprint','center-fingerprint':'topology-center-fingerprint'};
            for(const n of expected)fields['file-'+n.node]='topology-file-'+n.node;
            const message=content.querySelector('[data-topology-message]');
            for(const b of content.querySelectorAll('[data-topology-copy]'))b.onclick=async()=>{
                const input=content.querySelector('#'+fields[b.dataset.topologyCopy]);
                try{await navigator.clipboard.writeText(input.value);message.textContent='تم النسخ.';}
                catch{input.focus();input.select();message.textContent='انسخ القيمة المحددة يدوياً.';}
            };
            for(const b of content.querySelectorAll('[data-topology-download]'))b.onclick=()=>{
                const selected=expected.find(n=>n.node===b.dataset.topologyDownload),bytes=bundles.get(b.dataset.topologyDownload);
                if(!selected||!bytes)return;
                const href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const a=document.createElement('a');
                a.href=href;a.download='mrasim-topology-'+selected.branch+'-'+selected.node+'.mrasimtopology';document.body.append(a);a.click();a.remove();
                setTimeout(()=>URL.revokeObjectURL(href),1000);message.textContent='تم طلب تنزيل ملف التهيئة العام لهذا الفرع.';
            };
            form.querySelector('[type=submit]').hidden=true;form.querySelector('.cancel-dialog').textContent='إغلاق';
            document.getElementById('dialog').addEventListener('close',()=>{for(const bytes of bundles.values())bytes.fill(0);bundles.clear();},{once:true});
            notify('المرجعية المقترحة جاهزة، دون تفعيل.');return false;
        }});
}
