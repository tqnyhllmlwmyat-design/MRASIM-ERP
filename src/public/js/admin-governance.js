import {esc, icon, link, rerender, notify, act, api, go, state, formDialog, updateData} from './shared.js';
import {saveDraft,listDrafts,removeDraft,syncDrafts} from './offline.js';
import {branchSyncPanel} from './admin-branch-sync.js';
import {branchSeedAvailable,openBranchSeedDialog} from './admin-branch-seed.js';
import {branchCredentialAvailable,openBranchCredentialDialog} from './admin-branch-credential.js';
import {centralTopologyAvailable,openCentralTopologyDialog} from './admin-central-topology.js';
import {centralFenceControlsAvailable,openBranchBindingDialog,openCenterFenceDialog,openBranchGrantDialog} from './admin-central-fence.js';
import {branchLeaseAvailable,openBranchLeaseDialog} from './admin-branch-offline-lease.js';
import {openBranchLeaseRenewalDialog} from './admin-branch-lease-renewal.js';
import {org,session,list,get,can,scoped,localDay,lastDays,addDays,rawTime,displayDate,queryRows,filterBar,txt,panel,directory,table,pageHead,action,printLink,textLink,money,ident,badge,label,count,details,missing,field,area,check,formGrid,transaction} from './admin-screens.js';

const reports=[
    ['report-occupancy','إشغال القاعات','occupancy','calendar'],
    ['report-bookings','تحويل الطلبات وحركة الحجوزات','bookings','list'],
    ['report-financial','التحصيل والأرصدة والتكاليف','financial','wallet'],
    ['report-suppliers','أداء الموردين','suppliers','truck'],
    ['report-operations','الجاهزية والتشغيل','operations','clipboard-list'],
];
const posted=['CONFIRMED','IN_PROGRESS','CLOSED'];
const bounded = (r,key,from,to)=>r[key] && localDay(new Date(rawTime(r[key])))>=from && localDay(new Date(rawTime(r[key])))<=to;
function reportIndex() {
    return pageHead('التقارير والتحليل') + panel('تقارير المنشأة',directory(reports.map(([route,title,,glyph])=>[route,title,glyph])));
}
function duration(windows) {
    let total=0, end=0;
    for (const [a,b] of windows.sort((x,y)=>x[0]-y[0])) {
        total+=Math.max(0,b-Math.max(a,end));
        end=Math.max(end,b);
    }
    return total/3600000;
}
function occupancy(from,to) {
    const items=scoped('items');
    const zone=org().timezone_name || 'Asia/Aden';
    const hourOffset = day => {
        const ref=new Date(day+'T12:00:00Z');
        const resolved=new Intl.DateTimeFormat('en-US',{timeZone:zone,timeZoneName:'longOffset'}).formatToParts(ref).find(p=>p.type==='timeZoneName').value.replace('GMT','');
        return Date.parse(day+'T00:00:00'+(resolved||'Z'));
    };
    const start=hourOffset(from), finish=hourOffset(addDays(to,1));
    const blocks=scoped('blocks').filter(b=>b.state==='ACTIVE'&&['CONFIRMED','BLACKOUT'].includes(b.block_kind));
    return items.filter(h=>h.item_kind==='HALL'&&h.state==='ACTIVE').map(hall=>{
        const ids=new Set([hall.id,...items.filter(x=>x.parent_id===hall.id).map(x=>x.id)]);
        const intervals=kind=>blocks.filter(b=>b.block_kind===kind&&ids.has(b.resource_id))
            .map(b=>[Math.max(start,rawTime(b.busy_from)),Math.min(finish,rawTime(b.busy_to))]).filter(([a,b])=>b>a);
        const filled=duration(intervals('CONFIRMED')), excluded=duration(intervals('BLACKOUT'));
        const open=(finish-start)/3600000-excluded;
        const pct=open>0?Math.round(filled*100/open):0;
        return [esc(hall.name),count(Math.round(filled*10)/10),count(Math.round(excluded*10)/10),
            open>0?'<div class="erp-report-bar"><progress max="100" value="'+Math.min(100,pct)+'" aria-label="نسبة الإشغال"></progress> '+count(pct)+'٪</div>':'—'];
    });
}
function report(route) {
    const kind=reports.find(r=>r[0]===route.name);
    const dateParam=key=>/^\d{4}-\d\d-\d\d$/.test(route.query.get(key)||'')?route.query.get(key):'';
    const from=dateParam('from')||lastDays(30), to=dateParam('to')||localDay();
    const currency=route.query.get('currency')||org().default_currency;
    const args={report:kind[2],from,to,currency};
    const controls=printLink('report','','طباعة التقرير',args)+printLink('report','','تنزيل CSV',{...args,format:'csv'});
    const form='<form class="erp-filter-bar" data-erp-report><label class="field"><span>من</span><input name="from" type="date" value="'+esc(from)+'" required></label><label class="field"><span>إلى</span><input name="to" type="date" value="'+esc(to)+'" required></label>'
        +(kind[2]==='financial'?field('currency','العملة',currency,'text',{required:true}):'')+'<button type="submit" class="erp-btn">عرض</button></form>';
    let columns, results;
    if (!Number.isFinite(rawTime(from))||!Number.isFinite(rawTime(to))||from>to) return pageHead(kind[1])+panel('',form+emptyReport('راجع نطاق التاريخ.'));
    if (kind[2]==='occupancy') {
        columns=['القاعة','ساعات الحجز','ساعات الحظر','الإشغال من الساعات المتاحة'];
        results=occupancy(from,to);
    } else if(kind[2]==='bookings') {
        columns=['الحجز','القاعة','العميل','الموعد','الحالة'];
        results=scoped('bookings').filter(r=>bounded(r,'event_start_at',from,to)).map(r=>[
            textLink('booking',r.id,r.booking_ref),esc(r.hall_name),esc(r.customer_name),displayDate(r.event_start_at,true),badge(r.state),
        ]);
    } else if (kind[2]==='financial') {
        if (!can('finance','approve','pay','audit')) return pageHead(kind[1])+panel('',emptyReport('تحتاج صلاحية قراءة الحركات المالية.'));
        columns=['الحجز','الحركة','القناة','المبلغ','التاريخ','الحالة'];
        results=scoped('operations').filter(r=>r.settlement_currency===currency&&bounded({...r,stamp:r.posted_at||r.created_at},'stamp',from,to)).map(r=>[
            esc(r.booking_ref),esc(label(r.op_kind)),esc(label(r.channel)),money(r.settlement_amount,currency),displayDate(r.posted_at||r.created_at,true),badge(r.state),
        ]);
    } else {
        columns=['الأمر','المناسبة','المورد','التسليم','الحالة'];
        results=scoped('workOrders').filter(r=>bounded(r,'due_at',from,to)&&(kind[2]!=='suppliers'||r.supplier_id)).map(r=>[
            textLink('work',r.id,r.order_no||r.title),esc(r.booking_ref),esc(r.supplier_name||'عمل داخلي'),displayDate(r.due_at,true),badge(r.state),
        ]);
    }
    return pageHead(kind[1],{back:['reports','التقارير'],actions:controls})+panel('الفترة',form)+panel('النتائج · '+count(results.length),table(columns,results));
}
const emptyReport=text=>'<p class="alert-box">'+esc(text)+'</p>';

function auditList(route) {
    const rows=queryRows(scoped('audit'),route,{search:r=>[r.event_kind,r.entity_code,r.created_actor,r.event_details?.action,r.result_code]});
    return pageHead('سجل التدقيق') + panel('الأحداث',filterBar(route)+table(['الوقت','الحدث','العملية','النتيجة','التفاصيل'],(rows||[]).map(r=>[
        displayDate(r.occurred_at,true),esc(label(r.event_kind)),esc(r.event_details?.action||r.entity_code),esc(label(r.result_code)),textLink('audit-event',r.id,'عرض'),
    ])));
}
function auditEvent(route) {
    const event=get('audit',route.id);
    if(!event) return missing(['audit','سجل التدقيق']);
    const panes=[['قبل',event.before_state],['بعد',event.after_state],['تفاصيل الحدث',event.event_details]].filter(([,v])=>v&&Object.keys(v).length);
    return pageHead('تفاصيل الحدث',{back:['audit','سجل التدقيق']})+panel('الأثر',details([
        ['الوقت',displayDate(event.occurred_at,true)],['النوع',esc(label(event.event_kind))],['الفاعل',ident(event.created_actor)],['المرجع',ident(event.entity_id)],
    ]))+panes.map(([title,body])=>panel(title,'<pre class="erp-audit-json" dir="ltr">'+esc(JSON.stringify(body,null,2))+'</pre>')).join('');
}
function inbox() {
    return pageHead('مركز الإشعارات',{actions:action('gov-notice','تحديد الكل كمقروء','','check')})
        +panel('الإشعارات',table(['الإشعار','الوقت','حالة القراءة','الإجراء'],list('notifications').map(n=>[
            txt(n.template_data?.title||n.template_key,n.template_data?.body||n.template_data?.message),displayDate(n.created_at,true),
            esc(n.read_at?'مقروء':'جديد'),n.read_at?'—':action('gov-notice','تحديد كمقروء',n.id,'check'),
        ])));
}
function channels(){
    const prefs=org().approval_policy?.notification_preferences||{};
    return pageHead('قنوات الإشعار',{actions:action('gov-channels','تعديل القنوات','','settings','erp-primary')})
        +panel('الإعداد الحالي',details([['داخل النظام','مفعّل'],['البريد',prefs.email?'مفعّل':'غير مفعّل'],['تنبيه المتصفح',prefs.push?'مفعّل':'غير مفعّل'],['مرسل البريد',esc(prefs.email_sender)]]));
}
function delivery() {
    return pageHead('متابعة الإرسال والتسليم')+panel('السجل',table(['القالب','القناة','الحالة','المحاولات','آخر تسليم'],list('deliveries').map(n=>[
        esc(n.template_key),esc(label(n.channel)),badge(n.state),count(n.attempt_count),displayDate(n.delivered_at,true),
    ])));
}
const localTitles={sync:'طابور المزامنة','sync-conflicts':'تعارضات المزامنة','sync-errors':'أخطاء المزامنة'};
function deploymentPanel(){
    const d=state.data.deployment;
    if(!d)return '';
    return panel('إعدادات نمط التشغيل', '<p>النمط الفعلي: '+esc(d.active_mode)+' — الحالة: '+esc(d.status)+'</p>'
        +'<p>النمط المطلوب: '+esc(d.requested_mode)+' — '+esc(d.cloud_url||'محلي')+'</p>'
        +action('gov-deployment','تعديل خطة الربط','','settings')+action('gov-enrollment','إصدار مفتاح ربط جهاز','','lock')+(can('*')?action('gov-branch-node','اعتماد هوية خادم فرع','','server'):'')
        +(branchSeedAvailable()?action('gov-branch-seed','تصدير حزمة تهيئة فرع جديد','','download'):'')
        +(branchCredentialAvailable()?action('gov-branch-credential','اعتماد طلب بيانات دخول فرع','','lock'):'')
        +(centralTopologyAvailable()?action('gov-central-topology','تجهيز مرجعية خوادم الفروع','','server'):'')
        +(centralFenceControlsAvailable()?action('gov-branch-binding','إصدار الربط الفعلي للفرع','','file-check')+action('gov-center-fence','تثبيت مرجعية المؤسسة','','shield')+action('gov-branch-grant','إصدار منحة فرع بعد التثبيت','','key'):'')
        +(branchLeaseAvailable()?action('gov-branch-lease','إصدار تفويض تشغيل فرع دون اتصال','','clock'):'')
        +(branchLeaseAvailable()?action('gov-branch-lease-renew','تجديد تفويض تشغيل فرع دون اتصال','','refresh-cw'):'')
        +'<p>لا يتم تفعيل السحابة قبل التحقق من ترحيل البيانات والمزامنة.</p>');
}
function syncPage(route) {
    return pageHead(localTitles[route.name],{actions:action('gov-sync','مزامنة الآن','','sync','erp-primary')})+panel('مسودات هذا الجهاز','<div data-governance-drafts aria-live="polite">جارٍ قراءة المسودات…</div>')+branchSyncPanel(state.data.branch_sync)+deploymentPanel();
}
const accountIds=()=>[session().user?.id,session().org?.id];
async function hydrateDrafts(route) {
    const node=document.querySelector('[data-governance-drafts]');
    if(!node) return;
    try{
        let drafts=await listDrafts(...accountIds());
        if(route.name==='sync-conflicts') drafts=drafts.filter(d=>d.state==='conflict');
        if(route.name==='sync-errors') drafts=drafts.filter(d=>d.state==='retry');
        node.innerHTML=table(['المسودة','الحالة','آخر محاولة','الإجراء'],drafts.map(d=>[
            txt(d.description,d.error),esc(({pending:'معلّقة',retry:'بانتظار الإعادة',conflict:'تحتاج مراجعة'})[d.state]||d.state),displayDate(d.updatedAt,true),
            d.state!=='retry' ? action('gov-resolve','تعديل المسودة',d.id,'pencil')+action('gov-delete','إزالة من الجهاز',d.id,'trash') : '',
        ]));
    }catch(e){node.textContent=e.message;}
}
function backups() {
    const sqlite=state.data.platform?.database==='SQLite';
    return pageHead('النسخ الاحتياطي والاستعادة',{actions:sqlite?action('gov-backup','إنشاء نسخة','','download','erp-primary'):''})
        +panel('النسخ المحفوظة',(sqlite?'':emptyReport('تُدار نسخ MySQL من خادم المنشأة.'))+table(['الملف','التاريخ','الحجم','التنزيل'],list('backups').map(row=>[
            ident(row.name),displayDate(row.created_at,true),count(Math.round(row.size/1024))+' ك.ب','<a href="api.php?r=backup&amp;id='+encodeURIComponent(row.name)+'" class="erp-btn">تنزيل</a>',
        ])));
}
export const governanceScreens={
    reports:['التقارير',['reports','audit'],reportIndex],
    ...Object.fromEntries(reports.map(([name,title])=>[name,[title,['reports','audit'],report]])),
    audit:['التدقيق',['audit'],auditList],'audit-event':['تفاصيل الحدث',['audit'],auditEvent],
    notifications:['الإشعارات',[],inbox],'notification-channels':['قنوات الإشعار',['settings'],channels],'notification-delivery':['متابعة التسليم',['settings'],delivery],
    ...Object.fromEntries(Object.entries(localTitles).map(([name,title])=>[name,[title,['bookings','settings'],syncPage]])),
    backups:['النسخ الاحتياطي',['settings'],backups],
};
export const governanceActions={
    'gov-branch-seed':openBranchSeedDialog,
    'gov-branch-credential':openBranchCredentialDialog,
    'gov-central-topology':openCentralTopologyDialog,
    'gov-branch-binding':openBranchBindingDialog,
    'gov-center-fence':openCenterFenceDialog,
    'gov-branch-grant':openBranchGrantDialog,
    'gov-branch-lease':openBranchLeaseDialog,
    'gov-branch-lease-renew':openBranchLeaseRenewalDialog,
    'gov-branch-node':async()=>{
        if(!can('*'))throw new Error('إعداد الخوادم متاح لمالك المنشأة فقط.');
        const orgId=session().org?.id;
        const validId=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
        const units=list('branches').filter(u=>u.unit_kind==='BRANCH'&&u.state==='ACTIVE'&&validId(u.id));
        if(!validId(orgId)||!units.length)throw new Error('لا يوجد فرع نشط متاح لإعداد الربط.');
        const choices=units.map(u=>'<option value="'+esc(u.id)+'">'+esc(u.display_name)+' · '+esc(u.id)+'</option>').join('');
        formDialog({title:'تسجيل هوية خادم فرع مستقل',body:
            '<p>انسخ معرّف المؤسسة والفرع المطلوب إلى معالج خادم الفرع الجديد. هذه معرّفات عامة وليست مفاتيح دخول.</p>'+
            formGrid('<label class="field"><span>معرّف المؤسسة العام</span><input id="branch-pair-org" dir="ltr" readonly value="'+esc(orgId)+'"></label>'+
                '<label class="field"><span>اختر الفرع النشط</span><select id="branch-pair-unit" name="pair_branch">'+choices+'</select></label>'+
                '<label class="field"><span>معرّف الفرع العام</span><input id="branch-pair-id" dir="ltr" readonly value="'+esc(units[0].id)+'"></label>')+
            '<p>ألصق بيانات الهوية العامة الموقعة الصادرة من جهاز الفرع. التسجيل لا يفعّل الكتابة أو المزامنة قبل اعتماد المرجعية.</p>'+
            formGrid(area('node_json','بيانات الهوية العامة JSON','',{required:true,dir:'ltr'})),onSubmit:async v=>{
            const n=JSON.parse(v.node_json);
            if(!n||n.branch!==v.pair_branch||(Object.hasOwn(n,'org')&&n.org!==orgId))throw new Error('بيانات الهوية لا تطابق المؤسسة أو الفرع المحدد.');
            await act('settings.branchNode',{branch:n.branch,node:n.node,public_key:n.public_key,proof:n.proof});
            notify('تم تسجيل الهوية كخادم غير مفعل.');
        }});
        const select=document.getElementById('branch-pair-unit'),output=document.getElementById('branch-pair-id');
        if(select&&output)select.addEventListener('change',()=>{output.value=select.value;});
    },
    'gov-enrollment':async()=>{
        const {formDialog}=await import('./shared.js');
        const units=list('branches').filter(u=>['ORG','BRANCH'].includes(u.unit_kind)&&u.state==='ACTIVE');
        const opts=[{id:session().org.id,display_name:session().org.display_name},...units.filter(u=>u.id!==session().org.id)];
        const choices=opts.map(u=>'<option value="'+esc(u.id)+'">'+esc(u.display_name)+'</option>').join('');
        formDialog({title:'مفتاح ربط جهاز بمنشأة قائمة',body:'<p>صالح 30 دقيقة ولمرة واحدة. لا يمنح المفتاح صلاحية الدخول أو مرجعية كتابة مستقلة.</p>'+formGrid('<label class="field"><span>المؤسسة أو الفرع</span><select name="unit_id">'+choices+'</select></label>'),onSubmit:async v=>{
            if(!crypto.subtle)throw new Error('استخدم اتصال HTTPS موثوقاً أو واجهة الخادم المحلية.');
            const raw=crypto.getRandomValues(new Uint8Array(32));
            const key=Array.from(raw,x=>x.toString(16).padStart(2,'0')).join('');
            const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))),x=>x.toString(16).padStart(2,'0')).join('');
            await act('settings.enrollment',{unit_id:v.unit_id,digest});
            window.prompt('انسخ مفتاح الربط الآن. لا يُحفظ المفتاح الصريح على الخادم.',key);
        }});
    },
    'gov-deployment':async()=>{
        const d=state.data.deployment;if(!d)return;
        const {formDialog}=await import('./shared.js');
        const modes=['LOCAL','CLOUD','HYBRID'].map(x=>'<option value="'+x+'"'+(x===d.requested_mode?' selected':'')+'>'+({LOCAL:'محلي',CLOUD:'سحابي',HYBRID:'محلي وسحابي'}[x])+'</option>').join('');
        formDialog({title:'خطة ربط النظام',body:formGrid('<label class="field"><span>النمط المطلوب</span><select name="mode">'+modes+'</select></label>'+field('cloud_url','عنوان HTTPS',d.cloud_url||'','url')+field('sync_seconds','الفاصل بالثواني',d.sync_seconds||60,'number',{required:true})),onSubmit:async v=>act('settings.deployment',{...v,revision:d.revision})});
    },
    'gov-notice':async b=>{await act('notification.read',{},b.dataset.id?{id:b.dataset.id}:null);},
    'gov-channels':()=>{const p=org().approval_policy?.notification_preferences||{};transaction('settings.channels',null,'حفظ إعدادات الإشعارات',check('email','إرسال البريد عند تهيئة البريد',p.email)+field('email_sender','عنوان المرسل',p.email_sender||'','email'));},
    'gov-branch-sync':async()=>{
        const result=await api('branch-sync-now',{body:{org:session().org?.id}});
        const policy=result.policy?.status;
        const policyText=policy==='APPLIED'?'تم التحقق وتطبيق سياسة المركز. ':policy==='UNCHANGED'?'تم التحقق من سياسة المركز؛ لا تغييرات. ':'لم يتم التحقق من سياسة المركز؛ المزامنة قيد إعادة المحاولة. ';
        const text=policyText+'تم تأكيد '+count(result.delivered)+' دفعة؛ '+count(result.pending)+' بانتظار الإقرار'+(result.retry?'، أُبقيت البيانات لإعادة المحاولة':'');
        let refreshed=true;
        try{await updateData(true);rerender();}
        catch(error){refreshed=false;console.info('Unable to refresh branch synchronization status',error.message);}
        notify(text+(refreshed?'':'؛ تعذر تحديث العرض المحلي، حدّث الصفحة للتحقق من الحالة.'),result.retry||result.pending||policy==='RETRY'||!refreshed?'info':'success');
    },
    'gov-sync':async()=>{
        const result=await syncDrafts(...accountIds(),cmd=>api('action',{body:cmd}));
        if (result.synced) {
            try { await updateData(); }
            catch (error) { console.info('Unable to refresh after draft synchronization',error.message); }
        }
        await hydrateDrafts(state.route);
        if (result.blocked) {
            notify('أعد تسجيل الدخول بالحساب الذي حفظ المسودات.','error');
            return;
        }
        const summary=[`تمت مزامنة ${count(result.synced)} مسودة`];
        if (result.pending) summary.push(`${count(result.pending)} معلّقة`);
        if (result.conflicts) summary.push(`${count(result.conflicts)} تحتاج مراجعة`);
        notify(summary.join('، '),result.pending || result.conflicts ? 'info' : 'success');
    },
    'gov-delete':async b=>{await removeDraft(b.dataset.id,...accountIds());await hydrateDrafts(state.route);},
    'gov-resolve':async b=>{
        const ids=accountIds(), draft=(await listDrafts(...ids)).find(d=>d.id===b.dataset.id);
        if (!draft || draft.state==='retry') return;
        const body=formGrid(
            field('start','البداية',draft.payload.start || draft.payload.start_at,'datetime-local',{required:true})+
            field('end','النهاية',draft.payload.end || draft.payload.end_at,'datetime-local',{required:true})+
            area('requirements','متطلبات خاصة (كل مطلب في سطر)',draft.payload.requirements,{maxlength:3000}),
        );
        formDialog({title:'تعديل المسودة المحلية',body,onSubmit:async ({start,end,requirements})=>{
            if (start>=end) throw new Error('يلزم أن تكون نهاية الفترة بعد بدايتها.');
            const payload={...draft.payload,start,end,requirements};
            delete payload.start_at;
            delete payload.end_at;
            await saveDraft(...ids,draft.description,payload,draft.id);
            await hydrateDrafts(state.route);
            return {message:'حُفظ تعديل المسودة على الجهاز.'};
        }});
    },
    'gov-backup':async()=>{const result=await act('backup.create');notify(result.message||'حُفظت النسخة.');},
};
export function hydrateGovernance(route){
    if(Object.hasOwn(localTitles,route.name)) void hydrateDrafts(route);
    const form=document.querySelector('[data-erp-report]');
    if(form)form.onsubmit=event=>{event.preventDefault();go(route.name,'',Object.fromEntries(new FormData(form)));};
}
