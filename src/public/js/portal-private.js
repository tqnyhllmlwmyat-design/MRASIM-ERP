import {
    esc, attr, icon, num, dt, api, act, state, go, link, htmlLink, notify, rows, pub, org, orgName, asMoney, currentUser, accountRoute,
    isHall, catalogItemKind, publicItem, unitOf, nameOf, zoneInput, field, check, hidden, form, section, panel, pageHead, routeBtn, actionBtn, iconBtn,
    empty, status, statusName, eventTypes, docKinds, opKinds, channelLabels, detailsList, dataList, rowCard, printLink, attachmentLinks,
    routeMissing, showSheet, closeSheet, setMessage, upload, isOnline, documentRef, orderRef, phoneLink, contactPhone, localDay, currency,
    updateData
} from './portal-common.js';
import {saveDraft,listDrafts,removeDraft,syncDrafts,installOptions,installApp} from './offline.js';
import {formCommandId} from './shared.js';
import {remoteBranchInfo,remoteSubmitAllowed,renderRemoteNotice,intentRequestData,intentStateLabel,renderIntentRegion,loadIntentRegion} from './remote-booking-ui.js';

const clientTabs=[['client','الرئيسية','home'],['client-bookings','حجوزاتي','calendar'],['client-request','طلب حجز','plus'],['client-docs','المستندات','file'],['client-payments','المدفوعات','wallet']];
const supplierTabs=[['supplier','الرئيسية','home'],['supplier-orders','أوامر العمل','clipboard'],['supplier-statement','كشف المستحقات','wallet']];
const clientOpKinds=['CUSTOMER_PAY','APPLY_UNAPPLIED','CUSTOMER_REFUND','DEPOSIT_IN','DEPOSIT_REFUND','DEPOSIT_DEDUCT'];
const supplierOpKinds=['SUPPLIER_ACCRUAL','SUPPLIER_ADVANCE','ADVANCE_OFFSET','SUPPLIER_PAYOUT','REVERSAL'];
const clientDocNames={...docKinds,BOOKING_ACK:'إشعار حجز',PAYMENT_RECEIPT:'سند قبض',DEPOSIT_RECEIPT:'سند تأمين',REFUND_VOUCHER:'سند استرداد',SUPPLIER_VOUCHER:'سند مورد'};
const docsPrintable=['ISSUED','SUPERSEDED','VOIDED'];
const terminalBookings=['CLOSED','CANCELLED','UNAVAILABLE'];
const hasClient = () => Boolean(currentUser()) && (!state.session.supplier || state.session.staff);
const hasSupplier = () => Boolean(currentUser() && state.session.supplier);
const clientBookings = () => hasClient() ? rows('bookings').filter(row=>row.customer_user_id===currentUser()?.id) : [];
const ownBooking = id => clientBookings().find(row=>row.id===id);
const clientDocs = () => {
    const own=new Set(clientBookings().map(row=>row.id));
    return rows('documents').filter(row=>own.has(row.booking_id) && docsPrintable.includes(row.state) && row.doc_kind!=='SUPPLIER_VOUCHER');
};
const clientOps = () => {
    const own=new Set(clientBookings().map(row=>row.id));
    return rows('operations').filter(row=>own.has(row.booking_id) && clientOpKinds.includes(row.op_kind));
};
function supplierOrders() {
    const s=state.session;
    if (!hasSupplier()) return [];
    const allowed=new Set(s.supplierIds || s.supplier_ids || []);
    return rows('workOrders').filter(row=>row.supplier_id && row.state!=='DRAFT' && row.work_kind==='SUPPLIER_ORDER' && (!s.staff || allowed.has(row.supplier_id)));
}
const orderById = id => supplierOrders().find(row=>row.id===id);
function supplierOps() {
    if (!hasSupplier()) return [];
    const s=state.session;
    const allowed=new Set(s.supplierIds || s.supplier_ids || []);
    return rows('operations').filter(row=>row.supplier_id && supplierOpKinds.includes(row.op_kind) && (!s.staff || allowed.has(row.supplier_id)));
}
const supplierLines = id => rows('workLines').filter(row=>row.work_order_id===id);
const draftScope = () => [currentUser()?.id,state.session?.org?.id];
const fileAccept = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';
const lookup = (list,id) => list.find(row=>row.id===id);
const safeTime = value => value ? dt(value,true) : '—';
const accountLabel = () => currentUser()?.display_name || '';
const toBookingName = row => row.hall_name || publicItem(row.resource_id)?.name || 'طلب حجز';
const bookingRef = row => row?.booking_ref || '—';
const moneyOf = row => asMoney(row.settlement_amount ?? row.source_amount ?? 0,row.settlement_currency || row.source_currency);
const opLabel = row => opKinds[row.op_kind] || 'حركة مالية';
const lineQty = row => Number(row.quantity_ordered || 0);
const acceptedQty = row => Number(row.accepted_quantity || 0);
const openQty = row => Math.max(0,lineQty(row)-acceptedQty(row));
const isFile = file => file instanceof File && file.size>0;
const submitSimple = (name,label,extra='',values={}) => form(name,'',label,{extra,values});
const canPayBooking = row => !['DRAFT','CANCELLED','UNAVAILABLE'].includes(row.state);
const canCancelBooking = row => ['DRAFT','UNDER_REVIEW','AWAITING_ALTERNATIVE','ON_HOLD','CONFIRMED'].includes(row.state);
const canDeliver = row => ['ACCEPTED','IN_PROGRESS','RETURNED','PART_ACCEPTED'].includes(row.state);
let localDrafts=[];
let draftAccount='';

function activeTab(route,supplier) {
    if (supplier) return ['supplier-order','supplier-progress'].includes(route) ? 'supplier-orders' : route;
    if (['client-booking','client-change','client-complaint'].includes(route)) return 'client-bookings';
    if (['client-pay','client-attempt'].includes(route)) return 'client-payments';
    return route;
}
export function privateMasthead(route,supplier) {
    const remoteContext=state.session.remote_booking_context;
    const all=supplier?supplierTabs:[...clientTabs,...(remoteContext?.mode==='CENTER'&&remoteContext.can_create?[['client-intents','طلبات الفروع','clipboard']]:[])];
    const tab=activeTab(route,supplier);
    const unread=rows('notifications').filter(row=>row.channel==='APP' && !row.read_at && (!row.recipient_user_id || row.recipient_user_id===currentUser()?.id)).length;
    const workspace=supplier?'بوابة المورد':'حساب العميل';
    const user=accountLabel();
    return `<header class="p-private-header"><div class="p-wrap p-private-inner"><a class="p-private-brand" href="${htmlLink(supplier?'supplier':'client')}"><span class="p-brand-mark" aria-hidden="true"><i></i></span><span><strong>مراسيم</strong><small>${workspace}</small></span></a><div class="p-private-tools">${state.session.modules?.customers?`<a class="p-private-site" href="${htmlLink('home')}">${icon('arrow-up-right',17)}موقع ${esc(orgName())}</a>`:''}<a class="p-icon-btn" href="${htmlLink('notifications')}" aria-label="الإشعارات">${icon('bell',20)}${unread ? `<span class="p-count">${num(unread)}</span>` : ''}</a><a class="p-user-link" href="${htmlLink('profile')}" aria-label="الملف الشخصي"><i>${icon('user',20)}</i><span>${esc(user)}</span></a></div></div><div class="p-wrap"><nav class="p-private-tabs" aria-label="${workspace}">${all.map(([key,label,glyph])=>`<a href="${htmlLink(key)}"${key===tab ? ' aria-current="page"' : ''}>${icon(glyph,17)}${label}</a>`).join('')}<a href="${htmlLink('context')}">${icon('grid',17)}مساحة العمل</a></nav></div></header>`;
}
export function privateNavItems(supplier) {
    const remoteContext = state.session.remote_booking_context;
    return supplier
        ? [...supplierTabs, ['context', 'مساحة العمل', 'grid']]
        : [...clientTabs, ...(remoteContext?.mode === 'CENTER' && remoteContext.can_create ? [['client-intents', 'طلبات الفروع', 'clipboard']] : []), ['context', 'مساحة العمل', 'grid']];
}
export function clientMasthead(route, supplier) {
    const unread = rows('notifications').filter(row => row.channel === 'APP' && !row.read_at && (!row.recipient_user_id || row.recipient_user_id === currentUser()?.id)).length;
    const workspace = supplier ? 'بوابة المورد' : 'حساب العميل';
    const user = accountLabel();
    const notifRoute = supplier ? 'supplier-notifications' : 'notifications';
    return `<header class="p-private-header"><div class="p-wrap p-private-inner"><div class="p-private-start"><button type="button" class="p-icon-btn p-private-menu-btn" data-p-action="drawer" aria-label="فتح القائمة الجانبية">${icon('menu', 21)}</button><a class="p-private-brand" href="${htmlLink(supplier ? 'supplier' : 'client')}"><span class="p-brand-mark" aria-hidden="true"><i></i></span><span><strong>مراسيم</strong><small>${workspace}</small></span></a></div><div class="p-private-tools">${state.session.modules?.customers ? `<a class="p-private-site" href="${htmlLink('home')}">${icon('arrow-up-right', 17)}موقع ${esc(orgName())}</a>` : ''}<a class="p-icon-btn" href="${htmlLink(notifRoute)}" aria-label="الإشعارات">${icon('bell', 20)}${unread ? `<span class="p-count">${num(unread)}</span>` : ''}</a><a class="p-user-link" href="${htmlLink('profile')}" aria-label="الملف الشخصي"><i>${icon('user', 20)}</i><span>${esc(user)}</span></a></div></div></header>`;
}
export function privateSidebar(route, supplier) {
    const all = privateNavItems(supplier);
    const tab = activeTab(route, supplier);
    const workspace = supplier ? 'بوابة المورد' : 'حساب العميل';
    const user = currentUser();
    return `<aside class="p-private-sidebar" aria-label="${workspace}"><div class="p-side-head"><span class="p-side-badge">${icon(supplier ? 'briefcase' : 'user', 20)}</span><div><strong>${esc(user?.display_name || user?.name || workspace)}</strong><small>${workspace}</small></div></div><nav class="p-side-nav">${all.map(([key, label, glyph]) => `<a href="${htmlLink(key)}"${key === tab ? ' aria-current="page"' : ''}>${icon(glyph, 18)}<span>${label}</span></a>`).join('')}</nav><div class="p-side-footer"><a href="${htmlLink('profile')}">${icon('user', 17)}<span>الملف الشخصي</span></a><a href="${htmlLink('security')}">${icon('shield', 17)}<span>الأمان</span></a>${state.session.modules?.customers ? `<a href="${htmlLink('home')}">${icon('arrow-up-right', 17)}<span>موقع القاعات</span></a>` : ''}<button type="button" class="p-side-logout" data-p-action="logout">${icon('log-out', 17)}<span>تسجيل الخروج</span></button></div></aside>`;
}
export function privateDrawerBody(route, supplier) {
    const all = privateNavItems(supplier);
    const tab = activeTab(route, supplier);
    const user = currentUser();
    const workspace = supplier ? 'بوابة المورد' : 'حساب العميل';
    return `<div class="p-drawer-profile"><i>${icon(supplier ? 'briefcase' : 'user', 22)}</i><span><strong>${esc(user?.display_name || user?.name || workspace)}</strong><small>${esc(user?.email_normalized || user?.email || workspace)}</small></span><a href="${htmlLink('profile')}" class="btn secondary">الملف الشخصي</a></div><nav class="p-drawer-nav" aria-label="${workspace}">${all.map(([key, label, glyph]) => `<a href="${htmlLink(key)}"${key === tab ? ' aria-current="page"' : ''}>${icon(glyph, 20)}${label}${icon('chevron-left', 16)}</a>`).join('')}</nav><div class="p-drawer-footer">${state.session.modules?.customers ? `<a class="btn secondary" href="${htmlLink('home')}">${icon('arrow-up-right', 16)}موقع القاعات</a>` : ''}${state.session.staff ? `<a class="btn secondary" href="./modular.php">${icon('layout', 16)}لوحة الإدارة</a>` : ''}<button type="button" class="btn secondary" data-p-action="logout">${icon('log-out', 16)}تسجيل الخروج</button></div>`;
}

function page(title,{back='',backId='',backLabel='',sub='',side=''}={},body='') {
    return `<div class="p-wrap p-page p-private-page">${pageHead(title,{back,backId,backLabel,sub,side})}${body}</div>`;
}
function accessGate(route,supplier) {
    const user=currentUser(), has=supplier ? hasSupplier() : hasClient();
    if (has) return '';
    const title=supplier?'بوابة المورد':'حساب العميل';
    const params=supplier ? {mode:'supplier'} : {next:route.name,target:route.id,...Object.fromEntries(route.query || [])};
    const prompt=user ? 'الدور المطلوب غير متاح لحسابك' : 'سجّل الدخول لفتح مساحة عملك';
    return page(title,{back:'home'},empty(prompt,'lock',routeBtn(user?'context':'login',user?'فتح مساحة العمل':'تسجيل الدخول','user','primary','',params)));
}
function metrics(items) {
    return `<div class="p-metrics">${items.map(([label,value,glyph,route])=>`<a class="p-metric" href="${htmlLink(route)}"><i>${icon(glyph,22)}</i><span><small>${esc(label)}</small><strong>${esc(value)}</strong></span></a>`).join('')}</div>`;
}
function bookingRow(row) {
    return rowCard({glyph:'calendar',title:toBookingName(row),subtitle:[bookingRef(row),row.branch_name,row.event_start_at ? safeTime(row.event_start_at) : 'الموعد غير محدد'].filter(Boolean).join(' · '),href:link('client-booking',row.id),flags:status(row.state),right:icon('chevron-left',16)});
}
function clientHome() {
    const list=clientBookings();
    const documents=clientDocs().filter(row=>row.state==='ISSUED');
    const active=list.filter(row=>!terminalBookings.includes(row.state));
    const due=list.filter(row=>Number(row.invoice_amount || 0)>Number(row.paid_amount || 0));
    const recent=active.slice(0,5);
    const greeting=accountLabel() ? `مرحبًا، ${accountLabel()}` : 'حساب العميل';
    return page(greeting,{side:routeBtn('client-request','طلب حجز جديد','plus','primary')},`${metrics([['حجوزات نشطة',num(active.length),'calendar','client-bookings'],['مستندات صادرة',num(documents.length),'file','client-docs'],['حجوزات برصيد مستحق',num(due.length),'wallet','client-payments']])}${section('حجوزاتي',dataList(recent,bookingRow,empty('لا توجد حجوزات نشطة','calendar',routeBtn('halls','استكشف القاعات','building'))),routeBtn('client-bookings','عرض الحجوزات','chevron-left'))}`);
}
function clientBookingList(route) {
    const q=(route.query.get('q') || '').trim().toLocaleLowerCase('ar');
    const chosen=route.query.get('state') || '';
    const items=clientBookings();
    const states=[...new Set(items.map(row=>row.state))];
    const filtered=items.filter(row=>(!chosen || row.state===chosen) && (!q || [bookingRef(row),row.hall_name,row.branch_name,eventTypes[row.event_type]].join(' ').toLocaleLowerCase('ar').includes(q)));
    const search=`<form class="p-list-search" data-p-form="client-filter">${field('البحث','q',{type:'search',value:q,placeholder:'رقم الحجز أو اسم القاعة'})}${field('الحالة','state',{options:[['','كل الحالات'],...states.map(key=>[key,statusName(key)])],value:chosen})}<button type="submit" class="btn secondary">${icon('search',16)}بحث</button>${q || chosen ? routeBtn('client-bookings','مسح','x') : ''}</form>`;
    return page('حجوزاتي',{side:routeBtn('client-request','طلب حجز جديد','plus','primary')},`${search}${dataList(filtered,bookingRow,empty('لا توجد حجوزات تطابق البحث','calendar'))}`);
}
function detailTimeline(row) {
    const stamps=[['أُنشئ الطلب',row.created_at],['أُرسل للمراجعة',row.submitted_at],['بدأت مراجعة الطلب',row.first_reviewed_at],['تأكّد الحجز',row.confirmed_at],['بدأت المناسبة',row.started_at],['أُغلق الحجز',row.closed_at],['أُلغي الحجز',row.cancelled_at]].filter(([,stamp])=>stamp);
    return stamps.length ? `<ol class="p-timeline">${stamps.map(([label,value])=>`<li><i></i><div><strong>${label}</strong><small>${esc(safeTime(value))}</small></div></li>`).join('')}</ol>` : '';
}
function bookingAlternative(row) {
    const snapshot=row.policy_snapshot || {};
    const offer=row.state==='CONFIRMED' ? snapshot.move_request : snapshot.alternative;
    const block=row.alternative;
    const alternateDate=offer?.from || block?.use_from;
    if (!offer || !alternateDate) return '';
    const actionAllowed=offer.status==='PENDING' && block?.state==='ACTIVE' && !['CANCELLED','CLOSED'].includes(row.state);
    const title=offer.requested_by==='CUSTOMER' ? 'طلب تغيير الموعد' : 'موعد بديل من الإدارة';
    return panel(title,`<div class="p-sheet-copy">${detailsList([['القاعة',block?.hall_name || publicItem(offer.primary_resource_id)?.name],['من',safeTime(alternateDate)],['إلى',safeTime(offer.to || block?.use_to)],['مهلة الرد',offer.expires_at ? safeTime(offer.expires_at) : ''],['السبب',offer.reason]])}${actionAllowed ? `<div class="p-form-actions">${actionBtn('alternative-reply','رفض الموعد','x','secondary',{id:row.id,response:'reject'})}${actionBtn('alternative-reply','قبول الموعد','check','primary',{id:row.id,response:'accept'})}</div>` : ''}</div>`,status(offer.status));
}
function bookingSelection(row) {
    const snapshot=row.policy_snapshot || {};
    const lines=[...(snapshot.selected_package ? [snapshot.selected_package] : []),...(Array.isArray(snapshot.selected_extras) ? snapshot.selected_extras : [])];
    if (!lines.length) return '';
    return panel('الباقة والإضافات',dataList(lines,item=>rowCard({glyph:'gift',title:item.name,subtitle:`الكمية ${num(item.quantity || 1)}`,right:item.unit_price!=null ? `<strong>${esc(asMoney(item.unit_price,item.currency || currency()))}</strong>` : ''})));
}
function clientBooking(route) {
    const row=ownBooking(route.id);
    if(!row) return routeMissing('تفاصيل الحجز','client-bookings');
    const documents=clientDocs().filter(doc=>doc.booking_id===row.id).slice(0,4);
    const fields=detailsList([['رقم الحجز',bookingRef(row)],['نوع المناسبة',eventTypes[row.event_type] || row.event_type],['الفرع',row.branch_name],['عدد الضيوف',row.expected_guests ? num(row.expected_guests) : ''],['بداية المناسبة',row.event_start_at ? safeTime(row.event_start_at) : 'غير محدد'],['نهاية المناسبة',row.event_end_at ? safeTime(row.event_end_at) : ''],['العربون المطلوب',Number(row.deposit_required)>0 ? asMoney(row.deposit_required,row.deposit_currency) : ''],['تنتهي مهلة الاحتفاظ',row.hold_expires_at ? safeTime(row.hold_expires_at) : '']]);
    const recent=documents.length ? panel('المستندات',dataList(documents,docRow),routeBtn('client-docs','عرض المستندات','chevron-left','secondary','',{booking:row.id})) : '';
    const cancelRequest=row.policy_snapshot?.cancellation_request || row.policy_snapshot?.cancel_request;
    const actions=`<div class="p-booking-actions">${row.state==='DRAFT' ? `${routeBtn('client-request','تعديل المسودة','edit','secondary',row.id,{edit:'1'})}${actionBtn('submit-draft','إرسال المسودة','send','primary',{id:row.id})}` : ''}${canPayBooking(row) ? routeBtn('client-payments','المدفوعات','wallet','secondary','',{booking:row.id}) : ''}${row.state==='CONFIRMED' ? routeBtn('client-change','طلب تغيير الموعد','calendar','secondary',row.id) : ''}${canCancelBooking(row) && !cancelRequest ? actionBtn('booking-cancel',row.state==='CONFIRMED'?'طلب إلغاء':'إلغاء الطلب','x','secondary',{id:row.id}) : ''}${row.state!=='DRAFT' ? routeBtn('client-complaint','إرسال شكوى','message','secondary',row.id) : ''}${printLink('booking',row.id,'طباعة ملخص الحجز')}</div>`;
    return page(toBookingName(row),{back:'client-bookings',backLabel:'حجوزاتي',sub:bookingRef(row),side:status(row.state)},`${actions}<div class="p-panel-grid">${panel('تفاصيل المناسبة',`${fields}${row.policy_snapshot?.requirements ? `<div class="p-note"><strong>متطلبات التنفيذ</strong><p>${esc(row.policy_snapshot.requirements)}</p></div>` : ''}${row.note ? `<div class="p-note"><strong>ملاحظات الطلب</strong><p>${esc(row.note)}</p></div>` : ''}${cancelRequest ? `<p class="p-form-message" data-kind="info">سُجّل طلب الإلغاء للإدارة.</p>` : ''}${attachmentLinks('target_booking_id',row.id)}`)}${panel('سجل الحالة',detailTimeline(row))}${bookingAlternative(row)}${bookingSelection(row)}${recent}</div>`);
}
function useType(item) { return String(item.offering || '').toUpperCase(); }
function matchingPackages(item,publicItems) {
    return publicItems.filter(option=>['PACKAGE','OFFER'].includes(catalogItemKind(option)) && (!item || [item.unit_id,org().id].includes(option.unit_id)));
}
function matchingExtras(item,publicItems) {
    return publicItems.filter(option=>catalogItemKind(option)==='SERVICE' && (!item || [item.unit_id,org().id].includes(option.unit_id)));
}
function selectHalls(all) {
    return [['','اختر القاعة'],...all.map(row=>[row.id,`${row.name}${unitOf(row) ? ` · ${nameOf(unitOf(row))}` : ''}`])];
}
function packageChoices(item,selected='') {
    const list=matchingPackages(item,pub('items'));
    return field('الباقة أو العرض','package_id',{options:[['','القاعة فقط'],...list.map(option=>[option.id,option.base_price!=null ? `${option.name} · ${asMoney(option.base_price,option.currency_code)}` : option.name])],value:selected});
}
function extraChoices(item,current={}) {
    const list=matchingExtras(item,pub('items'));
    if (!list.length) return '';
    return `<fieldset class="p-extra-choice"><legend>الإضافات الاختيارية</legend><div class="p-extra-grid">${list.map(option=>`<label><span><strong>${esc(option.name)}</strong>${option.base_price!=null ? `<small>${esc(asMoney(option.base_price,option.currency_code))}</small>` : ''}</span><input type="number" name="extra_${attr(option.id)}" min="0" max="999" step="1" value="${attr(current[option.id] || '0')}" aria-label="${attr(`كمية ${option.name}`)}"></label>`).join('')}</div></fieldset>`;
}
function periodTimes(period) {
    return period==='morning' ? ['10:00','14:00'] : ['17:00','22:00'];
}
function requestSource(route) {
    const query=route.query;
    const draft=query.get('edit')==='1' ? ownBooking(route.id) : null;
    const deviceId=query.get('local');
    const saved=deviceId ? localDrafts.find(row=>row.id===deviceId) : null;
    const payload=saved?.payload || {};
    const packageId=query.get('package') || '';
    const expectedPackage=publicItem(packageId);
    const date=query.get('date') || '';
    const [start,end]=periodTimes(query.get('period'));
    const intendedOffer=!draft&&!saved&&Boolean(packageId);
    const validOffer=expectedPackage && ['SERVICE','OFFER','PACKAGE'].includes(catalogItemKind(expectedPackage));
    const invalidOffer=intendedOffer&&!validOffer;
    const allowedHalls=pub('items').filter(item=>isHall(item)&&(!intendedOffer||(validOffer&&[item.unit_id,org().id].includes(expectedPackage.unit_id))));
    const preSelected=payload.resource_id || draft?.resource_id || draft?.policy_snapshot?.primary_resource_id || route.id || '';
    const selected=lookup(allowedHalls,preSelected);
    const extras=payload.extras || draft?.policy_snapshot?.selected_extras || [];
    const extraSelection=Object.fromEntries(extras.map(line=>[line.item_id || line.id,Number(line.quantity || 1)]));
    if(expectedPackage && !['PACKAGE','OFFER'].includes(useType(expectedPackage))) extraSelection[expectedPackage.id]=1;
    return {draft,saved,deviceId,allowedHalls,selected,invalidOffer,intendedOffer,expectedPackage,packageId:payload.package_id || draft?.policy_snapshot?.selected_package?.id || (expectedPackage && ['PACKAGE','OFFER'].includes(useType(expectedPackage)) ? packageId : ''),extraSelection,
        start:payload.start || zoneInput(draft?.event_start_at,draft?.display_timezone) || (date ? `${date}T${start}` : ''),
        end:payload.end || zoneInput(draft?.event_end_at,draft?.display_timezone) || (date ? `${date}T${end}` : ''),
        event:payload.event_type || draft?.event_type || 'WEDDING',guests:payload.expected_guests || draft?.expected_guests || query.get('guests') || '',
        note:payload.note || draft?.note || '',requirements:payload.requirements || draft?.policy_snapshot?.requirements || ''};
}
function requestActionMarkup(branch,{draft=false,onDevice=false,online=isOnline()}={}) {
    const r=remoteBranchInfo(branch);
    const connected=online?'':' hidden';
    const check=`<span data-server-online${connected}>${actionBtn('request-check','تحقّق من الموعد','clock','secondary')}</span>`;
    if(r){
        const allowed=!draft&&!onDevice&&remoteSubmitAllowed(branch,state.session.remote_booking_context,online);
        const name=r.mode==='PENDING_REQUEST'?'إرسال طلب مبدئي غير مؤكد':'طلب مباشر من الفرع — غير مؤكد';
        const reason=(draft||onDevice)?'لا يمكن تحويل مسودة حجز سابقة إلى طلب مستقل تلقائيًا؛ افتح طلبًا جديدًا.':!online?'اتصل أولًا بخادم المنشأة لإرسال الطلب الموقّع.':!allowed?'إرسال الطلب غير متاح الآن وفق سياسة الفرع أو صلاحيات الحساب.':'';
        return `${check}<button type="submit" class="btn primary" data-mode="intent"${allowed?'':' disabled'}>${icon('send',18)}${esc(name)}</button>${reason?`<p class="p-muted">${esc(reason)}</p>`:''}`;
    }
    const localButton=!draft?`<button class="btn secondary" type="submit" data-mode="local">${icon('save',17)}${onDevice?'تحديث المسودة المحلية':'حفظ على الجهاز'}</button>`:'';
    const serverDraft=!onDevice?`<button class="btn secondary" type="submit" data-mode="draft" data-server-online${connected}>${icon('file',17)}حفظ مسودة${draft?' الحجز':''}</button>`:'';
    const send=onDevice?'':`<button class="btn primary" type="submit" data-mode="send" data-server-online${connected}>${icon('send',18)}إرسال الطلب</button>`;
    return check+localButton+serverDraft+send;
}
function remoteRequestBranch(form) {
    const selected=publicItem(form.elements.resource_id?.value);
    if(selected)return unitOf(selected);
    const offer=publicItem(form.dataset.pIntentOffer||'');
    return offer?unitOf(offer):null;
}
function refreshRequestActions(form) {
    if(!form || form.getAttribute('aria-busy')==='true')return;
    const branch=remoteRequestBranch(form);
    const notice=form.querySelector('[data-p-remote-notice]'),actions=form.querySelector('[data-p-request-actions]');
    if(notice)notice.innerHTML=renderRemoteNotice(branch);
    if(actions)actions.innerHTML=requestActionMarkup(branch,{draft:!!form.dataset.id,onDevice:!!form.dataset.local});
}
function clientIntents() {
    const context=state.session.remote_booking_context;
    if(context?.mode!=='CENTER'||!context.can_create)return routeMissing('طلبات الفروع','client-bookings');
    return page('طلبات الفروع',{back:'client-bookings',backLabel:'حجوزاتي',side:actionBtn('remote-intents-refresh','تحديث الحالات','refresh-cw','secondary')},panel('الطلبات غير المؤكدة',renderIntentRegion()));
}
function clientRequest(route) {
    const bits=requestSource(route);
    if (route.query.get('edit')==='1' && (!bits.draft || bits.draft.state!=='DRAFT')) return routeMissing('تعديل المسودة','client-bookings');
    if(bits.invalidOffer || (bits.intendedOffer&&!bits.allowedHalls.length))return routeMissing('العنصر أو القاعة المتوافقة لم تعد منشورة','catalog');
    const online=isOnline();
    const onDevice=Boolean(bits.deviceId);
    const options=selectHalls(bits.allowedHalls);
    const ws=field('القاعة','resource_id',{options,value:bits.selected?.id || '',required:true,full:true})+field('نوع المناسبة','event_type',{options:Object.entries(eventTypes),value:bits.event,required:true})+field('عدد الضيوف','expected_guests',{type:'number',min:1,max:bits.selected?.capacity || 9999,value:bits.guests,placeholder:'مثال: ٢٥٠'})+field('بداية المناسبة','start',{type:'datetime-local',value:bits.start,required:true})+field('نهاية المناسبة','end',{type:'datetime-local',value:bits.end,required:true})+`<div class="p-full" data-p-package-field>${packageChoices(bits.selected,bits.packageId)}</div><div class="p-full" data-p-extras-field>${extraChoices(bits.selected,bits.extraSelection)}</div>`+field('متطلبات تنفيذ إضافية (كل بند في سطر)','requirements',{type:'textarea',value:bits.requirements,max:2500,full:true,placeholder:'متطلبات خاصة أو تجهيزات إضافية'})+field('ملاحظات الطلب','note',{type:'textarea',value:bits.note,max:2500,full:true});
    const selectedBranch=unitOf(bits.selected)||unitOf(bits.expectedPackage);
    const connected=online ? '' : ' hidden';
    const inApp=`<form class="p-form" data-p-form="booking-request" data-id="${attr(bits.draft?.id || '')}" data-local="${attr(bits.deviceId || '')}" data-p-intent-offer="${attr(bits.intendedOffer?bits.expectedPackage?.id||'':'')}"><div class="p-form-grid">${ws}</div><div data-p-remote-notice>${renderRemoteNotice(selectedBranch)}</div><p class="p-form-message" data-p-message hidden role="status"></p><div class="p-form-actions" data-p-request-actions>${requestActionMarkup(selectedBranch,{draft:!!bits.draft,onDevice,online})}</div></form>`;
    const readState=`<p class="p-form-message" data-kind="info" data-server-offline${online ? ' hidden' : ''}>${bits.draft?'يمكن حفظ تعديلات هذه المسودة عند عودة الاتصال بالخادم.':'يمكنك حفظ المسودة على هذا الجهاز ثم مزامنتها عند عودة الاتصال.'}</p>`;
    const scopeNote=!bits.allowedHalls.length ? empty('لا توجد قاعات منشورة للاختيار','calendar',routeBtn('halls','عرض القاعات')) : bits.intendedOffer?`<p class="p-note">اختر قاعة متوافقة مع ${esc(bits.expectedPackage.name)} · ${esc(nameOf(unitOf(bits.expectedPackage))||orgName())}</p>`:'';
    const slotZone=bits.selected ? unitOf(bits.selected)?.timezone_name || org().timezone_name : org().timezone_name;
    const synchronize=`<span data-server-online${connected}>${actionBtn('sync-local','مزامنة المسودات','refresh-cw','secondary')}</span>`;
    const media=`<div class="p-panel-grid p-request-grid">${panel('بيانات المناسبة',`${readState}${scopeNote}${inApp}`,slotZone ? `<span class="p-badge" data-p-request-tz>${esc(slotZone==='Asia/Aden'?'توقيت اليمن':slotZone)}</span>` : '')}${panel('المسودات على هذا الجهاز','<div data-p-local-drafts aria-live="polite"><p class="p-muted">جارٍ تحميل المسودات…</p></div>',synchronize)}</div>`;
    return page(bits.draft?'تعديل طلب الحجز':'طلب حجز جديد',{back:'client-bookings',backLabel:'حجوزاتي'},media);
}
function clientChange(route) {
    const row=ownBooking(route.id);
    if (!row || row.state!=='CONFIRMED') return routeMissing('طلب تغيير الموعد','client-bookings');
    const halls=pub('items').filter(item=>isHall(item) && item.unit_id===row.unit_id);
    const fields=(halls.length ? field('القاعة','resource_id',{options:selectHalls(halls),value:row.resource_id,required:true,full:true}) : '')+field('البداية المطلوبة','start',{type:'datetime-local',required:true,value:zoneInput(row.event_start_at,row.display_timezone)})+field('النهاية المطلوبة','end',{type:'datetime-local',required:true,value:zoneInput(row.event_end_at,row.display_timezone)})+field('سبب تغيير الموعد','reason',{type:'textarea',required:true,max:700,full:true});
    return page('طلب تغيير الموعد',{back:'client-booking',backId:row.id,backLabel:'تفاصيل الحجز',sub:bookingRef(row)},panel('الموعد المقترح',form('booking-change',fields,'إرسال طلب التغيير',{values:{id:row.id}})));
}
function docRow(row) {
    const name=clientDocNames[row.doc_kind] || 'مستند';
    const active=row.state==='ISSUED';
    const due=row.due_at ? Date.parse(String(row.due_at).replace(' ','T')+'Z') : null;
    const next=active && ['QUOTE','CONTRACT'].includes(row.doc_kind) && !row.accepted_at && (!due || due>=Date.now()) ? actionBtn('doc-accept','مراجعة وموافقة','check','primary',{id:row.id}) : '';
    const pay=active && row.doc_kind==='INVOICE' && canPayBooking(ownBooking(row.booking_id) || {state:'DRAFT'}) ? routeBtn('client-pay','تسجيل دفعة','wallet','secondary',row.booking_id,{invoice:row.id}) : '';
    return rowCard({glyph:'file',title:`${name} · ${documentRef(row)}`,subtitle:[row.booking_ref,row.issued_at ? dt(row.issued_at) : '',row.total_amount!=null ? asMoney(row.total_amount,row.currency_code) : ''].filter(Boolean).join(' · '),flags:row.accepted_at ? '<span class="p-badge success">تمت الموافقة</span>' : status(row.state),right:`${printLink('document',row.id)}${next}${pay}`});
}
function clientDocsPage(route) {
    const requested=route.query.get('booking');
    const kind=route.query.get('kind') || '';
    const all=clientDocs().filter(row=>!requested || row.booking_id===requested);
    const list=all.filter(row=>!kind || row.doc_kind===kind);
    const filter=all.length ? `<div class="p-filter-chips"><a class="p-chip" href="${htmlLink('client-docs','',{booking:requested || ''})}"${!kind?' aria-current="true"':''}>الكل</a>${[...new Set(all.map(row=>row.doc_kind))].map(key=>`<a class="p-chip" href="${htmlLink('client-docs','',{booking:requested || '',kind:key})}"${key===kind?' aria-current="true"':''}>${esc(clientDocNames[key] || 'مستند')}</a>`).join('')}</div>` : '';
    return page('المستندات',{back:requested?'client-booking':'',backId:requested || '',backLabel:'تفاصيل الحجز'},`${filter}${dataList(list,docRow,empty('لا توجد مستندات صادرة في هذا العرض','file'))}`);
}
function balanceRow(row) {
    const due=Math.max(0,Number(row.invoice_amount || 0)-Number(row.paid_amount || 0));
    const word=due ? `${asMoney(due,row.currency_code)} مستحق` : 'الرصيد المستحق مسدّد';
    return rowCard({glyph:'wallet',title:toBookingName(row),subtitle:`${bookingRef(row)} · ${word}`,href:link('client-booking',row.id),right:canPayBooking(row) ? routeBtn('client-pay','تسجيل تحويل','plus','secondary',row.id) : ''});
}
function paymentRow(row) {
    const ref=row.external_reference || row.booking_ref || '';
    return rowCard({glyph:'wallet',title:`${opLabel(row)} · ${moneyOf(row)}`,subtitle:[ref,channelLabels[row.channel],dt(row.created_at,true)].filter(Boolean).join(' · '),href:link('client-attempt',row.id),flags:status(row.state),right:icon('chevron-left',16)});
}
function clientPayments(route) {
    const booking=route.query.get('booking');
    const items=clientBookings().filter(row=>!booking || row.id===booking);
    const operations=clientOps().filter(row=>!booking || row.booking_id===booking);
    return page('المدفوعات',{back:booking?'client-booking':'',backId:booking || '',backLabel:'تفاصيل الحجز',side:items.length && items.some(canPayBooking) ? routeBtn('client-pay','تسجيل تحويل بنكي','plus','primary',booking || '') : ''},`<div class="p-panel-grid">${panel('أرصدة الحجوزات',dataList(items,balanceRow,empty('لا توجد أرصدة حجوزات','wallet')))}${panel('الحركات ومحاولات المطابقة',dataList(operations,paymentRow,empty('لا توجد حركات مالية مسجلة','wallet')))}</div>`);
}
function invoiceOptions(bookingId) {
    return [['','بدون ربط بفاتورة'],...clientDocs().filter(doc=>doc.booking_id===bookingId && doc.doc_kind==='INVOICE' && doc.state==='ISSUED').map(doc=>[doc.id,`${documentRef(doc)} · ${asMoney(doc.total_amount,doc.currency_code)}`])];
}
function paymentChannels(unit,curr) {
    return [['','الحساب البنكي الافتراضي للفرع'],...rows('paymentAccounts').filter(a=>a.unit_id===unit&&a.currency_code===curr).map(a=>[a.id,a.account_name+' · '+a.display_reference])];
}
function clientPay(route) {
    const bookable=clientBookings().filter(canPayBooking);
    const row=route.id ? lookup(bookable,route.id) : bookable[0];
    if (!row) return page('تسجيل التحويل البنكي',{back:'client-payments'},empty('لا توجد حجوزات متاحة لتسجيل دفعة','wallet'));
    const invoices=invoiceOptions(row.id);
    const invoice=route.query.get('invoice') || (invoices.length===2 ? invoices[1][0] : '');
    const selectedDoc=lookup(clientDocs(),invoice);
    const unit=rows('branches').find(branch=>branch.id===row.unit_id) || unitOf(publicItem(row.resource_id));
    const endCurrency=selectedDoc?.currency_code || row.currency_code || currency();
    const due=Math.max(0,Number(row.invoice_amount)-Number(row.paid_amount));
    const fields=field('الحجز','booking_id',{options:bookable.map(item=>[item.id,`${bookingRef(item)} · ${toBookingName(item)}`]),value:row.id,required:true,full:true})+`<div class="p-full" data-p-pay-invoice>${field('الفاتورة','invoice_id',{options:invoices,value:invoice})}</div>`+field('الغرض','purpose',{options:[['RENT','سداد حجز أو قسط'],['ADVANCE','دفعة مقدّمة للحجز'],['DEPOSIT','تأمين مسترد']],value:invoice?'RENT':'ADVANCE',required:true})+field('المبلغ المحوّل','amount',{type:'number',min:'0.0001',step:'0.0001',required:true,placeholder:due ? String(due) : ''})+`<div class="p-full" data-p-pay-channel>${field('الحساب البنكي','channel_account_id',{options:paymentChannels(row.unit_id,endCurrency),full:true})}</div>`+field('مرجع الحوالة البنكية','reference',{required:true,max:160,full:true})+field('صورة التحويل أو الإيصال','proof',{type:'file',accept:fileAccept,full:true,hint:'PDF أو صورة، حتى ٥ ميغابايت.'})+hidden('currency',endCurrency);
    const contact=phoneLink(contactPhone(unit || org()));
    return page('تسجيل تحويل بنكي',{back:'client-payments',backLabel:'المدفوعات'},`<div class="p-panel-grid">${panel('بيانات التحويل',form('payment-attempt',fields,'إرسال التحويل للمطابقة'),`<span class="p-badge" data-p-pay-currency>${esc(endCurrency)}</span>`)}${panel('متابعة المطابقة',`<div class="p-sheet-copy"><p>أرسل رقم التحويل بعد تنفيذ الحوالة إلى الحساب المعتمد لدى الفرع. تُحدّث حالة الدفعة ويصدر سند القبض بعد المطابقة.</p>${contact}</div>`)}</div>`);
}
function clientAttempt(route) {
    const row=lookup(clientOps(),route.id);
    if (!row) return routeMissing('تفاصيل محاولة الدفع','client-payments');
    const receipts=clientDocs().filter(doc=>doc.operation_id===row.id);
    const canAdd=['PENDING_VERIFICATION','REQUIRES_REVIEW','DRAFT'].includes(row.state);
    const proof=attachmentLinks('target_operation_id',row.id);
    const facts=detailsList([['الحجز',row.booking_ref],['مرجع الحوالة',row.external_reference],['القناة',channelLabels[row.channel]],['المبلغ',moneyOf(row)],['تاريخ التسجيل',safeTime(row.created_at)],['تاريخ المطابقة',row.verified_at ? safeTime(row.verified_at) : ''],['تاريخ الترحيل',row.posted_at ? safeTime(row.posted_at) : '']]);
    const content=`<div class="p-panel-grid">${panel('بيانات الحركة',`${facts}${proof}${canAdd ? `<div class="p-form-actions">${actionBtn('operation-proof','إرفاق إيصال التحويل','upload','secondary',{id:row.id})}</div>` : ''}`)}${receipts.length ? panel('السندات الصادرة',dataList(receipts,docRow)) : ''}</div>`;
    return page(opLabel(row),{back:'client-payments',sub:row.booking_ref,side:status(row.state)},content);
}
function complaints(bookingId) {
    return rows('workOrders').filter(row=>row.work_kind==='COMPLAINT' && row.booking_id===bookingId);
}
function clientComplaint(route) {
    const row=ownBooking(route.id);
    if(!row) return routeMissing('رفع شكوى','client-bookings');
    const fields=field('موضوع الشكوى','title',{required:true,max:180,full:true})+field('وصف المشكلة','note',{type:'textarea',required:true,max:3500,full:true})+field('إرفاق دليل','proof',{type:'file',accept:fileAccept,full:true,hint:'PDF أو صورة، حتى ٥ ميغابايت.'});
    const past=complaints(row.id);
    const existing=past.length ? panel('الشكاوى المسجلة',dataList(past,work=>rowCard({glyph:'message',title:work.title,subtitle:[orderRef(work),dt(work.created_at)].filter(Boolean).join(' · '),flags:status(work.state),right:attachmentLinks('target_work_order_id',work.id)}))) : '';
    return page('الشكوى ومتابعتها',{back:'client-booking',backId:row.id,backLabel:'تفاصيل الحجز',sub:bookingRef(row)},`<div class="p-panel-grid">${panel('شكوى جديدة',form('complaint',fields,'إرسال الشكوى',{values:{id:row.id}}))}${existing}</div>`);
}

function orderRow(row) {
    return rowCard({glyph:'clipboard',title:row.title,subtitle:[orderRef(row),row.branch_name,`التسليم ${safeTime(row.due_at)}`].filter(Boolean).join(' · '),href:link('supplier-order',row.id),flags:status(row.state),right:icon('chevron-left',16)});
}
function supplierHome() {
    const orders=supplierOrders();
    const work=orders.filter(row=>!['CANCELLED','DECLINED','CLOSED','DELIVERED'].includes(row.state));
    const pending=work.filter(row=>row.state==='ISSUED' && !row.response_code);
    const delivered=orders.filter(row=>['SUBMITTED','PART_ACCEPTED','DELIVERED'].includes(row.state));
    return page(accountLabel() ? `مرحبًا، ${accountLabel()}` : 'بوابة المورد',{side:routeBtn('supplier-orders','أوامر العمل','clipboard','primary')},`${metrics([['أوامر تنتظر ردك',num(pending.length),'clock','supplier-orders'],['أوامر مفتوحة',num(work.length),'clipboard','supplier-orders'],['أوامر تم تسليمها',num(delivered.length),'check-circle','supplier-orders']])}${section('أوامر العمل المفتوحة',dataList(work.slice(0,6),orderRow,empty('لا توجد أوامر عمل مفتوحة','clipboard')),routeBtn('supplier-orders','عرض جميع الأوامر','chevron-left'))}`);
}
function supplierOrderList(route) {
    const chosen=route.query.get('state') || '';
    const q=(route.query.get('q') || '').trim().toLocaleLowerCase('ar');
    const list=supplierOrders();
    const states=[...new Set(list.map(row=>row.state))];
    const matching=list.filter(row=>(!chosen || row.state===chosen) && (!q || [row.title,row.booking_ref,orderRef(row)].join(' ').toLocaleLowerCase('ar').includes(q)));
    const filters=`<form class="p-list-search" data-p-form="supplier-filter">${field('البحث','q',{type:'search',value:q,placeholder:'عنوان الأمر أو رقمه'})}${field('الحالة','state',{options:[['','كل الحالات'],...states.map(code=>[code,statusName(code)])],value:chosen})}<button type="submit" class="btn secondary">${icon('search',16)}بحث</button>${q || chosen ? routeBtn('supplier-orders','مسح','x') : ''}</form>`;
    return page('أوامر العمل',{back:'supplier'},`${filters}${dataList(matching,orderRow,empty('لا توجد أوامر تطابق البحث','clipboard'))}`);
}
function supplierLine(row,order) {
    const title=row.description;
    const unit=row.unit_code && /[\u0600-\u06FF]/.test(row.unit_code) ? row.unit_code : '';
    const info=[`المطلوب ${num(lineQty(row))}${unit ? ' '+unit : ''}`,`المقبول ${num(acceptedQty(row))}`,row.agreed_unit_cost!=null ? asMoney(row.agreed_unit_cost,order.currency_code) : '',row.note].filter(Boolean).join(' · ');
    return rowCard({glyph:'clipboard',title,subtitle:info,flags:status(row.state),right:attachmentLinks('target_work_line_id',row.id)});
}
function supplierOrder(route) {
    const row=orderById(route.id);
    if (!row) return routeMissing('تفاصيل أمر العمل','supplier-orders');
    const canRespond=row.state==='ISSUED' && row.response_code!=='PROPOSE';
    const actions=`<div class="p-booking-actions">${canRespond ? `${actionBtn('order-respond','قبول الأمر','check','primary',{id:row.id,response:'accept'})}${actionBtn('order-respond','اقتراح موعد','calendar','secondary',{id:row.id,response:'propose'})}${actionBtn('order-respond','اعتذار','x','secondary',{id:row.id,response:'decline'})}` : ''}${canDeliver(row) ? routeBtn('supplier-progress','تسجيل التقدم أو التسليم','clipboard','primary',row.id) : ''}${printLink('work',row.id,'طباعة أمر العمل')}</div>`;
    const facts=detailsList([['رقم الأمر',orderRef(row)],['مرجع المناسبة',row.booking_ref],['الفرع',row.branch_name],['المورد',row.supplier_name],['موعد التسليم',safeTime(row.due_at)],['آخر موعد للرد',row.response_due_at ? safeTime(row.response_due_at) : ''],['ملاحظة الرد',row.response_note],['شرط الدفعة المقدّمة',row.advance_condition]]);
    const lines=dataList(supplierLines(row.id),item=>supplierLine(item,row),empty('لا توجد بنود في الأمر','clipboard'));
    return page(row.title,{back:'supplier-orders',backLabel:'أوامر العمل',sub:orderRef(row),side:status(row.state)},`${actions}<div class="p-panel-grid">${panel('التفاصيل والمواصفات',`${facts}<p class="p-note">${esc(row.specification)}</p>${attachmentLinks('target_work_order_id',row.id)}`)}${panel('بنود التنفيذ',lines)}</div>`);
}
function supplierProgress(route) {
    const order=orderById(route.id);
    if (!order) return routeMissing('تقدم أمر العمل','supplier-orders');
    if (!canDeliver(order)) return page('تقدم أمر العمل',{back:'supplier-order',backId:route.id,backLabel:'تفاصيل الأمر',sub:order.title},empty('لا توجد إجراءات تنفيذ متاحة في الحالة الحالية','clipboard',routeBtn('supplier-order','عرض الأمر','arrow-left','primary',route.id)));
    const all=[...supplierLines(order.id)];
    const eligible=all.filter(row=>openQty(row)>0 && ['OPEN','IN_PROGRESS','PART_ACCEPTED','RETURNED'].includes(row.state));
    const attachments=rows('attachments').filter(row=>row.target_work_order_id===order.id && row.file_purpose==='DELIVERY_PROOF' && row.state==='CLEAN');
    const progress=field('نسبة الإنجاز','progress',{type:'number',min:0,max:100,step:1,required:true,placeholder:'٠ – ١٠٠'})+field('البند','line_id',{options:[['','الأمر كاملًا'],...eligible.map(row=>[row.id,row.description])],full:false})+field('ملاحظات التقدم','note',{type:'textarea',max:700,full:true});
    const submission=eligible.length ? `<div class="p-full p-delivery-lines">${eligible.map(row=>field(`${row.description} · المتبقي ${num(openQty(row))}`,`qty_${row.id}`,{type:'number',value:openQty(row),min:0,max:openQty(row),step:'0.001',full:true})).join('')}</div>${field('دليل التسليم','proof',{type:'file',accept:fileAccept,required:!attachments.length,full:true,hint:'PDF أو صورة، حتى ٥ ميغابايت.'})}${field('ملاحظات التسليم','note',{type:'textarea',max:700,full:true})}` : '';
    return page('تقدم أمر العمل والتسليم',{back:'supplier-order',backId:order.id,backLabel:'تفاصيل الأمر',sub:order.title},`<div class="p-panel-grid">${panel('تحديث التقدم',form('work-progress',progress,'حفظ التحديث',{values:{id:order.id}}))}${panel('إرسال للفحص',submission ? `${form('work-submit',submission,'إرسال الكميات للفحص',{values:{id:order.id}})}${attachmentLinks('target_work_order_id',order.id)}` : empty('لا توجد كميات مفتوحة للتسليم','check'))}</div>`);
}
function statementTotals(all) {
    const posted=all.filter(row=>row.state==='POSTED');
    const bucket=new Map();
    const kinds={SUPPLIER_ACCRUAL:['accrual',1],SUPPLIER_ADVANCE:['advance',1],ADVANCE_OFFSET:['offset',1],SUPPLIER_PAYOUT:['payout',1]};
    for(const row of posted) {
        const related=row.op_kind==='REVERSAL' ? all.find(original=>original.id===row.source_op_id) : row;
        const rule=kinds[related?.op_kind];
        if (!rule) continue;
        const money=row.settlement_currency || row.source_currency || currency();
        if(!bucket.has(money)) bucket.set(money,{accrual:0,advance:0,offset:0,payout:0});
        const totals=bucket.get(money);
        totals[rule[0]]+=Number(row.settlement_amount || row.source_amount || 0)*(row.op_kind==='REVERSAL' ? -1 : 1);
    }
    if(!bucket.size) return '';
    return `<div class="p-statement-summary">${[...bucket.entries()].map(([key,values])=>`<div class="p-statement-currency">${detailsList([['المستحقات المثبتة',asMoney(values.accrual,key)],['المقدّم',asMoney(values.advance,key)],['المسوّى من المقدّم',asMoney(values.offset,key)],['المصروف',asMoney(values.payout,key)],['صافي المستحق',asMoney(values.accrual-values.payout-values.offset,key)]])}</div>`).join('')}</div>`;
}
function supplierStatement(route) {
    const q=route.query;
    const from=q.get('from') || '';
    const to=q.get('to') || '';
    const records=supplierOps().filter(row=>{
        const date=String(row.posted_at || row.created_at || '').slice(0,10);
        return (!from || date>=from) && (!to || date<=to);
    });
    const filter=`<form class="p-list-search p-print-hide" data-p-form="statement-filter">${field('من','from',{type:'date',value:from})}${field('إلى','to',{type:'date',value:to})}<button type="submit" class="btn secondary">${icon('filter',17)}عرض الفترة</button>${from || to ? routeBtn('supplier-statement','مسح','x') : ''}</form>`;
    const facts=records.length ? `<div class="p-table-wrap"><table class="p-table"><thead><tr><th>الحركة</th><th>المرجع</th><th>التاريخ</th><th>المبلغ</th><th>الحالة</th></tr></thead><tbody>${records.map(row=>`<tr><td>${esc(opLabel(row))}</td><td dir="auto">${esc(row.external_reference || row.booking_ref || '—')}</td><td>${esc(safeTime(row.posted_at || row.created_at))}</td><td>${esc(moneyOf(row))}</td><td>${status(row.state)}</td></tr>`).join('')}</tbody></table></div>` : empty('لا توجد حركات في الفترة المحددة','wallet');
    const print=records.length ? actionBtn('print-page','طباعة الكشف','printer','secondary') : '';
    return page('كشف المستحقات',{back:'supplier',sub:[from,to].filter(Boolean).join(' — '),side:print},`${filter}${statementTotals(records)}${panel('حركات المستحقات والصرف',facts)}`);
}
export function renderPrivate(route,supplier) {
    const gate=accessGate(route,supplier);
    if(gate) return gate;
    const views={client:clientHome,'client-bookings':clientBookingList,'client-intents':clientIntents,'client-request':clientRequest,'client-booking':clientBooking,'client-change':clientChange,'client-docs':clientDocsPage,'client-payments':clientPayments,'client-pay':clientPay,'client-attempt':clientAttempt,'client-complaint':clientComplaint,supplier:supplierHome,'supplier-orders':supplierOrderList,'supplier-order':supplierOrder,'supplier-progress':supplierProgress,'supplier-statement':supplierStatement};
    return views[route.name](route);
}

function showDrafts() {
    const region=document.querySelector('[data-p-local-drafts]');
    if (!region) return;
    const text={pending:'بانتظار المزامنة',retry:'بانتظار إعادة المحاولة',conflict:'يتطلب تعديلًا'};
    region.innerHTML=dataList(localDrafts,draft=>rowCard({glyph:'file',title:draft.description,subtitle:[dt(draft.updatedAt,true),draft.error].filter(Boolean).join(' · '),flags:`<span class="p-badge${draft.state==='conflict'?' danger':''}">${esc(text[draft.state])}</span>`,href:link('client-request','',{local:draft.id}),right:actionBtn('delete-local','حذف','trash','secondary',{id:draft.id})}),empty('لا توجد مسودات محلية','file'));
}
async function loadDeviceDrafts() {
    const [account,organization]=draftScope();
    if (!account || !organization) return;
    try {
        const updated=await listDrafts(account,organization);
        if (draftScope().join(':')!==`${account}:${organization}`) return;
        localDrafts=updated;
        draftAccount=`${account}:${organization}`;
        showDrafts();
    } catch(error) {
        const region=document.querySelector('[data-p-local-drafts]');
        if (region) region.textContent=error.message || 'تعذّر فتح المسودات المحلية.';
    }
}
function replaceLocalForm(route) {
    const host=document.querySelector('.p-request-grid > .p-panel');
    if (!host || !route.query.has('local')) return;
    const template=document.createElement('template');
    template.innerHTML=clientRequest(route);
    const updated=template.content.querySelector('.p-request-grid > .p-panel');
    if(updated) host.replaceWith(updated);
}
export async function privateAfter(route) {
    if(route.name==='client-intents' && hasClient())await loadIntentRegion('CENTER_CUSTOMER',document.querySelector('[data-remote-intent-region]'));
    if(route.name==='client-request' && hasClient()) {
        const scope=draftScope().join(':');
        if(draftAccount!==scope) localDrafts=[];
        await loadDeviceDrafts();
        if (state.route?.name==='client-request' && state.route.query.get('local')===route.query.get('local')) replaceLocalForm(route);
    }
}
function extrasFrom(data) {
    return Object.entries(data).flatMap(([key,value])=>key.startsWith('extra_') && Number(value)>0 ? [{item_id:key.slice(6),quantity:Number(value)}] : []);
}
function bookingPayload(data) {
    if (!data.resource_id || !data.start || !data.end) throw new Error('اختر القاعة ووقت البداية والنهاية.');
    if (data.start>=data.end) throw new Error('يجب أن يكون وقت النهاية بعد وقت البداية.');
    return {resource_id:data.resource_id, start:data.start, end:data.end, event_type:data.event_type, expected_guests:data.expected_guests || undefined, package_id:data.package_id || '', extras:extrasFrom(data), note:data.note || '', requirements:data.requirements || '', source_channel:'WEB'};
}
function checkFile(file) {
    if(isFile(file) && file.size>5*1024**2) throw new Error('اختر ملفًا حجمه ٥ ميغابايت أو أقل.');
}
function updatedRow(key,fallback,result) {
    const current=rows(key).find(row=>row.id===result?.id || row.id===fallback?.id);
    const version=result?.row_version || result?.version;
    return version ? {...(current || fallback),id:result.id || fallback?.id,row_version:version} : current || fallback;
}
function docDetails(row) {
    const snapshot=row.terms_snapshot || {};
    const terms=snapshot.terms || snapshot.text || snapshot.notes || '';
    const details=rows('documentLines').filter(line=>line.document_id===row.id);
    const lines=details.length ? `<div class="p-table-wrap"><table class="p-table"><thead><tr><th>البند</th><th>الكمية</th><th>سعر الوحدة</th></tr></thead><tbody>${details.map(line=>`<tr><td>${esc(line.description)}</td><td>${num(line.quantity)}</td><td>${esc(asMoney(line.unit_price || 0,line.currency_code || row.currency_code))}</td></tr>`).join('')}</tbody></table></div>` : '';
    return `${detailsList([['المرجع',documentRef(row)],['المبلغ',row.total_amount!=null?asMoney(row.total_amount,row.currency_code):''],['تاريخ الإصدار',safeTime(row.issued_at)],['الموعد النهائي',row.due_at?safeTime(row.due_at):'']])}${lines}${typeof terms==='string' && terms ? `<div class="p-note">${esc(terms)}</div>` : ''}`;
}
export const privateActions=new Set(['remote-intents-refresh','request-check','submit-draft','booking-cancel','alternative-reply','doc-accept','operation-proof','order-respond','print-page','sync-local','delete-local','install-app']);
export const privateForms=new Set(['client-filter','supplier-filter','statement-filter','booking-request','booking-change','booking-cancel','document-accept','payment-attempt','operation-proof','complaint','order-respond','work-progress','work-submit','delete-local','revoke-confirm']);
export async function privateAction(key,button) {
    const id=button.dataset.id;
    if(key==='remote-intents-refresh'){await loadIntentRegion('CENTER_CUSTOMER',document.querySelector('[data-remote-intent-region]'));return;}
    if (key==='request-check') {
        const element=button.closest('form');
        const data=Object.fromEntries(new FormData(element));
        const payload=bookingPayload(data);
        const answer=await api('availability',{query:{resource_id:payload.resource_id,start:payload.start,end:payload.end,expected_guests:payload.expected_guests || ''}});
        setMessage(element,answer.available?'القاعة متاحة في هذا الموعد عند التحقق.':answer.reason || 'القاعة غير متاحة في هذا الموعد.',answer.available?'success':answer.authority_status==='REMOTE_UNVERIFIED'?'info':'danger');
        return;
    }
    if (key==='submit-draft') {
        const row=ownBooking(id);
        if (!row || row.state!=='DRAFT') return;
        await act('booking.submit',{},row);
        notify('أُرسل طلب الحجز للمراجعة.');
        return;
    }
    if (key==='booking-cancel') {
        const row=ownBooking(id);
        if (!row) return;
        const confirmed=row.state==='CONFIRMED';
        showSheet(confirmed?'طلب إلغاء الحجز':'إلغاء طلب الحجز',form('booking-cancel',field('سبب الإلغاء','reason',{type:'textarea',max:700,required:true,full:true}),confirmed?'إرسال الطلب':'تأكيد الإلغاء',{values:{id}}));
        return;
    }
    if (key==='alternative-reply') {
        const row=ownBooking(id);
        if (!row) return;
        await act('booking.respond',{response:button.dataset.response,alternative_id:row.alternative?.id},row);
        notify(button.dataset.response==='accept'?'قُبل الموعد المقترح.':'سُجل رفض الموعد المقترح.');
        return;
    }
    if (key==='doc-accept') {
        const row=lookup(clientDocs(),id);
        if (!row) return;
        const body=docDetails(row)+form('document-accept',`<label class="p-check"><input type="checkbox" name="consent" value="1" required><span>أوافق على ${row.doc_kind==='CONTRACT'?'العقد':'عرض السعر'} بعد مراجعته.</span></label>`,'اعتماد الموافقة',{extra:printLink('document',id,'عرض المستند كاملًا'),values:{id}});
        showSheet(clientDocNames[row.doc_kind],body);
        return;
    }
    if (key==='operation-proof') {
        const row=lookup(clientOps(),id);
        if (!row) return;
        showSheet('إرفاق إيصال التحويل',form('operation-proof',field('الإيصال','proof',{type:'file',accept:fileAccept,required:true,full:true,hint:'PDF أو صورة، حتى ٥ ميغابايت.'}),'رفع الإيصال',{values:{id}}));
        return;
    }
    if (key==='order-respond') {
        const row=orderById(id);
        if (!row) return;
        const response=button.dataset.response;
        const titles={accept:'قبول أمر العمل',propose:'اقتراح موعد بديل',decline:'الاعتذار عن أمر العمل'};
        const fields=(response==='propose' ? field('الموعد المقترح','proposed_at',{type:'datetime-local',required:true,full:true}) : '')+field('ملاحظات الرد','note',{type:'textarea',max:500,full:true,required:response!=='accept'});
        showSheet(titles[response],form('order-respond',fields,'حفظ الرد',{values:{id,response}}));
        return;
    }
    if (key==='print-page') { window.print(); return; }
    if (key==='sync-local') {
        if (!isOnline()) throw new Error('اتصل بالإنترنت لمزامنة المسودات.');
        const [account,organization]=draftScope();
        const valid=await api('session');
        if (valid.user?.id!==account || valid.org?.id!==organization) throw new Error('أعد تسجيل الدخول في الحساب الذي حفظ المسودات.');
        const result=await syncDrafts(account,organization,command=>api('action',{body:command}));
        await updateData(true);
        await loadDeviceDrafts();
        notify(`${num(result.synced)} مسودة تمت مزامنتها${result.conflicts?`، ${num(result.conflicts)} تتطلب تعديلًا`:''}${result.pending?`، ${num(result.pending)} معلّقة`:''}.`,result.blocked?'error':'success');
        return;
    }
    if (key==='delete-local') {
        showSheet('حذف المسودة المحلية',`<p>ستُحذف المسودة المحددة من هذا الجهاز.</p>${submitSimple('delete-local','حذف المسودة','',{id})}`);
        return;
    }
    if (key==='install-app') {
        const result=await installApp();
        if (result?.instructions) showSheet('تثبيت مراسيم',`<p>${esc(result.instructions)}</p>`);
    }
}
export async function privateSubmit(key,data,element,submitter) {
    const id=element.dataset.id;
    if (['client-filter','supplier-filter','statement-filter'].includes(key)) {
        const route={'client-filter':'client-bookings','supplier-filter':'supplier-orders','statement-filter':'supplier-statement'}[key];
        if (key==='statement-filter' && data.from && data.to && data.from>data.to) throw new Error('اختر تاريخ نهاية يأتي بعد البداية.');
        go(route,'',data);
        return;
    }
    if (key==='booking-request') {
        const mode=submitter?.dataset.mode || 'send';
        const payload=bookingPayload(data);
        const draft=id ? ownBooking(id) : null;
        const branch=unitOf(publicItem(payload.resource_id));
        const remote=remoteBranchInfo(branch);
        if(remote){
            if(mode!=='intent'||draft||element.dataset.local||!remoteSubmitAllowed(branch,state.session.remote_booking_context,isOnline()))throw new Error('لا يمكن إرسال حجز عادي إلى فرع مستقل؛ تحقّق من سياسة الطلب والاتصال.');
            const intent=intentRequestData(payload,branch.id);
            const result=await act('intent.create',intent,null,formCommandId(element,'intent.create',intent));
            notify(intentStateLabel(result?.state),'info');go('client-intents');return;
        }
        if(mode==='intent')throw new Error('هذا الفرع لا يستخدم مسار الطلب المستقل.');
        if (mode==='local') {
            const [account,organization]=draftScope();
            const description=publicItem(payload.resource_id)?.name || 'طلب حجز';
            const localId=element.dataset.local;
            const saved=await saveDraft(account,organization,description,payload,localId || null);
            element.dataset.local=saved.id;
            await loadDeviceDrafts();
            if (!localId && element.isConnected) {
                go('client-request','',{local:saved.id});
                notify('حُفظت المسودة على هذا الجهاز.');
                return;
            }
            setMessage(element,'حُفظت المسودة على هذا الجهاز.','success');
            return;
        }
        if (!isOnline()) throw new Error('احفظ المسودة على الجهاز حتى يعود الاتصال.');
        if (state.session.staff) payload.customer_user_id=currentUser().id;
        const result=await act(draft?'booking.edit':'booking.create',{...payload,draft:mode==='draft' || Boolean(draft)},draft);
        if (draft && mode==='send') await act('booking.submit',{},updatedRow('bookings',draft,result));
        notify(mode==='draft'?'حُفظت مسودة الحجز.':'أُرسل طلب الحجز للمراجعة.');
        go('client-booking',result.id);
        return;
    }
    if (key==='booking-change' || key==='booking-cancel') {
        const row=ownBooking(id);
        if (!row) return;
        if (key==='booking-change') {
            if (data.start>=data.end) throw new Error('يجب أن يكون وقت النهاية بعد وقت البداية.');
            await act('booking.changeRequest',data,row);
        } else {
            await act(row.state==='CONFIRMED'?'booking.changeRequest':'booking.cancel',{kind:'cancel',reason:data.reason},row);
        }
        closeSheet();
        notify(key==='booking-change'?'أُرسل طلب تغيير الموعد.':row.state==='CONFIRMED'?'أُرسل طلب الإلغاء.':'أُلغي طلب الحجز.');
        go('client-booking',row.id);
        return;
    }
    if (key==='document-accept') {
        const row=lookup(clientDocs(),id);
        if (!row || data.consent!=='1') throw new Error('راجع الوثيقة وحدد الموافقة للمتابعة.');
        await act('document.accept',{reason:'موافقة صاحب الحجز عبر بوابة العميل'},row);
        closeSheet();
        notify('سُجّلت موافقتك على المستند.');
        return;
    }
    if (key==='payment-attempt') {
        const row=ownBooking(data.booking_id);
        if (!row) throw new Error('اختر حجزًا من حسابك.');
        checkFile(data.proof);
        if (data.purpose==='RENT' && !data.invoice_id) throw new Error('اختر الفاتورة المطلوب سدادها.');
        const invoice=data.purpose==='DEPOSIT' ? '' : data.invoice_id || '';
        const selected=lookup(clientDocs(),invoice);
        const result=await act('finance.paymentAttempt',{booking_id:row.id,invoice_id:invoice,channel:'BANK',channel_account_id:data.channel_account_id||undefined,reference:data.reference,amount:data.amount,currency:selected?.currency_code || row.currency_code || currency(),purpose:data.purpose});
        let message='سُجّل التحويل للمطابقة.';
        let kind='success';
        try { await upload(data.proof,'operation',result.id,'PAYMENT_PROOF'); }
        catch { message='سُجّل التحويل. تعذّر إرفاق الإيصال، ويمكنك رفعه من تفاصيل المحاولة.'; kind='error'; }
        go('client-attempt',result.id);
        notify(message,kind);
        return;
    }
    if (key==='operation-proof') {
        if (!lookup(clientOps(),id)) throw new Error('محاولة التحويل غير متاحة.');
        await upload(data.proof,'operation',id,'PAYMENT_PROOF');
        closeSheet();
        notify('أُرفق إيصال التحويل.');
        return;
    }
    if (key==='complaint') {
        const row=ownBooking(id);
        if (!row) return;
        checkFile(data.proof);
        const result=await act('work.complaint',{booking_id:row.id,title:data.title,note:data.note});
        try {
            await upload(data.proof,'work',result.id,'COMPLAINT_PROOF');
            notify('سُجلت الشكوى لدى الإدارة.');
        } catch { notify('سُجلت الشكوى وتعذّر تحميل ملف الدليل.','error'); }
        return;
    }
    if (key==='order-respond' || key==='work-progress' || key==='work-submit') {
        const row=orderById(id);
        if (!row) return;
        if (key==='order-respond') {
            await act('work.respond',{...data,response:element.dataset.response},row);
            closeSheet();
            notify('سُجل ردك على أمر العمل.');
            return;
        }
        if (key==='work-progress') {
            await act('work.progress',data,row);
            notify(`حُفظ تقدم التنفيذ عند ${num(data.progress)}٪.`);
            return;
        }
        const lines=Object.entries(data).flatMap(([name,quantity])=>name.startsWith('qty_') && Number(quantity)>0 ? [{line_id:name.slice(4),quantity}] : []);
        if(!lines.length) throw new Error('أدخل كمية مسلّمة لأحد البنود.');
        const file=await upload(data.proof,'work',row.id,'DELIVERY_PROOF');
        const current=orderById(id) || row;
        try {
            await act('work.submit',{note:data.note,lines:lines.map(line=>file?.id?{...line,attachment_ids:[file.id]}:line)},current);
        } catch (error) {
            if (file?.id) notify('رُفع دليل التسليم. راجع الكميات ثم أعد إرسالها للفحص.','info');
            throw error;
        }
        go('supplier-order',row.id);
        notify('أُرسلت كميات التسليم للفحص.');
        return;
    }
    if (key==='delete-local') {
        const [account,organization]=draftScope();
        await removeDraft(id,account,organization);
        closeSheet();
        await loadDeviceDrafts();
        if(state.route.query.get('local')===id) go('client-request');
        return;
    }
    if (key==='revoke-confirm') {
        await act('auth.sessionRevoke',{session_id:data.session_id});
        closeSheet();
        notify('أُنهيت الجلسة.');
        if(!currentUser()) go('login');
    }
}
export function privateChange(target) {
    const request=target.closest('[data-p-form="booking-request"]');
    if (request && target.name==='resource_id') {
        const hall=publicItem(target.value);
        const values=Object.fromEntries(new FormData(request));
        const extras=Object.fromEntries(extrasFrom(values).map(item=>[item.item_id,item.quantity]));
        request.querySelector('[data-p-package-field]').innerHTML=packageChoices(hall,values.package_id);
        request.querySelector('[data-p-extras-field]').innerHTML=extraChoices(hall,extras);
        request.elements.expected_guests.max=hall?.capacity || 9999;
        const timezone=unitOf(hall)?.timezone_name || org().timezone_name;
        const timeLabel=document.querySelector('[data-p-request-tz]');
        if (timeLabel) timeLabel.textContent=timezone==='Asia/Aden'?'توقيت اليمن':timezone || '';
        refreshRequestActions(request);
        return;
    }
    const payment=target.closest('[data-p-form="payment-attempt"]');
    if (!payment || !['booking_id','purpose','invoice_id'].includes(target.name)) return;
    if (target.name==='booking_id') go('client-pay',target.value);
    else {
        const deposit=payment.elements.purpose.value==='DEPOSIT';
        if (deposit) payment.elements.invoice_id.value='';
        payment.elements.invoice_id.disabled=deposit;
        payment.elements.invoice_id.required=payment.elements.purpose.value==='RENT';
        const invoice=lookup(clientDocs(),payment.elements.invoice_id.value);
        const label=document.querySelector('[data-p-pay-currency]');
        const booking=ownBooking(payment.elements.booking_id.value);
        const curr=invoice?.currency_code || booking?.currency_code || currency();
        if (label) label.textContent=curr;
        const channel=payment.querySelector('[data-p-pay-channel]');
        if(channel&&booking)channel.innerHTML=field('الحساب البنكي','channel_account_id',{options:paymentChannels(booking.unit_id,curr),full:true});
    }
}

// Connection changes only refresh displayed controls; no automatic remote intent submission.
document.addEventListener('mrasim:connection',()=>refreshRequestActions(document.querySelector('[data-p-form="booking-request"]')));
