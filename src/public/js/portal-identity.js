import {
    esc, attr, icon, state, go, link, htmlLink, api, act, rows, currentUser, accountRoute, clientRoutes, orgName, nameOf,
    field, check, hidden, form, panel, pageHead, routeBtn, actionBtn, iconBtn, empty, status, dt, dataList, rowCard, settingLinks,
    showSheet, setMessage, notify, isOnline
} from './portal-common.js';
import {itemPhoto} from './portal-common.js';

const returnRoutes = new Set([...clientRoutes,'modular','context','profile','security','sessions','notification-prefs','notifications']);
const signedRoutes = new Set(['context','profile','security','sessions','notification-prefs','notifications']);
const loginTitles = {staff:'دخول لوحة الإدارة',supplier:'دخول الموردين',customer:'دخول عملاء المنشأة'};
const notificationTitles = {BOOKING_CONFIRMED:'تأكيد حجز',BOOKING_ALTERNATIVES:'مواعيد بديلة',BOOKING_REQUESTED:'طلب حجز جديد',DOCUMENT_ISSUED:'صدور مستند',PAYMENT_POSTED:'ترحيل دفعة',SUPPLIER_PAYOUT_CONFIRMED:'تأكيد صرف مستحقات',WORK_ASSIGNED:'أمر عمل جديد'};
let pendingTotp = null;
let revealCredentials = false;

export function returnFromLogin(route) {
    const query=route.query || new URLSearchParams();
    const next=query.get('next');
    if (!returnRoutes.has(next)) return {name:accountRoute(),id:'',query:{}};
    if (clientRoutes.includes(next) && state.session?.supplier && !state.session.staff) return {name:'supplier',id:'',query:{}};
    const out={};
    for(const key of ['date','period','guests','package','extra']) {
        const value=query.get(key);
        if (value && value.length<=90) out[key]=value;
    }
    const target=query.get('target') || '';
    return {name:next,id:/^[0-9a-f]{32}$/i.test(target) ? target : '',query:out};
}
function continueLogin(route) {
    if (state.session.mustChangePassword) {go('security','',route.query.get('next')==='modular'?{next:'modular'}:{});return;}
    const next=returnFromLogin(route);
    go(next.name,next.id,next.query);
}
function keepQuery(route,keys=['next','target','date','period','guests','package','extra','mode']) {
    return Object.fromEntries(keys.flatMap(key=>route.query.has(key) ? [[key,route.query.get(key)]] : []));
}
const authEmail = (value='')=>field('اسم المستخدم','email',{type:'text',value,required:true,placeholder:'username',autocomplete:'username',max:254,full:true});
const authPassword = (name='password',label='كلمة المرور',create=false)=>field(label,name,{type:'password',required:true,autocomplete:create ? 'new-password' : 'current-password',min:create ? 12 : null,max:500,full:true,hint:create ? '١٢ حرفًا على الأقل.' : ''});
const authCode = (label='رمز المصادقة')=>field(label,'code',{type:'text',required:true,autocomplete:'one-time-code',max:40,full:true,placeholder:'أدخل الرمز'});
const modeOf = route=>Object.hasOwn(loginTitles,route.query.get('mode')) ? route.query.get('mode') : clientRoutes.includes(route.query.get('next'))?'customer':'staff';
const ownRecords = () => rows('authRecords').filter(row=>!row.user_id || row.user_id===currentUser()?.id);
const personName = () => currentUser()?.display_name || '';
const isTwoFactorEnabled = () => Boolean(state.session?.totpEnabled) || ownRecords().some(row=>row.credential_kind==='TOTP' && row.state==='ACTIVE');

function authCard({title,subtitle='',body,route='login',photo='',glyph='lock'}) {
    const internal=!state.session.modules?.customers || (state.route?.name==='login' && modeOf(state.route)!=='customer') || state.session.mustChangePassword;
    const logo=state.session.org?.public_contact?.logo;
    return `<div class="p-wrap p-page p-auth-page"><div class="p-auth-card"><div class="p-auth-content"><a class="p-back" href="${htmlLink(internal?'login':route,'',internal?{mode:'staff'}:{})}">${icon('chevron-right',16)}${!internal&&route==='home' ? 'الرئيسية' : 'تسجيل الدخول'}</a><div class="p-auth-icon">${icon(glyph,24)}</div><h1>${esc(title)}</h1>${subtitle ? `<p class="p-auth-intro">${esc(subtitle)}</p>` : ''}${body}</div><div class="p-auth-photo${internal?' p-auth-internal':''}">${internal?`<div class="p-internal-identity">${logo?`<img src="${attr(logo)}" alt="شعار المنشأة">`:icon('building',64)}<strong>${esc(orgName())}</strong><small>إدارة المنشأة والفروع والقاعات</small></div>`:`<img src="${attr(itemPhoto({photo:photo || 'assets/royal.webp'}))}" alt="" width="850" height="900"><span>${esc(orgName())}</span>`}</div></div></div>`;
}
function login(route) {
    const mode=modeOf(route);
    const contextLink=routeBtn(accountRoute(),'فتح مساحة العمل','arrow-left','primary');
    const loggedIn=currentUser();
    const title=loginTitles[mode] || 'تسجيل الدخول';
    if (loggedIn) {
        const next=returnFromLogin(route);
        const nextLink=routeBtn(next.name,'المتابعة','arrow-left','primary',next.id,next.query);
        return authCard({title:'مرحبًا '+personName(),subtitle:'حسابك متصل بمراسيم.',route:'home',glyph:'user',body:`<div class="p-form-actions">${actionBtn('logout','تسجيل الخروج','log-out','secondary')}${returnRoutes.has(route.query.get('next')) ? nextLink : contextLink}</div>`});
    }
    const demo=state.session?.demo ? `<details class="p-demo-credentials"${revealCredentials?' open':''}><summary>حسابات التجربة</summary><div class="p-demo-users">${[['admin','الإدارة'],['client','العميل'],['supplier','المورد'],['finance','المالية'],['reviewer','المراجع']].map(([role,label])=>actionBtn('fill-demo',label,'','secondary',{role})).join('')}</div><small>كلمة المرور المشتركة <b dir="ltr">Mrasim-demo-2026!</b></small></details>` : '';
    const navigation=(state.session.branchExternalEnrollment?`<a href="${htmlLink('branch-external-redeem','',{mode})}">تفعيل وصول بإذن المنشأة</a>`:(mode==='customer' && state.session.modules?.customers ? `<a href="${htmlLink('signup','',keepQuery(route))}">إنشاء حساب جديد</a>` : ''))+(mode!=='staff'?`<a href="${htmlLink('login','',{mode:'staff'})}">دخول الإدارة</a>`:'')+(mode!=='customer'&&state.session.modules?.customers?`<a href="${htmlLink('login','',{mode:'customer'})}">دخول العملاء</a>`:'')+(mode!=='supplier'&&state.session.modules?.suppliers?`<a href="${htmlLink('login','',{mode:'supplier'})}">دخول الموردين</a>`:'');
    return authCard({title,subtitle:mode==='supplier'?'استخدم الحساب الذي أنشأته إدارة المنشأة.':'',route:'home',glyph:'user',body:`${form('login',authEmail()+authPassword()+check('البقاء متصلًا على هذا الجهاز','remember'),'تسجيل الدخول')}${demo}<div class="p-auth-links">${`<a href="${htmlLink('forgot')}">نسيت اسم المستخدم أو كلمة المرور؟</a>`}${navigation}</div>${!mode ? `<div class="p-auth-workspaces"><a href="${htmlLink('login','',{mode:'staff'})}">${icon('layout',17)}دخول الإدارة</a><a href="${htmlLink('login','',{mode:'supplier'})}">${icon('briefcase',17)}دخول الموردين</a></div>` : ''}`});
}
function signedAccessGate(route) {
    return authCard({title:'وصول محلي بإذن المنشأة',body:`<p>يتطلب هذا الفرع المستقل إذنًا موقّعًا من إدارة المنشأة للعميل أو المورد. لا يمكن إنشاء حساب عام في الفرع.</p>${routeBtn('branch-external-redeem','تفعيل وصول بإذن المنشأة','shield','primary','',{mode:modeOf(route)})}`});
}
function branchExternalRedeem(route) {
    if(!state.session.branchExternalEnrollment)return authCard({title:'الإذن المحلي غير متاح',body:routeBtn('login','العودة لتسجيل الدخول')});
    if(currentUser())return authCard({title:'استيراد إذن محلي',body:`<p>سجّل الخروج من الحساب الحالي قبل استيراد إذن لحساب محلي.</p>${actionBtn('logout','تسجيل الخروج','log-out','secondary')}`});
    const fields=field('ملف الإذن الموقّع','access_file',{type:'file',accept:'.mrasimaccess',full:true})+
      field('أو الصق نص الإذن الموقّع','wire',{type:'password',max:16384,full:true,autocomplete:'off'})+
      field('كلمة المرور المحلية عند التسجيل الأول فقط','password',{type:'password',max:500,autocomplete:'new-password'})+
      field('تأكيد كلمة المرور المحلية','confirm_password',{type:'password',max:500,autocomplete:'new-password'});
    return authCard({title:'تفعيل وصول بإذن المنشأة',subtitle:'اختر الملف أو الصق الإذن. لا تدخل كلمة مرور المركز. اترك كلمة المرور فارغة للتجديد أو الإلغاء.',glyph:'shield',body:form('branch-external-redeem',fields,'استيراد الإذن')+`<p class="p-note">يُتحقق من الفرع والحساب والصلاحية قبل التفعيل. يمكن استيراد إذن الإلغاء حتى إذا أُوقفت البوابة.</p>`});
}
function signup(route) {
    if(state.session.branchExternalEnrollment)return signedAccessGate(route);
    return authCard({title:'إنشاء حساب عميل',subtitle:'تابع طلبات حجزك وعروض الأسعار والعقود من حسابك.',glyph:'user-plus',body:`${form('signup',field('الاسم الكامل','display_name',{required:true,full:true,max:160,autocomplete:'name'})+authEmail()+field('رقم الهاتف الدولي','phone',{type:'tel',full:true,placeholder:'+967…',autocomplete:'tel',max:16})+authPassword('password','كلمة المرور',true),'إنشاء الحساب')}<div class="p-auth-links"><a href="${htmlLink('login','',keepQuery(route))}">لديك حساب؟ تسجيل الدخول</a></div>`});
}
function invite(route) {
    if(state.session.branchExternalEnrollment)return signedAccessGate(route);
    const token=route.query.get('token') || '';
    return authCard({title:'قبول الدعوة',subtitle:'استخدم رمز الدعوة المرسل من إدارة المنشأة.',glyph:'mail',body:form('invite',field('رمز الدعوة','token',{value:token,required:true,full:true,max:400,autocomplete:'off'})+field('الاسم الكامل','display_name',{full:true,max:160,autocomplete:'name'})+authPassword('password','كلمة المرور',true),'قبول الدعوة')});
}
function verify(route) {
    return authCard({title:'الحساب المحلي',subtitle:'يعمل حساب مراسيم باسم المستخدم وكلمة المرور، دون اشتراط التحقق بالبريد.',glyph:'user',body:routeBtn(currentUser()?accountRoute():'login',currentUser()?'مساحة العمل':'تسجيل الدخول')});
}
function forgot() {
    return authCard({title:'استعادة الوصول للحساب',subtitle:'أنشئ رمز الطلب، واعرضه للجهة المعتمدة، ثم الصق رمز الاعتماد على الجهاز نفسه.',glyph:'key',
        body:form('forgot',field('اسم المستخدم أو رقم الهاتف (اتركه فارغاً إن سبق ربط الجهاز)','identity',{max:254,full:true}),'إنشاء طلب الاستعادة')
            +'<div data-recovery-request hidden><p data-recovery-destination></p><textarea dir="ltr" rows="4" readonly aria-label="رمز الطلب"></textarea></div>'
            +form('recovery-verify',field('رمز الاعتماد','approval',{type:'textarea',required:true,full:true,max:24000}),'التحقق من الرمز')
            +'<div data-recovery-reset hidden>'+form('reset',hidden('approval','')+field('اسم المستخدم الجديد (اختياري)','username',{max:254,full:true})+authPassword('password','كلمة المرور الجديدة',true)+authPassword('confirm_password','تأكيد كلمة المرور الجديدة',true),'حفظ بيانات الدخول الجديدة')+'</div>'
            +routeBtn('login','العودة إلى تسجيل الدخول')});
}
function reset() { return forgot(); }
function twoFactor(route) {
    if(state.session.branchExternalLocal)return security(route);
    const loggedIn=currentUser();
    const setup=loggedIn && route.query.get('setup')==='1';
    if (setup) {
        const body=pendingTotp ? `<div class="p-totp-secret"><span>مفتاح الإعداد</span><strong dir="ltr">${esc(pendingTotp.secret)}</strong>${actionBtn('copy-secret','نسخ المفتاح','copy','secondary')}</div>${form('totp-enable',authCode('رمز التطبيق'),'تفعيل المصادقة')}` : form('totp-begin',authPassword(),'إظهار مفتاح الإعداد');
        return accountPage(route,'إعداد المصادقة الثنائية',panel('تطبيق المصادقة',`<div class="p-sheet-copy"><p>أضف المفتاح إلى تطبيق المصادقة، ثم أدخل الرمز الذي يظهر فيه.</p>${body}</div>`),{back:'security'});
    }
    return authCard({title:'المصادقة الثنائية',subtitle:'أدخل رمز تطبيق المصادقة أو رمز استعادة صالحًا.',glyph:'shield',body:form('totp-login',authCode(),'التحقق وتسجيل الدخول')});
}
function accountPage(route,title,body,options={}) {
    return `<div class="p-wrap p-page p-account-page">${pageHead(title,{back:options.back || accountRoute(),backLabel:options.back ? '' : 'مساحة العمل',side:options.side || ''})}${settingLinks(route.name)}<div class="p-account-body">${body}</div></div>`;
}
function profile(route) {
    const user=currentUser();
    if(state.session.branchExternalLocal)return accountPage(route,'الملف الشخصي',panel('بيانات وصول محلي موقّع',`<p>${esc(user.display_name)}</p><p dir="ltr">${esc(user.email_normalized)}</p><p>تُدار هوية الحساب وصلاحياته لدى المنشأة المانحة للإذن.</p>`),{side:actionBtn('logout','تسجيل الخروج','log-out','secondary')});
    const verified='<span class="p-badge">حساب محلي</span>';
    const fields=field('الاسم الكامل','display_name',{required:true,max:160,value:user.display_name,autocomplete:'name'})+field('اسم المستخدم','email',{type:'text',required:true,max:254,value:user.email_normalized,autocomplete:'username'})+field('رقم الهاتف الدولي','phone',{type:'tel',value:user.phone_e164,placeholder:'+967…',max:16,autocomplete:'tel'})+field('كلمة المرور الحالية','current_password',{type:'password',autocomplete:'current-password',max:500,hint:'مطلوبة عند تغيير اسم المستخدم أو رقم الهاتف.'});
    return accountPage(route,'الملف الشخصي',panel('بيانات الحساب',form('profile',fields,'حفظ البيانات'),verified),{side:actionBtn('logout','تسجيل الخروج','log-out','secondary')});
}
function security(route) {
    if(state.session.branchExternalLocal)return accountPage(route,'أمان الحساب',panel('وصول محلي موقّع','<p>لا يُعدّل هذا الحساب صلاحيات المركز أو كلمة مروره أو المصادقة الثنائية من الفرع. عند الحاجة إلى استعادة الوصول تواصل مع إدارة المنشأة.</p>'));
    const enabled=isTwoFactorEnabled();
    const mfa=enabled ? `${form('totp-disable',authPassword()+authCode(),'إيقاف المصادقة')}` : `<p>يمكنك تأكيد الدخول باستخدام رمز من تطبيق المصادقة.</p>${routeBtn('two-factor','إعداد المصادقة الثنائية','shield','primary','',{setup:'1'})}`;
    return accountPage(route,'أمان الحساب',`<div class="p-panel-grid">${panel('تغيير كلمة المرور',form('password',authPassword('current_password','كلمة المرور الحالية')+authPassword('password','كلمة المرور الجديدة',true)+authPassword('confirm_password','تأكيد كلمة المرور الجديدة',true),'تحديث كلمة المرور'))}${panel('المصادقة الثنائية',`<div class="p-sheet-copy">${mfa}</div>`,enabled ? '<span class="p-badge success">مفعّلة</span>' : '<span class="p-badge">غير مفعّلة</span>')}</div>`);
}
function sessions(route) {
    const sessionList=ownRecords().filter(row=>row.credential_kind==='SESSION');
    const devices=ownRecords().filter(row=>row.credential_kind==='DEVICE');
    const sessionId=state.session?.currentSessionId || state.session?.sessionId || state.session?.session_id;
    const list=dataList(sessionList,row=>{
        const meta=row.public_metadata || {};
        const device=devices.find(item=>item.id===row.parent_id)?.public_metadata || {};
        const current=row.id===sessionId || Boolean(meta.current || row.is_current || row.current);
        return rowCard({glyph:'monitor',title:device.device_name || meta.device_name || device.label || meta.label || 'جلسة مراسيم',subtitle:`${dt(row.created_at,true)}${row.expires_at ? ` · تنتهي ${dt(row.expires_at,true)}` : ''}`,flags:current ? '<span class="p-badge success">الجلسة الحالية</span>' : status(row.state),right:row.state==='ACTIVE' ? actionBtn('session-revoke','إنهاء الجلسة','log-out','secondary',{id:row.id,current:current ? '1' : '0'}) : ''});
    },empty('لا توجد جلسات لعرضها','monitor'));
    return accountPage(route,'الجلسات والأجهزة',panel('جلسات تسجيل الدخول',list));
}
function notificationPrefs(route) {
    if(state.session.branchExternalLocal)return accountPage(route,'تفضيلات الإشعارات',panel('وصول محلي موقّع','<p>تُدار تفضيلات الحساب المركزي لدى المنشأة.</p>'));
    const prefs=currentUser()?.notification_preferences || {};
    const email=Boolean(prefs.email || prefs.channels?.EMAIL || prefs.optional?.email);
    const reminders=Boolean(prefs.reminders || prefs.optional?.reminders || prefs.reminders?.email);
    const parts=check('تنبيهات اختيارية عبر البريد الإلكتروني','email',email)+check('تذكير بموعد المناسبة','reminders',reminders);
    return accountPage(route,'تفضيلات الإشعارات',panel('التنبيهات الاختيارية',form('notification-prefs',parts,'حفظ التفضيلات'),routeBtn('notifications','عرض الإشعارات','bell')));
}
function context(route) {
    const s=state.session;
    const cards=[];
    if (s.staff) cards.push(['overview','لوحة الإدارة','layout','الحجوزات والتشغيل والمالية']);
    if (s.supplier) cards.push(['supplier','بوابة المورد','briefcase','أوامر العمل والاستلام والمستحقات']);
    if (!s.supplier || s.staff) cards.push(['client','حساب العميل','calendar','طلبات الحجز والمستندات والمدفوعات']);
    const branches=rows('branches').filter(branch=>Array.isArray(s.units) && s.units.includes(branch.id));
    const list=cards.map(([key,title,glyph,sub])=>`<a class="p-workspace-card" href="${htmlLink(key)}"><i>${icon(glyph,24)}</i><span><strong>${title}</strong><small>${sub}</small></span>${icon('chevron-left',17)}</a>`).join('');
    const branchList=s.staff && branches.length ? panel('الفروع المتاحة',dataList(branches,branch=>rowCard({glyph:'pin',title:nameOf(branch),href:link('overview','',{branch:branch.id}),right:icon('chevron-left',17)}))) : '';
    return accountPage(route,'مساحة العمل',`<div class="p-workspaces">${list}</div>${branchList}`);
}
export function actualNotifications() {
    const id=currentUser()?.id;
    return id ? rows('notifications').filter(row=>!row.recipient_user_id || row.recipient_user_id===id).filter(row=>row.channel==='APP') : [];
}
function notifications(route) {
    const contents=dataList(actualNotifications(),row=>{
        const data=row.template_data || {};
        return rowCard({glyph:'bell',title:data.title || notificationTitles[row.template_key] || 'إشعار من مراسيم',subtitle:[data.body || data.summary || data.booking_ref || data.work_ref,dt(row.created_at,true)].filter(Boolean).join(' · '),flags:row.read_at ? '' : '<span class="p-badge">جديد</span>',right:row.read_at ? '' : actionBtn('mark-notification','تحديد كمقروء','check','secondary',{id:row.id})});
    },empty('لا توجد إشعارات في حسابك','bell'));
    return accountPage(route,'الإشعارات',panel('رسائل الحساب',contents));
}
function offlineUnlock(route) {
    const online=isOnline();
    const user=currentUser();
    const title='المسودات دون اتصال';
    const message=online ? 'يمكنك حفظ مسودة على هذا الجهاز ثم مزامنتها من صفحة طلب الحجز.' : user ? 'يمكنك فتح مسودات الحساب الحالي ومتابعة تحريرها.' : 'اتصل بالإنترنت وسجّل الدخول لفتح مسودات حسابك على هذا الجهاز.';
    const body=`<p>${message}</p><div class="p-form-actions">${user ? routeBtn('client-request','فتح مسودات الحجز','file','primary') : routeBtn('login','تسجيل الدخول','lock','primary','',{next:'offline-unlock'})}</div>`;
    return authCard({title,route:'home',glyph:'wifi-off',body});
}
export function renderIdentity(route) {
    if (signedRoutes.has(route.name) && !currentUser()) return authCard({title:'سجّل الدخول للمتابعة',route:'home',body:routeBtn('login','تسجيل الدخول','user','primary','',{next:route.name})});
    const views={login,signup,'branch-external-redeem':branchExternalRedeem,invites:invite,invite,verify,forgot,reset,'two-factor':twoFactor,context,profile,security,sessions,'notification-prefs':notificationPrefs,'offline-unlock':offlineUnlock,notifications};
    return (views[route.name] || login)(route);
}

function checkNewPassword(data) {
    if (data.confirm_password && data.password!==data.confirm_password) throw new Error('كلمتا المرور غير متطابقتين.');
    delete data.confirm_password;
}
function showDemoToken(title,result,route) {
    const token=state.session?.demo && (result?.demoToken || result?.token);
    if (!token) return false;
    showSheet(title,`<div class="p-sheet-copy"><p>رمز المعاينة في البيئة التجريبية</p><strong class="p-demo-token" dir="ltr">${esc(token)}</strong><div class="p-form-actions">${routeBtn(route,'استخدام الرمز','arrow-left','primary','',{token})}</div></div>`);
    return true;
}
export const identityForms=new Set(['login','signup','branch-external-redeem','invite','verify','forgot','recovery-verify','reset','totp-login','totp-begin','totp-enable','totp-disable','profile','password','notification-prefs']);
export async function identitySubmit(key,data,el) {
    const route=state.route;
    if(key==='branch-external-redeem'){
        if(!state.session.branchExternalEnrollment||currentUser())throw new Error('استيراد الإذن متاح من مساحة الدخول المحلية فقط.');
        const file=data.access_file,hasFile=file&&typeof file.text==='function'&&file.size>0;
        const pasted=String(data.wire||'');
        if(hasFile&&pasted)throw new Error('اختر الملف أو الصق الإذن، لا تستخدم الطريقتين معًا.');
        if(hasFile&&file.size>16384)throw new Error('حجم ملف الإذن غير صالح.');
        const wire=hasFile?await file.text():pasted;
        if(!wire||new TextEncoder().encode(wire).length>16384)throw new Error('أدخل إذنًا موقّعًا صالح الحجم.');
        const password=String(data.password||''),confirm=String(data.confirm_password||'');
        if(password!==confirm)throw new Error('كلمتا المرور غير متطابقتين.');
        const result=await act('auth.branchExternalRedeem',password?{wire,password}:{wire});
        if(!['ENROLLED','RENEWED','REVOKED'].includes(result?.state))throw new Error('تعذر التحقق من نتيجة الاستيراد.');
        if(el?.isConnected)el.reset();
        notify(result.state==='REVOKED'?'طُبّق إلغاء الإذن محليًا.':result.state==='RENEWED'?'جُدد الإذن المحلي؛ سجّل الدخول بحسابك المحلي.':'فُعّل الوصول؛ سجّل الدخول بحسابك المحلي.','info');
        go('login','',{mode:result.audience==='SUPPLIER'?'supplier':'customer'});return;
    }
    if(state.session.branchExternalEnrollment&&['signup','invite'].includes(key))throw new Error('يتطلب هذا الفرع إذنًا موقّعًا من المنشأة.');
    if(state.session.branchExternalLocal&&['profile','password','totp-begin','totp-enable','totp-disable','notification-prefs','reset','forgot'].includes(key))throw new Error('تُدار هوية هذا الحساب لدى المنشأة.');
    if(key==='login' || key==='totp-login') {
        const result=await act('auth.login',key==='totp-login' ? {code:data.code} : {...data,remember:data.remember==='1'});
        if (result?.totpRequired) { go('two-factor','',keepQuery(route)); return; }
        notify('تم تسجيل الدخول.');
        continueLogin(route);
        return;
    }
    if(key==='signup' || key==='invite') {
        const result=await act(key==='signup' ? 'auth.signup' : 'auth.invite',data);
        notify(key==='signup' ? 'أُنشئ حسابك.' : 'قُبلت الدعوة.');
        if(!showDemoToken('التحقق من البريد',result,'verify')) {
            if (currentUser()) continueLogin(route);
            else go('login','',keepQuery(route));
        }
        return;
    }
    if(key==='forgot') {
        const result=await api('action',{body:{action:'auth.recoveryRequest',data}});
        const target=document.querySelector('[data-recovery-request]');
        target.hidden=false; target.querySelector('textarea').value=result.request;
        target.querySelector('[data-recovery-destination]').textContent=result.destination==='developer'?'انسخ الرمز وأرسله إلى مطور النظام المعتمد.':'انسخ الرمز وقدمه لإدارة المنشأة للتحقق من هويتك.';
        return;
    }
    if(key==='recovery-verify') {
        const result=await api('action',{body:{action:'auth.recoveryVerify',data}});
        if (!result.verified) throw new Error('تعذر التحقق من الرمز.');
        const target=document.querySelector('[data-recovery-reset]'); target.hidden=false;
        target.querySelector('[name="approval"]').value=data.approval; return;
    }
    if(key==='reset') {
        checkNewPassword(data);
        let result;
        try{result=await act('auth.recoveryComplete',data);}
        catch(error){
            if(!error.status)throw new Error('تعذر تأكيد نتيجة الاستعادة. حاول الدخول ببياناتك الجديدة أولاً؛ إن لم تنجح، أعد المحاولة بنفس الرمز قبل انتهاء صلاحيته.');
            throw error;
        }
        notify('تم تحديث بيانات الدخول: '+result.username);
        go('login'); return;
    }
    if(key==='verify') {
        checkNewPassword(data);
        await act(key==='verify' ? 'auth.emailVerify' : 'auth.reset',data);
        notify(key==='verify' ? 'تم التحقق من البريد.' : 'تم تعيين كلمة المرور الجديدة.');
        go(currentUser() ? accountRoute() : 'login');
        return;
    }
    if(key==='totp-begin') {
        pendingTotp=await act('auth.totpBegin',data);
        const target=document.querySelector('.p-account-body');
        if (target) {
            const template=document.createElement('template');
            template.innerHTML=twoFactor(route);
            target.innerHTML=template.content.querySelector('.p-account-body').innerHTML;
        }
        return;
    }
    if(key==='totp-enable') {
        const result=await act('auth.totpEnable',data);
        pendingTotp=null;
        const codes=Array.isArray(result?.recoveryCodes) ? result.recoveryCodes : [];
        if (codes.length) showSheet('رموز الاستعادة',`<div class="p-sheet-copy"><p>احتفظ بهذه الرموز في مكان آمن. يمكنك استخدام كل رمز مرة واحدة.</p><ol class="p-recovery-codes">${codes.map(code=>`<li dir="ltr">${esc(code)}</li>`).join('')}</ol><div class="p-form-actions">${routeBtn('security','تم الحفظ','check','primary')}</div></div>`);
        else go('security');
        return;
    }
    if(key==='totp-disable') {
        await act('auth.totpDisable',data);
        notify('تم إيقاف المصادقة الثنائية.');
        return;
    }
    if(key==='profile') {
        await act('auth.profile',data);
        notify('حُفظت بيانات الحساب.');
        return;
    }
    if(key==='password') {
        checkNewPassword(data);
        await act('auth.password',data);
        notify('حُفظت كلمة المرور الجديدة.');
        el.reset();
        if (!currentUser()) go('login');
        else if(state.session.staff && route.query.get('next')==='modular')go('modular');
        return;
    }
    const prefs=currentUser()?.notification_preferences || {};
    await act('auth.profile',{display_name:personName(), notification_preferences:{...prefs,version:1,email:data.email==='1',reminders:data.reminders==='1'}});
    notify('حُفظت تفضيلات الإشعارات.');
}
export const identityActions=new Set(['logout','fill-demo','verify-request','session-revoke','copy-secret','mark-notification','notifications']);
export async function identityAction(key,button) {
    if(key==='logout') {
        await act('auth.logout');
        pendingTotp=null;
        go('login','',{mode:modeOf(state.route||{query:new URLSearchParams()})});
        return;
    }
    if(key==='fill-demo') {
        revealCredentials=true;
        const loginForm=document.querySelector('[data-p-form="login"]');
        if (loginForm && state.session?.demo) {
            loginForm.elements.email.value=`${button.dataset.role}@mrasim.test`;
            loginForm.elements.password.value='Mrasim-demo-2026!';
            loginForm.querySelector('button[type="submit"]')?.focus();
        }
        return;
    }
    if(key==='verify-request') {
        const result=await act('auth.emailVerify',{});
        if (!showDemoToken('التحقق من البريد',result,'verify')) notify('تم تسجيل طلب التحقق من البريد.');
        return;
    }
    if(key==='session-revoke') {
        const row=ownRecords().find(row=>row.id===button.dataset.id);
        if (!row) return;
        showSheet('إنهاء الجلسة',`<p>${button.dataset.current==='1' ? 'ستنتهي جلسة تسجيل الدخول الحالية.' : 'سيُلغى تسجيل الدخول من الجلسة المحددة.'}</p>${form('revoke-confirm',hidden('session_id',row.id),'إنهاء الجلسة')}`);
        return;
    }
    if(key==='copy-secret') {
        if (!pendingTotp?.secret) return;
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(pendingTotp.secret);
        else {
            const input=document.querySelector('.p-totp-secret strong');
            const range=document.createRange();
            range.selectNodeContents(input);
            window.getSelection()?.removeAllRanges();
            window.getSelection()?.addRange(range);
            return;
        }
        notify('نُسخ مفتاح الإعداد.');
        return;
    }
    if(key==='mark-notification') {
        const row=actualNotifications().find(row=>row.id===button.dataset.id);
        if (row) await act('notification.read',{},row);
        return;
    }
    if(key==='notifications') go(currentUser()?'notifications':'login','',currentUser()?{}:{next:'notifications'});
}
export function identityAfter(route) {
    if(route.name!=='two-factor') pendingTotp=null;
}
