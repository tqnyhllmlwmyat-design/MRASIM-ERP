import { esc, fmtMoney, num, dt, icon, act, state, go, link, notify, formDialog, formCommandId } from './shared.js';
import { governanceScreens, governanceActions, hydrateGovernance } from './admin-governance.js';
import {remoteBranchInfo,remoteModeLabel,renderRemoteOwnerMode,renderIntentRegion,loadIntentRegion,intentDecisionAllowed,intentStateLabel} from './remote-booking-ui.js';
import {externalOwnerAllowed,renderExternalOwnerLink,renderExternalAccessRegion,loadExternalOptions,externalAccessAction,renderBranchRecoveryRegion,hydrateBranchRecovery,branchRecoveryAction} from './branch-external-ui.js';

export const data = () => state.data || {};
export const session = () => state.session || {};
export const org = () => data().org || session().org || {};
export const list = name => Array.isArray(data()[name]) ? data()[name] : [];
export const get = (name, id) => list(name).find(row => row.id === id);
export const can = (...permissions) => {
  const actual = session().permissions || [];
  return actual.includes('*') || permissions.some(permission => actual.includes(permission));
};
export const asArray = value => Array.isArray(value) ? value : [];
export const inBranch = value => !state.branch || value === state.branch;
export const scoped = (name, key = 'unit_id') => list(name).filter(row => inBranch(row[key]));
export const branchName = id => get('branches', id)?.display_name || (id === org().id ? org().display_name : '—');
export const userName = id => get('users', id)?.display_name || '—';
export const bookingName = id => get('bookings', id)?.booking_ref || '—';
export const supplierName = id => get('suppliers', id)?.supplier_name || '—';
export const operationName = row => row.external_reference || row.operation_key?.slice(0, 18) || row.id?.slice(0, 8) || '—';
export const money = (amount, currency) => fmtMoney(Number(amount) || 0, currency || org().default_currency || 'YER-OLD');
export const sum = (rows, property) => rows.reduce((total, row) => total + (Number(row[property]) || 0), 0);
export const count = value => num(Number(value) || 0);
export const rawTime = value => {
  if (!value) return NaN;
  if (value instanceof Date) return value.getTime();
  const text = String(value).trim().replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return new Date(`${text}T00:00:00Z`).getTime();
  return new Date(/Z$|[+-]\d\d:\d\d$/.test(text) ? text : `${text}Z`).getTime();
};
export function localInput(value = new Date()) {
  const timestamp = rawTime(value);
  if (!Number.isFinite(timestamp)) return '';
  const date = new Date(timestamp);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: org().timezone_name || 'Asia/Aden', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
export const localDay = (value = new Date()) => localInput(value).slice(0, 10);
export const addDays = (day, offset) => new Date(rawTime(day) + offset * 86400000).toISOString().slice(0, 10);
export const timeLabel = value => localInput(value).slice(11);
export const displayDate = (value, withTime = false) => value ? dt(value, withTime) : '—';
export const lastDays = days => addDays(localDay(), 1 - days);
export const ordered = (rows, key = 'created_at', ascending = false) =>
  [...rows].sort((a, b) => String(a[key] || '').localeCompare(String(b[key] || '')) * (ascending ? 1 : -1));
export const currencies = rows => [...new Set(rows.map(row => row.currency_code || row.settlement_currency || row.source_currency).filter(Boolean))].sort();
export const primaryCurrency = rows => {
  const choices = currencies(rows);
  return choices.includes(org().default_currency) ? org().default_currency : (choices[0] || org().default_currency || 'YER-OLD');
};

const labels = {
  ACTIVE:'نشط', ARCHIVED:'مؤرشف', RESTRICTED:'مقيّد', INACTIVE:'موقوف', SUSPENDED:'معلّق', DISABLED:'معطّل',
  INVITED:'مدعو', DRAFT:'مسودة', ENABLED:'مفعّل', REVOKED:'مسحوب', EXPIRED:'منتهي', CONSUMED:'مستخدم',
  UNDER_REVIEW:'قيد المراجعة', AWAITING_ALTERNATIVE:'بانتظار البديل', ON_HOLD:'احتفاظ مؤقت', CONFIRMED:'مؤكد',
  IN_PROGRESS:'قيد التنفيذ', CLOSED:'مقفل', CANCELLED:'ملغى', UNAVAILABLE:'متعذر',
  REQUEST:'طلب', ALTERNATIVE:'بديل مقترح', MOVE_OFFER:'عرض نقل الموعد', HOLD:'احتفاظ', BLACKOUT:'حظر',
  RELEASED:'محرر', REPLACED:'مستبدل', WEB:'ويب', DESK:'حضوري', PHONE:'هاتف', LOCAL_SYNC:'مزامنة محلية',
  BOOKING_ACK:'إشعار حجز', QUOTE:'عرض سعر', CONTRACT:'عقد', INVOICE:'فاتورة', CREDIT_NOTE:'إشعار دائن',
  PAYMENT_RECEIPT:'سند قبض', DEPOSIT_RECEIPT:'سند تأمين', REFUND_VOUCHER:'سند رد', SUPPLIER_VOUCHER:'سند صرف مورد',
  EXPENSE_VOUCHER:'سند مصروف', CASH_STATEMENT:'كشف إقفال صندوق', ISSUED:'صادر', SUPERSEDED:'مستبدل',
  VOIDED:'ملغى', HALL_RENT:'إيجار قاعة', FEE:'رسوم', OTHER_ALLOWED:'بند آخر',
  HALL:'قاعة', HALL_SECTION:'جناح قاعة', EXCLUSIVE_ASSET:'مورد حصري', SERVICE:'خدمة', AMENITY:'إضافة',
  INTERNAL_TASK:'مهمة داخلية', SUPPLIER_ORDER:'تكليف مورد', READINESS_CHECK:'فحص جاهزية', HANDOVER_CHECK:'تسليم واستلام',
  COMPLAINT:'شكوى', ACCEPTED:'مقبول', DECLINED:'اعتذار', SUBMITTED:'قُدّم للفحص', PART_ACCEPTED:'قبول جزئي',
  DELIVERED:'مسلّم', RETURNED:'معاد للمراجعة', OPEN:'مفتوح', MATERIAL:'مادة', TASK:'مهمة', CHECK_ITEM:'عنصر فحص',
  DAMAGE:'تلف', PASS:'مطابق', FAIL:'غير مطابق', NA:'لا ينطبق', PENDING:'معلق',
  APPROVED:'معتمد', PARTIAL:'قبول جزئي', REJECTED:'مرفوض', INVALIDATED:'أُبطل', UNIT_MOVE:'نقل فرع',
  GRANT_APPROVAL:'اعتماد إسناد', BENEFICIARY_CHANGE:'تغيير مستفيد', BOOKING_DECISION:'قرار حجز', QUOTE_ACCEPT:'قبول عرض',
  DOCUMENT_APPROVAL:'اعتماد وثيقة', DELIVERY_ACCEPT:'استلام أعمال', CHECK_EXCEPTION:'استثناء فحص',
  CASH_CLOSE:'إقفال صندوق', FINANCIAL_APPROVAL:'اعتماد مالي', CASH:'نقدي', BANK:'تحويل بنكي', GATEWAY:'بوابة دفع',
  INTERNAL:'داخلي', CUSTOMER_PAY:'قبض عميل', INVOICE_ISSUE:'إصدار فاتورة', CREDIT_ADJUST:'تسوية دائنة',
  REVENUE_RECOGNIZE:'إثبات إيراد', APPLY_UNAPPLIED:'تطبيق دفعة معلقة', CUSTOMER_REFUND:'استرداد عميل',
  DEPOSIT_IN:'قبض تأمين', DEPOSIT_REFUND:'رد تأمين', DEPOSIT_DEDUCT:'خصم من التأمين', SUPPLIER_ACCRUAL:'إثبات مستحق مورد',
  SUPPLIER_ADVANCE:'مقدم مورد', ADVANCE_OFFSET:'تسوية مقدم', SUPPLIER_PAYOUT:'صرف مستحق مورد',
  DIRECT_EXPENSE:'مصروف مباشر', COLLECTION_FEE:'رسم تحصيل', INTERNAL_TRANSFER:'تحويل داخلي', REVERSAL:'عكس قيد',
  PENDING_VERIFICATION:'بانتظار المطابقة', REQUIRES_REVIEW:'تحتاج مراجعة', VERIFIED:'مطابق',
  AWAITING_APPROVAL:'بانتظار الاعتماد', EXECUTION_PENDING:'بانتظار التنفيذ', POSTED:'مرحّل', FAILED:'فشل',
  RECONCILIATION_ONLY:'مطابقة فقط', GATEWAY_CONNECTION:'اتصال بوابة', GATEWAY_CLEARING:'مقاصة البوابة',
  RECEIVABLE:'ذمم العملاء', PREPAID_REVENUE:'إيراد مؤجل', REVENUE:'إيراد', CUSTOMER_FUNDS_HELD:'أموال عملاء معلقة',
  DEPOSIT_LIABILITY:'أمانات التأمين', DAMAGE_RECOVERY:'تعويض تلفيات', SUPPLIER_PAYABLE:'مستحقات الموردين',
  SUPPLIER_COST:'تكلفة المورد', OPERATING_EXPENSE:'مصروف تشغيل', FX_BRIDGE:'وسيط عملات', DEBIT:'مدين', CREDIT:'دائن',
  STAFF:'موظفون', SUPPLIER:'موردون', CUSTOMER:'عملاء', ORG:'المنشأة', BRANCH:'فرع', BOTH:'المنشأة والفروع',
  UNIT_ONLY:'الوحدة فقط', WITH_SUBTREE:'السماح بالوحدات التابعة', UNIT:'الوحدة فقط', SUBTREE:'الوحدة وفروعها',
  FOOD:'ضيافة', EQUIPMENT:'معدات', EVENT_CONTRACTOR:'تجهيز مناسبات', PHOTOGRAPHY:'تصوير', FLOWERS:'زهور',
  SOUND:'صوت وإضاءة', CLEANING:'تنظيف', SECURITY:'أمن', OTHER:'أخرى', FIXED:'ثابت', HOUR:'ساعة', ITEM:'وحدة',
  APP:'داخل النظام', EMAIL:'البريد الإلكتروني', SMS:'رسائل نصية', WHATSAPP:'واتساب', PUSH:'إشعار الجهاز',
  QUEUED:'في الطابور', SENDING:'جارٍ الإرسال', SENT:'أُرسل', DELIVERY_UNKNOWN:'إيصال غير معلوم',
  PASSWORD:'كلمة المرور', FEDERATED:'حساب خارجي', PASSKEY:'مفتاح مرور', TOTP:'مصادقة ثنائية', RECOVERY_CODE:'رمز استعادة',
  DEVICE:'جهاز', SESSION:'جلسة', EMAIL_VERIFY:'تحقق البريد', PHONE_OTP:'تحقق الهاتف', PASSWORD_RESET:'استعادة كلمة المرور',
  CLEAN:'متاح', PENDING_SCAN:'بانتظار الفحص', UPLOADING:'جارٍ الرفع', HALL_MEDIA:'صورة قاعة',
  CUSTOMER_DOCUMENT:'مستند عميل', SIGNED_CONTRACT:'عقد موقّع', PAYMENT_PROOF:'إيصال دفع', DELIVERY_PROOF:'إثبات توريد',
  HANDOVER_PROOF:'إثبات تسليم', DAMAGE_PROOF:'إثبات تلف', SETTLEMENT_PROOF:'إثبات تسوية', COMPLAINT_PROOF:'إثبات شكوى',
  RENT:'دفعة إيجار', DEPOSIT:'تأمين', ADVANCE:'دفعة مقدمة', BOOKING_ADVANCE:'عربون حجز',
  INSTALLMENT:'دفعة مرحلية', FULL:'سداد كامل', SECURITY:'تأمين', UNAPPLIED:'غير مطبق',
  ACCEPT:'قبول', DECLINE:'اعتذار', PROPOSE:'اقتراح', ACCEPTED_OFFER:'موافقة على عرض',
  pending:'بانتظار المزامنة', retry:'بانتظار إعادة المحاولة', conflict:'يحتاج مراجعة'
};
export const label = value => labels[value] || value || '—';
export const pairOptions = values => values.map(value => [value, label(value)]);
const good = new Set(['ACTIVE','CONFIRMED','APPROVED','ACCEPTED','CLOSED','POSTED','ISSUED','DELIVERED','CLEAN','PASS','ENABLED','VERIFIED']);
const warn = new Set(['ON_HOLD','PENDING','AWAITING_APPROVAL','PENDING_VERIFICATION','REQUIRES_REVIEW','AWAITING_ALTERNATIVE','SUBMITTED','PART_ACCEPTED','PARTIAL','QUEUED','RETURNED','RESTRICTED','SUSPENDED','retry','pending','conflict']);
const danger = new Set(['CANCELLED','REJECTED','UNAVAILABLE','FAILED','FAIL','BLACKOUT','EXPIRED','DECLINED']);
export function badge(value, title = label(value)) {
  const tone = good.has(value) ? 'good' : warn.has(value) ? 'warn' : danger.has(value) ? 'danger' :
    value === 'IN_PROGRESS' || value === 'UNDER_REVIEW' ? 'info' : 'neutral';
  return `<span class="erp-badge ${tone}"><i></i>${esc(title)}</span>`;
}

const htmlAttrs = values => Object.entries(values).map(([name,value]) => value == null || value === false ? '' :
  value === true ? ` ${name}` : ` ${name}="${esc(value)}"`).join('');
export const txt = (main, sub = '', cls = '') => `<div class="erp-cell ${cls}"><strong>${esc(main ?? '—')}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
export const ident = value => `<span class="erp-id" dir="ltr">${esc(value || '—')}</span>`;
export const routeHref = (route, id = '', query = {}) => esc(link(route, id, query));
export const jump = (route, id, title, glyph = '', query = {}, kind = '') =>
  `<a class="erp-btn ${kind}" href="${routeHref(route, id, query)}">${glyph ? icon(glyph, 17) : ''}<span>${esc(title)}</span></a>`;
export const textLink = (route, id, title, query = {}) => `<a class="erp-text-link" href="${routeHref(route, id, query)}">${esc(title)}</a>`;
export const action = (key, title, id = '', glyph = '', kind = '', args = {}) =>
  `<button type="button" class="erp-btn ${kind}"${htmlAttrs({'data-erp-do':key,'data-id':id,...Object.fromEntries(Object.entries(args).map(([name,val])=>[`data-${name}`,val]))})}>${glyph ? icon(glyph,17) : ''}<span>${esc(title)}</span></button>`;
export const iconAction = (key, title, id = '', glyph = 'more-horizontal', args = {}) =>
  `<button type="button" class="erp-icon-button" aria-label="${esc(title)}" title="${esc(title)}"${htmlAttrs({'data-erp-do':key,'data-id':id,...Object.fromEntries(Object.entries(args).map(([name,val])=>[`data-${name}`,val]))})}>${icon(glyph,19)}</button>`;
export function printLink(type, id, title = 'طباعة', extra = {}) {
  const query = new URLSearchParams({type, ...extra});
  if (id) query.set('id', id);
  if (state.orgSlug) query.set('org', state.orgSlug);
  if (type === 'report' && state.branch && !query.has('unit')) query.set('unit', state.branch);
  return `<a class="erp-btn" href="print.php?${esc(query.toString())}" target="_blank" rel="noopener">${icon('printer',17)}<span>${esc(title)}</span></a>`;
}
export const tabs = (route, entries, id = '') =>
  `<nav class="erp-tabs" aria-label="صفحات القسم">${entries.map(([name,title,query]) => `<a href="${routeHref(name,id,query)}"${name===route.name?' aria-current="page"':''}>${esc(title)}</a>`).join('')}</nav>`;
export const pageHead = (title, opts = {}) => `<header class="erp-pagehead">
  <div>${opts.back ? `<a class="erp-back" href="${routeHref(opts.back[0],opts.back[2]||'')}">${icon('chevron-right',16)}${esc(opts.back[1])}</a>` : ''}
  <div class="erp-heading"><h1>${esc(title)}</h1>${opts.tag || ''}</div>${opts.desc ? `<p>${esc(opts.desc)}</p>` : ''}</div>
  ${opts.actions ? `<div class="erp-actions">${opts.actions}</div>` : ''}
</header>`;
export const panel = (title, body, tools = '', cls = '') => `<section class="erp-panel ${cls}">${title || tools ? `<header class="erp-panel-head"><h2>${esc(title)}</h2>${tools ? `<div class="erp-actions">${tools}</div>` : ''}</header>` : ''}${body}</section>`;
export function empty(title = 'لا توجد سجلات مطابقة', description = '', glyph = 'inbox', tools = '') {
  return `<div class="erp-empty">${icon(glyph,26)}<strong>${esc(title)}</strong>${description ? `<span>${esc(description)}</span>` : ''}${tools}</div>`;
}
export function table(headers, rows, options = {}) {
  if (!rows.length) return empty(options.empty || 'لا توجد سجلات مطابقة',options.hint || '',options.icon || 'list',options.actions || '');
  return `<div class="erp-table-wrap" tabindex="0" role="region" aria-label="${esc(options.label || 'جدول السجلات')}"><table class="erp-table">
  <thead><tr>${headers.map(title => `<th scope="col">${esc(title)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(row => `<tr>${row.map(cell=>`<td>${cell ?? '—'}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}
export const details = pairs => `<dl class="erp-facts">${pairs.map(([title,value]) => `<div><dt>${esc(title)}</dt><dd>${value || '—'}</dd></div>`).join('')}</dl>`;
export const cards = items => `<div class="erp-mini-grid">${items.map(([title,value,glyph,tone='green',href]) => {
  const tag = href ? 'a' : 'div';
  return `<${tag} class="erp-mini ${tone}"${href ? ` href="${esc(href)}"` : ''}>${glyph ? `<span class="erp-mini-icon">${icon(glyph,21)}</span>` : ''}<span><small>${esc(title)}</small><strong>${value}</strong></span></${tag}>`;
}).join('')}</div>`;
export function directory(entries) {
  return `<div class="erp-directory">${entries.map(([route,title,glyph,subtitle]) => `<a href="${routeHref(route)}">${icon(glyph,22)}<span><strong>${esc(title)}</strong>${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</span>${icon('chevron-left',17)}</a>`).join('')}</div>`;
}
export const missing = (back, title = 'السجل غير متاح') =>
  pageHead(title,{back}) + panel('',empty('تعذر العثور على السجل في نطاقك الحالي','','search'));

export const field = (name, title, value = '', type = 'text', options = {}) => {
  const {wide, hint, ...attrs} = options;
  return `<label class="field erp-field${wide?' erp-field-wide':''}"><span>${esc(title)}</span><input type="${esc(type)}" name="${esc(name)}" value="${esc(value ?? '')}"${htmlAttrs(attrs)}>${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
};
export const select = (name,title, choices, chosen = '', options = {}) => {
  const { wide, hint, ...attrs } = options;
  return `<label class="field erp-field${wide?' erp-field-wide':''}"><span>${esc(title)}</span><select name="${esc(name)}"${htmlAttrs(attrs)}>${choices.map(([value,text]) =>
    `<option value="${esc(value)}"${String(value) === String(chosen ?? '') ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select>${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
};
export const area = (name,title,value='',options={}) => {
  const { wide = true, hint, ...attrs } = options;
  return `<label class="field erp-field${wide?' erp-field-wide':''}"><span>${esc(title)}</span><textarea name="${esc(name)}" rows="3"${htmlAttrs(attrs)}>${esc(value || '')}</textarea>${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
};
export const check = (name,title,checked,value='1') =>
  `<label class="erp-check"><input type="checkbox" name="${esc(name)}" value="${esc(value)}"${checked?' checked':''}><span>${esc(title)}</span></label>`;
export const fieldSet = (title, body) => `<fieldset class="erp-fieldset erp-field-wide"><legend>${esc(title)}</legend>${body}</fieldset>`;
export const formGrid = body => `<div class="form-grid erp-form-grid">${body}</div>`;
export const option = (title = 'اختر سجلًا') => ['',title];
export const branchOptions = ({ root = false, selected = false } = {}) =>
  [...(root && org().id ? [[org().id,org().display_name || 'المنشأة']] : []), ...list('branches').filter(row => !selected || inBranch(row.id)).map(row => [row.id,row.display_name])];
export const resourceOptions = ({ all = false, defaults = [] } = {}) => [...defaults, ...list('items')
  .filter(row => ['HALL','HALL_SECTION','EXCLUSIVE_ASSET'].includes(row.item_kind) && (all || inBranch(row.unit_id)) && row.state === 'ACTIVE')
  .map(row => [row.id,`${row.name} · ${branchName(row.unit_id)}`])];
export const bookingOptions = () => scoped('bookings').map(row => [row.id,`${row.booking_ref} · ${row.customer_name || row.hall_name || ''}`]);
export const supplierOptions = () => list('suppliers').filter(row => row.state === 'ACTIVE').map(row => [row.id,row.supplier_name]);
export const errorMessage = error => error?.message || 'تعذر تنفيذ الإجراء.';
export const flash = (error) => notify(errorMessage(error),'error');

export function filterBar(route, config = {}) {
  const query = route.query;
  const status = config.status;
  const extra = config.extra || [];
  const search = config.search === false ? '' : field('q',config.searchTitle || 'بحث',query.get('q') || '','search',{placeholder:config.placeholder || 'ابحث في السجلات'});
  const period = config.period ? field('from','من',query.get('from') || config.defaultFrom || '','date') +
    field('to','إلى',query.get('to') || config.defaultTo || '','date') : '';
  return `<form class="erp-filter" data-erp-filter>${search}${status?.length ? select('state','الحالة',[option('جميع الحالات'),...status],query.get('state')) : ''}${extra.map(([name,title,options])=>select(name,title,[option('الكل'),...options],query.get(name))).join('')}${period}<button class="erp-btn erp-filter-submit" type="submit">${icon('search',17)}<span>تطبيق</span></button>${route.query.toString() ? jump(route.name,route.id,'مسح','','','erp-subtle') : ''}</form>`;
}
const normalize = value => String(value || '').toLocaleLowerCase('ar').replace(/[إأآٱ]/g,'ا').replace(/[\u064b-\u065f]/g,'').trim();
export function queryRows(rows, route, config = {}) {
  const search = normalize(route.query.get('q'));
  const st = route.query.get('state');
  const from = route.query.get('from') || config.defaultFrom;
  const to = route.query.get('to') || config.defaultTo;
  return rows.filter(row => {
    if (st && row.state !== st) return false;
    if (search && !(config.search ? config.search(row) : Object.values(row)).some(value => normalize(value).includes(search))) return false;
    if (config.date && (from || to)) {
      const date = localDay(row[config.date]);
      if (!date || (from && date < from) || (to && date > to)) return false;
    }
    return (config.extra || []).every(([name,key]) => !route.query.get(name) || (typeof key === 'function' ? key(row) : row[key || name]) === route.query.get(name));
  });
}
export const filterStates = rows => pairOptions([...new Set(rows.map(row=>row.state).filter(Boolean))].sort());
export function transaction(actionName, row, title, body = '', transform = values => values, finish = null) {
  return formDialog({title,body:formGrid(body || `<p class="erp-field-wide erp-confirm-copy">${esc(title)}؟</p>`),submitLabel:title,
    onSubmit:async (values, form, formData) => {
      const payload=await transform(values,form,formData);
      const result = await act(actionName,payload,row,formCommandId(form,actionName,payload,row));
      if (finish) await finish(result,values);
      return result;
    }});
}
export const reasonField = (value = '',required = true) => area('reason','السبب',value,{required,maxlength:700});
export function attachmentPanel(type, id, canUpload = false, purpose = '') {
  const key = `target_${({work:'work_order',work_line:'work_line'})[type] || type}_id`;
  const rows = list('attachments').filter(row => row[key] === id);
  return panel('المرفقات',table(['الملف','الغرض','الحالة','أضيف في'],rows.map(row => [
    row.state === 'CLEAN' ? `<a class="erp-text-link" href="api.php?r=file&amp;id=${esc(row.id)}" download>${esc(row.original_name)}</a>` : esc(row.original_name),
    esc(label(row.file_purpose)),badge(row.state),esc(displayDate(row.created_at))
  ]),{empty:'لا توجد مرفقات'}),canUpload ? action('attach','رفع مرفق',id,'plus','',{'target':type,purpose}) : '');
}
export function openAttachment(button) {
  const { target, id, purpose } = button.dataset;
  const options = ({
    booking:['CUSTOMER_DOCUMENT','COMPLAINT_PROOF','HANDOVER_PROOF','DAMAGE_PROOF'], document:['SIGNED_CONTRACT','CUSTOMER_DOCUMENT'],
    work:['DELIVERY_PROOF','HANDOVER_PROOF','DAMAGE_PROOF'], work_line:['DELIVERY_PROOF','DAMAGE_PROOF','HANDOVER_PROOF'],
    approval:['DELIVERY_PROOF','SETTLEMENT_PROOF','HANDOVER_PROOF','DAMAGE_PROOF'], operation:['PAYMENT_PROOF','SETTLEMENT_PROOF'], item:['HALL_MEDIA']
  })[target] || ['CUSTOMER_DOCUMENT'];
  transaction('attachment.upload',null,'رفع المرفق',
    select('file_purpose','الغرض',pairOptions(options),purpose || options[0],{required:true}) +
    field('attachment','الملف','','file',{required:true,accept:'image/jpeg,image/png,image/webp,application/pdf',hint:'صورة JPEG أو PNG أو WebP أو ملف PDF'}),
    async (v,form,fields) => {
      const file = fields.get('attachment');
      if (!file?.size || file.size > 8_000_000) throw new Error('اختر ملفًا حجمه ٨ ميغابايت أو أقل.');
      const content = await new Promise((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',').at(-1));
        reader.onerror = () => reject(new Error('تعذرت قراءة الملف.'));
        reader.readAsDataURL(file);
      });
      return { target_type:target,target_id:id,name:file.name,content,file_purpose:v.file_purpose };
    });
}

export function lineEditor(kind='doc', rows=[]) {
  const countLines = 120;
  const entries = rows.length || kind === 'doc' ? rows : [{}];
  const editorLabel = kind === 'work' ? 'بنود العمل' : 'بنود الوثيقة';
  return fieldSet(editorLabel,`${kind==='doc' ? '<p class="erp-form-note">اترك البنود فارغة لإدراج بنود المصدر تلقائيًا عند إنشاء الوثيقة.</p>' : ''}
    <div class="erp-line-editor" data-erp-lines="${kind}" data-limit="${countLines}">${entries.map(row=>lineMarkup(kind,row)).join('')}</div>
    <button class="erp-btn erp-line-add" type="button" data-erp-form="add-line">${icon('plus',16)} إضافة بند</button>`);
}
function lineMarkup(kind, row = {}) {
  const work = kind === 'work';
  const keys = work ? ['line_kind','unit_code','source_document_line_id','is_required','due_at']
    : ['source_line_id','item_id','line_kind','unit_code','discount_amount','additional_amount'];
  const metadata = Object.fromEntries(keys.filter(key=>row[key]!=null).map(key=>[key,row[key]]));
  if (work && metadata.due_at) metadata.due_at = localInput(metadata.due_at);
  return `<div class="erp-line-row" data-erp-line="${esc(JSON.stringify(metadata))}">
    ${field('line_description','الوصف',row.description || row.description_snapshot || '','text',{required:true,maxlength:300})}
    ${field('line_quantity','الكمية',row.quantity || row.quantity_ordered || 1,'number',{required:true,min:'0.001',step:'0.001'})}
    ${work?`<div data-supplier-only>${field('line_price','تكلفة الوحدة',row.agreed_unit_cost ?? 0,'number',{min:'0',step:'0.0001',required:true})}</div>`:field('line_price','سعر الوحدة',row.unit_price ?? 0,'number',{min:'0',step:'0.0001',required:true})}
    <button class="erp-icon-button" type="button" data-erp-form="remove-line" aria-label="حذف البند" title="حذف البند">${icon('x',17)}</button>
  </div>`;
}
export function collectLines(form, kind='doc') {
  return [...form.querySelectorAll('[data-erp-line]')].map(row => {
    const priceInput=row.querySelector('[name=line_price]');
    const price = priceInput?.disabled?null:Number(priceInput?.value||0);
    return {...JSON.parse(row.dataset.erpLine),description:row.querySelector('[name=line_description]').value.trim(),
      quantity:Number(row.querySelector('[name=line_quantity]').value), [kind === 'work' ? 'unit_cost' : 'unit_price']:price};
  });
}
export function handleLineClick(button) {
  const fieldset = button.closest('fieldset');
  const editor = fieldset?.querySelector('[data-erp-lines]');
  if (!editor) return;
  const rows = editor.querySelectorAll('[data-erp-line]');
  if (button.dataset.erpForm === 'add-line' && rows.length < Number(editor.dataset.limit)) {
    editor.insertAdjacentHTML('beforeend',lineMarkup(editor.dataset.erpLines));
    refreshWorkMode(editor.closest('form'));
    editor.lastElementChild.querySelector('input').focus();
  } else if (button.dataset.erpForm === 'remove-line' && (rows.length > 1 || editor.dataset.erpLines==='doc')) {
    button.closest('[data-erp-line]').remove();
    fieldset.querySelector('[data-erp-form=add-line]').focus();
  }
}
export function formFilterSubmit(form, route) {
  const query = new URLSearchParams(route.query);
  for (const [name,value] of new FormData(form)) {
    if (String(value).trim()) query.set(name,value);
    else query.delete(name);
  }
  go(route.name, route.id, query);
}

const permissions = {
  org:'المنشأة والفروع',users:'إدارة المستخدمين',roles:'الأدوار والإسنادات',catalog:'الكتالوج والنشر',bookings:'طلبات الحجز',
  confirm:'تأكيد الحجوزات',documents:'الوثائق',operations:'تشغيل المناسبات',inspect:'الفحص والاستلام',suppliers:'إدارة الموردين',
  finance:'تسجيل الحركات المالية',approve:'الاعتماد',pay:'تنفيذ الصرف',reports:'التقارير',audit:'سجل التدقيق',settings:'الإعدادات والنسخ',
  portal:'بوابة المورد'
};
const page = (title, description, permissions, render) => [title,permissions,render,description];
const goTo = name => result=>go(name,result?.id || '');
const thisOrg = () => org();
const codeField = (name,title,value='',required=false) => field(name,title,value,'text',{required,dir:'ltr',maxlength:48,autocomplete:'off'});
const amountField = (name='amount',title='المبلغ',value='',required=true) =>
  field(name,title,value,'number',{required,min:0,step:'0.0001',dir:'ltr'});
const currencyCode = row => row?.currency_code || row?.settlement_currency || row?.source_currency || org().default_currency || 'YER-OLD';
const operationAmount = row => Number(row?.settlement_amount ?? row?.source_amount ?? 0);
const getOperationList = () => scoped('operations');
const showAmount = row => esc(money(operationAmount(row),currencyCode(row)));
const stamp = value => esc(displayDate(value,true));
const roomKinds = ['HALL','HALL_SECTION','EXCLUSIVE_ASSET'];
const serviceKinds = ['SERVICE','AMENITY'];
const physicalItems = () => scoped('items').filter(row=>roomKinds.includes(row.item_kind));
const photoNames = [['hall','قاعة فاخرة'],['banquet','صالة الحفلات'],['royal','منصة ملكية'],['romance','تنسيق الزهور'],
  ['reception','الضيافة'],['garden','حديقة'],['ceremony','مراسم مفتوحة'],['table','الطاولات']];
const mediaTarget = (kind,id) => list('attachments').some(row=>row[`target_${kind}_id`] === id && row.state==='CLEAN');
const unitDefault = () => state.branch || branchOptions()[0]?.[0] || '';
const hasMoneyRow = row => row != null && row !== '';
const moduleTitle = route => adminScreens[route.name]?.[0] || '';
const latest = rows => ordered(rows);
const configPaths = [
  ['branches-tree','هيكل الفروع','building-2','الفروع والوحدات وأب كل فرع'],['policies','سياسة الحجز والهوية','settings','الاحتفاظ والعربون والنشر'],
  ['resources','القاعات والموارد','package','السعات وإعدادات المورد والفترات'],['accounts-users','المستخدمون والأدوار','users','الحسابات والتفويض']
];

function orgFields(row) {
  const contact = row.public_contact || {};
  const policy = row.booking_policy || {};
  return field('display_name','الاسم الظاهر',row.display_name,'text',{required:true,maxlength:180})+
    field('legal_name','الاسم في العقود',row.legal_name,'text',{maxlength:200})+
    field('phone','هاتف المنشأة',contact.phone ?? contact.display_phone ?? '','tel',{dir:'ltr',maxlength:32})+
    field('email','بريد التواصل',contact.email ?? contact.display_email ?? '','email',{dir:'ltr',maxlength:254})+
    field('address','العنوان',contact.address ?? contact.address_text ?? '','text',{maxlength:255,wide:true})+
    field('hold_minutes','مدة الاحتفاظ بالدقائق',row.hold_minutes || 120,'number',{required:true,min:1,max:43200,step:1})+
    select('deposit_mode','نوع العربون',[['NONE','بدون عربون'],['PERCENT','نسبة مئوية'],['FIXED','مبلغ ثابت']],policy.deposit_mode==='PERCENTAGE'?'PERCENT':(policy.deposit_mode||(policy.deposit_percent!=null?'PERCENT':'NONE')))+
    field('deposit_value','قيمة العربون (نسبة أو مبلغ حسب النوع)',policy.deposit_mode==='NONE'?0:(policy.deposit_mode?(policy.deposit_value??0):(policy.deposit_percent??0)),'number',{required:true,min:0,max:1000000000,step:'0.0001'})+
    select('deposit_currency','عملة العربون الثابت',['YER-OLD','YER-NEW','SAR','USD'].map(c=>[c,c]),policy.deposit_currency||row.default_currency)+
    check('contract_required','اشتراط عقد معتمد قبل التأكيد',Boolean(policy.contract_required ?? policy.confirm_with_contract))+
    check('customers','تفعيل بوابة العملاء وحساباتهم',!!session().modules?.customers)+
    check('suppliers','تفعيل إدارة الموردين وحساباتهم',!!session().modules?.suppliers)+
    '<p class="erp-form-note erp-field-wide">تعطيل العملاء لا يحذف سجلات الحجوزات؛ تعطيل الموردين يحول التنفيذ إلى مهام داخلية بعد إغلاق التكليفات المفتوحة.</p>';
}
function setup(route) {
  const units = list('branches');
  const checks = [
    ['بيانات المنشأة',Boolean(org().display_name && org().timezone_name),'policies'],
    ['الفرع المشغّل',units.some(row=>row.state==='ACTIVE'),'branches-tree'],
    ['قاعة نشطة',list('items').some(row=>row.state==='ACTIVE' && row.item_kind==='HALL'),'resources'],
    ['حساب نقدي أو بنكي',list('accounts').some(row=>['BANK','CASH'].includes(row.account_kind) && row.state==='ACTIVE'),'accounts']
  ].filter(([, ,name])=>name!=='accounts'||can('finance'));
  return pageHead('تهيئة المنشأة',{actions:action('org-setup','حفظ إعدادات المنشأة','','settings','erp-primary')})+
    panel('متطلبات التشغيل',`<div class="erp-setup-list">${checks.map(([title,done,name])=>`<a href="${routeHref(name)}">${icon(done?'circle-check':'clock',22)}
      <span>${esc(title)}</span>${badge(done?'ACTIVE':'PENDING',done?'جاهز':'يلزم الضبط')}${icon('chevron-left',17)}</a>`).join('')}</div>`)+
    panel('إدارة البيانات الأساسية',directory(configPaths.filter(([name])=>name!=='accounts-users'||can('users','roles'))));
}
function policies() {
  const row = org();
  const contact = row.public_contact || {};
  const policy = row.booking_policy || {};
  return pageHead('سياسة الحجز وهوية المنشأة',{actions:action('org-policy','تعديل الإعدادات',row.id,'pencil','erp-primary')})+
    `<div class="erp-two">${panel('بيانات المنشأة',details([['الاسم الرسمي',esc(row.legal_name || row.display_name)],['هاتف التواصل',ident(contact.phone ?? contact.display_phone)],
      ['عنوان المنشأة',esc(contact.address ?? contact.address_text ?? '—')],['بريد التواصل',ident(contact.email ?? contact.display_email)],['المنطقة الزمنية',ident(row.timezone_name)],
      ['بوابة العملاء',esc(session().modules?.customers?'مفعلة':'الحجز داخلي فقط')],['تنفيذ الخدمات',esc(session().modules?.suppliers?'داخلي أو موردون':'داخلي فقط')]]))}
      ${panel('ضوابط الحجز',details([['مدة الاحتفاظ',`${count(row.hold_minutes)} دقيقة`],['العربون',policy.deposit_mode==='FIXED' ?
        esc(money(policy.deposit_value,policy.deposit_currency)) : `${count(policy.deposit_mode==='NONE'?0:(policy.deposit_mode?(policy.deposit_value??0):(policy.deposit_percent??0)))}٪`],
        ['اشتراط العقد',esc(policy.contract_required ?? policy.confirm_with_contract ? 'مطلوب' : 'اختياري')],['عملة العرض',ident(row.default_currency)],
        ['إصدار السياسة',ident(policy.version || '—')]]))}</div>`;
}
function branchesTree(route) {
  const rows = list('branches');
  const visible = new Set(queryRows(rows,route,{search:row=>[row.display_name,row.unit_code,row.public_contact?.address_text]}).map(row=>row.id));
  const seen = new Set();
  function renderBranch(row,depth=0) {
    if (seen.has(row.id)) return '';
    seen.add(row.id);
    const kids = rows.filter(item=>item.parent_id===row.id).map(item=>renderBranch(item,depth+1)).join('');
    if (!visible.has(row.id) && !kids) return '';
    const branchItems = list('items').filter(item=>item.unit_id===row.id && ['HALL','HALL_SECTION'].includes(item.item_kind));
    return `<li><div class="erp-tree-row" style="--erp-indent:${Math.min(3,depth)}">${icon('building',21)}${txt(row.display_name,row.unit_code)}
      <span class="erp-tree-count">${count(branchItems.length)} قاعة</span>
      ${badge(row.state)}${badge(row.public_listing?'ACTIVE':'INACTIVE',row.public_listing?'منشور':'غير منشور')}
      ${jump('branch-edit',row.id,'فتح','chevron-left',{},'erp-subtle')}</div>${kids ? `<ul>${kids}</ul>` : ''}</li>`;
  }
  const roots = rows.filter(row=>!rows.some(parent=>row.parent_id===parent.id));
  const tree = roots.map(row=>renderBranch(row)).join('')+rows.filter(row=>!seen.has(row.id)).map(row=>renderBranch(row)).join('');
  return pageHead('هيكل المنشأة والفروع',{desc:org().display_name,actions:can('org','settings')?jump('branch-edit','','إضافة فرع','plus',{},'erp-primary'):''})+
    panel('',filterBar(route,{period:false,status:filterStates(rows),placeholder:'اسم الفرع أو رمزه'})+
      (tree ? `<ul class="erp-tree">${tree}</ul>` : empty('لا توجد فروع مطابقة','','building-2')));
}
function branchEdit(route) {
  const row = route.id ? get('branches',route.id) : null;
  if (route.id && !row) return missing(['branches-tree','هيكل الفروع']);
  const linked = row ? list('items').filter(item=>item.unit_id===row.id && ['HALL','HALL_SECTION'].includes(item.item_kind)) : [];
  const contact = row?.public_contact || {};
  const controls = action('branch-save',row ? 'تعديل الفرع' : 'إضافة فرع',row?.id || '','pencil','erp-primary')+
    (row? action('branch-move','نقل الفرع',row.id,'folder-tree'): '');
  return pageHead(row?.display_name || 'إضافة فرع',{back:['branches-tree','هيكل الفروع'],tag:row?badge(row.state):'',actions:controls})+
    (row ? panel('بيانات الفرع',details([['رمز الفرع',ident(row.unit_code)],['يتبع',esc(branchName(row.parent_id))],['هاتف التواصل',ident(contact.phone ?? contact.display_phone)],
      ['العنوان',esc(contact.address ?? contact.address_text ?? '—')],['النشر',badge(row.public_listing?'ACTIVE':'INACTIVE',row.public_listing?'منشور':'غير منشور')],
      ['القاعات المسجلة',count(linked.length)]]))+
      renderRemoteOwnerMode(row,session().remote_booking_context)+renderExternalOwnerLink(row,session())+
      panel('القاعات التابعة',table(['القاعة','السعة','الحالة'],linked.map(item=>[textLink('resource-edit',item.id,item.name),count(item.capacity),badge(item.state)]),{empty:'لا توجد قاعات في هذا الفرع'})) :
      panel('بيانات الفرع الجديد',empty('أدخل اسم الفرع ورمزه والوحدة التي يتبع لها','','building',action('branch-save','إدخال بيانات الفرع','','plus','erp-primary'))));
}
function branchIntents(route) {
    return pageHead('طلبات الفروع الواردة',{back:['bookings','الحجوزات'],actions:action('remote-intent-refresh','تحديث الحالات','','refresh-cw')})+
      panel('طلبات مستقلة غير مؤكدة',renderIntentRegion());
}
function branchExternalRecovery(route){
  return pageHead('إثبات استرداد الوصول المحلي',{desc:'موظف الفرع المستقل المخوّل'})+panel('طلب إثبات من المالك',renderBranchRecoveryRegion());
}
function externalAccess(route) {
    const row=get('branches',route.id);
    if(!row || !externalOwnerAllowed(session(),row.id))return missing(['branches-tree','هيكل الفروع']);
    return pageHead('إذن الوصول المحلي',{back:['branch-edit','بيانات الفرع',row.id],desc:row.display_name})+
      panel('إذن موقّع للعميل أو المورد',renderExternalAccessRegion());
}
let latestBranchIntents=null;
async function refreshBranchIntents(){
    latestBranchIntents=await loadIntentRegion('BRANCH_STAFF',document.querySelector('[data-remote-intent-region]'));
}
function branchRemoteMode(button) {
    const row=get('branches',button.dataset.id),r=remoteBranchInfo(row),context=session().remote_booking_context;
    if(!r?.can_manage_mode||context?.mode!=='CENTER'||!context.can_manage_mode)return;
    return transaction('branch.remoteBookingMode',null,'حفظ وضع استقبال طلبات الفرع',
      select('mode','وضع استقبال الطلبات',[['PENDING_REQUEST',remoteModeLabel('PENDING_REQUEST')],['STOP_WHEN_UNVERIFIED',remoteModeLabel('STOP_WHEN_UNVERIFIED')]],r.mode,{required:true,wide:true})+
      '<p class="erp-field-wide">الطلب عند أي وضع ليس حجزًا مؤكّدًا. يُراجَع لدى الفرع المخوّل.</p>',
      values=>({unit_id:row.id,mode:values.mode}));
}
async function decideRemoteIntent(button) {
    const id=button.dataset.remoteIntentId,decision=button.dataset.remoteIntentDecision;
    if(!['ACCEPT','REJECT'].includes(decision))return;
    const uid=session().user?.id;
    await refreshBranchIntents();
    if(session().user?.id!==uid)return;
    const row=latestBranchIntents?.items?.find(item=>item.id===id),context=session().remote_booking_context;
    if(!intentDecisionAllowed(row,context,decision)){notify('تعذر التحقق من صلاحية القرار أو تغيرت حالة الطلب.','error');return;}
    const title=decision==='ACCEPT'?'قبول الطلب للمراجعة لدى الفرع':'رفض الطلب';
    return formDialog({title,body:formGrid('<p class="erp-field-wide">'+esc(decision==='ACCEPT'?'سيُنشأ طلب تحت المراجعة إذا سمحت الإتاحة الحالية وصلاحيات الفرع. هذا ليس تأكيد حجز.':'سيُرفض هذا الطلب لدى الفرع.')+'</p>'),
      submitLabel:title,onSubmit:async(values,form)=>{
        const payload={decision,expected_digest:row.expected_digest};
        const result=await act('intent.decide',payload,{id:row.id},formCommandId(form,'intent.decide',payload,{id:row.id}));
        await refreshBranchIntents();
        return {message:intentStateLabel(result?.state)};
      }});
}
function userTable(rows) {
  return table(['المستخدم','البريد الإلكتروني','الهاتف','توثيق البريد','الحالة',''],rows.map(row=>[
    txt(row.display_name),ident(row.email_normalized),ident(row.phone_e164),
    badge(row.email_verified_at?'ACTIVE':'PENDING',row.email_verified_at?'موثّق':'غير موثّق'),badge(row.state),
    jump('account-user',row.id,'فتح','chevron-left',{},'erp-subtle')
  ]),{empty:'لا توجد حسابات مطابقة',icon:'users'});
}
function accountsUsers(route) {
  const rows = list('users');
  const result = queryRows(latest(rows),route,{search:row=>[row.display_name,row.email_normalized,row.phone_e164]});
  return pageHead('حسابات المستخدمين',{desc:`${count(result.length)} حسابًا`,actions:can('users')?jump('account-user','','دعوة مستخدم','plus',{},'erp-primary'):''})+
    panel('',filterBar(route,{status:filterStates(rows),placeholder:'الاسم أو البريد أو الهاتف'})+userTable(result));
}
let lastInvite = null;
function accountUser(route) {
  const row = route.id ? get('users',route.id) : null;
  if (route.id && !row && lastInvite?.id !== route.id) return missing(['accounts-users','الحسابات']);
  const invite = lastInvite && (!route.id || lastInvite.id === route.id) ? lastInvite : null;
  const results = (invite?.url || invite?.token) ? panel('رابط الدعوة',`<div class="erp-inline-form"><p>دعوة ${esc(invite.email || row?.display_name || '')}</p>
    <input class="erp-copy-value" dir="ltr" readonly value="${esc(invite.url || invite.token)}" aria-label="رابط الدعوة">
    ${action('copy-invite','نسخ الرابط','','copy')}</div>`) : '';
  const grants = row ? list('grants').filter(item=>item.user_id===row.id) : [];
  const protectedAccount = grants.some(item=>get('roles',item.role_id)?.is_protected && item.state==='ACTIVE');
  const canEdit = can('users') && row?.id!==session().user?.id && grants.some(item=>item.state==='ACTIVE') && !protectedAccount;
  const inviteAction = can('users') ? action('invite','إنشاء دعوة','','plus','erp-primary') : '';
  const controls = row ? (canEdit ? action('user-state','تعديل الحالة',row.id,'pencil') : '')+
    (can('roles') ? action('grant-save','تعريف إسناد',row.id,'shield','erp-primary',{'user':row.id}) : '') : inviteAction;
  return pageHead(row?.display_name || 'دعوة مستخدم',{back:['accounts-users','الحسابات'],tag:row?badge(row.state):'',actions:controls})+
    results+(row? panel('معلومات الحساب',details([['الاسم',esc(row.display_name)],['البريد',ident(row.email_normalized)],['الهاتف',ident(row.phone_e164)],
      ['توثيق البريد',esc(displayDate(row.email_verified_at,true))],['توثيق الهاتف',esc(displayDate(row.phone_verified_at,true))],['تسجيل الحساب',esc(displayDate(row.created_at,true))]]))+
      panel('إسنادات الحساب',grantTable(grants)):panel('دعوة حساب جديد',empty('أدخل معلومات الشخص وسياق الوصول','','users',inviteAction)));
}
const roleOptions = () => list('roles').filter(row=>row.state==='ACTIVE' && !row.is_protected && (session().modules?.suppliers||row.audience!=='SUPPLIER')).map(row=>[row.id,row.label]);
const roleName = id => get('roles',id)?.label || '—';
const rolePermissionRows = id => list('rolePermissions').filter(row=>row.role_id===id);
function roles(route) {
  const rows = list('roles');
  const result = queryRows(ordered(rows,'role_code',true),route,{search:r=>[r.label,r.role_code,r.description],extra:[['audience','audience']]});
  return pageHead('الأدوار الوظيفية',{actions:can('roles')?action('role-save','إضافة دور','','plus','erp-primary'):''})+
    panel('',filterBar(route,{status:filterStates(rows),extra:[['audience','الجمهور',pairOptions(session().modules?.suppliers?['STAFF','SUPPLIER']:['STAFF'])]]})+
      table(['الدور','رمز الدور','الجمهور','النطاق','المقاعد','الحالة',''],result.map(row=>[
        txt(row.label,row.description),ident(row.role_code),esc(label(row.audience)),esc(label(row.scope_allowed)),
        row.seat_limit ? count(row.seat_limit) : 'مفتوحة',badge(row.state),jump('role-permissions',row.id,'الأذونات','chevron-left',{},'erp-subtle')
      ]),{icon:'shield'}));
}
function rolePermissions(route) {
  const row = get('roles',route.id);
  if (!row) return missing(['roles','الأدوار']);
  const rows = rolePermissionRows(row.id);
  return pageHead(row.label,{desc:row.role_code,tag:badge(row.state),back:['roles','الأدوار'],actions:!row.is_protected&&can('roles')?action('role-save','تعديل الدور وأذوناته',row.id,'pencil','erp-primary'):''})+
    panel('سياق الدور',details([['الجمهور',esc(label(row.audience))],['أنواع الوحدات',esc(label(row.unit_kind_allowed))],['نطاق الدور',esc(label(row.scope_allowed))],
      ['المقاعد',row.seat_limit ? count(row.seat_limit) : 'مفتوحة'],['الدور المحمي',row.is_protected ? 'نعم' : 'لا']]))+
    panel('الأذونات المعيّنة',table(['الإذن','الحالة','آخر تحديث'],rows.map(row=>[
      esc(permissions[row.permission_code] || row.permission_code),badge(row.state),stamp(row.updated_at)
    ]),{empty:'لا توجد أذونات مخصصة'}))+
    panel('الإسنادات المرتبطة',grantTable(list('grants').filter(item=>item.role_id===row.id)));
}
function grantTable(rows) {
  return table(['المستخدم','الدور','الوحدة','النطاق','ينتهي في','الحالة',''],rows.map(row=>[
    textLink('account-user',row.user_id,userName(row.user_id)),textLink('role-permissions',row.role_id,roleName(row.role_id)),
    txt(branchName(row.unit_id),row.supplier_id ? supplierName(row.supplier_id) : ''),esc(label(row.scope_mode)),stamp(row.valid_to),badge(row.state),
    row.state==='ACTIVE' && can('roles') && !get('roles',row.role_id)?.is_protected ? action('grant-revoke','سحب',row.id,'x','erp-danger') : '—'
  ]),{empty:'لا توجد إسنادات مطابقة'});
}
function grants(route) {
  const rows = scoped('grants');
  const result = queryRows(latest(rows),route,{period:true,date:'valid_from',extra:[['role','role_id']],search:row=>[userName(row.user_id),branchName(row.unit_id),roleName(row.role_id)]});
  return pageHead('الإسنادات والتفويض',{actions:can('roles')?action('grant-save','إسناد صلاحية','','plus','erp-primary'):''})+
    panel('',filterBar(route,{status:filterStates(rows),period:true,extra:[['role','الدور',roleOptions()]]})+grantTable(result));
}
function catalogTable(rows, purpose = 'catalog') {
  return table(['العنصر','الفرع','الفئة','السعة','سعر الأساس','الحالة',''],rows.map(row=>[
    txt(row.name,row.item_code),esc(branchName(row.unit_id)),esc(label(row.item_kind)),
    row.capacity ? count(row.capacity) : '—',hasMoneyRow(row.base_price)?esc(money(row.base_price,row.currency_code)):'—',
    `${badge(row.state)}<small class="erp-tbl-small">${row.is_public?'منشور':'غير منشور'}</small>`,
    purpose==='pricing' ? action('catalog-price','تعديل السعر',row.id,'pencil') : jump('resource-edit',row.id,'فتح','chevron-left',{},'erp-subtle')
  ]),{empty:'لا توجد عناصر مطابقة',icon:'package'});
}
function resources(route) {
  const rows = physicalItems();
  const filtered = queryRows(ordered(rows,'name',true),route,{extra:[['kind','item_kind']],search:row=>[row.name,row.item_code,row.description,branchName(row.unit_id)]});
  return pageHead('القاعات والموارد',{actions:jump('resource-edit','','إضافة مورد','plus',{kind:'HALL'},'erp-primary')})+
    panel('',filterBar(route,{status:filterStates(rows),extra:[['kind','نوع المورد',pairOptions(roomKinds)]]})+catalogTable(filtered));
}
function resourceEdit(route) {
  const row = route.id ? get('items',route.id) : null;
  const kind = row?.item_kind || route.query.get('kind') || 'HALL';
  const services = serviceKinds.includes(kind);
  const back = services?['services','الخدمات والباقات']:['resources','القاعات والموارد'];
  if (route.id && !row) return missing(back);
  return pageHead(row?.name || (services?'إضافة خدمة':'إضافة مورد'),{back,tag:row?badge(row.state):'',actions:action('catalog-save',row?'تعديل البيانات':'إدخال البيانات',row?.id||'','pencil','erp-primary',{kind})})+
    (row ? panel('خصائص العنصر',details([['نوع العنصر',esc(label(row.item_kind))],['الفرع',esc(branchName(row.unit_id))],['رمز العنصر',ident(row.item_code)],
      ['المورد الأصل',esc(get('items',row.parent_id)?.name || '—')],['السعة',row.capacity?count(row.capacity):'—'],['السعر',hasMoneyRow(row.base_price)?esc(money(row.base_price,row.currency_code)):'—'],
      ['التجهيز',`${count(row.setup_minutes)} دقيقة`],['التنظيف',`${count(row.cleanup_minutes)} دقيقة`],['النشر',badge(row.is_public?'ACTIVE':'INACTIVE',row.is_public?'منشور':'غير منشور')],
      ['الوصف',esc(row.description || '—')]]))+
      (row.photo || row.price_rules?.photo ? `<div class="erp-media-preview"><img src="assets/${esc(photoNames.some(([key])=>key===(row.photo||row.price_rules?.photo))?(row.photo||row.price_rules.photo):'hall')}.webp" alt="${esc(row.name)}"></div>` : '')+
      attachmentPanel('item',row.id,can('catalog'),'HALL_MEDIA') :
      panel('',empty('أدخل بيانات العنصر والفرع الذي يتبع له','','package',action('catalog-save','إضافة البيانات','','plus','erp-primary',{kind}))));
}
function services(route) {
  const rows = scoped('items').filter(row=>serviceKinds.includes(row.item_kind));
  const result = queryRows(ordered(rows,'name',true),route,{extra:[['kind','item_kind'],['category',row=>row.category || row.price_rules?.category || '']],search:r=>[r.name,r.description,r.item_code,r.category]});
  const categoryOptions = [...new Set(rows.map(row=>row.category || row.price_rules?.category).filter(Boolean))].map(name=>[name,name]);
  return pageHead('الخدمات والباقات',{actions:jump('resource-edit','','إضافة خدمة','plus',{kind:'SERVICE'},'erp-primary')})+
    panel('',filterBar(route,{status:filterStates(rows),extra:[['kind','نوع العنصر',pairOptions(serviceKinds)],['category','التصنيف',categoryOptions]]})+catalogTable(result));
}
function pricing(route) {
  const rows = scoped('items');
  const result = queryRows(ordered(rows,'name',true),route,{extra:[['kind','item_kind']],search:r=>[r.name,r.item_code,branchName(r.unit_id)]});
  return pageHead('أسعار القاعات والخدمات',{desc:`${count(rows.filter(row=>hasMoneyRow(row.base_price)).length)} سعرًا أساسيًا`})+
    panel('',filterBar(route,{status:filterStates(rows),extra:[['kind','النوع',pairOptions([...roomKinds,...serviceKinds])]]})+catalogTable(result,'pricing'))+
    panel('القواعد الموسمية',table(['العنصر','الفترة','السعر','الأولوية'],result.flatMap(row=>asArray(row.price_rules?.rules || row.price_rules?.seasons).map(rule=>[
      textLink('resource-edit',row.id,row.name),esc(`${rule.effective_window?.from || rule.from || '—'} ← ${rule.effective_window?.to || rule.to || '—'}`),
      esc(money(rule.unit_price,rule.currency || row.currency_code)),count(rule.priority)
    ])),{empty:'لا توجد قواعد موسمية'}));
}
function media(route) {
  const rows = scoped('attachments').filter(row=>row.target_item_id);
  const result = queryRows(latest(rows),route,{extra:[['item','target_item_id']],search:r=>[r.original_name,get('items',r.target_item_id)?.name,label(r.file_purpose)]});
  return pageHead('وسائط القاعات والكتالوج',{actions:action('media-upload','رفع وسائط','','plus','erp-primary')})+
    panel('',filterBar(route,{status:filterStates(rows),extra:[['item','العنصر',scoped('items').map(row=>[row.id,row.name])]]})+
      table(['اسم الملف','العنصر','النوع','أضيف في','الحالة',''],result.map(row=>[
        txt(row.original_name,row.verified_mime || ''),textLink('resource-edit',row.target_item_id,get('items',row.target_item_id)?.name || '—'),
        esc(label(row.file_purpose)),stamp(row.created_at),badge(row.state),row.state==='CLEAN'
          ? `<a class="erp-btn erp-subtle" href="api.php?r=file&amp;id=${esc(row.id)}" download>${icon('download',17)} تنزيل</a>` : '—'
      ]),{empty:'لا توجد وسائط مرفوعة',icon:'image'}));
}

function saveOrg(button,setupMode) {
  const row = thisOrg();
  transaction(setupMode?'settings.setup':'org.update',row,setupMode?'حفظ إعدادات المنشأة':'حفظ سياسة المنشأة',orgFields(row),values=>({
    ...values,hold_minutes:Number(values.hold_minutes),
    contract_required:values.contract_required==='1',customers:values.customers==='1',suppliers:values.suppliers==='1'
  }));
}
function saveBranch(button) {
  const row = get('branches',button.dataset.id);
  const contact = row?.public_contact || {};
  const parents = branchOptions({root:true}).filter(([id])=>id!==row?.id);
  transaction('branch.save',row,row?'حفظ الفرع':'إضافة الفرع',
    field('display_name','اسم الفرع',row?.display_name,'text',{required:true,maxlength:180})+
    codeField('unit_code','رمز الفرع',row?.unit_code,true)+
    (!row ? select('parent_id','الوحدة الأعلى',parents,org().id,{required:true,wide:true}) : '')+
    field('phone','هاتف الفرع',contact.phone ?? contact.display_phone,'tel',{dir:'ltr',maxlength:32})+
    field('address','العنوان',contact.address ?? contact.address_text,'text',{maxlength:255,wide:true})+
    select('state','الحالة',pairOptions(['ACTIVE','RESTRICTED','ARCHIVED']),row?.state || 'ACTIVE',{required:true})+
    check('public_listing','نشر الفرع',Number(row?.public_listing)===1),values=>({
      ...values,parent_id:values.parent_id || row?.parent_id || org().id,public_listing:values.public_listing==='1'
    }),goTo('branch-edit'));
}
function moveBranch(button) {
  const row = get('branches',button.dataset.id);
  if (!row) return;
  const seen = new Set([row.id]);
  for (let index=0;index<=list('branches').length;index++) {
    list('branches').filter(branch=>seen.has(branch.parent_id)).forEach(branch=>seen.add(branch.id));
  }
  const parents = branchOptions({root:true}).filter(([id])=>!seen.has(id));
  transaction('branch.move',row,'طلب نقل الفرع',select('parent_id','الوحدة الجديدة',parents,row.parent_id,{required:true,wide:true})+reasonField());
}
function inviteUser() {
  const activeRoles = roleOptions();
  const fields = field('display_name','الاسم','','text',{required:true,maxlength:160})+
    field('email','اسم المستخدم','','text',{required:true,dir:'ltr',maxlength:254})+
    select('unit_id','الوحدة',branchOptions({root:true}),state.branch || org().id,{required:true})+
    (can('roles') ? select('role_id','الدور',[option('اختر دورًا'),...activeRoles],'',{required:!session().modules?.customers})+
      (session().modules?.suppliers?select('supplier_id','ملف المورد',[option('لإسناد المورد فقط'),...supplierOptions()]):'')+
      select('scope_mode','النطاق',pairOptions(['UNIT','SUBTREE']),'UNIT',{required:true,wide:true}) : '');
  transaction('auth.invite',null,'إنشاء الدعوة',fields,v=>v,(result,values)=>{
    const id = result.user_id || result.user?.id || result.id || '';
    lastInvite = {id,email:values.email,token:result.token || result.invite_token,url:result.url || result.invite_url || result.link};
    if (!lastInvite.url && lastInvite.token) lastInvite.url = new URL(link('invite','',{token:lastInvite.token}),location.href).href;
    go('account-user',id);
  });
}
function saveRole(button) {
  const row = get('roles',button.dataset.id);
  const granted = new Set(rolePermissionRows(row?.id).filter(item=>item.state==='ENABLED').map(item=>item.permission_code));
  if (row?.is_protected) return;
  transaction('role.save',row,row?'حفظ الدور':'إضافة دور',
    field('label','اسم الدور',row?.label,'text',{required:true,maxlength:120})+
    codeField('role_code','رمز الدور',row?.role_code,true)+
    select('audience','الجمهور',pairOptions(['STAFF','SUPPLIER']),row?.audience || 'STAFF',{required:true})+
    select('scope_allowed','النطاق المسموح',pairOptions(['UNIT_ONLY','WITH_SUBTREE']),row?.scope_allowed || 'UNIT_ONLY',{required:true})+
    select('unit_kind_allowed','نوع الوحدة',pairOptions(['BOTH','ORG','BRANCH']),row?.unit_kind_allowed || 'BOTH',{required:true})+
    field('seat_limit','حد المقاعد',row?.seat_limit,'number',{min:1,max:500,step:1})+
    select('state','حالة الدور',pairOptions(['ACTIVE','DISABLED','ARCHIVED']),row?.state || 'ACTIVE',{required:true})+
    area('description','مسؤولية الدور',row?.description,{maxlength:500})+
    fieldSet('أذونات الدور',`<div class="erp-check-grid">${Object.entries(permissions).map(([code,title])=>check('permissions',title,granted.has(code),code)).join('')}</div>`),
    (values,form,fields)=>({...values,permissions:fields.getAll('permissions'),seat_limit:values.seat_limit || null}),goTo('role-permissions'));
}
function saveGrant(button) {
  const suggested = button.dataset.user || '';
  transaction('grant.save',null,'حفظ الإسناد',
    select('user_id','المستخدم',[option('اختر مستخدمًا'),...list('users').filter(row=>['ACTIVE','INVITED'].includes(row.state)).map(row=>[row.id,row.display_name])],suggested,{required:true})+
    select('role_id','الدور',[option('اختر دورًا'),...roleOptions()],'',{required:true})+
    select('unit_id','الوحدة',branchOptions({root:true}),state.branch||org().id,{required:true})+
    select('scope_mode','النطاق',pairOptions(['UNIT','SUBTREE']),'UNIT',{required:true})+
    (session().modules?.suppliers?select('supplier_id','المورد',[option('لإسناد المورد فقط'),...supplierOptions()]):'')+
    field('valid_to','ينتهي في','','datetime-local')+reasonField('',false),v=>v);
}
function serviceOfferingField(row,kind){
  if(kind!=='SERVICE')return '';
  const existing=row?.price_rules?.offering;
  const known=['','SERVICE','ADDON','OFFER','PACKAGE'];
  const current=existing==null?'':known.includes(existing)?existing:'__KEEP__';
  const choices=[['','خدمة أو إضافة عامة'],['SERVICE','خدمة'],['ADDON','إضافة'],['OFFER','عرض'],['PACKAGE','باقة']];
  if(current==='__KEEP__')choices.unshift(['__KEEP__','الإبقاء على التصنيف السابق دون تغييره']);
  return select('offering','تصنيف العرض والخدمة',choices,current,{required:false,hint:'العرض والباقة من نوع خدمة، وتظهران في دليل المنشأة بعد النشر.'});
}
function catalogDefinition(row, kind, pricingOnly = false) {
  const pricing = row?.price_rules || {};
  const currentUnit = row?.unit_id || unitDefault();
  const normalizedPhoto = row?.photo || pricing.photo || 'hall';
  const parents = list('items').filter(item=>item.id!==row?.id && roomKinds.includes(item.item_kind)).map(item=>[item.id,`${item.name} · ${branchName(item.unit_id)}`]);
  const base = amountField('base_price','السعر الأساسي',row?.base_price,false)+
    select('price_unit','وحدة التسعير',pairOptions(['FIXED','HOUR','ITEM']),row?.price_unit || 'FIXED');
  const sourceFields = field('name','اسم العنصر',row?.name,'text',{required:true,maxlength:180})+
    select('item_kind','النوع',pairOptions([...roomKinds,...serviceKinds]),kind,{required:true})+
    serviceOfferingField(row,kind)+
    select('unit_id','الفرع المشغّل',[option('اختر الفرع'),...branchOptions()],currentUnit,{required:true})+
    select('parent_id','المورد الأعلى',[option('دون مورد أعلى'),...parents],row?.parent_id)+
    codeField('item_code','الرمز',row?.item_code)+
    field('capacity','السعة',row?.capacity,'number',{min:1,max:99999,step:1})+
    field('setup_minutes','دقائق التجهيز',row?.setup_minutes || 0,'number',{min:0,max:1440,step:1})+
    field('cleanup_minutes','دقائق التنظيف',row?.cleanup_minutes || 0,'number',{min:0,max:1440,step:1})+
    field('category','التصنيف',row?.category || pricing.category,'text',{maxlength:100})+
    select('photo','الصورة',photoNames,normalizedPhoto)+
    select('state','الحالة',pairOptions(['DRAFT','ACTIVE','INACTIVE','ARCHIVED']),row?.state || 'ACTIVE',{required:true})+
    check('is_public','ظاهر في موقع العملاء',Number(row?.is_public)===1)+
    area('description','الوصف',row?.description,{maxlength:2500});
  if (!pricingOnly) return sourceFields+base;
  return base+area('rules','القواعد الموسمية',JSON.stringify(asArray(pricing.rules || pricing.seasons),null,2),{dir:'ltr',rows:7,
    hint:'مصفوفة JSON. لكل قاعدة priority و unit_price و currency و effective_window يتضمن from و to.'});
}
function saveCatalog(button,pricingOnly = false) {
  const row = get('items',button.dataset.id);
  const kind = row?.item_kind || button.dataset.kind || 'HALL';
  if (pricingOnly && !row) return;
  transaction('catalog.save',row,pricingOnly?'حفظ الأسعار':row?'حفظ العنصر':'إضافة العنصر',catalogDefinition(row,kind,pricingOnly),values=>{
    const {rules,offering,...fields} = values;
    const original = row?.price_rules || {};
    const base = {...original};
    if(!pricingOnly&&['OFFER','PACKAGE'].includes(offering)&&fields.item_kind!=='SERVICE')throw new Error('اختر نوع خدمة لإضافة عرض أو باقة، أو امسح التصنيف.');
    if (pricingOnly) {
      let list;
      try { list = JSON.parse(rules || '[]'); } catch { throw new Error('صيغة قواعد التسعير غير صحيحة.'); }
      if (!Array.isArray(list) || list.some(r=>!r || typeof r!=='object' || !Number.isFinite(Number(r.unit_price)) || !r.effective_window?.from || !r.effective_window?.to)) throw new Error('أدخل سعرًا وبداية ونهاية لكل قاعدة موسمية.');
      base.rules = list;
    }
    return {
      ...(pricingOnly ? {name:row.name,item_kind:kind,unit_id:row.unit_id,parent_id:row.parent_id,capacity:row.capacity,is_public:Number(row.is_public)===1,
        state:row.state,description:row.description,setup_minutes:row.setup_minutes,cleanup_minutes:row.cleanup_minutes,photo:row.photo || original.photo,category:row.category || original.category}
        : {...fields,is_public:fields.is_public==='1'}),
      ...(!pricingOnly&&offering!==undefined&&offering!=='__KEEP__'?{offering}:{}),
      base_price:fields.base_price || null,price_unit:fields.price_unit,price_rules:base
    };
  },pricingOnly?null:goTo('resource-edit'));
}
async function encodeFile(file) {
  if (!file?.size || file.size > 8_000_000) throw new Error('اختر ملفًا حجمه ٨ ميغابايت أو أقل.');
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',').at(-1));
    reader.onerror = () => reject(new Error('تعذرت قراءة الملف.'));
    reader.readAsDataURL(file);
  });
}
function uploadMedia() {
  transaction('attachment.upload',null,'رفع وسائط الكتالوج',
    select('target_id','العنصر',[option('اختر عنصرًا'),...scoped('items').map(row=>[row.id,row.name])],'',{required:true,wide:true})+
    field('file','الملف','','file',{wide:true,required:true,accept:'image/jpeg,image/png,image/webp',hint:'صورة JPEG أو PNG أو WebP'}),
    async (values,form,fields)=>{
      const file = fields.get('file');
      return {target_type:'item',target_id:values.target_id,name:file.name,content:await encodeFile(file),file_purpose:'HALL_MEDIA'};
    });
}

const workKinds = ['INTERNAL_TASK','SUPPLIER_ORDER','READINESS_CHECK','HANDOVER_CHECK','COMPLAINT'];
const workClosed = ['CLOSED','CANCELLED','DECLINED'];
const successfulWork = ['CLOSED','DELIVERED'];
const inspectionStates = ['SUBMITTED','PART_ACCEPTED'];
const activeBookings = () => scoped('bookings').filter(row=>['CONFIRMED','IN_PROGRESS'].includes(row.state));
const linesFor = id => list('workLines').filter(row=>row.work_order_id===id).sort((a,b)=>(Number(a.line_no)||0)-(Number(b.line_no)||0));
const workByLine = id => get('workOrders',get('workLines',id)?.work_order_id);
const workRef = row => row.order_no || row.title || row.id?.slice(0,8) || '—';
const bookingRef = row => row.booking_ref || bookingName(row.booking_id);
function workTable(rows, opts = {}) {
  return table(['الأمر','الحجز','المسؤول','الموعد','الحالة',''],rows.map(row=>[
    txt(row.title,`${row.order_no || 'مسودة'} · ${label(row.work_kind)}`),
    textLink('event',row.booking_id,bookingRef(row)),
    esc(row.supplier_name || (row.supplier_id ? supplierName(row.supplier_id) : userName(row.assignee_user_id))),
    stamp(row.due_at),badge(row.state),
    jump(opts.route||'work',row.id,'فتح','chevron-left',{},'erp-subtle')
  ]),{empty:opts.empty || 'لا توجد أعمال مطابقة',icon:'clipboard-list'});
}
function workFilter(rows,route) {
  return queryRows(ordered(rows,'due_at',true),route,{date:'due_at',extra:[['kind','work_kind'],['supplier','supplier_id'],['booking','booking_id']],
    search:row=>[row.title,row.order_no,row.booking_ref,bookingName(row.booking_id),row.supplier_name,supplierName(row.supplier_id),userName(row.assignee_user_id)]});
}
function workBoard() {
  const today = localDay();
  const upcoming = activeBookings().filter(row=>localDay(row.event_start_at)>=today).sort((a,b)=>String(a.event_start_at).localeCompare(String(b.event_start_at)));
  const open = scoped('workOrders').filter(row=>!workClosed.includes(row.state));
  const late = open.filter(row=>row.due_at && localDay(row.due_at)<today);
  const inspections = open.filter(row=>inspectionStates.includes(row.state));
  return pageHead('تشغيل المناسبات',{actions:can('operations')?action('work-new','أمر عمل جديد','','plus','erp-primary'):''})+
    cards([
      ['مناسبات قادمة',count(upcoming.length),'calendar-days','green',link('readiness')],
      ['أعمال جارية',count(open.length),'clipboard-list','blue',link('tasks')],
      ['بانتظار الفحص',count(inspections.length),'circle-check','gold',link(session().modules?.suppliers?'work-receive':'readiness')],
      ['أعمال تجاوزت الموعد',count(late.length),'clock','violet',link('tasks','',{to:addDays(today,-1)})]
    ])+
    panel('المناسبات القادمة',eventTable(upcoming.slice(0,12)))+
    panel('الأعمال حسب الموعد',workTable(ordered(open,'due_at',true).slice(0,12)))+
    (can('operations','inspect')?panel('تجهيز المناسبة',directory([
      ['readiness','الجاهزية','check'],['handover','التسليم والاستلام','clipboard-list'],['event-close','الإقفال','lock'],
      ['complaints','الشكاوى','alert-circle'],...(session().modules?.suppliers?[['work-receive','الاستلام والفحص','package']]:[])
    ])):'');
}
function eventTable(rows, target = 'event') {
  return table(['المناسبة','القاعة والفرع','الموعد','الحالة',''],rows.map(row=>[
    txt(row.event_type || 'مناسبة',row.booking_ref),txt(row.hall_name,branchName(row.unit_id)),stamp(row.event_start_at),badge(row.state),
    jump(target,row.id,'فتح','chevron-left',{},'erp-subtle')
  ]),{empty:'لا توجد مناسبات مطابقة',icon:'calendar'});
}
function eventFile(route) {
  const event = get('bookings',route.id);
  if (!event) return missing(['operations','التشغيل']);
  const schedules = list('workOrders').filter(row=>row.booking_id === event.id);
  const ready = schedules.filter(row=>row.work_kind==='READINESS_CHECK');
  const handover = schedules.filter(row=>row.work_kind==='HANDOVER_CHECK');
  const completed = schedules.filter(row=>successfulWork.includes(row.state)).length;
  return pageHead(event.event_type || 'ملف المناسبة',{desc:event.booking_ref,tag:badge(event.state),back:['operations','التشغيل'],
    actions:jump('booking',event.id,'ملف الحجز','file-text')+(can('operations')?action('work-new','إسناد عمل','','plus','erp-primary',{booking:event.id})+(['CONFIRMED','IN_PROGRESS'].includes(event.state)?action('requirements-build','قائمة المتطلبات الداخلية',event.id,'clipboard-list'):''):'')})+
    panel('توقيت المناسبة',details([
      ['القاعة',esc(event.hall_name)],['الفرع',esc(branchName(event.unit_id))],['البدء',stamp(event.event_start_at)],['النهاية',stamp(event.event_end_at)],
      ['عدد الضيوف',count(event.expected_guests)],['العميل',esc(event.customer_name || '—')],['الأعمال المحسومة',`${count(completed)} / ${count(schedules.length)}`]
    ]))+`<div class="erp-two">${panel('الجاهزية',workTable(ready),jump('readiness',event.id,'فحص الجاهزية','check'))}
    ${panel('التسليم والاستلام',workTable(handover),jump('handover',event.id,'محضر التسليم','file-text'))}</div>`+
    panel('خطة التنفيذ',workTable(schedules),jump('event-close',event.id,'إقفال المناسبة','lock'))+
    attachmentPanel('booking',event.id,can('bookings'),'HANDOVER_PROOF');
}
function tasks(route) {
  const rows = scoped('workOrders').filter(row=>row.work_kind==='INTERNAL_TASK');
  return pageHead('المهام الداخلية',{actions:can('operations')?action('work-new','إسناد مهمة','','plus','erp-primary',{kind:'INTERNAL_TASK'}):''})+
    panel('',filterBar(route,{status:filterStates(rows),period:true,placeholder:'المهمة أو الموظف أو الحجز'})+workTable(workFilter(rows,route)));
}
function workOrders(route) {
  const rows = scoped('workOrders').filter(row=>row.work_kind==='SUPPLIER_ORDER');
  return pageHead('أوامر الموردين',{actions:can('operations')?jump('work','','أمر توريد جديد','plus',{kind:'SUPPLIER_ORDER'},'erp-primary'):''})+
    panel('',filterBar(route,{status:filterStates(rows),period:true,extra:[['supplier','المورد',supplierOptions()]],placeholder:'الأمر، المورد أو الحجز'})+
      workTable(workFilter(rows,route)));
}
function workItemTable(row) {
  const lines = linesFor(row.id);
  const inspect = can('inspect');
  const rows = lines.map(line=> {
    const approved = list('approvals').find(item=>item.target_line_id===line.id && item.state==='PENDING');
    const canCheck = ['READINESS_CHECK','HANDOVER_CHECK'].includes(row.work_kind) &&
      ['ISSUED','ACCEPTED','IN_PROGRESS','PART_ACCEPTED','RETURNED'].includes(row.state) &&
      ['OPEN','IN_PROGRESS','RETURNED','PART_ACCEPTED'].includes(line.state);
    return [
      count(line.line_no),txt(line.description,line.is_required ? 'إلزامي' : ''),count(line.quantity_ordered),
      ['READINESS_CHECK','HANDOVER_CHECK','INTERNAL_TASK'].includes(row.work_kind)?esc(label(line.check_result)):count(line.accepted_quantity),
      ...(row.supplier_id?[hasMoneyRow(line.agreed_unit_cost)?esc(money(line.agreed_unit_cost,row.currency_code)):'—']:[]),badge(line.state),
      `${approved?.decision_kind==='DELIVERY_ACCEPT' && approved.requested_by_user_id!==session().user?.id && inspect ? action('line-inspect','فحص الكمية',row.id,'check','',{line:line.id,approval:approved.id}) : ''}
      ${row.work_kind==='INTERNAL_TASK' && can('operations') && !workClosed.includes(row.state) && row.state!=='DRAFT' ? action('internal-line',line.state==='ACCEPTED'?'إعادة فتح':'تم الإنجاز',row.id,'check','',{line:line.id,done:line.state==='ACCEPTED'?'0':'1'}):''}
      ${canCheck && !approved && inspect ? action('line-check','تسجيل نتيجة',row.id,'check','',{line:line.id}) : ''}
      ${canCheck && !approved && line.check_result==='FAIL' && can('operations') ? action('line-exception','طلب استثناء',row.id,'alert','',{line:line.id}) : ''}
      ${approved ? jump('approval',approved.id,'القرار','chevron-left',{},'erp-subtle') : ''}`
    ];
  });
  return table(['م','البند','الكمية','المقبول / النتيجة',...(row.supplier_id?['تكلفة الوحدة']:[]),'الحالة','الإجراء'],rows,{empty:'لا توجد بنود في الأمر'});
}
function workDetail(route) {
  const row = get('workOrders',route.id);
  if (!row && !route.id) return pageHead('إنشاء أمر عمل',{back:['work-orders','أوامر الموردين']})+
    panel('تفاصيل التكليف',empty('حدد المناسبة ونوع الأمر وبنود العمل','','clipboard-list',
      action('work-new','إدخال أمر العمل','','plus','erp-primary',{kind:route.query.get('kind') || (session().modules?.suppliers?'SUPPLIER_ORDER':'INTERNAL_TASK'),booking:route.query.get('booking_id') || ''})));
  if (!row) return missing(['work-orders','أوامر الموردين']);
  const actions = [...workActions(row)];
  const trip = row.work_kind==='SUPPLIER_ORDER' ? ['work-orders','أوامر الموردين'] : ['operations','التشغيل'];
  return pageHead(row.title,{desc:row.order_no,tag:badge(row.state),back:trip,actions:printLink('work',row.id)})+
    (actions.length ? `<div class="erp-record-actions">${actions.join('')}</div>` : '')+
    panel('تفاصيل أمر العمل',details([
      ['نوع الأمر',esc(label(row.work_kind))],['المناسبة',textLink('event',row.booking_id,bookingRef(row))],['الفرع',esc(branchName(row.unit_id))],
      ...(row.supplier_id?[['المورد',textLink('supplier',row.supplier_id,supplierName(row.supplier_id))],['رد المورد',esc(label(row.response_code))],['ملاحظة الرد',esc(row.response_note || '—')],['حد المقدم',hasMoneyRow(row.advance_limit)?esc(money(row.advance_limit,row.currency_code)):'—']]:[]),['الموظف',esc(userName(row.assignee_user_id))],
      ['موعد التسليم',stamp(row.due_at)],['المواصفات',esc(row.specification || '—')]
    ]))+
    panel('بنود التنفيذ',workItemTable(row))+
    attachmentPanel('work',row.id,can('operations','inspect'),row.work_kind==='HANDOVER_CHECK'?'HANDOVER_PROOF':'DELIVERY_PROOF');
}
function workActions(row) {
  if (workClosed.includes(row.state)) return [];
  const quick = ['INTERNAL_TASK','COMPLAINT'].includes(row.work_kind);
  const working = ['ACCEPTED','IN_PROGRESS','PART_ACCEPTED','RETURNED'].includes(row.state);
  const actions = [];
  if (can('operations')) {
    if (row.state==='DRAFT') actions.push(action('work-issue','إصدار أمر العمل',row.id,'check','erp-primary'));
    if (['DRAFT','ISSUED'].includes(row.state) && !row.order_no?.startsWith('REQ-')) actions.push(action('work-edit','تعديل الأمر',row.id,'pencil'));
    if (working || (!row.supplier_id && row.state==='ISSUED')) actions.push(action('work-progress','تحديث التنفيذ',row.id,'pencil'));
    if (row.work_kind==='SUPPLIER_ORDER' && working) actions.push(action('work-submit','تقديم عمل للفحص',row.id,'package'));
    if (row.state==='DELIVERED' || (quick && (working || row.state==='ISSUED'))) actions.push(action('work-complete','إقفال أمر العمل',row.id,'check','erp-primary'));
    if (working || ['DRAFT','ISSUED','SUBMITTED'].includes(row.state)) actions.push(action('work-reassign','إعادة الإسناد',row.id,'users'));
    if ((working || ['DRAFT','ISSUED','SUBMITTED'].includes(row.state)) && !row.order_no?.startsWith('REQ-')) actions.push(action('work-cancel','إلغاء الأمر',row.id,'x','erp-danger'));
  }
  if (can('inspect') && inspectionStates.includes(row.state)) actions.push(jump('work-receive',row.id,'فحص التسليم','check',{},'erp-primary'));
  if (can('finance') && row.supplier_id && Number(row.advance_limit)>0 && ['ISSUED','ACCEPTED','IN_PROGRESS'].includes(row.state)) {
    actions.push(action('finance-advance','طلب مقدم للمورد',row.id,'wallet'));
  }
  return actions;
}
function workReceive(route) {
  const row = get('workOrders',route.id);
  if (route.id && !row) return missing(['work-receive','الاستلام والفحص']);
  if (row) {
    const deliveries = list('approvals').filter(item=>item.decision_kind==='DELIVERY_ACCEPT' && linesFor(row.id).some(line=>line.id===item.target_line_id));
    return pageHead('استلام وفحص العمل',{desc:workRef(row),tag:badge(row.state),back:['work-receive','الاستلام والفحص'],actions:jump('work',row.id,'أمر العمل','clipboard-list')})+
      panel('الكميات ونتائج الفحص',workItemTable(row))+
      panel('محاضر الاستلام',approvalTable(deliveries))+
      attachmentPanel('work',row.id,can('operations','inspect'),'DELIVERY_PROOF');
  }
  const rows = scoped('workOrders').filter(item=>item.work_kind==='SUPPLIER_ORDER' && ['SUBMITTED','PART_ACCEPTED','DELIVERED','RETURNED','CLOSED'].includes(item.state));
  return pageHead('الاستلام والفحص',{desc:`${count(rows.filter(item=>inspectionStates.includes(item.state)).length)} أعمال تنتظر الفحص`})+
    panel('',filterBar(route,{status:filterStates(rows),period:true,extra:[['supplier','المورد',supplierOptions()]]})+workTable(workFilter(rows,route),{route:'work-receive'}));
}
function eventCheck(route,kind) {
  const event = get('bookings',route.id);
  if (route.id && !event) return missing(['operations','التشغيل']);
  const heading = kind==='READINESS_CHECK'?'فحص الجاهزية':'التسليم والاستلام';
  const rows = scoped('workOrders').filter(row=>row.work_kind===kind && (!event || row.booking_id===event.id));
  const matching = workFilter(rows,route);
  const tools = can('operations')?action('work-new',kind==='READINESS_CHECK'?'إضافة قائمة فحص':'إضافة محضر',event?.id||'','plus','erp-primary',{kind,booking:event?.id||''}):'';
  return pageHead(heading,{back:event?['event','ملف المناسبة',event.id]:null,desc:event?.booking_ref || '',actions:tools})+
    (!event && activeBookings().length ? panel('المناسبات النشطة',eventTable(activeBookings(),route.name)) : '')+
    panel(event ? 'المحاضر المسجلة' : 'قوائم الفحص',filterBar(route,{status:filterStates(rows),period:true})+workTable(matching))+
    (event?attachmentPanel('booking',event.id,can('bookings'),'HANDOVER_PROOF'):'');
}
function closeEvent(route) {
  const row = get('bookings',route.id);
  if (route.id && !row) return missing(['event-close','الإقفال']);
  if (!row) {
    const rows = scoped('bookings').filter(item=>['IN_PROGRESS','CLOSED'].includes(item.state));
    const filtered = queryRows(ordered(rows,'event_start_at'),route,{date:'event_start_at',search:item=>[item.booking_ref,item.event_type,item.hall_name,item.customer_name]});
    return pageHead('إقفال المناسبات')+panel('',filterBar(route,{status:filterStates(rows),period:true})+eventTable(filtered,'event-close'));
  }
  const linked = list('workOrders').filter(item=>item.booking_id===row.id);
  const unfinished = linked.filter(item=>!workClosed.includes(item.state) && item.state!=='DELIVERED' && item.work_kind!=='COMPLAINT');
  return pageHead('إقفال المناسبة',{desc:row.booking_ref,tag:badge(row.state),back:['event','ملف المناسبة',row.id],
    actions:row.state==='IN_PROGRESS'&&can('operations')?action('event-end','إقفال المناسبة',row.id,'lock','erp-primary'):printLink('booking',row.id)})+
    panel('أعمال لم تكتمل',workTable(unfinished,{empty:'لا توجد أعمال مفتوحة'}))+
    panel('مراجعة الحجز قبل الإقفال',details([
      ['الموعد',stamp(row.event_start_at)],['محاضر الفحص',count(linked.filter(item=>['READINESS_CHECK','HANDOVER_CHECK'].includes(item.work_kind)).length)],
      ['حركات التأمين',hasMoneyRow(row.deposit_balance)?esc(money(row.deposit_balance,row.deposit_currency)):'—'],
      ['تاريخ الإقفال',stamp(row.closed_at)]
    ]))+
    attachmentPanel('booking',row.id,can('bookings'),'HANDOVER_PROOF');
}
function complaints(route) {
  const rows = scoped('workOrders').filter(row=>row.work_kind==='COMPLAINT');
  return pageHead('الشكاوى والمتابعة',{actions:can('operations')?action('complaint-new','تسجيل شكوى','','plus','erp-primary'):''})+
    panel('',filterBar(route,{status:filterStates(rows),period:true})+workTable(workFilter(rows,route)));
}
function approvalTarget(row) {
  if (row.target_operation_id) return textLink('ledger',row.target_operation_id,operationName(get('operations',row.target_operation_id) || {id:row.target_operation_id}));
  if (row.target_line_id) {
    const work = workByLine(row.target_line_id);
    return textLink('work-receive',work?.id || '',work ? workRef(work) : 'بند عمل');
  }
  if (row.target_supplier_id) return textLink('supplier',row.target_supplier_id,supplierName(row.target_supplier_id));
  if (row.target_document_id) return textLink('document',row.target_document_id,get('documents',row.target_document_id)?.document_no || 'وثيقة');
  if (row.target_booking_id) return textLink('booking',row.target_booking_id,bookingName(row.target_booking_id));
  if (row.target_unit_id) return textLink('branch-edit',row.target_unit_id,branchName(row.target_unit_id));
  if (row.target_grant_id) return textLink('grants','','إسناد');
  return esc(branchName(row.unit_id));
}
function approvalTable(rows) {
  return table(['نوع القرار','المعاملة','المبلغ / الكمية','طلب في','الحالة',''],rows.map(row=>[
    esc(label(row.decision_kind)),approvalTarget(row),hasMoneyRow(row.authorized_amount)?esc(money(row.authorized_amount,row.currency_code)):
      hasMoneyRow(row.submitted_quantity)?count(row.submitted_quantity):'—',
    stamp(row.created_at),badge(row.state),jump('approval',row.id,'معاينة','chevron-left',{},'erp-subtle')
  ]),{empty:'لا توجد طلبات اعتماد مطابقة',icon:'circle-check'});
}
function approvals(route) {
  const rows = scoped('approvals');
  const result = queryRows(latest(rows),route,{date:'created_at',extra:[['kind','decision_kind']],search:row=>[
    label(row.decision_kind),branchName(row.unit_id),row.reason,userName(row.requested_by_user_id),bookingName(row.target_booking_id),supplierName(row.target_supplier_id)
  ]});
  return pageHead('الموافقات والاعتمادات',{desc:`${count(rows.filter(row=>row.state==='PENDING').length)} قرارًا معلقًا`})+
    panel('',filterBar(route,{status:filterStates(rows),period:true,extra:[['kind','نوع القرار',pairOptions([...new Set(rows.map(row=>row.decision_kind))])]]})+approvalTable(result));
}
const inspectApproval = row => ['DELIVERY_ACCEPT','CHECK_EXCEPTION'].includes(row.decision_kind);
function approvalDetail(route) {
  const row = get('approvals',route.id);
  if (!row) return missing(['approvals','الموافقات']);
  const canDecide = row.state==='PENDING' && (inspectApproval(row)?can('inspect'):can('approve')) && row.requested_by_user_id!==session().user?.id;
  const supported = ['DELIVERY_ACCEPT','CHECK_EXCEPTION','FINANCIAL_APPROVAL','CASH_CLOSE','BENEFICIARY_CHANGE'].includes(row.decision_kind);
  const summary = row.request_summary || {};
  const bits = [
    ['سبب الطلب',esc(summary.reason || '—')],['ملاحظة الطلب',esc(summary.note || '—')],
    ...(summary.beneficiary_mask ? [['بيانات المستفيد المقنّعة',esc(summary.beneficiary_mask)]] : []),
    ...(hasMoneyRow(summary.counted_amount) || hasMoneyRow(summary.counted) ? [['المبلغ المعدود',esc(money(summary.counted_amount || summary.counted,row.currency_code))]] : []),
    ...(summary.from ? [['الفترة',`${stamp(summary.from)} — ${stamp(summary.to)}`]] : [])
  ];
  return pageHead(label(row.decision_kind),{tag:badge(row.state),back:['approvals','الموافقات'],actions:printLink('approval',row.id)+
    (supported && canDecide ? action('approval-decide','تسجيل القرار',row.id,'check','erp-primary') : '')})+
    panel('موضوع الاعتماد',details([
      ['المعاملة',approvalTarget(row)],['الوحدة',esc(branchName(row.unit_id))],['نسخة المعاملة',count(row.target_version)],['المرحلة',count(row.step_no)],
      ['طلبه',esc(userName(row.requested_by_user_id))],['المراجع',esc(row.reviewer_name || userName(row.decided_by_user_id || row.assigned_reviewer_id))],
      ['وقت الطلب',stamp(row.created_at)],['وقت القرار',stamp(row.decided_at)],
      ['المبلغ',hasMoneyRow(row.authorized_amount)?esc(money(row.authorized_amount,row.currency_code)):'—'],
      ['الكمية المقدمة',hasMoneyRow(row.submitted_quantity)?count(row.submitted_quantity):'—'],
      ['الكمية المقبولة',hasMoneyRow(row.accepted_quantity)?count(row.accepted_quantity):'—'],
      ['سبب القرار',esc(row.reason || '—')]
    ]))+
    panel('ملخص الطلب',details(bits))+
    (row.target_operation_id?attachmentPanel('operation',row.target_operation_id,false):'')+
    (row.target_line_id?attachmentPanel('work_line',row.target_line_id,false):'')+
    attachmentPanel('approval',row.id,can('approve'),'SETTLEMENT_PROOF');
}

function suppliers(route) {
  const rows = scoped('suppliers','managing_unit_id');
  const result = queryRows(ordered(rows,'supplier_name',true),route,{search:row=>[row.supplier_name,row.supplier_code,branchName(row.managing_unit_id),asArray(row.service_tags).map(label).join(' ')]});
  return pageHead('دليل الموردين',{actions:can('suppliers')?action('supplier-save','إضافة مورد','','plus','erp-primary'):''})+
    panel('',filterBar(route,{status:filterStates(rows),placeholder:'اسم المورد أو النشاط'})+table(['المورد','الوحدة','الخدمات','الهاتف','الحالة',''],result.map(row=>[
      txt(row.supplier_name,row.supplier_code),esc(branchName(row.managing_unit_id)),esc(asArray(row.service_tags).map(label).join('، ')||'—'),
      ident(row.business_contact?.phone),badge(row.state),jump('supplier',row.id,'فتح','chevron-left',{},'erp-subtle')
    ]),{empty:'لا توجد ملفات مطابقة',icon:'package'}));
}
function supplierDetail(route) {
  const row = get('suppliers',route.id);
  if (!row) return missing(['suppliers','دليل الموردين']);
  const work = list('workOrders').filter(item=>item.supplier_id===row.id);
  const contact = row.business_contact || {};
  const ops = list('operations').filter(item=>item.supplier_id===row.id && item.state==='POSTED');
  const requests = list('approvals').filter(item=>item.target_supplier_id===row.id && item.decision_kind==='BENEFICIARY_CHANGE');
  return pageHead(row.supplier_name,{desc:row.supplier_code,tag:badge(row.state),back:['suppliers','دليل الموردين'],
    actions:can('suppliers')?action('supplier-save','تعديل المورد',row.id,'pencil','erp-primary'):''})+
    `<div class="erp-two">${panel('معلومات المورد',details([
      ['الفرع',esc(branchName(row.managing_unit_id))],['الخدمات',esc(asArray(row.service_tags).map(label).join('، '))],
      ['هاتف التواصل',ident(contact.phone)],['البريد الإلكتروني',ident(contact.email)],['شروط التوريد',esc(row.terms_summary || '—')]
    ]))}
    ${panel('بيانات الصرف',details([
      ['المستفيد',esc(row.beneficiary_mask || '—')],['نسخة البيانات',count(row.beneficiary_version)],['التحقق',stamp(row.beneficiary_verified_at)]
    ]),can('suppliers')?action('beneficiary-change','طلب تغيير المستفيد',row.id,'wallet'): '')}</div>`+
    panel('تكليفات المورد',workTable(work))+
    (can('finance','approve','reports','pay')?panel('المستحقات والصرف',financeTable(ops)):'')+
    (requests.length?panel('قرارات المستفيد',approvalTable(requests)):'');
}
function beneficiaries(route) {
  const rows = scoped('approvals').filter(row=>row.decision_kind==='BENEFICIARY_CHANGE');
  const filtered = queryRows(latest(rows),route,{date:'created_at',search:r=>[supplierName(r.target_supplier_id),r.request_summary?.beneficiary_mask,r.reason]});
  return pageHead('مراجعة المستفيدين')+
    panel('',filterBar(route,{period:true,status:filterStates(rows),placeholder:'المورد أو بيانات المستفيد المقنّعة'})+approvalTable(filtered))+
    panel('الموردون الذين ينتظرون توثيقًا',table(['المورد','الوحدة','الحالة',''],scoped('suppliers','managing_unit_id').filter(row=>!row.beneficiary_verified_at && row.state==='ACTIVE').map(row=>[
      textLink('supplier',row.id,row.supplier_name),esc(branchName(row.managing_unit_id)),badge('PENDING','التوثيق مطلوب'),
      can('suppliers')?action('beneficiary-change','طلب توثيق',row.id,'wallet'):'—'
    ]),{empty:'لا توجد ملفات تحتاج إلى توثيق'}));
}
function saveSupplier(button) {
  const row = get('suppliers',button.dataset.id);
  const tags = asArray(row?.service_tags);
  const choices = [...new Set(['FOOD','EQUIPMENT','EVENT_CONTRACTOR','PHOTOGRAPHY','FLOWERS','SOUND','CLEANING','SECURITY','OTHER',...tags])];
  transaction('supplier.save',row,row?'حفظ المورد':'إضافة مورد',
    field('supplier_name','اسم المورد',row?.supplier_name,'text',{required:true,maxlength:180})+
    codeField('supplier_code','رمز المورد',row?.supplier_code)+
    select('managing_unit_id','الوحدة المديرة',branchOptions({root:true}),row?.managing_unit_id || state.branch || org().id,{required:true})+
    select('state','الحالة',pairOptions(['DRAFT','ACTIVE','SUSPENDED','ARCHIVED']),row?.state||'ACTIVE',{required:true})+
    field('phone','الهاتف',row?.business_contact?.phone,'tel',{dir:'ltr',maxlength:40})+
    field('email','البريد الإلكتروني',row?.business_contact?.email,'email',{dir:'ltr',maxlength:254})+
    fieldSet('الخدمات',`<div class="erp-check-grid">${choices.map(value=>check('service_tags',label(value),tags.includes(value),value)).join('')}</div>`)+
    area('terms_summary','شروط التوريد',row?.terms_summary,{maxlength:1000}),
    (values,form,fields)=>({...values,service_tags:fields.getAll('service_tags')}),goTo('supplier'));
}
function changeBeneficiary(button) {
  const row = get('suppliers',button.dataset.id);
  if (!row) return;
  transaction('supplier.beneficiary',row,'إرسال للمراجعة',
    field('beneficiary_mask','البيانات المقنّعة للعرض',row.beneficiary_mask,'text',{required:true,maxlength:80,placeholder:'اسم البنك ورقم ينتهي بـ ١٢٣٤'})+
    field('beneficiary_ref','المرجع المحمي','','text',{required:true,maxlength:120,dir:'ltr',autocomplete:'off'})+
    reasonField('',false),v=>v,goTo('approval'));
}

function refreshWorkMode(form) {
  if(!form?.querySelector('[data-work-mode]'))return;
  const kind=form.elements.work_kind?.value || form.querySelector('[data-work-mode]').dataset.workMode;
  const supplier=!!session().modules?.suppliers && kind==='SUPPLIER_ORDER';
  for(const field of form.querySelectorAll('[data-supplier-only]')) {
    field.hidden=!supplier;
    for(const el of field.querySelectorAll('input,select,textarea')) el.disabled=!supplier;
  }
}
document.addEventListener('change',e=>{if(e.target?.name==='work_kind')refreshWorkMode(e.target.form);});
function workEditor(button, edit = false) {
  const row = edit ? get('workOrders',button.dataset.id) : null;
  const kind = row?.work_kind || (button.dataset.kind==='SUPPLIER_ORDER'&&!session().modules?.suppliers?'INTERNAL_TASK':button.dataset.kind) || 'INTERNAL_TASK';
  const booking = row?.booking_id || button.dataset.booking || '';
  const orderBookings = bookingOptions().filter(([id])=>['UNDER_REVIEW','AWAITING_ALTERNATIVE','ON_HOLD','CONFIRMED','IN_PROGRESS'].includes(get('bookings',id)?.state));
  const fields = (edit?'':select('booking_id','الحجز',[option('اختر حجزًا'),...orderBookings],booking,{required:true})+
    select('work_kind','نوع الأمر',pairOptions(workKinds.filter(value=>value!=='COMPLAINT'&&(session().modules?.suppliers||value!=='SUPPLIER_ORDER'))),kind,{required:true}))+
    field('title','عنوان أمر العمل',row?.title,'text',{required:true,maxlength:180,wide:true})+
    `<div data-work-mode="${esc(kind)}" hidden></div>`+
    (session().modules?.suppliers?`<div data-supplier-only>${select('supplier_id','المورد',[option('اختر المورد'),...supplierOptions()],row?.supplier_id,{required:true})}</div>`:'')+
    select('assignee_user_id','الموظف',[option('دون موظف محدد'),...list('users').filter(row=>row.state==='ACTIVE').map(item=>[item.id,item.display_name])],row?.assignee_user_id)+
    field('due_at','موعد التسليم',row?.due_at ? localInput(row.due_at) : '','datetime-local',{required:true})+
    (session().modules?.suppliers?`<div data-supplier-only>${field('response_due_at','مهلة رد المورد',row?.response_due_at ? localInput(row.response_due_at) : '','datetime-local')}${amountField('advance_limit','حد مقدم المورد',row?.advance_limit,false)}${field('advance_condition','شرط صرف المقدم',row?.advance_condition,'text',{maxlength:500,hint:'يُطلب عند تحديد حد للمقدم'})}</div>`:'')+
    area('specification','المواصفات',row?.specification,{maxlength:4000})+
    lineEditor('work',linesFor(row?.id))+
    (!edit ? check('draft','حفظ كمسودة قبل الإصدار',false) : '');
  transaction(edit?'work.edit':'work.create',row,edit?'حفظ أمر العمل':'تسجيل أمر العمل',fields,(values,form)=>({
    ...values,draft:values.draft==='1',lines:collectLines(form,'work').map(line=>({
      is_required:true,line_kind:['READINESS_CHECK','HANDOVER_CHECK'].includes(values.work_kind || kind)?'CHECK_ITEM':(values.work_kind || kind)==='INTERNAL_TASK'?'TASK':'SERVICE',
      ...line
    }))
  }),result=>go('work',result.id || row?.id));
  refreshWorkMode(document.querySelector('#dialog form'));
}
function workSubmit(button) {
  const row = get('workOrders',button.dataset.id);
  if (!row) return;
  const lines = linesFor(row.id).filter(line=>['OPEN','IN_PROGRESS','PART_ACCEPTED','RETURNED'].includes(line.state));
  const evidence = list('attachments').filter(item=>item.state==='CLEAN' && item.file_purpose==='DELIVERY_PROOF' && (item.target_work_order_id===row.id || lines.some(line=>line.id===item.target_work_line_id)));
  if (!lines.length) { notify('لا توجد بنود مفتوحة للتسليم.','warning'); return; }
  transaction('work.submit',row,'تقديم للتسليم',
    area('note','ملاحظات التسليم','',{maxlength:700})+
    lines.map(line=>fieldSet(line.description,formGrid(
      field(`q_${line.id}`,'الكمية المسلّمة', '', 'number',{min:0,max:Number(line.quantity_ordered)-Number(line.accepted_quantity||0),step:'0.001'})+
      select(`proof_${line.id}`,'إثبات التسليم',[option('استخدام أحدث إثبات مرفق'),...evidence.filter(item=>item.target_work_order_id===row.id || item.target_work_line_id===line.id).map(item=>[item.id,item.original_name])])
    ))).join(''),
    values=>{
      const selected = lines.filter(line=>Number(values[`q_${line.id}`])>0).map(line=>({
        line_id:line.id,quantity:values[`q_${line.id}`],
        attachment_ids:values[`proof_${line.id}`] ? [values[`proof_${line.id}`]] : []
      }));
      if (!selected.length) throw new Error('أدخل كمية مسلّمة لبند واحد على الأقل.');
      return {note:values.note,lines:selected};
    });
}
function inspectLine(button) {
  const order = get('workOrders',button.dataset.id), line=get('workLines',button.dataset.line), approval=get('approvals',button.dataset.approval);
  if (!order || !line || !approval) return;
  transaction('work.inspect',order,'تسجيل قرار الفحص',
    select('decision','القرار',[['approve','قبول'],['partial','قبول جزئي'],['reject','رفض'],['return','إعادة للتنفيذ']],'approve',{required:true})+
    field('quantity','الكمية المقبولة',approval.submitted_quantity,'number',{required:true,min:0,max:approval.submitted_quantity,step:'0.001'})+
    area('note','ملاحظة القرار','',{maxlength:700}),
    values=>({...values,quantity:['reject','return'].includes(values.decision)?0:values.quantity,line_id:line.id,approval_id:approval.id}));
}
function decideApproval(button) {
  const row = get('approvals',button.dataset.id);
  if (!row) return;
  const delivery = row.decision_kind==='DELIVERY_ACCEPT';
  const decisions = [['approve','اعتماد'],...(delivery?[['partial','قبول جزئي']]:[]),['reject','رفض'],...(row.decision_kind!=='BENEFICIARY_CHANGE'?[['return','إعادة للمراجعة']]:[])];
  transaction('approval.decide',row,'تسجيل القرار',
    select('decision','القرار',decisions,'approve',{required:true})+
    (delivery?field('quantity','الكمية المقبولة',row.submitted_quantity,'number',{required:true,min:0,max:row.submitted_quantity,step:'0.001'}):'')+
    reasonField('',false),
    values=>({...values,note:values.reason,quantity:delivery && ['reject','return'].includes(values.decision)?0:values.quantity}));
}

const openMoney = ['PENDING_VERIFICATION','REQUIRES_REVIEW','AWAITING_APPROVAL','APPROVED','EXECUTION_PENDING'];
const matchingStates = ['PENDING_VERIFICATION','REQUIRES_REVIEW'];
const disbursementKinds = ['CUSTOMER_REFUND','DEPOSIT_REFUND','DEPOSIT_DEDUCT','SUPPLIER_PAYOUT','SUPPLIER_ADVANCE','DIRECT_EXPENSE','INTERNAL_TRANSFER','ADVANCE_OFFSET','APPLY_UNAPPLIED','CREDIT_ADJUST','REVERSAL'];
const moneyChannels = ['CASH','BANK'];
const isMaker = row => row.created_actor === `user:${session().user?.id}`;
const financeRoutes = () => [['accounts','الحسابات والصناديق','banknote'],['cash-close','إقفال الصندوق','lock'],['balances','الفواتير والأرصدة','file-text'],
  ['expenses','الحركات والمصروفات','wallet'],['receipts','تسجيل القبض','plus'],['reconciliation','مطابقة المقبوضات','check'],
  ['unapplied','المبالغ غير المطبقة','clipboard-list'],['deposits','التأمين','shield'],['refunds','الاستردادات','sync'],
  ...(session().modules?.suppliers||list('operations').some(x=>x.supplier_id)?[['supplier-accruals','مستحقات المورد','package']]:[]),['payouts','طلبات الصرف','banknote'],['payout-execution','تنفيذ الصرف','check'],['ledger','دفتر القيود','list']];
const payDirection = row => row.direction==='DEBIT' ? 1 : -1;
const valueOf = (rows,kind) => rows.filter(row=>row.op_kind===kind).reduce((total,row)=>total+operationAmount(row),0);
const finAction = (command,title,row,glyph = 'check') => action('finance-source',title,row.id,glyph,'',{command});
const finAccountName = id => get('accounts',id)?.account_name || '—';
const prune = values => Object.fromEntries(Object.entries(values).filter(([,value])=>value!=='' && value!=null));
const invoiceChoices = (booking = '',curr = '') => list('documents').filter(row=>row.doc_kind==='INVOICE' && row.state==='ISSUED' &&
  (!booking || row.booking_id===booking) && (!curr || row.currency_code===curr)).map(row=>[row.id,`${row.document_no} · ${row.booking_ref || bookingName(row.booking_id)}`]);
const cashAccountChoices = ({unit,channel,currency,active=true} = {}) => list('accounts').filter(row=>moneyChannels.includes(row.account_kind) &&
  (!unit || row.unit_id===unit) && (!channel || row.account_kind===channel) && (!currency || row.currency_code===currency) &&
  (!active || row.state==='ACTIVE')).map(row=>[row.id,`${row.account_name} · ${branchName(row.unit_id)}`]);
const currencyOptions = rows => [...new Set([org().default_currency,...currencies(rows)].filter(Boolean))].map(code=>[code,code]);
const safeBookingLink = id => id ? textLink('booking',id,bookingName(id)) : '—';
function financeControls(row) {
  const buttons = [];
  const requested = list('approvals').find(item=>item.target_operation_id===row.id && item.state==='PENDING');
  if (matchingStates.includes(row.state) && can('approve') && !isMaker(row)) buttons.push(action('finance-match','مطابقة',row.id,'check'));
  if (row.state==='AWAITING_APPROVAL' && requested) buttons.push(jump('approval',requested.id,'طلب الاعتماد','circle-check'));
  if (['APPROVED','EXECUTION_PENDING'].includes(row.state) && can('pay') && !isMaker(row)) {
    const approver = list('approvals').find(item=>item.target_operation_id===row.id && item.state==='APPROVED');
    if (approver?.decided_by_user_id!==session().user?.id) buttons.push(action('finance-execute','تنفيذ',row.id,'check','erp-primary'));
  }
  return buttons.join('');
}
function financeTable(rows,{controls=false,kindTitle='الحركة',extra = null,emptyText='لا توجد حركات مطابقة'}={}) {
  return table(['المرجع',kindTitle,'الحجز / المورد','المبلغ','الحالة','التاريخ','الإجراءات'],rows.map(row=>[
    textLink('ledger',row.id,operationName(row)),txt(label(row.op_kind),label(row.channel)),
    row.supplier_id ? textLink('supplier',row.supplier_id,supplierName(row.supplier_id)) : safeBookingLink(row.booking_id),showAmount(row),
    badge(row.state),stamp(row.posted_at || row.created_at),
    `${controls?financeControls(row):''}${extra ? extra(row) : ''}${jump('ledger',row.id,'التفاصيل','chevron-left',{},'erp-subtle')}`
  ]),{empty:emptyText,icon:'wallet',label:'الحركات المالية'});
}
function finFilters(route,rows,options={}) {
  const kinds = [...new Set(rows.map(row=>row.op_kind).filter(Boolean))];
  const channels = [...new Set(rows.map(row=>row.channel).filter(Boolean))];
  const extra = [...(options.kind===false?[]:[['kind','الحركة',pairOptions(kinds)]]),
    ...(options.channel===false?[]:[['channel','القناة',pairOptions(channels)]]),['currency','العملة',currencyOptions(rows)],
    ...(options.supplier?[['supplier','المورد',supplierOptions()]]:[])];
  return filterBar(route,{status:filterStates(rows),period:true,placeholder:'المرجع أو الحجز أو المورد',extra});
}
function filteredOperations(route,rows) {
  return queryRows(latest(rows).map(row=>({...row,listed_at:row.posted_at || row.created_at})),route,{date:'listed_at',
    extra:[['kind','op_kind'],['channel','channel'],['currency',currencyCode],['supplier','supplier_id']],
    search:r=>[operationName(r),r.external_reference,bookingName(r.booking_id),supplierName(r.supplier_id),label(r.op_kind)]});
}
function financeOverview() {
  const ops = getOperationList();
  const defaultCode = primaryCurrency(ops);
  const posted = ops.filter(row=>row.state==='POSTED' && currencyCode(row)===defaultCode);
  const postedCash = valueOf(posted,'CUSTOMER_PAY')-valueOf(posted,'CUSTOMER_REFUND');
  const receivables = scoped('bookings').filter(row=>currencyCode(row)===defaultCode).reduce((total,row)=>total+Math.max(0,Number(row.invoice_amount || 0)-Number(row.paid_amount || 0)),0);
  const waits = ops.filter(row=>openMoney.includes(row.state));
  return pageHead('الإدارة المالية',{actions:(can('finance')?jump('receipts','','تسجيل قبض','plus',{},'erp-primary'):'')+jump('ledger','','دفتر القيود','list')})+
    cards([
      ['صافي قبض العملاء',esc(money(postedCash,defaultCode)),'wallet','green',link('receipts')],
      ['أرصدة الحجوزات',esc(money(receivables,defaultCode)),'file-text','blue',link('balances')],
      ['بانتظار المطابقة',count(waits.filter(row=>matchingStates.includes(row.state)).length),'circle-check','gold',link('reconciliation')],
      ['بانتظار الاعتماد',count(waits.filter(row=>row.state==='AWAITING_APPROVAL').length),'shield','violet',link('payouts')]
    ])+
    panel('الحركات المعلقة',financeTable(waits.slice(0,8),{controls:true}))+
    panel('إجراءات المالية',directory(financeRoutes().filter(([name])=>['finance','approve','pay','audit'].some(permission=>can(permission) && adminScreens[name][1].includes(permission)))));
}
function accounts(route) {
  const rows = scoped('accounts');
  const filtered = queryRows(ordered(rows,'account_name',true),route,{extra:[['kind','account_kind'],['currency','currency_code']],search:r=>[r.account_name,r.account_code,r.display_reference,branchName(r.unit_id)]});
  return pageHead('الحسابات والصناديق',{actions:can('finance')?action('finance-account','إضافة حساب','','plus','erp-primary'):''})+
    panel('',filterBar(route,{status:filterStates(rows),extra:[['kind','النوع',pairOptions([...new Set(rows.map(row=>row.account_kind))])],['currency','العملة',currencyOptions(rows)]]})+
      table(['الحساب','الوحدة','النوع','العملة','صافي القيد','الحالة','الإجراء'],filtered.map(row=>{
        const entries = list('ledger').filter(item=>item.account_id===row.id);
        const balance = entries.reduce((total,item)=>total+payDirection(item)*Number(item.amount),0);
        const editable = can('finance') && moneyChannels.includes(row.account_kind);
        return [txt(row.account_name,row.account_code),esc(branchName(row.unit_id)),esc(label(row.account_kind)),ident(row.currency_code),esc(money(balance,row.currency_code)),
          badge(row.state),jump('ledger','','كشف القيد','list',{account:row.id},'erp-subtle')+
          (editable ? action('finance-account','تعديل',row.id,'pencil') : '')+
          (editable && row.state==='ACTIVE' ? action('finance-transfer','تحويل',row.id,'arrow-left') : '')];
      }),{empty:'لا توجد حسابات مطابقة',icon:'wallet'}));
}
function cashClose(route) {
  const accounts = scoped('accounts').filter(row=>row.account_kind==='CASH' && row.state!=='ARCHIVED');
  const requests = scoped('approvals').filter(row=>row.decision_kind==='CASH_CLOSE');
  const docs = scoped('documents').filter(row=>row.doc_kind==='CASH_STATEMENT');
  return pageHead('إقفال الصندوق',{actions:can('finance')?action('cash-request','طلب إقفال صندوق','','lock','erp-primary'):''})+
    panel('الصناديق المتاحة',table(['الصندوق','الوحدة','العملة','الحالة',''],accounts.map(row=>[
      txt(row.account_name,row.account_code),esc(branchName(row.unit_id)),ident(row.currency_code),badge(row.state),
      can('finance')?action('cash-request','طلب إقفال',row.id,'lock'):'—'
    ]),{empty:'لا توجد صناديق متاحة'}))+
    panel('طلبات الإقفال',filterBar(route,{status:filterStates(requests),period:true,placeholder:'الصندوق أو مرجع الطلب'})+
      approvalTable(queryRows(latest(requests),route,{date:'created_at',search:r=>[r.request_summary?.account_name,r.reason,branchName(r.unit_id)]})))+
    panel('كشوف الصندوق الصادرة',table(['رقم الكشف','الصندوق','الفترة','المبلغ',''],docs.map(row=>[
      textLink('document',row.id,row.document_no),esc(finAccountName(row.statement_account_id)),txt(displayDate(row.statement_from,true),displayDate(row.statement_to,true)),
      esc(money(row.total_amount,row.currency_code)),printLink('document',row.id)
    ]),{empty:'لا توجد كشوف صندوق صادرة'}));
}
function invoiceBalance(row) {
  const all = list('operations').filter(op=>op.invoice_id===row.id && op.state==='POSTED' && currencyCode(op)===row.currency_code);
  const paid = all.filter(op=>['CUSTOMER_PAY','APPLY_UNAPPLIED'].includes(op.op_kind)&&op.effect_bucket==='RECEIVABLE').reduce((n,op)=>n+operationAmount(op),0);
  const refunds = all.filter(op=>op.op_kind==='CUSTOMER_REFUND'&&op.effect_bucket==='RECEIVABLE').reduce((n,op)=>n+operationAmount(op),0);
  const credit = valueOf(all,'CREDIT_ADJUST');
  const adjustments = all.filter(op=>op.op_kind==='REVERSAL').reduce((n,op)=>{
    const source = get('operations',op.source_op_id);
    if (source?.effect_bucket==='RECEIVABLE' || source?.op_kind==='CREDIT_ADJUST') {
      return n+operationAmount(op)*(['CUSTOMER_REFUND'].includes(source.op_kind)?-1:1);
    }
    return n;
  },0);
  return {paid:paid-refunds-adjustments,remaining:Number(row.total_amount)-paid+refunds-credit+adjustments};
}
function balances(route) {
  const rows = scoped('documents').filter(row=>row.doc_kind==='INVOICE' && row.state==='ISSUED').map(row=>({...row,...invoiceBalance(row)}));
  const shown = queryRows(ordered(rows,'issued_at'),route,{date:'issued_at',extra:[['balance',row=>row.remaining>0 ? 'open' : 'paid'],['currency','currency_code']],
    search:r=>[r.document_no,r.booking_ref,bookingName(r.booking_id),branchName(r.unit_id)]});
  return pageHead('الفواتير والأرصدة',{actions:can('documents')?jump('invoice','','إصدار فاتورة','plus',{},'erp-primary'):''})+
    panel('',filterBar(route,{period:true,extra:[['balance','الرصيد',[['open','مستحق'],['paid','مسدد']]],['currency','العملة',currencyOptions(rows)]]})+
      table(['الفاتورة','الحجز','الإجمالي','المقبوض المطبق','الرصيد','الاستحقاق','الإجراء'],shown.map(row=>[
        textLink('document',row.id,row.document_no),safeBookingLink(row.booking_id),esc(money(row.total_amount,row.currency_code)),esc(money(row.paid,row.currency_code)),
        esc(money(row.remaining,row.currency_code)),stamp(row.due_at),printLink('document',row.id)+
          (can('finance') && row.remaining>0?action('receipt-new','قبض',row.booking_id,'plus','',{invoice:row.id}):'')+
          (can('finance') && row.remaining>0?action('finance-credit','تسوية دائنة',row.id,'file-text'):'')
      ]),{empty:'لا توجد فواتير صادرة مطابقة',icon:'file-text'}));
}
function expenses(route) {
  const listRows = getOperationList();
  const core = listRows.filter(row=>['DIRECT_EXPENSE','COLLECTION_FEE','INTERNAL_TRANSFER','REVERSAL','CREDIT_ADJUST','REVENUE_RECOGNIZE'].includes(row.op_kind));
  return pageHead('الحركات والمصروفات',{actions:can('finance')?action('expense-new','طلب مصروف','','plus','erp-primary'):''})+
    panel('',finFilters(route,core)+financeTable(filteredOperations(route,core),{controls:true}));
}
function receipts(route) {
  const booked = route.query.get('booking_id');
  const rows = getOperationList().filter(row=>['CUSTOMER_PAY','DEPOSIT_IN'].includes(row.op_kind) && (!booked || row.booking_id===booked));
  return pageHead('تسجيل القبض',{desc:booked?bookingName(booked):'',actions:can('finance')?action('receipt-new','تسجيل قبض',booked || '','plus','erp-primary'):''})+
    panel('الدفعات المسجلة',finFilters(route,rows,{kind:false})+financeTable(filteredOperations(route,rows),{controls:true,extra:row=>
      matchingStates.includes(row.state) && can('finance') ? action('attach','إرفاق إثبات',row.id,'plus','',{target:'operation',purpose:'PAYMENT_PROOF'}) : ''}));
}
function reconciliation(route) {
  const rows = getOperationList().filter(row=>['CUSTOMER_PAY','DEPOSIT_IN'].includes(row.op_kind) &&
    (matchingStates.includes(row.state) || !!route.query.get('state')));
  const pending = getOperationList().filter(row=>['CUSTOMER_PAY','DEPOSIT_IN'].includes(row.op_kind) && matchingStates.includes(row.state));
  return pageHead('مطابقة المقبوضات',{desc:`${count(pending.length)} دفعة تنتظر المطابقة`})+
    panel('',finFilters(route,getOperationList().filter(row=>['CUSTOMER_PAY','DEPOSIT_IN'].includes(row.op_kind)))+
      financeTable(filteredOperations(route,rows),{controls:true,extra:row=>can('finance') && matchingStates.includes(row.state) ?
        action('attach','إرفاق الإثبات',row.id,'plus','',{target:'operation',purpose:'PAYMENT_PROOF'}) : ''}));
}
function actionableLeft(row,kinds) {
  const established = list('operations').filter(item=>item.source_op_id===row.id && kinds.includes(item.op_kind) &&
    !['DRAFT','CANCELLED','REJECTED','FAILED'].includes(item.state));
  return Math.max(0,operationAmount(row)-established.reduce((total,item)=>total+operationAmount(item),0));
}
function unapplied(route) {
  const rows = getOperationList().filter(row=>row.op_kind==='CUSTOMER_PAY' && row.effect_bucket==='UNAPPLIED' && row.state==='POSTED');
  const reqs = getOperationList().filter(row=>row.op_kind==='APPLY_UNAPPLIED');
  return pageHead('الأموال غير المطبقة')+panel('مصادر قابلة للتطبيق',finFilters(route,rows,{kind:false})+
    financeTable(filteredOperations(route,rows),{extra:row=>{
      const remaining = actionableLeft(row,['APPLY_UNAPPLIED','CUSTOMER_REFUND']);
      return `<small class="erp-tbl-small">متاح ${esc(money(remaining,currencyCode(row)))}</small>${can('finance')&&remaining > 0?finAction('apply','تطبيق',row):''}`;
    }}))+panel('حركات التطبيق',financeTable(reqs,{controls:true}));
}
function deposits(route) {
  const all = getOperationList();
  const current = all.filter(row=>['DEPOSIT_IN','DEPOSIT_REFUND','DEPOSIT_DEDUCT'].includes(row.op_kind));
  const booking = route.query.get('booking_id');
  const result = filteredOperations(route,current.filter(row=>!booking || row.booking_id===booking));
  return pageHead('أمانات التأمين',{actions:can('finance')?action('receipt-new','تسجيل تأمين',booking||'','plus','erp-primary',{purpose:'DEPOSIT'}):''})+
    panel('',finFilters(route,current)+financeTable(result,{controls:true,extra:row=>{
      if (row.op_kind!=='DEPOSIT_IN' || row.state!=='POSTED') return '';
      const remaining = actionableLeft(row,['DEPOSIT_REFUND','DEPOSIT_DEDUCT']);
      return `<small class="erp-tbl-small">متاح ${esc(money(remaining,currencyCode(row)))}</small>${can('finance')&&remaining>0?
        finAction('depositRefund','طلب رد',row,'sync')+finAction('depositDeduct','طلب خصم',row,'file-text'):''}`;
    }}));
}
function refunds(route) {
  const all = getOperationList();
  const requests = all.filter(row=>['CUSTOMER_REFUND','DEPOSIT_REFUND'].includes(row.op_kind));
  const sources = all.filter(row=>['CUSTOMER_PAY','APPLY_UNAPPLIED'].includes(row.op_kind) && row.state==='POSTED' &&
     actionableLeft(row,['CUSTOMER_REFUND','APPLY_UNAPPLIED'])>0);
  return pageHead('الاستردادات')+
    panel('طلبات الاسترداد',finFilters(route,requests)+financeTable(filteredOperations(route,requests),{controls:true}))+
    (can('finance')?panel('مقبوضات تسمح بطلب استرداد',financeTable(sources,{extra:row=>finAction('refund','طلب استرداد',row,'sync')})):'');
}
function supplierAccruals(route) {
  const rows = getOperationList().filter(row=>['SUPPLIER_ACCRUAL','SUPPLIER_ADVANCE','ADVANCE_OFFSET'].includes(row.op_kind));
  return pageHead('مستحقات الموردين')+panel('',finFilters(route,rows,{supplier:true})+financeTable(filteredOperations(route,rows),{controls:true,extra:row=>{
    if (row.op_kind!=='SUPPLIER_ACCRUAL' || row.state!=='POSTED') return '';
    const remaining = actionableLeft(row,['SUPPLIER_PAYOUT','ADVANCE_OFFSET']);
    return `<small class="erp-tbl-small">متاح ${esc(money(remaining,currencyCode(row)))}</small>${can('finance') && remaining>0?
      finAction('payout','طلب صرف',row,'wallet')+finAction('offset','تسوية مقدم',row,'file-text'):''}`;
  }}));
}
function payouts(route) {
  const rows = getOperationList().filter(row=>disbursementKinds.includes(row.op_kind));
  const waiting = rows.filter(row=>row.state==='AWAITING_APPROVAL');
  return pageHead('طلبات الصرف والاعتماد',{desc:`${count(waiting.length)} طلبًا ينتظر الاعتماد`,actions:can('finance')?jump('supplier-accruals','','مستحقات الموردين','package'):''})+
    panel('',finFilters(route,rows,{supplier:true})+financeTable(filteredOperations(route,rows),{controls:true}));
}
function payoutExecution(route) {
  const rows = getOperationList().filter(row=>disbursementKinds.includes(row.op_kind) && ['APPROVED','EXECUTION_PENDING','POSTED'].includes(row.state));
  return pageHead('تنفيذ الصرف',{desc:`${count(rows.filter(row=>row.state!=='POSTED').length)} حركة معتمدة للتنفيذ`})+
    panel('',finFilters(route,rows,{supplier:true})+financeTable(filteredOperations(route,rows),{controls:true}));
}
function ledger(route) {
  const movement = get('operations',route.id||route.query.get('operation_id'));
  if ((route.id || route.query.get('operation_id')) && !movement) return missing(['ledger','دفتر القيود']);
  const rows = list('ledger').filter(row=> (!movement || row.operation_id===movement.id) &&
    inBranch(get('operations',row.operation_id)?.unit_id || get('accounts',row.account_id)?.unit_id));
  const filtered = queryRows(latest(rows),route,{date:'created_at',extra:[['account','account_id'],['currency','currency_code'],['direction','direction']],
    search:r=>[r.description,finAccountName(r.account_id),operationName(get('operations',r.operation_id)||{})]});
  const approval = movement ? list('approvals').find(row=>row.target_operation_id===movement.id) : null;
  const issued = movement ? list('documents').filter(row=>row.operation_id===movement.id) : [];
  const tools = movement ? financeControls(movement)+
    (can('finance') && openMoney.includes(movement.state)?action('finance-cancel','إلغاء الطلب',movement.id,'x','erp-danger'):'')+
    (can('finance') && movement.state==='POSTED' && movement.op_kind!=='REVERSAL'?action('finance-reverse','طلب عكس القيد',movement.id,'sync'):'') : '';
  return pageHead(movement?'تفاصيل الحركة والقيد':'دفتر القيود',{desc:movement?operationName(movement):'',tag:movement?badge(movement.state):'',
    back:movement?['ledger','دفتر القيود']:null,actions:tools})+
    (movement ? panel('بيانات الحركة',details([
      ['النوع',esc(label(movement.op_kind))],['الحجز',safeBookingLink(movement.booking_id)],['المورد',esc(supplierName(movement.supplier_id))],
      ['الفرع',esc(branchName(movement.unit_id))],['القناة',esc(label(movement.channel))],['الحساب',esc(finAccountName(movement.fund_account_id))],
      ['المبلغ',showAmount(movement)],['الأثر',esc(label(movement.effect_bucket))],['المرجع',ident(movement.external_reference)],
      ['رقم القيد الأصلي',movement.source_op_id?textLink('ledger',movement.source_op_id,operationName(get('operations',movement.source_op_id)||{id:movement.source_op_id})):'—'],
      ['تاريخ الترحيل',stamp(movement.posted_at)],['قرار الاعتماد',approval?textLink('approval',approval.id,label(approval.state)):'—']
    ])) : '')+
    panel('سطور القيود',(!movement ? filterBar(route,{period:true,extra:[['account','الحساب',scoped('accounts').map(row=>[row.id,row.account_name])],
      ['currency','العملة',currencyOptions(rows)],['direction','الاتجاه',pairOptions(['DEBIT','CREDIT'])]]}) : '')+
      table(['المرجع','الحساب','الوصف','الاتجاه','المبلغ','التاريخ'],filtered.map(row=>[
        textLink('ledger',row.operation_id,operationName(get('operations',row.operation_id)||{id:row.operation_id})),
        txt(finAccountName(row.account_id)),esc(row.description),badge(row.direction),esc(money(row.amount,row.currency_code)),stamp(row.created_at)
      ]),{empty:'لا توجد سطور قيد مطابقة',icon:'list'}))+
    (issued.length ? panel('السندات الصادرة',table(['الوثيقة','القيمة','تاريخ الإصدار',''],issued.map(item=>[
      textLink('document',item.id,item.document_no),esc(money(item.total_amount,item.currency_code)),stamp(item.issued_at),printLink('document',item.id)
    ]))) : '')+
    (movement ? attachmentPanel('operation',movement.id,can('finance'),matchingStates.includes(movement.state)?'PAYMENT_PROOF':'SETTLEMENT_PROOF') : '');
}
function toggleSelect(select, choices, fallback, description) {
  if (!select) return;
  const wanted = select.value;
  select.replaceChildren(new Option(description,''));
  choices.forEach(([id,title])=>select.add(new Option(title,id)));
  select.value = choices.some(([id])=>id===wanted)?wanted:choices.some(([id])=>id===fallback)?fallback:'';
}
function bindFinanceSelects({booking,invoice,account}={}) {
  const form = document.querySelector('#dialog form');
  if (!form) return;
  const manage = () => {
    const value = (name) => form.elements.namedItem(name)?.value;
    const book = get('bookings',value('booking_id') || booking);
    const currency = value('currency') || book?.currency_code;
    const purpose = value('purpose');
    const invoiceElement = form.elements.namedItem('invoice_id');
    if (invoiceElement) {
      toggleSelect(invoiceElement,purpose==='DEPOSIT'?[]:invoiceChoices(book?.id,currency),invoice,purpose==='RENT'?'اختر الفاتورة':'دون فاتورة');
      invoiceElement.required = purpose==='RENT';
      invoiceElement.disabled = purpose==='DEPOSIT';
    }
    toggleSelect(form.elements.namedItem('account_id'),cashAccountChoices({unit:book?.unit_id || value('unit_id'),channel:value('channel'),currency}),account,'اختيار آلي للحساب');
  };
  form.addEventListener('change',event=>{if (['purpose','booking_id','unit_id','channel','currency'].includes(event.target.name)) manage();});
  manage();
}
const financeMethod = (row=null) =>
  select('channel','القناة',pairOptions(moneyChannels),moneyChannels.includes(row?.channel)?row.channel:'CASH',{required:true})+
  select('account_id','الحساب',[option('اختيار آلي للحساب'),...cashAccountChoices({unit:row?.unit_id,currency:row ? currencyCode(row) : ''})],row?.channel_account_id);
function receiveMoney(button) {
  const booking = get('bookings',button.dataset.id);
  const invoice = get('documents',button.dataset.invoice);
  const rows = allOpenBookingOptions(booking?.id);
  transaction('finance.receive',null,'تسجيل القبض',
    select('booking_id','الحجز',[option('اختر حجزًا'),...rows],booking?.id,{required:true})+
    select('purpose','غرض القبض',pairOptions(['RENT','DEPOSIT','ADVANCE']),button.dataset.purpose||'RENT',{required:true})+
    select('invoice_id','الفاتورة',[option('اختر الفاتورة'),...invoiceChoices(booking?.id)],invoice?.id)+
    amountField('amount','المبلغ',invoice?.total_amount || '')+
    select('currency','العملة',currencyOptions(scoped('accounts')),currencyCode(invoice || booking),{required:true})+
    financeMethod(booking) + field('reference','المرجع النقدي أو البنكي','','text',{required:true,maxlength:160,dir:'ltr'}),
    values=>prune(values),result=>go('ledger',result.id));
  bindFinanceSelects({booking:booking?.id,invoice:invoice?.id});
}
function allOpenBookingOptions(id) {
  return scoped('bookings').filter(row=>row.id===id || !['DRAFT','CANCELLED','UNAVAILABLE'].includes(row.state)).map(row=>[row.id,`${row.booking_ref} · ${row.customer_name || row.hall_name || ''}`]);
}
function verifyMoney(button) {
  const row = get('operations',button.dataset.id);
  if (!row) return;
  transaction('finance.verify',row,'مطابقة المقبوضات',
    `<p class="erp-field-wide erp-confirm-copy">${esc(operationName(row))} · ${showAmount(row)} · ${esc(label(row.channel))}</p>`+
    select('decision','نتيجة المطابقة',[['verify','مطابق وترحيل'],['review','إعادة للمراجعة'],['reject','رفض الإثبات']],'verify',{required:true})+
    amountField('amount','المبلغ من الإثبات',row.source_amount)+
    field('reference','المرجع من الإثبات',row.external_reference,'text',{maxlength:160,dir:'ltr'})+
    area('note','ملاحظات المطابقة','',{maxlength:700}),values=>prune(values),result=>{
      if (result.document_id) go('document',result.document_id);
    });
}
const sourceActions = {
  refund:['طلب استرداد عميل',['CUSTOMER_REFUND','APPLY_UNAPPLIED'],true],
  depositRefund:['طلب رد التأمين',['DEPOSIT_REFUND','DEPOSIT_DEDUCT'],true],
  depositDeduct:['طلب خصم من التأمين',['DEPOSIT_REFUND','DEPOSIT_DEDUCT'],false],
  apply:['تطبيق دفعة على فاتورة',['CUSTOMER_REFUND','APPLY_UNAPPLIED'],false],
  payout:['طلب صرف لمورد',['SUPPLIER_PAYOUT','ADVANCE_OFFSET'],true],
  offset:['تسوية مقدم مورد',['SUPPLIER_PAYOUT','ADVANCE_OFFSET'],false]
};
function makeSourceAction(button) {
  const row = get('operations',button.dataset.id);
  const command = button.dataset.command;
  const cfg = sourceActions[command];
  if (!row || !cfg) return;
  const [title,kinds,method] = cfg;
  const remaining = actionableLeft(row,kinds);
  const proof = list('attachments').filter(item=>item.state==='CLEAN' && item.file_purpose==='DAMAGE_PROOF' &&
    (item.target_booking_id===row.booking_id || item.target_operation_id===row.id));
  const advances = list('operations').filter(item=>item.op_kind==='SUPPLIER_ADVANCE' && item.supplier_id===row.supplier_id && item.booking_id===row.booking_id && item.state==='POSTED');
  transaction(`finance.${command}`,row,title,
    `<p class="erp-field-wide erp-confirm-copy">${esc(operationName(row))} · متاح ${esc(money(remaining,currencyCode(row)))}</p>`+
    field('amount','المبلغ المطلوب',remaining,'number',{required:true,min:'0.0001',max:remaining,step:'0.0001'})+
    (method ? financeMethod(row) : '')+
    (command==='apply' ? select('invoice_id','الفاتورة',[option('اختر فاتورة'),...invoiceChoices(row.booking_id,currencyCode(row))],row.invoice_id,{required:true}) : '')+
    (command==='depositDeduct' ? select('evidence_id','دليل التلفيات',[option('اختر الدليل'),...proof.map(item=>[item.id,item.original_name])],'',{required:true}) : '')+
    (command==='offset'?select('advance_source_id','المقدم المثبت',[option('اختر المقدم'),...advances.map(item=>[item.id,operationName(item)])],'',{required:true}):'')+
    reasonField(),values=>prune(values),result=>go('ledger',result.id));
}
function finExpense(button) {
  const row = get('bookings',button.dataset.id);
  transaction('finance.expense',null,'طلب اعتماد مصروف',
    select('unit_id','الفرع',[option('اختر الفرع'),...branchOptions()],row?.unit_id || unitDefault(),{required:true})+
    select('booking_id','المناسبة',[option('مصروف غير منسوب إلى حجز'),...bookingOptions()],row?.id)+
    amountField()+select('currency','العملة',currencyOptions(scoped('accounts')),currencyCode(row),{required:true})+financeMethod(row)+
    field('reference','المرجع المقترح','','text',{dir:'ltr',maxlength:160})+reasonField(),
    values=>prune(values),result=>go('ledger',result.id));
  bindFinanceSelects({booking:row?.id});
}
function executeMoney(button) {
  const row = get('operations',button.dataset.id);
  if (!row) return;
  transaction('finance.execute',row,'تثبيت تنفيذ الحركة',
    `<p class="erp-field-wide erp-confirm-copy">${esc(label(row.op_kind))} · ${showAmount(row)}${row.beneficiary_mask? ` · ${esc(row.beneficiary_mask)}`:''}</p>`+
    (moneyChannels.includes(row.channel) ? field('reference','مرجع العملية المنفذة',row.external_reference,'text',{required:true,maxlength:160,dir:'ltr'}) : '')+
    area('note','ملاحظة التنفيذ','',{maxlength:700}),values=>prune(values),result=>go('ledger',result.id||row.id));
}
function financialAccount(button) {
  const row = get('accounts',button.dataset.id);
  transaction('finance.account',row,row?'حفظ الحساب':'إضافة حساب مالي',
    field('account_name','اسم الحساب',row?.account_name,'text',{required:true,maxlength:180,wide:true})+
    (row?'':select('unit_id','الوحدة',[option('اختر فرعًا'),...branchOptions({root:true})],unitDefault(),{required:true})+
      select('account_kind','النوع',pairOptions(moneyChannels),'CASH',{required:true})+codeField('account_code','رمز الحساب')+
      codeField('currency','رمز العملة',org().default_currency,true))+
    select('state','الحالة',pairOptions(['ACTIVE','RECONCILIATION_ONLY',...(row?['ARCHIVED']:[])]),row?.state || 'ACTIVE',{required:true})+
    field('display_reference','مرجع الحساب المقنّع',row?.display_reference,'text',{maxlength:120,wide:true}),values=>prune(values));
}
function requestCash(button) {
  const row = get('accounts',button.dataset.id);
  const end = localInput();
  transaction('finance.cashClose',row,'طلب إقفال صندوق',
    select('account_id','الصندوق',[option('اختر الصندوق'),...scoped('accounts').filter(item=>item.account_kind==='CASH' && item.state!=='ARCHIVED').map(item=>[item.id,item.account_name])],row?.id,{required:true,wide:true})+
    field('from','من',`${end.slice(0,10)}T00:00`,'datetime-local',{required:true})+
    field('to','إلى',end,'datetime-local',{required:true,max:end})+
    amountField('counted_amount','المبلغ النقدي المعدود')+
    reasonField('',false),values=>values,result=>go('approval',result.id));
}

function recordAction(tableName, command, title, fields = () => '', after = null) {
  return button => {
    const row = get(tableName,button.dataset.id);
    if (row) transaction(command,row,title,fields(row,button),undefined,after);
  };
}

function recordComplaint() {
  const available = bookingOptions().filter(([id])=>get('bookings',id)?.state!=='DRAFT');
  transaction('work.complaint',null,'تسجيل شكوى',
    select('booking_id','الحجز',[option('اختر حجزًا'),...available],'',{required:true})+
    field('title','عنوان الشكوى','','text',{required:true,maxlength:180})+
    area('specification','تفاصيل الشكوى','',{required:true,maxlength:4000}),undefined,goTo('work'));
}

function checkWorkLine(row,button) {
  const line = get('workLines',button.dataset.line);
  return `<input type="hidden" name="line_id" value="${esc(line?.id)}">`+
    select('result','نتيجة الفحص',pairOptions(['PASS','FAIL','NA']),'PASS',{required:true})+
    area('note','ملاحظة الفحص','',{maxlength:700,hint:'اكتب السبب عند اختيار غير مطابق أو لا ينطبق.'});
}

function reassignWork(row) {
  if (row.supplier_id) {
    const choices = supplierOptions().filter(([id])=>id!==row.supplier_id);
    return select('supplier_id','المورد البديل',[option('اختر موردًا'),...choices],'',{required:true})+
      field('due_at','موعد التسليم الجديد',row.due_at ? localInput(row.due_at) : '','datetime-local',{required:true})+reasonField();
  }
  const people = list('users').filter(person=>person.state==='ACTIVE'&&person.id!==row.assignee_user_id);
  return select('assignee_user_id','الموظف البديل',[option('اختر موظفًا'),...people.map(person=>[person.id,person.display_name])],'',{required:true})+reasonField();
}

function transferFunds(row) {
  const choices = cashAccountChoices({currency:row.currency_code}).filter(([id])=>id!==row.id);
  return select('destination_account_id','الحساب المستلم',[option('اختر حسابًا'),...choices],'',{required:true,wide:true})+
    amountField()+reasonField();
}

const openLedger = result=>go('ledger',result.id);

const financeAccess = ['finance','approve','pay','audit'];
const operationsAccess = ['operations','inspect','reports','audit'];
const approvalAccess = ['approve','inspect','operations','finance','roles','audit','confirm','documents'];

export const adminScreens = {
  setup: ['تهيئة المنشأة',['org','settings'],setup],
  policies: ['سياسة الحجز والهوية',['org','settings'],policies],
  'branches-tree': ['هيكل المنشأة والفروع',['org','settings'],branchesTree],
  'branch-edit': ['بيانات الفرع',['org','settings'],branchEdit],
  'branch-intents': ['طلبات الفروع الواردة',['bookings'],branchIntents],
  'branch-external-access': ['إذن الوصول المحلي',['org','settings'],externalAccess],
  'branch-external-recovery': ['إثبات استرداد الوصول المحلي',[],branchExternalRecovery],
  'accounts-users': ['حسابات المستخدمين',['users','roles'],accountsUsers],
  'account-user': ['ملف المستخدم',['users','roles'],accountUser],
  roles: ['الأدوار الوظيفية',['users','roles'],roles],
  'role-permissions': ['أذونات الدور',['users','roles'],rolePermissions],
  grants: ['الإسنادات والتفويض',['users','roles'],grants],
  resources: ['القاعات والموارد',['catalog'],resources],
  'resource-edit': ['بيانات العنصر',['catalog'],resourceEdit],
  services: ['الخدمات والباقات',['catalog'],services],
  pricing: ['إدارة التسعير',['catalog'],pricing],
  media: ['وسائط الكتالوج',['catalog'],media],
  operations: ['تشغيل المناسبات',operationsAccess,workBoard],
  event: ['ملف المناسبة',operationsAccess,eventFile],
  tasks: ['المهام الداخلية',operationsAccess,tasks],
  'work-orders': ['أوامر الموردين',operationsAccess,workOrders],
  work: ['أمر العمل',operationsAccess,workDetail],
  'work-receive': ['الاستلام والفحص',operationsAccess,workReceive],
  readiness: ['فحص الجاهزية',operationsAccess,route=>eventCheck(route,'READINESS_CHECK')],
  handover: ['التسليم والاستلام',operationsAccess,route=>eventCheck(route,'HANDOVER_CHECK')],
  'event-close': ['إقفال المناسبات',operationsAccess,closeEvent],
  complaints: ['الشكاوى والمتابعة',operationsAccess,complaints],
  approvals: ['الموافقات',approvalAccess,approvals],
  approval: ['معاينة القرار',approvalAccess,approvalDetail],
  suppliers: ['دليل الموردين',['suppliers','operations','finance','pay','reports','approve','audit'],suppliers],
  supplier: ['ملف المورد',['suppliers','operations','finance','pay','reports','approve','audit'],supplierDetail],
  beneficiaries: ['المستفيدون',['suppliers','approve','finance','pay'],beneficiaries],
  finance: ['الإدارة المالية',financeAccess,financeOverview],
  accounts: ['الحسابات والصناديق',financeAccess,accounts],
  'cash-close': ['إقفال الصندوق',financeAccess,cashClose],
  balances: ['الفواتير والأرصدة',financeAccess,balances],
  expenses: ['الحركات والمصروفات',financeAccess,expenses],
  receipts: ['تسجيل القبض',financeAccess,receipts],
  reconciliation: ['مطابقة المقبوضات',financeAccess,reconciliation],
  unapplied: ['المبالغ غير المطبقة',financeAccess,unapplied],
  deposits: ['أمانات التأمين',financeAccess,deposits],
  refunds: ['الاستردادات',financeAccess,refunds],
  'supplier-accruals': ['مستحقات الموردين',financeAccess,supplierAccruals],
  payouts: ['طلبات الصرف والاعتماد',financeAccess,payouts],
  'payout-execution': ['تنفيذ الصرف',financeAccess,payoutExecution],
  ledger: ['دفتر القيود',financeAccess,ledger],
  ...governanceScreens,
};

export const screenActions = {
  'org-setup': button=>saveOrg(button,true),
  'org-policy': button=>saveOrg(button,false),
  'branch-save': saveBranch,
  'branch-move': moveBranch,
  'branch-remote-mode': branchRemoteMode,
  'remote-intent-refresh': refreshBranchIntents,
  'remote-intent-decision': decideRemoteIntent,
  'external-access-enroll': externalAccessAction,
  'external-access-renew': externalAccessAction,
  'external-access-revoke': externalAccessAction,
  'external-access-reexport': externalAccessAction,
  'external-access-download': externalAccessAction,
  'external-access-refresh': externalAccessAction,
  'external-access-recovery-request': externalAccessAction,
  'external-access-recover': externalAccessAction,
  'external-recovery-create': branchRecoveryAction,
  'external-recovery-download': branchRecoveryAction,
  invite: inviteUser,
  'copy-invite': async () => {
    const input = document.querySelector('.erp-copy-value');
    if (!input) return;
    try { await navigator.clipboard.writeText(input.value); notify('جرى نسخ رابط الدعوة.'); }
    catch { input.select(); notify('حُدد الرابط لنسخه من الحقل.','info'); }
  },
  'user-state': recordAction('users','user.state','تعديل حالة الحساب',row=>
    select('state','الحالة',pairOptions(['ACTIVE','SUSPENDED','ARCHIVED']),row.state,{required:true})),
  'role-save': saveRole,
  'grant-save': saveGrant,
  'grant-revoke': recordAction('grants','grant.revoke','سحب الإسناد'),
  'catalog-save': button=>saveCatalog(button,false),
  'catalog-price': button=>saveCatalog(button,true),
  'media-upload': uploadMedia,
  'supplier-save': saveSupplier,
  'beneficiary-change': changeBeneficiary,
  'work-new': button=>workEditor(button),
  'work-edit': button=>workEditor(button,true),
  'work-issue': recordAction('workOrders','work.issue','إصدار أمر العمل'),
  'work-progress': recordAction('workOrders','work.progress','تحديث تنفيذ العمل',row=>
    field('progress','نسبة الإنجاز',row.progress || 0,'number',{required:true,min:0,max:100,step:1})+
    area('note','ملاحظات التنفيذ','',{maxlength:700})),
  'work-reassign': recordAction('workOrders','work.reassign','إعادة إسناد العمل',reassignWork,goTo('work')),
  'work-complete': recordAction('workOrders','work.complete','إقفال أمر العمل',()=>area('note','ملاحظات الإقفال','',{maxlength:700})),
  'work-cancel': recordAction('workOrders','work.cancel','إلغاء أمر العمل',()=>reasonField()),
  'work-submit': workSubmit,
  'complaint-new': recordComplaint,
  'event-end': recordAction('bookings','booking.close','إقفال المناسبة'),
  'line-inspect': inspectLine,
  'internal-line': button=>{const row=get('workOrders',button.dataset.id);if(row) transaction('work.internalLine',row,button.dataset.done==='1'?'تأكيد إنجاز البند':'إعادة فتح البند','',()=>({line_id:button.dataset.line,done:button.dataset.done==='1'}));},
  'requirements-build': button=>{const row=get('bookings',button.dataset.id);if(row) transaction('work.requirements',row,'إنشاء قائمة المتطلبات الداخلية','<p>تُنشأ القائمة من متطلبات الحجز؛ راجع الأعمال المسندة سابقًا لتجنب تكرار التكليفات. إذا وجدت القائمة بالفعل ستُفتح دون إنشاء نسخة أخرى.</p>',()=>({booking_id:row.id}),result=>{if(result.id)go('work',result.id);});},
  'line-check': recordAction('workOrders','work.check','تسجيل نتيجة الفحص',checkWorkLine),
  'line-exception': recordAction('workOrders','work.exception','طلب استثناء الفحص',(row,button)=>
    `<input type="hidden" name="line_id" value="${esc(button.dataset.line)}">`+reasonField()),
  'approval-decide': decideApproval,
  'finance-account': financialAccount,
  'cash-request': requestCash,
  'receipt-new': receiveMoney,
  'finance-match': verifyMoney,
  'finance-source': makeSourceAction,
  'expense-new': finExpense,
  'finance-execute': executeMoney,
  'finance-advance': recordAction('workOrders','finance.advance','طلب مقدم للمورد',row=>
    field('amount','المبلغ','','number',{required:true,min:'0.0001',max:row.advance_limit,step:'0.0001',dir:'ltr'})+
    financeMethod(row)+reasonField(),openLedger),
  'finance-credit': recordAction('documents','finance.credit','طلب تسوية دائنة',row=>
    field('amount','المبلغ','','number',{required:true,min:'0.0001',max:Math.max(0,invoiceBalance(row).remaining),step:'0.0001',dir:'ltr'})+
    reasonField(),openLedger),
  'finance-reverse': recordAction('operations','finance.reverse','طلب عكس القيد',()=>reasonField(),openLedger),
  'finance-transfer': recordAction('accounts','finance.transfer','طلب تحويل داخلي',transferFunds,openLedger),
  'finance-cancel': recordAction('operations','finance.cancel','إلغاء طلب الحركة',()=>reasonField()),
  ...governanceActions
};

export function hydrateScreen(route){
  if(route.name==='branch-intents')return refreshBranchIntents();
  if(route.name==='branch-external-access')return loadExternalOptions(route.id);
  if(route.name==='branch-external-recovery')return hydrateBranchRecovery();
  return hydrateGovernance(route);
}
