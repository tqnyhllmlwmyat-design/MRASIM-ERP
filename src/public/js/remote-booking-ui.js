import {esc,dt,icon,api,state} from './shared.js';

const modes=new Set(['PENDING_REQUEST','STOP_WHEN_UNVERIFIED']);
const freshness=new Set(['CURRENT','STALE','UNVERIFIED']);
const idPattern=/^[a-f0-9]{32}$/;
const digestPattern=/^[a-f0-9]{64}$/;
const stateLabels=Object.freeze({
    CONTACTING:'جارٍ التواصل مع الفرع — طلب غير مؤكد',
    PENDING:'طلب مبدئي غير مؤكد بانتظار اتصال الفرع',
    RECEIVED_UNCONFIRMED:'استلمه الفرع — حجز غير مؤكد',
    UNDER_REVIEW:'أُنشئ طلب حجز تحت المراجعة، ولم يُؤكَّد الحجز',
    REJECTED:'رُفض الطلب — لم ينشأ حجز',
    EXPIRED:'انتهت مدة الطلب — لم ينشأ حجز',
});

/** A missing/null remote projection is the existing same-store path. An invalid projection never permits a remote write. */
export function remoteBranchInfo(branch) {
    if(!branch || branch.remote_booking==null)return null;
    const r=branch.remote_booking;
    const mode=modes.has(r?.mode)?r.mode:'UNKNOWN';
    const current=freshness.has(r?.freshness)?r.freshness:'UNVERIFIED';
    const timestamp=typeof r?.last_sync_at==='string'&&!Number.isNaN(Date.parse(r.last_sync_at))?r.last_sync_at:null;
    return {mode,freshness:current,last_sync_at:timestamp,
        can_submit_intent:mode!=='UNKNOWN'&&r?.can_submit_intent===true,
        can_manage_mode:mode!=='UNKNOWN'&&r?.can_manage_mode===true};
}
export function remoteSubmitAllowed(branch,context,online) {
    const r=remoteBranchInfo(branch);
    return !!r&&online===true&&context?.mode==='CENTER'&&context.can_create===true&&r.can_submit_intent===true
        &&(r.mode==='PENDING_REQUEST'||(r.mode==='STOP_WHEN_UNVERIFIED'&&r.freshness==='CURRENT'));
}
export function remoteModeLabel(mode) {
    return ({PENDING_REQUEST:'طلب مبدئي غير مؤكد عند تعذر الاتصال',STOP_WHEN_UNVERIFIED:'طلب مباشر للفرع عند التحقق من الاتصال'})[mode]||'وضع الحجز غير معروف';
}
export function intentStateLabel(state) {
    return Object.hasOwn(stateLabels,state)?stateLabels[state]:'حالة غير معروفة — أعد التحقق';
}
const freshnessLabel=value=>({CURRENT:'اتصال موثّق حديث',STALE:'آخر اتصال قديم',UNVERIFIED:'لم يُتحقق الاتصال'})[value]||'لم يُتحقق الاتصال';
const displayTime=value=>value?dt(value,true):'لم يُسجل';
export function renderRemoteNotice(branch) {
    const r=remoteBranchInfo(branch);
    if(!r)return '';
    const action=r.mode==='PENDING_REQUEST'&&r.can_submit_intent?'يمكن إرسال طلب مبدئي؛ لا يمثل حجزًا مؤكّدًا.':
        r.mode==='STOP_WHEN_UNVERIFIED'&&r.can_submit_intent?'يمكن محاولة التواصل مع الفرع؛ الإتاحة غير مؤكدة حتى يرد.':
        'تعذر إتاحة إرسال طلب الآن؛ الإتاحة غير مؤكدة.';
    return `<div class="remote-intent-notice p-note" data-remote-branch-notice role="status"><strong>${esc(remoteModeLabel(r.mode))}</strong>
      <p>${esc(freshnessLabel(r.freshness))} · آخر اتصال موثّق: ${esc(displayTime(r.last_sync_at))}</p><p>الإتاحة غير مؤكدة بمجرد وصول إشارة الاتصال. ${esc(action)}</p></div>`;
}
export function intentRequestData(payload,unitId) {
    if(!idPattern.test(unitId||'')||!idPattern.test(payload?.resource_id||''))throw new Error('اختر الفرع والقاعة من الدليل.');
    if(typeof payload.start!=='string'||typeof payload.end!=='string'||!payload.start||!payload.end)throw new Error('اختر موعد الطلب.');
    const result={unit_id:unitId,resource_id:payload.resource_id,start:payload.start,end:payload.end};
    for(const key of ['resource_ids','expected_guests','event_type','package_id','extras','requirements','note']){
        if(Object.hasOwn(payload,key)&&payload[key]!==undefined)result[key]=Array.isArray(payload[key])?payload[key].map(v=>v&&typeof v==='object'?{...v}:v):payload[key];
    }
    return result;
}
export function intentDecisionAllowed(row,context,decision='REJECT') {
    return context?.mode==='BRANCH'&&context.can_review===true&&row?.can_decide===true&&row.state==='RECEIVED_UNCONFIRMED'
        &&idPattern.test(row.id||'')&&digestPattern.test(row.expected_digest||'')&&['ACCEPT','REJECT'].includes(decision)
        &&(decision!=='ACCEPT'||row.can_accept===true);
}
function renderSummary(row){
    const labels=[];
    if(typeof row.event_type==='string'&&row.event_type)labels.push('المناسبة: '+row.event_type);
    if((typeof row.expected_guests==='number'||typeof row.expected_guests==='string')&&String(row.expected_guests)!=='')labels.push('عدد الضيوف: '+row.expected_guests);
    return labels.length?'<p>'+labels.map(esc).join(' · ')+'</p>':'';
}
function renderStaffDetail(row){
    const d=row.request_detail;
    if(row.state!=='RECEIVED_UNCONFIRMED'||!d||typeof d!=='object')return '';
    const fields=[['نوع المناسبة',d.event_type],['عدد الضيوف',d.expected_guests],['الباقة أو العرض',d.package?.name],['المتطلبات',d.requirements],['الملاحظة',d.note],['العميل',d.customer_name],['الهاتف',d.phone],['البريد',d.email]];
    const resources=Array.isArray(d.resources)?d.resources.filter(r=>r&&typeof r.name==='string').map(r=>esc(r.name)):[];
    const extras=Array.isArray(d.extras)?d.extras.filter(extra=>extra&&typeof extra.name==='string').map(extra=>esc(extra.name)+' × '+esc(extra.quantity)): [];
    return '<details class="remote-intent-request-details" open><summary>تفاصيل الطلب الموثّق</summary><dl>'+fields.filter(([,v])=>v!==null&&v!==undefined&&v!=='').map(([label,v])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+(resources.length?'<div><dt>القاعات والموارد المختارة</dt><dd>'+resources.join('، ')+'</dd></div>':'')+(extras.length?'<div><dt>الخدمات الإضافية</dt><dd>'+extras.join('، ')+'</dd></div>':'')+'</dl></details>';
}
export function renderIntentList(result,context) {
    const scope=result?.scope;
    const authorized=(scope==='CENTER_CUSTOMER'&&context?.mode==='CENTER'&&context.can_create===true)
        ||(scope==='BRANCH_STAFF'&&context?.mode==='BRANCH'&&context.can_review===true);
    if(!authorized)return '<p class="p-note">عرض الطلبات غير متاح لهذا الحساب.</p>';
    const items=Array.isArray(result.items)?result.items:[];
    if(!items.length)return '<p class="p-note">لا توجد طلبات متاحة في هذه المساحة.</p>';
    const truncated=result?.truncated===true?`<p class="p-note">تُعرض أحدث ${items.length} طلبات من أصل ${Number.isInteger(result.total)?result.total:'عدد أكبر'}.</p>`:'';
    return `${truncated}<div class="remote-intent-list" aria-live="polite">${items.map(row=>{
        const decisions=scope==='BRANCH_STAFF'&&intentDecisionAllowed(row,context)?`<div class="remote-intent-actions">
          ${intentDecisionAllowed(row,context,'ACCEPT')?`<button type="button" class="btn primary" data-erp-do="remote-intent-decision" data-remote-intent-decision="ACCEPT" data-remote-intent-id="${esc(row.id)}">قبول الطلب للمراجعة</button>`:'<p class="p-muted">تعذر التحقق من سياسة الفرع الحالية؛ قبول الطلب غير متاح الآن.</p>'}
          <button type="button" class="btn secondary" data-erp-do="remote-intent-decision" data-remote-intent-decision="REJECT" data-remote-intent-id="${esc(row.id)}">رفض الطلب</button></div>`:'';
        return `<article class="remote-intent-row p-panel" data-remote-intent-row="${esc(row.id)}"><h3>${esc(row.resource_name || 'طلب حجز')} · ${esc(row.branch_name || 'الفرع')}</h3><p>رقم الطلب: <b dir="ltr">${esc(row.id)}</b></p><p><strong>${esc(intentStateLabel(row.state))}</strong></p>
          <p>الموعد: ${esc(displayTime(row.start))} — ${esc(displayTime(row.end))}</p><p>آخر تحديث: ${esc(displayTime(row.updated_at))} · انتهاء المدة: ${esc(displayTime(row.expires_at))}</p>
          ${renderSummary(row)}${scope==='BRANCH_STAFF'?renderStaffDetail(row):''}${row.message?`<p>${esc(row.message)}</p>`:''}${row.state==='UNDER_REVIEW'&&row.booking_id?`<p>مرجع الطلب لدى الفرع: <b dir="ltr" data-remote-intent-booking>${esc(row.booking_id)}</b></p>`:''}${decisions}</article>`;
    }).join('')}</div>`;
}

export function renderRemoteBadge(branch){
    const r=remoteBranchInfo(branch);
    if(!r)return '';
    return `<p class="remote-intent-badge"><strong>إتاحة غير مؤكدة</strong> · ${esc(freshnessLabel(r.freshness))}<br>آخر اتصال موثّق: ${esc(displayTime(r.last_sync_at))}</p>`;
}
export function renderRemoteOwnerMode(branch,context){
    const r=remoteBranchInfo(branch);
    if(!r || context?.mode!=='CENTER'||context.can_manage_mode!==true||!r.can_manage_mode)return '';
    return `<section class="erp-panel remote-intent-owner"><h2>وضع استقبال طلبات الفرع المستقل</h2>${renderRemoteNotice(branch)}
    <button type="button" class="erp-btn erp-primary" data-erp-do="branch-remote-mode" data-id="${esc(branch.id)}">تغيير وضع استقبال طلبات الفرع</button>
    </section>`;
}
export function renderIntentRegion(){
    return '<div class="remote-intent-region" data-remote-intent-region aria-live="polite">جارٍ تحميل حالة الطلبات…</div>';
}
export async function loadIntentRegion(expectedScope,region){
    if(!region)return null;
    const uid=state.session.user?.id;
    const context=state.session.remote_booking_context;
    try{
        const result=await api('branch-intents');
        if(!region.isConnected || state.session.user?.id!==uid || state.session.remote_booking_context?.mode!==context?.mode)return null;
        if(result?.scope!==expectedScope){region.textContent='هذه الطلبات غير متاحة لهذا الحساب.';return null;}
        region.innerHTML=renderIntentList(result,state.session.remote_booking_context);
        return result;
    }catch(error){
        if(region.isConnected&&state.session.user?.id===uid)region.textContent='تعذر تحميل حالة الطلبات. أعد المحاولة عند الاتصال.';
        return null;
    }
}
