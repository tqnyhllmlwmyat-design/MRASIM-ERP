import {
    esc, attr, icon, state, go, link, htmlLink, api, pub, org, orgName, currency, currentUser, accountRoute, itemPhoto, isHall, catalogItemKind, unitOf, nameOf,
    contactAddress, contactPhone, phoneLink, mapLink, asMoney, num, localDay, field, empty, routeBtn, actionBtn, iconBtn, pageHead, section,
    routeMissing, showSheet, closeSheet, notify, isOnline
} from './portal-common.js';
import {renderRemoteNotice,renderRemoteBadge} from './remote-booking-ui.js';

const deck = [
    {label:'خطّط لمناسبتك',glyph:'sparkles',slides:[
        ['{org} للمناسبات','في {org}','نحتفل معكم','قاعات بأجواء مختلفة، وباقات تختار تفاصيلها معنا. ابدأ بالموعد، ودع فريقنا ينسّق بقية المناسبة.','hall','ابدأ التخطيط','search'],
        ['الصور والسعة والتجهيزات','اختر المساحة','التي تناسب ضيوفك','قارن بين قاعاتنا واطّلع على الصور والسعة قبل طلب الحجز.','banquet','استكشف القاعات','halls'],
        ['متابعة الحجز','تفاصيل مناسبتك','في طلب واحد','راجع القاعة والباقة، وتابع عرض السعر وحالة التأكيد من حسابك.','romance','تابع طلبك','client-bookings']
    ]},
    {label:'القاعات والفروع',glyph:'building',slides:[
        ['قاعات المناسبات','قاعات ملكية','لاحتفال يليق بفرحتك','مساحات أنيقة بإضاءة دافئة، ومنصة رئيسية وترتيبات استقبال تناسب يومك.','royal','تصفّح القاعات','halls'],
        ['المناسبات العائلية','احتفال قريب','لأهل المناسبة','تعرّف على خيارات القاعات العائلية والضيافة والتنسيق.','reception','اعرض القاعات','halls'],
        ['فروع {org}','اختر الفرع','الأقرب لضيوفك','تعرّف على مواقع فروعنا وشاهد القاعات التابعة لكل فرع.','banquet','اعرض الفروع','branches']
    ]},
    {label:'الباقات والإضافات',glyph:'gift',slides:[
        ['باقات {org}','نسّق تفاصيلك','مع باقة تناسبك','اختر الباقة والضيافة والتجهيزات التي تحتاجها، وأضفها إلى طلب الحجز.','reception','استكشف الباقات','packages'],
        ['الضيافة','استقبال دافئ','لكل ضيف','اطّلع على خيارات الضيافة والتجهيزات المتاحة لقاعاتنا.','table','تصفّح الإضافات','packages'],
        ['التصوير والتنسيق','لحظات جميلة','تبقى معك','اختر تفاصيل التجهيز وأرسلها مع طلب مناسبتك.','romance','قارن الباقات','packages']
    ]},
    {label:'العروض',glyph:'tag',slides:[
        ['عروض {org}','باقة مميزة','ليومك المنتظر','اطّلع على العروض الحالية والقاعات التي تتوفر فيها.','royal','اطّلع على العروض','offers'],
        ['المناسبات المفتوحة','فرحة في الهواء','الطلق','استكشف المساحات المفتوحة وترتيبات الجلوس والضيافة.','ceremony','اعرض المساحات','halls'],
        ['الحجز حسب الموعد','اختر موعدًا','يناسب مناسبتك','تحقّق من الفترات قبل إرسال طلب الحجز.','garden','اختر الموعد','search']
    ]}
];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const mobileHero = matchMedia('(max-width: 680px)');
const hero = {group:0, slides:[0,0,0,0], elapsed:0, paused:reduceMotion.matches, hovered:false, timer:0, frame:0};
const heroDuration = 7600;
const categoryNames = {ROYAL:'ملكية',LUXURY:'فاخرة',FAMILY:'عائلية',GARDEN:'مفتوحة',OUTDOOR:'مفتوحة',CLASSIC:'كلاسيكية',EXECUTIVE:'رسمية',GRAND:'كبيرة',HALL:'قاعة',PACKAGE:'باقة',OFFER:'عرض',FOOD:'ضيافة',DECOR:'تنسيق',PHOTO:'تصوير',LIGHTING:'إضاءة',SERVICE:'خدمة',AMENITY:'إضافة'};
const categories = () => [...new Set(pub('items').filter(isHall).map(categoryId).filter(Boolean))];
const categoryId = item => String(item?.category || '').trim();
const categoryName = id => categoryNames[String(id || '').toUpperCase()] || (/[\u0600-\u06FF]/.test(id) ? id : 'قاعة مناسبات');
const periods = {morning:['10:00','14:00','صباحية'],evening:['17:00','22:00','مسائية']};
const hallItems = () => pub('items').filter(isHall);
const offerItems = () => pub('items').filter(item => catalogItemKind(item)==='OFFER');
const catalogItems = () => pub('items').filter(item => !isHall(item) && catalogItemKind(item)!=='OFFER');
const publicNav = [['home','الرئيسية','home'],['catalog','دليل المنشأة','search'],['branches','الفروع','pin'],['halls','القاعات','building'],['packages','الباقات','gift'],['offers','العروض','tag'],['guide','دليل الحجز','book']];

function favoriteKey() {
    return `mrasim-favorites:${org().id || org().public_slug || 'pearl'}`;
}
function favorites() {
    try {
        const saved = JSON.parse(localStorage.getItem(favoriteKey()) || '[]');
        return Array.isArray(saved) ? saved.filter(id=>typeof id==='string') : [];
    } catch { return []; }
}
function accountHref() { return currentUser()?link(accountRoute()):link('login','',{mode:'customer'}); }
function trackHref() { return link(currentUser() ? 'client-bookings' : 'login','',currentUser() ? {} : {next:'client-bookings'}); }
export function bookingHref({item='',packageId='',date='',period='',guests=''}={}) {
    const query = {package:packageId,date,period,guests};
    return currentUser() ? link('client-request',item,query) : link('login','',{...query,next:'client-request',target:item});
}
function inactiveFavoriteMark(extra='') {
    const count = favorites().length;
    return `<span class="p-count ${extra}" data-p-fav-count${count ? '' : ' hidden'}>${count ? num(count) : ''}</span>`;
}

export function brand() {
    return `<a class="p-brand" href="${htmlLink('home')}" aria-label="${attr(orgName())}، الرئيسية"><span class="p-brand-mark" aria-hidden="true"><i></i></span><span><strong>${esc(orgName())}</strong><small>MRASIM</small></span></a>`;
}

export function publicHeader(active) {
    const demo = state.session?.demo;
    const nav = publicNav.map(([key,label])=>`<a href="${htmlLink(key)}"${key===active ? ' aria-current="page"' : ''}>${label}</a>`).join('');
    const area = org().public_contact?.city || (demo ? 'تعز، اليمن' : '');
    return `<div class="p-utility"><div class="p-wrap"><div><i></i>${esc(orgName())}${area ? `<span class="p-utility-divider"></span>${esc(area)}` : ''}${demo ? '<span class="p-demo-mark">بيئة تجريبية</span>' : ''}</div><div><a href="${attr(trackHref())}">متابعة طلب</a><a href="${htmlLink(currentUser() && state.session.staff ? 'overview' : 'login','',currentUser() && state.session.staff ? {} : {mode:'staff'})}">لوحة الإدارة</a></div></div></div>
    <header class="p-site-header"><div class="p-wrap p-header-inner">${iconBtn('drawer','القائمة','menu',{},'p-mobile-menu')}${brand()}<nav class="p-site-nav" aria-label="التنقل الرئيسي">${nav}</nav><div class="p-header-actions"><a class="p-icon-btn p-desktop-only" aria-label="المفضلة" title="المفضلة" href="${htmlLink('favorites')}">${icon('heart',20)}${inactiveFavoriteMark()}</a>${iconBtn('notifications','الإشعارات','bell',{},'p-mobile-only')}<a class="p-icon-btn p-account-icon" href="${attr(accountHref())}" aria-label="حسابي" title="حسابي">${icon('user',20)}</a><a class="btn primary p-header-book" href="${attr(bookingHref())}">خطّط لمناسبتك ${icon('arrow-left',17)}</a></div></div></header>`;
}
export function publicFooter() {
    const links = [['catalog','دليل المنشأة'],['branches','الفروع'],['packages','الباقات'],['guide','دليل الحجز']];
    return `<footer class="p-footer"><div class="p-wrap p-footer-inner">${brand()}<nav aria-label="روابط الموقع">${links.map(([key,label])=>`<a href="${htmlLink(key)}">${label}</a>`).join('')}<a href="${attr(trackHref())}">متابعة طلب</a>${state.session.modules?.suppliers?`<a href="${htmlLink('login','',{mode:'supplier'})}">دخول الموردين</a>`:''}</nav>${phoneLink(contactPhone(org()))}</div></footer>`;
}
export function mobileNav(active) {
    if (currentUser() && !state.session.supplier && !state.session.staff){
      return `<nav class="p-mobile-nav p-client-bottom" aria-label="التنقل السفلي"><a href="#/home"${active==='home'?' aria-current="page"':''}>${icon('home',20)}<small>الرئيسية</small></a><a href="#/client">${icon('menu',20)}<small>القائمة</small></a></nav>`;
    }
    const tabs = [['home','الرئيسية','home'],['halls','القاعات','building'],['search','بحث','search'],['favorites','المفضلة','heart'],['client-bookings','طلباتي','calendar']];
    return `<nav class="p-mobile-nav" aria-label="التنقل السفلي">${tabs.map(([key,label,glyph])=>key==='search'
        ? `<a class="p-bottom-search" href="${htmlLink('catalog')}" aria-label="البحث في القاعات والعروض والخدمات"><span>${icon(glyph,22)}</span><small>${label}</small></a>`
        : `<a href="${key==='client-bookings' ? attr(trackHref()) : htmlLink(key)}"${(key===active || (key==='halls' && active==='hall')) ? ' aria-current="page"' : ''}>${icon(glyph,20)}<small>${label}</small>${key==='favorites' ? inactiveFavoriteMark('p-bottom-count') : ''}</a>`).join('')}</nav>`;
}

function bannerCta(action,label,primary=true) {
    if (action==='search') return actionBtn('search',label,'search',primary ? 'p-gold' : 'p-glass');
    if (action==='client-bookings') return `<a class="btn ${primary ? 'p-gold' : 'p-glass'}" href="${attr(trackHref())}">${esc(label)} ${icon('arrow-left',17)}</a>`;
    return routeBtn(action,label,'arrow-left',primary ? 'p-gold' : 'p-glass');
}
function heroCopy(group,index) {
    const [tag,title,accent,description,,cta,action] = deck[group].slides[index];
    const target = group===2 || group===3 ? 'halls' : 'guide';
    return `<div class="p-story-text"><p class="p-hero-eyebrow">${icon(deck[group].glyph,16)}${esc(group===0 && index===0 ? `${orgName()} للمناسبات` : tag.replace('{org}',orgName()))}</p><div class="p-hero-title" role="heading" aria-level="2">${esc(group===0 && index===0 ? `في ${orgName()}` : title)}<em>${esc(accent)}</em></div><p class="p-hero-description">${esc(description)}</p><div class="p-hero-ctas">${bannerCta(action,cta)}${bannerCta(target,target==='guide'?'دليل الحجز':'استكشف القاعات',false)}</div></div>`;
}
function storyControls(group,index) {
    const active=hero.group===group;
    return `<div class="p-story-progress" aria-label="شرائح ${attr(deck[group].label)}">${deck[group].slides.map((_,slide)=>`<button class="p-story-segment${slide===index ? ' active' : slide<index ? ' done' : ''}" type="button" data-p-action="hero-slide" data-group="${group}" data-slide="${slide}" aria-label="الشريحة ${num(slide+1)}"${slide===index ? ' aria-current="true"' : ''}><i></i></button>`).join('')}</div><div class="p-story-controls"><button type="button" data-p-action="hero-prev" data-group="${group}" aria-label="الشريحة السابقة">${icon('chevron-right',13)}</button><span class="p-story-count" dir="ltr">${String(index+1).padStart(2,'0')} / 03</span><button type="button" data-p-action="hero-next" data-group="${group}" aria-label="الشريحة التالية">${icon('chevron-left',13)}</button><button type="button" data-p-action="hero-pause" data-group="${group}" aria-label="${hero.paused ? 'تشغيل الشرائح' : 'إيقاف الشرائح'}" aria-pressed="${hero.paused}">${icon(hero.paused ? 'play' : 'pause',13)}</button></div>`;
}
function watchHero() {
    return `<section class="p-wrap p-hero-wrap" aria-label="عروض ${attr(orgName())}"><h1 class="p-sr-only">${esc(orgName())} لقاعات المناسبات</h1><div class="p-hero" aria-roledescription="عرض شرائح"><div class="p-hero-track" tabindex="0" aria-label="مجموعات العروض، اسحب للتنقل">
        ${deck.map((group,g)=>`<article class="p-hero-card${g===hero.group ? ' is-active' : ''}" data-p-hero-card="${g}" aria-label="${attr(group.label)}"><div class="p-hero-photo"><img src="assets/${group.slides[hero.slides[g]][4]}.webp" alt="" ${g ? 'loading="lazy"' : 'fetchpriority="high"'}></div><div class="p-hero-shade"></div><div class="p-hero-controls">${storyControls(g,hero.slides[g])}</div><div class="p-hero-copy">${heroCopy(g,hero.slides[g])}</div></article>`).join('')}
        </div><div class="p-group-tabs" aria-label="مجموعات الشرائح">${deck.map((group,g)=>`<button type="button" class="p-group-tab" data-p-action="hero-group" data-group="${g}" aria-pressed="${g===hero.group}">${icon(group.glyph,14)}${esc(group.label)}</button>`).join('')}</div></div>
        ${searchBlock(new URLSearchParams(),true)}${quickChips()}<div class="p-cover-summary" hidden></div></section>`;
}
function startHero() {
    const track = document.querySelector('.p-hero-track');
    if (!track) return;
    track.addEventListener('scroll',()=>{
        if (!mobileHero.matches || hero.frame) return;
        hero.frame = requestAnimationFrame(()=>{
            hero.frame=0;
            const trackBounds=track.getBoundingClientRect();
            const trackCenter=(trackBounds.left+trackBounds.right)/2;
            const visible=[...track.querySelectorAll('.p-hero-card')].map(card=>[Number(card.dataset.pHeroCard),Math.abs((card.getBoundingClientRect().left+card.getBoundingClientRect().right)/2-trackCenter)]).sort((a,b)=>a[1]-b[1])[0];
            if (visible && visible[0]!==hero.group) setHero(visible[0],null,false);
        });
    },{passive:true});
    track.addEventListener('keydown',event=>{
        if (event.target!==track || !['ArrowRight','ArrowLeft'].includes(event.key)) return;
        event.preventDefault();
        stepHero(event.key==='ArrowRight' ? -1 : 1);
    });
    track.addEventListener('pointerenter',event=>{ if (event.pointerType==='mouse') hero.hovered=true; });
    track.addEventListener('pointerleave',()=>{ hero.hovered=false; });
    if (mobileHero.matches && hero.group) track.querySelector(`[data-p-hero-card="${hero.group}"]`)?.scrollIntoView({behavior:'instant',block:'nearest',inline:'center'});
    clearInterval(hero.timer);
    hero.hovered=false;
    hero.timer=setInterval(()=>{
        if (!track.isConnected) { clearInterval(hero.timer); return; }
        if (hero.paused || hero.hovered || document.hidden || track.matches(':focus-within') || document.querySelector('dialog[open]')) return;
        hero.elapsed+=100;
        const segment=track.querySelector('.p-hero-card.is-active .p-story-segment.active');
        segment?.style.setProperty('--p-progress',String(hero.elapsed/heroDuration));
        if (hero.elapsed>=heroDuration) stepHero(1);
    },100);
}
function setHero(group,index,scroll=true) {
    const track=document.querySelector('.p-hero-track');
    if (!track) return;
    hero.group=(group+deck.length)%deck.length;
    if (index!==null) hero.slides[hero.group]=(index+3)%3;
    hero.elapsed=0;
    track.querySelectorAll('.p-hero-card').forEach(card=>card.classList.toggle('is-active',Number(card.dataset.pHeroCard)===hero.group));
    document.querySelectorAll('.p-group-tab').forEach(tab=>tab.setAttribute('aria-pressed',String(Number(tab.dataset.group)===hero.group)));
    const card=track.querySelector(`[data-p-hero-card="${hero.group}"]`);
    if (index!==null && card) {
        const slide=hero.slides[hero.group];
        const photo=deck[hero.group].slides[slide][4];
        const focus=document.activeElement?.closest?.('.p-hero-controls') ? {action:document.activeElement.dataset.pAction,slide:document.activeElement.dataset.slide} : null;
        card.querySelector('.p-hero-photo').innerHTML=`<img src="assets/${photo}.webp" alt="">`;
        card.querySelector('.p-hero-copy').innerHTML=heroCopy(hero.group,slide);
        const controls=card.querySelector('.p-hero-controls');
        controls.innerHTML=storyControls(hero.group,slide);
        if (focus) controls.querySelector(`[data-p-action="${focus.action}"]${focus.slide ? `[data-slide="${focus.slide}"]` : ''}`)?.focus({preventScroll:true});
    }
    card?.querySelector('.p-story-segment.active')?.style.setProperty('--p-progress','0');
    if (scroll && mobileHero.matches && card) {
        const bounds=track.getBoundingClientRect();
        const rect=card.getBoundingClientRect();
        track.scrollBy({left:(rect.left+rect.right-bounds.left-bounds.right)/2,behavior:reduceMotion.matches ? 'instant' : 'smooth'});
    }
}
function stepHero(direction,group=hero.group) {
    const slide=hero.slides[group]+direction;
    if (slide<0 || slide>2) setHero(group+direction,slide<0 ? 2 : 0);
    else setHero(group,slide);
}

const optionHtml = (list,value) => list.map(([key,label])=>`<option value="${attr(key)}"${value===key ? ' selected' : ''}>${esc(label)}</option>`).join('');
const searchOptions = {
    branch:()=>[['','جميع الفروع'],...pub('branches').map(branch=>[branch.id,nameOf(branch)])],
    category:()=>[['','جميع أنواع القاعات'],...categories().map(id=>[id,categoryName(id)])],
    period:()=>[['','أي فترة'],...Object.entries(periods).map(([key,value])=>[key,value[2]])],
    sort:()=>[['','الترتيب المقترح'],['price','السعر تصاعديًا'],['capacity','الأكبر سعةً'],['name','الاسم']]
};
function searchSummary(query) {
    const hints=[];
    const branch=pub('branches').find(item=>item.id===query.get('branch'));
    if (branch) hints.push(nameOf(branch));
    if (query.get('date')) hints.push(query.get('date'));
    if (periods[query.get('period')]) hints.push(periods[query.get('period')][2]);
    if (query.get('guests')) hints.push(`${num(query.get('guests'))} ضيفًا`);
    return hints.length ? hints.join(' · ') : 'كل الفروع · أي موعد · أي عدد ضيوف';
}
function searchField(label,glyph,control) {
    return `<label class="p-search-field"><i>${icon(glyph,17)}</i><span><b>${label}</b>${control}</span></label>`;
}
function searchBlock(query,home=false) {
    const select=(name,label)=>`<select aria-label="${label}" name="${name}">${optionHtml(searchOptions[name](),query.get(name) || '')}</select>`;
    return `<div class="p-search-block${home ? ' p-home-search' : ''}"><form class="p-inline-search" data-p-form="search"><div class="p-search-head"><h2>اعثر على القاعة المناسبة</h2><span>ابحث بحسب الفرع والموعد والسعة</span></div><div class="p-search-fields">
      ${searchField('الفرع','pin',select('branch','الفرع'))}${searchField('تاريخ المناسبة','calendar',`<input name="date" type="date" aria-label="تاريخ المناسبة" min="${localDay()}" value="${attr(query.get('date'))}">`)}${searchField('الفترة','clock',select('period','الفترة'))}${searchField('عدد الضيوف','users',`<input name="guests" type="number" aria-label="عدد الضيوف" min="1" max="9999" value="${attr(query.get('guests'))}" placeholder="أي عدد">`)}
      ${query.get('category') ? `<input type="hidden" name="category" value="${attr(query.get('category'))}">` : ''}${query.get('q') ? `<input type="hidden" name="q" value="${attr(query.get('q'))}">` : ''}<button type="submit" class="btn primary">${icon('search',17)}بحث</button></div></form><button class="p-search-launch" type="button" data-p-action="search"><i>${icon('search',20)}</i><span><strong>ابحث عن قاعة لمناسبتك</strong><small>${esc(searchSummary(query))}</small></span><b>${icon('filter',17)}</b></button></div>`;
}
function searchSheet() {
    const q=state.route?.query || new URLSearchParams();
    const body=field('البحث باسم القاعة','q',{type:'search',value:q.get('q') || '',placeholder:'مثال: قاعة ملكية',full:true})+field('الفرع','branch',{options:searchOptions.branch(),value:q.get('branch') || ''})+field('تاريخ المناسبة','date',{type:'date',min:localDay(),value:q.get('date') || ''})+field('الفترة','period',{options:searchOptions.period(),value:q.get('period') || ''})+field('عدد الضيوف','guests',{type:'number',min:1,max:9999,value:q.get('guests') || '',placeholder:'أي عدد'})+field('نوع القاعة','category',{options:searchOptions.category(),value:q.get('category') || '',full:true});
    showSheet('البحث عن القاعات',`<form data-p-form="search" class="p-form"><div class="p-form-grid">${body}</div><div class="p-form-actions">${routeBtn('halls','مسح التصفية','x')}<button class="btn primary" type="submit">${icon('search',18)}عرض القاعات</button></div></form>`);
}
function ribbon(active='home') {
    return `<nav class="p-ribbon p-wrap" aria-label="استكشف الموقع">${publicNav.map(([key,label,glyph])=>`<a class="p-chip" href="${htmlLink(key)}"${key===active ? ' aria-current="page"' : ''}><i>${icon(glyph,14)}</i>${label}</a>`).join('')}</nav>`;
}
function quickChips() {
    const shortcuts=categories().slice(0,4).map(id=>['halls',categoryName(id),'sparkles',{category:id}]);
    shortcuts.push(['catalog','كل القاعات والعروض والخدمات','search',{}],['packages','باقات المناسبات','gift',{}],['offers','العروض المتاحة','tag',{}]);
    return `<div class="p-quick-chips" aria-label="اختصارات البحث">${shortcuts.map(([route,label,glyph,query])=>`<a class="p-chip" href="${htmlLink(route,'',query)}">${icon(glyph,14)}${esc(label)}</a>`).join('')}</div>`;
}
function branchCard(branch) {
    const halls=hallItems().filter(item=>item.unit_id===branch.id).length;
    return `<a class="p-branch-card" href="${htmlLink('branch',branch.id)}"><i>${icon('pin',22)}</i><span><strong>${esc(nameOf(branch))}</strong><small>${esc(contactAddress(branch) || `${num(halls)} قاعة`)}</small></span>${icon('chevron-left',18)}</a>`;
}
function favoriteButton(item) {
    const active=favorites().includes(item.id);
    return `<button type="button" class="p-icon-btn p-favorite${active ? ' is-favorite' : ''}" data-p-action="favorite" data-id="${attr(item.id)}" aria-pressed="${active}" aria-label="${active ? 'إزالة من المفضلة' : 'حفظ في المفضلة'}">${icon('heart',19)}</button>`;
}
function hallCard(item,{query=new URLSearchParams(),availability=false}={}) {
    const branch=unitOf(item);
    const details={date:query.get('date') || '',period:query.get('period') || '',guests:query.get('guests') || ''};
    return `<article class="p-result-card" data-p-hall="${attr(item.id)}" data-p-catalog-item="${attr(item.id)}"><div class="p-result-media"><a href="${htmlLink('hall',item.id,details)}"><img src="${attr(itemPhoto(item))}" alt="${attr(item.name)}" loading="lazy" width="420" height="234"></a><span class="p-result-tag">${esc(categoryName(categoryId(item)))}</span>${favoriteButton(item)}</div><div class="p-result-body"><h3><a href="${htmlLink('hall',item.id,details)}">${esc(item.name)}</a></h3><div class="p-result-meta">${branch ? `<span>${icon('pin',15)}${esc(nameOf(branch))}</span>` : ''}${item.capacity ? `<span>${icon('users',15)}حتى ${num(item.capacity)} ضيفًا</span>` : ''}</div>${item.description ? `<p class="p-result-description">${esc(item.description)}</p>` : ''}${renderRemoteBadge(branch)}${availability ? '<span class="p-availability" data-p-availability>جارٍ التحقق من الإتاحة…</span>' : ''}<div class="p-result-bottom">${item.base_price != null ? `<div><small>ابتداءً من</small><strong>${esc(asMoney(item.base_price,item.currency_code))}</strong></div>` : '<small>السعر حسب العرض</small>'}${routeBtn('hall','التفاصيل','chevron-left','secondary',item.id,details)}</div></div></article>`;
}
function offeringCard(item,{hall=''}={}) {
    const type=catalogItemKind(item);
    const kind=type==='OFFER'?'عرض':type==='PACKAGE'?'باقة':type==='SERVICE'?(item.item_kind==='AMENITY'?'إضافة':'خدمة'):(item.item_kind==='EXCLUSIVE_ASSET'?'مورد حصري':'غير قابل للطلب');
    const branch=unitOf(item);
    const query=hall ? {hall} : {};
    return `<article class="p-result-card p-offering-card" data-p-catalog-item="${attr(item.id)}"><div class="p-result-media"><a href="${htmlLink('offer',item.id,query)}"><img src="${attr(itemPhoto(item))}" alt="${attr(item.name)}" loading="lazy" width="420" height="234"></a><span class="p-result-tag">${kind}</span></div><div class="p-result-body"><h3><a href="${htmlLink('offer',item.id,query)}">${esc(item.name)}</a></h3>${branch ? `<div class="p-result-meta"><span>${icon('pin',15)}${esc(nameOf(branch))}</span></div>` : ''}${item.description ? `<p class="p-result-description">${esc(item.description)}</p>` : ''}${renderRemoteBadge(branch)}<div class="p-result-bottom">${item.base_price!=null ? `<strong>${esc(asMoney(item.base_price,item.currency_code))}</strong>` : '<small>السعر حسب العرض</small>'}${routeBtn('offer','التفاصيل','chevron-left','secondary',item.id,query)}</div></div></article>`;
}
const cardGrid = (items, card, emptyLabel, cls='') => items.length ? `<div class="p-card-grid ${cls}">${items.map(card).join('')}</div>` : empty(emptyLabel,'building');
const branchGrid = branches => branches.length ? `<div class="p-branch-grid">${branches.map(branchCard).join('')}</div>` : empty('لم تُنشر فروع بعد','pin');
const allLink = (route,label='عرض الكل') => `<a class="p-all" href="${htmlLink(route)}">${esc(label)}${icon('chevron-left',16)}</a>`;

function steps() {
    return `<ol class="p-steps"><li><i>${icon('calendar',21)}</i><div><h3>اختر القاعة والموعد</h3><p>حدّد الفرع والتاريخ والفترة المناسبة لضيوفك.</p></div></li><li><i>${icon('gift',21)}</i><div><h3>رتّب تفاصيل المناسبة</h3><p>أضف الباقة والتجهيزات التي تحتاجها، ثم أرسل طلبك.</p></div></li><li><i>${icon('file-check',21)}</i><div><h3>راجع العرض وتابع التأكيد</h3><p>ستجد عرض السعر والعقد والعربون في حسابك بعد مراجعة الإدارة.</p></div></li></ol>`;
}
// One public projection, one shared filter; existing hall-specific date/capacity search remains.
const unifiedTypes=[['','الكل'],['HALL','القاعات'],['OFFER','العروض'],['PACKAGE','الباقات'],['SERVICE','الخدمات والإضافات']];
const catalogType=catalogItemKind;
const catalogTypeLabel=item=>unifiedTypes.find(([value])=>value===catalogType(item))?.[1] || 'عنصر غير قابل للطلب';
const searchText=value=>String(value??'').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[إأآٱ]/g,'ا').toLocaleLowerCase('ar').trim();
const catalogHallOptions=branch=>[['','جميع القاعات'],...hallItems().filter(item=>!branch||item.unit_id===branch).map(item=>[item.id,`${item.name} · ${nameOf(unitOf(item))}`])];
function catalogFilter(query,scope='catalog') {
    const branch=query.get('branch') || '';
    const hallId=query.get('hall') || '';
    const hall=hallId ? hallItems().find(item=>item.id===hallId) : null;
    const type=scope==='offers'?'OFFER':query.get('type') || '';
    const q=searchText(query.get('q'));
    return pub('items').filter(item=>{
        const kind=catalogType(item);
        if(!unitOf(item) || (branch && item.unit_id!==branch) || (hallId && (!hall || item.unit_id!==hall.unit_id || kind==='UNSUPPORTED' || (isHall(item)&&item.id!==hall.id))))return false;
        if(scope==='packages' && !['PACKAGE','SERVICE','UNSUPPORTED'].includes(kind))return false;
        if(type && kind!==type)return false;
        return !q || searchText([item.name,item.description,nameOf(unitOf(item)),catalogTypeLabel(item),categoryId(item)?(categoryNames[categoryId(item).toUpperCase()]||categoryId(item)):''].filter(Boolean).join(' ')).includes(q);
    });
}
function catalogControls(query,scope) {
    const branch=query.get('branch')||'',hall=query.get('hall')||'',type=scope==='offers'?'OFFER':query.get('type')||'';
    const typeChoices=scope==='offers'?unifiedTypes.filter(([id])=>id==='OFFER'):scope==='packages'?unifiedTypes.filter(([id])=>['','PACKAGE','SERVICE'].includes(id)):unifiedTypes;
    const params={q:query.get('q')||'',branch,hall};
    const tabs=unifiedTypes.map(([id,label])=>`<a class="p-chip" href="${htmlLink('catalog','',{...params,type:id})}"${scope==='catalog' && type===id?' aria-current="true"':''}>${esc(label)}</a>`).join('');
    return `<details class="p-panel unified-catalog-controls" open><summary>البحث والفلاتر</summary><form class="p-form" data-p-form="catalog-search" data-catalog-route="${attr(scope)}"><div class="p-form-grid">
      ${field('ابحث في جميع الفروع والعناصر','q',{type:'search',value:params.q,placeholder:'اسم القاعة أو العرض أو الخدمة',full:true})}
      ${field('الفرع','branch',{options:searchOptions.branch(),value:branch})}${field('القاعة','hall',{options:catalogHallOptions(branch),value:hall})}${field('نوع العنصر','type',{options:typeChoices,value:type,full:true})}
      </div><div class="p-form-actions"><button class="btn primary" type="submit">${icon('search',17)}بحث</button><a class="btn secondary" href="${htmlLink(scope)}">إعادة ضبط الفلاتر</a></div></form></details><div class="p-list-filters"><div class="p-filter-chips" aria-label="أقسام كتالوج المنشأة">${tabs}</div></div>`;
}
function catalogContent(query=new URLSearchParams(),scope='catalog') {
    const items=catalogFilter(query,scope);
    const hall=query.get('hall')||'';
    const card=item=>isHall(item)?hallCard(item):offeringCard(item,{hall});
    const grid=scope==='packages'
        ?cardGrid(items.filter(item=>catalogType(item)==='PACKAGE'),card,'لم تُنشر باقات مطابقة')+ (items.some(item=>['SERVICE','UNSUPPORTED'].includes(catalogType(item)))?section('الإضافات والخدمات',cardGrid(items.filter(item=>['SERVICE','UNSUPPORTED'].includes(catalogType(item))),card,'لا توجد خدمات')):'')
        :cardGrid(items,card,'لا توجد نتائج مطابقة للفلاتر');
    const notice=isOnline()?'تظهر البيانات المنشورة للفروع. لا تؤكد الإتاحة إلا بعد التحقق من الموعد لدى الخادم المخوّل.':'أنت دون اتصال؛ البيانات المحفوظة قد تكون قديمة، ولا يمكن تأكيد الإتاحة.';
    return `<section class="unified-catalog" data-p-catalog aria-label="دليل المنشأة">${catalogControls(query,scope)}<p class="p-results-label" aria-live="polite">${num(items.length)} نتيجة · ${esc(notice)}</p>${grid}</section>`;
}
function catalog(query) {
    return `<div class="p-wrap p-page">${pageHead(`دليل ${orgName()}`,{back:'home'})}${catalogContent(query)}</div>`;
}
function home() {
    const featured=hallItems().slice(0,6);
    const packages=catalogItems().filter(item=>catalogItemKind(item)==='PACKAGE');
    const offers=offerItems();
    return `${ribbon()}${watchHero()}<div class="p-wrap p-home-sections">${section(`فروع ${orgName()}`,branchGrid(pub('branches').slice(0,3)),allLink('branches'),'p-home-branches')}${section(`قاعات ${orgName()}`,cardGrid(featured,item=>hallCard(item),'لم تُنشر قاعات بعد','p-card-deck'),allLink('halls'),'p-home-halls')}${packages.length ? section('باقات المناسبات',cardGrid(packages.slice(0,3),offeringCard,'لا توجد باقات','p-card-deck'),allLink('packages'),'p-home-packages') : ''}${offers.length ? section('العروض المتاحة',cardGrid(offers.slice(0,3),offeringCard,'لا توجد عروض','p-card-deck'),allLink('offers'),'p-home-offers') : ''}${section('من التخطيط إلى تأكيد الحجز',steps(),allLink('guide','دليل الحجز'),'p-home-guide')}</div>`;
}
function branches() {
    return `<div class="p-wrap p-page">${pageHead(`فروع ${orgName()}`,{back:'home'})}${branchGrid(pub('branches'))}</div>`;
}
function branch(id) {
    const row=pub('branches').find(item=>item.id===id);
    if(!row) return routeMissing('تفاصيل الفرع','branches');
    const items=hallItems().filter(item=>item.unit_id===id);
    return `<div class="p-wrap p-page">${pageHead(nameOf(row),{back:'branches',backLabel:'جميع الفروع',side:routeBtn('halls','البحث في قاعات الفرع','search','primary','',{branch:id})})}<div class="p-branch-summary">${contactAddress(row) ? `<span class="p-contact">${icon('pin',20)}${esc(contactAddress(row))}</span>` : ''}${phoneLink(contactPhone(row))}${mapLink(row.public_contact?.map_url)}</div>${renderRemoteNotice(row)}${section('قاعات الفرع',cardGrid(items,item=>hallCard(item),'لا توجد قاعات منشورة في هذا الفرع'))}</div>`;
}
function halls(query) {
    const q=(query.get('q') || '').trim().toLocaleLowerCase('ar');
    const branch=query.get('branch') || '';
    const category=query.get('category') || '';
    const guests=Number(query.get('guests')) || 0;
    const date=query.get('date') || '';
    const sort=query.get('sort') || '';
    const items=hallItems().filter(item=>(!branch || item.unit_id===branch) && (!category || categoryId(item)===category) && (!guests || Number(item.capacity)>=guests) && (!q || `${item.name || ''} ${item.description || ''} ${nameOf(unitOf(item))}`.toLocaleLowerCase('ar').includes(q)));
    if(sort==='price') items.sort((a,b)=>Number(a.base_price??Infinity)-Number(b.base_price??Infinity));
    if(sort==='capacity') items.sort((a,b)=>Number(b.capacity??0)-Number(a.capacity??0));
    if(sort==='name') items.sort((a,b)=>a.name.localeCompare(b.name,'ar'));
    const filterSet=Object.fromEntries(query);
    const withDate=/^\d{4}-\d\d-\d\d$/.test(date);
    const datePill=withDate ? `<span class="p-chip">${icon('calendar',15)}${esc(date)}</span>` : '';
    return `<div class="p-wrap p-page">${pageHead(`قاعات ${orgName()}`,{back:'home'})}${searchBlock(query)}<div class="p-list-filters"><div class="p-filter-chips"><a class="p-chip" href="${htmlLink('halls','',{...filterSet,category:''})}"${!category ? ' aria-current="true"' : ''}>جميع القاعات</a>${categories().map(key=>`<a class="p-chip" href="${htmlLink('halls','',{...filterSet,category:key})}"${category===key ? ' aria-current="true"' : ''}>${esc(categoryName(key))}</a>`).join('')}${datePill}</div><label class="p-sort"><span class="p-sr-only">ترتيب القاعات</span><select data-p-change="hall-sort">${optionHtml(searchOptions.sort(),sort)}</select></label></div><p class="p-results-label" aria-live="polite" data-p-results>${num(items.length)} قاعة${withDate && items.length ? ' · جارٍ التحقق من الموعد' : ''}</p>${cardGrid(items,item=>hallCard(item,{query,availability:withDate}),'لا توجد قاعات تطابق البحث')}<div data-p-no-availability hidden>${empty('لا توجد قاعات متاحة في الموعد المحدد','calendar',routeBtn('halls','اختر موعدًا آخر'))}</div></div>`;
}
function hall(route) {
    const item=pub('items').find(item=>item.id===route.id && isHall(item));
    if(!item) return routeMissing('تفاصيل القاعة','halls');
    const branch=unitOf(item);
    const query=route.query;
    const date=query.get('date') || '';
    const period=query.get('period') || '';
    const booking={item:item.id,date,period,guests:query.get('guests') || ''};
    const siblings=hallItems().filter(row=>row.unit_id===item.unit_id && row.id!==item.id).slice(0,3);
    const extras=catalogItems().filter(row=>row.unit_id===item.unit_id || row.unit_id===org().id).filter(row=>catalogItemKind(row)==='PACKAGE').slice(0,3);
    return `<div class="p-wrap p-page">${pageHead(item.name,{back:'halls',backLabel:'جميع القاعات',sub:branch ? nameOf(branch) : ''})}<div class="p-hall-detail"><div class="p-hall-image"><img src="${attr(itemPhoto(item))}" alt="${attr(item.name)}" width="900" height="560">${favoriteButton(item)}</div><section class="p-hall-details"><span class="p-chip">${esc(categoryName(categoryId(item)))}</span><h2>عن القاعة</h2>${item.description ? `<p>${esc(item.description)}</p>` : ''}<div class="p-hall-facts">${item.capacity ? `<span>${icon('users',21)}حتى ${num(item.capacity)} ضيفًا</span>` : ''}${branch ? `<a href="${htmlLink('branch',branch.id)}">${icon('pin',21)}${esc(nameOf(branch))}</a>` : ''}${item.location_label ? `<span>${icon('building',21)}${esc(item.location_label)}</span>` : ''}</div>${item.base_price!=null ? `<div class="p-hall-price"><small>ابتداءً من</small><strong>${esc(asMoney(item.base_price,item.currency_code))}</strong></div>` : ''}<div class="p-hall-actions"><a class="btn primary" href="${attr(bookingHref(booking))}">${icon('calendar',18)}اطلب حجز القاعة</a>${actionBtn('hall-check','تحقّق من الموعد','clock','secondary',{id:item.id})}</div>${renderRemoteNotice(branch)}${date ? `<p class="p-hall-availability" data-p-hall-check="${attr(item.id)}" aria-live="polite">جارٍ التحقق من الإتاحة…</p>` : ''}</section></div>${extras.length ? section('باقات متاحة في الفرع',cardGrid(extras,offeringCard,'لا توجد باقات')) : ''}${siblings.length ? section('قاعات أخرى في الفرع',cardGrid(siblings,item=>hallCard(item),'لا توجد قاعات')) : ''}</div>`;
}
function packages(query) {
    return `<div class="p-wrap p-page">${pageHead('باقات المناسبات',{back:'home'})}${catalogContent(query,'packages')}</div>`;
}
function offers(query) {
    return `<div class="p-wrap p-page">${pageHead('العروض المتاحة',{back:'home'})}${catalogContent(query,'offers')}</div>`;
}
function offer(id) {
    const item=pub('items').find(item=>item.id===id && !isHall(item));
    if (!item) return routeMissing('تفاصيل العرض','offers');
    const type=catalogItemKind(item);
    const branch=unitOf(item);
    const linked=hallItems().filter(row=>row.unit_id===item.unit_id || org().id===item.unit_id);
    const requestedHall=state.route?.query?.get('hall') || '';
    const hallId=linked.some(row=>row.id===requestedHall)?requestedHall:'';
    const bookable=['SERVICE','OFFER','PACKAGE'].includes(type)&&linked.length>0;
    const bookAction=bookable?`<a class="btn primary" href="${attr(bookingHref({item:hallId,packageId:item.id}))}">${icon('calendar',18)}أضف إلى طلب حجز</a>`:type==='UNSUPPORTED'?'<p class="p-muted">تصنيف العنصر غير قابل للطلب حاليًا. تواصل مع إدارة المنشأة.</p>':'<p class="p-muted">لا توجد قاعة منشورة متوافقة مع هذا العنصر حاليًا.</p>';
    const label=type==='OFFER' ? 'عرض' : type==='PACKAGE' ? 'باقة' : type==='SERVICE'?'خدمة أو إضافة':'عنصر غير قابل للطلب';
    return `<div class="p-wrap p-page">${pageHead(item.name,{back:type==='OFFER'?'offers':'packages',sub:branch ? nameOf(branch) : ''})}<div class="p-hall-detail"><div class="p-hall-image"><img src="${attr(itemPhoto(item))}" alt="${attr(item.name)}" width="900" height="560"></div><section class="p-hall-details"><span class="p-chip">${label}</span><h2>تفاصيل ${type==='OFFER' ? 'العرض' : type==='PACKAGE' ? 'الباقة' : 'الإضافة'}</h2>${item.description ? `<p>${esc(item.description)}</p>` : ''}${item.base_price!=null ? `<div class="p-hall-price"><strong>${esc(asMoney(item.base_price,item.currency_code))}</strong></div>` : ''}<div class="p-hall-actions">${bookAction}</div>${renderRemoteNotice(branch)}</section></div>${linked.length ? section('قاعات متاحة مع هذا الخيار',cardGrid(linked,item=>hallCard(item),'لا توجد قاعات')) : ''}</div>`;
}
function favoritesPage() {
    const ids=favorites();
    const items=hallItems().filter(item=>ids.includes(item.id));
    return `<div class="p-wrap p-page">${pageHead('القاعات المفضلة',{back:'home',side:routeBtn('halls','استكشف القاعات','search')})}<div data-p-favorites-grid>${cardGrid(items,item=>hallCard(item),'لا توجد قاعات محفوظة')}</div><template id="p-empty-favorites">${empty('لا توجد قاعات محفوظة','heart',routeBtn('halls','استكشف القاعات','search'))}</template></div>`;
}
function guide() {
    const contact=phoneLink(contactPhone(org()));
    return `<div class="p-wrap p-page">${pageHead('دليل الحجز',{back:'home',side:routeBtn('halls','استكشف القاعات','search','primary')})}${section('من التخطيط إلى تأكيد الحجز',steps())}${section('أسئلة الحجز',`<div class="p-faq"><details><summary>متى يتأكد حجز القاعة؟</summary><p>تراجع الإدارة الإتاحة، ثم ترسل لك عرض السعر وشروط العربون والعقد حسب سياسة الفرع. ستظهر حالة التأكيد في حسابك بعد اكتمال المتطلبات.</p></details><details><summary>كيف أطلب تغيير الموعد؟</summary><p>افتح الحجز من حسابك واختر طلب تغيير الموعد. ستراجع إدارة الفرع الطلب وتبلغك بالنتيجة.</p></details><details><summary>أين أجد الفاتورة وسند القبض؟</summary><p>يمكنك عرض المستندات وطباعتها من حسابك بعد إصدارها. يظهر سند القبض بعد مطابقة الدفعة وترحيلها.</p></details></div>`,contact)}</div>`;
}
export function renderPublic(route) {
    const views={home,catalog:()=>catalog(route.query),branches,branch:()=>branch(route.id),halls:()=>halls(route.query),hall:()=>hall(route),packages:()=>packages(route.query),offers:()=>offers(route.query),offer:()=>offer(route.id),favorites:favoritesPage,guide};
    return (views[route.name] || home)();
}

async function availability(id,date,period) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) return null;
    const slots=periods[period] ? [periods[period]] : Object.values(periods);
    const result=await Promise.allSettled(slots.map(slot=>api('availability',{query:{resource_id:id,start:`${date}T${slot[0]}`,end:`${date}T${slot[1]}`}})));
    const available=result.map((check,index)=>({check,slot:slots[index]})).filter(({check})=>check.status==='fulfilled' && check.value?.available===true);
    if (available.length) return {available:true,labels:available.map(({slot})=>slot[2])};
    if (result.some(check=>check.status==='fulfilled'&&check.value?.authority_status==='REMOTE_UNVERIFIED'))return {available:false,authorityUnverified:true,labels:[]};
    if (result.every(check=>check.status==='fulfilled')) return {available:false,labels:[]};
    throw new Error('تعذّر التحقق من الإتاحة.');
}
const availabilityText = result => result?.authorityUnverified?'الإتاحة غير مؤكدة؛ يتطلب التحقق الاتصال بفرع الحجز المختص.':result?.available ? `متاحة للفترة ${result.labels.join(' أو ')}` : 'الموعد غير متاح';
async function refreshSearchAvailability(route) {
    const date=route.query.get('date');
    const period=route.query.get('period');
    if (!date) return;
    const detail=document.querySelector('[data-p-hall-check]');
    if (detail) {
        try {
            const result=await availability(detail.dataset.pHallCheck,date,period);
            if (!detail.isConnected || !result) return;
            detail.textContent=availabilityText(result);
            detail.dataset.available=result.authorityUnverified?'unknown':String(result.available);
        } catch (error) { detail.textContent=error.message; }
        return;
    }
    const cards=[...document.querySelectorAll('[data-p-hall]:has([data-p-availability])')];
    const counter=document.querySelector('[data-p-results]');
    if (!cards.length) return;
    let unavailable=0, unknown=0;
    const concurrency=4;
    const work=[...cards];
    await Promise.all(Array.from({length:Math.min(concurrency,work.length)},async()=>{
        while(work.length) {
            const card=work.shift();
            if(!card.isConnected) return;
            const text=card.querySelector('[data-p-availability]');
            try {
                const result=await availability(card.dataset.pHall,date,period);
                if(!card.isConnected || !result) return;
                text.textContent=availabilityText(result);
                text.dataset.available=result.authorityUnverified?'unknown':String(result.available);
                card.hidden=!result.available&&!result.authorityUnverified;
                if(result.authorityUnverified)unknown++;
                else if(!result.available) unavailable++;
            } catch (error) {
                unknown++;
                text.textContent=error.message;
            }
        }
    }));
    if (counter?.isConnected) {
        const count=cards.length-unavailable-unknown;
        counter.textContent=`${num(count)} قاعة متاحة${unknown ? ` · ${num(unknown)} لم تُتحقق إتاحتها` : ''}`;
        if (!count && !unknown) document.querySelector('[data-p-no-availability]')?.removeAttribute('hidden');
    }
}
export function afterPublic(route) {
    if (route.name==='home') startHero();
    if (['halls','hall'].includes(route.name) && isOnline()) void refreshSearchAvailability(route);
    if (['halls','hall'].includes(route.name) && !isOnline()) document.querySelectorAll('[data-p-availability],[data-p-hall-check],[data-p-results]').forEach(target=>{if (route.query.get('date')) target.textContent='يتطلب التحقق من الإتاحة اتصالًا بخادم المنشأة أو الفرع المختص.';});
}
export function publicAction(action,button) {
    if (action==='search') return searchSheet();
    if (action==='hero-group') return setHero(Number(button.dataset.group),0);
    if (action==='hero-slide') return setHero(Number(button.dataset.group),Number(button.dataset.slide));
    if (action==='hero-prev') return stepHero(-1,Number(button.dataset.group));
    if (action==='hero-next') return stepHero(1,Number(button.dataset.group));
    if (action==='hero-pause') {
        hero.paused=!hero.paused;
        document.querySelectorAll('[data-p-action="hero-pause"]').forEach(control=>{
            control.innerHTML=icon(hero.paused ? 'play' : 'pause',13);
            control.setAttribute('aria-pressed',String(hero.paused));
            control.setAttribute('aria-label',hero.paused ? 'تشغيل الشرائح' : 'إيقاف الشرائح');
        });
        return;
    }
    if (action==='favorite') {
        const id=button.dataset.id;
        const saved=new Set(favorites());
        const next=!saved.has(id);
        if (next) saved.add(id); else saved.delete(id);
        try { localStorage.setItem(favoriteKey(),JSON.stringify([...saved])); }
        catch { return notify('تعذّر حفظ المفضلة على هذا الجهاز.','error'); }
        document.querySelectorAll('[data-p-action="favorite"]').forEach(control=>{
            if (control.dataset.id!==id) return;
            control.classList.toggle('is-favorite',next);
            control.setAttribute('aria-pressed',String(next));
            control.setAttribute('aria-label',next ? 'إزالة من المفضلة' : 'حفظ في المفضلة');
        });
        document.querySelectorAll('[data-p-fav-count]').forEach(mark=>{mark.hidden=!saved.size; mark.textContent=num(saved.size);});
        const grid=document.querySelector('[data-p-favorites-grid]');
        if (grid && !next) {
            button.closest('[data-p-hall]')?.remove();
            if (!grid.querySelector('[data-p-hall]')) grid.innerHTML=document.querySelector('#p-empty-favorites')?.innerHTML || '';
        }
        notify(next ? 'حُفظت القاعة في المفضلة.' : 'أُزيلت القاعة من المفضلة.');
        return;
    }
    if (action==='hall-check') {
        const query=state.route?.query || new URLSearchParams();
        showSheet('تحقّق من إتاحة القاعة',`<form class="p-form" data-p-form="availability" data-id="${attr(button.dataset.id)}"><div class="p-form-grid">${field('تاريخ المناسبة','date',{type:'date',required:true,min:localDay(),value:query.get('date') || ''})}${field('الفترة','period',{options:searchOptions.period(),value:query.get('period') || ''})}</div><p class="p-form-message" data-p-message hidden role="status"></p><div class="p-form-actions"><button class="btn primary" type="submit">${icon('search',18)}تحقّق من الموعد</button></div></form>`);
    }
}
export const publicActions=new Set(['search','hero-group','hero-slide','hero-prev','hero-next','hero-pause','favorite','hall-check']);
export const publicForms=new Set(['search','catalog-search','availability']);
export async function publicSubmit(key,data,element) {
    if (key==='catalog-search') {
        const scope=['offers','packages'].includes(element.dataset.catalogRoute)?element.dataset.catalogRoute:'catalog';
        go(scope,'',Object.fromEntries(Object.entries(data).filter(([,value])=>value)));
        return;
    }
    if (key==='search') {
        closeSheet();
        go('halls','',Object.fromEntries(Object.entries(data).filter(([,value])=>value)));
        return;
    }
    const result=await availability(element.dataset.id,data.date,data.period);
    const feedback=element.querySelector('[data-p-message]');
    feedback.hidden=false;
    feedback.dataset.kind=result?.available ? 'success' : 'danger';
    feedback.textContent=availabilityText(result);
    if (result?.available) {
        const existing=element.querySelector('[data-p-availability-book]');
        const url=bookingHref({item:element.dataset.id,date:data.date,period:data.period});
        if (existing) existing.href=url;
        else element.querySelector('.p-form-actions')?.insertAdjacentHTML('afterbegin',`<a data-p-availability-book class="btn secondary" href="${attr(url)}">طلب الحجز</a>`);
    } else element.querySelector('[data-p-availability-book]')?.remove();
}
export function publicChange(target) {
    const form=target.closest('[data-p-form="catalog-search"]');
    if(form && target.name==='branch'){
        const hall=form.elements.hall,options=catalogHallOptions(target.value);
        const previous=hall.value;
        hall.innerHTML=optionHtml(options,options.some(([value])=>value===previous)?previous:'');
    }
    if (target.dataset.pChange==='hall-sort') go('halls','',{...Object.fromEntries(state.route?.query || []),sort:target.value});
}
export function drawerBody() {
    const routes=[...publicNav,['favorites','المفضلة','heart'],['client-bookings','متابعة الطلبات','calendar'],['guide','دليل الحجز','book']];
    const unique=routes.filter(([key],index)=>routes.findIndex(([other])=>other===key)===index);
    const user=currentUser();
    return `<div class="p-drawer-profile"><i>${icon('user',22)}</i><span><strong>${esc(user?.display_name || 'حسابي في مراسيم')}</strong><small>${esc(user ? user.email_normalized || '' : orgName())}</small></span><a href="${attr(accountHref())}" class="btn secondary">${user ? 'فتح الحساب' : 'تسجيل الدخول'}</a></div><nav class="p-drawer-nav" aria-label="أقسام الموقع">${unique.map(([key,label,glyph])=>`<a href="${key==='client-bookings' ? attr(trackHref()) : htmlLink(key)}">${icon(glyph,20)}${label}${icon('chevron-left',16)}</a>`).join('')}</nav><div class="p-drawer-footer">${state.session.modules?.suppliers?routeBtn('login','دخول الموردين','briefcase','secondary','',{mode:'supplier'}):''}${routeBtn(currentUser() && state.session.staff ? 'overview' : 'login','لوحة الإدارة','layout','secondary','',{mode:'staff'})}</div>`;
}
