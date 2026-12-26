import { esc, num, icon, api, act, state, go, link, notify, alertBox, formDialog, rerender, formCommandId } from './shared.js';
import { saveDraft } from './offline.js';
import { eventTypes } from './portal-common.js';
import {
  data, session, org, list, get, can, inBranch, scoped, branchName, userName, bookingName, money, sum, count, rawTime, localInput, localDay, addDays,
  timeLabel, displayDate, lastDays, ordered, currencies, primaryCurrency, label, pairOptions, badge, txt, ident, routeHref, jump, textLink,
  action, iconAction, printLink, tabs, pageHead, panel, empty, table, details, cards, directory, missing, field, select, area, check, formGrid,
  option, branchOptions, resourceOptions, bookingOptions, errorMessage, flash, filterBar, queryRows, filterStates, transaction, reasonField,
  attachmentPanel, openAttachment, lineEditor, collectLines, handleLineClick, formFilterSubmit, adminScreens, screenActions, hydrateScreen
} from './admin-screens.js';

const recentStates = ['UNDER_REVIEW','AWAITING_ALTERNATIVE','ON_HOLD'];
const openStates = ['DRAFT', ...recentStates, 'CONFIRMED','IN_PROGRESS'];
const calendarKinds = ['CONFIRMED','HOLD','BLACKOUT','ALTERNATIVE','MOVE_OFFER','REQUEST'];
const statusStyles = {
  CONFIRMED:'#2e775c', IN_PROGRESS:'#449981', CLOSED:'#82a48e', ON_HOLD:'#c49759',
  UNDER_REVIEW:'#7696ab', AWAITING_ALTERNATIVE:'#aaa7be', DRAFT:'#babaaf', CANCELLED:'#c78680', UNAVAILABLE:'#a57270'
};
const calendarColor = { CONFIRMED:'good', HOLD:'warn', BLACKOUT:'danger', ALTERNATIVE:'info', MOVE_OFFER:'info', REQUEST:'neutral' };
const bookingRoutes = [
  ['desk','مكتب الاستقبال','bookings'], ['bookings','الحجوزات والطلبات','bookings'], ['booking-new','تسجيل طلب حجز','bookings'],
  ['booking-client','حساب عميل وربطه','bookings'], ['calendar','تقويم القاعات','bookings','confirm','operations','catalog'],
  ['availability','التحقق من الإتاحة','bookings','confirm','operations','catalog'], ['booking','ملف الحجز','bookings','confirm','operations','inspect','documents','finance','approve','pay','reports','audit'],
  ['holds','الاحتفاظات المؤقتة','bookings','confirm'], ['booking-change','تعديل الموعد والإلغاء','bookings','confirm'],
  ['blackouts','حظر القاعات والصيانة','bookings','operations','catalog']
];
const documentRoutes = [
  ['documents','سجل الوثائق','documents'], ['quote','عروض الأسعار','documents'], ['contract','العقود','documents'],
  ['invoice','إصدار الفواتير','documents'], ['document','معاينة الوثيقة','documents','finance'], ['revisions','إصدارات الوثائق','documents']
];
const localScreens = {overview:['نظرة عامة',[],overview]};
const localViews = {desk,bookings,'booking-new':bookingNew,'booking-client':bookingClient,calendar,availability,booking,holds,'booking-change':bookingChange,blackouts,
  documents,quote:documentKind,contract:documentKind,invoice:documentKind,document:documentView,revisions};
for (const [name,title,...permissions] of [...bookingRoutes,...documentRoutes]) localScreens[name] = [title,permissions,localViews[name]];
const routes = {...localScreens,...adminScreens};
export const adminRoutes = Object.keys(routes);
const supplierRoutesHidden=new Set(['suppliers','supplier','beneficiaries','work-orders','work-receive','supplier-accruals','report-suppliers']);
const allowed = name => !(name==='branch-intents'&&!(session().remote_booking_context?.mode==='BRANCH'&&session().remote_booking_context?.can_review)) && !(name==='branch-external-access'&&session().branchExternalIssuer!==true) && !(name==='branch-external-recovery'&&session().branchExternalRecovery!==true) && !(name==='booking-client' && !session().modules?.customers) && !(supplierRoutesHidden.has(name) && !session().modules?.suppliers && !(['supplier-accruals','report-suppliers'].includes(name)&&list('operations').some(x=>x.supplier_id))) && !!routes[name] && (!routes[name][1].length || can(...routes[name][1]));
const rowTitle = row => row.customer_name || row.booking_ref;
const eventTitle = value => eventTypes[value] || value || '—';
const currency = row => row.currency_code || row.settlement_currency || row.source_currency || org().default_currency;
const channelLabel = row => label(row.source_channel);
const rowDate = row => displayDate(row.event_start_at,true);
const bookingSort = (rows,ascending=false) => ordered(rows,'event_start_at',ascending);

const groups = [
  ['مساحة العمل', [
    ['overview','نظرة عامة','layout-dashboard',[]],
    ['desk','الاستقبال','clipboard-list',['desk','booking-new','booking-client']],
    ['bookings','الحجوزات','list',['booking','booking-change','holds']],
    ['branch-intents','طلبات الفروع','clipboard-list',[]],
    ['calendar','التقويم','calendar-days',['availability','blackouts']],
    ['documents','الوثائق','file-text',['quote','contract','invoice','document','revisions']],
    ['operations','التشغيل','clipboard-list',['event','tasks','work-orders','work','work-receive','readiness','handover','event-close','complaints']],
    ['approvals','الموافقات','circle-check',['approval']],
    ['suppliers','الموردون','package',['supplier','beneficiaries']]
  ]],
  ['الإدارة والمالية', [
    ['finance','المالية','wallet',['accounts','cash-close','balances','expenses','receipts','reconciliation','unapplied','deposits','refunds','supplier-accruals','payouts','payout-execution','ledger']],
    ['reports','التقارير','chart-bar',['report-occupancy','report-bookings','report-financial','report-suppliers','report-operations']],
    ['branches-tree','المنشأة والفروع','building-2',['branch-edit','branch-external-access','policies','setup']],
    ['resources','الكتالوج','grid',['resource-edit','services','pricing','media']],
    ['accounts-users','المستخدمون والصلاحيات','users',['account-user','roles','role-permissions','grants']],
    ['branch-external-recovery','إثبات استرداد الوصول المحلي','shield',[]],
    ['audit','سجل التدقيق','shield',['audit-event']],
    ['notifications','مركز الإشعارات','bell',['notification-channels','notification-delivery']],
    ['sync','المزامنة والنسخ','sync',['sync-conflicts','sync-errors','backups']]
  ]]
];
const groupRoute = (base, children, active) => base === active || children.includes(active);
const avatarText = () => (session().user?.display_name || 'م').trim().split(/\s+/).slice(0,2).map(value=>value[0]).join('');
const adminTabs = route => {
  for (const [,entries] of groups) {
    for (const [areaName,title,, related] of entries) {
      if (!groupRoute(areaName,related,route.name) || related.length === 0) continue;
      const compact = {
        desk:['desk','booking-new','booking-client'],bookings:['bookings','holds'],calendar:['calendar','availability','blackouts'],
        documents:['documents','quote','contract','invoice','revisions'],operations:['operations','tasks','work-orders','work-receive','readiness','handover','event-close','complaints'],
        approvals:['approvals'],suppliers:['suppliers','beneficiaries'],finance:['finance','accounts','balances','expenses','reconciliation','deposits','payouts','ledger'],
        reports:['reports'], 'branches-tree':['branches-tree','policies','setup'],resources:['resources','services','pricing','media'],
        'accounts-users':['accounts-users','roles','grants'],audit:['audit'],notifications:['notifications','notification-channels','notification-delivery'],
        sync:['sync','sync-conflicts','sync-errors','backups']
      }[areaName] || [areaName];
      const visible = compact.filter(allowed);
      return visible.length > 1 ? tabs(route,visible.map(name=>[name,name === areaName ? title : routes[name][0]])) : '';
    }
  }
  return '';
};

function sidebar(route) {
  return `<aside class="erp-side" id="erp-side" aria-label="التنقل الإداري">
    <a href="${routeHref('overview')}" class="erp-brand">
      <span class="erp-brand-mark">${icon('building-2',25)}</span><span><strong>مراسيم</strong><small>${esc(org().display_name || 'صالة اللؤلؤة')}</small></span>
    </a>
    <nav class="erp-side-nav" aria-label="أقسام مراسيم">${groups.map(([title,entries]) => {
      const accessible = entries.map(([name,navTitle,glyph,children]) => [name,navTitle,glyph,children,[name,...children].find(allowed)]).filter(entry=>entry[4]);
      return accessible.length ? `<div class="erp-nav-group"><div class="erp-nav-label">${esc(title)}</div>${accessible.map(([name, navTitle, glyph, children, entry])=>
        `<a href="${routeHref(entry)}"${groupRoute(name,children,route.name)?' aria-current="page"':''}>${icon(glyph,19)}<span>${esc(navTitle)}</span>${groupRoute(name,children,route.name)?icon('chevron-left',14):''}</a>`).join('')}</div>` : '';
    }).join('')}</nav>
    <div class="erp-side-bottom">${session().modules?.customers?`<a href="${routeHref('home')}" target="_blank" rel="noopener">${icon('arrow-up-right',17)}<span>بوابة عملاء المنشأة</span></a>`:''}
    <span class="erp-connection ${state.online === false ? 'offline' : ''}" data-server-status><i></i><span>${state.online === false ? 'دون اتصال' : 'متصل'}</span></span></div>
  </aside>`;
}
function topbar(route) {
  const unread = list('notifications').filter(row=>!row.read_at).length;
  return `<header class="erp-top">
    <div class="erp-top-start"><button class="erp-icon-button" type="button" aria-label="القائمة الإدارية" aria-controls="erp-side" aria-expanded="false" data-menu data-erp-do="toggle-nav">${icon('menu',19)}</button>
      <div class="erp-crumb"><span>مراسيم</span>${icon('chevron-left',14)}<strong>${esc(routes[route.name]?.[0] || 'الإدارة')}</strong></div></div>
    <div class="erp-top-actions">
      ${session().demo ? '<span class="erp-demo">نسخة تجريبية</span>' : ''}
      <label class="erp-scope" title="نطاق الفرع">${icon('building-2',18)}<select data-erp-branch aria-label="نطاق الفرع">
        <option value="">جميع الفروع</option>${branchOptions().map(([id,name])=>`<option value="${esc(id)}"${state.branch === id ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select></label>
      ${allowed('notifications') ? `<a class="erp-icon-button erp-bell" href="${routeHref('notifications')}" title="الإشعارات" aria-label="الإشعارات${unread? `، ${count(unread)} غير مقروءة`:''}">${icon('bell',19)}${unread?'<i></i>':''}</a>` : ''}
      <details class="erp-profile"><summary aria-label="قائمة الحساب"><span class="erp-avatar">${esc(avatarText())}</span><span class="erp-profile-name"><strong>${esc(session().user?.display_name || 'الحساب')}</strong><small>${esc(session().roles?.[0] || 'موظف')}</small></span>${icon('chevron-down',15)}</summary>
      <div><a href="${routeHref('profile')}">${icon('user-round',16)} الملف الشخصي</a>${action('log-out','تسجيل الخروج','','log-out','erp-subtle')}</div></details>
    </div>
  </header>`;
}
export function renderAdmin(route) {
  if (!session().user || !session().staff) return `<div class="erp-gate">${pageHead('تسجيل دخول الإدارة')}${empty('يلزم حساب موظف مخوّل','','shield',jump('login','','تسجيل الدخول','','','erp-primary'))}</div>`;
  const current = routes[route.name] || routes.overview;
  const body = allowed(route.name) ? current[2](route) : pageHead('الصلاحية مطلوبة') + panel('',empty('هذه الصفحة تتطلب إذنًا إداريًا','','shield'));
  return `<div class="erp-shell" data-erp-shell dir="rtl">
    ${sidebar(route)}<button class="erp-scrim" type="button" data-erp-do="toggle-nav" aria-label="إغلاق القائمة" hidden></button>
    <div class="erp-workspace">${topbar(route)}<div class="erp-content">
      <div class="erp-offline" data-server-offline${state.online ? ' hidden' : ''}>${icon('wifi-off',17)} تعذر الاتصال بالخادم ${allowed('sync') ? textLink('sync','','مسودات الجهاز') : ''}</div>
      ${adminTabs(route)}${body}
    </div></div>
  </div>`;
}
let bound = false;
export function afterAdmin(route) {
  if(route.name==='booking-new') filterBookingServices();
  if (!bound) {
    document.addEventListener('click', handleAdminClick);
    document.addEventListener('submit', handleAdminSubmit);
    document.addEventListener('change', handleAdminChange);
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && document.querySelector('[data-erp-shell].nav-open')) toggleNav(false); });
    bound = true;
  }
  const active = document.querySelector('.erp-side a[aria-current="page"]');
  const navigation = active?.closest('.erp-side-nav');
  if (navigation?.clientHeight) {
    const space = navigation.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.bottom > space.bottom) navigation.scrollTop += item.bottom - space.bottom + 12;
  }
  hydrateScreen(route);
}
function toggleNav(open) {
  const shell = document.querySelector('[data-erp-shell]');
  if (!shell) return;
  const next = open ?? !shell.classList.contains('nav-open');
  shell.classList.toggle('nav-open',next);
  shell.querySelector('.erp-scrim').hidden = !next;
  shell.querySelector('[data-menu]').setAttribute('aria-expanded',String(next));
  if (next) (shell.querySelector('.erp-side a[aria-current="page"]') || shell.querySelector('.erp-side a'))?.focus();
  else shell.querySelector('[data-menu]')?.focus();
}
async function handleAdminClick(event) {
  const lineButton = event.target.closest('[data-erp-form]');
  if (lineButton) { handleLineClick(lineButton); return; }
  const button = event.target.closest('[data-erp-do]');
  if (!button) return;
  const name = button.dataset.erpDo;
  if (name === 'toggle-nav') {toggleNav();return;}
  if (name === 'attach') {openAttachment(button);return;}
  if (name === 'log-out') {
    try { await act('auth.logout'); go('login','',{mode:'staff'}); } catch(error) { flash(error); }
    return;
  }
  const handler = localActions[name] || screenActions[name];
  if (handler) {
    try { await handler(button, state.route); } catch(error) { flash(error); }
  }
}
async function handleAdminSubmit(event) {
  const form = event.target;
  if (form.matches('[data-erp-filter]')) { event.preventDefault(); formFilterSubmit(form,state.route); return; }
  const kind = form.dataset.erpSubmit;
  if (!kind) return;
  event.preventDefault();
  const handler = localSubmits[kind];
  if (!handler) return;
  const content = new FormData(form);
  const values = Object.fromEntries(content.entries());
  const message = form.querySelector('[data-erp-message]');
  const controls = [...form.querySelectorAll('button[type=submit]')];
  controls.forEach(button=>button.disabled = true);
  if (message) message.innerHTML = '';
  try { await handler(values,form,event.submitter,message); } catch(error) {
    if (message) message.innerHTML = alertBox(errorMessage(error),'error');
    else flash(error);
  } finally { controls.forEach(button=>button.disabled = false); }
}
function handleAdminChange(event) {
  if(event.target?.name==='resource_id') filterBookingServices();
  const target = event.target;
  if (target.matches('[data-erp-branch]')) {
    state.branch = target.value;
    rerender();
  }
  if (target.matches('[name=resource_id]')) {
    const form = target.closest('form');
    const capacity = form?.querySelector('[data-erp-capacity]');
    const row = get('items',target.value);
    if (capacity) capacity.textContent = row?.capacity ? `السعة ${count(row.capacity)} ضيف` : '';
  }
  if (target.matches('[data-erp-calendar-day]')) go('calendar','',{day:target.value});
}

function arDate(day, short = false) {
  return new Intl.DateTimeFormat('ar', {timeZone:'UTC',day:'numeric',month:short?'short':'long',...(!short ? {weekday:'long',year:'numeric'} : {})}).format(new Date(`${day}T12:00:00Z`));
}
function arWeekday(day) {
  return new Intl.DateTimeFormat('ar',{timeZone:'UTC',weekday:'short'}).format(new Date(`${day}T12:00:00Z`));
}
function overview(route) {
  const days = [7,30,90].includes(Number(route.query.get('days'))) ? Number(route.query.get('days')) : 30;
  const today = localDay();
  const start = lastDays(days);
  const until = addDays(today,14);
  const all = scoped('bookings');
  const jobs = scoped('workOrders');
  const approvals = scoped('approvals');
  const received = scoped('operations').filter(row=>row.op_kind === 'CUSTOMER_PAY' && row.state === 'POSTED');
  const curr = primaryCurrency(received);
  const paid = received.filter(row=>currency(row)===curr && localDay(row.posted_at) >= start && localDay(row.posted_at) <= today);
  const pending = all.filter(row=>recentStates.includes(row.state));
  const upcoming = bookingSort(all.filter(row=>['CONFIRMED','IN_PROGRESS'].includes(row.state) && localDay(row.event_start_at)>=today && localDay(row.event_start_at) <= until),true);
  const bookedPeriod = all.filter(row=>localDay(row.created_at)>=start && localDay(row.created_at)<=today);
  const due = ordered(jobs.filter(row=>!['CLOSED','CANCELLED','DECLINED'].includes(row.state) && row.due_at), 'due_at',true);
  const pendingApproval = approvals.filter(row=>row.state==='PENDING');
  const name = session().user?.display_name?.split(/\s+/)[0];
  const kpis = [
    can('bookings','confirm') && ['طلبات قيد المتابعة',count(pending.length),'clipboard-list','gold',link(allowed('desk')?'desk':'holds'),'بحاجة إلى مراجعة أو تأكيد'],
    can('bookings','operations','confirm') && ['مناسبات قادمة',count(upcoming.length),'calendar-days','green',link('calendar'),'خلال ١٤ يومًا'],
    can('finance','reports','audit') && ['المقبوضات المرحلة',esc(money(sum(paid,'settlement_amount'),curr)),'wallet','blue',link(allowed('report-financial')?'report-financial':'finance'),'ضمن الفترة المختارة'],
    can('approve','inspect','operations') && ['قرارات معلقة',count(pendingApproval.length),'circle-check','violet',link('approvals'),'بانتظار اعتماد أو استلام'],
    !can('bookings','confirm','finance','reports','operations','approve','inspect') && ['الفروع المتاحة',count(branchOptions().length),'building-2','green', link(allowed('branches-tree')?'branches-tree':'overview'),'ضمن صلاحيات الحساب']
  ].filter(Boolean);
  const periodControl = `<nav class="erp-segment" aria-label="فترة لوحة القيادة">${[7,30,90].map(size=>`<a href="${routeHref('overview','',{days:size})}"${size===days?' aria-current="page"':''}>${count(size)} يومًا</a>`).join('')}</nav>`;
  const chartView = can('bookings','operations','reports','confirm') ? `<div class="erp-dashboard-charts">
    ${panel('حركة الحجوزات',bookingsChart(all,start,today,days),`<span class="erp-chart-header-caption">${esc(arDate(start,true))} — ${esc(arDate(today,true))}</span>`,'erp-line-panel')}
    ${panel('حالات الطلبات',statusChart(bookedPeriod),`<span class="erp-chart-header-caption">${count(bookedPeriod.length)} طلبًا</span>`,'erp-status-panel')}
  </div>` : '';
  const inbox = can('operations','inspect','approve') ? panel('المهام والقرارات',`<div class="erp-queue-summary">${[
    ['الأعمال المفتوحة',due.length,'tasks','clipboard-list','gold'],
    ['قرارات تنتظر الاعتماد',pendingApproval.length,'approvals','circle-check','green']
  ].filter(entry=>allowed(entry[2])).map(([title,n,routeName,glyph,tone])=>`<a href="${routeHref(routeName)}"><span class="erp-mini-icon ${tone}">${icon(glyph,19)}</span><span>${esc(title)}</span><strong>${count(n)}</strong>${icon('chevron-left',16)}</a>`).join('')}</div>
  ${due.length && allowed('tasks') ? `<div class="erp-upcoming-list">${due.slice(0,3).map(row=>`<a href="${routeHref('work',row.id)}"><span><strong>${esc(row.title)}</strong><small>${esc(row.booking_ref || bookingName(row.booking_id))}</small></span><time>${esc(displayDate(row.due_at))}</time></a>`).join('')}</div>` : ''}`,'','erp-queue-panel') : '';
  const upcomingPanel = can('bookings','operations','confirm') ? panel('المواعيد القادمة',upcomingList(upcoming.slice(0,4)),allowed('calendar')?jump('calendar','','التقويم','calendar','', 'erp-subtle'):'') : '';
  const quick = [
    ['branches-tree','المنشأة والفروع','building-2'],['resources','القاعات والموارد','package'],['accounts-users','المستخدمون والصلاحيات','users'],
    ['finance','الحسابات والمالية','wallet'],['audit','التدقيق','shield'],['sync','المزامنة','sync']
  ].filter(([routeName])=>allowed(routeName));
  return `<section class="erp-overview">
    <div class="erp-hero">
      <div class="erp-hero-copy"><div class="erp-hero-org"><i></i>${esc(org().display_name || 'صالة اللؤلؤة')}</div>
        <h1>${name ? `مرحبًا، ${esc(name)}` : 'لوحة القيادة'}</h1>
        <p>${esc(arDate(today))}<span>·</span>${esc(state.branch ? branchName(state.branch) : 'جميع الفروع')}</p>
        <div class="erp-hero-actions">${allowed('booking-new') ? jump('booking-new','','طلب حجز جديد','plus',{},'erp-gold') : ''}
          ${allowed('calendar') ? jump('calendar','','عرض التقويم','calendar-days',{},'erp-hero-secondary') : ''}
          ${!allowed('calendar') && allowed('reports') ? jump('reports','','التقارير','chart-bar',{},'erp-hero-secondary'):''}</div>
      </div>
    </div>
    <div class="erp-overview-title"><h2>ملخص الأداء</h2>${periodControl}</div>
    <div class="erp-kpis">${kpis.map(([title,value,glyph,tone,href,caption])=>`<a class="erp-kpi ${tone}" href="${esc(href)}">
      <div class="erp-kpi-top"><span class="erp-mini-icon">${icon(glyph,22)}</span>${icon('arrow-up-right',17)}</div><span>${esc(title)}</span><strong>${value}</strong><small>${esc(caption)}</small></a>`).join('')}</div>
    ${chartView}
    ${upcomingPanel || inbox ? `<div class="erp-dashboard-lower">${upcomingPanel}${inbox}</div>` : ''}
    ${can('bookings','confirm') ? panel('آخر الطلبات',bookingTable(ordered(all).slice(0,6)),jump('bookings','','جميع الحجوزات','chevron-left',{},'erp-subtle')) : ''}
    ${!chartView && quick.length ? panel('مساحات الإدارة',directory(quick)) : ''}
  </section>`;
}
function bookingsChart(rows, start, today, days) {
  const binCount = days === 7 ? 7 : days === 30 ? 6 : 9;
  const width = 660;
  const left = 38, right = 28, top = 14, baseline = 159;
  const plotWidth = width-left-right;
  const displayBins = Array.from({length:binCount},(_,index) => ({
    start:addDays(start,Math.floor(index*days/binCount)),
    end:index === binCount-1 ? today : addDays(start,Math.floor((index+1)*days/binCount)-1)
  }));
  const requested = displayBins.map(bin=>rows.filter(row=>{
    const day = localDay(row.created_at);
    return day >= bin.start && day <= bin.end;
  }).length);
  const confirmed = displayBins.map(bin=>rows.filter(row=>{
    const day = localDay(row.confirmed_at);
    return day && day >= bin.start && day <= bin.end;
  }).length);
  const maximum = Math.max(4,Math.ceil(Math.max(...requested,...confirmed)/4)*4);
  const coords = values => values.map((value,index)=>({x:Math.round(left+index*plotWidth/(binCount-1)),y:Math.round(baseline-(baseline-top)*value/maximum),value}));
  const main = coords(requested), secondary = coords(confirmed);
  const pointList = points => points.map(({x,y})=>`${x},${y}`).join(' ');
  const svg = `<svg class="erp-chart-svg" viewBox="0 0 ${width} 205" role="img" aria-label="طلبات الحجز والتأكيد بحسب تاريخ التسجيل والتأكيد" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="erp-chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c9270" stop-opacity=".21"/><stop offset="1" stop-color="#3c9270" stop-opacity=".012"/></linearGradient></defs>
    ${[0,1,2,3,4].map(value=>{const y = Math.round(baseline-(baseline-top)*value/4);return `<line x1="${left}" y1="${y}" x2="${width-right}" y2="${y}" class="erp-chart-line"/><text x="21" y="${y+4}" text-anchor="end" class="erp-chart-label">${count(maximum*value/4)}</text>`;}).join('')}
    <polygon fill="url(#erp-chart-fill)" points="${left},${baseline} ${pointList(main)} ${width-right},${baseline}"/>
    <polyline points="${pointList(main)}" class="erp-chart-main" fill="none"/>
    <polyline points="${pointList(secondary)}" class="erp-chart-secondary" fill="none"/>
    ${[main,secondary].map((points,series)=>points.map(({x,y,value},idx)=>`<circle cx="${x}" cy="${y}" r="4" class="erp-chart-point ${series ? 'secondary' : ''}"><title>${esc(arDate(displayBins[idx].start,true))} · ${count(value)} ${series?'مؤكد':'طلب'}</title></circle>`).join('')).join('')}
    ${displayBins.map((bin,index)=>`<text x="${main[index].x}" y="186" text-anchor="middle" class="erp-chart-label">${esc(arDate(bin.start,true))}</text>`).join('')}
  </svg>`;
  return `<div class="erp-chart-scroll" tabindex="0">${svg}</div><div class="erp-chart-legend"><span><i></i>طلبات مسجلة</span><span><i></i>تأكيدات</span></div><details class="erp-chart-values"><summary>القيم حسب الفترة</summary>${table(['بداية الفترة','طلبات','تأكيدات'],displayBins.map((bin,index)=>[esc(arDate(bin.start,true)),count(requested[index]),count(confirmed[index])]))}</details>`;
}
function statusChart(rows) {
  const allCounts = new Map();
  rows.forEach(row=>allCounts.set(row.state,(allCounts.get(row.state)||0)+1));
  let offset = 0;
  const radius = 45, circumference = 2*Math.PI*radius;
  const segments = [...allCounts].sort((a,b)=>b[1]-a[1]).map(([status,n])=>{
    const length = n/rows.length*circumference;
    const segment = {status,n,length,offset,color:statusStyles[status]||'#a8b1a8'};
    offset += length;
    return segment;
  });
  return `<div class="erp-status-chart"><div class="erp-donut" role="img" aria-label="${count(rows.length)} طلبًا">
    <svg viewBox="0 0 118 118" aria-hidden="true"><circle cx="59" cy="59" r="${radius}" class="erp-donut-base"/>
      ${segments.map(segment=>`<circle cx="59" cy="59" r="${radius}" stroke="${segment.color}" stroke-dasharray="${Math.max(0,segment.length-1.25)} ${circumference}" stroke-dashoffset="${-segment.offset}" transform="rotate(-90 59 59)"><title>${esc(label(segment.status))} ${count(segment.n)}</title></circle>`).join('')}
    </svg><div><strong>${count(rows.length)}</strong><span>إجمالي الطلبات</span></div></div>
    ${segments.length ? `<ul class="erp-status-legend">${segments.map(segment=>`<li><i style="background:${segment.color}"></i><span>${esc(label(segment.status))}</span><strong>${count(segment.n)}</strong></li>`).join('')}</ul>` : '<p class="erp-chart-empty">لا توجد طلبات في الفترة</p>'}</div>`;
}
function upcomingList(rows) {
  if (!rows.length) return empty('لا توجد مواعيد في الفترة','','calendar');
  return `<div class="erp-upcoming-list">${rows.map(row=>`<a href="${routeHref('booking',row.id)}"><span class="erp-calendar-square">${icon('calendar',19)}</span>
    <span><strong>${esc(row.hall_name || eventTitle(row.event_type))}</strong><small>${esc(row.customer_name || row.booking_ref)} · ${esc(row.branch_name || branchName(row.unit_id))}</small></span>
    <time>${esc(arDate(localDay(row.event_start_at),true))}<small>${esc(timeLabel(row.event_start_at))}</small></time>${badge(row.state)}</a>`).join('')}</div>`;
}
function bookingTable(rows) {
  return table(['مرجع الحجز','العميل','القاعة والفرع','الموعد','الحالة',''], rows.map(row=>[
    `${textLink('booking',row.id,row.booking_ref)}<small class="erp-tbl-small">${esc(channelLabel(row))}</small>`,
    txt(rowTitle(row),eventTitle(row.event_type)),txt(row.hall_name || '—',row.branch_name || branchName(row.unit_id)),
    esc(rowDate(row)),badge(row.state),
    jump('booking',row.id,'فتح','chevron-left',{},'erp-subtle')
  ]),{label:'الحجوزات والطلبات',empty:'لا توجد حجوزات مطابقة',icon:'calendar'});
}
function desk(route) {
  const rows = scoped('bookings');
  const today = localDay();
  const reviewed = rows.filter(row=>['UNDER_REVIEW','AWAITING_ALTERNATIVE'].includes(row.state));
  const holdsToday = activeHolds();
  const happening = bookingSort(rows.filter(row=>localDay(row.event_start_at) === today && ['ON_HOLD','CONFIRMED','IN_PROGRESS'].includes(row.state)),true);
  const dirs = [
    ['booking-new','تسجيل طلب','plus','إدخال طلب حضوري أو هاتفي'],
    ['booking-client','حساب العميل','users','البحث في الحسابات وربط الطلب'],
    ['availability','فحص إتاحة مورد','search','التحقق من السعة والفترة']
  ].filter(entry=>allowed(entry[0]));
  return pageHead('مكتب الاستقبال',{desc:arDate(today),actions:jump('booking-new','','طلب جديد','plus',{},'erp-primary')})+
    cards([['طلبات للمراجعة',count(reviewed.length),'clipboard-list','gold',link('bookings','',{state:'UNDER_REVIEW'})],
      ['احتفاظات سارية',count(holdsToday.length),'clock','green',link('holds')],['مواعيد اليوم',count(happening.length),'calendar-days','blue',link('calendar','',{day:today})]])+
    `<div class="erp-two">${panel('طلبات المراجعة',bookingTable(ordered(reviewed).slice(0,8)))}${panel('مواعيد اليوم',upcomingList(happening))}</div>`+
    panel('إجراءات الاستقبال',directory(dirs));
}
function bookings(route) {
  const rows = scoped('bookings');
  const filtered = queryRows(ordered(rows),route,{date:'event_start_at',search:row=>[row.booking_ref,row.customer_name,row.hall_name,row.event_type,row.branch_name,row.customer_phone],extra:[['source','source_channel']]});
  return pageHead('الحجوزات والطلبات',{desc:`${count(filtered.length)} سجلًا`,actions:jump('booking-new','','تسجيل طلب','plus',{},'erp-primary')})+
    panel('',filterBar(route,{status:filterStates(rows),period:true,extra:[['source','المصدر',pairOptions([...new Set(rows.map(row=>row.source_channel).filter(Boolean))])]]})+bookingTable(filtered));
}
function bookingDraftFields(route) {
  const row = get('bookings',route.id);
  const defaults = route.query;
  const day = defaults.get('day') || addDays(localDay(),1);
  const wanted = defaults.get('resource_id');
  const current = row?.resource_id || wanted || '';
  const resources = resourceOptions().filter(([id])=>['HALL','HALL_SECTION'].includes(get('items',id)?.item_kind));
  const resource = get('items',current);
  const client = session().modules?.customers?get('users',defaults.get('customer_user_id')):null;
  const meta=row?.policy_snapshot || {};
  const selected=new Map((meta.selected_extras||[]).map(x=>[x.id,x.quantity]));
  if(meta.selected_package) selected.set(meta.selected_package.id,meta.selected_package.quantity);
  const services=list('items').filter(x=>['SERVICE','AMENITY'].includes(x.item_kind)&&x.state==='ACTIVE');
  const serviceFields=services.map(x=>`<label class="erp-field" data-booking-service data-unit="${esc(x.unit_id)}"><span>${esc(x.name)} · ${esc(branchName(x.unit_id))}</span><input type="number" name="service_${esc(x.id)}" min="0" max="1000000" step="0.001" value="${esc(selected.get(x.id)||0)}"><small>الكمية (صفر = غير مختارة)</small></label>`).join('');
  const event = row?.event_type || 'WEDDING';
  const eventOptions = Object.entries(eventTypes);
  if (!Object.hasOwn(eventTypes,event)) eventOptions.push([event,event]);
  return select('resource_id','القاعة أو المورد',[option('اختر القاعة أو المورد'),...resources],current,{required:true})+
    select('event_type','نوع المناسبة',eventOptions,event,{required:true})+
    field('start','من',defaults.get('start') || (row ? localInput(row.event_start_at) : `${day}T17:00`),'datetime-local',{required:true})+
    field('end','إلى',defaults.get('end') || (row ? localInput(row.event_end_at) : `${day}T22:00`),'datetime-local',{required:true})+
    field('expected_guests','عدد الضيوف',row?.expected_guests || '','number',{required:true,min:1,step:1})+
    (row ? '' : select('source_channel','مصدر الطلب',pairOptions(session().modules?.customers?['DESK','PHONE','WEB']:['DESK','PHONE']),'DESK',{required:true}))+
    `<span class="erp-form-note erp-field-wide" data-erp-capacity>${resource?.capacity ? `السعة ${count(resource.capacity)} ضيف` : ''}</span>`+
    field('customer_name','اسم العميل',row?.customer_name || client?.display_name || '','text',{required:true,maxlength:160})+
    field('phone','الهاتف',row?.customer_phone || row?.phone || client?.phone_e164 || '','tel',{maxlength:30,dir:'ltr'})+
    field('email','البريد الإلكتروني',row?.customer_email || row?.email || client?.email_normalized || '','email',{maxlength:254,dir:'ltr'})+
    (client ? `<input type="hidden" name="customer_user_id" value="${esc(client.id)}">` : '')+
    `<div class="erp-field-wide"><strong>خدمات وتجهيزات المناسبة</strong><p class="erp-form-note">حدد كمية الخدمات المطلوبة من كتالوج الفرع. صفر يعني عدم الاختيار.</p></div>`+serviceFields+
    area('requirements','متطلبات خاصة (كل مطلب في سطر)',meta.requirements||'',{maxlength:3000})+
    area('note','ملاحظات المناسبة',row?.note || '',{maxlength:1500});
}
function filterBookingServices() {
  const form=document.querySelector('[data-erp-submit="booking-save"]'); if(!form)return;
  const unit=get('items',form.elements.resource_id?.value)?.unit_id;
  for(const field of form.querySelectorAll('[data-booking-service]')) {
    const visible=!!unit && (field.dataset.unit===unit || field.dataset.unit===org().id);
    field.hidden=!visible;field.querySelector('input').disabled=!visible;
  }
}
function bookingNew(route) {
  const row = route.id ? get('bookings',route.id) : null;
  if (route.id && (!row || row.state!=='DRAFT')) return missing(['bookings','الحجوزات']);
  return pageHead(row ? 'تعديل مسودة حجز' : 'تسجيل طلب حجز',{back:['bookings','الحجوزات'],actions:allowed('booking-client')?jump('booking-client',row?.id || '','اختيار حساب عميل','user-round'):''})+
    panel('بيانات الموعد والعميل',`<form class="erp-inline-form" data-erp-submit="booking-save" data-id="${esc(row?.id||'')}">
      ${formGrid(bookingDraftFields(route))}<div data-erp-message></div>
      <div class="erp-actions"><button type="submit" name="mode" value="${row ? 'edit' : 'submit'}" class="erp-btn erp-primary" data-server-online${state.online ? '' : ' hidden'}>${icon('check',17)}${row?'حفظ التعديل':'إرسال للمراجعة'}</button>
      ${row ? `<p data-server-offline${state.online ? ' hidden' : ''}>يمكن حفظ تعديلات هذه المسودة عند عودة الاتصال بالخادم.</p>` : `<button type="submit" name="mode" value="draft" class="erp-btn">${icon('file-text',17)}<span data-server-online${state.online ? '' : ' hidden'}>حفظ مسودة</span><span data-server-offline${state.online ? ' hidden' : ''}>حفظ مسودة على الجهاز</span></button>`}</div></form>`);
}
function bookingClient(route) {
  const bookingRow = get('bookings',route.id);
  const users = list('users').filter(row=>row.state==='ACTIVE');
  const filtered = queryRows(users,route,{search:row=>[row.display_name,row.email_normalized,row.phone_e164]});
  return pageHead('حساب العميل',{back:['bookings','الحجوزات'],desc:bookingRow ? bookingRow.booking_ref : '',actions:allowed('account-user')?jump('account-user','','دعوة مستخدم','plus'):''})+
    panel('البحث في الحسابات',filterBar(route,{placeholder:'الاسم أو البريد أو الهاتف'})+table(['الاسم','البريد الإلكتروني','الهاتف',''],filtered.map(row=>[
      txt(row.display_name),ident(row.email_normalized),ident(row.phone_e164),
      bookingRow ? action('link-client','ربط بالحجز',bookingRow.id,'user-round','',{'user':row.id}) :
        jump('booking-new','','تسجيل طلب له','plus',{customer_user_id:row.id})
    ]),{empty:'لا توجد حسابات مطابقة',icon:'users'}));
}
function liveBlock(row) {
  return row.state === 'ACTIVE' && (!row.expires_at || rawTime(row.expires_at) > Date.now());
}
const activeHolds = () => scoped('blocks').filter(row=>row.block_kind==='HOLD' && liveBlock(row));
function calendar(route) {
  const selected = route.query.get('day');
  const day = /^\d{4}-\d{2}-\d{2}$/.test(selected || '') && !isNaN(rawTime(selected)) ? selected : localDay();
  const days = Array.from({length:7},(_,index)=>addDays(day,index));
  const halls = scoped('items').filter(row=>['HALL','HALL_SECTION','EXCLUSIVE_ASSET'].includes(row.item_kind) && row.state === 'ACTIVE');
  const blocks = scoped('blocks').filter(row=>liveBlock(row) && calendarKinds.includes(row.block_kind));
  return pageHead('تقويم القاعات',{actions:(allowed('availability')?jump('availability','','فحص الإتاحة','search'): '')+
    (can('operations')?action('block','حظر فترة','','calendar','erp-primary'):'')})+
    panel('',`<div class="erp-calendar-head"><div><strong>${esc(arDate(day,true))}</strong> <span>إلى</span> <strong>${esc(arDate(days.at(-1),true))}</strong></div>
      <div class="erp-actions">${jump('calendar','','السابق','chevron-right',{day:addDays(day,-7)})}
        <input type="date" aria-label="تاريخ بداية التقويم" data-erp-calendar-day value="${esc(day)}">
        ${jump('calendar','','التالي','chevron-left',{day:addDays(day,7)})}${jump('calendar','','اليوم','','','erp-subtle')}</div></div>
      ${halls.length ? `<div class="erp-calendar-scroll" tabindex="0" role="region" aria-label="جدول أسبوع القاعات"><div class="erp-calendar-grid">
        <div class="erp-cal-top">المورد</div>${days.map(date=>`<div class="erp-cal-top ${date===localDay()?'today':''}"><span>${esc(arWeekday(date))}</span><strong>${esc(arDate(date,true))}</strong></div>`).join('')}
        ${halls.map(hall=>`<div class="erp-cal-resource"><strong>${esc(hall.name)}</strong><small>${esc(branchName(hall.unit_id))}</small></div>${days.map(date=>{
          const entries = ordered(blocks.filter(block=>block.resource_id===hall.id && localDay(block.busy_from || block.use_from) <= date && localDay(block.busy_to || block.use_to) >= date),'use_from',true);
          return `<div class="erp-cal-slot">${entries.length ? entries.map(block=>{
            const row = get('bookings',block.booking_id);
            const text = row?.customer_name || row?.booking_ref || block.reason_code || label(block.block_kind);
            const href = row ? routeHref('booking',row.id) : routeHref('blackouts','',{q:hall.name});
            return `<a class="erp-cal-entry ${calendarColor[block.block_kind] || 'neutral'}" href="${href}"><time>${esc(timeLabel(block.use_from))}–${esc(timeLabel(block.use_to))}</time><strong>${esc(text)}</strong><small>${esc(label(block.block_kind))}</small></a>`;
          }).join('') : allowed('booking-new') && ['HALL','HALL_SECTION'].includes(hall.item_kind)? `<a class="erp-cal-free" href="${routeHref('booking-new','',{resource_id:hall.id,day:date})}" aria-label="طلب جديد في ${esc(hall.name)} ${esc(arDate(date,true))}">${icon('plus',15)}</a>` : ''}</div>`;
        }).join('')}`).join('')}</div></div>` : empty('لا توجد قاعات أو موارد نشطة في الفرع','','calendar')}
      <div class="erp-calendar-legend">${['CONFIRMED','ON_HOLD','BLACKOUT','ALTERNATIVE','REQUEST'].map(status=>badge(status)).join('')}</div>`);
}
function availability(route) {
  const day = localDay();
  return pageHead('التحقق من الإتاحة',{back:['calendar','تقويم القاعات']})+
    panel('بيانات الفترة',`<form class="erp-inline-form" data-erp-submit="availability">${formGrid(
      select('resource_id','القاعة أو المورد',[option('اختر القاعة أو المورد'),...resourceOptions()],route.query.get('resource_id'),{required:true,wide:true})+
      field('start','من',route.query.get('start') || `${day}T17:00`,'datetime-local',{required:true})+
      field('end','إلى',route.query.get('end') || `${day}T22:00`,'datetime-local',{required:true})+
      field('expected_guests','عدد الضيوف','','number',{min:1,step:1})+
      `<span class="erp-form-note" data-erp-capacity></span>`)}<div data-erp-message></div>
      <div class="erp-actions"><button class="erp-btn erp-primary" type="submit">${icon('search',17)} فحص الإتاحة</button></div></form>`);
}
function booking(route) {
  const row = get('bookings',route.id);
  if (!row) return missing(['bookings','الحجوزات']);
  const blocks = list('blocks').filter(item=>item.booking_id === row.id);
  const docs = list('documents').filter(item=>item.booking_id === row.id);
  const ops = list('operations').filter(item=>item.booking_id === row.id);
  const visits = [['created_at','تسجيل الطلب'],['submitted_at','إرسال للمراجعة'],['first_reviewed_at','بدء المراجعة'],['qualified_at','تأهيل الطلب'],
    ['confirmed_at','تأكيد الموعد'],['started_at','بدء المناسبة'],['closed_at','إقفال المناسبة'],['cancelled_at','إلغاء الحجز']].filter(([key])=>row[key]);
  const controls = [];
  if (can('bookings')) {
    if (row.state==='DRAFT') {
      controls.push(jump('booking-new',row.id,'تعديل المسودة','pencil'),action('booking-state','إرسال للمراجعة',row.id,'check','erp-primary',{command:'submit'}));
    }
    if (recentStates.includes(row.state)) {
      if (row.state==='UNDER_REVIEW') controls.push(action('booking-state','إثبات المراجعة',row.id,'clipboard-list','',{command:'review'}));
      if (row.state!=='ON_HOLD') controls.push(action('booking-time','اقتراح بديل',row.id,'calendar','',{command:'alternative'}));
      if (row.state==='UNDER_REVIEW' || (row.state==='AWAITING_ALTERNATIVE' && row.policy_snapshot?.alternative?.status==='ACCEPTED')) controls.push(action('booking-state','احتفاظ',row.id,'clock','erp-primary',{command:'hold'}));
      if (['UNDER_REVIEW','AWAITING_ALTERNATIVE'].includes(row.state)) controls.push(action('booking-state','تسجيل تعذر',row.id,'x','',{command:'unavailable'}));
      if (row.state==='AWAITING_ALTERNATIVE' && row.policy_snapshot?.alternative?.status!=='ACCEPTED') controls.push(action('booking-answer','تسجيل رد العميل',row.id,'check'));
      if (row.state==='ON_HOLD') controls.push(action('booking-state','تحرير الاحتفاظ',row.id,'clock','',{command:'release'}));
    }
  }
  if (openStates.includes(row.state) && (can('bookings') || (can('confirm') && ['ON_HOLD','CONFIRMED'].includes(row.state)))) controls.push(jump('booking-change',row.id,'النقل والإلغاء','calendar'));
  if (row.state === 'ON_HOLD' && can('confirm')) controls.unshift(action('booking-state','تأكيد الحجز',row.id,'check','erp-primary',{command:'confirm'}));
  if (row.state === 'CONFIRMED' && can('operations')) controls.push(action('booking-state','بدء المناسبة',row.id,'play','erp-primary',{command:'start'}));
  if (row.state === 'IN_PROGRESS' && can('operations')) controls.push(jump('event-close',row.id,'إقفال المناسبة','check'));
  return pageHead(row.booking_ref,{desc:`${row.hall_name || ''} · ${row.branch_name || branchName(row.unit_id)}`,tag:badge(row.state),back:['bookings','الحجوزات'],actions:printLink('booking',row.id)})+
    (controls.length ? `<div class="erp-record-actions">${controls.join('')}</div>` : '')+
    `<div class="erp-two">${panel('بيانات المناسبة',details([
      ['نوع المناسبة',esc(eventTitle(row.event_type))],['عدد الضيوف',count(row.expected_guests)],['موعد البداية',esc(rowDate(row))],['نهاية الموعد',esc(displayDate(row.event_end_at,true))],
      ['اسم العميل',esc(rowTitle(row))],['الهاتف',ident(row.customer_phone || row.phone)],['البريد الإلكتروني',ident(row.customer_email || row.email)],
      ['المصدر',esc(channelLabel(row))],['مسؤول المراجعة',esc(userName(row.owner_user_id))],['العربون المطلوب',esc(money(row.deposit_required,row.deposit_currency))],
      ...(row.policy_snapshot?.selected_package ? [['الباقة',esc(row.policy_snapshot.selected_package.name)]] : []),
      ...((row.policy_snapshot?.selected_extras || []).map(x=>['خدمة',esc(`${x.name} × ${x.quantity || 1}`)])),
      ...(row.policy_snapshot?.requirements ? [['متطلبات التنفيذ',esc(row.policy_snapshot.requirements)]] : []),
      ...(row.note ? [['ملاحظات',esc(row.note)]] : [])
    ]),(can('bookings','users') && !row.customer_user_id && allowed('booking-client')) ? jump('booking-client',row.id,'ربط حساب','user-round') : '')}
    ${panel('تاريخ الحجز',visits.length ? `<ol class="erp-timeline">${visits.map(([key,title])=>`<li><i></i><div><strong>${esc(title)}</strong><time>${esc(displayDate(row[key],true))}</time></div></li>`).join('')}</ol>` : empty('لا توجد مراحل مسجلة'))}</div>`+
    panel('الفترات والتخصيصات',blockTable(blocks))+
    (can('documents','finance') ? panel('وثائق الحجز',documentTable(ordered(docs)),can('documents')?jump('quote','','إعداد عرض سعر','plus',{booking_id:row.id}):'') : '')+
    (can('finance') ? panel('الحركات المالية',table(['المرجع','الحركة','المبلغ','الحالة'],ordered(ops).map(op=>[
      textLink('ledger','',op.external_reference || op.operation_key?.slice(0,14) || op.id.slice(0,8),{operation_id:op.id}),esc(label(op.op_kind)),
      esc(money(op.settlement_amount,currency(op))),badge(op.state)
    ]),{empty:'لا توجد حركات مالية'}),jump('receipts','','تسجيل قبض','plus',{booking_id:row.id})) : '')+
    (can('operations')?panel('تشغيل المناسبة',directory([['event','فتح ملف المناسبة','clipboard-list']]).replace(routeHref('event'),routeHref('event',row.id))):'')+
    attachmentPanel('booking',row.id,can('bookings'));
}
function blockTable(rows, controls = false, holdControls = false) {
  return table(['المورد','الفترة','نوع التخصيص','الحالة',...(holdControls ? ['نهاية الاحتفاظ'] : []), 'الحجز / الإجراء'],rows.map(row=>[
    txt(row.hall_name || get('items',row.resource_id)?.name || '—',branchName(row.unit_id)),
    txt(displayDate(row.use_from,true),displayDate(row.use_to,true)),esc(label(row.block_kind)),
    badge(row.state==='ACTIVE' && !liveBlock(row)?'EXPIRED':row.state),
    ...(holdControls ? [esc(displayDate(row.expires_at,true))] : []),
    row.booking_id && allowed('booking') ? textLink('booking',row.booking_id,bookingName(row.booking_id)) :
      controls && row.block_kind==='BLACKOUT' && liveBlock(row) ? action('unblock','تحرير الفترة',row.id,'x') : esc(row.reason_code || '—')
  ]),{empty:'لا توجد تخصيصات مطابقة',icon:'calendar'});
}
function holds(route) {
  const rows = scoped('blocks').filter(row=>row.block_kind==='HOLD').map(row=>({...row,state:row.state==='ACTIVE'&&!liveBlock(row)?'EXPIRED':row.state}));
  const filtered = queryRows(ordered(rows,'expires_at',true),route,{date:'expires_at',search:row=>[row.hall_name,bookingName(row.booking_id),branchName(row.unit_id)]});
  return pageHead('الاحتفاظات المؤقتة',{desc:`${count(activeHolds().length)} احتفاظًا ساريًا`})+
    panel('',filterBar(route,{period:true,status:filterStates(rows),placeholder:'مرجع الحجز أو المورد'})+blockTable(filtered,false,true));
}
function bookingChange(route) {
  const row = get('bookings',route.id);
  if (!row) return missing(['bookings','الحجوزات']);
  const available = ['ON_HOLD','CONFIRMED'].includes(row.state);
  return pageHead('تعديل الموعد والإلغاء',{desc:row.booking_ref,tag:badge(row.state),back:['booking','ملف الحجز',row.id]})+
    panel('الموعد الحالي',details([['القاعة',esc(row.hall_name)],['البدء',esc(rowDate(row))],['النهاية',esc(displayDate(row.event_end_at,true))]]))+
    panel('الإجراءات المتاحة',openStates.includes(row.state) ? `<div class="erp-record-actions">
      ${available && can('confirm') ? action('booking-time','نقل الموعد',row.id,'calendar','erp-primary',{command:'move'}) : ''}
      ${row.state !== 'IN_PROGRESS' && can('bookings') ? action('booking-state','إلغاء الحجز',row.id,'x','erp-danger',{command:'cancel'}) : ''}
    </div>` : empty('الحجز في حالة نهائية'));
}
function blackouts(route) {
  const rows = scoped('blocks').filter(row=>row.block_kind==='BLACKOUT');
  const filtered = queryRows(ordered(rows,'use_from'),route,{date:'use_from',search:row=>[row.hall_name,row.reason_code,branchName(row.unit_id)]});
  return pageHead('حظر القاعات والصيانة',{actions:can('operations')?action('block','إضافة حظر','','plus','erp-primary'):''})+
    panel('',filterBar(route,{period:true,status:filterStates(rows)})+blockTable(filtered,can('operations')));
}

const kinds = {quote:'QUOTE',contract:'CONTRACT',invoice:'INVOICE'};
function documentTable(rows) {
  return table(['رقم الوثيقة','النوع','الحجز','الإصدار','القيمة','الحالة',''],rows.map(row=>[
    textLink('document',row.id,row.document_no || 'مسودة'),esc(label(row.doc_kind)),row.booking_id ? textLink('booking',row.booking_id,row.booking_ref || bookingName(row.booking_id)):'—',
    count(row.revision_no || 1),esc(money(row.total_amount,row.currency_code)),badge(row.state),
    jump('document',row.id,'فتح','chevron-left',{},'erp-subtle')
  ]),{empty:'لا توجد وثائق مطابقة',icon:'file-text'});
}
function documents(route) {
  const rows = scoped('documents');
  return pageHead('سجل الوثائق',{desc:`${count(rows.length)} وثيقة`,actions:action('doc-new','إنشاء وثيقة','','plus','erp-primary')})+
    panel('',filterBar(route,{status:filterStates(rows),period:true,extra:[['kind','نوع الوثيقة',pairOptions([...new Set(rows.map(r=>r.doc_kind))])]]})+
      documentTable(queryRows(ordered(rows),route,{date:'created_at',extra:[['kind','doc_kind']],search:r=>[r.document_no,r.booking_ref,label(r.doc_kind),r.branch_name]})));
}
function documentKind(route) {
  const kind = kinds[route.name];
  const rows = scoped('documents').filter(row=>row.doc_kind===kind);
  const filtered = queryRows(ordered(rows),route,{date:'created_at',search:r=>[r.document_no,r.booking_ref,r.branch_name]});
  return pageHead(localScreens[route.name][0],{actions:action('doc-new',`إعداد ${label(kind)}`,'','plus','erp-primary',{kind,booking:route.query.get('booking_id') || ''})})+
    panel('',filterBar(route,{period:true,status:filterStates(rows),placeholder:'رقم الوثيقة أو الحجز'})+documentTable(filtered));
}
function documentView(route) {
  const row = get('documents',route.id);
  if (!row) return missing(['documents','سجل الوثائق']);
  const lines = ordered(list('documentLines').filter(line=>line.document_id === row.id),'line_no',true);
  const decisions = list('approvals').filter(item=>item.target_document_id===row.id);
  const tools = [];
  if (row.state==='DRAFT' && can('documents')) tools.push(action('doc-edit','تعديل البنود',row.id,'pencil'),action('doc-issue','إصدار الوثيقة',row.id,'check','erp-primary'));
  if (row.state==='ISSUED' && ['QUOTE','CONTRACT'].includes(row.doc_kind) && can('documents')) {
    if (!decisions.some(item=>item.state==='APPROVED')) tools.push(action('doc-accept','إثبات الموافقة',row.id,'check','erp-primary'));
    tools.push(action('doc-revise','إنشاء إصدار بديل',row.id,'file-text'));
  }
  return pageHead(row.document_no || 'مسودة وثيقة',{desc:label(row.doc_kind),tag:badge(row.state),back:['documents','سجل الوثائق'],actions:printLink('document',row.id)})+
    (tools.length ? `<div class="erp-record-actions">${tools.join('')}</div>` : '')+
    panel('البيانات المعتمدة',details([
      ['الحجز',row.booking_id?textLink('booking',row.booking_id,row.booking_ref||bookingName(row.booking_id)):'—'],['الفرع',esc(branchName(row.unit_id))],
      ['النسخة',count(row.revision_no || 1)],['الإجمالي',esc(money(row.total_amount,row.currency_code))],['تاريخ الإصدار',esc(displayDate(row.issued_at,true))],
      ['الاستحقاق',esc(displayDate(row.due_at,true))],['العميل',esc(row.party_snapshot?.customer_name || row.party_snapshot?.name || get('bookings',row.booking_id)?.customer_name || '—')],
      ['الوثيقة السابقة',row.previous_doc_id ? textLink('document',row.previous_doc_id,get('documents',row.previous_doc_id)?.document_no || 'معاينة السابق') : '—'],
      ['الشروط',esc(typeof row.terms_snapshot === 'string' ? row.terms_snapshot : row.terms_snapshot?.terms || row.terms_snapshot?.text || '—')]
    ]),row.series_id ? jump('revisions','','الإصدارات','file-text',{series:row.series_id}) : '')+
    panel('بنود الوثيقة',table(['م','الوصف','الكمية','سعر الوحدة','القيمة'],lines.map(line=>[
      count(line.line_no),esc(line.description_snapshot),count(line.quantity),esc(money(line.unit_price,row.currency_code)),esc(money(line.net_amount,row.currency_code))
    ]),{empty:'لا توجد بنود مسجلة'}))+
    (decisions.length ? panel('قرارات الوثيقة',table(['نوع القرار','المقرر','الحالة'],decisions.map(item=>[
      textLink('approval',item.id,label(item.decision_kind)),esc(userName(item.decided_by_user_id)),badge(item.state)
    ]))) : '')+attachmentPanel('document',row.id,can('documents'));
}
function revisions(route) {
  const series = route.query.get('series');
  const docs = scoped('documents');
  const rows = docs.filter(row=>series ? row.series_id===series : Number(row.revision_no)>1 || docs.some(item=>item.previous_doc_id===row.id));
  return pageHead('إصدارات الوثائق',{back:['documents','سجل الوثائق']})+
    panel('',filterBar(route,{status:filterStates(rows),placeholder:'رقم الوثيقة أو مرجع الحجز'})+
      documentTable(queryRows(ordered(rows),route,{search:row=>[row.document_no,row.booking_ref,label(row.doc_kind)]})));
}

const bookingActions = {
  submit:['إرسال للمراجعة',false],review:['إثبات مراجعة الطلب',false],hold:['احتفاظ مؤقت بالموعد',false],confirm:['تأكيد الحجز',false],
  release:['تحرير الاحتفاظ',true],unavailable:['تسجيل تعذر الموعد',true],cancel:['إلغاء الحجز',true],start:['بدء المناسبة',false]
};
function bookingAction(button) {
  const row = get('bookings',button.dataset.id);
  const command = button.dataset.command;
  const spec = bookingActions[command];
  if (!spec || !row) return;
  let fields = spec[1] ? reasonField() : '';
  if (command === 'review') fields = area('note','ملاحظة المراجعة','',{maxlength:700});
  if (command === 'confirm') fields = `<p class="erp-field-wide erp-confirm-copy">${esc(row.booking_ref)} · ${esc(row.hall_name)} · ${esc(rowDate(row))}</p>`;
  transaction(`booking.${command}`,row,spec[0],fields,v=>v,()=>go('booking',row.id));
}
function bookingTime(button) {
  const row = get('bookings',button.dataset.id);
  const command = button.dataset.command;
  if (!row || !['move','alternative'].includes(command)) return;
  const title = command === 'move' ? 'نقل الموعد' : 'اقتراح موعد بديل';
  transaction(`booking.${command}`,row,title,select('resource_id','المورد',resourceOptions({all:true}),row.resource_id,{wide:true,required:true})+
    field('start','بداية الفترة',localInput(row.event_start_at),'datetime-local',{required:true})+
    field('end','نهاية الفترة',localInput(row.event_end_at),'datetime-local',{required:true})+(command==='move'&&row.state==='CONFIRMED'&&(!row.customer_user_id||!session().modules?.customers)?check('customer_consent','تم توثيق موافقة العميل خارج البوابة',false):'')+reasonField(),v=>({...v,customer_consent:v.customer_consent==='1'}),()=>go('booking',row.id));
}
function bookingAnswer(button) {
  const row = get('bookings',button.dataset.id);
  if (!row) return;
  const active = list('blocks').filter(item=>item.booking_id===row.id && item.block_kind==='ALTERNATIVE' && liveBlock(item));
  transaction('booking.respond',row,'تسجيل رد العميل',
    (active.length ? select('alternative_id','الموعد البديل',active.map(item=>[item.id,`${item.hall_name || ''} · ${displayDate(item.use_from,true)}`]),active[0].id,{required:true}) : '')+
    select('response','قرار العميل',[['accept','قبول البديل'],['reject','رفض البديل']],'accept',{required:true})+area('note','ملاحظات الرد','',{maxlength:700}),
    (v)=>v,()=>go('booking',row.id));
}
function documentEditor(button, edit = false) {
  const row = edit ? get('documents',button.dataset.id) : null;
  const presetBook = row?.booking_id || button.dataset.booking || '';
  const presetKind = row?.doc_kind || button.dataset.kind || 'QUOTE';
  const documents = list('documents').filter(item=>item.state==='ISSUED' && ['QUOTE','CONTRACT'].includes(item.doc_kind) && (!presetBook || item.booking_id===presetBook));
  const lines = list('documentLines').filter(line=>line.document_id === row?.id);
  transaction(edit?'document.edit':'document.create',row, edit?'حفظ المسودة':'حفظ مسودة وثيقة',
    (edit ? '' : select('booking_id','الحجز',[option('اختر حجزًا'),...bookingOptions()],presetBook,{required:true})+
      select('doc_kind','نوع الوثيقة',pairOptions(['QUOTE','CONTRACT','INVOICE']),presetKind,{required:true})+
      select('related_doc_id','وثيقة المصدر',[option('يحدد من الحجز عند الإصدار'),...documents.map(item=>[item.id,`${item.document_no} · ${item.booking_ref || bookingName(item.booking_id)}`])],'',{wide:true}))+
    field('due_at','موعد الاستحقاق',row?.due_at ? localInput(row.due_at) : '','datetime-local')+
    lineEditor('doc',lines)+area('terms','الشروط',row?.terms_snapshot?.terms || row?.terms_snapshot?.text || '',{maxlength:3000}),
    (v,form)=>({...(edit ? {} : {booking_id:v.booking_id,doc_kind:v.doc_kind,related_doc_id:v.related_doc_id}),
      due_at:v.due_at,terms:v.terms,lines:collectLines(form)}),
    result=>go('document',result.id || row?.id || ''));
}
const localActions = {
  block() {transaction('calendar.block',null,'إضافة حظر',select('resource_id','المورد',[option('اختر موردًا'),...resourceOptions()],'',{required:true,wide:true})+
    field('start','من',`${localDay()}T08:00`,'datetime-local',{required:true})+field('end','إلى',`${localDay()}T15:00`,'datetime-local',{required:true})+reasonField(),v=>v);},
  unblock(button) { const row = get('blocks',button.dataset.id); if(row) transaction('calendar.release',row,'تحرير الفترة',reasonField('',false)); },
  'booking-state':bookingAction,'booking-time':bookingTime,'booking-answer':bookingAnswer,
  'link-client'(button) {const row = get('bookings',button.dataset.id);if (row) transaction('booking.linkClient',row,'ربط حساب العميل',
    `<p class="erp-field-wide erp-confirm-copy">${esc(userName(button.dataset.user))} · ${esc(row.booking_ref)}</p>`,
    ()=>({customer_user_id:button.dataset.user}),()=>go('booking',row.id));},
  'doc-new':button=>documentEditor(button),'doc-edit':button=>documentEditor(button,true),
  'doc-issue'(button) {const row = get('documents',button.dataset.id); if(row) transaction('document.issue',row,'إصدار الوثيقة',
    `<p class="erp-field-wide erp-confirm-copy">${esc(label(row.doc_kind))} · ${esc(money(row.total_amount,row.currency_code))}</p>`);},
  'doc-accept'(button) {const row = get('documents',button.dataset.id); if(row) transaction('document.accept',row,'إثبات الموافقة',area('note','دليل الموافقة','',{maxlength:700}));},
  'doc-revise'(button) {const row = get('documents',button.dataset.id); if(row) transaction('document.revise',row,'إنشاء إصدار بديل',reasonField(),v=>v,r=>go('document',r.id));}
};
export const registeredAdminActions = [...new Set([...Object.keys(localActions),...Object.keys(screenActions),'toggle-nav','attach','log-out'])];
const localSubmits = {
  async 'booking-save'(values, form, submitter) {
    const row = get('bookings',form.dataset.id);
    if (values.start >= values.end) throw new Error('يلزم أن تكون نهاية الفترة بعد بدايتها.');
    const mode = submitter?.value || 'draft';
    const {mode:_, ...payload} = values;
    payload.expected_guests = payload.expected_guests ? Number(payload.expected_guests) : undefined;
    payload.extras=Object.entries(payload).filter(([k,v])=>k.startsWith('service_')&&Number(v)>0).map(([k,v])=>({item_id:k.slice(8),quantity:v}));
    for(const k of Object.keys(payload)) if(k.startsWith('service_')) delete payload[k];
    payload.package_id=null;
    payload.draft = mode!=='submit';
    if (state.online === false) {
      if (!session().user?.id || !org().id || row) throw new Error('يتطلب تعديل السجل اتصالًا بالخادم.');
      await saveDraft(session().user.id,org().id,eventTitle(payload.event_type),payload);
      notify('حُفظت مسودة الحجز على الجهاز.');
      go('sync');
      return;
    }
    const command=row?'booking.edit':'booking.create';
    const result = await act(command,payload,row,formCommandId(form,command,payload,row));
    go('booking',result.id || row?.id);
  },
  async availability(values,form,submitter,message) {
    if (values.start >= values.end) throw new Error('يلزم أن تكون نهاية الفترة بعد بدايتها.');
    const result = await api('availability',{query:values});
    const open = result.available === true;
    const capacity = result.capacity ?? result.max_guests;
    const extra = capacity ? ` · سعة المورد ${count(capacity)} ضيف` : '';
    message.innerHTML = alertBox(open ? `الفترة متاحة${extra}` : (result.message || result.reason || 'الفترة غير متاحة'),open?'success':'warning')+
      (open && allowed('booking-new') ? jump('booking-new','','تسجيل طلب لهذه الفترة','plus',
        {resource_id:values.resource_id,start:values.start,end:values.end},'erp-primary') : '');
  }
};
