import {publicRoutes, identityRoutes, clientRoutes, supplierRoutes, currentUser, esc, icon, state, notify, orgName, showSheet, closeSheet, setMessage, isOnline} from './portal-common.js';
import {renderPublic, publicHeader, publicFooter, mobileNav, drawerBody, afterPublic, publicActions, publicForms, publicAction, publicSubmit, publicChange} from './portal-public.js';
import {renderIdentity, identityAfter, identityActions, identityForms, identityAction, identitySubmit} from './portal-identity.js';
import {renderPrivate, privateMasthead, clientMasthead, privateSidebar, privateDrawerBody, privateAfter, privateActions, privateForms, privateAction, privateSubmit, privateChange} from './portal-private.js';

export const portalRoutes = [...publicRoutes, ...identityRoutes, ...clientRoutes, ...supplierRoutes];

const accountPages = new Set(['context','profile','security','sessions','notification-prefs','notifications']);
const actionHandlers = [[publicActions,publicAction],[identityActions,identityAction],[privateActions,privateAction]];
const submitHandlers = [[publicForms,publicSubmit],[identityForms,identitySubmit],[privateForms,privateSubmit]];
const outstanding = new WeakSet();

function activePublicPage(route) {
    return {branch:'branches',hall:'halls',offer:'offers'}[route.name] || route.name;
}

export function renderPortal(route) {
    const supplier = supplierRoutes.includes(route.name);
    const client = clientRoutes.includes(route.name);
    const identity = identityRoutes.includes(route.name);
    const signed = Boolean(currentUser());
    const privateHeader = signed && (supplier ? state.session.supplier : client ? !state.session.supplier || state.session.staff : accountPages.has(route.name) || (route.name==='two-factor' && route.query.get('setup')==='1'));
    const internalShell=identity && (route.query.get('mode')!=='customer' && !clientRoutes.includes(route.query.get('next')) || !state.session.modules?.customers) || (supplier && !privateHeader);
    const view = supplier || client ? renderPrivate(route,supplier) : identity ? renderIdentity(route) : renderPublic(route);
    const current = activePublicPage(route);
    const clientShell=privateHeader && !supplier && client;
    const header = internalShell ? `<header class="p-site-header"><div class="p-wrap p-header-inner"><a href="#/login?mode=staff" class="p-brand">${esc(orgName())} · مراسيم ERP</a>${state.session.modules?.customers?'<a href="#/home">بوابة عملاء المنشأة</a>':''}</div></header>` : clientShell ? clientMasthead(route.name,false) : privateHeader ? privateMasthead(route.name,supplier || Boolean(state.session.supplier && !state.session.staff)) : publicHeader(current);
    const footer = internalShell ? `<footer class="p-private-footer"><div class="p-wrap">${esc(orgName())} · نظام إدارة القاعات والفروع</div></footer>` : privateHeader
        ? `<footer class="p-private-footer"><div class="p-wrap"><span>مراسيم · ${esc(orgName())}</span>${state.session.modules?.customers?`<a href="#/home">${icon('arrow-up-right',15)} موقع القاعات</a>`:''}</div></footer>`
        : publicFooter();
    const offline = `<div class="p-offline" role="status" data-server-offline${isOnline() ? ' hidden' : ''}>${icon('wifi',16)} تعذر الاتصال بالخادم <a href="#/offline-unlock">المسودات المحلية</a></div>`;
    return `<div class="p-portal${privateHeader ? ' p-portal-private' : ' p-portal-public'}${identity ? ' p-portal-account' : ''}">${header}${offline}${clientShell?`<div class="p-client-shell">${privateSidebar(route.name,false)}<div class="p-content">${view}</div></div>`:`<div class="p-content">${view}</div>`}${footer}${clientShell?`<nav class="p-mobile-nav p-client-bottom" aria-label="التنقل السفلي"><a href="#/home">${icon('home',20)}<small>الرئيسية</small></a><a href="#/client" aria-current="page">${icon('menu',20)}<small>القائمة</small></a></nav>`:privateHeader || internalShell ? '' : mobileNav(current)}<dialog id="portal-sheet" class="app-dialog p-sheet" aria-labelledby="portal-sheet-title"></dialog></div>`;
}

export function afterPortal(route) {
    if (identityRoutes.includes(route.name)) identityAfter(route);
    if (clientRoutes.includes(route.name) || supplierRoutes.includes(route.name)) {
        void privateAfter(route).catch(error=>notify(error.message || 'تعذّر تحميل البيانات.','error'));
    }
    if (!portalRoutes.includes(route.name) || publicRoutes.includes(route.name)) afterPublic(route);
}

function portalElement(event,selector) {
    if (!(event.target instanceof Element)) return null;
    const element = event.target.closest(selector);
    return element?.closest('.p-portal') ? element : null;
}

document.addEventListener('click',async event=>{
    if (event.defaultPrevented) return;
    const button = portalElement(event,'[data-p-action]');
    if (!button) {
        const sheetTarget = portalElement(event,'#portal-sheet');
        if (sheetTarget && (event.target===sheetTarget || event.target.closest('a[href^="#/"]'))) closeSheet();
        return;
    }
    const key = button.dataset.pAction;
    if (key==='sheet-close') { closeSheet(); return; }
    if (key==='drawer') { showSheet('القائمة',clientRoutes.includes(state.route.name)&&currentUser()?privateDrawerBody(state.route.name,false):drawerBody(),{drawer:true}); return; }
    const handler = actionHandlers.find(([actions])=>actions.has(key))?.[1];
    if (!handler || outstanding.has(button)) return;
    outstanding.add(button);
    try {
        await handler(key,button);
    } catch (error) {
        notify(error.message || 'تعذّر إتمام الإجراء.','error');
    } finally {
        outstanding.delete(button);
    }
});

document.addEventListener('submit',async event=>{
    const element = portalElement(event,'[data-p-form]');
    if (!element) return;
    event.preventDefault();
    const key = element.dataset.pForm;
    const handler = submitHandlers.find(([forms])=>forms.has(key))?.[1];
    if (!handler || outstanding.has(element)) return;
    const submitter = event.submitter;
    const data = Object.fromEntries(new FormData(element));
    const enabledButtons = [...element.querySelectorAll('button[type="submit"]:enabled')];
    outstanding.add(element);
    element.setAttribute('aria-busy','true');
    enabledButtons.forEach(button=>{button.disabled=true;});
    setMessage(element,'');
    try {
        await handler(key,data,element,submitter);
    } catch (error) {
        const message = error.message || 'تعذّر إتمام الإجراء.';
        if (element.isConnected && element.querySelector('[data-p-message]')) setMessage(element,message);
        else notify(message,'error');
    } finally {
        outstanding.delete(element);
        element.removeAttribute('aria-busy');
        enabledButtons.forEach(button=>{button.disabled=false;});
    }
});

document.addEventListener('change',event=>{
    const target = portalElement(event,'input, select, textarea');
    if (!target) return;
    publicChange(target);
    privateChange(target);
});
