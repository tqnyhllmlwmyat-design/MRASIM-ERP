import {esc, fmtMoney, num, dt, localDateTime, icon, api, act, state, go, link, notify, alertBox, formDialog, updateData} from './shared.js';

export {esc, fmtMoney, num, dt, localDateTime, icon, api, act, state, go, link, notify, alertBox, formDialog, updateData};

export const publicRoutes = ['home','catalog','branches','branch','halls','hall','packages','offers','offer','favorites','guide'];
export const identityRoutes = ['login','signup','branch-external-redeem','invites','invite','verify','forgot','reset','two-factor','context','profile','security','sessions','notification-prefs','offline-unlock','notifications'];
export const clientRoutes = ['client','client-bookings','client-intents','client-request','client-booking','client-change','client-docs','client-payments','client-pay','client-attempt','client-complaint'];
export const supplierRoutes = ['supplier','supplier-orders','supplier-order','supplier-progress','supplier-statement'];

export const rows = key => Array.isArray(state.data?.[key]) ? state.data[key] : [];
export const pub = key => Array.isArray(state.public?.[key]) ? state.public[key] : [];
export const org = () => state.public?.org || state.session?.org || {};
export const find = (key,id) => rows(key).find(row => row.id === id);
export const publicItem = id => pub('items').find(item => item.id === id);
export const nameOf = branch => branch?.display_name || '';
export const orgName = () => nameOf(org()) || 'مراسيم';
export const currency = () => org().default_currency || 'YER-OLD';
export const asMoney = (value,code) => fmtMoney(value,code || currency());
export const currentUser = () => state.session?.user;
export const accountRoute = () => !currentUser() ? 'login' : state.session.staff ? 'overview' : state.session.supplier ? 'supplier' : 'client';
export const customerLogin = next => link(currentUser() ? next : 'login','',currentUser() ? {} : {next,mode:'customer'});
export const itemPhoto = item => { const photo=String(item?.photo||''); return /^assets\/[\w.-]+\.(webp|avif|jpe?g|png)$/i.test(photo)||/^\.\/api\.php\?r=file&id=[a-f0-9]{32}&org=[\w%.-]+$/i.test(photo) ? photo : 'assets/hall.webp'; };
export const isHall = item => item.item_kind === 'HALL' || item.item_kind === 'HALL_SECTION';
// Keep public selection classification identical to Booking.php, including legacy EXTRA/blank.
export function catalogItemKind(item) {
    if(!item)return 'UNSUPPORTED';
    if(isHall(item))return 'HALL';
    const offering=String(item.offering??item.price_rules?.offering??'').trim().toUpperCase();
    if(item.item_kind==='SERVICE'&&['OFFER','PACKAGE'].includes(offering))return offering;
    if(['SERVICE','AMENITY'].includes(item.item_kind)&&['','SERVICE','ADDON','EXTRA'].includes(offering))return 'SERVICE';
    return 'UNSUPPORTED';
}
export const unitOf = item => pub('branches').find(branch => branch.id === item?.unit_id);
export const documentRef = row => row?.document_ref || row?.doc_ref || row?.document_no || row?.doc_number || '—';
export const orderRef = row => row?.order_no || row?.work_ref || row?.order_ref || row?.work_code || '—';
export const contactAddress = row => row?.public_contact?.address ?? row?.public_contact?.address_text ?? row?.address ?? '';
export const contactPhone = row => row?.public_contact?.phone ?? row?.public_contact?.display_phone ?? row?.phone ?? '';
export const htmlLink = (route,id='',query={}) => esc(link(route,id,query));
export const attr = value => esc(value ?? '');

const statusText = {
    ACTIVE:'نشط', INVITED:'مدعو', SUSPENDED:'موقوف', ARCHIVED:'مؤرشف',
    DRAFT:'مسودة', UNDER_REVIEW:'قيد المراجعة', AWAITING_ALTERNATIVE:'بانتظار اختيار موعد', ON_HOLD:'احتفاظ مؤقت', CONFIRMED:'مؤكد', IN_PROGRESS:'قيد التنفيذ', CLOSED:'مغلق', CANCELLED:'ملغى', UNAVAILABLE:'غير متاح',
    ISSUED:'صادر', ACCEPTED:'مقبول', SUPERSEDED:'مستبدل', VOID:'ملغى', VOIDED:'ملغى', EXPIRED:'منتهي',
    ASSIGNED:'مكلّف', PROPOSED:'اقتراح تعديل', DECLINED:'مرفوض', OFFERED:'بانتظار الرد', RETURNED:'معاد للتعديل', PARTIAL:'مقبول جزئيًا', PARTIALLY_ACCEPTED:'مقبول جزئيًا', SUBMITTED:'مُسلّم للفحص', CHECKED:'تم الفحص', COMPLETED:'مكتمل', REOPENED:'أُعيد فتحه', PENDING:'قيد الانتظار', OPEN:'مفتوح', PART_ACCEPTED:'مقبول جزئيًا', INVALIDATED:'أُبطل',
    PENDING_VERIFICATION:'بانتظار المطابقة', REQUIRES_REVIEW:'بحاجة إلى مراجعة', VERIFIED:'تم التحقق', AWAITING_APPROVAL:'بانتظار الاعتماد', APPROVED:'معتمد', EXECUTION_PENDING:'بانتظار التنفيذ', POSTED:'مرحّل', FAILED:'تعذّر', REJECTED:'مرفوض', REVOKED:'أُلغيت', CONSUMED:'مستخدم',
    CLEAN:'متاح', PENDING_SCAN:'قيد الفحص', QUEUED:'قيد الإرسال', SENT:'مرسل', DELIVERED:'مُسلّم'
};
const successStates = ['ACTIVE','CONFIRMED','CLOSED','POSTED','ISSUED','APPROVED','ACCEPTED','VERIFIED','COMPLETED','CLEAN'];
const dangerStates = ['CANCELLED','UNAVAILABLE','FAILED','REJECTED','DECLINED','SUSPENDED','REVOKED','EXPIRED','VOID','VOIDED'];
export const statusName = key => statusText[key] || 'حالة غير مصنفة';
export const status = key => `<span class="p-badge${successStates.includes(key) ? ' success' : dangerStates.includes(key) ? ' danger' : ''}">${esc(statusName(key))}</span>`;
export const eventTypes = {WEDDING:'زفاف',ENGAGEMENT:'خطوبة',GRADUATION:'تخرّج',CORPORATE:'مناسبة عمل',BIRTHDAY:'عيد ميلاد',FAMILY:'مناسبة عائلية',OTHER:'مناسبة أخرى'};
export const docKinds = {BOOKING_ACK:'إشعار حجز',QUOTE:'عرض سعر',CONTRACT:'عقد',INVOICE:'فاتورة',RECEIPT:'سند قبض',PAYMENT_RECEIPT:'سند قبض',DEPOSIT_RECEIPT:'سند تأمين',CREDIT_NOTE:'إشعار دائن',PAYOUT:'سند صرف',SUPPLIER_VOUCHER:'سند صرف مورد',EXPENSE_VOUCHER:'سند مصروف',REFUND_RECEIPT:'سند استرداد',REFUND_VOUCHER:'سند رد',CASH_STATEMENT:'كشف إقفال صندوق'};
export const opKinds = {INVOICE_ISSUE:'إصدار فاتورة', CUSTOMER_PAY:'دفعة حجز', DEPOSIT_IN:'إيداع تأمين', CUSTOMER_REFUND:'استرداد دفعة', DEPOSIT_REFUND:'رد تأمين', DEPOSIT_DEDUCT:'حسم تأمين', APPLY_UNAPPLIED:'تطبيق دفعة', SUPPLIER_ACCRUAL:'استحقاق مورد', SUPPLIER_ADVANCE:'مقدّم مورد', ADVANCE_OFFSET:'تسوية مقدّم', SUPPLIER_PAYOUT:'صرف مورد', REVERSAL:'عكس قيد', CREDIT_ADJUST:'تعديل دائن'};
export const channelLabels = {CASH:'نقدًا',BANK:'تحويل بنكي',GATEWAY:'بوابة دفع',INTERNAL:'تسوية داخلية'};

export const actionBtn = (action,label,glyph='',style='primary',values={},options={}) => `<button type="button" class="btn ${style}" data-p-action="${attr(action)}"${dataAttrs(values)}${options.label ? ` aria-label="${attr(options.label)}"` : ''}${options.disabled ? ' disabled' : ''}>${glyph ? icon(glyph,18) : ''}${esc(label)}</button>`;
export const routeBtn = (route,label,glyph='',style='secondary',id='',query={}) => `<a class="btn ${style}" href="${htmlLink(route,id,query)}">${glyph ? icon(glyph,18) : ''}${esc(label)}</a>`;
export const iconBtn = (action,label,glyph,values={},extra='') => `<button type="button" class="p-icon-btn ${extra}" data-p-action="${attr(action)}"${dataAttrs(values)} aria-label="${attr(label)}" title="${attr(label)}">${icon(glyph,20)}</button>`;
export const iconLink = (route,label,glyph,cls='') => `<a class="p-icon-btn ${cls}" href="${htmlLink(route)}" aria-label="${attr(label)}" title="${attr(label)}">${icon(glyph,20)}</a>`;
function dataAttrs(values) {
    return Object.entries(values).map(([key,value]) => ` data-${key}="${attr(value)}"`).join('');
}

export function localDay(value=new Date(),zone=org().timezone_name || 'Asia/Aden') {
    try {
        return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
    } catch {
        return value.toISOString().slice(0,10);
    }
}
export function zoneInput(value,zone=org().timezone_name || 'Asia/Aden') {
    if (!value) return '';
    const date = new Date(String(value).replace(' ','T').replace(/(\.\d{3})\d+$/,'$1') + (/Z$|[+-]\d\d:\d\d$/.test(value) ? '' : 'Z'));
    if (!Number.isFinite(date.getTime())) return '';
    try {
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(part=>[part.type,part.value]));
        return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
    } catch {
        return localDateTime(value);
    }
}

export function field(label,name,{type='text',value='',options=null,required=false,placeholder='',min=null,max=null,step=null,hint='',full=false,autocomplete='',accept='',rows:lineCount=3}={}) {
    const lengthTypes=['text','search','email','tel','password','textarea'];
    const minAttr=lengthTypes.includes(type) ? 'minlength' : 'min';
    const maxAttr=lengthTypes.includes(type) ? 'maxlength' : 'max';
    const props = `name="${attr(name)}"${required ? ' required' : ''}${placeholder ? ` placeholder="${attr(placeholder)}"` : ''}${min!==null ? ` ${minAttr}="${attr(min)}"` : ''}${max!==null ? ` ${maxAttr}="${attr(max)}"` : ''}${step!==null ? ` step="${attr(step)}"` : ''}${autocomplete ? ` autocomplete="${attr(autocomplete)}"` : ''}${accept ? ` accept="${attr(accept)}"` : ''}`;
    let input;
    if (options) input = `<select ${props}>${options.map(([id,text]) => `<option value="${attr(id)}"${String(id)===String(value) ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select>`;
    else if (type==='textarea') input = `<textarea rows="${lineCount}" ${props}>${esc(value)}</textarea>`;
    else input = `<input type="${attr(type)}" ${props} ${type==='file' ? '' : `value="${attr(value)}"`}${['email','tel','password'].includes(type) ? ' dir="ltr"' : ''}>`;
    return `<label class="p-field${full ? ' p-full' : ''}"><span>${esc(label)}</span>${input}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
}
export const check = (label,name,selected=false,value='1') => `<label class="p-check"><input type="checkbox" name="${attr(name)}" value="${attr(value)}"${selected ? ' checked' : ''}><span>${esc(label)}</span></label>`;
export const hidden = (name,value) => `<input type="hidden" name="${attr(name)}" value="${attr(value)}">`;
export function form(name,body,label='حفظ',options={}) {
    return `<form class="p-form" data-p-form="${attr(name)}"${dataAttrs(options.values || {})}><div class="p-form-grid">${body}</div><p class="p-form-message" data-p-message hidden role="status"></p><div class="p-form-actions">${options.extra || ''}<button class="btn ${options.style || 'primary'}" type="submit">${esc(label)}</button></div></form>`;
}
export const section = (title,body,side='',cls='') => `<section class="p-section ${cls}"><div class="p-section-head"><h2>${esc(title)}</h2>${side}</div>${body}</section>`;
export const panel = (title,body,side='') => `<section class="p-panel"><div class="p-panel-head"><h2>${esc(title)}</h2>${side}</div>${body}</section>`;
export function empty(title,glyph='inbox',actions='') {
    return `<div class="p-empty">${icon(glyph,30)}<strong>${esc(title)}</strong>${actions}</div>`;
}
export function pageHead(title,options={}) {
    return `<div class="p-page-head">${options.back ? `<a class="p-back" href="${htmlLink(options.back, options.backId || '')}">${icon('chevron-right',15)}${esc(options.backLabel || 'رجوع')}</a>` : ''}<div class="p-page-title"><div><h1>${esc(title)}</h1>${options.sub ? `<p>${esc(options.sub)}</p>` : ''}</div>${options.side || ''}</div></div>`;
}
export function dataList(list,render,emptyMarkup=empty('لا توجد سجلات')) {
    return list.length ? `<div class="p-list">${list.map(render).join('')}</div>` : emptyMarkup;
}
export function rowCard({glyph='file',title,subtitle='',flags='',href='',right=''}) {
    const info = `<span class="p-row-icon">${icon(glyph,20)}</span><span class="p-row-title"><strong>${esc(title)}</strong>${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</span>`;
    return `<div class="p-list-row">${href ? `<a class="p-row-main" href="${attr(href)}">${info}</a>` : `<div class="p-row-main">${info}</div>`}<div class="p-row-side">${flags}${right}</div></div>`;
}
export function detailsList(entries) {
    return `<dl class="p-data-grid">${entries.filter(([,value])=>value!=null && value!=='').map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
}
export const printLink = (type,id,label='طباعة') => `<a class="btn secondary p-print" target="_blank" rel="noopener" href="print.php?type=${encodeURIComponent(type)}&amp;id=${encodeURIComponent(id)}">${icon('printer',17)}${esc(label)}</a>`;
export const fileLink = row => `<a href="api.php?r=file&amp;id=${encodeURIComponent(row.id)}" target="_blank" rel="noopener">${icon('file',16)}${esc(row.original_name || 'مرفق')}</a>`;
export const attachmentLinks = (key,id) => {
    const list = rows('attachments').filter(row=>String(row[key])===String(id) && row.state==='CLEAN');
    return list.length ? `<ul class="p-file-list">${list.map(row=>`<li>${fileLink(row)}</li>`).join('')}</ul>` : '';
};
export const isOnline = () => state.online !== false && navigator.onLine !== false;
export const phoneLink = phone => {
    const cleaned = String(phone || '').replace(/[^+\d]/g,'');
    return cleaned ? `<a href="tel:${attr(cleaned)}" class="p-contact">${icon('phone',17)}<span dir="ltr">${esc(phone)}</span></a>` : '';
};
export function mapLink(url) {
    if (!url) return '';
    try {
        const safe = new URL(url);
        return safe.protocol === 'https:' ? `<a class="btn secondary" href="${attr(safe.href)}" target="_blank" rel="noopener">${icon('pin',17)}عرض الموقع</a>` : '';
    } catch { return ''; }
}
export function settingLinks(active) {
    const options = [['profile','الملف الشخصي','user'],['security','الأمان','shield'],['sessions','الجلسات','monitor'],['notification-prefs','تفضيلات الإشعارات','bell'],['context','مساحة العمل','building']];
    return `<nav class="p-tabs" aria-label="إعدادات الحساب">${options.map(([key,label,glyph])=>`<a href="${htmlLink(key)}"${key===active ? ' aria-current="page"' : ''}>${icon(glyph,16)}${label}</a>`).join('')}</nav>`;
}
export function routeMissing(label,route='home') {
    return `<div class="p-wrap p-page">${pageHead(label,{back:route})}${empty('السجل غير متاح','search',routeBtn(route,'عرض القائمة'))}</div>`;
}
export function showSheet(title,body,{drawer=false}={}) {
    const dialog = document.getElementById('portal-sheet');
    if (!dialog) return;
    dialog.classList.toggle('p-drawer',drawer);
    dialog.innerHTML = `<div class="p-sheet-inner"><div class="p-sheet-handle" aria-hidden="true"></div><div class="p-sheet-head"><h2 id="portal-sheet-title">${esc(title)}</h2>${iconBtn('sheet-close','إغلاق','x')}</div><div class="p-sheet-body">${body}</div></div>`;
    if (!dialog.open) dialog.showModal();
}
export function closeSheet() {
    const sheet = document.getElementById('portal-sheet');
    if (sheet?.open) sheet.close();
}
export function setMessage(form,message,kind='danger') {
    const target = form?.querySelector('[data-p-message]');
    if (!target) return;
    target.dataset.kind = kind;
    target.textContent = message;
    target.hidden = !message;
}
export async function upload(file,targetType,id,purpose) {
    if (!(file instanceof File) || !file.size) return null;
    if (file.size > 5 * 1024 ** 2) throw new Error('اختر ملفًا حجمه ٥ ميغابايت أو أقل.');
    const content = await new Promise((resolve,reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('تعذرت قراءة الملف.'));
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.readAsDataURL(file);
    });
    return act('attachment.upload',{target_type:targetType,target_id:id,name:file.name,content,file_purpose:purpose});
}
