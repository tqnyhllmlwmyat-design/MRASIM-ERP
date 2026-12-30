const DATABASE = 'mrasim-local';
const STORE = 'booking-drafts';
const RETRYABLE_AUTH = new Set([401, 403, 419, 440]);
const CORRECTABLE = new Set([400, 404, 409, 410, 412, 413, 415, 422]);
const FIELDS = {
    resource_id: 64, item_id: 64, unit_id: 64, customer_user_id: 64,
    start: 40, end: 40, start_at: 40, end_at: 40, event_type: 40, package_id: 64,
    expected_guests: 12, customer_name: 180, phone: 48, email: 254,
    note: 4000,
};

let openedDatabase;
let installPrompt;
let installedHere = false;
const syncInProgress = new Map();

function storageError(message, code) {
    const error = new Error(message);
    error.code = code;
    return error;
}

function scopeKey(account, org) {
    if (typeof account !== 'string' || typeof org !== 'string' || !account || !org) {
        throw storageError('سجّل الدخول للوصول إلى مسودات حسابك.', 'DRAFT_SCOPE_REQUIRED');
    }
    return JSON.stringify([account, org]);
}

function requestId() {
    if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function bookingPayload(payload) {
    const result = {draft: true, source_channel: 'LOCAL_SYNC'};
    for (const [field, limit] of Object.entries(FIELDS)) {
        const value = payload?.[field];
        if (value == null || value === '') continue;
        if ((typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) || Array.from(String(value)).length > limit) {
            throw storageError('تحقق من حقل الطلب قبل حفظ المسودة.', 'INVALID_DRAFT');
        }
        result[field] = typeof value === 'string' ? value.trim() : value;
    }
    if (payload?.requirements != null) {
        if (typeof payload.requirements !== 'string' || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(payload.requirements)) {
            throw storageError('أدخل نصًا صالحًا لمتطلبات التنفيذ.', 'INVALID_DRAFT');
        }
        const requirements = payload.requirements.replace(/\r\n?/g, '\n').trim();
        const lines = requirements.split(/[\n\u0085\u2028\u2029]/u);
        if (Array.from(requirements).length > 3000 || lines.length > 80 || lines.some(line => Array.from(line.trim()).length > 500)) {
            throw storageError('اكتب حتى 80 مطلبًا وفي حدود 500 حرف لكل سطر و3000 حرف إجمالًا.', 'INVALID_DRAFT');
        }
        if (requirements) result.requirements = requirements;
    }
    if (payload?.resource_ids != null) {
        if (!Array.isArray(payload.resource_ids) || payload.resource_ids.length > 16
            || payload.resource_ids.some(id => !/^[0-9a-f]{32}$/i.test(id))) {
            throw storageError('تحقق من موارد المسودة.', 'INVALID_DRAFT');
        }
        result.resource_ids = payload.resource_ids.map(id => id.toLowerCase());
    }
    if (payload?.extras != null) {
        if (!Array.isArray(payload.extras) || payload.extras.length > 30) {
            throw storageError('تحقق من إضافات المسودة.', 'INVALID_DRAFT');
        }
        result.extras = payload.extras.map(extra => {
            const id = typeof extra === 'string' ? extra : extra?.item_id ?? extra?.id;
            const quantity = String(extra?.quantity ?? 1);
            if (typeof id !== 'string' || !/^[0-9a-f]{32}$/i.test(id) || !/^\d{1,9}(\.\d{1,3})?$/.test(quantity) || Number(quantity) <= 0) {
                throw storageError('تحقق من الإضافة والكمية في المسودة.', 'INVALID_DRAFT');
            }
            return {item_id: id.toLowerCase(), quantity};
        });
    }
    return result;
}

function openDatabase() {
    if (openedDatabase) return openedDatabase;
    openedDatabase = new Promise((resolve, reject) => {
        if (!globalThis.indexedDB) {
            reject(storageError('التخزين المحلي غير متاح في هذا المتصفح.', 'IDB_UNAVAILABLE'));
            return;
        }
        const request = indexedDB.open(DATABASE, 1);
        request.onupgradeneeded = () => {
            const store = request.result.createObjectStore(STORE, {keyPath: 'id'});
            store.createIndex('scope', 'scope');
        };
        request.onsuccess = () => {
            const database = request.result;
            database.onversionchange = () => {
                database.close();
                openedDatabase = undefined;
            };
            resolve(database);
        };
        request.onerror = () => reject(storageError('تعذر فتح التخزين المحلي لهذا الجهاز.', 'IDB_OPEN_FAILED'));
        request.onblocked = () => reject(storageError('أغلق علامات التبويب القديمة ثم أعد المحاولة.', 'IDB_BUSY'));
    }).catch(error => {
        openedDatabase = undefined;
        throw error;
    });
    return openedDatabase;
}

async function storeTransaction(mode, operation) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE, mode);
        let result;
        let failure;
        transaction.oncomplete = () => resolve(result);
        transaction.onabort = () => reject(failure || storageError('تعذر إتمام الحفظ على هذا الجهاز.', 'IDB_WRITE_FAILED'));
        const settle = value => { result = value; };
        const abort = error => { failure = error; transaction.abort(); };
        try {
            operation(transaction.objectStore(STORE), settle, abort);
        } catch (error) {
            abort(error);
        }
    });
}

function changeDraft(id, apply) {
    if(globalThis.MrasimNative) {
        try {
            if(typeof MrasimNative.compareAndPutDrafts !== 'function') throw storageError('حدّث تطبيق الهاتف لإتمام الحفظ الذري.','NATIVE_UPGRADE_REQUIRED');
            for(let retry=0;retry<8;retry++){
                const previous=MrasimNative.get('drafts')||'';
                const rows=JSON.parse(previous||'{}');
                const {value,result}=apply(rows[id]);
                if(value===undefined)return Promise.resolve(result);
                if(value===null)delete rows[id];else rows[id]=value;
                const status=MrasimNative.compareAndPutDrafts(previous,JSON.stringify(rows));
                if(status===1)return Promise.resolve(result);
                if(status!==0)break;
            }
            throw storageError('تعذر الحفظ المحلي؛ أعد المحاولة.','NATIVE_WRITE_FAILED');
        }catch(error){return Promise.reject(error);}
    }
    return storeTransaction('readwrite', (store, settle, abort) => {
        const request = store.get(id);
        request.onsuccess = () => {
            try {
                const {value, result} = apply(request.result);
                if (value === null) store.delete(id);
                else if (value) store.put(value);
                settle(result);
            } catch (error) {
                abort(error);
            }
        };
    });
}

function visibleDraft({scope, ...draft}) {
    return draft;
}

export async function saveDraft(account, org, description, payload, draftId = null) {
    const scope = scopeKey(account, org);
    const form = bookingPayload(payload);
    const title = String(description ?? '').trim().slice(0, 160) || 'مسودة طلب حجز';
    const id = draftId || requestId();
    const now = new Date().toISOString();
    return changeDraft(id, prior => {
        if (draftId && prior?.scope !== scope) throw storageError('المسودة غير موجودة في حسابك.', 'DRAFT_MISSING');
        const changed = prior && JSON.stringify(prior.payload) !== JSON.stringify(form);
        if (prior && changed && prior.state === 'retry') {
            throw storageError('أعد المزامنة أولًا للتحقق من وصول المحاولة السابقة.', 'DRAFT_AWAITING_CONFIRMATION');
        }
        const resetCommand = !prior || changed || prior.state === 'conflict';
        const draft = {
            id, scope, description: title, payload: form,
            requestId: resetCommand ? requestId() : prior.requestId,
            state: resetCommand ? 'pending' : prior.state,
            error: resetCommand ? '' : prior.error,
            attempts: resetCommand ? 0 : prior.attempts,
            createdAt: prior?.createdAt || now,
            updatedAt: now,
        };
        return {value: draft, result: visibleDraft(draft)};
    });
}

export async function listDrafts(account, org) {
    const scope = scopeKey(account, org);
    const rows = globalThis.MrasimNative ? Object.values(JSON.parse(MrasimNative.get('drafts')||'{}')).filter(x=>x.scope===scope) : await storeTransaction('readonly', (store, settle) => {
        const request = store.index('scope').getAll(scope);
        request.onsuccess = () => settle(request.result);
    });
    return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(visibleDraft);
}

export async function removeDraft(id, account, org) {
    const scope = scopeKey(account, org);
    return changeDraft(id, prior => prior?.scope === scope ? {value: null, result: true} : {result: false});
}

function changeCommand(candidate, update) {
    return changeDraft(candidate.id, prior => {
        if (!prior || prior.requestId !== candidate.requestId) return {};
        const value = update(prior);
        return {value, result: value ? visibleDraft(value) : undefined};
    });
}

async function deliverDrafts(account, org, send) {
    const drafts = await listDrafts(account, org);
    const report = {synced: 0, conflicts: 0, pending: 0, blocked: false};
    for (const candidate of drafts.reverse()) {
        if (candidate.state === 'conflict') continue;
        const draft = await changeCommand(candidate, prior => prior.state==='conflict'?undefined:({
            ...prior, state: 'retry', attempts: prior.attempts + 1, updatedAt: new Date().toISOString(),
        }));
        if (!draft) continue;
        try {
            const response = await send({
                action: 'booking.create', id: '', requestId: draft.requestId,
                scope: {account, org}, data: draft.payload,
            });
            if (response?.ok === false) {
                const error = new Error(response.error || 'تعذر إرسال المسودة.');
                error.status = response.status;
                throw error;
            }
        } catch (error) {
            const status = Number(error?.status || error?.response?.status || 0);
            const state = CORRECTABLE.has(status) ? 'conflict' : 'retry';
            const message = status && error?.message ? String(error.message).slice(0, 280) : 'تعذر الاتصال بالخادم. ستُعاد المحاولة عند توفر الاتصال.';
            await changeCommand(draft, prior => ({...prior, state, error: message, updatedAt: new Date().toISOString()}));
            if (state === 'conflict') continue;
            report.blocked = RETRYABLE_AUTH.has(status);
            break;
        }
        const removed=await changeDraft(draft.id,prior=>prior?.requestId===draft.requestId?
            {value:null,result:true}:{result:false});
        if(removed)report.synced++;
    }
    for (const draft of await listDrafts(account, org)) {
        if (draft.state === 'conflict') report.conflicts++;
        else report.pending++;
    }
    return report;
}

export async function syncDrafts(account, org, send) {
    const scope = scopeKey(account, org);
    if (syncInProgress.has(scope)) return syncInProgress.get(scope);
    const deliver = () => deliverDrafts(account, org, send);
    const sync = (globalThis.navigator?.locks ? navigator.locks.request(`mrasim-drafts:${scope}`, deliver) : deliver())
        .finally(() => syncInProgress.delete(scope));
    syncInProgress.set(scope, sync);
    return sync;
}

function appInstallChanged() {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('mrasim:installchange'));
}

if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        installPrompt = event;
        appInstallChanged();
    });
    window.addEventListener('appinstalled', () => {
        installPrompt = undefined;
        installedHere = true;
        appInstallChanged();
    });
}

export function installOptions() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return {canPrompt: Boolean(installPrompt), installed: standalone || installedHere, ios};
}

export async function installApp() {
    if (installOptions().installed) return 'installed';
    if (!installPrompt) return 'manual';
    const prompt = installPrompt;
    installPrompt = undefined;
    try {
        await prompt.prompt();
        return (await prompt.userChoice).outcome;
    } catch {
        return 'manual';
    } finally {
        appInstallChanged();
    }
}

export async function registerOffline() {
    if (!globalThis.isSecureContext || !('serviceWorker' in navigator)) return null;
    return navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), {updateViaCache: 'none'});
}
